# SentinelOps

Plateforme de supervision informatique et de détection des incidents de cybersécurité, pour un petit parc de machines Windows et Linux.

Projet de fin d'études, Bachelor 3 Cybersécurité et réseaux, ECE Paris.

## Le but

Dans une petite structure, l'administrateur surveille souvent ses machines une par une et découvre les problèmes trop tard. SentinelOps rassemble tout au même endroit :

- **Surveiller** l'état des machines : processeur, mémoire, disque, services, présence sur le réseau.
- **Détecter** les anomalies avec des règles : disque saturé, service arrêté, échecs de connexion répétés, etc.
- **Traiter** chaque alerte, de l'ouverture à la résolution, en gardant l'historique.
- **Rendre compte** avec des rapports PDF, et ouvrir la fiche d'une machine avec un QR code.

SentinelOps détecte et alerte. Il n'agit pas sur les machines.

## Architecture prévue

```mermaid
flowchart LR
    A[Agents Windows et Linux] -->|HTTPS, JSON| S[Serveur : API et moteur de détection]
    N[Navigateur : interface Web] -->|HTTPS| S
    S --> B[(Base de données)]
```

Tout passe par le serveur, qui concentre les contrôles de sécurité. Ni les agents ni les navigateurs n'accèdent directement à la base.

| Partie | Technologie |
| --- | --- |
| Interface Web | HTML, CSS et JavaScript, sans bibliothèque |
| Serveur et API | Python, FastAPI |
| Agents | Python |
| Base de données | PostgreSQL (envisagée) |

## État d'avancement

Au 24 décembre 2026 :

| Partie | Responsable | État |
| --- | --- | --- |
| Interface Web | Anaïs | Utilisable avec des données fictives |
| Sécurité, rapports, QR codes et tests | Enzo | Partie interface faite ; contrôles côté serveur à venir |
| Agents Windows et Linux | Amon | En cours, code pas encore dans ce dépôt |
| Base de données et moteur de détection | Jephte | En cours, code pas encore dans ce dépôt |
| Serveur et API | Michael | À venir |

> **Attention :** l'interface n'est pas encore reliée à un serveur. Ses contrôles de sécurité tournent dans le navigateur : ils montrent le comportement attendu, mais ne protègent pas de vraies données.

## Lancer l'interface

Il faut Python 3.8 ou plus récent et un navigateur à jour. Aucune bibliothèque n'est à installer. Sur Mac et Linux, écrire `python3` au lieu de `python`.

```
git clone https://github.com/Enzo85097/SentinelOps.git
cd SentinelOps/sentinelops-frontend
python outils/serveur.py
```

- Interface : <http://127.0.0.1:8080/index.html>
- Tests fonctionnels : <http://127.0.0.1:8080/tests/index.html>

Comptes de démonstration, avec le mot de passe `demo` : `admin` (administrateur) et `mmahouvi` (opérateur). Ils disparaîtront quand l'API sera branchée.

## Documentation

- [Présentation de l'interface](sentinelops-frontend/README.md)
- [Documentation technique](sentinelops-frontend/docs/documentation-technique.md)
- [Guide utilisateur](sentinelops-frontend/docs/guide-utilisateur.md)
- [Cahier de tests](sentinelops-frontend/docs/cahier-de-tests.md)

## Contribuer

1. Créer une branche depuis `main`, puis ouvrir une pull request. Ne pas envoyer de code directement sur `main`.
2. Écrire un message de commit qui dit ce qui change.
3. Pour une modification de l'interface, relancer les tests.
4. **Ne jamais envoyer de mot de passe, de clé ou de jeton.** Les secrets vont dans un fichier `.env`, ignoré par Git.
