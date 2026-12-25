/* Writes everything search engines need, from js/content.js. Run after editing content:  node tools/build-seo.mjs
     - work-<slug>.html   one real page per case study (from the project.html template)
     - portfolio / services / about / home: the text that JavaScript would add, already in the HTML
     - titles, descriptions, canonical links, structured data (JSON-LD), sitemap.xml, robots.txt
   No dependencies. Safe to run again and again. */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SITE = "https://www.trasart.ink";
const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8"), wr = (f, s) => fs.writeFileSync(path.join(ROOT, f), s);
const box = { window: {} }; vm.runInNewContext(rd("js/content.js"), box); const C = box.window.TRASART_CONTENT, P = C.PROJECTS;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const abs = u => /^https?:/.test(u) ? u : `${SITE}/${u}`;
const clip = (s, n = 158) => { s = s.replace(/\s+/g, " ").trim(); if (s.length <= n) return s;
  const dot = s.lastIndexOf(". ", n); if (dot > 90) return s.slice(0, dot + 1); return s.slice(0, s.lastIndexOf(" ", n - 1)).replace(/[,;:—–-]$/, "") + "…"; };

/* ---- people and site ---- */
const ME = { "@type": "Person", "@id": `${SITE}/#person`, name: "Al Hassan Zakriti", alternateName: ["Alhassan Zakriti", "TRASART", "ⵃⴰⵙⴰⵏ"],
  url: `${SITE}/`, image: `${SITE}/assets/portrait-2026.png`, jobTitle: "Designer, full-stack developer and motion artist",
  description: "Multidisciplinary creator from Morocco working across UI/UX and product design, branding, web development, motion graphics and applied mathematics.",
  address: { "@type": "PostalAddress", addressCountry: "MA" }, alumniOf: { "@type": "CollegeOrUniversity", name: "FST Mohammedia" },
  knowsAbout: ["UI/UX design", "Product design", "Branding", "Web development", "React", "Next.js", "Django", "Motion graphics", "Applied mathematics"],
  knowsLanguage: ["en", "ar", "fr"],
  sameAs: ["https://www.linkedin.com/in/alhassan-zakriti", "https://github.com/alhassanZakriti", "https://www.instagram.com/alhassan_zakriti/"] };
const WEB = { "@type": "WebSite", "@id": `${SITE}/#website`, url: `${SITE}/`, name: "TRASART", alternateName: ["TRASART — Al Hassan Zakriti", "trasart.ink"], inLanguage: "en", publisher: { "@id": ME["@id"] } };
const crumbs = (...l) => ({ "@type": "BreadcrumbList", itemListElement: l.map(([name, u], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}/${u}` })) });

/* ---- html helpers ---- */
const must = (s, re, to, what) => { if (!re.test(s)) throw new Error("not found: " + what); return s.replace(re, () => to); };
function head(s, { title, desc, url, image, ld, robots }) {
  s = must(s, /<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`, "title");
  s = must(s, /<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${esc(desc)}" />`, "description");
  s = must(s, /<link rel="canonical" href="[^"]*" \/>/, `<link rel="canonical" href="${SITE}/${url}" />`, "canonical");
  s = must(s, /(<meta property="og:url" content=")[^"]*(" \/>)/, `<meta property="og:url" content="${SITE}/${url}" />`, "og:url");
  for (const k of ["og:title", "og:description", "twitter:title", "twitter:description"])
    s = s.replace(new RegExp(`(<meta (?:property|name)="${k}" content=")[^"]*"`), (_, a) => `${a}${esc(k.endsWith("title") ? title : desc)}"`);
  if (image) { s = s.replace(/<meta property="og:image:(width|height)"[^>]*>\n?/g, "");
    s = s.replace(/(<meta property="og:image" content=")[^"]*"/, (_, a) => `${a}${abs(image[0])}"`).replace(/(<meta name="twitter:image" content=")[^"]*"/, (_, a) => `${a}${abs(image[0])}"`).replace(/(<meta property="og:image:alt" content=")[^"]*"/, (_, a) => `${a}${esc(image[1])}"`); }
  s = s.replace(/<!--seo-head-->[\s\S]*?<!--\/seo-head-->\n?/, "");
  const block = `<!--seo-head-->\n${robots ? `<meta name="robots" content="${robots}" />\n` : `<meta name="robots" content="index, follow, max-image-preview:large" />\n`}<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin />\n${ld ? `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": ld }).replace(/</g, "\\u003c")}</script>\n` : ""}<!--/seo-head-->\n`;
  return s.replace(/(<link rel="canonical"[^>]*>\n)/, (_, a) => a + block);
}
// put text inside an (empty, or previously filled) element; the page's JavaScript replaces it when it runs
const fill = (s, id, inner) => must(s, new RegExp(`(<(\\w+)[^>]*\\bid="${id}"[^>]*>)(?:<!--seo-->[\\s\\S]*?<!--/seo-->)?</\\2>`), (() => { const m = s.match(new RegExp(`(<(\\w+)[^>]*\\bid="${id}"[^>]*>)(?:<!--seo-->[\\s\\S]*?<!--/seo-->)?</\\2>`)); return m ? `${m[1]}<!--seo-->${inner}<!--/seo--></${m[2]}>` : ""; })(), "#" + id);
const hide = (s, cls) => s.replace(`<div class="${cls}">`, `<div class="${cls}" hidden>`);
const wurl = p => `work-${p.slug}.html`;
const cases = P.filter(p => p.cs);

/* ---- case studies ---- */
const tpl = rd("project.html");
for (const f of fs.readdirSync(ROOT)) if (/^work-.*\.html$/.test(f)) fs.unlinkSync(path.join(ROOT, f));
cases.forEach((p, k) => {
  const cs = p.cs, n = cases[(k + 1) % cases.length]; let s = tpl.replace('<meta name="robots" content="noindex, follow" />\n', '');
  const gal = (p.gallery || []).filter(g => g !== p.cover && !/\.mp4$/i.test(g));
  s = head(s, { title: `${p.title}: ${p.type.split(" · ")[0]} — Al Hassan Zakriti`, desc: clip(p.desc), url: wurl(p), image: [p.cover, `${p.title} — ${p.type}`],
    ld: [{ "@type": "CreativeWork", "@id": `${SITE}/${wurl(p)}#work`, name: p.title, headline: `${p.title} — ${p.type}`, description: p.desc, url: `${SITE}/${wurl(p)}`, inLanguage: "en",
           image: [p.cover, ...gal.slice(0, 5)].map(abs), genre: p.type, keywords: (p.tags || []).join(", "), ...(p.year ? { dateCreated: p.year } : {}), author: { "@id": ME["@id"] }, creator: { "@id": ME["@id"] }, isPartOf: { "@id": WEB["@id"] } },
         crumbs(["Home", ""], ["Portfolio", "portfolio.html"], [p.title, wurl(p)]), { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }] });
  s = s.replace('data-page="project"', `data-page="project" data-slug="${p.slug}"`);
  s = fill(s, "csCrumb", esc(p.title)); s = fill(s, "csTitle", esc(p.title)); s = fill(s, "csType", esc(p.type)); s = fill(s, "csSub", esc(cs.simple ? p.desc : cs.sub));
  s = fill(s, "csCover", `<img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}">`);
  s = fill(s, "csMeta", Object.entries(cs.meta).map(([a, b]) => `<div><small>${esc(a)}</small><strong>${esc(b)}</strong></div>`).join("") + (p.year ? `<div><small>Year</small><strong>${esc(p.year)}</strong></div>` : ""));
  s = fill(s, "csLinks", cs.links.map(([t, u]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(t)}</a>`).join(" "));
  if (cs.simple) s = hide(s, "cs-overview"); else s = fill(s, "csOverview", esc(cs.overview));
  s = fill(s, "csCsCards", [["The challenge", cs.challenge], ["The solution", cs.solution], ["The outcome", cs.outcome]].filter(x => x[1]).map(([h, t]) => `<article class="cs-card glass"><h3>${h}</h3><p>${esc(t)}</p></article>`).join(""));
  s = fill(s, "csTech", (p.tags || []).map(t => `<span>${esc(t)}</span>`).join(" "));
  if (cs.process.length) s = fill(s, "csProcess", cs.process.map(([t, d, pts]) => `<li class="cs-step"><div><h4>${esc(t)}</h4><p class="cs-step__lead">${esc(d)}</p><ul>${pts.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div></li>`).join("")); else s = hide(s, "cs-process");
  if (gal.length) s = fill(s, "csGallery", gal.map((g, i) => `<figure class="ph-frame is-real"><img src="${esc(g)}" alt="${esc(p.title)} — image ${i + 1}" loading="lazy"></figure>`).join("")); else s = hide(s, "cs-gallery-wrap");
  s = s.replace('id="csNext" href="#"', `id="csNext" href="${wurl(n)}"`); s = fill(s, "csNextTitle", esc(n.title)); s = fill(s, "csNextType", esc(n.type));
  wr(wurl(p), s);
});

/* ---- the other pages ---- */
const page = (f, meta, edit = s => s) => wr(f, edit(head(rd(f), meta)));
page("index.html", { url: "", title: "Al Hassan Zakriti — Designer & Developer in Morocco | TRASART",
  desc: "TRASART is the portfolio of Al Hassan Zakriti, a designer, full-stack developer and motion artist in Morocco: UI/UX, branding, websites, animation and maths.", ld: [ME, WEB] },
  s => fill(fill(fill(s, "subFallback", cases.map(p => `<a class="fcard" href="${wurl(p)}"><span class="fcard__meta"><strong>${esc(p.title)}</strong> <span>${esc(p.type)}</span></span></a>`).join("\n")),
    "skillText", esc(C.SKILLS[0].text)), "skillGroups", C.SKILLS.map(k => `<h3>${esc(k.title)}</h3><p>${esc(k.text)}</p>${k.groups.map(([h, it]) => `<h4>${esc(h)}</h4><p>${it.map(esc).join(", ")}</p>`).join("")}`).join("\n")));
page("portfolio.html", { url: "portfolio.html", title: "Portfolio: UI/UX, Branding, Web & Motion — Al Hassan Zakriti",
  desc: `${cases.length} projects by Al Hassan Zakriti (TRASART): UI/UX and web platforms, brand identities, animated music videos, explainers and applied mathematics.`,
  ld: [{ "@type": "CollectionPage", url: `${SITE}/portfolio.html`, name: "Portfolio", isPartOf: { "@id": WEB["@id"] }, about: { "@id": ME["@id"] },
    mainEntity: { "@type": "ItemList", numberOfItems: cases.length, itemListElement: cases.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.title, url: `${SITE}/${wurl(p)}` })) } }, crumbs(["Home", ""], ["Portfolio", "portfolio.html"])] },
  s => fill(s, "pgrid", P.map(p => `<a class="pcard has-cs" href="${p.cs ? wurl(p) : "portfolio.html"}"><div class="pcard__media"><img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}" loading="lazy"></div><div class="pcard__meta"><h3>${esc(p.title)}</h3><span>${esc(p.year)}</span><p>${esc(p.type)}</p></div></a>`).join("\n")));
page("services.html", { url: "services.html", title: "Web Design, Branding, Product Design & Motion Services | TRASART",
  desc: "Web design, branding, product design and motion graphics by Al Hassan Zakriti (TRASART): from research and strategy to polished interfaces, clean code and animation.",
  ld: [...C.SERVICES.map(v => ({ "@type": "Service", name: v.title, description: v.lead, serviceType: v.title, provider: { "@id": ME["@id"] } })), { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }, crumbs(["Home", ""], ["Services", "services.html"])] },
  s => fill(fill(s, "svc", C.SERVICES.map(v => `<article class="svc__item glass"><div><h3>${esc(v.title)}</h3><p>${esc(v.lead)}</p><p class="svc__for">${esc(v.for)}</p></div><div class="svc__chips">${v.items.map(x => `<span>${esc(x)}</span>`).join(" ")}</div></article>`).join("\n")),
    "steps", C.PROCESS.map(([t, d]) => `<div class="step"><h4>${esc(t)}</h4><p>${esc(d)}</p></div>`).join("")));
page("about.html", { url: "about.html", title: "About Al Hassan Zakriti — Mathematics, Design, Motion & Code",
  desc: "Al Hassan Zakriti is a multidisciplinary creator from Morocco. A mathematics background, design, motion graphics and code, brought together under the name TRASART.",
  ld: [{ "@type": "ProfilePage", url: `${SITE}/about.html`, mainEntity: ME }, crumbs(["Home", ""], ["About", "about.html"])] },
  s => fill(fill(fill(s, "storyLead", esc(C.ABOUT.lead)), "storyBody", C.ABOUT.body.map(x => `<p>${esc(x)}</p>`).join("")), "roles", C.ABOUT.roles.map(([t, d]) => `<div class="row"><h3 class="row__name">${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")));
page("contact.html", { url: "contact.html", title: "Contact Al Hassan Zakriti — Start a Project | TRASART",
  desc: "Start a project with Al Hassan Zakriti (TRASART): web and product design, branding, development, motion graphics or mathematical modelling. Send a message.",
  ld: [{ "@type": "ContactPage", url: `${SITE}/contact.html`, about: { "@id": ME["@id"] } }, { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }, crumbs(["Home", ""], ["Contact", "contact.html"])] });
page("resume.html", { url: "resume.html", title: "Resume — Al Hassan Zakriti, Full-Stack Software Engineer",
  desc: "Resume of Al Hassan Zakriti, full-stack software engineer in Morocco: React, Next.js and Django, with an engineering degree in Mathematics and Computer Science.",
  ld: [{ "@type": "ProfilePage", url: `${SITE}/resume.html`, mainEntity: { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url } }, crumbs(["Home", ""], ["Resume", "resume.html"])] });
// placeholder articles stay out of search until real ones are written
const realBlog = C.POSTS.some(p => !p.placeholder);
page("blog.html", { url: "blog.html", title: "Blog — Al Hassan Zakriti | TRASART", desc: "Notes by Al Hassan Zakriti (TRASART) on design, motion, maths and code.", robots: realBlog ? "" : "noindex, follow" });

/* ---- sitemap + robots ---- */
const today = new Date().toISOString().slice(0, 10), pages = ["", "portfolio.html", "services.html", "about.html", "contact.html", "resume.html", ...(realBlog ? ["blog.html"] : [])];
const entry = (u, imgs = []) => `  <url><loc>${SITE}/${u}</loc><lastmod>${today}</lastmod>${imgs.map(i => `<image:image><image:loc>${esc(encodeURI(abs(i)))}</image:loc></image:image>`).join("")}</url>`;
wr("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[...pages.map(u => entry(u)), ...cases.map(p => entry(wurl(p), [p.cover, ...(p.gallery || []).filter(g => g !== p.cover && !/\.mp4$/i.test(g))]))].join("\n")}\n</urlset>\n`);
wr("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`${cases.length} case studies, ${pages.length + cases.length} pages in the sitemap, blog ${realBlog ? "indexed" : "kept out (placeholders)"}`);
