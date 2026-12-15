# Modèles 3D pour le module « Tuyauterie & Tôlerie 3D »

Ce document décrit le fichier 3D que le module sait lire, et comment l'exporter depuis un logiciel de CAO.
Avec ce fichier, un tuyauteur tape le nom d'une ligne (par exemple `BW-101`) et la voit en surbrillance de bout en bout.
Un tôlier fait de même avec le repère d'une tôle ou d'un raidisseur.
Le panneau de sécurité relie ensuite la sélection aux données du chantier : espaces confinés, permis de feu, tests de gaz et vannes à consigner.

Sans fichier importé, le module affiche un tronçon de navire de démonstration, généré par le code (`src/lib/piping/demo.js`).

## 1. Fichier attendu

| Point | Règle |
|---|---|
| Format | glTF 2.0. De préférence un seul fichier binaire `.glb`. |
| `.gltf` en plusieurs fichiers | Sélectionnez ensemble le `.gltf`, son `.bin` et ses textures dans la fenêtre d'import. Le module signale les fichiers manquants. |
| Unités | Mètres, comme le veut glTF. Un modèle dont la plus grande dimension dépasse 3 000 unités est considéré en millimètres et réduit à l'échelle 1/1000 ; le module l'indique sous la vue. |
| Axes | Ceux de glTF (Y vers le haut). Les exportateurs glTF font la conversion. |
| Compression | Meshopt (`EXT_meshopt_compression`) et la quantification (`KHR_mesh_quantization`) sont gérées. **Draco n'est pas géré.** |
| Textures | PNG, JPEG ou WebP. **KTX2 / Basis n'est pas géré.** Les couleurs des matériaux suffisent : les textures n'aident pas le module. |

### Confidentialité

Le fichier est lu dans le navigateur, sur l'appareil.
Il n'est envoyé à aucun serveur et n'est pas enregistré dans l'application : après un rechargement de la page, le module revient au modèle de démonstration.

## 2. Un objet par pièce

Chaque pièce doit être un objet (un nœud glTF) distinct :

- un tronçon droit, un coude, un té ou une réduction (`pipe`) ;
- une vanne (`valve`) ;
- une bride (`flange`) ;
- une tôle (`plate`) ;
- un raidisseur ou un renfort (`stiffener`).

Ne fusionnez pas une ligne entière en un seul maillage : le module ne pourrait plus ni ordonner les pièces ni zoomer sur l'une d'elles.
N'utilisez pas l'instanciation GPU (`EXT_mesh_gpu_instancing`) pour les pièces des lignes, pour la même raison.

Un objet à plusieurs matériaux est accepté : les maillages enfants qui portent le nom du nœud restent une seule pièce.
Le reste du modèle (coque, cloisons sans repère, équipements, supports) est affiché comme structure : il devient transparent et grisé quand une ligne est sélectionnée.

## 3. Attributs dans les « extras »

Chaque objet porte ses attributs dans les `extras` glTF.
Dans three.js, ils arrivent dans `userData`.
Dans les logiciels, ils s'appellent souvent « propriétés personnalisées » ou « attributs utilisateur ».

Les noms d'attributs ne tiennent pas compte des majuscules.
Plusieurs orthographes sont acceptées, en français et en anglais.

| Attribut | Autres noms acceptés | Sens | Exemple |
|---|---|---|---|
| `line` | `ligne`, `line_id`, `lineid`, `pipeline`, `line_no`, `lineno` | Nom de la ligne. Écrit `bw 101`, `BW101` ou `bw_101`, il devient `BW-101`. | `"BW-101"` |
| `system` | `systeme`, `système`, `sys` | Système : code ou nom (voir § 5). Par défaut, le préfixe du nom de la ligne. | `"FO"`, `"Fuel oil"`, `"Combustible"` |
| `type` | `kind`, `category`, `categorie`, `catégorie` | `pipe`, `valve`, `flange`, `plate` ou `stiffener`. Les mots courants sont reconnus : coude, elbow, vanne, robinet, clapet, bride, tôle, cloison, bordé, raidisseur, renfort, profilé… | `"valve"` |
| `deck` | `pont`, `level`, `niveau` | Pont. | `"Tank top"` |
| `compartment` | `compartiment`, `room`, `local`, `space` | Compartiment où se trouve la pièce (voir § 5). | `"Pump room"` |
| `adjacent` | `other_side`, `autre_cote`, `autre_côté` | Pour une tôle : le compartiment de l'autre côté. | `"WBT 1S"` |
| `frame` | `couple`, `fr` | Couple, ou plage de couples. | `"84"`, `"86-87"` |
| `seq` | `sequence`, `séquence`, `order`, `ordre` | Ordre de la pièce dans sa ligne : 1, 2, 3… | `3` |
| `diameter` | `diametre`, `diamètre`, `dn`, `od`, `size` | Diamètre nominal, en millimètres. `"DN150"` et `"Ø 150 mm"` sont acceptés. | `150` |
| `thickness` | `epaisseur`, `épaisseur`, `thk` | Épaisseur, en millimètres. | `12` |
| `mark` | `repere`, `repère`, `tag`, `piece_mark`, `piecemark` | Repère d'une tôle ou d'un raidisseur. Par défaut, le nom de l'objet. | `"PL-1012"` |
| `penetration` | `pénétration`, `passage` | `true` pour une pièce de traversée de cloison ou de pont (fourreau). | `true` |
| `through` | `traverse`, `traversee`, `traversée` | Sur une traversée : le repère de la tôle traversée. | `"PL-8003"` |
| `confined` | `confine`, `confiné`, `espace_confine`, `espace_confiné` | `true` : le compartiment de l'objet est un espace confiné. | `true` |
| `length` | `longueur` | Longueur de la pièce, en mètres. Par défaut, elle est mesurée sur la géométrie. | `2.4` |

Les valeurs `true`, `yes`, `oui`, `1`, `y` et `o` valent « vrai ».

### Héritage

Un attribut posé sur un nœud parent s'applique à tous ses enfants ; la valeur la plus proche de la pièce l'emporte.
Exemple : posez `line`, `system` et `diameter` une seule fois sur un groupe `BW-101`, puis seulement `type` et `seq` sur chaque pièce.

Un attribut `type` inconnu (`support`, `hanger`…) laisse l'objet dans la structure.

### Compartiments décrits dans le modèle

Un nœud qui porte `compartment` sans `type`, `line`, `mark` ni `seq` décrit un compartiment.
Par exemple, le volume d'une citerne avec `{"compartment": "WBT 1P", "confined": true}` marque WBT 1P comme espace confiné.

### Exemple

Extrait d'un fichier `.gltf` (la partie JSON) :

```json
{
  "nodes": [
    { "name": "BW-101", "children": [1, 2, 3],
      "extras": { "line": "BW-101", "system": "BW", "diameter": 150 } },
    { "name": "BW-101_SEG01", "mesh": 0,
      "extras": { "type": "pipe", "seq": 1, "deck": "Tank top", "compartment": "Pump room", "frame": "92" } },
    { "name": "BW-101_VLV01", "mesh": 1,
      "extras": { "type": "valve", "seq": 2, "deck": "Tank top", "compartment": "Pump room", "frame": "91" } },
    { "name": "BW-101_PEN01", "mesh": 2,
      "extras": { "type": "pipe", "seq": 3, "penetration": true, "through": "PL-1027", "deck": "Double bottom", "compartment": "WBT 1S", "frame": "84" } },
    { "name": "PL-1027", "mesh": 3,
      "extras": { "type": "plate", "thickness": 12, "deck": "Tank top", "compartment": "Pump room", "adjacent": "WBT 1S", "frame": "84-88" } }
  ]
}
```

## 4. Sans attributs : lecture du nom des objets

Un objet sans attribut est lu d'après son nom, avec deux expressions régulières.
Toutes deux se modifient dans les réglages du module (icône à droite de « Importer un modèle »), sans tenir compte des majuscules.

### Lignes

Expression par défaut :

```
^(?<line>[A-Z]{1,4}-?\d{2,5}[A-Z]?)(?:[ _.-]+(?<part>[A-Z]*)[ _.-]?(?<seq>\d+))?
```

- `line` : le nom de la ligne, 1 à 4 lettres, un tiret facultatif, puis 2 à 5 chiffres.
- `part` (facultatif) : le genre de pièce. `V`, `VA`, `VLV`, `VALVE` et `VANNE` donnent une vanne. `FL`, `FLG`, `FLANGE`, `BR` et `BRIDE` donnent une bride. `PEN` donne une traversée. Tout autre code donne un tuyau.
- `seq` (facultatif) : le numéro de la pièce, utilisé comme ordre dans la ligne.

| Nom de l'objet | Résultat |
|---|---|
| `BW-101_SEG03` | ligne BW-101, tuyau, n° 3 |
| `FO-201_VLV02` | ligne FO-201, vanne, n° 2 |
| `SW-401-FLG-1` | ligne SW-401, bride, n° 1 |
| `BW-101_PEN01` | ligne BW-101, traversée, n° 1 |
| `HY501` | ligne HY-501, tuyau, sans numéro |

Si vos noms suivent une autre règle, écrivez votre propre expression avec au moins le groupe nommé `line`.
Les groupes `part` et `seq` sont facultatifs.

### Tôles et raidisseurs

Expression par défaut :

```
^(?<mark>(?:PLT|PL|BHD|STIF|STF|FB|HP)[ _-]?\d+[A-Z0-9-]*)
```

- `PL-1012`, `PLT-3`, `BHD-12` : tôles.
- `STF-2004`, `STIF-7`, `FB-…` (plat), `HP-…` (plat à boudin) : raidisseurs.

Votre propre expression doit contenir le groupe nommé `mark`.

## 5. Lien avec les données de sécurité

### Noms des compartiments

Le panneau de sécurité relie un compartiment du modèle aux zones de travail de l'application par le nom.
La comparaison ignore les majuscules, les accents, les espaces et les tirets : `Pump room`, `pump-room` et `PUMPROOM` sont le même compartiment.

Utilisez donc dans le modèle les mêmes noms que sur les plans de l'application, par exemple `Engine room`, `Pump room`, `WBT 1P` ou `Sea chest P`.
Une zone de travail est rattachée à un compartiment de deux façons :

- par le champ « Compartiment » de sa fiche, s'il est rempli ;
- sinon, par le local du plan où se trouve le centre de la zone.

Le champ « Ligne ou tôle concernée » de la fiche rattache aussi une zone à une ligne ou à une tôle précise, où qu'elle soit.

### Espaces confinés

Un compartiment traversé est un espace confiné si au moins une de ces conditions est vraie :

1. le modèle le marque `confined: true` ;
2. c'est une citerne ou un espace vide sur le plan de l'application ;
3. son nom l'indique : ballast, WBT, tank, citerne, cofferdam, void, peak, coqueron, double fond, chambre des pompes (pump room), caisson de prise d'eau (sea chest), puits à chaîne, duck keel, puisard… ;
4. une zone « espace confiné » de l'application s'y trouve.

Le panneau signale alors le dernier test de gaz, ou son absence.

### Systèmes sensibles

Les lignes de ces systèmes transportent un produit inflammable ou sous pression.
Un travail par point chaud prévu sur elles, ou dans un compartiment qu'elles traversent, déclenche une alerte.

| Code | Système |
|---|---|
| `FO` | Combustible |
| `HFO` | Combustible lourd |
| `DO`, `MGO` | Gazole, gazole marine |
| `LO` | Huile de graissage |
| `HY`, `HO` | Huile hydraulique |
| `TO` | Huile thermique |
| `FG` | Gaz combustible |

Les autres codes connus sont `BW` (ballast), `FW` (eau douce), `SW` (eau de mer), `FF` (incendie), `BG` (assèchement), `CA` et `SA` (air), `ST` (vapeur), `SE` (eaux usées) et `EX` (échappement).
Un code inconnu est accepté ; il est affiché tel quel, en gris, et n'est pas sensible.
La liste est dans `src/lib/piping/systems.js`.

## 6. Ordre des pièces et parcours A→Z

- Si **toutes** les pièces d'une ligne ont un `seq`, l'ordre vient de `seq`.
- Sinon, le module le reconstitue d'après la géométrie : deux pièces se suivent quand leurs extrémités se touchent, à la tolérance près.
- La tolérance se règle dans les réglages du module (5 cm par défaut, de 1 à 50 cm).
- Les embranchements sont parcourus après le tronc principal.
- Si une ligne reste en plusieurs morceaux, le panneau l'indique : vérifiez les pièces manquantes, ou augmentez la tolérance.

Les brides sont rattachées à leur ligne mais ne sont pas des étapes du parcours.

## 7. Export depuis un logiciel de CAO

### Principe

1. Exportez en glTF 2.0 binaire (`.glb`), ou vers un format intermédiaire (IFC, FBX, STEP) puis convertissez-le en `.glb`.
2. Gardez **un objet par pièce** et **le nom de chaque objet**.
3. Exportez les propriétés de chaque pièce dans les `extras` (option « propriétés personnalisées » ou « attributs »). Si votre chaîne d'export perd les propriétés, nommez les objets selon le § 4 : le module lira les noms.
4. Exportez en mètres.
5. N'activez pas la compression Draco.
6. Importez le fichier dans le module, puis vérifiez les compteurs (lignes, tôles, raidisseurs) affichés à droite.

Si rien n'est reconnu, le module affiche « Aucune ligne ni tôle reconnue ».
Vérifiez alors les attributs, ou adaptez les expressions des noms dans les réglages.

### Blender

1. Pour chaque objet, ajoutez les attributs dans *Propriétés de l'objet › Propriétés personnalisées* (par exemple `line` = `BW-101`, `seq` = `3`).
2. *Fichier › Exporter › glTF 2.0*.
3. Format : *glTF binaire (.glb)*.
4. *Inclure › Données › Propriétés personnalisées* : coché.
5. *Maillage › Appliquer les modificateurs* : coché.
6. *Compression* : décochée (Draco n'est pas géré).

### Compresser un gros modèle

L'outil libre `gltfpack` (bibliothèque meshoptimizer) compresse en meshopt, que le module lit.
Gardez les nœuds nommés et les extras, sinon les pièces sont fusionnées et perdent leurs attributs :

```
gltfpack -i navire.glb -o navire-compresse.glb -cc -kn -ke
```

## 8. Performances sur tablette

- Simplifiez la géométrie des pièces : une tablette de chantier affiche sans peine quelques centaines de milliers de triangles, pas des dizaines de millions.
- Exportez seulement la zone utile du navire (un bloc, une tranche, un local).
- Supprimez les textures : les couleurs des matériaux suffisent.
- Visez un fichier de quelques dizaines de mégaoctets au plus ; compressez-le avec `gltfpack` (§ 7).
- Le module ne redessine la vue que lorsqu'elle bouge, et partage les matériaux de surbrillance entre toutes les pièces.
