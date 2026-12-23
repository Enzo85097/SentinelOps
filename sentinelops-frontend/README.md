# SentinelOps : interface Web (front-end)

Interface de la plateforme SentinelOps, écrite en **HTML, CSS et JavaScript natifs**, sans cadriciel, comme prévu dans le cahier des charges (chapitre 7.2).

Pour l'instant, l'interface fonctionne avec des **données fictives** (`js/data.js`). Quand l'API Python sera prête, il suffira de modifier `js/api.js` : les pages ne changeront pas.

---

## 1. Ouvrir le projet dans VS Code

1. Décompresser l'archive, par exemple dans `Documents/sentinelops-frontend`.
2. Dans VS Code : **Fichier > Ouvrir le dossier…** puis choisir `sentinelops-frontend`.
3. VS Code propose d'installer l'extension recommandée **Live Server** : accepter.
   Sinon, l'installer depuis l'onglet Extensions (`Ctrl + Maj + X`) en cherchant « Live Server » (auteur : Ritwick Dey).
4. Ouvrir `index.html`, puis cliquer sur **Go Live** en bas à droite de VS Code.
   Le navigateur s'ouvre sur `http://127.0.0.1:5500/index.html`.
5. Se connecter avec un compte de démonstration (mot de passe `demo`, volontairement absent de l'écran de connexion) :
   - `admin` : administrateur (accès à toutes les pages) ;
   - `mmahouvi` : opérateur (pas d'accès à l'Administration).

Live Server recharge la page automatiquement à chaque enregistrement (`Ctrl + S`).

> On peut aussi ouvrir `index.html` par un double-clic, mais Live Server est préférable : il se comporte comme un vrai serveur Web.

---

## 2. Les pages

| Page | Fichier | Contenu (lien avec le cahier des charges) |
| --- | --- | --- |
| Connexion | `index.html` | Authentification, message d'erreur identique dans tous les cas (5.1) |
| Tableau de bord | `dashboard.html` | Bandeau épuré (anneau des alertes ouvertes, pastille « Surveillance active » et heure d'actualisation, phrase d'état, alertes critiques et machines en ligne, bouton « Examiner les alertes ») ; quatre cartes par gravité avec icône ; alertes prioritaires ; activité récente ; ressources moyennes du parc (dernière mesure et moyenne séparées, infobulle au survol, indicateur de dépassement du seuil, filtre 6 h / 24 h / 7 jours) ; le parc (disponibilité, communication des agents, machines concernées) (4.6) |
| Machines | `machines.html` | Quatre chiffres clés cliquables (total, en ligne, hors ligne, avec alerte), vue Liste ou Plan, filtres, tri (nom, état, ressources, dernier signal), état de communication (en ligne, silencieuse, hors ligne), barres de ressources avec infobulle et repère du seuil de 90 %, menu Actions par machine : fiche, alertes, événements, configuration, redémarrage de l'agent et historique de supervision (ces trois dernières actions réservées aux administrateurs) (4.2) |
| Fiche machine | `machine.html?id=…` | Identité et communication (IP, système, version de l'agent, dernière communication), utilisation actuelle et repères sur 24 h, ligne de vie, courbes sur 6 h / 24 h / 7 jours, services, étiquette QR, alertes associées, historique des événements, modification de la configuration par un administrateur, graphiques et ligne de vie interactifs (infobulles, clavier, dépassements datés), services avec port, état et temps de réponse, vrai QR code scannable avec adresse réseau, copie du lien et téléchargement de l'étiquette, actions sur les alertes selon les droits, événements filtrables (4.2, 4.8) |
| Alertes | `alertes.html` | Onglets À traiter, En cours, Résolues, Toutes ; filtres (gravité, machine, période) et tri (4.5) |
| Dossier d'alerte | `alerte.html?id=…` | Prochaine action, parcours de traitement avec les délais entre chaque étape, historique et notes (4.5) |
| Événements | `evenements.html` | Histogramme par heure (cliquer une heure pour filtrer), rafales regroupées, recherche (4.3) |
| Rapports | `rapports.html` | Aperçu du rapport, puis téléchargement du PDF (4.7) |
| Administration | `admin.html` | Règles de détection écrites comme des phrases, comptes, agents, journal d'audit en lecture seule (3, 4.4, 5.7) |

### Ce qui rend l'interface particulière

- **La ligne de vie.** Chaque machine a une bande de 48 traits (un toutes les 30 minutes sur 24 h). La hauteur montre l'activité, la couleur le seuil atteint (normal, plus de 75 %, plus de 90 %), et un trait en pointillés signifie qu'aucune donnée n'est arrivée : la machine s'est tue. On la retrouve sur l'accueil, la liste des machines, la fiche machine et le rapport.
- **Une phrase plutôt que des compteurs.** L'accueil commence par un bandeau coloré qui dit l'état du parc en clair : « 2 alertes critiques demandent une action » ou « Tout est calme sur le parc ».
- **Les rafales regroupées.** Sept échecs de connexion identiques à la suite deviennent une seule ligne « 7 fois en 1 min ».
- **Les délais de traitement.** Le dossier d'une alerte affiche le temps écoulé entre la détection, l'acquittement, la prise en charge et la résolution.
- **La recherche rapide.** `Ctrl + K` (ou `Cmd + K` sur Mac) ouvre une palette pour aller directement à une machine, une alerte ou une page.
- **Les règles en phrases.** « Alerter quand le processeur dépasse 90 % pendant 3 collectes de suite », avec les chiffres modifiables directement dans la phrase.
- **La police DIN**, celle de la signalétique et des salles de contrôle. Elle est déjà installée sur Mac (DIN Alternate) et sur Windows (Bahnschrift) : rien à télécharger.

### Gravité des alertes et niveau des événements

Deux nomenclatures sont volontairement séparées :

- **La gravité d'une alerte** : Critique, Suspecte, Élevée, À vérifier. Elle est décidée par le moteur de détection et affichée en couleur.
- **Le niveau d'un événement** : Information, Avertissement, Erreur. C'est le niveau écrit par Windows ou Linux dans son journal ; il est affiché en gris.

Une alerte est reliée aux événements qui l'ont déclenchée (`eventIds` dans les données). Les 7 échecs de connexion SSH ne sont donc pas affichés à côté de l'alerte « Échecs de connexion répétés » : l'alerte indique « 7 événements liés ».

### Communication des agents et fraîcheur des données

Les seuils sont réglés dans `js/utils.js` (`SO.AGENT`) et sont à adapter à la fréquence réelle de collecte :

| État de l'agent | Règle |
| --- | --- |
| Actif | Signal reçu depuis moins de 2 minutes |
| Silencieux | Aucun signal depuis plus de 2 minutes |
| Hors ligne | Agent déconnecté ou machine indisponible |

La pastille de fraîcheur, affichée dans le bandeau et dans « Le parc », se base sur le signal le plus récent reçu des agents : « Données à jour » (moins de 2 min), « Retard de collecte » (entre 2 et 10 min), « Collecte interrompue » (plus de 10 min).

## 3. Organisation des fichiers

```
sentinelops-frontend/
├── index.html            Connexion
├── dashboard.html        Tableau de bord
├── machines.html         Liste des machines
├── machine.html          Fiche d'une machine
├── alertes.html          Liste des alertes
├── alerte.html           Détail et traitement d'une alerte
├── evenements.html       Historique des événements
├── rapports.html         Rapports PDF
├── admin.html            Administration (administrateur uniquement)
├── css/
│   └── style.css         Toute la mise en forme (couleurs, cartes, tableaux, badges…)
└── js/
    ├── utils.js          Fonctions communes (création sûre d'éléments, dates, badges…)
    ├── data.js           Données fictives (à supprimer quand l'API sera prête)
    ├── api.js            Seul fichier qui parle au serveur
    ├── layout.js         Barre latérale + vérification de la session
    ├── chart.js          Graphique en courbes (canvas, sans bibliothèque)
    ├── qr.js             Génération des QR codes (sans bibliothèque)
    ├── pdf.js            Écriture d'un fichier PDF (sans bibliothèque)
    ├── rapport.js        Contenu et mise en page d'un rapport
    └── pages/            Un script par page
        ├── login.js
        ├── dashboard.js
        ├── machines.js
        ├── machine.js
        ├── alertes.js
        ├── alerte.js
        ├── evenements.js
        ├── rapports.js
        └── admin.js
docs/                     Documentation technique, guide utilisateur, cahier de tests
outils/serveur.py         Serveur local avec les en-têtes de sécurité (5.6)
tests/                    Tests fonctionnels, à lancer dans le navigateur
```

Voir la [documentation technique](docs/documentation-technique.md), le [guide utilisateur](docs/guide-utilisateur.md) et le [cahier de tests](docs/cahier-de-tests.md).

Chaque page HTML charge les scripts dans cet ordre : `utils.js` → `data.js` → `api.js` → `layout.js` → script de la page.

---

## 4. Règles de sécurité déjà appliquées

- **Aucune donnée dans `innerHTML`.** Tout passe par `SO.el()` (dans `utils.js`), qui insère le texte avec `textContent`.
  Une des données fictives contient volontairement `<script>alert("xss")</script>` dans un message d'événement : il s'affiche comme du texte, sans s'exécuter (5.6).
- **Aucun script dans le HTML** (pas de `onclick="…"`, pas de `<script>` avec du code dedans). Tout est dans des fichiers `.js`, ce qui permettra d'activer une politique de sécurité du contenu stricte côté serveur.
- **Message d'erreur de connexion identique**, que l'identifiant ou le mot de passe soit faux (5.1).
- **Verrouillage** 5 minutes après 5 échecs, et **fermeture de la session** après 15 minutes d'inactivité (5.1).
- **Refus par défaut** dans `js/api.js` : session exigée partout, rôle administrateur pour les fonctions d'administration (5.2).
- **Confirmation** avant les actions importantes, et **commentaire obligatoire** pour résoudre une alerte (4.5).
- **Identifiants non séquentiels** dans les adresses (`m-7f3a9c`, `a-91f2c0`…) (5.2).

À ne pas oublier : cacher un bouton ou une page dans l'interface **ne protège rien**. Le serveur devra lui-même vérifier le rôle à chaque requête (5.2).

---

## 5. Brancher l'API plus tard

Dans `js/api.js`, chaque fonction contient en commentaire l'appel réel à faire. Par exemple :

```js
getMachines() {
  // Réel : request('/machines')
  return reply(db.machines);
},
```

deviendra :

```js
getMachines() {
  return request('/machines');
},
```

La fonction `request()` est déjà écrite en commentaire en haut du fichier. Elle envoie le cookie de session et le jeton anti-CSRF.

Il faudra aussi :

- supprimer `<script src="js/data.js"></script>` de toutes les pages ;
- remplacer la session de démonstration (`sessionStorage`) par le cookie HttpOnly posé par le serveur (5.1) ;
- faire renvoyer par le serveur la même structure que `generateReport()` : le PDF n'aura pas à changer.

---

## 6. Limites de la démonstration

- Les règles de détection modifiées reprennent leur valeur au rechargement de la page. Les statuts d'alerte, la configuration des machines et le journal d'audit sont gardés jusqu'à la fermeture de l'onglet. La vraie sauvegarde se fera dans la base de données.
- La création et la désactivation de comptes, ainsi que la révocation d'agents, sont simulées.

## QR code des fiches machines depuis un téléphone

Le QR code doit contenir une adresse joignable depuis le réseau, jamais `localhost` ni `127.0.0.1`.

1. Le fichier `.vscode/settings.json` règle Live Server pour ouvrir le site avec l'adresse IP de l'ordinateur (par exemple `http://192.168.1.23:5500`). Relancez Live Server après l'avoir ajouté.
2. Le téléphone doit être sur le même réseau Wi-Fi. Si le pare-feu le demande, autorisez VS Code sur les réseaux privés.
3. Si la page est quand même ouverte en local, la fiche le signale et propose de saisir l'adresse du serveur sur le réseau.

Le QR code ne contient que l'adresse de la fiche. Sur le téléphone, la page de connexion s'affiche d'abord, puis la fiche demandée (retour limité aux pages internes de SentinelOps).

## Cohérence des données de démonstration

- Systèmes : 4 Linux (SRV-WEB-01, SRV-DB-01, SRV-BACKUP, PC-DEV-04) et 4 Windows (SRV-FILES, PC-COMPTA-02, PC-RH-01, PC-ACCUEIL).
- Seuils : repris des règles de détection (`SO.THRESHOLDS`), un dépassement est une valeur strictement supérieure au seuil, comme dans les règles. Le niveau « élevé » (75 %) sert seulement à l'affichage.
- Mesures : la dernière mesure de chaque graphique est la valeur actuelle de la machine, et une mesure a la même valeur sur les périodes 6 h, 24 h et 7 jours.
- Alertes de ressources : leur date de création et leurs occurrences sont calculées à partir des mêmes mesures que les graphiques.
- Les statuts d'alerte, la configuration des machines et l'historique de supervision modifiés pendant la démonstration sont gardés dans la session du navigateur pour que toutes les pages affichent les mêmes informations.
