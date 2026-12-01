"""Shared fixtures and the accuracy-report writer.

Secrets from server/.env are only ever used as request values. They are never
printed, and any secret that appears in an answer is masked in the reports.
"""
import html
import json
import os
import subprocess
import time
import urllib.error
import urllib.request
from datetime import datetime
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
SERVER_DIR = ROOT / "server"
REPORT_DIR = ROOT / "reports"
BASE_URL = os.environ.get("RAG_BASE_URL", "http://localhost:8080").rstrip("/")

_RESULTS = []    # accuracy cases, filled by test_accuracy.py
_OUTCOMES = []   # every test's outcome, for the report summary


def load_env():
    env = {}
    path = SERVER_DIR / ".env"
    if not path.exists():
        return env
    for line in path.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, value = line.split("=", 1)
        env[key.strip()] = value.strip()
    return env


ENV = load_env()


def mask_secrets(text):
    for value in ENV.values():
        if value and len(value) > 8 and value in text:
            text = text.replace(value, value[:6] + "…")
    return text


def http(method, path, body=None, headers=None, timeout=150):
    """Return (status, parsed_json_or_text, seconds)."""
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(BASE_URL + path, data=data, method=method)
    req.add_header("Content-Type", "application/json")
    for k, v in (headers or {}).items():
        req.add_header(k, v)
    start = time.perf_counter()
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            status, raw = resp.status, resp.read().decode("utf-8", "replace")
    except urllib.error.HTTPError as err:
        status, raw = err.code, err.read().decode("utf-8", "replace")
    elapsed = time.perf_counter() - start
    try:
        payload = json.loads(raw)
    except ValueError:
        payload = raw
    return status, payload, elapsed


def _server_up():
    try:
        return http("GET", "/api/health", timeout=3)[0] == 200
    except (urllib.error.URLError, OSError):
        return False


@pytest.fixture(scope="session", autouse=True)
def server():
    """Use an already-running server, or start one (without --watch) for the run."""
    if _server_up():
        yield None
        return
    REPORT_DIR.mkdir(exist_ok=True)
    log = open(REPORT_DIR / "server-test.log", "w", encoding="utf-8")
    proc = subprocess.Popen(["node", "src/index.js"], cwd=SERVER_DIR, stdout=log, stderr=subprocess.STDOUT)
    for _ in range(60):
        if _server_up():
            break
        if proc.poll() is not None:
            break
        time.sleep(0.5)
    else:
        proc.terminate()
        pytest.exit("Server did not start within 30s. See reports/server-test.log", returncode=3)
    if proc.poll() is not None:
        pytest.exit("Server exited on startup. See reports/server-test.log", returncode=3)
    yield proc
    proc.terminate()
    try:
        proc.wait(timeout=10)
    except subprocess.TimeoutExpired:
        proc.kill()
    log.close()


class MaskedHeaders(dict):
    """Dict whose repr hides values, so pytest tracebacks never show the password."""
    def __repr__(self):
        return "{" + ", ".join(f"{k!r}: '{str(v)[:6]}…'" for k, v in self.items()) + "}"
    __str__ = __repr__


@pytest.fixture
def admin_headers():
    pw = ENV.get("ADMIN_PASSWORD")
    if not pw:
        pytest.skip("ADMIN_PASSWORD not set in server/.env")
    return MaskedHeaders({"x-admin-key": pw})


@pytest.fixture
def record_result():
    return _RESULTS.append


# ---------------------------------------------------------------- reporting

def pytest_runtest_logreport(report):
    if report.when == "call" or (report.when == "setup" and report.outcome != "passed"):
        outcome = "skipped" if report.skipped else report.outcome
        msg = ""
        if report.failed:
            msg = str(report.longrepr.reprcrash.message) if hasattr(report.longrepr, "reprcrash") else str(report.longrepr)
        elif report.skipped and isinstance(report.longrepr, tuple):
            msg = report.longrepr[2]
        _OUTCOMES.append({"test": report.nodeid, "outcome": outcome, "message": mask_secrets(msg)[:300]})


def _summary():
    scored = [r for r in _RESULTS if r["status"] != "error"]
    cats = {}
    for r in _RESULTS:
        c = cats.setdefault(r["category"], {"total": 0, "passed": 0, "score_sum": 0.0, "latency_sum": 0.0})
        c["total"] += 1
        c["passed"] += r["passed"]
        c["score_sum"] += r["score"]
        c["latency_sum"] += r["latency_s"]
    for c in cats.values():
        c["accuracy_pct"] = round(100 * c["passed"] / c["total"], 1)
        c["avg_keyword_score"] = round(c["score_sum"] / c["total"], 3)
        c["avg_latency_s"] = round(c["latency_sum"] / c["total"], 2)
        del c["score_sum"], c["latency_sum"]
    total = len(_RESULTS)
    passed = sum(r["passed"] for r in _RESULTS)
    lat = sorted(r["latency_s"] for r in scored) or [0]
    return {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "base_url": BASE_URL,
        "cases_total": total,
        "cases_passed": passed,
        "accuracy_pct": round(100 * passed / total, 1) if total else 0.0,
        "avg_keyword_score": round(sum(r["score"] for r in _RESULTS) / total, 3) if total else 0.0,
        "errors": sum(r["status"] == "error" for r in _RESULTS),
        "latency_s": {"avg": round(sum(lat) / len(lat), 2), "p50": round(lat[len(lat) // 2], 2), "max": round(lat[-1], 2)},
        "by_category": cats,
        "tests": {o: sum(t["outcome"] == o for t in _OUTCOMES) for o in ("passed", "failed", "skipped")},
    }


def _write_markdown(s, path):
    L = [f"# RAG accuracy report", "", f"Generated {s['generated_at']} against `{s['base_url']}`", "",
         f"**Answer accuracy: {s['accuracy_pct']}%** ({s['cases_passed']}/{s['cases_total']} cases) · "
         f"avg keyword score {s['avg_keyword_score']} · avg latency {s['latency_s']['avg']}s · errors {s['errors']}", "",
         f"Pytest: {s['tests']['passed']} passed, {s['tests']['failed']} failed, {s['tests']['skipped']} skipped", "",
         "## By category", "", "| Category | Cases | Passed | Accuracy | Avg score | Avg latency |", "|---|---|---|---|---|---|"]
    for name, c in s["by_category"].items():
        L.append(f"| {name} | {c['total']} | {c['passed']} | {c['accuracy_pct']}% | {c['avg_keyword_score']} | {c['avg_latency_s']}s |")
    L += ["", "## Cases", "", "| ID | Category | Result | Score | Latency | Missing keywords | Answer (trimmed) |", "|---|---|---|---|---|---|---|"]
    for r in _RESULTS:
        ans = r["answer"].replace("\n", " ").replace("|", "\\|")[:160]
        L.append(f"| {r['id']} | {r['category']} | {'PASS' if r['passed'] else r['status'].upper()} | {r['score']} | "
                 f"{r['latency_s']}s | {', '.join(r['missing']) or '—'} | {ans} |")
    L += ["", "## Endpoint tests", "", "| Test | Outcome | Message |", "|---|---|---|"]
    for t in _OUTCOMES:
        if "test_accuracy" not in t["test"]:
            L.append(f"| {t['test'].split('::')[-1]} | {t['outcome']} | {t['message'].replace('|', '/').replace(chr(10), ' ')} |")
    path.write_text("\n".join(L) + "\n", encoding="utf-8")


def _write_html(s, path):
    e = html.escape
    def bar(pct):
        return f'<div class="bar"><span style="width:{pct}%"></span></div>'
    cat_rows = "".join(
        f"<tr><td>{e(n)}</td><td>{c['passed']}/{c['total']}</td><td>{c['accuracy_pct']}%{bar(c['accuracy_pct'])}</td>"
        f"<td>{c['avg_keyword_score']}</td><td>{c['avg_latency_s']}s</td></tr>" for n, c in s["by_category"].items())
    case_rows = "".join(
        f"<tr class='{'ok' if r['passed'] else 'bad'}'><td>{e(r['id'])}</td><td>{e(r['category'])}</td>"
        f"<td>{'PASS' if r['passed'] else e(r['status'].upper())}</td><td>{r['score']}</td><td>{r['latency_s']}s</td>"
        f"<td>{e(r['question'])}</td><td>{e(', '.join(r['missing']) or '—')}{(' · forbidden: ' + e(', '.join(r['forbidden_hit']))) if r['forbidden_hit'] else ''}</td>"
        f"<td><details><summary>{e(r['answer'][:90])}…</summary>{e(r['answer'])}</details></td></tr>" for r in _RESULTS)
    test_rows = "".join(
        f"<tr class='{'ok' if t['outcome'] == 'passed' else 'bad' if t['outcome'] == 'failed' else ''}'>"
        f"<td>{e(t['test'].split('::')[-1])}</td><td>{e(t['outcome'])}</td><td>{e(t['message'])}</td></tr>"
        for t in _OUTCOMES if "test_accuracy" not in t["test"])
    acc = s["accuracy_pct"]
    color = "#1a7f37" if acc >= 80 else "#9a6700" if acc >= 60 else "#cf222e"
    path.write_text(f"""<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>RAG accuracy report</title>
<style>
body{{font:14px/1.5 system-ui,sans-serif;max-width:1200px;margin:2rem auto;padding:0 1rem;color:#1f2328}}
h1{{margin:0}} .muted{{color:#656d76}} .kpis{{display:flex;gap:1rem;flex-wrap:wrap;margin:1.5rem 0}}
.kpi{{border:1px solid #d0d7de;border-radius:8px;padding:.8rem 1.2rem;min-width:140px}}
.kpi b{{display:block;font-size:1.6rem}} table{{border-collapse:collapse;width:100%;margin-bottom:2rem}}
th,td{{border-bottom:1px solid #d0d7de;padding:.45rem .6rem;text-align:left;vertical-align:top}}
th{{background:#f6f8fa}} tr.ok td:nth-child(3){{color:#1a7f37;font-weight:600}}
tr.bad td:nth-child(3),tr.bad td:nth-child(2){{color:#cf222e;font-weight:600}}
.bar{{height:6px;background:#eaeef2;border-radius:3px;margin-top:4px}}.bar span{{display:block;height:100%;background:{color};border-radius:3px}}
details summary{{cursor:pointer}}
</style></head><body>
<h1>RAG accuracy report</h1><p class="muted">Generated {e(s['generated_at'])} against {e(s['base_url'])}</p>
<div class="kpis">
<div class="kpi">Answer accuracy<b style="color:{color}">{acc}%</b>{s['cases_passed']}/{s['cases_total']} cases</div>
<div class="kpi">Avg keyword score<b>{s['avg_keyword_score']}</b>0–1</div>
<div class="kpi">Latency<b>{s['latency_s']['avg']}s</b>p50 {s['latency_s']['p50']}s · max {s['latency_s']['max']}s</div>
<div class="kpi">Pytest<b>{s['tests']['passed']}/{sum(s['tests'].values())}</b>{s['tests']['failed']} failed · {s['tests']['skipped']} skipped</div>
</div>
<h2>By category</h2><table><tr><th>Category</th><th>Passed</th><th>Accuracy</th><th>Avg score</th><th>Avg latency</th></tr>{cat_rows}</table>
<h2>Cases</h2><table><tr><th>ID</th><th>Category</th><th>Result</th><th>Score</th><th>Latency</th><th>Question</th><th>Missing</th><th>Answer</th></tr>{case_rows}</table>
<h2>Endpoint tests</h2><table><tr><th>Test</th><th>Outcome</th><th>Message</th></tr>{test_rows}</table>
</body></html>""", encoding="utf-8")


def pytest_sessionfinish(session, exitstatus):
    if not _OUTCOMES:
        return
    REPORT_DIR.mkdir(exist_ok=True)
    s = _summary()
    (REPORT_DIR / "accuracy_report.json").write_text(
        json.dumps({"summary": s, "cases": _RESULTS, "tests": _OUTCOMES}, indent=2, ensure_ascii=False), encoding="utf-8")
    _write_markdown(s, REPORT_DIR / "accuracy_report.md")
    _write_html(s, REPORT_DIR / "accuracy_report.html")


def pytest_terminal_summary(terminalreporter):
    if _RESULTS:
        s = _summary()
        terminalreporter.write_sep("=", "RAG accuracy")
        terminalreporter.write_line(f"Answer accuracy: {s['accuracy_pct']}% ({s['cases_passed']}/{s['cases_total']})  "
                                    f"avg score {s['avg_keyword_score']}  avg latency {s['latency_s']['avg']}s")
        for n, c in s["by_category"].items():
            terminalreporter.write_line(f"  {n:<14} {c['passed']}/{c['total']}  {c['accuracy_pct']}%")
    if _OUTCOMES:
        terminalreporter.write_line(f"Reports: {REPORT_DIR / 'accuracy_report.html'} (also .md, .json)")
