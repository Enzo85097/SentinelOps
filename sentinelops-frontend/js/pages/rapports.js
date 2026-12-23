/* Rapports PDF (chapitre 4.7) : aperçu, puis téléchargement du PDF.
   Le contenu est calculé une seule fois (rapport.js) : l'aperçu et le PDF
   affichent les mêmes chiffres. */
(function () {
  if (!SO.initLayout('rapports')) return;
  const el = SO.el;

  const form = document.getElementById('report-form');
  const select = document.getElementById('machine');
  const from = document.getElementById('from');
  const to = document.getElementById('to');
  const error = document.getElementById('form-error');
  const download = document.getElementById('download');
  const sheet = document.getElementById('sheet');

  // Date locale (toISOString donnerait la veille entre minuit et 2 h du matin).
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const today = new Date();
  to.value = iso(today);
  to.max = from.max = iso(today);
  from.value = iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - 7));

  let report = null; // rapport affiché, celui que le bouton télécharge

  const placeholder = () => {
    sheet.classList.add('sheet-placeholder');
    SO.render(sheet, el('p', null, 'Choisissez une machine et une période, puis préparez l\'aperçu.'));
  };
  function reset() {
    report = null;
    download.disabled = true;
    placeholder();
  }
  function fail(message) {
    reset();
    error.textContent = message;
    error.classList.remove('hidden');
  }

  SO.api.getMachines().then((machines) => {
    machines.forEach((x) => select.append(el('option', { value: x.id }, `${x.name} (${x.ip})`)));
    const pre = SO.param('machine');
    if (pre && machines.some((x) => x.id === pre)) { select.value = pre; form.requestSubmit(); }
  }).catch((e) => fail(e.message));

  // Paramètres modifiés : l'ancien aperçu ne correspond plus, on ne peut plus le télécharger.
  form.addEventListener('input', () => { error.classList.add('hidden'); reset(); });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.classList.add('hidden');
    try {
      const next = SO.report.build(await SO.api.generateReport(select.value, from.value, to.value));
      drawPreview(next);
      report = next;
      download.disabled = false;
    } catch (e) {
      fail(e.message);
    }
  });

  download.addEventListener('click', () => {
    if (!report) return;
    let blob;
    try {
      blob = SO.report.toPdf(report).toBlob();
    } catch (e) {
      console.error(e);
      fail('Le PDF n\'a pas pu être créé. Préparez de nouveau l\'aperçu.');
      return;
    }
    const link = el('a', { href: URL.createObjectURL(blob), download: report.fileName });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    SO.toast(`Rapport ${report.fileName} téléchargé.`);
  });

  function drawPreview(r) {
    const table = (heads, rows) => el('div', { class: 'sheet-table' }, el('table', null,
      el('thead', null, el('tr', null, heads.map((h) => el('th', null, h)))),
      el('tbody', null, rows.map((cells) => el('tr', null, cells.map((c) => el('td', null, c)))))));

    sheet.classList.remove('sheet-placeholder');
    SO.render(sheet,
      el('div', { class: 'spread' },
        el('div', { class: 'row' }, SO.logo(22, '#16213e'), el('strong', { class: 'num' }, 'SentinelOps')),
        el('span', { class: 'faint' }, r.generated)),
      el('h2', { class: 'mt' }, `Rapport de supervision, ${r.machineName}`),
      el('p', { class: 'quiet' }, r.period),

      el('h3', null, 'Identité de la machine'),
      el('dl', { class: 'sheet-id' }, r.identity.map(([k, v]) => el('div', null, el('dt', null, k), el('dd', null, v)))),

      el('h3', null, 'Ressources'),
      el('p', { class: 'quiet' }, r.coverage),
      r.stats.length ? table(['Ressource', 'Moyenne', 'Minimum', 'Maximum', 'Au-dessus du seuil'],
        r.stats.map((s) => [s.label, s.avg, s.min, s.max, s.over ? `${s.over} mesure${s.over > 1 ? 's' : ''} (seuil ${s.threshold})` : `Jamais (seuil ${s.threshold})`])) : null,

      el('h3', null, `Alertes détectées (${r.alerts.length})`),
      r.alerts.length
        ? table(['Alerte', 'Gravité', 'Détectée le', 'Responsable', 'Statut final'], r.alerts.map((a) => [a.title, a.severity, a.createdAt, a.assignee, a.status]))
        : el('p', { class: 'quiet' }, 'Aucune alerte sur la période.'),

      r.alerts.length ? el('h3', null, 'Traitement des incidents') : null,
      r.alerts.map((a) => el('div', { class: 'sheet-incident' },
        el('strong', null, `${a.title}, ${a.createdAt}`),
        el('ul', null, a.history.length
          ? a.history.map((h) => el('li', null, `${h.at} : ${h.action}, par ${h.who}`, h.comment ? el('div', { class: 'quiet' }, `« ${h.comment} »`) : null))
          : el('li', { class: 'quiet' }, 'Aucune action enregistrée.')))),

      el('h3', null, `Événements importants (${r.events.length})`),
      r.events.length
        ? el('ul', null, r.events.map((e) => el('li', null,
            `${e.at}, ${e.type.toLowerCase()}${e.count > 1 ? ` (${e.count} fois)` : ''} : `, el('span', { class: 'code' }, e.message))))
        : el('p', { class: 'quiet' }, 'Aucun événement important sur la période.'));
  }
})();
