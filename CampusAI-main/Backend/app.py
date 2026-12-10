import os
from dotenv import load_dotenv
from flask import Flask
from flask_cors import CORS

load_dotenv()  # must run BEFORE importing modules that read env vars

from routes.auth import auth_bp
from routes.chat import chat_bp
from routes.privacy import privacy_bp
from routes.session import session_bp
from services import records_service, session_store

app = Flask(__name__)
# Only the web app needs CORS; the extension's service worker is covered by host_permissions.
CORS(app, origins=[os.getenv("WEB_ORIGIN", "http://localhost:3000")])

for bp in (auth_bp, chat_bp, session_bp, privacy_bp):
    app.register_blueprint(bp)

session_store.purge_expired()   # retention sweeps at startup
records_service.purge_stale()

if __name__ == "__main__":
    app.run(debug=os.getenv("FLASK_DEBUG") == "1", port=5000)
