// Automated multiplayer test (two simulated remote users, relay path).
// Run: node tests/multiplayer.test.cjs [--delay ms] [--jitter ms] [--duplicate 0..1] [--seed n]
// See tests/README.md.
// scopa online relay, finto Firebase semantica RTDB vera, diretto off.
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path'), http = require('http');
const root = path.join(__dirname, '..');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p === '/') p = '/index.html';
  fs.readFile(path.join(root, p), (e, d) => { if (e) { res.writeHead(404); res.end(); } else { res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'text/plain' }); res.end(d); } });
});
const sleep = ms => new Promise(r => setTimeout(r, ms));
const logs = [];
(async () => {
  await new Promise(r => server.listen(0, r));
  const url = 'http://127.0.0.1:' + server.address().port + '/index.html';
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 800 }, reducedMotion: 'reduce' });
  const fake = fs.readFileSync(path.join(__dirname, 'fake-firebase.js'), 'utf8');
  await ctx.addInitScript(() => {
    delete window.RTCPeerConnection;
    window.__msgs = []; window.__pd = [];
    document.addEventListener('pointerdown', e => { window.__pd.push([e.clientX, e.clientY, e.target.id || String(e.target.className)]); }, true);
    document.addEventListener('keydown', e => { window.__pd.push(['key', e.code, e.target.id || String(e.target.className)]); }, true);
    try { const bc = new BroadcastChannel('fakefb'); bc.onmessage = m => { try { window.__msgs.push(JSON.stringify(m.data)); } catch (e) {} }; } catch (e) {}
    try { localStorage.setItem('scopa:muted', 'true'); } catch (e) {}
  });
  const __arg=(n,d)=>{const i=process.argv.indexOf('--'+n);return i>=0?+process.argv[i+1]:d;};
  await ctx.addInitScript(o=>{window.__FAKE_FB__=o;},{delay:__arg('delay',0),jitter:__arg('jitter',0),duplicate:__arg('duplicate',0),seed:__arg('seed',12345)});
  await ctx.route('https://www.gstatic.com/firebasejs/**', r => r.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'Access-Control-Allow-Origin': '*' }, body: fake }));
  async function mkPage(name) {
    const p = await ctx.newPage();
    p.on('console', m => { if ((m.type() === 'error' || m.type() === 'warning') && !/AudioContext/.test(m.text())) logs.push(name + ' console.' + m.type() + ': ' + m.text()); });
    p.on('pageerror', e => logs.push(name + ' PAGEERROR: ' + e.message + (e.stack ? ' | ' + e.stack.split('\n').slice(0, 3).join(' ') : '')));
    await p.goto(url);
    return p;
  }
  const host = await mkPage('HOST'), guest = await mkPage('GUEST');
  const pages = [host, guest];
  await sleep(500);
  await host.click('#btn-online');
  await host.waitForSelector('.ppl-btn.primary', { timeout: 20000 });
  await host.click('.ppl-btn.primary');
  await host.waitForSelector('.ppl-code', { timeout: 30000 });
  const code = (await host.$eval('.ppl-code', e => e.textContent)).trim();
  console.log('CODE', code);
  await guest.click('#btn-online');
  await guest.waitForSelector('.ppl-box .ppl-btn', { timeout: 20000 });
  const btns = await guest.$$('.ppl-box .ppl-btn');
  await btns[1].click();
  await guest.fill('.ppl-input', code);
  await guest.keyboard.press('Enter');
  await sleep(3500);
  const info = async p => p.evaluate(() => ({
    live: (document.getElementById('live') || {}).textContent || '',
    panel: !document.getElementById('panel').classList.contains('hidden'),
    title: document.getElementById('p-title').textContent,
    text: document.getElementById('p-text').textContent.replace(/\n/g, ' | '),
    primary: document.getElementById('p-primary').textContent,
    msgs: (window.__msgs || []).length,
  }));
  const show = async label => console.log(label, 'HOST', JSON.stringify(await info(host)), 'GUEST', JSON.stringify(await info(guest)));
  await show('join');

  // privacy: snapshot catturati sul canale fakefb lato guest: hands[0] solo segnaposto {v:0,s:0}
  async function privacyCheck(label) {
    const res = await guest.evaluate(() => {
      let snaps = 0, leak = 0, guestCards = 0;
      const asArr = v => { if (Array.isArray(v)) return v; const o = []; if (v && typeof v === 'object') for (const k of Object.keys(v)) if (/^\d+$/.test(k)) o[Number(k)] = v[k]; return o; };
      for (const raw of window.__msgs) {
        let m; try { m = JSON.parse(raw); } catch (e) { continue; }
        const v = m && m.v;
        if (v && typeof v === 'object' && 'guestHand' in v && 'phase' in v) {
          snaps++;
          if ('hands' in v) leak++;   // host hand must never travel
          guestCards = Math.max(guestCards, asArr(v.guestHand).filter(c => c && c.v > 0).length);
        }
      }
      return { snaps, leak, guestCards };
    });
    console.log('PRIVACY', label, JSON.stringify(res));
    return res;
  }

  let roundsDone = 0;
  const asArr = v => { if (Array.isArray(v)) return v; const o = []; if (v && typeof v === 'object') for (const k of Object.keys(v)) if (/^\d+$/.test(k)) o[Number(k)] = v[k]; return o; };
  async function latestSnap() {
    const raw = await guest.evaluate(() => {
      for (let i = window.__msgs.length - 1; i >= 0; i--) {
        try { const m = JSON.parse(window.__msgs[i]); if (m && m.v && typeof m.v === 'object' && 'phase' in m.v && 'handCounts' in m.v && typeof m.v.n === 'number') return m.v; } catch (e) {}
      }
      return null;
    });
    if (!raw) return null;
    const counts = asArr(raw.handCounts);
    return { n: raw.n, turn: raw.turn, phase: raw.phase, table: asArr(raw.table).filter(Boolean), guestHand: asArr(raw.guestHand).filter(Boolean), hostCount: counts[0] || 0 };
  }
  function captures(card, tab) {
    const same = tab.filter(t => t.v === card.v);
    if (same.length) return same.map(t => [t]);
    const out = [];
    for (let mask = 1; mask < (1 << tab.length); mask++) {
      let sum = 0; const set = [];
      for (let i = 0; i < tab.length; i++) if (mask & (1 << i)) { sum += tab[i].v; set.push(tab[i]); }
      if (sum === card.v && set.length > 1) out.push(set);
    }
    return out;
  }
  function tableCenter(idx, n) {
    const W = 1000, H = 800, cw = 118, ch = cw * 1.62;
    const tableY = Math.max(62 + ch * 0.62 + 20, (62 + ch * 0.62 + H - ch - 40) / 2 - ch / 2);
    const perRow = Math.max(3, Math.min(8, Math.floor((W - 20) / (cw * 0.9))));
    const rows = Math.ceil(n / perRow);
    const r = Math.floor(idx / perRow), inRow = Math.min(perRow, n - r * perRow), k = idx - r * perRow;
    const step = Math.min(cw + 10, (W - 20 - cw) / Math.max(1, inRow - 1));
    const x0 = W / 2 - ((inRow - 1) * step + cw) / 2;
    return { x: x0 + k * step + cw / 2, y: tableY - (rows - 1) * ch * 0.33 + r * ch * 0.66 + ch / 2 };
  }
  async function clickHand(p, idx, n) {
    const cw = 118, ch = cw * 1.62, handY = 800 - ch - 14;
    const step = Math.min(cw + 12, (1000 - 20 - cw) / Math.max(1, n - 1));
    const x0 = 1000 / 2 - ((n - 1) * step + cw) / 2;
    await p.mouse.click(x0 + idx * step + cw / 2, handY + ch / 2);
  }
  async function waitSnapChange(n0, ms) {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { const s = await latestSnap(); if (s && s.n > n0) return s; await sleep(200); }
    return null;
  }
  async function playMatch(label, stopAfterRounds) {
    let actions = 0, lastN = -1, lastProgress = Date.now();
    const roundsAtStart = roundsDone;
    for (let step = 0; step < 3000; step++) {
      const h = await info(host), g = await info(guest);
      if (h.panel && g.panel && /Rematch/.test(h.primary) && /Rematch/.test(g.primary)) {
        await show(label + ' over');
        console.log(label, 'match over, actions', actions, 'roundsDone', roundsDone);
        return { ok: true, matchOver: true };
      }
      if (stopAfterRounds && roundsDone - roundsAtStart >= stopAfterRounds && !h.panel && !g.panel) {
        await show(label + ' rounds-done');
        return { ok: true, matchOver: false };
      }
      let acted = false;
      for (let i = 0; i < 2 && !acted; i++) {
        const inf = i === 0 ? h : g;
        if (inf.panel && /Next round/.test(inf.primary)) {
          await pages[i].click('#p-primary'); roundsDone++; acted = true;
          console.log(label, 'round over -> next, roundsDone', roundsDone, '|', inf.title, '|', inf.text);
          await sleep(900);
        }
      }
      if (acted) continue;
      if (h.panel || g.panel) { await sleep(400); continue; }
      const snap = await latestSnap();
      if (!snap) { await sleep(400); continue; }
      if (snap.n !== lastN) { lastN = snap.n; lastProgress = Date.now(); }
      if (snap.phase !== 'play') { await sleep(400); continue; }
      if (snap.turn === 1 && snap.guestHand.length) {
        // mossa ospite calcolata dallo snapshot: carta + presa esatta
        let idx = 0, opts = captures(snap.guestHand[0], snap.table);
        for (let i = 0; i < snap.guestHand.length; i++) { const o = captures(snap.guestHand[i], snap.table); if (o.length) { idx = i; opts = o; break; } }
        await clickHand(guest, idx, snap.guestHand.length); actions++;
        await sleep(300);
        if (opts.length > 1) {
          const c = tableCenter(snap.table.indexOf(opts[0][0]), snap.table.length);
          await guest.mouse.click(c.x, c.y);
        }
        await waitSnapChange(snap.n, 6000);
      } else if (snap.turn === 0 && snap.hostCount > 0) {
        // mossa host cieca: prova le carte in rotazione, click esatti sul tavolo se scelta multipla
        let moved = false;
        for (let k = 0; k < snap.hostCount && !moved; k++) {
          await clickHand(host, k, snap.hostCount); actions++;
          await sleep(300);
          if (await waitSnapChange(snap.n, 700)) { moved = true; break; }
          for (let i = 0; i < snap.table.length && !moved; i++) {
            await clickHand(host, k, snap.hostCount); // wrong table tap cancels choose: re-arm
            const c = tableCenter(i, snap.table.length);
            await host.mouse.click(c.x, c.y);
            if (await waitSnapChange(snap.n, 700)) moved = true;
          }
        }
        if (!moved) await sleep(400);
      } else {
        await sleep(400);
      }
      if (Date.now() - lastProgress > 40000) {
        await guest.screenshot({ path: 'scopa-stuck-guest.png' }); await host.screenshot({ path: 'scopa-stuck-host.png' });
        await show(label + ' STUCK'); console.log(label, 'snap', JSON.stringify(snap), 'actions', actions);
        for (const [nm, p] of [['HOST', host], ['GUEST', guest]]) {
          console.log(nm, 'debug', JSON.stringify(await p.evaluate(() => ({ state: window.PP && PP.state, overlay: window.PP && PP.overlayOpen, hidden: document.hidden, focus: document.activeElement && document.activeElement.id, W: window.PP && PP.W, H: window.PP && PP.H, rect: (() => { const r = document.getElementById('game').getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; })(), pd: (window.__pd || []).slice(-6), atPoint: (() => { const el = document.elementFromPoint(500, 690); return el ? (el.id || String(el.className)) : null; })() }))));
          console.log(nm, 'game', JSON.stringify(await p.evaluate(() => window.__scopaDebug ? window.__scopaDebug() : null)));
          const tail = await p.evaluate(() => window.__msgs.slice(-12).map(x => x.slice(0, 220)));
          console.log(nm, 'msgs tail:'); tail.forEach(t => console.log(' ', t));
        }
        return { ok: false };
      }
    }
    await show(label + ' end-loop');
    return { ok: false };
  }

  const r1 = await playMatch('match1', 0);
  console.log('match1', JSON.stringify(r1), 'roundsDone', roundsDone);
  const priv1 = await privacyCheck('after-match1');
  let r2 = { ok: false };
  if (r1.ok && r1.matchOver) {
    await host.click('#p-primary'); await sleep(800);
    await guest.click('#p-primary'); await sleep(2500);
    await show('rematch');
    r2 = await playMatch('match2-rematch', 1); // almeno una mano completa in rivincita
    console.log('match2', JSON.stringify(r2), 'roundsDone', roundsDone);
  }
  const priv2 = await privacyCheck('final');
  console.log('--- ERROR LOGS (' + logs.length + ') ---');
  logs.slice(0, 20).forEach(l => console.log(l));
  await browser.close(); server.close();
  process.exit(logs.length || !r1.ok || !r2.ok || priv1.leak || priv2.leak || !priv2.snaps ? 2 : 0);
})().catch(e => { console.error('SCRIPT FAIL', e.message); logs.slice(0, 20).forEach(l => console.log(l)); process.exit(1); });
