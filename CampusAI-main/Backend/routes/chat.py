from flask import Blueprint, request, jsonify, g
from services.gemini_service import ask_gemini
from services import session_store
from services.auth_service import require_auth

chat_bp = Blueprint("chat", __name__)


@chat_bp.route("/api/chat", methods=["POST"])
@require_auth()
def chat():
    data = request.get_json(silent=True) or {}
    user_message = data.get("message", "")
    session_id = data.get("session_id")
    if not user_message:
        return jsonify({"error": "No message provided"}), 400

    context = ""
    if session_id and session_store.valid_session_id(session_id):
        context = session_store.get_context(session_id, g.user_id)

    return jsonify({"reply": ask_gemini(user_message, context)})
