/* TRASART — full-screen menu (top-left "Menu" pill). Shared by every page with the header. */
(() => {
  const nav = document.getElementById("nav"), old = nav && nav.querySelector(".navpill--work");
  if (!nav || !old) return;
  const page = (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";
  // articles belong to Blog, service pages to Services, case studies to Work
  const section = { article: "blog", service: "services", project: "portfolio" }[document.body.dataset.page];
  const here = section || page;
  const ITEMS = [
    ["index", "Home", here === "index" ? "#top" : "index.html", "The dive"],
    ["portfolio", "Work", "portfolio.html", "All projects"],
    ["services", "Services", "services.html", "What I do"],
    ["about", "About", "about.html", "Who I am"],
    ["blog", "Blog", "blog.html", "Notes from the deep"],
    ["contact", "Contact", "contact.html", "Start a project"],
    ["resume", "Resume", "resume.html", "Curriculum vitae"]
  ];
  const arrow = '<svg viewBox="0 0 24 24"><path d="M7 17 17 7m0 0H8m9 0v9"/></svg>';

  /* the button replaces the Work pill, same look */
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "navpill navpill--work navpill--menu magnetic";
  btn.setAttribute("aria-expanded", "false"); btn.setAttribute("aria-controls", "siteMenu"); btn.dataset.cursor = "Menu";
  btn.innerHTML = '<span class="navpill__icon"><span class="burger" aria-hidden="true"><i></i><i></i></span></span><span class="navpill__label">Menu</span>';
  old.replaceWith(btn);

  const menu = document.createElement("div");
  menu.className = "menu"; menu.id = "siteMenu"; menu.setAttribute("role", "dialog"); menu.setAttribute("aria-modal", "true"); menu.setAttribute("aria-label", "Site menu"); menu.hidden = true;
  menu.setAttribute("data-lenis-prevent", "");
  menu.innerHTML = `
    <div class="menu__bg" aria-hidden="true"><span class="menu__ray"></span><span class="menu__ray menu__ray--2"></span></div>
    <nav class="menu__inner" aria-label="Main">
      <ol class="menu__list">
        ${ITEMS.map(([k, label, href, sub], i) => `<li style="--i:${i}"><a class="menu__link${k === here ? " is-current" : ""}" href="${href}"${k === here ? ` aria-current="${section ? "true" : "page"}"` : ""} data-cursor="${label}">
          <span class="menu__n">0${i + 1}</span><span class="menu__t">${label}</span><span class="menu__s">${sub}</span><span class="menu__go">${arrow}</span></a></li>`).join("")}
      </ol>
      <div class="menu__foot">
        <p class="menu__cta">Let’s build something cool together</p>
        <a class="menu__mail" href="mailto:zakriti.alhassan1@gmail.com">zakriti.alhassan1@gmail.com</a>
        <ul class="menu__social">
          <li><a href="https://www.linkedin.com/in/alhassan-zakriti/" target="_blank" rel="me noopener">LinkedIn</a></li>
          <li><a href="https://www.behance.net/Alhassan-Zakriti" target="_blank" rel="me noopener">Behance</a></li>
          <li><a href="https://github.com/alhassanZakriti" target="_blank" rel="me noopener">GitHub</a></li>
          <li><a href="https://www.instagram.com/trasart.ink/" target="_blank" rel="me noopener">Instagram</a></li>
        </ul>
      </div>
    </nav>`;
  document.body.appendChild(menu);

  let open = false, lastFocus = null, closeT = 0;
  const label = btn.querySelector(".navpill__label");
  function set(v) {
    if (v === open) return; open = v; clearTimeout(closeT);
    const r = btn.getBoundingClientRect();
    menu.style.setProperty("--ox", `${r.left + r.width * .2}px`); menu.style.setProperty("--oy", `${r.top + r.height / 2}px`);
    btn.setAttribute("aria-expanded", String(v)); label.textContent = v ? "Close" : "Menu"; btn.dataset.cursor = v ? "Close" : "Menu";
    document.documentElement.classList.toggle("menu-open", v);
    const L = window.__lenis;
    if (v) {
      lastFocus = document.activeElement; menu.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => menu.classList.add("is-open")));
      if (L) L.stop();
      setTimeout(() => menu.querySelector(".menu__link")?.focus({ preventScroll: true }), 350);
    } else {
      menu.classList.remove("is-open");
      closeT = setTimeout(() => { menu.hidden = true; }, 700);
      if (L) L.start();
      lastFocus?.focus?.({ preventScroll: true });
    }
  }
  btn.addEventListener("click", () => set(!open));
  document.addEventListener("keydown", e => {
    if (!open) return;
    if (e.key === "Escape") { e.preventDefault(); set(false); btn.focus(); }
    if (e.key === "Tab") { /* keep focus inside the menu + the toggle */
      const f = [btn, ...menu.querySelectorAll("a")]; const i = f.indexOf(document.activeElement);
      if (e.shiftKey && i <= 0) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
    }
  });
  menu.addEventListener("click", e => {
    const a = e.target.closest("a"); if (!a) return;
    if (a.getAttribute("href") === "#top") { e.preventDefault(); set(false); (window.__lenis ? window.__lenis.scrollTo(0, { duration: 1.6 }) : scrollTo({ top: 0, behavior: "smooth" })); return; }
    if (a.target !== "_blank" && !a.href.startsWith("mailto:")) set(false);
  });
})();
