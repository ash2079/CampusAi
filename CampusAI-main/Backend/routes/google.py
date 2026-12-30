from flask import Blueprint, request, jsonify, g
from services import google_service as gs, records_service as rec, overrides_service
from services.auth_service import require_auth

google_bp = Blueprint("google", __name__)

@google_bp.get("/api/google/status")
@require_auth(("web",))
def status():
    return jsonify(connected=gs.connected(g.user_id))

@google_bp.get("/api/google/classroom/assignments")
@require_auth(("web",))
def assignments():
    if not rec.is_granted(g.user_id, "classroom"):
        return jsonify(connected=False, assignments=[], failed=[])
    try:
        return jsonify(gs.classroom_assignments(g.user_id))
    except gs.ClassroomError as e:
        return jsonify(error=str(e)), 502
    
@google_bp.get("/api/google/gmail/messages")
@require_auth(("web",))
def mail():
    if not rec.is_granted(g.user_id, "gmail"):
        return jsonify(connected=False, messages=[])
    try:
        r = gs.gmail_messages(g.user_id)
    except gs.GmailError as e:
        return jsonify(error=str(e)), 502
    for m in r["messages"]:
        m.pop("body")   # the list shows snippets only
    return jsonify(r)

@google_bp.put("/api/google/classroom/overrides")
@require_auth(("web",))
def override():
    b = request.get_json(silent=True) or {}
    try:
        overrides_service.save(g.user_id, b.get("id"), b.get("status"), b.get("hidden"))
    except ValueError as e:
        return jsonify(error=str(e)), 400
    return jsonify(ok=True)   
 
@google_bp.get("/api/google/<feature>/connect")
@require_auth(("web",))
def connect(feature):
    if feature not in gs.SCOPES or not rec.is_granted(g.user_id, feature):
        return jsonify(error="Consent required"), 403
    return jsonify(url=gs.auth_url(g.user_id, feature))

@google_bp.post("/api/google/finish")
@require_auth(("web",))
def finish():
    b = request.get_json(silent=True) or {}
    try:
        return jsonify(feature=gs.finish(g.user_id, b.get("code"), b.get("state", "")))
    except Exception as e:
        return jsonify(error=str(e)), 400

@google_bp.delete("/api/google/<feature>")
@require_auth(("web",))
def remove(feature):
    gs.disconnect(g.user_id, feature)
    rec.set_consent(g.user_id, feature, False)
    return jsonify(ok=True)