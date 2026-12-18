/* =========================================================
   chart.js — graphique en courbes dessiné sur un <canvas>
   =========================================================
   Sans bibliothèque externe :
   - courbes de 0 à 100 % et ligne du seuil d'alerte ;
   - un point rouge sur chaque mesure qui dépasse le seuil ;
   - au survol : une ligne verticale et une infobulle avec les
     valeurs exactes de chaque courbe à cet instant.
   ========================================================= */

window.SO = window.SO || {};

/**
 * @param {HTMLCanvasElement} canvas
 * @param {Array} points  [{ at: '...', cpu: 40, ram: 60, disk: 55 }, ...]
 * @param {Array} series  [{ key: 'cpu', label: 'Processeur', color: '#16213e' }, ...]
 * @param {number} threshold seuil d'alerte (90 par défaut)
 * @param {object} options { label: fonction qui formate les dates de l'axe }
 * @returns {number} nombre de mesures au-dessus du seuil
 */
SO.lineChart = function (canvas, points, series, threshold = 90, { label } = {}) {
  const ratio = window.devicePixelRatio || 1;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  canvas.width = width * ratio;
  canvas.height = height * ratio;
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const pad = { left: 40, right: 12, top: 12, bottom: 26 };
  const w = width - pad.left - pad.right;
  const h = height - pad.top - pad.bottom;
  const x = (i) => pad.left + (i / (points.length - 1)) * w;
  const y = (v) => pad.top + h - (v / 100) * h;

  // Grille et graduations
  ctx.font = '11px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.strokeStyle = '#e1e6ec';
  ctx.fillStyle = '#8a98a9';
  ctx.lineWidth = 1;
  [0, 25, 50, 75, 100].forEach((v) => {
    ctx.beginPath();
    ctx.moveTo(pad.left, y(v));
    ctx.lineTo(pad.left + w, y(v));
    ctx.stroke();
    ctx.fillText(`${v} %`, 4, y(v) + 4);
  });

  // Seuil d'alerte
  ctx.setLineDash([5, 4]);
  ctx.strokeStyle = '#f04b5b';
  ctx.beginPath();
  ctx.moveTo(pad.left, y(threshold));
  ctx.lineTo(pad.left + w, y(threshold));
  ctx.stroke();
  ctx.setLineDash([]);

  // Étiquettes de l'axe horizontal (sans chevauchement ni doublon)
  ctx.fillStyle = '#8a98a9';
  const step = Math.ceil(points.length / 6);
  let lastX = -Infinity;
  let lastText = '';
  points.forEach((p, i) => {
    const isLast = i === points.length - 1;
    if (i % step !== 0 && !isLast) return;
    const text = label ? label(p.at) : new Date(p.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const tw = ctx.measureText(text).width;
    const px = Math.min(Math.max(x(i) - tw / 2, pad.left - 10), width - tw - 2);
    if (px - lastX < 12 || text === lastText) return;
    ctx.fillText(text, px, height - 8);
    lastX = px + tw;
    lastText = text;
  });

  // Courbes
  series.forEach((s) => {
    ctx.strokeStyle = s.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(x(i), y(p[s.key])) : ctx.lineTo(x(i), y(p[s.key]))));
    ctx.stroke();
  });

  // Dépassements du seuil : bande rouge pâle sur les mesures concernées, puis point rouge.
  // Même règle que partout ailleurs : SO.isOver (strictement au-dessus du seuil de la ressource).
  const over = {};
  series.forEach((s) => { over[s.key] = 0; });
  const half = points.length > 1 ? w / (points.length - 1) / 2 : 4;
  ctx.fillStyle = 'rgba(240, 75, 91, 0.08)';
  points.forEach((p, i) => {
    if (series.some((s) => SO.isOver(p[s.key], s.key))) ctx.fillRect(x(i) - half, pad.top, half * 2, h);
  });
  ctx.fillStyle = '#f04b5b';
  series.forEach((s) => points.forEach((p, i) => {
    if (SO.isOver(p[s.key], s.key)) {
      over[s.key] += 1;
      ctx.beginPath();
      ctx.arc(x(i), y(p[s.key]), 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }));
  const exceeded = Object.values(over).reduce((a, b) => a + b, 0);
  canvas._over = over;

  // Survol (souris) et flèches du clavier : ligne verticale + infobulle
  canvas._chart = { points, series, x, pad, w, height };
  if (!canvas._hoverReady) {
    canvas._hoverReady = true;
    const host = canvas.parentElement;
    host.style.position = 'relative';
    const cursor = SO.el('div', { class: 'chart-cursor hidden' });
    const tip = SO.el('div', { class: 'chart-tip hidden', role: 'status', 'aria-live': 'polite' });
    host.append(cursor, tip);
    canvas.setAttribute('tabindex', '0');
    let index = -1;

    const hide = () => { cursor.classList.add('hidden'); tip.classList.add('hidden'); };
    const showAt = (i) => {
      const c = canvas._chart;
      index = Math.max(0, Math.min(c.points.length - 1, i));
      const p = c.points[index];
      const px = c.x(index) + canvas.offsetLeft;
      cursor.style.left = `${px}px`;
      cursor.style.top = `${canvas.offsetTop + c.pad.top}px`;
      cursor.style.height = `${c.height - c.pad.top - c.pad.bottom}px`;
      const d = new Date(p.at);
      const overs = c.series.filter((s) => SO.isOver(p[s.key], s.key));
      SO.render(tip,
        SO.el('div', { class: 'chart-tip-time' },
          d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }), ' à ',
          d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })),
        c.series.map((s) => SO.el('div', { class: 'chart-tip-row' },
          SO.el('b', { style: { background: s.color } }),
          s.label,
          SO.levelChip(p[s.key], s.key, { compact: true }))),
        overs.length
          ? SO.el('div', { class: 'chart-tip-alert' }, `Seuil dépassé : ${overs.map((s) => `${s.label.toLowerCase()} (seuil ${SO.THRESHOLDS[s.key]} %)`).join(', ')}`)
          : null);
      cursor.classList.remove('hidden');
      tip.classList.remove('hidden');
      const tipW = tip.offsetWidth;
      const left = px + 14 + tipW > host.clientWidth ? px - tipW - 14 : px + 14;
      tip.style.left = `${Math.max(0, left)}px`;
      tip.style.top = `${canvas.offsetTop + 10}px`;
    };
    canvas._showAt = showAt;

    canvas.addEventListener('mousemove', (ev) => {
      const c = canvas._chart;
      const rect = canvas.getBoundingClientRect();
      const mx = ev.clientX - rect.left;
      if (mx < c.pad.left - 6 || mx > c.pad.left + c.w + 6) { hide(); return; }
      showAt(Math.round(((mx - c.pad.left) / c.w) * (c.points.length - 1)));
    });
    canvas.addEventListener('mouseleave', () => { if (document.activeElement !== canvas) hide(); });
    canvas.addEventListener('focus', () => showAt(index < 0 ? canvas._chart.points.length - 1 : index));
    canvas.addEventListener('blur', hide);
    canvas.addEventListener('keydown', (ev) => {
      const last = canvas._chart.points.length - 1;
      const moves = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: last };
      if (ev.key in moves) { ev.preventDefault(); showAt(moves[ev.key]); }
      else if (ev.key === 'Escape') { hide(); }
    });
  }

  return exceeded;
};
