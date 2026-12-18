/* Journal des événements : chiffres clés, activité sur 24 h, filtres,
   tableau regroupé par jour et fiche détaillée en panneau latéral. */
(function () {
  if (!SO.initLayout('evenements')) return;
  const el = SO.el;
  let events = [];
  let machines = [];
  let alerts = [];
  let hour = null;        // heure choisie dans le graphique (début, en ms), ou null
  let level = '';         // niveau du journal choisi
  let shown = 25;         // lignes affichées (pagination)
  let rows = [];          // lignes actuellement affichées (pour la navigation dans le panneau)
  let openIndex = -1;     // ligne ouverte dans le panneau
  const PAGE = 25;

  const LEVELS = ['information', 'avertissement', 'erreur'];
  const LEVEL_LABEL = { information: 'Information', avertissement: 'Avertissement', erreur: 'Erreur' };
  const inputs = {
    search: document.getElementById('search'),
    machine: document.getElementById('filter-machine'),
    type: document.getElementById('filter-type'),
    period: document.getElementById('filter-period'),
    onlyAlert: document.getElementById('only-alert'),
    group: document.getElementById('group'),
  };
  const HOUR = 3600000;
  const now = Date.now();
  const firstHour = Math.floor((now - 23 * HOUR) / HOUR) * HOUR;

  const machineOf = (id) => machines.find((m) => m.id === id) || { name: id, ip: '' };
  const alertOf = (e) => (e.alertId ? alerts.find((a) => a.id === e.alertId) : null);
  const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;
  const isToday = (d) => d.toDateString() === new Date().toDateString();
  const isYesterday = (d) => { const y = new Date(); y.setDate(y.getDate() - 1); return d.toDateString() === y.toDateString(); };
  const dayLabel = (iso) => {
    const d = new Date(iso);
    if (isToday(d)) return 'Aujourd\'hui';
    if (isYesterday(d)) return 'Hier';
    const t = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  /* ---------- Filtres ---------- */
  // Tous les filtres sauf le niveau et l'heure : sert aux compteurs du graphique et des niveaux.
  function baseMatch(e) {
    const q = inputs.search.value.trim().toLowerCase();
    const m = machineOf(e.machineId);
    const t = new Date(e.at).getTime();
    const per = inputs.period.value;
    return (!q || [e.message, e.source, e.type, m.name, m.ip].some((x) => (x || '').toLowerCase().includes(q))) &&
      (!inputs.machine.value || e.machineId === inputs.machine.value) &&
      (!inputs.type.value || e.type === inputs.type.value) &&
      (!inputs.onlyAlert.checked || !!e.alertId) &&
      (!per || now - t <= { '1h': HOUR, '24h': 24 * HOUR, '7d': 7 * 24 * HOUR }[per]);
  }
  const inHour = (e) => { const t = new Date(e.at).getTime(); return t >= hour && t < hour + HOUR; };
  function filtered() {
    return events.filter((e) => baseMatch(e) && (!level || e.level === level) && (hour === null || inHour(e)));
  }

  /** Rafales : événements identiques qui se suivent à moins de 5 minutes (on garde chaque occurrence). */
  function group(list) {
    const out = [];
    for (const e of list) {
      const g = out[out.length - 1];
      if (inputs.group.checked && g && g.machineId === e.machineId && g.type === e.type && g.level === e.level &&
          new Date(g.items[g.items.length - 1].at) - new Date(e.at) < 5 * 60000) {
        g.items.push(e);
        g.count += 1;
        if (!g.alertId && e.alertId) g.alertId = e.alertId;
      } else out.push({ ...e, count: 1, items: [e] });
    }
    return out;
  }

  /* ---------- Chiffres clés ---------- */
  function drawKpis() {
    const last24 = events.filter((e) => now - new Date(e.at) <= 24 * HOUR);
    const count = (lvl) => last24.filter((e) => e.level === lvl).length;
    const linked = last24.filter((e) => e.alertId).length;
    const KPIS = [
      { key: 'all', label: 'Événements sur 24 h', n: last24.length, sub: `${plural(new Set(last24.map((e) => e.machineId)).size, 'machine concernée', 'machines concernées')}`, cls: 'is-total', icon: 'clock',
        active: !level && !inputs.onlyAlert.checked && inputs.period.value === '24h',
        apply: () => { level = ''; inputs.onlyAlert.checked = false; inputs.period.value = '24h'; } },
      { key: 'erreur', label: 'Erreurs', n: count('erreur'), sub: 'sur 24 heures', cls: 'is-err', icon: 'critique',
        active: level === 'erreur', apply: () => { level = level === 'erreur' ? '' : 'erreur'; } },
      { key: 'avertissement', label: 'Avertissements', n: count('avertissement'), sub: 'sur 24 heures', cls: 'is-warn', icon: 'elevee',
        active: level === 'avertissement', apply: () => { level = level === 'avertissement' ? '' : 'avertissement'; } },
      { key: 'linked', label: 'À l\'origine d\'une alerte', n: linked, sub: 'événements liés, 24 heures', cls: 'is-alert', icon: 'bell',
        active: inputs.onlyAlert.checked, apply: () => { inputs.onlyAlert.checked = !inputs.onlyAlert.checked; } },
    ];
    SO.render(document.getElementById('ev-kpis'), KPIS.map((k) => el('button', {
      type: 'button',
      class: `ev-kpi ${k.cls}${k.n ? '' : ' is-zero'}`,
      'aria-pressed': String(k.active),
      onclick: () => { k.apply(); shown = PAGE; draw(); },
    },
    el('span', { class: 'ev-kpi-icon' }, SO.icon(k.icon, 18)),
    el('span', { class: 'ev-kpi-body' },
      el('span', { class: 'ev-kpi-label' }, k.label),
      el('span', { class: 'ev-kpi-num' }, k.n),
      el('span', { class: 'ev-kpi-sub' }, k.sub)))));
  }

  /* ---------- Graphique des 24 dernières heures ---------- */
  function drawChart() {
    const base = events.filter((e) => baseMatch(e) && (!level || e.level === level));
    const buckets = Array.from({ length: 24 }, (_, i) => {
      const start = firstHour + i * HOUR;
      const inside = base.filter((e) => { const t = new Date(e.at).getTime(); return t >= start && t < start + HOUR; });
      const b = { start, total: inside.length, linked: inside.filter((e) => e.alertId).length };
      LEVELS.forEach((l) => { b[l] = inside.filter((e) => e.level === l).length; });
      return b;
    });
    const max = Math.max(2, ...buckets.map((b) => b.total));
    const top = Math.ceil(max / 2) * 2;
    SO.render(document.getElementById('ev-grid'),
      [top, top / 2, 0].map((v) => el('div', { class: 'ev-gridline' }, el('span', null, v))));

    const chart = document.getElementById('ev-chart');
    const tip = document.getElementById('ev-tip');
    const hm = (ms) => SO.clock(new Date(ms).toISOString());
    const showTip = (b, bar) => {
      SO.render(tip,
        el('div', { class: 'chart-tip-time' }, `${hm(b.start)} – ${hm(b.start + HOUR)}`),
        b.total
          ? [...LEVELS.map((l) => (b[l] ? el('div', { class: 'chart-tip-row' }, el('i', { class: `lvl-dot ${l}` }), LEVEL_LABEL[l], el('strong', null, b[l])) : null)),
             b.linked ? el('div', { class: 'ev-tip-linked' }, plural(b.linked, 'événement lié à une alerte', 'événements liés à une alerte')) : null,
             el('div', { class: 'ev-tip-hint' }, hour === b.start ? 'Cliquez pour voir toutes les heures' : 'Cliquez pour filtrer cette heure')]
          : el('div', { class: 'faint' }, 'Aucun événement'));
      tip.classList.remove('hidden');
      // à droite de la barre, ou à gauche près du bord : la barre survolée reste visible
      const right = bar.offsetLeft + bar.offsetWidth + 8;
      tip.style.left = `${right + tip.offsetWidth > chart.clientWidth ? Math.max(0, bar.offsetLeft - tip.offsetWidth - 8) : right}px`;
    };

    SO.render(document.getElementById('histo'), buckets.map((b) => el('button', {
      type: 'button',
      class: `ev-bar${b.total ? '' : ' is-empty'}${hour !== null && hour !== b.start ? ' is-dim' : ''}`,
      'aria-pressed': String(hour === b.start),
      'aria-label': `${hm(b.start)} à ${hm(b.start + HOUR)} : ${plural(b.total, 'événement', 'événements')}`,
      onclick: () => { hour = hour === b.start ? null : b.start; shown = PAGE; draw(); },
      onmouseenter: (ev) => showTip(b, ev.currentTarget),
      onfocus: (ev) => showTip(b, ev.currentTarget),
      onmouseleave: () => tip.classList.add('hidden'),
      onblur: () => tip.classList.add('hidden'),
    },
    el('span', { class: 'ev-stack', style: { height: `${(b.total / top) * 100}%` } },
      [...LEVELS].reverse().map((l) => (b[l] ? el('span', { class: `ev-seg ${l}`, style: { flexGrow: b[l] } }) : null))))));
    SO.render(document.getElementById('histo-scale'),
      [0, 6, 12, 18, 23].map((i) => el('span', { style: { left: `${((i + 0.5) / 24) * 100}%` } }, hm(firstHour + i * HOUR))));

    const totals = LEVELS.map((l) => [l, buckets.reduce((n, b) => n + b[l], 0)]);
    SO.render(document.getElementById('ev-legend'), totals.map(([l, n]) =>
      el('span', null, el('i', { class: `lvl-dot ${l}` }), `${LEVEL_LABEL[l]} `, el('b', null, n))));

    const label = document.getElementById('hour-filter');
    document.getElementById('clear-hour').classList.toggle('hidden', hour === null);
    label.textContent = hour !== null
      ? `Heure sélectionnée : de ${hm(hour)} à ${hm(hour + HOUR)}.`
      : 'Cliquez sur une barre pour n\'afficher que cette heure.';
  }

  /* ---------- Filtres actifs ---------- */
  function drawChips() {
    const chips = [];
    const add = (label, clear) => chips.push(el('span', { class: 'ev-chip' }, label,
      el('button', { type: 'button', 'aria-label': `Retirer le filtre ${label}`, onclick: () => { clear(); shown = PAGE; draw(); } }, '×')));
    if (inputs.search.value.trim()) add(`« ${inputs.search.value.trim()} »`, () => { inputs.search.value = ''; });
    if (inputs.machine.value) add(machineOf(inputs.machine.value).name, () => { inputs.machine.value = ''; });
    if (inputs.type.value) add(inputs.type.value, () => { inputs.type.value = ''; });
    if (inputs.period.value) add(inputs.period.options[inputs.period.selectedIndex].text, () => { inputs.period.value = ''; });
    if (level) add(LEVEL_LABEL[level], () => { level = ''; });
    if (inputs.onlyAlert.checked) add('Liés à une alerte', () => { inputs.onlyAlert.checked = false; });
    if (hour !== null) add(`${SO.clock(new Date(hour).toISOString())} – ${SO.clock(new Date(hour + HOUR).toISOString())}`, () => { hour = null; });
    if (chips.length > 1) {
      chips.push(el('button', { type: 'button', class: 'linklike ev-clear', onclick: () => { clearAll(); draw(); } }, 'Tout effacer'));
    }
    SO.render(document.getElementById('ev-chips'), chips);
  }
  function clearAll() {
    ['search', 'machine', 'type', 'period'].forEach((k) => { inputs[k].value = ''; });
    inputs.onlyAlert.checked = false;
    level = '';
    hour = null;
    shown = PAGE;
  }

  /* ---------- Tableau ---------- */
  function drawTable() {
    const all = group(filtered().sort((a, b) => new Date(b.at) - new Date(a.at)));
    rows = all.slice(0, shown);
    const raw = all.reduce((n, g) => n + g.count, 0);
    document.getElementById('ev-count').textContent = raw
      ? `${plural(raw, 'événement', 'événements')}${raw !== all.length ? `, ${plural(all.length, 'ligne', 'lignes')}` : ''}`
      : '';

    const body = [];
    let lastDay = '';
    rows.forEach((e, i) => {
      const day = dayLabel(e.at);
      if (day !== lastDay) {
        lastDay = day;
        const n = all.filter((x) => dayLabel(x.at) === day).reduce((s, x) => s + x.count, 0);
        body.push(el('tr', { class: 'ev-day' }, el('td', { colspan: 7 }, el('span', null, day), el('span', { class: 'faint' }, plural(n, 'événement', 'événements')))));
      }
      const m = machineOf(e.machineId);
      const alert = alertOf(e);
      body.push(el('tr', {
        class: `ev-row lvl-${e.level}${alert ? ' has-alert' : ''}${i === openIndex ? ' is-open' : ''}`,
        tabindex: '0',
        style: { animationDelay: `${Math.min(i, 12) * 18}ms` },
        'aria-label': `${e.type} sur ${m.name}, ${SO.formatDate(e.at)}. Ouvrir le détail`,
        onclick: (ev) => { if (!ev.target.closest('a')) openDrawer(i); },
        onkeydown: (ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openDrawer(i); } },
      },
      el('td', { class: 'ev-c-time' },
        el('span', { class: 'ev-time' }, SO.clock(e.at)),
        el('span', { class: 'ev-date' }, new Date(e.at).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }))),
      el('td', { class: 'ev-c-machine' },
        el('a', { href: `machine.html?id=${encodeURIComponent(e.machineId)}`, class: 'ev-machine', title: `Ouvrir la fiche de ${m.name}` }, m.name),
        el('span', { class: 'ev-ip code' }, m.ip)),
      el('td', { class: 'ev-c-type' },
        el('span', { class: 'ev-type' }, e.type, e.count > 1 ? el('span', { class: 'ev-burst', title: 'Rafale : événements identiques regroupés' }, `× ${e.count}`) : null),
        el('span', { class: 'ev-source code' }, e.source)),
      el('td', null, SO.logBadge(e.level)),
      el('td', { class: 'ev-c-msg' }, el('span', { class: 'ev-msg code', title: e.message }, e.message)),
      el('td', { class: 'ev-c-alert' }, alert
        ? el('a', { class: `ev-alert sev-${alert.severity}`, href: `alerte.html?id=${encodeURIComponent(alert.id)}`, title: 'Ouvrir la fiche de l\'alerte' },
            SO.severityBadge(alert.severity), el('span', null, alert.title))
        : el('span', { class: 'faint' }, 'Aucune')),
      el('td', { class: 'ev-c-go', 'aria-hidden': 'true' }, el('span', { class: 'ev-chev' }))));
    });
    SO.render(document.getElementById('events-body'), body.length ? body
      : el('tr', null, el('td', { colspan: 7, class: 'ev-empty' },
          el('strong', null, 'Aucun événement ne correspond'),
          el('span', null, 'Modifiez la recherche ou les filtres.'),
          el('button', { type: 'button', class: 'btn', onclick: () => { clearAll(); draw(); } }, 'Effacer les filtres'))));

    const more = document.getElementById('more');
    more.classList.toggle('hidden', all.length <= shown);
    more.textContent = `Afficher plus d'événements (${all.length - rows.length} restants)`;
  }

  /* ---------- Fiche détaillée (panneau latéral) ---------- */
  const drawer = document.getElementById('drawer');
  const backdrop = document.getElementById('drawer-backdrop');
  let lastFocus = null;

  function openDrawer(i) {
    if (!rows[i]) return;
    if (openIndex < 0) lastFocus = document.activeElement;
    openIndex = i;
    const e = rows[i];
    const m = machineOf(e.machineId);
    const alert = alertOf(e);
    const d = new Date(e.at);
    const fact = (k, v) => el('div', { class: 'dr-fact' }, el('span', { class: 'dr-k' }, k), el('span', { class: 'dr-v' }, v));
    const date = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

    SO.render(drawer,
      el('div', { class: 'dr-head' },
        el('div', { class: 'dr-nav' },
          el('button', { type: 'button', class: 'icon-btn btn-ghost', 'aria-label': 'Événement précédent', disabled: i === 0 ? true : null, onclick: () => openDrawer(i - 1) }, '‹'),
          el('button', { type: 'button', class: 'icon-btn btn-ghost', 'aria-label': 'Événement suivant', disabled: i === rows.length - 1 ? true : null, onclick: () => openDrawer(i + 1) }, '›'),
          el('span', { class: 'faint' }, `${i + 1} sur ${rows.length}`)),
        el('button', { type: 'button', class: 'icon-btn btn-ghost dr-close', 'aria-label': 'Fermer le détail', onclick: closeDrawer }, '×')),
      el('div', { class: `dr-title lvl-${e.level}` },
        SO.logBadge(e.level),
        el('h2', { id: 'drawer-title' }, e.type),
        el('p', { class: 'quiet' }, `Lu dans le journal de ${m.name} par l'agent SentinelOps.`)),
      el('div', { class: 'dr-facts' },
        fact('Machine', el('a', { href: `machine.html?id=${encodeURIComponent(e.machineId)}` }, m.name)),
        fact('Adresse IP', el('span', { class: 'code' }, m.ip || '—')),
        fact('Date', date.charAt(0).toUpperCase() + date.slice(1)),
        fact('Heure', d.toLocaleTimeString('fr-FR')),
        fact('Type', e.type),
        fact('Source', el('span', { class: 'code' }, e.source)),
        fact('Niveau du journal', LEVEL_LABEL[e.level]),
        fact('Occurrences', e.count > 1 ? `${e.count} événements identiques regroupés` : '1')),
      el('div', { class: 'dr-block' },
        el('div', { class: 'spread' },
          el('h3', null, 'Message complet'),
          el('button', { type: 'button', class: 'btn-ghost dr-copy', onclick: async () => {
            const ok = await SO.copyText(e.items.map((x) => `${SO.formatDate(x.at)}  ${x.message}`).join('\n'));
            SO.toast(ok ? 'Message copié.' : 'Copie impossible : sélectionnez le texte.');
          } }, SO.icon('copy', 15), 'Copier')),
        // Message venant de la machine : affiché comme du texte, jamais interprété.
        el('pre', { class: 'dr-msg' }, e.message),
        e.count > 1 ? el('details', { class: 'dr-burst' },
          el('summary', null, `Voir les ${e.count} occurrences`),
          el('ol', null, e.items.map((x) => el('li', null, el('time', null, d.toDateString() === new Date(x.at).toDateString() ? new Date(x.at).toLocaleTimeString('fr-FR') : SO.formatDate(x.at)), el('span', { class: 'code' }, x.message))))) : null),
      el('div', { class: 'dr-block' },
        el('h3', null, 'Alerte associée'),
        alert
          ? el('a', { class: `dr-alert sev-${alert.severity}`, href: `alerte.html?id=${encodeURIComponent(alert.id)}` },
              el('div', { class: 'dr-alert-top' }, SO.severityBadge(alert.severity), SO.statusBadge(alert.status)),
              el('strong', null, alert.title),
              el('span', { class: 'quiet' }, alert.description),
              el('span', { class: 'dr-alert-meta' }, `Détectée ${SO.stamp(new Date(alert.createdAt))}, ${plural(alert.occurrences, 'occurrence', 'occurrences')}`),
              el('span', { class: 'dr-alert-go' }, 'Ouvrir la fiche de l\'alerte'))
          : el('p', { class: 'dr-none' }, 'Cet événement n\'a déclenché aucune alerte. Il est conservé dans le journal pour l\'historique et les rapports.')),
      el('div', { class: 'dr-actions' },
        el('button', { type: 'button', class: 'btn', onclick: () => {
          clearAll(); inputs.machine.value = e.machineId; closeDrawer(); draw();
        } }, 'Événements de cette machine'),
        el('a', { class: 'btn btn-main', href: `machine.html?id=${encodeURIComponent(e.machineId)}` }, 'Voir la machine')));

    drawer.classList.add('is-open');
    drawer.setAttribute('aria-hidden', 'false');
    backdrop.classList.remove('hidden');
    requestAnimationFrame(() => backdrop.classList.add('is-open'));
    document.body.classList.add('has-drawer');
    document.querySelectorAll('.ev-row').forEach((r, j) => r.classList.toggle('is-open', j === i));
    drawer.focus();
  }
  function closeDrawer() {
    if (openIndex < 0) return;
    openIndex = -1;
    drawer.classList.remove('is-open');
    drawer.setAttribute('aria-hidden', 'true');
    backdrop.classList.remove('is-open');
    setTimeout(() => backdrop.classList.add('hidden'), 200);
    document.body.classList.remove('has-drawer');
    document.querySelectorAll('.ev-row.is-open').forEach((r) => r.classList.remove('is-open'));
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus();
  }
  backdrop.addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (ev) => {
    if (openIndex >= 0) {
      if (ev.key === 'Escape') closeDrawer();
      else if (ev.key === 'ArrowDown' && openIndex < rows.length - 1) { ev.preventDefault(); openDrawer(openIndex + 1); }
      else if (ev.key === 'ArrowUp' && openIndex > 0) { ev.preventDefault(); openDrawer(openIndex - 1); }
      else if (ev.key === 'Tab') {
        // Le focus reste dans le panneau tant qu'il est ouvert
        const f = [...drawer.querySelectorAll('a, button:not([disabled]), summary')];
        if (!f.length) return;
        if (ev.shiftKey && (document.activeElement === f[0] || document.activeElement === drawer)) { ev.preventDefault(); f[f.length - 1].focus(); }
        else if (!ev.shiftKey && document.activeElement === f[f.length - 1]) { ev.preventDefault(); f[0].focus(); }
      }
    } else if (ev.key === '/' && !/input|select|textarea/i.test(document.activeElement.tagName)) {
      ev.preventDefault();
      inputs.search.focus();
    }
  });

  /* ---------- Export CSV des événements filtrés ---------- */
  function exportCsv() {
    const list = filtered().sort((a, b) => new Date(b.at) - new Date(a.at));
    // Protection contre l'injection de formules dans un tableur (=, +, -, @)
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const head = ['Date', 'Heure', 'Machine', 'Adresse IP', 'Type', 'Source', 'Niveau du journal', 'Message', 'Alerte associée'];
    const lines = list.map((e) => {
      const m = machineOf(e.machineId);
      const a = alertOf(e);
      const d = new Date(e.at);
      return [d.toLocaleDateString('fr-FR'), d.toLocaleTimeString('fr-FR'), m.name, m.ip, e.type, e.source, LEVEL_LABEL[e.level], e.message, a ? `${a.title} (${SO.SEVERITY[a.severity].label})` : ''].map(cell).join(';');
    });
    const blob = new Blob([`﻿${[head.map(cell).join(';'), ...lines].join('\r\n')}`], { type: 'text/csv;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `sentinelops-evenements-${new Date().toISOString().slice(0, 10)}.csv` });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 0);
    SO.toast(`${plural(list.length, 'événement exporté', 'événements exportés')}.`);
  }

  /* ---------- Rendu général ---------- */
  function draw() {
    if (openIndex >= 0) closeDrawer();
    document.querySelectorAll('[data-level]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.level === level)));
    drawKpis();
    drawChart();
    drawChips();
    drawTable();
  }

  document.getElementById('clear-hour').addEventListener('click', () => { hour = null; shown = PAGE; draw(); });
  document.getElementById('more').addEventListener('click', () => { shown += PAGE; drawTable(); });
  document.getElementById('export').addEventListener('click', exportCsv);
  document.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => { level = b.dataset.level; shown = PAGE; draw(); }));
  Object.values(inputs).forEach((i) => i.addEventListener('input', () => { shown = PAGE; draw(); }));

  Promise.all([SO.api.getEvents(), SO.api.getMachines(), SO.api.getAlerts()]).then(([e, m, a]) => {
    events = e;
    machines = m;
    alerts = a;
    machines.forEach((x) => inputs.machine.append(el('option', { value: x.id }, x.name)));
    [...new Set(events.map((x) => x.type))].sort((x, y) => x.localeCompare(y, 'fr')).forEach((t) => inputs.type.append(el('option', { value: t }, t)));
    const fresh = SO.freshness(machines);
    const pill = document.getElementById('ev-fresh');
    pill.className = `fresh ${fresh.key}`;
    pill.textContent = fresh.key === 'ok' ? 'Collecte en direct' : fresh.label;
    // Arrivées directes : evenements.html?machine=..., ?niveau=erreur, ?alerte=1
    const pre = SO.param('machine');
    if (pre && machines.some((x) => x.id === pre)) inputs.machine.value = pre;
    const lv = SO.param('niveau');
    if (LEVELS.includes(lv)) level = lv;
    if (SO.param('alerte') === '1') inputs.onlyAlert.checked = true;
    draw();
  });
})();
