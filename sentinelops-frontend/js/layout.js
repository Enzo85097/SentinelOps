/* =========================================================
   layout.js — barre supérieure commune, session, palette de commandes
   =========================================================
   Chaque page (sauf la connexion) contient un <header id="topbar">
   vide et appelle SO.initLayout('nom-de-la-page'). Cette fonction :
   1. renvoie vers la connexion si personne n'est connecté ;
   2. construit la navigation (Administration : administrateur seulement) ;
   3. affiche l'état du parc et le nombre d'alertes à traiter ;
   4. active la palette de commandes (Ctrl + K ou Cmd + K) pour
      aller directement à une machine, une alerte ou une page.
   ========================================================= */

window.SO = window.SO || {};

(function () {
  const PAGES = [
    { key: 'dashboard', href: 'dashboard.html', label: 'Tableau de bord' },
    { key: 'machines', href: 'machines.html', label: 'Machines' },
    { key: 'alertes', href: 'alertes.html', label: 'Alertes', counter: true },
    { key: 'evenements', href: 'evenements.html', label: 'Événements' },
    { key: 'rapports', href: 'rapports.html', label: 'Rapports' },
    { key: 'admin', href: 'admin.html', label: 'Administration', admin: true },
  ];

  SO.initLayout = function (activePage, { adminOnly = false } = {}) {
    const user = SO.session.user();
    if (!user) {
      // Non connecté (par exemple après le scan d'un QR code) : connexion obligatoire,
      // puis retour à la page demandée.
      const here = window.location.pathname.split('/').pop() + window.location.search;
      window.location.replace(`index.html?retour=${encodeURIComponent(here)}`);
      return null;
    }
    watchSession();
    if (adminOnly && user.role !== 'admin') { window.location.href = 'dashboard.html'; return null; }

    const el = SO.el;
    const pages = PAGES.filter((p) => !p.admin || user.role === 'admin');
    const counter = el('span', { class: 'nav-count hidden' });
    const pulseDot = el('span', { class: 'pulse-dot' });
    const pulseText = el('span', null, '…');

    const isMac = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);

    SO.render(document.getElementById('topbar'),
      el('div', { class: 'topbar-inner' },
        el('a', { class: 'brand', href: 'dashboard.html' }, SO.logo(24), 'SentinelOps'),
        el('nav', { class: 'mainnav', 'aria-label': 'Navigation principale' },
          pages.map((p) => el('a', { href: p.href, class: p.key === activePage ? 'active' : null, 'aria-current': p.key === activePage ? 'page' : null },
            p.label, p.counter ? counter : null))),
        el('div', { class: 'topbar-right' },
          el('div', { class: 'pulse-state', title: 'Machines qui envoient leur signal de présence' }, pulseDot, pulseText),
          el('button', { type: 'button', class: 'palette-trigger', onclick: openPalette },
            el('span', { class: 'label' }, 'Rechercher'),
            el('span', { class: 'kbd' }, isMac ? '⌘ K' : 'Ctrl K')),
          el('div', { class: 'usermenu' },
            el('div', { class: 'who' }, user.name, el('small', null, SO.ROLES[user.role])),
            el('button', {
              type: 'button',
              onclick: async () => {
                await SO.api.logout();
                window.location.replace('index.html');
              },
            }, 'Se déconnecter')))));

    Promise.all([SO.api.getMachines(), SO.api.getAlerts()]).then(([machines, alerts]) => {
      const open = alerts.filter((a) => a.status !== 'resolue');
      if (open.length) {
        // Rouge seulement s'il y a au moins une alerte critique, sinon orange.
        const critical = open.filter((a) => a.severity === 'critique').length;
        counter.textContent = open.length;
        counter.className = `nav-count${critical ? ' is-critical' : ''}`;
        counter.title = `${open.length} alerte${open.length > 1 ? 's' : ''} ouverte${open.length > 1 ? 's' : ''}${critical ? `, dont ${critical} critique${critical > 1 ? 's' : ''}` : ''}`;
      }
      const online = machines.filter((m) => m.online).length;
      pulseText.textContent = `${online} sur ${machines.length} en ligne, ${SO.freshness(machines).label.toLowerCase()}`;
      const fresh = SO.freshness(machines).key;
      pulseDot.className = `pulse-dot${fresh === 'coupure' ? ' bad' : online === machines.length && fresh === 'ok' ? '' : ' warn'}`;
    });

    document.addEventListener('keydown', (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openPalette();
      }
    });

    return user;

    /* ----- Expiration de la session (chapitre 5.1) -----
       Seules les actions de l'utilisateur comptent : l'actualisation automatique
       des pages ne maintient pas la session ouverte. */
    function watchSession() {
      let last = Date.now();
      const active = () => {
        if (Date.now() - last < 5000) return; // au plus une écriture toutes les 5 secondes
        last = Date.now();
        SO.session.touch();
      };
      ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach((t) => document.addEventListener(t, active, { passive: true }));
      const leave = () => {
        if (SO.session.user()) return;
        SO.session.clear();
        const here = window.location.pathname.split('/').pop() + window.location.search;
        window.location.replace(`index.html?motif=session&retour=${encodeURIComponent(here)}`);
      };
      setInterval(leave, 5000);
      // Bouton « Précédent » après une déconnexion : la page gardée en mémoire ne s'affiche plus.
      window.addEventListener('pageshow', (ev) => { if (ev.persisted) leave(); });
    }

    /* ----- Palette de commandes ----- */
    async function openPalette() {
      if (document.querySelector('.palette')) return;
      const [machines, alerts] = await Promise.all([SO.api.getMachines(), SO.api.getAlerts()]);
      const items = [
        ...pages.map((p) => ({ label: p.label, kind: 'Page', href: p.href })),
        ...machines.map((m) => ({ label: `${m.name}  ${m.ip}`, kind: m.online ? 'Machine en ligne' : 'Machine hors ligne', href: `machine.html?id=${encodeURIComponent(m.id)}` })),
        ...alerts.filter((a) => a.status !== 'resolue').map((a) => {
          const m = machines.find((x) => x.id === a.machineId);
          return { label: `${a.title} sur ${m ? m.name : a.machineId}`, kind: `Alerte ${SO.SEVERITY[a.severity].label.toLowerCase()}`, href: `alerte.html?id=${encodeURIComponent(a.id)}` };
        }),
      ];

      let selected = 0;
      let shown = items;
      const input = el('input', { type: 'text', placeholder: 'Nom de machine, adresse IP, alerte ou page…', 'aria-label': 'Rechercher' });
      const list = el('ul', { class: 'palette-list', role: 'listbox' });
      const overlay = el('div', { class: 'palette', onclick: (e) => { if (e.target === overlay) close(); } },
        el('div', { class: 'palette-box', role: 'dialog', 'aria-label': 'Aller à' },
          input, list,
          el('div', { class: 'palette-foot' }, 'Flèches pour choisir, Entrée pour ouvrir, Échap pour fermer')));

      function draw() {
        const q = input.value.trim().toLowerCase();
        shown = items.filter((i) => !q || i.label.toLowerCase().includes(q) || i.kind.toLowerCase().includes(q)).slice(0, 12);
        selected = Math.min(selected, Math.max(0, shown.length - 1));
        SO.render(list, shown.length
          ? shown.map((i, n) => el('li', {
              class: n === selected ? 'sel' : null,
              role: 'option',
              'aria-selected': n === selected ? 'true' : 'false',
              onclick: () => { window.location.href = i.href; },
            }, el('span', null, i.label), el('span', { class: 'kind' }, i.kind)))
          : el('li', { class: 'faint' }, 'Aucun résultat pour cette recherche.'));
      }
      function close() { overlay.remove(); }

      input.addEventListener('input', () => { selected = 0; draw(); });
      input.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); selected = Math.min(selected + 1, shown.length - 1); draw(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); selected = Math.max(selected - 1, 0); draw(); }
        else if (e.key === 'Enter' && shown[selected]) { window.location.href = shown[selected].href; }
        else if (e.key === 'Escape') { close(); }
      });

      document.body.append(overlay);
      draw();
      input.focus();
    }
  };
})();
