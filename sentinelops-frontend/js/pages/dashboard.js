/* Tableau de bord : comprendre en moins de 10 secondes si le parc va bien
   et quelles alertes demandent de l'attention.
   1. état général : cercle des alertes (cliquable), niveau, situation, chiffres clés ;
   2. compteurs d'alertes ouvertes par gravité (cliquables) ;
   3. alertes prioritaires (incidents à traiter) et activité récente ;
   4. ressources moyennes du parc et état du parc (dont la communication des agents). */
(function () {
  if (!SO.initLayout('dashboard')) return;
  const el = SO.el;

  const plural = (n, one, many) => (n > 1 ? many : one);
  const bySeverity = (a, b) =>
    SO.SEVERITY[a.severity].order - SO.SEVERITY[b.severity].order || new Date(b.createdAt) - new Date(a.createdAt);

  const TILE_TEXT = {
    critique: 'Intervention immédiate',
    suspecte: 'Possible attaque à analyser',
    elevee: 'À traiter dans la journée',
    verifier: 'Comportement inhabituel',
  };
  const SERIES = [
    { key: 'cpu', label: 'Processeur', color: '#16213e' },
    { key: 'ram', label: 'Mémoire', color: '#3b82f6' },
    { key: 'disk', label: 'Disque', color: '#a3afbd' },
  ];
  const RANGE_LABEL = { '6h': '6 dernières heures', '24h': '24 heures', '7d': '7 jours' };
  let range = '24h';

  /* ---------- Cercle des alertes ouvertes ---------- */
  function ring(open, count) {
    const ns = 'http://www.w3.org/2000/svg';
    const make = (tag, attrs) => {
      const node = document.createElementNS(ns, tag);
      Object.entries(attrs).forEach(([k, v]) => node.setAttribute(k, v));
      return node;
    };
    const svg = make('svg', { viewBox: '0 0 100 100', width: 84, height: 84, 'aria-hidden': 'true' });
    const r = 40;
    const circ = 2 * Math.PI * r;
    svg.append(make('circle', { cx: 50, cy: 50, r, fill: 'none', class: 'sb-ring-track', 'stroke-width': 9 }));
    let offset = 0;
    Object.keys(SO.SEVERITY).forEach((sev) => {
      const c = count(sev);
      if (!c) return;
      const len = (c / open.length) * circ;
      svg.append(make('circle', {
        cx: 50, cy: 50, r, fill: 'none', class: `sb-ring-${sev}`, 'stroke-width': 9,
        'stroke-dasharray': `${Math.max(0, len - 2)} ${circ}`, 'stroke-dashoffset': String(-offset),
        transform: 'rotate(-90 50 50)',
      }));
      offset += len;
    });
    const total = make('text', { x: 50, y: 54, 'text-anchor': 'middle', class: 'sb-ring-total' });
    total.textContent = open.length;
    const label = make('text', { x: 50, y: 70, 'text-anchor': 'middle', class: 'sb-ring-label' });
    label.textContent = open.length > 1 ? 'alertes' : 'alerte';
    svg.append(total, label);
    return svg;
  }

  /* ---------- Graphique des ressources ---------- */
  async function drawChart() {
    const points = await SO.api.getFleetMetrics(range);
    const last = points[points.length - 1];
    const mean = (k) => Math.round(points.reduce((s, p) => s + p[k], 0) / points.length);
    const label = range === '7d'
      ? (iso) => new Date(iso).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' })
      : undefined;
    const exceeded = SO.lineChart(document.getElementById('chart'), points, SERIES, 90, { label });

    // Dernière mesure et moyenne : deux chiffres clairement séparés
    SO.render(document.getElementById('averages'),
      SERIES.map((s) => el('div', { class: 'avg' },
        el('span', { class: 'avg-name' }, el('b', { style: { background: s.color } }), s.label),
        el('div', { class: 'avg-pair' },
          el('div', null,
            el('strong', null, SO.levelChip(last[s.key], s.key)),
            el('span', { class: 'avg-sub' }, `dernière mesure, ${SO.clock(last.at)}`)),
          el('div', null,
            el('strong', { class: 'avg-mean' }, `${mean(s.key)} %`),
            el('span', { class: 'avg-sub' }, `moyenne, ${RANGE_LABEL[range]}`))))),
      el('div', { class: `avg threshold ${exceeded ? 'over' : 'under'}` },
        el('span', { class: 'avg-name' }, el('b', { class: 'dash' }), 'Seuil d\'alerte : 90 %'),
        el('strong', null, exceeded
          ? `Moyenne du parc au-dessus du seuil ${exceeded} fois`
          : 'Moyenne du parc sous le seuil de 90 %'),
        el('span', { class: 'avg-sub' }, `sur la période (${RANGE_LABEL[range]}). Les alertes, elles, concernent chaque machine séparément.`)));

    SO.render(document.getElementById('chart-legend'),
      SERIES.map((s) => el('span', null, el('b', { style: { background: s.color } }), s.label)),
      el('span', null, el('b', { class: 'dash' }), 'Seuil d\'alerte (90 %)'),
      el('span', null, el('i', { class: 'over-dot' }), 'Mesure au-dessus du seuil'));
  }

  /* ---------- Panneau du cercle ---------- */

  document.querySelectorAll('[data-range]').forEach((b) => b.addEventListener('click', () => {
    range = b.dataset.range;
    document.querySelectorAll('[data-range]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    drawChart();
  }));
  window.addEventListener('resize', drawChart);

  /* ---------- Chargement ---------- */
  // Panneau du cercle : ouverture au clic, fermeture au clic extérieur ou avec Échap
  const ringBtn = document.getElementById('ring-btn');
  const ringPop = document.getElementById('ring-pop');
  const setPop = (show) => {
    ringPop.hidden = !show;
    ringBtn.setAttribute('aria-expanded', String(show));
  };
  ringBtn.addEventListener('click', (e) => { e.stopPropagation(); setPop(ringPop.hidden); });
  document.addEventListener('click', (e) => { if (!ringPop.hidden && !ringPop.contains(e.target)) setPop(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !ringPop.hidden) { setPop(false); ringBtn.focus(); } });

  async function load() {
    const [machines, alerts, events] = await Promise.all([SO.api.getMachines(), SO.api.getAlerts(), SO.api.getEvents()]);
    const open = alerts.filter((a) => a.status !== 'resolue').sort(bySeverity);
    const count = (sev) => open.filter((a) => a.severity === sev).length;
    const machineName = (id) => (machines.find((m) => m.id === id) || {}).name || id;
    const online = machines.filter((m) => m.online).length;
    const now = new Date();

    /* ----- 1. État général ----- */
    const worst = open.length ? open[0].severity : null;
    const crit = count('critique');
    const fresh = SO.freshness(machines, now);
    const LIVE = { ok: 'Surveillance active', retard: 'Collecte en retard', coupure: 'Surveillance interrompue' };
    const pill = document.getElementById('live-pill');
    pill.className = `sb-live ${fresh.key}`;
    pill.querySelector('span').textContent = LIVE[fresh.key];
    document.getElementById('hero-time').textContent = `Dernière actualisation ${SO.stamp(now)}`;

    // Niveau : le rouge seulement s'il existe une alerte critique.
    const level = crit ? 'critique' : worst === 'suspecte' || worst === 'elevee' ? 'eleve' : worst === 'verifier' ? 'surveiller' : 'normal';
    const LEVEL = {
      critique: { label: 'Critique', title: 'Votre infrastructure nécessite une attention particulière' },
      eleve: { label: 'Élevé', title: 'Des points de votre infrastructure sont à traiter' },
      surveiller: { label: 'À surveiller', title: 'Quelques points de votre infrastructure sont à vérifier' },
      normal: { label: 'Normal', title: 'Votre infrastructure fonctionne normalement' },
    }[level];
    document.getElementById('state-band').className = `state-band lv-${level}`;
    const lv = document.getElementById('sb-level');
    lv.className = `sb-level lv-${level}`;
    lv.textContent = `Niveau de criticité : ${LEVEL.label}`;
    document.getElementById('state-title').textContent = LEVEL.title;
    const critMachines = [...new Set(open.filter((a) => a.severity === 'critique').map((a) => machineName(a.machineId)))];
    document.getElementById('sb-sub').textContent = crit
      ? `${crit} ${plural(crit, 'alerte critique', 'alertes critiques')} à traiter en priorité, sur ${critMachines.join(' et ')}.`
      : open.length
        ? `Aucune alerte critique. ${open.length} ${plural(open.length, 'alerte ouverte reste', 'alertes ouvertes restent')} à traiter.`
        : 'Aucune alerte ouverte. Toutes les machines communiquent.';

    const stat = (href, value, label, cls, title) => el('a', { class: `sb-stat${cls ? ` ${cls}` : ''}`, href, title },
      el('strong', null, value), el('span', null, label));
    SO.render(document.getElementById('sb-stats'),
      stat('alertes.html?gravite=critique', crit, plural(crit, 'alerte critique', 'alertes critiques'), crit ? 'is-crit' : '', 'Afficher les alertes critiques'),
      stat('alertes.html', open.length, plural(open.length, 'alerte ouverte', 'alertes ouvertes'), '', 'Afficher toutes les alertes ouvertes'),
      stat('machines.html', `${online}/${machines.length}`, 'machines en ligne', online === machines.length ? '' : 'is-warn', 'Afficher les machines'));

    // Cercle des alertes ouvertes : un segment par gravité ; au clic, la répartition détaillée
    SO.render(document.getElementById('ring-btn'), ring(open, count));
    SO.render(document.getElementById('ring-pop'),
      el('div', { class: 'sb-pop-head' },
        el('strong', null, `${open.length} ${plural(open.length, 'alerte ouverte', 'alertes ouvertes')}`),
        el('span', { class: 'faint' }, 'par gravité')),
      el('ul', { class: 'sb-pop-list' },
        Object.keys(SO.SEVERITY).map((sev) => {
          const c = count(sev);
          return el('li', null,
            el('a', { href: `alertes.html?gravite=${sev}`, class: c ? null : 'is-zero' },
              el('i', { class: `sb-sq ${sev}` }),
              el('span', null, SO.SEVERITY[sev].label),
              el('span', { class: 'sb-pop-bar' }, el('i', { class: sev, style: { width: `${open.length ? (c / open.length) * 100 : 0}%` } })),
              el('strong', null, c)));
        })),
      el('a', { class: 'sb-pop-all', href: 'alertes.html' }, 'Voir toutes les alertes'));

    /* ----- 2. Alertes ouvertes par gravité : compteurs ----- */
    SO.render(document.getElementById('tiles'),
      Object.keys(SO.SEVERITY).map((sev) => {
        const c = count(sev);
        return el('a', { class: `sev-count ${sev}${c ? '' : ' is-zero'}`, href: `alertes.html?gravite=${sev}`, title: `Afficher les alertes « ${SO.SEVERITY[sev].label} »` },
          el('span', { class: 'sc-num' }, c),
          el('span', { class: 'sc-body' },
            el('span', { class: 'sc-name' }, SO.icon(sev, 15), SO.SEVERITY[sev].label),
            el('span', { class: 'sc-text' }, c ? TILE_TEXT[sev] : 'Aucune alerte')));
      }));

    /* ----- 3a. Alertes prioritaires : les 3 plus graves ----- */
    SO.render(document.getElementById('prio'),
      open.length
        ? open.slice(0, 3).map((a) => el('li', { class: a.severity },
            el('a', { href: `alerte.html?id=${encodeURIComponent(a.id)}` },
              SO.severityBadge(a.severity, true),
              el('span', { class: 'prio-text' },
                el('strong', null, a.title),
                el('span', { class: 'quiet' },
                  machineName(a.machineId),
                  a.eventIds && a.eventIds.length > 1 ? `, ${a.eventIds.length} événements liés` : '',
                  a.occurrences > 1 ? `, ${a.occurrences} occurrences` : '')),
              el('span', { class: 'prio-side' },
                SO.statusBadge(a.status),
                el('span', { class: 'faint' }, SO.timeAgo(a.createdAt))),
              el('span', { class: 'prio-open', 'aria-hidden': 'true' }, 'Voir le détail'))))
        : el('li', { class: 'calm' }, 'Aucune alerte en attente. Les nouvelles alertes apparaîtront ici.'));

    /* ----- 3b. Activité récente -----
       Les événements déjà rattachés à une alerte ne sont pas répétés :
       l'alerte les résume (« 7 événements liés »). */
    const alertById = Object.fromEntries(alerts.map((a) => [a.id, a]));
    const fromAlerts = open.map((a) => ({
      kind: 'alerte', at: a.createdAt, title: a.title, host: machineName(a.machineId),
      badge: SO.severityBadge(a.severity),
      extra: a.eventIds && a.eventIds.length > 1 ? `${a.eventIds.length} événements liés` : null,
      open: () => { window.location.href = `alerte.html?id=${encodeURIComponent(a.id)}`; },
    }));
    const loose = events.filter((e) => !e.alertId).sort((a, b) => new Date(b.at) - new Date(a.at));
    const fromEvents = SO.groupBursts(loose).map((e) => ({
      kind: 'événement', at: e.at, title: e.type, host: machineName(e.machineId),
      badge: SO.logBadge(e.level),
      extra: e.count > 1 ? `${e.count} fois` : null,
      open: () => SO.showEvent(e, { machineName: machineName(e.machineId), alert: e.alertId ? alertById[e.alertId] : null }),
    }));
    const activity = [...fromAlerts, ...fromEvents].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 6);
    SO.render(document.getElementById('activity'),
      activity.map((x) => el('li', null,
        el('button', { type: 'button', class: 'activity-item', onclick: x.open },
          x.badge,
          el('span', { class: 'activity-text' },
            el('strong', null, x.title),
            el('span', { class: 'quiet' }, [x.kind === 'alerte' ? 'Alerte' : 'Événement', x.host, SO.clock(x.at), x.extra].filter(Boolean).join(' · ')))))));

    /* ----- 4. Le parc ----- */
    const troubled = new Set(open.map((a) => a.machineId));
    const off = machines.length - online;
    const warn = machines.filter((m) => m.online && troubled.has(m.id)).length;
    const ok = online - warn;
    document.getElementById('availability').textContent = `${Math.round((online / machines.length) * 100)} %`;
    document.getElementById('total-machines').textContent = machines.length;
    const parts = [
      { key: 'ok', n: ok, label: 'en ligne sans alerte' },
      { key: 'warn', n: warn, label: 'en ligne avec une alerte ouverte' },
      { key: 'off', n: off, label: 'hors ligne (alerte « Machine hors ligne »)' },
    ];
    const bar = document.getElementById('parc-bar');
    bar.setAttribute('aria-label', parts.map((p) => `${p.n} ${p.label}`).join(', '));
    SO.render(bar, parts.filter((p) => p.n).map((p) => el('span', { class: `parc-${p.key}`, style: { flex: String(p.n) } }, p.n)));
    SO.render(document.getElementById('parc-legend'),
      parts.map((p) => el('span', null, el('b', { class: `parc-${p.key}` }), `${p.n} ${p.label}`)));

    // Communication des agents (seuils : SO.AGENT dans utils.js)
    const states = machines.map((m) => SO.agentState(m, now));
    const actifs = machines.filter((m, i) => states[i] === 'actif');
    const silencieux = machines.filter((m, i) => states[i] === 'silencieux');
    const horsligne = machines.filter((m, i) => states[i] === 'horsligne');
    const reporting = machines.filter((m) => m.online);
    const latest = reporting.length
      ? reporting.reduce((a, b) => (new Date(a.lastSeen) > new Date(b.lastSeen) ? a : b))
      : null;
    const names = (list) => list.map((m) => `${m.name}, depuis ${SO.timeAgo(m.lastSeen).replace('il y a ', '')}`).join(' ; ');
    const item = (label, value, state) => [el('dt', null, label), el('dd', null, el('span', { class: `state ${state}` }, value))];
    SO.render(document.getElementById('agent-status'),
      item('Fraîcheur des données', fresh.label, fresh.key === 'ok' ? '' : fresh.key === 'retard' ? 'warn' : 'off'),
      item('Dernière communication', latest ? `${SO.timeAgo(latest.lastSeen)} (${latest.name})` : 'Aucune', latest ? '' : 'off'),
      item('Agents actifs', `${actifs.length} sur ${machines.length}`, actifs.length === machines.length ? '' : 'warn'),
      item('Agents silencieux', silencieux.length ? names(silencieux) : 'Aucun', silencieux.length ? 'warn' : ''),
      item('Agents hors ligne', horsligne.length ? names(horsligne) : 'Aucun', horsligne.length ? 'off' : ''),
      item('Liaison avec le serveur', 'Connectée', ''));

    // Machines concernées
    const concerned = machines
      .map((m) => ({ m, alert: open.filter((a) => a.machineId === m.id).sort(bySeverity)[0] }))
      .filter((x) => x.alert || !x.m.online)
      .sort((a, b) => (a.alert ? SO.SEVERITY[a.alert.severity].order : 0) - (b.alert ? SO.SEVERITY[b.alert.severity].order : 0));
    SO.render(document.getElementById('parc-chips'),
      concerned.length
        ? concerned.map(({ m, alert }) => el('a', {
            class: `chip ${alert ? alert.severity : 'off'}`,
            href: `machine.html?id=${encodeURIComponent(m.id)}`,
            title: `Ouvrir la fiche de ${m.name}`,
          }, el('span', { class: 'dot' }), m.name, el('span', { class: 'chip-why' }, m.online ? alert.title : 'hors ligne')))
        : el('span', { class: 'quiet' }, 'Aucune : toutes les machines fonctionnent normalement.'));
    SO.render(document.getElementById('parc-time'), SO.icon('clock', 14), ` Actualisé ${SO.stamp(now)}`);
  }

  load();
  drawChart();
  setInterval(() => { load(); drawChart(); }, 30000); // actualisation toutes les 30 secondes
})();
