# Frontend administrateur (Sprint 12)

Interface d'administration de l'EVC, dans `admin/`. Elle consomme l'API décrite dans `API.md`, `AUTH.md` et `DASHBOARD.md`.
Charte : HTML5, CSS3, JavaScript ES6, **sans framework ni étape de compilation** (modules ES natifs). Thème sombre, accent or
(`assets/branding/BRAND_GUIDE.md` §16, `UI_SYSTEM.md`).

## 1. Lancer

```
cd server && npm run dev                     # API sur http://localhost:3000
cd admin  && npm start                       # interface sur http://localhost:5500
```

`admin/config.js` contient l'adresse de l'API (`apiBaseUrl`) : l'API locale quand l'interface est ouverte sur `localhost`,
l'API Railway (`https://evc-app-production.up.railway.app/api`) partout ailleurs. En local, l'origine `http://localhost:5500` doit figurer dans
`CORS_ORIGIN` du serveur (c'est la valeur de `.env.example`). Si l'adresse de l'API change, `config.js` est le seul fichier à adapter ; l'adresse de l'interface doit aussi figurer
dans `CORS_ORIGIN` de l'API.

Déploiement de test (2026-12-08, avancé du Sprint 15) : API sur Railway (`server/`, migrations et Super Admin au
pré-déploiement : `npm run db:deploy && npm run seed`, base Neon), interface sur Vercel (projet `evc-admin`, *Root Directory*
`admin`, préréglage *Other*, sans commande de build). Vercel : répertoire racine `admin/`. `vercel.json` ajoute les en-têtes de sécurité (`nosniff`, refus de
l'affichage dans un cadre, aucun référent, même politique de sécurité que `index.html` sans `localhost`) ; `.vercelignore` exclut
les tests, les scripts et les fichiers npm. L'URL du frontend s'ajoute alors à `CORS_ORIGIN` du serveur.

## 2. Architecture

```
admin/
  index.html            coquille unique (application monopage, navigation par #/chemin)
  config.js             adresse de l'API
  assets/               logos optimisés, icône
  css/admin.css         jetons de la charte graphique + composants
  js/app.js             démarrage, routes, garde des permissions
  js/core/              api (client HTTP + rafraîchissement), session, routeur, i18n, formats
  js/ui/                composants : DOM sûr, icônes, notifications (toasts), fenêtres, formulaires, tableaux, envoi de fichiers, mise en page
  js/locales/           textes FR et EN
  js/modules/           description déclarative de chaque module (champs, colonnes, filtres, transitions)
  js/pages/             écrans : connexion, tableau de bord, liste et fiche génériques, médias de la galerie, notifications,
                        administrateurs, compte
  scripts/serve.mjs     petit serveur statique de développement (sans dépendance)
  tests/                tests de bout en bout (Chrome sans interface, vraie API, vraie base)
```

**Un seul moteur pour tous les contenus** : liste (recherche, filtres, tri, pagination, corbeille), fiche (champs, traductions
FR/EN, image, publication, programmation, archivage, suppression, restauration). Chaque module ne fait que se **décrire**
(`js/modules/*.js`) : aucune logique dupliquée. Les écrans propres à un module (médias d'un album, documents et intervenants d'une
prédication, historique d'une notification) s'ajoutent à la fiche générique.

## 3. Sessions et sécurité

- **Jeton d'accès en mémoire**, jamais écrit sur disque. **Jeton de rafraîchissement dans `sessionStorage`** (propre à l'onglet, effacé
  à la fermeture) : chaque onglet a sa propre session, il n'y a donc jamais deux rafraîchissements concurrents du même jeton.
- Sur un **401**, le client appelle **une seule fois** `/auth/refresh` (les requêtes simultanées attendent le même rafraîchissement),
  puis rejoue la requête ; une requête partie avec l'ancien jeton et refusée après un rafraîchissement déjà terminé est simplement
  rejouée avec le nouveau jeton. Si le rafraîchissement échoue : retour à l'écran de connexion, avec un message.
- **Aucune donnée de l'API n'est insérée en HTML** : tout le DOM est construit élément par élément (`textContent`), ce qui ferme la
  porte aux injections (les textes des contenus sont du texte brut, cf. `API.md`).
- `Content-Security-Policy` stricte (scripts du site uniquement, aucun script en ligne).
- Les menus et les routes suivent les **permissions effectives** de `/auth/me` ; le serveur reste l'unique juge (un 403 est affiché
  proprement).

## 4. Écrans

| Route | Écran | Accès |
|---|---|---|
| `#/login` | Connexion | public |
| `#/` | Tableau de bord : indicateurs, alertes, agenda, activité récente | tous |
| `#/events`, `#/news`, `#/daily-messages`, `#/sermons`, `#/sermon-series`, `#/people`, `#/gallery` | Liste ; `/new` création ; `/:id` fiche | permission du module |
| `#/notifications` | Liste, création, planification, envoi, annulation, relance, historique, notification de test | `NOTIFICATIONS` |
| `#/admins` | Administrateurs : création et fiche complètes (nom, email, téléphone, photo), rôle, permissions, activation, mot de passe, sessions, corbeille | Super Admin |
| `#/members` | Membres du site : compteurs, recherche, filtre par statut, une carte par personne (accepter ou refuser une demande d'adhésion, retirer l'adhésion, désactiver) (`docs/MEMBERS.md`) | Super Admin |
| `#/comments` | Commentaires du site : compteurs, recherche, filtre Visible / Masqué, une carte par commentaire (masquer, réafficher, supprimer, lien vers la publication) (`docs/SOCIAL.md`) | Super Admin |
| `#/settings` | Page Église : identité (nom, logo, couverture), présentation FR / EN, coordonnées, réseaux sociaux, horaires des cultes (`docs/CHURCH.md`) ; lien « Voir sur le site » | Super Admin |
| `#/account` | Mon compte : informations personnelles (nom, téléphone, email, photo), rôle et accès, mot de passe, notifications push sur cet appareil (notifications de test, `docs/NOTIFICATIONS.md`), sessions ouvertes, déconnexion de partout | tous |

## 5. Interface

- **Langues** : français et anglais pour l'interface (sélecteur dans la barre du haut, choix mémorisé) ; les contenus se saisissent dans
  les deux langues (onglets FR / EN, le français obligatoire). Les codes de l'API (états, alertes) sont traduits côté interface.
- **Responsive, mobile d'abord** : barre latérale repliable (tiroir sous 960 px), tableaux qui deviennent des cartes sous 720 px,
  formulaires sur une colonne.
- **Accessibilité** : navigation au clavier, focus visible, libellés sur chaque champ, `aria-live` pour les messages, fenêtres modales
  avec piège du focus et fermeture par Échap, contraste AA (blanc sur bleu #2F5DA8 : 6,6:1), textes alternatifs.
- **Couleurs** : celles du logo (`BRAND_GUIDE.md` §5) : thème clair, bleu principal, bleu ciel en dégradé, rouge en accent (bandeau
  sous la barre du haut, badge « mis en avant »). Variables dans `css/admin.css` (`--blue`, `--sky`, `--red`, `--primary`).
- **Mode clair / sombre** : bouton lune / soleil dans la barre du haut ; sans choix, l'interface suit le réglage de l'appareil ; choix
  mémorisé (`evc.admin.theme`), thème posé avant l'affichage (`js/theme-init.js`). Couleurs du thème sombre en variables
  (`:root[data-theme="dark"]`), bleu principal éclairci pour garder le contraste.
- **Panneaux** : les fiches sont découpées en panneaux (icône, titre, aide) au lieu d'un long formulaire : `createForm({ layout:
  "panels" })` dans `js/ui/form.js`. Une section `collapsed: true` devient « Plus d'options », repliée (options secondaires :
  fin, capacité, inscription, couleur, icône d'un événement ; série et tags d'une prédication ; ordre d'un album) et s'ouvre
  d'elle-même si un de ses champs est en erreur. La description d'un événement est facultative (un titre et une date suffisent).
- **Tableau de bord** : bandeau d'accueil (salutation selon l'heure, date, message du jour prêt ou à écrire), actions rapides en
  couleur (créer un événement, une actualité, un message du jour…, selon les permissions), indicateurs en pastilles, puis « À
  traiter », la semaine en frise et l'activité.
- **Page Église** : même en-tête que le site (couverture, logo qui chevauche, nom, slogan) ; un toucher affiche la photo en grand,
  le bouton appareil photo change le logo ou la couverture et l'enregistre aussitôt.
- **Mots de passe** : bouton œil pour afficher ou masquer, sur tous les champs mot de passe (site et administration).
- **Avatar** : photo de profil de l'administrateur (barre du haut, liste des administrateurs), à défaut ses initiales.
- **Toasts** : ils restent en haut à
  droite, sous la barre du haut, et laissent passer les clics (seul leur bouton de fermeture réagit) pour ne jamais bloquer le bouton
  « Enregistrer » situé dessous.
- **Formulaires** : seules les valeurs modifiées sont envoyées (`PATCH` minimal) ; vider tous les champs d'une langue facultative la
  supprime (`en: null`). Les dates se saisissent à l'heure de l'église (Africa/Kinshasa) et sont envoyées en UTC.
- Espacements limités à 8, 16, 24, 32, 48, 64 et 96 px ; rayons 8 / 12 / 16 / 20 px ; une seule ombre ; transitions de 200 ms.

## 6. Tests

`cd admin && npm test` démarre l'API (avec un faux fournisseur de stockage : aucun envoi chez Cloudinary) et l'interface, puis pilote
Chrome sans interface : connexion, rafraîchissement automatique après expiration, tableau de bord, cycle complet d'un contenu
(création, traduction, publication, archivage, corbeille, restauration), envoi d'image, médias de la galerie, notifications,
administrateurs et permissions (menus masqués, 403), compte, langue, et affichage sur mobile, tablette et ordinateur (aucun
débordement horizontal). Page Église, membres du site, modération des commentaires et mode sombre sont aussi vérifiés. Variables : `CHROME_PATH` si Chrome n'est pas trouvé automatiquement ; `SHOTS=<dossier>`
pour garder des captures. Comme les tests du serveur, ils
utilisent la base de `server/.env`, refusent `NODE_ENV=production` et suppriment ce qu'ils créent.
