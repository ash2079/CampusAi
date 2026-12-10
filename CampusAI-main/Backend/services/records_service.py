"""Opt-in storage of STRUCTURED portal data. Raw pages, HTML and tokens never come through here.
Payloads are encrypted at rest (Fernet, key from DATA_KEY). Nothing is written without consent."""
import json, os, time
from cryptography.fernet import Fernet
from services.auth_service import db

_KEY = os.getenv("DATA_KEY")
if not _KEY:
    raise RuntimeError('Set DATA_KEY in .env (python -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())")')
_fernet = Fernet(_KEY)

ENTITIES = {"fees", "assignments", "notices", "timetable", "attendance", "grades"}
FEATURES = {"persist_portal_data", "calendar", "gmail", "classroom"}
RETENTION_SECONDS = 90 * 24 * 3600   # delete records not refreshed for 90 days
MAX_RECORDS, MAX_RECORD_BYTES = 200, 8000


def set_consent(user_id, feature, granted):
    now = time.time()
    with db() as c:
        c.execute("INSERT OR REPLACE INTO consents VALUES (?,?,?,?)", (user_id, feature, int(granted), now))
        c.execute("INSERT INTO consent_log VALUES (?,?,?,?)", (user_id, feature, int(granted), now))
    if feature == "persist_portal_data" and not granted:
        delete_records(user_id)   # withdrawing consent erases what was stored under it


def get_consents(user_id):
    out = {f: False for f in FEATURES}
    with db() as c:
        for f, g in c.execute("SELECT feature, granted FROM consents WHERE user_id=?", (user_id,)):
            if f in out:
                out[f] = bool(g)
    return out


def is_granted(user_id, feature):
    return get_consents(user_id).get(feature, False)


def upsert_records(user_id, items, source="portal"):
    """items: [{entity, ext_id, date?, data:{...}}]. Invalid items are skipped. Returns the number stored."""
    n, now = 0, time.time()
    with db() as c:
        for it in (items or [])[:MAX_RECORDS]:
            if not isinstance(it, dict) or it.get("entity") not in ENTITIES or not isinstance(it.get("data"), dict):
                continue
            ext_id = str(it.get("ext_id", ""))[:200]
            blob = json.dumps(it["data"])
            if not ext_id or len(blob) > MAX_RECORD_BYTES:
                continue
            c.execute("INSERT OR REPLACE INTO records VALUES (?,?,?,?,?,?,?)",
                      (user_id, it["entity"], ext_id, source, _fernet.encrypt(blob.encode()).decode(),
                       str(it.get("date", ""))[:10] or None, now))
            n += 1
    purge_stale()
    return n


def list_records(user_id, entity=None):
    q, args = "SELECT entity, ext_id, source, item_date, payload, synced_at FROM records WHERE user_id=?", [user_id]
    if entity:
        q += " AND entity=?"; args.append(entity)
    with db() as c:
        rows = c.execute(q + " ORDER BY item_date", args).fetchall()
    return [{"entity": e, "ext_id": i, "source": s, "date": d, "data": json.loads(_fernet.decrypt(p.encode())), "synced_at": t}
            for e, i, s, d, p, t in rows]


def delete_records(user_id):
    with db() as c:
        return c.execute("DELETE FROM records WHERE user_id=?", (user_id,)).rowcount


def purge_stale():
    with db() as c:
        c.execute("DELETE FROM records WHERE synced_at < ?", (time.time() - RETENTION_SECONDS,))
