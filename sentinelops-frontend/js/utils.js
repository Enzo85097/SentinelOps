/* =========================================================
   utils.js — fonctions utilitaires partagées par toutes les pages
   =========================================================
   Règle de sécurité importante (chapitre 5.6 du cahier) :
   on ne met JAMAIS une donnée venue du serveur dans innerHTML.
   La fonction el() ci-dessous crée les éléments et y place le
   texte avec textContent : un éventuel script caché dans un
   message d'événement s'affiche comme du texte, sans s'exécuter.
   ========================================================= */

window.SO = window.SO || {};

/**
 * Crée un élément HTML de façon sûre.
 * el('span', { class: 'badge' }, 'Texte') -> <span class="badge">Texte</span>
 * Les enfants peuvent être des chaînes (insérées comme texte) ou des éléments.
 */
SO.el = function (tag, attrs, ...children) {
  const node = document.createElement(tag);
  if (attrs) {
    for (const [key, value] of Object.entries(attrs)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'dataset') Object.assign(node.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') {
        node.addEventListener(key.slice(2), value);
      } else if (key === 'style' && typeof value === 'object') {
        Object.assign(node.style, value);
      } else {
        node.setAttribute(key, value === true ? '' : value);
      }
    }
  }
  for (const child of children.flat()) {
    if (child === null || child === undefined || child === false) continue;
    node.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return node;
};

/** Vide un conteneur puis y ajoute les nouveaux enfants. */
SO.render = function (container, ...children) {
  container.replaceChildren(...children.flat().filter(Boolean));
};

/** Lit un paramètre de l'adresse : machine.html?id=m1 -> SO.param('id') === 'm1' */
SO.param = function (name) {
  return new URLSearchParams(window.location.search).get(name);
};

/* ---------- Dates ---------- */
SO.formatDate = function (iso) {
  const d = new Date(iso);
  return d.toLocaleDateString('fr-FR') + ' ' +
    d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

SO.timeAgo = function (iso) {
  const seconds = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return `il y a ${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  return `il y a ${Math.round(hours / 24)} j`;
};

/* ---------- Adresse publique (QR codes) ----------
   Un QR code doit contenir une adresse joignable depuis un autre appareil du
   réseau : jamais localhost, 127.0.0.1 ou file://. Ordre de priorité :
   1. la page est déjà servie avec une adresse réseau (ex. Live Server avec
      l'IP locale, ou le vrai serveur) : on reprend cette adresse ;
   2. sinon, l'adresse du serveur saisie dans la fiche (gardée dans ce navigateur) ;
   3. sinon, SO.CONFIG.publicBaseUrl ci-dessous (à renseigner au déploiement). */
SO.CONFIG = { publicBaseUrl: '' };

SO.isLocalAddress = function (url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return true;
    const h = u.hostname.replace(/^\[|\]$/g, '');
    return h === 'localhost' || h.endsWith('.localhost') || h === '::1' || /^127\./.test(h) || h === '0.0.0.0' || h === '';
  } catch (e) { return true; }
};

/** Base publique valide (se termine par /) ou null si aucune adresse réseau n'est connue. */
SO.publicBase = function () {
  if (!SO.isLocalAddress(window.location.href)) return new URL('.', window.location.href).href;
  let saved = '';
  try { saved = localStorage.getItem('so_public_base') || ''; } catch (e) { /* stockage indisponible */ }
  const base = saved || SO.CONFIG.publicBaseUrl;
  return base && !SO.isLocalAddress(base) ? base : null;
};

/** Vérifie et enregistre l'adresse du serveur sur le réseau. Renvoie un message d'erreur ou ''. */
SO.setPublicBase = function (value) {
  let u;
  try { u = new URL(value.trim()); } catch (e) { return 'Adresse invalide. Exemple : http://192.168.1.23:5500/'; }
  if (!/^https?:$/.test(u.protocol)) return 'L\'adresse doit commencer par http:// ou https://.';
  if (SO.isLocalAddress(u.href)) return 'Cette adresse n\'est joignable que depuis cet ordinateur. Indiquez son adresse IP sur le réseau.';
  u.search = ''; u.hash = '';
  if (!u.pathname.endsWith('/')) u.pathname = u.pathname.replace(/[^/]*$/, '');
  try { localStorage.setItem('so_public_base', u.href); } catch (e) { return 'Impossible d\'enregistrer l\'adresse dans ce navigateur.'; }
  return '';
};

/** Copie un texte dans le presse-papiers (avec repli si la page n'est pas en HTTPS). */
SO.copyText = async function (text) {
  try {
    if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); return true; }
  } catch (e) { /* on tente le repli */ }
  const area = SO.el('textarea', { readonly: true, style: { position: 'fixed', top: '-1000px' } });
  area.value = text;
  document.body.append(area);
  area.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
  area.remove();
  return ok;
};

/* ---------- Libellés (repris du cahier des charges) ---------- */
SO.SEVERITY = {
  critique: { label: 'Critique', order: 1 },
  suspecte: { label: 'Suspecte', order: 2 },
  elevee: { label: 'Élevée', order: 3 },
  verifier: { label: 'À vérifier', order: 4 },
};

SO.STATUS = {
  ouverte: { label: 'Ouverte', cls: 'critique', step: 0 },
  acquittee: { label: 'Acquittée', cls: 'elevee', step: 1 },
  en_cours: { label: 'En cours', cls: 'info', step: 2 },
  resolue: { label: 'Résolue', cls: 'ok', step: 3 },
};

SO.ROLES = { admin: 'Administrateur', operateur: 'Opérateur' };

/* Communication des agents. Les agents envoient un signal toutes les
   quelques secondes ; les seuils sont à adapter à la fréquence réelle de collecte.
   - actif      : signal reçu depuis moins de 2 minutes ;
   - silencieux : aucun signal depuis plus de 2 minutes, machine pas encore déclarée hors ligne
     (la règle « Machine hors ligne » la déclare hors ligne après 5 minutes) ;
   - hors ligne : agent déconnecté ou machine indisponible. */
SO.AGENT = { activeMax: 120, delayMax: 600, offlineAfter: 300 }; // secondes (offlineAfter : règle « Machine hors ligne »)

SO.agentState = function (m, now = Date.now()) {
  if (!m.online) return 'horsligne';
  const age = (now - new Date(m.lastSeen).getTime()) / 1000;
  return age < SO.AGENT.activeMax ? 'actif' : 'silencieux';
};

/** Fraîcheur des données : à partir du signal le plus récent reçu des agents en ligne. */
SO.freshness = function (machines, now = Date.now()) {
  const ages = machines.filter((m) => m.online).map((m) => (now - new Date(m.lastSeen).getTime()) / 1000);
  const newest = ages.length ? Math.min(...ages) : Infinity;
  if (newest < SO.AGENT.activeMax) return { key: 'ok', label: 'Données à jour' };
  if (newest < SO.AGENT.delayMax) return { key: 'retard', label: 'Retard de collecte' };
  return { key: 'coupure', label: 'Collecte interrompue' };
};

SO.freshBadge = function (f) {
  return SO.el('span', { class: `fresh ${f.key}`, title: 'Ancienneté du dernier signal reçu des agents' }, f.label);
};

/* Deux nomenclatures distinctes :
   - la GRAVITÉ d'une alerte (Critique, Suspecte, Élevée, À vérifier), en couleur ;
   - le NIVEAU d'un événement du journal (Information, Avertissement, Erreur),
     tel qu'écrit par Windows ou Linux, en gris pour ne pas le confondre. */
SO.LOG = {
  information: { label: 'Information' },
  avertissement: { label: 'Avertissement' },
  erreur: { label: 'Erreur' },
};

/* ---------- Petits composants ---------- */
SO.severityBadge = function (key, solid) {
  const s = SO.SEVERITY[key];
  return SO.el('span', { class: `tag sev ${key}${solid ? ' solid' : ''}` }, s ? SO.icon(key, 12) : null, s ? s.label : key);
};

SO.logBadge = function (level) {
  return SO.el('span', { class: `tag logtag ${level}`, title: 'Niveau indiqué par le journal du système' }, SO.LOG[level] ? SO.LOG[level].label : level);
};

/**
 * Fenêtre de détail d'un événement.
 * opts : { machineName, alert } (alerte liée éventuelle)
 */
SO.showEvent = function (e, { machineName, alert } = {}) {
  const el = SO.el;
  const pair = (k, v) => [el('dt', null, k), el('dd', null, v)];
  const close = () => backdrop.remove();
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (ev) => { if (ev.target === backdrop) close(); } },
    el('div', { class: 'modal modal-wide', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Détail de l\'événement' },
      el('div', { class: 'spread' }, el('h2', null, e.type), SO.logBadge(e.level)),
      el('p', { class: 'quiet' }, 'Événement lu dans le journal de la machine par l\'agent.'),
      el('dl', { class: 'facts mt' },
        pair('Date et heure', SO.formatDate(e.at)),
        pair('Machine', el('a', { href: `machine.html?id=${encodeURIComponent(e.machineId)}` }, machineName || e.machineId)),
        pair('Source', el('span', { class: 'code' }, e.source)),
        pair('Niveau du journal', SO.LOG[e.level].label),
        e.count > 1 ? pair('Occurrences', `${e.count} événements identiques regroupés`) : null,
        pair('Message', el('span', { class: 'code' }, e.message)),
        pair('Alerte liée', alert
          ? el('a', { href: `alerte.html?id=${encodeURIComponent(alert.id)}` }, `${alert.title} (${SO.SEVERITY[alert.severity].label.toLowerCase()})`)
          : 'Aucune')),
      el('div', { class: 'modal-actions' },
        el('a', { class: 'btn', href: `evenements.html?machine=${encodeURIComponent(e.machineId)}` }, 'Événements de cette machine'),
        el('button', { type: 'button', class: 'btn-main', onclick: close }, 'Fermer'))));
  document.addEventListener('keydown', function esc(ev) { if (ev.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
  document.body.append(backdrop);
  backdrop.querySelector('.btn-main').focus();
};

SO.sevBar = function (key) {
  return SO.el('span', { class: `sev-bar ${key}`, 'aria-hidden': 'true' });
};

/** Statut d'alerte : une petite piste de 4 cases + le libellé. */
SO.statusBadge = function (key) {
  const s = SO.STATUS[key];
  const step = s ? s.step : 0;
  return SO.el('span', { class: `track ${key}`, title: s ? s.label : key },
    SO.el('span', { class: 'track-cells', 'aria-hidden': 'true' },
      [0, 1, 2, 3].map((i) => SO.el('i', { class: i <= step ? 'on' : null }))),
    s ? s.label : key);
};

SO.onlineBadge = function (online) {
  return SO.el('span', { class: `state pill${online ? '' : ' off'}` }, online ? 'En ligne' : 'Hors ligne');
};

/** Niveau d'une valeur en % : '' (normal), 'warn' (>= 75), 'bad' (>= 90). */
SO.WARN = 75;       // utilisation élevée (affichage uniquement)
SO.THRESHOLD = 90;  // seuil d'alerte par défaut, remplacé par les règles (data.js)
SO.THRESHOLDS = { cpu: 90, ram: 90, disk: 90 };
/** Dépassement : valeur STRICTEMENT supérieure au seuil, comme dans les règles (« CPU > seuil »). */
SO.isOver = function (v, key) {
  return Math.round(v) > (SO.THRESHOLDS[key] || SO.THRESHOLD);
};
/** Niveau d'une valeur en % : '' (normal), 'warn' (75 % ou plus), 'bad' (au-dessus du seuil). */
SO.level = function (v, key) {
  const r = Math.round(v);
  return r > (SO.THRESHOLDS[key] || SO.THRESHOLD) ? 'bad' : r >= SO.WARN ? 'warn' : '';
};
SO.LEVEL_LABEL = { '': 'Normal', warn: 'Élevé', bad: 'Critique' };
/** Pastille de valeur colorée (vert, orange, rouge) utilisée partout pour les ressources. */
SO.levelChip = function (v, key, { compact = false } = {}) {
  const lvl = SO.level(v, key);
  return SO.el('span', { class: `lvl-chip ${lvl || 'ok'}${compact ? ' compact' : ''}`, title: SO.LEVEL_LABEL[lvl] },
    lvl === 'bad' ? SO.icon('elevee', 11) : null, `${Math.round(v)} %`);
};
/** Nombre de mesures au-dessus du seuil pour une ressource (même règle partout). */
SO.overCount = function (points, key) {
  return points.filter((p) => SO.isOver(p[key], key)).length;
};

/** Libellés des ressources mesurées. */
SO.RESOURCES = { cpu: 'Processeur', ram: 'Mémoire', disk: 'Disque' };

/**
 * Barre de ressource.
 * opts : { label, known = true, last, since }
 * - known=false : machine hors ligne ou mesure absente, on affiche « Aucune donnée »
 *   (avec la dernière valeur connue dans l'infobulle si on l'a) ;
 * - au survol ou au focus clavier, l'infobulle donne la valeur exacte et le niveau.
 */
SO.meter = function (value, { label = '', key = null, known = true, last = null, since = null } = {}) {
  const el = SO.el;
  if (!known || value === null || value === undefined || Number.isNaN(value)) {
    const tip = last !== null && last !== undefined
      ? `${label ? `${label} : ` : ''}dernière mesure connue ${Math.round(last)} %${since ? `, ${SO.timeAgo(since)}` : ''}`
      : `${label ? `${label} : ` : ''}mesure non disponible`;
    return el('span', { class: 'nodata', tabindex: '0', 'data-tip': tip }, 'Aucune donnée');
  }
  const v = Math.round(value);
  const lvl = SO.level(v, key);
  const limit = SO.THRESHOLDS[key] || SO.THRESHOLD;
  const verdict = lvl === 'bad' ? `critique, au-dessus du seuil de ${limit} %` : lvl === 'warn' ? `élevé (${SO.WARN} % ou plus)` : 'normal';
  const tip = `${label ? `${label} : ` : ''}${v} %, niveau ${verdict}`;
  return el('div', { class: `meter${lvl ? ` is-${lvl}` : ''}`, tabindex: '0', 'data-tip': tip, 'aria-label': tip },
    el('div', { class: 'meter-bar' },
      el('div', { class: `meter-fill ${lvl || 'ok'}`, style: { width: `${v}%` } }),
      el('i', { class: 'meter-mark', style: { left: `${limit}%` }, 'aria-hidden': 'true' })),
    SO.levelChip(v, key));
};

/** État de communication d'un agent : En ligne, Silencieux ou Hors ligne. */
SO.AGENT_LABEL = {
  actif: { label: 'En ligne', cls: '', help: 'Signal reçu il y a moins de 2 minutes.' },
  silencieux: { label: 'Silencieux', cls: 'warn', help: 'Aucun signal depuis plus de 2 minutes. La machine sera déclarée hors ligne après 5 minutes sans signal.' },
  horsligne: { label: 'Hors ligne', cls: 'off', help: 'Aucun signal depuis plus de 5 minutes : agent arrêté ou machine indisponible.' },
};
SO.agentBadge = function (m, now = Date.now()) {
  const st = SO.AGENT_LABEL[SO.agentState(m, now)];
  return SO.el('span', { class: `state pill${st.cls ? ` ${st.cls}` : ''}`, title: st.help }, st.label);
};

/** « 07/12/2026 à 22:26:14 » */
SO.fullStamp = function (iso) {
  const d = new Date(iso);
  return `${d.toLocaleDateString('fr-FR')} à ${d.toLocaleTimeString('fr-FR')}`;
};

/**
 * Menu d'actions attaché à un bouton (un seul menu ouvert à la fois).
 * items : [{ label, href } | { label, onclick } | { label, disabled, hint } | 'sep']
 * Clavier : flèches haut et bas, Échap pour fermer.
 */
SO.actionMenu = (function () {
  let current = null;
  function close(focusBack) {
    if (!current) return;
    const { menu, button } = current;
    menu.remove();
    button.setAttribute('aria-expanded', 'false');
    current = null;
    if (focusBack) button.focus();
  }
  document.addEventListener('click', (ev) => {
    if (current && !current.menu.contains(ev.target) && !current.button.contains(ev.target)) close(false);
  });
  window.addEventListener('resize', () => close(false));
  window.addEventListener('scroll', () => close(false), true);

  return function open(button, items) {
    if (current && current.button === button) { close(true); return; }
    close(false);
    const el = SO.el;
    const menu = el('div', { class: 'action-menu', role: 'menu' },
      items.map((it) => {
        if (it === 'sep') return el('div', { class: 'action-sep', role: 'separator' });
        if (it.disabled) return el('span', { class: 'action-item is-disabled', role: 'menuitem', 'aria-disabled': 'true', tabindex: '-1', title: it.hint || '' }, it.label, it.hint ? el('small', null, it.hint) : null);
        return it.href
          ? el('a', { class: 'action-item', role: 'menuitem', href: it.href, tabindex: '-1' }, it.label)
          : el('button', { type: 'button', class: 'action-item', role: 'menuitem', tabindex: '-1', onclick: () => { close(false); it.onclick(); } }, it.label);
      }));
    document.body.append(menu);
    const r = button.getBoundingClientRect();
    const w = menu.offsetWidth, h = menu.offsetHeight;
    const top = r.bottom + 6 + h > window.innerHeight ? r.top - h - 6 : r.bottom + 6;
    menu.style.top = `${Math.max(8, top)}px`;
    menu.style.left = `${Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8))}px`;
    button.setAttribute('aria-expanded', 'true');
    current = { menu, button };
    const focusables = () => [...menu.querySelectorAll('.action-item:not(.is-disabled)')];
    focusables()[0]?.focus();
    menu.addEventListener('keydown', (ev) => {
      const list = focusables();
      const i = list.indexOf(document.activeElement);
      if (ev.key === 'ArrowDown') { ev.preventDefault(); list[(i + 1) % list.length].focus(); }
      else if (ev.key === 'ArrowUp') { ev.preventDefault(); list[(i - 1 + list.length) % list.length].focus(); }
      else if (ev.key === 'Escape' || ev.key === 'Tab') { ev.preventDefault(); close(true); }
    });
  };
})();

/**
 * Fenêtre « Modifier la configuration » d'une machine (administrateur).
 * onSaved(machine) est appelé après l'enregistrement.
 */
SO.editMachine = function (m, onSaved) {
  const el = SO.el;
  const err = el('p', { class: 'form-error', role: 'alert', hidden: true });
  const name = el('input', { id: 'cfg-name', type: 'text', value: m.name, maxlength: '40', autocomplete: 'off', required: true });
  const loc = el('input', { id: 'cfg-loc', type: 'text', value: m.location || '', maxlength: '80', placeholder: 'Ex. : salle serveur, baie 2' });
  const interval = el('select', { id: 'cfg-int' },
    [10, 30, 60, 120].map((s) => el('option', { value: String(s), selected: s === m.interval ? true : null }, s < 60 ? `Toutes les ${s} secondes` : s === 60 ? 'Toutes les minutes' : 'Toutes les 2 minutes')));
  const boxes = m.services.map((sv) => el('label', { class: 'check' },
    el('input', { type: 'checkbox', value: sv.name, checked: sv.monitored ? true : null }),
    el('span', { class: 'code' }, sv.name)));
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') close(); };

  async function save(ev) {
    ev.preventDefault();
    err.hidden = true;
    const unmonitored = boxes.map((b) => b.querySelector('input')).filter((i) => !i.checked).map((i) => i.value);
    try {
      const saved = await SO.api.updateMachine(m.id, { name: name.value.trim(), location: loc.value.trim(), interval: Number(interval.value), unmonitored });
      close();
      SO.toast('Configuration enregistrée.');
      if (onSaved) onSaved(saved);
    } catch (e) {
      err.textContent = e.message;
      err.hidden = false;
    }
  }

  const backdrop = el('div', { class: 'modal-backdrop', onclick: (ev) => { if (ev.target === backdrop) close(); } },
    el('form', { class: 'modal modal-wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'cfg-title', onsubmit: save, novalidate: true },
      el('h2', { id: 'cfg-title' }, 'Modifier la configuration'),
      el('p', { class: 'quiet' }, `${m.ip}, ${m.osVersion}. Agent SentinelOps ${m.agentVersion}.`),
      el('div', { class: 'field mt' }, el('label', { for: 'cfg-name' }, 'Nom de la machine'), name),
      el('div', { class: 'field' }, el('label', { for: 'cfg-loc' }, 'Emplacement ou description'), loc),
      el('div', { class: 'field' }, el('label', { for: 'cfg-int' }, 'Fréquence de collecte des mesures'), interval),
      el('fieldset', { class: 'field checks' }, el('legend', null, 'Services surveillés'), boxes,
        el('p', { class: 'faint' }, 'Un service décoché n\'est plus contrôlé et ne déclenche plus d\'alerte « Service arrêté ».')),
      err,
      el('div', { class: 'modal-actions' },
        el('button', { type: 'button', class: 'btn', onclick: close }, 'Annuler'),
        el('button', { type: 'submit', class: 'btn-main' }, 'Enregistrer'))));
  document.addEventListener('keydown', esc);
  document.body.append(backdrop);
  name.focus();
};

/**
 * Ligne de vie d'une machine : un trait par mesure (ici toutes les 30 min sur 24 h).
 * Hauteur = charge la plus forte (CPU, RAM ou disque), couleur = seuil atteint,
 * trait vide = aucune donnée reçue (machine silencieuse).
 */
SO.pointLevel = function (p) {
  const lv = ['cpu', 'ram', 'disk'].map((k) => SO.level(p[k], k));
  return lv.includes('bad') ? 'bad' : lv.includes('warn') ? 'warn' : '';
};
SO.lifeline = function (points, { large = false, silentFrom = null } = {}) {
  return SO.el('div', { class: `lifeline${large ? ' large' : ''}`, role: 'img', 'aria-label': 'Charge de la machine sur 24 heures' },
    points.map((p, i) => {
      const silent = silentFrom && new Date(p.at) > new Date(silentFrom);
      const level = SO.pointLevel(p);                // couleur : niveau le plus haut atteint (mêmes seuils que les alertes)
      const activity = Math.max(p.cpu, p.ram);       // hauteur : activité (CPU ou RAM)
      return SO.el('i', {
        class: silent ? 'gap' : level,
        dataset: { i: String(i) },
        style: silent ? null : { height: `${Math.max(10, activity)}%` },
        title: large ? null : (silent ? 'Aucune donnée' : `${SO.clock(p.at)} : ${SO.LEVEL_LABEL[level].toLowerCase()}, pic ${Math.round(Math.max(p.cpu, p.ram, p.disk))} %`),
      });
    }));
};

/** Logo : une ligne de signal dans un cadre. */
SO.logo = function (size = 26, color = '#ffffff') {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 26 26');
  svg.setAttribute('aria-hidden', 'true');
  const frame = document.createElementNS(ns, 'rect');
  Object.entries({ x: 1, y: 1, width: 24, height: 24, rx: 4, fill: 'none', stroke: color, 'stroke-width': 1.8 }).forEach(([k, v]) => frame.setAttribute(k, v));
  const line = document.createElementNS(ns, 'path');
  Object.entries({ d: 'M4 14h4l2-6 3.5 11 2.5-7 1.5 2H22', fill: 'none', stroke: color, 'stroke-width': 1.8, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }).forEach(([k, v]) => line.setAttribute(k, v));
  svg.append(frame, line);
  return svg;
};

/**
 * Regroupe les événements identiques qui se suivent (même machine, même type,
 * moins de 5 minutes d'écart) : une rafale de 7 échecs de connexion devient
 * une seule ligne « 7 fois en 1 min ». Les événements doivent être triés du plus récent au plus ancien.
 */
SO.groupBursts = function (events) {
  const groups = [];
  for (const e of events) {
    const g = groups[groups.length - 1];
    if (g && g.machineId === e.machineId && g.type === e.type && g.level === e.level &&
        new Date(g.oldest).getTime() - new Date(e.at).getTime() < 5 * 60000) {
      g.count += 1;
      g.oldest = e.at;
    } else {
      groups.push({ ...e, count: 1, oldest: e.at });
    }
  }
  return groups;
};

/** Petites icônes au trait (couleur héritée du texte). */
SO.ICONS = {
  critique: ['M8 3h8l5 5v8l-5 5H8l-5-5V8z', 'M12 8v5', 'M12 16.4v.2'],
  suspecte: ['M12 3l7.5 3v6c0 4.6-3.1 7.6-7.5 9-4.4-1.4-7.5-4.4-7.5-9V6z', 'M12 8.5v4', 'M12 15.9v.2'],
  elevee: ['M12 3.5l9 16H3z', 'M12 10v4', 'M12 16.9v.2'],
  verifier: ['M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z', 'M15.5 15.5L20.5 20.5'],
  machine: ['M4 5h16v10H4z', 'M9 19h6', 'M12 15v4'],
  clock: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z', 'M12 7.5V12l3 2'],
  online: ['M3 12h4l2.5-6 4 12 2.5-6H21'],
  offline: ['M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17z', 'M6 6l12 12'],
  bell: ['M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z', 'M10 20.5h4'],
  more: ['M5 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z', 'M12 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z', 'M19 11a1 1 0 1 0 0 2a1 1 0 1 0 0-2z'],
  download: ['M12 4v11', 'M7.5 10.5L12 15l4.5-4.5', 'M5 19.5h14'],
  copy: ['M9 9h10v11H9z', 'M5 15V4h10'],
  link: ['M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1', 'M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1'],
  shield: ['M12 3l7.5 3v6c0 4.6-3.1 7.6-7.5 9-4.4-1.4-7.5-4.4-7.5-9V6z'],
  sort: ['M8 4v16', 'M4.5 16.5L8 20l3.5-3.5', 'M16 20V4', 'M12.5 7.5L16 4l3.5 3.5'],
};
SO.icon = function (name, size = 20) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('width', size); svg.setAttribute('height', size);
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'icon');
  (SO.ICONS[name] || []).forEach((d) => {
    const path = document.createElementNS(ns, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', '2');
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    svg.append(path);
  });
  return svg;
};

/** « le 07/12/2026 à 21:50 » */
SO.stamp = function (date = new Date()) {
  return `le ${date.toLocaleDateString('fr-FR')} à ${date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
};

SO.clock = function (iso) {
  return new Date(iso).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
};

/** Petit message temporaire en bas à droite. */
SO.toast = function (message) {
  document.querySelectorAll('.toast').forEach((x) => x.remove()); // un seul message à la fois
  const t = SO.el('div', { class: 'toast', role: 'status' }, message);
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
};

/**
 * Fenêtre de confirmation. Renvoie une promesse :
 * - false si l'utilisateur annule ;
 * - true (ou le texte saisi si withComment) s'il confirme.
 */
SO.confirm = function ({ title, text, confirmLabel = 'Confirmer', withComment = false, commentRequired = false, commentLabel = 'Commentaire' }) {
  return new Promise((resolve) => {
    const textarea = withComment ? SO.el('textarea', { id: 'modal-comment', placeholder: 'Saisissez votre commentaire…' }) : null;
    const error = SO.el('p', { class: 'note error hidden' }, 'Saisissez un commentaire pour continuer.');
    const close = (result) => { backdrop.remove(); resolve(result); };
    const confirmBtn = SO.el('button', {
      class: 'btn-main',
      onclick: () => {
        if (withComment) {
          const value = textarea.value.trim();
          if (commentRequired && !value) { error.classList.remove('hidden'); textarea.focus(); return; }
          close(value);
        } else close(true);
      },
    }, confirmLabel);
    const backdrop = SO.el('div', { class: 'modal-backdrop' },
      SO.el('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true' },
        SO.el('h2', null, title),
        SO.el('p', { class: 'quiet' }, text),
        withComment ? SO.el('div', { class: 'field' }, SO.el('label', { for: 'modal-comment' }, commentLabel), textarea) : null,
        error,
        SO.el('div', { class: 'modal-actions' },
          SO.el('button', { onclick: () => close(false) }, 'Annuler'),
          confirmBtn)));
    const esc = (ev) => { if (ev.key === 'Escape') { document.removeEventListener('keydown', esc); close(false); } };
    document.addEventListener('keydown', esc);
    document.body.append(backdrop);
    (textarea || confirmBtn).focus();
  });
};

/**
 * Redémarrage de l'agent d'une machine, avec confirmation (administrateur).
 * onDone(machine) est appelé quand l'agent a renvoyé son premier signal.
 */
SO.restartAgent = async function (m, onDone) {
  const ok = await SO.confirm({
    title: `Redémarrer l'agent de ${m.name} ?`,
    text: 'Le serveur envoie l\'ordre à l\'agent SentinelOps. La collecte s\'interrompt quelques secondes, le temps que l\'agent se reconnecte. La machine elle-même n\'est pas redémarrée.',
    confirmLabel: 'Redémarrer l\'agent',
  });
  if (!ok) return;
  SO.toast(`Redémarrage de l'agent de ${m.name} en cours…`);
  try {
    const fresh = await SO.api.restartAgent(m.id);
    SO.toast(`Agent de ${fresh.name} redémarré. Signal reçu à ${new Date(fresh.lastSeen).toLocaleTimeString('fr-FR')}.`);
    if (onDone) onDone(fresh);
  } catch (e) {
    SO.toast(e.message);
  }
};

/* Actions sur une alerte, avec les mêmes textes que la fiche d'alerte. */
SO.ALERT_ACTIONS = {
  acquittee: { label: 'Acquitter', confirm: 'Vous confirmez avoir pris connaissance de l\'alerte. Elle reste à traiter.', done: 'Alerte acquittée' },
  en_cours: { label: 'Prendre en charge', confirm: 'Vous devenez responsable du traitement de cette alerte.', done: 'Alerte prise en charge' },
  resolue: { label: 'Résoudre', done: 'Alerte résolue' },
  ouverte: { label: 'Rouvrir', confirm: 'L\'alerte repassera à l\'état ouverte. La première résolution reste dans l\'historique.', done: 'Alerte rouverte', adminOnly: true },
};
/** Actions possibles pour l'utilisateur connecté. */
SO.alertActionsFor = function (alert) {
  const admin = SO.session.user().role === 'admin';
  return SO.api.allowedTransitions(alert.status).filter((n) => !SO.ALERT_ACTIONS[n].adminOnly || admin);
};
/** Lance une action (confirmation, commentaire obligatoire pour résoudre). Renvoie l'alerte mise à jour ou null. */
SO.runAlertAction = async function (alert, next) {
  const action = SO.ALERT_ACTIONS[next];
  let comment;
  if (next === 'resolue') {
    comment = await SO.confirm({
      title: `Résoudre : ${alert.title}`,
      text: 'Décrivez la cause et ce qui a été fait. Ce commentaire est obligatoire et restera dans l\'historique.',
      confirmLabel: 'Résoudre', withComment: true, commentRequired: true, commentLabel: 'Commentaire de résolution',
    });
    if (!comment) return null;
  } else {
    const ok = await SO.confirm({ title: `${action.label} : ${alert.title}`, text: action.confirm, confirmLabel: action.label });
    if (!ok) return null;
  }
  try {
    const updated = await SO.api.changeAlertStatus(alert.id, next, comment);
    SO.toast(action.done);
    return updated;
  } catch (e) {
    SO.toast(e.message);
    return null;
  }
};

/** Fenêtre « Historique de supervision » d'une machine (administrateur). */
SO.showSupervision = async function (m) {
  const el = SO.el;
  let items;
  try {
    items = await SO.api.getSupervision(m.id);
  } catch (e) { SO.toast(e.message); return; }
  let kind = '';
  const list = el('ol', { class: 'sup-list' });
  const draw = () => {
    const shown = items.filter((x) => !kind || x.kind === kind);
    SO.render(list, shown.length ? shown.map((x) => el('li', { class: `sup-${x.kind}` },
      el('time', { datetime: x.at }, SO.fullStamp(x.at)),
      el('div', null,
        el('div', { class: 'sup-what' },
          x.kind === 'alerte' ? SO.severityBadge(x.severity) : el('span', { class: 'tag logtag' }, 'Agent'),
          ' ', x.alertId ? el('a', { href: `alerte.html?id=${encodeURIComponent(x.alertId)}` }, x.action) : x.action),
        el('div', { class: 'sup-detail' }, x.detail),
        el('div', { class: 'faint' }, `Par ${x.who}`)))) : el('li', { class: 'faint' }, 'Aucune entrée.'));
  };
  const close = () => { backdrop.remove(); document.removeEventListener('keydown', esc); };
  const esc = (ev) => { if (ev.key === 'Escape') close(); };
  const seg = el('div', { class: 'segmented', role: 'group', 'aria-label': 'Type d\'entrée' },
    [['', 'Tout'], ['agent', 'Agent'], ['alerte', 'Alertes']].map(([k, label]) => el('button', {
      type: 'button', 'aria-pressed': String(k === kind),
      onclick: (ev) => { kind = k; seg.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === ev.currentTarget))); draw(); },
    }, label)));
  const backdrop = el('div', { class: 'modal-backdrop', onclick: (ev) => { if (ev.target === backdrop) close(); } },
    el('div', { class: 'modal modal-wide', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'sup-title' },
      el('div', { class: 'spread' }, el('h2', { id: 'sup-title' }, `Historique de supervision : ${m.name}`), seg),
      el('p', { class: 'quiet' }, 'Vie de l\'agent (inscription, pertes de contact, redémarrages, configuration) et cycle de vie des alertes de la machine. Cet historique ne peut pas être modifié.'),
      el('div', { class: 'sup-scroll' }, list),
      el('div', { class: 'modal-actions' },
        el('a', { class: 'btn', href: `evenements.html?machine=${encodeURIComponent(m.id)}` }, 'Événements de la machine'),
        el('button', { type: 'button', class: 'btn-main', onclick: close }, 'Fermer'))));
  draw();
  document.addEventListener('keydown', esc);
  document.body.append(backdrop);
  backdrop.querySelector('.btn-main').focus();
};
