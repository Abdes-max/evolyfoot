# Audit ergonomique et esthétique : web, Coach et Player

5 décembre 2026. Périmètre : application web (evolyfoot.com, compte coach réel « U11 - ES Milloise », 14 joueurs),
application Coach (30 écrans) et application Player (8 écrans).

Méthode :

- 13 pages web capturées en largeur bureau (1440 px) et téléphone (390 px) ;
- mesures automatiques dans la page : débordement horizontal, cibles tactiles sous 44 px, textes sous 12 px ;
- lecture du code des trois applis ;
- règles du skill `ui-ux-pro-max` (accessibilité, toucher, typographie, navigation).

Les captures des écrans natifs de Coach et Player restent à faire (connexion à l'appli nécessaire) ; les constats mobiles
ci-dessous viennent du code.

## Ce qui va bien

- Aucune page web ne déborde horizontalement sur téléphone.
- Accueil, observations, messagerie et plan : hiérarchie claire, un seul bouton principal par carte.
- Thème sombre cohérent, accent bleu lisible, contrastes du texte courant au-dessus de 4,5:1 (audit d'août).
- Coach : 237 rôles d'accessibilité déclarés, zones sûres (encoche, barre d'accueil) gérées sur 32 fichiers.

## Constats priorisés

### P1 : bloque ou trompe le coach

|   # | Où                     | Constat                                                                                                                                                                                                                                                                                                                       | Correction proposée                                                                                                                                              |
| --: | ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
|   1 | Matchs importés (.ics) | Un titre de la ligue « J3 - CS MONT B LUZY - ET.S. MILLOISE » a trois parties : `fixtureFromTitle` (`packages/domain/src/calendar-import.ts`) ne le reconnaît pas. Le match est noté « Domicile » et l'adversaire est le titre entier. Le nom d'équipe « U11 - ES Milloise » ne correspond pas non plus à « ET.S. MILLOISE ». | Ignorer le préfixe de journée (`J3`), comparer sur le nom du club sans catégorie ni ponctuation, ne pas supposer « Domicile » quand l'équipe n'est pas reconnue. |
|   2 | Équipe (web et Coach)  | Boutons ✎ et ✕ de chaque joueur petits (~32 px) et collés : risque de supprimer au lieu de modifier. 75 cibles sur 95 sous 44 px sur téléphone.                                                                                                                                                                               | Une seule action « Modifier » par ligne ; la suppression passe dans la fiche joueur, avec confirmation.                                                          |
|   3 | Messages de Player     | Pas de `KeyboardAvoidingView` : sur iPhone, le clavier recouvre le champ de saisie. Le fil ne se rafraîchit jamais seul et ne se tire pas pour actualiser.                                                                                                                                                                    | Écran adapté au clavier, actualisation en tirant et toutes les 30 s quand l'écran est ouvert (comme la cloche du web).                                           |
|   4 | Messagerie web         | Le fil coach ↔ joueur ne se recharge qu'à l'ouverture et après envoi (bouton « Actualiser »).                                                                                                                                                                                                                                 | Actualisation automatique quand le fil est ouvert.                                                                                                               |

### P2 : gêne au quotidien, surtout au bord du terrain

|   # | Où                           | Constat                                                                                                                                                                                      | Correction proposée                                                                                                                                |
| --: | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
|   5 | Partout                      | Textes très petits : ~230 règles CSS web sous 12 px (jusqu'à 7 px), 186 tailles sur 603 dans Coach. Mesuré sur téléphone : 3 313 textes sous 12 px dans la bibliothèque, 719 dans la saison. | Plancher à 12 px pour le secondaire, 14 px pour les libellés d'action, 16 px pour le texte courant.                                                |
|   6 | Séance                       | « −5 min », « +5 min », ↑, ↓, « Remplacer » à ~32 px ; 42 cibles sur 54 sous 44 px.                                                                                                          | Boutons à 44 px ; regrouper ↑ ↓ et Remplacer dans un menu « ⋯ » par activité.                                                                      |
|   7 | Saison                       | 266 cibles sur 293 sous 44 px ; libellés de séances tronqués (« Se réorg… », « Fixer d'u… ») ; 7 couleurs de thèmes à la fois.                                                               | Sur téléphone, liste par semaine au lieu de la grille de 10 mois ; libellé complet au toucher ; couleurs limitées aux deux priorités et un neutre. |
|  7b | Saison                       | La grille des 36 semaines et les 10 mois disent deux fois la même chose.                                                                                                                     | Garder la grille des semaines, replier les mois par défaut sauf le mois en cours.                                                                  |
|   8 | Barre du bas (web téléphone) | 7 éléments, icônes seules, sans libellé.                                                                                                                                                     | 5 onglets avec libellé (Accueil, Séances, Matchs, Messages, Équipe) ; Observations et profil depuis l'accueil, comme dans Coach.                   |
|   9 | Matchs (téléphone)           | « + Nouveau match » et « Importer un calendrier » ont le même poids ; tournois et plateaux sont tout en bas, après 12 matchs.                                                                | Import en bouton secondaire ; onglets « Matchs / Tournois / Plateaux ».                                                                            |
|  10 | Équipe                       | La liste des joueurs arrive après le flux de calendrier, la compo type et l'ajout de joueur.                                                                                                 | Joueurs en premier, réglages de l'équipe repliés en bas.                                                                                           |
|  11 | Toutes les pages web         | La cloche des notifications chevauche le logo du club (en haut à droite).                                                                                                                    | Cloche décalée ou intégrée à l'en-tête.                                                                                                            |
|  12 | Coach et Player              | Tirer pour actualiser sur 2 écrans de Coach, aucun dans Player ; indicateur de chargement sur 4 écrans de Coach, aucun dans Player.                                                          | Actualisation par tirage sur les listes ; squelettes de chargement.                                                                                |

### P3 : finition et cohérence visuelle

|   # | Où                 | Constat                                                                                                                                        | Correction proposée                                                 |
| --: | ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
|  13 | Web ↔ mobile       | Deux palettes : accent `#3ec6f5` (web) contre `#2fd4ff` (mobile), fond `#0a0e15` contre `#070b12`. Le web ne lit pas `packages/design-tokens`. | Une seule source : `design-tokens` génère les variables CSS du web. |
|  14 | Web, Coach         | ~50 couleurs brutes dans le CSS web, 106 dans Coach, 16 dans Player.                                                                           | Remplacer par les couleurs sémantiques (succès, alerte, danger).    |
|  15 | Web ↔ mobile       | Le web utilise Manrope et Barlow Condensed (titres en capitales) ; les applis, la police du téléphone.                                         | Charger les deux polices dans les applis (`expo-font`).             |
|  16 | Web, Coach         | Emojis et symboles comme icônes : 🚀 (guide), 📍 (accueil), ★☆ (profil), ✎✕ (équipe), ☰.                                                      | Icônes dessinées du jeu existant (`icons.tsx`).                     |
|  17 | Navigation         | Libellés différents : « Vue d'ensemble » / « Accueil », « Mon équipe » / « Équipe ».                                                           | Mêmes noms partout.                                                 |
|  18 | Boutons principaux | « Valider cette séance », « Se connecter » : libellé petit collé à gauche, flèche à l'autre bout.                                              | Libellé centré, 16 px.                                              |
|  19 | Accueil (bureau)   | Carte « Ma saison » presque vide, grille déséquilibrée.                                                                                        | Fusionner « Ma saison » et le cycle en cours.                       |
|  20 | Coach et Player    | ~160 éléments touchables sur 261 sans nom pour les lecteurs d'écran dans Coach, ~10 sur 23 dans Player.                                        | `accessibilityLabel` sur les boutons à icône seule.                 |

## Lots de correction proposés

Chaque lot tient dans une seule PR, donc un seul déploiement.

1. **Lot A, P1** : import .ics (#1), actions de la liste des joueurs (#2), messages Player et messagerie web (#3, #4). Touche le web et
   les deux applis.
2. **Lot B, lisibilité et toucher** : plancher de tailles de texte, cibles de 44 px, barre du bas, séance, saison sur téléphone (#5 à #12).
3. **Lot C, cohérence visuelle** : palette unique, polices dans les applis, icônes, libellés, accessibilité (#13 à #20).

À vérifier après chaque lot : captures avant/après des mêmes pages, en bureau et téléphone, et mesures automatiques.

## Captures de l'appli Coach (version navigateur, compte réel)

- Accueil : le prénom était coupé en plein mot (« Abdesle / m, ») par la cloche, le thème et l'avatar sur la même ligne.
- Mesures (cibles sous 44 px / textes sous 12 px) avant correction : Équipe 43/58 et 52, Saison 148/270 et 389,
  Bibliothèque 668 textes sous 12 px, Profil 11/17.
- La carte du prochain match affichait « J3 - CS MONT B LUZY - ET.S. MILLOISE » comme adversaire (constat #1).

## Statut au 5 décembre 2026

- Lot A : corrigé (constats 1 à 4).
- Lot B : corrigé dans la même PR.
  - textes à 12 px minimum (web, Coach, Player ; hors schémas tactiques et graphiques) ;
  - boutons à 44 px ;
  - barre du bas du web à 5 onglets avec libellés ;
  - saison en liste de jours sur téléphone, mois passés masqués ;
  - joueurs avant les réglages (web et Coach) ;
  - import du calendrier en bouton secondaire ;
  - cloche décalée ;
  - accueil de Coach réorganisé ;
  - tirer pour actualiser les séances, matchs et observations de Coach.
    Vérifié sur les vraies pages en simulant les nouvelles règles : aucun débordement, aucun texte coupé.
- Fin du lot B :
  - onglets Matchs / Tournois / Plateaux (web et Coach) ;
  - menu « ⋯ » des activités de séance abandonné : à 44 px, les 5 boutons tiennent sur une ligne de téléphone, et un
    menu ajouterait un geste pour monter, descendre ou remplacer une activité.
- Lot C : corrigé (#13 à #19 ; #20 vérifié conforme sur l'appli réelle).
  - Ajouts hors audit :
    - écusson du club sur la carte joueur de Player ;
    - pastilles des onglets de Player à côté du libellé ;
    - réparation des matchs importés depuis un fichier .ics avant le lot A.
