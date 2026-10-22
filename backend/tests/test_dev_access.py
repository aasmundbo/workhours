"""Tests for the local dev Access token tooling (backend/scripts/dev_access.py)."""

import os
import subprocess
import sys
from pathlib import Path

import pytest

from access_auth import AccessConfig, AccessTokenInvalid, AccessVerifier
from access_helpers import TEST_AUD, TEST_ISSUER

BACKEND = Path(__file__).resolve().parents[1]
SCRIPT = BACKEND / "scripts" / "dev_access.py"
sys.path.insert(0, str(BACKEND / "scripts"))

import dev_access  # noqa: E402


def _run(*args):
    return subprocess.run([sys.executable, str(SCRIPT), *args], capture_output=True, text=True)


def test_dev_token_verifies_only_against_dev_config(tmp_path):
    assert _run("init", "--dir", str(tmp_path)).returncode == 0
    jwks = str(tmp_path / "dev-jwks.json")
    assert oct(os.stat(tmp_path / "dev-access-key.pem").st_mode & 0o777) == "0o600"

    result = _run("token", "--dir", str(tmp_path))
    assert result.returncode == 0
    token = result.stdout.strip()

    claims = AccessVerifier(AccessConfig("http://dev-access.localhost", "workhours-dev", jwks)).verify(token)
    assert claims["email"] == "dev@localhost"

    with pytest.raises(AccessTokenInvalid):
        AccessVerifier(AccessConfig(TEST_ISSUER, TEST_AUD, jwks)).verify(token)


def test_init_refuses_to_overwrite_without_force(tmp_path):
    assert _run("init", "--dir", str(tmp_path)).returncode == 0
    key_before = (tmp_path / "dev-access-key.pem").read_bytes()

    assert _run("init", "--dir", str(tmp_path)).returncode != 0
    assert (tmp_path / "dev-access-key.pem").read_bytes() == key_before


def test_default_dir_is_repo_root_data_dev():
    repo_root = BACKEND.parent
    assert dev_access.DEFAULT_DIR == repo_root / "data-dev"
    assert BACKEND not in dev_access.DEFAULT_DIR.parents
