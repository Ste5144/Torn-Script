// ==UserScript==
// @name         Torn Quick Mail Lite (PDA)
// @namespace    sterlingarcher.torn
// @version      1.1.1
// @description  Small Torn PDA recruiting script. ✉ after player names opens compose with your recruitment mail filled in. "Find candidates" lists players on the page who are not in a company and were active recently. You press Send.
// @author       SterlingArcher
// @match        https://www.torn.com/*
// @grant        none
// @run-at       document-idle
// @homepageURL  https://github.com/Ste5144/Torn-Script
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail-pda.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail-pda.user.js
// ==/UserScript==
// Never sends or clicks anything in the game. Reads public profile data only (job, level, last action).
// Key: Torn PDA fills in its own key below; elsewhere the panel asks for a Public key (stored on this device only).
(function () {
  'use strict';
  const V = '1.1.1';
  const SUBJECT = 'Quick Message from our sponsor: TWGSA  Wait!';
  const IMAGE = 'https://raw.githubusercontent.com/Ste5144/Torn-Script/main/images/archer-mining-recruitment-ad.png';
  const FOOTER = ''; // optional text line under the image
  const MIN_LEVEL = 10;      // candidates must be at least this level
  const MAX_IDLE_H = 24;     // and active within this many hours
  const PDA_KEY = '###PDA-APIKEY###';

  const LOG = 'tqml_log', PEND = 'tqml_pend', CACHE = 'tqml_cache', KEYS = 'tqml_key';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const key = () => (PDA_KEY.indexOf('#') < 0 ? PDA_KEY : get(KEYS) || '');
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const mailUrl = id => 'https://www.torn.com/messages.php#/p=compose&XID=' + id;
  const markMailed = id => { const l = get(LOG) || {}; l[id] = Date.now(); put(LOG, l); put(PEND, { id, t: Date.now() }); };

  let badge, panel, count = 0, shown = -1, ids = new Set(), scanning = false;

  function setup() {
    const st = document.createElement('style');
    st.textContent =
      '.tqml{margin-left:4px;padding:0 4px;font-size:12px;border-radius:3px;background:#555;color:#fff!important;text-decoration:none!important}.tqml.ok{background:#2e7d32}' +
      '#tqml-b{position:fixed;left:6px;top:90px;z-index:99999;background:#222;color:#c9a227;border:1px solid #c9a227;border-radius:4px;padding:3px 6px;font:12px Arial,sans-serif}' +
      '#tqml-b{display:flex;align-items:center;gap:10px}#tqml-b .bt{background:#c9a227;color:#111;border-radius:4px;padding:6px 10px;font-weight:bold;cursor:pointer}' +
      '#tqml-b .x{margin-left:14px;padding:6px 8px;color:#888;cursor:pointer}' +
      '#tqml-p{position:fixed;left:6px;right:6px;top:120px;max-height:60vh;overflow:auto;z-index:99999;background:#1b1b1b;color:#ddd;border:1px solid #c9a227;border-radius:4px;font:12px Arial,sans-serif;padding:6px}' +
      '#tqml-p table{width:100%;border-collapse:collapse}#tqml-p td{padding:4px 3px;border-top:1px solid #333}#tqml-p a{color:#8ab4f8}' +
      '#tqml-p .m{background:#555;color:#fff;padding:2px 8px;border-radius:3px;text-decoration:none}#tqml-p .m.ok{background:#2e7d32}';
    document.head.appendChild(st);
    badge = document.createElement('div');
    badge.id = 'tqml-b';
    document.body.appendChild(badge);
  }

  function drawBadge() {
    badge.innerHTML = '<span>✉ ' + count + '</span><span class="bt" id="tqml-f">Find candidates</span><span class="x" id="tqml-x">hide</span>';
    badge.querySelector('#tqml-f').onclick = e => { e.preventDefault(); e.stopPropagation(); openPanel(); };
    badge.querySelector('#tqml-x').onclick = e => { e.stopPropagation(); badge.style.display = 'none'; if (panel) panel.style.display = 'none'; };
  }

  function decorate() {
    const log = get(LOG) || {};
    document.querySelectorAll('a[href*="profiles.php?XID="]:not([data-tqml])').forEach(a => {
      a.setAttribute('data-tqml', '1');
      if (a.closest('#chatRoot,[class*="chat-box"],[class*="chat_"],#tqml-p')) return;
      const img = a.querySelector('img');
      if (img && !a.textContent.trim() && img.height > 30) return; // skip avatars
      const id = (a.href.match(/XID=(\d+)/) || [])[1];
      if (!id) return;
      ids.add(id);
      const i = document.createElement('a');
      i.className = 'tqml' + (log[id] ? ' ok' : '');
      i.textContent = '✉';
      i.href = mailUrl(id);
      i.onclick = () => markMailed(id);
      a.after(i);
      count++;
    });
    if (badge && count !== shown) { shown = count; drawBadge(); }
  }

  // ---------- Candidates ----------
  function isCandidate(p) {
    const idleH = (Date.now() / 1000 - (p.la || 0)) / 3600;
    return !p.co && p.lv >= MIN_LEVEL && idleH <= MAX_IDLE_H;
  }

  function openPanel() {
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'tqml-p';
      document.body.appendChild(panel);
    }
    panel.style.display = '';
    if (!key()) { askKey(); return; }
    renderPanel('Checking…');
    scan();
  }

  function askKey() {
    panel.innerHTML = '<b style="color:#c9a227">Quick Mail ' + V + '</b><br><small>No API key found. Paste a Public key (stored on this device only):</small><br>' +
      '<input id="tqml-ki" style="width:70%;padding:4px" placeholder="Public API key"> <a href="#" id="tqml-ks" class="m">Save</a> <a href="#" id="tqml-c" style="float:right">close</a>';
    panel.querySelector('#tqml-ks').onclick = e => { e.preventDefault(); put(KEYS, panel.querySelector('#tqml-ki').value.trim()); openPanel(); };
    panel.querySelector('#tqml-c').onclick = e => { e.preventDefault(); panel.style.display = 'none'; };
  }

  function renderPanel(status) {
    const cache = get(CACHE) || {}, log = get(LOG) || {};
    const rows = [...ids].map(id => cache[id] && Object.assign({ id }, cache[id])).filter(p => p && isCandidate(p))
      .sort((a, b) => b.lv - a.lv);
    panel.innerHTML = '<b style="color:#c9a227">Candidates (' + rows.length + ')</b> <small>not in a company, level ' + MIN_LEVEL +
      '+, active in last ' + MAX_IDLE_H + 'h</small> <a href="#" id="tqml-c" style="float:right">close</a> <a href="#" id="tqml-kk" style="float:right;margin-right:10px">key</a><br><small>' + esc(status) + '</small>' +
      '<table>' + rows.map(p => {
        const h = Math.round((Date.now() / 1000 - p.la) / 3600);
        return '<tr><td><a href="https://www.torn.com/profiles.php?XID=' + p.id + '">' + esc(p.n) + '</a><br><small>Lv ' + p.lv + ' · ' + esc(p.job || 'None') +
          ' · ' + (h < 1 ? 'active now' : h + 'h ago') + '</small></td><td style="text-align:right"><a class="m' + (log[p.id] ? ' ok' : '') +
          '" data-id="' + p.id + '" href="' + mailUrl(p.id) + '">✉</a></td></tr>';
      }).join('') + '</table>' + (rows.length ? '' : '<small>None yet. Open a page with lots of players (a user search, an online list, a faction member list) and tap Find candidates again.</small>');
    panel.querySelector('#tqml-c').onclick = e => { e.preventDefault(); panel.style.display = 'none'; };
    panel.querySelector('#tqml-kk').onclick = e => { e.preventDefault(); askKey(); };
    panel.querySelectorAll('.m').forEach(m => { m.onclick = () => markMailed(m.dataset.id); });
  }

  async function scan() {
    if (scanning) return;
    scanning = true;
    const cache = get(CACHE) || {}, now = Date.now();
    const todo = [...ids].filter(id => !cache[id] || now - cache[id].t > 6 * 3600 * 1000).slice(0, 90);
    for (let n = 0; n < todo.length; n++) {
      const id = todo[n];
      try {
        const r = await fetch('https://api.torn.com/user/' + id + '?selections=profile&key=' + encodeURIComponent(key()));
        const d = await r.json();
        if (d.error) {
          renderPanel('API error: ' + d.error.error + (d.error.code === 5 ? ' (too many requests; try again in a minute)' : ''));
          scanning = false; return;
        }
        const j = d.job || {};
        cache[id] = { n: d.name, lv: d.level, la: (d.last_action || {}).timestamp, co: j.company_id || 0, job: j.job, t: Date.now() };
        put(CACHE, cache);
      } catch (e) { /* network hiccup: skip this one */ }
      renderPanel('Checked ' + (n + 1) + ' of ' + todo.length + (todo.length === 90 ? ' (90 per tap to stay inside the API limit)' : ''));
      await new Promise(res => setTimeout(res, 700));
    }
    renderPanel(todo.length ? 'Done.' : 'All players on this page already checked in the last 6 hours.');
    scanning = false;
  }

  // ---------- Pre-fill on the compose page ----------
  function setVal(el, v) {
    const p = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(p, 'value').set.call(el, v);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function prefill() {
    if (!/messages\.php/.test(location.pathname) || !/compose/.test(location.hash)) return;
    const p = get(PEND);
    if (!p || Date.now() - p.t > 120000) return;
    localStorage.removeItem(PEND);
    const html = '<img src="' + IMAGE + '" alt="Now hiring">' + (FOOTER ? '<br>' + esc(FOOTER) : '');
    let s = false, b = false, n = 0;
    const t = setInterval(() => {
      n++;
      const subj = !s && document.querySelector('input[name="subject"],input[placeholder*="ubject" i]');
      if (subj) { setVal(subj, SUBJECT); s = true; }
      if (!b) {
        let ed = null;
        for (const f of document.querySelectorAll('iframe')) { try { const bd = f.contentDocument.body; if (bd.isContentEditable) ed = bd; } catch (e) {} }
        ed = ed || document.querySelector('[contenteditable="true"]');
        const ta = !ed && document.querySelector('textarea');
        if (ed) { ed.innerHTML = html; ed.dispatchEvent(new Event('input', { bubbles: true })); b = true; }
        else if (ta) { setVal(ta, html); b = true; }
      }
      if ((s && b) || n > 30) {
        clearInterval(t);
        if (!(s && b)) { const m = document.createElement('div'); m.style.cssText = 'position:fixed;left:6px;right:6px;top:120px;z-index:99999;background:#222;color:#eee;border:1px solid #c9a227;padding:8px;font:12px Arial'; m.textContent = 'Quick Mail could not fill the mail. Image link: ' + IMAGE; m.onclick = () => m.remove(); document.body.appendChild(m); }
      }
    }, 500);
  }

  function start() {
    setup();
    prefill();
    window.addEventListener('hashchange', prefill);
    decorate();
    let q = 0;
    new MutationObserver(() => { if (!q) q = setTimeout(() => { q = 0; decorate(); }, 400); })
      .observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
