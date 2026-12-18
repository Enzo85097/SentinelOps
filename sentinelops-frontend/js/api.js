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
  const requireAdmin = (what) => (SO.session.user().role === 'admin' ? null : fail(`Action réservée aux administrateurs : ${what}.`));

  SO.api = {
    /* ----- Session ----- */
    login(username, password) {
      // Réel : request('/auth/login', { method: 'POST', body: JSON.stringify({ username, password }) })
      const user = db.users.find((u) => u.username === username && u.active);
      // Démo : mot de passe « demo » pour tous les comptes. Message identique dans tous les cas (chapitre 5.1).
      if (!user || password !== 'demo') return fail('Identifiant ou mot de passe incorrect.');
      return reply({ name: user.name, username: user.username, role: user.role });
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
      db.audit.unshift({ at: new Date().toISOString(), who: SO.session.user().username, action: 'Modification de configuration', target: `${m.name} (${m.id})`, ip: '192.168.10.5' });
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
      db.audit.unshift({ at: m.lastSeen, who: SO.session.user().username, action: 'Redémarrage d\'agent', target: `${m.name} (${m.id})`, ip: '192.168.10.5' });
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
      if (newStatus === 'resolue' && !comment) return fail('Un commentaire de résolution est obligatoire.');
      if (newStatus === 'ouverte' && user.role !== 'admin') return fail('Seul un administrateur peut rouvrir une alerte.');
      const history = (db.alertHistory[id] = db.alertHistory[id] || []);
      history.push({ at: new Date().toISOString(), who: user.name, action: ACTION_LABELS[newStatus], from: a.status, to: newStatus, comment: comment || undefined });
      if (newStatus === 'en_cours') a.assignee = user.name;
      a.status = newStatus;
      saveAlert(a);
      return reply(a);
    },
    addAlertComment(id, comment) {
      // Réel : request('/alerts/' + id + '/comments', { method: 'POST', body: JSON.stringify({ comment }) })
      if (!comment) return fail('Le commentaire est vide.');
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
    generateReport(machineId, from, to) {
      // Réel : window.location = '/api/v1/reports/' + machineId + '/pdf?from=' + from + '&to=' + to
      const m = db.machines.find((x) => x.id === machineId);
      if (!m) return fail('Machine introuvable.');
      return reply({ machine: m.name, from, to, generatedBy: SO.session.user().name, generatedAt: new Date().toISOString() });
    },

    /* ----- Administration (administrateur uniquement) ----- */
    getUsers() { return reply(db.users); },
    getRules() { return reply(db.rules); },
    updateRule(id, changes) {
      const r = db.rules.find((x) => x.id === id);
      if (!r) return fail('Règle introuvable.');
      Object.assign(r, changes);
      db.audit.unshift({ at: new Date().toISOString(), who: SO.session.user().username, action: 'Modification de règle', target: r.name, ip: '—' });
      return reply(r);
    },
    getAudit() { return reply(db.audit); },
  };

  /* ----- Session de démonstration -----
     Ici on garde l'utilisateur dans sessionStorage pour la démo.
     En production, la session sera un cookie HttpOnly posé par le
     serveur, inaccessible au JavaScript (chapitre 5.1). */
  SO.session = {
    user() {
      try { return JSON.parse(sessionStorage.getItem('so_user')); } catch (e) { return null; }
    },
    save(user) {
      try { sessionStorage.setItem('so_user', JSON.stringify(user)); } catch (e) { /* stockage indisponible */ }
    },
    clear() {
      try { sessionStorage.removeItem('so_user'); } catch (e) { /* rien */ }
    },
  };
})();
