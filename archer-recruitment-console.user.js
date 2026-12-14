// ==UserScript==
// @name         Employee Recruitment Console (SterlingArcher edit)
// @namespace    sterlingarcher.torn
// @version      3.2.1
// @description  Lists unemployed or city-job players with high working stats, compares them with your weakest employee, and helps you message them. Based on BBSmalls' Employee Recruitment Console.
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
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/archer-recruitment-console.user.js
// ==/UserScript==

/*
 * v3.1.0 layout (styled to match Archer Mining Co Advisor):
 *  - "Recruit" button bottom left opens a resizable, draggable panel. Size and position are remembered.
 *  - Tabs: Candidates, Templates, Settings. No pop-up modals; messages show in a status line.
 *  - Candidates tab: summary tiles, live search, employment and "beats weakest" quick filters,
 *    template picker, sticky table header, badges for Unemployed and City job, chat progress kept between refreshes.
 *  - Templates tab: editor with a live preview.
 *
 * v3.0.0 changes from the original (v2.43.32):
 *  - Updates come from github.com/Ste5144/Torn-Script (hosted with BBSmalls' agreement), not the original's Greasy Fork page.
 *  - HTTPS first to the data server; plain HTTP only if "Allow HTTP fallback" is ticked.
 *  - "Allow the server to store my key" unticked by default.
 *  - All server text escaped before display.
 *  - Chat flow is one action per click: Chat opens, Paste fills the box, Send presses Enter once, Close closes.
 *    (v3.1.1: Send restored from the original, now checks the message actually went.)
 *  - v3.2.0: compact layout under 470px wide (TornPDA), opt-in to share your key with the server saved in Settings.
 *  - Optional staff benchmark from your own Torn API key (company employees only, stays in this browser).
 *  - Hide button; template placeholders {name} and {stats}.
 */

(function () {
    'use strict';

    // ---------- Storage keys ----------
    const SETTINGS_KEY = 'torn_dev_settings_v11';
    const UI_KEY = 'sa_erc_ui_v2';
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

    let settings = Object.assign({}, DEFAULT_SETTINGS, GM_getValue(SETTINGS_KEY, {}));
    delete settings.apiDomain;
    delete settings.uiScale;
    const saveSettings = () => GM_setValue(SETTINGS_KEY, settings);
    saveSettings();

    let templates = GM_getValue(TEMPLATES_KEY, DEFAULT_TEMPLATES);
    if (!Array.isArray(templates) || templates.length === 0) templates = DEFAULT_TEMPLATES.slice();
    let activeTemplateId = GM_getValue(ACTIVE_TEMPLATE_KEY, null);
    if (!templates.some(t => t.id === activeTemplateId)) activeTemplateId = templates[0].id;

    let lastRefreshTimestamp = GM_getValue(LAST_REFRESH_KEY, null);
    let hiddenIds = new Set((GM_getValue(HIDDEN_KEY, []) || []).map(String));
    let staff = GM_getValue(STAFF_KEY, null); // { fetchedAt, list: [{ id, name, position, total }] } sorted ascending
    let ui = Object.assign({ open: false, tab: 'cand', left: null, top: null, width: 580, height: 540 }, GM_getValue(UI_KEY, {}));
    const saveUi = () => GM_setValue(UI_KEY, ui);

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
    const saveHidden = () => GM_setValue(HIDDEN_KEY, Array.from(hiddenIds));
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

    function setTextareaValue(el, text) {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set;
        setter.call(el, text);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.focus();
    }

    // ---------- Network ----------
    function serverGet(params, onJson, onFail) {
        const query = new URLSearchParams(params).toString();
        const fail = scheme => {
            if (scheme === 'https' && settings.allowHttp) return attempt('http');
            if (scheme === 'https') return onFail('Secure (HTTPS) connection to the data server failed. It may not support HTTPS. To use it anyway, tick "Allow HTTP fallback" in Settings (your server key is then sent unencrypted).');
            onFail('Network request failed. The data server may be offline.');
        };
        const attempt = scheme => GM_xmlhttpRequest({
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
        GM_xmlhttpRequest({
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
                    GM_setValue(STAFF_KEY, staff);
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
            GM_setValue(LAST_REFRESH_KEY, lastRefreshTimestamp);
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
            renderTable();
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
                setStatus(`Chat with ${player ? player.username : id} did not open. Try again or use their profile.`, 'err');
                return render();
            }
            if (blocked) setStatus(`${player ? player.username : id} has chat disabled.`, 'err');
            else if (recent) setStatus(`${player ? player.username : id} was messaged ${formatTimeAgo(lastMsg)}. Skipped.`, 'err');
            chatState.set(id, (blocked || recent) ? 'close' : 'paste');

        } else if (state === 'paste') {
            const text = personalise(activeTemplate().text, player);
            GM_setClipboard(text);
            const w = findOpenChatWindow(id);
            const ta = w && w.querySelector('textarea');
            if (ta) setTextareaValue(ta, text);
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
            ta.focus();
            const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
            ta.dispatchEvent(new KeyboardEvent('keydown', opts));
            ta.dispatchEvent(new KeyboardEvent('keypress', opts));
            ta.dispatchEvent(new KeyboardEvent('keyup', opts));
            await new Promise(r => setTimeout(r, 400));
            const sent = !ta.isConnected || !ta.value.trim();
            // Logged either way: if Torn ignored the key press, you finish it by pressing Enter yourself.
            if (player) {
                player.lastMessagedTimestamp = Date.now();
                await saveCachedPlayer(player);
            }
            setStatus(sent ? `Sent to ${player ? player.username : id}.` : 'Torn did not take the Enter press. Press Enter in the chat box yourself, then click Close.', sent ? 'ok' : 'err');
            chatState.set(id, 'close');

        } else if (state === 'close') {
            closeChatWindow(id);
            chatState.delete(id);
        }
        render();
    }

    // ---------- Styles ----------
    const CSS = `
    #erc-btn{position:fixed;left:14px;bottom:70px;z-index:99999;background:#1f6f6b;color:#fff;border:0;border-radius:18px;padding:7px 13px;font:600 12px Arial;cursor:pointer;box-shadow:0 2px 6px rgba(0,0,0,.4)}
    #erc{position:fixed;z-index:99999;min-width:300px;min-height:300px;max-width:calc(100vw - 8px);max-height:calc(100vh - 16px);background:#1c2220;color:#e6ebe8;border:1px solid #2f3835;border-radius:8px;font:12px/1.4 Arial,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);display:none;flex-direction:column;overflow:hidden;resize:both;box-sizing:border-box}
    #erc *{box-sizing:border-box}
    #erc header{background:#18201e;padding:8px 10px;border-bottom:1px solid #2f3835;display:flex;gap:6px;align-items:center;cursor:move;flex-shrink:0;touch-action:none;user-select:none}
    #erc h2{font-size:14px;margin:0 6px 0 0;color:#e6ebe8;white-space:nowrap}
    #erc .tab{background:transparent;color:#5fb8b1;border:1px solid #5fb8b1;border-radius:4px;padding:3px 9px;cursor:pointer;font-size:12px}
    #erc .tab.on{background:#5fb8b1;color:#141917}
    #erc .act{background:#5fb8b1;color:#141917;border:0;border-radius:4px;padding:4px 10px;cursor:pointer;font-weight:600;font-size:12px;white-space:nowrap}
    #erc .act:disabled{opacity:.45;cursor:not-allowed}
    #erc .act.ghost{background:transparent;color:#9aa6a1;border:1px solid #2f3835}
    #erc .act.red{background:#ec7a6f}
    #erc .act.amb{background:#e0a640}
    #erc .act.sm{padding:2px 7px;font-size:11px}
    #erc .close{margin-left:auto;background:transparent;border:0;color:#9aa6a1;font-size:16px;cursor:pointer;padding:0 4px}
    #erc .status{padding:5px 10px;font-size:11px;border-bottom:1px solid #2f3835;flex-shrink:0}
    #erc .status.ok{color:#6cc57a;background:#1a2a20} #erc .status.err{color:#e0a640;background:#2a2518} #erc .status.plain{color:#9aa6a1}
    #erc .body{flex:1;overflow:auto;padding:8px 10px;display:flex;flex-direction:column;gap:8px;min-height:0}
    #erc .tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(115px,1fr));gap:6px}
    #erc .tile{border:1px solid #2f3835;border-radius:6px;padding:5px 8px;min-width:0}
    #erc .tile b{display:block;font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #erc .tile span{color:#9aa6a1;font-size:10px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    #erc .bar{display:flex;flex-wrap:wrap;gap:6px;align-items:center}
    #erc .seg{display:inline-flex;border:1px solid #2f3835;border-radius:4px;overflow:hidden}
    #erc .seg button{background:transparent;color:#9aa6a1;border:0;padding:3px 8px;cursor:pointer;font-size:11px}
    #erc .seg button.on{background:#5fb8b1;color:#141917;font-weight:600}
    #erc .chk{display:inline-flex;align-items:center;gap:4px;color:#9aa6a1;font-size:11px;cursor:pointer}
    #erc input,#erc select,#erc textarea{background:#141917;color:#e6ebe8;border:1px solid #2f3835;border-radius:4px;padding:4px 6px;font-size:12px;font-family:Arial,sans-serif}
    #erc input[type=checkbox]{accent-color:#5fb8b1;padding:0}
    #erc .search{flex:1;min-width:110px}
    #erc .tw{flex:1;overflow:auto;border:1px solid #2f3835;border-radius:6px;min-height:120px}
    #erc table{border-collapse:collapse;width:100%;font-size:12px}
    #erc th,#erc td{padding:5px 6px;border-bottom:1px solid #2f3835;text-align:right;white-space:nowrap}
    #erc th{position:sticky;top:0;background:#232b29;color:#9aa6a1;font-weight:600;cursor:pointer;z-index:1}
    #erc th:first-child,#erc td:first-child{text-align:left}
    #erc td.name{max-width:150px;overflow:hidden;text-overflow:ellipsis}
    #erc td.acts{text-align:right}
    #erc tbody tr:hover{background:#22302d}
    #erc a{color:#5fb8b1;text-decoration:none} #erc a:hover{text-decoration:underline}
    #erc .badge{display:inline-block;font-size:9px;line-height:13px;padding:0 4px;border-radius:3px;margin-left:5px;border:1px solid;vertical-align:1px}
    #erc .badge.none{color:#6cc57a;border-color:#3d6b46} #erc .badge.city{color:#e0a640;border-color:#6e5a2c}
    #erc .pos{color:#6cc57a} #erc .neg{color:#ec7a6f} #erc .mut{color:#9aa6a1} #erc .stat{color:#e6ebe8;font-weight:600}
    #erc .pager{display:flex;justify-content:space-between;align-items:center;flex-shrink:0}
    #erc .empty{padding:24px;text-align:center;color:#9aa6a1}
    #erc fieldset{border:1px solid #2f3835;border-radius:6px;padding:8px 10px;margin:0;display:flex;flex-direction:column;gap:8px}
    #erc legend{color:#5fb8b1;font-weight:600;padding:0 4px}
    #erc .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}
    #erc label.f{display:flex;flex-direction:column;gap:3px;color:#9aa6a1;font-size:11px}
    #erc .row{display:flex;gap:4px} #erc .row > *{flex:1;min-width:0}
    #erc .note{border-left:3px solid #e0a640;background:#2a2518;padding:5px 8px;border-radius:0 4px 4px 0;color:#d8cfb8;font-size:11px}
    #erc .tmpl{display:grid;grid-template-columns:140px 1fr;gap:8px;flex:1;min-height:0}
    #erc .sub{display:none;font-size:10px;font-weight:400}
    #erc.narrow header{padding:6px;gap:4px;flex-wrap:wrap}
    #erc.narrow h2{display:none}
    #erc.narrow .tab{padding:3px 6px;font-size:11px}
    #erc.narrow .act{padding:3px 7px;font-size:11px}
    #erc.narrow .body{padding:6px;gap:6px}
    #erc.narrow .tiles{grid-template-columns:1fr 1fr;gap:4px}
    #erc.narrow .tile{padding:3px 6px} #erc.narrow .tile b{font-size:13px}
    #erc.narrow th,#erc.narrow td{padding:4px 3px;font-size:11px}
    #erc.narrow .c-diff,#erc.narrow .c-msg{display:none}
    #erc.narrow .sub{display:block}
    #erc.narrow td.name{max-width:100px}
    #erc.narrow .act.sm{padding:2px 5px;font-size:10px}
    #erc.narrow .tmpl{grid-template-columns:1fr}
    #erc.narrow .tlist{max-height:90px}
    #erc.narrow .seg button{padding:3px 6px}
    #erc .tlist{border:1px solid #2f3835;border-radius:6px;overflow:auto;display:flex;flex-direction:column}
    #erc .titem{padding:6px 8px;cursor:pointer;border-left:3px solid transparent;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#9aa6a1}
    #erc .titem.on{border-left-color:#5fb8b1;background:#22302d;color:#e6ebe8}
    #erc .preview{border:1px dashed #2f3835;border-radius:6px;padding:6px 8px;color:#cfd8d4;font-size:11px;white-space:pre-wrap;word-break:break-word}
    `;

    // ---------- Rendering ----------
    let box, btn;

    function setStatus(text, kind) {
        status = { text, kind: kind || 'plain' };
        const n = box && box.querySelector('.status');
        if (n) { n.textContent = text; n.className = `status ${status.kind}`; n.style.display = text ? '' : 'none'; }
    }

    function render() {
        if (!box) return;
        const tabs = [['cand', 'Candidates'], ['tmpl', 'Templates'], ['set', 'Settings']];
        let h = `<header>
            <h2>Recruitment</h2>
            ${tabs.map(([k, l]) => `<button class="tab ${ui.tab === k ? 'on' : ''}" data-tab="${k}">${l}</button>`).join('')}
            <button class="act" data-act="refresh" ${loading ? 'disabled' : ''}>${loading ? 'Loading...' : 'Refresh'}</button>
            <button class="close" data-act="close" title="Close">&times;</button>
        </header>
        <div class="status ${status.kind}" style="${status.text ? '' : 'display:none'}">${esc(status.text)}</div>
        <div class="body">`;
        if (ui.tab === 'tmpl') h += viewTemplates();
        else if (ui.tab === 'set') h += viewSettings();
        else h += viewCandidates();
        box.innerHTML = h + '</div>';
        if (ui.tab === 'cand') renderTable();
        bindStatic();
    }

    function viewCandidates() {
        const weakest = weakestStaff();
        const now = Date.now();
        const sentToday = currentPlayers.filter(p => p.lastMessagedTimestamp && now - p.lastMessagedTimestamp < DAY_MS).length;
        const emp = settings.employmentType;
        return `
        <div class="tiles">
            <div class="tile"><span>Showing / cached</span><b id="erc-count">-</b></div>
            <div class="tile" title="${weakest ? esc(`${weakest.name} (${weakest.position})`) : ''}"><span>Weakest employee${weakest ? ` · ${esc(weakest.position)}` : ''}</span><b>${weakest ? fmtNum(weakest.total) : '<span class="mut" style="font-size:11px">Load in Settings</span>'}</b></div>
            <div class="tile"><span>Messaged (24h)</span><b>${sentToday}</b></div>
            <div class="tile"><span>Last refresh</span><b id="erc-last">${lastRefreshTimestamp ? formatTimeAgo(lastRefreshTimestamp) : 'Never'}</b></div>
        </div>
        <div class="bar">
            <input class="search" id="erc-search" type="search" placeholder="Search name..." value="${esc(settings.usernameFilter)}" />
            <div class="seg">
                <button data-emp="both" class="${emp === 'both' ? 'on' : ''}">All</button>
                <button data-emp="none" class="${emp === 'none' ? 'on' : ''}">Unemployed</button>
                <button data-emp="city" class="${emp === 'city' ? 'on' : ''}">City job</button>
            </div>
            <label class="chk" title="${weakest ? '' : 'Load your staff in Settings first'}"><input type="checkbox" id="erc-beat" ${settings.onlyBeatWeakest ? 'checked' : ''} ${weakest ? '' : 'disabled'} />Beats weakest</label>
        </div>
        <div class="bar">
            <span class="mut">Template</span>
            <select id="erc-tpl" style="flex:1;min-width:120px">${templates.map(t => `<option value="${t.id}" ${t.id === activeTemplateId ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select>
        </div>
        <div class="tw"><table>
            <thead><tr>
                <th data-sort="username">Player${arrow('username')}</th>
                <th data-sort="workStatsRaw">Stats${arrow('workStatsRaw')}</th>
                <th class="c-diff" data-sort="workStatsRaw" title="Total working stats minus your weakest employee's total">vs weakest</th>
                <th data-sort="active" title="Upper estimate of time since last active">Active${arrow('active')}</th>
                <th class="c-msg" data-sort="lastMsg">Msg'd${arrow('lastMsg')}</th>
                <th style="cursor:default"></th>
            </tr></thead>
            <tbody id="erc-tbody"></tbody>
        </table></div>
        <div class="pager" id="erc-pager"></div>`;
    }

    function arrow(col) {
        return settings.sortColumn !== col ? '' : (settings.sortDirection === 'asc' ? ' ▲' : ' ▼');
    }

    function chatButton(p) {
        const st = chatState.get(String(p.id)) || 'chat';
        const map = {
            chat: ['Chat', ''],
            opening: ['Opening', 'ghost'],
            paste: ['Paste', ''],
            send: ['Send', 'amb'],
            close: ['Close', 'red']
        };
        const [label, cls] = map[st] || map.chat;
        return `<button class="act sm ${cls}" data-chat="${esc(p.id)}" ${st === 'opening' ? 'disabled' : ''}>${label}</button>`;
    }

    function renderTable() {
        const tbody = box && box.querySelector('#erc-tbody');
        if (!tbody) return;
        const now = Date.now();
        const list = getFilteredPlayers();
        const per = settings.rowsPerPage || 15;
        const pages = Math.max(1, Math.ceil(list.length / per));
        currentPage = Math.min(Math.max(1, currentPage), pages);
        const rows = list.slice((currentPage - 1) * per, currentPage * per);
        const weakest = weakestStaff();

        const count = box.querySelector('#erc-count');
        if (count) count.textContent = `${list.length} / ${currentPlayers.length}`;

        if (!currentPlayers.length) {
            tbody.innerHTML = `<tr><td colspan="6" class="empty">No candidates cached yet. ${settings.isKeyAuthorized ? 'Press Refresh.' : 'Connect your server key in Settings, then press Refresh.'}</td></tr>`;
        } else if (!rows.length) {
            tbody.innerHTML = `<tr><td colspan="6" class="empty">No candidates match your filters.</td></tr>`;
        } else {
            tbody.innerHTML = rows.map(p => {
                const kind = employmentKind(p);
                const badge = kind === 'none' ? '<span class="badge none">U</span>' : kind === 'city' ? '<span class="badge city">City</span>' : '';
                let diff = '<span class="mut">-</span>';
                if (weakest) {
                    const d = (p.workStatsRaw || 0) - weakest.total;
                    diff = `<span class="${d > 0 ? 'pos' : 'neg'}">${sign(d)}</span>`;
                }
                return `<tr data-id="${esc(p.id)}">
                    <td class="name" title="${esc(p.employmentStatus)}"><a href="https://www.torn.com/profiles.php?XID=${encodeURIComponent(p.id)}" target="_blank">${esc(p.username)}</a>${badge}</td>
                    <td class="stat">${esc(p.workStatsFormatted || fmtNum(p.workStatsRaw))}${weakest ? `<div class="sub">${diff}</div>` : ''}</td>
                    <td class="c-diff">${diff}</td>
                    <td class="mut erc-active">${formatDuration(activeUpperBoundMins(p, now))}</td>
                    <td class="mut c-msg">${p.lastMessagedTimestamp ? formatTimeAgo(p.lastMessagedTimestamp) : '-'}</td>
                    <td class="acts">${chatButton(p)} <button class="act sm ghost" data-hide="${esc(p.id)}" title="Hide this player permanently">&#10005;</button></td>
                </tr>`;
            }).join('');
        }

        const pager = box.querySelector('#erc-pager');
        if (pager) {
            pager.innerHTML = `
                <div class="bar">
                    <button class="act sm ghost" data-page="first" ${currentPage === 1 ? 'disabled' : ''}>&laquo;</button>
                    <button class="act sm ghost" data-page="prev" ${currentPage === 1 ? 'disabled' : ''}>&lsaquo;</button>
                    <span class="mut">Page ${currentPage} of ${pages}</span>
                    <button class="act sm ghost" data-page="next" ${currentPage === pages ? 'disabled' : ''}>&rsaquo;</button>
                    <button class="act sm ghost" data-page="last" ${currentPage === pages ? 'disabled' : ''}>&raquo;</button>
                </div>
                <span class="mut">${hiddenIds.size} hidden</span>`;
            pager.querySelectorAll('[data-page]').forEach(b => b.onclick = () => {
                const a = b.dataset.page;
                currentPage = a === 'first' ? 1 : a === 'prev' ? currentPage - 1 : a === 'next' ? currentPage + 1 : pages;
                renderTable();
            });
        }

        tbody.querySelectorAll('[data-chat]').forEach(b => b.onclick = () => handleChat(b.dataset.chat));
        tbody.querySelectorAll('[data-hide]').forEach(b => b.onclick = () => {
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
        </fieldset>`;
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
        if (tpl) tpl.onchange = () => { activeTemplateId = parseInt(tpl.value); GM_setValue(ACTIVE_TEMPLATE_KEY, activeTemplateId); };
        box.querySelectorAll('th[data-sort]').forEach(th => th.onclick = () => {
            const col = th.dataset.sort;
            settings.sortDirection = settings.sortColumn === col && settings.sortDirection === 'asc' ? 'desc' : 'asc';
            settings.sortColumn = col;
            saveSettings();
            sortPlayers();
            currentPage = 1;
            render();
        });

        // Templates
        box.querySelectorAll('[data-tpl]').forEach(el => el.onclick = () => {
            activeTemplateId = parseInt(el.dataset.tpl); GM_setValue(ACTIVE_TEMPLATE_KEY, activeTemplateId); render();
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
            GM_setValue(TEMPLATES_KEY, templates); GM_setValue(ACTIVE_TEMPLATE_KEY, id);
            render();
        });
        on('tpl-save', () => {
            const t = activeTemplate();
            t.name = q('#erc-tname').value.trim() || `Template ${t.id}`;
            t.text = q('#erc-ttext').value;
            GM_setValue(TEMPLATES_KEY, templates);
            setStatus(`Saved "${t.name}".`, 'ok');
            render();
        });
        on('tpl-del', () => {
            const t = activeTemplate();
            if (templates.length <= 1 || !confirm(`Delete template "${t.name}"?`)) return;
            templates = templates.filter(x => x.id !== t.id);
            activeTemplateId = templates[0].id;
            GM_setValue(TEMPLATES_KEY, templates); GM_setValue(ACTIVE_TEMPLATE_KEY, activeTemplateId);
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

        bindDrag();
    }

    // ---------- Panel: open/close, drag, resize ----------
    const NARROW_PX = 470;
    function updateNarrow() { if (box) box.classList.toggle('narrow', box.offsetWidth < NARROW_PX); }

    function placePanel() {
        if (window.innerWidth < 600) {
            // Phone / TornPDA: use the full width of the screen.
            Object.assign(box.style, { width: (window.innerWidth - 8) + 'px', height: Math.min(ui.height || 540, window.innerHeight - 70) + 'px', left: '4px', top: '4px' });
            updateNarrow();
            return;
        }
        const w = Math.min(ui.width || 580, window.innerWidth - 16);
        const h = Math.min(ui.height || 540, window.innerHeight - 16);
        let left = ui.left, top = ui.top;
        if (left === null || top === null) { left = 14; top = Math.max(8, window.innerHeight - h - 110); }
        left = Math.min(Math.max(0, left), Math.max(0, window.innerWidth - 120));
        top = Math.min(Math.max(0, top), Math.max(0, window.innerHeight - 60));
        Object.assign(box.style, { width: w + 'px', height: h + 'px', left: left + 'px', top: top + 'px' });
        updateNarrow();
    }

    function toggle(open) {
        ui.open = open;
        saveUi();
        box.style.display = open ? 'flex' : 'none';
        if (open) { placePanel(); render(); }
    }

    function bindDrag() {
        const header = box.querySelector('header');
        if (!header) return;
        let sx, sy, ix, iy, dragging = false;
        const start = (x, y) => { dragging = true; sx = x; sy = y; ix = box.offsetLeft; iy = box.offsetTop; };
        const move = (x, y) => {
            if (!dragging) return;
            box.style.left = Math.max(0, ix + x - sx) + 'px';
            box.style.top = Math.max(0, iy + y - sy) + 'px';
        };
        const stop = () => {
            if (!dragging) return;
            dragging = false;
            ui.left = box.offsetLeft; ui.top = box.offsetTop; saveUi();
        };
        const isControl = t => t.closest('button, input, select');
        header.onmousedown = e => {
            if (isControl(e.target)) return;
            start(e.clientX, e.clientY);
            document.onmousemove = ev => move(ev.clientX, ev.clientY);
            document.onmouseup = () => { stop(); document.onmousemove = null; document.onmouseup = null; };
        };
        header.ontouchstart = e => { if (!isControl(e.target) && e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY); };
        header.ontouchmove = e => { if (e.touches.length === 1) move(e.touches[0].clientX, e.touches[0].clientY); };
        header.ontouchend = stop;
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
        document.body.appendChild(box);

        btn.onclick = () => toggle(box.style.display !== 'flex');

        // Remember size after the user drags the resize corner.
        if (window.ResizeObserver) {
            let t;
            new ResizeObserver(() => {
                if (box.style.display !== 'flex') return;
                updateNarrow();
                if (window.innerWidth < 600) return;
                clearTimeout(t);
                t = setTimeout(() => { ui.width = box.offsetWidth; ui.height = box.offsetHeight; saveUi(); }, 300);
            }).observe(box);
        }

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
        if (ui.open) toggle(true);

        // Live update of "Active" and last-refresh every 10 seconds.
        setInterval(() => {
            if (!box || box.style.display !== 'flex' || ui.tab !== 'cand') return;
            const n = Date.now();
            const last = box.querySelector('#erc-last');
            if (last) last.textContent = lastRefreshTimestamp ? formatTimeAgo(lastRefreshTimestamp) : 'Never';
            box.querySelectorAll('#erc-tbody tr[data-id]').forEach(tr => {
                const p = currentPlayers.find(x => String(x.id) === tr.dataset.id);
                const cell = tr.querySelector('.erc-active');
                if (p && cell) cell.textContent = formatDuration(activeUpperBoundMins(p, n));
            });
        }, 10000);

        window.addEventListener('resize', () => { if (box.style.display === 'flex') placePanel(); });
    }

    if (document.readyState === 'complete') init();
    else window.addEventListener('load', init);
    setTimeout(init, 1500);
})();
