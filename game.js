// ================================================================
//  SCOPA — PewPlay
//  Due giocatori, mazzo da 40 carte italiane. Presa obbligatoria della carta uguale,
//  prese per somma, scope; punteggio: carte, denari, settebello, primiera.
//  Contro il computer o online (modulo comune multiplayer/: l'host fa da arbitro).
//  Il kit (kit.js) resta per canvas, loop, audio ed effetti; menu, pausa e fine
//  partita usano l'interfaccia comune PewPlay (ui/), con tema chiaro/scuro del sito.
//  HUD zero-barre nei colori del tavolo: modalità alto-sinistra, punteggio
//  grande alto-centro (totale, carte e scope per lato), fullscreen rosso +
//  pausa/audio alto-destra anche in menu, ping mini basso-sinistra solo
//  online. Niente pillole, niente chip; le carte si toccano sul tavolo.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store } = PP;
  const IC = window.ItCards;

  const GAME_ID = 'scopa';
  const LEVELS = ['Easy', 'Normal'];
  const PRIM = { 7: 21, 6: 18, 1: 16, 5: 15, 4: 14, 3: 13, 2: 12, 8: 10, 9: 10, 10: 10 };
  const HEARTBEAT = 2000, WAIT_AFTER = 9000, GIVE_UP_AFTER = 30000;

  // ── tema (segue il sito) ──
  const THEMES = {
    dark: { felt0: '#1d6b4b', felt1: '#0c2f21', text: '#f2f2f7', muted: 'rgba(242,242,247,.72)', hint: '#ffe9a8', count: 'rgba(255,255,255,.75)' },
    light: { felt0: '#3aa274', felt1: '#1f7a53', text: '#ffffff', muted: 'rgba(255,255,255,.85)', hint: '#fff3c4', count: 'rgba(255,255,255,.9)' },
  };
  let COL = THEMES.dark;
  const applyTheme = () => { COL = THEMES[(window.PewPlayTheme && PewPlayTheme.get()) || 'dark'] || THEMES.dark; };
  applyTheme();
  window.addEventListener('pewplay-theme', applyTheme);

  let level = 1, target = 11, mode = 'cpu';
  let deck, table, hands, caught, scope, totals, lastTaker, turn, dealer, phase, choose, anims, wait, summary, log;
  let roundId = 0;
  let deckCount = 0;            // ospite online: quante carte restano (il mazzo vero lo ha l'host)
  let room = null, net = null;

  // ── DOM ─────────────────────────────────────────
  const $ = id => document.getElementById(id);
  const startEl = $('start'), panel = $('panel'), pTitle = $('p-title'), pText = $('p-text'), pBody = $('p-body');
  const pPrimary = $('p-primary'), pSecondary = $('p-secondary'), recordEl = $('record');
  const hudMode = $('hud-mode'), hudModeName = $('hud-mode-name'), hudModeSub = $('hud-mode-sub');
  const scoreEl = $('scoreboard'), pingEl = $('ping'), pingMs = $('ping-ms'), btnFs = $('btn-fullscreen'), btnPause = $('pause-btn');
  const sbSideL = $('sb-side-l'), sbSideR = $('sb-side-r');
  const sbNameL = $('sb-name-l'), sbNameR = $('sb-name-r'), sbScoreL = $('sb-score-l'), sbScoreR = $('sb-score-r');
  const sbSubL = $('sb-sub-l'), sbSubR = $('sb-sub-r'), sbTarget = $('sb-target');
  let panelActions = {};

  // ── REGOLE ──────────────────────────────────────
  function captures(card, tab) {
    const same = tab.filter(t => t.v === card.v);
    if (same.length) return same.map(t => [t]);
    const out = [];
    const n = tab.length;
    for (let mask = 1; mask < (1 << n); mask++) {
      let sum = 0; const set = [];
      for (let i = 0; i < n; i++) if (mask & (1 << i)) { sum += tab[i].v; set.push(tab[i]); }
      if (sum === card.v && set.length > 1) out.push(set);
    }
    return out;
  }
  const isSette = c => c.v === 7 && c.s === 0;
  const same = (a, b) => a.v === b.v && a.s === b.s;
  const names = () => (mode === 'online' ? ['You', 'Rival'] : ['You', 'Computer']);

  function newRound() {
    roundId++;
    deck = PP.shuffle(IC.deck());
    hands = [[], []]; caught = [[], []]; scope = [0, 0]; lastTaker = -1; table = null;
    do { if (table) deck.push(...table); PP.shuffle(deck); table = deck.splice(0, 4); } while (table.filter(c => c.v === 10).length >= 3);
    dealHands();
    turn = 1 - dealer; // gioca prima chi non ha distribuito
    phase = 'play'; choose = null; summary = null; wait = 0.5; log = '';
    sfx.noise(0.3, 0.12, 3000);
    hidePanel();
    broadcast();
  }
  function dealHands() { for (let i = 0; i < 3; i++) for (const p of [1 - dealer, dealer]) hands[p].push(deck.pop()); }

  function start() {
    totals = [0, 0]; dealer = PP.randInt(0, 1); anims = []; log = ''; table = null;
    newRound();
  }

  function play(p, card, take) {
    hands[p].splice(hands[p].indexOf(card), 1);
    anims.push({ card, from: p, t: 0 });
    const who = names()[p];
    if (take && take.length) {
      table = table.filter(t => !take.includes(t));
      caught[p].push(card, ...take);
      lastTaker = p;
      const isScopa = table.length === 0 && !(deck.length === 0 && !hands[0].length && !hands[1].length);
      if (isScopa) { scope[p]++; log = `${who}: SCOPA!`; celebrate(); }
      else { log = `${who} took ${take.length + 1} cards`; sfx.chord([660, 880], 0.12, 'triangle', 0.12, 0.05); }
    } else {
      table.push(card);
      log = `${who} played a ${card.v}`;
      sfx.tone(440, 0.06, 'triangle', 0.1);
    }
    turn = 1 - p; choose = null;
    if (!hands[0].length && !hands[1].length) {
      if (deck.length) { wait = 0.8; phase = 'redeal'; }
      else { wait = 1; phase = 'end'; }
    } else wait = p === 0 ? 0.8 : 0.3;
    broadcast({ p, card, take: take || [] });
  }
  function celebrate() {
    PP.burst(PP.W / 2, PP.H / 2, ['#e8b923', '#fff', '#c0392b'], 40, 360, 5, 1.1, 200);
    sfx.chord([523, 784, 1047, 1319], 0.3, 'triangle', 0.15, 0.06); PP.shake = 6;
  }

  // ── PUNTEGGIO ───────────────────────────────────
  function primiera(cards) {
    let sum = 0;
    for (let s = 0; s < 4; s++) { const best = Math.max(0, ...cards.filter(c => c.s === s).map(c => PRIM[c.v])); if (!best) return 0; sum += best; }
    return sum;
  }
  function endRound() {
    if (table.length && lastTaker >= 0) caught[lastTaker].push(...table);
    table = [];
    const pts = [0, 0], rows = [];
    const cmp = (a, b, name) => { const w = a > b ? 0 : b > a ? 1 : -1; if (w >= 0) pts[w]++; rows.push([name, `${a}`, `${b}`, w]); };
    cmp(caught[0].length, caught[1].length, 'Cards');
    cmp(caught[0].filter(c => c.s === 0).length, caught[1].filter(c => c.s === 0).length, 'Coins');
    const s0 = caught[0].some(isSette) ? 1 : 0;
    rows.push(['Seven of coins', s0 ? '✓' : '', s0 ? '' : '✓', s0 ? 0 : 1]); pts[s0 ? 0 : 1]++;
    cmp(primiera(caught[0]), primiera(caught[1]), 'Primiera');
    rows.push(['Scope', `${scope[0]}`, `${scope[1]}`, -2]);
    pts[0] += scope[0]; pts[1] += scope[1];
    totals[0] += pts[0]; totals[1] += pts[1];
    const over = (totals[0] >= target || totals[1] >= target) && totals[0] !== totals[1];
    summary = { rows, pts, over };
    phase = 'summary';
    if (over && mode === 'cpu') {
      const st = store.get('stats', { w: 0, l: 0 });
      if (totals[0] > totals[1]) st.w++; else st.l++;
      store.set('stats', st);
    }
    broadcast();
    showSummary();
  }

  // ── COMPUTER ────────────────────────────────────
  function aiPick() {
    const hand = hands[1];
    let best = null, bv = -Infinity;
    for (const card of hand) {
      const opts = captures(card, table);
      for (const take of (opts.length ? opts : [null])) {
        let v = 0;
        const rest = take ? table.filter(t => !take.includes(t)) : table.concat([card]);
        if (take) {
          const got = take.concat([card]);
          v += got.length * 1.2 + got.filter(c => c.s === 0).length * 1.5 + got.filter(c => c.v === 7).length * 2.5 + (got.some(isSette) ? 10 : 0);
          if (!rest.length) v += 12;
        } else {
          v -= (card.s === 0 ? 1.5 : 0) + (card.v === 7 ? 3 : 0) + (isSette(card) ? 10 : 0);
          v -= card.v * 0.05;
        }
        const sum = rest.reduce((a, c) => a + c.v, 0);
        if (rest.length && sum <= 10) v -= level === 1 ? 6 : 2;
        if (level === 0) v += Math.random() * 6;
        if (v > bv) { bv = v; best = { card, take }; }
      }
    }
    return best;
  }

  function update(dt) {
    for (const a of anims) a.t += dt * 3.5;
    anims = anims.filter(a => a.t < 1);
    if (mode === 'online') { netTick(); if (!net || !net.host) return; }
    if (wait > 0) { wait -= dt; return; }
    if (net && net.queued) { const d = net.queued; net.queued = null; onMove(d); return; }
    if (phase === 'redeal') { dealHands(); phase = 'play'; wait = 0.4; sfx.noise(0.2, 0.1, 3000); log = `${deck.length} cards left in the deck`; broadcast(); return; }
    if (phase === 'end') { endRound(); return; }
    if (phase === 'play' && turn === 1 && mode === 'cpu') { const m = aiPick(); if (m) play(1, m.card, m.take); }
  }

  // ── DISEGNO ─────────────────────────────────────
  function geo() {
    const W = PP.W, H = PP.H;
    // spazio in alto per modalità/punteggio/pulsanti DOM, mai sotto le carte
    const oppY = W <= 640 ? 162 : H <= 520 ? 92 : 126;
    const cw = clamp(Math.min(W / (W < H ? 4.3 : 6.2), (H - oppY) / 5.8), 44, 112), ch = cw * 1.62;
    const oppH = ch * 0.62;
    const handY = H - ch - 16;
    return { cw, ch, handY, oppY, oppH, tableY: Math.max(oppY + oppH + 14, (oppY + oppH + handY - 44) / 2 - ch / 2) };
  }
  function tablePositions(n, g) {
    const W = PP.W;
    const perRow = clamp(Math.floor((W - 20) / (g.cw * 0.9)), 3, 8);
    const rows = Math.ceil(n / perRow);
    const out = [];
    for (let i = 0; i < n; i++) {
      const r = Math.floor(i / perRow), inRow = Math.min(perRow, n - r * perRow), k = i - r * perRow;
      const step = Math.min(g.cw + 10, (W - 20 - g.cw) / Math.max(1, inRow - 1));
      const x0 = W / 2 - ((inRow - 1) * step + g.cw) / 2;
      out.push({ x: x0 + k * step, y: g.tableY - (rows - 1) * g.ch * 0.33 + r * g.ch * 0.66 });
    }
    return out;
  }
  function handPositions(n, g, y) {
    const step = Math.min(g.cw + 12, (PP.W - 20 - g.cw) / Math.max(1, n - 1));
    const x0 = PP.W / 2 - ((n - 1) * step + g.cw) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y }));
  }

  function draw(ctx, W, H) {
    // tavolo da osteria: bordo in legno caldo, panno verde con riga crema
    const wood = ctx.createLinearGradient(0, 0, 0, H);
    wood.addColorStop(0, '#7a4520'); wood.addColorStop(1, '#4e2a10');
    ctx.fillStyle = wood; ctx.fillRect(0, 0, W, H);
    const bg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, COL.felt0); bg.addColorStop(1, COL.felt1);
    ctx.fillStyle = bg;
    ctx.beginPath(); ctx.roundRect(12, 12, W - 24, H - 24, 18); ctx.fill();
    ctx.strokeStyle = 'rgba(255,250,240,.35)'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.roundRect(22, 22, W - 44, H - 44, 12); ctx.stroke();
    // medaglione centrale appena visibile sotto le carte del tavolo
    ctx.strokeStyle = 'rgba(232,185,35,.16)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.19, 0, 7); ctx.stroke();
    ctx.beginPath(); ctx.arc(W / 2, H / 2, Math.min(W, H) * 0.15, 0, 7); ctx.stroke();
    syncHud();
    if (!totals || !table) return;
    const g = geo();
    const ow = g.cw * 0.62;
    const oppN = hands[1].length;
    for (let i = 0; i < oppN; i++) IC.back(ctx, W / 2 - (oppN * (ow + 8) - 8) / 2 + i * (ow + 8), g.oppY, ow, g.oppH);
    const left = mode === 'online' && net && !net.host ? deckCount : deck.length;
    if (left) {
      const dx = W - ow - 26, dy = g.oppY;
      for (let k = 0; k < Math.min(4, Math.ceil(left / 8)); k++) IC.back(ctx, dx - k * 2, dy - k * 2, ow, g.oppH);
      PP.text(`${left}`, dx + ow / 2, dy + g.oppH + 12, 12, COL.count, 'center', 700);
    }
    const tp = tablePositions(table.length, g);
    const opts = choose ? choose.opts : null;
    table.forEach((c, i) => IC.face(ctx, tp[i].x, tp[i].y, g.cw, g.ch, c, opts && opts.some(o => o.includes(c)) ? 'take' : null));
    for (const a of anims) {
      const t = PP.easeOut(Math.min(1, a.t));
      const y0 = a.from === 0 ? H * 0.85 : H * 0.1;
      ctx.globalAlpha = 1 - t * 0.3;
      IC.face(ctx, PP.lerp(W / 2 - g.cw / 2, W / 2 - g.cw / 2, t), PP.lerp(y0 - g.ch / 2, g.tableY, t), g.cw, g.ch, a.card);
      ctx.globalAlpha = 1;
    }
    if (W > 700) {
      // mazzetti delle carte prese: il tuo a sinistra, quello avversario a destra
      const pileY = g.handY - g.oppH * 0.2;
      for (const [px, n] of [[26, caught[0].length], [W - ow - 26, caught[1].length]]) {
        if (!n) continue;
        for (let k = 0; k < Math.min(4, Math.ceil(n / 6)); k++) IC.back(ctx, px + k * 2, pileY - k * 2, ow, g.oppH);
        PP.text(`${n}`, px + ow / 2, pileY + g.oppH + 12, 12, COL.count, 'center', 700);
      }
    }
    const hp = handPositions(hands[0].length, g, g.handY);
    hands[0].forEach((c, i) => { const sel = choose && same(choose.card, c); IC.face(ctx, hp[i].x, hp[i].y - (sel ? 16 : 0), g.cw, g.ch, c, sel ? 'sel' : null); });
    PP.drawFx();
    const nm = names();
    const myTurn = phase === 'play' && turn === 0 && (wait <= 0 || (mode === 'online' && net && !net.host));
    const status = summary ? '' : choose ? 'Tap the table cards you want to take' : myTurn ? 'Your turn — play a card' : phase === 'play' ? `${nm[1]} is playing…` : log;
    const statusText = status || log;
    if (statusText) {
      ctx.font = '700 15px system-ui, -apple-system, sans-serif';
      const tw = Math.min(W - 48, ctx.measureText(statusText).width + 28);
      ctx.fillStyle = 'rgba(8,32,20,.45)';
      ctx.beginPath(); ctx.roundRect(W / 2 - tw / 2, g.handY - 46, tw, 30, 7); ctx.fill();
      PP.text(statusText, W / 2, g.handY - 30, 15, COL.hint, 'center', 700);
    }
    if (log && status !== log && !summary) PP.text(log, W / 2, Math.min(g.handY - 62, g.tableY + g.ch + 24 + (table.length > 8 ? g.ch * 0.33 : 0)), 13, COL.muted, 'center', 600);
  }

  // HUD nel DOM: modalità alto-sinistra, punteggio grande alto-centro,
  // ping mini basso-sinistra solo online. Niente pillole, niente chip.
  let hudCache = '';
  function syncHud() {
    const inGame = PP.state !== 'menu' && !!totals && !!table;
    hudMode.classList.toggle('hidden', !inGame);
    scoreEl.classList.toggle('hidden', !inGame);
    btnPause.classList.toggle('hidden', !inGame);
    const ping = inGame && mode === 'online' && net && net.rtt;
    pingEl.classList.toggle('hidden', !ping);
    if (ping) {
      const ms = Math.round(net.rtt);
      pingMs.textContent = ms + ' ms';
      pingEl.className = ms <= 100 ? '' : ms <= 200 ? 'warn' : 'bad';
    }
    if (!inGame) { hudCache = ''; return; }
    const nm = names();
    const key = [mode, level, target, totals[0], totals[1], caught[0].length, caught[1].length,
      scope[0], scope[1], turn, phase].join('|');
    if (key === hudCache) return;
    hudCache = key;
    hudModeName.textContent = mode === 'online' ? 'Online' : 'vs Computer';
    hudModeSub.textContent = mode === 'online' ? 'First to 11 · sweep the table'
      : LEVELS[level] + ' · first to ' + target;
    sbNameL.textContent = nm[0]; sbNameR.textContent = nm[1];
    sbScoreL.textContent = totals[0]; sbScoreR.textContent = totals[1];
    sbSubL.textContent = `cards ${caught[0].length} · scope ${scope[0]}`;
    sbSubR.textContent = `cards ${caught[1].length} · scope ${scope[1]}`;
    sbTarget.textContent = 'FIRST TO ' + target;
    sbSideL.classList.toggle('turn', phase === 'play' && turn === 0);
    sbSideR.classList.toggle('turn', phase === 'play' && turn === 1);
  }

  // ── INPUT ───────────────────────────────────────
  function canAct() {
    if (phase !== 'play' || turn !== 0) return false;
    if (mode === 'online') return !!net && !net.waiting;
    return wait <= 0;
  }
  function pointerDown(p) {
    if (!canAct()) return;
    const g = geo();
    if (choose) {
      const tp = tablePositions(table.length, g);
      for (let i = table.length - 1; i >= 0; i--) {
        if (p.x >= tp[i].x && p.x <= tp[i].x + g.cw && p.y >= tp[i].y && p.y <= tp[i].y + g.ch) {
          const pickOpts = choose.opts.filter(o => o.includes(table[i]));
          if (pickOpts.length) { pickOpts.sort((a, b) => takeScore(b) - takeScore(a)); myMove(choose.card, pickOpts[0]); return; }
        }
      }
      // tap outside the table (e.g. another hand card): cancel the
      // capture choice and fall through, or the player is stuck in
      // choose mode forever when the turn comes back.
      choose = null;
    }
    const hp = handPositions(hands[0].length, g, g.handY);
    for (let i = hands[0].length - 1; i >= 0; i--) {
      if (p.x >= hp[i].x && p.x <= hp[i].x + g.cw && p.y >= hp[i].y - 16 && p.y <= hp[i].y + g.ch) { tapCard(hands[0][i]); return; }
    }
    choose = null;
  }
  const takeScore = o => o.length + o.filter(c => c.s === 0).length + (o.some(isSette) ? 5 : 0);
  function tapCard(card) {
    if (choose && same(choose.card, card)) { choose = null; return; }
    const opts = captures(card, table);
    if (opts.length <= 1) myMove(card, opts[0] || null);
    else { choose = { card, opts }; sfx.click(); }
  }
  function myMove(card, take) {
    if (mode === 'online' && net && !net.host) {
      // l'ospite chiede la mossa all'host, che la controlla e manda il nuovo tavolo
      const msg = { card: { v: card.v, s: card.s }, take: (take || []).map(c => ({ v: c.v, s: c.s })) };
      if (!room.sendDirect({ k: 'play', d: msg }, { reliable: true })) room.send('play', msg).catch(() => {});
      net.pendingMove = { msg, at: performance.now(), snapN: net.lastN };
      choose = null; turn = 1;   // in attesa della conferma
      return;
    }
    play(0, card, take);
  }
  function keyDown(code) { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(code); if (i >= 0 && hands[0][i] && canAct()) tapCard(hands[0][i]); }

  // ── ONLINE (l'host fa da arbitro: tiene mazzo e mani, l'ospite manda solo le mosse) ──
  const pack = c => ({ v: c.v, s: c.s });
  function snapshot(last) {
    return {
      // Privacy: only the guest's own hand travels; the host hand is a count.
      n: ++net.seq, table: table.map(pack), guestHand: hands[1].map(pack),
      handCounts: hands.map(h => h.length), deck: deck.length,
      caught: caught.map(c => c.length), caughtCards: phase === 'summary' ? caught.map(c => c.map(pack)) : null,
      scope, totals, turn, phase, summary, log, target, dealer,
      last: last ? { p: last.p, card: pack(last.card), take: last.take.map(pack) } : null,
    };
  }
  function broadcast(last) {
    if (mode !== 'online' || !net || !net.host || !room) return;
    const s = snapshot(last);
    room.sendDirect({ k: 'snap', s }, { reliable: true });
    room.replaceState(s).catch(() => {});   // copia su Firebase: arriva sempre, anche senza collegamento diretto
  }
  // l'ospite riceve il tavolo; gli indici 0/1 vengono girati così "0" è sempre "io"
  function applySnapshot(s) {
    if (!net || net.host || !s || typeof s.n !== 'number' || s.n <= net.lastN) return;
    net.lastN = s.n; net.pendingMove = null;
    // RTDB drops null/empty arrays and 0s: rebuild every list/pair.
    const list = v => Array.isArray(v) ? v
      : (v && typeof v === 'object' ? Object.keys(v).sort((a, b) => a - b).map(k => v[k]) : []);
    const pair = v => { const o = [0, 0]; if (v && typeof v === 'object') { o[0] = v[0] || 0; o[1] = v[1] || 0; } return o; };
    const sw = a => [a[1], a[0]];
    table = list(s.table);
    const counts = pair(s.handCounts);
    hands = [list(s.guestHand), Array(counts[0]).fill({ v: 0, s: 0 })];
    if (s.caughtCards) {
      const cc = s.caughtCards;
      caught = [list(cc && cc[1]), list(cc && cc[0])];
    } else caught = sw(pair(s.caught)).map(n => Array(n).fill({ v: 0, s: 0 }));
    scope = sw(pair(s.scope)); totals = sw(pair(s.totals));
    if (s.last) s.last.take = list(s.last.take);
    turn = s.turn === 1 ? 0 : 1; phase = s.phase; target = s.target || 11; deckCount = s.deck || 0;
    log = (s.log || '').replace(/^(You|Rival)\b/, m => (m === 'You' ? 'Rival' : 'You'));
    if (s.last && s.last.p === 0) {
      anims.push({ card: s.last.card, from: 1, t: 0 });
      if (s.last.take.length) { if (!table.length && /SCOPA/.test(s.log || '')) celebrate(); else sfx.chord([660, 880], 0.12, 'triangle', 0.12, 0.05); }
      else sfx.tone(440, 0.06, 'triangle', 0.1);
    } else if (s.last && s.last.p === 1) {
      anims.push({ card: s.last.card, from: 0, t: 0 });
      if (/SCOPA/.test(s.log || '')) celebrate();
    }
    choose = null;
    if (phase === 'summary' && s.summary) {
      summary = { rows: list(s.summary.rows).map(r0 => { const r = list(r0); return [r[0], r[2] || 0, r[1] || 0, r[3] === 0 ? 1 : r[3] === 1 ? 0 : r[3]]; }), pts: sw(pair(s.summary.pts)), over: !!s.summary.over };
      if (!net.shownSummary) { net.shownSummary = true; showSummary(); }
    } else if (phase !== 'summary') {
      summary = null;
      if (net.shownSummary) { net.shownSummary = false; hidePanel(); }
    }
  }
  function onMove(d) {
    if (!net || !net.host || !d || !d.card) return;
    if (phase === 'play' && turn === 1 && wait > 0) { net.queued = d; return; }   // arriva durante l'animazione: dopo
    if (phase !== 'play' || turn !== 1) return broadcast();
    const card = hands[1].find(c => same(c, d.card));
    if (!card) return broadcast(); // stale/duplicate move: resync guest
    const opts = captures(card, table);
    let take = null;
    if (opts.length) {
      const want = (d.take || []);
      take = opts.find(o => o.length === want.length && want.every(w => o.some(c => same(c, w)))) || null;
      if (!take) return broadcast();   // mossa non valida: rimanda il tavolo giusto
    }
    play(1, card, take);
  }
  function startOnline(r) {
    room = r; mode = 'online';
    net = { host: r.isHost, seq: 0, lastN: 0, lastSeen: performance.now(), beatAt: 0, beatN: 0, sentAt: {}, rtt: 0, waiting: false, again: new Set(), shownSummary: false };
    anims = []; target = 11;
    r.on('state', s => { heard(); applySnapshot(s); });
    window.__scopaDebug = () => ({ phase, turn, choose: choose ? choose.card : null,
      waiting: !!(net && net.waiting), pending: !!(net && net.pendingMove),
      hand: hands[0], table, lastN: net ? net.lastN : null });
    r.on('direct-message', m => {
      if (!m) return;
      heard();
      if (m.k === 'snap') applySnapshot(m.s);
      else if (m.k === 'play') onMove(m.d);
      else if (m.k === 'beat') beat(m.d);
    });
    r.on('players-data', all => { for (const uid in all) if (uid !== r.uid && all[uid]) { heard(); beat(all[uid]); } });
    r.on('event', e => {
      if (!net) return;
      if (e.type === 'play' && !e.mine) { heard(); onMove(e.d); }
      if (e.type === 'next' && net.host && phase === 'summary' && !summary.over) { dealer = 1 - dealer; newRound(); }
      if (e.type === 'again' && net.host) { net.again.add(e.from); if (net.again.size >= 2) { net.again.clear(); start(); } }
    });
    r.on('player-left', () => leftAlone('Your rival left the match.'));
    r.on('closed', ev => { if (ev && ev.reason !== 'left') leftAlone('The match was closed.'); });
    if (r.isHost) r.markPlaying();
    PP.clearFx();
    startEl.classList.add('hidden'); hidePanel();
    PP.state = 'playing';
    if (net.host) { totals = [0, 0]; dealer = PP.randInt(0, 1); newRound(); }
    else { totals = [0, 0]; table = []; hands = [[], []]; caught = [[], []]; scope = [0, 0]; phase = 'wait'; turn = 1; log = 'Dealing…'; }
    // Host may have broadcast the first snapshot before this listener
    // attached (guest-first turn = deadlock): replay cached room state.
    if (!net.host && r.state) applySnapshot(r.state);
  }
  // battito ogni 2 s (anche a turno fermo) + misura del ping
  function beat(d) {
    if (!d || !net) return;
    if (typeof d.e === 'number') { const rec = net.sentAt[d.e % 64]; if (rec && rec.n === d.e && !rec.used) { rec.used = true; const ms = performance.now() - rec.t; net.rtt = net.rtt ? net.rtt * 0.7 + ms * 0.3 : ms; } }
    if (typeof d.n === 'number') net.peerBeat = d.n;
  }
  function netTick() {
    if (!net || !room) return;
    const now = performance.now();
    if (now - net.beatAt > HEARTBEAT) {
      net.beatAt = now; net.beatN++;
      net.sentAt[net.beatN % 64] = { n: net.beatN, t: now };
      const d = { n: net.beatN, e: net.peerBeat || 0 };
      if (!room.sendDirect({ k: 'beat', d })) room.setMine(d).catch(() => {});
    }
    if (!net.host && net.pendingMove && now - net.pendingMove.at > 2500) {
      // No snapshot came back: the move may have been lost/queued.
      // Resend it; host dedupes by card-in-hand and resyncs otherwise.
      net.pendingMove.at = now;
      if (!room.sendDirect({ k: 'play', d: net.pendingMove.msg }, { reliable: true }))
        room.send('play', net.pendingMove.msg).catch(() => {});
    }
    const silent = now - net.lastSeen;
    if (silent > GIVE_UP_AFTER) return leftAlone('Your rival lost the connection or closed the game.');
    if (silent > WAIT_AFTER && !net.waiting) {
      net.waiting = true;
      net.waitPanel = panel.classList.contains('hidden') ? null : { t: pTitle.textContent, x: pText.textContent, b: pBody.innerHTML, a: panelActions, p: pPrimary.textContent, s: pSecondary.textContent };
      showPanel('Connection', 'Waiting for your rival…\nThe match ends if they do not come back.', 'Leave match', leaveToMenu);
    }
  }
  function heard() {
    if (!net) return;
    net.lastSeen = performance.now();
    if (net.waiting) {
      net.waiting = false;
      const w = net.waitPanel;
      if (w) { showPanel(w.t, w.x, w.p, w.a.primary, w.s, w.a.secondary); pBody.innerHTML = w.b; } else hidePanel();
    }
  }
  function leaveOnline() {
    const r = room; room = null; net = null;
    if (r) r.leave().catch(() => {});
  }
  function leaveToMenu() { leaveOnline(); mode = 'cpu'; showStart(); }
  function leftAlone(msg) {
    if (!net) return;
    leaveOnline(); mode = 'cpu';
    PP.state = 'over';
    showPanel('Match over', msg, 'Main menu', showStart);
  }

  // ── SCHERMATE (interfaccia comune PewPlay) ──────
  function showPanel(title, text, primary, onPrimary, secondary, onSecondary) {
    pTitle.textContent = title;
    pText.textContent = text || '';
    pBody.innerHTML = '';
    pPrimary.textContent = primary;
    pSecondary.textContent = secondary || '';
    pSecondary.classList.toggle('hidden', !secondary);
    panelActions = { primary: onPrimary, secondary: onSecondary };
    panel.classList.remove('hidden');
  }
  function hidePanel() { panel.classList.add('hidden'); }
  function showSummary() {
    const nm = names();
    const over = summary.over;
    const youWin = totals[0] > totals[1];
    const title = over ? (youWin ? 'You win!' : `${nm[1]} wins`) : 'Round score';
    const text = over ? `Final score ${totals[0]} – ${totals[1]}` : `This round: you +${summary.pts[0]} · ${nm[1].toLowerCase()} +${summary.pts[1]}`;
    if (over) { if (youWin) sfx.win(); else sfx.lose(); }
    const onNext = () => {
      if (mode === 'online') { if (net && net.host) { dealer = 1 - dealer; newRound(); } else if (room) { room.send('next', null).catch(() => {}); pText.textContent = 'Dealing the next round…'; } }
      else { dealer = 1 - dealer; newRound(); }
    };
    const onAgain = () => {
      if (mode === 'online') { if (room) { room.send('again', null).catch(() => {}); pText.textContent = 'Waiting for your rival…'; } }
      else { hidePanel(); start(); }
    };
    if (over) showPanel(title, text, mode === 'online' ? 'Rematch' : 'Play again', onAgain, 'Main menu', () => { leaveOnline(); mode = 'cpu'; showStart(); });
    else showPanel(title, text, 'Next round', onNext, null, null);
    // tabella del punteggio della mano
    const rows = summary.rows.map(r => {
      const a = r[3] === 0 ? ' class="win"' : '', b = r[3] === 1 ? ' class="win"' : '';
      return `<tr><th>${r[0]}</th><td${a}>${r[1]}</td><td${b}>${r[2]}</td></tr>`;
    }).join('');
    pBody.innerHTML = `<table class="score"><thead><tr><th></th><td>${nm[0]}</td><td>${nm[1]}</td></tr></thead><tbody>${rows}</tbody><tfoot><tr><th>Total</th><td>${totals[0]}</td><td>${totals[1]}</td></tr></tfoot></table>`;
  }
  function showStart() {
    PP.state = 'menu';
    hidePanel();
    startEl.classList.remove('hidden');
    startEl.scrollTop = 0;
    paintSegs();
    const st = store.get('stats', { w: 0, l: 0 });
    recordEl.textContent = st.w + st.l ? `Against the computer: ${st.w} won · ${st.l} lost` : '';
  }
  function paintSegs() {
    document.querySelectorAll('[data-level]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.level) === level)));
    document.querySelectorAll('[data-target]').forEach(b => b.setAttribute('aria-pressed', String(Number(b.dataset.target) === target)));
  }
  function startCpu() {
    mode = 'cpu';
    target = store.get('target', 11);
    startEl.classList.add('hidden');
    PP.clearFx();
    PP.state = 'playing';
    start();
  }

  // il kit apre questi al posto dei suoi menu
  PP.showMain = showStart;
  PP.pause = () => {
    if (PP.state !== 'playing') return;
    if (mode === 'online') return;   // a turni: nessuna pausa online (il battito tiene viva la partita)
    if (phase === 'summary') return;
    PP.state = 'paused';
    showPanel('Paused', `${names()[0]} ${totals[0]} · ${names()[1]} ${totals[1]}`, 'Resume', PP.resume, 'Main menu', showStart);
  };
  PP.resume = () => { hidePanel(); PP.state = 'playing'; };
  PP.over = () => {};

  // ── pulsanti ────────────────────────────────────
  const press = (el, fn) => el.addEventListener('click', e => { e.stopPropagation(); PP.sfx.click(); el.blur(); fn(e); });
  document.querySelectorAll('[data-level]').forEach(b => press(b, () => { level = Number(b.dataset.level); store.set('level', level); paintSegs(); }));
  document.querySelectorAll('[data-target]').forEach(b => press(b, () => { target = Number(b.dataset.target); store.set('target', target); paintSegs(); }));
  press($('btn-cpu'), startCpu);
  press($('btn-online'), () => {
    if (!window.PewPlayLobby) return;
    PewPlayLobby.open({ game: GAME_ID, max: 2, title: 'Play online', gameTitle: 'Scopa', onReady: startOnline, onCancel: showStart });
  });
  press(pPrimary, () => panelActions.primary && panelActions.primary());
  press(pSecondary, () => panelActions.secondary && panelActions.secondary());
  for (const el of [startEl, panel]) for (const t of ['pointerdown', 'touchstart']) el.addEventListener(t, e => e.stopPropagation());
  document.addEventListener('keydown', e => {
    if (!panel.classList.contains('hidden') && (e.key === 'Enter' || e.key === ' ') && !(e.target && e.target.tagName === 'BUTTON')) { e.preventDefault(); pPrimary.click(); }
  });
  // ── fullscreen: pulsante rosso dentro il gioco, anche in menu ──
  // Safari iPhone non ha il fullscreen degli elementi: pulsante nascosto.
  // Se la richiesta viene rifiutata (iframe senza allowfullscreen) si nasconde.
  function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
  function fsSupported() {
    const el = document.documentElement;
    return !!((document.fullscreenEnabled || document.webkitFullscreenEnabled) &&
              (el.requestFullscreen || el.webkitRequestFullscreen));
  }
  function syncFs() { btnFs.setAttribute('aria-label', fsElement() ? 'Exit fullscreen' : 'Enter fullscreen'); }
  if (!fsSupported()) btnFs.classList.add('hidden');
  document.addEventListener('fullscreenchange', syncFs);
  document.addEventListener('webkitfullscreenchange', syncFs);
  press(btnFs, () => {
    try {
      let pr;
      if (fsElement()) pr = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen();
      else {
        const el = document.documentElement;
        pr = el.requestFullscreen ? el.requestFullscreen() : el.webkitRequestFullscreen();
      }
      if (pr && pr.catch) pr.catch(() => btnFs.classList.add('hidden'));
    } catch (err) { btnFs.classList.add('hidden'); }
  });
  btnFs.addEventListener('pointerdown', e => e.stopPropagation());
  // Esc esce dal fullscreen senza mettere in pausa (il kit ascolta in bubble)
  document.addEventListener('keydown', e => {
    if (e.code === 'Escape' && fsElement()) e.stopPropagation();
  }, true);
  // online: chi resta fuori dal gioco troppo a lungo esce, così l'altro non resta bloccato
  let awayTimer = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && room) awayTimer = setTimeout(() => { if (document.hidden && room) leftAlone('You were away too long and left the online match.'); }, GIVE_UP_AFTER);
    else clearTimeout(awayTimer);
  });
  window.addEventListener('pagehide', () => leaveOnline());

  function demo(n) {
    mode = 'cpu'; startEl.classList.add('hidden');
    start();
    const mk = (v, s) => ({ v, s });
    if (n === 1) { table = [mk(3, 1), mk(4, 0), mk(7, 2), mk(10, 3)]; hands[0] = [mk(7, 0), mk(2, 3), mk(9, 1)]; hands[1] = [mk(1, 0), mk(5, 0), mk(6, 1)]; turn = 0; log = 'Computer played a 3'; totals = [4, 3]; caught = [[mk(1, 1), mk(2, 2), mk(5, 3), mk(6, 0)], [mk(8, 1), mk(4, 2)]]; scope = [1, 0]; }
    if (n === 2) { table = [mk(2, 1), mk(5, 3), mk(3, 0), mk(8, 2), mk(1, 1)]; hands[0] = [mk(8, 0), mk(6, 2), mk(4, 1)]; turn = 0; choose = { card: hands[0][0], opts: captures(hands[0][0], table) }; totals = [7, 8]; }
    if (n === 3) { caught = [Array(22).fill(0).map((_, i) => mk((i % 10) + 1, i % 4)), Array(18).fill(0).map((_, i) => mk((i % 9) + 1, (i + 1) % 4))]; caught[0].push(mk(7, 0)); scope = [2, 1]; deck = []; hands = [[], []]; table = []; totals = [3, 2]; endRound(); }
    wait = 0; anims = []; PP.clearFx();
  }

  PP.run({
    id: GAME_ID,
    title: 'Scopa',
    init() { level = store.get('level', 1); target = store.get('target', 11); },
    start: startCpu, update, draw, pointerDown, keyDown, demo,
  });
})();
