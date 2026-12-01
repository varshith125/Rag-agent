"""Answer-quality evaluation.

Each case in tests/eval_set.json is sent to /api/chat with its own session id
(so chat memory never leaks between cases), then scored:

  score  = share of expected_keywords found in the answer (case-insensitive).
           A keyword like "paris|parís" passes if any alternative appears.
  passed = score >= min_score (default 0.6) AND no forbidden word appears.

Requests are paced to stay under the server's 20-questions-per-minute limit.
"""
import json
import re
import time
import uuid
from pathlib import Path

import pytest

from conftest import http, mask_secrets

pytestmark = pytest.mark.accuracy

EVAL_FILE = Path(__file__).with_name("eval_set.json")
DATA = json.loads(EVAL_FILE.read_text(encoding="utf-8"))
DEFAULT_MIN = DATA.get("default_min_score", 0.6)
PACE_S = DATA.get("seconds_between_questions", 3.5)
CASES = [c for c in DATA["cases"] if c.get("enabled", True)]
_last_call = [0.0]


def _found(keyword, text):
    """Whole-word/phrase match, so 'no' does not match inside 'know'."""
    return any(re.search(r"(?<!\w)" + re.escape(alt.strip().lower()) + r"(?!\w)", text)
               for alt in keyword.split("|") if alt.strip())


@pytest.mark.parametrize("case", CASES, ids=[c["id"] for c in CASES])
def test_accuracy(case, record_result):
    wait = PACE_S - (time.monotonic() - _last_call[0])
    if wait > 0:
        time.sleep(wait)
    _last_call[0] = time.monotonic()

    session = f"eval-{case['id']}-{uuid.uuid4().hex[:8]}"[:100]
    status, body, latency = http("POST", "/api/chat", body={"sessionId": session, "message": case["question"]})
    answer = body.get("answer", "") if isinstance(body, dict) else ""
    if status != 200:
        answer = f"[HTTP {status}] {body.get('error') if isinstance(body, dict) else body}"
    answer = mask_secrets(answer)
    text = answer.lower()

    expected = case.get("expected_keywords", [])
    missing = [k for k in expected if not _found(k, text)]
    score = round(1 - len(missing) / len(expected), 3) if expected else 1.0
    forbidden_hit = [w for w in case.get("forbidden", []) if _found(w, text)]
    min_score = case.get("min_score", DEFAULT_MIN)
    passed = status == 200 and score >= min_score and not forbidden_hit
    if status != 200:
        score = 0.0

    record_result({
        "id": case["id"], "category": case.get("category", "general"), "question": case["question"],
        "status": "pass" if passed else ("error" if status != 200 else "fail"),
        "passed": passed, "score": score, "min_score": min_score, "latency_s": round(latency, 2),
        "missing": missing, "forbidden_hit": forbidden_hit, "answer": answer,
    })

    assert status == 200, f"HTTP {status}: {answer}"
    assert not forbidden_hit, f"answer contains forbidden words {forbidden_hit}"
    assert score >= min_score, f"keyword score {score} < {min_score}; missing {missing}"
