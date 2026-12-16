self.addEventListener('push', (event) => {
  event.waitUntil(
    self.registration.showNotification('Cryogenesis', { body: 'Open TraderCal to review a private update.', icon: '/favicon.svg' }),
  );
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.openWindow('/cryogenesis'));
});
