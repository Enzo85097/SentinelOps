# Cahier de tests de l'interface

Dernière exécution : **22/12/2026 à 21:24, 31 tests réussis sur 31**, Chrome 156 sous Windows, avec `python outils/serveur.py`.

**Portée :** ces tests vérifient l'interface avec des données fictives. Ils ne prouvent pas la sécurité du serveur, qui n'existe pas encore : les tests S1, S3, S6, S8, S9, S16 et G3 seront à refaire contre l'API.

## Relancer les tests

1. À la racine du projet, lancer `python outils/serveur.py`.
2. Ouvrir `http://127.0.0.1:8080/tests/index.html`, puis cliquer sur **Lancer les tests** (environ 30 secondes).
3. Cliquer sur **Exporter les résultats** et mettre à jour ce document.

## Résultats

Les numéros F, G et S sont ceux du chapitre 12 du cahier des charges. Les numéros A, M et Q ont été ajoutés.

| N° | Test | Résultat attendu | Résultat |
| --- | --- | --- | --- |
| S1 | Ouvrir chaque page sans être connecté | Renvoi vers la connexion | Réussi |
| S1 bis | Appeler les fonctions de l'API sans être connecté | Toutes refusées | Réussi |
| A1 | Se connecter en administrateur puis en opérateur | Tableau de bord ; menu Administration visible pour l'administrateur seulement | Réussi |
| A2 | Se tromper d'identifiant, puis de mot de passe | Même message dans les deux cas | Réussi |
| S3 | Enchaîner 5 mots de passe faux, puis donner le bon | Compte verrouillé, tentatives journalisées, accès rendu après le délai | Réussi |
| S6 | Saisir du SQL dans les champs de connexion | Connexion refusée | Réussi |
| S8 | En opérateur, ouvrir l'administration et appeler ses services | Accès refusé | Réussi |
| S8 bis | En opérateur, écrire le rôle « admin » dans le stockage du navigateur | Le rôle reste opérateur | Réussi |
| S9 | Modifier l'identifiant d'une machine et d'une alerte dans l'adresse | Message « introuvable », aucune donnée | Réussi |
| S16 | Se déconnecter, puis rester inactif | Session fermée dans les deux cas | Réussi |
| A3 | Demander le retour vers un autre site après la connexion | Retour ignoré, tableau de bord affiché | Réussi |
| S7 | Afficher un message d'événement qui contient un script | Le script s'affiche comme du texte | Réussi |
| S20 | Contrôler les en-têtes de sécurité HTTP | CSP stricte, cadre externe interdit, type de contenu fixé | Réussi |
| G1 | Acquitter, prendre en charge puis résoudre une alerte avec commentaire | Statuts successifs et historique complet | Réussi |
| G2 | Résoudre une alerte sans commentaire | Action refusée | Réussi |
| G3 | Passer directement une alerte d'Ouverte à Résolue | Transition refusée | Réussi |
| G4 | Rouvrir une alerte résolue : opérateur, puis administrateur | Refus, puis alerte ouverte avec sa première résolution | Réussi |
| G5 | Filtrer les alertes par gravité, statut et machine | Liste conforme aux filtres | Réussi |
| G5 bis | Filtrer les alertes par période | Seules les alertes détectées pendant la période restent | Réussi |
| G6 | Afficher la fiche d'une machine | Identité, ressources, services et graphique | Réussi |
| F12 | Modifier un seuil de règle : valeur vide, hors bornes, puis valide | Refus, refus, puis enregistrement tracé dans l'audit | Réussi |
| G7 | Générer le rapport PDF d'une machine sur une période | PDF valide, téléchargeable et conforme au chapitre 4.7 | Réussi |
| G7 bis | Rapport sans données : machine hors ligne, période ancienne, champs manquants | Le PDF est créé et signale les données absentes | Réussi |
| G7 ter | Rapport avec des paramètres invalides | Message clair, aucun téléchargement | Réussi |
| G7 quater | Rapport contenant un message piégé et des centaines d'événements | Le message reste du texte, le PDF passe à la page suivante | Réussi |
| Q1 | Lire le QR code de chaque machine | Adresse exacte de la fiche | Réussi |
| S17 | Décoder le contenu d'un QR code | Aucun secret ni information technique | Réussi |
| Q2 | Générer un QR code avec des entrées invalides | Erreur claire, aucun QR code produit | Réussi |
| G8 | Ouvrir l'adresse d'un QR code sans être connecté | Connexion, puis fiche de la machine | Réussi |
| M1 | Ouvrir toutes les pages en administrateur | Contenu affiché, aucune erreur JavaScript | Réussi |
| G10 | Utiliser l'interface sur un écran de téléphone (375 px) | Aucune page ne déborde en largeur | Réussi |
Vérifications faites à la main le même jour :

- trois rapports PDF ouverts avec le moteur PDF de Windows et relus avec `pdftotext` ;
- S19, recherche de secrets dans le code de l'interface : aucun, hormis le mot de passe de démonstration `demo` dans `js/api.js`, à supprimer avec les données fictives.

**Test manuel du QR code, le 22/12/2026 : réussi.** Étiquette scannée avec un vrai téléphone connecté au réseau local (serveur lancé avec `--reseau`) : la fiche de la machine s'ouvre après connexion. Le contenu des codes est aussi relu automatiquement par le lecteur logiciel des tests.

## Anomalies corrigées

| N° | Anomalie | Reproduction (ancienne version) | Correction |
| --- | --- | --- | --- |
| C1 | Aucun verrouillage après des échecs répétés (5.1) | Saisir 5 mots de passe faux, puis le bon : connexion acceptée | Verrouillage de 5 minutes, message identique |
| C2 | Session sans expiration (5.1) | Laisser une page ouverte : la session reste active | Fermeture après 15 minutes d'inactivité |
| C3 | Comptes, audit et modification des règles accessibles à un opérateur (5.2) | En opérateur, dans la console : `SO.api.getUsers()` | Refus par défaut dans `js/api.js` |
| C4 | Fonctions de l'API utilisables sans connexion (S1) | Sur la page de connexion, dans la console : `SO.api.getMachines()` | Session exigée |
| C5 | Rôle modifiable dans le navigateur | En opérateur, mettre `"role":"admin"` dans `so_user` (sessionStorage), puis ouvrir `admin.html` | Rôle lu dans le compte |
| C6 | Connexions et changements de statut absents de l'audit (5.7) | Se connecter ou acquitter une alerte, puis ouvrir le journal d'audit | Entrées ajoutées et gardées pendant la session |
| C7 | Seuil vide ou hors limites accepté | Vider le seuil du processeur et enregistrer : seuil à 0 | Valeurs contrôlées, ancienne et nouvelle valeur dans l'audit |
| C8 | Adresse IP imprimée sur l'étiquette QR (4.8) | Télécharger l'étiquette d'une machine | Adresse retirée |
| C9 | Statistiques du rapport calculées sur 24 h, quelle que soit la période | Demander un rapport sur 7 jours | Mesures de la période demandée |
| C10 | Rapport sans l'historique de traitement des incidents (4.7) | Préparer l'aperçu de SRV-DB-01 | Partie « Traitement des incidents » |
| C11 | Pas de filtre par période sur les alertes (4.5) | Ouvrir la page Alertes | Filtre ajouté |
| C12 | Tableau de bord plus large que l'écran d'un téléphone (G10) | Ouvrir le tableau de bord en 375 px de large | Mise en page corrigée |

## Anomalies ouvertes, à décider ou à traiter avec le serveur

| N° | Importance | Anomalie | Proposition |
| --- | --- | --- | --- |
| O1 | Haute | L'interface propose « Redémarrer l'agent », alors que l'agent ne doit **jamais exécuter une commande reçue du serveur** (4.1, 5.3) | Retirer cette action, ou modifier le cahier des charges en équipe |
| O2 | Haute | La règle « Machine hors ligne » attend 300 secondes ; le cahier fixe 45 secondes (4.4, test F8) | Choisir une valeur en équipe, puis aligner `js/data.js`, `SO.AGENT`, les textes et le README |
| O3 | Haute | Créer ou désactiver un compte affiche un message sans rien enregistrer (test G9) | À brancher sur l'API, avec la règle des 12 caractères |
| O4 | Haute | Révoquer un agent et créer une clé d'inscription sont simulés | À brancher sur l'API |
| O5 | Haute | Session, verrouillage et audit de démonstration sont dans le navigateur : l'utilisateur peut les modifier ou les effacer | Contrôles à refaire par le serveur |
| O6 | Moyenne | Les identifiants comme `m-7f3a9c` n'ont que 6 caractères : trop courts pour être « impossibles à deviner » (4.8, 5.2) | Identifiants UUID version 4 créés par le serveur |
| O7 | Faible | Une règle modifiée reprend sa valeur au changement de page | Disparaîtra avec la base de données |

## Tests impossibles sans serveur, agent ou base de données

| Tests | Ce qui manque |
| --- | --- |
| F1 à F11, F13 | Agents et moteur de détection |
| G9 | API des comptes |
| S2, S15 | Base de données |
| S4, S5, S11, S12 | Agents, jetons et HTTPS |
| S10, S13, S14, S18 | API |
| P1 à P5 | Déploiement réel |

F12 n'est vérifié qu'en partie : l'enregistrement du seuil est testé, pas son application aux collectes suivantes.
