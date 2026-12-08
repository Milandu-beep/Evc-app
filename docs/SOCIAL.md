# Interactions sociales (Sprint 16)

Sous chaque publication du site (actualité, prédication, message du jour, événement, album) et sur chaque photo de la galerie,
une barre façon Facebook : **J'aime · Commenter · Partager**, avec les compteurs au-dessus. Aimer et commenter sont réservés aux
**membres connectés** (`docs/MEMBERS.md`) ; partager reste ouvert à tous. Les comptes Membres n'ont jamais accès à l'administration.

```
GET    /api/social/summary?targets=NEWS:<uuid>,PHOTO:<uuid>…  → compteurs de 60 cibles au plus (en-tête membre facultatif : « liked »)
PUT    /api/social/likes/:type/:id      → aimer (membre) ; idempotent
DELETE /api/social/likes/:type/:id      → retirer son « j'aime » (membre) ; idempotent
POST   /api/social/shares/:type/:id     → compter un partage (tout le monde)
GET    /api/social/comments/:type/:id   → commentaires visibles, du plus ancien au plus récent : ?page=, ?limit=
POST   /api/social/comments/:type/:id   → { body } : commenter (membre), 1 à 1000 caractères
DELETE /api/social/comments/:id         → supprimer son propre commentaire (membre) ; celui d'un autre : 404

GET    /api/admin/comments              → modération (Super Admin) : ?status=VISIBLE|HIDDEN, ?q=, ?page=, ?limit=
GET    /api/admin/comments/counts       → { visible, hidden, last24h }
PATCH  /api/admin/comments/:id          → { status: "VISIBLE" | "HIDDEN" } : masquer ou réafficher
DELETE /api/admin/comments/:id          → supprimer définitivement
```

`:type` vaut `NEWS`, `SERMON`, `DAILY_MESSAGE`, `EVENT`, `ALBUM` ou `PHOTO` (un média d'album). Chaque compteur répond
`{ likes, comments, shares, liked }`.

## 1. Règles

| Règle | Détail |
|---|---|
| Cible visible | on n'aime, ne commente et ne partage qu'une publication que le site affiche (publiée, non supprimée ; photo d'un album publié) : sinon 404 |
| Un « j'aime » par membre | contrainte unique (membre, type, cible) ; aimer deux fois ne compte qu'une fois |
| Auteur affiché | prénom et initiale du nom, initiales en avatar, badge « Membre » si l'adhésion est acceptée ; jamais l'email ni le téléphone |
| Texte brut | les commentaires sont affichés comme du texte, jamais interprétés comme du HTML |
| Commentaire masqué | n'apparaît plus sur le site et ne compte plus ; reste dans la modération, réaffichable |
| Compte supprimé | ses « j'aime » et commentaires partent avec lui (suppression en cascade) |
| Publication supprimée | les lignes qui la visent restent en base mais ne sont plus jamais servies (cible introuvable) ; la modération l'indique « Publication retirée » |
| Limites | 20 commentaires par quart d'heure et par adresse ; « j'aime » et partages : limite des compteurs publics |

Les partages sont un simple compteur (`share_counts`) : le site l'incrémente après le partage natif du téléphone ou la copie du
lien. Il n'identifie personne.

## 2. Site public

- **Cartes du fil et pages** : `socialBar` (`client/js/ui/social.js`). Les cartes affichées ensemble sont regroupées en une seule
  requête `/social/summary` (`client/js/core/social.js`), mise en mémoire et relue à la connexion ou à la déconnexion.
- **« J'aime »** s'affiche tout de suite, puis la réponse de l'API corrige le compteur (ou l'annule en cas d'erreur).
- **Pages de détail** : `socialBlock` ajoute la section **Commentaires** (`#comments`) sous la publication ; « Commenter » place le
  curseur dans la zone de saisie. Sur une carte, le lien « N commentaires » ouvre la page avec `?comments=1`.
- **Visionneuse de la galerie** : bouton « J'aime » sur chaque photo (cible `PHOTO`) et partage compté.
- **Visiteur sans compte** : « J'aime » et « Commenter » mènent à `#/join?then=<page>`, puis ramènent sur la page après l'inscription.
- Le service worker ne met jamais `/api/social` en cache : compteurs toujours à jour.

## 3. Administration

Page **Commentaires** (`#/comments`, Super Admin) : compteurs (visibles, masqués, dernières 24 h), recherche dans le texte, filtre
Tous / Visible / Masqué, une carte par commentaire (auteur, email, type de publication, texte, date, lien vers la publication sur le
site) avec **Masquer** / **Réafficher** et **Supprimer** (après confirmation). Chaque décision est tracée dans le journal d'audit
(entité `comments`).

## 4. Tests

`cd server && npm run test:social` (inscription de deux membres, j'aime idempotent, cible non publiée refusée, compteurs groupés,
commentaires, suppression du sien seulement, masquage, audit), puis les parcours dans Chrome : `cd client && npm test`
(visiteur renvoyé à l'inscription, j'aime, commentaire publié puis supprimé, compteur sur le fil, j'aime sur une photo) et
`cd admin && npm test` (masquer, réafficher, supprimer, audit).
