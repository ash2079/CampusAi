// interceptor.js - runs in the PAGE's own context (world: MAIN) at document_start.
// It watches the portal's own fetch/XHR calls and passes copies of the responses
// to the extension via window.postMessage. It changes nothing about the requests.
(function () {
    if (window.__caiHooked) return;
    window.__caiHooked = true;
    const MAX = 200000;

    function emit(entry) {
        window.postMessage({ source: 'campus-ai-intercept', entry }, '*');
    }
    function abs(u) {
        try { return new URL(u, location.href).href; } catch (e) { return String(u); }
    }

    // ---- fetch ----
    const origFetch = window.fetch;
    window.fetch = async function (...args) {
        const res = await origFetch.apply(this, args);
        try {
            const req = args[0];
            const url = typeof req === 'string' ? req : (req && req.url) || String(req);
            const method = (args[1] && args[1].method) || (req && req.method) || 'GET';
            res.clone().text()
                .then((body) => emit({ url: abs(url), method, status: res.status, body: body.slice(0, MAX) }))
                .catch(() => {});
        } catch (e) { /* never break the page */ }
        return res;
    };

    // ---- XMLHttpRequest (axios etc.) ----
    const origOpen = XMLHttpRequest.prototype.open;
    const origSend = XMLHttpRequest.prototype.send;
    XMLHttpRequest.prototype.open = function (method, url) {
        this.__cai = { method, url };
        return origOpen.apply(this, arguments);
    };
    XMLHttpRequest.prototype.send = function () {
        this.addEventListener('load', function () {
            try {
                if (!this.__cai) return;
                let body = '';
                if (this.responseType === '' || this.responseType === 'text') body = this.responseText;
                else if (this.responseType === 'json') body = JSON.stringify(this.response);
                emit({ url: abs(this.__cai.url), method: this.__cai.method, status: this.status, body: (body || '').slice(0, MAX) });
            } catch (e) { /* ignore */ }
        });
        return origSend.apply(this, arguments);
    };
})();
