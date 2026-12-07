# Audit sécurité — 6 décembre 2026

Périmètre : site et API (`apps/web`, 110 routes), base (`packages/database`), apps mobiles Coach
(`apps/mobile`) et Player (`apps/mobile-player`), dépendances, CI/CD, image Docker. Méthode :
`/cso` (gstack), mode quotidien (seuil de confiance 8/10). Suite de l'audit du 5 novembre.

## Constat initial — corrigé

### 1. Flux de calendrier (.ics) — corrigé dans la PR #306

`apps/web/src/server/calendar-feed.ts`. L'éducateur saisit l'URL du flux ; le serveur la lit à
chaque ouverture de l'écran Matchs (30 fois par heure au plus). `isSafeFeedUrl` refuse les adresses
privées, mais :

- **Redirections suivies sans contrôle** : `fetch` suit les redirections par défaut. Une URL
  publique qui répond `302 Location: http://127.0.0.1:3000/…` (ou vers un autre conteneur) est
  suivie, et l'adresse finale n'est jamais vérifiée.
- **Plages manquantes** : seul `127.0.0.1` est bloqué dans `127.0.0.0/8` (`127.0.0.2` passe,
  vérifié), ainsi que `0.0.0.0/8`, `100.64.0.0/10` et les adresses IPv6 qui contiennent une IPv4
  (`::ffff:127.0.0.1`).
- **Résolution DNS en deux temps** : l'adresse vérifiée (`lookup`) n'est pas celle que `fetch`
  utilise ; un domaine qui change de réponse entre les deux (DNS rebinding) passe.

Scénario : un compte éducateur (inscription libre, essai gratuit) enregistre
`https://attaquant.example/feed.ics`, qui redirige vers une adresse interne. Le serveur émet la
requête GET depuis le conteneur de production. Il lit la réponse comme un fichier .ics ; si elle a ce
format, ses titres deviennent des matchs visibles par l'attaquant. Sinon, l'attaque reste à l'aveugle.

Impact actuel limité : le conteneur n'expose que l'app elle-même et Postgres (qui ne parle pas HTTP),
et l'hébergeur n'a pas de service de métadonnées. Mais toute brique HTTP interne ajoutée plus tard
deviendrait joignable.

Correction proposée : faire la vérification au moment de la connexion. Ajouter un dispatcher
`undici` dont le `lookup` refuse toute adresse non publique, et suivre au plus 3 redirections à la
main en revérifiant chacune. Compléter la liste des plages. Ajouter des tests unitaires : redirection
vers une adresse interne, `127.0.0.2`, `::ffff:127.0.0.1`.

## Contrôlé, conforme

| Point                              | Constat                                                                                                                                                                                                                                                                                                                        |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Authentification des routes        | 110 routes passées une à une. Seules les routes attendues sont publiques : connexion, inscriptions (coach, joueur, adjoint), mot de passe oublié/réinitialisé, vérification d'e-mail, contact, aperçu d'invitation par jeton, santé, webhook Stripe. Superadmin : toutes les routes passent par `guarded` (sauf login/logout). |
| Cloisonnement entre comptes (IDOR) | Écritures en `updateMany`/`deleteMany` sur `{ id, educatorId }` puis relecture ; les actions joueur/tuteur repartent de `linkedPlayerId` et du lien de suivi ; réponse à une demande de suivi vérifiée contre le joueur de l'éducateur.                                                                                        |
| Sessions                           | Jeton aléatoire 256 bits, stocké haché (SHA-256), 30 jours. Cookie `HttpOnly`, `SameSite=Lax`, `Secure`. Changement et réinitialisation du mot de passe : les autres sessions sont fermées.                                                                                                                                    |
| Mot de passe oublié                | Jeton haché, 1 h, usage unique en transaction, 3 demandes/h par compte et 10/h par adresse IP, lien construit sur `APP_URL` (pas sur l'en-tête Host).                                                                                                                                                                          |
| Superadmin                         | Cookie séparé, 5 essais / 15 min, « connexion en tant que » limitée à 30 min, journalisée, sans suppression de compte, mot de passe ni facturation.                                                                                                                                                                            |
| Webhook Stripe                     | Signature vérifiée (`stripe-signature`) avant tout traitement.                                                                                                                                                                                                                                                                 |
| Limites de débit                   | Adresse IP lue en fin de `X-Forwarded-For` (valeur ajoutée par Caddy) ; le conteneur web n'expose aucun port en direct.                                                                                                                                                                                                        |
| XSS                                | Aucun `dangerouslySetInnerHTML` hors script de thème statique ; e-mails échappés ; photos en data URL `image/*` affichées en `<img>`.                                                                                                                                                                                          |
| En-têtes                           | CSP, `frame-ancestors 'none'`, `X-Frame-Options`, `nosniff`, HSTS, `poweredByHeader: false`.                                                                                                                                                                                                                                   |
| Apps mobiles                       | Jeton dans le trousseau (`expo-secure-store`), API en HTTPS (`https://evolyfoot.com`) pour les builds de production, aucun secret dans les variables `EXPO_PUBLIC_*`, pas de WebView, liens ouverts uniquement vers notre domaine.                                                                                             |
| Secrets                            | Rien dans le dépôt ni dans l'historique git (clés Stripe, Brevo, GitHub, AWS, clés privées, URL Postgres avec mot de passe).                                                                                                                                                                                                   |
| CI/CD                              | Actions tierces épinglées par SHA, `permissions` minimales, aucun `pull_request_target`, valeurs `github.event.*` passées par `env:`.                                                                                                                                                                                          |
| Image Docker                       | Utilisateur non root (`nextjs`), aucun `.env` copié dans l'image finale.                                                                                                                                                                                                                                                       |
| IA                                 | Aucun appel à un modèle de langage dans l'application.                                                                                                                                                                                                                                                                         |

## Restant, accepté

- Dépendances : 56 alertes « hautes » (`pnpm audit --prod`), toutes de type déni de service et
  toutes dans l'outillage (CLI Expo, CLI Prisma, installation d'`onnxruntime-node`). Aucune n'est
  atteignable par une entrée utilisateur sur le serveur en production. À reprendre avec la prochaine
  montée de version d'Expo et de Prisma.
- Points déjà acceptés le 5 novembre (limites de débit en mémoire, plafond de taille fondé sur
  `Content-Length`) : inchangés.

## Reprise CSO — web, Coach, Player et e-mails

Revue statique du commit `695ae8b`, correspondant au correctif calendrier testé puis fusionné sur `master` dans la [PR #306](https://github.com/Abdes-max/evolyfoot/pull/306). Analyse des frontières d’accès aux données joueur, des sessions mobiles, des invitations, des notifications, des e-mails transactionnels et de la configuration de livraison. Les constats ci-dessous complètent la revue initiale.

### Priorité haute

**Les pages à jeton chargent Google Analytics en production.** Le layout racine charge le script pour les pages de réinitialisation du mot de passe, de confirmation d’e-mail et d’invitation joueur, tuteur ou adjoint. La configuration ne désactive pas les pages vues automatiques et n’expurge pas l’URL. Le script peut lire l’URL indépendamment de la politique de référent HTTP. Un jeton de réinitialisation valide peut permettre la prise de contrôle du compte s’il est collecté et accessible pendant sa fenêtre de validité. La configuration est vérifiée dans le code. La réception effective des jetons dans GA4 et leur consultation restent à établir. Retirer le tag des parcours sensibles, couvrir les transitions et référents de navigation, puis examiner les données collectées et le besoin de purge. [Layout](../../apps/web/src/app/layout.tsx#L49) · [Lien de récupération](../../apps/web/src/server/password-reset.ts#L75) · [Routes à jeton](../../apps/web/src/marketing-routes.ts#L17)

**Correctif local.** Le tag a été retiré de l’ensemble du site et la politique CSP n’autorise plus les domaines de collecte GA. La mise en production et la vérification des événements déjà collectés restent à faire.

### Priorité moyenne

- **Des notifications d’une équipe secondaire peuvent être envoyées aux adjoints de l’équipe principale.** Le choix des destinataires remplace l’identifiant d’équipe secondaire par celui du coach titulaire avant de rechercher les adjoints. Ceux-ci sont pourtant affectés à l’équipe qui les a invités. Les notifications peuvent inclure des extraits de messages Player et des noms de joueurs ou de demandeurs. Le calcul des demandes en attente élargit aussi le périmètre des adjoints de l’équipe principale. Conserver l’identifiant d’équipe pour sélectionner les adjoints, borner les compteurs au même périmètre et examiner les notifications historiques. [Destinataires](../../packages/database/src/prisma-repositories.ts#L528) · [Périmètre des adjoints](../../packages/database/src/auth-service.ts#L129) · [Contenu](../../packages/database/src/notification-service.ts#L43)
- **La révocation d’un tuteur peut laisser un accès actif.** La sélection d’un enfant vérifie le lien de suivi puis écrit séparément `linkedPlayerId`. La révocation supprime le lien et ajuste le pointeur en plusieurs opérations. En cas de chevauchement, le pointeur peut encore viser l’enfant révoqué. Le tableau de bord, la messagerie et les réponses aux convocations s’appuient sur ce pointeur. L’export du compte inclut aussi le joueur sélectionné et ses évaluations. Vérifier la relation effective dans ces services et rendre atomiques les modifications du lien et de l’enfant sélectionné. [Sélection](../../packages/database/src/player-children-service.ts#L84) · [Révocation](../../packages/database/src/tutor-service.ts#L72) · [Tableau de bord](../../packages/database/src/player-dashboard-service.ts#L162) · [Messagerie](../../packages/database/src/messaging-service.ts#L41) · [Réponses](../../packages/database/src/player-rsvp-service.ts#L23) · [Export](../../packages/database/src/prisma-repositories.ts#L391)
- **Supprimer un joueur peut supprimer le compte du tuteur et ses accès dans d’autres équipes.** Le champ `linkedPlayerId` indique l’enfant affiché, mais sa clé étrangère conserve `ON DELETE CASCADE`. La suppression de cet enfant supprime donc le compte Player qui l’affiche et, en cascade, ses autres liens de suivi. Passer la clé étrangère à `ON DELETE SET NULL` et gérer la sélection d’un autre enfant autorisé sans supprimer le compte. [Schéma](../../packages/database/prisma/schema.prisma#L79) · [Migration](../../packages/database/prisma/migrations/20260910190000_add_player_accounts_and_invites/migration.sql#L6) · [Suppression](../../packages/database/src/prisma-repositories.ts#L1015)
- **Un appareil déconnecté peut encore recevoir des notifications Coach ou Player.** Le retrait dépend d’un jeton gardé en mémoire et d’une requête réseau dont les échecs sont ignorés. La déconnexion révoque la session, tandis que le serveur continue de sélectionner les appareils par compte. Cela peut exposer des extraits de messages ou des informations sur un jeune joueur sur un appareil partagé. Associer les inscriptions push à une session révocable et retirer leur autorisation côté serveur lors de la déconnexion, de l’expiration et de la révocation. Prévoir des aperçus génériques par défaut. [Coach](../../apps/mobile/lib/push.ts#L35) · [Player](../../apps/mobile-player/lib/push.ts#L34) · [Appareils](../../packages/database/prisma/schema.prisma#L212) · [Envoi](../../packages/database/src/notification-service.ts#L148)
- **Certains envois d’e-mails n’ont pas de quota applicatif.** Le renvoi de confirmation crée un nouveau jeton et lance un envoi à chaque appel authentifié, y compris si l’adresse est déjà vérifiée. Le destinataire reste l’adresse du compte. Les convocations peuvent également être renvoyées plusieurs fois et ciblent, entre autres, l’adresse saisie par le coach dans la fiche joueur. Ajouter des quotas par compte et destinataire, un délai entre relances et une validation à une seule adresse par fiche. Les limites effectives de Brevo restent à vérifier. [Renvoi](../../apps/web/src/server/email-verification.ts#L58) · [Création du jeton](../../packages/database/src/email-verification-service.ts#L29) · [Destinataires](../../packages/database/src/convocation-service.ts#L86) · [Envoi de convocation](../../apps/web/src/server/convocation.ts#L100) · [Validation de la fiche](../../packages/database/src/roster-service.ts#L122)
- **Un changement de mot de passe ne révoque pas les liens de récupération existants.** Le changement met à jour le mot de passe et retire des sessions. Un lien précédemment émis conserve sa validité jusqu’à expiration ou consommation. Invalider les liens en cours avec le changement de mot de passe dans la même transaction. [Changement](../../packages/database/src/educator-profile-service.ts#L128) · [Contrôle du lien](../../packages/database/src/password-reset-service.ts#L62)

### Durcissement et points à vérifier

| Surface           | Constat et suite                                                                                                                                                                                                                                                                                                                                                                                                             |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| SMTP              | TLS implicite sur 465. Sur 587, port recommandé dans le guide Brevo, STARTTLS est opportuniste côté client. Exiger TLS pour le relais de production et conserver Mailhog comme configuration locale. Vérifier le port et la configuration en service. [Transport](../../apps/web/src/server/mailer.ts#L19) · [Guide](../delivery.md#L111)                                                                                    |
| Alertes mobiles   | Les aperçus détaillés sont activés par défaut et le canal Android est public. L’affichage dépend aussi des réglages système. L’émetteur Expo ne présente pas de jeton d’accès. Vérifier la configuration « Enhanced Push Security » avant d’activer l’authentification correspondante. [Préférences](../../packages/domain/src/notification-preferences.ts#L23) · [Émetteur](../../apps/web/src/server/notifications.ts#L28) |
| Demandes de suivi | Une demande déjà en attente peut produire une notification supplémentaire. Émettre l’alerte lors d’une insertion effective et borner les relances. [Demande](../../packages/database/src/player-children-service.ts#L94) · [Écriture](../../packages/database/src/prisma-repositories.ts#L249)                                                                                                                               |
| PostgreSQL        | Compose partage les identifiants entre le bootstrap, les migrations et le web. Prévoir un rôle d’exécution limité distinct du rôle de migration. [Compose](../../docker-compose.yml#L15)                                                                                                                                                                                                                                     |
| Réseau VPS        | Le web rejoint un réseau partagé et les limites par IP se fient à `X-Forwarded-For`. Vérifier quels conteneurs peuvent joindre le web directement et limiter cet accès au proxy de confiance. [Réseau](../../docker-compose.yml#L87) · [Limitation](../../apps/web/src/server/rate-limit.ts#L40)                                                                                                                             |
| Déploiement       | Le workflow transmet des secrets via SSH avec une clé d’authentification client, sans empreinte hôte déclarée. Le déclenchement manuel peut prendre une image d’une ref différente du Compose pris sur `master`, selon les protections GitHub. Épingler la clé hôte et faire correspondre le Compose et les images à la même révision autorisée. [Workflow](../../.github/workflows/cd.yml#L95)                              |
| Stores            | Des étapes de livraison utilisent encore des tags d’action mutables. Les épingler par SHA dans les workflows de soumission et promotion ayant accès aux identifiants stores. [Store daily](../../.github/workflows/store-daily.yml#L34) · [Soumission iOS](../../.github/workflows/submit-ios-app-store.yml#L99)                                                                                                             |

### Vérifications et limites

- **69 tests ciblés réussis.** 46 tests web couvrent le calendrier, la récupération, la confirmation, les invitations, les tuteurs, les push et les convocations. 23 tests de la base couvrent les préférences et la composition des notifications, la validation d’e-mail et les jetons de session. Ces suites ne démontrent pas le comportement de la production ni la protection contre les courses relevées.
- Les profils de production Coach et Player utilisent HTTPS. Le stockage natif des sessions s’appuie sur SecureStore et les liens push sont transformés en routes internes. Les gabarits d’e-mail échappent les valeurs HTML, les liens applicatifs utilisent `APP_URL` avec Compose et la récupération garde un jeton haché et limité dans le temps.
- Restent à vérifier sur les environnements concernés. Collecte et historique GA4, suivi de clic Brevo, SPF/DKIM/DMARC, réception et négociation SMTP réelles, permissions et affichage sur les appareils iOS/Android, protections GitHub, configuration Caddy/VPS et état des avis de dépendances. Aucun envoi ni interrogation de la production pendant cette reprise.
- Le stockage de l’outil Codex Security a refusé la création du rapport canonique en raison des permissions de son dossier parent. Ce document consigne la revue CSO locale. Aucun changement de code ni publication des constats pendant cette reprise.
