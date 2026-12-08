// Textes de l'administration (le serveur ne renvoie que des codes).
export const ALERTS = {
  DAILY_MESSAGES_MISSING: (a) => `Message du jour manquant pour ${a.count} jour(s) à venir`,
  NOTIFICATIONS_FAILED: (a) => `${a.count} notification(s) en échec à relancer ou supprimer`,
  NOTIFICATIONS_LATE: (a) => `${a.count} notification(s) planifiée(s) en retard : l'expéditeur est-il arrêté ?`,
  NOTIFICATIONS_PROVIDER_DISABLED: (a) => `Fournisseur de notifications désactivé : ${a.count} notification(s) planifiée(s) ne partiront pas`,
  SCHEDULER_LATE: (a) => `${a.count} contenu(s) programmé(s) en retard de publication : la tâche de fond est arrêtée`,
  STORAGE_UPLOADS_STUCK: (a) => `${a.count} envoi(s) de fichier bloqué(s)`,
};
export const MODULES = {
  events: "Événements", news: "Actualités", dailyMessages: "Messages du jour", sermons: "Prédications",
  gallery: "Galerie", people: "Personnes", notifications: "Notifications",
};
export const ACTIONS = {
  CREATE: "a créé", UPDATE: "a modifié", DELETE: "a supprimé", RESTORE: "a restauré", LOGIN: "s'est connecté",
  LOGOUT: "s'est déconnecté", UPLOAD_FILE: "a envoyé un fichier", DELETE_FILE: "a supprimé un fichier",
  STATUS_CHANGE: "a changé l'état de", PASSWORD_CHANGE: "a changé son mot de passe", SESSION_REVOKE: "a fermé une session",
  TOKEN_REUSE: "— réutilisation de jeton détectée sur",
};
export const ENTITIES = {
  events: "un événement", news: "une actualité", daily_messages: "un message du jour", gallery_albums: "un album",
  gallery_items: "un média", people: "une personne", sermons: "une prédication", sermon_series: "une série",
  sermon_documents: "un document", notifications: "une notification", storage_files: "un fichier",
  admins: "un compte administrateur", admin_sessions: "une session",
};
export const PERMISSIONS = {
  EVENTS: "Événements", NEWS: "Actualités", DAILY_MESSAGES: "Messages du jour", GALLERY: "Galerie",
  SERMONS: "Prédications", PEOPLE: "Personnes", NOTIFICATIONS: "Notifications",
};
