// ==UserScript==
// @name         Employee Recruitment Console PDA (SterlingArcher edit)
// @namespace    sterlingarcher.torn
// @version      3.3.3
// @description  Phone and TornPDA version: full-screen recruitment list sized for a 390px screen, large tap targets, and a docked bar while you chat. Based on BBSmalls' Employee Recruitment Console.
// @author       BBSmalls [3908857], modified for SterlingArcher
// @match        https://www.torn.com/companies.php*
// @match        https://www.torn.com/jobs.php*
// @match        https://www.torn.com/joblist.php*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @connect      api.torn.com
// @connect      bluefoxenterprises.net
// @homepageURL  https://github.com/Ste5144/Torn-Script
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console-pda.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console-pda.user.js
// ==/UserScript==

/*
 * PDA edition of the SterlingArcher edit (desktop v3.2.0). Same data, filters, keys and chat flow; new layout:
 *  - "Recruit" button opens a full-screen panel. No dragging or resizing.
 *  - Candidates as cards (name, badge, stats; vs weakest, active, messaged) with large Chat and Hide buttons.
 *  - One-line summary, full-width filters, sort menu, big Prev and Next buttons.
 *  - While a chat is in progress the panel shrinks to a bar (top or bottom, your choice) so you can see
 *    Torn's chat window. The bar carries the next step: Paste, Send, Close. One tap = one action.
 *  - Works with Tampermonkey-style GM functions, TornPDA's PDA_httpGet, or plain browser storage.
 *  - Inputs use 16px text so iPhones do not zoom when you tap them.
 * 3.3.1: Paste and Send no longer put the cursor in Torn's chat box (that opened the keyboard and pushed the chat
 *        over the console); the console sits on the top layer and follows the visible area when a keyboard is open.
 * 3.3.2: closes the phone keyboard after Chat, Paste and Send if Torn puts the cursor in the chat box; version shown on the bar and in Settings.
 * 3.3.3: console uses the browser's top layer (above Torn's chat); chat box set to show no keyboard while the console
 *        drives it (tap the box yourself to type); keyboard setting restored on Close.
 * Do not run this and the desktop version at the same time on the same device.
 */

(function () {
    'use strict';
    const VERSION = '3.3.3';

    // ---------- Compatibility: Tampermonkey, TornPDA, or plain browser ----------
    function gmGetValue(k, d) {
        try { if (typeof GM_getValue === 'function') { const v = GM_getValue(k, d); return v === undefined || v === null ? d : v; } } catch (e) { /* fall through */ }
        try { const v = localStorage.getItem('erc_' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; }
    }
    function gmSetValue(k, v) {
        try { if (typeof GM_setValue === 'function') return GM_setValue(k, v); } catch (e) { /* fall through */ }
        try { localStorage.setItem('erc_' + k, JSON.stringify(v)); } catch (e) { /* ignore */ }
    }
    function gmSetClipboard(t) {
        try { if (typeof GM_setClipboard === 'function') return GM_setClipboard(t); } catch (e) { /* fall through */ }
        try { if (navigator.clipboard) navigator.clipboard.writeText(t).catch(() => { /* ignore */ }); } catch (e) { /* ignore */ }
    }
    function gmRequest(o) {
        if (typeof GM_xmlhttpRequest === 'function') return GM_xmlhttpRequest(o);
        let done = false;
        const finish = fn => { if (done) return; done = true; clearTimeout(timer); fn(); };
        const timer = setTimeout(() => finish(() => o.ontimeout && o.ontimeout()), o.timeout || 20000);
        if (typeof PDA_httpGet === 'function' && (o.method || 'GET').toUpperCase() === 'GET') {
            PDA_httpGet(o.url)
                .then(r => finish(() => o.onload && o.onload({ status: r && r.status, responseText: r && (r.responseText ?? r.body ?? '') })))
                .catch(() => finish(() => o.onerror && o.onerror()));
            return;
        }
        fetch(o.url)
            .then(r => r.text().then(t => finish(() => o.onload && o.onload({ status: r.status, responseText: t }))))
            .catch(() => finish(() => o.onerror && o.onerror()));
    }

    // ---------- Storage keys ----------
    const SETTINGS_KEY = 'torn_dev_settings_v11';
    const UI_KEY = 'sa_erc_ui_pda_v1';
    const TEMPLATES_KEY = 'torn_chat_templates_v1';
    const ACTIVE_TEMPLATE_KEY = 'torn_active_template_id_v1';
    const LAST_REFRESH_KEY = 'torn_last_refresh_timestamp_v1';
    const HIDDEN_KEY = 'sa_erc_hidden_ids_v1';
    const STAFF_KEY = 'sa_erc_staff_v1';

    const SERVER_PATH = '//bluefoxenterprises.net/torn_scripts/employee_recruitment_console/employment.php';
    const DAY_MS = 24 * 60 * 60 * 1000;

    const DB_NAME = 'TornDevConsoleDB';
    const DB_VERSION = 3;
    const STORE_NAME = 'playerCache';

    const DEFAULT_TEMPLATES = [
        { id: 1, name: 'Archer Mining Co', text: "🕶️ {name}. Sterling Archer, Archer Mining Co ⛏️ and the world's greatest secret agent. I've seen your work stats ({stats}), and frankly? Impressive. Almost as impressive as me. 10-star mine ⭐, Mill Operator spot open, 💰 20x your highest working stat every day, plus loyalty bonuses. Full briefing: https://raw.githubusercontent.com/Ste5144/Torn-Script/main/images/archer-mining-recruitment-ad.png 📁 Mail me. Now. Not later. Now." },
        { id: 2, name: 'Blood Salts', text: "🕶️ {name}. Sterling Archer, director of Blood Salts ⛏️ and the world's greatest secret agent. I've seen your work stats ({stats}), and frankly? Impressive. Almost as impressive as me. 8-star mine ⭐, Mill Operator spot open, and I pay 💰 15x your highest working stat every day, plus loyalty bonuses. Interested? Mail me. Now. Not later. Now." },
        { id: 3, name: 'Short follow-up', text: '🕶️ {name}, Archer here. 10-star mine, Mill Operator spot, 20x your highest working stat daily plus loyalty bonuses. Danger zone pay, zero danger. Mail me. Now.' }
    ];

    const DEFAULT_SETTINGS = {
        apiKeys: [],
        activeKeyIndex: 0,
        isKeyAuthorized: false,
        tornApiKey: '',
        employmentType: 'both',
        usernameFilter: '',
        statFilters: { min: '', max: '' },
        lastMessagedFilter: { value: 2, unit: 'days' },
        lastOnlineWithinFilter: 4,
        skipChatFilter: { value: 5, unit: 'minutes' },
        hideChatDisabled: true,
        onlyBeatWeakest: false,
        allowHttp: false,
        allowStore: false,
        rowsPerPage: 15,
        sortColumn: 'active',
        sortDirection: 'asc'
    };

    let settings = Object.assign({}, DEFAULT_SETTINGS, gmGetValue(SETTINGS_KEY, {}));
    delete settings.apiDomain;
    delete settings.uiScale;
    const saveSettings = () => gmSetValue(SETTINGS_KEY, settings);
    saveSettings();

    let templates = gmGetValue(TEMPLATES_KEY, DEFAULT_TEMPLATES);
    if (!Array.isArray(templates) || templates.length === 0) templates = DEFAULT_TEMPLATES.slice();
    let activeTemplateId = gmGetValue(ACTIVE_TEMPLATE_KEY, null);
    if (!templates.some(t => t.id === activeTemplateId)) activeTemplateId = templates[0].id;

    let lastRefreshTimestamp = gmGetValue(LAST_REFRESH_KEY, null);
    let hiddenIds = new Set((gmGetValue(HIDDEN_KEY, []) || []).map(String));
    let staff = gmGetValue(STAFF_KEY, null); // { fetchedAt, list: [{ id, name, position, total }] } sorted ascending
    let ui = Object.assign({ open: false, tab: 'cand', dockPos: 'top', left: null, top: null, width: 580, height: 540 }, gmGetValue(UI_KEY, {}));
    const saveUi = () => gmSetValue(UI_KEY, ui);

    let currentPlayers = [];
    let currentPage = 1;
    let loading = false;
    let status = { text: '', kind: '' };
    const chatState = new Map(); // playerId -> 'chat' | 'paste' | 'sent' | 'close'

    // ---------- Helpers ----------
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmtNum = n => (Number(n) || 0).toLocaleString();
    const sign = n => (n > 0 ? '+' : '') + fmtNum(n);
    const weakestStaff = () => (staff && Array.isArray(staff.list) && staff.list.length > 0) ? staff.list[0] : null;
    const saveHidden = () => gmSetValue(HIDDEN_KEY, Array.from(hiddenIds));
    const activeTemplate = () => templates.find(t => t.id === activeTemplateId) || templates[0];

    function getFilterDurationMs(val, unit) {
        const map = { minutes: 60e3, hours: 3600e3, days: 86400e3, weeks: 604800e3 };
        return (parseInt(val) || 0) * (map[unit] || map.hours);
    }

    function personalise(text, player) {
        return String(text || '')
            .replace(/\{name\}/gi, player ? player.username : '')
            .replace(/\{stats\}/gi, player ? player.workStatsFormatted : '');
    }

    function employmentKind(p) {
        const e = String(p.employmentStatus || '').toLowerCase();
        if (e === 'unemployed' || e.includes('n/a') || e.includes('pending')) return 'none';
        if (e.includes('city') || e.includes('job')) return 'city';
        return 'other';
    }

    // ---------- IndexedDB cache ----------
    function openDatabase() {
        return new Promise((resolve, reject) => {
            const req = indexedDB.open(DB_NAME, DB_VERSION);
            req.onerror = () => reject(req.error);
            req.onsuccess = () => resolve(req.result);
            req.onupgradeneeded = e => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME, { keyPath: 'id' });
            };
        });
    }

    async function getAllCachedPlayers() {
        try {
            const db = await openDatabase();
            return await new Promise((resolve, reject) => {
                const req = db.transaction(STORE_NAME, 'readonly').objectStore(STORE_NAME).getAll();
                req.onsuccess = () => resolve(req.result || []);
                req.onerror = () => reject(req.error);
            });
        } catch (e) { return []; }
    }

    async function saveCachedPlayer(p) {
        try {
            const db = await openDatabase();
            return await new Promise((resolve, reject) => {
                const req = db.transaction(STORE_NAME, 'readwrite').objectStore(STORE_NAME).put({ ...p, id: String(p.id) });
                req.onsuccess = () => resolve(true);
                req.onerror = () => reject(req.error);
            });
        } catch (e) { return false; }
    }

    async function saveBulkCachedPlayers(list) {
        if (!list || list.length === 0) return;
        try {
            const db = await openDatabase();
            await new Promise((resolve, reject) => {
                const tx = db.transaction(STORE_NAME, 'readwrite');
                const store = tx.objectStore(STORE_NAME);
                tx.oncomplete = () => resolve(true);
                tx.onerror = () => reject(tx.error);
                for (const p of list) store.put({ ...p, id: String(p.id) });
            });
        } catch (e) { /* ignore */ }
    }

    // ---------- Time ----------
    function parseTornTimestamp(str) {
        if (!str) return null;
        const s = str.trim();
        const full = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*-\s*(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
        if (full) {
            const [, h, m, d, mo, y] = full;
            const yr = y.length === 2 ? `20${y}` : y;
            return new Date(`${yr}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${h.padStart(2, '0')}:${m}:00Z`).getTime();
        }
        const rel = s.match(/(\d+)\s*(minute|hour|day|week|month)s?\s*ago/i);
        if (rel) {
            const unitMs = { minute: 60e3, hour: 3600e3, day: 86400e3, week: 604800e3, month: 2592000e3 };
            return Date.now() - parseInt(rel[1], 10) * (unitMs[rel[2].toLowerCase()] || unitMs.day);
        }
        const short = s.match(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun)?\s*(\d{1,2}):(\d{2})$/i);
        if (short) {
            const [, dayStr, h, m] = short;
            const now = new Date();
            const t = new Date(now);
            t.setUTCHours(parseInt(h, 10), parseInt(m, 10), 0, 0);
            if (dayStr) {
                const idx = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'].indexOf(dayStr.toLowerCase());
                if (idx !== -1) {
                    let diff = now.getUTCDay() - idx;
                    if (diff < 0) diff += 7;
                    t.setUTCDate(now.getUTCDate() - diff);
                }
            }
            if (t.getTime() > now.getTime()) t.setUTCDate(t.getUTCDate() - 7);
            return t.getTime();
        }
        return null;
    }

    function formatTimeAgo(ts) {
        if (!ts) return 'Never';
        const diff = Date.now() - ts;
        if (diff <= 3000) return 'Just now';
        const mins = Math.floor(diff / 60000), hrs = Math.floor(mins / 60), days = Math.floor(hrs / 24);
        if (days > 0) return `${days}d ago`;
        if (hrs > 0) return `${hrs}h ago`;
        return `${mins}m ago`;
    }

    function formatDuration(mins) {
        mins = Math.max(1, mins);
        const d = Math.floor(mins / 1440), h = Math.floor((mins % 1440) / 60), m = mins % 60;
        const parts = [];
        if (d) parts.push(`${d}d`);
        if (h) parts.push(`${h}h`);
        if (m || !parts.length) parts.push(`${m}m`);
        return parts.slice(0, 2).join(' ');
    }

    // Upper bound of "last active" in minutes, as the original script estimates it.
    function activeUpperBoundMins(p, now) {
        if (p.isFreshSearchHit) return 15 + Math.floor(Math.max(0, now - (p.timestamp || now)) / 60000);
        return 16 + Math.floor(Math.max(0, now - (p.dropTimestamp || p.timestamp || now)) / 60000);
    }

    // ---------- Chat window helpers ----------
    const BLOCKED_TEXT = 'does not want to talk to strangers';
    const usernameFor = id => { const p = currentPlayers.find(x => String(x.id) === String(id)); return p ? p.username : ''; };

    // A chat window counts as found if it has a message box OR Torn's "talk to strangers" notice
    // (blocked chats have no message box).
    const looksLikeChat = el => !!el && (el.querySelector('textarea') || (el.innerText || '').toLowerCase().includes(BLOCKED_TEXT));

    function climbToChat(start) {
        let cur = start;
        for (let i = 0; cur && cur !== document.body && i < 12; i++) {
            if (looksLikeChat(cur)) return cur;
            cur = cur.parentElement;
        }
        return null;
    }

    function findOpenChatWindow(userId) {
        const idStr = String(userId);
        const byId = document.getElementById(idStr);
        if (byId && !byId.closest('#erc') && (looksLikeChat(byId) || byId.querySelector(`a[href*="XID=${idStr}"]`))) return byId;

        const name = usernameFor(idStr);
        if (name) {
            const closeBtn = Array.from(document.querySelectorAll('[aria-label^="Close chat with"]'))
                .find(b => (b.getAttribute('aria-label') || '').trim().toLowerCase() === `close chat with ${name}`.toLowerCase());
            const w = closeBtn && climbToChat(closeBtn);
            if (w) return w;
        }

        for (const link of document.querySelectorAll(`a[href*="/profiles.php?XID=${idStr}"]`)) {
            if (link.closest('#erc')) continue;
            const w = climbToChat(link.parentElement);
            if (w) return w;
        }
        return null;
    }

    function closeChatWindow(userId) {
        const name = usernameFor(userId).toLowerCase();
        const w = findOpenChatWindow(userId);
        let btn = w && (w.querySelector('[aria-label^="Close chat with"]') || w.querySelector('[aria-label*="Close chat"]'));
        if (!btn && name) {
            btn = Array.from(document.querySelectorAll('[aria-label^="Close chat with"]'))
                .find(b => (b.getAttribute('aria-label') || '').trim().toLowerCase() === `close chat with ${name}`);
        }
        if (btn) btn.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
        return !!btn;
    }

    // Torn puts the cursor back in its chat box, so blurring alone doesn't keep the keyboard down.
    // inputmode="none" tells the phone not to show a keyboard for that box. Tapping the box yourself
    // switches the keyboard back on, so you can still edit the message.
    function quietKeyboard(ta) {
        if (!ta) return;
        if (!ta.hasAttribute('data-erc-im')) {
            ta.setAttribute('data-erc-im', ta.getAttribute('inputmode') ?? '');
            ta.setAttribute('inputmode', 'none');
            ta.addEventListener('pointerdown', () => restoreKeyboard(ta, true), { once: true });
        }
        ta.blur();
    }
    function restoreKeyboard(ta, refocus) {
        if (!ta || !ta.hasAttribute('data-erc-im')) return;
        const old = ta.getAttribute('data-erc-im');
        ta.removeAttribute('data-erc-im');
        if (old) ta.setAttribute('inputmode', old); else ta.removeAttribute('inputmode');
        if (refocus) setTimeout(() => ta.focus(), 0);
    }
    const chatTextarea = id => { const w = findOpenChatWindow(id); return w ? w.querySelector('textarea') : null; };

    function dropKeyboard() {
        const a = document.activeElement;
        if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'INPUT') && !a.closest('#erc')) a.blur();
    }

    function setTextareaValue(el, text) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(el, text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        // No focus(): on a phone that opens the keyboard, which pushes Torn's chat over the console.
    }

    // ---------- Network ----------
    function serverGet(params, onJson, onFail) {
        const query = new URLSearchParams(params).toString();
        const fail = scheme => {
            if (scheme === 'https' && settings.allowHttp) return attempt('http');
            if (scheme === 'https') return onFail('Secure (HTTPS) connection to the data server failed. It may not support HTTPS. To use it anyway, tick "Allow HTTP fallback" in Settings (your server key is then sent unencrypted).');
            onFail('Network request failed. The data server may be offline.');
        };
        const attempt = scheme => gmRequest({
            method: 'GET',
            url: `${scheme}:${SERVER_PATH}?${query}`,
            timeout: 20000,
            headers: { 'User-Agent': 'employment-recruitment-console' },
            onload: r => {
                let data;
                try { data = JSON.parse(r.responseText); } catch (e) { return fail(scheme); }
                onJson(data);
            },
            onerror: () => fail(scheme),
            ontimeout: () => fail(scheme)
        });
        attempt('https');
    }

    function fetchStaff() {
        const key = (settings.tornApiKey || '').trim();
        if (!key) return setStatus('Enter a Torn API key with company employees access, then click Load staff.', 'err');
        setStatus('Loading staff from the Torn API...', '');
        gmRequest({
            method: 'GET',
            url: `https://api.torn.com/company/?selections=employees&key=${encodeURIComponent(key)}&comment=RecruitConsole`,
            timeout: 20000,
            onload: r => {
                try {
                    const data = JSON.parse(r.responseText);
                    if (data.error) throw new Error(`Torn API error ${data.error.code}: ${data.error.error}`);
                    const list = Object.entries(data.company_employees || {}).map(([id, e]) => ({
                        id: String(id),
                        name: e.name || id,
                        position: e.position || '',
                        total: (Number(e.manual_labor) || 0) + (Number(e.intelligence) || 0) + (Number(e.endurance) || 0)
                    }));
                    if (!list.length) throw new Error('No employees returned.');
                    if (list.every(e => e.total === 0)) throw new Error('The API returned no working stats. Check the key has company employees access and that you are the director.');
                    list.sort((a, b) => a.total - b.total);
                    staff = { fetchedAt: Date.now(), list };
                    gmSetValue(STAFF_KEY, staff);
                    const w = list[0];
                    setStatus(`Loaded ${list.length} staff. Weakest: ${w.name} (${w.position}) ${fmtNum(w.total)}.`, 'ok');
                } catch (e) {
                    setStatus(e.message || 'Could not read the Torn API response.', 'err');
                }
                render();
            },
            onerror: () => { setStatus('Could not reach api.torn.com.', 'err'); render(); },
            ontimeout: () => { setStatus('api.torn.com timed out.', 'err'); render(); }
        });
    }

    async function refreshCandidates() {
        if (loading) return;
        if (!settings.isKeyAuthorized) {
            ui.tab = 'set'; saveUi();
            setStatus('Connect your server key in Settings before refreshing.', 'err');
            return render();
        }
        loading = true;
        setStatus('Fetching candidates...', '');
        render();

        const existing = await getAllCachedPlayers();
        const existingMap = {};
        for (const p of existing) existingMap[String(p.id)] = p;

        const params = { key: settings.apiKeys[settings.activeKeyIndex || 0] || '', job: '1', unemployed: '1' };
        if (settings.statFilters.min !== '') params.minstat = settings.statFilters.min;
        if (settings.statFilters.max !== '') params.maxstat = settings.statFilters.max;

        serverGet(params, async data => {
            loading = false;
            const err = data && (data.error || (data.success === false ? (data.message || 'Request failed.') : null));
            if (err) {
                const msg = typeof err === 'string' ? err : JSON.stringify(err);
                if (msg.includes('not authorized')) { settings.isKeyAuthorized = false; saveSettings(); }
                setStatus(msg, 'err');
                return render();
            }

            const fetched = data.data || data.players || data.candidates || (Array.isArray(data) ? data : []);
            const now = Date.now();
            const freshIds = new Set();
            const out = [];

            for (const p of fetched) {
                const pid = String(p.player_id || p.id);
                let t = now;
                if (p.timestamp) {
                    const s = String(p.timestamp).trim();
                    const parsed = new Date(s.endsWith('Z') || s.includes('+') ? s : s.replace(' ', 'T') + 'Z').getTime();
                    if (!isNaN(parsed)) t = parsed;
                }
                if (now - t > DAY_MS) continue;
                freshIds.add(pid);
                const raw = parseInt(p.workstat_total) || p.workStatsRaw || 0;
                const prev = existingMap[pid] || {};
                out.push({
                    id: pid,
                    username: String(p.name || p.username || 'Unknown'),
                    workStatsRaw: raw,
                    workStatsFormatted: fmtNum(raw),
                    employmentStatus: String(p.employment_status || p.employmentStatus || 'Unemployed'),
                    timestamp: t,
                    dropTimestamp: null,
                    isFreshSearchHit: true,
                    lastMessagedTimestamp: prev.lastMessagedTimestamp || null,
                    chatDisabled: prev.chatDisabled || false
                });
            }
            for (const old of existing) {
                const pid = String(old.id);
                if (freshIds.has(pid) || now - (old.timestamp || now) > DAY_MS) continue;
                out.push({ ...old, dropTimestamp: old.dropTimestamp || now, isFreshSearchHit: false });
            }

            await saveBulkCachedPlayers(out);
            currentPlayers = out;
            lastRefreshTimestamp = Date.now();
            gmSetValue(LAST_REFRESH_KEY, lastRefreshTimestamp);
            currentPage = 1;
            sortPlayers();
            setStatus(`${freshIds.size} candidates returned.`, 'ok');
            render();
        }, msg => {
            loading = false;
            setStatus(msg, 'err');
            render();
        });
    }

    // ---------- Sorting and filtering ----------
    function sortPlayers() {
        const col = settings.sortColumn, dir = settings.sortDirection === 'asc' ? 1 : -1;
        const val = p => {
            if (col === 'active') return p.dropTimestamp ? -p.dropTimestamp : -(p.timestamp || 0);
            if (col === 'lastMsg') return p.lastMessagedTimestamp || 0;
            if (col === 'username') return String(p.username || '').toLowerCase();
            return p.workStatsRaw || 0;
        };
        currentPlayers.sort((a, b) => {
            const va = val(a), vb = val(b);
            if (va < vb) return -dir;
            if (va > vb) return dir;
            return String(a.id).localeCompare(String(b.id));
        });
    }

    function getFilteredPlayers() {
        const now = Date.now();
        const nameQ = (settings.usernameFilter || '').toLowerCase().trim();
        const minS = settings.statFilters.min !== '' ? parseFloat(settings.statFilters.min) : null;
        const maxS = settings.statFilters.max !== '' ? parseFloat(settings.statFilters.max) : null;
        const lastMsgMs = getFilterDurationMs(settings.lastMessagedFilter.value, settings.lastMessagedFilter.unit);
        const onlineMs = (settings.lastOnlineWithinFilter || 4) * 3600e3;
        const weakest = weakestStaff();

        return currentPlayers.filter(p => {
            if (hiddenIds.has(String(p.id))) return false;
            if (chatState.has(String(p.id)) && chatState.get(String(p.id)) !== 'chat') return true; // keep rows mid-chat visible until closed
            if (now - (p.timestamp || 0) > DAY_MS) return false;
            if (activeUpperBoundMins(p, now) * 60000 > onlineMs) return false;
            if (nameQ && !String(p.username || '').toLowerCase().includes(nameQ)) return false;
            if (settings.hideChatDisabled && p.chatDisabled) return false;
            const kind = employmentKind(p);
            if (settings.employmentType === 'city' && kind !== 'city') return false;
            if (settings.employmentType === 'none' && kind !== 'none') return false;
            if (settings.employmentType === 'both' && kind === 'other') return false;
            const raw = p.workStatsRaw || 0;
            if (minS !== null && raw < minS) return false;
            if (maxS !== null && raw > maxS) return false;
            if (settings.onlyBeatWeakest && weakest && raw <= weakest.total) return false;
            if (p.lastMessagedTimestamp && lastMsgMs > 0 && (now - p.lastMessagedTimestamp) <= lastMsgMs) return false;
            return true;
        });
    }

    // ---------- Chat flow: Chat -> Paste -> Send -> Close (each click does one action) ----------
    async function handleChat(userId) {
        const id = String(userId);
        const state = chatState.get(id) || 'chat';
        const player = currentPlayers.find(p => String(p.id) === id);

        if (state === 'chat') {
            chatState.set(id, 'opening');
            dockId = id;
            status = { text: 'Opening chat...', kind: 'plain' };
            render();
            window.dispatchEvent(new CustomEvent('chat.openChannel', { detail: { userId: id } }));

            let w = null;
            for (let i = 0; i < 80 && !w; i++) {
                w = findOpenChatWindow(id);
                if (!w) await new Promise(r => setTimeout(r, 50));
            }

            let scraped = null;
            let blocked = false;
            if (w) {
                for (const el of w.querySelectorAll('[class*="Timestamp"], [class*="lastMessage"], [class*="time"]')) {
                    const t = parseTornTimestamp(el.innerText);
                    if (t && t > (scraped || 0)) scraped = t;
                }
                const txt = (w.innerText || '').toLowerCase();
                blocked = txt.includes(BLOCKED_TEXT) || txt.includes('chat disabled');
            }
            quietKeyboard(w && w.querySelector('textarea'));
            dropKeyboard(); setTimeout(dropKeyboard, 300);
            const lastMsg = scraped || (player && player.lastMessagedTimestamp) || null;
            if (player) {
                if (lastMsg && (!player.lastMessagedTimestamp || lastMsg > player.lastMessagedTimestamp)) player.lastMessagedTimestamp = lastMsg;
                player.chatDisabled = blocked;
                await saveCachedPlayer(player);
            }

            const skipMs = getFilterDurationMs(settings.skipChatFilter.value, settings.skipChatFilter.unit);
            const recent = lastMsg && skipMs > 0 && (Date.now() - lastMsg) <= skipMs;
            if (!w) {
                chatState.set(id, 'chat');
                dockId = null;
                setStatus(`Chat with ${player ? player.username : id} did not open. Try again or use their profile.`, 'err');
                return render();
            }
            if (blocked) setStatus(`${player ? player.username : id} has chat disabled.`, 'err');
            else if (!recent) setStatus('Chat open. Tap Paste to fill in your message.', 'plain');
            if (recent && !blocked) setStatus(`${player ? player.username : id} was messaged ${formatTimeAgo(lastMsg)}. Skipped.`, 'err');
            chatState.set(id, (blocked || recent) ? 'close' : 'paste');

        } else if (state === 'paste') {
            const text = personalise(activeTemplate().text, player);
            gmSetClipboard(text);
            const w = findOpenChatWindow(id);
            const ta = w && w.querySelector('textarea');
            if (ta) { quietKeyboard(ta); setTextareaValue(ta, text); quietKeyboard(ta); }
            dropKeyboard(); setTimeout(dropKeyboard, 150); setTimeout(dropKeyboard, 500);
            if (ta) {
                setStatus('Message pasted. Check it, then click Send.', 'ok');
                chatState.set(id, 'send');
            } else {
                setStatus('Chat box not found. The message is on your clipboard.', 'err');
                chatState.set(id, 'close');
            }

        } else if (state === 'send') {
            // One click = one action: a single Enter press in this player's chat box.
            const w = findOpenChatWindow(id);
            const ta = w && w.querySelector('textarea');
            if (!ta || !ta.value.trim()) {
                setStatus('Chat box is empty or closed. Click Paste again, or send it yourself.', 'err');
                chatState.set(id, ta ? 'paste' : 'close');
                return render();
            }
            const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
            ta.dispatchEvent(new KeyboardEvent('keydown', opts));
            ta.dispatchEvent(new KeyboardEvent('keypress', opts));
            ta.dispatchEvent(new KeyboardEvent('keyup', opts));
            await new Promise(r => setTimeout(r, 400));
            quietKeyboard(ta);
            dropKeyboard();
            const sent = !ta.isConnected || !ta.value.trim();
            // Logged either way: if Torn ignored the key press, you finish it by pressing Enter yourself.
            if (player) {
                player.lastMessagedTimestamp = Date.now();
                await saveCachedPlayer(player);
            }
            setStatus(sent ? `Sent to ${player ? player.username : id}.` : 'Torn did not take the Enter press. Press Enter in the chat box yourself, then click Close.', sent ? 'ok' : 'err');
            chatState.set(id, 'close');

        } else if (state === 'close') {
            restoreKeyboard(chatTextarea(id), false);
            closeChatWindow(id);
            chatState.delete(id);
            if (dockId === id) dockId = null;
        }
        render();
    }

    // ---------- Styles (phone) ----------
    const CSS = `
    #erc-btn{position:fixed;left:10px;bottom:84px;z-index:2147483646;background:#1f6f6b;color:#fff;border:0;border-radius:22px;padding:10px 15px;font:600 14px Arial,sans-serif;box-shadow:0 2px 8px rgba(0,0,0,.5)}
    #erc{position:fixed;left:0;right:0;top:0;bottom:0;z-index:2147483647;margin:0;border:0;width:auto;height:auto;max-width:none;max-height:none;inset-inline:0;background:#1c2220;color:#e6ebe8;font:13px/1.4 Arial,sans-serif;display:none;flex-direction:column;overflow:hidden;padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
    #erc *{box-sizing:border-box}
    #erc header{display:flex;gap:6px;align-items:center;padding:8px;background:#18201e;border-bottom:1px solid #2f3835;flex-shrink:0}
    #erc .tabs{display:flex;flex:1;gap:4px;min-width:0}
    #erc .tab{flex:1;background:transparent;color:#5fb8b1;border:1px solid #5fb8b1;border-radius:6px;padding:8px 2px;font-size:13px;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #erc .tab.on{background:#5fb8b1;color:#141917;font-weight:600}
    #erc .close{background:transparent;border:0;color:#9aa6a1;font-size:26px;line-height:1;padding:2px 8px}
    #erc .act{background:#5fb8b1;color:#141917;border:0;border-radius:6px;padding:8px 12px;font-weight:600;font-size:13px;min-height:38px;white-space:nowrap;cursor:pointer}
    #erc .act:disabled{opacity:.45}
    #erc .act.ghost{background:transparent;color:#9aa6a1;border:1px solid #2f3835}
    #erc .act.red{background:#ec7a6f} #erc .act.amb{background:#e0a640}
    #erc .act.wide{width:100%}
    #erc .status{padding:7px 10px;font-size:12px;border-bottom:1px solid #2f3835;flex-shrink:0}
    #erc .status.ok{color:#6cc57a;background:#1a2a20} #erc .status.err{color:#e0a640;background:#2a2518} #erc .status.plain{color:#9aa6a1}
    #erc .body{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:8px;display:flex;flex-direction:column;gap:8px;min-height:0}
    #erc .summary{display:flex;justify-content:space-between;gap:4px 10px;flex-wrap:wrap;font-size:12px;color:#9aa6a1;padding:2px 2px 0}
    #erc .summary b{color:#e6ebe8}
    #erc .bar{display:flex;gap:6px;align-items:center}
    #erc .body > *{flex-shrink:0}
    #erc .seg{display:flex;flex:none;border:1px solid #2f3835;border-radius:6px;overflow:hidden}
    #erc .seg button{flex:1;background:transparent;color:#9aa6a1;border:0;padding:9px 2px;font-size:12px}
    #erc .seg button.on{background:#5fb8b1;color:#141917;font-weight:600}
    #erc input,#erc select,#erc textarea{background:#141917;color:#e6ebe8;border:1px solid #2f3835;border-radius:6px;padding:8px;font-size:16px;font-family:Arial,sans-serif;min-height:40px;width:100%}
    #erc input[type=checkbox]{width:20px;height:20px;min-height:0;flex:0 0 auto;accent-color:#5fb8b1;padding:0}
    #erc .chk{display:flex;align-items:center;gap:8px;color:#9aa6a1;font-size:13px;min-height:34px}
    #erc .list{display:flex;flex-direction:column;gap:6px}
    #erc .card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:3px 8px;align-items:center;border:1px solid #2f3835;border-radius:8px;padding:8px;background:#1f2725}
    #erc .card .l1{display:flex;align-items:center;gap:6px;min-width:0}
    #erc .card .nm{font-weight:600;color:#5fb8b1;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
    #erc .card .st{margin-left:auto;font-weight:600;white-space:nowrap}
    #erc .card .l2{grid-column:1;font-size:11px;color:#9aa6a1;display:flex;gap:4px 10px;flex-wrap:wrap}
    #erc .card .btns{grid-column:2;grid-row:1 / span 2;display:flex;gap:6px}
    #erc .card .btns .act{min-width:74px}
    #erc .card .btns .hide{min-width:38px;padding:8px}
    #erc .badge{display:inline-block;font-size:10px;line-height:15px;padding:0 5px;border-radius:3px;border:1px solid;flex:0 0 auto}
    #erc .badge.none{color:#6cc57a;border-color:#3d6b46} #erc .badge.city{color:#e0a640;border-color:#6e5a2c}
    #erc .pos{color:#6cc57a} #erc .neg{color:#ec7a6f} #erc .mut{color:#9aa6a1}
    #erc .pager{display:flex;justify-content:space-between;align-items:center;gap:6px;padding-bottom:4px}
    #erc .pager .act{flex:0 0 90px}
    #erc .empty{padding:28px 10px;text-align:center;color:#9aa6a1}
    #erc fieldset{border:1px solid #2f3835;border-radius:8px;padding:8px 10px;margin:0;display:flex;flex-direction:column;gap:8px;min-width:0}
    #erc legend{color:#5fb8b1;font-weight:600;padding:0 4px}
    #erc .grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
    #erc label.f{display:flex;flex-direction:column;gap:3px;color:#9aa6a1;font-size:12px;min-width:0}
    #erc .row{display:flex;gap:6px} #erc .row > *{flex:1;min-width:0}
    #erc .note{border-left:3px solid #e0a640;background:#2a2518;padding:6px 8px;border-radius:0 4px 4px 0;color:#d8cfb8;font-size:12px}
    #erc .tmpl{display:flex;flex-direction:column;gap:8px}
    #erc .tmpl > div{display:flex;flex-direction:column;gap:8px}
    #erc .tlist{display:flex;gap:6px;overflow-x:auto;padding-bottom:2px}
    #erc .titem{flex:0 0 auto;padding:8px 12px;border:1px solid #2f3835;border-radius:18px;color:#9aa6a1;white-space:nowrap}
    #erc .titem.on{border-color:#5fb8b1;background:#22302d;color:#e6ebe8}
    #erc .preview{border:1px dashed #2f3835;border-radius:6px;padding:8px;color:#cfd8d4;font-size:12px;white-space:pre-wrap;word-break:break-word}
    #erc.docked{bottom:auto;padding-bottom:0;box-shadow:0 4px 16px rgba(0,0,0,.6);border-bottom:2px solid #5fb8b1}
    #erc.docked.dock-bottom{top:auto;bottom:0;padding-top:0;padding-bottom:env(safe-area-inset-bottom);border-bottom:0;border-top:2px solid #5fb8b1;box-shadow:0 -4px 16px rgba(0,0,0,.6)}
    #erc .dock{display:flex;align-items:center;gap:6px;padding:8px}
    #erc .dinfo{flex:1;min-width:0}
    #erc .dinfo b{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #erc .dinfo span{display:block;font-size:11px;color:#9aa6a1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    `;

    // ---------- Rendering ----------
    let box, btn;

    function setStatus(text, kind) {
        status = { text, kind: kind || 'plain' };
        const n = box && box.querySelector('.status');
        if (n) { n.textContent = text; n.className = `status ${status.kind}`; n.style.display = text ? '' : 'none'; }
    }

    let dockId = null; // player whose chat is in progress; panel shrinks to a bar

    function render() {
        if (!box) return;
        if (dockId && chatState.has(dockId)) return renderDock();
        dockId = null;
        box.classList.remove('docked', 'dock-bottom');
        const tabs = [['cand', 'Candidates'], ['tmpl', 'Templates'], ['set', 'Settings']];
        let h = `<header>
            <div class="tabs">${tabs.map(([k, l]) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
            <button class="close" data-act="close" aria-label="Close">&times;</button>
        </header>
        <div class="status ${status.kind}" style="${status.text ? '' : 'display:none'}">${esc(status.text)}</div>
        <div class="body">`;
        if (ui.tab === 'tmpl') h += viewTemplates();
        else if (ui.tab === 'set') h += viewSettings();
        else h += viewCandidates();
        box.innerHTML = h + '</div>';
        if (ui.tab === 'cand') renderTable();
        bindStatic();
        fitViewport();
    }

    function raise() {
        try { if (box.hasAttribute('popover') && box.matches(':popover-open')) { box.hidePopover(); box.showPopover(); } } catch (e) { /* ignore */ }
        if (!box.hasAttribute('popover') && box !== document.documentElement.lastElementChild) document.documentElement.appendChild(box);
    }

    function renderDock() {
        raise();
        box.classList.add('docked');
        box.classList.toggle('dock-bottom', ui.dockPos === 'bottom');
        const p = currentPlayers.find(x => String(x.id) === dockId) || { id: dockId, username: dockId, workStatsFormatted: '' };
        box.innerHTML = `<div class="dock">
            <div class="dinfo"><b>${esc(p.username)} <span class="mut" style="display:inline;font-weight:400">${esc(p.workStatsFormatted || '')}</span></b>
                <span class="${status.kind === 'err' ? 'neg' : ''}">${esc(status.text || 'Chat in progress')}</span><span>v${VERSION}</span></div>
            ${chatButton(p)}
            <button class="act ghost" data-act="dockpos" aria-label="Move bar" style="padding:8px 10px">${ui.dockPos === 'bottom' ? '&#8593;' : '&#8595;'}</button>
            <button class="act ghost" data-act="undock">List</button>
        </div>`;
        box.querySelector('[data-chat]').onclick = e => handleChat(e.currentTarget.dataset.chat);
        box.querySelector('[data-act="undock"]').onclick = () => { dockId = null; render(); };
        box.querySelector('[data-act="dockpos"]').onclick = () => { ui.dockPos = ui.dockPos === 'bottom' ? 'top' : 'bottom'; saveUi(); render(); };
        fitViewport();
    }

    const SORTS = [
        ['active|asc', 'Most recently active'],
        ['workStatsRaw|desc', 'Highest stats'],
        ['workStatsRaw|asc', 'Lowest stats'],
        ['username|asc', 'Name A to Z'],
        ['lastMsg|desc', 'Recently messaged']
    ];

    function viewCandidates() {
        const weakest = weakestStaff();
        const now = Date.now();
        const sentToday = currentPlayers.filter(p => p.lastMessagedTimestamp && now - p.lastMessagedTimestamp < DAY_MS).length;
        const emp = settings.employmentType;
        const sortKey = `${settings.sortColumn}|${settings.sortDirection}`;
        return `
        <div class="bar">
            <input id="erc-search" type="search" placeholder="Search name" value="${esc(settings.usernameFilter)}" />
            <button class="act" data-act="refresh" ${loading ? 'disabled' : ''}>${loading ? 'Loading' : 'Refresh'}</button>
        </div>
        <div class="summary">
            <span>Showing <b id="erc-count">-</b></span>
            <span>Weakest <b>${weakest ? fmtNum(weakest.total) : '-'}</b></span>
            <span>Msg'd 24h <b>${sentToday}</b></span>
            <span>Updated <b id="erc-last">${lastRefreshTimestamp ? formatTimeAgo(lastRefreshTimestamp) : 'never'}</b></span>
        </div>
        <div class="seg">
            <button data-emp="both" class="${emp === 'both' ? 'on' : ''}">All</button>
            <button data-emp="none" class="${emp === 'none' ? 'on' : ''}">Unemployed</button>
            <button data-emp="city" class="${emp === 'city' ? 'on' : ''}">City job</button>
        </div>
        <div class="row">
            <select id="erc-sort" aria-label="Sort">${SORTS.map(([k, l]) => `<option value="${k}" ${k === sortKey ? 'selected' : ''}>${l}</option>`).join('')}</select>
            <select id="erc-tpl" aria-label="Template">${templates.map(t => `<option value="${t.id}" ${t.id === activeTemplateId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        </div>
        <label class="chk"><input type="checkbox" id="erc-beat" ${settings.onlyBeatWeakest ? 'checked' : ''} ${weakest ? '' : 'disabled'} />Only players above my weakest employee${weakest ? '' : ' (load staff in Settings)'}</label>
        <div class="list" id="erc-list"></div>
        <div class="pager" id="erc-pager"></div>`;
    }

    function chatButton(p) {
        const st = chatState.get(String(p.id)) || 'chat';
        const map = { chat: ['Chat', ''], opening: ['Opening', 'ghost'], paste: ['Paste', ''], send: ['Send', 'amb'], close: ['Close', 'red'] };
        const [label, cls] = map[st] || map.chat;
        return `<button class="act ${cls}" data-chat="${esc(p.id)}" ${st === 'opening' ? 'disabled' : ''}>${label}</button>`;
    }

    function renderTable() {
        const listEl = box && box.querySelector('#erc-list');
        if (!listEl) return;
        const now = Date.now();
        const list = getFilteredPlayers();
        const per = settings.rowsPerPage || 15;
        const pages = Math.max(1, Math.ceil(list.length / per));
        currentPage = Math.min(Math.max(1, currentPage), pages);
        const rows = list.slice((currentPage - 1) * per, currentPage * per);
        const weakest = weakestStaff();

        const count = box.querySelector('#erc-count');
        if (count) count.textContent = `${list.length}/${currentPlayers.length}`;

        if (!currentPlayers.length) {
            listEl.innerHTML = `<div class="empty">No candidates cached yet.<br>${settings.isKeyAuthorized ? 'Tap Refresh.' : 'Connect your server key in Settings, then tap Refresh.'}</div>`;
        } else if (!rows.length) {
            listEl.innerHTML = `<div class="empty">No candidates match your filters.</div>`;
        } else {
            listEl.innerHTML = rows.map(p => {
                const kind = employmentKind(p);
                const badge = kind === 'none' ? '<span class="badge none">U</span>' : kind === 'city' ? '<span class="badge city">City</span>' : '';
                let diff = '';
                if (weakest) {
                    const d = (p.workStatsRaw || 0) - weakest.total;
                    diff = `<span class="${d > 0 ? 'pos' : 'neg'}">${sign(d)} vs weakest</span>`;
                }
                return `<div class="card" data-id="${esc(p.id)}">
                    <div class="l1"><a class="nm" href="https://www.torn.com/profiles.php?XID=${encodeURIComponent(p.id)}" target="_blank">${esc(p.username)}</a>${badge}<span class="st">${esc(p.workStatsFormatted || fmtNum(p.workStatsRaw))}</span></div>
                    <div class="l2">${diff}<span>Active <span class="erc-active">${formatDuration(activeUpperBoundMins(p, now))}</span></span><span>Msg'd ${p.lastMessagedTimestamp ? formatTimeAgo(p.lastMessagedTimestamp) : 'never'}</span></div>
                    <div class="btns">${chatButton(p)}<button class="act ghost hide" data-hide="${esc(p.id)}" aria-label="Hide player">&#10005;</button></div>
                </div>`;
            }).join('');
        }

        const pager = box.querySelector('#erc-pager');
        if (pager) {
            pager.innerHTML = pages > 1 || hiddenIds.size ? `
                <button class="act ghost" data-page="prev" ${currentPage === 1 ? 'disabled' : ''}>&lsaquo; Prev</button>
                <span class="mut">Page ${currentPage}/${pages}${hiddenIds.size ? ` · ${hiddenIds.size} hidden` : ''}</span>
                <button class="act ghost" data-page="next" ${currentPage === pages ? 'disabled' : ''}>Next &rsaquo;</button>` : '';
            pager.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
                currentPage += b.dataset.page === 'next' ? 1 : -1;
                renderTable();
                const body = box.querySelector('.body');
                if (body) body.scrollTop = 0;
            });
        }

        listEl.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => handleChat(b.dataset.chat));
        listEl.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => {
            hiddenIds.add(String(b.dataset.hide));
            saveHidden();
            renderTable();
        });
    }

    function viewTemplates() {
        const t = activeTemplate();
        const sample = currentPlayers[0] || { username: 'SampleMiner', workStatsFormatted: '54,321' };
        return `
        <div class="tmpl">
            <div style="display:flex;flex-direction:column;gap:6px;min-height:0">
                <button class="act" data-act="tpl-new">+ New template</button>
                <div class="tlist">${templates.map(x => `<div class="titem ${x.id === t.id ? 'on' : ''}" data-tpl="${x.id}">${esc(x.name)}</div>`).join('')}</div>
            </div>
            <div style="display:flex;flex-direction:column;gap:6px;min-height:0">
                <label class="f">Name<input id="erc-tname" value="${esc(t.name)}" /></label>
                <label class="f" style="flex:1">Message <span>Placeholders: {name} and {stats}. <span id="erc-tlen"></span></span>
                    <textarea id="erc-ttext" style="flex:1;min-height:110px;resize:vertical">${esc(t.text)}</textarea></label>
                <span class="mut" style="font-size:11px">Preview (${esc(sample.username)})</span>
                <div class="preview" id="erc-tprev"></div>
                <div class="bar" style="justify-content:space-between">
                    <button class="act red" data-act="tpl-del" ${templates.length <= 1 ? 'disabled' : ''}>Delete</button>
                    <button class="act" data-act="tpl-save">Save</button>
                </div>
            </div>
        </div>`;
    }

    function viewSettings() {
        const weakest = weakestStaff();
        const unitOpts = (sel, weeks) => ['minutes', 'hours', 'days'].concat(weeks ? ['weeks'] : [])
            .map(u => `<option value="${u}" ${sel === u ? 'selected' : ''}>${u}</option>`).join('');
        let online = '';
        for (let h = 1; h <= 24; h++) online += `<option value="${h}" ${settings.lastOnlineWithinFilter === h ? 'selected' : ''}>${h} ${h === 1 ? 'hour' : 'hours'}</option>`;
        const authed = settings.isKeyAuthorized;

        return `
        <fieldset><legend>Data server key</legend>
            <div class="note">Sent to bluefoxenterprises.net, a third-party server. Use a Public-level key only.</div>
            <div class="row">
                <input id="erc-skey" type="password" placeholder="Public API key" value="${esc(settings.apiKeys[settings.activeKeyIndex || 0] || '')}" ${authed ? 'disabled' : ''} />
                <button class="act ${authed ? 'red' : ''}" data-act="${authed ? 'disconnect' : 'connect'}" style="flex:0 0 auto">${authed ? 'Disconnect' : 'Connect'}</button>
            </div>
            <label class="chk"><input type="checkbox" id="erc-allow" ${settings.allowStore ? 'checked' : ''} />Opt in: allow the server to store and use this key to fetch data for the shared list</label>
            <label class="chk"><input type="checkbox" id="erc-http" ${settings.allowHttp ? 'checked' : ''} />Allow HTTP fallback (sends the server key unencrypted)</label>
            <span class="mut">Status: ${authed ? '<span class="pos">Connected</span>' : 'Not connected'}</span>
        </fieldset>

        <fieldset><legend>Staff benchmark</legend>
            <span class="mut">Torn API custom key with company employees only. Stays in this browser and only goes to api.torn.com.</span>
            <div class="row">
                <input id="erc-tkey" type="password" placeholder="Custom key" value="${esc(settings.tornApiKey)}" />
                <button class="act" data-act="staff" style="flex:0 0 auto">Load staff</button>
            </div>
            <span class="mut">${weakest ? `${staff.list.length} staff loaded ${formatTimeAgo(staff.fetchedAt)}. Weakest: ${esc(weakest.name)} (${esc(weakest.position)}) ${fmtNum(weakest.total)}` : 'No staff loaded.'}</span>
        </fieldset>

        <fieldset><legend>Filters</legend>
            <div class="grid">
                <label class="f">Stat range
                    <div class="row"><input id="erc-min" type="number" placeholder="Min" value="${esc(settings.statFilters.min)}" /><input id="erc-max" type="number" placeholder="Max" value="${esc(settings.statFilters.max)}" /></div>
                </label>
                <label class="f">Last online within<select id="erc-online">${online}</select></label>
                <label class="f">Hide if messaged within
                    <div class="row"><input id="erc-lmv" type="number" min="0" value="${settings.lastMessagedFilter.value}" /><select id="erc-lmu">${unitOpts(settings.lastMessagedFilter.unit, true)}</select></div>
                </label>
                <label class="f">Skip chat if messaged within
                    <div class="row"><input id="erc-scv" type="number" min="0" value="${settings.skipChatFilter.value}" /><select id="erc-scu">${unitOpts(settings.skipChatFilter.unit, false)}</select></div>
                </label>
                <label class="f">Rows per page<select id="erc-rows">${[10, 15, 25, 50].map(n => `<option ${settings.rowsPerPage === n ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
            </div>
            <label class="chk"><input type="checkbox" id="erc-hidedis" ${settings.hideChatDisabled ? 'checked' : ''} />Hide people with chat disabled</label>
            <div class="bar" style="justify-content:space-between">
                <span class="mut">${hiddenIds.size} player(s) hidden</span>
                <button class="act ghost sm" data-act="unhide" ${hiddenIds.size ? '' : 'disabled'}>Clear hidden list</button>
            </div>
            <div class="bar" style="justify-content:flex-end"><button class="act" data-act="save-filters">Save filters</button></div>
        </fieldset>
        <div class="mut" style="text-align:center;font-size:11px">Recruitment Console PDA v${VERSION}</div>`;
    }

    // ---------- Event binding ----------
    function bindStatic() {
        box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { ui.tab = b.dataset.tab; saveUi(); render(); });
        const q = sel => box.querySelector(sel);
        const on = (act, fn) => { const b = q(`[data-act="${act}"]`); if (b) b.onclick = fn; };

        on('refresh', () => refreshCandidates());
        on('close', () => toggle(false));

        // Candidates
        const search = q('#erc-search');
        if (search) search.oninput = () => { settings.usernameFilter = search.value; saveSettings(); currentPage = 1; renderTable(); };
        box.querySelectorAll('[data-emp]').forEach(b => b.onclick = () => {
            settings.employmentType = b.dataset.emp; saveSettings(); currentPage = 1;
            box.querySelectorAll('[data-emp]').forEach(x => x.classList.toggle('on', x === b));
            renderTable();
        });
        const beat = q('#erc-beat');
        if (beat) beat.onchange = () => { settings.onlyBeatWeakest = beat.checked; saveSettings(); currentPage = 1; renderTable(); };
        const tpl = q('#erc-tpl');
        if (tpl) tpl.onchange = () => { activeTemplateId = parseInt(tpl.value); gmSetValue(ACTIVE_TEMPLATE_KEY, activeTemplateId); };
        const sortSel = q('#erc-sort');
        if (sortSel) sortSel.onchange = () => {
            const [col, dir] = sortSel.value.split('|');
            settings.sortColumn = col; settings.sortDirection = dir;
            saveSettings(); sortPlayers(); currentPage = 1; renderTable();
        };

        // Templates
        box.querySelectorAll('[data-tpl]').forEach(el => el.onclick = () => {
            activeTemplateId = parseInt(el.dataset.tpl); gmSetValue(ACTIVE_TEMPLATE_KEY, activeTemplateId); render();
        });
        const ttext = q('#erc-ttext');
        if (ttext) {
            const sample = currentPlayers[0] || { username: 'SampleMiner', workStatsFormatted: '54,321' };
            const upd = () => {
                const out = personalise(ttext.value, sample);
                q('#erc-tprev').textContent = out;
                q('#erc-tlen').textContent = `${out.length} characters.`;
            };
            ttext.oninput = upd;
            upd();
        }
        on('tpl-new', () => {
            const id = Math.max(0, ...templates.map(t => t.id)) + 1;
            templates.push({ id, name: `Template ${id}`, text: 'Hi {name}, ' });
            activeTemplateId = id;
            gmSetValue(TEMPLATES_KEY, templates); gmSetValue(ACTIVE_TEMPLATE_KEY, id);
            render();
        });
        on('tpl-save', () => {
            const t = activeTemplate();
            t.name = q('#erc-tname').value.trim() || `Template ${t.id}`;
            t.text = q('#erc-ttext').value;
            gmSetValue(TEMPLATES_KEY, templates);
            setStatus(`Saved "${t.name}".`, 'ok');
            render();
        });
        on('tpl-del', () => {
            const t = activeTemplate();
            if (templates.length <= 1 || !confirm(`Delete template "${t.name}"?`)) return;
            templates = templates.filter(x => x.id !== t.id);
            activeTemplateId = templates[0].id;
            gmSetValue(TEMPLATES_KEY, templates); gmSetValue(ACTIVE_TEMPLATE_KEY, activeTemplateId);
            render();
        });

        // Settings
        const allowBox = q('#erc-allow');
        if (allowBox) allowBox.onchange = () => {
            settings.allowStore = allowBox.checked; saveSettings();
            if (settings.isKeyAuthorized) setStatus('Opt-in changed. Disconnect and connect again to apply it on the server.', 'err');
        };
        const http = q('#erc-http');
        if (http) http.onchange = () => { settings.allowHttp = http.checked; saveSettings(); };
        on('connect', () => {
            const key = q('#erc-skey').value.trim();
            if (!key) return setStatus('Enter a public API key.', 'err');
            settings.apiKeys[settings.activeKeyIndex || 0] = key;
            saveSettings();
            setStatus('Connecting...', '');
            serverGet({ authorize: key, allow: settings.allowStore ? '1' : '0' }, data => {
                if (data.success === true && data.status === 'authorized') {
                    settings.isKeyAuthorized = true; saveSettings();
                    setStatus(String(data.message || 'Server key connected.'), 'ok');
                } else setStatus(String(data.message || data.error || 'Connection failed.'), 'err');
                render();
            }, msg => { setStatus(msg, 'err'); render(); });
        });
        on('disconnect', () => {
            setStatus('Disconnecting...', '');
            serverGet({ revoke: settings.apiKeys[settings.activeKeyIndex || 0] || '', allow: settings.allowStore ? '1' : '0' }, data => {
                if (data.success && data.key_status === 'revoked') {
                    settings.isKeyAuthorized = false; saveSettings();
                    setStatus('Server key disconnected.', 'ok');
                } else setStatus(String(data.message || data.error || 'Disconnection failed.'), 'err');
                render();
            }, msg => { setStatus(msg, 'err'); render(); });
        });
        on('staff', () => {
            settings.tornApiKey = q('#erc-tkey').value.trim();
            saveSettings();
            fetchStaff();
        });
        on('unhide', () => {
            if (!confirm(`Unhide ${hiddenIds.size} player(s)?`)) return;
            hiddenIds.clear(); saveHidden(); render();
        });
        on('save-filters', () => {
            settings.statFilters = { min: q('#erc-min').value, max: q('#erc-max').value };
            settings.lastOnlineWithinFilter = parseInt(q('#erc-online').value) || 4;
            settings.lastMessagedFilter = { value: parseInt(q('#erc-lmv').value) || 0, unit: q('#erc-lmu').value };
            settings.skipChatFilter = { value: parseInt(q('#erc-scv').value) || 0, unit: q('#erc-scu').value };
            settings.rowsPerPage = parseInt(q('#erc-rows').value) || 15;
            settings.hideChatDisabled = q('#erc-hidedis').checked;
            saveSettings();
            currentPage = 1;
            setStatus('Filters saved.', 'ok');
            render();
        });

    }

    // ---------- Panel ----------
    // Keep the panel or bar inside the part of the screen the keyboard leaves visible.
    function fitViewport() {
        if (!box || box.style.display !== 'flex') return;
        const vv = window.visualViewport;
        if (!vv) return;
        const top = Math.max(0, vv.offsetTop), h = vv.height;
        box.style.bottom = 'auto';
        if (box.classList.contains('docked')) {
            box.style.height = '';
            box.style.top = (ui.dockPos === 'bottom' ? top + h - box.offsetHeight : top) + 'px';
        } else {
            box.style.top = top + 'px';
            box.style.height = h + 'px';
        }
    }

    function toggle(open) {
        ui.open = open;
        saveUi();
        box.style.display = open ? 'flex' : 'none';
        try { if (box.hasAttribute('popover')) { if (open) box.showPopover(); else box.hidePopover(); } } catch (e) { /* already in that state */ }
        btn.style.display = open ? 'none' : '';
        if (open) render();
    }

    // ---------- Start ----------
    async function init() {
        if (document.getElementById('erc')) return;
        const style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);

        btn = document.createElement('button');
        btn.id = 'erc-btn';
        btn.textContent = '⛏ Recruit';
        document.body.appendChild(btn);

        box = document.createElement('div');
        box.id = 'erc';
        // Use the browser's top layer when available (above Torn's chat whatever its z-index);
        // otherwise attach after <body> so the console comes last in the page and wins ties.
        if ('popover' in HTMLElement.prototype) box.setAttribute('popover', 'manual');
        document.documentElement.appendChild(box);

        btn.onclick = () => toggle(box.style.display !== 'flex');

        const now = Date.now();
        currentPlayers = (await getAllCachedPlayers())
            .filter(p => now - (p.timestamp || 0) <= DAY_MS)
            .map(p => {
                const raw = p.workStatsRaw !== undefined ? p.workStatsRaw : (parseInt(String(p.workStatsFormatted || '').replace(/,/g, '')) || 0);
                return {
                    id: String(p.id),
                    username: String(p.username || 'Unknown'),
                    workStatsRaw: raw,
                    workStatsFormatted: fmtNum(raw),
                    employmentStatus: String(p.employmentStatus || 'Unemployed'),
                    timestamp: p.timestamp || now,
                    dropTimestamp: p.dropTimestamp || null,
                    isFreshSearchHit: false,
                    lastMessagedTimestamp: p.lastMessagedTimestamp || null,
                    chatDisabled: p.chatDisabled || false
                };
            });
        sortPlayers();
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', fitViewport);
            window.visualViewport.addEventListener('scroll', fitViewport);
        }
        ui.open = false; // always start closed on a phone
        btn.style.display = '';

        // Live update of "Active" and last-refresh every 10 seconds.
        setInterval(() => {
            if (!box || box.style.display !== 'flex' || ui.tab !== 'cand' || dockId) return;
            const n = Date.now();
            const last = box.querySelector('#erc-last');
            if (last) last.textContent = lastRefreshTimestamp ? formatTimeAgo(lastRefreshTimestamp) : 'Never';
            box.querySelectorAll('#erc-list .card[data-id]').forEach(tr => {
                const p = currentPlayers.find(x => String(x.id) === tr.dataset.id);
                const cell = tr.querySelector('.erc-active');
                if (p && cell) cell.textContent = formatDuration(activeUpperBoundMins(p, n));
            });
        }, 10000);

    }

    if (document.readyState === 'complete') init();
    else window.addEventListener('load', init);
    setTimeout(init, 1500);
})();
