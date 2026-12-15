self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Cryogenesis', { body: event.data.json().text, icon: '/logo.png' }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/cryogenesis'));
});
