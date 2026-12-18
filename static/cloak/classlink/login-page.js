/* Small local behaviour for the mirrored ClassLink LaunchPad login page. */
(function () {
  const input = document.querySelector(".search-bar-input");
  const dropdown = document.querySelector(".search-dropdown");
  const list = document.querySelector(".dropdown-list");
  const schools = [
    "Abyss Unified School District",
    "ClassLink Demo School",
    "Example Public Schools",
    "Riverside School District",
  ];

  if (input && dropdown && list) {
    const render = (items) => {
      list.innerHTML = "";
      items.forEach((name) => {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "dropdown-item";
        row.style.cssText = "display:block;width:100%;text-align:left;padding:10px 14px;border:0;background:#fff;cursor:pointer;font:inherit;color:#333;";
        row.textContent = name;
        row.addEventListener("click", () => {
          input.value = name;
          dropdown.style.display = "none";
        });
        list.append(row);
      });
      dropdown.style.display = items.length ? "block" : "none";
    };
    input.addEventListener("input", () => {
      const q = input.value.trim().toLowerCase();
      render(q ? schools.filter((s) => s.toLowerCase().includes(q)) : schools);
    });
    input.addEventListener("focus", () => render(schools));
  }

  // Keep links on the clone usable without leaving the page to dead backends.
  document.querySelectorAll('a[href^="/"]').forEach((link) => {
    const href = link.getAttribute("href");
    if (href === "/login" || href === "/") {
      link.setAttribute("href", "login.html");
    } else {
      link.setAttribute("href", "https://launchpad.classlink.com" + href);
      link.setAttribute("target", "_blank");
    }
  });

  document.querySelectorAll("form").forEach((form) => {
    form.addEventListener("submit", (event) => event.preventDefault());
  });
})();
