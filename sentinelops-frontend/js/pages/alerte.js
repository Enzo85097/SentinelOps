/* Dossier d'une alerte : alerte.html?id=...
   Montre la prochaine action, le parcours de traitement avec les délais
   (détection, prise en charge, résolution : chapitre 4.5) et l'historique. */
(function () {
  const user = SO.initLayout('alertes');
  if (!user) return;
  const el = SO.el;
  const id = SO.param('id');

  const STAGES = ['ouverte', 'acquittee', 'en_cours', 'resolue'];
  const STAGE_NAMES = { ouverte: 'Détectée', acquittee: 'Acquittée', en_cours: 'Prise en charge', resolue: 'Résolue' };

  const ACTIONS = {
    acquittee: { label: 'Acquitter', confirm: 'Vous confirmez avoir pris connaissance de l\'alerte. Elle reste à traiter.', done: 'Alerte acquittée' },
    en_cours: { label: 'Prendre en charge', confirm: 'Vous devenez responsable du traitement de cette alerte.', done: 'Alerte prise en charge' },
    resolue: { label: 'Résoudre', done: 'Alerte résolue' },
    ouverte: { label: 'Rouvrir', confirm: 'L\'alerte repassera à l\'état ouverte. La première résolution reste dans l\'historique.', done: 'Alerte rouverte', adminOnly: true },
  };

  const duration = (ms) => {
    const min = Math.max(1, Math.round(ms / 60000));
    if (min < 60) return `${min} min`;
    const h = Math.floor(min / 60);
    const rest = min % 60;
    if (h < 24) return rest ? `${h} h ${rest} min` : `${h} h`;
    return `${Math.round(h / 24)} j`;
  };

  function fail(message) {
    const box = document.getElementById('error');
    box.textContent = message;
    box.classList.remove('hidden');
  }

  async function act(next) {
    let comment;
    if (next === 'resolue') {
      comment = await SO.confirm({
        title: 'Résoudre l\'alerte',
        text: 'Expliquez la cause trouvée et ce qui a été fait. Cette explication reste dans l\'historique.',
        confirmLabel: 'Résoudre',
        withComment: true,
        commentRequired: true,
        commentLabel: 'Cause et action menée',
      });
      if (comment === false) return;
    } else {
      const ok = await SO.confirm({ title: ACTIONS[next].label, text: ACTIONS[next].confirm, confirmLabel: ACTIONS[next].label });
      if (!ok) return;
    }
    try {
      await SO.api.changeAlertStatus(id, next, comment);
      SO.toast(ACTIONS[next].done);
      load();
    } catch (error) {
      fail(error.message);
    }
  }

  async function load() {
    if (!id) { fail('Aucune alerte indiquée dans l\'adresse. Revenez à la liste des alertes.'); return; }
    let alert, machines;
    try {
      [alert, machines] = await Promise.all([SO.api.getAlert(id), SO.api.getMachines()]);
    } catch (error) {
      fail(`${error.message} Revenez à la liste des alertes.`);
      document.getElementById('title').textContent = 'Alerte introuvable';
      return;
    }
    const machine = machines.find((m) => m.id === alert.machineId) || { id: alert.machineId, name: alert.machineId };

    /* ----- En-tête ----- */
    document.title = `${alert.title} — SentinelOps`;
    document.getElementById('crumb').textContent = `${alert.title} sur ${machine.name}`;
    document.getElementById('head-bar').className = `sev-bar ${alert.severity}`;
    SO.render(document.getElementById('head-tags'), SO.severityBadge(alert.severity, true), SO.statusBadge(alert.status));
    document.getElementById('title').textContent = `${alert.title} sur ${machine.name}`;
    document.getElementById('lede').textContent = alert.description;

    const next = SO.api.allowedTransitions(alert.status).filter((s) => !ACTIONS[s].adminOnly || user.role === 'admin');
    SO.render(document.getElementById('actions'),
      next.map((s) => el('button', { type: 'button', class: s === 'ouverte' ? 'btn-ghost' : 'btn-main', onclick: () => act(s) }, ACTIONS[s].label)),
      el('a', { class: 'btn', href: `machine.html?id=${encodeURIComponent(machine.id)}` }, 'Voir la machine'));

    /* ----- Parcours de traitement ----- */
    const history = alert.history;
    const reopen = [...history].reverse().find((h) => h.to === 'ouverte' && h.from);
    const cycleStart = reopen ? reopen.at : alert.createdAt;
    const when = {};
    when.ouverte = cycleStart;
    ['acquittee', 'en_cours', 'resolue'].forEach((s) => {
      const h = [...history].reverse().find((x) => x.to === s && new Date(x.at) >= new Date(cycleStart));
      if (h) when[s] = h.at;
    });
    const current = STAGES.indexOf(alert.status);

    SO.render(document.getElementById('stages'),
      STAGES.map((s, i) => {
        const prev = STAGES[i - 1];
        const state = when[s] ? (i === current && s !== 'resolue' ? 'current' : 'done') : 'todo';
        return el('div', { class: `stage ${s} ${state}` },
          el('div', { class: 'stage-name' }, STAGE_NAMES[s]),
          el('div', { class: 'stage-when' }, when[s] ? SO.formatDate(when[s]) : 'Pas encore'),
          when[s] && prev && when[prev]
            ? el('div', { class: 'stage-gap' }, `${duration(new Date(when[s]) - new Date(when[prev]))} après l'étape précédente`)
            : null);
      }));

    document.getElementById('duration').textContent = alert.status === 'resolue'
      ? `Traitée en ${duration(new Date(when.resolue) - new Date(cycleStart))}`
      : `Ouverte depuis ${duration(Date.now() - new Date(cycleStart))}`;

    /* ----- Historique (le plus récent en haut) ----- */
    SO.render(document.getElementById('history'),
      [...history].reverse().map((h) => el('li', null,
        el('div', null, el('time', { datetime: h.at }, SO.formatDate(h.at))),
        el('div', null,
          el('div', { class: 'act' }, h.action,
            h.from && h.to ? el('span', { class: 'quiet' }, `, de ${SO.STATUS[h.from].label.toLowerCase()} à ${SO.STATUS[h.to].label.toLowerCase()}`) : null),
          el('div', { class: 'actor' }, h.who),
          h.comment ? el('blockquote', null, h.comment) : null))));

    /* ----- Faits ----- */
    const fact = (k, v) => [el('dt', null, k), el('dd', null, v)];
    SO.render(document.getElementById('facts'),
      fact('Machine', el('a', { href: `machine.html?id=${encodeURIComponent(machine.id)}` }, machine.name)),
      fact('Description', alert.description),
      fact('Règle', alert.title),
      fact('Valeur mesurée', alert.cause.replace(/^Valeur mesurée : /, '')),
      fact('État actuel de la machine', el('div', { class: 'mini-meters' },
        el('div', null, el('span', { class: 'faint' }, 'Processeur'), SO.meter(machine.cpu, { label: 'Processeur', key: 'cpu', known: machine.online })),
        el('div', null, el('span', { class: 'faint' }, 'Mémoire'), SO.meter(machine.ram, { label: 'Mémoire', key: 'ram', known: machine.online })),
        el('div', null, el('span', { class: 'faint' }, 'Disque'), SO.meter(machine.disk, { label: 'Disque', key: 'disk', known: machine.online, last: machine.disk, since: machine.lastSeen })))),
      fact('Statut', SO.statusBadge(alert.status)),
      fact('Gravité', SO.SEVERITY[alert.severity].label),
      fact('Détectée le', SO.formatDate(alert.createdAt)),
      fact('Dernière fois', SO.formatDate(alert.lastSeen)),
      fact('Nombre de fois', String(alert.occurrences)),
      fact('Responsable', alert.assignee || 'Personne pour l\'instant'),
      fact('Identifiant', el('span', { class: 'code' }, alert.id)));
  }

  document.getElementById('comment-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const box = document.getElementById('comment');
    const text = box.value.trim();
    if (!text) { box.focus(); return; }
    try {
      await SO.api.addAlertComment(id, text);
      box.value = '';
      SO.toast('Note ajoutée à l\'historique');
      load();
    } catch (error) {
      fail(error.message);
    }
  });

  load();
})();
