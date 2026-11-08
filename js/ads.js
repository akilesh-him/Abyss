(() => {
  const smartlink = "https://asiafilm.org/4/4fd4732f7de64a9d4a4b77501471f1b7";
  let trustedClicks = 0;

  const openPopunder = (event) => {
    if (!event.isTrusted) return;

    trustedClicks += 1;
    if (trustedClicks % 3 === 0)
      window.open(smartlink, "_blank", "noopener,noreferrer");
  };

  window.addEventListener("click", openPopunder, true);
})();
