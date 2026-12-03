/*
 * Scramjet v2 service worker.
 *
 * v2 has no `scramjet.all.js` / `ScramjetServiceWorker`; the controller package
 * owns routing. Its worker build tracks each tab's prefix over a MessagePort,
 * and matching fetches are forwarded to it. The relative import keeps the
 * shell working when it is mounted under a subdirectory.
 */
importScripts("./vendor/controller/controller.sw.js");

const scramjet = self.$scramjetController;

addEventListener("fetch", (event) => {
  if (!scramjet || !scramjet.shouldRoute(event)) return;
  event.respondWith(scramjet.route(event));
});
