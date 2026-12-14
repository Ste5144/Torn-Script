// ==UserScript==
// @name         Torn Quick Mail Lite (PDA)
// @namespace    sterlingarcher.torn
// @version      1.0.1
// @description  Small Torn PDA version of Quick Mail. ✉ after player names opens compose with your recruitment subject and image filled in. You press Send.
// @author       SterlingArcher
// @match        https://www.torn.com/*
// @grant        none
// @run-at       document-idle
// @homepageURL  https://github.com/Ste5144/Torn-Script
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail-pda.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-quick-mail-pda.user.js
// ==/UserScript==
// Never sends or clicks anything. No API key. Edit the three lines below to change the mail.
(function () {
  'use strict';
  const SUBJECT = 'Quick Message from our sponsor: TWGSA  Wait!';
  const IMAGE = 'https://raw.githubusercontent.com/Ste5144/Torn-Script/main/images/archer-mining-recruitment-ad.png';
  const FOOTER = ''; // optional text line under the image
  const LOG = 'tqml_log', PEND = 'tqml_pend';
  const get = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

  let badge = null, count = 0;
  function setup() {
    const st = document.createElement('style');
    st.textContent = '.tqml{margin-left:4px;padding:0 4px;font-size:12px;border-radius:3px;background:#555;color:#fff!important;text-decoration:none!important}.tqml.ok{background:#2e7d32}' +
      '#tqml-b{position:fixed;left:6px;bottom:70px;z-index:99999;background:#222;color:#c9a227;border:1px solid #c9a227;border-radius:4px;padding:2px 6px;font:11px Arial,sans-serif;opacity:.85}';
    document.head.appendChild(st);
    badge = document.createElement('div');
    badge.id = 'tqml-b';
    badge.title = 'Quick Mail Lite: tap to hide';
    badge.onclick = () => badge.remove();
    document.body.appendChild(badge);
  }

  function decorate() {
    const log = get(LOG) || {};
    document.querySelectorAll('a[href*="profiles.php?XID="]:not([data-tqml])').forEach(a => {
      a.setAttribute('data-tqml', '1');
      if (a.closest('#chatRoot,[class*="chat-box"],[class*="chat_"]')) return;
      const img = a.querySelector('img');
      if (img && !a.textContent.trim() && img.height > 30) return; // skip avatars
      const id = (a.href.match(/XID=(\d+)/) || [])[1];
      if (!id) return;
      const i = document.createElement('a');
      i.className = 'tqml' + (log[id] ? ' ok' : '');
      i.textContent = '✉';
      i.href = 'https://www.torn.com/messages.php#/p=compose&XID=' + id;
      i.onclick = () => { const l = get(LOG) || {}; l[id] = Date.now(); put(LOG, l); put(PEND, { id, t: Date.now() }); };
      a.after(i);
      count++;
    });
    if (badge) badge.textContent = '✉ QM 1.0.1: ' + count;
  }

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
    const html = '<img src="' + IMAGE + '" alt="Now hiring">' + (FOOTER ? '<br>' + FOOTER : '');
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
        if (!(s && b)) prompt('Quick Mail: could not fill. Copy the image link:', IMAGE);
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
