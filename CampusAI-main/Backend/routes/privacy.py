from flask import Blueprint, request, jsonify, g
from services import auth_service as auth, records_service as rec, session_store

privacy_bp = Blueprint("privacy", __name__)


@privacy_bp.get("/api/consents")
@auth.require_auth(("web",))
def consents():
    return jsonify(rec.get_consents(g.user_id))


@privacy_bp.put("/api/consents/<feature>")
@auth.require_auth(("web",))
def set_consent(feature):
    if feature not in rec.FEATURES:
        return jsonify(error="Unknown feature"), 404
    granted = (request.get_json(silent=True) or {}).get("granted")
    if not isinstance(granted, bool):
        return jsonify(error="'granted' must be true or false"), 400
    rec.set_consent(g.user_id, feature, granted)
    return jsonify(rec.get_consents(g.user_id))


@privacy_bp.get("/api/records")
@auth.require_auth(("web",))
def records():
    entity = request.args.get("entity")
    if entity and entity not in rec.ENTITIES:
        return jsonify(error="Unknown entity"), 400
    return jsonify(records=rec.list_records(g.user_id, entity))


@privacy_bp.delete("/api/records")
@auth.require_auth(("web",))
def wipe_records():
    return jsonify(deleted=rec.delete_records(g.user_id))


@privacy_bp.delete("/api/account")
@auth.require_auth(("web",))
def delete_account():
    pw = str((request.get_json(silent=True) or {}).get("password", ""))
    if not auth.verify_password(g.user_id, pw):
        return jsonify(error="Wrong password"), 403
    session_store.purge_user(g.user_id)
    auth.delete_user(g.user_id)   # also invalidates every pairing token
    return jsonify(deleted=True)
