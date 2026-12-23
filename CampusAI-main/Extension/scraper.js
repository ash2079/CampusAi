// scraper.js - session-bound scraper (runs only after the student enables it). Loaded BEFORE content.js.
// The portal shows each page inside the same-origin iframe "FrameContent" (server-rendered ASP.NET),
// so data is read from tables in that frame. ONLY allowlisted pages are read; everything else
// (profile, change-of-information, payments, ...) is never touched.
//
// MERGED: allowlist + normalizers from ash2079/CampusAi, background preload from main.

const PAGES = [
    { id: 'fees',       entity: 'fees',       title: 'Fees payable', match: /AcademicfeesAll1\.aspx/i, normalize: 'fees', keep: /Receivable/i },
    { id: 'timetable',  entity: 'timetable',  title: 'Timetable',    match: /StudentSelfTimeTable\.aspx/i, extract: 'timetable' },
    { id: 'attendance', entity: 'attendance', title: 'Attendance',   match: /SelfAttendence\.aspx/i,        normalize: 'attendance', keep: /Subject Type/i },
    { id: 'result',     entity: 'grades',     title: 'Result sheet', match: /StudentGradeCardDetail\.aspx/i, normalize: 'result', keep: /Course\s*Code|Semester Credits Earned|Semester\s*\/\s*Trimester/i },
    { id: 'internal',   entity: 'grades',     title: 'Internal marks', match: /StudentTaskMark\.aspx/i,    normalize: 'internal', keep: /Course Code/i },
    // Chat-context only (no normalizer, so nothing is saved to the account):
    { id: 'notices',    entity: 'notices',    title: 'Notices and circulars', match: /noticeDetails\.aspx/i },
    { id: 'eligibility', entity: 'grades',    title: 'End-term eligibility',  match: /StudentWiseSubjectAvailed\.aspx/i },
];

(function () {
    const MAX_ROWS = 200, MAX_FRAME_DEPTH = 3;
    let poller = null, preloadToken = 0;
    const seen = new Map();   // page id -> hash of last sent content (unchanged pages are not resent)

    const clean = (s) => (s || '').replace(/\s+/g, ' ').trim();
    function hash(str) {
        let h = 0;
        for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) | 0;
        return h;
    }
    function isNew(key, content) {
        const h = hash(content);
        if (seen.get(key) === h) return false;
        seen.set(key, h);
        return true;
    }

    function frameDocs() {
        const out = [];
        (function walk(doc, depth) {
            if (depth > MAX_FRAME_DEPTH) return;
            doc.querySelectorAll('iframe, frame').forEach((f) => {
                try {
                    const d = f.contentDocument;
                    if (d && d.body) { out.push(d); walk(d, depth + 1); }
                } catch (e) { /* cross-origin frame: unreadable */ }
            });
        })(document, 0);
        return out;
    }

    // Reads a table into a grid, repeating cells that span several rows or columns
    // (the attendance page spans Subject across its TH and PR rows).
    function gridOf(t, read = (c) => clean(c.innerText)) {
        const g = [];
        [...t.rows].forEach((tr, r) => {
            g[r] = g[r] || [];
            let c = 0;
            [...tr.cells].forEach((cell) => {
                while (g[r][c] !== undefined) c++;
                const txt = read(cell), rs = Math.max(1, cell.rowSpan || 1), cs = Math.max(1, cell.colSpan || 1);
                for (let i = 0; i < rs && r + i < t.rows.length; i++)
                    for (let j = 0; j < cs; j++) (g[r + i] = g[r + i] || [])[c + j] = txt;
                c += cs;
            });
        });
        return g.map((row) => Array.from(row || [], (x) => x ?? ''));
    }

    // keep: only tables whose header row matches are read, so other tables on the page
    // (e.g. the student-details block on the result sheet) are never sent.
    // visible=false is for preloaded pages: a parsed (never rendered) document has no layout,
    // so offsetParent is always null and the visibility filter would drop every table.
    function tablesOf(doc, keep, visible = true) {
        return [...doc.querySelectorAll('table')]
            .filter((t) => (!visible || t.offsetParent !== null) && !t.querySelector('table'))   // innermost only
            .map((t) => {
                const g = gridOf(t);
                const st = Math.max(0, g.findIndex((r) => r.some(Boolean)));         // skip blank leading rows
                return { headers: g[st] || [], rows: g.slice(st + 1, st + 1 + MAX_ROWS).filter((r) => r.some(Boolean)) };
            })
            .filter((t) => t.rows.length && (!keep || keep.test(t.headers.join(' '))));
    }

    const num = (s) => { const n = parseFloat(String(s).replace(/[^\d.\-]/g, '')); return Number.isFinite(n) ? n : null; };
    const col = (headers, re) => headers.findIndex((h) => re.test(h));

    function normalizeAttendance(t) {
        const i = { s: col(t.headers, /^subject$/i), ty: col(t.headers, /subject type/i), p: col(t.headers, /^present/i),
                    tot: col(t.headers, /total/i), pc: col(t.headers, /percent/i) };
        if (Object.values(i).some((x) => x < 0)) return [];
        return t.rows
            .map((r) => ({ subject: r[i.s], type: r[i.ty], present: num(r[i.p]), total: num(r[i.tot]), percent: num(r[i.pc]) }))
            .filter((x) => x.subject && !/^total/i.test(x.subject) && x.total !== null)
            .map((x) => ({ entity: 'attendance', ext_id: `attendance:${x.subject}:${x.type}`, data: x }));
    }

    function normalizeInternal(t) {
        const ic = col(t.headers, /course code/i), inm = col(t.headers, /course name/i);
        if (ic < 0 || inm < 0) return [];
        return t.rows.filter((r) => r[ic]).map((r) => {
            const components = {};
            t.headers.forEach((h, i) => {
                if (i === ic || i === inm || /^(#|sr)/i.test(h)) return;
                let k = h || `col${i + 1}`;
                while (k in components) k += '_';
                components[k] = r[i];
            });
            return { entity: 'grades', ext_id: `internal:${r[ic]}`, data: { kind: 'internal_marks', course_code: r[ic], course_name: r[inm], components } };
        });
    }

    const dmy = (s) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(s || ''); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };

    // Fees: banner rows ("Current Year Fee", "Inst - 1 (dd/mm/yyyy-dd/mm/yyyy)") then one row per fee head.
    function normalizeFees(t) {
        const ix = { head: col(t.headers, /particulars/i), rec: col(t.headers, /receivable/i), got: col(t.headers, /^received/i),
                     con: col(t.headers, /concession/i), out: col(t.headers, /outstanding/i), rem: col(t.headers, /remarks/i), adv: col(t.headers, /advance/i) };
        if (ix.head < 0 || ix.rec < 0 || ix.out < 0) return [];
        let section = '', inst = '', start = null, end = null;
        const records = [];
        t.rows.forEach((r) => {
            const vals = r.filter(Boolean);
            if (vals.length && new Set(vals).size === 1) {   // a banner spanning all columns
                const label = vals[0];
                if (/^inst/i.test(label)) {
                    const ds = label.match(/\d{2}\/\d{2}\/\d{4}/g) || [];
                    inst = label.replace(/\s*\(.*\)\s*$/, ''); start = dmy(ds[0]); end = dmy(ds[1]);
                } else { section = label; inst = ''; start = end = null; }
                return;
            }
            const head = r[ix.head];
            if (!head || /^(grand\s*)?total/i.test(head)) return;   // the dashboard sums; totals are not stored
            records.push({
                entity: 'fees', ext_id: `fees:${section}:${inst}:${head}`, date: end || undefined,
                data: { section, installment: inst, period_start: start, period_end: end, head,
                        receivable: num(r[ix.rec]), received: num(r[ix.got]), concession: num(r[ix.con]),
                        outstanding: num(r[ix.out]), remarks: r[ix.rem] || '', advance: num(r[ix.adv]) },
            });
        });
        return records;
    }

    // Result sheet: four kinds of tables, told apart by their headers.
    function normalizeResult(t) {
        const h = t.headers.join(' '), sem = t.semester || '';
        const LBL = /Semester\s*\/\s*Trimester/i;
        if (LBL.test(h)) {   // CGPA history: a "Semester / Trimester" row above a "CGPA" row
            const rows = [t.headers, ...t.rows];
            const sems = rows.find((r) => r.some((c) => LBL.test(c))), cg = rows.find((r) => r.some((c) => /^CGPA$/i.test(c)));
            if (!sems || !cg) return [];
            const si = sems.findIndex((c) => LBL.test(c)), ci = cg.findIndex((c) => /^CGPA$/i.test(c));
            return sems.slice(si + 1).map((x, k) => ({ x, cgpa: num(cg[ci + 1 + k]) })).filter((o) => o.x && o.cgpa !== null)
                .map((o) => ({ entity: 'grades', ext_id: `cgpa:${o.x}`, data: { kind: 'cgpa_history', semester: o.x, cgpa: o.cgpa } }));
        }
        if (/Semester Credits Earned/i.test(h)) {   // GPA / CGPA summary: values sit right after their labels
            const cells = [t.headers, ...t.rows].flat().filter(Boolean);
            const after = (re) => { const k = cells.findIndex((c) => re.test(c)); return k >= 0 ? num(cells[k + 1]) : null; };
            return [{ entity: 'grades', ext_id: `summary:${sem || 'current'}`,
                data: { kind: 'semester_summary', semester: sem, credits_earned: after(/^Semester Credits Earned$/i), gpa: after(/^GPA$/i), cgpa: after(/^CGPA$/i) } }];
        }
        const i = { code: col(t.headers, /course\s*code/i), title: col(t.headers, /course\s*title/i), cr: col(t.headers, /credits/i),
                    int: col(t.headers, /internal/i), ext: col(t.headers, /external/i), gr: col(t.headers, /grace/i),
                    grade: col(t.headers, /grade\s*awarded/i), gp: col(t.headers, /grade\s*point/i) };
        if (i.code < 0 || i.title < 0) return [];
        const rows = t.rows.filter((r) => r[i.code]);
        const base = (r) => ({ semester: sem, course_code: r[i.code], course_title: r[i.title], credits: num(r[i.cr]) });
        if (i.int >= 0 || i.ext >= 0)   // Assessment tab
            return rows.map((r) => ({ entity: 'grades', ext_id: `assessment:${r[i.code]}`,
                data: { kind: 'semester_assessment', ...base(r), internal: num(r[i.int]), external: num(r[i.ext]), grace: num(r[i.gr]) } }));
        if (i.grade >= 0)               // Grade Card tab
            return rows.map((r) => ({ entity: 'grades', ext_id: `gradecard:${r[i.code]}`,
                data: { kind: 'semester_grade', ...base(r), grade: r[i.grade], grade_point: num(r[i.gp]) } }));
        return [];
    }

    // ---- timetable: outer grid of Day x Time slots; each cell holds one or more "pills" (divs) ----
    const readPills = (cell) => {
        const divs = [...cell.querySelectorAll('div')];
        return (divs.length ? divs.map((d) => clean(d.innerText)) : [clean(cell.innerText)]).filter(Boolean).join('\n');
    };
    const to24 = (h, m, ap) => `${String((parseInt(h, 10) % 12) + (/pm/i.test(ap) ? 12 : 0)).padStart(2, '0')}:${m}`;
    function slotTimes(s) {
        const m = /(\d{1,2}):(\d{2})\s*(am|pm)\s*-\s*(\d{1,2}):(\d{2})\s*(am|pm)/i.exec(s || '');
        return m ? { start: to24(m[1], m[2], m[3]), end: to24(m[4], m[5], m[6]) } : null;
    }
    // "CODE-PR[BATCH] FAC ROOM"  (theory pills have no room)
    function parsePill(txt) {
        const m = /^(\S+?)-([A-Z]{2})\[([^\]]+)\]\s*(.*)$/.exec(txt);
        if (!m) return null;
        const rest = m[4].split(' ').filter(Boolean);
        const room = rest.length > 1 && /\d/.test(rest[rest.length - 1]) ? rest.pop() : '';
        return { course_code: m[1], type: m[2], batch: m[3], faculty: rest.join(' '), room };
    }
    function extractTimetable(doc, visible = true) {
        const t = [...doc.querySelectorAll('table')].find((x) => (!visible || x.offsetParent !== null) &&
            [...x.rows].some((r) => /^day$/i.test(clean(r.cells[0] && r.cells[0].innerText))));
        if (!t) return null;
        const g = gridOf(t, readPills);
        const hi = g.findIndex((r) => /^day$/i.test(r[0])), ti = g.findIndex((r) => /^time$/i.test(r[0]));
        if (hi < 0 || ti < 0) return null;
        const head = g[hi], times = g[ti], records = [];
        const days = g.slice(ti + 1).filter((r) => r[0]);
        days.forEach((row) => {
            let prev = new Map();   // pills open in the previous slot: a pill spanning slots becomes one record
            for (let j = 1; j < row.length; j++) {
                const slot = slotTimes(times[j]);
                if (/recess/i.test(head[j]) || !slot) { prev = new Map(); continue; }
                const cur = new Map();
                (row[j] || '').split('\n').filter(Boolean).forEach((pill) => {
                    const p = parsePill(pill);
                    if (!p) return;
                    let rec = prev.get(pill);
                    if (!rec) {
                        rec = { entity: 'timetable', ext_id: `tt:${row[0]}:${slot.start}:${pill}`.slice(0, 200), data: { day: row[0], start: slot.start, end: slot.end, ...p } };
                        records.push(rec);
                    }
                    rec.data.end = slot.end;
                    cur.set(pill, rec);
                });
                prev = cur;
            }
        });
        return { tables: [{ headers: times, rows: days }], records };
    }

    // Pages without a normalizer still feed the session chat context (tables), but nothing is persisted for them.
    const EXTRACTORS = { timetable: extractTimetable };
    const NORMALIZERS = { attendance: normalizeAttendance, internal: normalizeInternal, fees: normalizeFees, result: normalizeResult };
    const toRecords = (page, tables) => (NORMALIZERS[page.normalize] ? tables.flatMap(NORMALIZERS[page.normalize]) : []);

    function extract(page, doc, visible = true) {
        if (page.extract) return EXTRACTORS[page.extract](doc, visible);
        const tables = tablesOf(doc, page.keep, visible);
        if (page.normalize === 'result') {   // the semester is chosen in a dropdown, not in the table
            const sel = doc.querySelector('select');
            const opt = sel && sel.selectedOptions && sel.selectedOptions[0];
            const sem = opt ? clean(opt.text) : '';
            tables.forEach((t) => { t.semester = /^select/i.test(sem) ? '' : sem; });
        }
        return { tables, records: toRecords(page, tables) };
    }

    function run(onData) {
        for (const doc of frameDocs()) {
            const page = PAGES.find((p) => p.match.test(doc.location.href));
            if (!page) continue;                                          // not allowlisted: never read
            if ([...doc.querySelectorAll('input[type="password"]')].some((el) => el.offsetParent !== null)) continue;   // never touch login pages
            const ex = extract(page, doc);
            if (!ex || !ex.tables.length || !isNew(page.id, JSON.stringify(ex.tables))) continue;
            onData({   // no URL is sent: it may carry session tokens
                page_key: 'dom:' + page.id, kind: 'dom', title: page.title,
                scraped_at: new Date().toISOString(), tables: ex.tables, records: ex.records,
            });
        }
    }

    // ---------- Preload (from main): read-only GETs of the allowlisted pages with the student's own cookies ----------
    // The link comes from the portal's own menu, so the exact address (incl. MENU_CODE) is never hardcoded.
    async function preload(onData, onProgress) {
        const token = ++preloadToken;
        const anchors = [document, ...frameDocs()].flatMap((d) => [...d.querySelectorAll('a[href]')]);
        let done = 0;
        const failed = [];
        for (const page of PAGES) {
            if (token !== preloadToken) return;                  // switched off meanwhile
            const a = anchors.find((x) => page.match.test(x.getAttribute('href') || ''));
            if (!a) { failed.push(`${page.title}: link not found`); continue; }
            try {
                const url = new URL(a.href, location.href);
                if (url.origin !== location.origin) throw new Error('different site');
                onProgress(`Loading ${page.title}...`);
                const res = await fetch(url.href, { credentials: 'include' });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const finalUrl = new URL(res.url);
                if (/login|signin/i.test(finalUrl.pathname) ||
                    (res.redirected && finalUrl.pathname.toLowerCase() !== url.pathname.toLowerCase())) {
                    throw new Error('redirected to ' + finalUrl.pathname + ' (session not accepted)');
                }
                const html = await res.text();
                if (token !== preloadToken) return;
                const doc = new DOMParser().parseFromString(html, 'text/html');   // scripts do not run
                
                const ex = extract(page, doc, false);
                const tables = (ex && ex.tables) || [];
                const payload = {
                    page_key: 'dom:' + page.id, kind: 'dom', title: page.title,
                    scraped_at: new Date().toISOString(), tables, records: (ex && ex.records) || [],
                };
                // Lets the model say "the portal shows no data" instead of telling the student to open the page.
                if (!tables.length) payload.text = 'This portal page loaded but shows no records.';
                if (isNew(page.id, JSON.stringify([tables, payload.text]))) onData(payload);
                done++;
            } catch (e) {
                failed.push(`${page.title}: ${e.message}`);
                console.warn('[CampusAI] preload failed', page.title, e);
            }
            await new Promise((r) => setTimeout(r, 300));       // be gentle with the portal
        }
        if (token === preloadToken) {
            onProgress(`Preloaded ${done} of ${PAGES.length} pages` + (failed.length ? ` (failed: ${failed.join('; ')})` : ''));
        }
    }

    function start(onData) {
        stop();
        run(onData);
        poller = setInterval(() => run(onData), 3000);   // frame content changes are invisible to observers on the main page
    }
    function stop() {
        preloadToken++;                                   // cancels a running preload
        clearInterval(poller);
        poller = null;
        seen.clear();
    }

    window.CampusScraper = { start, stop, preload };
})();