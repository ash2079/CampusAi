import json
from datetime import datetime
from services import records_service as rec
from flask import Blueprint, request, jsonify, g
from services.gemini_service import ask_gemini
from services import session_store
from services import google_service as gs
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

    if g.kind == "web":
        context += f"\n\nNow it is {datetime.now(gs.IST):%A, %d %B %Y, %H:%M} IST."
        saved = rec.list_records(g.user_id)
        if saved:
            context += "\n\n### Saved portal data\n" + "\n".join(
                f"{r['entity']}: {json.dumps(r['data'])}" for r in saved)
    for feature, fetch in (("classroom", gs.classroom_context), ("gmail", gs.gmail_context)):
        if not rec.is_granted(g.user_id, feature):
            continue
        try:
            context += "\n\n" + fetch(g.user_id)
        except Exception as e:
            print("[google]", e)
            context += f"\n\n{feature.title()} could not be loaded right now. Tell the student if the question needs it."

    return jsonify({"reply": ask_gemini(user_message, context.strip())})