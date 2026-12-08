# Membres du site (Sprint 15)

Les visiteurs du site public peuvent créer un compte : **« Rejoindre la communauté Vie Céleste »** (suivre l'église, recevoir
ses nouvelles) ou **« Devenir membre de l'église »** (même compte, avec une demande d'adhésion que l'église examine). Ces comptes
n'ont **aucun accès à l'administration**. Ils préparent les interactions sociales du Sprint 16 (« j'aime », commentaires).

```
POST   /api/members/register     → inscription ; ouvre une session (mêmes jetons que /auth/login)
POST   /api/members/login        → connexion
POST   /api/members/refresh      → rotation du jeton de rafraîchissement
POST   /api/members/logout       → ferme la session du jeton fourni
GET    /api/members/me           → son profil
PATCH  /api/members/me           → nom, téléphone, langue, suivre l'église, nouvelles, demande d'adhésion, email (mot de passe exigé)
PATCH  /api/members/me/password  → change son mot de passe (ferme ses autres sessions)
DELETE /api/members/me           → supprime son compte (mot de passe exigé)

GET    /api/admin/members        → liste (Super Admin) : ?q=, ?membership=NONE|REQUESTED|MEMBER, ?page=, ?limit=
GET    /api/admin/members/counts → { total, community, requested, members }
PATCH  /api/admin/members/:id    → { membership?, isActive? } : accepter, refuser ou retirer une adhésion ; désactiver
```

## 1. Le compte

| Champ | Rôle |
|---|---|
| `firstName`, `lastName`, `email`, `password` | obligatoires à l'inscription ; mot de passe de 6 caractères au moins (10 pour les administrateurs), 72 octets au plus |
| `phone` | facultatif |
| `language` | `fr` ou `en` : la langue du site au moment de l'inscription |
| `membership` | `NONE` (communauté), `REQUESTED` (demande en attente), `MEMBER` (membre reconnu par l'église) |
| `followsChurch` | suit l'église (vrai par défaut) : bouton « Suivre » / « Abonné » de la page Église |
| `newsOptIn` | accepte de recevoir les nouvelles (notifications, quand l'application les enverra) |
| `isActive` | faux = compte désactivé par un Super Admin : sessions fermées, connexion refusée |

- **Inscription** : `requestMembership: true` crée directement une demande (`REQUESTED`). Un email déjà utilisé répond 409 avec
  l'erreur sur le champ `email`. 10 inscriptions par heure et par adresse IP.
- **Demande d'adhésion** : le membre la crée ou la retire depuis « Mon compte » (`PATCH /members/me { requestMembership }`) ; seul
  un Super Admin décide (`membership: "MEMBER"` pour accepter, `"NONE"` pour refuser ou retirer). Chaque décision est écrite dans le
  journal d'audit (`entity: "members"`). Les actions du membre sur son propre compte n'y sont pas écrites.
- **Suppression** : le membre supprime lui-même son compte, mot de passe à l'appui ; la ligne et ses sessions sont **effacées**
  (aucune donnée personnelle gardée).

## 2. Sessions et sécurité

Même mécanisme que les administrateurs (`docs/AUTH.md`) : jeton d'accès court + jeton de rafraîchissement opaque à rotation, seule
l'empreinte SHA-256 en base, réutilisation détectée (session fermée). `src/services/session.service.js` est une fabrique utilisée
par les deux, avec des **tables séparées** (`member_sessions`, `member_refresh_tokens`).

- Le jeton d'accès d'un membre porte `typ: "member"` : l'authentification des administrateurs le **refuse** (401), et un jeton
  d'administrateur est refusé sur `/api/members/me`. Un jeton de rafraîchissement de membre n'est pas accepté par `/auth/refresh`.
- La connexion, le changement d'email ou de mot de passe et la suppression du compte partagent le limiteur de la connexion
  (10 tentatives par 15 minutes et par IP). Même message pour un email inconnu et un mauvais mot de passe.
- Le membre est placé dans `req.member` (jamais `req.user`, réservé aux administrateurs et au journal d'audit).

## 3. Site public

| Route | Écran |
|---|---|
| `#/join` (`?type=member`, `?then=/church`) | Inscription : choix « Rejoindre la communauté » / « Devenir membre de l'église », prénom, nom, email, téléphone, mot de passe, nouvelles |
| `#/login` | Connexion |
| `#/me` | Mon compte : statut, « Devenir membre » / « Retirer ma demande », suivre l'église, nouvelles, informations, mot de passe, déconnexion, suppression du compte |

- **Bandeau** : bouton « Rejoindre » pour un visiteur, initiales du membre une fois connecté.
- **Page Église** : bouton « Suivre » (un visiteur est envoyé vers l'inscription, puis ramené sur la page) / « Abonné ».
- **Accueil** : carte « Rejoignez la communauté Vie Céleste » pour un visiteur sans compte ; « Plus tard » est mémorisé.
- **Session** (`js/core/member.js`) : jeton d'accès en mémoire, jeton de rafraîchissement dans le stockage local (l'application
  installée reste connectée) ; rafraîchissements sérialisés entre onglets (`navigator.locks`) ; un 401 déclenche un seul
  rafraîchissement puis la requête est rejouée.
- Le service worker ne met **jamais** `/api/members` en réserve.

## 4. Administration

« Membres du site » (Super Admin) : compteurs (inscrits, demandes en attente, membres, communauté), recherche, filtre par statut,
une carte par personne (demandes en attente en premier) avec ses actions : Accepter, Refuser, Retirer l'adhésion, Désactiver,
Réactiver (confirmation pour les décisions qui retirent quelque chose).

## 5. Tests

- `server/tests/members.test.mjs` (`npm run test:members`) : inscription, doublon, validations, cloisonnement avec
  l'administration, rotation et réutilisation, profil, demande d'adhésion, décisions du Super Admin, désactivation, mot de passe,
  suppression.
- Site (`client/tests/e2e.test.mjs`) : inscription « Devenir membre », « Suivre » depuis la page Église, « Mon compte »,
  déconnexion, reconnexion, suppression.
- Administration (`admin/tests/e2e.test.mjs`) : compteurs, demande acceptée, compte désactivé.
