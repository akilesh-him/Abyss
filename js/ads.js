(() => {
  const smartlink = "https://araplhn.org/4/4/efcbf1fe8f5022bbde698258ef3a8aa";
  let trustedClicks = 0;

  const openPopunder = (event) => {
    if (!event.isTrusted) return;

    trustedClicks += 1;
    if (trustedClicks % 3 === 0)
      window.open(smartlink, "_blank", "noopener,noreferrer");
  };

  window.addEventListener("click", openPopunder, true);
})();
