/* Liste des alertes */
(function () {
  if (!SO.initLayout('alertes')) return;
  const el = SO.el;
  let alerts = [];
  let machines = [];
  let status = 'todo';

  const inputs = {
    search: document.getElementById('search'),
    severity: document.getElementById('filter-severity'),
    machine: document.getElementById('filter-machine'),
    period: document.getElementById('filter-period'),
    sort: document.getElementById('sort'),
  };
  const machineName = (id) => (machines.find((m) => m.id === id) || {}).name || id;

  const STATUS_FILTERS = {
    todo: (a) => a.status === 'ouverte' || a.status === 'acquittee',
    en_cours: (a) => a.status === 'en_cours',
    resolue: (a) => a.status === 'resolue',
    all: () => true,
  };

  function draw() {
    const q = inputs.search.value.trim().toLowerCase();
    const list = alerts
      .filter(STATUS_FILTERS[status])
      .filter((a) =>
        (!q || a.title.toLowerCase().includes(q) || machineName(a.machineId).toLowerCase().includes(q)) &&
        (!inputs.severity.value || a.severity === inputs.severity.value) &&
        (!inputs.machine.value || a.machineId === inputs.machine.value) &&
        (!inputs.period.value || Date.now() - new Date(a.createdAt) <= Number(inputs.period.value) * 86400000))
      .sort(inputs.sort.value === 'date'
        ? (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
        : (a, b) => SO.SEVERITY[a.severity].order - SO.SEVERITY[b.severity].order || new Date(b.createdAt) - new Date(a.createdAt));

    document.getElementById('count').textContent = `${list.length} ${list.length > 1 ? 'alertes' : 'alerte'}`;

    SO.render(document.getElementById('alerts-body'),
      list.length
        ? list.map((a) => el('tr', { class: 'go', onclick: () => { window.location.href = `alerte.html?id=${encodeURIComponent(a.id)}`; } },
            el('td', { class: 'sevcell' }, SO.sevBar(a.severity)),
            el('td', null, SO.severityBadge(a.severity)),
            el('td', null,
              el('a', { href: `alerte.html?id=${encodeURIComponent(a.id)}` }, el('strong', null, a.title)),
              el('div', { class: 'faint' }, `${machineName(a.machineId)}, ${a.cause.toLowerCase()}`)),
            el('td', null, SO.statusBadge(a.status)),
            el('td', { class: 'quiet' }, SO.formatDate(a.createdAt)),
            el('td', { class: 'quiet' }, SO.timeAgo(a.lastSeen)),
            el('td', { class: 'num' }, a.occurrences),
            el('td', null, a.assignee || el('span', { class: 'faint' }, 'Personne'))))
        : el('tr', null, el('td', { colspan: 8, class: 'empty' },
            status === 'todo' ? 'Rien à traiter pour le moment.' : 'Aucune alerte ne correspond à ces filtres.')));
  }

  document.querySelectorAll('[data-status]').forEach((b) => b.addEventListener('click', () => {
    status = b.dataset.status;
    document.querySelectorAll('[data-status]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    draw();
  }));
  Object.values(inputs).forEach((i) => i.addEventListener('input', draw));

  Promise.all([SO.api.getAlerts(), SO.api.getMachines()]).then(([a, m]) => {
    alerts = a;
    machines = m;
    machines.forEach((x) => inputs.machine.append(el('option', { value: x.id }, x.name)));
    // Arrivée depuis l'accueil : alertes.html?gravite=critique
    const sev = SO.param('gravite');
    if (sev && SO.SEVERITY[sev]) inputs.severity.value = sev;
    // Arrivée depuis la page Machines : alertes.html?machine=m-7f3a9c
    const mid = SO.param('machine');
    if (mid && machines.some((x) => x.id === mid)) inputs.machine.value = mid;
    // Nombre d'alertes dans chaque onglet
    document.querySelectorAll('[data-status]').forEach((b) => {
      b.append(el('span', { class: 'faint' }, ` ${alerts.filter(STATUS_FILTERS[b.dataset.status]).length}`));
    });
    draw();
  });
})();
