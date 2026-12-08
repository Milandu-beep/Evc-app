# EVC APP - PROJECT CHARTER
Version : 1.20
Statut : Validé
Historique : 1.1 (2026-11-20) — roadmap révisée (Sprints 2.5 et 3 à 12) ; 1.2 (2026-11-20) — stockage : Cloudinary (images) + Supabase Storage (PDF, audio), Cloudflare R2 en évolution possible ; 1.3 (2026-11-20) — vidéos hébergées (MP4/WebM) via Cloudinary en plus des liens YouTube ; 1.4 (2026-11-20) — Cloudinary pour tous les fichiers (images, vidéos, PDF, audio), Supabase Storage abandonné ; 1.5 (2026-11-20) — roadmap : Événements en Sprint 4, authentification avancée en Sprint 5 ; 1.6 (2026-11-20) — roadmap en 15 étapes (Actualités, Messages du jour, Galerie, Prédications avant les notifications et le tableau de bord) ; 1.7 (2026-11-20) — Actualités (5) et Messages du jour (6) réalisés ; 1.8 (2026-11-20) — Galerie (7) réalisée ; 1.9 (2026-11-20) — Prédications (8) réalisées, avec la table générique People ; 1.10 (2026-11-20) — Notifications (9) : architecture découplée (NotificationService, FakeProvider, OneSignalProvider désactivé sans clés) ; 1.11 (2026-11-24) — Tableau de bord (10) : API en lecture seule (indicateurs, alertes, agenda, activité), voir docs/DASHBOARD.md ; 1.12 (2026-12-07) — Authentification avancée (11) : sessions, jeton de rafraîchissement à rotation, permissions par module, gestion des administrateurs, voir docs/AUTH.md ; 1.13 (2026-12-08) — Frontend administrateur (12) : interface HTML/CSS/JS sans framework dans admin/, voir docs/ADMIN_FRONTEND.md ; 1.14 (2026-12-08) — couleurs du logo (bleu, blanc, touche de rouge) pour l'administration et le site, profil personnel pour tous les administrateurs, rôles documentés (docs/ROLES.md), site public au style léger « Facebook Lite », interactions sociales en évolution ; 1.15 (2026-12-08) — site public (13) terminé : page Église façon page Facebook réglée depuis l'administration (docs/CHURCH.md), formulaires en panneaux, mode clair / sombre ; roadmap : comptes Membres (15) avant les interactions sociales (16), déploiement de production en 17 ; 1.16 (2026-12-08) — PWA (14) : site installable, lisible hors connexion (docs/PUBLIC_SITE.md §6) ; 1.17 (2026-12-08) — comptes Membres (15) : « Rejoindre la communauté Vie Céleste » ou « Devenir membre de l'église », adhésion décidée par le Super Admin, aucun accès à l'administration (docs/MEMBERS.md) ; 1.18 (2026-12-08) — interactions sociales (16) : « j'aime », commentaires et partages sur les publications et les photos, modération des commentaires par le Super Admin (docs/SOCIAL.md) ; 1.19 (2026-12-08) — notifications push du navigateur (Web Push) par défaut à la place de OneSignal, gardé pour plus tard (docs/NOTIFICATIONS.md) ; référencement Google (docs/SEO.md) ; roadmap : production en 18 ; 1.20 (2026-12-08) — refonte façon Facebook avant OneSignal : fil d'actualité avec les événements, navigation en bas, cloche des notifications, commentaires en panneau, images nettes, formulaires allégés, mot de passe des membres de 6 caractères (docs/PUBLIC_SITE.md, docs/ADMIN_FRONTEND.md)
Projet : Plateforme officielle de l'Église Vie Céleste (EVC)

---

# 1. Vision

Développer une plateforme numérique moderne, performante et évolutive permettant à l'Église Vie Céleste de communiquer efficacement avec les fidèles, diffuser la Parole de Dieu et administrer toutes ses activités depuis une seule interface.

---

# 2. Identité

## Nom

Église Vie Céleste (EVC)

## Slogan

**Vivre sur la terre comme au ciel**

## Mission

**Former des chrétiens CONSACRÉS à Dieu, ÉPANOUIS en Jésus-Christ et INFLUENTS par le Saint-Esprit.**

---

# 3. Objectifs

La plateforme doit permettre :

- de présenter l'église
- de publier les actualités
- de publier les événements
- de diffuser des messages quotidiens
- d'envoyer des notifications
- de gérer une médiathèque
- d'être installable comme une application (PWA)

---

# 4. Utilisateurs

## Super Admin

Accès complet.

Peut gérer :

- les administrateurs
- les paramètres
- toutes les fonctionnalités

## Admin

Peut gérer :

- événements
- actualités
- médiathèque
- notifications
- messages quotidiens

Le Super Admin peut restreindre un Admin à certains modules (permissions fines, voir docs/AUTH.md).

Chaque administrateur gère son propre profil (nom, téléphone, email, photo). Utilité de chaque rôle et permission : docs/ROLES.md.

---

# 5. Technologies

## Frontend

- HTML5
- CSS3
- JavaScript ES6

## Backend

- Node.js
- Express.js

## Base de données

- PostgreSQL (Supabase)

## ORM

- Prisma

## Authentification

JWT

## Notifications

Notifications push du navigateur (Web Push) par défaut, OneSignal prêt pour plus tard, via un NotificationService indépendant du
fournisseur (voir docs/NOTIFICATIONS.md) : les modules de contenu n'appellent jamais un fournisseur, ils émettent des événements de domaine

## Stockage

Via un service unique (StorageService) et un fournisseur interchangeable :

- Cloudinary : tous les fichiers (images, vidéos, PDF, audio)
- Cloudflare R2 : évolution possible, sans modifier la logique métier

La base de données ne stocke que les métadonnées. Voir docs/STORAGE_ARCHITECTURE.md.

---

# 6. Architecture

evc-app/

- admin/
- client/
- server/
- docs/
- assets/

---

# 7. Architecture Backend

Architecture MVC.

src/

- config/
- controllers/
- middleware/
- routes/
- services/
- utils/
- validators/
- uploads/

---

# 8. Fonctionnalités V1

## Site public

- Accueil
- À propos
- Mission
- Horaires
- Actualités
- Événements
- Médiathèque
- Contact

Présentation : fil d'actualités léger inspiré de « Facebook Lite » (cartes empilées, chargement progressif, images légères,
fonctionne sur petits téléphones et connexions lentes), aux couleurs du logo. Le même site devient la PWA (14).

## Administration

- Authentification
- Dashboard
- Gestion des événements
- Gestion des actualités
- Gestion des messages
- Gestion des notifications
- Paramètres
- Gestion des administrateurs

---

# 9. Langues

- Français
- English

Toutes les chaînes devront être préparées pour l'internationalisation.

---

# 10. Médiathèque

Formats supportés :

- Images
- PDF
- MP3
- Vidéos YouTube (liens)
- Vidéos MP4/WebM hébergées (Cloudinary)

---

# 11. Horaires

Mardi

17h30 - 19h30

Vendredi

17h30 - 19h30

Dimanche

08h30 - 11h00

---

# 12. Coordonnées

Adresse

147 Kigoma

Commune de Kinshasa

Référence :

Croisement des avenues Kigoma et Wangata

Non loin de la Rawbank Huillerie

Email

eglisevieceleste2018@gmail.com

Réseaux sociaux

Facebook

YouTube

TikTok

Nom :

Église Vie Céleste

---

# 13. Règles de développement

Toujours développer étape par étape.

Chaque sprint doit être terminé avant de commencer le suivant.

Chaque fonctionnalité doit être :

- développée
- testée
- validée

Aucun code temporaire.

Aucun doublon.

Aucune dette technique volontaire.

---

# 14. Convention Git

main

Version stable.

develop

Développement.

feature/*

Nouvelle fonctionnalité.

fix/*

Correction.

---

# 15. Déploiement

Frontend

Vercel

Backend

Railway (ou VPS)

Base

Supabase

---

# 16. Roadmap

1. Fondation et authentification ✅
2. Base de données ✅
3. Stockage (StorageService, Cloudinary) ✅
4. Événements ✅
5. Actualités ✅
6. Messages du jour ✅
7. Galerie ✅
8. Prédications ✅
9. Notifications OneSignal ✅ (fournisseur OneSignal prêt, activé dès que les clés sont fournies)
10. Tableau de bord ✅ (API en lecture seule, voir docs/DASHBOARD.md ; 11 suites, 210 vérifications passées sur PostgreSQL 16 le 2026-12-07)
11. Authentification avancée ✅ (sessions, jetons de rafraîchissement à rotation, permissions par module, gestion des administrateurs ; voir docs/AUTH.md)
12. Frontend administrateur ✅ (admin/, HTML/CSS/JS sans compilation, FR/EN, responsive ; 18 parcours de bout en bout dans Chrome sur la vraie API ; voir docs/ADMIN_FRONTEND.md)
13. Site public ✅ (fil d'actualités léger style « Facebook Lite », page Église façon page Facebook réglée dans l'administration, mode clair / sombre ; voir docs/PUBLIC_SITE.md et docs/CHURCH.md)
14. PWA ✅ (site installable sur le téléphone, pages déjà vues lisibles hors connexion ; notifications push avec les comptes Membres)
15. Comptes Membres ✅ (« Rejoindre la communauté Vie Céleste » / « Devenir membre de l'église », suivre l'église, recevoir les nouvelles ; voir docs/MEMBERS.md)
16. Interactions sociales ✅ (« j'aime », commentaires et partages sur les publications et les photos, réservés aux membres connectés ; modération dans l'administration ; voir docs/SOCIAL.md)
17. Notifications push et référencement ✅ (Web Push sans compte extérieur, abonnement depuis le site et l'administration ; titre, description, aperçu des liens et données structurées pour « Église Vie Céleste », « EVC », « Vivre sur la terre comme au ciel » ; voir docs/NOTIFICATIONS.md et docs/SEO.md)
18. Déploiement de production (Vercel, Railway ou VPS, Cloudinary, nom de domaine)

Déploiement de test actif depuis le 2026-12-08 : API sur Railway (base Neon), administration et site public sur Vercel.

La médiathèque de la première version est répartie entre la Galerie (7) et les Prédications (8).

---

# 17. Règles Claude Code

Claude Code doit :

- respecter ce document
- ne jamais modifier l'architecture
- ne jamais changer la stack
- toujours expliquer les fichiers créés
- attendre la validation avant de passer au sprint suivant

---

# 18. Définition de terminé

Une fonctionnalité est terminée uniquement si :

- le code compile
- les tests sont réussis
- le responsive est validé
- la documentation est mise à jour
- le commit Git est effectué

---

Fin du document.