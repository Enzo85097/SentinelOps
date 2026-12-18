/* Liste des machines, en tableau ou en plan */
(function () {
  if (!SO.initLayout('machines')) return;
  const el = SO.el;
  const isAdmin = SO.session.user().role === 'admin';
  let rows = []; // { m, series, alerts, worst, state }
  let view = 'list';
  let total = 0;

  const inputs = {
    search: document.getElementById('search'),
    os: document.getElementById('filter-os'),
    state: document.getElementById('filter-state'),
    alerts: document.getElementById('filter-alerts'),
  };
  const sortSelect = document.getElementById('sort');
  const sortDirBtn = document.getElementById('sort-dir');

  /* ---------- Tri ---------- */
  // Sens par défaut : ce qui demande de l'attention en premier.
  const DEFAULT_DIR = { prio: 'asc', name: 'asc', state: 'desc', cpu: 'desc', ram: 'desc', disk: 'desc', signal: 'asc' };
  const STATE_RANK = { horsligne: 2, silencieux: 1, actif: 0 };
  const sort = { key: 'prio', dir: 'asc' };
  const sevRank = (r) => (r.worst ? SO.SEVERITY[r.worst].order : 9);
  const res = (r, k) => (r.m.online ? r.m[k] : -1); // hors ligne : sans mesure, en fin de liste
  const COMPARE = {
    prio: (a, b) => sevRank(a) - sevRank(b) || b.alerts.length - a.alerts.length,
    name: (a, b) => a.m.name.localeCompare(b.m.name, 'fr', { numeric: true }),
    state: (a, b) => STATE_RANK[a.state] - STATE_RANK[b.state],
    cpu: (a, b) => res(a, 'cpu') - res(b, 'cpu'),
    ram: (a, b) => res(a, 'ram') - res(b, 'ram'),
    disk: (a, b) => res(a, 'disk') - res(b, 'disk'),
    signal: (a, b) => new Date(a.m.lastSeen) - new Date(b.m.lastSeen),
  };
  const RESOURCE_KEYS = ['cpu', 'ram', 'disk'];
  function sorted(list) {
    const f = COMPARE[sort.key];
    const sign = sort.dir === 'asc' ? 1 : -1;
    const byName = (a, b) => a.m.name.localeCompare(b.m.name, 'fr', { numeric: true });
    return [...list].sort((a, b) => {
      // Tri par ressource : les machines sans mesure (hors ligne) restent toujours en fin de liste.
      if (RESOURCE_KEYS.includes(sort.key) && a.m.online !== b.m.online) return a.m.online ? -1 : 1;
      return sign * f(a, b) || byName(a, b);
    });
  }
  // Libellé du sens de tri, propre à chaque critère.
  const DIR_LABEL = {
    prio: { asc: 'Plus graves d\'abord', desc: 'Moins graves d\'abord' },
    name: { asc: 'De A à Z', desc: 'De Z à A' },
    state: { desc: 'Hors ligne d\'abord', asc: 'En ligne d\'abord' },
    cpu: { desc: 'Plus chargées d\'abord', asc: 'Moins chargées d\'abord' },
    ram: { desc: 'Plus chargées d\'abord', asc: 'Moins chargées d\'abord' },
    disk: { desc: 'Plus remplis d\'abord', asc: 'Moins remplis d\'abord' },
    signal: { asc: 'Plus anciens d\'abord', desc: 'Plus récents d\'abord' },
  };
  function setSort(key, dir) {
    sort.key = key;
    sort.dir = dir || DEFAULT_DIR[key];
    sortSelect.value = key;
    draw();
  }

  /* ---------- Filtres ---------- */
  function filtered() {
    const q = inputs.search.value.trim().toLowerCase();
    return rows.filter(({ m, alerts, state }) =>
      (!q || m.name.toLowerCase().includes(q) || m.ip.includes(q)) &&
      (!inputs.os.value || m.os === inputs.os.value) &&
      (!inputs.state.value ||
        (inputs.state.value === 'online' && m.online) ||
        (inputs.state.value === 'offline' && !m.online) ||
        (inputs.state.value === 'silencieux' && state === 'silencieux')) &&
      (!inputs.alerts.value || (inputs.alerts.value === 'yes') === alerts.length > 0));
  }
  const anyFilter = () => Object.values(inputs).some((i) => i.value);
  function resetFilters() {
    Object.values(inputs).forEach((i) => { i.value = ''; });
  }

  /* ---------- Cartes statistiques ---------- */
  const STATS = [
    { key: 'total', cls: 'is-total', icon: 'machine', label: 'Machines supervisées', apply: () => resetFilters() },
    { key: 'online', cls: 'is-ok', icon: 'online', label: 'En ligne', apply: () => { resetFilters(); inputs.state.value = 'online'; } },
    { key: 'offline', cls: 'is-off', icon: 'offline', label: 'Hors ligne', apply: () => { resetFilters(); inputs.state.value = 'offline'; } },
    { key: 'alerts', cls: 'is-alert', icon: 'bell', label: 'Avec une alerte ouverte', apply: () => { resetFilters(); inputs.alerts.value = 'yes'; } },
  ];
  function activeStat() {
    const v = { s: inputs.search.value, o: inputs.os.value, st: inputs.state.value, a: inputs.alerts.value };
    if (v.s || v.o) return null;
    if (v.st === 'online' && !v.a) return 'online';
    if (v.st === 'offline' && !v.a) return 'offline';
    if (!v.st && v.a === 'yes') return 'alerts';
    return null;
  }
  function drawStats() {
    const machines = rows.map((r) => r.m);
    const online = machines.filter((m) => m.online);
    const offline = machines.filter((m) => !m.online);
    const silent = rows.filter((r) => r.state === 'silencieux').length;
    const withAlert = rows.filter((r) => r.alerts.length);
    const crit = withAlert.filter((r) => r.worst === 'critique').length;
    const linux = machines.filter((m) => m.os === 'Linux').length;
    const values = {
      total: [machines.length, `${linux} Linux et ${machines.length - linux} Windows`],
      online: [online.length, silent ? `dont ${silent} silencieuse${silent > 1 ? 's' : ''}` : 'Toutes communiquent normalement'],
      offline: [offline.length, offline.length ? offline.map((m) => m.name).join(', ') : 'Aucune machine injoignable'],
      alerts: [withAlert.length, [crit && `dont ${crit} en critique`, offline.length && `${offline.length} hors ligne`].filter(Boolean).join(', ') || 'Aucune alerte critique'],
    };
    const active = activeStat();
    SO.render(document.getElementById('mstats'), STATS.map((s) => {
      const [n, sub] = values[s.key];
      return el('button', {
        type: 'button',
        class: `mstat ${s.cls}${n === 0 && s.key !== 'total' ? ' is-zero' : ''}${s.key === 'alerts' && crit ? ' has-crit' : ''}`,
        'aria-pressed': String(active === s.key),
        title: s.key === 'total' ? 'Afficher toutes les machines' : `Afficher seulement : ${s.label.toLowerCase()}`,
        onclick: () => { s.apply(); draw(); },
      },
      el('span', { class: 'mstat-icon' }, SO.icon(s.icon, 18)),
      el('span', { class: 'mstat-body' },
        el('span', { class: 'mstat-label' }, s.label),
        el('span', { class: 'mstat-num' }, n),
        el('span', { class: 'mstat-sub' }, sub)));
    }));
  }

  /* ---------- Actions ---------- */
  const href = {
    fiche: (m) => `machine.html?id=${encodeURIComponent(m.id)}`,
    alerts: (m) => `alertes.html?machine=${encodeURIComponent(m.id)}`,
    events: (m) => `evenements.html?machine=${encodeURIComponent(m.id)}`,
  };
  const go = (m) => { window.location.href = href.fiche(m); };

  function menuFor(m, button) {
    SO.actionMenu(button, [
      { label: 'Consulter la fiche', href: href.fiche(m) },
      { label: 'Voir ses alertes', href: href.alerts(m) },
      { label: 'Voir ses événements', href: href.events(m) },
      'sep',
      ...(isAdmin
        ? [
            { label: 'Modifier la configuration', onclick: () => SO.editMachine(m, reload) },
            m.online
              ? { label: 'Redémarrer l\'agent', onclick: () => SO.restartAgent(m, reload) }
              : { label: 'Redémarrer l\'agent', disabled: true, hint: 'Machine hors ligne : agent injoignable' },
            { label: 'Historique de supervision', onclick: () => SO.showSupervision(m) },
          ]
        : ['Modifier la configuration', 'Redémarrer l\'agent', 'Historique de supervision']
            .map((label) => ({ label, disabled: true, hint: 'Réservé aux administrateurs' }))),
    ]);
  }

  /* ---------- Rendu ---------- */
  function signalCell(m, state) {
    return el('td', { class: 'signal' },
      el('span', { class: state === 'actif' ? null : `signal-${state}` }, SO.timeAgo(m.lastSeen)),
      el('div', { class: 'faint' }, SO.fullStamp(m.lastSeen)));
  }

  function resourceCell(m, key) {
    const known = m.online;
    return el('td', null, SO.meter(m[key], {
      label: SO.RESOURCES[key],
      key,
      known,
      last: !known && key === 'disk' ? m.disk : null, // seul le disque garde une valeur connue après la coupure
      since: m.lastSeen,
    }));
  }

  function drawList(list) {
    SO.render(document.getElementById('machines-body'),
      list.length
        ? list.map(({ m, series, alerts, worst, state }) => el('tr', {
            class: `go${state === 'horsligne' ? ' is-offline' : ''}${worst === 'critique' ? ' is-critical' : ''}${state === 'silencieux' ? ' is-silent' : ''}`,
            onclick: (ev) => { if (!ev.target.closest('a, button, .meter, .nodata')) go(m); },
          },
          el('td', { class: 'sevcell' }, worst ? SO.sevBar(worst) : null),
          el('td', null,
            el('a', { href: href.fiche(m), class: 'mname', title: `Ouvrir la fiche de ${m.name}` }, m.name),
            el('div', { class: 'faint' }, el('span', { class: 'code' }, m.ip), `, ${m.osVersion}`)),
          el('td', null, SO.agentBadge(m)),
          el('td', null, el('div', { class: 'life-cell' }, SO.lifeline(series, { silentFrom: m.online ? null : m.lastSeen }))),
          resourceCell(m, 'cpu'),
          resourceCell(m, 'ram'),
          resourceCell(m, 'disk'),
          el('td', null, alerts.length
            ? el('a', { href: href.alerts(m), class: 'alert-cell', title: alerts.map((a) => `${SO.SEVERITY[a.severity].label} : ${a.title}`).join('\n') },
                SO.severityBadge(worst),
                alerts.length > 1 ? el('span', { class: 'faint' }, ` +${alerts.length - 1}`) : null)
            : el('span', { class: 'faint' }, 'Aucune')),
          signalCell(m, state),
          el('td', { class: 'td-actions' },
            el('button', {
              type: 'button',
              class: 'btn-ghost icon-btn',
              'aria-haspopup': 'menu',
              'aria-expanded': 'false',
              'aria-label': `Actions pour ${m.name}`,
              title: 'Actions',
              onclick: (ev) => { ev.stopPropagation(); menuFor(m, ev.currentTarget); },
            }, SO.icon('more', 18)))))
        : el('tr', null, el('td', { colspan: 10, class: 'empty' },
            'Aucune machine ne correspond. ',
            el('button', { type: 'button', class: 'linklike', onclick: () => { resetFilters(); draw(); } }, 'Effacer les filtres'))));
  }

  function drawPlan(list) {
    SO.render(document.getElementById('view-plan'),
      list.length
        ? list.map(({ m, series, worst }) => el('a', {
            class: `unit${worst ? ` has-${worst}` : ''}${m.online ? '' : ' is-off'}`,
            href: href.fiche(m),
          },
          el('div', { class: 'spread' }, el('span', { class: 'name' }, m.name), SO.agentBadge(m)),
          el('div', { class: 'meta' }, `${m.osVersion}, ${m.ip}`),
          SO.lifeline(series, { silentFrom: m.online ? null : m.lastSeen }),
          el('div', { class: 'unit-figures' },
            ...['cpu', 'ram', 'disk'].map((k) =>
              el('span', { title: m.online ? `${SO.RESOURCES[k]} : ${m[k]} %` : 'Aucune donnée' },
                m.online ? SO.levelChip(m[k], k, { compact: true }) : el('b', null, '—'), SO.RESOURCES[k])))))
        : el('p', { class: 'empty' }, 'Aucune machine ne correspond. Modifiez ou effacez les filtres.'));
  }

  function drawSortUi() {
    sortDirBtn.textContent = '';
    sortDirBtn.append(SO.icon('sort', 16), el('span', null, DIR_LABEL[sort.key][sort.dir]));
    document.querySelectorAll('th[data-sort]').forEach((th) => {
      const on = th.dataset.sort === sort.key;
      if (on) th.setAttribute('aria-sort', sort.dir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    });
  }

  function draw() {
    const list = sorted(filtered());
    document.getElementById('count').textContent =
      list.length === total ? `${total} machines` : `${list.length} ${list.length > 1 ? 'machines' : 'machine'} sur ${total}`;
    document.getElementById('reset').classList.toggle('hidden', !anyFilter());
    document.getElementById('view-list').classList.toggle('hidden', view !== 'list');
    document.getElementById('view-plan').classList.toggle('hidden', view !== 'plan');
    drawStats();
    drawSortUi();
    if (view === 'list') drawList(list); else drawPlan(list);
  }

  /* ---------- Événements de l'interface ---------- */
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
    view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  Object.values(inputs).forEach((i) => i.addEventListener('input', draw));
  document.getElementById('reset').addEventListener('click', () => { resetFilters(); draw(); inputs.search.focus(); });
  sortSelect.addEventListener('change', () => setSort(sortSelect.value));
  sortDirBtn.addEventListener('click', () => setSort(sort.key, sort.dir === 'asc' ? 'desc' : 'asc'));

  // En-têtes de colonnes triables : clic ou Entrée, un second clic inverse l'ordre.
  document.querySelectorAll('th[data-sort]').forEach((th) => {
    const label = th.textContent;
    th.textContent = '';
    th.append(el('button', {
      type: 'button',
      class: 'th-sort',
      title: `Trier par ${label.toLowerCase()}`,
      onclick: () => setSort(th.dataset.sort, sort.key === th.dataset.sort ? (sort.dir === 'asc' ? 'desc' : 'asc') : null),
    }, label, el('span', { class: 'th-arrow', 'aria-hidden': 'true' })));
  });

  /* ---------- Chargement ---------- */
  async function reload() {
    const [machines, alerts] = await Promise.all([SO.api.getMachines(), SO.api.getAlerts()]);
    const metrics = await Promise.all(machines.map((m) => SO.api.getMetrics(m.id)));
    const open = alerts.filter((a) => a.status !== 'resolue');
    const now = Date.now();
    total = machines.length;
    rows = machines.map((m, i) => {
      const mine = open.filter((a) => a.machineId === m.id)
        .sort((a, b) => SO.SEVERITY[a.severity].order - SO.SEVERITY[b.severity].order);
      return { m, series: metrics[i], alerts: mine, worst: mine.length ? mine[0].severity : null, state: SO.agentState(m, now) };
    });

    const online = machines.filter((m) => m.online).length;
    const withAlert = rows.filter((r) => r.alerts.length).length;
    document.getElementById('summary').textContent =
      `${online} machines sur ${machines.length} envoient leur signal de présence. ${withAlert} ont au moins une alerte ouverte.`;
    draw();
  }

  // Arrivée avec un filtre dans l'adresse : machines.html?etat=offline, ?alertes=yes
  const preState = SO.param('etat');
  if (preState && [...inputs.state.options].some((o) => o.value === preState)) inputs.state.value = preState;
  const preAlerts = SO.param('alertes');
  if (preAlerts && [...inputs.alerts.options].some((o) => o.value === preAlerts)) inputs.alerts.value = preAlerts;

  reload();
  // Actualisation toutes les 30 secondes, sans fermer un menu ou une fenêtre ouverts.
  setInterval(() => {
    if (!document.querySelector('.action-menu, .modal-backdrop')) reload();
  }, 30000);
})();
