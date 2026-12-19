/* Boots the shared 3D ocean behind the page and places the actors in it.
   Falls back to the animated 2D photography (water.js) if WebGL / the 3D world can't start. */
const html = document.documentElement;
const lowPower = (navigator.hardwareConcurrency || 8) <= 4 || matchMedia("(max-width: 899px)").matches;

function fallback(why) {
  console.warn("3D ocean unavailable:", why);
  html.classList.add("world--fallback");
  try { window.Water && window.Water.init(document.getElementById("water")); } catch (e) {}
  window.dispatchEvent(new Event("world:failed"));
}

async function boot() {
  let World;
  // let the intro's build animation finish first: booting the ocean blocks the main thread
  try { if (window.Intro?.built) await Promise.race([window.Intro.built, new Promise(r => setTimeout(r, 4000))]); } catch (e) {}
  try {
    const mod = await import("./world.js");
    World = mod.World || mod.default || window.World;
    if (!World) throw new Error("no World export");
    await World.init(document.getElementById("world"), { lowPower });
  } catch (e) { return fallback(e); }
  if (html.classList.contains("world--fallback")) return fallback("webgl");
  window.World = World;
  html.classList.add("has-world");

  const want = (document.body.dataset.actors || "").split(",").map(s => s.trim());
  // the diver swims through the "selected work" depth, on the left third of the view
  if (want.includes("diver")) try {
    const { createDiver } = await import("./diver.js");
    const d = createDiver({ lowPower });
    const o = d.object;
    o.position.set(-3.4, -14.2, -7.2);
    o.rotation.set(0, 0.35, -0.22);
    const base = o.position.clone();
    World.applyCaustics && o.traverse(n => n.isMesh && n.material && !n.material.isShaderMaterial && World.applyCaustics(n.material));
    World.add(o, (dt, t) => {
      const dep = World.depth; o.visible = dep < -4 && dep > -30;   // only near its depth
      if (!o.visible) return;
      d.update(dt, t);
      o.position.x = base.x + Math.sin(t * 0.07) * 0.9;           // slow drift across
      o.position.y = base.y + Math.sin(t * 0.21) * 0.18;
      o.rotation.z = -0.22 + Math.sin(t * 0.13) * 0.05;
    });
    html.classList.add("has-diver");
  } catch (e) { console.warn("diver unavailable", e); }

  // the sea floor with the octopus and the vintage treasures, behind the footer
  if (want.includes("seabed")) try {
    const { createSeabed } = await import("./seabed.js");
    const s = createSeabed({ lowPower });
    s.object.position.set(0, -63, -8.5);
    World.add(s.object, (dt, t) => {
      s.object.visible = World.depth < -36;                          // only near the floor
      if (s.object.visible) s.update(dt, t);
    });
    World.setPlaceholderFloor && World.setPlaceholderFloor(false);
  } catch (e) { console.warn("seabed unavailable", e); }

  // compile every shader now, while the screen is still covered, instead of on the first visible frame
  try { World.renderer && World.renderer.compile(World.scene, World.camera); } catch (e) {}
  window.dispatchEvent(new Event("world:ready"));
}
boot();
