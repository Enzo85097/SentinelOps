/* Fiche d'une machine : machine.html?id=... */
(function () {
  if (!SO.initLayout('machines')) return;
  const el = SO.el;
  const id = SO.param('id');
  const isAdmin = SO.session.user().role === 'admin';

  const SERIES = [
    { key: 'cpu', label: 'Processeur', color: '#16213e' },
    { key: 'ram', label: 'Mémoire', color: '#3b82f6' },
    { key: 'disk', label: 'Disque', color: '#a3afbd' },
  ];
  const RANGES = {
    '6h': { label: '6 dernières heures', step: 10 },
    '24h': { label: '24 dernières heures', step: 30 },
    '7d': { label: '7 derniers jours', step: 180 },
  };
  const KEYS = ['cpu', 'ram', 'disk'];
  const pair = (k, v) => [el('dt', null, k), el('dd', null, v)];
  const hhmm = (iso) => SO.clock(iso);
  const dayTime = (iso) => `${new Date(iso).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })} à ${SO.clock(iso)}`;

  let machine, metrics, alerts, events, rules = [];
  let range = '24h';
  const cache = {}; // mesures par période, chargées une seule fois

  function fail(message) {
    const box = document.getElementById('error');
    box.textContent = message;
    box.classList.remove('hidden');
    document.getElementById('name').textContent = 'Machine introuvable';
  }

  /** Mesures réellement reçues (une machine hors ligne n'envoie plus rien). */
  const received = (points) => points.filter((p) => machine.online || new Date(p.at) <= new Date(machine.lastSeen));

  /* ---------- En-tête et identité ---------- */
  function drawHeader() {
    document.title = `${machine.name} — SentinelOps`;
    document.getElementById('crumb').textContent = machine.name;
    SO.render(document.getElementById('name'), machine.name, ' ', SO.agentBadge(machine));
    document.getElementById('sub').textContent =
      `${machine.osVersion}, adresse ${machine.ip}${machine.location ? `, ${machine.location}` : ''}. Dernier signal ${SO.timeAgo(machine.lastSeen)}.`;
  }

  function drawIdentity() {
    const state = SO.agentState(machine);
    const st = SO.AGENT_LABEL[state];
    SO.render(document.getElementById('conn-badge'), SO.agentBadge(machine));
    const item = (k, v, wide) => el('div', { class: `id-item${wide ? ' wide' : ''}` }, el('span', { class: 'id-k' }, k), el('span', { class: 'id-v' }, v));
    SO.render(document.getElementById('identity'),
      el('div', { class: `id-conn ${state}` },
        el('span', { class: 'id-conn-dot', 'aria-hidden': 'true' }),
        el('div', null,
          el('strong', null, st.label),
          el('span', null, `Dernière communication le ${SO.fullStamp(machine.lastSeen)}, ${SO.timeAgo(machine.lastSeen)}`),
          el('span', { class: 'faint' }, st.help))),
      el('div', { class: 'id-grid' },
        item('Nom de la machine', machine.name),
        item('Adresse IP', el('span', { class: 'code' }, machine.ip)),
        item('Système d\'exploitation', `${machine.osVersion} (${machine.os})`),
        item('Version de l\'agent', `SentinelOps ${machine.agentVersion}`),
        item('Collecte des mesures', machine.interval < 60 ? `Toutes les ${machine.interval} s` : machine.interval === 60 ? 'Toutes les minutes' : 'Toutes les 2 minutes'),
        item('Emplacement', machine.location || el('span', { class: 'faint' }, 'Non renseigné'))));
  }

  /* ---------- Utilisation : valeur actuelle, puis moyennes et pics sur 24 h ---------- */
  function drawUsage() {
    const known = machine.online;
    SO.render(document.getElementById('usage'), KEYS.map((k) =>
      el('div', { class: 'usage-row' },
        el('span', { class: 'usage-label' }, SO.RESOURCES[k]),
        SO.meter(machine[k], { label: `${SO.RESOURCES[k]}, valeur actuelle`, key: k, known, last: !known && k === 'disk' ? machine.disk : null, since: machine.lastSeen }))),
      !known ? null : el('div', { class: 'usage-scale', 'aria-hidden': 'true' },
        el('span', { style: { left: '0%' } }, '0'),
        el('span', { style: { left: `${SO.WARN}%` } }, `${SO.WARN} %`),
        el('span', { class: 'is-limit', style: { left: `${SO.THRESHOLD}%` } }, `${SO.THRESHOLD} %`),
        el('span', { style: { left: '100%' } }, '100')));
    const over = known ? KEYS.filter((k) => SO.isOver(machine[k], k)).map((k) => SO.RESOURCES[k].toLowerCase()) : [];
    document.getElementById('usage-time').textContent = known ? `Valeurs actuelles, ${SO.timeAgo(machine.lastSeen)}` : 'Machine hors ligne';
    const help = document.getElementById('usage-help');
    help.classList.toggle('is-alert', over.length > 0);
    help.textContent = !known
      ? 'L\'agent ne répond plus : aucune mesure récente. Survolez le disque pour la dernière valeur connue.'
      : over.length
        ? `Seuil de ${SO.THRESHOLD} % dépassé en ce moment : ${over.join(' et ')}.`
        : `Toutes les ressources sont sous le seuil de ${SO.THRESHOLD} %.`;

    // Seuils de surveillance appliqués à cette machine (règles de détection actives)
    SO.render(document.getElementById('thresholds'),
      el('h3', null, 'Seuils de surveillance'),
      el('ul', { class: 'th-list' }, rules.filter((r) => r.enabled && ['r-cpu', 'r-ram', 'r-disk', 'r-offline'].includes(r.id)).map((r) =>
        el('li', null,
          el('span', null, r.name),
          el('span', { class: 'th-rule' }, r.id === 'r-offline'
            ? `aucun signal pendant ${r.threshold / 60} min`
            : `au-dessus de ${r.threshold} %${r.count > 1 ? ` pendant ${r.count} collectes` : ''}`),
          SO.severityBadge(r.severity)))));

    // Mêmes mesures que le graphique « 24 heures » et la ligne de vie : les chiffres concordent.
    const got = received(metrics);
    SO.render(document.getElementById('usage-sum'),
      el('h3', null, 'Moyennes et pics sur les 24 dernières heures'),
      el('div', { class: 'usage-grid' }, KEYS.map((k) => {
        const vals = got.map((p) => p[k]);
        const avg = Math.round(vals.reduce((a, b) => a + b, 0) / (vals.length || 1));
        const peakIdx = vals.indexOf(Math.max(...vals));
        const peak = vals[peakIdx];
        const n = SO.overCount(got, k);
        return el('div', { class: 'usage-cell' },
          el('span', { class: 'faint' }, SO.RESOURCES[k]),
          el('span', { class: 'usage-kv' }, 'Moyenne', SO.levelChip(avg, k, { compact: true })),
          el('span', { class: 'usage-kv', title: got[peakIdx] ? `Pic atteint ${SO.stamp(new Date(got[peakIdx].at))}` : '' }, 'Pic', SO.levelChip(peak, k, { compact: true })),
          el('span', { class: n ? 'over' : 'faint' }, n ? `${n} mesure${n > 1 ? 's' : ''} sur 48 au-dessus du seuil` : 'Jamais au-dessus du seuil'));
      })));
  }

  /* ---------- Ligne de vie interactive ---------- */
  function drawLifeline() {
    const host = document.getElementById('lifeline-host');
    const box = document.getElementById('lifeline');
    const tip = document.getElementById('lifeline-tip');
    const silentFrom = machine.online ? null : machine.lastSeen;
    SO.render(box, SO.lifeline(metrics, { large: true, silentFrom }));
    const bars = [...box.querySelectorAll('i')];
    const marks = [0, 12, 24, 36, metrics.length - 1].map((i) => hhmm(metrics[i].at));
    SO.render(document.getElementById('lifeline-scale'), marks.map((t) => el('span', null, t)));

    const counts = { '': 0, warn: 0, bad: 0, gap: 0 };
    bars.forEach((b) => { counts[b.classList.contains('gap') ? 'gap' : (b.classList.contains('bad') ? 'bad' : b.classList.contains('warn') ? 'warn' : '')] += 1; });
    const step = RANGES['24h'].step;
    const dur = (n) => (n * step >= 60 ? `${Math.floor((n * step) / 60)} h${(n * step) % 60 ? ` ${(n * step) % 60}` : ''}` : `${n * step} min`);
    const parts = [
      counts[''] && `${dur(counts[''])} en utilisation normale`,
      counts.warn && `${dur(counts.warn)} en utilisation élevée`,
      counts.bad && `${dur(counts.bad)} au-dessus du seuil (${counts.bad} mesure${counts.bad > 1 ? 's' : ''})`,
      counts.gap && `${dur(counts.gap)} sans données`,
    ].filter(Boolean);
    document.getElementById('lifeline-help').textContent =
      `Une barre par tranche de 30 minutes, colorée selon la ressource la plus chargée. Sur 24 heures : ${parts.join(', ')}. Survolez une barre ou utilisez les flèches du clavier.`;

    let current = -1;
    const show = (i) => {
      current = Math.max(0, Math.min(bars.length - 1, i));
      const p = metrics[current];
      const bar = bars[current];
      const start = new Date(new Date(p.at).getTime() - step * 60000).toISOString();
      bars.forEach((b, j) => b.classList.toggle('is-active', j === current));
      const gap = bar.classList.contains('gap');
      const lvl = gap ? null : SO.pointLevel(p);
      SO.render(tip,
        el('div', { class: 'chart-tip-time' }, `${dayTime(start)} – ${hhmm(p.at)}`),
        gap
          ? el('div', { class: 'chart-tip-row' }, el('b', { class: 'tip-gap' }), 'Sans données : aucun signal de l\'agent')
          : [
              el('div', { class: 'chart-tip-row tip-level' }, 'Période', el('span', { class: `lvl-chip compact ${lvl || 'ok'}` }, SO.LEVEL_LABEL[lvl])),
              ...SERIES.map((s) => el('div', { class: 'chart-tip-row' }, el('b', { style: { background: s.color } }), s.label, SO.levelChip(p[s.key], s.key, { compact: true }))),
            ]);
      tip.classList.remove('hidden');
      const bx = bar.offsetLeft + bar.offsetWidth / 2;
      const tw = tip.offsetWidth;
      tip.style.left = `${Math.max(0, Math.min(bx - tw / 2, host.clientWidth - tw))}px`;
      tip.style.top = `${box.offsetTop + box.offsetHeight + 8}px`;
    };
    const hide = () => { tip.classList.add('hidden'); bars.forEach((b) => b.classList.remove('is-active')); };
    if (!box._ready) {
      box._ready = true;
      box.addEventListener('mousemove', (ev) => {
        const t = ev.target.closest('i');
        if (t) show(Number(t.dataset.i));
      });
      box.addEventListener('mouseleave', () => { if (document.activeElement !== box) hide(); });
      box.addEventListener('focus', () => show(current < 0 ? metrics.length - 1 : current));
      box.addEventListener('blur', hide);
      box.addEventListener('keydown', (ev) => {
        const moves = { ArrowLeft: current - 1, ArrowRight: current + 1, Home: 0, End: metrics.length - 1 };
        if (ev.key in moves) { ev.preventDefault(); show(moves[ev.key]); }
        else if (ev.key === 'Escape') hide();
      });
    }
  }

  /* ---------- Graphique et dépassements ---------- */
  async function points(r) {
    if (r === '24h') return metrics;
    if (!cache[r]) cache[r] = await SO.api.getMetrics(id, r);
    return cache[r];
  }

  /** Périodes continues de dépassement pour une ressource : [{ from, to, n }] */
  function overRuns(pts, key) {
    const runs = [];
    pts.forEach((p, idx) => {
      if (!SO.isOver(p[key], key)) return;
      const last = runs[runs.length - 1];
      const prevIdx = idx - 1;
      if (last && pts[prevIdx] && pts[prevIdx].at === last.to) { last.to = p.at; last.n += 1; } else runs.push({ from: p.at, to: p.at, n: 1, peak: p[key] });
      const cur = runs[runs.length - 1];
      cur.peak = Math.max(cur.peak, p[key]);
    });
    return runs;
  }

  const span = (from, to) => {
    const min = Math.round((new Date(to) - new Date(from)) / 60000);
    return min >= 60 ? `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}` : `${min} min`;
  };

  async function drawChart() {
    const pts = received(await points(range));
    const canvas = document.getElementById('chart');
    const fmt = range === '7d' ? (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }) : undefined;
    SO.lineChart(canvas, pts, SERIES, SO.THRESHOLD, { label: fmt });
    const label = RANGES[range].label;
    canvas.setAttribute('aria-label', `Évolution du processeur, de la mémoire et du disque sur les ${label}`);

    const total = KEYS.reduce((n, k) => n + SO.overCount(pts, k), 0);
    const note = document.getElementById('chart-note');
    note.classList.toggle('is-alert', total > 0);
    const every = RANGES[range].step >= 60 ? `${RANGES[range].step / 60} h` : `${RANGES[range].step} min`;
    note.textContent = total
      ? `${total} mesure${total > 1 ? 's' : ''} au-dessus du seuil sur les ${label} (1 mesure toutes les ${every})`
      : `Aucun dépassement du seuil sur les ${label}`;

    const when = (iso) => (range === '7d' ? dayTime(iso) : hhmm(iso));
    const items = KEYS.flatMap((k) => overRuns(pts, k).map((r) => ({ k, ...r })));
    SO.render(document.getElementById('over-list'), items.length
      ? [el('span', { class: 'over-title' }, 'Dépassements :'),
         ...items.map((r) => el('button', {
           type: 'button',
           class: 'over-item',
           title: 'Afficher cette mesure sur le graphique',
           onclick: () => { canvas.focus(); canvas._showAt(pts.findIndex((p) => p.at === r.to)); },
         },
         el('b', null, SO.RESOURCES[r.k]),
         r.n > 1 ? ` de ${when(r.from)} à ${when(r.to)}` : ` à ${when(r.to)}`,
         r.n > 1 ? ` (${span(r.from, r.to)})` : '',
         `, pic ${r.peak} %`))]
      : []);
  }

  /* ---------- Services ---------- */
  function serviceState(s) {
    if (!machine.online) return { key: 'injoignable', label: 'Inaccessible', cls: 'svc-unknown' };
    return s.active ? { key: 'actif', label: 'Actif', cls: 'ok' } : { key: 'arrete', label: 'Arrêté', cls: 'elevee' };
  }
  function drawServices() {
    const list = machine.services;
    const monitored = list.filter((s) => s.monitored);
    const counts = monitored.reduce((acc, s) => { acc[serviceState(s).key] = (acc[serviceState(s).key] || 0) + 1; return acc; }, {});
    document.getElementById('services-count').textContent =
      [counts.actif && `${counts.actif} actif${counts.actif > 1 ? 's' : ''}`, counts.arrete && `${counts.arrete} arrêté${counts.arrete > 1 ? 's' : ''}`, counts.injoignable && `${counts.injoignable} inaccessible${counts.injoignable > 1 ? 's' : ''}`].filter(Boolean).join(', ');
    SO.render(document.getElementById('services'), list.map((s) => {
      const st = serviceState(s);
      // Temps de réponse mesuré par l'agent à la dernière vérification (légère variation simulée)
      const ms = Math.max(1, Math.round(s.ms * (0.8 + Math.random() * 0.4)));
      const detail = !s.monitored
        ? 'Retiré de la surveillance'
        : st.key === 'injoignable'
          ? `État inconnu, dernière vérification ${SO.timeAgo(machine.lastSeen)}`
          : st.key === 'arrete'
            ? `Aucune réponse${s.port ? ` sur le port ${s.port}` : ''}, vérifié ${SO.timeAgo(machine.lastSeen)}`
            : `Vérifié ${SO.timeAgo(machine.lastSeen)}`;
      return el('li', { class: `svc svc-${st.key}${s.monitored ? '' : ' is-muted'}`, title: `Dernière vérification : ${SO.fullStamp(machine.lastSeen)}` },
        el('div', { class: 'svc-main' },
          el('span', null, el('span', { class: 'code svc-name' }, s.name), el('span', { class: 'svc-port' }, s.port ? `port ${s.port}` : 'service local')),
          s.monitored ? el('span', { class: `tag ${st.cls}` }, st.label) : el('span', { class: 'faint' }, 'Non surveillé')),
        el('div', { class: 'svc-foot' },
          el('span', { class: 'svc-detail' }, detail),
          s.monitored && st.key === 'actif'
            ? el('span', { class: `svc-ms ${ms < 50 ? 'fast' : ms < 200 ? 'mid' : 'slow'}`, title: 'Temps de réponse à la dernière vérification' },
                el('i', { style: { width: `${Math.min(100, (ms / 200) * 100)}%` } }), `${ms} ms`)
            : null));
    }));
  }

  /* ---------- Étiquette QR ---------- */
  function drawQr() {
    const base = SO.publicBase();
    const warn = document.getElementById('qr-warning');
    const form = document.getElementById('qr-base-form');
    const qrBox = document.getElementById('qr');
    let url, svg;
    try {
      url = SO.qrMachineUrl(machine.id, base || new URL('.', window.location.href).href);
      svg = SO.qrSvg(url, 112);
    } catch (error) {
      // Entrée invalide : on l'explique, sans proposer une étiquette inutilisable.
      SO.render(qrBox, el('span', { class: 'faint' }, 'QR code indisponible'));
      warn.textContent = error.message;
      warn.classList.remove('hidden');
      form.classList.remove('hidden');
      document.getElementById('qr-url').textContent = '';
      document.getElementById('qr-download').classList.add('is-disabled');
      document.getElementById('qr-download').setAttribute('aria-disabled', 'true');
      document.getElementById('qr-download').removeAttribute('href');
      document.getElementById('qr-copy').disabled = true;
      return;
    }
    svg.setAttribute('aria-label', `QR code vers la fiche de ${machine.name}`);
    SO.render(qrBox, svg);
    qrBox.classList.toggle('is-local', !base);
    document.getElementById('qr-url').textContent = url;
    const dl = document.getElementById('qr-download');
    const copy = document.getElementById('qr-copy');
    const servedOnNetwork = !SO.isLocalAddress(window.location.href);
    document.getElementById('qr-edit').classList.toggle('hidden', !base || servedOnNetwork);

    if (base) {
      warn.classList.add('hidden');
      form.classList.add('hidden');
      dl.classList.remove('is-disabled');
      dl.removeAttribute('aria-disabled');
      dl.href = SO.qrLabelPng(url, machine.name, 'SentinelOps');
      dl.download = `qr-${machine.name}.png`;
      copy.disabled = false;
    } else {
      warn.textContent = 'Cette page est ouverte avec une adresse locale (localhost ou fichier) : un téléphone ne pourrait pas l\'ouvrir. Indiquez l\'adresse de ce serveur sur le réseau, ou lancez Live Server avec l\'adresse IP locale (réglage déjà prévu dans .vscode/settings.json).';
      warn.classList.remove('hidden');
      form.classList.remove('hidden');
      dl.classList.add('is-disabled');
      dl.setAttribute('aria-disabled', 'true');
      dl.removeAttribute('href');
      copy.disabled = true;
    }
  }
  function setupQr() {
    document.getElementById('qr-download').prepend(SO.icon('download', 16));
    document.getElementById('qr-copy').prepend(SO.icon('copy', 16));
    document.getElementById('qr-base-form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const err = document.getElementById('qr-base-error');
      const msg = SO.setPublicBase(document.getElementById('qr-base').value);
      err.textContent = msg;
      err.hidden = !msg;
      if (!msg) { drawQr(); SO.toast('Adresse du serveur enregistrée. Le QR code est prêt.'); }
    });
    document.getElementById('qr-edit').addEventListener('click', () => {
      const form = document.getElementById('qr-base-form');
      form.classList.remove('hidden');
      const input = document.getElementById('qr-base');
      input.value = SO.publicBase() || '';
      input.focus();
    });
    document.getElementById('qr-copy').addEventListener('click', async () => {
      const ok = await SO.copyText(document.getElementById('qr-url').textContent);
      SO.toast(ok ? 'Lien de la fiche copié.' : 'Copie impossible : sélectionnez le lien et copiez-le manuellement.');
    });
    document.getElementById('qr-download').addEventListener('click', (ev) => {
      if (ev.currentTarget.classList.contains('is-disabled')) ev.preventDefault();
      else SO.toast('Étiquette téléchargée.');
    });
  }

  /* ---------- Alertes associées ---------- */
  function drawAlerts() {
    const mine = alerts.filter((a) => a.machineId === id)
      .sort((a, b) => (a.status === 'resolue') - (b.status === 'resolue') || new Date(b.createdAt) - new Date(a.createdAt));
    const open = mine.filter((a) => a.status !== 'resolue').length;
    document.getElementById('alerts-count').textContent = mine.length ? `${open} ouverte${open > 1 ? 's' : ''} sur ${mine.length}` : '';
    SO.render(document.getElementById('alerts'),
      mine.length
        ? mine.map((a) => {
            const next = SO.alertActionsFor(a);
            const href = `alerte.html?id=${encodeURIComponent(a.id)}`;
            return el('li', { class: `malert sev-${a.severity}${a.status === 'resolue' ? ' is-done' : ''}` },
              SO.sevBar(a.severity),
              el('div', { class: 'malert-body' },
                el('a', { class: 'malert-head', href, title: 'Ouvrir la fiche de l\'alerte' },
                  SO.severityBadge(a.severity),
                  el('span', { class: 'title' }, a.title),
                  SO.statusBadge(a.status)),
                el('dl', { class: 'malert-facts' },
                  el('div', null, el('dt', null, 'Valeur'), el('dd', null, a.cause.replace(/^Valeur mesurée : /, ''))),
                  el('div', null, el('dt', null, 'Détectée'), el('dd', { title: SO.formatDate(a.createdAt) }, dayTime(a.createdAt))),
                  el('div', null, el('dt', null, 'Dernière occurrence'), el('dd', { title: SO.formatDate(a.lastSeen) }, SO.timeAgo(a.lastSeen))),
                  el('div', null, el('dt', null, 'Occurrences'), el('dd', null, String(a.occurrences))),
                  a.assignee ? el('div', null, el('dt', null, 'Responsable'), el('dd', null, a.assignee)) : null),
                el('div', { class: 'malert-actions' },
                  next.map((n) => el('button', {
                    type: 'button',
                    class: n === 'resolue' ? 'btn-main' : 'btn',
                    onclick: async () => {
                      const updated = await SO.runAlertAction(a, n);
                      if (!updated) return;
                      Object.assign(a, updated);
                      drawAlerts();
                    },
                  }, SO.ALERT_ACTIONS[n].label)),
                  a.status === 'resolue' && !isAdmin ? el('span', { class: 'faint' }, 'Seul un administrateur peut rouvrir une alerte.') : null,
                  el('a', { class: 'btn-ghost btn', href }, 'Voir la fiche'))));
          })
        : el('li', { class: 'queue-empty' }, 'Aucune alerte n\'a été levée pour cette machine.'));
  }

  /* ---------- Historique des événements ---------- */
  const PAGE = 8;
  let evShown = PAGE;
  const evInputs = {
    period: document.getElementById('ev-period'),
    day: document.getElementById('ev-day'),
    type: document.getElementById('ev-type'),
    level: document.getElementById('ev-level'),
  };
  function evFiltered() {
    const now = Date.now();
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    const per = evInputs.period.value;
    return events.filter((e) => {
      const t = new Date(e.at).getTime();
      if (per === '1h' && now - t > 3600000) return false;
      if (per === '24h' && now - t > 86400000) return false;
      if (per === '7d' && now - t > 7 * 86400000) return false;
      if (per === 'today' && t < midnight.getTime()) return false;
      if (per === 'day' && evInputs.day.value) {
        const d = new Date(e.at);
        const local = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (local !== evInputs.day.value) return false;
      }
      return (!evInputs.type.value || e.type === evInputs.type.value) && (!evInputs.level.value || e.level === evInputs.level.value);
    });
  }
  function drawEvents() {
    evInputs.day.classList.toggle('hidden', evInputs.period.value !== 'day');
    const groups = SO.groupBursts(evFiltered());
    const shown = groups.slice(0, evShown);
    const raw = groups.reduce((n, g) => n + g.count, 0);
    document.getElementById('ev-count').textContent = raw
      ? `${raw} événement${raw > 1 ? 's' : ''}${raw !== groups.length ? ` (${groups.length} lignes, les rafales identiques sont regroupées)` : ''}${evInputs.period.value || evInputs.type.value || evInputs.level.value ? ' correspondant aux filtres' : ' au total'}.`
      : '';
    SO.render(document.getElementById('events'),
      shown.length
        ? shown.map((e) => el('li', {
            class: `lvl-${e.level} go`,
            tabindex: '0',
            role: 'button',
            'aria-label': `${e.type}, ${SO.formatDate(e.at)}. Afficher le détail`,
            onclick: () => SO.showEvent(e, { machineName: machine.name, alert: alerts.find((a) => a.id === e.alertId) }),
            onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); ev.currentTarget.click(); } },
          },
          el('time', { datetime: e.at, title: SO.formatDate(e.at) }, new Date(e.at).toDateString() === new Date().toDateString() ? hhmm(e.at) : new Date(e.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' })),
          el('div', null,
            el('div', { class: 'what' }, e.type, e.count > 1 ? el('span', { class: 'burst' }, `${e.count} fois`) : null, SO.logBadge(e.level),
              e.alertId ? el('span', { class: 'ev-linked', title: 'Événement à l\'origine d\'une alerte' }, 'Alerte liée') : null),
            el('div', { class: 'msg' }, e.message))))
        : el('li', { class: 'faint ev-empty' }, events.length ? 'Aucun événement ne correspond aux filtres.' : 'Aucun événement reçu pour cette machine.'));
    const more = document.getElementById('ev-more');
    more.classList.toggle('hidden', groups.length <= evShown);
    more.textContent = `Afficher les événements plus anciens (${groups.length - shown.length} restants)`;
  }
  function setupEvents() {
    const types = [...new Set(events.map((e) => e.type))].sort((a, b) => a.localeCompare(b, 'fr'));
    types.forEach((t) => evInputs.type.append(el('option', { value: t }, t)));
    const today = new Date();
    evInputs.day.max = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    Object.values(evInputs).forEach((i) => i.addEventListener('input', () => { evShown = PAGE; drawEvents(); }));
    document.getElementById('ev-more').addEventListener('click', () => { evShown += PAGE; drawEvents(); });
  }

  /* ---------- Chargement ---------- */
  (async function load() {
    if (!id) { fail('Aucune machine indiquée dans l\'adresse. Revenez à la liste des machines.'); return; }
    try {
      let all;
      [machine, metrics, alerts, all, rules] = await Promise.all([
        SO.api.getMachine(id), SO.api.getMetrics(id), SO.api.getAlerts(), SO.api.getEvents(), SO.api.getRules(),
      ]);
      events = all.filter((e) => e.machineId === id).sort((a, b) => new Date(b.at) - new Date(a.at));
    } catch (error) {
      fail(`${error.message} Revenez à la liste des machines.`);
      return;
    }

    drawHeader();
    drawIdentity();
    drawUsage();
    document.getElementById('report-link').href = `rapports.html?machine=${encodeURIComponent(machine.id)}`;
    document.getElementById('alerts-link').href = `alertes.html?machine=${encodeURIComponent(machine.id)}`;
    document.getElementById('events-link').href = `evenements.html?machine=${encodeURIComponent(machine.id)}`;

    if (isAdmin) {
      const btn = document.getElementById('edit-btn');
      btn.classList.remove('hidden');
      btn.addEventListener('click', () => SO.editMachine(machine, (m) => {
        machine = m;
        drawHeader();
        drawIdentity();
        drawServices();
        drawQr();
      }));
    }

    drawLifeline();

    SO.render(document.getElementById('legend'),
      SERIES.map((s) => el('span', null, el('b', { style: { background: s.color } }), s.label)),
      el('span', null, el('b', { class: 'legend-threshold' }), `Seuil ${SO.THRESHOLD} %`));
    drawChart();
    // Le graphique occupe toute la hauteur disponible de sa carte : on le redessine
    // dès que cette hauteur change (fin du chargement, redimensionnement).
    let pending = 0;
    new ResizeObserver(() => { cancelAnimationFrame(pending); pending = requestAnimationFrame(drawChart); })
      .observe(document.querySelector('.chart-wrap'));
    document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
      range = b.dataset.range;
      document.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      drawChart();
    }));

    drawServices();
    setupQr();
    drawQr();
    drawAlerts();
    setupEvents();
    drawEvents();
  })();
})();
