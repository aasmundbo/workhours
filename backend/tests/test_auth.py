"""Tests for Cloudflare Access JWT authentication."""

import json
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import jwt
import jwt.jwks_client
import pytest
from cryptography.hazmat.primitives import serialization

from access_auth import (
    AccessConfig,
    AccessKeysUnavailable,
    AccessTokenInvalid,
    AccessVerifier,
    load_access_config,
)
from access_helpers import (
    DROP,
    TEST_AUD,
    default_claims,
    hs256_with_public_pem,
    make_keypair,
    make_token,
    raw_token,
)
from app import create_app
from conftest import ACCESS_HEADER

ENTRIES = "/api/entries?year=2026&month=10"
CF_ISSUER = "https://test-team.cloudflareaccess.com"


def _get(client, path, tok=None):
    headers = {ACCESS_HEADER: tok} if tok is not None else {}
    return client.get(path, headers=headers)


# ── Valid / missing tokens ─────────────────────────────────────────


def test_valid_token_grants_access(access_client, token):
    assert _get(access_client, ENTRIES, token()).status_code == 200
    resp = _get(access_client, "/api/auth/status", token())
    assert resp.status_code == 200
    assert resp.get_json() == {"authenticated": True, "email": "user@example.com"}


@pytest.mark.parametrize("path", [ENTRIES, "/api/auth/status", "/api/stats?year=2026&month=10"])
def test_missing_header_is_401(access_client, path):
    resp = _get(access_client, path)
    assert resp.status_code == 401
    assert resp.get_json() == {"error": "Unauthorized"}


def test_token_within_leeway_accepted(access_client, token):
    assert _get(access_client, ENTRIES, token(exp=int(time.time()) - 30)).status_code == 200


# ── Forged and malformed tokens ────────────────────────────────────


def _forgeries(signing_key):
    other_key, _ = make_keypair("test-1")
    public_pem = signing_key.public_key().public_bytes(
        serialization.Encoding.PEM, serialization.PublicFormat.SubjectPublicKeyInfo
    )
    now = int(time.time())
    return {
        "other_key_same_kid": make_token(other_key, kid="test-1"),
        "alg_none": raw_token({"alg": "none", "typ": "JWT", "kid": "test-1"}, default_claims()),
        "hs256_public_pem": hs256_with_public_pem(public_pem),
        "kid_int": raw_token({"alg": "RS256", "kid": 123}, default_claims(), b"x"),
        "kid_list": raw_token({"alg": "RS256", "kid": ["test-1"]}, default_claims(), b"x"),
        "unknown_kid": make_token(signing_key, kid="nope"),
        "email_int": make_token(signing_key, email=123),
        "email_empty": make_token(signing_key, email=""),
        "email_missing": make_token(signing_key, email=DROP),
        "wrong_aud": make_token(signing_key, aud=["5a3f011cc84bd7a7b2e2fe4970c95562"]),
        "wrong_iss": make_token(signing_key, iss="https://evil.cloudflareaccess.com"),
        "expired": make_token(signing_key, exp=now - 120),
        "iat_missing": make_token(signing_key, iat=DROP),
        "exp_missing": make_token(signing_key, exp=DROP),
        "type_service": make_token(signing_key, type="service"),
        "garbage": "abc.def.ghi",
    }


FORGERY_NAMES = [
    "other_key_same_kid", "alg_none", "hs256_public_pem", "kid_int", "kid_list", "unknown_kid",
    "email_int", "email_empty", "email_missing", "wrong_aud", "wrong_iss", "expired",
    "iat_missing", "exp_missing", "type_service", "garbage",
]


@pytest.mark.parametrize("name", FORGERY_NAMES)
def test_rejects_forged_and_malformed_tokens(access_client, signing_key, name):
    resp = _get(access_client, ENTRIES, _forgeries(signing_key)[name])
    assert resp.status_code == 401
    assert resp.get_json() == {"error": "Unauthorized"}


@pytest.mark.parametrize("raw", ["/api/entries", "//api/entries", "///api/entries", "/api//entries", "/api/entries/"])
def test_raw_path_variants_require_auth(access_client, raw):
    resp = access_client.get("/", environ_overrides={"PATH_INFO": raw, "QUERY_STRING": "year=2026&month=10"})
    assert resp.status_code == 401


def test_login_and_logout_routes_removed(access_client, token):
    for path in ("/api/auth/login", "/api/auth/logout"):
        resp = access_client.post(path, headers={ACCESS_HEADER: token()}, json={"password": "x"})
        assert resp.status_code in (404, 405)


# ── Startup configuration guard ────────────────────────────────────


@pytest.mark.parametrize(
    "env,var",
    [
        ({"CF_ACCESS_ISSUER": "https://pappeske.cloudflareaccess.com"}, "CF_ACCESS_JWKS_FILE"),
        ({"CF_ACCESS_JWKS_FILE": None, "CF_ACCESS_ISSUER": "http://dev-access.localhost"}, "CF_ACCESS_ISSUER"),
        ({"CF_ACCESS_JWKS_FILE": None, "CF_ACCESS_ISSUER": "https://pappeske.cloudflareaccess.com.evil.com"}, "CF_ACCESS_ISSUER"),
        ({"CF_ACCESS_JWKS_FILE": None, "CF_ACCESS_ISSUER": "https://pappeske.cloudflareaccess.com\n"}, "CF_ACCESS_ISSUER"),
        ({"CF_ACCESS_ISSUER": "HTTPS://Pappeske.cloudflareaccess.com"}, "CF_ACCESS_JWKS_FILE"),
        ({"CF_ACCESS_ISSUER": "https://dev.example.com"}, "CF_ACCESS_JWKS_FILE"),
        ({"CF_ACCESS_ISSUER": None}, "CF_ACCESS_ISSUER"),
        ({"CF_ACCESS_AUD": None}, "CF_ACCESS_AUD"),
        ({"CF_ACCESS_AUD": "change-me"}, "CF_ACCESS_AUD"),
    ],
)
def test_trust_anchor_guard(monkeypatch, env, var):
    for name, value in env.items():
        if value is None:
            monkeypatch.delenv(name, raising=False)
        else:
            monkeypatch.setenv(name, value)
    with pytest.raises(RuntimeError, match=var):
        create_app()


def test_empty_jwks_file_counts_as_unset(monkeypatch):
    monkeypatch.setenv("CF_ACCESS_JWKS_FILE", "")
    monkeypatch.setenv("CF_ACCESS_ISSUER", "https://pappeske.cloudflareaccess.com")
    config = load_access_config({"CF_ACCESS_JWKS_FILE": "", "CF_ACCESS_ISSUER": "https://pappeske.cloudflareaccess.com", "CF_ACCESS_AUD": "abc"})
    assert config.jwks_file is None
    create_app()  # does not raise


def test_dev_banner_printed_with_jwks_file(capsys):
    create_app()
    assert "DEV/TEST ACCESS TRUST ANCHOR" in capsys.readouterr().out


def test_no_dev_banner_in_prod_config(monkeypatch, capsys):
    monkeypatch.delenv("CF_ACCESS_JWKS_FILE")
    monkeypatch.setenv("CF_ACCESS_ISSUER", "https://pappeske.cloudflareaccess.com")
    create_app()
    assert "DEV/TEST ACCESS TRUST ANCHOR" not in capsys.readouterr().out


def test_stale_auth_env_vars_warned(monkeypatch, caplog, data_file):
    monkeypatch.setenv("DISABLE_AUTH", "true")
    monkeypatch.setenv("SECRET_KEY", "x")
    app = create_app()
    assert "DISABLE_AUTH" in caplog.text and "SECRET_KEY" in caplog.text
    with app.test_client() as c:
        assert _get(c, ENTRIES).status_code == 401


def test_config_errors_never_echo_values(monkeypatch):
    secretish = "https://Zq9x7Kp2.cloudflareaccess.com.attacker.example"
    monkeypatch.delenv("CF_ACCESS_JWKS_FILE")
    monkeypatch.setenv("CF_ACCESS_ISSUER", secretish)
    with pytest.raises(RuntimeError) as exc:
        create_app()
    assert secretish not in str(exc.value)


# ── Remote JWKS: rotation, cooldown, outages ───────────────────────


class _JwksServer:
    """Local HTTP stand-in for Cloudflare's /cdn-cgi/access/certs."""

    def __init__(self):
        self.hits = 0
        self.mode = "ok"
        self.body = {"keys": []}
        server = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self):
                server.hits += 1
                if server.mode == "500":
                    self.send_response(500)
                    self.end_headers()
                    return
                if server.mode == "html":
                    payload, ctype = b"<html>oops</html>", "text/html"
                else:
                    payload, ctype = json.dumps(server.body).encode(), "application/json"
                self.send_response(200)
                self.send_header("Content-Type", ctype)
                self.end_headers()
                self.wfile.write(payload)

            def log_message(self, *args):
                pass

        self.httpd = HTTPServer(("127.0.0.1", 0), Handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_port}/cdn-cgi/access/certs"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


@pytest.fixture
def jwks_server():
    s = _JwksServer()
    yield s
    s.close()


class _Clock:
    def __init__(self):
        self.now = 1000.0

    def monotonic(self):
        return self.now


@pytest.fixture
def clock(monkeypatch):
    c = _Clock()
    monkeypatch.setattr(jwt.jwks_client, "time", c)
    return c


def _remote_verifier(url):
    return AccessVerifier(AccessConfig(CF_ISSUER, TEST_AUD, None), jwks_url=url)


def _cf_token(key, kid):
    return make_token(key, kid=kid, iss=CF_ISSUER)


def test_kid_rotation_refetch_and_cooldown(jwks_server, clock):
    key_a, jwk_a = make_keypair("a")
    key_b, jwk_b = make_keypair("b")
    jwks_server.body = {"keys": [jwk_a]}
    verifier = _remote_verifier(jwks_server.url)

    assert verifier.verify(_cf_token(key_a, "a"))["email"] == "user@example.com"
    assert jwks_server.hits == 1

    jwks_server.body = {"keys": [jwk_a, jwk_b]}
    clock.now += 5
    with pytest.raises(AccessTokenInvalid):
        verifier.verify(_cf_token(key_b, "b"))
    assert jwks_server.hits == 1  # inside the 30 s cooldown: no refetch

    clock.now += 26  # t+31 s
    assert verifier.verify(_cf_token(key_b, "b"))["email"] == "user@example.com"
    assert jwks_server.hits == 2

    clock.now += 4
    junk_key, _ = make_keypair("junk")
    for i in range(5):
        with pytest.raises(AccessTokenInvalid):
            verifier.verify(_cf_token(junk_key, f"junk-{i}"))
    assert jwks_server.hits == 2


@pytest.mark.parametrize("mode", ["500", "refused", "html", "empty"])
def test_jwks_failures_are_503(jwks_server, data_file, signing_key, mode):
    url = jwks_server.url
    if mode == "refused":
        jwks_server.close()
    elif mode == "empty":
        jwks_server.body = {"keys": []}
    else:
        jwks_server.mode = mode
    app = create_app()
    app.extensions["access_verifier"] = _remote_verifier(url)
    with app.test_client() as c:
        resp = _get(c, ENTRIES, _cf_token(signing_key, "test-1"))
    assert resp.status_code == 503
    assert resp.get_json() == {"error": "Auth keys unavailable"}
    if mode == "refused":
        jwks_server.close = lambda: None  # already closed


def test_check_keys_returns_count(jwks_server, access_keys):
    assert AccessVerifier(AccessConfig("http://test-access.localhost", TEST_AUD, access_keys[1])).check_keys() == 1
    _, jwk_a = make_keypair("a")
    _, jwk_b = make_keypair("b")
    jwks_server.body = {"keys": [jwk_a, jwk_b]}
    assert _remote_verifier(jwks_server.url).check_keys() == 2


def test_check_keys_unavailable(jwks_server):
    jwks_server.mode = "500"
    with pytest.raises(AccessKeysUnavailable):
        _remote_verifier(jwks_server.url).check_keys()
