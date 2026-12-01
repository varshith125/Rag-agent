"""Endpoint and validation checks. Nothing is uploaded or deleted."""
import socket
import urllib.parse

import pytest

from conftest import ENV, http

pytestmark = pytest.mark.api


def test_health_reports_no_missing_config():
    status, body, _ = http("GET", "/api/health")
    assert status == 200
    assert body == {"ok": True, "missing": []}, f"missing env vars: {body.get('missing')}"


def test_unknown_api_route_returns_404():
    status, _, _ = http("GET", "/api/does-not-exist")
    assert status == 404


def test_documents_rejects_missing_admin_key():
    status, _, _ = http("GET", "/api/documents")
    assert status == 401


def test_documents_rejects_wrong_admin_key():
    status, _, _ = http("GET", "/api/documents", headers={"x-admin-key": "definitely-wrong-key"})
    assert status == 401


def test_supabase_host_reachable():
    """Fails when the network blocks or hijacks *.supabase.co (seen on some ISPs)."""
    host = urllib.parse.urlparse(ENV.get("SUPABASE_URL", "")).hostname
    if not host:
        pytest.skip("SUPABASE_URL not set")
    addr = socket.gethostbyname(host)
    try:
        import ssl
        with socket.create_connection((host, 443), timeout=10) as sock:
            with ssl.create_default_context().wrap_socket(sock, server_hostname=host):
                pass
    except (OSError, ssl.SSLError) as err:
        pytest.fail(f"Cannot open TLS to Supabase (resolved to {addr}): {err.__class__.__name__}. "
                    "Your network is likely blocking supabase.co: use DNS-over-HTTPS, a VPN/WARP, or another network.")


def test_documents_lists_with_admin_key(admin_headers):
    status, body, _ = http("GET", "/api/documents", headers=admin_headers)
    if status == 502 and "documents_summary" in str(body):
        pytest.fail("documents_summary view missing: run supabase/schema.sql in the Supabase SQL editor")
    assert status == 200, f"expected 200, got {status}: {body}"
    assert isinstance(body.get("documents"), list)


@pytest.mark.parametrize("payload, reason", [
    ({"sessionId": "short", "message": "hello"}, "session id too short"),
    ({"sessionId": "bad id with spaces!", "message": "hello"}, "session id has bad characters"),
    ({"sessionId": "keycheck-12345678", "message": ""}, "empty message"),
    ({"sessionId": "keycheck-12345678", "message": "x" * 4001}, "message over 4000 chars"),
])
def test_chat_rejects_invalid_input(payload, reason):
    status, _, _ = http("POST", "/api/chat", body=payload)
    assert status == 400, reason


def test_chat_returns_answer():
    status, body, _ = http("POST", "/api/chat", body={"sessionId": "keycheck-12345678", "message": "hello"})
    assert status == 200, f"expected 200, got {status}: {body}"
    assert isinstance(body.get("answer"), str) and body["answer"].strip()
