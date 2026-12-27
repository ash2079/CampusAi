"""Session-scoped store (SQLite). Rows are keyed by session id, owned by one user, and DELETED on purge."""
import json
import re
import sqlite3
import time
import os
from contextlib import contextmanager

DB_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "session_data.db")
SESSION_TTL_SECONDS = 2 * 60 * 60   # safety net: purge sessions idle for 2 hours
MAX_PAGES_PER_SESSION = 80          # keep only the newest N captured items per session
MAX_CONTEXT_CHARS = 30000
_UUID_RE = re.compile(r"^[0-9a-fA-F-]{36}$")


@contextmanager
def _conn():
    conn = sqlite3.connect(DB_PATH)
    conn.execute("PRAGMA secure_delete=ON")   # overwrite deleted bytes so purges are real
    conn.execute(
        """CREATE TABLE IF NOT EXISTS session_data (
               session_id TEXT NOT NULL, page_key TEXT NOT NULL, payload TEXT NOT NULL,
               updated_at REAL NOT NULL, user_id TEXT NOT NULL DEFAULT '',
               PRIMARY KEY (session_id, page_key))"""
    )
    if "user_id" not in [r[1] for r in conn.execute("PRAGMA table_info(session_data)")]:
        conn.execute("ALTER TABLE session_data ADD COLUMN user_id TEXT NOT NULL DEFAULT ''")
    try:
        yield conn
        conn.commit()
    finally:
        conn.close()


def valid_session_id(session_id: str) -> bool:
    return bool(session_id) and bool(_UUID_RE.match(session_id))


def purge_expired():
    with _conn() as conn:
        conn.execute("""DELETE FROM session_data WHERE session_id IN (
        SELECT session_id FROM session_data
        GROUP BY session_id HAVING MAX(updated_at) < ?)""",
        (time.time() - SESSION_TTL_SECONDS,))


def save_page(session_id: str, page_key: str, payload: dict, user_id: str) -> bool:
    """Returns False if the session belongs to someone else."""
    purge_expired()
    with _conn() as conn:
        owner = conn.execute("SELECT user_id FROM session_data WHERE session_id = ? LIMIT 1", (session_id,)).fetchone()
        if owner and owner[0] != user_id:
            return False
        conn.execute(
            "INSERT OR REPLACE INTO session_data (session_id, page_key, payload, updated_at, user_id) VALUES (?, ?, ?, ?, ?)",
            (session_id, page_key, json.dumps(payload), time.time(), user_id),
        )
        conn.execute(
            """DELETE FROM session_data
               WHERE session_id = ? AND page_key NOT IN (
                   SELECT page_key FROM session_data
                   WHERE session_id = ? ORDER BY updated_at DESC LIMIT ?)""",
            (session_id, session_id, MAX_PAGES_PER_SESSION),
        )
    return True


def purge_session(session_id: str, user_id: str) -> int:
    with _conn() as conn:
        return conn.execute("DELETE FROM session_data WHERE session_id = ? AND user_id = ?", (session_id, user_id)).rowcount


def purge_user(user_id: str) -> int:
    with _conn() as conn:
        return conn.execute("DELETE FROM session_data WHERE user_id = ?", (user_id,)).rowcount


def get_context(session_id: str, user_id: str) -> str:
    """All captured data of this user's session as one text block for the Gemini prompt (newest first)."""
    with _conn() as conn:
        rows = conn.execute(
            "SELECT payload FROM session_data WHERE session_id = ? AND user_id = ? ORDER BY updated_at DESC",
            (session_id, user_id),
        ).fetchall()
    parts = []
    for (raw,) in rows:
        p = json.loads(raw)
        if p.get("kind") == "api":
            parts.append(f"### Portal data from {p.get('url')} (captured {p.get('scraped_at')})\n{p.get('text', '')}")
        else:
            parts.append(
                f"### Page: {p.get('title')} (scraped {p.get('scraped_at')})\n"
                + (f"Structured data: {json.dumps(p['template'])}\n" if p.get("template") else "")
                + (f"Tables: {json.dumps(p['tables'])}\n" if p.get("tables") else "")
                + f"Page text: {p.get('text', '')}"
            )
    return "\n\n".join(parts)[:MAX_CONTEXT_CHARS]

def _claim(conn, session_id, user_id):
    if user_id:
        conn.execute("UPDATE session_data SET user_id=? WHERE session_id=? AND user_id=''",
                     (user_id, session_id))
