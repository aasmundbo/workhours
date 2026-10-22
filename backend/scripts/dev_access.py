"""Local stand-in for Cloudflare Access, for development only.

    uv run python scripts/dev_access.py init     # create dev key + JWKS
    uv run python scripts/dev_access.py token    # print a dev token

The backend verifies dev tokens with exactly the same code as production
tokens, against the JWKS written here (CF_ACCESS_JWKS_FILE). Dev tokens carry
a dev issuer and audience, so they are worthless against production. Keys
live in <repo>/data-dev (gitignored, and outside the backend's Docker build
context) so they can never be baked into an image.
"""

import argparse
import json
import os
import sys
import time
from pathlib import Path

import jwt
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa
from jwt.algorithms import RSAAlgorithm

DEFAULT_DIR = Path(__file__).resolve().parents[2] / "data-dev"
KEY_FILE = "dev-access-key.pem"
JWKS_FILE = "dev-jwks.json"
KID = "dev-1"
ISSUER = "http://dev-access.localhost"
AUDIENCE = "workhours-dev"
EMAIL = "dev@localhost"


def init(directory: Path, force: bool = False) -> None:
    key_path = directory / KEY_FILE
    if key_path.exists() and not force:
        sys.exit(f"{key_path} already exists; pass --force to replace it.")
    directory.mkdir(parents=True, exist_ok=True)

    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    pem = key.private_bytes(
        serialization.Encoding.PEM, serialization.PrivateFormat.PKCS8, serialization.NoEncryption()
    )
    fd = os.open(key_path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(pem)
    os.chmod(key_path, 0o600)

    jwk = json.loads(RSAAlgorithm.to_jwk(key.public_key()))
    jwk.update(kid=KID, alg="RS256", use="sig")
    (directory / JWKS_FILE).write_text(json.dumps({"keys": [jwk]}, indent=2))


def mint_token(key_path: str, days: int) -> str:
    key = serialization.load_pem_private_key(Path(key_path).read_bytes(), password=None)
    now = int(time.time())
    claims = {
        "iss": ISSUER,
        "aud": [AUDIENCE],
        "iat": now,
        "exp": now + days * 86400,
        "email": EMAIL,
        "type": "app",
    }
    return jwt.encode(claims, key, algorithm="RS256", headers={"kid": KID})


def main(argv=None) -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = parser.add_subparsers(dest="command", required=True)
    p_init = sub.add_parser("init", help="create the dev signing key and JWKS")
    p_init.add_argument("--dir", type=Path, default=DEFAULT_DIR)
    p_init.add_argument("--force", action="store_true")
    p_token = sub.add_parser("token", help="print a dev Access token")
    p_token.add_argument("--dir", type=Path, default=DEFAULT_DIR)
    p_token.add_argument("--days", type=int, default=30)
    args = parser.parse_args(argv)

    if args.command == "init":
        init(args.dir, args.force)
        print(f"Wrote {args.dir / KEY_FILE} and {args.dir / JWKS_FILE}", file=sys.stderr)
    else:
        print(mint_token(str(args.dir / KEY_FILE), args.days))


if __name__ == "__main__":
    main()
