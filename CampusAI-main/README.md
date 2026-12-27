# CampusAI

A student-built AI assistant for the MIT-WPU college portal (`cas.mitwpu.edu.in`). Ask about fees, attendance, timetable and results in plain English instead of digging through portal pages.

> Not an official university service.

## How it works

```
Portal page ──> Chrome extension ──> Flask API ──> Gemini
                                        │
                     Next.js web app <──┘
```

- **Extension (Manifest V3):** reads an allowlist of pages (fees, timetable, attendance, result sheet, internal marks) after you switch portal access on.
- **Backend (Flask + SQLite):** accounts, extension pairing, consent, session data and chat.
- **Web app (Next.js):** dashboard, week calendar and assistant panel.

## Setup

**Requirements:** Python 3.10+, Node.js 20+, Chrome, a Gemini API key.

### 1. Backend

```bash
cd Backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env            # Windows: copy .env.example .env
```

Fill in `.env`:

| Variable | Value |
| --- | --- |
| `JWT_SECRET` | `python -c "import secrets;print(secrets.token_hex(32))"` |
| `DATA_KEY` | `python -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())"` |
| `GEMINI_API_KEY` | Your Gemini key |
| `WEB_ORIGIN` | `http://localhost:3000` |

```bash
python app.py                   # http://localhost:5000
```

### 2. Extension

1. Open `chrome://extensions` and enable **Developer mode**.
2. Click **Load unpacked** and select `Extension/`.
3. Copy the extension ID.

### 3. Web app

```bash
cd campusai-web/campusai-web
cp .env.local.example .env.local
npm install
npm run dev                     # http://localhost:3000
```

Set `NEXT_PUBLIC_EXTENSION_ID` in `.env.local` to the copied ID, then restart the dev server.

## Usage

1. Create a CampusAI account at `localhost:3000/login`. Never use your portal password here.
2. In the web app, open the extension entry under **Connected** and click **Pair extension**.
3. Log in to the college portal and refresh the tab.
4. Open the chat bubble and turn **Portal access** on.
5. Open the pages you want read, then ask a question.

To see data on the dashboard between sessions, enable **Keep my portal data between sessions** in the pairing window.

## Data handling

| Data | Storage | Removed |
| --- | --- | --- |
| Session page data | `session_data.db`, unencrypted | Access off or tab closed. Idle sessions (2 h) are swept at startup and on new saves |
| Saved records (opt-in) | `accounts.db`, encrypted | Consent withdrawn, manual delete, or 90 days without refresh |
| Account | `accounts.db`, password hashed | Account deletion |

Chat questions, plus captured session data when portal access is on, are sent to Google's Gemini API by the backend.

## API

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/signup`, `/login` | Create account, log in |
| `POST`, `DELETE /api/auth/pair` | Pair or revoke the extension |
| `POST /api/session/<id>/data` | Save captured page data |
| `DELETE /api/session/<id>` | Purge a session |
| `POST /api/chat` | Ask a question |
| `GET /api/consents`, `PUT /api/consents/<feature>` | Read or set consent |
| `GET`, `DELETE /api/records` | Read or delete saved records |
| `DELETE /api/account` | Delete account |

All routes except signup and login need a `Bearer` token.

## Limitations

- Works only with the MIT-WPU portal. A layout change can break extraction.
- Google Calendar, Gmail and Classroom are not connected yet.
- Local development setup only.
- `Extension/capture.js` is a temporary debugging tool. Remove it before release.

## Team

Yati Gosavi, Ashwin Songire, Parth Phadtare, Swaraj Bhilare. Guide: Prof. Hemlata Ohal.