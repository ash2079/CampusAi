import os, time, requests
from urllib.parse import urlencode
import jwt
from services.auth_service import db, SECRET
from services.records_service import _fernet
from services import overrides_service
from datetime import datetime, timedelta, timezone
import base64
from concurrent.futures import ThreadPoolExecutor
from html import unescape


P = "https://www.googleapis.com/auth/"
SCOPES = {
    "gmail": [P + "gmail.readonly"],
    "classroom": [P + "classroom.courses.readonly", P + "classroom.coursework.me.readonly"],
}
TOKEN_URL = "https://oauth2.googleapis.com/token"

def _db_exec(sql, args=()):
    with db() as c:
        c.execute("CREATE TABLE IF NOT EXISTS google_tokens (user_id TEXT, feature TEXT, token TEXT, PRIMARY KEY (user_id, feature))")
        return c.execute(sql, args).fetchall()

def auth_url(user_id, feature):
    state = jwt.encode({"sub": user_id, "f": feature, "kind": "oauth", "exp": int(time.time()) + 600}, SECRET, algorithm="HS256")
    return "https://accounts.google.com/o/oauth2/v2/auth?" + urlencode({
        "client_id": os.getenv("GOOGLE_CLIENT_ID"), "redirect_uri": os.getenv("GOOGLE_REDIRECT_URI"),
        "response_type": "code", "scope": " ".join(SCOPES[feature]),
        "access_type": "offline", "prompt": "consent", "state": state})

def _token(**data):
    data.update(client_id=os.getenv("GOOGLE_CLIENT_ID"), client_secret=os.getenv("GOOGLE_CLIENT_SECRET"))
    return requests.post(TOKEN_URL, data=data, timeout=20).json()

def finish(user_id, code, state):
    s = jwt.decode(state, SECRET, algorithms=["HS256"])
    if s.get("kind") != "oauth" or s["sub"] != user_id:
        raise ValueError("State mismatch")
    t = _token(code=code, grant_type="authorization_code", redirect_uri=os.getenv("GOOGLE_REDIRECT_URI"))
    if "refresh_token" not in t:
        raise ValueError(f"Token error: {t.get('error')} {t.get('error_description', '')}")
    granted = set(t.get("scope", "").split())
    # Google sometimes reports the coursework permission under this other name
    if P + "classroom.student-submissions.me.readonly" in granted:
        granted.add(P + "classroom.coursework.me.readonly")
    missing = set(SCOPES[s["f"]]) - granted
    if missing:
        raise ValueError("Missing: " + ", ".join(x.rsplit("/", 1)[1] for x in missing))
    _db_exec("INSERT OR REPLACE INTO google_tokens VALUES (?,?,?)",
             (user_id, s["f"], _fernet.encrypt(t["refresh_token"].encode()).decode()))
    return s["f"]

def connected(user_id):
    return [r[0] for r in _db_exec("SELECT feature FROM google_tokens WHERE user_id=?", (user_id,))]

def disconnect(user_id, feature):
    rows = _db_exec("SELECT token FROM google_tokens WHERE user_id=? AND feature=?", (user_id, feature))
    _db_exec("DELETE FROM google_tokens WHERE user_id=? AND feature=?", (user_id, feature))
    if rows and not connected(user_id):   # revoking removes the whole Google grant
        requests.post("https://oauth2.googleapis.com/revoke", data={"token": _fernet.decrypt(rows[0][0].encode()).decode()}, timeout=20)

def _access(user_id, feature):
    rows = _db_exec("SELECT token FROM google_tokens WHERE user_id=? AND feature=?", (user_id, feature))
    if not rows:
        return None
    t = _token(grant_type="refresh_token", refresh_token=_fernet.decrypt(rows[0][0].encode()).decode())
    if t.get("error") == "invalid_grant":
        _db_exec("DELETE FROM google_tokens WHERE user_id=? AND feature=?", (user_id, feature))
    return t.get("access_token")

def _get(token, url, **params):
    r = requests.get(url, headers={"Authorization": f"Bearer {token}"}, params=params, timeout=20)
    r.raise_for_status()
    return r.json()

GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me"
MAIL_QUERY = "from:mitwpu.edu.in newer_than:14d"
MAIL_LIMIT, CHAT_MAILS, CHAT_BODY_CHARS = 25, 10, 1500

class GmailError(Exception):
    pass

def _plain_text(part):
    """First text/plain body in the message tree, or "" (the snippet is used instead)."""
    if part.get("filename"):
        return ""   # attachments are never read
    if part.get("mimeType") == "text/plain":
        data = part.get("body", {}).get("data", "")
        return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4)).decode("utf-8", "replace")
    return next(filter(None, map(_plain_text, part.get("parts", []))), "")

def _mail(token, message_id, account):
    d = _get(token, f"{GMAIL}/messages/{message_id}", format="full")
    h = {x["name"].lower(): x["value"] for x in d["payload"].get("headers", [])}
    return {"id": d["id"], "from": h.get("from", ""), "subject": h.get("subject") or "(no subject)",
            "time": int(d["internalDate"]), "snippet": unescape(d.get("snippet", "")),
            "unread": "UNREAD" in d.get("labelIds", []), "body": _plain_text(d["payload"]),
            "link": f"https://mail.google.com/mail/?{urlencode({'authuser': account})}#all/{d['threadId']}"}

def gmail_messages(user_id, limit=MAIL_LIMIT):
    """Recent college mail, newest first. Fetched live, never stored."""
    if "gmail" not in connected(user_id):
        return {"connected": False, "messages": []}
    try:
        tok = _access(user_id, "gmail")
        if not tok:
            raise GmailError("Google sign-in failed. Reconnect Gmail.")
        account = _get(tok, f"{GMAIL}/profile")["emailAddress"]
        ids = [m["id"] for m in _get(tok, f"{GMAIL}/messages", q=MAIL_QUERY, maxResults=limit).get("messages", [])]
        with ThreadPoolExecutor(max_workers=5) as pool:
            mails = list(pool.map(lambda i: _mail(tok, i, account), ids))
    except requests.RequestException as e:
        print("[gmail]", e)
        raise GmailError("Could not reach Gmail.") from e
    return {"connected": True, "messages": mails}

def gmail_context(user_id):
    r = gmail_messages(user_id, CHAT_MAILS)
    if not r["connected"]:
        return ""
    out = ["### College email from the last 14 days (newest 10 at most)"]
    for m in r["messages"]:
        when = datetime.fromtimestamp(m["time"] / 1000, IST).strftime("%d %b %Y %H:%M IST")
        text = (m["body"] or m["snippet"]).strip()[:CHAT_BODY_CHARS]
        out.append(f"{when} | {m['from']} | {m['subject']}\n{text}")
    return "\n\n".join(out)

IST = timezone(timedelta(hours=5, minutes=30))   # fixed offset: India has no daylight saving
DONE = {"TURNED_IN", "RETURNED"}
MAX_CONTEXT_ITEMS = 200

class ClassroomError(Exception):
    pass

def _pages(token, url, key, **params):
    while True:
        data = _get(token, url, **params)
        yield from data.get(key, [])
        if not data.get("nextPageToken"):
            return
        params["pageToken"] = data["nextPageToken"]

def _due_ist(work):
    d, t = work.get("dueDate"), work.get("dueTime", {})
    if not d:
        return None
    utc = datetime(d["year"], d["month"], d["day"], t.get("hours", 0), t.get("minutes", 0), tzinfo=timezone.utc)
    return utc.astimezone(IST).isoformat()

def classroom_assignments(user_id):
    """All coursework of active courses. A course that fails is listed in `failed`, not dropped silently."""
    if "classroom" not in connected(user_id):
        return {"connected": False, "assignments": [], "failed": []}
    tok = _access(user_id, "classroom")
    if not tok:
        raise ClassroomError("Google sign-in failed. Reconnect Classroom.")
    base = "https://classroom.googleapis.com/v1/courses"
    try:
        courses = list(_pages(tok, base, "courses", studentId="me", courseStates="ACTIVE"))
    except requests.RequestException as e:
        raise ClassroomError("Could not reach Google Classroom.") from e
    items, failed = [], []
    for c in courses:
        url = f"{base}/{c['id']}/courseWork"
        try:
            subs = {s["courseWorkId"]: s for s in _pages(tok, url + "/-/studentSubmissions", "studentSubmissions", userId="me")}
            work = list(_pages(tok, url, "courseWork"))
        except requests.RequestException as e:
            print("[classroom]", c.get("name"), e)
            failed.append(c["name"])
            continue
        for w in work:
            sub = subs.get(w["id"], {})
            items.append({"id": f"{c['id']}:{w['id']}", "course": c["name"], "title": w["title"], "due": _due_ist(w),
                          "state": sub.get("state", "UNKNOWN"), "late": sub.get("late", False),
                          "link": w.get("alternateLink")})
    mine = overrides_service.get_all(user_id)
    for a in items:
        a.update(mine.get(a["id"], {"override": None, "hidden": False}))
    items.sort(key=lambda a: a["due"] or "9999")
    return {"connected": True, "assignments": items, "failed": failed}

def is_done(a):
    """The student's own choice wins over Classroom's state."""
    return a["override"] == "done" if a["override"] else a["state"] in DONE

def classroom_context(user_id):
    r = classroom_assignments(user_id)
    if not r["connected"]:
        return ""
    # pending first (newest deadlines first), then finished work
    items = sorted((a for a in r["assignments"] if not a["hidden"]), key=lambda a: a["due"] or "", reverse=True)
    items.sort(key=is_done)
    out = ["### Classroom (due times are IST)"]
    for a in items[:MAX_CONTEXT_ITEMS]:
        due = a["due"][:16].replace("T", " ") + " IST" if a["due"] else "none"
        out.append(f"{a['course']} | {a['title']} | due {due} | {'COMPLETED' if is_done(a) else 'NOT COMPLETED'}{' | late' if a['late'] else ''}")
    if len(items) > MAX_CONTEXT_ITEMS:
        out.append(f"{len(items) - MAX_CONTEXT_ITEMS} older items are not listed.")
    if r["failed"]:
        out.append(f"Could not load: {', '.join(r['failed'])}. Tell the student this list is incomplete.")
    return "\n".join(out)