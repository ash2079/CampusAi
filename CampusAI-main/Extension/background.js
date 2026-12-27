const API = 'http://localhost:5000';
const WEB_ORIGINS = ['http://localhost:3000'];   // must match externally_connectable in manifest.json

async function getToken() { return (await chrome.storage.local.get('cai_token')).cai_token || null; }
async function getSessions() {
    const { sessions = {} } = await chrome.storage.session.get('sessions');
    return sessions;                                   // { [tabId]: sessionId }
}
async function setSessions(s) { await chrome.storage.session.set({ sessions: s }); }

async function api(path, method, body) {
    const token = await getToken();
    const res = await fetch(API + path, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(token && { Authorization: `Bearer ${token}` }),
        },
        body: body ? JSON.stringify(body) : undefined,
    });
    if (res.status === 401) await chrome.storage.local.remove('cai_token'); // revoked or expired: unpair locally
    return res.json();
}

async function endSession(tabId) {
    const sessions = await getSessions();
    const sid = sessions[tabId];
    if (!sid) return;
    delete sessions[tabId];
    await setSessions(sessions);
    try { await api(`/api/session/${sid}`, 'DELETE'); } catch (e) { console.warn('purge failed', e); }
}

async function handle(request, sender) {
    const tabId = sender.tab && sender.tab.id;

    if (request.type === 'GET_PAIRING') return { paired: !!(await getToken()) };
    if (request.type === 'START_SESSION') {
        if (!(await getToken())) return { success: false, error: 'Not paired' };
        const sessions = await getSessions();
        sessions[tabId] = crypto.randomUUID();
        await setSessions(sessions);
        return { success: true };
    }
    if (request.type === 'END_SESSION') {
        await endSession(tabId);
        return { success: true };
    }
    if (request.type === 'SCRAPE_DATA') {
        const sid = (await getSessions())[tabId];
        if (!sid) return { success: false, error: 'No active session' };
        const data = await api(`/api/session/${sid}/data`, 'POST', request.payload);
        return { success: !data.error, ...data };
    }
    if (request.type === 'ASK_GEMINI') {
        const sid = (await getSessions())[tabId] || null;   // null -> plain chat, no portal context
        const data = await api('/api/chat', 'POST', { message: request.message, session_id: sid });
        return data.reply ? { success: true, reply: data.reply } : { success: false, error: data.error };
    }
    if (request.type === 'GET_STATE') {
    return { on: !!(await getSessions())[tabId] };
}
    if (request.type === 'START_SESSION') {
        if (!(await getToken())) return { success: false, error: 'Not paired' };
        await endSession(tabId);   // purge this tab's old session first
        // keep the remaining lines as they are
}
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
    handle(request, sender)
        .then(sendResponse)
        .catch((err) => sendResponse({ success: false, error: err.message }));
    return true; // async response
});

// Messages from the CampusAI web app (pairing). Chrome already limits senders to the manifest's
// externally_connectable.matches; the origin check below is a second lock.
chrome.runtime.onMessageExternal.addListener((req, sender, sendResponse) => {
    if (!WEB_ORIGINS.includes(sender.origin)) return;
    (async () => {
        if (req.type === 'PING') return { paired: !!(await getToken()) };
        if (req.type === 'PAIR' && typeof req.token === 'string') {
            await chrome.storage.local.set({ cai_token: req.token });
            return { success: true };
        }
        if (req.type === 'UNPAIR') {
            for (const tabId of Object.keys(await getSessions())) await endSession(Number(tabId)); // purge while token is still valid
            await chrome.storage.local.remove('cai_token');
            return { success: true };
        }
        return { success: false };
    })().then(sendResponse).catch((e) => sendResponse({ success: false, error: e.message }));
    return true;
});

// Tab closed -> session over -> wipe server-side data.
chrome.tabs.onRemoved.addListener((tabId) => { endSession(tabId); });
