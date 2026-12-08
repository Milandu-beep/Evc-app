// Service worker de l'administration : uniquement les notifications push (docs/NOTIFICATIONS.md), installé quand un
// administrateur les active dans « Mon compte ». Aucune mise en réserve : l'administration reste toujours en ligne.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { body: event.data?.text() ?? "" };
  }
  event.waitUntil(self.registration.showNotification(data.title || "EVC Administration", {
    body: data.body || "",
    icon: "assets/icon-96.png",
    tag: data.tag || undefined,
    data: { notificationId: data.data?.notificationId ?? null },
  }));
});

// Toucher : ouvre la notification dans l'administration (ou l'onglet déjà ouvert).
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const id = event.notification.data?.notificationId;
  const url = new URL(`./#/notifications${id ? `/${id}` : ""}`, self.registration.scope).href;
  event.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const tab = tabs.find((c) => c.url.startsWith(self.registration.scope));
    if (tab) {
      await tab.focus();
      return tab.navigate(url).catch(() => null);
    }
    return self.clients.openWindow(url);
  })());
});
