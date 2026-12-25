/* TRASART — interactions.  Edit the CONTENT block to change text and data. */
(() => {
  "use strict";

  /* ============================ CONTENT (js/content.js) ============================ */
  const { PROJECTS, SKILLS, TESTIMONIALS, CONTACT } = window.TRASART_CONTENT;

  /* ============================ helpers ============================ */
  const $ = (s, c = document) => c.querySelector(s);
  const $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const fine = matchMedia("(hover: hover) and (pointer: fine)").matches;
  const G = typeof gsap !== "undefined";
  // one short line for list rows: the first sentence or clause, capped
  const oneLine = t => { let x = String(t || "").split(/(?<=[.!?])\s|:\s| — /)[0].replace(/[.:]$/, ""); return x.length > 96 ? x.slice(0, 93).replace(/\s\S*$/, "") + "…" : x; };
  const arrow = '<svg viewBox="0 0 24 24"><path d="M7 17 17 7m0 0H8m9 0v9"/></svg>';


  /* ============================ build ============================ */
  const list = $("#workList");
  // home list: the first 5 projects in the portfolio's own order — the full set lives on portfolio.html
  const RECENT = PROJECTS.map((p, i) => [p, i]).slice(0, 5);
  list.insertAdjacentHTML("beforeend", RECENT.map(([p, i], k) => `
    <div class="row${k === 0 ? " is-active" : ""}" data-i="${i}" tabindex="0" role="button" aria-label="Open ${esc(p.short || p.title)}" data-cursor="Open">
      <div class="row__text"><h3 class="row__name">${esc(p.short || p.title)}</h3><p class="row__desc">${esc(oneLine(p.desc))}</p></div>
      <span class="row__year">${esc(p.year)}</span><span class="row__go">${arrow}</span>
    </div>`).join(""));
  // no-WebGL fallback for the submarine: real project cards (the 8 most recent), then a link to all of them
  {
    const recent = PROJECTS.map((p, i) => [p, i]).sort((a, b) => (+b[0].year || 0) - (+a[0].year || 0) || a[1] - b[1]).slice(0, 8);
    $("#subFallback").innerHTML = recent.map(([p, i], k) => {
      const inner = `<span class="fcard__media"><img src="${esc(p.cover || "")}" alt="" loading="lazy" onerror="this.remove()"><span class="fcard__num">${String(k + 1).padStart(2, "0")}</span></span>
        <span class="fcard__meta"><strong>${esc(p.short || p.title)}</strong><span>${esc([p.year, (p.cats || [])[0] || p.type].filter(Boolean).join(" · "))}</span></span>`;
      return p.cs ? `<a class="fcard" href="work-${encodeURIComponent(p.slug)}.html" data-cursor="Case study">${inner}</a>`
                  : `<button class="fcard" type="button" data-i="${i}" data-cursor="Open">${inner}</button>`;
    }).join("") + `<a class="fcard fcard--all" href="portfolio.html" data-cursor="Work"><span>All ${PROJECTS.length} projects</span><span class="fcard__go">${arrow}</span></a>`;
  }

  function splitChars(el) {
    const words = el.textContent.trim().split(/\s+/);
    el.setAttribute("aria-label", el.textContent.trim()); if (el.tagName === "P") el.setAttribute("role", "group");
    el.innerHTML = words.map(w => `<span class="w" aria-hidden="true">${[...w].map(c => `<span class="m"><span class="c">${esc(c)}</span></span>`).join("")}</span>`).join(" ");
  }
  $$(".split").forEach(splitChars);
  $$(".reveal-words").forEach(el => {
    el.innerHTML = el.innerHTML.split(/(<br\s*\/?>)/).map(part => part.startsWith("<br") ? part :
      part.split(/(\s+)/).map(w => w.trim() ? `<span class="rw">${w}</span>` : w).join("")).join("");
  });

  /* ============================ cursor & magnet ============================ */
  const cur = $("#cursor"), curL = $("#cursorLabel");
  const m = { x: innerWidth / 2, y: innerHeight / 2 }, c = { ...m };
  addEventListener("pointermove", e => { m.x = e.clientX; m.y = e.clientY; }, { passive: true });
  (function tick() { c.x = lerp(c.x, m.x, .2); c.y = lerp(c.y, m.y, .2); cur.style.transform = `translate3d(${c.x}px,${c.y}px,0)`; requestAnimationFrame(tick); })();
  document.addEventListener("pointerover", e => { const t = e.target.closest("[data-cursor],a,button,.chip"); if (t) { cur.classList.add("is-hover"); curL.textContent = t.dataset.cursor || ""; } });
  document.addEventListener("pointerout", e => { const t = e.target.closest("[data-cursor],a,button,.chip"); if (t && !t.contains(e.relatedTarget)) { cur.classList.remove("is-hover"); curL.textContent = ""; } });
  const burst = (x, y) => window.World ? window.World.burst?.(x / innerWidth, y / innerHeight) : window.Water?.burst(x, y);
  addEventListener("pointerdown", e => { if (!e.target.closest("input,textarea,.sub")) burst(e.clientX, e.clientY); });
  addEventListener("pointermove", e => window.World?.setPointer?.(e.clientX / innerWidth, e.clientY / innerHeight), { passive: true });
  if (fine && !reduce) $$(".magnetic").forEach(el => {
    const base = getComputedStyle(el).transform;
    el.addEventListener("pointermove", e => {
      const r = el.getBoundingClientRect(), dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2);
      el.style.translate = `${dx * .18}px ${dy * .25}px`;
    });
    el.addEventListener("pointerleave", () => { el.style.transition = "translate .7s cubic-bezier(.22,1,.36,1)"; el.style.translate = ""; setTimeout(() => (el.style.transition = ""), 700); });
  });

  /* ============================ smooth scroll ============================ */
  let lenis = null;
  if (typeof Lenis !== "undefined" && !reduce) { lenis = new Lenis({ duration: 1.3, easing: t => 1 - Math.pow(1 - t, 4) }); window.__lenis = lenis; lenis.stop(); }
  const state = { subStart: null, insideSub: false, navDown: false };
  let lastY = 0;
  function navVis() { $("#nav").classList.toggle("is-hidden", state.insideSub || state.navDown); }
  addEventListener("scroll", () => {
    const y = scrollY, d = y - lastY;
    if (Math.abs(d) > 4) { state.navDown = d > 0 && y > innerHeight * .5; lastY = y; navVis(); }
  }, { passive: true });
  function goTo(target, dur = 2.4) {
    if (lenis) lenis.scrollTo(target, { duration: dur });
    else if (typeof target === "number") scrollTo({ top: target, behavior: "smooth" });
    else $(target)?.scrollIntoView({ behavior: "smooth" });
  }
  document.addEventListener("click", e => {
    const a = e.target.closest('a[href^="#"]'); if (!a) return;
    e.preventDefault();
    const id = a.getAttribute("href");
    if (id === "#top") goTo(0, 3);
    else if (id === "#work" && state.subStart != null) goTo(state.subStart, 2.6);
    else if (id.length > 1) goTo(id);
  });

  /* ============================ selected work ============================ */
  const rows = $$(".row"), hl = $("#workHl");
  let activeRow = 0;
  function placeHl() {
    const r = rows[activeRow];
    hl.style.transform = `translateY(${r.offsetTop}px)`;
    hl.style.height = r.offsetHeight + "px";
  }
  function setRow(i) {
    activeRow = i;
    rows.forEach((r, k) => r.classList.toggle("is-active", k === i));
    // wait for the description to expand, then follow it
    placeHl(); setTimeout(placeHl, 120); setTimeout(placeHl, 420); setTimeout(placeHl, 720);
  }
  rows.forEach((r, i) => {
    r.addEventListener("pointerenter", () => setRow(i));
    r.addEventListener("focus", () => setRow(i));
    const pi = +r.dataset.i;   // the project's own index, not the row's position
    r.addEventListener("click", e => openHatch(pi, e));
    r.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openHatch(pi, e); } });
  });
  addEventListener("resize", placeHl);
  document.fonts?.ready.then(placeHl);
  placeHl();
  $("#subFallback").addEventListener("click", e => { const b = e.target.closest("button.fcard"); if (b) openHatch(+b.dataset.i, e); });

  /* ============================ hatch ============================ */
  const hatch = $("#hatch"), panel = $("#hatchPanel");
  let cur_i = 0, lastFocus = null;
  function fill(i) {
    const p = PROJECTS[i]; cur_i = i;
    $("#hatchMeta").textContent = `${String(i + 1).padStart(2, "0")} / ${String(PROJECTS.length).padStart(2, "0")} · ${[p.type, p.year].filter(Boolean).join(" · ")}`;
    $("#hatchTitle").textContent = p.title;
    $("#hatchDesc").textContent = p.desc;
    $("#hatchTags").innerHTML = p.tags.map(t => `<li>${esc(t)}</li>`).join("");
    const link = $("#hatchLink"); link.href = p.link || "#"; link.style.display = p.link ? "" : "none";
    const cs = $("#hatchCase"); if (cs) { cs.href = `work-${p.slug}.html`; cs.style.display = p.cs ? "" : "none"; }
    const media = $("#hatchMedia");
    media.innerHTML = `<span class="art">${esc(p.title)}</span><img src="${esc(p.cover)}" alt="" onerror="this.remove()">`;
    if (p.video) { const v = document.createElement("video");
    Object.assign(v, { muted: true, loop: true, playsInline: true, autoplay: true, src: p.video });
    v.onerror = () => v.remove(); v.onloadeddata = () => { media.appendChild(v); v.play().catch(() => {}); }; }
  }
  function openHatch(i, e) {
    lastFocus = document.activeElement; fill(i);
    const r = panel.getBoundingClientRect();
    const x = e?.clientX || innerWidth / 2, y = e?.clientY || innerHeight / 2;
    panel.style.setProperty("--ox", `${((x - (innerWidth - r.width) / 2) / r.width) * 100}%`);
    panel.style.setProperty("--oy", `${((y - (innerHeight - r.height) / 2) / r.height) * 100}%`);
    hatch.classList.add("is-open"); hatch.setAttribute("aria-hidden", "false");
    lenis?.stop(); window.SubScene?.pause?.();
    setTimeout(() => $(".hatch__close").focus(), 60);
  }
  function closeHatch() {
    if (!hatch.classList.contains("is-open")) return;
    hatch.classList.remove("is-open"); hatch.setAttribute("aria-hidden", "true");
    lenis?.start(); if (subTrigger?.isActive) window.SubScene?.resume?.();
    lastFocus?.focus?.({ preventScroll: true });
  }
  hatch.addEventListener("click", e => { if (e.target.closest("[data-close]")) closeHatch(); });
  addEventListener("keydown", e => { if (e.key === "Escape") closeHatch(); });
  $("#hatchPrev").addEventListener("click", () => fill((cur_i - 1 + PROJECTS.length) % PROJECTS.length));
  $("#hatchNext").addEventListener("click", () => fill((cur_i + 1) % PROJECTS.length));
  hatch.addEventListener("keydown", e => {
    if (e.key !== "Tab") return;
    const f = $$("button,a[href]", hatch).filter(x => x.offsetParent && x.style.display !== "none");
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f.at(-1).focus(); }
    else if (!e.shiftKey && document.activeElement === f.at(-1)) { e.preventDefault(); f[0].focus(); }
  });

  /* ============================ skills ============================ */
  // A sticky card that changes colour per discipline while the page scrolls (desktop): the title rolls,
  // the skill panel deals in from below like a card being flipped onto a deck.
  const tabs = $$(".tab"), blob = $("#tabBlob"), skCard = $(".skills__card"), N_SK = SKILLS.length;
  const SK_COL = ["rgba(0,79,255,.9)", "rgba(6,122,160,.92)", "rgba(74,47,214,.9)", "rgba(206,66,56,.9)"];   // design · coding · maths · video
  let sk = 0, skBusy = null;
  const placeBlob = () => { const t = tabs[sk]; blob.style.width = t.offsetWidth + "px"; blob.style.transform = `translateX(${t.offsetLeft}px)`; };
  {
    const pad = n => String(n).padStart(2, "0");
    $(".skills__body").innerHTML = `
      <div class="skills__intro">
        <p class="sk-count" aria-hidden="true"><span class="sk-count__roll">${SKILLS.map((_, i) => `<span>${pad(i + 1)}</span>`).join("")}</span><span class="sk-count__tot">/ ${pad(N_SK)}</span></p>
        <div class="sk-stack sk-titles">${SKILLS.map((x, i) => `<h2 class="h55 sk-title" ${i ? 'aria-hidden="true"' : 'id="skillTitle"'}>${esc(x.title)}</h2>`).join("")}</div>
        <div class="sk-stack sk-texts">${SKILLS.map(x => `<p class="sk-text">${esc(x.text)}</p>`).join("")}</div>
      </div>
      <div class="sk-stack sk-deck">${SKILLS.map((x, i) => `<div class="sk-panel" data-i="${i}">${x.groups.map(([h, items], gi) => {
        const chips = items.map(c => `<span>${esc(c)}</span>`).join("");
        return `<div class="sg"><h4>${esc(h)}</h4><div class="sg__track" style="--dur:${26 + gi * 5}s;${gi % 2 ? "animation-direction:reverse" : ""}">${chips}<span class="sg__dup" aria-hidden="true">${chips}</span></div></div>`;
      }).join("")}</div>`).join("")}</div>`;
  }
  const skT = $$(".sk-title"), skP = $$(".sk-text"), skD = $$(".sk-panel"), skRoll = $(".sk-count__roll");
  function skStatic(i) {   // no animation: show set i
    skT.forEach((e, k) => { e.style.cssText = k === i ? "" : "visibility:hidden"; });
    skP.forEach((e, k) => { e.style.cssText = k === i ? "" : "visibility:hidden"; });
    skD.forEach((e, k) => { e.style.cssText = k === i ? "" : "visibility:hidden"; });
    skCard.style.backgroundColor = SK_COL[i];
  }
  function renderSkills(i, anim) {
    const prev = sk; sk = (i + N_SK) % N_SK; const s = SKILLS[sk];
    tabs.forEach((t, k) => { t.classList.toggle("is-active", k === sk); t.setAttribute("aria-selected", k === sk); });
    placeBlob(); skRoll.style.transform = `translateY(${-sk * 100 / N_SK}%)`;
    $("#skillCta .btn__txt").textContent = `View ${s.tab} portfolio`; $("#skillCta").href = `portfolio.html?d=${s.tab.toLowerCase()}`;
    skT.forEach((e, k) => { e.id = k === sk ? "skillTitle" : ""; e.toggleAttribute("aria-hidden", k !== sk); });
    if (!anim || !G || reduce || prev === sk) { skStatic(sk); return; }
    const dir = sk > prev ? 1 : -1, D = .95, E = "expo.inOut";
    skBusy?.progress(1); skStatic(prev); [skT[sk], skP[sk], skD[sk]].forEach(e => e.style.visibility = "");
    skBusy = gsap.timeline({ defaults: { duration: D, ease: E }, onComplete: () => { skStatic(sk); skBusy = null; } })
      .to(skCard, { backgroundColor: SK_COL[sk], ease: "power2.inOut" }, 0)
      // title and text roll inside their masks
      .fromTo(skT[prev], { yPercent: 0, opacity: 1 }, { yPercent: -105 * dir, opacity: 0 }, 0)
      .fromTo(skT[sk], { yPercent: 105 * dir, opacity: 0 }, { yPercent: 0, opacity: 1 }, .08)
      .fromTo(skP[prev], { y: 0, opacity: 1, filter: "blur(0px)" }, { y: -30 * dir, opacity: 0, filter: "blur(6px)", duration: D * .6 }, 0)
      .fromTo(skP[sk], { y: 40 * dir, opacity: 0, filter: "blur(6px)" }, { y: 0, opacity: 1, filter: "blur(0px)", duration: D * .8 }, .25)
      // the deck: the old panel sinks back, the new one flips up into place on top of it
      .fromTo(skD[prev], { yPercent: 0, scale: 1, rotateX: 0, opacity: 1 }, { yPercent: -6 * dir, scale: .9, rotateX: 8 * dir, opacity: 0, transformPerspective: 1600 }, 0)
      .fromTo(skD[sk], { yPercent: 110 * dir, rotateX: -38 * dir, scale: 1, opacity: 1, transformPerspective: 1600, transformOrigin: dir > 0 ? "50% 100%" : "50% 0%" },
                       { yPercent: 0, rotateX: 0, opacity: 1 }, .04);
  }
  // tabs / arrows: on desktop they scroll the pinned section to that discipline; elsewhere they switch directly
  let skST = null;
  const skGo = k => {
    k = (k + N_SK) % N_SK;
    if (skST && lenis) { const y = skST.start + innerHeight * .75 * N_SK * (k + .5) / N_SK; lenis.scrollTo(y, { duration: 1.1 }); }
    else renderSkills(k, true);
  };
  tabs.forEach((t, k) => t.addEventListener("click", () => skGo(k)));
  $$(".tabs .circbtn").forEach(b => b.addEventListener("click", () => skGo(sk + +b.dataset.dir)));
  renderSkills(0, false);
  addEventListener("resize", placeBlob); document.fonts?.ready.then(placeBlob);

  /* ============================ testimonials ============================ */
  const nums = $("#pagerNums");
  nums.innerHTML = TESTIMONIALS.map((_, i) => `<button aria-label="Testimonial ${i + 1}" data-i="${i}">${i + 1}</button>`).join("");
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
  function showT(i, anim = true) {
    ti = (i + TESTIMONIALS.length) % TESTIMONIALS.length; const t = TESTIMONIALS[ti];
    $$("button", nums).forEach((b, k) => b.classList.toggle("is-active", k === ti));
    const apply = () => {
      $("#testiText").textContent = t.text; $("#testiName").textContent = t.name; $("#testiRole").textContent = t.role;
      const img = $("#testiImg"); img.style.display = t.img ? "" : "none"; if (t.img) img.src = t.img;
      $("#testiInitial").textContent = t.img ? "" : t.name[0];
    };
    if (anim && G) gsap.timeline().to(".testi__photo, .testi__quote", { opacity: 0, y: 16, duration: .3, stagger: .05 }).add(apply)
      .to(".testi__photo, .testi__quote", { opacity: 1, y: 0, duration: .8, ease: "expo.out", stagger: .07 });
    else apply();
    clearInterval(tt); tt = setInterval(() => { if (!testiHold) showT(ti + 1); }, 9000);
  }
  nums.addEventListener("click", e => { const b = e.target.closest("button"); if (b) showT(+b.dataset.i); });
  $$(".pager .circbtn").forEach(b => b.addEventListener("click", () => showT(ti + +b.dataset.dir)));
  showT(0, false);

  /* ============================ contact ============================ */
  const form = $("#contactForm"), status = $("#formStatus");
  form.addEventListener("submit", async e => {
    e.preventDefault();
    let ok = true;
    $$("[required]", form).forEach(f => {
      const bad = !f.value.trim() || (f.type === "email" && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.value));
      f.closest(".field").classList.toggle("is-error", bad); if (bad) ok = false;
    });
    if (!ok) { status.textContent = "A few fields need you."; return; }
    const d = new FormData(form), svc = d.getAll("service").join(", ");
    const r = $(".send").getBoundingClientRect();
    for (let k = 0; k < 3; k++) setTimeout(() => burst(r.left + r.width / 2, r.top), k * 160);
    if (CONTACT.endpoint) {
      status.textContent = "Sending…";
      const name = `${d.get("first") || ""} ${d.get("last") || ""}`.trim();
      const body = { access_key: CONTACT.key, subject: `New project enquiry from ${name}${svc ? " — " + svc : ""}`, from_name: "TRASART website", name, email: d.get("email"), replyto: d.get("email"), services: svc || "—", budget: d.get("budget") || "—", message: d.get("message"), page: location.href, botcheck: d.get("botcheck") || "" };
      try { const res = await fetch(CONTACT.endpoint, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "application/json", Accept: "application/json" } }); const out = await res.json().catch(() => ({})); if (!res.ok || out.success === false) throw 0;
        status.textContent = `Thanks ${d.get("first")} — message received.`; form.reset(); }
      catch { status.textContent = `Couldn't send — please try again, or email ${CONTACT.email}.`; }
    } else if (CONTACT.email) {
      location.href = `mailto:${CONTACT.email}?subject=${encodeURIComponent("New project — " + svc)}&body=${encodeURIComponent(`${d.get("first")} ${d.get("last")} <${d.get("email")}>\nService: ${svc}\nBudget: ${d.get("budget")}\n\n${d.get("message")}`)}`;
      status.textContent = `Opening your mail app — or write to ${CONTACT.email}`;
    } else status.textContent = "Form not connected yet (set CONTACT in js/main.js).";
  });
  $$("input,textarea", form).forEach(f => f.addEventListener("input", () => f.closest(".field")?.classList.remove("is-error")));
  $("#f-message").addEventListener("input", e => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; });

  function rev(t, from, o = {}) { const els = typeof t === "string" ? $$(t) : t; if (!els.length) return;
    const to = { ...o }; for (const k in from) to[k] = k === "scale" ? 1 : k === "opacity" ? 1 : 0; return gsap.fromTo(els, from, to); }

  /* ============================ 3D submarine ============================ */
  const stage = $("#subStage"), caption = $("#subCaption"), kicker = $("#subKicker");
  let subTrigger = null, subProg = 0;
  // the submarine shows only the hand-picked best work (`sub: true` in content.js); the portfolio has everything
  const SUB = (PROJECTS.some(p => p.sub) ? PROJECTS.map((p, i) => [p, i]).filter(([p]) => p.sub).sort((a, b) => a[0].sub - b[0].sub) : PROJECTS.map((p, i) => [p, i])).slice(0, 12);
  function startSub() {
    if (!window.SubScene) return failSub();
    try {
      SubScene.init(stage, {
        projects: SUB.map(([p]) => ({ title: p.title, year: p.year, type: p.type, cover: p.cover })),
        onOpen: (k, x, y) => openHatch(SUB[k][1], { clientX: x, clientY: y })
      });
    } catch (e) { console.warn(e); return failSub(); }
    if (stage.classList.contains("subscene--fallback")) return failSub();
    SubScene.setProgress(subProg);
  }
  function failSub() {
    stage.classList.add("subscene--fallback");
    edgeFades.forEach(t => t.kill()); edgeFades = []; stage.style.setProperty("--ft", "0px"); stage.style.setProperty("--fb", "0px");
    if (subTrigger) { subTrigger.kill(true); subTrigger = null; $("#work").style.height = "auto"; stage.style.height = "auto"; stage.style.minHeight = "0"; }
    if (G) ScrollTrigger.refresh();
  }
  addEventListener("subscene:loaded", startSub);
  addEventListener("subscene:failed", failSub);
  addEventListener("subscene:focus", e => {
    const p = SUB[e.detail?.index]?.[0];
    caption.innerHTML = p ? `${esc(p.title)}<small>${esc([p.type, p.year].filter(Boolean).join(" · "))} — click the screen to open</small>` : "";
  });

  /* ============================ GSAP scenes ============================ */
  // explicit fromTo reveals: gsap.from can record the hidden state as its end after a ScrollTrigger refresh
  if (G) {
    gsap.registerPlugin(ScrollTrigger);
    if (lenis) { lenis.on("scroll", ScrollTrigger.update); gsap.ticker.add(t => lenis.raf(t * 1000)); gsap.ticker.lagSmoothing(0); }

    $$(".split").forEach(el => {
      if (el.classList.contains("hero__title")) return;
      rev($$(".c", el), { yPercent: 115 }, { duration: 1.1, ease: "expo.out", stagger: .016, scrollTrigger: { trigger: el, start: "top 88%" } });
    });
    $$(".reveal-words").forEach(el => gsap.to($$(".rw", el), { opacity: 1, stagger: .04, ease: "none",
      scrollTrigger: { trigger: el, start: "top 85%", end: "bottom 75%", scrub: true } }));

    // hero: sink as we dive
    gsap.to("#heroGroup", { yPercent: 25, scale: .92, ease: "none", scrollTrigger: { trigger: ".hero", start: "top top", end: "bottom top", scrub: true } });
    gsap.to(".hero__title, .hero__sub, .hero .btn", { y: -60, opacity: 0, ease: "none", stagger: .05, scrollTrigger: { trigger: ".hero", start: "35% top", end: "bottom top", scrub: true } });
    if (!reduce) {
      gsap.to(".hero__dot--l", { y: 10, x: -4, duration: 3.2, repeat: -1, yoyo: true, ease: "sine.inOut" });
      gsap.to(".hero__dot--r", { y: -8, x: 4, duration: 3.6, repeat: -1, yoyo: true, ease: "sine.inOut" });
      gsap.to(".hero__ring", { y: -8, duration: 4, repeat: -1, yoyo: true, ease: "sine.inOut" });
      // the diver drifts and kicks slowly
      gsap.to("#diver img", { y: -26, x: 14, rotate: -3, duration: 5.5, repeat: -1, yoyo: true, ease: "sine.inOut" });
    }
    gsap.fromTo("#diver", { y: 120 }, { y: -80, ease: "none", scrollTrigger: { trigger: "#selected", start: "top bottom", end: "bottom top", scrub: true } });
    rev(".row", { y: 40, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .08, scrollTrigger: { trigger: "#workList", start: "top 80%" } });
    // sticky skills: the card swings in like a card in 3D, holds while each discipline is dealt in turn, then swings away
    ScrollTrigger.matchMedia({
      "(min-width: 900px)": () => {
        const fit = () => { skCard.style.zoom = ""; const h = skCard.offsetHeight; skCard.style.zoom = Math.min(1, (innerHeight - 40) / h).toFixed(3); };
        fit(); addEventListener("resize", fit);
        const contentLen = () => innerHeight * .75 * N_SK, outLen = () => innerHeight * .9;
        // the card's centre in the section, from layout sizes (immune to the card's own 3D transform)
        const skSec = $(".skills");
        const cardMid = () => parseFloat(getComputedStyle(skSec).paddingTop) + skCard.offsetHeight * (parseFloat(skCard.style.zoom) || 1) / 2;
        const atCentre = () => `top+=${Math.round(cardMid() - innerHeight / 2)} top`;
        gsap.set(".skills", { perspective: 2200 });
        gsap.set(skCard, { transformOrigin: "50% 50%", force3D: true });
        // intro: only centre-preserving transforms, so the pin (by the card's centre) stays exact
        const intro = gsap.fromTo(skCard, { rotateX: 62, rotateY: -16, rotateZ: 4, scale: .8, opacity: .35 },
          { rotateX: 0, rotateY: 0, rotateZ: 0, scale: 1, opacity: 1, ease: "power2.out",
            scrollTrigger: { trigger: skSec, start: () => `top+=${Math.round(cardMid() - innerHeight * 1.1)} top`, end: atCentre, scrub: .6, refreshPriority: -1 } });
        skST = ScrollTrigger.create({
          trigger: skSec, start: atCentre, end: () => "+=" + (contentLen() + outLen()), pin: skSec, pinSpacing: true, anticipatePin: 1,
          refreshPriority: -1,   // measured after the submarine pin above it, which adds 7 screens of scroll
          onUpdate: self => {
            const d = self.scroll() - self.start, c = contentLen();
            const k = Math.min(N_SK - 1, Math.max(0, Math.floor(d / c * N_SK))); if (k !== sk) renderSkills(k, true);
            const o = Math.min(1, Math.max(0, (d - c) / outLen())), e = o * o * (3 - 2 * o);
            if (o > 0 || skCard._out) { skCard._out = o > 0;
              gsap.set(skCard, { rotateX: -62 * e, rotateY: 16 * e, rotateZ: -4 * e, scale: 1 - .2 * e, opacity: 1 - .7 * e }); }
          }
        });
        return () => { skST?.kill(); skST = null; intro.scrollTrigger?.kill(); intro.kill(); removeEventListener("resize", fit); gsap.set(skCard, { clearProps: "all" }); skCard.style.zoom = ""; };
      },
      "(max-width: 899px)": () => { const t = rev(".skills__card", { y: 60, opacity: 0 }, { duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: ".skills", start: "top 85%" } }); return () => t?.kill(); }
    });
    rev(".testi__photo", { scale: .6, opacity: 0 }, { duration: 1.3, ease: "back.out(1.6)", scrollTrigger: { trigger: ".testi__stage", start: "top 80%" } });
    rev(".testi__q--open", { x: -80, opacity: 0 }, { duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: ".testi__stage", start: "top 80%" } });
    rev(".testi__q--close", { x: 80, opacity: 0 }, { duration: 1.2, ease: "expo.out", scrollTrigger: { trigger: ".testi__stage", start: "top 70%" } });
    rev(".form .field, .send", { y: 30, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .06, scrollTrigger: { trigger: ".form", start: "top 80%" } });
    rev(".footer__links li", { y: 30, opacity: 0 }, { duration: 1, ease: "expo.out", stagger: .06, scrollTrigger: { trigger: ".footer", start: "top 75%" } });
    rev(".lockup--big", { y: 60, opacity: 0 }, { duration: 1.4, ease: "expo.out", scrollTrigger: { trigger: ".footer", start: "top 85%" } });

    // pinned 3D submarine
    subTrigger = ScrollTrigger.create({
      trigger: "#work", start: "top top", end: () => "+=" + innerHeight * 7, pin: true, anticipatePin: 1,
      onRefresh: self => (state.subStart = self.start + (self.end - self.start) * 0.2),
      onUpdate: self => { subProg = self.progress; window.SubScene?.setProgress?.(subProg);
        const inside = subProg > .25 && subProg < .84;
        state.insideSub = inside; navVis(); window.TSound?.scene?.("submarine", inside);
        kicker.textContent = subProg < .2 ? "Portfolio vessel · TRS-01" : inside ? "Inside the vessel — scroll to walk" : "Back to the deep";
        if (!inside) caption.textContent = ""; },
      onToggle: self => { if (self.isActive) { window.SubScene?.resume?.(); window.World?.pause?.(); } else { window.SubScene?.pause?.(); window.World?.resume?.(); } }
    });
    ScrollTrigger.sort();   // pins were created out of page order (skills before the submarine): refresh them top to bottom
  }

  let edgeFades = [];
  if (G && subTrigger) { // soften the edges where the page water meets the submarine section
    const stg = $("#subStage");
    edgeFades = [
      ScrollTrigger.create({ start: () => subTrigger ? subTrigger.start - innerHeight : 0, end: () => subTrigger ? subTrigger.start : 1, scrub: true,
        onUpdate: t => stg.style.setProperty("--ft", (1 - t.progress) * 45 + "vh") }),
      ScrollTrigger.create({ start: () => subTrigger ? subTrigger.end : 0, end: () => subTrigger ? subTrigger.end + innerHeight : 1, scrub: true,
        onUpdate: t => stg.style.setProperty("--fb", t.progress * 45 + "vh") })
    ];
    stg.style.setProperty("--ft", "45vh");
  }

  /* ============================ scroll -> ocean depth ============================ */
  // Anchors: [scroll position, camera depth (m)]. 0 = sea surface, negative = underwater.
  let anchors = [];
  const docTop = el => el.getBoundingClientRect().top + scrollY;
  function computeAnchors() {
    const hero = $("#hero"), heroH = hero.offsetHeight, maxS = document.documentElement.scrollHeight - innerHeight;
    const sel = $("#selected"), sub = subTrigger;
    anchors = [
      [0, 1.4], [heroH * .45, 0.9], [heroH * .78, -0.2], [heroH * 1.0, -3.2],   // break the surface while leaving the hero
      [docTop($("#about")) + 100, -5],
      [docTop(sel) + sel.offsetHeight * .25, -16],                              // the diver's depth
      ...(sub ? [[sub.start, -18], [sub.end, -22]] : []),
      [docTop($("#skills")), -26],
      [docTop($("#testimonials")), -34],
      [docTop($("#contact")), -45],
      [Math.max(maxS, 1), -58]                                                  // the sea floor
    ].sort((a, b) => a[0] - b[0]);
  }
  function depthAt(y) {
    if (!anchors.length) return 1.4;
    if (y <= anchors[0][0]) return anchors[0][1];
    for (let i = 1; i < anchors.length; i++) if (y <= anchors[i][0]) {
      const [y0, d0] = anchors[i - 1], [y1, d1] = anchors[i], t = (y - y0) / Math.max(1, y1 - y0);
      return d0 + (d1 - d0) * (t * t * (3 - 2 * t) * .35 + t * .65);
    }
    return anchors.at(-1)[1];
  }
  const pushDepth = () => { const d = depthAt(scrollY); window.World?.setDepth?.(d); window.TSound?.depth?.(d); };
  addEventListener("scroll", pushDepth, { passive: true });
  addEventListener("world:ready", () => { computeAnchors(); pushDepth(); });
  if (G) ScrollTrigger.addEventListener("refresh", () => { computeAnchors(); pushDepth(); });

  /* ============================ loader & intro ============================ */
  const imgs = $$("img").filter(i => !i.complete && i.loading !== "lazy" && i.getBoundingClientRect().top < innerHeight * 1.2);
  let done = 0; const total = imgs.length + 1;
  imgs.forEach(i => { i.addEventListener("load", () => done++, { once: true }); i.addEventListener("error", () => done++, { once: true }); });
  document.fonts?.ready.then(() => done++);
  const t0 = performance.now(), MIN = reduce ? 200 : 1200;
  (function load() {
    const p = Math.min((performance.now() - t0) / MIN, (done + .2) / total, 1);
    if (window.Intro) Intro.setProgress(p); else { $("#loaderBar").style.width = p * 100 + "%"; $("#loaderCount").textContent = Math.round(p * 100); }
    if (p < 1 && performance.now() - t0 < 2800) return requestAnimationFrame(load);
    (window.Intro ? Intro.finish() : Promise.resolve()).then(reveal).then(() => { if (!anchors.length) { computeAnchors(); pushDepth(); } });
  })();
  function reveal() {
    $("#loader").classList.add("is-done"); document.body.classList.remove("is-loading");
    lenis?.start(); placeHl(); placeBlob();
    if (!G) return;
    ScrollTrigger.refresh();
    gsap.timeline({ delay: .2 })
      .from("#nav", { opacity: 0, duration: 1.4, ease: "power2.out", clearProps: "opacity" })
      .from(".hero__ring", { scale: .5, opacity: 0, duration: 1.5, ease: "elastic.out(1,.65)" }, 0)
      .from(".hero__dot", { scale: 0, duration: 1.1, ease: "back.out(2)", stagger: .12 }, .25)
      .from(".hero__title .c", { yPercent: 120, duration: 1.2, ease: "expo.out", stagger: .02 }, .2)
      .from(".hero__sub", { y: 30, opacity: 0, duration: 1, ease: "expo.out" }, .8)
      .from(".hero .btn", { y: 30, opacity: 0, duration: 1, ease: "expo.out" }, .95);
  }
  addEventListener("resize", () => G && ScrollTrigger.refresh());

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
