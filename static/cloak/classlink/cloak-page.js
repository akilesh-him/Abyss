/* ClassLink cloak page: Shift+A (or Escape) asks the parent Abyss window to close it. */
(function () {
  function send() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.postMessage({ type: "abyss-classlink-cloak-toggle" }, "*");
      } else {
        window.location.href = "../index.html";
      }
    } catch {
      window.location.href = "../index.html";
    }
  }

  function showHint() {
    if (document.getElementById("abyss-cloak-hint")) return;
    const hint = document.createElement("div");
    hint.id = "abyss-cloak-hint";
    hint.textContent = "Press Shift + A";
    hint.style.cssText = [
      "position:fixed",
      "top:10px",
      "right:12px",
      "z-index:2147483647",
      "padding:5px 10px",
      "border-radius:999px",
      "background:rgba(15,23,42,0.78)",
      "color:#fff",
      "font:500 11px/1.2 system-ui,-apple-system,Segoe UI,sans-serif",
      "letter-spacing:0.01em",
      "box-shadow:0 4px 14px rgba(0,0,0,0.22)",
      "backdrop-filter:blur(6px)",
      "pointer-events:none",
      "opacity:0",
      "transform:translateY(-6px)",
      "transition:opacity .25s ease, transform .25s ease",
    ].join(";");
    document.documentElement.appendChild(hint);
    requestAnimationFrame(() => {
      hint.style.opacity = "1";
      hint.style.transform = "translateY(0)";
    });
    setTimeout(() => {
      hint.style.opacity = "0";
      hint.style.transform = "translateY(-6px)";
      setTimeout(() => hint.remove(), 300);
    }, 9000);
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", showHint);
  else showHint();

  document.addEventListener(
    "keydown",
    function (event) {
      const key = String(event.key || "").toLowerCase();
      if (event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey && (key === "a" || event.code === "KeyA")) {
        const target = event.target;
        if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
        event.preventDefault();
        send();
      } else if (key === "escape" && !event.shiftKey) {
        event.preventDefault();
        send();
      }
    },
    true,
  );
})();
