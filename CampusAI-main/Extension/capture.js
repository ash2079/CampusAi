// capture.js - TEMPORARY helper for building the project.
//  - Capture: records the portal's data calls (only while ON)
//  - Scan links: records the menu links + iframes on screen (so we can plan the "load everything" feature)
//  - Download log: saves everything as campusai_capture.json
// Nothing leaves your computer. Long query values and cookieless-session tokens are redacted.
(function () {
    const status = document.getElementById('cai-status');
    if (!status) return;

    let capturing = false;
    const log = [];
    const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();

    const bar = document.createElement('div');
    bar.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;padding:4px 10px;border-bottom:1px solid #eee;font-size:11px;';
    bar.innerHTML = `
        <button id="cai-cap" style="cursor:pointer;">Capture: OFF</button>
        <button id="cai-scan" style="cursor:pointer;">Scan links</button>
        <button id="cai-dl" style="cursor:pointer;">Download log (0)</button>`;
    status.insertAdjacentElement('afterend', bar);

    const capBtn = bar.querySelector('#cai-cap');
    const scanBtn = bar.querySelector('#cai-scan');
    const dlBtn = bar.querySelector('#cai-dl');
    const refresh = () => { dlBtn.textContent = `Download log (${log.length})`; };

    function redact(u) {
        if (!u) return '';
        const s = String(u).replace(/\(S\([^)]*\)\)/g, '(S(REDACTED))');
        if (/^javascript:/i.test(s)) return s.slice(0, 200);
        try {
            const url = new URL(s, location.href);
            url.searchParams.forEach((v, k) => { if (v.length > 20) url.searchParams.set(k, '[long]'); });
            return url.pathname + url.search;          // drop the origin
        } catch (e) { return s.slice(0, 200); }
    }

    capBtn.addEventListener('click', () => {
        capturing = !capturing;
        capBtn.textContent = 'Capture: ' + (capturing ? 'ON' : 'OFF');
    });

    // ---- data calls (fetch/XHR) ----
    window.addEventListener('message', (e) => {
        if (e.source !== window || !e.data || e.data.source !== 'campus-ai-intercept') return;
        if (!capturing) return;
        const { url, method, status: st, body } = e.data.entry;
        log.push({
            time: new Date().toISOString(),
            type: 'request',
            method,
            url: redact(url),
            status: st,
            response_preview: body.slice(0, 1500),
        });
        refresh();
    });

    // ---- menu links + iframes ----
    scanBtn.addEventListener('click', () => {
        const entry = { time: new Date().toISOString(), type: 'scan', page: location.pathname, frames: [], links: [] };
        const docs = [{ doc: document, where: 'main' }];

        document.querySelectorAll('iframe, frame').forEach((f) => {
            let current = '';
            try { current = f.contentWindow.location.pathname + f.contentWindow.location.search; }
            catch (err) { current = 'cross-origin'; }
            const where = 'frame:' + (f.id || f.name || '?');
            entry.frames.push({ where, src: redact(f.getAttribute('src')), current: redact(current) });
            try { if (f.contentDocument && f.contentDocument.body) docs.push({ doc: f.contentDocument, where }); }
            catch (err) { /* cross-origin */ }
        });

        docs.forEach(({ doc, where }) => {
            doc.querySelectorAll('a').forEach((a) => {
                if (a.closest('#cai-root')) return;
                const href = a.getAttribute('href');
                const text = clean(a.innerText).slice(0, 60);
                if (!text && !href) return;
                entry.links.push({
                    where,
                    text,
                    href: redact(href),
                    target: a.target || '',
                    onclick: (a.getAttribute('onclick') || '').slice(0, 150),
                });
            });
        });
        entry.links = entry.links.slice(0, 300);
        log.push(entry);
        refresh();
        status.textContent = `Scanned: ${entry.links.length} links, ${entry.frames.length} frames`;
    });

    dlBtn.addEventListener('click', () => {
        const blob = new Blob([JSON.stringify(log, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'campusai_capture.json';
        a.click();
    });
})();