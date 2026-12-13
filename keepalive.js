/* Bridge injected into every decrypted page at build time.
   Keeps the service worker holding the session key while a tab is open
   (browsers may stop an idle SW; the key itself lives only in
   sessionStorage for this tab), and makes sign-out really lock. */
"use strict";
(function () {
  function handKey() {
    const keyB64 = sessionStorage.getItem("eshu-key");
    const indexJson = sessionStorage.getItem("eshu-index");
    if (!keyB64 || !indexJson || !navigator.serviceWorker?.controller) return;
    try {
      navigator.serviceWorker.controller.postMessage({
        type: "unlock", keyB64, index: JSON.parse(indexJson),
      });
    } catch {}
  }
  handKey();
  setInterval(handKey, 15000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) handKey();
  });

  document.addEventListener("click", (e) => {
    if (!e.target.closest("#signOutBtn")) return;
    sessionStorage.removeItem("eshu-key");
    sessionStorage.removeItem("eshu-index");
    sessionStorage.removeItem("eshu-inside");
    sessionStorage.removeItem("eshu-token");
    sessionStorage.removeItem("eshu-next");
    navigator.serviceWorker?.controller?.postMessage({ type: "lock" });
    // app.js lock() only re-shows its old gate on the home page; reload so
    // the real encrypted unlock shell takes over.
    setTimeout(() => location.replace("index.html"), 60);
  }, true);
})();
