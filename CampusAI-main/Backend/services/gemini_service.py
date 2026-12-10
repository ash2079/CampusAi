import os
import requests

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY")
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.6-flash:generateContent"

SYSTEM_PROMPT = (
    "You are Campus AI, an assistant for a college student. "
    "Answer ONLY from the portal data provided below when the question is about the student's "
    "fees, deadlines, events, exams or notices. If the data does not contain the answer, say "
    "you could not find it on the pages scraped so far and suggest which portal page to open. "
    "Never invent amounts or dates. Quote values exactly as they appear."
)

TIMEOUT_SECONDS = 60
ATTEMPTS = 2


def ask_gemini(message: str, context: str = "") -> str:
    headers = {
        "x-goog-api-key": GEMINI_API_KEY,
        "Content-Type": "application/json",
    }
    system_text = SYSTEM_PROMPT
    if context:
        system_text += "\n\n--- PORTAL DATA (this session only) ---\n" + context
    else:
        system_text += "\n\nNo portal data is available (student has not enabled portal access)."

    payload = {
        "system_instruction": {"parts": [{"text": system_text}]},
        "contents": [{"role": "user", "parts": [{"text": message}]}],
    }

    data = None
    for attempt in range(1, ATTEMPTS + 1):
        try:
            response = requests.post(GEMINI_URL, headers=headers, json=payload, timeout=TIMEOUT_SECONDS)
            data = response.json()
            break
        except requests.exceptions.RequestException as e:
            print(f"[gemini] attempt {attempt} failed: {e}")
    if data is None:
        return "Gemini took too long to respond. Please try again in a moment."

    try:
        return data["candidates"][0]["content"]["parts"][0]["text"]
    except (KeyError, IndexError):
        print("[gemini] unexpected response:", response.status_code, str(data)[:500])
        return "Sorry, I couldn't process that right now."