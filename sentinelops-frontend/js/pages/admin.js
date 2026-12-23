/* Administration : règles, comptes, agents, journal d'audit.
   Le serveur vérifiera aussi le rôle à chaque requête : masquer cette
   page à l'opérateur ne suffit pas (chapitre 5.2). */
(function () {
  if (!SO.initLayout('admin', { adminOnly: true })) return;
  const el = SO.el;

  /* ----- Onglets ----- */
  const tabs = document.querySelectorAll('[role="tab"]');
  tabs.forEach((tab) => tab.addEventListener('click', () => {
    tabs.forEach((t) => t.setAttribute('aria-selected', String(t === tab)));
    document.querySelectorAll('[role="tabpanel"]').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${tab.dataset.tab}`));
    if (tab.dataset.tab === 'audit') loadAudit();
  }));

  /* ----- Règles, écrites comme des phrases -----
     {t} = champ du seuil, {n} = champ du nombre de collectes */
  const SENTENCES = {
    'r-cpu': 'Alerter quand le processeur dépasse {t} % pendant {n} collectes de suite.',
    'r-ram': 'Alerter quand la mémoire dépasse {t} % pendant {n} collectes de suite.',
    'r-disk': 'Alerter quand le disque dépasse {t} %.',
    'r-offline': 'Alerter quand une machine n\'envoie plus de signal depuis {t} secondes.',
    'r-service': 'Alerter quand un service surveillé s\'arrête.',
    'r-ssh': 'Alerter quand une machine reçoit {t} échecs de connexion en 60 secondes.',
    'r-ip': 'Alerter quand une connexion vient d\'une adresse absente de la liste autorisée.',
  };

  SO.api.getRules().then((rules) => {
    SO.render(document.getElementById('rules'), rules.map((r) => {
      const t = el('input', { type: 'number', min: 1, max: r.unit === '%' ? 100 : 3600, value: r.threshold, 'aria-label': `Seuil, ${r.name}` });
      const n = el('input', { type: 'number', min: 1, max: 20, value: r.count, 'aria-label': `Nombre de collectes, ${r.name}` });
      const enabled = el('input', { type: 'checkbox' });
      enabled.checked = r.enabled;

      // Construit la phrase en remplaçant {t} et {n} par les champs.
      const parts = SENTENCES[r.id].split(/(\{t\}|\{n\})/);
      const sentence = el('p', { class: 'sentence' }, parts.map((part) => (part === '{t}' ? t : part === '{n}' ? n : part)));

      const item = el('li', { class: r.enabled ? null : 'off' },
        SO.sevBar(r.severity),
        el('div', null, el('div', { class: 'rule-name' }, r.name), sentence),
        el('div', { class: 'controls' },
          SO.severityBadge(r.severity),
          el('label', { class: 'switch' }, enabled, 'Active'),
          el('button', {
            type: 'button',
            onclick: async () => {
              const changes = { enabled: enabled.checked };
              if (SENTENCES[r.id].includes('{t}')) changes.threshold = Number(t.value);
              if (SENTENCES[r.id].includes('{n}')) changes.count = Number(n.value);
              try {
                await SO.api.updateRule(r.id, changes);
                SO.toast(`Règle « ${r.name} » enregistrée`);
              } catch (error) {
                SO.toast(error.message);
              }
            },
          }, 'Enregistrer')));
      enabled.addEventListener('change', () => item.classList.toggle('off', !enabled.checked));
      return item;
    }));
  });

  /* ----- Comptes ----- */
  SO.api.getUsers().then((users) => {
    SO.render(document.getElementById('users-body'),
      users.map((u) => el('tr', null,
        el('td', null, el('strong', null, u.name)),
        el('td', { class: 'code' }, u.username),
        el('td', null, SO.ROLES[u.role]),
        el('td', null, el('span', { class: `state${u.active ? '' : ' off'}` }, u.active ? 'Actif' : 'Désactivé')),
        el('td', { class: 'quiet' }, SO.timeAgo(u.lastLogin)),
        el('td', null, el('button', {
          type: 'button',
          class: 'btn-ghost',
          onclick: async () => {
            const label = u.active ? 'Désactiver le compte' : 'Réactiver le compte';
            const ok = await SO.confirm({ title: label, text: `${u.name}, identifiant ${u.username}.`, confirmLabel: label });
            if (ok) SO.toast(`${u.active ? 'Compte désactivé' : 'Compte réactivé'} (démonstration)`);
          },
        }, u.active ? 'Désactiver' : 'Réactiver')))));
  });

  document.getElementById('add-user').addEventListener('click', () =>
    SO.toast('Le formulaire de création sera branché sur l\'API (mot de passe de 12 caractères minimum).'));

  /* ----- Agents ----- */
  SO.api.getMachines().then((machines) => {
    SO.render(document.getElementById('agents-body'),
      machines.map((m) => el('tr', null,
        el('td', null, el('strong', null, m.name)),
        el('td', { class: 'code' }, m.ip),
        el('td', null, m.osVersion),
        el('td', null, SO.onlineBadge(m.online)),
        el('td', { class: 'quiet' }, SO.timeAgo(m.lastSeen)),
        el('td', null, el('button', {
          type: 'button',
          class: 'btn-danger',
          onclick: async () => {
            const ok = await SO.confirm({
              title: 'Révoquer l\'agent',
              text: `Le jeton de l'agent de ${m.name} cessera immédiatement de fonctionner. La machine ne pourra plus envoyer de données tant qu'elle n'aura pas été réinscrite.`,
              confirmLabel: 'Révoquer',
            });
            if (ok) SO.toast(`Agent de ${m.name} révoqué (démonstration)`);
          },
        }, 'Révoquer')))));
  });

  document.getElementById('new-key').addEventListener('click', () => {
    // Démonstration : la vraie clé sera créée par le serveur.
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    const key = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    const box = document.getElementById('key-box');
    SO.render(box, el('p', { class: 'note' },
      'Clé d\'inscription, utilisable une seule fois : ', el('strong', { class: 'code' }, key),
      '. Donnez-la à l\'agent lors de son installation.'));
    box.classList.remove('hidden');
  });

  /* ----- Journal d'audit ----- */
  function loadAudit() {
    SO.api.getAudit().then((entries) => {
      SO.render(document.getElementById('audit-body'),
        entries.map((a) => el('tr', null,
          el('td', { class: 'quiet' }, SO.formatDate(a.at)),
          el('td', { class: 'code' }, a.who),
          el('td', null, a.action),
          el('td', null, a.target),
          el('td', { class: 'code' }, a.ip))));
    });
  }
})();
