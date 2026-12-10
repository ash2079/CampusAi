from flask import Blueprint, request, jsonify, g
from services import auth_service as auth

auth_bp = Blueprint("auth", __name__)


def _body():
    return request.get_json(silent=True) or {}


@auth_bp.post("/api/auth/signup")
def signup():
    b = _body()
    email, pw = str(b.get("email", "")).strip().lower(), str(b.get("password", ""))
    name = str(b.get("name", "")).strip()[:80]
    if "@" not in email or len(pw) < 8:
        return jsonify(error="Enter a valid email and a password of 8+ characters"), 400
    uid = auth.create_user(email, name, pw)
    if not uid:
        return jsonify(error="An account with this email already exists"), 409
    return jsonify(token=auth.make_token(uid, "web"), user={"email": email, "name": name}), 201


@auth_bp.post("/api/auth/login")
def login():
    b = _body()
    user = auth.verify_user(str(b.get("email", "")).strip().lower(), str(b.get("password", "")))
    if not user:
        return jsonify(error="Invalid email or password"), 401
    return jsonify(token=auth.make_token(user["id"], "web"), user={"email": user["email"], "name": user["name"]})


@auth_bp.post("/api/auth/pair")
@auth.require_auth(("web",))   # an extension token cannot mint more tokens
def pair():
    return jsonify(token=auth.create_pairing(g.user_id))


@auth_bp.delete("/api/auth/pair")
@auth.require_auth(("web",))
def unpair():
    auth.revoke_pairings(g.user_id)
    return jsonify(revoked=True)
