"""Cloudflare Access JWT verification.

Every /api/ request must carry the `Cf-Access-Jwt-Assertion` header that
Cloudflare Access adds after the user signs in. The token is accepted only
if it is RS256-signed by a key from the configured trust anchor and carries
this application's issuer and audience. See
docs/internal/AUTH_AND_PORT_HARDENING_PLAN.md (decisions D2-D4).

Exactly one trust anchor is active:
  - production: Cloudflare's JWKS endpoint for the team (issuer must be
    https://<team>.cloudflareaccess.com), fetched lazily and cached;
  - dev/test: a local JWKS file (CF_ACCESS_JWKS_FILE), allowed only with
    an http://<name>.localhost issuer so a dev key can never mint tokens
    that carry a real Cloudflare issuer.
"""

import re
from typing import Mapping, NamedTuple

import jwt
from jwt import PyJWKClient, PyJWKSet
from jwt.exceptions import PyJWKClientConnectionError, PyJWKClientError, PyJWKSetError, PyJWTError

ACCESS_HEADER = "Cf-Access-Jwt-Assertion"

_CLOUDFLARE_ISSUER = re.compile(r"https://[a-z0-9-]+\.cloudflareaccess\.com")
_DEV_ISSUER = re.compile(r"http://[a-z0-9-]+\.localhost")
_PLACEHOLDER = "change-me"
_LEEWAY_SECONDS = 60
_JWKS_CACHE_SECONDS = 3600
_JWKS_TIMEOUT_SECONDS = 5


class AccessConfig(NamedTuple):
    issuer: str
    audience: str
    jwks_file: str | None


class AccessTokenInvalid(Exception):
    """The request's token is missing, malformed, forged or expired (→ 401)."""


class AccessKeysUnavailable(Exception):
    """Signing keys could not be fetched or parsed (→ 503)."""


def load_access_config(environ: Mapping[str, str]) -> AccessConfig:
    """Validate Access settings, failing closed. Errors name the variable,
    never its value."""
    issuer = environ.get("CF_ACCESS_ISSUER", "")
    audience = environ.get("CF_ACCESS_AUD", "")
    jwks_file = environ.get("CF_ACCESS_JWKS_FILE") or None

    if not issuer or issuer == _PLACEHOLDER:
        raise RuntimeError("CF_ACCESS_ISSUER is required (e.g. https://<team>.cloudflareaccess.com).")
    if not audience or audience == _PLACEHOLDER:
        raise RuntimeError("CF_ACCESS_AUD is required (the Access application's AUD tag).")

    if jwks_file:
        if not _DEV_ISSUER.fullmatch(issuer):
            raise RuntimeError(
                "CF_ACCESS_JWKS_FILE is a dev/test trust anchor and may only be used with an "
                "http://<name>.localhost CF_ACCESS_ISSUER."
            )
        bar = "!" * 70
        print(
            f"\n{bar}\nDEV/TEST ACCESS TRUST ANCHOR — never in production.\n"
            "Tokens are verified against a local key file, not Cloudflare.\n"
            f"{bar}\n",
            flush=True,
        )
    elif not _CLOUDFLARE_ISSUER.fullmatch(issuer):
        raise RuntimeError("CF_ACCESS_ISSUER must be https://<team>.cloudflareaccess.com.")

    return AccessConfig(issuer, audience, jwks_file)


class AccessVerifier:
    def __init__(self, config: AccessConfig, jwks_url: str | None = None):
        self._config = config
        self._local_keys: dict[str, jwt.PyJWK] | None = None
        self._client: PyJWKClient | None = None
        if config.jwks_file:
            with open(config.jwks_file) as f:
                keyset = PyJWKSet.from_json(f.read())
            self._local_keys = {k.key_id: k for k in keyset.keys}
        else:
            # jwks_url is overridden only by tests; production derives it from the issuer.
            self._client = PyJWKClient(
                jwks_url or f"{config.issuer}/cdn-cgi/access/certs",
                cache_jwk_set=True,
                lifespan=_JWKS_CACHE_SECONDS,
                timeout=_JWKS_TIMEOUT_SECONDS,
            )

    def check_keys(self) -> int:
        """Load the signing keys now and return how many there are."""
        if self._local_keys is not None:
            return len(self._local_keys)
        try:
            return len(self._client.get_jwk_set().keys)
        except (PyJWKClientConnectionError, PyJWKSetError, ValueError) as e:
            raise AccessKeysUnavailable(str(e)) from e

    def verify(self, token: str) -> dict:
        try:
            kid = jwt.get_unverified_header(token).get("kid")
        except PyJWTError as e:
            raise AccessTokenInvalid("malformed token") from e
        if not isinstance(kid, str):
            raise AccessTokenInvalid("missing or non-string kid")

        key = self._signing_key(kid)

        try:
            claims = jwt.decode(
                token,
                key.key,
                algorithms=["RS256"],
                audience=self._config.audience,
                issuer=self._config.issuer,
                leeway=_LEEWAY_SECONDS,
                options={"require": ["exp", "iat", "iss", "aud"]},
            )
        except PyJWTError as e:
            raise AccessTokenInvalid(type(e).__name__) from e

        if claims.get("type") != "app":
            raise AccessTokenInvalid("not an Access application token")
        email = claims.get("email")
        if not isinstance(email, str) or not email:
            raise AccessTokenInvalid("token has no email")
        return claims

    def _signing_key(self, kid: str) -> jwt.PyJWK:
        if self._local_keys is not None:
            if kid not in self._local_keys:
                raise AccessTokenInvalid("unknown kid")
            return self._local_keys[kid]
        # Order matters: PyJWKClientConnectionError subclasses PyJWKClientError.
        try:
            return self._client.get_signing_key(kid)
        except (PyJWKClientConnectionError, PyJWKSetError, ValueError) as e:
            raise AccessKeysUnavailable(str(e)) from e
        except PyJWKClientError as e:
            raise AccessTokenInvalid("unknown kid") from e
