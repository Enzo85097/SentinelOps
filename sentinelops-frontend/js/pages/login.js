/* Page de connexion */
(function () {
  /* Page demandée avant la connexion (ex. : fiche ouverte depuis un QR code).
     Seules les pages internes connues sont acceptées : aucune redirection
     vers un autre site n'est possible (protection contre l'« open redirect »). */
  const PAGES = ['dashboard', 'machines', 'machine', 'alertes', 'alerte', 'evenements', 'rapports', 'admin'];
  const wanted = SO.param('retour') || '';
  const match = /^([a-z]+)\.html(\?[A-Za-z0-9=&%._-]*)?$/.exec(wanted);
  const target = match && PAGES.includes(match[1]) ? wanted : 'dashboard.html';

  // Déjà connecté : on va directement à la page demandée.
  if (SO.session.user()) {
    window.location.href = target;
    return;
  }
  const expired = SO.param('motif') === 'session';
  if (expired || target !== 'dashboard.html') {
    const note = document.getElementById('login-return');
    note.textContent = expired
      ? 'Votre session est fermée. Reconnectez-vous pour reprendre.'
      : 'Connectez-vous pour ouvrir la page demandée.';
    note.classList.remove('hidden');
  }

  document.getElementById('brand').prepend(SO.logo(30, '#16213e'));

  const form = document.getElementById('login-form');
  const errorBox = document.getElementById('login-error');
  const submit = document.getElementById('login-submit');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    errorBox.classList.add('hidden');

    const username = form.username.value.trim();
    const password = form.password.value;
    if (!username || !password) {
      errorBox.textContent = 'Saisissez votre identifiant et votre mot de passe.';
      errorBox.classList.remove('hidden');
      return;
    }

    submit.disabled = true;
    submit.textContent = 'Connexion…';
    try {
      const user = await SO.api.login(username, password);
      SO.session.save(user);
      window.location.href = target;
    } catch (error) {
      // Même message quelle que soit la cause (chapitre 5.1).
      errorBox.textContent = error.message;
      errorBox.classList.remove('hidden');
      form.password.value = '';
      form.password.focus();
    } finally {
      submit.disabled = false;
      submit.textContent = 'Se connecter';
    }
  });
})();
