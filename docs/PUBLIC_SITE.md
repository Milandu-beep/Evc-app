# Site public (Sprints 13 et 14, refonte façon Facebook)

Site des fidèles et des visiteurs, dans `client/` (charte §6), installable comme une application depuis le Sprint 14 (§6).
Pile de la charte : **HTML5, CSS3, JavaScript ES6**, sans framework ni compilation ; il ne lit que les routes **publiques** de l'API.

## 1. Principes : « léger comme Facebook Lite »

Décision du 8 décembre 2026 : le site reprend l'esprit de Facebook Lite, pensé pour les petits téléphones et les connexions lentes
de Kinshasa.

- **Un fil d'actualités** : la page d'accueil empile des cartes (message du jour, actualités, prédications, albums), la plus récente
  en haut ; les événements à venir défilent en bandeau horizontal au-dessus. « Voir plus » charge la suite à la demande (pas de
  défilement infini qui consomme des données sans qu'on le demande).
- **Une barre d'onglets** sous l'en-tête, icônes et libellés courts : Accueil, Événements, Prédications, Galerie, Église. L'onglet
  actif est souligné en bleu, comme dans Facebook Lite.
- **Cartes de publication** : en-tête avec le logo de l'église, le nom, le type et la date ; titre, extrait, image ; une ligne
  d'actions en bas (« Lire », « Écouter », « Voir l'album »… et « Partager »).
- **Partager** : partage natif du téléphone (WhatsApp, Facebook…) quand le navigateur le permet, sinon copie du lien.
- **Poids minimal** : polices du système (aucune police téléchargée), icônes SVG intégrées, miniatures dans le fil et image complète
  seulement sur la page de détail, chargement différé (`loading="lazy"`), dimensions réservées pour éviter les sauts, aucune
  bibliothèque. Les vidéos YouTube ne se chargent qu'au toucher (miniature d'abord).
- **Couleurs du logo** (`BRAND_GUIDE.md` §5) : en-tête bleu royal `#2F5DA8`, fond gris-bleu très clair, cartes blanches, bleu ciel
  `#29A8DF` en dégradé, rouge `#E31B23` en accent (fin bandeau, badges « Aujourd'hui » et « À la une »).
- **Langues** : français et anglais (sélecteur dans l'en-tête, choix mémorisé). Les contenus sont demandés dans la langue choisie ;
  l'API se replie sur le français quand la traduction manque.
- **Mode clair / sombre** : bouton lune / soleil dans l'en-tête. Sans choix, le site suit le réglage du téléphone ; le choix est
  mémorisé (`evc.site.theme`). Le thème est posé avant l'affichage (`js/theme-init.js`) pour éviter tout flash ; couleurs en
  variables CSS (`:root[data-theme="dark"]`).
- **Sécurité** : le texte venant de l'API n'est jamais interprété comme du HTML (construction du DOM nœud par nœud) ; politique de
  sécurité du contenu stricte (`vercel.json`) ; aucun jeton, aucun compte.

### Refonte façon Facebook (décision du 8 décembre 2026)

Le site garde la légèreté ci-dessus mais se vit comme l'application Facebook sur téléphone, moins « site sérieux » :

- **Barre de navigation en bas** (à portée du pouce) : Fil d'actu, Événements, Prédications, Galerie, Église. Toucher l'onglet
  ouvert remonte en haut. L'en-tête ne garde que le logo, la **cloche** et le **menu** (compte, mode sombre, langue, en panneau).
- **Fil d'actualité** : tout ce que l'église publie, **événements compris** (`/events?when=all&order=recent`), du plus récent au
  plus ancien ; les prochains événements en « stories » (affiche plein cadre, date en pastille). La suite se charge toute seule en
  arrivant en bas (« Voir plus » reste en secours, et reprend la main après une erreur réseau).
- **Publication** : en-tête (logo, nom, type en couleur, « il y a 3 h », public), texte court (3 lignes, « Voir plus » déplie),
  grande image qui **s'ouvre en grand au toucher**, puis un **bandeau du titre aux couleurs de l'image** : la couleur dominante est
  lue sur l'aperçu de 24 px servi par l'API (`placeholderUrl`, `js/ui/tint.js`), assombrie si besoin pour que le texte blanc reste
  lisible ; sans elle, couleurs du thème. Événements : seulement date, titre, heure, lieu (et places s'il y en a).
- **J'aime · Commenter · Partager** animés au toucher (rebond, éclat, inclinaison). **Commenter** ouvre les commentaires dans un
  **panneau qui monte du bas** (liste qui défile, zone de saisie en bas qui grandit avec le texte, bouton « Commenter ») ; un lien
  avec `?comments=1` (partage, notification, modération) ouvre ce panneau sur la page de la publication.
- **Images nettes** : `srcset` (480 à 1600 px) et `sizes`, le navigateur choisit selon l'écran et sa densité ; aperçu flou pendant
  le chargement. Les anciennes vignettes de 400 px étirées sur les téléphones haute densité rendaient les photos floues.
- **Rapidité** : connexions à l'API et à Cloudinary ouvertes d'avance (`preconnect`), réponses gardées 60 s en mémoire (retour sur
  un écran instantané, une seule requête pour deux écrans), entrée douce des écrans et des cartes. Mouvements désactivés si le
  téléphone demande moins d'animations. Icônes au trait uniquement, aucun autocollant.

## 2. Écrans

| Route | Écran | API |
|---|---|---|
| `#/` | Fil : message du jour, bandeau des prochains événements, publications récentes mêlées, « Voir plus » | `/daily-messages/today`, `/events?when=upcoming`, `/news`, `/sermons`, `/gallery/albums` |
| `#/news/:slug` | Actualité complète | `/news/:slug` |
| `#/events` · `#/events/:slug` | À venir / passés ; détail (date à l'heure de Kinshasa, lieu, inscription, albums liés) | `/events`, `/events/:slug`, `/events/:slug/albums` |
| `#/sermons` · `#/sermons/:slug` | Prédications ; détail avec lecteur audio, vidéo ou YouTube, documents | `/sermons`, `/sermons/:slug` (+ compteurs `views`, `plays`, `downloads`) |
| `#/gallery` · `#/gallery/:slug` | Albums ; photos et vidéos d'un album, agrandissement au toucher | `/gallery/albums`, `/gallery/albums/:slug` |
| `#/messages` · `#/messages/:date` | Archive des messages du jour ; un message | `/daily-messages`, `/daily-messages/:date` |
| `#/notifications` | Cloche : notifications envoyées par l'église (logo de l'église, pastille du type, image du contenu) ; non vues en couleur, vue au toucher puis page ouverte ; « Tout marquer comme vu » ; réglage des notifications de l'appareil | `/notifications/feed` |
| `#/join` · `#/login` · `#/me` | Comptes des membres : rejoindre la communauté ou devenir membre, se connecter, mon compte (`docs/MEMBERS.md`) | `/members/*` |
| `#/church` · `?tab=about` · `?tab=photos` | Page Église façon page Facebook : couverture et logo agrandissables (visionneuse avec partage), boutons Partager / Itinéraire / Écrire (WhatsApp), onglets Publications (présentation + fil), À propos (mission, horaires, adresse, contact, réseaux) et Photos | `/church`, fil, `/gallery/items?type=PHOTO` |

Tout ce qu'affiche la page Église (nom, logo, couverture, présentation, coordonnées, réseaux sociaux, horaires) se règle dans
l'administration, page « Page Église » (Super Admin) : voir `docs/CHURCH.md`. Un réseau sans lien n'est pas affiché.

Sous chaque publication et sur chaque photo : **J'aime · Commenter · Partager** avec les compteurs, et la section Commentaires sur
les pages de détail. Aimer et commenter demandent un compte Membre ; voir `docs/SOCIAL.md`.

Le **fil** fusionne les sources par date de publication. Chaque « Voir plus » demande la page suivante de chaque source encore
ouverte, puis réordonne l'ensemble : l'ordre reste chronologique sans route dédiée côté serveur.

## 3. Architecture

```
client/
  index.html        coquille, politique de sécurité du contenu
  config.js         adresse de l'API (locale ou Railway) : seul fichier de déploiement
  manifest.webmanifest, sw.js   application installable et réserves hors connexion (§6)
  vercel.json       en-têtes de sécurité (Vercel)
  assets/           logo et icône
  css/site.css      jetons de couleur, mise en page mobile d'abord
  js/app.js         routes et coquille (en-tête, onglets)
  js/core/          api (lecture publique), i18n, routeur par fragment, formats de date (Kinshasa)
  js/theme-init.js  thème clair / sombre posé avant l'affichage
  js/ui/            construction du DOM, icônes, cartes, toasts, partage, visionneuse photo
  js/pages/         un module par écran
  js/locales/       fr.js, en.js
  tests/            i18n et parcours de bout en bout dans Chrome sur la vraie API
```

L'administration (`admin/`) et le site sont **deux applications déployées séparément** : elles ne partagent pas de code à l'exécution.
Le serveur statique de développement est commun (`admin/scripts/serve.mjs`, qui prend le dossier à servir en argument).

## 4. Lancer

```bash
cd server && npm run dev                 # API sur http://localhost:3000 (CORS_ORIGIN doit contenir http://localhost:5600)
cd client && npm start                   # site sur http://localhost:5600
cd client && npm test                    # i18n, PWA + parcours dans Chrome (API réelle, faux stockage, données de test nettoyées)
```

## 5. Déploiement de test

Comme l'administration : un projet Vercel dont le **Root Directory** est `client` (préréglage « Other », aucune commande de build).
Ajouter ensuite son adresse à la variable `CORS_ORIGIN` de l'API sur Railway (séparée par une virgule de celle de l'administration).

En ligne depuis le 2026-12-08 : projet Vercel `evc-site`, branche `feature/sprint-13-public-site`, adresse
**https://eglisevieceleste.vercel.app** (l'ancienne `evc-site.vercel.app` y redirige).

## 6. Application installable (PWA, Sprint 14)

- **Manifeste** `manifest.webmanifest` : nom « Église Vie Céleste », nom court « Vie Céleste », affichage plein écran (`standalone`),
  couleurs du logo, icônes 192 et 512 px (dont une « masquable » pour Android) générées depuis `assets/branding/logo-light.png.png`,
  raccourcis Événements, Prédications, Message du jour. Icône iPhone : `assets/apple-touch-icon.png`.
- **Service worker** `sw.js` (à la racine pour couvrir tout le site), trois réserves :
  - *coquille* : tous les fichiers du site, mis en réserve à l'installation ; servis tout de suite puis rafraîchis en arrière-plan
    (une mise en ligne arrive à la visite suivante) ;
  - *api* : lectures publiques de l'API, réseau d'abord, réserve si la connexion manque : les pages déjà ouvertes restent lisibles
    hors connexion (l'administration `/api/admin` n'est jamais mise en réserve) ;
  - *images* : photos, réserve d'abord, limitée aux 80 plus récentes pour ménager la mémoire du téléphone.
  Changer `VERSION` dans `sw.js` vide les anciennes réserves. Chaque nouveau fichier du site doit être ajouté à `SHELL` :
  `tests/pwa.test.mjs` le vérifie (aucun oubli, aucun fichier disparu).
- **Installer** : quand le navigateur le permet (Chrome, Edge, Samsung Internet sur Android), une carte « Installer l'application
  Vie Céleste » apparaît en tête du fil ; sur iPhone, elle explique « Partager → Sur l'écran d'accueil ». « Plus tard » est mémorisé
  (`evc.site.installDismissed`) ; rien n'apparaît une fois l'application installée.
- **Hors connexion** : bandeau discret sous les onglets tant que le téléphone n'a pas de réseau.
- **Vercel** : `sw.js` servi sans cache (`Cache-Control: no-cache`) pour que les mises à jour soient vues ; manifeste en
  `application/manifest+json`.
- **Notifications push** (Sprint 17) : carte « Recevoir les nouvelles de l'église » sur l'accueil et interrupteur
  « Notifications sur cet appareil » dans « Mon compte » ; le service worker affiche la notification et ouvre la page au toucher
  (`docs/NOTIFICATIONS.md`).
- **Référencement** : titre, description, aperçu des liens et données structurées pour « Église Vie Céleste », « EVC » et
  « Vivre sur la terre comme au ciel » (`docs/SEO.md`).

## 7. Plus tard

- **Production (Sprint 18)** : nom de domaine de l'église et déploiement définitif (voir aussi `docs/SEO.md` §3).
