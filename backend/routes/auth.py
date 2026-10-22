"""Auth status route. Sign-in itself happens at Cloudflare Access."""

from flask import Blueprint, g, jsonify

auth_bp = Blueprint("auth", __name__)


@auth_bp.get("/api/auth/status")
def status():
    # Only reachable with a verified Access token (see app.require_auth).
    return jsonify({"authenticated": True, "email": g.access_email})
