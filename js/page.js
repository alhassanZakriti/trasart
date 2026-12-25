/* TRASART — shared behaviour for the sub-pages (portfolio, services, blog, about, contact).
   Content comes from js/content.js. Page type: <body data-page="…">. Ocean depth range: <body data-depth="from,to">. */
(() => {
  "use strict";
  const C = window.TRASART_CONTENT;
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const lerp = (a, b, t) => a + (b - a) * t;
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const G = typeof gsap !== "undefined";
  const PAGE = document.body.dataset.page;
  const arrow = '<svg viewBox="0 0 24 24"><path d="M7 17 17 7m0 0H8m9 0v9"/></svg>';

  /* ---------------- shared art for items without a cover ---------------- */
  const PAL = [["#004fff", "#00ccff"], ["#0a1a6b", "#004fff"], ["#00ccff", "#000e4e"], ["#002f99", "#00ccff"], ["#004fff", "#010101"]];
  const artVars = i => { const [a, b] = PAL[i % PAL.length]; return `--art: radial-gradient(120% 90% at 20% 10%, ${b}, transparent 60%), linear-gradient(135deg, ${a}, #000e4e)`; };
  const rings = i => `<svg viewBox="0 0 100 75" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: 7 }, (_, k) =>
    `<circle cx="${30 + (i * 13) % 40}%" cy="${40 + (i % 3) * 10}%" r="${(k + 1) * 9}%" fill="none" stroke="#fff" stroke-opacity="${(.5 - k * .06).toFixed(2)}" stroke-width="1"/>`).join("")}</svg>`;
  const fmtDate = d => new Date(d + "T12:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

  /* ---------------- split headings ---------------- */
  const splitText = root => $$(".split", root).forEach(el => {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute("aria-label", el.textContent.trim()); if (el.tagName === "P") el.setAttribute("role", "group");
    el.innerHTML = words.map(w => `<span class="w" aria-hidden="true">${[...w].map(c => `<span class="m"><span class="c">${esc(c)}</span></span>`).join("")}</span>`).join(" ");
  });
  splitText(document);

  /* ---------------- cursor + magnet ---------------- */
  const cur = $("#cursor"), curL = $("#cursorLabel");
  const m = { x: innerWidth / 2, y: innerHeight / 2 }, cp = { ...m };
  addEventListener("pointermove", e => { m.x = e.clientX; m.y = e.clientY; window.World?.setPointer?.(e.clientX / innerWidth, e.clientY / innerHeight); }, { passive: true });
  (function tick() { cp.x = lerp(cp.x, m.x, .2); cp.y = lerp(cp.y, m.y, .2); cur.style.transform = `translate3d(${cp.x}px,${cp.y}px,0)`; requestAnimationFrame(tick); })();
  document.addEventListener("pointerover", e => { const t = e.target.closest("[data-cursor],a,button,.chip"); if (t) { cur.classList.add("is-hover"); curL.textContent = t.dataset.cursor || ""; } });
  document.addEventListener("pointerout", e => { const t = e.target.closest("[data-cursor],a,button,.chip"); if (t && !t.contains(e.relatedTarget)) { cur.classList.remove("is-hover"); curL.textContent = ""; } });
  const burst = (x, y) => window.World ? window.World.burst?.(x / innerWidth, y / innerHeight) : window.Water?.burst(x, y);
  addEventListener("pointerdown", e => { if (!e.target.closest("input,textarea")) burst(e.clientX, e.clientY); });
  const magnet = root => { if (fine && !reduce) $$(".magnetic", root).forEach(el => {
    el.addEventListener("pointermove", e => { const r = el.getBoundingClientRect(); el.style.translate = `${(e.clientX - r.left - r.width / 2) * .18}px ${(e.clientY - r.top - r.height / 2) * .25}px`; });
    el.addEventListener("pointerleave", () => { el.style.transition = "translate .7s cubic-bezier(.22,1,.36,1)"; el.style.translate = ""; setTimeout(() => (el.style.transition = ""), 700); });
  }); };

  /* ---------------- smooth scroll + header ---------------- */
  let lenis = null;
  if (typeof Lenis !== "undefined" && !reduce) { lenis = new Lenis({ duration: 1.25, easing: t => 1 - Math.pow(1 - t, 4) }); window.__lenis = lenis; }
  let lastY = 0;
  addEventListener("scroll", () => {
    const y = scrollY, d = y - lastY;
    if (Math.abs(d) > 4) { $("#nav").classList.toggle("is-hidden", d > 0 && y > innerHeight * .4); lastY = y; }
    pushDepth();
  }, { passive: true });
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault(); const id = a.getAttribute("href");
    if (id === "#top") lenis ? lenis.scrollTo(0, { duration: 2.4 }) : scrollTo({ top: 0, behavior: "smooth" });
    else if (id.length > 1) lenis ? lenis.scrollTo(id, { duration: 2 }) : $(id)?.scrollIntoView({ behavior: "smooth" });
  });
  // mark the current page in the footer
  $$(".footer__links a").forEach(a => { if (a.getAttribute("href") === (PAGE === "project" ? "portfolio.html" : location.pathname.split("/").pop())) a.setAttribute("aria-current", "page"); });

  /* ---------------- scroll -> ocean depth ---------------- */
  let [D0, D1] = (document.body.dataset.depth || "-6,-30").split(",").map(Number);
  function pushDepth() {
    const max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    const p = clamp(scrollY / max, 0, 1);
    const d = lerp(D0, D1, p * p * (3 - 2 * p) * .4 + p * .6);
    window.World?.setDepth?.(d); window.TSound?.depth?.(d);
  }
  addEventListener("world:ready", pushDepth);
  addEventListener("scroll", () => window.TSound?.depth?.(lerp(D0, D1, (q => q * q * (3 - 2 * q) * .4 + q * .6)(clamp(scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight), 0, 1)))), { passive: true });
  window.TSound?.depth?.(D0);

  /* ---------------- hatch (project / post viewer) ---------------- */
  const hatch = $("#hatch");
  let lastFocus = null, hatchNav = null;
  function openHatch(fillFn, e, nav) {
    lastFocus = document.activeElement; fillFn(); hatchNav = nav || null;
    const panel = $(".hatch__panel", hatch), r = panel.getBoundingClientRect();
    const x = e?.clientX || innerWidth / 2, y = e?.clientY || innerHeight / 2;
    panel.style.setProperty("--ox", `${((x - (innerWidth - r.width) / 2) / r.width) * 100}%`);
    panel.style.setProperty("--oy", `${((y - (innerHeight - r.height) / 2) / r.height) * 100}%`);
    hatch.classList.add("is-open"); hatch.setAttribute("aria-hidden", "false"); lenis?.stop();
    setTimeout(() => $(".hatch__close", hatch).focus(), 60);
  }
  function closeHatch() {
    if (!hatch?.classList.contains("is-open")) return;
    hatch.classList.remove("is-open"); hatch.setAttribute("aria-hidden", "true"); lenis?.start();
    lastFocus?.focus?.({ preventScroll: true });
  }
  if (hatch) {
    hatch.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeHatch(); });
    addEventListener("keydown", e => { if (e.key === "Escape") closeHatch(); if (hatch.classList.contains("is-open") && hatchNav && (e.key === "ArrowRight" || e.key === "ArrowLeft")) hatchNav(e.key === "ArrowRight" ? 1 : -1); });
    hatch.addEventListener("keydown", e => {
      if (e.key !== "Tab") return;
      const f = $$("button,a[href]", hatch).filter(x => x.offsetParent && x.style.display !== "none");
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
      else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
    });
  }

  // explicit fromTo reveals (gsap.from can record the hidden state as its end after a refresh)
  const rev = (t, from, o = {}) => { if (!G || (typeof t === "string" ? !$$(t).length : !t.length)) return; const to = { opacity: 1, ...o };
    if ("x" in from) to.x = 0; if ("y" in from) to.y = 0; if ("yPercent" in from) to.yPercent = 0; return gsap.fromTo(t, from, to); };

  /* ============================ card → case study, without leaving the page ============================
     The case study is built inside the portfolio page, so the ocean and the music never stop. One picture and
     one title travel from the card to their place in the case study (and back with the browser's Back button).
     The picture is a single image, scaled evenly and re-cropped on the way: nothing is stretched or cross-faded.
     If anything is missing (template, image, reduced motion) the link simply opens project.html as usual. */
  const caseSlug = () => location.pathname.match(/\/work-([\w-]+?)(?:\.html)?$/)?.[1] || "";
  const bez = (x1, y1, x2, y2) => { const f = (a, b, t) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
    return x => { if (x <= 0) return 0; if (x >= 1) return 1; let lo = 0, hi = 1; for (let k = 0; k < 24; k++) { const t = (lo + hi) / 2; f(x1, x2, t) < x ? lo = t : hi = t; } return f(y1, y2, (lo + hi) / 2); }; };
  function softCase(grid, onReturn) {
    const P = C.PROJECTS, A = $("main.page"), foot = $("#footer"), baseTitle = document.title, baseDepth = [D0, D1];
    const EASE = bez(.32, 0, .08, 1);
    let tpl = null, open = null, tl = null, pending = false;
    const load = () => tpl || (tpl = fetch("project.html").then(r => r.ok ? r.text() : Promise.reject()).then(t => new DOMParser().parseFromString(t, "text/html").querySelector("main.page")).catch(() => (tpl = null)));
    (window.requestIdleCallback || (f => setTimeout(f, 1500)))(load);
    grid.addEventListener("pointerenter", load, { once: true });
    const small = card => $$(".pcard__meta > span, .pcard__meta > p", card);   // the card's small print steps aside for the title
    const frames = () => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
    const block = e => { if (tl) e.preventDefault(); };
    ["wheel", "touchmove"].forEach(t => addEventListener(t, block, { passive: false }));
    const jump = y => { lenis?.resize(); lenis?.scrollTo(y, { immediate: true, force: true }); scrollTo(0, y); };
    const pin = (el, y, z) => Object.assign(el.style, { position: "fixed", top: -y + "px", left: 0, width: "100%", zIndex: z, pointerEvents: "none" });
    const unpin = el => ["position", "top", "left", "width", "zIndex", "pointerEvents", "opacity"].forEach(k => (el.style[k] = ""));

    /* measuring */
    const parts = card => ({ md: $(".pcard__media", card), img: $(".pcard__media img", card), h: $(".pcard__meta h3", card) });
    const still = (els, fn) => {   // read layout with hover transforms and transitions switched off
      const old = els.map(e => [e.style.transition, e.style.transform]);
      els.forEach(e => { e.style.transition = "none"; e.style.transform = "none"; });
      const out = fn(); els.forEach((e, k) => { [e.style.transition, e.style.transform] = old[k]; }); return out;
    };
    const box = el => { const r = el.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
    const radius = el => Math.max(0, parseFloat(getComputedStyle(el).borderTopLeftRadius) - 1);
    const wordRects = h => { const n = h.firstChild, out = [], re = /\S+/g; let mm;
      while ((mm = re.exec(n.data))) { const r = document.createRange(); r.setStart(n, mm.index); r.setEnd(n, mm.index + mm[0].length); const b = r.getBoundingClientRect(); out.push({ x: b.left, y: b.top, w: b.width, h: b.height, one: r.getClientRects().length < 2 }); }
      return out; };

    /* the flight: place(0) = exactly the card, place(1) = exactly the case study */
    function flight(card, B) {
      const { md, img, h } = parts(card), fig = $("#csCover", B), cov = $("img", fig), words = $$(".cs-w", B);
      const tilt = (md.style.transform.match(/rotateY\(([-\d.]+)deg\) rotateX\(([-\d.]+)deg\)/) || [0, 0, 0]).slice(1).map(Number);
      const zoom = new DOMMatrix(getComputedStyle(img).transform).a || 1;
      const c0 = still([md, img], () => box(img)), c1 = box(cov), r0 = radius(md), r1 = radius(fig);
      const w0 = wordRects(h), w1 = still(words, () => words.map(box));
      const f0 = parseFloat(getComputedStyle(h).fontSize), f1 = parseFloat(getComputedStyle(words[0]).fontSize);
      const ar = img.naturalWidth / img.naturalHeight, fit = (b, k = 1) => Math.max(b.w, b.h * ar) * k;
      const W1 = fit(c1), H1 = W1 / ar, W0 = fit(c0);
      const layer = document.createElement("div"); layer.className = "cs-fly"; layer.setAttribute("aria-hidden", "true");
      const pic = img.cloneNode(); pic.removeAttribute("loading"); pic.removeAttribute("style"); pic.width = pic.height = 0;
      Object.assign(pic.style, { width: W1 + "px", height: H1 + "px" }); layer.appendChild(pic);
      // the card's little badges fade where they are
      const badges = $$(".pcard__num, .pcard__go", md).filter(e => +getComputedStyle(e).opacity > .05).map(e => { const b = box(e), c = e.cloneNode(true); Object.assign(c.style, { left: b.x + "px", top: b.y + "px", opacity: getComputedStyle(e).opacity, transform: "none", width: b.w + "px", height: b.h + "px" }); layer.appendChild(c); return c; });
      const place = (p, hov = 0) => {
        const w = lerp(c0.w, c1.w, p), hh = lerp(c0.h, c1.h, p), cx = lerp(c0.x + c0.w / 2, c1.x + c1.w / 2, p), cy = lerp(c0.y + c0.h / 2, c1.y + c1.h / 2, p);
        // even scale, never smaller than what fills the frame on the way
        const sc = Math.max(lerp(W0 * lerp(1, zoom, hov), W1, p), fit({ w, h: hh })) / W1, r = lerp(r0, r1, p) / sc;
        const ix = (W1 - w / sc) / 2, iy = (H1 - hh / sc) / 2;
        pic.style.clipPath = `inset(${iy}px ${ix}px round ${r}px)`;
        pic.style.transform = `translate3d(${cx - W1 / 2}px,${cy - H1 / 2}px,0) ${hov ? `perspective(1000px) rotateY(${tilt[0] * hov}deg) rotateX(${tilt[1] * hov}deg)` : ""} scale(${sc})`;
        words.forEach((el, k) => { const a = w0[k], b = w1[k]; if (!a) return; const s0 = a.one ? a.w / b.w : f0 / f1, q = lerp(s0, 1, p);
          const dy = a.one ? a.y + a.h / 2 - b.h * s0 / 2 - b.y : a.y - b.y;
          el.style.transform = p === 1 ? "" : `translate3d(${lerp(a.x - b.x, 0, p)}px,${lerp(dy, 0, p)}px,0) scale(${q})`; });
      };
      return { layer, pic, badges, place, md, h, cov };
    }

    /* open */
    async function show(card, push) {
      if (pending || open) return; pending = true;
      const p = P[+card.dataset.i], url = `work-${encodeURIComponent(p.slug)}.html`;
      const bail = () => { pending = false; push ? (location.href = url) : location.reload(); };
      const { md, img, h } = parts(card);
      const main = await Promise.race([load(), new Promise(r => setTimeout(r, 1500))]);
      if (!main || !img || card.hidden) return bail();
      try { await img.decode(); } catch (e) { return bail(); }
      cur.classList.remove("is-hover"); curL.textContent = "";
      // build the case study under the portfolio, which is held exactly where it is on screen
      const y = scrollY, B = document.importNode(main, true);
      const fr = foot.getBoundingClientRect(); let ghost = null;
      B.classList.add("is-soft", "is-flying"); lenis?.stop();
      const cardStill = card.getBoundingClientRect();   // force layout before we move things
      A.after(B);
      const ctx = gsap.context(() => {
        splitText(B); pages.project(p.slug); magnet(B);
        $("#csTitle").innerHTML = p.title.trim().split(/\s+/).map(w => `<span class="cs-w">${esc(w)}</span>`).join(" ");
        $$(".split", B).forEach(el => rev($$(".c", el), { yPercent: 115 }, { duration: 1.1, ease: "expo.out", stagger: .014, scrollTrigger: { trigger: el, start: "top 90%" } }));
        rev($$(".cta-band__inner", B), { y: 80, opacity: 0 }, { duration: 1.3, ease: "expo.out", scrollTrigger: { trigger: $(".cta-band", B), start: "top 85%" } });
      });
      if (fr.top < innerHeight) { ghost = foot.cloneNode(true); A.appendChild(ghost); }
      pin(A, y, 1); jump(0);
      if (push) { history.scrollRestoration = "manual"; history.pushState({ cs: p.slug }, "", url); }
      document.title = `${p.title}: ${p.type.split(" · ")[0]} — Al Hassan Zakriti`;
      $$('a[href="portfolio.html"]', B).forEach(a => a.addEventListener("click", e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); history.back(); }));
      const F = flight(card, B), st = { p: 0, h: 1 };
      F.place(0, 1); document.body.appendChild(F.layer); md.style.visibility = h.style.visibility = "hidden";
      const rest = [...$$(".crumb, #csType, #csSub, #csMeta, #csLinks", B), ...$$(":scope > section:not(.phero)", B)];
      gsap.set(rest, { opacity: 0, y: 26 });
      open = { card, B, ctx, y };
      [D0, D1] = [-6, -36]; pushDepth();
      await Promise.all([frames(), F.pic.decode().catch(() => {}), F.cov.decode().catch(() => {})]);   // all the heavy work is done before the first moving frame
      const D = .9;
      tl = gsap.timeline({ onComplete: () => {
        F.place(1); B.classList.remove("is-flying"); F.layer.remove(); ghost?.remove();
        A.style.display = "none"; unpin(A); md.style.visibility = h.style.visibility = ""; md.style.transform = "";
        gsap.set(small(card), { clearProps: "opacity" }); gsap.set(rest, { clearProps: "opacity,transform" });
        tl = null; pending = false; lenis?.resize(); lenis?.start(); ScrollTrigger.refresh(); pushDepth();
        const t = $("#csTitle"); t.tabIndex = -1; t.focus({ preventScroll: true });
      } })
        .to(st, { h: 0, duration: .35, ease: "power2.out" }, 0)
        .to(st, { p: 1, duration: D, ease: EASE, onUpdate: () => F.place(st.p, st.h) }, 0)
        .to(A, { opacity: 0, duration: .3, ease: "power1.inOut" }, 0)
        .to([...F.badges, ...small(card)], { opacity: 0, duration: .16, ease: "none" }, 0)
        .to(rest, { opacity: 1, y: 0, duration: .6, ease: "power3.out", stagger: .045 }, .42);
    }

    /* close: the same flight, backwards */
    async function hide() {
      while (pending && !tl) await new Promise(requestAnimationFrame);   // still preparing the opening flight
      if (tl) tl.progress(1); if (!open) return;
      const { card, B, ctx, y } = open, { md, h } = parts(card); pending = true;
      cur.classList.remove("is-hover"); curL.textContent = ""; lenis?.stop();
      const yB = scrollY; pin(B, yB, 3); A.style.display = ""; A.style.opacity = 0; jump(y);
      document.title = baseTitle; onReturn(); [D0, D1] = baseDepth; pushDepth();
      const fly = $("#csCover", B).getBoundingClientRect().bottom > 60 && !card.hidden;
      const F = fly ? flight(card, B) : null, st = { p: 1 };
      if (F) { F.badges.forEach(b => (b.style.opacity = 0)); F.place(1); document.body.appendChild(F.layer); B.classList.add("is-flying"); md.style.visibility = h.style.visibility = "hidden"; }
      const rest = [...$$(".crumb, #csType, #csSub, #csMeta, #csLinks", B), ...$$(":scope > section:not(.phero)", B)];
      if (F) await Promise.all([frames(), F.pic.decode().catch(() => {})]);
      tl = gsap.timeline({ onComplete: () => {
        md.style.visibility = h.style.visibility = ""; F?.layer.remove();
        if (F) $$(".pcard__num, .pcard__go", md).forEach(b => b.animate([{ opacity: 0 }, {}], { duration: 280 }));
        ctx.revert(); B.remove(); unpin(A);
        open = null; tl = null; pending = false; history.scrollRestoration = "auto";
        lenis?.resize(); lenis?.start(); ScrollTrigger.refresh(); pushDepth(); card.focus({ preventScroll: true });
      } });
      if (F) tl.to(rest, { opacity: 0, duration: .22, ease: "none" }, 0).to(st, { p: 0, duration: .75, ease: EASE, onUpdate: () => F.place(st.p) }, 0).to(A, { opacity: 1, duration: .45, ease: "power1.out" }, .22)
        .fromTo(small(card), { opacity: 0 }, { opacity: 1, duration: .3, ease: "none", clearProps: "opacity" }, .5);
      else tl.to(B, { opacity: 0, duration: .3, ease: "none" }, 0).to(A, { opacity: 1, duration: .45, ease: "power1.out" }, .12);
    }

    $$("a.pcard.has-cs", grid).forEach(a => a.addEventListener("click", e => {
      if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); show(a, true);
    }));
    addEventListener("popstate", () => {
      if (!caseSlug()) return hide();
      const slug = caseSlug(), card = $$("a.pcard.has-cs", grid).find(a => P[+a.dataset.i].slug === slug);
      if (open || pending || !card || card.hidden) return location.reload();
      show(card, false);
    });
  }
  // a reloaded case study still shares its history with the portfolio page: load whatever Back points to
  if (PAGE === "project") { const here = location.pathname + location.search; addEventListener("popstate", () => { if (location.pathname + location.search !== here) location.reload(); }); }

  /* ============================ PAGES ============================ */
  const pages = {
    portfolio() {
      const P = C.PROJECTS;
      const grid = $("#pgrid");
      // disciplines mirror the skill tabs on the home page; each groups some project categories
      const DISC = { Design: ["UI/UX", "Branding", "Artwork", "Social"], Coding: ["Web"], Maths: ["Maths"], Video: ["Motion"] };
      const inDisc = (p, d) => d === "All" || (p.cats || []).some(c => DISC[d].includes(c));
      const card = (p, i) => {
        const inner = `
          <div class="pcard__media" style="${artVars(i)}">
            <div class="pcard__art">${rings(i)}<span>${esc(p.title)}</span></div>
            <img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}" loading="lazy" onerror="this.remove()">
            <span class="pcard__num">${String(i + 1).padStart(2, "0")} / ${String(P.length).padStart(2, "0")}</span>
            <span class="pcard__go">${arrow}</span>
          </div>
          <div class="pcard__meta"><h3>${esc(p.title)}</h3><span>${esc(p.year)}</span><p>${esc(p.type)}${p.cs ? ' <em class="pcard__cs">Case study</em>' : ""}</p></div>`;
        return p.cs
          ? `<a class="pcard has-cs" href="work-${encodeURIComponent(p.slug)}.html" data-i="${i}" aria-label="Case study: ${esc(p.title)}" data-cursor="Case study">${inner}</a>`
          : `<article class="pcard" data-i="${i}" tabindex="0" role="button" aria-label="Open ${esc(p.title)}" data-cursor="Open">${inner}</article>`;
      };
      grid.innerHTML = P.map(card).join("");
      const cards = $$(".pcard", grid);

      /* ---- filters: discipline row + category chips ---- */
      const list = $("#filterList"), blob = $("#filterBlob"), sub = $("#filterSub");
      const discs = ["All", ...Object.keys(DISC).filter(d => P.some(p => inDisc(p, d)))];
      list.insertAdjacentHTML("beforeend", discs.map(d =>
        `<button class="tab" role="tab" aria-selected="false" data-d="${d}">${d}<sup>${P.filter(p => inDisc(p, d)).length}</sup></button>`).join(""));
      const place = () => { const t = $(".tab.is-active", list); if (!t) return; blob.style.width = t.offsetWidth + "px"; blob.style.transform = `translateX(${t.offsetLeft}px)`; blob.style.top = t.offsetTop + "px"; blob.style.height = t.offsetHeight + "px"; };
      let D = "All", Cat = "", first = true, revealTween = null;
      function apply() {
        // tabs + chips
        $$(".tab", list).forEach(t => { const on = t.dataset.d === D; t.classList.toggle("is-active", on); t.setAttribute("aria-selected", on); });
        place();
        const subCats = D === "All" ? [] : DISC[D].filter(c => P.some(p => (p.cats || []).includes(c)));
        sub.innerHTML = subCats.length > 1 ? [`<button class="fchip${Cat ? "" : " is-on"}" data-c="">All ${esc(D)}</button>`, ...subCats.map(c =>
          `<button class="fchip${Cat === c ? " is-on" : ""}" data-c="${esc(c)}">${esc(c)}<sup>${P.filter(p => (p.cats || []).includes(c)).length}</sup></button>`)].join("") : "";
        // cards
        const show = [], hide = [];
        cards.forEach(el => { const p = P[+el.dataset.i]; const ok = inDisc(p, D) && (!Cat || (p.cats || []).includes(Cat)); (ok ? show : hide).push(el); });
        $("#filterEmpty").hidden = show.length > 0;
        const url = new URL(location.href);
        D === "All" ? url.searchParams.delete("d") : url.searchParams.set("d", D.toLowerCase());
        Cat ? url.searchParams.set("c", Cat) : url.searchParams.delete("c");
        history.replaceState(null, "", url);
        if (first || !G || reduce) {
          hide.forEach(el => (el.hidden = true)); show.forEach(el => (el.hidden = false));
          first = false; G && ScrollTrigger.refresh(); return;
        }
        if (revealTween) { revealTween.scrollTrigger?.kill(); revealTween.progress(1); revealTween = null; }
        gsap.killTweensOf(cards);
        const visibleHide = hide.filter(el => !el.hidden);
        gsap.timeline()
          .to(visibleHide, { opacity: 0, y: 30, scale: .97, duration: .35, ease: "power2.in", stagger: .03 })
          .add(() => {
            hide.forEach(el => (el.hidden = true)); show.forEach(el => (el.hidden = false));
            ScrollTrigger.refresh(); lenis?.resize?.();
          })
          .fromTo(show, { opacity: 0, y: 60, scale: .98 }, { opacity: 1, y: 0, scale: 1, duration: .9, ease: "expo.out", stagger: .07, clearProps: "transform" });
      }
      list.addEventListener("click", e => { const b = e.target.closest(".tab"); if (!b || (b.dataset.d === D && !Cat)) return; D = b.dataset.d; Cat = ""; apply(); });
      sub.addEventListener("click", e => { const b = e.target.closest(".fchip"); if (!b) return; Cat = b.dataset.c; apply(); });
      // initial state from the URL (?d=design&c=UI/UX) — the home page's skill buttons link here
      const q = new URLSearchParams(location.search), qd = (q.get("d") || "").toLowerCase();
      D = discs.find(d => d.toLowerCase() === qd) || "All";
      Cat = D !== "All" && DISC[D].includes(q.get("c")) ? q.get("c") : "";
      apply();
      if (D !== "All") setTimeout(() => lenis ? lenis.scrollTo("#work", { offset: -40, duration: 1.4 }) : $("#work").scrollIntoView(), 900);
      addEventListener("resize", place); document.fonts?.ready.then(place); setTimeout(place, 50);

      /* ---- projects without a case study open in the hatch ---- */
      let cur = 0;
      const fill = i => {
        cur = (i + P.length) % P.length; const p = P[cur];
        $("#hatchMeta").textContent = [`${String(cur + 1).padStart(2, "0")} / ${String(P.length).padStart(2, "0")}`, p.type, p.year].filter(Boolean).join(" · ");
        $("#hatchTitle").textContent = p.title; $("#hatchDesc").textContent = p.desc;
        $("#hatchTags").innerHTML = p.tags.map(t => `<li>${esc(t)}</li>`).join("");
        const link = $("#hatchLink"); link.href = p.link || "#"; link.style.display = p.link ? "" : "none";
        const csl = $("#hatchCase"); csl.href = `work-${p.slug}.html`; csl.style.display = p.cs ? "" : "none";
        const media = $("#hatchMedia"); media.setAttribute("style", artVars(cur));
        media.innerHTML = `<span class="art">${esc(p.title)}</span><img src="${esc(p.cover)}" alt="" onerror="this.remove()">`;
        if (p.video) { const v = document.createElement("video"); Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true, src: p.video });
        v.onerror = () => v.remove(); v.onloadeddata = () => { media.appendChild(v); v.play().catch(() => {}); }; }
      };
      const nav = d => fill(cur + d);
      cards.forEach(el => {
        if (!el.classList.contains("has-cs")) {
          const go = e => openHatch(() => fill(+el.dataset.i), e, nav);
          el.addEventListener("click", go);
          el.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
        }
        if (fine && !reduce) { const md = $(".pcard__media", el);
          el.addEventListener("pointermove", e => { const r = md.getBoundingClientRect(); md.style.transform = `perspective(1000px) rotateY(${((e.clientX - r.left) / r.width - .5) * 8}deg) rotateX(${-((e.clientY - r.top) / r.height - .5) * 8}deg)`; });
          el.addEventListener("pointerleave", () => (md.style.transform = "")); }
      });
      $("#hatchPrev").addEventListener("click", () => nav(-1));
      $("#hatchNext").addEventListener("click", () => nav(1));
      if (G) revealTween = rev(cards.filter(el => !el.hidden), { y: 120, opacity: 0 }, { duration: 1.3, ease: "expo.out", stagger: .1, scrollTrigger: { trigger: "#pgrid", start: "top 85%" } });
      if (G && !reduce) softCase(grid, place);
    },

    services() {
      $("#svc").innerHTML = C.SERVICES.map(s => `
        <article class="svc__item glass">
          <span class="svc__n">${esc(s.n)}</span>
          <div><h3><a href="${s.url}" data-cursor="Open">${esc(s.title)}</a></h3><p>${esc(s.lead)}</p><p class="svc__for">${esc(s.for)}</p><a class="svc__more" href="${s.url}">More about ${esc(s.title.toLowerCase())} →</a></div>
          <div class="svc__chips">${s.items.map(x => `<span>${esc(x)}</span>`).join("")}</div>
        </article>`).join("");
      $("#steps").innerHTML = C.PROCESS.map(([t, d], i) => `<div class="step"><span class="step__dot">${i + 1}</span><h4>${esc(t)}</h4><p>${esc(d)}</p></div>`).join("");
      if (G) {
        rev(".svc__item", { y: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: "#svc", start: "top 85%" } });
        gsap.to(".process__line i", { scaleX: 1, ease: "none", scrollTrigger: { trigger: ".process__track", start: "top 80%", end: "bottom 50%", scrub: true } });
        rev(".step", { y: 40, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: ".process__track", start: "top 80%" } });
      }
    },

    // one page per service + the French page: the text is already in the HTML (tools/build-seo.mjs), only the motion is added here
    service() {
      if (!G) return;
      rev(".svc__item", { y: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: ".svc", start: "top 85%" } });
      $$(".pcard").forEach(el => rev(el, { y: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: el, start: "top 92%" } }));
      gsap.to(".process__line i", { scaleX: 1, ease: "none", scrollTrigger: { trigger: ".process__track", start: "top 80%", end: "bottom 50%", scrub: true } });
      rev(".step", { y: 40, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: ".process__track", start: "top 80%" } });
      rev(".cs-card", { y: 60, opacity: 0 }, { duration: 1.1, ease: "expo.out", stagger: .1, scrollTrigger: { trigger: ".faq", start: "top 85%" } });
    },

    blog() {
      const posts = [...C.POSTS].sort((a, b) => b.date.localeCompare(a.date));
      const [f, ...rest] = posts;
      const meta = p => `<p class="post-meta"><span>${esc(p.cat)}</span><b>${fmtDate(p.date)}</b><b>${p.read} min read</b></p>`;
      $("#feat").innerHTML = `<div class="feat__media" style="${artVars(0)}"><div class="pcard__art">${rings(0)}<span>${esc(f.cat)}</span></div></div>
        <div class="feat__body">${meta(f)}<h2>${esc(f.title)}</h2><p>${esc(f.excerpt)}</p><span class="bcard__more">Read ${arrow.replace("<svg", '<svg width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"')}</span></div>`;
      $("#feat").dataset.slug = f.slug;
      $("#bgrid").innerHTML = rest.map(p => `<article class="bcard glass" data-slug="${esc(p.slug)}" data-cat="${esc(p.cat)}" tabindex="0" role="button" data-cursor="Read">${meta(p)}<h3>${esc(p.title)}</h3><p>${esc(p.excerpt)}</p><span class="bcard__more">Read →</span></article>`).join("");
      const cats = ["All", ...new Set(posts.map(p => p.cat))];
      const list = $("#filterList"), blob = $("#filterBlob");
      list.insertAdjacentHTML("beforeend", cats.map((c, i) => `<button class="tab${i ? "" : " is-active"}" role="tab" aria-selected="${!i}" data-cat="${esc(c)}">${esc(c)}</button>`).join(""));
      const place = () => { const t = $(".tab.is-active", list); blob.style.width = t.offsetWidth + "px"; blob.style.transform = `translateX(${t.offsetLeft}px)`; blob.style.top = t.offsetTop + "px"; blob.style.height = t.offsetHeight + "px"; };
      list.addEventListener("click", e => {
        const b = e.target.closest(".tab"); if (!b) return;
        $$(".tab", list).forEach(t => { t.classList.toggle("is-active", t === b); t.setAttribute("aria-selected", t === b); });
        place(); const c = b.dataset.cat;
        $("#feat").style.display = c === "All" || c === f.cat ? "" : "none";
        $$(".bcard").forEach(card => card.classList.toggle("is-out", c !== "All" && card.dataset.cat !== c));
      });
      addEventListener("resize", place); document.fonts?.ready.then(place); setTimeout(place, 50);
      let cur = 0;
      const fill = i => {
        cur = (i + posts.length) % posts.length; const p = posts[cur];
        $("#hatchMedia").setAttribute("style", artVars(cur));
        $("#hatchMedia").innerHTML = `<div class="pcard__art">${rings(cur)}<span>${esc(p.cat)}</span></div>`;
        $("#readerBody").innerHTML = `${meta(p)}<h3>${esc(p.title)}</h3>${p.body.map(x => `<p>${esc(x)}</p>`).join("")}`;
      };
      const nav = d => fill(cur + d);
      $$("[data-slug]").forEach(card => {
        const go = e => openHatch(() => fill(posts.findIndex(p => p.slug === card.dataset.slug)), e, nav);
        card.addEventListener("click", go);
        card.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(e); } });
      });
      $("#hatchPrev").addEventListener("click", () => nav(-1));
      $("#hatchNext").addEventListener("click", () => nav(1));
      if (G) rev(".feat, .bcard", { y: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", stagger: .08, scrollTrigger: { trigger: "#feat", start: "top 85%" } });
    },

    about() {
      const A = C.ABOUT;
      $("#storyLead").textContent = A.lead;
      $("#storyBody").innerHTML = A.body.map(p => `<p>${esc(p)}</p>`).join("");
      $("#roles").innerHTML = A.roles.map(([t, d], i) => `<div class="row"><span class="n">${String(i + 1).padStart(2, "0")}</span><h3 class="row__name">${esc(t)}</h3><p>${esc(d)}</p></div>`).join("");
      const words = A.principles.map(x => `<span>${esc(x)}</span>`).join("");
      $$(".principles__row").forEach(r => (r.innerHTML = words + words));
      // testimonials (same component as the home page)
      const T = C.TESTIMONIALS, nums = $("#pagerNums");
      nums.innerHTML = T.map((_, i) => `<button aria-label="Testimonial ${i + 1}" data-i="${i}">${i + 1}</button>`).join("");
      let ti = 0, tt, testiHold = false;
  { // autoplay pauses while hovered/focused and while the section is off screen
    const sec = document.getElementById("testimonials"); let hover = false, seen = false;
    const upd = () => { testiHold = hover || !seen; };
    if (sec) {
      sec.addEventListener("pointerenter", () => { hover = true; upd(); }); sec.addEventListener("pointerleave", () => { hover = false; upd(); });
      sec.addEventListener("focusin", () => { hover = true; upd(); }); sec.addEventListener("focusout", () => { hover = false; upd(); });
      new IntersectionObserver(es => { seen = es[0].isIntersecting; upd(); }, { threshold: .4 }).observe(sec);
    }
  }
      const show = (i, anim = true) => {
        ti = (i + T.length) % T.length; const t = T[ti];
        $$("button", nums).forEach((b, k) => b.classList.toggle("is-active", k === ti));
        const apply = () => { $("#testiText").textContent = t.text; $("#testiName").textContent = t.name; $("#testiRole").textContent = t.role;
          const img = $("#testiImg"); img.style.display = t.img ? "" : "none"; if (t.img) img.src = t.img; $("#testiInitial").textContent = t.img ? "" : t.name[0]; };
        if (anim && G) gsap.timeline().to(".testi__photo, .testi__quote", { opacity: 0, y: 16, duration: .3 }).add(apply).to(".testi__photo, .testi__quote", { opacity: 1, y: 0, duration: .8, ease: "expo.out" });
        else apply();
        clearInterval(tt); tt = setInterval(() => { if (!testiHold) show(ti + 1); }, 9000);
      };
      nums.addEventListener("click", e => { const b = e.target.closest("button"); if (b) show(+b.dataset.i); });
      $$(".pager .circbtn").forEach(b => b.addEventListener("click", () => show(ti + +b.dataset.dir)));
      show(0, false);
      if (G) {
        rev("#storyBody p", { y: 40, opacity: 0 }, { duration: 1.1, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: "#storyBody", start: "top 80%" } });
        rev("#roles .row", { x: -60, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .08, scrollTrigger: { trigger: "#roles", start: "top 80%" } });
        if (!reduce) { gsap.to(".about-hero .hero__ring", { y: -10, duration: 4, repeat: -1, yoyo: true, ease: "sine.inOut" });
          gsap.to(".about-hero .hero__dot--l", { y: 10, duration: 3.2, repeat: -1, yoyo: true, ease: "sine.inOut" });
          gsap.to(".about-hero .hero__dot--r", { y: -8, duration: 3.6, repeat: -1, yoyo: true, ease: "sine.inOut" }); }
      }
    },

    project(soft) {   // soft: slug of a case study opened inside the portfolio page
      const P = C.PROJECTS, slug = soft || document.body.dataset.slug || new URLSearchParams(location.search).get("p");
      let i = P.findIndex(p => p.slug === slug && p.cs);
      if (i < 0) { location.replace("portfolio.html"); return; }
      const p = P[i], cs = p.cs;
      document.title = `${p.title}: ${p.type.split(" · ")[0]} — Al Hassan Zakriti`;
      $("#csCrumb").textContent = p.title;
      $("#csTitle").textContent = p.title;
      $("#csType").textContent = p.type;
      $("#csSub").textContent = cs.simple ? p.desc : cs.sub;
      $("#csMeta").innerHTML = Object.entries(cs.meta).map(([k, v]) => `<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join("") + (p.year ? `<div><small>Year</small><strong>${esc(p.year)}</strong></div>` : "");
      $("#csLinks").innerHTML = cs.links.map(([t, u]) => `<a class="btn btn--sm magnetic" href="${esc(u)}" target="_blank" rel="noopener" data-cursor="Visit"><span class="btn__dot"></span><span class="btn__body"><span class="btn__txt">${esc(t)} ↗</span></span><span class="btn__dot"></span></a>`).join("");
      $("#csCover").setAttribute("style", artVars(i));
      $("#csCover").innerHTML = `<img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}" onerror="this.closest('figure').hidden = true">`;
      if (p.video) { const v = document.createElement("video"); Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true, src: p.video });
        v.setAttribute("aria-label", `${p.title} — motion excerpt`); v.onloadeddata = () => { $("#csCover").appendChild(v); v.play().catch(() => {}); }; }
      // overview + challenge/solution/outcome only when written
      if (cs.simple) $(".cs-overview").hidden = true; else $("#csOverview").textContent = cs.overview;
      const cards = [["The challenge", cs.challenge], ["The solution", cs.solution], ["The outcome", cs.outcome]].filter(([, t]) => t);
      $("#csCsCards").innerHTML = cards.map(([h, t], k) => `<article class="cs-card glass"><span class="svc__n">0${k + 1}</span><h3>${h}</h3><p>${esc(t)}</p></article>`).join("");
      if (!cards.length) $("#csCsCards").hidden = true;
      // "Technologies used" only when the tags are actual tools; otherwise they describe the scope of the work
      const TOOLS = /figma|illustrator|photoshop|after effects|premiere|adobe|react|next|node|express|django|python|typescript|javascript|tailwind|mongo|stripe|i18n|gsap|framer|three|refine|numpy|matlab|latex|css|html|java|php|spring|vercel|webflow|blender/i;
      const tags = p.tags || [], tools = tags.filter(t => TOOLS.test(t));
      $(".cs-tech .kicker").textContent = tools.length >= Math.ceil(tags.length / 2) ? "Technologies used" : "Scope";
      $("#csTech").innerHTML = tags.map(t => `<span>${esc(t)}</span>`).join("");
      if (!tags.length) $(".cs-tech").hidden = true;
      if (cs.process.length) $("#csProcess").innerHTML = cs.process.map(([t, d, pts], k) => `
        <li class="cs-step"><span class="step__dot">${k + 1}</span><div><h4>${esc(t)}</h4><p class="cs-step__lead">${esc(d)}</p><ul>${pts.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div></li>`).join("");
      else $(".cs-process").hidden = true;
      // gallery: real images/videos when we have them, otherwise placeholders
      const real = (p.gallery || []).filter(src => src !== p.cover);   // never repeat the cover
      if (real.length) {
        const wide = real.length % 2 === 1;   // odd count: first item spans the row
        $("#csGallery").innerHTML = real.map((src, k) => {
          const cls = `ph-frame is-real${wide && k === 0 ? " is-wide" : ""}`;
          return /\.mp4$/i.test(src)
            ? `<figure class="${cls}"><video src="${esc(src)}" muted loop playsinline autoplay preload="metadata"></video></figure>`
            : `<figure class="${cls}"><img src="${esc(src)}" alt="${esc(p.title)} — image ${k + 1}" loading="lazy"></figure>`;
        }).join("");
      } else $(".cs-gallery-wrap").hidden = true;   // no real images yet: no gallery section at all
      // YouTube: the released video itself, right under the overview (privacy-enhanced embed, loads on demand)
      if (p.youtube || p.film) {
        const wrap = $("#csVideosWrap");
        $(".cs-overview").after(wrap); wrap.hidden = false;
        $(".kicker", wrap).textContent = "Watch the video";
        $("#csVideos").innerHTML = p.film
          ? `<div class="cs-yt"><video src="${esc(p.film)}"${p.filmPoster ? ` poster="${esc(p.filmPoster)}"` : ""} controls playsinline preload="metadata" aria-label="${esc(p.title)} — video"></video></div>`
          : `<div class="cs-yt"><iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(p.youtube)}?rel=0" title="${esc(p.title)} — video" loading="lazy" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe></div>`;
      }
      const csList = P.filter(x => x.cs), n = csList[(csList.indexOf(p) + 1) % csList.length];
      $("#csNext").href = `work-${n.slug}.html`;
      $("#csNextTitle").textContent = n.title;
      $("#csNextType").textContent = n.type;
      if (G) {
        if (!soft) rev("#csMeta > div", { y: 30, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .06, delay: .7 });
        rev(".cs-card", { y: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", stagger: .12, scrollTrigger: { trigger: "#csCsCards", start: "top 85%" } });
        rev(".cs-step", { x: -50, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .1, scrollTrigger: { trigger: "#csProcess", start: "top 80%" } });
        gsap.to(".cs-process__line i", { scaleY: 1, ease: "none", scrollTrigger: { trigger: "#csProcess", start: "top 70%", end: "bottom 60%", scrub: true } });
        rev(".cs-gallery .ph-frame", { y: 60, opacity: 0 }, { duration: 1.1, ease: "expo.out", stagger: .08, scrollTrigger: { trigger: "#csGallery", start: "top 85%" } });
      }
    },

    contact() {
      const CT = C.CONTACT;
      if (CT.email) { const el = $("#cEmail"); el.innerHTML = `<small>Email</small><a href="mailto:${esc(CT.email)}">${esc(CT.email)}</a>`; el.hidden = false; }
      const clock = () => { const d = new Date(); $("#cTime").textContent = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }); };
      clock(); setInterval(clock, 15000);
      const form = $("#contactForm"), status = $("#formStatus");
      form.addEventListener("submit", async e => {
        e.preventDefault();
        let ok = true;
        $$("[required]", form).forEach(f => { const bad = !f.value.trim() || (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value)); f.closest(".field").classList.toggle("is-error", bad); if (bad) ok = false; });
        if (!ok) { status.textContent = "A few fields need you."; return; }
        const d = new FormData(form), svc = d.getAll("service").join(", ");
        const r = $(".send", form).getBoundingClientRect();
        for (let k = 0; k < 3; k++) setTimeout(() => burst(r.left + r.width / 2, r.top), k * 160);
        if (CT.endpoint) {
          status.textContent = "Sending…";
          const name = `${d.get("first") || ""} ${d.get("last") || ""}`.trim();
          const body = { access_key: CT.key, subject: `New project enquiry from ${name}${svc ? " — " + svc : ""}`, from_name: "TRASART website", name, email: d.get("email"), replyto: d.get("email"), services: svc || "—", budget: d.get("budget") || "—", message: d.get("message"), page: location.href, botcheck: d.get("botcheck") || "" };
          try { const res = await fetch(CT.endpoint, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Accept: "application/json" } }); const out = await res.json().catch(() => ({})); if (!res.ok || out.success === false) throw 0;
            status.textContent = `Thanks ${d.get("first")} — message received.`; form.reset(); }
          catch { status.textContent = `Couldn't send — please try again, or email ${CT.email}.`; }
        } else if (CT.email) {
          location.href = `mailto:${CT.email}?subject=${encodeURIComponent("New project — " + svc)}&body=${encodeURIComponent(`${d.get("first")} ${d.get("last")} <${d.get("email")}>\nService: ${svc}\nBudget: ${d.get("budget")}\n\n${d.get("message")}`)}`;
          status.textContent = `Opening your mail app — or write to ${CT.email}`;
        } else status.textContent = "Form not connected yet (set CONTACT in js/content.js).";
      });
      $$("input,textarea", form).forEach(f => f.addEventListener("input", () => f.closest(".field")?.classList.remove("is-error")));
      $("#f-message").addEventListener("input", e => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; });
      if (G) rev(".form .field, .send", { y: 30, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .06, delay: .6 });
    }
  };
  if (G) {
    gsap.registerPlugin(ScrollTrigger);
    if (lenis) { lenis.on("scroll", ScrollTrigger.update); gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }
  } else if (lenis) { (function raf(t) { lenis.raf(t); requestAnimationFrame(raf); })(performance.now()); }
  pages[PAGE]?.();
  magnet(document);

  /* ---------------- GSAP: shared reveals + intro ---------------- */
  if (G) {
    $$(".split").forEach(el => rev($$(".c", el), { yPercent: 115 }, { duration: 1.1, ease: "expo.out", stagger: .014, scrollTrigger: { trigger: el, start: "top 90%" } }));
    rev(".phero__sub, .phero .btn, .crumb", { y: 30, opacity: 0 }, { duration: 1.2, ease: "expo.out", stagger: .1, delay: .5 });
    rev(".cta-band__inner", { y: 80, opacity: 0 }, { duration: 1.3, ease: "expo.out", scrollTrigger: { trigger: ".cta-band", start: "top 85%" } });
    rev(".footer__links li", { y: 30, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .06, scrollTrigger: { trigger: ".footer", start: "top 80%" } });
  }

  /* ---------------- loader ---------------- */
  const t0 = performance.now();
  (function load() {
    const p = Math.min((performance.now() - t0) / (reduce ? 150 : 900), 1);
    if (window.Intro) Intro.setProgress(p); else { $("#loaderBar").style.width = p * 100 + "%"; $("#loaderCount").textContent = Math.round(p * 100); }
    if (p < 1) return requestAnimationFrame(load);
    (window.Intro ? Intro.finish() : Promise.resolve()).then(() => {
      $("#loader").classList.add("is-done"); document.body.classList.remove("is-loading");
      pushDepth(); if (G) ScrollTrigger.refresh();
    });
  })();

  /* safety net: anything on screen that is still invisible and not animating gets shown (e.g. if a scroll trigger never fired) */
  if (typeof gsap !== "undefined") setInterval(() => {
    if (document.body.classList.contains("is-loading")) return;
    document.querySelectorAll("main *, section *, footer *").forEach(el => {
      const st = el.style; if (st.opacity === "" && !st.transform) return;
      if (+st.opacity > .02 && !/translate|scale/.test(st.transform)) return;
      if (el.closest(".hero, .reveal-words, .sub, .hatch, .loader, .cursor, .principles, .sg, .tabs__list, .filters, [data-no-net]")) return;
      const r = el.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight * .92 || !r.height) return;
      if (gsap.isTweening(el)) return;
      el.__seen = (el.__seen || 0) + 1;
      if (el.__seen >= 2) gsap.set(el, { opacity: 1, x: 0, y: 0, xPercent: 0, yPercent: 0, scale: 1 });
    });
  }, 900);

  /* header backdrop after the first bit of scroll */
  { const nav = document.getElementById("nav"); const onS = () => nav && nav.classList.toggle("is-scrolled", scrollY > 40); addEventListener("scroll", onS, { passive: true }); onS(); }
})();
