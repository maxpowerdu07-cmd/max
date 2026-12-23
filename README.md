# DryDock Safety

Coordination sécurité d'un navire en cale sèche (bêta) : zones de travaux par pont, permis, tests
atmosphériques, fire watch, registre d'accès, et ce que coûtent les arrêts, la cale et le matériel.
React 18 + three.js, en français (consignes aussi en anglais), anglais et bulgare. L'interface est celle
d'un logiciel naval : le plan général du navire au centre, les lieux nommés par leur plaque gravée, les
états par les panneaux de sécurité ; palettes nuit et jour (`docs/design.md`).

Trois façons de l'utiliser :

- **Serveur du chantier** : un ordinateur du chantier garde les données et les partage en direct entre
  les postes, avec des comptes et des rôles (administration, coordination, entreprise, lecture seule)
  et un journal de chaque modification.
- **App installée** sur les PC et Mac (Windows, macOS, Linux), reliée au serveur du chantier. Elle
  garde une copie du chantier et rouvre hors ligne.
- **Démo** sans serveur : la page web seule, ou l'artifact claude.ai. Données dans le navigateur,
  code coordination `DRYDOCK2026`.

Installation sur un chantier : [docs/installation.md](docs/installation.md).
Modèles 3D du module Tuyauterie : [docs/modeles-3d.md](docs/modeles-3d.md).

```bash
npm install
npm run server           # serveur du chantier sur http://localhost:8080 (après npm run build)
npm run dev              # page de développement http://localhost:5173, reliée au serveur s'il tourne
npm run desktop:dev      # app installée en développement (Rust et prérequis Tauri 2)
npm run desktop:build    # installateurs pour ce système -> src-tauri/target/release/bundle/
npm run build:artifact   # page unique pour l'artifact claude.ai -> artifact/drydock-safety-ios.html
npm run backup -- <dossier>   # copie de la base du serveur, même en marche
npm test                 # tests de l'app (vitest) et du serveur (node --test)
npm run lint
```

## Écrans

- **Aperçu** : profil du navire avec toutes les zones, points à traiter, validités (tests gaz, permis,
  fire watch) sur l'horloge, personnes en zone, journal, rapport journalier exportable et imprimable.
- **Plan** : le plan général, profil puis ponts, sur la même échelle de couples ; ajout et déplacement
  des zones, fiche de zone (statut, accès, permis, tests gaz, fire watch, EPI), navire en 3D ouvert ou
  fermé, module Tuyauterie & Tôlerie 3D. Lecture d'un plan général par l'IA.
- **Travaux** : registre des permis, par état (bloqués, à régulariser, à préparer, prêts, terminés) ou
  par entreprise.
- **Équipe** : tableau des entrées (qui est où, depuis quand, et ce qui bloque l'accès des zones vides),
  fire watch (en poste, veille après travaux, à libérer), coordination.
- **Coûts** : calendrier de cale (temps passé, travaux réalisés, retard projeté, matériel en location),
  main-d'œuvre exposée à un arrêt, actions qui font économiser, heures pointées par entreprise (export
  CSV), hypothèses de tarifs modifiables.

## Code

- `src/lib/actions.js` : chaque modification est une action (`zone.add`, `entry.in`, `check.add`…),
  appliquée par le même code dans le navigateur et sur le serveur ; droits par rôle (`may`).
- `src/lib/model.js` : données d'exemple et `analyze()`, qui calcule l'état de chaque zone, les
  alertes, les échéances, les heures et les coûts.
- `src/lib/sync.js` : lien avec le serveur (envoi immédiat, confirmation, direct par long polling,
  copie gardée sur l'appareil). `src/lib/api.js` : requêtes et session.
- `src/lib/desktop.js` : ce que l'app installée fait autrement (requêtes, enregistrement de fichiers).
  `src/lib/platform.js` : export de fichiers et lecture IA (via `window.claude` dans un artifact).
  `src/lib/hot.js` : quand une nouvelle version de l'artifact remplace la page ouverte, la vue et les
  champs saisis restent en place (`useKept` au lieu de `useState`).
- `src/App.jsx` : état, démarrage (démo ou serveur), actions. `src/views/*` : les écrans.
  `src/components/*` : écrans de connexion, comptes, feuilles, menus, ouverture ;
  `src/components/drawing/` : le plan du navire (profil, ponts, zones, plaques) ;
  `src/components/scene/` : le navire en 3D.
- `server/` : le serveur du chantier, en Node.js sans dépendance (`node:sqlite`, `node:http`).
- `src-tauri/` : l'app installée (Tauri 2). `.github/workflows/desktop.yml` : ses installateurs.
- `src/styles.css` : palettes, typographie et composants partagés ; `src/styles/*.css` : une feuille par
  zone de l'écran. `docs/design.md` : le système graphique, à lire avant de toucher un écran.
