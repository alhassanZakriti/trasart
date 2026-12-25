/* TRASART — sound engine. Music: "MORPHING" by Al Hassan Zakriti.
   Five loops cut from the track on the same bar grid start together on one clock and are
   crossfaded on the beat as the visitor moves between environments:
     surface (above water) → underwater → submarine → deep → floor.
   The depth that drives the 3D ocean also drives a low-pass filter (water muffles sound,
   inside the submarine it opens up) and a reverb send (the deeper, the bigger the space).
   One-shot sounds cut from the same track: splash (breaking the surface), whoosh (menu,
   viewer, page change), click and a very soft hover tick.
   Off by default. First visit: the intro asks; the choice is remembered (localStorage).
   API: TSound.depth(m), TSound.scene(name, on), TSound.sfx(name), TSound.toggle(), TSound.set(bool),
        TSound.needsChoice(), TSound.choose(bool) */
(() => {
  "use strict";
  const KEY = "trasart-sound";
  const MANIFEST = "assets/audio/manifest.json";
  const AC = window.AudioContext || window.webkitAudioContext;
  let pref = null; try { pref = localStorage.getItem(KEY); } catch (e) {}

  /* ---------------- UI: equaliser toggle ---------------- */
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "snd"; btn.dataset.cursor = "Sound";
  btn.setAttribute("aria-pressed", "false");
  btn.setAttribute("aria-label", "Sound off — turn sound on");
  btn.innerHTML = `<span class="snd__bars" aria-hidden="true">${"<i></i>".repeat(5)}</span><span class="snd__txt" aria-hidden="true"><span class="snd__k">Sound</span><span class="snd__v">Off</span></span>`;
  const bars = [...btn.querySelectorAll(".snd__bars i")], valEl = btn.querySelector(".snd__v");
  const mount = () => document.body.appendChild(btn);
  document.body ? mount() : addEventListener("DOMContentLoaded", mount);
  if (!AC) { btn.hidden = true; }

  /* ---------------- engine state ---------------- */
  let ctx = null, man = null, loading = null, started = false, on = false;
  let master, music, filter, wet, dry, analyser, freq, t0 = 0, beat = .42;
  const loops = {}, sfxBuf = {};
  const ENVS = ["surface", "underwater", "submarine", "deep", "floor"];
  let env = "surface", depthM = 1.4, inSub = false, lastDepth = 1.4;

  const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  function impulse(sec = 3.2, decay = 3) {               // generated reverb: a dark, wide room
    const rate = ctx.sampleRate, len = Math.floor(rate * sec), ir = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < len; i++) { lp = lp * .82 + (Math.random() * 2 - 1) * .18; d[i] = lp * Math.pow(1 - i / len, decay); } }
    return ir;
  }

  function graph() {
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 3; comp.attack.value = .01; comp.release.value = .25;
    analyser = ctx.createAnalyser(); analyser.fftSize = 256; analyser.smoothingTimeConstant = .78; freq = new Uint8Array(analyser.frequencyBinCount);
    music = ctx.createGain(); music.gain.value = .9;
    filter = ctx.createBiquadFilter(); filter.type = "lowpass"; filter.frequency.value = 18000; filter.Q.value = .7;
    dry = ctx.createGain(); dry.gain.value = 1;
    wet = ctx.createGain(); wet.gain.value = 0;
    const verb = ctx.createConvolver(); verb.buffer = impulse();
    music.connect(filter); filter.connect(dry); filter.connect(verb); verb.connect(wet);
    dry.connect(master); wet.connect(master);
    master.connect(comp); comp.connect(analyser); analyser.connect(ctx.destination);
  }

  async function load() {
    if (loading) return loading;
    loading = (async () => {
      if (!ctx) graph();
      man = await fetch(MANIFEST, { cache: "force-cache" }).then(r => r.json());
      beat = 60 / man.bpm;
      const dec = url => fetch(url).then(r => r.arrayBuffer()).then(b => new Promise((res, rej) => ctx.decodeAudioData(b, res, rej)));
      await Promise.all([
        ...Object.entries(man.loops).map(async ([k, v]) => { loops[k] = { buf: await dec(v.file) }; }),
        ...Object.entries(man.sfx).map(async ([k, url]) => { try { sfxBuf[k] = await dec(url); } catch (e) {} })
      ]);
    })();
    return loading;
  }

  function startLoops() {
    if (started) return; started = true;
    t0 = ctx.currentTime + .12;
    for (const k of ENVS) {
      const l = loops[k]; if (!l) continue;
      // some decoders (Safari) keep the MP3 encoder delay (~1105 samples) at the head of the buffer
      const pad = l.buf.duration - (man.loopEnd + man.loopStart) > .015 ? 1105 / 44100 : 0;
      const L0 = man.loopStart + pad, L1 = man.loopEnd + pad;
      const src = ctx.createBufferSource(); src.buffer = l.buf; src.loop = true; src.loopStart = L0; src.loopEnd = L1;
      const g = ctx.createGain(); g.gain.value = k === env ? 1 : 0;
      src.connect(g); g.connect(music); src.start(t0, L0);
      l.src = src; l.g = g;
    }
  }

  /* environment crossfade, quantised to the next beat so the groove never stumbles */
  function setEnv(next, fast) {
    if (!next || next === env && !fast) { env = next || env; return; }
    env = next;
    if (!started) return;
    const now = ctx.currentTime;
    const at = fast ? now : t0 + Math.ceil((now - t0) / beat) * beat;
    const dur = fast ? .05 : beat * 2;
    for (const k of ENVS) {
      const g = loops[k]?.g; if (!g) continue;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.setValueAtTime(g.gain.value, at);
      g.gain.linearRampToValueAtTime(k === env ? 1 : 0, at + dur);
    }
  }

  function envFor(d) {
    if (inSub) return "submarine";
    if (d > 0) return "surface";
    if (d > -20) return "underwater";
    if (d > -40) return "deep";
    return "floor";
  }

  /* water physics of sound: above water open, underwater muffled and roomy, sub interior clear */
  function applyDepth(immediate) {
    if (!ctx) return;
    const d = depthM, now = ctx.currentTime, tc = immediate ? .01 : .35;
    let cut, w;
    if (inSub) { cut = 7200; w = .12; }
    else if (d > .2) { cut = 18000; w = .05; }
    else { const k = clamp(-d / 58, 0, 1); cut = lerp(2800, 850, Math.pow(k, .7)); w = lerp(.25, .5, k); }
    filter.frequency.setTargetAtTime(cut, now, tc);
    wet.gain.setTargetAtTime(w, now, tc);
    dry.gain.setTargetAtTime(1 - w * .45, now, tc);
  }

  function depth(m) {
    if (typeof m !== "number" || !isFinite(m)) return;
    const prev = lastDepth; lastDepth = depthM = m;
    if (on && started) {
      if (prev > 0 && m <= 0) sfx("splash", .55);
      else if (prev <= 0 && m > 0) sfx("whoosh", .35);
    }
    setEnv(envFor(m)); applyDepth();
  }
  function scene(name, state) { if (name === "submarine") { inSub = !!state; setEnv(envFor(depthM)); applyDepth(); } }

  let lastHover = 0;
  function sfx(name, vol = .5) {
    if (!on || !ctx || !sfxBuf[name] || ctx.state !== "running") return;
    if (name === "hover") { const n = performance.now(); if (n - lastHover < 90) return; lastHover = n; }
    const s = ctx.createBufferSource(); s.buffer = sfxBuf[name];
    const g = ctx.createGain(); g.gain.value = vol;
    s.connect(g); g.connect(master);
    s.start();
  }

  /* ---------------- on / off ---------------- */
  async function set(v, { remember = true } = {}) {
    on = !!v;
    if (remember) { pref = on ? "on" : "off"; try { localStorage.setItem(KEY, pref); } catch (e) {} }
    btn.setAttribute("aria-pressed", String(on)); btn.classList.toggle("is-on", on);
    btn.setAttribute("aria-label", on ? "Sound on — mute" : "Sound off — turn sound on");
    valEl.textContent = on ? "On" : "Off";
    if (!AC) return;
    if (on) {
      btn.classList.add("is-loading");
      try {
        await load();
        if (ctx.state !== "running") await ctx.resume();
        startLoops(); setEnv(envFor(depthM), true); applyDepth(true);
        const now = ctx.currentTime;
        master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(master.gain.value, now);
        master.gain.linearRampToValueAtTime(.85, now + 1.6);
        meter();
      } catch (e) { console.warn("[sound]", e); }
      btn.classList.remove("is-loading");
    } else if (ctx) {
      const now = ctx.currentTime;
      master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(master.gain.value, now);
      master.gain.linearRampToValueAtTime(0, now + .5);
      setTimeout(() => { if (!on && ctx.state === "running") ctx.suspend(); }, 650);
    }
  }
  const toggle = () => set(!on);
  btn.addEventListener("click", toggle);

  /* equaliser bars follow the real signal */
  let raf = 0;
  function meter() {
    cancelAnimationFrame(raf);
    const step = () => {
      if (!on || !ctx) { bars.forEach(b => b.style.transform = ""); return; }
      analyser.getByteFrequencyData(freq);
      const bands = [2, 5, 10, 20, 38];
      bars.forEach((b, i) => { const v = freq[bands[i]] / 255; b.style.transform = `scaleY(${(.18 + v * .95).toFixed(3)})`; });
      raf = requestAnimationFrame(step);
    };
    step();
  }

  /* pause with the tab */
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend(); else ctx.resume().then(meter);
  });

  /* a remembered "on" needs one user gesture after a page load (browser autoplay rules) */
  function armGesture() {
    const go = e => { if (e.target === btn || btn.contains(e.target)) return; ["pointerdown", "keydown", "touchstart"].forEach(t => removeEventListener(t, go, true)); btn.classList.remove("is-armed"); if (pref === "on") set(true, { remember: false }); };
    ["pointerdown", "keydown", "touchstart"].forEach(t => addEventListener(t, go, true));
  }
  if (AC && pref === "on") {
    // show "on" right away; audio starts at once if the browser already trusts the site,
    // otherwise on the visitor's first click / key press
    btn.classList.add("is-on", "is-armed"); valEl.textContent = "On"; btn.setAttribute("aria-pressed", "true");
    btn.setAttribute("aria-label", "Sound on — mute");
    load().then(() => {
      if (ctx.state === "running") { btn.classList.remove("is-armed"); set(true, { remember: false }); }
      else armGesture();
    }).catch(() => {});
    on = false; // until it actually plays
  }

  /* UI sounds: delegated, quiet, only for real controls */
  document.addEventListener("pointerover", e => {
    const t = e.target.closest?.("a, button, .chip, [data-cursor]");
    if (!t || t === btn || t.contains(e.relatedTarget)) return;
    sfx("hover", .14);
  }, { passive: true });
  document.addEventListener("click", e => {
    const t = e.target.closest?.("a, button, .chip, [role=button]"); if (!t || t === btn) return;
    if (t.matches(".navpill--menu")) sfx("whoosh", .4);
    else if (t.matches("a[href]:not([href^='#']):not([href^='mailto']):not([href^='tel']):not([target='_blank']), .row, .fcard, .pcard")) sfx("whoosh", .3);
    else sfx("click", .32);
  }, true);

  /* page change: let the music sink away instead of cutting */
  function leave() {
    if (!ctx || !on) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now); master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(0, now + .75);
    filter.frequency.setTargetAtTime(400, now, .2);
  }

  window.TSound = {
    depth, scene, sfx, set, toggle, leave,
    get on() { return on; },
    get level() { if (!analyser) return 0; analyser.getByteFrequencyData(freq); return freq.reduce((a, b) => a + b, 0) / freq.length; },
    get env() { return env; },
    needsChoice: () => !!AC && pref === null,
    choose: v => set(v)
  };
})();
