# Documentation technique : sécurité, rapports, QR codes et tests

Ce document couvre la partie « Sécurité, rapports, QR codes et tests » de l'interface Web. L'organisation générale des pages est décrite dans le [README](../README.md).

**État actuel :** l'interface fonctionne avec des données fictives. Les contrôles décrits ici s'exécutent dans le navigateur : ils montrent le comportement attendu, mais **seul le serveur pourra réellement protéger les données** (cahier des charges, 5.2).

## 1. Installation et lancement

Il faut Python 3.8 ou plus récent et un navigateur à jour. Aucune bibliothèque n'est à installer.

```
python outils/serveur.py
```

| Adresse | Contenu |
| --- | --- |
| `http://127.0.0.1:8080/index.html` | Interface |
| `http://127.0.0.1:8080/tests/index.html` | Tests fonctionnels |

| Option | Effet |
| --- | --- |
| `--port 9000` | Change le port |
| `--reseau` | Accepte les autres appareils du réseau, pour scanner un QR code avec un téléphone. À utiliser sur le réseau du laboratoire uniquement. |

Live Server (VS Code) reste utilisable pour développer, mais il n'envoie pas les en-têtes de sécurité : le test S20 y échoue.

## 2. Configuration

| Réglage | Fichier | Valeur |
| --- | --- | --- |
| Échecs avant verrouillage | `js/api.js`, `LOGIN.maxFails` | 5 (fixé par le cahier, 5.1) |
| Durée du verrouillage | `js/api.js`, `LOGIN.lockMs` | 5 minutes (choix de l'équipe à confirmer) |
| Fermeture pour inactivité | `js/api.js`, `SO.session.idleMs` | 15 minutes (choix de l'équipe à confirmer) |
| Fonctions sans connexion, fonctions réservées à l'administrateur | `js/api.js`, `PUBLIC` et `ADMIN_ONLY` | Voir § 3.2 |
| Adresse inscrite dans les QR codes | `js/utils.js`, `SO.CONFIG.publicBaseUrl` | Vide : à renseigner au déploiement |
| En-têtes HTTP de sécurité | `outils/serveur.py`, `EN_TETES` | Voir § 3.3 |

## 3. Sécurité

### 3.1 Authentification (`js/api.js`, `js/pages/login.js`)

- Le message d'erreur est le même pour un identifiant inconnu, un mot de passe faux et un compte verrouillé.
- Le compteur d'échecs porte sur l'identifiant saisi, qu'il existe ou non. Sinon, l'absence de verrouillage révélerait qu'un compte n'existe pas.
- Connexions, échecs, verrouillages et déconnexions sont écrits dans le journal d'audit.
- La session se ferme après 15 minutes sans action de l'utilisateur. L'actualisation automatique des pages ne compte pas comme une action.
- Après la connexion, le retour à la page demandée n'accepte que les pages de SentinelOps.

### 3.2 Contrôle d'accès (`js/api.js`)

Le principe est le refus par défaut. Toute fonction de `SO.api` exige une session, sauf celles de la liste `PUBLIC`. Celles de la liste `ADMIN_ONLY` exigent aussi le rôle administrateur. Une fonction ajoutée plus tard demande donc une connexion sans rien faire ; **si elle est réservée à l'administrateur, il faut l'ajouter à `ADMIN_ONLY`**.

| Action | Non connecté | Opérateur | Administrateur |
| --- | --- | --- | --- |
| Consulter machines, alertes, événements, règles | Refusé | Autorisé | Autorisé |
| Acquitter, prendre en charge, résoudre, commenter | Refusé | Autorisé | Autorisé |
| Générer un rapport | Refusé | Autorisé | Autorisé |
| Rouvrir une alerte résolue | Refusé | Refusé | Autorisé |
| Modifier une règle ou une machine | Refusé | Refusé | Autorisé |
| Consulter les comptes, l'audit, l'historique de supervision | Refusé | Refusé | Autorisé |

Le rôle n'est jamais lu dans le stockage du navigateur : il vient du compte.

### 3.3 En-têtes HTTP (`outils/serveur.py`)

La politique de sécurité du contenu (CSP) n'autorise que les scripts et styles de l'application. Aucun script intégré à une page n'est accepté. L'affichage dans un cadre externe est interdit. Ces en-têtes sont à reprendre dans le vrai serveur, avec `Strict-Transport-Security` une fois le HTTPS en place.

## 4. Rapports PDF

| Fichier | Rôle |
| --- | --- |
| `js/pdf.js` | Écrit un fichier PDF, sans bibliothèque : pages A4, texte, traits, rectangles |
| `js/rapport.js` | `SO.report.build(data)` calcule le contenu ; `SO.report.toPdf(report)` le met en page |
| `js/pages/rapports.js` | Formulaire, aperçu et téléchargement |

L'aperçu et le PDF utilisent le même contenu calculé : leurs chiffres ne peuvent pas différer.

- **Événements importants** : avertissements, erreurs et événements à l'origine d'une alerte.
- **Données manquantes** : le rapport est créé quand même et l'indique (« Aucune mesure reçue sur cette période », « Non renseigné »).
- **Mesures disponibles** : les données fictives couvrent 7 jours. Le rapport affiche toujours les dates réelles des mesures.
- **Paramètres refusés** : machine inconnue, date vide ou impossible, début après la fin, période future.
- **Messages piégés** : tout texte est écrit en hexadécimal dans le PDF. Un message venu d'une machine ne peut pas y ajouter de script.

## 5. QR codes (`js/qr.js`)

`SO.qrMachineUrl(id, base)` construit l'adresse, `SO.qr(texte)` la grille, `SO.qrSvg` l'image à l'écran et `SO.qrLabelPng` l'étiquette à imprimer.

Le QR code contient uniquement `<adresse du serveur>/machine.html?id=<identifiant>`. L'étiquette imprimée porte aussi le nom de la machine, mais pas son adresse IP. Un texte vide ou trop long, un identifiant mal formé ou une adresse invalide provoquent une erreur, affichée dans la fiche.

## 6. Tests (`tests/`)

| Fichier | Rôle |
| --- | --- |
| `tests/index.html` | Lance les tests et affiche les résultats |
| `tests/tests.js` | Les 31 tests |
| `tests/qr-lecteur.js` | Lecteur de QR code indépendant du générateur |

Pour ajouter un test, appeler `test(numéro, nom, résultat attendu, fonction)` dans `tests.js`. Les résultats et les anomalies sont dans le [cahier de tests](cahier-de-tests.md). Les dossiers `tests/` et `outils/` ne sont pas à déployer en démonstration finale.

## 7. À faire avec l'API

| Élément | Travail restant |
| --- | --- |
| Connexion | Hachage bcrypt ou Argon2, verrouillage et compteur tenus par le serveur |
| Session | Cookie HttpOnly, Secure et SameSite ; invalidation côté serveur à la déconnexion |
| Droits | Reprendre le tableau du § 3.2 à chaque requête |
| Rapports | `generateReport` doit renvoyer la même structure ; `rapport.js` ne change pas |
| Audit | Écriture et horodatage par le serveur, table non modifiable |
| Anti-falsification (CSRF) | Jeton sur toutes les actions qui modifient des données |
