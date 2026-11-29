/* Doc2Postdoc push notifications. This worker only shows a notification and opens Peerhello; it caches nothing. */
self.addEventListener("push", (event) => {
  let message = {};
  try { message = event.data ? event.data.json() : {}; } catch { message = {}; }
  event.waitUntil(self.registration.showNotification(message.title || "Doc2Postdoc", {
    body: message.body || "",
    icon: "/doc2postdoc.png",
    tag: "d2p-hello", // a new one replaces the old one: no repeated pings
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // always this site's own page: nothing in the message decides where to go
  const target = new URL("/dashboard/peerhello", self.location.origin).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
    const open = windows.find((client) => client.url.startsWith(self.location.origin));
    return open ? open.focus().then(() => open.navigate(target)).catch(() => self.clients.openWindow(target)) : self.clients.openWindow(target);
  }));
});
