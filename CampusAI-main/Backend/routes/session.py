from flask import Blueprint, request, jsonify, g
from services import session_store, records_service
from services.auth_service import require_auth

session_bp = Blueprint("session", __name__)
MAX_PAYLOAD_BYTES = 500_000


@session_bp.route("/api/session/<session_id>/data", methods=["POST"])
@require_auth()
def save_data(session_id):
    if not session_store.valid_session_id(session_id):
        return jsonify({"error": "Invalid session id"}), 400
    if request.content_length and request.content_length > MAX_PAYLOAD_BYTES:
        return jsonify({"error": "Payload too large"}), 413

    payload = request.get_json(silent=True)
    if not payload or "page_key" not in payload:
        return jsonify({"error": "Missing page_key"}), 400

    # Structured records go to the account store ONLY with consent. Everything else stays session-only.
    records = payload.pop("records", [])
    if not session_store.save_page(session_id, payload["page_key"], payload, g.user_id):
        return jsonify({"error": "Session belongs to another account"}), 403

    persisted = 0
    if records and records_service.is_granted(g.user_id, "persist_portal_data"):
        persisted = records_service.upsert_records(g.user_id, records)
    return jsonify({"saved": True, "persisted": persisted})


@session_bp.route("/api/session/<session_id>", methods=["DELETE"])
@require_auth()
def end_session(session_id):
    if not session_store.valid_session_id(session_id):
        return jsonify({"error": "Invalid session id"}), 400
    return jsonify({"purged": session_store.purge_session(session_id, g.user_id)})
