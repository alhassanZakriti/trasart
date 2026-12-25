/* TRASART — preloader + page transitions.
   Flat, typographic, column-based (in the spirit of dumemearts.com):
   - First visit: black screen with a faint column grid; the mark builds as crisp vectors
     (blue disc → cyan circles slide out and carve the lens cut-outs → porthole opens), the
     wordmark rises, a % counter runs. On load, the mark lifts away and the columns retract in a
     staircase — black first, then a trailing blue layer — revealing the page.
   - Later pages / repeat visits: the screen starts covered and simply opens.
   - Internal links: the columns close (blue then black), then the browser navigates.
   API used by main.js / page.js: Intro.setProgress(0..1), Intro.finish() → Promise. */
(() => {
  "use strict";
  const root = document.getElementById("loader");
  if (!root || typeof gsap === "undefined") return;
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let seen = false; try { seen = sessionStorage.getItem("trasart-intro") === "1"; sessionStorage.setItem("trasart-intro", "1"); } catch (e) {}
  const FULL = !seen && !reduce;
  const N = innerWidth < 700 ? 5 : 10;
  const cols = () => Array.from({ length: N }, () => `<i class="pl__col"></i>`).join("");

  root.className = "loader pl" + (FULL ? " pl--full" : "");
  root.innerHTML = `
    <div class="pl__layer pl__layer--blue">${cols()}</div>
    <div class="pl__layer pl__layer--ink">${cols()}</div>
    <div class="pl__grid" aria-hidden="true">${Array.from({ length: N - 1 }, () => "<i></i>").join("")}</div>
    <div class="pl__center">
      <svg class="pl__mark" viewBox="-60 -38 120 76" aria-hidden="true">
        <defs>
          <mask id="plMB" maskUnits="userSpaceOnUse" x="-60" y="-38" width="120" height="76">
            <rect x="-60" y="-38" width="120" height="76" fill="#fff"/>
            <circle class="pl__cutL" cx="-36" cy="13.5" r="0" fill="#000"/>
            <circle class="pl__cutR" cx="36" cy="13.5" r="0" fill="#000"/>
            <circle class="pl__hole" cx="0" cy="0" r="0" fill="#000"/>
          </mask>
          <mask id="plMC" maskUnits="userSpaceOnUse" x="-60" y="-38" width="120" height="76">
            <rect x="-60" y="-38" width="120" height="76" fill="#fff"/>
            <circle class="pl__cutB" cx="0" cy="0" r="36" fill="#000"/>
          </mask>
        </defs>
        <circle class="pl__blue" cx="0" cy="0" r="0" fill="#004fff" mask="url(#plMB)"/>
        <g mask="url(#plMC)">
          <circle class="pl__cyL" cx="-36" cy="13.5" r="0" fill="#00ccff"/>
          <circle class="pl__cyR" cx="36" cy="13.5" r="0" fill="#00ccff"/>
        </g>
      </svg>
      <div class="pl__word" aria-hidden="true">${[..."TRASART"].map((c, i) => `<span class="pl__m"><span class="pl__l${i === 5 ? " pl__l--r" : ""}">${c}</span></span>`).join("")}</div>
    </div>
    <div class="pl__foot" aria-hidden="true">
      <span class="pl__meta"><b>TRASART</b> — Portfolio ©${new Date().getFullYear()}</span>
      <span class="pl__count"><span id="plCount">0</span>%</span>
    </div>`;
  root.setAttribute("aria-hidden", "true");

  const q = s => root.querySelector(s), qa = s => [...root.querySelectorAll(s)];
  const ink = qa(".pl__layer--ink .pl__col"), blue = qa(".pl__layer--blue .pl__col");
  const countEl = q("#plCount");
  const EASE = "expo.inOut";

  /* ---------------- intro build (first visit) ---------------- */
  const build = gsap.timeline({ paused: true });
  if (FULL) {
    build
      .from(".pl__grid i", { scaleY: 0, transformOrigin: "50% 0%", duration: 1.1, ease: "expo.out", stagger: .04 }, 0)
      .from(".pl__foot > *", { yPercent: 120, opacity: 0, duration: .9, ease: "expo.out", stagger: .08 }, .15)
      .to(".pl__blue", { attr: { r: 36 }, duration: .9, ease: "expo.out" }, .25)
      .to([".pl__cyL", ".pl__cutL"], { attr: { cx: -36, r: 22.5 }, duration: .9, ease: "expo.inOut" }, .55)
      .to([".pl__cyR", ".pl__cutR"], { attr: { cx: 36, r: 22.5 }, duration: .9, ease: "expo.inOut" }, .55)
      .to(".pl__hole", { attr: { r: 9 }, duration: .7, ease: "expo.out" }, 1.25)
      .fromTo(".pl__l", { yPercent: 110 }, { yPercent: 0, duration: .9, ease: "expo.out", stagger: .045 }, 1.05);
  } else {
    gsap.set(".pl__center, .pl__grid, .pl__foot", { autoAlpha: 0 });
  }
  const word = q(".pl__word"), mark = q(".pl__mark");
  function fit() { word.style.fontSize = "100px"; const w = word.scrollWidth || 1; word.style.fontSize = (100 * mark.getBoundingClientRect().width * 219 / 117 / w) + "px"; }
  fit(); document.fonts?.ready.then(fit); addEventListener("resize", fit);
  build.play();
  const minDone = new Promise(r => FULL ? build.eventCallback("onComplete", r) : r());

  /* ---------------- progress ---------------- */
  // the counter shows min(load progress, build progress) so it always counts with the animation
  let loadP = 0;
  const shown = { v: 0 };
  function setProgress(p) { loadP = Math.max(loadP, Math.max(0, Math.min(1, p))); }
  gsap.ticker.add(function tick() {
    if (root.classList.contains("is-gone")) return;
    const target = revealed ? 100 : Math.min(loadP, FULL ? build.progress() : 1) * 100;
    shown.v += (target - shown.v) * .18; if (target - shown.v < .4) shown.v = target;
    countEl.textContent = Math.round(shown.v);
  });

  /* ---------------- reveal ---------------- */
  let revealed = false;
  function reveal() {
    return new Promise(resolve => {
      if (revealed) return resolve(); revealed = true; setTimeout(() => dispatchEvent(new Event("intro:revealed")), 1400); loadP = 1; shown.v = 100; countEl.textContent = 100;
      const tl = gsap.timeline({ onComplete: () => { root.classList.add("is-gone"); window.World?.resume?.(); } });
      if (reduce) { tl.to(root, { autoAlpha: 0, duration: .4 }).add(resolve, 0); return; }
      if (FULL) tl.to(".pl__mark", { yPercent: -30, autoAlpha: 0, duration: .55, ease: "expo.in" }, 0)
                  .to(".pl__l", { yPercent: -110, duration: .5, ease: "expo.in", stagger: .025 }, .02)
                  .to(".pl__foot, .pl__grid", { autoAlpha: 0, duration: .3 }, .1);
      const t0 = FULL ? .32 : .05;
      tl.to(ink, { scaleY: 0, transformOrigin: "50% 0%", duration: 1, ease: EASE, stagger: .05 }, t0)
        .to(blue, { scaleY: 0, transformOrigin: "50% 0%", duration: 1, ease: EASE, stagger: .05 }, t0 + .12)
        .add(() => window.World?.resume?.(), t0)
        .add(resolve, t0 + .45);
    });
  }

  /* ---------------- wait for the 3D ocean before opening ---------------- */
  // The ocean boots only once the intro build has finished (see ocean-app.js) so the build
  // animation never shares the main thread with shader compiling and geometry generation.
  // Opening waits for it (max 8 s) so the reveal animation runs smoothly too.
  function worldReady() {
    const h = document.documentElement;
    if (!document.querySelector('script[src$="ocean-app.js"]') || h.classList.contains("has-world") || h.classList.contains("world--fallback")) return Promise.resolve();
    return new Promise(r => {
      const done = () => requestAnimationFrame(() => requestAnimationFrame(r));
      addEventListener("world:ready", done, { once: true });
      addEventListener("world:failed", done, { once: true });
      setTimeout(r, 8000);
    });
  }

  /* ---------------- sound choice (first visit only) ---------------- */
  // Awwwards-style gate: the visitor picks "with sound" or "without"; the click is also the
  // gesture the browser needs before audio may play. Remembered, so it is asked once.
  function choose() {
    const S = window.TSound;
    if (!FULL || !S?.needsChoice?.()) return Promise.resolve();
    return new Promise(resolve => {
      const box = document.createElement("div");
      box.className = "pl__choice";
      box.innerHTML = `<p class="pl__choice-k">Best experienced with sound — music by Al Hassan</p>
        <div class="pl__choice-row">
          <button type="button" class="pl__btn pl__btn--on"><span class="pl__eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>Enter with sound</button>
          <button type="button" class="pl__btn">Enter without</button>
        </div>`;
      root.querySelector(".pl__center").appendChild(box);
      gsap.to(".pl__count", { autoAlpha: 0, duration: .3 });
      gsap.from(box.children, { yPercent: 60, autoAlpha: 0, duration: .8, ease: "expo.out", stagger: .08 });
      const [yes, no] = box.querySelectorAll("button");
      setTimeout(() => yes.focus({ preventScroll: true }), 300);
      const pick = v => { S.choose(v); gsap.to(box, { autoAlpha: 0, y: -10, duration: .35, onComplete: () => { box.remove(); resolve(); } }); };
      yes.addEventListener("click", () => pick(true), { once: true });
      no.addEventListener("click", () => pick(false), { once: true });
    });
  }

  /* ---------------- page transitions ---------------- */
  function isInternal(a, e) {
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return false;
    if (a.target && a.target !== "_self") return false;
    if (a.hasAttribute("download")) return false;
    const h = a.getAttribute("href") || "";
    if (!h || h.startsWith("#") || h.startsWith("mailto:") || h.startsWith("tel:")) return false;
    const u = new URL(a.href, location.href);
    if (u.origin !== location.origin) return false;
    if (u.pathname === location.pathname && u.search === location.search) return false;
    return /(\.html$|\/$)/.test(u.pathname);
  }
  document.addEventListener("click", e => {
    const a = e.target.closest("a"); if (!isInternal(a, e) || reduce) return;
    e.preventDefault();
    window.TSound?.leave?.();
    root.classList.remove("is-gone");
    gsap.set(".pl__center, .pl__grid, .pl__foot", { autoAlpha: 0 });
    gsap.timeline({ onComplete: () => { location.href = a.href; } })
      .fromTo(blue, { scaleY: 0 }, { scaleY: 1, transformOrigin: "50% 100%", duration: .7, ease: "expo.inOut", stagger: .04 }, 0)
      .fromTo(ink, { scaleY: 0 }, { scaleY: 1, transformOrigin: "50% 100%", duration: .7, ease: "expo.inOut", stagger: .04 }, .1);
  });
  // returning with the back button from the page cache: never leave the screen covered
  addEventListener("pageshow", e => { if (e.persisted) { gsap.set([...ink, ...blue], { scaleY: 0 }); root.classList.add("is-gone"); } });

  // keep the 3D ocean paused while covered
  addEventListener("world:ready", () => { if (!revealed && !reduce) window.World?.pause?.(); });

  window.Intro = {
    setProgress,
    built: minDone,
    finish() {
      if (document.documentElement.classList.contains("vt-in")) {   // arriving through the card morph: no curtain
        revealed = true; root.classList.add("is-gone"); gsap.set([...ink, ...blue], { scaleY: 0 }); window.World?.resume?.();
        setTimeout(() => dispatchEvent(new Event("intro:revealed")), 600); return Promise.resolve();
      }
      setProgress(1); return minDone.then(() => new Promise(r => setTimeout(r, FULL ? 250 : 0))).then(choose).then(worldReady).then(reveal); }
  };
})();
