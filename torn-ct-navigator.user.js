// ==UserScript==
// @name         CT Navigator (companion to CT Helper+)
// @namespace    sterlingarcher.ct.navigator
// @version      1.5.1
// @description  Display-only Christmas Town compass. Route mode heads for the Snowglobe quest (or custom) coordinates and detours for gifts, keys and chests that are only a few steps off the line. Key-aware: chests are only targeted when you hold the matching key, and keys you need are prioritised. Collect mode picks the best-value item nearby. Takes no game actions.
// @match        https://www.torn.com/christmas_town.php*
// @grant        unsafeWindow
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_addStyle
// @grant        GM_setClipboard
// @run-at       document-start
// @homepageURL  https://github.com/Ste5144/Torn-Script
// @updateURL    https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-ct-navigator.user.js
// @downloadURL  https://raw.githubusercontent.com/Ste5144/Torn-Script/main/torn-ct-navigator.user.js
// ==/UserScript==

/*
 * What this does
 *  - Reads the map data Torn already sends to your browser (same method CT Helper+ uses).
 *  - Shows an arrow, compass point and step count to the next place to go.
 *  - Never moves you, clicks, or sends any request. No API key, no external sites.
 *
 * Modes
 *  - Route:   follow the Snowglobe quest steps; detour for items within your "max extra steps".
 *  - Custom:  same as Route but to coordinates you type in.
 *  - Collect: free roam; picks the best item by value per step (chests and keys rank above gifts).
 *  - Nearest: simply the closest enabled item.
 *
 * Keys
 *  - A bronze, silver or gold chest is only targeted when you hold a key of the same metal.
 *    Chests you cannot open yet are remembered (30 min) and listed as "Locked".
 *  - Keys whose metal matches a locked chest get top priority. Once you hold one, the
 *    navigator routes you back to the chest. Combination chests need no key.
 *  - Saved chests: press 📌 on a locked chest (or tick "Auto-save locked chests") to keep it
 *    until you open it or remove it, even after a reload. Saved chests are tied to the map
 *    you saw them on, and are dropped if you come back and Torn no longer shows them.
 *  - Key counts come from the inventory in Torn's map data when it is there ("from game").
 *    Otherwise they are counted by the script ("counted"): +1 when you step onto a key,
 *    -1 when a chest next to you opens. Use the +/- buttons to correct them.
 *
 * Limits
 *  - Straight-line only. It does not know about walls, rivers or ice cracks.
 *  - Torn only sends items near you. "Remember items" keeps ones that scroll out of view
 *    for 10 minutes, and drops them when you come back and they are gone.
 *  - If the arrow points the wrong way, tick "Flip N/S" or "Flip E/W".
 *  - If "Position unknown" persists after moving, tick "Debug", move one step, and send
 *    the "[CT Nav] response" console entry.
 */

(function () {
    'use strict';

    const W = unsafeWindow;
    const STORE = 'ctnav_state_v1';
    const DEFAULTS = {
        mode: 'route', step: 0, custom: null, pickup: true, maxDetour: 6, remember: true, viewR: 6,
        types: { gift: true, key: true, chest: true, combo: true },
        keys: { bronze: 0, silver: 0, gold: 0 }, keySource: 'counted', saved: [], autoSave: false, panelPos: null, autoStep: true,
        flipX: false, flipY: false, collapsed: false, debug: false
    };
    const saved = GM_getValue(STORE, {});
    const state = Object.assign({}, DEFAULTS, saved, {
        types: Object.assign({}, DEFAULTS.types, saved.types || {}),
        keys: Object.assign({}, DEFAULTS.keys, saved.keys || {})
    });
    const save = () => GM_setValue(STORE, state);

    let pos = null;            // { x, y }
    let items = [];            // items in the latest response
    const mem = new Map();     // remembered items: "x,y" -> item + seen
    let mapId = 'main';        // which CT map the coordinates belong to
    let mapName = '';          // e.g. "Police Navidad" (player map) or the official map's name
    const lastData = {};       // latest raw responses, for the Copy data button

    // Value weighting for Collect mode and detour tie-breaks (higher = more worth it)
    const PRI = {
        'Gold chest': 5, 'Silver chest': 4, 'Combination chest': 4, 'Bronze chest': 3,
        'Golden key': 3, 'Silver key': 3, 'Bronze key': 3, 'Mystery gift': 2
    };
    const METALS = ['bronze', 'silver', 'gold'];
    const metalOf = i => /gold/i.test(i.name) ? 'gold' : /silver/i.test(i.name) ? 'silver' : /bronze/i.test(i.name) ? 'bronze' : null;
    const canOpen = i => i.type !== 'chest' || (state.keys[metalOf(i)] || 0) > 0;

    // ---------- Snowglobe quest (CT 2026), summarised from the community forum guide ----------
    const QUEST = [
        { t: 'Go to the crystal cave entrance and walk in. This step ticks itself off when you are inside.', x: 78, y: 59, done: 'enterCave' },
        { t: 'Inside the cave, head to the far south-east corner.', dir: 'SE' },
        { t: 'Walk into the room full of penguins (ignore them) and go north-east through the Pingu room.', dir: 'NE' },
        { t: 'Head north through the zombie halls.', dir: 'N' },
        { t: 'Head north through the smeltery.', dir: 'N' },
        { t: 'Loop round to the west and enter the cave at the end of the path.', dir: 'W' },
        { t: 'Talk to the large central goblin to start the puzzle. Use the minecart to unlock fast travel. Carts: north of fast travel = platinum, gold, silver, coal. South = crystal, iron, gold (upper) / tin (lower), coal. One item at a time; red bins discard.' },
        { t: 'Ti wants IRON.', x: 131, y: -132 },
        { t: 'Do wants TIN.', x: 106, y: -129 },
        { t: 'Far wants GOLD.', x: 100, y: -142 },
        { t: 'Mi wants CRYSTAL.', x: 127, y: -124 },
        { t: 'Re wants COAL.', x: 119, y: -125 },
        { t: 'Sol wants SILVER.', x: 106, y: -141 },
        { t: 'La wants PLATINUM.', x: 139, y: -141 },
        { t: 'Talk to the large goblin repeatedly until he gives you the NECKLACE. You cannot progress without it.' },
        { t: 'Take silver from a cart, go back to the penguin room and talk to a few penguins. If none mention silver or the fortune teller, go back a step.' },
        { t: 'Return to spawn using the circular-arrows icon next to your coordinates. This step ticks itself off when you are out of the cave.', done: 'leaveCave' },
        { t: 'Fortune teller at the carnival. Keep stepping between her and the opposite chair until her dialogue finishes. "Closed" means no necklace.', x: 157, y: 27 },
        { t: 'Go north behind the tent and follow the frozen river. AVOID LARGE CRACKS. At the bridge you cannot pass under, exit east, cross the road, follow the fence north to the footbridge, rejoin the river. Target: crashed car.', x: 176, y: 123, done: 'arrive' },
        { t: 'Head north-east to the road, then north to the prison gate. Press the green button. Keep away from the convict.', x: 184, y: 158 },
        { t: 'Through the hole in the fence and round the perimeter to the only tower that opens.', x: 200, y: 157 },
        { t: 'Climb the tower. Take the keycard left of the sleeping guard (hug the south wall, then go north). Do not walk into the guard. Locked door = go back to the fortune teller.' },
        { t: 'Use the keycard on the terminal at the bottom, go through the no-entry door, turn left, count to the 6th cell, enter the igloo and talk to the penguin until you get the ornament.' }
    ];

    // ---------- Read map data (passive) ----------
    const prevFetch = W.fetch;
    W.fetch = async function (input, init) {
        const res = await prevFetch.apply(this, arguments);
        try {
            const url = typeof input === 'string' ? input : (input && input.url) || '';
            if (url.includes('christmas_town.php') && (url.includes('q=move') || url.includes('q=initMap'))) {
                const fresh = url.includes('q=initMap');
                res.clone().json().then(d => onMapData(d, fresh)).catch(() => {});
            } else if (url.includes('christmas_town.php') && url.includes('q=openChest')) {
                res.clone().json().then(onChestOpened).catch(() => {});
            }
        } catch (e) { /* ignore */ }
        return res;
    };

    function onMapData(data, fresh) {
        if (state.debug) console.log('[CT Nav] response', data);
        lastData[fresh ? 'initMap' : 'move'] = data;
        if (fresh) {
            mem.clear(); mapId = detectMap(data); // new map or reload
            const mm = data && data.mapData && data.mapData.map;
            mapName = (mm && mm.name) || '';
        }
        const p = extractPos(data) || domPos();
        if (p) {
            if (pos && (p.x !== pos.x || p.y !== pos.y) && dist(p, pos) <= 3) heading = headingOf(pos, p);
            pos = p;
        }
        const list = data && data.mapData && data.mapData.items;
        if (Array.isArray(list)) items = list.map(classify).filter(Boolean);
        const inv = data && data.mapData && data.mapData.inventory;
        if (Array.isArray(inv)) {
            if (state.debug) console.log('[CT Nav] inventory', inv);
            const k = keysFromInventory(inv);
            if (k) { state.keys = k; state.keySource = 'from game'; save(); }
        }
        updateMemory(Array.isArray(list));
        checkAutoStep();
        render();
    }

    // Moves the quest on by itself for travel steps. The crystal cave is the part of the
    // official map below y = 0 (the goblins are at y -124 to -142).
    let stepNote = '';
    let heading = null; // direction of your last move
    const DIRS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const dirDeg = d => DIRS.indexOf(d) * 45;
    function headingOf(a, b) {
        let dx = b.x - a.x, dy = b.y - a.y;
        if (state.flipX) dx = -dx;
        if (state.flipY) dy = -dy;
        const deg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360;
        return { deg, comp: DIRS[Math.round(deg / 45) % 8] };
    }
    const angleGap = (a, b) => { const d = Math.abs(a - b) % 360; return d > 180 ? 360 - d : d; };
    function courseCheck(wantDeg) {
        if (!heading) return '';
        const gap = angleGap(heading.deg, wantDeg);
        return gap <= 22.5 ? '<span style="color:#53d187">✅ on course</span>'
            : gap <= 67.5 ? '<span style="color:#f5b041">↻ slightly off</span>'
            : '<span style="color:#f1948a">✖ wrong way</span>';
    }
    function checkAutoStep() {
        if (state.mode !== 'route' || !state.autoStep || !pos) return;
        const s = QUEST[state.step];
        if (!s || !s.done) return;
        const ok = s.done === 'enterCave' ? pos.y < 0
            : s.done === 'leaveCave' ? pos.y > 0
            : s.done === 'arrive' ? dist(pos, s) <= 1 : false;
        if (!ok || state.step >= QUEST.length - 1) return;
        state.step += 1;
        stepNote = `✅ Step ${state.step} done. Now on step ${state.step + 1}.`;
        save();
        setTimeout(() => { stepNote = ''; render(); }, 8000);
    }

    // CT inventory keys look like {category: "keys", name: "Bronze Key", quantity: 2}.
    // The inventory only lists keys you hold, so a metal that is missing means 0.
    function keysFromInventory(inv) {
        const counts = { bronze: 0, silver: 0, gold: 0 };
        for (const e of inv) {
            if (!e || typeof e !== 'object') continue;
            const name = String(e.name || '').toLowerCase();
            if (e.category !== 'keys' && !/\bkey\b/.test(name)) continue;
            const m = /gold/.test(name) ? 'gold' : /silver/.test(name) ? 'silver' : /bronze/.test(name) ? 'bronze' : null;
            if (m) counts[m] += +e.quantity || 1;
        }
        return counts;
    }

    // Map identity for saved chests. Field names are a best guess; falls back to the page hash.
    function detectMap(data) {
        const md = (data && data.mapData) || {};
        const c = [md.mapID, md.mapId, md.id, md.map && (md.map.id || md.map.name), md.name, md.title, data && data.mapID];
        for (const v of c) if (v !== undefined && v !== null && String(v).trim()) return String(v).trim();
        const h = (location.hash.match(/map(?:id)?=([^&]+)/i) || [])[1];
        return h ? decodeURIComponent(h) : 'main';
    }
    const savedHere = () => state.saved.filter(c => c.map === mapId);
    const isSaved = i => state.saved.some(c => c.map === mapId && c.x === i.x && c.y === i.y);
    function saveChest(i) {
        if (!i || isSaved(i)) return;
        state.saved.push({ name: i.name, type: i.type, x: i.x, y: i.y, map: mapId, savedAt: Date.now() });
        save();
    }
    function unsaveAt(x, y) {
        state.saved = state.saved.filter(c => !(c.map === mapId && c.x === x && c.y === y));
        save();
    }

    function onChestOpened(data) {
        if (state.debug) console.log('[CT Nav] openChest', data);
        if (!data || data.status !== 'success' || !pos) return;
        let chest = null;
        for (const m of [...mem.values(), ...savedHere()]) {
            if (m.type === 'chest' && dist(m, pos) <= 1 && (!chest || dist(m, pos) < dist(chest, pos))) chest = m;
        }
        if (chest) {
            mem.delete(key(chest));
            unsaveAt(chest.x, chest.y);
            if (state.keySource !== 'from game') {
                const metal = metalOf(chest);
                state.keys[metal] = Math.max(0, (state.keys[metal] || 0) - 1);
                save();
            }
        }
        render();
    }

    function extractPos(data) {
        const md = (data && data.mapData) || {};
        const ud = (data && data.userData) || {};
        const candidates = [md.position, ud.position, ud, data && data.position, md.user && md.user.position, md.player && md.player.position];
        for (const c of candidates) {
            if (c && Number.isFinite(+c.x) && Number.isFinite(+c.y)) return { x: +c.x, y: +c.y };
        }
        return null;
    }

    function domPos() {
        const el = document.querySelector('[class*="coordinates"], [class*="Coordinates"], [class*="coords"]');
        const m = el && el.textContent.match(/(-?\d+)\s*[,\s]\s*(-?\d+)/);
        return m ? { x: +m[1], y: +m[2] } : null;
    }

    function classify(it) {
        const url = (it && it.image && it.image.url) || '';
        const p = it && it.position;
        if (!p) return null;
        let type = 'gift', name = 'Mystery gift';
        if (url.includes('/keys/')) {
            type = 'key';
            name = url.includes('gold') ? 'Golden key' : url.includes('silver') ? 'Silver key' : 'Bronze key';
        } else if (url.includes('/combinationChest/')) {
            type = 'combo'; name = 'Combination chest';
        } else if (url.includes('/chests/')) {
            type = 'chest';
            name = url.includes('1.gif') ? 'Gold chest' : url.includes('2.gif') ? 'Silver chest' : 'Bronze chest';
        }
        return { type, name, x: +p.x, y: +p.y };
    }

    const key = i => `${i.x},${i.y}`;
    const dist = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)); // diagonal moves allowed

    function updateMemory(haveList) {
        const now = Date.now();
        const current = new Set(items.map(key));
        for (const [k, m] of mem) {
            const missingInView = haveList && pos && dist(m, pos) <= state.viewR && !current.has(k);
            const steppedOn = pos && dist(m, pos) === 0;
            const ttl = (m.type === 'chest' || m.type === 'combo' ? 30 : 10) * 60 * 1000;
            if (steppedOn && m.type === 'key' && state.keySource !== 'from game') {
                const metal = metalOf(m);
                state.keys[metal] = (state.keys[metal] || 0) + 1;
                save();
            }
            // Chests stay until Torn stops sending them or they open (the key is used then, not on arrival)
            const isChest = m.type === 'chest' || m.type === 'combo';
            if (missingInView || (steppedOn && !isChest) || now - m.seen > ttl) mem.delete(k);
        }
        for (const i of items) mem.set(key(i), Object.assign({}, i, { seen: now }));
        // Saved chests: drop if you are close enough to see the tile and Torn no longer sends it
        if (haveList && pos) {
            const before = state.saved.length;
            state.saved = state.saved.filter(c => !(c.map === mapId && dist(c, pos) <= state.viewR && dist(c, pos) > 0 && !current.has(key(c))));
            if (state.saved.length !== before) save();
        }
        if (state.autoSave) items.filter(i => i.type === 'chest' && !canOpen(i)).forEach(saveChest);
    }

    function allTracked() {
        const src = (state.remember ? [...mem.values()] : items.slice());
        const seen = new Set(src.map(key));
        for (const c of savedHere()) if (!seen.has(key(c))) src.push(Object.assign({ saved: true }, c));
        return src.filter(i => state.types[i.type] && !(pos && dist(i, pos) === 0));
    }
    // Targets: everything enabled except chests you cannot open yet
    function pool() { return allTracked().filter(canOpen); }
    function lockedChests() { return allTracked().filter(i => !canOpen(i)); }
    function neededMetals() { return new Set(lockedChests().map(metalOf)); }
    // Priority, with a boost for keys that unlock a chest you have seen
    function pri(i, needed) {
        let p = PRI[i.name] || 1;
        if (i.type === 'key' && needed.has(metalOf(i))) p += 4;
        return p;
    }

    // ---------- Planning ----------
    function goal() {
        if (state.mode === 'route') {
            const s = QUEST[state.step];
            return s && s.x !== undefined ? { name: `Quest step ${state.step + 1}${s.approx ? ' (goblin area, rough direction)' : ''}`, x: s.x, y: s.y } : null;
        }
        if (state.mode === 'custom') return state.custom;
        return null;
    }

    function plan() {
        if (!pos) return {};
        const P = pool();
        const g = goal();
        const needed = neededMetals();

        if (state.mode === 'route' || state.mode === 'custom') {
            if (!state.pickup || !P.length) return { t: g, g };
            const base = g ? dist(pos, g) : 0;
            let best = null, bestCost = Infinity;
            for (const i of P) {
                const extra = g ? dist(pos, i) + dist(i, g) - base : dist(pos, i);
                if (extra > state.maxDetour) continue;
                const cost = extra - pri(i, needed) * 0.5 + dist(pos, i) * 0.01;
                if (cost < bestCost) { bestCost = cost; best = Object.assign({}, i, { extra }); }
            }
            return { t: best || g, g, detour: best };
        }

        if (!P.length) return {};
        if (state.mode === 'collect') {
            const best = P.reduce((b, i) => (pri(i, needed) / (dist(pos, i) + 1) > pri(b, needed) / (dist(pos, b) + 1) ? i : b));
            return { t: best };
        }
        return { t: P.reduce((b, i) => (dist(pos, i) < dist(pos, b) ? i : b)) }; // nearest
    }

    function vec(t) {
        let dx = t.x - pos.x, dy = t.y - pos.y;
        if (state.flipX) dx = -dx;
        if (state.flipY) dy = -dy;
        const steps = Math.max(Math.abs(dx), Math.abs(dy));
        const deg = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360; // 0 = north, clockwise
        const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
        return { dx, dy, steps, deg, comp: steps === 0 ? 'HERE' : pts[Math.round(deg / 45) % 8] };
    }

    // ---------- UI ----------
    GM_addStyle(`
#ctnav{position:fixed;right:16px;bottom:16px;width:270px;z-index:999998;background:rgba(23,32,42,.92);color:#d5d8dc;
 border:2px solid #2e4053;border-radius:8px;font:12px/1.4 'Segoe UI',Arial,sans-serif;box-shadow:0 8px 24px rgba(0,0,0,.6)}
#ctnav .hd{cursor:move;user-select:none;touch-action:none;display:flex;justify-content:space-between;align-items:center;padding:6px 8px;background:#1b2631;border-radius:6px 6px 0 0;font-weight:bold;color:#5dade2}
#ctnav .hd button{background:none;border:none;color:#d5d8dc;cursor:pointer;font-size:14px}
#ctnav .bd{padding:8px;max-height:70vh;overflow-y:auto}
#ctnav select,#ctnav input[type=number]{background:#17202a;color:#d5d8dc;border:1px solid #34495e;border-radius:4px;padding:2px 4px}
#ctnav input[type=number]{width:52px}
#ctnav .btn{background:#2980b9;color:#fff;border:none;border-radius:4px;padding:3px 8px;cursor:pointer;margin:2px}
#ctnav .arrow{font-size:42px;line-height:1;display:inline-block;transition:transform .2s;color:#53d187}
#ctnav .arrow.detour{color:#f5b041}
#ctnav .arrow.guide{color:#5dade2}
#ctnav .arrow.walk{color:#d5d8dc}
#ctnav .dual{display:flex;gap:6px;margin:8px 0}
#ctnav .dual .cell{flex:1;text-align:center;background:rgba(0,0,0,.25);border-radius:6px;padding:6px 4px}
#ctnav .dual .lbl{font-size:11px;color:#85929e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:2px}
#ctnav .dual .big{font-size:16px}
#ctnav .harrow{display:inline-block;font-size:18px;line-height:1;color:#d5d8dc;transition:transform .2s}
#ctnav .heading{margin-top:6px;padding:4px 6px;background:rgba(0,0,0,.2);border-radius:6px}
#ctnav .tgt{display:flex;align-items:center;gap:10px;margin:8px 0;padding:6px;background:rgba(0,0,0,.25);border-radius:6px}
#ctnav .big{font-size:18px;font-weight:bold;color:#fff}
#ctnav .muted{color:#85929e}
#ctnav .step{background:rgba(0,0,0,.25);border-radius:6px;padding:6px;margin:6px 0}
#ctnav ul{margin:4px 0 0;padding-left:16px}
#ctnav label{margin-right:8px;cursor:pointer;white-space:nowrap}
#ctnav details{margin-top:6px}
#ctnav summary{cursor:pointer;color:#5dade2}
#ctnav .keys{display:flex;gap:6px;align-items:center;margin-top:6px;flex-wrap:wrap}
#ctnav .kb{background:#34495e;color:#fff;border:none;border-radius:3px;width:18px;height:18px;line-height:16px;padding:0;cursor:pointer}
#ctnav .locked{color:#f1948a;margin-top:4px}
#ctnav.collapsed .bd{display:none}
`);

    let root;
    function build() {
        if (document.getElementById('ctnav')) return;
        root = document.createElement('div');
        root.id = 'ctnav';
        if (state.collapsed) root.classList.add('collapsed');
        root.innerHTML = `
<div class="hd" title="Drag to move · double-click to reset"><span>🧭 CT Navigator</span><span><button data-a="copydata" title="Copy map data to send to Claude">📋 Copy data</button><button data-a="toggle" title="Minimise">▁</button></span></div>
<div class="bd">
  <div id="ctnav-pos" class="muted">Position unknown, move one step.</div>
  <div class="keys" id="ctnav-keys"></div>
  <div id="ctnav-locked" class="locked"></div>
  <div style="margin-top:6px">Mode:
    <select id="ctnav-mode">
      <option value="route">Route: Snowglobe quest + pickups</option>
      <option value="custom">Route: custom coords + pickups</option>
      <option value="collect">Collect: best value nearby</option>
      <option value="nearest">Nearest item</option>
    </select>
  </div>
  <div id="ctnav-quest" style="display:none">
    <div class="step" id="ctnav-steptext"></div>
    <button class="btn" data-a="prev">◀ Prev</button>
    <span id="ctnav-stepno" class="muted"></span>
    <button class="btn" data-a="next">Next ▶</button>
  </div>
  <div id="ctnav-custom" style="display:none;margin-top:6px">
    X <input type="number" id="ctnav-cx"> Y <input type="number" id="ctnav-cy">
    <button class="btn" data-a="setcustom">Set</button>
  </div>
  <div id="ctnav-out"></div>
  <details>
    <summary>Settings</summary>
    <div style="margin-top:4px">
      <label><input type="checkbox" id="ctnav-pickup"> Pick up on the way</label><br>
      Max extra steps for a pickup: <input type="number" id="ctnav-detour" min="0" max="40"><br>
      Collect:
      <label><input type="checkbox" data-type="gift"> Gifts</label>
      <label><input type="checkbox" data-type="key"> Keys</label><br>
      <label><input type="checkbox" data-type="chest"> Key chests</label>
      <label><input type="checkbox" data-type="combo"> Combo chests</label><br>
      <label><input type="checkbox" id="ctnav-rem"> Remember items out of view (10 min)</label><br>
      <label><input type="checkbox" id="ctnav-auto"> Auto-save locked chests</label><br>
      <label><input type="checkbox" id="ctnav-autostep"> Move quest steps on automatically</label><br>
      <label><input type="checkbox" id="ctnav-fy"> Flip N/S</label>
      <label><input type="checkbox" id="ctnav-fx"> Flip E/W</label>
      <label><input type="checkbox" id="ctnav-dbg"> Debug</label>
    </div>
  </details>
</div>`;
        document.body.appendChild(root);
        applyPanelPos();
        makeDraggable();

        const $ = id => root.querySelector('#' + id);
        $('ctnav-mode').value = state.mode;
        $('ctnav-pickup').checked = state.pickup;
        $('ctnav-detour').value = state.maxDetour;
        $('ctnav-rem').checked = state.remember;
        $('ctnav-auto').checked = state.autoSave;
        $('ctnav-autostep').checked = state.autoStep;
        $('ctnav-fy').checked = state.flipY;
        $('ctnav-fx').checked = state.flipX;
        $('ctnav-dbg').checked = state.debug;
        root.querySelectorAll('[data-type]').forEach(cb => { cb.checked = !!state.types[cb.dataset.type]; });
        if (state.custom) { $('ctnav-cx').value = state.custom.x; $('ctnav-cy').value = state.custom.y; }

        const bind = (id, fn) => $(id).addEventListener('change', e => { fn(e.target); save(); render(); });
        bind('ctnav-mode', t => { state.mode = t.value; });
        bind('ctnav-pickup', t => { state.pickup = t.checked; });
        bind('ctnav-detour', t => { const n = parseInt(t.value, 10); state.maxDetour = Number.isFinite(n) ? Math.max(0, n) : 6; });
        bind('ctnav-rem', t => { state.remember = t.checked; });
        bind('ctnav-autostep', t => { state.autoStep = t.checked; checkAutoStep(); });
        bind('ctnav-auto', t => { state.autoSave = t.checked; if (t.checked) lockedChests().forEach(saveChest); });
        bind('ctnav-fy', t => { state.flipY = t.checked; });
        bind('ctnav-fx', t => { state.flipX = t.checked; });
        bind('ctnav-dbg', t => { state.debug = t.checked; });
        root.querySelectorAll('[data-type]').forEach(cb => cb.addEventListener('change', () => {
            state.types[cb.dataset.type] = cb.checked; save(); render();
        }));

        root.addEventListener('click', e => {
            const a = e.target.closest('[data-a]');
            if (!a) return;
            const act = a.getAttribute('data-a');
            if (act === 'toggle') { state.collapsed = !state.collapsed; root.classList.toggle('collapsed', state.collapsed); }
            if (act === 'prev') state.step = Math.max(0, state.step - 1);
            if (act === 'next') state.step = Math.min(QUEST.length - 1, state.step + 1);
            if (act === 'kplus' || act === 'kminus') {
                const m = a.getAttribute('data-m');
                state.keys[m] = Math.max(0, (state.keys[m] || 0) + (act === 'kplus' ? 1 : -1));
                state.keySource = 'counted';
            }
            if (act === 'copydata') {
                const has = lastData.initMap || lastData.move;
                GM_setClipboard(JSON.stringify({ version: GM_info.script.version, page: location.href, data: lastData }, null, 1));
                a.textContent = has ? '✅ Copied' : '⚠ Reload CT first';
                setTimeout(() => { a.textContent = '📋 Copy data'; }, 2500);
                return;
            }
            if (act === 'savechest' || act === 'unsave') {
                const [x, y] = a.getAttribute('data-k').split(',').map(Number);
                if (act === 'unsave') unsaveAt(x, y);
                else saveChest(allTracked().find(i => i.x === x && i.y === y));
            }
            if (act === 'setcustom') {
                const x = parseInt($('ctnav-cx').value, 10), y = parseInt($('ctnav-cy').value, 10);
                state.custom = Number.isFinite(x) && Number.isFinite(y) ? { name: `Custom ${x}, ${y}`, x, y } : null;
            }
            save(); render();
        });
        render();
    }

    // ---------- Moveable panel ----------
    function clampPos(left, top) {
        const w = root.offsetWidth, h = root.querySelector('.hd').offsetHeight;
        return {
            left: Math.min(Math.max(0, left), window.innerWidth - w),
            top: Math.min(Math.max(0, top), window.innerHeight - h)
        };
    }
    function applyPanelPos() {
        if (!state.panelPos) { Object.assign(root.style, { left: '', top: '', right: '16px', bottom: '16px' }); return; }
        const p = clampPos(state.panelPos.left, state.panelPos.top);
        Object.assign(root.style, { left: p.left + 'px', top: p.top + 'px', right: 'auto', bottom: 'auto' });
    }
    function makeDraggable() {
        const hd = root.querySelector('.hd');
        let drag = null;
        const pt = e => (e.touches && e.touches[0]) || e;
        const start = e => {
            if (e.target.closest('button')) return;
            const r = root.getBoundingClientRect(), p = pt(e);
            drag = { dx: p.clientX - r.left, dy: p.clientY - r.top };
            e.preventDefault();
        };
        const move = e => {
            if (!drag) return;
            const p = pt(e);
            const c = clampPos(p.clientX - drag.dx, p.clientY - drag.dy);
            Object.assign(root.style, { left: c.left + 'px', top: c.top + 'px', right: 'auto', bottom: 'auto' });
            e.preventDefault();
        };
        const end = () => {
            if (!drag) return;
            drag = null;
            state.panelPos = { left: parseInt(root.style.left, 10), top: parseInt(root.style.top, 10) };
            save();
        };
        hd.addEventListener('mousedown', start);
        hd.addEventListener('touchstart', start, { passive: false });
        window.addEventListener('mousemove', move);
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('mouseup', end);
        window.addEventListener('touchend', end);
        hd.addEventListener('dblclick', e => {
            if (e.target.closest('button')) return;
            state.panelPos = null; save(); applyPanelPos();
        });
        window.addEventListener('resize', () => { if (state.panelPos) applyPanelPos(); });
    }

    function targetBlock(t, cls, sub) {
        const v = vec(t);
        const ew = v.dx === 0 ? '' : `${Math.abs(v.dx)} ${v.dx > 0 ? 'E' : 'W'}`;
        const ns = v.dy === 0 ? '' : `${Math.abs(v.dy)} ${v.dy > 0 ? 'N' : 'S'}`;
        return `<div class="tgt">
            <span class="arrow ${cls}" style="transform:rotate(${v.deg}deg)">${v.steps === 0 ? '●' : '↑'}</span>
            <div><div class="big">${v.comp}${v.steps ? ' · ' + v.steps + ' steps' : ''}</div>
            <div>${t.name} at ${t.x}, ${t.y}</div>
            <div class="muted">${[ew, ns].filter(Boolean).join(', ') || 'Arrived'}${sub ? ' · ' + sub : ''}</div></div></div>`;
    }

    function render() {
        if (!root) return;
        const $ = id => root.querySelector('#' + id);

        if (!pos) { const p = domPos(); if (p) pos = p; }
        $('ctnav-pos').textContent = pos
            ? `${mapName ? '🗺 ' + mapName + ' · ' : ''}You: ${pos.x}, ${pos.y} · tracking ${pool().length} item(s)`
            : 'Position unknown, move one step.';
        const label = { bronze: '🥉 Bronze', silver: '🥈 Silver', gold: '🥇 Gold' };
        $('ctnav-keys').innerHTML = 'Keys:' + METALS.map(m =>
            ` <span>${label[m]} <b>${state.keys[m] || 0}</b></span>` +
            `<button class="kb" data-a="kminus" data-m="${m}">−</button><button class="kb" data-a="kplus" data-m="${m}">+</button>`
        ).join('') + ` <span class="muted">(${state.keySource})</span>`;
        if (pos) {
            const unsavedLocked = lockedChests().filter(c => !isSaved(c))
                .sort((a, b) => dist(pos, a) - dist(pos, b)).slice(0, 3);
            const saved = savedHere().slice().sort((a, b) => dist(pos, a) - dist(pos, b));
            let lh = '';
            if (unsavedLocked.length) {
                lh += '<div>Locked:</div><ul>' + unsavedLocked.map(c =>
                    `<li>${c.name} at ${c.x}, ${c.y} (need ${metalOf(c)} key) ` +
                    `<button class="kb" style="width:auto;padding:0 4px" data-a="savechest" data-k="${c.x},${c.y}" title="Save until I have the key">📌 Save</button></li>`
                ).join('') + '</ul>';
            }
            if (saved.length) {
                lh += `<div style="color:#5dade2">📌 Saved chests (${saved.length}):</div><ul>` + saved.map(c => {
                    const ok = canOpen(c);
                    return `<li style="color:${ok ? '#53d187' : '#f1948a'}">${c.name} at ${c.x}, ${c.y} · ${dist(pos, c)} steps · ` +
                        `${ok ? 'have key ✅' : 'need ' + metalOf(c) + ' key'} ` +
                        `<button class="kb" data-a="unsave" data-k="${c.x},${c.y}" title="Remove">✖</button></li>`;
                }).join('') + '</ul>';
            }
            const otherMaps = state.saved.length - saved.length;
            if (otherMaps > 0) lh += `<div class="muted">${otherMaps} saved on other maps.</div>`;
            $('ctnav-locked').innerHTML = lh;
        }
        $('ctnav-quest').style.display = state.mode === 'route' ? 'block' : 'none';
        $('ctnav-custom').style.display = state.mode === 'custom' ? 'block' : 'none';

        if (state.mode === 'route') {
            const s = QUEST[state.step];
            $('ctnav-steptext').textContent = s.t + (s.x !== undefined ? ` (${s.x}, ${s.y})` : '') +
                ' (Coordinates are for the official Christmas Town map' + (mapName ? `; you are on "${mapName}"` : '') + '.)';
            $('ctnav-stepno').textContent = `${state.step + 1} / ${QUEST.length}`;
            if (stepNote) $('ctnav-steptext').textContent = stepNote + ' ' + $('ctnav-steptext').textContent;
            if (s.approx) $('ctnav-steptext').textContent += ' The arrow only shows the general direction of the goblins; the cave path winds, so follow the text.';
        }

        const out = $('ctnav-out');
        if (!pos) { out.innerHTML = ''; return; }
        const { t, g, detour } = plan();
        const stepNow = state.mode === 'route' ? QUEST[state.step] : null;
        const guideDir = stepNow && stepNow.dir && stepNow.x === undefined ? stepNow.dir : null;

        // What the right-hand arrow points at
        let tgt = detour || t, ahead = false;
        if (!tgt && state.mode === 'route') {
            for (let i = state.step + 1; i < QUEST.length; i++) {
                if (QUEST[i].x !== undefined) { tgt = { name: `Next quest point (step ${i + 1})`, x: QUEST[i].x, y: QUEST[i].y }; ahead = true; break; }
            }
        }
        const tv = tgt ? vec(tgt) : null;

        const walkCell = heading
            ? `<span class="arrow walk" style="transform:rotate(${heading.deg}deg)">↑</span><div class="big">${heading.comp}</div><div class="muted">last step</div>`
            : `<span class="arrow walk" style="opacity:.3">↑</span><div class="big">–</div><div class="muted">take a step</div>`;
        const tgtCell = tv
            ? `<span class="arrow ${detour ? 'detour' : ahead ? 'guide' : ''}" style="transform:rotate(${tv.deg}deg)">${tv.steps === 0 ? '●' : '↑'}</span>
               <div class="big">${tv.comp}${tv.steps ? ' · ' + tv.steps : ''}</div>
               <div class="muted">${tgt.name}<br>${tgt.x}, ${tgt.y}</div>`
            : `<span class="arrow" style="opacity:.3">↑</span><div class="big">–</div><div class="muted">${
                state.mode === 'custom' ? 'enter coordinates' : 'nothing in view'}</div>`;

        let html = `<div class="dual">
            <div class="cell"><div class="lbl">You're walking</div>${walkCell}</div>
            <div class="cell"><div class="lbl">${detour ? 'Pickup' : 'Target'}</div>${tgtCell}</div>
        </div>`;

        if (guideDir) {
            html += `<div class="heading">Guide says go <span class="harrow" style="transform:rotate(${dirDeg(guideDir)}deg)">↑</span> <b>${guideDir}</b>` +
                (heading ? ' · ' + courseCheck(dirDeg(guideDir)) : '') + '<br><span class="muted">No coordinates for this leg: follow the guide, press Next when done.</span></div>';
        } else if (tv && tv.steps > 0 && heading) {
            html += `<div class="heading">Walking vs target: ${courseCheck(tv.deg)}</div>`;
        }

        const needed = neededMetals();
        if (tgt && tgt.type === 'key' && needed.has(metalOf(tgt))) {
            html += `<div style="color:#f1948a;margin-top:6px">This key opens a locked ${metalOf(tgt)} chest you have seen.</div>`;
        }
        if (tgt && tgt.type === 'chest') {
            html += `<div style="color:#53d187;margin-top:6px">You have a ${metalOf(tgt)} key for this chest.</div>`;
        }
        if (detour) {
            html += `<div style="color:#f5b041;margin-top:6px">Pickup first: +${detour.extra} extra step${detour.extra === 1 ? '' : 's'}.</div>`;
            if (g) html += `<div class="muted">Then: ${g.name} at ${g.x}, ${g.y} (${dist(pos, g)} steps from here)</div>`;
        }
        if (state.mode === 'route' && g && dist(pos, g) <= 1 && !detour) {
            html += `<div style="color:#53d187">At this step's location. Do the action, then press Next.</div>`;
        }

        const others = pool().filter(i => !(tgt && key(i) === key(tgt)))
            .map(i => ({ i, d: dist(pos, i) })).sort((a, b) => a.d - b.d).slice(0, 4);
        if (others.length) {
            html += `<div class="muted" style="margin-top:4px">Also tracked:</div><ul>${others
                .map(o => `<li>${o.i.name}: ${vec(o.i).comp} ${o.d} (${o.i.x}, ${o.i.y})</li>`).join('')}</ul>`;
        }
        out.innerHTML = html;
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build);
    else build();
})();
