(() => {
  const smartlink = "https://araplhn.org/4/4efcbf1fe8f5022bbde698258ef3a8aa";
  let trustedClicks = 0;

  window.addEventListener(
    "click",
    (event) => {
      if (!event.isTrusted) return;

      trustedClicks += 1;
      if (trustedClicks % 3 === 0)
        window.open(smartlink, "_blank", "noopener,noreferrer");
    },
    true,
  );
})();
