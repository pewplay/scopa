// ================================================================
//  Carte italiane (40 carte) disegnate da codice.
//  card = { v: 1..10, s: 0..3 }  semi: 0 denari (coins), 1 coppe (cups),
//  2 spade (swords), 3 bastoni (clubs). 8 = fante, 9 = cavallo, 10 = re.
// ================================================================
(function () {
  'use strict';
  const SUIT_NAMES = ['Coins', 'Cups', 'Swords', 'Clubs'];
  const FIG = { 8: 'Jack', 9: 'Knight', 10: 'King' };
  const SUIT_COL = ['#c9961a', '#c0392b', '#2f6db5', '#2e8b4a'];

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

  // simbolo del seme centrato in (x, y), alto circa size
  function symbol(c, s, x, y, size) {
    c.save(); c.translate(x, y); const k = size / 100; c.scale(k, k);
    if (s === 0) { // moneta
      c.beginPath(); c.arc(0, 0, 44, 0, 7); c.fillStyle = '#e8b923'; c.fill();
      c.lineWidth = 6; c.strokeStyle = '#a8740d'; c.stroke();
      c.beginPath(); c.arc(0, 0, 28, 0, 7); c.strokeStyle = '#c48c12'; c.lineWidth = 5; c.stroke();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; c.beginPath(); c.arc(Math.cos(a) * 36, Math.sin(a) * 36, 3.5, 0, 7); c.fillStyle = '#a8740d'; c.fill(); }
      c.beginPath(); c.arc(0, 0, 11, 0, 7); c.fillStyle = '#c0392b'; c.fill();
    } else if (s === 1) { // coppa
      c.fillStyle = '#c0392b';
      c.beginPath(); c.moveTo(-34, -40); c.lineTo(34, -40); c.quadraticCurveTo(34, 2, 0, 8); c.quadraticCurveTo(-34, 2, -34, -40); c.fill();
      c.fillStyle = '#e8b923'; c.fillRect(-36, -46, 72, 9);
      c.fillStyle = '#a8740d'; c.fillRect(-6, 6, 12, 22);
      c.fillStyle = '#e8b923'; c.beginPath(); c.ellipse(0, 36, 26, 9, 0, 0, 7); c.fill();
      c.fillStyle = 'rgba(255,255,255,.35)'; c.beginPath(); c.ellipse(-14, -24, 6, 12, -0.3, 0, 7); c.fill();
    } else if (s === 2) { // spada
      c.rotate(-0.55);
      c.fillStyle = '#cfd8e3'; c.beginPath(); c.moveTo(-7, -30); c.lineTo(7, -30); c.lineTo(5, 44); c.lineTo(0, 54); c.lineTo(-5, 44); c.closePath(); c.fill();
      c.strokeStyle = '#7d8a99'; c.lineWidth = 2; c.beginPath(); c.moveTo(0, -28); c.lineTo(0, 46); c.stroke();
      c.fillStyle = '#2f6db5'; c.fillRect(-26, -38, 52, 10);
      c.fillStyle = '#8a5a2b'; c.fillRect(-5, -60, 10, 22);
      c.fillStyle = '#e8b923'; c.beginPath(); c.arc(0, -63, 7, 0, 7); c.fill();
    } else { // bastone
      c.rotate(0.5);
      c.fillStyle = '#7a4a1f'; c.beginPath(); c.moveTo(-9, -54); c.quadraticCurveTo(0, -60, 9, -54); c.lineTo(13, 54); c.quadraticCurveTo(0, 60, -13, 54); c.closePath(); c.fill();
      c.fillStyle = '#2e8b4a';
      for (const [dx, dy] of [[-12, -30], [13, -8], [-14, 16], [12, 36]]) { c.beginPath(); c.ellipse(dx, dy, 9, 5, dx > 0 ? 0.6 : -0.6, 0, 7); c.fill(); }
    }
    c.restore();
  }

  const LAYOUT = {
    1: [[0.5, 0.5, 1.6]], 2: [[0.5, 0.3], [0.5, 0.7]], 3: [[0.5, 0.22], [0.5, 0.5], [0.5, 0.78]],
    4: [[0.3, 0.3], [0.7, 0.3], [0.3, 0.7], [0.7, 0.7]], 5: [[0.3, 0.27], [0.7, 0.27], [0.5, 0.5], [0.3, 0.73], [0.7, 0.73]],
    6: [[0.3, 0.24], [0.7, 0.24], [0.3, 0.5], [0.7, 0.5], [0.3, 0.76], [0.7, 0.76]],
    7: [[0.3, 0.22], [0.7, 0.22], [0.5, 0.37], [0.3, 0.52], [0.7, 0.52], [0.3, 0.78], [0.7, 0.78]],
  };

  function face(c, x, y, w, h, card, hl) {
    const r = w * 0.09;
    c.save();
    c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = w * 0.08; c.shadowOffsetY = w * 0.03;
    rr(c, x, y, w, h, r); c.fillStyle = '#fffaf0'; c.fill();
    c.restore();
    rr(c, x + w * 0.05, y + w * 0.05, w * 0.9, h - w * 0.1, r * 0.7);
    c.strokeStyle = SUIT_COL[card.s]; c.globalAlpha = 0.35; c.lineWidth = 1.5; c.stroke(); c.globalAlpha = 1;
    // numero nell'angolo
    c.fillStyle = SUIT_COL[card.s];
    c.font = `900 ${Math.max(10, w * 0.24)}px system-ui, -apple-system, sans-serif`;
    c.textAlign = 'left'; c.textBaseline = 'top';
    c.fillText(String(card.v), x + w * 0.1, y + w * 0.08);
    const small = h < 80;
    if (card.v <= 7) {
      if (small) symbol(c, card.s, x + w * 0.55, y + h * 0.6, w * 0.5);
      else for (const [px, py, sc] of LAYOUT[card.v]) symbol(c, card.s, x + px * w, y + h * (0.12 + py * 0.82), w * (sc ? 0.42 : card.v > 4 ? 0.24 : 0.28));
    } else {
      const fx = x + w * 0.16, fy = y + h * 0.2, fw = w * 0.68, fh = h * (small ? 0.7 : 0.62);
      const g = c.createLinearGradient(fx, fy, fx, fy + fh);
      g.addColorStop(0, '#fff3d6'); g.addColorStop(1, '#f3dca6');
      rr(c, fx, fy, fw, fh, w * 0.06); c.fillStyle = g; c.fill();
      c.strokeStyle = SUIT_COL[card.s]; c.lineWidth = Math.max(1, w * 0.02); c.stroke();
      // figura stilizzata: testa e corpo, con un dettaglio per ruolo
      const cx = fx + fw / 2, top = fy + fh * 0.2;
      c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(cx, top, fw * 0.13, 0, 7); c.fill();
      c.fillStyle = SUIT_COL[card.s];
      c.beginPath(); c.moveTo(cx - fw * 0.28, fy + fh * 0.62); c.quadraticCurveTo(cx, top + fw * 0.05, cx + fw * 0.28, fy + fh * 0.62); c.closePath(); c.fill();
      if (card.v === 10) { c.fillStyle = '#e8b923'; c.beginPath(); const cw = fw * 0.3, cy = top - fw * 0.13; c.moveTo(cx - cw / 2, cy); c.lineTo(cx - cw / 2, cy - fw * 0.12); c.lineTo(cx - cw / 6, cy - fw * 0.05); c.lineTo(cx, cy - fw * 0.15); c.lineTo(cx + cw / 6, cy - fw * 0.05); c.lineTo(cx + cw / 2, cy - fw * 0.12); c.lineTo(cx + cw / 2, cy); c.fill(); }
      if (card.v === 9) { c.fillStyle = '#8a5a2b'; c.beginPath(); c.ellipse(cx, fy + fh * 0.62, fw * 0.34, fh * 0.05, 0, 0, 7); c.fill(); }
      if (card.v === 8) { c.fillStyle = '#5b3a1a'; c.beginPath(); c.ellipse(cx, top - fw * 0.1, fw * 0.16, fw * 0.06, 0, 0, 7); c.fill(); }
      symbol(c, card.s, cx, fy + fh * 0.8, fw * 0.3);
      if (!small) { c.fillStyle = SUIT_COL[card.s]; c.font = `800 ${Math.max(8, w * 0.12)}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(FIG[card.v], x + w / 2, y + h * 0.9); }
    }
    if (hl) {
      rr(c, x - 1, y - 1, w + 2, h + 2, r);
      c.lineWidth = Math.max(2.5, w * 0.05);
      c.strokeStyle = hl === 'sel' ? '#ffb400' : hl === 'take' ? '#2fd47a' : '#5ab8ff';
      c.stroke();
    }
  }

  function back(c, x, y, w, h) {
    const r = w * 0.09;
    c.save(); c.shadowColor = 'rgba(0,0,0,.3)'; c.shadowBlur = w * 0.08; c.shadowOffsetY = w * 0.03;
    rr(c, x, y, w, h, r); c.fillStyle = '#fffaf0'; c.fill(); c.restore();
    const m = w * 0.06;
    const g = c.createLinearGradient(x, y, x, y + h); g.addColorStop(0, '#2b5aa8'); g.addColorStop(1, '#173a75');
    rr(c, x + m, y + m, w - 2 * m, h - 2 * m, r * 0.7); c.fillStyle = g; c.fill();
    c.save(); rr(c, x + m, y + m, w - 2 * m, h - 2 * m, r * 0.7); c.clip();
    c.strokeStyle = 'rgba(232,185,35,.45)'; c.lineWidth = Math.max(1, w * 0.02);
    for (let k = 0; k < 6; k++) { c.beginPath(); c.arc(x + w / 2, y + h / 2, (k + 1) * w * 0.09, 0, 7); c.stroke(); }
    c.restore();
  }

  function deck() { const d = []; for (let s = 0; s < 4; s++) for (let v = 1; v <= 10; v++) d.push({ v, s }); return d; }

  window.ItCards = { face, back, symbol, deck, SUIT_NAMES, FIG, SUIT_COL };
})();
