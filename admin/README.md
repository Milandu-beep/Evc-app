# EVC · Administration (Sprint 12)

HTML5 / CSS3 / JavaScript ES6, sans framework ni build (charte §5). Déploiement : Vercel, répertoire racine `admin/`.

- Développement : `npx serve admin -l 5500` (ou toute extension « Live Server » sur le port 5500, déjà autorisé par `CORS_ORIGIN`).
- API : `js/config.js` (`apiBase`). En production, ajouter l'URL du frontend à `CORS_ORIGIN` du serveur.
- Sessions : jeton d'accès en mémoire, jeton de rafraîchissement en `sessionStorage`, rafraîchissement sérialisé (voir `docs/AUTH.md`).

Avancement : socle, connexion, navigation par permissions, tableau de bord. À venir : un écran par module, puis les administrateurs.
