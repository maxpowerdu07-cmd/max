# Installer DryDock Safety sur un chantier

Une installation se fait en trois temps :

1. **Le serveur du chantier**, sur un seul ordinateur du réseau du chantier. Il garde les données et les partage en direct.
2. **Les postes** : l'app installée sur les PC et Mac (Windows, macOS, Linux), ou le navigateur sur les tablettes et téléphones.
3. **Les comptes** : l'administrateur crée un compte par personne, avec son rôle.

Aucune connexion à Internet n'est nécessaire au fonctionnement : tout passe par le réseau du chantier.
Les données restent sur le serveur du chantier.

## 1. Le serveur du chantier

### Ce qu'il faut

| Point | Détail |
|---|---|
| Ordinateur | Allumé en permanence, branché au réseau du chantier : PC, mini-PC, NAS qui fait tourner Docker, machine virtuelle. Peu de ressources : 1 Go de mémoire suffit. |
| Logiciel | Docker, ou Node.js 22.13 ou plus récent. |
| Adresse fixe | Réservez une adresse IP au serveur dans le routeur (réservation DHCP). Les postes gardent cette adresse. |
| Pare-feu | Autorisez les connexions entrantes sur le port du serveur (8080 par défaut). |

Ouvrir le port 8080 :

- Windows : `netsh advfirewall firewall add rule name="DryDock Safety" dir=in action=allow protocol=TCP localport=8080`
- Linux avec ufw : `sudo ufw allow 8080/tcp`

### Installation avec Docker (conseillée)

Depuis le dossier du projet :

```bash
docker build -t drydock-safety .
docker run -d --name drydock --restart unless-stopped -p 8080:8080 -v drydock-data:/data drydock-safety
docker logs drydock
```

Le conteneur redémarre seul avec l'ordinateur.
Les données sont dans le volume `drydock-data` : elles survivent aux mises à jour du conteneur.

### Installation avec Node.js

Depuis le dossier du projet :

```bash
npm ci
npm run build
npm run server
```

Pour un démarrage automatique : un service systemd sous Linux, ou une tâche du Planificateur de tâches « Au démarrage » sous Windows, qui lance `node --disable-warning=ExperimentalWarning server/index.js` dans le dossier du projet.

### Réglages

Tous facultatifs, en variables d'environnement :

| Variable | Rôle | Par défaut |
|---|---|---|
| `DD_PORT` | Port d'écoute | `8080` |
| `DD_HOST` | Adresse d'écoute | `0.0.0.0` (toutes les cartes réseau) |
| `DD_DATA` | Dossier de la base de données | `./data` (Docker : `/data`) |
| `DD_TLS_CERT`, `DD_TLS_KEY` | Certificat et clé privée (PEM) pour servir en HTTPS | aucun : HTTP |
| `DD_ORIGINS` | Autres adresses web autorisées à appeler le serveur, séparées par des virgules | aucune |

### Premier démarrage : le compte administrateur

Au premier démarrage, le serveur affiche dans sa fenêtre (avec Docker : `docker logs drydock`) ses adresses et un code d'installation :

```
DryDock Safety 0.1.0, serveur du chantier
Données : /data
Adresses : http://localhost:8080  http://192.168.1.20:8080

Premier démarrage : ouvrez une des adresses ci-dessus et créez le compte administrateur.
Code d’installation : K7QM-2XPA
```

1. Ouvrez une de ces adresses dans un navigateur, ou dans l'app installée.
2. Saisissez le code d'installation, le nom du chantier, votre nom, votre email et un mot de passe de 8 caractères au moins.
3. Donnez le nom du premier navire, ou cochez « Commencer avec le navire d'exemple » pour essayer avec des données fictives.

Le code empêche une autre personne du réseau de prendre le serveur avant vous.
Il reste le même après un redémarrage, et ne sert plus une fois le compte administrateur créé.

### HTTPS

En HTTP, les mots de passe et les données circulent en clair sur le réseau du chantier.
Si le réseau est partagé, par exemple un Wi-Fi ouvert aux sous-traitants, servez le serveur en HTTPS :

```bash
DD_TLS_CERT=/chemin/serveur.crt DD_TLS_KEY=/chemin/serveur.key npm run server
```

Avec Docker, montez les fichiers en lecture seule :

```bash
docker run -d --name drydock --restart unless-stopped -p 8080:8080 -v drydock-data:/data \
  -v /srv/certs:/certs:ro -e DD_TLS_CERT=/certs/serveur.crt -e DD_TLS_KEY=/certs/serveur.key drydock-safety
```

Les adresses deviennent `https://…`. Le certificat doit être reconnu par les postes :

- **Certificat du service informatique** (autorité de certification interne) : la solution habituelle. Les postes qui ont l'autorité dans leur magasin de certificats l'acceptent, l'app installée comme les navigateurs. Sur les tablettes, installez l'autorité avec un profil de configuration.
- **Certificat public** : possible si le serveur a un nom de domaine, même s'il ne pointe que vers une adresse du réseau local.
- **Certificat auto-signé** : déconseillé. Les navigateurs affichent un avertissement, et l'app installée refuse la connexion tant que le certificat n'est pas installé sur le poste.

### Sauvegardes

La base de données est un seul fichier, `drydock.db`, dans le dossier des données.
Il contient tout : comptes, navires, journal, permis et photos des fiches de tests de gaz.
Les mots de passe y sont protégés (hachés avec scrypt), mais une sauvegarde reste un document confidentiel : rangez-la comme tel.

**À la main.** L'administrateur choisit « Télécharger une sauvegarde » dans le menu « … ».

**Chaque nuit.** La commande `npm run backup` fait une copie cohérente pendant que le serveur tourne :

```bash
# Linux (cron), à 2 h chaque nuit
0 2 * * * cd /opt/drydock-safety && npm run backup -- /mnt/nas/drydock
```

- Windows : une tâche planifiée qui lance `node --disable-warning=ExperimentalWarning server\backup.js D:\Sauvegardes\DryDock` dans le dossier du projet.
- Docker : montez un dossier de sauvegarde au lancement du conteneur (`-v /srv/drydock-sauvegardes:/backups`, dossier appartenant à l'utilisateur 1000 : `sudo chown 1000:1000 /srv/drydock-sauvegardes`), puis planifiez `docker exec drydock node --disable-warning=ExperimentalWarning server/backup.js /backups`.

Chaque copie s'appelle `drydock-AAAA-MM-JJ-HH-MM.db`. Gardez-en sur un autre disque que celui du serveur, et faites un essai de restauration de temps en temps.

**Restaurer.**

1. Arrêtez le serveur.
2. Dans le dossier des données, déplacez ailleurs `drydock.db` et, s'ils existent, `drydock.db-wal` et `drydock.db-shm`.
3. Copiez la sauvegarde dans le dossier des données sous le nom `drydock.db`.
4. Redémarrez le serveur.

### Mise à jour

Les données ne bougent pas pendant une mise à jour. Faites quand même une sauvegarde avant.

- Docker : récupérez la nouvelle version du projet, puis `docker build -t drydock-safety .`, `docker rm -f drydock` et la même commande `docker run` qu'à l'installation (même volume).
- Node.js : récupérez la nouvelle version, puis `npm ci`, `npm run build` et redémarrez le serveur.

## 2. Les postes

### L'app installée (Windows, macOS, Linux)

Au premier lancement, l'app demande l'adresse du serveur, par exemple `192.168.1.20:8080`.
Le poste la garde. Le lien « Changer de serveur », sous l'écran de connexion, permet de la modifier.

L'app garde sur le poste une copie du chantier :

- Si le serveur ne répond plus, l'app reste ouverte en lecture et le signale (« Hors-ligne »). Elle rouvre aussi sur cette copie.
- Les tests de gaz enregistrés hors ligne attendent sur le poste et partent au retour du réseau.
- Les autres modifications demandent le serveur : les boutons correspondants sont inactifs hors ligne.
- L'app se reconnecte seule quand le serveur répond à nouveau.

Les fichiers que l'app produit (rapport journalier, pointage, sauvegarde) s'enregistrent là où la personne le choisit.

### Les installateurs

Le workflow GitHub « Desktop installers » (`.github/workflows/desktop.yml`) les construit pour les trois systèmes :

- **Une version** : mettez à jour `version` dans `package.json`, puis poussez une étiquette, par exemple `git tag v0.2.0 && git push origin v0.2.0`. Les installateurs sont joints à une version GitHub en brouillon, à vérifier puis à publier.
- **Un essai** : onglet Actions, « Desktop installers », « Run workflow ». Les installateurs sont dans les artefacts de l'exécution.

| Système | Fichiers |
|---|---|
| Windows 10 et 11 | `.msi` (déploiement par le service informatique) et `-setup.exe` (installation par la personne) |
| macOS 11 et plus récent | `.dmg`, pour processeurs Apple et Intel |
| Linux | `.deb` (Debian, Ubuntu), `.rpm` (Fedora, RHEL), `.AppImage` (toutes distributions) |

Pour construire sur sa propre machine : Rust et les prérequis de Tauri 2 pour le système, puis `npm run desktop:build`.
Les fichiers sont dans `src-tauri/target/release/bundle/`.

### Installateurs non signés : ce que voient les personnes

Les installateurs ne sont pas encore signés. Les systèmes le signalent à la première installation.

- **Windows** : « Windows a protégé votre ordinateur ». Cliquez sur « Informations complémentaires », puis « Exécuter quand même ». L'app utilise WebView2, présent sur Windows 11 et sur Windows 10 à jour ; s'il manque, l'installateur le télécharge (Internet nécessaire une fois).
- **macOS** : l'ouverture est bloquée car le développeur n'est pas vérifié. Ouvrez Réglages Système, Confidentialité et sécurité, puis « Ouvrir quand même » en bas de la page. Si macOS indique que l'app « est endommagée », lancez dans le Terminal : `xattr -dr com.apple.quarantine "/Applications/DryDock Safety.app"`.
- **Linux** : `sudo apt install "./DryDock Safety_0.2.0_amd64.deb"`, ou `sudo dnf install "./DryDock Safety-0.2.0-1.x86_64.rpm"`, ou rendez l'AppImage exécutable (`chmod +x`) et lancez-la.

**Signer plus tard.** Ces avertissements disparaissent avec des installateurs signés :

- Windows : un certificat de signature de code (Authenticode), ou le service Azure Trusted Signing.
- macOS : un compte Apple Developer, un certificat « Developer ID Application » et la notarisation. Le workflow les prend en secrets GitHub : `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD`, `APPLE_TEAM_ID`.

### Tablettes et téléphones

Ouvrez l'adresse du serveur dans Safari ou Chrome, par exemple `http://192.168.1.20:8080`, et connectez-vous.
« Ajouter à l'écran d'accueil » donne une icône comme une app.
Pour un test de gaz, la tablette propose de prendre la fiche en photo.

Hors ligne, gardez l'onglet ouvert : la page continue d'afficher le chantier, et les tests de gaz partent au retour du réseau.
Une page fermée ne se rouvre qu'avec le réseau ; seule l'app installée rouvre hors ligne.

## 3. Les comptes

L'administrateur gère les comptes dans le menu « … », « Comptes ».

| Rôle | Ce que le compte peut faire |
|---|---|
| Administration | Tout, plus les comptes, le journal du serveur et les sauvegardes. |
| Coordination | Tout le chantier : navires, ponts, zones, permis, fire watch, consignations, location, coûts. Le journal du serveur. |
| Entreprise | Les zones à son nom (créer, modifier, changer le statut, supprimer), les entrées et sorties de zone, les tests de gaz. |
| Lecture seule | Consulter, sans rien modifier. |

- Pour un compte Entreprise, écrivez le nom de l'entreprise exactement comme sur les zones (par exemple « Nordweld Marine »). C'est ce nom qui donne les droits sur les zones.
- Une connexion dure 30 jours après la dernière utilisation.
- Mot de passe oublié : l'administrateur en donne un nouveau dans la fiche du compte. Chacun peut changer le sien (« Changer le mot de passe »).
- Désactiver « Compte actif » déconnecte la personne aussitôt, sur tous ses appareils.

La liste des personnes connectées est dans le menu « … ».
Le journal du serveur garde chaque modification acceptée, avec son auteur et son heure. On ne peut pas l'effacer.

## 4. Sans serveur : la démo

Sans serveur, la page (et l'artifact claude.ai) s'ouvre en démo : les données restent dans le navigateur, et le code coordination est `DRYDOCK2026`.
