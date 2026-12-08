# Rôles et permissions de l'administration

Document de référence (hors interface) : à quoi sert chaque rôle, ce que chaque permission ouvre, et comment répartir le travail
entre les membres de l'équipe. Le contrat technique (routes, codes d'erreur) est dans `AUTH.md` ; la charte reste la référence (§4).

## 1. Deux rôles

| Rôle | Pour qui | Ce qu'il peut faire |
|---|---|---|
| **Super Admin** | Le responsable de la plateforme (pasteur principal ou responsable communication désigné). Deux personnes au plus, pour ne jamais perdre l'accès. | **Tout.** Il a toutes les permissions de module, toujours. Lui seul gère les comptes administrateurs : créer, modifier (nom, email, téléphone, photo), choisir le rôle et les permissions, activer ou désactiver, donner un nouveau mot de passe, fermer les sessions, supprimer et restaurer. Il voit aussi l'activité liée aux comptes dans le tableau de bord. |
| **Admin** | Un membre de l'équipe qui publie du contenu : communication, médias, secrétariat, jeunesse… | Seulement les **modules qui lui sont confiés** (permissions ci-dessous). Il voit le tableau de bord (indicateurs, alertes, agenda) sauf l'activité liée aux comptes, et dans le menu seulement ses modules. Il ne voit pas la gestion des administrateurs. |

Les deux rôles gèrent **leur propre compte** depuis « Mon compte » : prénom, nom, téléphone, email (avec leur mot de passe actuel),
photo de profil, mot de passe, sessions ouvertes. Personne ne peut changer **son propre** rôle ni ses permissions : seul un Super Admin
le fait, pour un autre compte.

Garde-fous : un Super Admin ne peut ni se rétrograder, ni se désactiver, ni se supprimer ; le dernier Super Admin actif est protégé.

## 2. Les permissions de module (pour un Admin)

| Permission | Module | Utilité | Exemple de personne |
|---|---|---|---|
| `EVENTS` | Événements | Cultes spéciaux, conférences, retraites, séminaires : dates à l'heure de Kinshasa, lieu, image, inscription, annulation avec motif. | Secrétariat, responsable des programmes |
| `NEWS` | Actualités | Articles et annonces de l'église (texte, image, mise en avant), programmation de la publication. | Responsable communication |
| `DAILY_MESSAGES` | Messages du jour | Un message et un verset par jour, préparés à l'avance. | Pasteur, équipe de prière |
| `GALLERY` | Galerie | Albums photo et vidéo des cultes et événements, ordre et légendes. | Équipe médias, photographe |
| `SERMONS` | Prédications et séries | Prédications (audio, vidéo, YouTube, documents PDF), regroupées en séries. | Équipe médias, régie son |
| `PEOPLE` | Personnes | Fiches des pasteurs, intervenants et responsables, réutilisées par les prédications et le site. | Secrétariat |
| `NOTIFICATIONS` | Notifications | Envoi manuel ou programmé d'une notification aux fidèles, annulation, relance, test. Les notifications automatiques (à la publication d'un contenu) ne la demandent pas. | Responsable communication |

- Un Admin sans aucune permission ne voit que le tableau de bord et son compte : utile pour préparer un compte avant de lui confier un module.
- Les permissions sont relues à chaque action : un retrait prend effet immédiatement.
- Envoyer des images et fichiers pour les contenus demande au moins une permission ; la **photo de profil**, elle, est ouverte à tous.

## 3. Répartitions conseillées

| Équipe | Rôle | Permissions |
|---|---|---|
| Pasteur principal | Super Admin | toutes |
| Responsable communication | Admin (ou second Super Admin) | `NEWS`, `EVENTS`, `NOTIFICATIONS`, `DAILY_MESSAGES` |
| Équipe médias | Admin | `GALLERY`, `SERMONS` |
| Secrétariat | Admin | `EVENTS`, `PEOPLE` |

Bonnes pratiques : un compte par personne (jamais de compte partagé), mot de passe initial transmis de vive voix et changé à la
première connexion, compte désactivé dès qu'une personne quitte l'équipe (ses contenus restent, ses sessions sont fermées).

## 4. Utilisateurs du site public (à venir)

Le site public (Sprint 13) et la PWA (Sprint 14) ne demandent pas de compte pour lire. Les interactions sociales prévues plus tard
(commentaires, « j'aime », partages) introduiront un rôle **Membre** distinct des administrateurs ; il sera décrit ici le moment venu.
