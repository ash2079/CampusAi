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
    <div id="cai-header" title="Drag to move" style="background:black;color:white;padding:10px 14px;font-weight:bold;display:flex;justify-content:space-between;align-items:center;cursor:move;user-select:none;touch-action:none;">
        <span>Campus AI</span>
        <button id="cai-toggle" style="border:1px solid #888;background:#333;color:white;border-radius:10px;padding:2px 10px;font-size:11px;cursor:pointer;">Portal access: OFF</button>
    </div>
    <div id="cai-status" style="font-size:11px;color:#666;padding:4px 10px;border-bottom:1px solid #eee;">Not reading this portal. Turn access on to ask about your fees and deadlines.</div>
    <div id="cai-messages" style="flex:1;padding:10px;overflow-y:auto;font-size:13px;"></div>
    <div id="cai-presets-wrap" style="border-top:1px solid #eee;padding:6px 10px;">
        <button id="cai-presets-toggle" style="border:1px solid #ccc;background:#f5f5f5;border-radius:10px;padding:1px 8px;font-size:11px;cursor:pointer;">Presets: OFF</button>
        <div id="cai-presets" style="display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;"></div>
    </div>
    <div style="display:flex;border-top:1px solid #ddd;">
        <input id="cai-input" type="text" placeholder="Ask something..."
            style="flex:1;border:none;padding:10px;font-size:13px;outline:none;">
        <button id="cai-send" style="border:none;background:black;color:white;padding:0 14px;cursor:pointer;">Send</button>
    </div>
`;
root.appendChild(panel);

launcher.addEventListener('click', () => {
    if (window.__caiDragged) return;          // that was a drag, not a click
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
    if (!chrome.runtime || !chrome.runtime.id) {
        statusEl.textContent = 'Campus AI was updated. Refresh this page (F5).';
        return Promise.resolve(null);
    }
    return new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve));
}

// Starts reading. Used by the toggle (withPreload = true) and when a reload/navigation
// finds the background still holding this tab's session (withPreload = false).
function beginScraping(withPreload) {
    scrapingOn = true;
    toggleBtn.textContent = 'Portal access: ON';
    toggleBtn.style.background = '#1a7f37';
    statusEl.textContent = 'Reading this portal...';

    const handle = async (payload) => {
        const res = await send({ type: 'SCRAPE_DATA', payload });
        if (res && res.success) statusEl.textContent = `Captured: ${payload.title || payload.page_key}`;
    };
    window.CampusScraper.start(handle);
    if (withPreload) window.CampusScraper.preload(handle, (msg) => { statusEl.textContent = msg; });
}

async function enableScraping() {
    const pairing = await send({ type: 'GET_PAIRING' });
    if (!pairing || !pairing.paired) { statusEl.textContent = 'Pair this extension from the CampusAI web app first.'; return; }
    const ok = confirm(
        'Campus AI will read only your fees, timetable, attendance, results, notices and exam-eligibility pages ' +
        '(tables and text, never passwords), including a few loaded in the background, and send them to your local Campus AI server ' +
        'to answer your questions.\n\n' +
        'Everything is deleted when you turn this off or close the tab, unless you turned on "Keep my portal data" ' +
        'on the CampusAI website. Then only structured fees, timetable, attendance and results are saved (encrypted) until you delete them.\n' +
        'Campus AI is not an official university service. Continue?'
    );
    if (!ok) return;
    await send({ type: 'START_SESSION' });
    beginScraping(true);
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

// A page reload or portal navigation resets this script but not the background session:
// restore the ON state instead of showing OFF while chat still uses the session data.
send({ type: 'GET_STATE' }).then((r) => { if (r && r.on) beginScraping(false); });

// --- Chat ---
// Called by the Send button / Enter key (no argument) and by preset chips (with the preset text).
function sendMessage(presetText) {
    const fromPreset = typeof presetText === 'string';   // the Send button passes an event, not a string
    const text = (fromPreset ? presetText : inputEl.value).trim();
    if (!text) return;

    addMessage(text, 'user');
    if (!fromPreset) inputEl.value = '';                 // don't wipe a half-typed message when a preset is clicked
    addMessage('Thinking...', 'bot');

    send({ type: 'ASK_GEMINI', message: text }).then((response) => {
        messagesEl.removeChild(messagesEl.lastChild);    // remove "Thinking..."
        if (response && response.success) {
            addMessage(response.reply, 'bot');
        } else if (response && response.error === 'Not paired') {
            addMessage('Pair this extension from the CampusAI web app first.', 'bot');
        } else {
            addMessage('Error reaching Campus AI.', 'bot');
        }
    });
}

sendBtn.addEventListener('click', sendMessage);
inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') sendMessage();
});


// --- Preset prompts (menu can be toggled on/off; the choice is remembered) ---
(function () {
    // Edit freely. These match the pages in the PAGES list in scraper.js.
    const PRESETS = [
        'What fees do I owe, and by when?',
        'Show my attendance',
        'Any new notices or circulars?',
        "What's on my time table?",
        'Am I eligible for end-term exams?',
        'Show my internal marks',
    ];

    const wrap = panel.querySelector('#cai-presets');
    const toggle = panel.querySelector('#cai-presets-toggle');
    let on = false;

    PRESETS.forEach((text) => {
        const chip = document.createElement('button');
        chip.textContent = text;
        chip.style.cssText = 'border:1px solid #ccc;background:white;border-radius:12px;padding:3px 9px;font-size:11px;cursor:pointer;';
        chip.addEventListener('click', () => sendMessage(text));
        wrap.appendChild(chip);
    });
    render();         // apply the default (hides the chips)

    function render() {
        wrap.style.display = on ? 'flex' : 'none';
        toggle.textContent = 'Presets: ' + (on ? 'ON' : 'OFF');
    }

    toggle.addEventListener('click', () => {
        on = !on;
        render();
        try { chrome.storage.local.set({ caiPresetsOn: on }); } catch (e) { /* not remembered */ }
    });

    try {
        chrome.storage.local.get('caiPresetsOn', ({ caiPresetsOn }) => {
            if (caiPresetsOn === true) { on = true; render(); }
        });
    } catch (e) { /* ignore */ }
})();


// --- Draggable launcher; the panel always follows it (position is remembered) ---
(function () {
    const MARGIN = 4, GAP = 10;
    const SIZES = { launcher: [50, 50], panel: [320, 420] };

    const sizeOf = (el, key) => [el.offsetWidth || SIZES[key][0], el.offsetHeight || SIZES[key][1]];
    const clampTo = (v, max) => Math.min(Math.max(MARGIN, v), Math.max(MARGIN, max));

    // Panel sits below the launcher (right edges aligned); flips above if there's no room.
    function positionPanel() {
        const r = launcher.getBoundingClientRect();
        const [pw, ph] = sizeOf(panel, 'panel');
        let top = r.bottom + GAP;
        if (top + ph > window.innerHeight - MARGIN) top = r.top - ph - GAP;
        panel.style.left = clampTo(r.right - pw, window.innerWidth - pw - MARGIN) + 'px';
        panel.style.top = clampTo(top, window.innerHeight - ph - MARGIN) + 'px';
        panel.style.right = 'auto';
    }

    function placeLauncher(left, top) {
        const [w, h] = sizeOf(launcher, 'launcher');
        launcher.style.left = clampTo(left, window.innerWidth - w - MARGIN) + 'px';
        launcher.style.top = clampTo(top, window.innerHeight - h - MARGIN) + 'px';
        launcher.style.right = 'auto';
        positionPanel();
    }

    function savePosition() {
        try {
            if (!chrome.runtime || !chrome.runtime.id) return;
            chrome.storage.local.set({
                caiPos: { launcher: { left: parseFloat(launcher.style.left), top: parseFloat(launcher.style.top) } },
            });
        } catch (e) { /* position just won't be remembered */ }
    }

    // Dragging EITHER the launcher or the panel header moves the launcher (the panel follows).
    function makeDraggable(handle) {
        let dragging = false, moved = false, startX = 0, startY = 0, startLeft = 0, startTop = 0;
        handle.style.touchAction = 'none';

        handle.addEventListener('pointerdown', (e) => {
            if (e.button !== 0 || e.target.closest('button, input')) return;
            const r = launcher.getBoundingClientRect();
            startX = e.clientX; startY = e.clientY; startLeft = r.left; startTop = r.top;
            dragging = true; moved = false;
            handle.setPointerCapture(e.pointerId);
        });
        handle.addEventListener('pointermove', (e) => {
            if (!dragging) return;
            const dx = e.clientX - startX, dy = e.clientY - startY;
            if (!moved && Math.hypot(dx, dy) < 5) return;     // small wobble = still a click
            moved = true;
            placeLauncher(startLeft + dx, startTop + dy);
        });
        const end = () => {
            if (!dragging) return;
            dragging = false;
            if (moved) {
                window.__caiDragged = true;
                setTimeout(() => { window.__caiDragged = false; }, 50);
                savePosition();
            }
        };
        handle.addEventListener('pointerup', end);
        handle.addEventListener('pointercancel', end);
    }

    makeDraggable(launcher);
    makeDraggable(panel.querySelector('#cai-header'));

    // Re-position the panel every time it is opened (runs after the toggle handler above).
    launcher.addEventListener('click', () => {
        if (panel.style.display === 'flex') positionPanel();
    });

    // Restore the remembered launcher position.
    try {
        if (chrome.runtime && chrome.runtime.id) {
            chrome.storage.local.get('caiPos', ({ caiPos }) => {
                if (caiPos && caiPos.launcher) placeLauncher(caiPos.launcher.left, caiPos.launcher.top);
            });
        }
    } catch (e) { /* ignore */ }

    // Keep everything on screen if the window is resized.
    window.addEventListener('resize', () => {
        const r = launcher.getBoundingClientRect();
        placeLauncher(r.left, r.top);
    });
})();