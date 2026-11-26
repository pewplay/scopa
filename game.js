// ================================================================
//  SCOPA — PewPlay
//  @bg #123d2c
//  @accent #e8b923
//  @files itcards.js
//  Due giocatori (tu contro il computer), mazzo da 40 carte.
//  Presa obbligatoria della carta uguale, prese per somma, scope,
//  punteggio: carte, denari, settebello, primiera. Si gioca a 11.
// ================================================================
(function () {
  'use strict';
  const { clamp, sfx, store } = PP;
  const IC = window.ItCards;

  const GAME_ID = 'scopa';
  const LEVELS = ['Easy', 'Normal'];
  const PRIM = { 7: 21, 6: 18, 1: 16, 5: 15, 4: 14, 3: 13, 2: 12, 8: 10, 9: 10, 10: 10 };

  let level = 1, target = 11;
  let deck, table, hands, caught, scope, totals, lastTaker, turn, dealer, phase, choose, anims, wait, summary, aiNext, log;
  let btns = [];
  let roundId = 0;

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

  function newRound() {
    roundId++;
    deck = PP.shuffle(IC.deck());
    hands = [[], []]; caught = [[], []]; scope = [0, 0]; lastTaker = -1;
    do { if (table) deck.push(...table); PP.shuffle(deck); table = deck.splice(0, 4); } while (table.filter(c => c.v === 10).length >= 3);
    dealHands();
    turn = 1 - dealer; // gioca prima chi non ha distribuito
    phase = 'play'; choose = null; summary = null; wait = 0.5;
    sfx.noise(0.3, 0.12, 3000);
  }
  function dealHands() { for (let i = 0; i < 3; i++) for (const p of [1 - dealer, dealer]) hands[p].push(deck.pop()); }

  function start() {
    totals = [0, 0]; dealer = PP.randInt(0, 1); anims = []; log = ''; table = null;
    newRound();
  }

  function play(p, card, take) {
    hands[p].splice(hands[p].indexOf(card), 1);
    const fromY = p === 0 ? PP.H * 0.85 : PP.H * 0.1;
    anims.push({ card, x0: PP.W / 2, y0: fromY, t: 0 });
    if (take && take.length) {
      table = table.filter(t => !take.includes(t));
      caught[p].push(card, ...take);
      lastTaker = p;
      const isScopa = table.length === 0 && !(deck.length === 0 && !hands[0].length && !hands[1].length);
      if (isScopa) { scope[p]++; log = `${p === 0 ? 'You' : 'Computer'}: SCOPA!`; PP.burst(PP.W / 2, PP.H / 2, ['#e8b923', '#fff', '#c0392b'], 40, 360, 5, 1.1, 200); sfx.chord([523, 784, 1047, 1319], 0.3, 'triangle', 0.15, 0.06); PP.shake = 6; }
      else { log = `${p === 0 ? 'You' : 'Computer'} took ${take.length + 1} cards`; sfx.chord([660, 880], 0.12, 'triangle', 0.12, 0.05); }
      for (const t of take) PP.burst(PP.W / 2, PP.H * 0.47, [IC.SUIT_COL[t.s], '#fff'], 6, 150, 3, 0.5, 0);
    } else {
      table.push(card);
      log = `${p === 0 ? 'You' : 'Computer'} played a ${card.v}`;
      sfx.tone(440, 0.06, 'triangle', 0.1);
    }
    turn = 1 - p; choose = null;
    if (!hands[0].length && !hands[1].length) {
      if (deck.length) { wait = 0.8; phase = 'redeal'; }
      else { wait = 1; phase = 'end'; }
    } else wait = p === 0 ? 0.8 : 0.3;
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
    summary = { rows, pts };
    phase = 'summary';
    const over = (totals[0] >= target || totals[1] >= target) && totals[0] !== totals[1];
    if (over) {
      const youWin = totals[0] > totals[1];
      const st = store.get('stats', { w: 0, l: 0 });
      if (youWin) st.w++; else st.l++;
      store.set('stats', st);
      const id = roundId;
      setTimeout(() => {
        if (PP.state !== 'playing' || id !== roundId) return;
        if (youWin) sfx.win(); else sfx.lose();
        PP.game.overDelay = 0;
        PP.over(youWin ? 'You win!' : 'Computer wins', `Final score ${totals[0]} – ${totals[1]}\nGames won: ${st.w} · lost: ${st.l}`);
      }, 2200);
    }
  }

  // ── IA ──────────────────────────────────────────
  function aiPick() {
    const hand = hands[1];
    let best = null, bv = -Infinity;
    for (const card of hand) {
      const opts = captures(card, table);
      const choices = opts.length ? opts : [null];
      for (const take of choices) {
        let v = 0;
        const rest = take ? table.filter(t => !take.includes(t)) : table.concat([card]);
        if (take) {
          const got = take.concat([card]);
          v += got.length * 1.2 + got.filter(c => c.s === 0).length * 1.5 + got.filter(c => c.v === 7).length * 2.5 + (got.some(isSette) ? 10 : 0);
          if (!rest.length) v += 12; // scopa
        } else {
          v -= (card.s === 0 ? 1.5 : 0) + (card.v === 7 ? 3 : 0) + (isSette(card) ? 10 : 0);
          v -= card.v * 0.05;
        }
        // rischio di regalare una scopa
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
    if (wait > 0) { wait -= dt; return; }
    if (phase === 'redeal') { dealHands(); phase = 'play'; wait = 0.4; sfx.noise(0.2, 0.1, 3000); log = `${deck.length} cards left in the deck`; return; }
    if (phase === 'end') { endRound(); return; }
    if (phase === 'play' && turn === 1) { const m = aiPick(); if (m) play(1, m.card, m.take); }
  }

  // ── DISEGNO ─────────────────────────────────────
  function geo() {
    const W = PP.W, H = PP.H;
    const cw = clamp(Math.min(W / 6.2, H / 6.2), 50, 118), ch = cw * 1.62;
    const oppH = ch * 0.62;
    return { cw, ch, handY: H - ch - 14, oppY: 62, oppH, tableY: Math.max(62 + oppH + 20, (62 + oppH + H - ch - 40) / 2 - ch / 2) };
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
      const y = g.tableY - (rows - 1) * g.ch * 0.33 + r * g.ch * 0.66;
      out.push({ x: x0 + k * step, y });
    }
    return out;
  }
  function handPositions(n, g, y) {
    const step = Math.min(g.cw + 12, (PP.W - 20 - g.cw) / Math.max(1, n - 1));
    const x0 = PP.W / 2 - ((n - 1) * step + g.cw) / 2;
    return Array.from({ length: n }, (_, i) => ({ x: x0 + i * step, y }));
  }

  function draw(ctx, W, H) {
    const bg = ctx.createRadialGradient(W / 2, H / 2, 20, W / 2, H / 2, Math.max(W, H) * 0.75);
    bg.addColorStop(0, '#1f6b4c'); bg.addColorStop(1, '#0a2a1d');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, W, H);
    if (!totals) return;
    const g = geo();
    // computer
    const ow = g.cw * 0.62;
    hands[1].forEach((_, i) => IC.back(ctx, PP.W / 2 - (hands[1].length * (ow + 8) - 8) / 2 + i * (ow + 8), g.oppY, ow, g.oppH));
    // mazzo, in alto a destra sotto i pulsanti
    if (deck.length) { const dx = PP.W - ow - 14, dy = g.oppY; for (let k = 0; k < Math.min(4, Math.ceil(deck.length / 8)); k++) IC.back(ctx, dx - k * 2, dy - k * 2, ow, g.oppH); PP.text(`${deck.length}`, dx + ow / 2, dy + g.oppH + 12, 12, 'rgba(255,255,255,.7)', 'center', 700); }
    // tavolo
    const tp = tablePositions(table.length, g);
    const opts = choose ? choose.opts : null;
    table.forEach((c, i) => {
      const hl = opts && opts.some(o => o.includes(c)) ? 'take' : null;
      IC.face(ctx, tp[i].x, tp[i].y, g.cw, g.ch, c, hl);
    });
    for (const a of anims) { const t = PP.easeOut(Math.min(1, a.t)); ctx.globalAlpha = 1 - t * 0.3; IC.face(ctx, PP.lerp(a.x0 - g.cw / 2, W / 2 - g.cw / 2, t), PP.lerp(a.y0 - g.ch / 2, g.tableY, t), g.cw, g.ch, a.card); ctx.globalAlpha = 1; }
    // mano del giocatore
    const hp = handPositions(hands[0].length, g, g.handY);
    const myTurn = phase === 'play' && turn === 0 && wait <= 0;
    hands[0].forEach((c, i) => { const sel = choose && choose.card === c; IC.face(ctx, hp[i].x, hp[i].y - (sel ? 16 : 0), g.cw, g.ch, c, sel ? 'sel' : null); });
    PP.drawFx();
    // punteggio
    PP.text(`You ${totals[0]} · CPU ${totals[1]}`, 14, 24, 16, '#fff', 'left', 800);
    PP.text(`to ${target} · cards ${caught[0].length}/${caught[1].length} · scope ${scope[0]}/${scope[1]}`, 14, 44, 11, 'rgba(255,255,255,.65)', 'left', 600);
    const status = summary ? '' : choose ? 'Tap the table cards you want to take' : myTurn ? 'Your turn — play a card' : phase === 'play' ? 'Computer is playing…' : log;
    PP.text(status || log, W / 2, g.handY - 30, 14, '#ffe9a8', 'center', 700);
    if (log && status !== log && !summary) PP.text(log, W / 2, Math.min(g.handY - 52, g.tableY + g.ch + 22 + (table.length > 8 ? g.ch * 0.33 : 0)), 13, 'rgba(255,255,255,.75)', 'center', 600);

    btns = [];
    if (summary) drawSummary(ctx, W, H);
  }

  function drawSummary(ctx, W, H) {
    const w = Math.min(380, W - 24), h = 350, x = W / 2 - w / 2, y = H / 2 - h / 2;
    ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
    PP.rr(x, y, w, h, 20); ctx.fillStyle = '#fffaf0'; ctx.fill();
    PP.text('Round score', W / 2, y + 30, 20, '#1d3a2c', 'center', 900);
    PP.text('You', x + w * 0.62, y + 62, 13, '#666', 'center', 800); PP.text('CPU', x + w * 0.85, y + 62, 13, '#666', 'center', 800);
    summary.rows.forEach((r, i) => {
      const ry = y + 92 + i * 30;
      PP.text(r[0], x + 20, ry, 15, '#1d3a2c', 'left', 700);
      PP.text(r[1], x + w * 0.62, ry, 15, r[3] === 0 ? '#1f9a5a' : '#333', 'center', r[3] === 0 ? 900 : 600);
      PP.text(r[2], x + w * 0.85, ry, 15, r[3] === 1 ? '#c0392b' : '#333', 'center', r[3] === 1 ? 900 : 600);
    });
    PP.text(`This round: you +${summary.pts[0]} · CPU +${summary.pts[1]}`, W / 2, y + h - 84, 15, '#1d3a2c', 'center', 800);
    const over = (totals[0] >= target || totals[1] >= target) && totals[0] !== totals[1];
    if (!over) {
      const b = { n: 'next', x: W / 2 - 80, y: y + h - 54, w: 160, h: 44 };
      btns.push(b);
      PP.rr(b.x, b.y, b.w, b.h, 12); ctx.fillStyle = '#e8b923'; ctx.fill();
      PP.text('Next round', W / 2, b.y + 23, 16, '#1d3a2c', 'center', 800);
    } else PP.text(`Total ${totals[0]} – ${totals[1]}`, W / 2, y + h - 32, 16, '#1d3a2c', 'center', 900);
  }

  // ── INPUT ───────────────────────────────────────
  function pointerDown(p) {
    for (const b of btns) if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) { dealer = 1 - dealer; newRound(); return; }
    if (phase !== 'play' || turn !== 0 || wait > 0) return;
    const g = geo();
    if (choose) {
      const tp = tablePositions(table.length, g);
      for (let i = table.length - 1; i >= 0; i--) {
        if (p.x >= tp[i].x && p.x <= tp[i].x + g.cw && p.y >= tp[i].y && p.y <= tp[i].y + g.ch) {
          const pickOpts = choose.opts.filter(o => o.includes(table[i]));
          if (pickOpts.length) { pickOpts.sort((a, b) => score(b) - score(a)); play(0, choose.card, pickOpts[0]); }
          return;
        }
      }
    }
    const hp = handPositions(hands[0].length, g, g.handY);
    for (let i = hands[0].length - 1; i >= 0; i--) {
      if (p.x >= hp[i].x && p.x <= hp[i].x + g.cw && p.y >= hp[i].y - 16 && p.y <= hp[i].y + g.ch) { tapCard(hands[0][i]); return; }
    }
    choose = null;
  }
  const score = o => o.length + o.filter(c => c.s === 0).length + (o.some(isSette) ? 5 : 0);
  function tapCard(card) {
    if (choose && choose.card === card) { choose = null; return; }
    const opts = captures(card, table);
    if (opts.length <= 1) play(0, card, opts[0] || null);
    else { choose = { card, opts }; sfx.click(); }
  }
  function keyDown(code) { const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(code); if (i >= 0 && hands[0][i] && phase === 'play' && turn === 0 && wait <= 0) tapCard(hands[0][i]); }

  function demo(n) {
    start();
    const mk = (v, s) => ({ v, s });
    if (n === 1) { table = [mk(3, 1), mk(4, 0), mk(7, 2), mk(10, 3)]; hands[0] = [mk(7, 0), mk(2, 3), mk(9, 1)]; hands[1] = [mk(1, 0), mk(5, 0), mk(6, 1)]; turn = 0; log = 'Computer played a 3'; totals = [4, 3]; caught = [[mk(1, 1), mk(2, 2), mk(5, 3), mk(6, 0)], [mk(8, 1), mk(4, 2)]]; scope = [1, 0]; }
    if (n === 2) { table = [mk(2, 1), mk(5, 3), mk(3, 0), mk(8, 2), mk(1, 1)]; hands[0] = [mk(8, 0), mk(6, 2), mk(4, 1)]; turn = 0; choose = { card: hands[0][0], opts: captures(hands[0][0], table) }; totals = [7, 8]; }
    if (n === 3) { caught = [Array(22).fill(0).map((_, i) => mk((i % 10) + 1, i % 4)), Array(18).fill(0).map((_, i) => mk((i % 9) + 1, (i + 1) % 4))]; caught[0].push(mk(7, 0)); scope = [2, 1]; deck = []; hands = [[], []]; table = []; totals = [3, 2]; endRound(); }
    wait = 0; anims = []; PP.clearFx();
  }

  function icon(c, S) {
    const g = c.createRadialGradient(S / 2, S / 2, 10, S / 2, S / 2, S * 0.7);
    g.addColorStop(0, '#2a8a60'); g.addColorStop(1, '#0a2a1d');
    c.fillStyle = g; c.fillRect(0, 0, S, S);
    const w = S * 0.28, h = w * 1.62;
    c.save(); c.translate(S * 0.4, S * 0.52); c.rotate(-0.2); IC.face(c, -w / 2, -h / 2, w, h, { v: 7, s: 0 }); c.restore();
    c.save(); c.translate(S * 0.6, S * 0.5); c.rotate(0.18); IC.face(c, -w / 2, -h / 2, w, h, { v: 1, s: 0 }); c.restore();
  }

  PP.run({
    id: GAME_ID,
    title: 'Scopa',
    intro: 'The classic Italian card game. Capture table cards that match your card or add up to its value.\nClear the table for a scopa! First to 11 points wins.',
    choices: () => [
      { label: 'Opponent', options: LEVELS, value: level, onChange: i => { level = i; store.set('level', i); } },
      { label: 'Play to', options: ['11', '21'], value: target === 21 ? 1 : 0, onChange: i => { target = i ? 21 : 11; store.set('target', target); } },
    ],
    bestText: () => { const s = store.get('stats', { w: 0, l: 0 }); return s.w + s.l ? `Games won: ${s.w} · lost: ${s.l}` : ''; },
    pauseText: () => `You ${totals[0]} · Computer ${totals[1]}`,
    init() { level = store.get('level', 1); target = store.get('target', 11); },
    start, update, draw, pointerDown, keyDown, demo, icon,
  });
})();
