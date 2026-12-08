# Page Église et paramètres (Sprint 13)

La page Église du site (façon page Facebook) et ses réglages, modifiables par le **Super Admin** dans l'administration
(« Paramètres »). Une seule ligne `church_settings` (id 1), créée la première fois avec les valeurs de la charte (§2, §11, §12 ;
`server/src/config/church.js`).

```
GET   /api/church          → page Église (public, une langue : ?lang= ou Accept-Language, repli sur le français)
GET   /api/admin/church    → paramètres complets, toutes langues (Super Admin)
PATCH /api/admin/church    → modification partielle (Super Admin)
```

## Contenu

| Champ | Description |
|---|---|
| `name` | Nom affiché (2 à 120 caractères) |
| `email`, `phone`, `whatsapp` | Coordonnées (facultatives ; `""` ou `null` efface) |
| `facebookUrl`, `youtubeUrl`, `tiktokUrl` | Réseaux : adresse `https://` du bon site (facebook.com, youtube.com / youtu.be, tiktok.com), sinon 422 |
| `logoId` | Photo de profil de la page (image prête du dossier `branding/logos`) |
| `coverId` | Photo de couverture (image prête du dossier `branding/covers`, format large conseillé : 1640 × 624) |
| `translations.<fr\|en>` | `slogan` (150), `about` (présentation, 3 000), `mission` (500), `address` (200), `addressReference` (repères, 300) ; seuls les champs fournis changent |
| `schedules` | Horaires de culte : **liste complète** qui remplace l'existante (21 au plus) : `dayOfWeek` (`MONDAY`…`SUNDAY`), `startTime` / `endTime` (`HH:mm`, fin après début), `isActive`, `label: { fr, en }` (60) |

La lecture publique ne renvoie que les horaires actifs, triés du lundi au dimanche, avec le libellé dans la langue demandée, et
`social: { facebook, youtube, tiktok }`, `logo` et `cover` (`{ id, url, thumbnailUrl, width, height }`). Aucun identifiant interne.

Chaque modification est tracée (`UPDATE`, entité `church_settings`, `changes.fields` = champs modifiés).
Les images de la page comptent comme références : le nettoyage des fichiers orphelins ne les supprime pas (de même que les
photos de profil des administrateurs).

## Tests

`npm run test:church` : valeurs initiales, langues et repli, droits (Admin 403), modification complète, validations ; l'état
d'origine de la base est restauré à la fin.
