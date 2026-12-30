"""The student's own status / removed flag for Classroom items. Stores item ids only, no Classroom content."""
from services.auth_service import db

STATUSES = (None, "done", "pending")


def save(user_id, item_id, status, hidden):
    if not isinstance(item_id, str) or not 0 < len(item_id) <= 100 or status not in STATUSES or not isinstance(hidden, bool):
        raise ValueError("Invalid assignment update")
    with db() as c:
        if status is None and not hidden:   # back to what Classroom says: nothing to remember
            c.execute("DELETE FROM classroom_overrides WHERE user_id=? AND item_id=?", (user_id, item_id))
        else:
            c.execute("INSERT OR REPLACE INTO classroom_overrides VALUES (?,?,?,?)", (user_id, item_id, status, int(hidden)))


def get_all(user_id):
    with db() as c:
        rows = c.execute("SELECT item_id, status, hidden FROM classroom_overrides WHERE user_id=?", (user_id,)).fetchall()
    return {i: {"override": s, "hidden": bool(h)} for i, s, h in rows}