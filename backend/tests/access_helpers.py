"""Helpers for minting Cloudflare Access-style JWTs in tests."""

import base64
import hashlib
import hmac
import json
import time
from pathlib import Path

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

TEST_ISSUER = "http://test-access.localhost"
TEST_AUD = "workhours-test"

# Pass as a claim override to remove that claim from the token entirely.
DROP = object()


def make_keypair(kid: str):
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(RSAAlgorithm.to_jwk(key.public_key()))
    jwk.update(kid=kid, alg="RS256", use="sig")
    return key, jwk


def write_jwks(path, *jwks) -> None:
    Path(path).write_text(json.dumps({"keys": list(jwks)}))


def default_claims(**overrides) -> dict:
    now = int(time.time())
    claims = {
        "iss": TEST_ISSUER,
        "aud": [TEST_AUD],
        "iat": now,
        "exp": now + 300,
        "email": "user@example.com",
        "type": "app",
    }
    for name, value in overrides.items():
        if value is DROP:
            claims.pop(name, None)
        else:
            claims[name] = value
    return claims


def make_token(private_key, kid="test-1", **claim_overrides) -> str:
    return jwt.encode(default_claims(**claim_overrides), private_key, algorithm="RS256", headers={"kid": kid})


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def raw_token(header: dict, claims: dict, signature: bytes = b"") -> str:
    """Assemble a JWT by hand, bypassing PyJWT's own refusal to build
    malformed or algorithm-confused tokens (e.g. HS256 keyed with an RSA
    public key, or a non-string kid)."""
    signing_input = _b64url(json.dumps(header).encode()) + "." + _b64url(json.dumps(claims).encode())
    return signing_input + "." + _b64url(signature)


def hs256_with_public_pem(public_pem: bytes, kid="test-1", **claim_overrides) -> str:
    """The classic RS256→HS256 confusion attack: HMAC-sign with the public key as the secret."""
    header = {"alg": "HS256", "typ": "JWT", "kid": kid}
    claims = default_claims(**claim_overrides)
    unsigned = raw_token(header, claims).rsplit(".", 1)[0]
    sig = hmac.new(public_pem, unsigned.encode(), hashlib.sha256).digest()
    return unsigned + "." + _b64url(sig)
