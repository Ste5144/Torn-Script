// ==UserScript==
// @name         Torn Sell Advisor
// @namespace    Ste5144/Torn-Script
// @version      1.6.0
// @description  Display-only. Ranks every inventory item by where to sell it (NPC shop, item market, bazaar, trade) and the price to set. No game actions.
// @author       SterlingArcher
// @match        https://www.torn.com/item.php*
// @match        https://www.torn.com/bazaar.php*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_setClipboard
// @connect      api.torn.com
// @connect      weav3r.dev
// @connect      yata.yt
// @homepageURL  https://github.com/Ste5144/Torn-Script
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-sell-advisor.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-sell-advisor.user.js
// ==/UserScript==

/*
 * WHAT IT DOES
 *   Reads (never writes) your inventory, Torn's item list (NPC sell price, market value),
 *   the live item market and the cheapest bazaar listings, then tells you for each item:
 *   SELL TO NPC / BAZAAR / ITEM MARKET / TRADE / KEEP, the price to set, and the net cash.
 *   It never clicks, lists, buys or sells anything. Copying a price to the clipboard is the
 *   only "action", and you still type or paste it yourself.
 *
 * API KEY
 *   Use a Limited Access key (inventory needs it). Stored only in your userscript storage.
 *   Calls: api.torn.com (your key). weav3r.dev (item ID only; your key is NOT sent there).
 *
 * MATHS (per unit)
 *   IM net      = (lowest item-market listing - undercut) x (1 - 5% tax)
 *   Bazaar net  = min(lowest IM listing, lowest bazaar listing) - undercut      (no tax)
 *   Trade net   = market value x trader %                                        (if set)
 *   City net    = a city shop price you entered in Settings (the API figure is unreliable) (instant, no tax)
 *   Abroad net  = foreign shop price x 75% (Black Market drugs x 100%), best country (needs a trip)
 *   Pick: NPC if within "instant tolerance" of the best player net; otherwise the best net,
 *   but prefer the item market over bazaar unless bazaar beats it by the "bazaar premium".
 */

(function () {
  'use strict';

  // ---------------------------------------------------------------- pure logic (testable)
  const Core = {
    DEFAULTS: {
      key: '',
      imTax: 0.05,
      undercut: 1,              // $ below the lowest listing
      bazaarPremium: 0.01,      // bazaar must net >= 1% more than IM to be chosen (slower sale)
      instantTolerance: 0.02,   // take NPC if it is within 2% of the best player net
      useApiCity: false,        // the API "sell_price" is NOT what city shops pay (AK-47 $10,000, Xanax $825k); off by default
      cityPrices: 'Passport=580000', // city shop prices you have confirmed in game, one per line: Name=price
      priceGear: false,         // false = weapons/armour (RW or bonus items vary) are left for you to price
      refreshSecs: 60,          // re-check each visible item's prices this often (seconds, min 15); 0 = off
      autoFill: false,          // true = put the bazaar price in each Price box as soon as the row loads
      abroadPremium: 0.05,      // abroad must net >= 5% more than the best home option (it costs a flight)
      traderPct: 0,             // e.g. 0.97 if a trader / board buyer pays 97% of market value; 0 = ignore
      minLiveValue: 1000000,    // only fetch live listings when qty x MV >= this (saves API calls)
      keep: 'Can of Red Cow\nSix-Pack of Energy Drink\nFeathery Hotel Coupon\nBusiness Class Ticket',
      check: 'Drug Pack\nXanax\nFirst Aid Kit\nSmall First Aid Kit\nMorphine\nBlood Bag',
    },

    cityMap(str) {
      const m = new Map();
      String(str || '').split(/\n/).forEach(l => {
        const [n, v] = l.split('=');
        const price = +(v || '').replace(/[^\d.]/g, '');
        if (n && n.trim() && price > 0) m.set(n.trim().toLowerCase(), price);
      });
      return m;
    },

    lines(s) { return String(s || '').split(/\n|,/).map(x => x.trim().toLowerCase()).filter(Boolean); },

    // Normalise /v2/torn/items -> Map(id -> {id,name,type,mv,npc,tradeable})
    parseItems(resp) {
      const arr = Array.isArray(resp?.items) ? resp.items : Object.entries(resp?.items || {}).map(([id, o]) => ({ id: +id, ...o }));
      const m = new Map();
      for (const it of arr) {
        const v = it.value || {};
        m.set(+it.id, {
          id: +it.id,
          name: it.name,
          type: it.type,
          mv: +(v.market_price ?? it.market_value ?? 0) || 0,
          npc: +(v.sell_price ?? it.sell_price ?? 0) || 0,
          tradeable: it.is_tradable ?? it.tradeable ?? true,
        });
      }
      return m;
    },

    // Normalise an inventory response (v2 shapes vary) -> [{id,name,qty,factionOwned,equipped}]
    parseInventory(resp) {
      let arr = resp?.inventory?.items ?? resp?.inventory ?? resp?.items ?? [];
      if (!Array.isArray(arr)) arr = Object.values(arr);
      return arr.map(i => ({
        id: +(i.id ?? i.ID ?? i.item_id),
        name: i.name,
        qty: +(i.amount ?? i.quantity ?? i.qty ?? 1),
        factionOwned: !!(i.faction_owned ?? i.factionOwned),
        equipped: !!(i.equipped && i.equipped !== 0),
      })).filter(i => i.id && i.qty > 0);
    },

    // Merge duplicate rows (non-stackables) and drop faction-owned / equipped
    consolidate(inv) {
      const m = new Map();
      for (const i of inv) {
        if (i.factionOwned || i.equipped) continue;
        const cur = m.get(i.id);
        if (cur) cur.qty += i.qty; else m.set(i.id, { ...i });
      }
      return [...m.values()];
    },

    lowest(listings) {
      const p = (listings || []).map(l => +(l.price ?? l.cost)).filter(x => Number.isFinite(x) && x > 0);
      return p.length ? Math.min(...p) : null;
    },

    COUNTRIES: { mex: 'Mexico', cay: 'Cayman Islands', can: 'Canada', haw: 'Hawaii', uni: 'UK', arg: 'Argentina',
      swi: 'Switzerland', jap: 'Japan', chi: 'China', uae: 'UAE', sou: 'South Africa' },

    // YATA travel export -> Map(itemId -> [{country, cost, qty}])
    parseAbroad(resp) {
      const m = new Map();
      for (const [code, block] of Object.entries(resp?.stocks || {})) {
        for (const st of (block?.stocks || [])) {
          const id = +st.id; if (!id || !(+st.cost > 0)) continue;
          if (!m.has(id)) m.set(id, []);
          m.get(id).push({ country: Core.COUNTRIES[code] || code, cost: +st.cost, qty: +st.quantity || 0 });
        }
      }
      return m;
    },

    // Best foreign shop to sell to: Black Market (drugs) pays 100% of its price, other shops 75%
    bestAbroad(ref, shops) {
      if (!shops || !shops.length) return null;
      const rate = /drug/i.test(ref?.type || '') ? 1 : 0.75;
      return shops.map(s => ({ country: s.country, net: Math.floor(s.cost * rate), rate }))
        .sort((a, b) => b.net - a.net)[0];
    },

    // Core decision for one item
    decide(item, ref, live, cfg, keepSet, checkSet, shops) {
      const name = (ref?.name || item.name || '').toLowerCase();
      const mv = ref?.mv || 0;
      const manualCity = Core.cityMap(cfg.cityPrices).get(name);
      const npc = manualCity || (cfg.useApiCity ? (ref?.npc || 0) : 0);
      const imLow = live?.imLow ?? null, bzLow = live?.bzLow ?? null;
      const u = cfg.undercut;

      const imPrice = imLow ? Math.max(1, imLow - u) : (mv ? Math.round(mv) : null);
      const imNet = imPrice ? Math.floor(imPrice * (1 - cfg.imTax)) : 0;

      const ref2 = [imLow, bzLow].filter(Boolean);
      let bzPrice = ref2.length ? Math.max(1, Math.min(...ref2) - u) : (mv ? Math.round(mv) : null);
      if (bzPrice && npc && bzPrice < npc) bzPrice = npc;          // never list below NPC
      const bzNet = bzPrice || 0;

      const trNet = cfg.traderPct > 0 && mv ? Math.floor(mv * cfg.traderPct) : 0;

      // Weapons and armour: ranked war (yellow/orange/red) and bonus items are priced per item, not by type.
      const gear = /^(primary|secondary|melee|defensive)$/i.test(ref?.type || '');
      if (gear && !cfg.priceGear) {
        return {
          id: item.id, name: ref?.name || item.name, qty: item.qty, mv, npc, imLow, bzLow,
          imPrice: null, imNet: 0, bzPrice: null, bzNet: 0, trNet: 0, abNet: 0, abCountry: '',
          action: 'PRICE YOURSELF', price: null, net: 0, total: 0, upliftVsIM: 0, gear: true,
          flag: 'Weapon/armour: RW and bonus items vary, so price each one yourself (lowest plain listing shown for reference only)',
        };
      }

      const ab = Core.bestAbroad(ref, shops);
      const abNet = ab ? ab.net : 0;

      const bestPlayer = Math.max(imNet, bzNet, trNet);
      let action, price, net;

      if (ref && ref.tradeable === false) {
        action = npc ? 'NPC' : 'KEEP'; price = npc; net = npc;
      } else if (npc && npc >= bestPlayer * (1 - cfg.instantTolerance)) {
        action = 'NPC'; price = npc; net = npc;
      } else if (trNet && trNet >= Math.max(imNet, bzNet)) {
        action = 'TRADE'; price = trNet; net = trNet;
      } else if (bzNet >= imNet * (1 + cfg.bazaarPremium)) {
        action = 'BAZAAR'; price = bzPrice; net = bzNet;
      } else {
        action = 'ITEM MARKET'; price = imPrice; net = imNet;
      }
      if (abNet && action !== 'KEEP' && abNet >= Math.max(bestPlayer, npc) * (1 + (cfg.abroadPremium ?? 0.05))) {
        action = 'ABROAD'; price = abNet; net = abNet;
      }

      let flag = '';
      if (keepSet.has(name)) { flag = 'On keep list'; action = 'KEEP'; }
      else if (checkSet.has(name)) flag = 'Check Monarch needs first';
      if (!manualCity && npc && mv && npc > mv * 0.5) flag = flag || 'City price from the API: confirm the shop price in game';
      if (!live) flag = flag || 'Estimate (no live listings fetched)';
      if (bzLow && imLow && bzLow < imLow * (1 - cfg.imTax)) flag = flag || 'Bazaars undercutting IM by >5%';

      const qty = item.qty;
      return {
        id: item.id, name: ref?.name || item.name, qty, mv, npc, imLow, bzLow,
        imPrice, imNet, bzPrice, bzNet, trNet, abNet, abCountry: ab ? ab.country : '', action, price, net,
        total: action === 'KEEP' ? 0 : net * qty,
        upliftVsIM: action === 'KEEP' ? 0 : Math.max(0, (net - imNet) * qty),
        flag,
      };
    },
  };
  if (typeof module !== 'undefined') { module.exports = Core; return; }

  // ---------------------------------------------------------------- browser side
  const store = {
    get: (k) => { try { return GM_getValue(k, Core.DEFAULTS[k]); } catch { return Core.DEFAULTS[k]; } },
    set: (k, v) => { try { GM_setValue(k, v); } catch { /* ignore */ } },
  };
  const cfg = () => Object.fromEntries(Object.keys(Core.DEFAULTS).map(k => [k, store.get(k)]));

  const http = (url) => new Promise((resolve, reject) => {
    if (typeof GM_xmlhttpRequest === 'function') {
      GM_xmlhttpRequest({
        method: 'GET', url, timeout: 20000,
        onload: r => { try { resolve(JSON.parse(r.responseText)); } catch (e) { reject(e); } },
        onerror: reject, ontimeout: () => reject(new Error('timeout')),
      });
    } else fetch(url).then(r => r.json()).then(resolve, reject);
  });
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function api(path, key) {
    const sep = path.includes('?') ? '&' : '?';
    const r = await http(`https://api.torn.com/v2/${path}${sep}key=${encodeURIComponent(key)}&comment=SellAdvisor`);
    if (r?.error) throw new Error(`API ${r.error.code}: ${r.error.error}`);
    return r;
  }

  // Items visible on the page: bazaar "Add items" rows or the Items page list
  function pageInventory() {
    const rows = bazaarRows().map(r => ({ id: r.id, name: r.name, qty: r.qty }));
    if (rows.length) return rows;
    return [...document.querySelectorAll('li[data-item]')].map(li => ({
      id: +li.getAttribute('data-item'),
      name: li.querySelector('.name-wrap .name')?.textContent?.trim(),
      qty: +(li.querySelector('.name-wrap .qty')?.textContent || 'x1').replace(/\D/g, '') || 1,
    })).filter(i => i.id);
  }

  async function getInventory(key, items, log) {
    // v2 user/inventory rejects cat=All (error 21), so ask per item category.
    const types = [...new Set([...items.values()].map(i => i.type).filter(Boolean))];
    const out = []; let ok = 0, firstErr = '';
    for (let k = 0; k < types.length; k++) {
      log(`Inventory: category ${k + 1}/${types.length} (${types[k]})…`);
      try { out.push(...Core.parseInventory(await api(`user/inventory?cat=${encodeURIComponent(types[k])}`, key))); ok++; }
      catch (e) { firstErr = firstErr || `${types[k]}: ${e.message}`; }
      await sleep(650);
    }
    if (out.length) { if (firstErr) log(`Some categories failed (${firstErr}).`); return out; }
    log(`API inventory unavailable (${firstErr || 'no items returned'}); using the items shown on this page.`);
    await sleep(1500);
    return pageInventory();
  }

  // ---- shared caches. Item list kept 6 h and live prices kept 24 h in Tampermonkey storage,
  // so they show instantly on the next page load and are then refreshed in the background.
  let itemsPromise = null;
  function getItems(key) {
    if (!itemsPromise) {
      const saved = store.get('itemsCache');
      if (saved && saved.t && Date.now() - saved.t < 6 * 3600e3 && Array.isArray(saved.items)) {
        itemsPromise = Promise.resolve(new Map(saved.items.map(i => [i.id, i])));
      } else {
        itemsPromise = api('torn/items', key).then(Core.parseItems).then(m => {
          store.set('itemsCache', { t: Date.now(), items: [...m.values()] });
          return m;
        }).catch(e => { itemsPromise = null; throw e; });
      }
    }
    return itemsPromise;
  }

  const liveSaved = (() => { const o = store.get('livePrices'); return o && typeof o === 'object' ? o : {}; })();
  let saveTimer = null;
  function saveLive() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      const cut = Date.now() - 24 * 3600e3;
      const keys = Object.keys(liveSaved).filter(k => liveSaved[k][0] >= cut).sort((x, y) => liveSaved[y][0] - liveSaved[x][0]).slice(0, 1500);
      const out = {}; keys.forEach(k => { out[k] = liveSaved[k]; });
      store.set('livePrices', out);
    }, 1000);
  }
  // Last known prices for an item (any age), or null
  function peekLive(id) {
    const v = liveSaved[id];
    return v ? { t: v[0], imLow: v[1], bzLow: v[2] } : null;
  }

  // Rate limiters: Torn API calls at least 700 ms apart (~85 a minute, under Torn's 100),
  // Weav3r calls 350 ms apart. The two run side by side, so each item takes about 0.7 s.
  function limiter(gapMs) {
    let next = 0;
    return async fn => {
      const now = Date.now(), at = Math.max(now, next);
      next = at + gapMs;
      if (at > now) await sleep(at - now);
      return fn();
    };
  }
  const tornLimit = limiter(700), weav3rLimit = limiter(350);

  const inFlight = new Map();
  // Fresh prices if the saved ones are older than maxAgeMs (or force).
  function getLive(id, key, force, maxAgeMs = 300000) {
    const have = peekLive(id);
    if (!force && have && Date.now() - have.t < maxAgeMs) return Promise.resolve(have);
    if (inFlight.has(id)) return inFlight.get(id);
    const p = (async () => {
      const [imLow, bzLow] = await Promise.all([
        tornLimit(() => api(`market/${id}/itemmarket`, key)).then(r => Core.lowest(r?.itemmarket?.listings ?? r?.listings)).catch(() => null),
        weav3rLimit(() => http(`https://weav3r.dev/api/marketplace/${id}?limit=10`)).then(b => Core.lowest(b?.listings)).catch(() => null),
      ]);
      const row = { imLow, bzLow, t: Date.now() };
      inFlight.delete(id);
      if (imLow || bzLow || !have) { liveSaved[id] = [row.t, imLow, bzLow]; saveLive(); return row; }
      return { ...have, t: row.t };
    })();
    inFlight.set(id, p);
    return p;
  }
  const busy = () => inFlight.size > 0;

  let abroadPromise = null, abroadAt = 0, abroadNow = new Map();
  function getAbroad(force) {
    if (!abroadPromise || Date.now() - abroadAt > (force ? 60000 : 600000)) {
      abroadAt = Date.now();
      abroadPromise = http('https://yata.yt/api/v1/travel/export/').then(Core.parseAbroad)
        .then(m => { abroadNow = m; return m; }).catch(() => abroadNow);
    }
    return abroadPromise;
  }

  async function run(ui) {
    const c = cfg();
    if (!c.key) { ui.status('Enter a Limited Access API key in Settings first.'); return; }
    const log = ui.status;
    try {
      log('Loading item list…');
      const items = await getItems(c.key);
      const abroad = await getAbroad();
      log('Loading inventory…');
      const inv = Core.consolidate(await getInventory(c.key, items, log));
      const keepSet = new Set(Core.lines(c.keep)), checkSet = new Set(Core.lines(c.check));

      const queue = inv.filter(i => {
        const ref = items.get(i.id);
        return ref && ref.tradeable !== false && ref.mv * i.qty >= c.minLiveValue && !keepSet.has((ref.name || '').toLowerCase());
      });
      const live = new Map();
      let n = 0;
      // queue every item at once; the rate limiters space the calls out
      await Promise.all(queue.map(i => getLive(i.id, c.key).then(v => {
        live.set(i.id, v); n++; log(`Live prices ${n}/${queue.length}: ${items.get(i.id).name}`);
      })));

      const rows = inv.map(i => Core.decide(i, items.get(i.id), live.get(i.id), c, keepSet, checkSet, abroad.get(i.id)))
        .filter(r => r.mv > 0 || r.npc > 0)
        .sort((a, b) => b.total - a.total);
      ui.render(rows);
      log(`Done ${new Date().toLocaleTimeString()}. ${live.size} items priced live; others are market-value estimates.`);
    } catch (e) { log(`Error: ${e.message}`); }
  }

  // ---------------------------------------------------------------- bazaar "Add items" inline advice
  const isBazaarAdd = () => location.pathname.includes('bazaar.php') && /add/i.test(location.hash);

  function bazaarRows() {
    if (!isBazaarAdd()) return [];
    const out = [], seen = new Set();
    document.querySelectorAll('img[src*="/images/items/"]').forEach(img => {
      const m = img.getAttribute('src').match(/\/images\/items\/(\d+)\//); if (!m) return;
      let row = img.parentElement;
      for (let k = 0; k < 6 && row && !row.querySelector('input'); k++) row = row.parentElement;
      if (!row || !row.querySelector('input') || seen.has(row)) return;
      seen.add(row);
      const txt = row.textContent || '';
      const q = txt.match(/(\d[\d,]*)x\s*=/) || txt.match(/\bx(\d[\d,]*)\b/);
      const price = [...row.querySelectorAll('input')].filter(i => i.type !== 'hidden' && !/qty/i.test(i.placeholder || '') && !/qty|amount|quantity/i.test(i.name || ''))
        .find(i => /price/i.test(i.placeholder || '') || i.classList.contains('input-money')) || null;
      out.push({ id: +m[1], img, row, qty: q ? +q[1].replace(/,/g, '') : 1, priceInput: price });
    });
    return out;
  }

  function fillInput(input, value) {
    // Only types the number into the field; you still press "Add to bazaar" yourself.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, String(value));
    ['input', 'change', 'keyup', 'blur'].forEach(t => input.dispatchEvent(new Event(t, { bubbles: true })));
  }

  // Put the line directly under the item name (the leaf element whose text starts with the name)
  function nameAnchor(r, name) {
    const lc = (name || '').toLowerCase();
    const leaves = [...r.row.querySelectorAll('*')].filter(e => !e.children.length && (e.textContent || '').trim());
    return leaves.find(e => e.textContent.trim().toLowerCase().startsWith(lc)) || r.img.parentElement;
  }

  function drawLine(line, d, r, t) {
    if (d.gear) {
      line.innerHTML = `<span class="tsa-warn">Weapon/armour: RW and bonus items vary, so price this one yourself.</span>` +
        (d.imLow ? ` <span class="tsa-net">Lowest plain listing ${fmt(d.imLow)} (reference only)</span>` : '') +
        (d.npc ? ` <span class="tsa-net">| City shop ${fmt(d.npc)}</span>` : '');
      return;
    }
    const best = d.action;
    const part = (label, key, price, net, fill) => {
      const on = best === key ? ' tsa-best' : '';
      const extra = net && net !== price ? ` <span class="tsa-net">(net ${fmt(net)})</span>` : '';
      return price ? `<span class="tsa-part${on}${fill ? ' tsa-fill' : ''}" ${fill ? `data-p="${price}" title="Click to put this price in the Price box"` : ''}>${on ? '★ ' : ''}${label} @ ${fmt(price)}${extra}</span>` : '';
    };
    const parts = [
      part('Bazaar', 'BAZAAR', d.bzPrice, d.bzNet, true),
      part('Item market', 'ITEM MARKET', d.imPrice, d.imNet, false),
      part('City shop', 'NPC', d.npc, d.npc, false),
      d.abNet ? part(`Abroad (${d.abCountry})`, 'ABROAD', d.abNet, d.abNet, false) : '',
      d.trNet ? part('Trade', 'TRADE', d.trNet, d.trNet, false) : '',
    ].filter(Boolean);
    const note = best === 'KEEP' ? '<span class="tsa-warn">KEEP (on your keep list)</span>' : (d.flag ? `<span class="tsa-warn">${d.flag}</span>` : '');
    const when = `<span class="tsa-net"> · ${t ? new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }) : ''}</span>`;
    line.innerHTML = parts.join(' <span class="tsa-sep">|</span> ') + (note ? ` ${note}` : '') + when;
    line.querySelectorAll('.tsa-fill').forEach(el => el.addEventListener('click', ev => {
      ev.preventDefault(); ev.stopPropagation(); putPrice(r, el.dataset.p);
    }));
  }

  function putPrice(r, value) {
    if (!value) return;
    if (r.priceInput && document.contains(r.priceInput)) fillInput(r.priceInput, value);
    else { try { GM_setClipboard(String(value)); } catch { navigator.clipboard?.writeText(String(value)); } }
  }

  async function annotateBazaar() {
    const c = cfg(); if (!c.key) return;
    const rows = bazaarRows().filter(r => !r.row.querySelector('.tsa-line'));
    if (!rows.length) return;
    let items; try { items = await getItems(c.key); } catch { return; }
    const keepSet = new Set(Core.lines(c.keep)), checkSet = new Set(Core.lines(c.check));
    for (const r of rows) {
      if (r.row.querySelector('.tsa-line')) continue;
      const ref = items.get(r.id); if (!ref) continue;
      const line = document.createElement('div'); line.className = 'tsa-line'; line.textContent = 'Sell Advisor: checking prices…';
      nameAnchor(r, ref.name).insertAdjacentElement('afterend', line);

      // Draw from saved prices straight away, then fetch fresh ones if they are stale (or forced).
      // The Price box is only changed by ↻, by auto-fill, or when it still holds the price we put there,
      // so a price you typed yourself is never overwritten.
      const entry = { r, line, t: 0, lastFill: null };
      const noLive = (/^(primary|secondary|melee|defensive)$/i.test(ref.type || '') && !c.priceGear) || keepSet.has((ref.name || '').toLowerCase());
      const show = (live, abroad, fill) => {
        const d = Core.decide({ id: r.id, qty: r.qty }, ref, live, c, keepSet, checkSet, abroad.get(r.id));
        drawLine(line, d, r, live?.t);
        entry.t = live?.t || 0;
        if (!live) line.insertAdjacentHTML('beforeend', ' <span class="tsa-net">estimate, live prices loading…</span>');
        if (!d.gear && d.action !== 'KEEP' && d.bzPrice && r.priceInput && document.contains(r.priceInput)) {
          const cur = String(r.priceInput.value || '').replace(/[^\d]/g, '');
          const ours = entry.lastFill != null && cur === String(entry.lastFill);
          if (fill || ours || (c.autoFill && !cur)) { putPrice(r, d.bzPrice); entry.lastFill = d.bzPrice; }
        }
        return d;
      };
      const load = async (force, fill) => {
        getAbroad(false); // starts loading; first paint does not wait for it
        const abroad = abroadNow;
        const old = peekLive(r.id);
        // Weapons/armour and keep-list items need no live prices: draw them and stop.
        if (noLive) { show(old, abroad, false); entry.t = Infinity; return; }
        // Draw at once: saved prices if we have them, otherwise a market-value estimate.
        show(old, abroad, false);
        const stale = !old || Date.now() - old.t > Math.max(15, +c.refreshSecs || 60) * 1000;
        if (!force && !stale) return;
        if (old) line.insertAdjacentHTML('beforeend', ' <span class="tsa-net">updating…</span>');
        // load visible rows first: rows lower down wait their turn in the rate limiter
        const live = await getLive(r.id, c.key, true);
        return show(live, await getAbroad(force), fill);
      };
      entry.load = load;
      rowRegistry.push(entry);

      // ↻ button beside the Price box: fetch fresh prices, then type the bazaar price into the box
      if (r.priceInput && !r.row.querySelector('.tsa-ref')) {
        const b = document.createElement('button');
        b.type = 'button'; b.className = 'tsa-ref'; b.textContent = '↻';
        b.title = 'Sell Advisor: refresh live prices and put the bazaar price in this box';
        b.addEventListener('click', async ev => {
          ev.preventDefault(); ev.stopPropagation();
          b.disabled = true; b.classList.add('tsa-spin');
          try { await load(true, true); } finally { b.disabled = false; b.classList.remove('tsa-spin'); }
        });
        r.priceInput.insertAdjacentElement('afterend', b);
      }
      load(false, false);
    }
  }

  // Background refresh: every 3 s, if nothing is loading, refresh the visible row with the oldest prices
  // once they are older than "refreshSecs". About 20 items a minute at most.
  const rowRegistry = [];
  function startAutoRefresh() {
    setInterval(() => {
      const c = cfg(); const secs = +c.refreshSecs || 0;
      if (!secs || !isBazaarAdd() || busy() || document.hidden) return;
      for (let i = rowRegistry.length - 1; i >= 0; i--) if (!document.contains(rowRegistry[i].line)) rowRegistry.splice(i, 1);
      const due = rowRegistry.filter(e => Date.now() - e.t > Math.max(15, secs) * 1000).sort((x, y) => x.t - y.t)[0];
      if (due) due.load(true, false);
    }, 3000);
  }

  function watchBazaar() {
    let t = null;
    const kick = () => { clearTimeout(t); t = setTimeout(() => { if (isBazaarAdd()) annotateBazaar(); }, 400); };
    new MutationObserver(kick).observe(document.body, { childList: true, subtree: true });
    window.addEventListener('hashchange', kick);
    kick();
  }

  // ---------------------------------------------------------------- UI
  const fmt = n => (n == null || n === 0) ? '–' : '$' + Math.round(n).toLocaleString();
  const css = `
  #tsa-btn{position:fixed;right:12px;bottom:70px;z-index:99999;background:#2b5;color:#fff;border:0;border-radius:6px;padding:8px 12px;font:600 12px Arial;cursor:pointer}
  #tsa{position:fixed;inset:5% 3% 5% 3%;z-index:99998;background:#1d1d1d;color:#ddd;border:1px solid #444;border-radius:8px;display:none;flex-direction:column;font:12px Arial}
  #tsa header{display:flex;gap:8px;align-items:center;padding:8px;border-bottom:1px solid #333;flex-wrap:wrap}
  #tsa header b{font-size:14px;margin-right:auto}
  #tsa button{background:#333;color:#ddd;border:1px solid #555;border-radius:4px;padding:4px 8px;cursor:pointer}
  #tsa .body{overflow:auto;flex:1}
  #tsa table{border-collapse:collapse;width:100%}
  #tsa th,#tsa td{padding:4px 6px;border-bottom:1px solid #2a2a2a;text-align:right;white-space:nowrap}
  #tsa th{position:sticky;top:0;background:#262626;cursor:pointer}
  #tsa td:first-child,#tsa th:first-child{text-align:left}
  #tsa .a-NPC{color:#fc6}#tsa .a-BAZAAR{color:#6d6}#tsa .a-ITEM.MARKET,#tsa .a-ITEM{color:#6bf}#tsa .a-TRADE{color:#d8f}#tsa .a-KEEP{color:#888}#tsa .a-ABROAD{color:#f9a}#tsa .a-PRICE{color:#fb5}
  #tsa .copy{cursor:copy;text-decoration:underline dotted}
  #tsa .set{display:none;padding:8px;gap:8px;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));border-bottom:1px solid #333}
  #tsa .set label{display:flex;flex-direction:column;gap:2px}
  #tsa .set input,#tsa .set textarea{background:#111;color:#ddd;border:1px solid #444;padding:3px}
  #tsa .status{padding:4px 8px;color:#aaa;border-top:1px solid #333}
  #tsa .sum{padding:4px 8px;color:#cfc}
  .tsa-line{font:11px Arial;color:#aaa;margin-top:3px;line-height:1.5;white-space:normal}
  .tsa-part{color:#bbb}.tsa-best{color:#7e7;font-weight:700}.tsa-net{color:#888;font-weight:400}
  .tsa-ref{margin-left:4px;padding:0 6px;height:24px;background:#333;color:#7e7;border:1px solid #555;border-radius:4px;cursor:pointer;font:700 14px Arial;vertical-align:middle}
  .tsa-ref:disabled{opacity:.5}.tsa-spin{animation:tsaspin 1s linear infinite}@keyframes tsaspin{to{transform:rotate(360deg)}}
  .tsa-fill{cursor:pointer;text-decoration:underline dotted}.tsa-sep{color:#555}.tsa-warn{color:#fb5;margin-left:4px}`;

  function buildUI() {
    const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    const btn = document.createElement('button'); btn.id = 'tsa-btn'; btn.textContent = 'Sell Advisor';
    const p = document.createElement('div'); p.id = 'tsa';
    p.innerHTML = `
      <header><b>Sell Advisor</b>
        <label><input type="checkbox" id="tsa-hidekeep" checked> hide KEEP</label>
        <select id="tsa-filter"><option value="">All actions</option><option>BAZAAR</option><option>ITEM MARKET</option><option>NPC</option><option>TRADE</option><option>ABROAD</option><option>PRICE YOURSELF</option><option>KEEP</option></select>
        <button id="tsa-run">Refresh</button><button id="tsa-csv">CSV</button><button id="tsa-cfg">Settings</button><button id="tsa-x">Close</button>
      </header>
      <div class="set" id="tsa-set"></div>
      <div class="sum" id="tsa-sum"></div>
      <div class="body"><table><thead><tr>
        <th data-k="name">Item</th><th data-k="qty">Qty</th><th data-k="action">Action</th><th data-k="price">Set price</th>
        <th data-k="net">Net/unit</th><th data-k="total">Net total</th><th data-k="upliftVsIM">+ vs IM</th>
        <th data-k="imLow">IM low</th><th data-k="bzLow">Bazaar low</th><th data-k="mv">Market value</th><th data-k="npc">NPC</th><th data-k="abNet">Abroad</th><th data-k="flag">Note</th>
      </tr></thead><tbody id="tsa-tb"></tbody></table></div>
      <div class="status" id="tsa-st">Press Refresh.</div>`;
    document.body.append(btn, p);

    const $ = id => p.querySelector('#' + id);
    let rows = [], sortK = 'total', sortDir = -1;

    const fields = [
      ['key', 'API key (Limited)', 'password'], ['undercut', 'Undercut ($)', 'number'],
      ['bazaarPremium', 'Bazaar premium over IM net (0.01 = 1%)', 'number'],
      ['instantTolerance', 'Take NPC if within (0.02 = 2%)', 'number'],
      ['cityPrices', 'City shop prices you have confirmed (Name=price, one per line)', 'textarea'],
      ['useApiCity', 'Also use the API city price for other items (true/false; often wrong)', 'text'],
      ['priceGear', 'Price weapons/armour by item type anyway (true/false; RW items will be wrong)', 'text'],
      ['refreshSecs', 'Re-check each visible item every (seconds, min 15; 0 = off)', 'number'],
      ['autoFill', 'Auto-fill bazaar price when a row loads (true/false)', 'text'],
      ['abroadPremium', 'Abroad must beat home by (0.05 = 5%)', 'number'],
      ['traderPct', 'Trader / board buyer pays (0.97 = 97% of MV; 0 = off)', 'number'],
      ['minLiveValue', 'Fetch live prices if holding worth ≥ ($)', 'number'],
      ['keep', 'Keep list (one per line)', 'textarea'], ['check', 'Check-with-faction list', 'textarea'],
    ];
    $('tsa-set').innerHTML = fields.map(([k, l, t]) => t === 'textarea'
      ? `<label>${l}<textarea rows="4" data-k="${k}"></textarea></label>`
      : `<label>${l}<input type="${t}" step="any" data-k="${k}"></label>`).join('') + '<label><button id="tsa-save">Save</button></label>';
    const loadSet = () => p.querySelectorAll('#tsa-set [data-k]').forEach(el => { el.value = store.get(el.dataset.k); });
    $('tsa-save').onclick = () => {
      p.querySelectorAll('#tsa-set [data-k]').forEach(el => {
        const k = el.dataset.k, v = el.value;
        const d0 = Core.DEFAULTS[k]; store.set(k, typeof d0 === 'number' ? +v : typeof d0 === 'boolean' ? /^(true|yes|1|y)$/i.test(String(v).trim()) : v);
      });
      status('Settings saved.'); $('tsa-set').style.display = 'none';
    };

    function status(t) { $('tsa-st').textContent = t; }
    function render(r) { if (r) rows = r; draw(); }
    function view() {
      const hk = $('tsa-hidekeep').checked, f = $('tsa-filter').value;
      return rows.filter(r => (!hk || r.action !== 'KEEP') && (!f || r.action === f))
        .sort((a, b) => { const x = a[sortK], y = b[sortK]; return (typeof x === 'string' ? String(x).localeCompare(y) : (x || 0) - (y || 0)) * sortDir; });
    }
    function draw() {
      const v = view();
      $('tsa-tb').innerHTML = v.map(r => `<tr>
        <td>${r.name}</td><td>${r.qty.toLocaleString()}</td><td class="a-${r.action.split(' ')[0]}">${r.action}</td>
        <td class="copy" data-p="${r.price || ''}" title="Click to copy">${fmt(r.price)}</td>
        <td>${fmt(r.net)}</td><td>${fmt(r.total)}</td><td>${fmt(r.upliftVsIM)}</td>
        <td>${fmt(r.imLow)}</td><td>${fmt(r.bzLow)}</td><td>${fmt(r.mv)}</td><td>${fmt(r.npc)}</td><td>${r.abNet ? fmt(r.abNet) + ' ' + r.abCountry : '–'}</td><td style="text-align:left">${r.flag}</td></tr>`).join('');
      const by = {}; let tot = 0, up = 0;
      v.forEach(r => { by[r.action] = (by[r.action] || 0) + r.total; tot += r.total; up += r.upliftVsIM; });
      $('tsa-sum').textContent = `Shown: ${v.length} items · net if sold as advised ${fmt(tot)} · extra vs dumping all on IM ${fmt(up)} · ` +
        Object.entries(by).filter(([, x]) => x).map(([k, x]) => `${k} ${fmt(x)}`).join(' · ');
    }
    p.querySelector('thead').onclick = e => { const k = e.target.dataset.k; if (!k) return; sortDir = sortK === k ? -sortDir : -1; sortK = k; draw(); };
    $('tsa-tb').onclick = e => {
      const td = e.target.closest('.copy'); if (!td || !td.dataset.p) return;
      try { GM_setClipboard(td.dataset.p); } catch { navigator.clipboard?.writeText(td.dataset.p); }
      status(`Copied ${td.dataset.p}`);
    };
    $('tsa-hidekeep').onchange = draw; $('tsa-filter').onchange = draw;
    $('tsa-cfg').onclick = () => { const s = $('tsa-set'); loadSet(); s.style.display = s.style.display === 'grid' ? 'none' : 'grid'; };
    $('tsa-x').onclick = () => { p.style.display = 'none'; };
    btn.onclick = () => { p.style.display = 'flex'; };
    $('tsa-csv').onclick = () => {
      const cols = ['name', 'qty', 'action', 'price', 'net', 'total', 'upliftVsIM', 'imLow', 'bzLow', 'mv', 'npc', 'abNet', 'abCountry', 'flag'];
      const csv = [cols.join(',')].concat(view().map(r => cols.map(k => `"${String(r[k] ?? '').replace(/"/g, '""')}"`).join(','))).join('\n');
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `sell-advisor-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
    };
    const ui = { status, render };
    $('tsa-run').onclick = () => run(ui);
    return ui;
  }

  buildUI();
  watchBazaar();
  startAutoRefresh();
})();
