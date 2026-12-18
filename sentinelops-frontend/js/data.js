/* =========================================================
   data.js — DONNÉES FICTIVES pour développer l'interface
   =========================================================
   Ce fichier sert uniquement tant que le serveur (API Python)
   n'existe pas. Quand l'API sera prête, on supprimera ce fichier
   et api.js appellera le vrai serveur avec fetch().
   Les identifiants sont volontairement non séquentiels, comme
   l'exige le cahier des charges (chapitre 5.2).
   ========================================================= */

window.SO = window.SO || {};

(function () {
  const now = Date.now();
  const ago = (minutes) => new Date(now - minutes * 60000).toISOString();

  const machines = [
    { id: 'm-7f3a9c', agentVersion: '1.4.2', interval: 30, name: 'SRV-WEB-01', ip: '192.168.10.11', os: 'Linux', osVersion: 'Ubuntu 22.04', online: true, lastSeen: ago(0.2), cpu: 94, ram: 71, disk: 58, services: [{ name: 'nginx', port: 443, ms: 18, active: true }, { name: 'ssh', port: 22, ms: 9, active: true }] },
    { id: 'm-2b81d4', agentVersion: '1.4.2', interval: 30, name: 'SRV-DB-01', ip: '192.168.10.12', os: 'Linux', osVersion: 'Debian 12', online: true, lastSeen: ago(0.3), cpu: 38, ram: 82, disk: 91, services: [{ name: 'postgresql', port: 5432, ms: 4, active: true }, { name: 'ssh', port: 22, ms: 7, active: true }] },
    { id: 'm-c94e17', agentVersion: '1.4.2', interval: 30, name: 'SRV-FILES', ip: '192.168.10.13', os: 'Windows', osVersion: 'Windows Server 2022', online: true, lastSeen: ago(0.4), cpu: 22, ram: 46, disk: 64, services: [{ name: 'LanmanServer', port: 445, ms: 6, active: false }, { name: 'WinRM', port: 5985, ms: 21, active: true }] },
    { id: 'm-5d02aa', agentVersion: '1.4.0', interval: 30, name: 'PC-COMPTA-02', ip: '192.168.20.42', os: 'Windows', osVersion: 'Windows 11', online: false, lastSeen: ago(12), cpu: 0, ram: 0, disk: 47, services: [{ name: 'Spooler', port: null, ms: 3, active: true }] },
    { id: 'm-e1b6f0', agentVersion: '1.4.2', interval: 30, name: 'PC-RH-01', ip: '192.168.20.31', os: 'Windows', osVersion: 'Windows 11', online: true, lastSeen: ago(0.1), cpu: 17, ram: 54, disk: 39, services: [{ name: 'Spooler', port: null, ms: 3, active: true }] },
    { id: 'm-9a47c3', agentVersion: '1.4.2', interval: 30, name: 'SRV-BACKUP', ip: '192.168.10.20', os: 'Linux', osVersion: 'Ubuntu 22.04', online: true, lastSeen: ago(0.2), cpu: 12, ram: 33, disk: 77, services: [{ name: 'cron', port: null, ms: 2, active: true }, { name: 'ssh', port: 22, ms: 8, active: true }] },
    { id: 'm-3cf815', agentVersion: '1.4.1', interval: 30, name: 'PC-DEV-04', ip: '192.168.20.55', os: 'Linux', osVersion: 'Fedora 39', online: true, lastSeen: ago(0.5), cpu: 63, ram: 68, disk: 52, services: [{ name: 'ssh', port: 22, ms: 11, active: true }] },
    { id: 'm-b70d2e', agentVersion: '1.3.8', interval: 30, name: 'PC-ACCUEIL', ip: '192.168.20.12', os: 'Windows', osVersion: 'Windows 10', online: true, lastSeen: ago(0.3), cpu: 9, ram: 41, disk: 30, services: [{ name: 'Spooler', port: null, ms: 3, active: true }] },
  ];

  /* Configuration modifiée par un administrateur (démo uniquement) :
     gardée dans la session du navigateur pour que toutes les pages restent cohérentes.
     En réel, le serveur enregistre la configuration et la renvoie à chaque appel. */
  try {
    const saved = JSON.parse(sessionStorage.getItem('so_machine_cfg') || '{}');
    machines.forEach((m) => {
      const c = saved[m.id];
      if (!c) return;
      if (typeof c.name === 'string') m.name = c.name;
      if (typeof c.location === 'string') m.location = c.location;
      if (Number.isFinite(c.interval)) m.interval = c.interval;
      if (Array.isArray(c.unmonitored)) m.services.forEach((sv) => { sv.monitored = !c.unmonitored.includes(sv.name); });
    });
  } catch (e) { /* stockage indisponible : on garde les valeurs par défaut */ }
  machines.forEach((m) => {
    m.location = m.location || '';
    m.services.forEach((sv) => { if (sv.monitored === undefined) sv.monitored = true; });
  });

  const users = [
    { id: 'u-41ac', username: 'admin', name: 'Administrateur principal', role: 'admin', active: true, lastLogin: ago(5) },
    { id: 'u-8e02', username: 'mmahouvi', name: 'Michael Mahouvi', role: 'operateur', active: true, lastLogin: ago(90) },
    { id: 'u-c7f1', username: 'akoua', name: 'Amon Koua', role: 'operateur', active: true, lastLogin: ago(300) },
    { id: 'u-19bd', username: 'jsaleng', name: 'Jephte Saleng', role: 'operateur', active: true, lastLogin: ago(1440) },
    { id: 'u-5a6e', username: 'elopez', name: 'Enzo Lopez', role: 'admin', active: true, lastLogin: ago(4320) },
  ];

  // Règles de détection : reprises du tableau du chapitre 4.4.
  const rules = [
    { id: 'r-cpu', name: 'Processeur saturé', condition: 'CPU > seuil pendant N collectes', threshold: 90, unit: '%', count: 3, severity: 'critique', enabled: true },
    { id: 'r-ram', name: 'Mémoire saturée', condition: 'RAM > seuil pendant N collectes', threshold: 90, unit: '%', count: 3, severity: 'elevee', enabled: true },
    { id: 'r-disk', name: 'Disque saturé', condition: 'Disque > seuil', threshold: 90, unit: '%', count: 1, severity: 'critique', enabled: true },
    { id: 'r-offline', name: 'Machine hors ligne', condition: 'Aucun signal depuis le délai', threshold: 300, unit: 's', count: 1, severity: 'elevee', enabled: true },
    { id: 'r-service', name: 'Service arrêté', condition: 'Service surveillé arrêté', threshold: null, unit: '', count: 1, severity: 'elevee', enabled: true },
    { id: 'r-ssh', name: 'Échecs de connexion répétés', condition: 'N échecs en 60 secondes', threshold: 5, unit: 'échecs', count: 1, severity: 'suspecte', enabled: true },
    { id: 'r-ip', name: 'Connexion inhabituelle', condition: 'IP hors liste autorisée', threshold: null, unit: '', count: 1, severity: 'verifier', enabled: true },
  ];

  const alerts = [
    { id: 'a-91f2c0', machineId: 'm-7f3a9c', ruleId: 'r-cpu', severity: 'critique', status: 'ouverte', title: 'Processeur saturé', description: 'Utilisation du processeur supérieure à 90 % pendant 3 collectes consécutives.', cause: 'Valeur mesurée : 94 %', createdAt: ago(6), lastSeen: ago(0.5), occurrences: 4, assignee: null },
    { id: 'a-4c7e11', machineId: 'm-2b81d4', ruleId: 'r-disk', severity: 'critique', status: 'acquittee', title: 'Disque saturé', description: 'Espace disque utilisé supérieur à 90 %.', cause: 'Valeur mesurée : 91 %', createdAt: ago(48), lastSeen: ago(1), occurrences: 12, assignee: null },
    { id: 'a-d03b9a', machineId: 'm-3cf815', ruleId: 'r-ssh', severity: 'suspecte', status: 'en_cours', title: 'Échecs de connexion répétés', description: '7 échecs de connexion SSH en 52 secondes depuis 192.168.20.199.', cause: '7 événements liés', createdAt: ago(25), lastSeen: ago(24), occurrences: 1, assignee: 'Michael Mahouvi' },
    { id: 'a-7ae540', machineId: 'm-5d02aa', ruleId: 'r-offline', severity: 'elevee', status: 'ouverte', title: 'Machine hors ligne', description: 'Aucun signal de présence depuis plus de 5 minutes (300 secondes).', cause: 'Dernier signal il y a 12 min', createdAt: ago(7), lastSeen: ago(0.5), occurrences: 1, assignee: null },
    { id: 'a-2f69d8', machineId: 'm-c94e17', ruleId: 'r-service', severity: 'elevee', status: 'ouverte', title: 'Service arrêté', description: 'Le service surveillé « LanmanServer » est passé à l\'état arrêté.', cause: 'Service : LanmanServer', createdAt: ago(33), lastSeen: ago(33), occurrences: 1, assignee: null },
    { id: 'a-b8c315', machineId: 'm-e1b6f0', ruleId: 'r-ip', severity: 'verifier', status: 'ouverte', title: 'Connexion inhabituelle', description: 'Connexion depuis l\'adresse 10.8.0.14, absente de la liste autorisée.', cause: 'Adresse : 10.8.0.14', createdAt: ago(70), lastSeen: ago(70), occurrences: 1, assignee: null },
    { id: 'a-60e4f7', machineId: 'm-2b81d4', ruleId: 'r-ram', severity: 'elevee', status: 'resolue', title: 'Mémoire saturée', description: 'Utilisation de la mémoire supérieure à 90 % pendant 3 collectes consécutives.', cause: 'Valeur mesurée : 93 %', createdAt: ago(1500), lastSeen: ago(1460), occurrences: 6, assignee: 'Amon Koua' },
    { id: 'a-e5a2b6', machineId: 'm-9a47c3', ruleId: 'r-service', severity: 'elevee', status: 'resolue', title: 'Service arrêté', description: 'Le service surveillé « cron » est passé à l\'état arrêté.', cause: 'Service : cron', createdAt: ago(2900), lastSeen: ago(2900), occurrences: 1, assignee: 'Jephte Saleng' },
  ];

  // Historique non modifiable de chaque alerte (chapitre 4.5).
  const alertHistory = {
    'a-91f2c0': [
      { at: ago(6), who: 'Moteur de détection', action: 'Alerte créée', from: null, to: 'ouverte' },
    ],
    'a-4c7e11': [
      { at: ago(48), who: 'Moteur de détection', action: 'Alerte créée', from: null, to: 'ouverte' },
      { at: ago(40), who: 'Administrateur principal', action: 'Alerte acquittée', from: 'ouverte', to: 'acquittee' },
    ],
    'a-d03b9a': [
      { at: ago(25), who: 'Moteur de détection', action: 'Alerte créée', from: null, to: 'ouverte' },
      { at: ago(22), who: 'Michael Mahouvi', action: 'Alerte acquittée', from: 'ouverte', to: 'acquittee' },
      { at: ago(20), who: 'Michael Mahouvi', action: 'Prise en charge', from: 'acquittee', to: 'en_cours' },
      { at: ago(15), who: 'Michael Mahouvi', action: 'Note', comment: 'Adresse source interne inconnue. Vérification en cours avec l\'équipe réseau.' },
    ],
    'a-60e4f7': [
      { at: ago(1500), who: 'Moteur de détection', action: 'Alerte créée', from: null, to: 'ouverte' },
      { at: ago(1490), who: 'Amon Koua', action: 'Alerte acquittée', from: 'ouverte', to: 'acquittee' },
      { at: ago(1485), who: 'Amon Koua', action: 'Prise en charge', from: 'acquittee', to: 'en_cours' },
      { at: ago(1460), who: 'Amon Koua', action: 'Alerte résolue', from: 'en_cours', to: 'resolue', comment: 'Requête SQL mal optimisée qui chargeait toute une table en mémoire. Index ajouté, mémoire revenue à 60 %.' },
    ],
    'a-e5a2b6': [
      { at: ago(2900), who: 'Moteur de détection', action: 'Alerte créée', from: null, to: 'ouverte' },
      { at: ago(2890), who: 'Jephte Saleng', action: 'Alerte acquittée', from: 'ouverte', to: 'acquittee' },
      { at: ago(2885), who: 'Jephte Saleng', action: 'Prise en charge', from: 'acquittee', to: 'en_cours' },
      { at: ago(2860), who: 'Jephte Saleng', action: 'Alerte résolue', from: 'en_cours', to: 'resolue', comment: 'Service arrêté après une mise à jour. Redémarré et activé au démarrage.' },
    ],
  };

  // Événements normalisés : date, machine, type, source, gravité, message (chapitre 4.3).
  const events = [];
  const pushEvent = (minutes, machineId, type, source, level, message) =>
    events.push({ id: `e-${events.length + 1000}`, at: ago(minutes), machineId, type, source, level, message });

  pushEvent(2, 'm-b70d2e', 'Connexion réussie', 'Security', 'information', 'Ouverture de session réussie pour accueil depuis la console locale.');
  pushEvent(9, 'm-9a47c3', 'Sauvegarde terminée', 'cron', 'information', 'Sauvegarde quotidienne de la base terminée (12,4 Go).');
  pushEvent(17, 'm-7f3a9c', 'Système', 'kernel', 'avertissement', 'CPU0: Core temperature above threshold, cpu clock throttled');
  pushEvent(41, 'm-e1b6f0', 'Mise à jour', 'WindowsUpdate', 'information', 'Installation réussie : mise à jour de sécurité KB5032190.');
  for (let i = 0; i < 7; i++) {
    pushEvent(25 + i * 0.12, 'm-3cf815', 'Connexion échouée', 'sshd', 'avertissement', `Échec d'authentification pour l'utilisateur root depuis 192.168.20.199 port ${51200 + i}`);
  }
  pushEvent(33, 'm-c94e17', 'Arrêt de service', 'Service Control Manager', 'erreur', 'Le service Serveur (LanmanServer) s\'est arrêté de façon inattendue.');
  pushEvent(70, 'm-e1b6f0', 'Connexion réussie', 'Security', 'information', 'Ouverture de session réussie pour rh.dupont depuis 10.8.0.14.');
  pushEvent(95, 'm-7f3a9c', 'Connexion réussie', 'sshd', 'information', 'Accepted publickey for deploy from 192.168.10.5');
  pushEvent(130, 'm-9a47c3', 'Redémarrage', 'kernel', 'information', 'Système redémarré après mise à jour du noyau.');
  pushEvent(160, 'm-b70d2e', 'Connexion réussie', 'Security', 'information', 'Ouverture de session réussie pour accueil depuis la console locale.');
  // SRV-DB-01 : historique sur 7 jours, cohérent avec ses alertes (disque à 91 %, mémoire saturée hier)
  pushEvent(18, 'm-2b81d4', 'Connexion réussie', 'sshd', 'information', 'Accepted publickey for backup from 192.168.10.20 port 41822');
  pushEvent(48, 'm-2b81d4', 'Espace disque', 'kernel', 'erreur', 'EXT4-fs warning (device sda1): 91 % used, space almost full');
  pushEvent(95, 'm-2b81d4', 'Base de données', 'postgresql', 'information', 'checkpoint complete: wrote 1824 buffers (11.1%)');
  pushEvent(210, 'm-2b81d4', 'Espace disque', 'kernel', 'avertissement', 'EXT4-fs warning (device sda1): 88 % used');
  pushEvent(360, 'm-2b81d4', 'Base de données', 'postgresql', 'avertissement', 'automatic vacuum of table "public.events": elapsed 41.2 s');
  pushEvent(600, 'm-2b81d4', 'Connexion réussie', 'sshd', 'information', 'Accepted publickey for admin from 192.168.10.5 port 50311');
  pushEvent(1380, 'm-2b81d4', 'Base de données', 'postgresql', 'information', 'pg_dump started by user backup');
  pushEvent(1462, 'm-2b81d4', 'Base de données', 'postgresql', 'information', 'CREATE INDEX idx_events_machine completed in 12.8 s');
  pushEvent(1503, 'm-2b81d4', 'Mémoire', 'kernel', 'avertissement', 'postgres: memory usage 93 %, swap in use (1.2 GB)');
  pushEvent(2880, 'm-2b81d4', 'Redémarrage', 'kernel', 'information', 'Système redémarré après mise à jour du noyau.');
  pushEvent(4300, 'm-2b81d4', 'Connexion échouée', 'sshd', 'avertissement', 'Failed password for postgres from 192.168.20.77 port 50122');
  pushEvent(8000, 'm-2b81d4', 'Mise à jour', 'apt', 'information', 'Mise à jour de postgresql-15 (15.4 vers 15.5) installée.');
  // Message piégé volontairement : il doit s'afficher comme du TEXTE, sans exécuter le script.
  pushEvent(240, 'm-3cf815', 'Connexion échouée', 'sshd', 'avertissement', 'Invalid user <script>alert("xss")</script> from 192.168.20.199');
  pushEvent(300, 'm-5d02aa', 'Connexion réussie', 'Security', 'information', 'Ouverture de session réussie pour compta.martin.');
  pushEvent(420, 'm-e1b6f0', 'Redémarrage', 'Kernel-Power', 'information', 'Le système a redémarré.');

  const audit = [
    { at: ago(5), who: 'admin', action: 'Connexion réussie', target: '—', ip: '192.168.10.5' },
    { at: ago(10), who: 'admin', action: 'Réactivation de compte', target: 'elopez', ip: '192.168.10.5' },
    { at: ago(40), who: 'admin', action: 'Changement de statut d\'alerte', target: 'a-4c7e11 : Ouverte → Acquittée', ip: '192.168.10.5' },
    { at: ago(60), who: 'inconnu', action: 'Connexion échouée', target: 'compte « root »', ip: '192.168.20.199' },
    { at: ago(180), who: 'admin', action: 'Modification de règle', target: 'Échecs de connexion répétés : seuil 6 → 5', ip: '192.168.10.5' },
    { at: ago(1440), who: 'admin', action: 'Enregistrement d\'agent', target: 'PC-ACCUEIL (m-b70d2e)', ip: '192.168.10.5' },
    { at: ago(2880), who: 'admin', action: 'Création de compte', target: 'jsaleng (Opérateur)', ip: '192.168.10.5' },
    { at: ago(4320), who: 'admin', action: 'Désactivation de compte', target: 'elopez', ip: '192.168.10.5' },
  ];

  /** Génère une série de mesures pour les graphiques (valeurs fictives mais réalistes). */
  function metricsFor(machine, points = 48, stepMinutes = 30) {
    /* Valeurs déterminées par l'INSTANT de la mesure (et non par la période affichée) :
       une mesure de 21:30 a la même valeur sur les graphiques 6 h, 24 h et 7 jours,
       donc les dépassements comptés concordent d'une période à l'autre. */
    const idSeed = machine.id.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    const noise = (bucket, salt) => {
      const v = Math.sin(idSeed * 12.9898 + bucket * 78.233 + salt * 37.719) * 43758.5453;
      return v - Math.floor(v);
    };
    const series = [];
    for (let i = points - 1; i >= 0; i--) {
      const minutesAgo = i * stepMinutes;
      const bucket = Math.round((now - minutesAgo * 60000) / 600000); // tranche de 10 minutes
      const progress = 1 - Math.min(1, minutesAgo / 1440);          // tendance sur les dernières 24 h
      const wave = (base, spread, salt) => Math.max(0, Math.min(100, base + (noise(bucket, salt) - 0.5) * spread));
      series.push({
        at: new Date(now - minutesAgo * 60000).toISOString(),
        cpu: machine.online || i > 0 ? wave((machine.cpu || 25) * (0.5 + progress * 0.5), 18, 1) : 0,
        ram: machine.online || i > 0 ? wave((machine.ram || 50) - 6 + progress * 6, 6, 2) : 0,
        disk: Math.min(100, machine.disk - 4 + progress * 4),
      });
    }
    // La dernière mesure est la valeur actuelle de la machine : graphiques,
    // barres et alertes affichent donc exactement les mêmes chiffres.
    const lastPoint = series[series.length - 1];
    if (machine.online) { lastPoint.cpu = machine.cpu; lastPoint.ram = machine.ram; }
    lastPoint.disk = machine.disk;
    // Valeurs entières, comme à l'écran : un dépassement compté est un dépassement affiché.
    series.forEach((p) => { p.cpu = Math.round(p.cpu); p.ram = Math.round(p.ram); p.disk = Math.round(p.disk); });
    return series;
  }

  /* Alertes de ressources alignées sur les mesures : une alerte « Processeur saturé »
     naît à la 3e collecte consécutive au-dessus du seuil (une collecte toutes les
     30 secondes), « Disque saturé » dès la 1re (règles ci-dessus). Les occurrences
     comptent les mesures du graphique (une par demi-heure) au-dessus du seuil. On recalcule donc sa date de création et ses occurrences à
     partir des mêmes mesures que les graphiques, pour que tout concorde. */
  const RESOURCE_RULE = { 'r-cpu': 'cpu', 'r-ram': 'ram', 'r-disk': 'disk' };
  alerts.filter((a) => a.status !== 'resolue' && RESOURCE_RULE[a.ruleId]).forEach((a) => {
    const key = RESOURCE_RULE[a.ruleId];
    const rule = rules.find((r) => r.id === a.ruleId);
    const series = metricsFor(machines.find((m) => m.id === a.machineId));
    let start = series.length;
    while (start > 0 && series[start - 1][key] > rule.threshold) start -= 1;
    const runLength = series.length - start;
    if (runLength < 1) return;
    const machine = machines.find((m) => m.id === a.machineId);
    // (au plus tard 6 minutes avant maintenant : le dépassement a commencé entre deux mesures du graphique)
    const born = new Date(Math.min(new Date(series[start].at).getTime() + (rule.count - 1) * machine.interval * 1000, now - 6 * 60000)).toISOString();
    const shift = new Date(born).getTime() - new Date(a.createdAt).getTime();
    a.createdAt = born;
    a.occurrences = runLength;
    a.cause = `Valeur mesurée : ${series[series.length - 1][key]} %`;
    (alertHistory[a.id] || []).forEach((h) => {
      // l'historique garde le même écart entre les étapes, sans précéder la création
      h.at = new Date(Math.max(new Date(born).getTime(), new Date(h.at).getTime() + shift)).toISOString();
    });
    // l'événement du journal qui accompagne la détection est daté du même instant
    const ev = events.find((e) => e.machineId === a.machineId && e.type === (key === 'disk' ? 'Espace disque' : key === 'ram' ? 'Mémoire' : '') && e.level === 'erreur');
    if (ev) ev.at = born;
  });
  events.sort((x, y) => new Date(y.at) - new Date(x.at));

  /* Lien alerte <-> événements : une alerte est déclenchée par des événements
     du journal (même machine, type correspondant, à quelques minutes d'écart).
     On garde ce lien pour ne pas afficher deux fois le même incident. */
  const SOURCE_TYPE = { 'r-ssh': 'Connexion échouée', 'r-service': 'Arrêt de service', 'r-ip': 'Connexion réussie', 'r-disk': 'Espace disque', 'r-ram': 'Mémoire' };
  alerts.forEach((a) => {
    const type = SOURCE_TYPE[a.ruleId];
    a.eventIds = [];
    if (!type) return;
    const t = new Date(a.createdAt).getTime();
    events.forEach((e) => {
      const te = new Date(e.at).getTime();
      if (e.machineId === a.machineId && e.type === type && Math.abs(te - t) <= 10 * 60000) {
        a.eventIds.push(e.id);
        e.alertId = a.id;
      }
    });
  });

  /* Changements de statut d'alerte faits pendant la démonstration : gardés dans
     la session du navigateur pour que le tableau de bord, la liste des alertes
     et la fiche machine affichent le même statut. En réel : base de données. */
  try {
    const st = JSON.parse(sessionStorage.getItem('so_alert_state') || '{}');
    alerts.forEach((a) => {
      const c = st[a.id];
      if (!c) return;
      a.status = c.status;
      a.assignee = c.assignee;
      alertHistory[a.id] = c.history;
    });
  } catch (e) { /* stockage indisponible */ }

  /* Historique de supervision de chaque agent (inscription, pertes de contact,
     redémarrages, changements de configuration). Les actions faites pendant
     la démonstration s'ajoutent depuis la session du navigateur. */
  const supervision = [];
  const sup = (minutes, machineId, who, action, detail) => supervision.push({ at: ago(minutes), machineId, who, action, detail });
  machines.forEach((m, i) => {
    sup(43200 - i * 1440, m.id, 'admin', 'Agent enregistré', `Agent SentinelOps installé sur ${m.ip}.`);
    sup(10080 - i * 300, m.id, 'Agent', 'Agent mis à jour', `Version ${m.agentVersion} installée.`);
  });
  sup(2880, 'm-2b81d4', 'Agent', 'Communication rétablie', 'Signal reçu de nouveau après le redémarrage du système (coupure de 3 min).');
  sup(2883, 'm-2b81d4', 'Serveur', 'Communication perdue', 'Aucun signal pendant le redémarrage planifié.');
  sup(1440, 'm-b70d2e', 'admin', 'Enregistrement confirmé', 'Agent ajouté à la supervision.');
  sup(7, 'm-5d02aa', 'Serveur', 'Machine déclarée hors ligne', 'Aucun signal depuis plus de 5 minutes : alerte « Machine hors ligne » créée.');
  sup(12, 'm-5d02aa', 'Serveur', 'Communication perdue', 'Dernier signal reçu de l\'agent.');
  try {
    JSON.parse(sessionStorage.getItem('so_supervision') || '[]').forEach((x) => supervision.push(x));
  } catch (e) { /* stockage indisponible */ }

  /* Seuils d'alerte des ressources : repris des règles de détection, pour que les
     couleurs, les graphiques et les alertes utilisent exactement les mêmes valeurs. */
  const ruleBy = (id) => rules.find((r) => r.id === id);
  SO.THRESHOLDS = { cpu: ruleBy('r-cpu').threshold, ram: ruleBy('r-ram').threshold, disk: ruleBy('r-disk').threshold };
  SO.AGENT.offlineAfter = ruleBy('r-offline').threshold;

  SO.mock = { machines, users, rules, alerts, alertHistory, events, audit, metricsFor, supervision };
})();
