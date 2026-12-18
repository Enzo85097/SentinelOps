/* Rapports PDF (chapitre 4.7). Le PDF sera produit par le serveur Python ;
   ici on prépare la demande et on montre la page telle qu'elle sera imprimée. */
(function () {
  if (!SO.initLayout('rapports')) return;
  const el = SO.el;

  const form = document.getElementById('report-form');
  const select = document.getElementById('machine');
  const from = document.getElementById('from');
  const to = document.getElementById('to');
  const error = document.getElementById('form-error');

  const iso = (d) => d.toISOString().slice(0, 10);
  const today = new Date();
  to.value = iso(today);
  to.max = iso(today);
  from.value = iso(new Date(today.getTime() - 7 * 86400000));

  let machines = [];
  let alerts = [];
  let events = [];

  Promise.all([SO.api.getMachines(), SO.api.getAlerts(), SO.api.getEvents()]).then(([m, a, e]) => {
    machines = m; alerts = a; events = e;
    machines.forEach((x) => select.append(el('option', { value: x.id }, `${x.name} (${x.ip})`)));
    const pre = SO.param('machine');
    if (pre && machines.some((x) => x.id === pre)) { select.value = pre; form.requestSubmit(); }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.classList.add('hidden');
    if (from.value > to.value) {
      error.textContent = 'La date de début doit précéder la date de fin.';
      error.classList.remove('hidden');
      return;
    }

    const info = await SO.api.generateReport(select.value, from.value, to.value);
    const machine = machines.find((x) => x.id === select.value);
    const start = new Date(from.value);
    const end = new Date(`${to.value}T23:59:59`);
    const inRange = (d) => new Date(d) >= start && new Date(d) <= end;
    const mAlerts = alerts.filter((a) => a.machineId === machine.id && inRange(a.createdAt));
    const mEvents = SO.groupBursts(events.filter((e) => e.machineId === machine.id && inRange(e.at)).sort((a, b) => new Date(b.at) - new Date(a.at)));
    const metrics = await SO.api.getMetrics(machine.id);
    const avg = (k) => Math.round(metrics.reduce((s, p) => s + p[k], 0) / metrics.length);
    const max = (k) => Math.round(Math.max(...metrics.map((p) => p[k])));
    const day = (d) => d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

    const sheet = document.getElementById('sheet');
    sheet.classList.remove('sheet-placeholder');
    SO.render(sheet,
      el('div', { class: 'spread' },
        el('div', { class: 'row' }, SO.logo(22, '#16213e'), el('strong', { class: 'num' }, 'SentinelOps')),
        el('span', { class: 'faint' }, `Généré le ${SO.formatDate(info.generatedAt)} par ${info.generatedBy}`)),
      el('h2', { class: 'mt' }, `Rapport de supervision, ${machine.name}`),
      el('p', { class: 'quiet' }, `${machine.osVersion}, adresse ${machine.ip}. Période du ${day(start)} au ${day(end)}.`),
      el('h3', null, 'Ressources'),
      el('table', null,
        el('thead', null, el('tr', null, el('th', null, 'Ressource'), el('th', null, 'Moyenne'), el('th', null, 'Maximum'))),
        el('tbody', null, [['Processeur', 'cpu'], ['Mémoire', 'ram'], ['Disque', 'disk']].map(([label, k]) =>
          el('tr', null, el('td', null, label), el('td', null, `${avg(k)} %`), el('td', null, `${max(k)} %`))))),
      el('div', { class: 'mt' }, SO.lifeline(metrics, { silentFrom: machine.online ? null : machine.lastSeen })),
      el('h3', null, `Alertes (${mAlerts.length})`),
      mAlerts.length
        ? el('ul', null, mAlerts.map((a) => el('li', null,
            `${a.title}, gravité ${SO.SEVERITY[a.severity].label.toLowerCase()}, détectée le ${SO.formatDate(a.createdAt)}. Statut final : ${SO.STATUS[a.status].label.toLowerCase()}.`)))
        : el('p', { class: 'quiet' }, 'Aucune alerte sur la période.'),
      el('h3', null, `Événements importants (${mEvents.length})`),
      mEvents.length
        ? el('ul', null, mEvents.slice(0, 6).map((e) => el('li', null,
            `${SO.formatDate(e.at)}, ${e.type.toLowerCase()}${e.count > 1 ? ` (${e.count} fois)` : ''} : `, el('span', { class: 'code' }, e.message))))
        : el('p', { class: 'quiet' }, 'Aucun événement sur la période.'));
  });
})();
