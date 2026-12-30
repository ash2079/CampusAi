import os, time, requests
from urllib.parse import urlencode
import jwt
from services.auth_service import db, SECRET
from services.records_service import _fernet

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

def gmail_context(user_id):
    tok = _access(user_id, "gmail")
    if not tok:
        return ""
    base = "https://gmail.googleapis.com/gmail/v1/users/me/messages"
    out = []
    for m in _get(tok, base, q="from:mitwpu.edu.in newer_than:14d", maxResults=10).get("messages", []):
        d = _get(tok, f"{base}/{m['id']}", format="metadata", metadataHeaders=["Subject", "From", "Date"])
        h = {x["name"]: x["value"] for x in d["payload"]["headers"]}
        out.append(f"{h.get('Date')} | {h.get('From')} | {h.get('Subject')} | {d.get('snippet')}")
    return "### College email\n" + "\n".join(out)

def classroom_context(user_id):
    tok = _access(user_id, "classroom")
    if not tok:
        return ""
    base = "https://classroom.googleapis.com/v1/courses"
    out = []
    for c in _get(tok, base, studentId="me", courseStates="ACTIVE").get("courses", []):
        url = f"{base}/{c['id']}/courseWork"
        subs = _get(tok, url + "/-/studentSubmissions", userId="me").get("studentSubmissions", [])
        state = {s["courseWorkId"]: s["state"] for s in subs}
        for w in _get(tok, url, orderBy="dueDate desc", pageSize=10).get("courseWork", []):
            d, t = w.get("dueDate"), w.get("dueTime", {})
            due = f"{d['year']}-{d['month']:02}-{d['day']:02} {t.get('hours', 0):02}:{t.get('minutes', 0):02} UTC" if d else "none"
            out.append(f"{c['name']} | {w['title']} | due {due} | {state.get(w['id'], 'UNKNOWN')}")
    return "### Classroom\n" + "\n".join(out)