/* Tests fonctionnels de l'interface (chapitre 12 du cahier des charges).
   Les pages sont ouvertes dans un cadre et pilotées comme par un utilisateur.
   Les données de démonstration du navigateur (clés « so_… ») sont mises de côté
   au départ et remises en place à la fin. */
(function () {
  const frame = document.getElementById('frame');
  const el = SO.el;
  const tests = [];
  const test = (id, name, expected, run) => tests.push({ id, name, expected, run });

  /* ---------- Outils ---------- */
  const assert = (ok, message) => { if (!ok) throw new Error(message); };
  const equal = (got, want, what) => assert(got === want, `${what} : « ${got} » au lieu de « ${want} »`);
  const win = () => frame.contentWindow;
  const doc = () => frame.contentDocument;
  const $ = (selector) => doc().querySelector(selector);
  const page = () => win().location.pathname.split('/').pop();
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  async function until(check, what, timeout = 6000) {
    const limit = Date.now() + timeout;
    while (Date.now() < limit) {
      try { const v = check(); if (v) return v; } catch (e) { /* page en cours de chargement */ }
      await wait(40);
    }
    throw new Error(`Délai dépassé : ${what}`);
  }
  async function open(path) {
    await new Promise((done) => { frame.addEventListener('load', done, { once: true }); frame.src = `../${path}`; });
  }
  const onPage = (name) => until(() => page() === name && doc().readyState === 'complete' && win().SO, `arrivée sur ${name}`);
  const clearDemo = () => [sessionStorage, localStorage].forEach((s) => Object.keys(s).filter((k) => k.startsWith('so_')).forEach((k) => s.removeItem(k)));
  function type(selector, value) {
    const input = $(selector);
    input.value = value;
    input.dispatchEvent(new (win().Event)('input', { bubbles: true }));
  }
  const button = (label, root = doc()) => [...root.querySelectorAll('button, a')].find((b) => b.textContent.trim() === label && b.offsetParent !== null);
  const click = async (label) => (await until(() => button(label), `bouton « ${label} »`)).click();
  const confirmModal = async (label) => (await until(() => $('.modal') && button(label, $('.modal')), `confirmation « ${label} »`)).click();
  async function submitLogin(username, password) {
    type('#username', username);
    type('#password', password);
    $('#login-submit').click();
  }
  async function login(username, path = 'dashboard.html') {
    sessionStorage.removeItem('so_user'); // ferme la session du compte précédent, sans effacer l'audit
    await open('index.html');
    await submitLogin(username, 'demo');
    await onPage('dashboard.html');
    if (path !== 'dashboard.html') await open(path);
  }
  async function loginError(username, password) {
    await submitLogin(username, password);
    await until(() => !$('#login-submit').disabled && !$('#login-error').classList.contains('hidden'), 'message d\'erreur');
    return $('#login-error').textContent;
  }
  async function refused(promise, what) {
    let result;
    try { result = await promise; } catch (e) { return e.message; }
    throw new Error(`${what} accepté : ${JSON.stringify(result).slice(0, 80)}`);
  }
  const PAGES = ['dashboard.html', 'machines.html', 'machine.html?id=m-7f3a9c', 'alertes.html', 'alerte.html?id=a-91f2c0', 'evenements.html', 'rapports.html', 'admin.html'];
  /** Contenu qui prouve que la page a fini de charger ses données. */
  const READY = { 'dashboard.html': '#prio li', 'machines.html': '#machines-body .mname', 'machine.html': '#services li', 'alertes.html': '#alerts-body .go', 'alerte.html': '#history li', 'evenements.html': '#events-body .ev-row', 'rapports.html': '#machine option', 'admin.html': '#rules li' };
  const loaded = (path) => until(() => $(READY[path.split('?')[0]]), `contenu de ${path}`);

  /* ---------- Authentification et contrôle d'accès ---------- */
  test('S1', 'Ouvrir chaque page sans être connecté', 'Renvoi vers la connexion', async () => {
    for (const p of PAGES) { await open(p); await onPage('index.html'); }
  });
  test('S1 bis', 'Appeler les fonctions de l\'API sans être connecté', 'Toutes refusées', async () => {
    await open('index.html');
    const api = win().SO.api;
    const names = Object.keys(api).filter((n) => !['login', 'logout', 'allowedTransitions'].includes(n));
    assert(names.length >= 15, 'fonctions de l\'API introuvables');
    for (const n of names) await refused(api[n]('m-7f3a9c', {}), n);
  });
  test('A1', 'Se connecter en administrateur puis en opérateur', 'Tableau de bord ; menu Administration visible pour l\'administrateur seulement', async () => {
    await login('admin');
    assert(await until(() => button('Administration'), 'menu Administration'), '');
    clearDemo();
    await login('mmahouvi');
    await until(() => button('Rapports'), 'menu');
    assert(!button('Administration'), 'menu Administration visible pour l\'opérateur');
  });
  test('A2', 'Se tromper d\'identifiant, puis de mot de passe', 'Même message dans les deux cas', async () => {
    await open('index.html');
    const unknown = await loginError('personne', 'demo');
    equal(await loginError('admin', 'mauvais'), unknown, 'message');
  });
  test('S3', 'Enchaîner 5 mots de passe faux, puis donner le bon', 'Compte verrouillé, tentatives journalisées, accès rendu après le délai', async () => {
    await open('index.html');
    const first = await loginError('mmahouvi', 'x1');
    for (let i = 2; i <= 5; i++) await loginError('mmahouvi', `x${i}`);
    equal(await loginError('mmahouvi', 'demo'), first, 'message du compte verrouillé');
    equal(page(), 'index.html', 'page');
    const guard = JSON.parse(localStorage.getItem('so_login_guard'));
    guard['u:mmahouvi'].until = Date.now() - 1; // le délai de 5 minutes est écoulé
    localStorage.setItem('so_login_guard', JSON.stringify(guard));
    await submitLogin('mmahouvi', 'demo');
    await onPage('dashboard.html');
    await login('admin', 'admin.html');
    const audit = await win().SO.api.getAudit();
    equal(audit.filter((a) => a.who === 'mmahouvi' && a.action === 'Connexion échouée').length, 6, 'échecs journalisés');
    assert(audit.some((a) => a.who === 'mmahouvi' && a.action === 'Verrouillage de compte'), 'verrouillage non journalisé');
  });
  test('S6', 'Saisir du SQL dans les champs de connexion', 'Connexion refusée', async () => {
    await open('index.html');
    await loginError('admin\' OR \'1\'=\'1', '\' OR \'1\'=\'1');
    await loginError('admin\'--', 'x');
    equal(page(), 'index.html', 'page');
  });
  test('S8', 'En opérateur, ouvrir l\'administration et appeler ses services', 'Accès refusé', async () => {
    await login('mmahouvi', 'admin.html');
    await onPage('dashboard.html');
    const api = win().SO.api;
    await refused(api.getUsers(), 'getUsers');
    await refused(api.getAudit(), 'getAudit');
    await refused(api.updateRule('r-cpu', { threshold: 99 }), 'updateRule');
    await refused(api.updateMachine('m-7f3a9c', { name: 'PIRATE', location: '', interval: 30, unmonitored: [] }), 'updateMachine');
    await refused(api.restartAgent('m-7f3a9c'), 'restartAgent');
    await refused(api.getSupervision('m-7f3a9c'), 'getSupervision');
    equal((await api.getRules()).find((r) => r.id === 'r-cpu').threshold, 90, 'seuil');
  });
  test('S8 bis', 'En opérateur, écrire le rôle « admin » dans le stockage du navigateur', 'Le rôle reste opérateur', async () => {
    await login('mmahouvi');
    sessionStorage.setItem('so_user', JSON.stringify({ ...JSON.parse(sessionStorage.getItem('so_user')), role: 'admin' }));
    equal(win().SO.session.user().role, 'operateur', 'rôle');
    await open('admin.html');
    await onPage('dashboard.html');
  });
  test('S9', 'Modifier l\'identifiant d\'une machine et d\'une alerte dans l\'adresse', 'Message « introuvable », aucune donnée', async () => {
    await login('mmahouvi', 'machine.html?id=m-000000');
    await until(() => $('#error').textContent.includes('introuvable'), 'message machine introuvable');
    equal($('#services').children.length, 0, 'services affichés');
    await open('alerte.html?id=a-000000');
    await until(() => $('#error').textContent.includes('introuvable'), 'message alerte introuvable');
  });
  test('S16', 'Se déconnecter, puis rester inactif', 'Session fermée dans les deux cas', async () => {
    await login('admin');
    await click('Se déconnecter');
    await onPage('index.html');
    await open('machines.html');
    await onPage('index.html');
    await login('admin');
    const s = JSON.parse(sessionStorage.getItem('so_user'));
    sessionStorage.setItem('so_user', JSON.stringify({ ...s, seen: Date.now() - win().SO.session.idleMs })); // 15 minutes sans action
    await until(() => page() === 'index.html', 'fermeture automatique', 9000);
    await until(() => $('#login-return').textContent.includes('session est fermée'), 'explication');
  });
  test('A3', 'Demander le retour vers un autre site après la connexion', 'Retour ignoré, tableau de bord affiché', async () => {
    for (const target of ['https://exemple.test/', '//exemple.test', 'javascript:alert(1)']) {
      clearDemo();
      await open(`index.html?retour=${encodeURIComponent(target)}`);
      await submitLogin('admin', 'demo');
      await onPage('dashboard.html');
    }
  });

  /* ---------- Sécurité de l'affichage ---------- */
  test('S7', 'Afficher un message d\'événement qui contient un script', 'Le script s\'affiche comme du texte', async () => {
    await login('admin', 'evenements.html');
    await loaded('evenements.html');
    type('#search', '<script>');
    const message = await until(() => $('.ev-msg'), 'événement piégé');
    assert(message.textContent.includes('<script>alert("xss")</script>'), 'texte du script absent');
    equal(doc().querySelectorAll('#events-body script').length, 0, 'balises script créées');
  });
  test('S20', 'Contrôler les en-têtes de sécurité HTTP', 'CSP stricte, cadre externe interdit, type de contenu fixé', async () => {
    const h = (await fetch('../index.html')).headers;
    const csp = h.get('Content-Security-Policy') || '';
    assert(csp.includes("script-src 'self'") && !csp.includes('unsafe'), 'CSP absente ou permissive : lancez les tests avec outils/serveur.py');
    assert(csp.includes("frame-ancestors 'self'"), 'frame-ancestors absent');
    equal(h.get('X-Content-Type-Options'), 'nosniff', 'X-Content-Type-Options');
  });

  /* ---------- Alertes ---------- */
  test('G1', 'Acquitter, prendre en charge puis résoudre une alerte avec commentaire', 'Statuts successifs et historique complet', async () => {
    await login('mmahouvi', 'alerte.html?id=a-91f2c0');
    await click('Acquitter'); await confirmModal('Acquitter');
    await click('Prendre en charge'); await confirmModal('Prendre en charge');
    await click('Résoudre');
    (await until(() => $('#modal-comment'), 'champ commentaire')).value = 'Processus bloqué, relancé.';
    await confirmModal('Résoudre');
    await until(() => $('#history').children.length === 4, '4 lignes d\'historique');
    assert($('#history').textContent.includes('Processus bloqué, relancé.'), 'commentaire absent');
    assert(!button('Rouvrir'), 'réouverture proposée à un opérateur');
  });
  test('G2', 'Résoudre une alerte sans commentaire', 'Action refusée', async () => {
    await login('mmahouvi', 'alerte.html?id=a-d03b9a');
    await click('Résoudre');
    await confirmModal('Résoudre');
    assert($('.modal'), 'fenêtre fermée sans commentaire');
    await refused(win().SO.api.changeAlertStatus('a-d03b9a', 'resolue', '   '), 'commentaire vide');
    equal((await win().SO.api.getAlert('a-d03b9a')).status, 'en_cours', 'statut');
  });
  test('G3', 'Passer directement une alerte d\'Ouverte à Résolue', 'Transition refusée', async () => {
    await login('admin');
    await refused(win().SO.api.changeAlertStatus('a-7ae540', 'resolue', 'forcé'), 'transition interdite');
    equal((await win().SO.api.getAlert('a-7ae540')).status, 'ouverte', 'statut');
  });
  test('G4', 'Rouvrir une alerte résolue : opérateur, puis administrateur', 'Refus, puis alerte ouverte avec sa première résolution', async () => {
    await login('mmahouvi');
    await refused(win().SO.api.changeAlertStatus('a-60e4f7', 'ouverte'), 'réouverture par un opérateur');
    clearDemo();
    await login('admin', 'alerte.html?id=a-60e4f7');
    await click('Rouvrir'); await confirmModal('Rouvrir');
    await until(() => $('#history').children.length === 5, 'nouvelle ligne d\'historique');
    assert($('#history').textContent.includes('Index ajouté'), 'première résolution perdue');
  });
  test('G5', 'Filtrer les alertes par gravité, statut et machine', 'Liste conforme aux filtres', async () => {
    await login('admin', 'alertes.html');
    await loaded('alertes.html');
    $('[data-status="all"]').click();
    equal(doc().querySelectorAll('#alerts-body .go').length, 8, 'toutes les alertes');
    type('#filter-severity', 'critique');
    equal(doc().querySelectorAll('#alerts-body .go').length, 2, 'alertes critiques');
    type('#filter-machine', 'm-2b81d4');
    equal(doc().querySelectorAll('#alerts-body .go').length, 1, 'alertes critiques de SRV-DB-01');
  });
  test('G5 bis', 'Filtrer les alertes par période', 'Seules les alertes détectées pendant la période restent', async () => {
    await login('admin', 'alertes.html');
    await loaded('alertes.html');
    $('[data-status="all"]').click();
    const alerts = await win().SO.api.getAlerts();
    const recent = alerts.filter((a) => Date.now() - new Date(a.createdAt) <= 86400000).length;
    assert(recent < alerts.length, 'données de test sans alerte ancienne');
    type('#filter-period', '1');
    equal(doc().querySelectorAll('#alerts-body .go').length, recent, 'alertes des 24 dernières heures');
  });

  /* ---------- Machines, administration ---------- */
  test('G6', 'Afficher la fiche d\'une machine', 'Identité, ressources, services et graphique', async () => {
    await login('mmahouvi', 'machine.html?id=m-7f3a9c');
    await loaded('machine.html');
    assert($('#identity').textContent.includes('192.168.10.11'), 'adresse absente');
    equal($('#services').children.length, 2, 'services');
    assert($('#chart').width > 0, 'graphique vide');
    assert(!button('Modifier la configuration'), 'configuration modifiable par un opérateur');
  });
  test('F12', 'Modifier un seuil de règle : valeur vide, hors bornes, puis valide', 'Refus, refus, puis enregistrement tracé dans l\'audit', async () => {
    await login('admin', 'admin.html');
    await loaded('admin.html');
    const rule = $('#rules li');
    const input = rule.querySelector('input[type="number"]');
    for (const [value, toast] of [['', 'invalide'], ['250', 'invalide'], ['85', 'enregistrée']]) {
      doc().querySelectorAll('.toast').forEach((t) => t.remove());
      input.value = value;
      button('Enregistrer', rule).click();
      await until(() => $('.toast') && $('.toast').textContent.includes(toast), `message « ${toast} » pour « ${value} »`);
    }
    $('[data-tab="audit"]').click();
    await until(() => $('#audit-body').textContent.includes('seuil 90 → 85'), 'ancienne et nouvelle valeur dans l\'audit');
  });

  /* ---------- Rapports PDF ---------- */
  const latin = (bytes) => new TextDecoder('latin1').decode(bytes);
  /** Texte d'un PDF produit par js/pdf.js (chaînes hexadécimales WinAnsi). */
  const pdfText = (bytes) => [...latin(bytes).matchAll(/<([0-9A-F]*)> Tj/g)]
    .map((m) => new TextDecoder('windows-1252').decode(new Uint8Array((m[1].match(/../g) || []).map((h) => parseInt(h, 16))))).join(' ');
  /** Contrôle la structure : chaque entrée de la table xref doit pointer sur son objet. */
  function checkPdf(bytes) {
    const s = latin(bytes);
    assert(s.startsWith('%PDF-1.4') && s.trimEnd().endsWith('%%EOF'), 'fichier PDF incomplet');
    const start = Number(/startxref\n(\d+)/.exec(s)[1]);
    assert(s.startsWith('xref', start), 'table xref introuvable');
    const entries = [...s.slice(start).matchAll(/^(\d{10}) 00000 n /gm)];
    entries.forEach((e, i) => assert(s.startsWith(`${i + 1} 0 obj`, Number(e[1])), `objet ${i + 1} mal placé`));
    assert(entries.length > 6, 'objets manquants');
  }
  /** Clique sur « Télécharger le PDF » et récupère le fichier au lieu de l'enregistrer. */
  async function download() {
    const { URL: url, HTMLAnchorElement: { prototype: anchor } } = win();
    const [create, press] = [url.createObjectURL, anchor.click];
    let blob, name;
    url.createObjectURL = (b) => { blob = b; return create.call(url, b); };
    anchor.click = function () { name = this.download; };
    try { $('#download').click(); } finally { url.createObjectURL = create; anchor.click = press; }
    assert(blob && name, 'aucun fichier proposé au téléchargement');
    equal(blob.type, 'application/pdf', 'type du fichier');
    return { name, bytes: new Uint8Array(await blob.arrayBuffer()) };
  }
  const buildPdf = (data) => win().SO.report.toPdf(win().SO.report.build(data)).toBytes();
  const isoDay = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

  test('G7', 'Générer le rapport PDF d\'une machine sur une période', 'PDF valide, téléchargeable et conforme au chapitre 4.7', async () => {
    await login('mmahouvi', 'rapports.html?machine=m-2b81d4');
    await until(() => !$('#download').disabled, 'aperçu prêt');
    const file = await download();
    assert(/^rapport-SRV-DB-01-\d{4}-\d\d-\d\d-\d{4}-\d\d-\d\d\.pdf$/.test(file.name), `nom de fichier ${file.name}`);
    checkPdf(file.bytes);
    const text = pdfText(file.bytes);
    ['SRV-DB-01', '192.168.10.12', 'par Michael Mahouvi', 'Processeur', 'Mémoire', 'Disque', 'Mémoire saturée', 'Index ajouté', 'Statut final', 'Résolue', 'Événements importants', 'Page 1 sur']
      .forEach((x) => assert(text.includes(x), `« ${x} » absent du PDF`));
    assert($('#sheet').textContent.includes('Traitement des incidents'), 'aperçu incomplet');
  });
  test('G7 bis', 'Rapport sans données : machine hors ligne, période ancienne, champs manquants', 'Le PDF est créé et signale les données absentes', async () => {
    await login('admin', 'rapports.html');
    const api = win().SO.api;
    const old = buildPdf(await api.generateReport('m-5d02aa', '2024-01-01', '2024-01-02'));
    checkPdf(old);
    assert(pdfText(old).includes('Aucune mesure reçue'), 'absence de mesure non signalée');
    const empty = buildPdf({ machine: { id: 'm-vide00' }, from: new Date().toISOString(), to: new Date().toISOString(), generatedAt: new Date().toISOString() });
    checkPdf(empty);
    assert(pdfText(empty).includes('Non renseigné'), 'champ manquant non signalé');
  });
  test('G7 ter', 'Rapport avec des paramètres invalides', 'Message clair, aucun téléchargement', async () => {
    await login('admin', 'rapports.html');
    await loaded('rapports.html');
    type('#from', isoDay(0)); type('#to', isoDay(-3));
    $('#report-form button[type="submit"]').click();
    await until(() => $('#form-error').textContent.includes('précéder'), 'message d\'erreur');
    assert($('#download').disabled, 'téléchargement possible');
    const api = win().SO.api;
    await refused(api.generateReport('m-000000', isoDay(-1), isoDay(0)), 'machine inconnue');
    await refused(api.generateReport('m-7f3a9c', '', isoDay(0)), 'date vide');
    await refused(api.generateReport('m-7f3a9c', '2026-02-31', isoDay(0)), 'date impossible');
    await refused(api.generateReport('m-7f3a9c', isoDay(2), isoDay(3)), 'période future');
  });
  test('G7 quater', 'Rapport contenant un message piégé et des centaines d\'événements', 'Le message reste du texte, le PDF passe à la page suivante', async () => {
    await login('admin', 'rapports.html');
    const data = await win().SO.api.generateReport('m-3cf815', isoDay(-7), isoDay(0));
    const trap = ') Tj ET endstream endobj << /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>';
    data.events = Array.from({ length: 300 }, (_, i) => ({ at: new Date(Date.now() - i * 600000).toISOString(), machineId: 'm-3cf815', type: 'Test', source: 'x', level: 'erreur', message: trap }));
    const bytes = buildPdf(data);
    checkPdf(bytes);
    assert(!latin(bytes).includes('/JavaScript'), 'le message est sorti de sa chaîne');
    assert(pdfText(bytes).includes('/OpenAction'), 'message absent');
    assert(/\/Count (\d+)/.exec(latin(bytes))[1] > 5, 'pages manquantes');
  });

  /* ---------- QR codes ---------- */
  test('Q1', 'Lire le QR code de chaque machine', 'Adresse exacte de la fiche', async () => {
    await login('admin', 'machine.html?id=m-7f3a9c');
    await loaded('machine.html');
    const so = win().SO;
    for (const m of await so.api.getMachines()) {
      equal(lireQr(so.qr(so.qrMachineUrl(m.id, 'http://192.168.1.23:8080/'))), `http://192.168.1.23:8080/machine.html?id=${m.id}`, 'contenu lu');
    }
    // Toutes les tailles de QR code produites par le module, accents compris
    for (let n = 1; n <= 400; n += 7) { const t = 'é'.repeat(n % 5) + 'a'.repeat(n); equal(lireQr(so.qr(t)), t, `texte de ${n} caractères`); }
  });
  test('S17', 'Décoder le contenu d\'un QR code', 'Aucun secret ni information technique', async () => {
    await login('admin', 'machine.html?id=m-7f3a9c');
    await loaded('machine.html');
    const so = win().SO;
    const text = lireQr(so.qr(so.qrMachineUrl('m-7f3a9c', 'https://sentinelops.test/app/index.html?jeton=secret#x')));
    equal(text, 'https://sentinelops.test/app/machine.html?id=m-7f3a9c', 'contenu');
  });
  test('Q2', 'Générer un QR code avec des entrées invalides', 'Erreur claire, aucun QR code produit', async () => {
    await login('admin', 'machine.html?id=m-7f3a9c');
    const so = win().SO;
    const throws = (f, what) => { try { f(); } catch (e) { return; } throw new Error(`${what} accepté`); };
    throws(() => so.qr(''), 'texte vide');
    throws(() => so.qr(null), 'texte absent');
    throws(() => so.qr('a'.repeat(5000)), 'texte trop long');
    throws(() => so.qrMachineUrl('', 'http://192.168.1.23/'), 'identifiant vide');
    throws(() => so.qrMachineUrl('m-1&admin=1', 'http://192.168.1.23/'), 'identifiant piégé');
    throws(() => so.qrMachineUrl('m-7f3a9c', 'javascript:alert(1)'), 'adresse non web');
    throws(() => so.qrMachineUrl('m-7f3a9c', 'http://admin:secret@192.168.1.23/'), 'adresse avec mot de passe');
  });
  test('G8', 'Ouvrir l\'adresse d\'un QR code sans être connecté', 'Connexion, puis fiche de la machine', async () => {
    await open('machine.html?id=m-e1b6f0');
    await onPage('index.html');
    await submitLogin('mmahouvi', 'demo');
    await onPage('machine.html');
    await until(() => $('#name').textContent.includes('PC-RH-01'), 'fiche de PC-RH-01');
  });

  /* ---------- Toutes les pages ---------- */
  test('M1', 'Ouvrir toutes les pages en administrateur', 'Contenu affiché, aucune erreur JavaScript', async () => {
    await login('admin');
    for (const p of PAGES) {
      await open(p);
      const errors = [];
      win().addEventListener('error', (e) => errors.push(e.message));
      win().addEventListener('unhandledrejection', (e) => errors.push(String(e.reason)));
      await loaded(p);
      await wait(150);
      assert(!errors.length, `${p} : ${errors[0]}`);
    }
  });
  test('G10', 'Utiliser l\'interface sur un écran de téléphone (375 px)', 'Aucune page ne déborde en largeur', async () => {
    await login('admin');
    frame.style.width = '375px';
    try {
      const wide = [];
      for (const p of PAGES) {
        await open(p);
        await loaded(p);
        await wait(100);
        const over = doc().documentElement.scrollWidth - win().innerWidth;
        if (over > 1) wide.push(`${p} (${over} px)`);
      }
      assert(!wide.length, `débordement : ${wide.join(', ')}`);
    } finally { frame.style.width = ''; }
  });

  /* ---------- Exécution ---------- */
  const body = document.getElementById('results');
  const summary = document.getElementById('summary');
  const runBtn = document.getElementById('run');
  const exportBtn = document.getElementById('export');
  let results = [];

  function draw() {
    SO.render(body, tests.map((t, i) => {
      const r = results[i];
      return el('tr', null, el('td', { class: 'code' }, t.id), el('td', null, t.name), el('td', { class: 'quiet' }, t.expected),
        el('td', { class: r ? (r.ok ? 't-ok' : 't-ko') : 'faint' }, r ? (r.ok ? 'Réussi' : `Échec : ${r.message}`) : 'À lancer'));
    }));
  }

  async function run() {
    runBtn.disabled = exportBtn.disabled = true;
    const saved = [sessionStorage, localStorage].map((s) => Object.keys(s).filter((k) => k.startsWith('so_')).map((k) => [k, s.getItem(k)]));
    results = [];
    draw();
    for (let i = 0; i < tests.length; i++) {
      summary.textContent = `Test ${i + 1} sur ${tests.length} : ${tests[i].name}`;
      clearDemo();
      try { await tests[i].run(); results[i] = { ok: true }; } catch (e) { results[i] = { ok: false, message: e.message }; }
      draw();
    }
    clearDemo();
    [sessionStorage, localStorage].forEach((s, i) => saved[i].forEach(([k, v]) => s.setItem(k, v)));
    frame.src = 'about:blank';
    const ko = results.filter((r) => !r.ok).length;
    summary.textContent = `${tests.length - ko} tests réussis sur ${tests.length}, ${new Date().toLocaleString('fr-FR')}.`;
    summary.className = `note${ko ? ' error' : ''}`;
    runBtn.disabled = exportBtn.disabled = false;
  }

  /** Résultats au format Markdown, à joindre au cahier de tests. */
  function markdown() {
    const cell = (s) => String(s).replace(/\|/g, '\\|').replace(/</g, '&lt;');
    return [`# Résultats des tests fonctionnels`, '', summary.textContent, '', `Navigateur : ${navigator.userAgent}`, '',
      '| N° | Test | Résultat attendu | Résultat |', '| --- | --- | --- | --- |',
      ...tests.map((t, i) => `| ${t.id} | ${cell(t.name)} | ${cell(t.expected)} | ${results[i].ok ? 'Réussi' : cell(`**Échec** : ${results[i].message}`)} |`), ''].join('\n');
  }

  runBtn.addEventListener('click', run);
  exportBtn.addEventListener('click', () => {
    const link = el('a', { href: URL.createObjectURL(new Blob([markdown()], { type: 'text/markdown' })), download: 'resultats-tests.md' });
    link.click();
  });
  window.resultatsTests = markdown;
  draw();
})();
