"""Flask application for Work Hours Tracker."""

import os

from flask import Flask, g, jsonify, request, send_from_directory

from access_auth import ACCESS_HEADER, AccessKeysUnavailable, AccessTokenInvalid, AccessVerifier, load_access_config
from routes.auth import auth_bp
from routes.entries import entries_bp
from routes.off_days import off_days_bp
from routes.stats import stats_bp

# Settings from the removed password login. Still present in an old .env they
# do nothing, but say so loudly rather than silently ignoring them.
_OBSOLETE_AUTH_VARS = ("DISABLE_AUTH", "SECRET_KEY", "APP_PASSWORD_HASH")


def create_app() -> Flask:
    access_config = load_access_config(os.environ)

    app = Flask(__name__, static_folder="/app/frontend/dist", static_url_path="/")

    obsolete = [name for name in _OBSOLETE_AUTH_VARS if name in os.environ]
    if obsolete:
        app.logger.warning(
            "Ignoring obsolete auth settings (authentication is always enforced via Cloudflare Access): %s",
            ", ".join(obsolete),
        )

    app.extensions["access_verifier"] = AccessVerifier(access_config)

    app.register_blueprint(auth_bp)
    app.register_blueprint(entries_bp)
    app.register_blueprint(off_days_bp)
    app.register_blueprint(stats_bp)

    @app.before_request
    def require_auth():
        if not request.path.startswith("/api/"):
            return None
        token = request.headers.get(ACCESS_HEADER)
        if not token:
            return jsonify({"error": "Unauthorized"}), 401
        try:
            claims = app.extensions["access_verifier"].verify(token)
        except AccessKeysUnavailable:
            app.logger.error("Cloudflare Access signing keys unavailable", exc_info=True)
            return jsonify({"error": "Auth keys unavailable"}), 503
        except AccessTokenInvalid:
            return jsonify({"error": "Unauthorized"}), 401
        g.access_email = claims["email"]
        return None

    @app.route("/")
    @app.route("/<path:path>")
    def serve_frontend(path=""):
        try:
            return send_from_directory(app.static_folder, path)
        except Exception:
            return send_from_directory(app.static_folder, "index.html")

    return app
