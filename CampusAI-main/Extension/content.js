// --- Root wrapper (lets the scraper ignore our own UI) ---
const root = document.createElement('div');
root.id = 'cai-root';
document.body.appendChild(root);

// --- Launcher button ---
const launcher = document.createElement('div');
launcher.textContent = '💬';
launcher.style.cssText = `
    width: 50px; height: 50px; border-radius: 50%;
    background-color: black; color: white;
    display: flex; align-items: center; justify-content: center;
    font-size: 22px; position: fixed; top: 20px; right: 20px;
    z-index: 2147483647; cursor: pointer; user-select: none;
    box-shadow: 0 2px 8px rgba(0,0,0,0.3);
`;
root.appendChild(launcher);

// --- Chat panel (hidden by default) ---
const panel = document.createElement('div');
panel.style.cssText = `
    width: 320px; height: 420px; background: white;
    border-radius: 12px; box-shadow: 0 4px 20px rgba(0,0,0,0.3);
    position: fixed; top: 80px; right: 20px; z-index: 2147483647;
    display: none; flex-direction: column; overflow: hidden;
    font-family: sans-serif;
`;
panel.innerHTML = `
    <div style="background:black;color:white;padding:10px 14px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;">
        <span>Campus AI</span>
        <button id="cai-toggle" style="border:1px solid #888;background:#333;color:white;border-radius:10px;padding:2px 10px;font-size:11px;cursor:pointer;">Portal access: OFF</button>
    </div>
    <div id="cai-status" style="font-size:11px;color:#666;padding:4px 10px;border-bottom:1px solid #eee;">Not reading this portal. Turn access on to ask about your fees and deadlines.</div>
    <div id="cai-messages" style="flex:1;padding:10px;overflow-y:auto;font-size:13px;"></div>
    <div style="display:flex;border-top:1px solid #ddd;">
        <input id="cai-input" type="text" placeholder="Ask something..."
            style="flex:1;border:none;padding:10px;font-size:13px;outline:none;">
        <button id="cai-send" style="border:none;background:black;color:white;padding:0 14px;cursor:pointer;">Send</button>
    </div>
`;
root.appendChild(panel);

launcher.addEventListener('click', () => {
    panel.style.display = panel.style.display === 'none' ? 'flex' : 'none';
});

const messagesEl = panel.querySelector('#cai-messages');
const inputEl = panel.querySelector('#cai-input');
const sendBtn = panel.querySelector('#cai-send');
const toggleBtn = panel.querySelector('#cai-toggle');
const statusEl = panel.querySelector('#cai-status');

function addMessage(text, sender) {
    const msg = document.createElement('div');
    msg.textContent = text;
    msg.style.cssText = `
        margin-bottom: 8px; padding: 6px 10px; border-radius: 8px;
        max-width: 85%; word-wrap: break-word;
        ${sender === 'user'
            ? 'background:#e8e8e8; margin-left:auto; text-align:right;'
            : 'background:#f0f0f0;'}
    `;
    messagesEl.appendChild(msg);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

// --- Session-based scraping toggle ---
let scrapingOn = false;

function send(msg) {
    return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

async function enableScraping() {
    const pairing = await send({ type: 'GET_PAIRING' });
    if (!pairing || !pairing.paired) { statusEl.textContent = 'Pair this extension from the CampusAI web app first.'; return; }
    const ok = confirm(
        'Campus AI will read only your fees, timetable, attendance and results pages (tables, never passwords) ' +
        'and send them to your local Campus AI server to answer your questions.\n\n' +
        'Everything is deleted when you turn this off or close the tab.\n' +
        'Campus AI is not an official university service. Continue?'
    );
    if (!ok) return;
    await send({ type: 'START_SESSION' });
    scrapingOn = true;
    toggleBtn.textContent = 'Portal access: ON';
    toggleBtn.style.background = '#1a7f37';
    statusEl.textContent = 'Reading this portal. Open the pages you want (fees, timetable, attendance, results).';
    window.CampusScraper.start(async (payload) => {
        const res = await send({ type: 'SCRAPE_DATA', payload });
        if (res && res.success) statusEl.textContent = `Captured: ${payload.title || payload.page_key}`;
    });
}

async function disableScraping() {
    window.CampusScraper.stop();
    await send({ type: 'END_SESSION' });
    scrapingOn = false;
    toggleBtn.textContent = 'Portal access: OFF';
    toggleBtn.style.background = '#333';
    statusEl.textContent = 'Not reading this portal. All session data was deleted.';
}

toggleBtn.addEventListener('click', () => (scrapingOn ? disableScraping() : enableScraping()));

// --- Chat ---
function sendMessage() {
    const text = inputEl.value.trim();
    if (!text) return;

    addMessage(text, 'user');
    inputEl.value = '';
    addMessage('Thinking...', 'bot');

    chrome.runtime.sendMessage({ type: 'ASK_GEMINI', message: text }, (response) => {
        messagesEl.removeChild(messagesEl.lastChild); // remove "Thinking..."
        if (response && response.success) {
            addMessage(response.reply, 'bot');
        } else {
            addMessage('Error reaching Campus AI.', 'bot');
        }
    });
}

sendBtn.addEventListener('click', sendMessage);
inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage();
});