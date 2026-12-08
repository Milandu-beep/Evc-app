# Site public (Sprint 13)

Site des fidèles et des visiteurs, dans `client/` (charte §6). Il deviendra la PWA au Sprint 14 sans changer de code de base.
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
- **Sécurité** : le texte venant de l'API n'est jamais interprété comme du HTML (construction du DOM nœud par nœud) ; politique de
  sécurité du contenu stricte (`vercel.json`) ; aucun jeton, aucun compte.

## 2. Écrans

| Route | Écran | API |
|---|---|---|
| `#/` | Fil : message du jour, bandeau des prochains événements, publications récentes mêlées, « Voir plus » | `/daily-messages/today`, `/events?when=upcoming`, `/news`, `/sermons`, `/gallery/albums` |
| `#/news/:slug` | Actualité complète | `/news/:slug` |
| `#/events` · `#/events/:slug` | À venir / passés ; détail (date à l'heure de Kinshasa, lieu, inscription, albums liés) | `/events`, `/events/:slug`, `/events/:slug/albums` |
| `#/sermons` · `#/sermons/:slug` | Prédications ; détail avec lecteur audio, vidéo ou YouTube, documents | `/sermons`, `/sermons/:slug` (+ compteurs `views`, `plays`, `downloads`) |
| `#/gallery` · `#/gallery/:slug` | Albums ; photos et vidéos d'un album, agrandissement au toucher | `/gallery/albums`, `/gallery/albums/:slug` |
| `#/messages` · `#/messages/:date` | Archive des messages du jour ; un message | `/daily-messages`, `/daily-messages/:date` |
| `#/church` | Église : à propos, mission, horaires, adresse, contact, réseaux sociaux (charte §2, §11, §12) | — |

Le **fil** fusionne les sources par date de publication. Chaque « Voir plus » demande la page suivante de chaque source encore
ouverte, puis réordonne l'ensemble : l'ordre reste chronologique sans route dédiée côté serveur.

## 3. Architecture

```
client/
  index.html        coquille, politique de sécurité du contenu
  config.js         adresse de l'API (locale ou Railway) et liens des réseaux sociaux : seul fichier de déploiement
  vercel.json       en-têtes de sécurité (Vercel)
  assets/           logo et icône
  css/site.css      jetons de couleur, mise en page mobile d'abord
  js/app.js         routes et coquille (en-tête, onglets)
  js/core/          api (lecture publique), i18n, routeur par fragment, formats de date (Kinshasa)
  js/ui/            construction du DOM, icônes, cartes, toasts, partage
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
cd client && npm test                    # i18n + parcours dans Chrome (API réelle, faux stockage, données de test nettoyées)
```

## 5. Déploiement de test

Comme l'administration : un projet Vercel dont le **Root Directory** est `client` (préréglage « Other », aucune commande de build).
Ajouter ensuite son adresse à la variable `CORS_ORIGIN` de l'API sur Railway (séparée par une virgule de celle de l'administration).

En ligne depuis le 2026-12-08 : projet Vercel `evc-site`, branche `feature/sprint-13-public-site`, adresse
**https://eglisevieceleste.vercel.app** (l'ancienne `evc-site.vercel.app` y redirige).

## 6. Plus tard

- **PWA (Sprint 14)** : manifeste, icônes, service worker (fil et pages consultés disponibles hors connexion), notifications.
- **Interactions sociales** (évolution, charte §16) : « j'aime », commentaires et compteurs de partages sous chaque carte, avec un
  rôle Membre. La ligne d'actions des cartes est prévue pour les accueillir.
