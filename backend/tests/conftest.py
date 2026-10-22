"""Shared fixtures: every test runs against a local test Access trust anchor."""

import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
sys.path.insert(0, os.path.dirname(__file__))

import storage
from access_helpers import TEST_AUD, TEST_ISSUER, make_keypair, make_token, write_jwks
from app import create_app

ACCESS_HEADER = "Cf-Access-Jwt-Assertion"


@pytest.fixture(scope="session")
def access_keys(tmp_path_factory):
    key, jwk = make_keypair("test-1")
    path = tmp_path_factory.mktemp("jwks") / "jwks.json"
    write_jwks(path, jwk)
    return key, str(path)


@pytest.fixture(autouse=True)
def access_env(monkeypatch, access_keys):
    monkeypatch.setenv("CF_ACCESS_ISSUER", TEST_ISSUER)
    monkeypatch.setenv("CF_ACCESS_AUD", TEST_AUD)
    monkeypatch.setenv("CF_ACCESS_JWKS_FILE", access_keys[1])
    for name in ("DISABLE_AUTH", "SECRET_KEY", "APP_PASSWORD_HASH"):
        monkeypatch.delenv(name, raising=False)


@pytest.fixture
def signing_key(access_keys):
    return access_keys[0]


@pytest.fixture
def token(signing_key):
    return lambda **overrides: make_token(signing_key, **overrides)


@pytest.fixture
def data_file(tmp_path, monkeypatch):
    path = str(tmp_path / "hours.json")
    monkeypatch.setattr(storage, "DEFAULT_PATH", path)
    return path


@pytest.fixture
def access_client(data_file):
    """Auth enforced; sends no Access header unless the test adds one."""
    app = create_app()
    with app.test_client() as c:
        yield c
