// Valeurs initiales de la page Église (charte §2, §11, §12). Elles ne servent qu'à créer la ligne unique de
// church_settings la première fois ; ensuite tout se modifie depuis l'administration (Paramètres).
export const CHURCH_DEFAULTS = Object.freeze({
  name: "Église Vie Céleste",
  email: "eglisevieceleste2018@gmail.com",
  translations: {
    fr: {
      slogan: "Vivre sur la terre comme au ciel",
      mission: "Former des chrétiens CONSACRÉS à Dieu, ÉPANOUIS en Jésus-Christ et INFLUENTS par le Saint-Esprit.",
      about: "L'Église Vie Céleste est une communauté chrétienne de Kinshasa qui annonce l'Évangile de Jésus-Christ et accompagne chacun dans sa vie avec Dieu.",
      address: "147 Kigoma, commune de Kinshasa",
      addressReference: "Croisement des avenues Kigoma et Wangata, non loin de la Rawbank Huilerie.",
    },
    en: {
      slogan: "Living on earth as in heaven",
      mission: "To raise Christians CONSECRATED to God, FULFILLED in Jesus Christ and INFLUENTIAL through the Holy Spirit.",
      about: "Église Vie Céleste is a Christian community in Kinshasa that proclaims the Gospel of Jesus Christ and walks with everyone in their life with God.",
      address: "147 Kigoma, Kinshasa commune",
      addressReference: "Corner of Kigoma and Wangata avenues, near Rawbank Huilerie.",
    },
  },
  schedules: [
    { dayOfWeek: "TUESDAY", startTime: "17:30", endTime: "19:30", label: { fr: "Culte de semaine", en: "Midweek service" } },
    { dayOfWeek: "FRIDAY", startTime: "17:30", endTime: "19:30", label: { fr: "Culte de semaine", en: "Midweek service" } },
    { dayOfWeek: "SUNDAY", startTime: "08:30", endTime: "11:00", label: { fr: "Culte du dimanche", en: "Sunday service" } },
  ],
});

// Images de la page : dossier attendu pour chaque champ.
export const CHURCH_IMAGE_FOLDERS = Object.freeze({ logoId: "branding/logos", coverId: "branding/covers" });
