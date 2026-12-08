# Référencement Google (Sprint 17)

Objectif : que la recherche **« Église Vie Céleste »**, **« EVC »** ou **« Vivre sur la terre comme au ciel »** mène au site
public (`https://eglisevieceleste.vercel.app/`).

## 1. Ce que contient le site

| Élément | Fichier | Rôle |
|---|---|---|
| Titre | `client/index.html`, `js/ui/layout.js` | « Église Vie Céleste (EVC) · Vivre sur la terre comme au ciel » sur l'accueil |
| Description | `client/index.html` | phrase sous le titre dans Google, avec les trois mots-clés |
| Adresse canonique | `client/index.html` | `https://eglisevieceleste.vercel.app/` : à changer avec le nom de domaine définitif |
| Aperçu des liens | `client/index.html`, `assets/og-image.png` | image 1200 x 630 et titre quand on partage le site sur WhatsApp ou Facebook |
| Données structurées | `client/index.html` (`#ld-site`, `#ld-church`), `js/core/seo.js` | Google comprend le nom du site (« EVC ») et la fiche de l'église ; adresse, téléphone, email, réseaux et horaires viennent de « Page Église » dans l'administration |
| Contenu sans JavaScript | `client/index.html` | titre, slogan et description lisibles avant le chargement du site |
| `robots.txt`, `sitemap.xml` | `client/` | site ouvert aux moteurs, plan du site |
| Administration exclue | `admin/robots.txt`, `admin/index.html` (`noindex`) | l'administration n'apparaît jamais dans Google |

`cd client && npm run test:seo` vérifie tout cela (13 points).

## 2. Inscrire le site dans Google Search Console

1. Ouvrir [Google Search Console](https://search.google.com/search-console) avec le compte Google de l'église.
2. **Ajouter une propriété** → **Préfixe d'URL** → `https://eglisevieceleste.vercel.app/`.
3. Méthode **Fichier HTML** (choisie) : le fichier donné par Google, `client/googleb732d832e5a01c41.html`, est publié à la racine
   du site. Ne pas le supprimer : Google le revérifie de temps en temps. Après le déploiement, cliquer sur **Valider**.
4. Menu **Sitemaps** : saisir `sitemap.xml`, puis **Envoyer**.
5. Menu **Inspection de l'URL** : coller l'adresse du site, puis **Demander une indexation**.

Google met en général quelques jours à quelques semaines pour afficher le site. La recherche « EVC » seule est très
concurrencée (autres sens du sigle) : « EVC Kinshasa » ou « église EVC » sortira plus vite.

## 3. Ce qui aide le plus ensuite

- **Fiche d'établissement Google** ([Google Business Profile](https://www.google.com/business/)) : nom « Église Vie Céleste (EVC) »,
  catégorie « Église », adresse, horaires des cultes, lien vers le site. C'est elle qui apparaît sur Google Maps et à droite des résultats.
- **Liens vers le site** depuis la page Facebook, la chaîne YouTube et TikTok de l'église.
- **Nom de domaine** propre (par exemple `eglisevieceleste.org`, Sprint 18) : mettre à jour l'adresse canonique, `og:url`, `og:image`,
  les données structurées, `robots.txt` et `sitemap.xml`, puis ajouter le nouveau domaine dans Search Console.

## 4. Limite connue

Les pages du site s'ouvrent avec des adresses en `#/` (`/#/news/…`). Google indexe l'accueil, mais pas chaque publication
séparément. Des adresses sans `#` (une page par publication) pourront venir avec le nom de domaine définitif.
