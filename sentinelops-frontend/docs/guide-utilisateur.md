# Guide utilisateur

Ce guide décrit les parcours liés à la sécurité, aux alertes, aux rapports et aux QR codes. L'interface utilise pour l'instant des données de démonstration.

## Se connecter

1. Ouvrez l'adresse de SentinelOps dans un navigateur.
2. Saisissez votre identifiant et votre mot de passe, puis cliquez sur **Se connecter**.

- **Le message « Identifiant ou mot de passe incorrect » s'affiche.** Vérifiez les deux champs. Après 5 échecs de suite, la connexion est bloquée 5 minutes, même avec le bon mot de passe.
- **Vous n'avez pas de compte.** Seul un administrateur peut en créer un.

La session se ferme après 15 minutes sans action. Reconnectez-vous : la page que vous consultiez s'ouvre de nouveau. Sur un poste partagé, cliquez toujours sur **Se déconnecter**.

## Ce que chaque rôle peut faire

| | Opérateur | Administrateur |
| --- | --- | --- |
| Consulter les machines, les alertes et les événements | Oui | Oui |
| Traiter une alerte | Oui | Oui |
| Générer un rapport, télécharger une étiquette QR | Oui | Oui |
| Rouvrir une alerte résolue | Non | Oui |
| Modifier une machine ou une règle, consulter l'audit | Non | Oui |

## Traiter une alerte

1. Ouvrez **Alertes**. Les plus graves sont en haut.
2. Filtrez si besoin par statut, gravité, machine ou date.
3. Cliquez sur l'alerte pour ouvrir son dossier.
4. Cliquez sur **Acquitter** pour indiquer que vous l'avez vue.
5. Cliquez sur **Prendre en charge** pour en devenir responsable.
6. Une fois le problème réglé, cliquez sur **Résoudre** et expliquez la cause et l'action menée. Ce commentaire est obligatoire.

Chaque étape demande une confirmation et reste dans l'historique. On ne peut pas sauter une étape. Pour noter une vérification en cours, utilisez **Ajouter une note**.

## Générer un rapport PDF

1. Ouvrez **Rapports**, ou cliquez sur **Préparer un rapport** depuis la fiche d'une machine.
2. Choisissez la machine et les deux dates. Par défaut, ce sont les 7 derniers jours.
3. Cliquez sur **Préparer l'aperçu** et vérifiez le contenu.
4. Cliquez sur **Télécharger le PDF**.

Le rapport contient l'identité de la machine, les statistiques de ressources, les alertes et leur traitement, les événements importants, l'auteur et la date. Si vous changez la machine ou les dates, préparez un nouvel aperçu avant de télécharger.

« Aucune mesure reçue sur cette période » signifie que la machine n'a rien envoyé, ou que la période est plus ancienne que les mesures conservées.

## Étiqueter une machine avec un QR code

1. Ouvrez la fiche de la machine, partie **Étiquette QR**.
2. Si la page le demande, saisissez l'adresse du serveur sur le réseau, par exemple `http://192.168.1.23:8080/`, puis cliquez sur **Appliquer**.
3. Cliquez sur **Télécharger l'étiquette**, imprimez l'image et collez-la sur la machine.

Pour l'utiliser, scannez le code avec un téléphone connecté au même réseau. La page de connexion s'affiche, puis la fiche de la machine. Le code ne contient ni mot de passe ni information technique.

## Modifier une règle de détection (administrateur)

1. Ouvrez **Administration**, onglet **Règles de détection**.
2. Changez les chiffres dans la phrase, ou décochez **Active**.
3. Cliquez sur **Enregistrer** à droite de la règle.

Une valeur vide ou hors limites est refusée. L'onglet **Journal d'audit** montre l'ancienne et la nouvelle valeur. Dans cette version de démonstration, la modification est perdue quand vous changez de page.

La création et la désactivation de comptes, ainsi que la révocation d'agents, seront disponibles avec le serveur.
