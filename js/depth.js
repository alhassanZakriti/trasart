/* TRASART — depth gauge on the right edge of articles and case studies: how deep you are, how much is left.
   Metres are the ocean's own (window.TDepth, from page.js). Dots are the sections; click one to go there.
   Also works for case studies opened inside the portfolio page: page.js calls DepthGauge.sync() whenever the page changes. */
(() => {
  "use strict";
  const $ = (s, c = document) => c.querySelector(s), $$ = (s, c = document) => [...c.querySelectorAll(s)];
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const el = document.createElement("nav");
  el.className = "dg"; el.setAttribute("aria-label", "Sections and reading depth"); el.dataset.noNet = "";
  el.innerHTML = `<span class="dg__cap dg__cap--top" aria-hidden="true"></span>
    <div class="dg__track"><i class="dg__fill"></i><div class="dg__marks"></div>
      <div class="dg__now" role="progressbar" aria-label="Reading depth" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><b></b><small></small></div></div>
    <span class="dg__cap dg__cap--end" aria-hidden="true"></span>`;
  document.body.appendChild(el);
  const fill = $(".dg__fill", el), now = $(".dg__now", el), big = $("b", now), small = $("small", now), marks = $(".dg__marks", el), end = $(".dg__cap--end", el), first = $(".dg__cap--top", el);
  let max = 0, total = 0, sec = [], sig = "", idle = 0;

  const topOf = n => n.getBoundingClientRect().top + scrollY;
  function content() {   // what is being read, and where it ends
    if ($(".is-flying")) return null;
    const art = $(".art"); if (art) return { stop: topOf(art) + art.offsetHeight, list: $$("h2", art).map(h => [h, h.textContent.trim()]) };
    const next = $("#csNext"); if (!next || !next.offsetParent ) return null;
    const names = { "cs-overview": "Overview", "cs-videos-wrap": "Video", "cs-cards": "Challenge and solution", "cs-process": "Process", "cs-gallery-wrap": "Gallery" };
    return { stop: topOf(next), list: Object.keys(names).map(k => [$("." + k), names[k]]).filter(([n]) => n && n.offsetHeight > 40) };
  }
  function sync(on) {   // sync(false): the page is closing, hide straight away
    const c = on === false ? null : content(); max = c ? c.stop - innerHeight : 0;
    el.classList.toggle("is-on", max > innerHeight * .5);
    if (!(max > 0)) return;
    total = Math.max(1, Math.round(-window.TDepth(max))); end.textContent = `−${total} m`;
    const from = Math.max(0, Math.round(-window.TDepth(0))); first.textContent = from ? `−${from} m` : "0 m";
    sec = c.list.map(([n, name]) => ({ y: clamp(topOf(n) - innerHeight * .24, 0, max), name })).sort((a, b) => a.y - b.y);
    // the last sections can share the same end position: keep their dots apart
    for (let i = sec.length - 1, lim = max; i >= 0; i--) { sec[i].dot = Math.min(sec[i].y, lim); lim = sec[i].dot - max * .055; }
    const s = sec.map(x => x.name + Math.round(x.dot / max * 200)).join();
    if (s !== sig) { sig = s; marks.innerHTML = sec.map((x, i) => `<button type="button" data-i="${i}" style="top:${(x.dot / max * 100).toFixed(2)}%" data-cursor="Dive"><span></span></button>`).join("");
      $$("button", marks).forEach((b, i) => { b.setAttribute("aria-label", sec[i].name); $("span", b).textContent = sec[i].name; }); }
    draw();
  }
  function draw() {
    if (!(max > 0)) return;
    const p = clamp(scrollY / max, 0, 1), at = clamp(Math.round(-window.TDepth(Math.min(scrollY, max))), 0, total), left = total - at;
    fill.style.transform = `scaleY(${p})`; now.style.top = p * 100 + "%";
    big.textContent = at ? `−${at} m` : "Surface"; small.textContent = p >= 1 ? "The end" : left ? `${left} m left` : "Almost there";
    const v = Math.round(p * 100); if (now.getAttribute("aria-valuenow") !== String(v)) { now.setAttribute("aria-valuenow", v); now.setAttribute("aria-valuetext", `${at} metres deep, ${v} percent read`); }
    let cur = -1; sec.forEach((x, i) => { if (scrollY >= x.dot - 4) cur = i; });
    $$("button", marks).forEach((b, i) => { b.classList.toggle("is-past", i <= cur); if (i === cur) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current"); });
    el.classList.toggle("is-done", scrollY > max + innerHeight * .9);   // below the text: the gauge steps aside for the footer
  }
  marks.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; const y = sec[+b.dataset.i].y;
    window.__lenis ? window.__lenis.scrollTo(y, { duration: 1.6 }) : scrollTo({ top: y, behavior: reduce ? "auto" : "smooth" }); });
  addEventListener("scroll", () => { draw(); el.classList.add("is-moving"); clearTimeout(idle); idle = setTimeout(() => el.classList.remove("is-moving"), 1100); }, { passive: true });
  addEventListener("resize", () => sync()); addEventListener("load", () => sync());
  new ResizeObserver(() => sync()).observe($("main.page") || document.body);   // pictures loading in, sections appearing
  window.DepthGauge = { sync }; sync();
})();
