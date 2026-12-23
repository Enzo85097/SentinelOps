/* =========================================================
   api.js — UNIQUE point de contact entre l'interface et le serveur
   =========================================================
   Toutes les pages passent par SO.api.xxx(). Aujourd'hui, ces
   fonctions lisent les données fictives de data.js. Quand le
   serveur sera prêt, il suffira de remplacer le corps de chaque
   fonction par un appel fetch() (exemple en commentaire), sans
   toucher aux pages.

   Rappel sécurité : les contrôles faits ici (transitions de statut,
   rôle administrateur...) ne servent qu'au confort de l'interface.
   Le VRAI contrôle sera fait par le serveur (chapitre 5.2).
   ========================================================= */

window.SO = window.SO || {};

(function () {
  const db = SO.mock;
  const clone = (x) => JSON.parse(JSON.stringify(x));
  // Simule le délai d'un appel réseau.
  const reply = (data) => new Promise((resolve) => setTimeout(() => resolve(clone(data)), 120));
  const fail = (message) => new Promise((_, reject) => setTimeout(() => reject(new Error(message)), 120));

  /* Exemple de version réelle (à utiliser plus tard) :
     async function request(path, options = {}) {
       const response = await fetch('/api/v1' + path, {
         credentials: 'include',             // envoie le cookie de session
         headers: {
           'Content-Type': 'application/json',
           'X-CSRF-Token': SO.session.csrf(), // protection CSRF (chapitre 5.6)
         },
         ...options,
       });
       if (response.status === 401) { window.location.href = 'index.html'; return; }
       if (!response.ok) throw new Error('Erreur ' + response.status);
       return response.json();
     }
  */

  // Transitions autorisées du cycle de vie d'une alerte (chapitre 4.5).
  const TRANSITIONS = {
    ouverte: ['acquittee'],
    acquittee: ['en_cours'],
    en_cours: ['resolue'],
    resolue: ['ouverte'], // réouverture : administrateur uniquement
  };

  const ACTION_LABELS = {
    acquittee: 'Alerte acquittée',
    en_cours: 'Prise en charge',
    resolue: 'Alerte résolue',
    ouverte: 'Alerte rouverte',
  };

  /* Démo : on garde dans la session du navigateur ce qui a été modifié, pour que
     toutes les pages restent cohérentes (en réel, le serveur s'en charge). */
  const store = (key, update) => {
    try {
      const value = JSON.parse(sessionStorage.getItem(key) || 'null');
      sessionStorage.setItem(key, JSON.stringify(update(value)));
    } catch (e) { /* stockage indisponible */ }
  };
  function saveAlert(a) {
    store('so_alert_state', (v) => ({ ...(v || {}), [a.id]: { status: a.status, assignee: a.assignee, history: db.alertHistory[a.id] || [] } }));
  }
  function logSupervision(machineId, action, detail, at = new Date()) {
    const entry = { at: at.toISOString(), machineId, who: SO.session.user().username, action, detail };
    db.supervision.push(entry);
    store('so_supervision', (v) => [...(v || []), entry]);
  }
  const requireAdmin = (what) => ((SO.session.user() || {}).role === 'admin' ? null : fail(`Action réservée aux administrateurs : ${what}.`));

  /* Journal d'audit (chapitre 5.7). Démo : les entrées ajoutées sont gardées dans la
     session du navigateur. En réel, le serveur les écrit et les horodate lui-même. */
  try {
    db.audit.unshift(...JSON.parse(sessionStorage.getItem('so_audit') || '[]').reverse());
  } catch (e) { /* stockage indisponible */ }
  function logAudit(who, action, target) {
    const entry = { at: new Date().toISOString(), who, action, target, ip: '192.168.10.5' };
    db.audit.unshift(entry);
    store('so_audit', (v) => [...(v || []), entry]);
  }

  /* Verrouillage après des échecs répétés (chapitre 5.1). Le compteur porte sur
     l'identifiant SAISI, qu'il existe ou non : un identifiant inconnu se comporte
     exactement comme un vrai compte. En réel : compteur tenu par le serveur, car
     celui-ci s'efface en vidant le stockage du navigateur. */
  const LOGIN = { maxFails: 5, lockMs: 5 * 60000 };
  const LOGIN_ERROR = `Identifiant ou mot de passe incorrect. Après ${LOGIN.maxFails} échecs de suite, la connexion est bloquée ${LOGIN.lockMs / 60000} minutes.`;
  const guard = {
    read() { try { return JSON.parse(localStorage.getItem('so_login_guard') || '{}') || {}; } catch (e) { return {}; } },
    write(v) { try { localStorage.setItem('so_login_guard', JSON.stringify(v)); } catch (e) { /* stockage indisponible */ } },
  };

  SO.api = {
    /* ----- Session ----- */
    login(username, password) {
      // Réel : request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
      const typed = String(username || '').trim().slice(0, 64);
      const key = `u:${typed.toLowerCase()}`;
      const all = guard.read();
      let state = all[key] || { fails: 0, until: 0 };
      if (state.until && state.until <= Date.now()) state = { fails: 0, until: 0 }; // verrouillage terminé
      const locked = state.until > Date.now();
      const user = db.users.find((u) => u.username === typed && u.active);
      // Démo : mot de passe « demo » pour tous les comptes. Message identique dans tous les cas (chapitre 5.1).
      if (locked || !user || password !== 'demo') {
        logAudit(typed || 'inconnu', 'Connexion échouée', locked ? 'compte verrouillé' : '—');
        if (!locked) {
          state.fails += 1;
          if (state.fails >= LOGIN.maxFails) {
            state.until = Date.now() + LOGIN.lockMs;
            logAudit(typed || 'inconnu', 'Verrouillage de compte', `${LOGIN.maxFails} échecs consécutifs`);
          }
          guard.write({ ...all, [key]: state });
        }
        return fail(LOGIN_ERROR);
      }
      delete all[key];
      guard.write(all);
      logAudit(user.username, 'Connexion réussie', '—');
      return reply({ name: user.name, username: user.username, role: user.role });
    },
    logout() {
      // Réel : request('/auth/logout', { method: 'POST' }), qui invalide la session côté serveur (chapitre 5.1)
      const user = SO.session.user();
      if (user) logAudit(user.username, 'Déconnexion', '—');
      SO.session.clear();
      return Promise.resolve(true);
    },

    /* ----- Machines ----- */
    getMachines() {
      // Réel : request('/machines')
      // Démo : on simule le signal de présence des agents en ligne (reçu il y a quelques secondes).
      db.machines.forEach((m) => {
        if (m.online) m.lastSeen = new Date(Date.now() - (3 + Math.random() * 25) * 1000).toISOString();
      });
      return reply(db.machines);
    },
    getMachine(id) {
      // Réel : request('/machines/' + encodeURIComponent(id))
      const m = db.machines.find((x) => x.id === id);
      return m ? reply(m) : fail('Machine introuvable.');
    },
    /** range : '6h', '24h' (par défaut) ou '7d', mêmes pas de mesure que la moyenne du parc. */
    getMetrics(id, range = '24h') {
      // Réel : request('/machines/' + encodeURIComponent(id) + '/metrics?range=' + range)
      const m = db.machines.find((x) => x.id === id);
      const cfg = { '6h': [36, 10], '24h': [48, 30], '7d': [56, 180] }[range] || [48, 30];
      return m ? reply(db.metricsFor(m, cfg[0], cfg[1])) : fail('Machine introuvable.');
    },
    /** Modifie la configuration d'une machine (administrateur uniquement). */
    updateMachine(id, { name, location, interval, unmonitored }) {
      // Réel : request('/machines/' + encodeURIComponent(id), { method: 'PATCH', body: JSON.stringify({ ... }) })
      const m = db.machines.find((x) => x.id === id);
      if (!m) return fail('Machine introuvable.');
      if (SO.session.user().role !== 'admin') return fail('Seul un administrateur peut modifier la configuration.');
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]{1,39}$/.test(name || '')) return fail('Nom invalide : 2 à 40 caractères, lettres, chiffres, point, tiret ou tiret bas.');
      if (db.machines.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return fail('Une autre machine porte déjà ce nom.');
      if (![10, 30, 60, 120].includes(interval)) return fail('Intervalle de collecte invalide.');
      if ((location || '').length > 80) return fail('La description est limitée à 80 caractères.');
      m.name = name;
      m.location = location || '';
      m.interval = interval;
      m.services.forEach((sv) => { sv.monitored = !unmonitored.includes(sv.name); });
      try {
        const saved = JSON.parse(sessionStorage.getItem('so_machine_cfg') || '{}');
        saved[id] = { name: m.name, location: m.location, interval: m.interval, unmonitored };
        sessionStorage.setItem('so_machine_cfg', JSON.stringify(saved));
      } catch (e) { /* stockage indisponible */ }
      logAudit(SO.session.user().username, 'Modification de configuration', `${m.name} (${m.id})`);
      logSupervision(id, 'Configuration modifiée', `Nom ${m.name}, collecte toutes les ${m.interval} s${unmonitored.length ? `, services non surveillés : ${unmonitored.join(', ')}` : ''}.`);
      return reply(m);
    },

    /** Redémarre l'agent SentinelOps d'une machine (administrateur, agent joignable). */
    restartAgent(id) {
      // Réel : request('/machines/' + encodeURIComponent(id) + '/agent/restart', { method: 'POST' })
      const denied = requireAdmin('redémarrer un agent');
      if (denied) return denied;
      const m = db.machines.find((x) => x.id === id);
      if (!m) return fail('Machine introuvable.');
      if (!m.online) return fail(`${m.name} est hors ligne : l'agent ne peut pas recevoir l'ordre de redémarrage. Vérifiez la machine sur place.`);
      logSupervision(id, 'Redémarrage de l\'agent demandé', 'Ordre envoyé par le serveur.', new Date(Date.now() - 4000));
      logSupervision(id, 'Agent redémarré', `Agent SentinelOps ${m.agentVersion} reconnecté, premier signal reçu.`);
      m.lastSeen = new Date().toISOString();
      logAudit(SO.session.user().username, 'Redémarrage d\'agent', `${m.name} (${m.id})`);
      return new Promise((resolve) => setTimeout(() => resolve(clone(m)), 900)); // le temps de la reconnexion
    },

    /**
     * Historique de supervision d'une machine (administrateur) : vie de l'agent
     * et cycle de vie de ses alertes, du plus récent au plus ancien.
     */
    getSupervision(id) {
      // Réel : request('/machines/' + encodeURIComponent(id) + '/supervision')
      const denied = requireAdmin('consulter l\'historique de supervision');
      if (denied) return denied;
      const m = db.machines.find((x) => x.id === id);
      if (!m) return fail('Machine introuvable.');
      const agent = db.supervision.filter((x) => x.machineId === id).map((x) => ({ ...x, kind: 'agent' }));
      const alerts = db.alerts.filter((a) => a.machineId === id).flatMap((a) =>
        (db.alertHistory[a.id] || [{ at: a.createdAt, who: 'Moteur de détection', action: 'Alerte créée' }])
          .map((h) => ({ at: h.at, who: h.who, action: h.action, detail: `${a.title}${h.comment ? ` : ${h.comment}` : ''}`, kind: 'alerte', alertId: a.id, severity: a.severity })));
      return reply([...agent, ...alerts].sort((a, b) => new Date(b.at) - new Date(a.at)));
    },

    /**
     * Moyenne du parc (machines en ligne) pour le processeur, la mémoire et le disque.
     * range : '6h' (une mesure toutes les 10 min), '24h' (toutes les 30 min), '7d' (toutes les 3 h).
     */
    getFleetMetrics(range = '24h') {
      // Réel : request('/metrics/fleet?range=' + range)
      const cfg = { '6h': [36, 10], '24h': [48, 30], '7d': [56, 180] }[range] || [48, 30];
      const series = db.machines.filter((m) => m.online).map((m) => db.metricsFor(m, cfg[0], cfg[1]));
      const avg = series[0].map((p, i) => ({
        at: p.at,
        cpu: series.reduce((s, x) => s + x[i].cpu, 0) / series.length,
        ram: series.reduce((s, x) => s + x[i].ram, 0) / series.length,
        disk: series.reduce((s, x) => s + x[i].disk, 0) / series.length,
      }));
      return reply(avg);
    },

    /* ----- Alertes ----- */
    getAlerts() {
      // Réel : request('/alerts')
      return reply(db.alerts);
    },
    getAlert(id) {
      // Réel : request('/alerts/' + encodeURIComponent(id))
      const a = db.alerts.find((x) => x.id === id);
      if (!a) return fail('Alerte introuvable.');
      return reply({ ...a, history: db.alertHistory[id] || [] });
    },
    changeAlertStatus(id, newStatus, comment) {
      // Réel : request('/alerts/' + id + '/status', { method: 'POST', body: JSON.stringify({ status: newStatus, comment }) })
      const a = db.alerts.find((x) => x.id === id);
      const user = SO.session.user();
      if (!a) return fail('Alerte introuvable.');
      if (!TRANSITIONS[a.status].includes(newStatus)) return fail('Transition non autorisée.');
      if (newStatus === 'resolue' && !String(comment || '').trim()) return fail('Un commentaire de résolution est obligatoire.');
      if (newStatus === 'ouverte' && user.role !== 'admin') return fail('Seul un administrateur peut rouvrir une alerte.');
      const history = (db.alertHistory[id] = db.alertHistory[id] || []);
      history.push({ at: new Date().toISOString(), who: user.name, action: ACTION_LABELS[newStatus], from: a.status, to: newStatus, comment: comment || undefined });
      if (newStatus === 'en_cours') a.assignee = user.name;
      logAudit(user.username, 'Changement de statut d\'alerte', `${a.id} : ${SO.STATUS[a.status].label} → ${SO.STATUS[newStatus].label}`);
      a.status = newStatus;
      saveAlert(a);
      return reply(a);
    },
    addAlertComment(id, comment) {
      // Réel : request('/alerts/' + id + '/comments', { method: 'POST', body: JSON.stringify({ comment }) })
      if (!String(comment || '').trim()) return fail('Le commentaire est vide.');
      const history = (db.alertHistory[id] = db.alertHistory[id] || []);
      history.push({ at: new Date().toISOString(), who: SO.session.user().name, action: 'Note', comment });
      const a = db.alerts.find((x) => x.id === id);
      if (a) saveAlert(a);
      return reply(true);
    },
    allowedTransitions(status) {
      return TRANSITIONS[status] || [];
    },

    /* ----- Événements ----- */
    getEvents() {
      // Réel : request('/events?limit=200')
      return reply(db.events);
    },

    /* ----- Rapports ----- */
    /**
     * Données d'un rapport (chapitre 4.7) : from et to au format AAAA-MM-JJ, jours inclus.
     * Seules les données de la période sont renvoyées. metrics est vide si aucune
     * mesure n'a été reçue sur la période.
     */
    generateReport(machineId, from, to) {
      // Réel : request('/reports/' + encodeURIComponent(machineId) + '?from=' + from + '&to=' + to)
      const m = db.machines.find((x) => x.id === machineId);
      if (!m) return fail('Machine introuvable.');
      const day = (v, end) => {
        const p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || '');
        if (!p) return null;
        const d = end ? new Date(+p[1], p[2] - 1, +p[3], 23, 59, 59, 999) : new Date(+p[1], p[2] - 1, +p[3]);
        return d.getMonth() === p[2] - 1 && d.getDate() === +p[3] ? d : null; // refuse le 31 février
      };
      const start = day(from);
      const end = day(to, true);
      if (!start || !end) return fail('Indiquez une date de début et une date de fin valides.');
      if (start > end) return fail('La date de début doit précéder la date de fin.');
      if (start > new Date()) return fail('La période demandée est dans le futur.');
      const inRange = (iso) => new Date(iso) >= start && new Date(iso) <= end;
      // Mesures toutes les 30 min sur les dernières 24 h, sinon toutes les 3 h sur 7 jours.
      const [points, step] = Date.now() - start <= 86400000 ? [48, 30] : [56, 180];
      const metrics = db.metricsFor(m, points, step)
        .filter((p) => inRange(p.at) && (m.online || new Date(p.at) <= new Date(m.lastSeen)));
      return reply({
        machine: m,
        from: start.toISOString(),
        to: end.toISOString(),
        metrics,
        metricsStep: step,
        thresholds: SO.THRESHOLDS,
        alerts: db.alerts.filter((a) => a.machineId === m.id && inRange(a.createdAt))
          .map((a) => ({ ...a, history: db.alertHistory[a.id] || [] })),
        events: db.events.filter((e) => e.machineId === m.id && inRange(e.at)),
        generatedBy: SO.session.user().name,
        generatedAt: new Date().toISOString(),
      });
    },

    /* ----- Administration (administrateur uniquement) ----- */
    getUsers() { return reply(db.users); },
    getRules() { return reply(db.rules); },
    updateRule(id, changes) {
      const r = db.rules.find((x) => x.id === id);
      if (!r) return fail('Règle introuvable.');
      // Seuls les champs prévus sont acceptés, dans leurs bornes (chapitre 5.5).
      const next = { enabled: r.enabled, threshold: r.threshold, count: r.count };
      const max = r.unit === '%' ? 100 : 3600;
      const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
      if ('threshold' in changes) {
        if (r.threshold === null || !isInt(changes.threshold, 1, max)) return fail(`Seuil invalide : un nombre entier de 1 à ${max}.`);
        next.threshold = changes.threshold;
      }
      if ('count' in changes) {
        if (!isInt(changes.count, 1, 20)) return fail('Nombre de collectes invalide : un nombre entier de 1 à 20.');
        next.count = changes.count;
      }
      if ('enabled' in changes) next.enabled = changes.enabled === true;
      // L'audit garde l'ancienne et la nouvelle valeur : un seuil relevé se voit (chapitre 4.4).
      const diff = [
        next.threshold !== r.threshold && `seuil ${r.threshold} → ${next.threshold}`,
        next.count !== r.count && `collectes ${r.count} → ${next.count}`,
        next.enabled !== r.enabled && (next.enabled ? 'activée' : 'désactivée'),
      ].filter(Boolean);
      Object.assign(r, next);
      if (diff.length) logAudit(SO.session.user().username, 'Modification de règle', `${r.name} : ${diff.join(', ')}`);
      return reply(r);
    },
    getAudit() { return reply(db.audit); },
  };

  /* ----- Contrôle d'accès : refus par défaut (chapitre 5.2) -----
     Toute fonction de SO.api exige une session, sauf celles de PUBLIC. Celles de
     ADMIN_ONLY exigent en plus le rôle administrateur. Une fonction ajoutée plus
     tard est donc protégée sans rien faire. Le serveur refera ces contrôles. */
  const PUBLIC = ['login', 'logout', 'allowedTransitions'];
  const ADMIN_ONLY = ['updateMachine', 'restartAgent', 'getSupervision', 'getUsers', 'updateRule', 'getAudit'];
  Object.keys(SO.api).filter((name) => !PUBLIC.includes(name)).forEach((name) => {
    const call = SO.api[name];
    SO.api[name] = (...args) => {
      const user = SO.session.user();
      if (!user) return fail('Session expirée. Reconnectez-vous.');
      if (ADMIN_ONLY.includes(name) && user.role !== 'admin') return fail('Action réservée aux administrateurs.');
      return call(...args);
    };
  });

  /* ----- Session de démonstration -----
     Ici on garde l'identifiant et l'heure de la dernière action dans sessionStorage.
     Le rôle n'est jamais lu dans le navigateur : il vient du compte, et un compte
     désactivé perd sa session. En production, la session sera un cookie HttpOnly
     posé par le serveur, inaccessible au JavaScript (chapitre 5.1). */
  SO.session = {
    idleMs: 15 * 60000, // fermeture après 15 minutes sans action de l'utilisateur
    user() {
      try {
        const s = JSON.parse(sessionStorage.getItem('so_user'));
        const age = Date.now() - s.seen;
        if (!(age >= 0 && age < SO.session.idleMs)) return null;
        const u = db.users.find((x) => x.username === s.username && x.active);
        return u ? { name: u.name, username: u.username, role: u.role } : null;
      } catch (e) { return null; }
    },
    save(user) {
      try { sessionStorage.setItem('so_user', JSON.stringify({ username: user.username, seen: Date.now() })); } catch (e) { /* stockage indisponible */ }
    },
    /** Action de l'utilisateur : repousse l'expiration. Ne ranime jamais une session expirée. */
    touch() {
      const user = SO.session.user();
      if (user) SO.session.save(user);
    },
    clear() {
      try { sessionStorage.removeItem('so_user'); } catch (e) { /* rien */ }
    },
  };
})();
