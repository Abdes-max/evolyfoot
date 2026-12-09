# Audit ergonomique et esthétique : appli Joueur

9 décembre 2026. Complète l'audit du 5 décembre (`2026-12-05-audit-ergonomie-design.md`), dont les constats sur Player
venaient du code seul.

Méthode :

- appli Joueur lancée en version navigateur (Expo web), taille iPhone (390 × 844), thème sombre, fuseau Europe/Paris ;
- API simulée par un petit serveur local avec des données fictives (club fictif « U11 - FC Horizon ») ;
- 7 écrans capturés : connexion, Ma carte, Calendrier, Mes progrès, Messages, Supprimer mon compte, Notifications ;
- mesures dans la page : débordement horizontal, cibles tactiles sous 44 px, textes sous 12 px, éléments sans nom.

Limite : la version navigateur ne montre ni les feuilles d'actions natives (menu « Compte », motif d'absence), ni les
interrupteurs iOS, ni le clavier. Un passage sur TestFlight reste utile.

## Ce qui va bien

- Aucun écran ne déborde horizontalement ; aucun texte sous 12 px.
- Tous les éléments touchables ont un nom pour les lecteurs d'écran.
- La carte joueur est forte visuellement, le calendrier lisible (bloc date, type, titre, lieu, réponse).
- Réglages des notifications clairs, avec renvoi vers les réglages du téléphone.

## Constats et corrections

| #   | Écran                         | Constat                                                                                                                                    | Correction                                                                                                         |
| --- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------ |
| 1   | Ma carte                      | « Cette semaine » ne dit pas si le joueur doit encore répondre : un match convoqué sans réponse ne se repère que dans l'onglet Calendrier. | « À répondre au coach → » (vers le Calendrier), sinon « Présent ✓ », « Présent par défaut » ou le motif d'absence. |
| 2   | Ma carte                      | Écusson sans logo : « U- » pour « U11 - FC Horizon » (catégorie et tiret pris pour des initiales).                                         | Initiales du club sans catégorie ni ponctuation : « FH ».                                                          |
| 3   | Ma carte                      | « U11 - FC Horizon · U11 » : catégorie en double.                                                                                          | Catégorie ajoutée seulement si le nom ne la contient pas.                                                          |
| 4   | Cartes d'événement            | « samedi 13 décembre · RDV 13:15 · 14:00 – 15:30 » en gris sur deux lignes : l'heure du rendez-vous, l'info clé, se perd.                  | Date en gris, puis rendez-vous et horaires sur leur ligne, en blanc et en gras.                                    |
| 5   | Cartes d'événement            | « Y aller (Plans, Google Maps, Waze…) → » trop long : la flèche passe seule à la ligne.                                                    | « Itinéraire → ».                                                                                                  |
| 6   | Calendrier                    | Match annulé suivi de « Pas convoqué pour ce match » : message inutile.                                                                    | Rien sous un événement annulé, à part la raison du coach.                                                          |
| 7   | Calendrier, Progrès, Messages | « ‹ Retour » en haut d'un onglet, alors que la barre du bas y mène déjà.                                                                   | « Retour » seulement hors onglets (Notifications, Supprimer mon compte).                                           |
| 8   | Ma carte, Calendrier, Progrès | Tirer pour actualiser seulement dans Messages (constat #12 du 5 décembre).                                                                 | Tirer pour actualiser sur les trois écrans.                                                                        |
| 9   | Calendrier, Ma carte, Progrès | Cibles sous 44 px : filtres « À venir / Passés » (33 px), « Ajouter ma photo » (33 px), cases des évaluations (38 px avec la marge).       | 44 px minimum.                                                                                                     |

Non retenu :

- interrupteurs des notifications à 40 × 20 px : mesure de la version navigateur, le composant natif fait 51 × 31 px sur
  iPhone avec sa zone de toucher ;
- semaine du calendrier : vérifiée juste (jours d'entraînement de l'équipe et séances datées).

## Captures (après corrections)

| Ma carte                                            | Calendrier                                               | Mes progrès                                            |
| --------------------------------------------------- | -------------------------------------------------------- | ------------------------------------------------------ |
| ![Ma carte](2026-12-09-appli-joueur/02-accueil.jpg) | ![Calendrier](2026-12-09-appli-joueur/03-calendrier.jpg) | ![Mes progrès](2026-12-09-appli-joueur/04-progres.jpg) |

## Statut

Constats 1 à 9 corrigés et vérifiés sur la version navigateur. À publier avec la prochaine version de l'appli Joueur.
