# Authentification avancée (Sprint 11)

Ce document décrit les sessions des administrateurs (jeton d'accès court + jeton de rafraîchissement), les permissions fines par
module et la gestion des comptes administrateurs par le Super Admin. Il complète la section « Authentification » de `API.md`.

```
POST   /api/auth/login              → connexion : jeton d'accès + jeton de rafraîchissement
POST   /api/auth/refresh            → nouveau couple de jetons (rotation)
POST   /api/auth/logout             → ferme la session du jeton de rafraîchissement fourni
POST   /api/auth/logout-all         → ferme toutes ses sessions
GET    /api/auth/me                 → profil (avec les permissions effectives)
PATCH  /api/auth/me                 → modifie son profil : nom, téléphone, photo, email (tous les rôles, §2 bis)
POST   /api/auth/me/photo           → envoie et associe sa photo de profil (tous les rôles, §2 bis)
GET    /api/auth/sessions           → ses sessions ouvertes
DELETE /api/auth/sessions/:id       → ferme une de ses sessions
PATCH  /api/auth/password           → change son mot de passe (ferme ses autres sessions)

/api/admin/admins                   → gestion des administrateurs (Super Admin uniquement, voir §4)
```

## 1. Principes

- **Jeton d'accès court** (JWT HS256, 15 minutes par défaut) : envoyé dans `Authorization: Bearer <jeton>`. Il ne contient que
  l'identifiant de l'administrateur (`id`) et celui de sa session (`sid`) ; **ni rôle ni permission** : ils sont relus en base à chaque
  requête, comme depuis le Sprint 1.
- **Jeton de rafraîchissement opaque** (64 octets aléatoires, base64url) : il sert uniquement à `POST /auth/refresh` et `POST /auth/logout`.
  La base n'en conserve que l'**empreinte SHA-256** : une fuite de la base ne donne aucun jeton utilisable.
- **Session** : chaque connexion ouvre une session (table `admin_sessions`). Chaque requête authentifiée vérifie que la session
  existe, n'est ni fermée ni expirée, et que le compte est actif et non supprimé. **Fermer une session coupe l'accès immédiatement**,
  y compris pour les jetons d'accès déjà émis (déconnexion, désactivation, changement de mot de passe).
- **Rotation** : chaque rafraîchissement consomme le jeton présenté et en émet un nouveau. Un jeton déjà consommé qui est présenté
  à nouveau signale un vol probable : **toute la session est fermée** (`REUSE_DETECTED`) et l'événement est tracé.
- **Durées** : un jeton de rafraîchissement vit 30 jours (renouvelé à chaque rotation) ; une session ne dépasse jamais 90 jours
  après la connexion, même rafraîchie. Au-delà, il faut se reconnecter.
- **Aucun cookie** : les jetons circulent dans le corps JSON et l'en-tête `Authorization` (le cookie reste refusé, comme au Sprint 5).

| Variable | Défaut | Rôle |
|---|---|---|
| `JWT_EXPIRES_IN` | `15m` | durée du jeton d'accès : un nombre suivi de `s`, `m`, `h` ou `d` (`15m`, `1h`…), de 1 minute à 24 heures |
| `REFRESH_TOKEN_TTL_DAYS` | `30` | durée d'un jeton de rafraîchissement (1 à 90) |
| `SESSION_MAX_DAYS` | `90` | durée maximale d'une session (≥ `REFRESH_TOKEN_TTL_DAYS`, 365 au plus) |

**Mise à jour d'un `.env` existant** : l'ancienne valeur `JWT_EXPIRES_IN=7d` est désormais **refusée au démarrage** (un jeton
d'accès de 7 jours rendrait la déconnexion inutile). La remplacer par `15m` ou supprimer la ligne. Après déploiement, les anciens
jetons (sans session) sont refusés : chaque administrateur se reconnecte une fois.

### Côté frontend (Sprint 12)

- Garder le jeton d'accès **en mémoire** ; garder le jeton de rafraîchissement le moins exposé possible (`sessionStorage` ou stockage
  de l'application installée) et ne jamais l'envoyer ailleurs qu'à `/auth/refresh` et `/auth/logout`.
- Sur un **401**, appeler **une seule fois** `/auth/refresh`, puis rejouer la requête. Les rafraîchissements doivent être
  **sérialisés** (un seul à la fois, partagé entre les onglets) : présenter deux fois le même jeton ferme la session.
- Si `/auth/refresh` répond 401 : retour à l'écran de connexion.

## 2. Connexion, rafraîchissement, déconnexion

### Réponse commune (`login` et `refresh`)

```json
{
  "token": "<jwt d'accès>",
  "tokenType": "Bearer",
  "expiresIn": 900,
  "refreshToken": "<jeton opaque>",
  "refreshExpiresAt": "2027-01-06T08:00:00.000Z",
  "sessionId": "8c1d…",
  "admin": { "id": "…", "email": "…", "firstName": "…", "lastName": "…", "role": "ADMIN", "isActive": true,
             "permissions": ["EVENTS", "NEWS"], "createdAt": "…", "updatedAt": "…" }
}
```

`token` garde son nom du Sprint 1 (compatibilité). `expiresIn` est en secondes. `admin.permissions` est la liste **effective**
(toutes les permissions pour un Super Admin).

### POST `/auth/login`

Inchangé pour l'appelant (corps `{ email, password }`, 10 tentatives par 15 minutes et par IP), mais ouvre une session et renvoie la
réponse commune. La session garde le navigateur (`User-Agent`, 255 caractères) et l'adresse IP de connexion, visibles par leur seul
propriétaire. À chaque connexion, les sessions du compte expirées ou fermées depuis plus de 30 jours sont purgées.

### POST `/auth/refresh`

Corps `{ "refreshToken": "…" }`. Limité à 60 appels par 15 minutes et par IP. **200** : réponse commune (nouveau couple, même `sessionId`).
**401** (« Session expirée, reconnectez-vous ») dans tous les cas d'échec, sans détail : jeton inconnu, expiré, déjà utilisé (la session
est alors fermée), session fermée ou trop ancienne, compte désactivé ou supprimé. **422** si le corps est invalide.

### POST `/auth/logout`

Corps `{ "refreshToken": "…" }`, **sans** jeton d'accès (il peut être expiré). Ferme la session correspondante. Toujours **200**, même si
le jeton est inconnu ou la session déjà fermée (aucune information divulguée). Tracé (`LOGOUT`) quand une session est fermée.

### POST `/auth/logout-all` (authentifié)

Ferme **toutes** les sessions du compte, y compris la session courante. Réponse : `{ "revoked": 3 }`. Tracé (`LOGOUT`, `{ all: true }`).

### GET `/auth/sessions` (authentifié)

Sessions ouvertes du compte, de la plus récente à la plus ancienne : `id`, `createdAt`, `lastUsedAt`, `expiresAt`, `userAgent`,
`ipAddress`, `current` (session du jeton utilisé).

### DELETE `/auth/sessions/:id` (authentifié)

Ferme une session **du compte** (404 pour celle d'un autre compte ou déjà fermée). Fermer sa session courante est permis (équivaut
à une déconnexion). Tracé (`SESSION_REVOKE`).

### PATCH `/auth/password` (authentifié)

Corps `{ "currentPassword": "…", "newPassword": "…" }`. Mot de passe : 10 à 72 caractères (limite de bcrypt), différent de l'actuel.
**403** si `currentPassword` est faux (pas 401, que le frontend réserve au rafraîchissement ; limité comme la connexion), **422** sinon. Le mot de passe est enregistré (bcrypt, coût 12),
**toutes les autres sessions sont fermées** (`PASSWORD_CHANGED`) ; la session courante reste ouverte. Tracé (`PASSWORD_CHANGE`, sans
aucun mot de passe).

## 2 bis. Profil personnel (tous les rôles, Sprint 12)

Chaque administrateur, **Super Admin comme Admin**, gère ses propres informations. Le rôle et les permissions n'en font pas partie
(champs ignorés) : seuls le Super Admin peut les changer, depuis `/admin/admins`.

### PATCH `/auth/me` (authentifié)

Corps (tous les champs facultatifs) : `firstName`, `lastName` (1 à 80 caractères), `phone` (6 à 30 caractères parmi `+ 0-9 espace ( ) . -` ;
`null` ou `""` l'efface), `photoId` (identifiant d'une image prête du dossier `profiles/admins` ; `null` la retire), `email`.
**Changer d'email** exige `currentPassword` : **403** s'il manque ou est faux (même limiteur que la connexion), **409** si l'email est
déjà utilisé. Réponse : le profil complet (`photo: { id, url, thumbnailUrl, width, height }` ou `null` ; jamais `photoId`).
Tracé (`UPDATE`, entité `admins`, `changes: { by: "self", fields: [...] }`, sans mot de passe).

### POST `/auth/me/photo` (authentifié, multipart)

Champ `file` (JPEG, PNG ou WebP, mêmes règles que `/storage/upload`). Le fichier est rangé d'office dans `profiles/admins` (un champ
`folder` éventuel est ignoré) puis associé au compte ; la réponse est le profil à jour. Ouvert à **tout** administrateur, même sans
permission de module (contrairement à `/storage/upload`). **422** sans fichier.

## 3. Permissions fines

Le rôle reste celui de la charte (§4). Les **permissions** précisent ce qu'un **Admin** peut gérer, module par module :

| Permission | Routes d'administration |
|---|---|
| `EVENTS` | `/admin/events` |
| `NEWS` | `/admin/news` |
| `DAILY_MESSAGES` | `/admin/daily-messages` |
| `GALLERY` | `/admin/gallery` |
| `SERMONS` | `/admin/sermons`, `/admin/sermon-series` |
| `PEOPLE` | `/admin/people` |
| `NOTIFICATIONS` | `/admin/notifications` |

- **Super Admin** : toutes les permissions, toujours (sa liste enregistrée est ignorée).
- **Admin** : seulement celles de sa liste. Un compte créé sans liste reçoit **toutes** les permissions (comportement des sprints
  précédents ; la migration les donne aussi aux Admins existants). Une liste vide est permise : l'Admin n'accède alors qu'au tableau
  de bord et à son propre compte.
- **Sans la permission : 403** « Permission requise : NEWS » (la réponse contient `errors: [{ field: "permission", message: "NEWS" }]`).
- **Communs à tous les Admins** : `/admin/dashboard` et `/auth/*`. **Stockage** (`/storage`) : il sert aux images de couverture de
  tous les modules ; il exige **au moins une** permission.
- Les permissions sont **relues en base à chaque requête** : un retrait prend effet immédiatement.
- Les notifications créées automatiquement par les modules (Sprint 9) ne demandent pas la permission `NOTIFICATIONS` : elles sont une
  conséquence de la publication, pas une action sur le module des notifications.

## 4. Gestion des administrateurs (Super Admin)

```
GET    /api/admin/admins                    → liste (filtres : role, active, search ; page, limit ≤ 100)
POST   /api/admin/admins                    → création
GET    /api/admin/admins/:id                → détail (+ nombre de sessions ouvertes)
PATCH  /api/admin/admins/:id                → firstName, lastName, email, phone, photoId, role, permissions, isActive
POST   /api/admin/admins/:id/password       → nouveau mot de passe (ferme toutes ses sessions)
POST   /api/admin/admins/:id/revoke-sessions→ ferme toutes ses sessions
DELETE /api/admin/admins/:id                → suppression logique (ferme toutes ses sessions)
POST   /api/admin/admins/:id/restore        → restauration (compte restauré désactivé)
GET    /api/admin/admins/permissions        → liste des permissions disponibles
```

Réservé au **Super Admin** (403 pour un Admin). Le mot de passe n'apparaît jamais dans une réponse ni dans le journal.

- **Création** : `email`, `firstName`, `lastName`, `password` (10 à 72 caractères), `role` (`ADMIN` par défaut), `permissions` (facultatif),
  `phone` et `photoId` (facultatifs, mêmes règles qu'au §2 bis ; la photo s'envoie d'abord par `/storage/upload` dans `profiles/admins`).
  Un changement d'email par le Super Admin ne demande pas de mot de passe ; **409** si l'email est pris.
  **409** si l'email est déjà utilisé, y compris par un compte supprimé (le restaurer).
- **Garde-fous** (409) : un Super Admin ne peut ni se désactiver, ni changer son propre rôle, ni se supprimer ; le **dernier Super
  Admin actif** ne peut être ni rétrogradé, ni désactivé, ni supprimé.
- **Désactivation** (`isActive: false`), **suppression** et **nouveau mot de passe** ferment toutes les sessions du compte.
  Rétrogradation et retrait de permissions prennent effet à la requête suivante, sans fermer les sessions.
- **Journal d'audit** (entité `admins`) : `CREATE`, `UPDATE` (noms des champs modifiés, et les permissions avant/après), `DELETE`,
  `RESTORE`, `PASSWORD_CHANGE`, `SESSION_REVOKE`. Ces lignes restent réservées au Super Admin dans l'activité du tableau de bord.

## 5. Journal d'audit : nouvelles actions

| Action | Quand |
|---|---|
| `LOGOUT` | déconnexion (une session ou toutes) |
| `PASSWORD_CHANGE` | mot de passe changé (par soi-même ou par un Super Admin) |
| `SESSION_REVOKE` | session fermée depuis `/auth/sessions/:id` ou par un Super Admin |
| `TOKEN_REUSE` | jeton de rafraîchissement réutilisé : session fermée par sécurité |

Le rafraîchissement lui-même n'est **pas** tracé (trop fréquent) : `lastUsedAt` de la session en tient lieu.

## 6. Données

- `admins.permissions` : tableau de l'énumération `Permission`, toutes les valeurs par défaut.
- `admin_sessions` : `adminId`, `createdAt`, `lastUsedAt`, `expiresAt` (limite absolue), `revokedAt`, `revokedReason`
  (`LOGOUT`, `LOGOUT_ALL`, `REVOKED`, `PASSWORD_CHANGED`, `ACCOUNT_DISABLED`, `ACCOUNT_DELETED`, `REUSE_DETECTED`), `userAgent`, `ipAddress`.
- `refresh_tokens` : `sessionId`, `tokenHash` (SHA-256, unique), `expiresAt`, `usedAt` (consommé par une rotation), `createdAt`.
  Supprimés avec leur session.

## 7. Tests

`npm run test:auth` (base réelle) : connexion, compte relu à chaque requête, jetons falsifiés, refus des jetons sans session, configuration ;
`npm run test:sessions` : idem pour les sessions (réponse de connexion, rotation, réutilisation simultanée, purge, configuration) ;
`npm run test:admins` : permissions par module, gestion des administrateurs, garde-fous (dont le dernier Super Admin actif, vérifié quand
le compte seed est le seul Super Admin actif) et audit ;
`npm run test:profile` : profil personnel (`PATCH /auth/me`, `POST /auth/me/photo` sans permission de module), changement d'email,
champs de profil gérés par le Super Admin, audit.
