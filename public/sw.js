// Service worker del panel (web app instalable): solo avisos push, no guarda nada en caché.
// Lo registra src/components/admin/avisos/ con scope /admin/. El envío está en src/lib/push.ts.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let aviso = {};
  try {
    aviso = event.data ? event.data.json() : {};
  } catch {
    aviso = { cuerpo: event.data ? event.data.text() : "" };
  }
  const titulo = aviso.titulo || "noreste arq";
  event.waitUntil(
    self.registration.showNotification(titulo, {
      body: aviso.cuerpo || "",
      icon: "/images/app/icono-192.png",
      tag: aviso.etiqueta,
      data: { url: aviso.url || "/admin" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || "/admin", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const ventanas = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const v of ventanas) {
        if (new URL(v.url).pathname.startsWith("/admin") && "focus" in v) {
          await v.focus();
          if ("navigate" in v) return v.navigate(url);
          return;
        }
      }
      return self.clients.openWindow(url);
    })()
  );
});
