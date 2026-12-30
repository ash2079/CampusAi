"""Accounts and tokens. Separate DB from the session store: accounts persist, portal data does not."""
import os, sqlite3, time, uuid
from contextlib import contextmanager
from functools import wraps

import jwt
from flask import request, jsonify, g
from werkzeug.security import generate_password_hash, check_password_hash

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "accounts.db")
SECRET = os.getenv("JWT_SECRET")
if not SECRET:
    raise RuntimeError("Set JWT_SECRET in .env (python -c \"import secrets;print(secrets.token_hex(32))\")")
WEB_TTL = 60 * 60            # web login token: 1 hour
EXT_TTL = 7 * 24 * 60 * 60   # extension pairing token: 7 days, revocable


@contextmanager
def db():
    c = sqlite3.connect(DB_PATH)
    c.execute("CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT, pw_hash TEXT NOT NULL, created_at REAL NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS pairings (jti TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at REAL NOT NULL, revoked INTEGER NOT NULL DEFAULT 0)")
    c.execute("CREATE TABLE IF NOT EXISTS consents (user_id TEXT NOT NULL, feature TEXT NOT NULL, granted INTEGER NOT NULL, updated_at REAL NOT NULL, PRIMARY KEY (user_id, feature))")
    c.execute("CREATE TABLE IF NOT EXISTS consent_log (user_id TEXT NOT NULL, feature TEXT NOT NULL, granted INTEGER NOT NULL, at REAL NOT NULL)")
    c.execute("CREATE TABLE IF NOT EXISTS records (user_id TEXT NOT NULL, entity TEXT NOT NULL, ext_id TEXT NOT NULL, source TEXT NOT NULL, payload TEXT NOT NULL, item_date TEXT, synced_at REAL NOT NULL, PRIMARY KEY (user_id, entity, source, ext_id))")
    c.execute("CREATE TABLE IF NOT EXISTS google_tokens (user_id TEXT, feature TEXT, token TEXT, PRIMARY KEY (user_id, feature))")
    c.execute("CREATE TABLE IF NOT EXISTS classroom_overrides (user_id TEXT NOT NULL, item_id TEXT NOT NULL, status TEXT, hidden INTEGER NOT NULL, PRIMARY KEY (user_id, item_id))")
    try:
        yield c
        c.commit()
    finally:
        c.close()


def create_user(email, name, password):
    uid = str(uuid.uuid4())
    try:
        with db() as c:
            c.execute("INSERT INTO users VALUES (?,?,?,?,?)", (uid, email, name, generate_password_hash(password), time.time()))
    except sqlite3.IntegrityError:
        return None
    return uid


def verify_user(email, password):
    with db() as c:
        r = c.execute("SELECT id, name, pw_hash FROM users WHERE email=?", (email,)).fetchone()
    if r and check_password_hash(r[2], password):
        return {"id": r[0], "name": r[1], "email": email}
    return None


def make_token(user_id, kind, jti=None):
    ttl = WEB_TTL if kind == "web" else EXT_TTL
    payload = {"sub": user_id, "kind": kind, "exp": int(time.time()) + ttl}
    if jti:
        payload["jti"] = jti
    return jwt.encode(payload, SECRET, algorithm="HS256")


def create_pairing(user_id):
    revoke_pairings(user_id)  # one paired extension per account
    jti = str(uuid.uuid4())
    with db() as c:
        c.execute("INSERT INTO pairings VALUES (?,?,?,0)", (jti, user_id, time.time()))
    return make_token(user_id, "ext", jti)


def revoke_pairings(user_id):
    with db() as c:
        c.execute("UPDATE pairings SET revoked=1 WHERE user_id=?", (user_id,))


def _active(jti):
    with db() as c:
        r = c.execute("SELECT revoked FROM pairings WHERE jti=?", (jti,)).fetchone()
    return bool(r) and not r[0]


def require_auth(kinds=("web", "ext"), optional=False):
    def deco(f):
        @wraps(f)
        def wrapper(*a, **kw):
            h = request.headers.get("Authorization", "")
            if not h and optional:
                g.user_id, g.kind = "", "guest"
                return f(*a, **kw)
            if not h.startswith("Bearer "):
                return jsonify(error="Missing token"), 401
            try:
                p = jwt.decode(h[7:], SECRET, algorithms=["HS256"])
            except jwt.PyJWTError:
                return jsonify(error="Invalid or expired token"), 401
            if p.get("kind") not in kinds:
                return jsonify(error="Token not allowed here"), 403
            if p["kind"] == "ext" and not _active(p.get("jti")):
                return jsonify(error="Pairing revoked"), 401
            g.user_id, g.kind = p["sub"], p["kind"]
            return f(*a, **kw)
        return wrapper
    return deco


def verify_password(user_id, password):
    with db() as c:
        r = c.execute("SELECT pw_hash FROM users WHERE id=?", (user_id,)).fetchone()
    return bool(r) and check_password_hash(r[0], password)


def delete_user(user_id):
    with db() as c:
        for t in ("records", "consent_log", "consents", "pairings", "google_tokens", "classroom_overrides"):
            c.execute(f"DELETE FROM {t} WHERE user_id=?", (user_id,))
        c.execute("DELETE FROM users WHERE id=?", (user_id,))
