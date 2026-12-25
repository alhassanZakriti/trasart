/* Writes everything search engines need, from js/content.js. Run after editing content:  node tools/build-seo.mjs
     - work-<slug>.html   one real page per case study (from the project.html template)
     - portfolio / services / about / home: the text that JavaScript would add, already in the HTML
     - one page per service and the French page (text in tools/service-pages.mjs)
     - one page per article (text in tools/articles.mjs)
     - titles, descriptions, canonical links, structured data (JSON-LD), sitemap.xml, robots.txt
   No dependencies. Safe to run again and again. */
import fs from "node:fs"; import path from "node:path"; import vm from "node:vm"; import { fileURLToPath } from "node:url"; import { execFileSync } from "node:child_process";
import { SERVICE_PAGES, FRENCH } from "./service-pages.mjs"; import { ARTICLES } from "./articles.mjs";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), SITE = "https://www.trasart.ink";
const rd = f => fs.readFileSync(path.join(ROOT, f), "utf8"), wr = (f, s) => fs.writeFileSync(path.join(ROOT, f), clean(s));
// addresses have no ".html" (vercel.json serves /blog from blog.html): every link and full address is written without it
const clean = s => s.replace(/(href=\\?")(?:https:\/\/www\.trasart\.ink\/)?index\.html(?=[#?"\\])/g, "$1/").replace(/(href=\\?"(?:https:\/\/www\.trasart\.ink\/)?[a-z0-9-]+)\.html(?=[#?"\\])/g, "$1").replace(/(https:\/\/www\.trasart\.ink\/[a-z0-9-]+)\.html/g, "$1");
const box = { window: {} }; vm.runInNewContext(rd("js/content.js"), box); const C = box.window.TRASART_CONTENT, P = C.PROJECTS;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const abs = u => /^https?:/.test(u) ? u : `${SITE}/${u}`;
const clip = (s, n = 158) => { s = s.replace(/\s+/g, " ").trim(); if (s.length <= n) return s;
  const dot = s.lastIndexOf(". ", n); if (dot > 90) return s.slice(0, dot + 1); return s.slice(0, s.lastIndexOf(" ", n - 1)).replace(/[,;:—–-]$/, "") + "…"; };

/* ---- people and site ---- */
const ME = { "@type": "Person", "@id": `${SITE}/#person`, name: "Al Hassan Zakriti", alternateName: ["Alhassan Zakriti", "TRASART", "ⵃⴰⵙⴰⵏ"],
  url: `${SITE}/`, image: `${SITE}/assets/portrait-2026.png`, jobTitle: "Designer, full-stack developer and motion artist",
  description: "Multidisciplinary creator based in Tangier, Morocco, working across UI/UX and product design, branding, web development, motion graphics and applied mathematics.",
  address: { "@type": "PostalAddress", addressLocality: "Tangier", addressCountry: "MA" }, alumniOf: { "@type": "CollegeOrUniversity", name: "FST Mohammedia" },
  knowsAbout: ["UI/UX design", "Product design", "Branding", "Web development", "React", "Next.js", "Django", "Motion graphics", "Applied mathematics"],
  knowsLanguage: ["en", "ar", "fr"],
  sameAs: ["https://www.linkedin.com/in/alhassan-zakriti/", "https://www.behance.net/Alhassan-Zakriti", "https://github.com/alhassanZakriti", "https://www.instagram.com/trasart.ink/"] };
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

/* ---- picture sizes, so pages don't shift while pictures load (js/sizes.js) ---- */
function sizeOf(f) { const b = fs.readFileSync(path.join(ROOT, f));
  if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  if (b.readUInt16BE(0) === 0xffd8) for (let i = 2; i < b.length;) { const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + b.readUInt16BE(i + 2); }
  throw new Error("unknown picture type: " + f); }
const SIZES = Object.fromEntries([...new Set(cases.flatMap(p => p.gallery || []))].filter(g => !/\.mp4$/i.test(g)).map(g => [g, sizeOf(g)]));
const wh = g => SIZES[g] ? ` width="${SIZES[g][0]}" height="${SIZES[g][1]}"` : "";
wr("js/sizes.js", `/* made by tools/build-seo.mjs: [width, height] of the case study pictures */\nwindow.TRASART_SIZES = ${JSON.stringify(SIZES)};\n`);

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
  if (gal.length) s = fill(s, "csGallery", gal.map((g, i) => `<figure class="ph-frame is-real"><img src="${esc(g)}" alt="${esc(p.title)} — image ${i + 1}"${wh(g)} loading="lazy"></figure>`).join("")); else s = hide(s, "cs-gallery-wrap");
  s = s.replace('id="csNext" href="#"', `id="csNext" href="${wurl(n)}"`); s = fill(s, "csNextTitle", esc(n.title)); s = fill(s, "csNextType", esc(n.type));
  wr(wurl(p), s);
});

/* ---- the other pages ---- */
const page = (f, meta, edit = s => s) => wr(f, edit(head(rd(f), meta)));
page("index.html", { url: "", title: "Al Hassan Zakriti — Designer & Developer in Tangier, Morocco",
  desc: "TRASART is the portfolio of Al Hassan Zakriti, a designer, full-stack developer and motion artist in Tangier, Morocco. UI/UX, branding, websites and animation.", ld: [ME, WEB] },
  s => fill(fill(fill(s, "subFallback", cases.map(p => `<a class="fcard" href="${wurl(p)}"><span class="fcard__meta"><strong>${esc(p.title)}</strong> <span>${esc(p.type)}</span></span></a>`).join("\n")),
    "skillText", esc(C.SKILLS[0].text)), "skillGroups", C.SKILLS.map(k => `<h3>${esc(k.title)}</h3><p>${esc(k.text)}</p>${k.groups.map(([h, it]) => `<h4>${esc(h)}</h4><p>${it.map(esc).join(", ")}</p>`).join("")}`).join("\n")));
page("portfolio.html", { url: "portfolio.html", title: "Portfolio: UI/UX, Branding, Web & Motion — Al Hassan Zakriti",
  desc: `${cases.length} projects by Al Hassan Zakriti (TRASART): UI/UX and web platforms, brand identities, animated music videos, explainers and applied mathematics.`,
  ld: [{ "@type": "CollectionPage", url: `${SITE}/portfolio.html`, name: "Portfolio", isPartOf: { "@id": WEB["@id"] }, about: { "@id": ME["@id"] },
    mainEntity: { "@type": "ItemList", numberOfItems: cases.length, itemListElement: cases.map((p, i) => ({ "@type": "ListItem", position: i + 1, name: p.title, url: `${SITE}/${wurl(p)}` })) } }, crumbs(["Home", ""], ["Portfolio", "portfolio.html"])] },
  s => fill(s, "pgrid", P.map(p => `<a class="pcard has-cs" href="${p.cs ? wurl(p) : "portfolio.html"}"><div class="pcard__media"><img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}" loading="lazy"></div><div class="pcard__meta"><h3>${esc(p.title)}</h3><span>${esc(p.year)}</span><p>${esc(p.type)}</p></div></a>`).join("\n")));
page("services.html", { url: "services.html", title: "Web Design, Branding, Product Design & Motion Services | TRASART",
  desc: "Web design, branding, product design and motion graphics by Al Hassan Zakriti (TRASART): from research and strategy to polished interfaces, clean code and animation.",
  ld: [...C.SERVICES.map(v => ({ "@type": "Service", name: v.title, description: v.lead, serviceType: v.title, url: `${SITE}/${v.url}`, provider: { "@id": ME["@id"] } })), { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }, crumbs(["Home", ""], ["Services", "services.html"])] },
  s => fill(fill(s, "svc", C.SERVICES.map(v => `<article class="svc__item glass"><div><h3><a href="${v.url}">${esc(v.title)}</a></h3><p>${esc(v.lead)}</p><p class="svc__for">${esc(v.for)}</p><a class="svc__more" href="${v.url}">More about ${esc(v.title.toLowerCase())} →</a></div><div class="svc__chips">${v.items.map(x => `<span>${esc(x)}</span>`).join(" ")}</div></article>`).join("\n")),
    "steps", C.PROCESS.map(([t, d]) => `<div class="step"><h4>${esc(t)}</h4><p>${esc(d)}</p></div>`).join("")));
page("about.html", { url: "about.html", title: "About Al Hassan Zakriti — Mathematics, Design, Motion & Code",
  desc: "Al Hassan Zakriti is a multidisciplinary creator based in Tangier, Morocco. A mathematics background, design, motion graphics and code, brought together under the name TRASART.",
  ld: [{ "@type": "ProfilePage", url: `${SITE}/about.html`, mainEntity: ME }, crumbs(["Home", ""], ["About", "about.html"])] },
  s => fill(fill(fill(s, "storyLead", esc(C.ABOUT.lead)), "storyBody", C.ABOUT.body.map(x => `<p>${esc(x)}</p>`).join("")), "roles", C.ABOUT.roles.map(([t, d]) => `<div class="row"><h3 class="row__name">${esc(t)}</h3><p>${esc(d)}</p></div>`).join("")));
page("contact.html", { url: "contact.html", title: "Contact Al Hassan Zakriti — Start a Project | TRASART",
  desc: "Start a project with Al Hassan Zakriti (TRASART), in Tangier, Morocco: web and product design, branding, development, motion graphics or mathematical modelling. Send a message.",
  ld: [{ "@type": "ContactPage", url: `${SITE}/contact.html`, about: { "@id": ME["@id"] } }, { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }, crumbs(["Home", ""], ["Contact", "contact.html"])] });
page("resume.html", { url: "resume.html", title: "Resume — Al Hassan Zakriti, Full-Stack Software Engineer",
  desc: "Resume of Al Hassan Zakriti, full-stack software engineer in Tangier, Morocco: React, Next.js and Django, with an engineering degree in Mathematics and Computer Science.",
  ld: [{ "@type": "ProfilePage", url: `${SITE}/resume.html`, mainEntity: { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url } }, crumbs(["Home", ""], ["Resume", "resume.html"])] });
const day = d => new Date(d + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const postMeta = (p, c = "") => `<p class="post-meta${c}"><span>${esc(p.cat)}</span><b><time datetime="${p.date}">${day(p.date)}</time></b><b>${p.read} min read</b></p>`;
page("blog.html", { url: "blog.html", title: "Blog: Notes on Design, Motion, Maths & Code — Al Hassan Zakriti", desc: "Notes from the deep: articles by Al Hassan Zakriti (TRASART) on design, branding, motion, mathematics and code, starting with the story behind the name.",
  ld: [{ "@type": "Blog", "@id": `${SITE}/blog.html#blog`, url: `${SITE}/blog.html`, name: "Notes from the deep", author: { "@id": ME["@id"] }, blogPost: C.POSTS.map(p => ({ "@type": "BlogPosting", headline: ARTICLES[p.slug].title, url: `${SITE}/${p.url}`, datePublished: p.date })) },
    { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url }, crumbs(["Home", ""], ["Blog", "blog.html"])] },
  s => { const [f, ...rest] = C.POSTS, card = p => `<div class="feat__media"><img src="${p.cover}" alt=""></div><div class="feat__body">${postMeta(p)}<h2><a href="${p.url}">${esc(p.title)}</a></h2><p>${esc(p.excerpt)}</p></div>`;
    return fill(fill(s, "feat", card(f)), "bgrid", rest.map(p => `<article class="feat glass">${card(p)}</article>`).join("")); });

/* ---- one page per service + French ---- */
const alt = [["en", "services.html"], ["fr", FRENCH.url], ["x-default", "services.html"]].map(([l, u]) => `<link rel="alternate" hreflang="${l}" href="${SITE}/${u}" />\n`).join("");
const setAlt = s => s.replace(/<link rel="alternate" hreflang=[^>]*>\n/g, "").replace("<!--/seo-head-->\n", () => "<!--/seo-head-->\n" + alt);
wr("services.html", setAlt(rd("services.html")));
const frame = rd("services.html").replace(/<link rel="alternate" hreflang=[^>]*>\n/g, "").replace(/<meta name="claude:search"[^>]*>\n/, "");
const btn = (href, txt, cls = "btn--sm") => `<a href="${href}" class="btn ${cls} magnetic"><span class="btn__dot"></span><span class="btn__body"><span class="btn__txt">${txt}</span></span><span class="btn__dot"></span></a>`;
const item = (n, h, lead, who, chips) => `<article class="svc__item glass"><span class="svc__n" aria-hidden="true">${n}</span><div><h2>${esc(h)}</h2><p>${esc(lead)}</p><p class="svc__for">${esc(who)}</p></div><div class="svc__chips">${chips.map(x => `<span>${esc(x)}</span>`).join(" ")}</div></article>`;
for (const v of [...SERVICE_PAGES, FRENCH]) {
  const fr = v.lang === "fr", S = C.SERVICES[v.svc], t = fr
    ? { work: "Des projets réels", h: "Projets choisis", flow: "Comment se passe un projet", proc: "Le processus", ask: "Questions fréquentes", faq: "Avant de commencer", cta: "Construisons quelque chose ensemble", ctaP: "Un simple bonjour suffit pour parler de vos objectifs et de vos besoins.", go: "Démarrer un projet", band: "Écrivez-moi" }
    : { work: "Real projects", h: "Selected work", flow: "How a project flows", proc: "The process", ask: "Good to know", faq: "Before we start", cta: "Let’s build something cool together", ctaP: "Let's start with a quick hello to discuss your project goals, needs, and challenges.", go: "Start a project" };
  const picks = v.work.map(k => { const p = cases.find(x => x.slug === k); if (!p) throw new Error("no case study: " + k); return p; });
  const others = fr ? "" : `<p class="svc-others">Other services: ${C.SERVICES.filter(x => x !== S).map(x => `<a href="${x.url}">${esc(x.title)}</a>`).join(" ")}</p>`;
  const main = `<main class="page">
  <section class="phero" id="top">
    <p class="crumb"><a href="index.html">TRASART</a><span>/</span><a href="services.html"${fr ? ' hreflang="en" lang="en"' : ""}>${fr ? "English" : "Services"}</a><span>/</span><span>${esc(v.crumb)}</span></p>
    <h1 class="phero__title split">${esc(v.h1)}</h1>
    <p class="phero__sub">${esc(v.sub)}</p>
    ${btn("contact.html", t.go)}
  </section>
  <section class="wrap">
    <div class="cs-overview glass svc-lead"><p class="story__lead">${esc(v.lead)}</p><div class="story__body">${v.text.map(x => `<p>${esc(x)}</p>`).join("")}</div></div>
    <div class="svc">${fr ? v.services.map((x, i) => item("0" + (i + 1), ...x)).join("\n") : item(S.n, "What it covers", S.lead, S.for, S.items)}</div>
    <p class="kicker">${t.work}</p>
    <h2 class="h55 split">${t.h}</h2>
    <div class="pgrid pgrid--svc">${picks.map(p => `<a class="pcard has-cs" href="${wurl(p)}"><div class="pcard__media"><img src="${esc(p.cover)}" alt="${esc(`${p.title} — ${p.type}`)}" loading="lazy"></div><div class="pcard__meta"><h3>${esc(p.title)}</h3><span>${esc(p.year)}</span><p${fr ? ' lang="en"' : ""}>${esc(p.type)}</p></div></a>`).join("\n")}</div>
    <div class="process">
      <p class="kicker">${t.flow}</p>
      <h2 class="h55 split">${t.proc}</h2>
      <div class="process__track"><div class="process__line"><i></i></div>${(v.process || C.PROCESS).map(([a, b], i) => `<div class="step"><span class="step__dot">${i + 1}</span><h3>${esc(a)}</h3><p>${esc(b)}</p></div>`).join("")}</div>
    </div>
    <div class="faq">
      <p class="kicker">${t.ask}</p>
      <h2 class="h55 split">${t.faq}</h2>
      <div class="cs-cards">${v.faq.map(([q, a]) => `<article class="cs-card glass"><h3>${esc(q)}</h3><p>${esc(a)}</p></article>`).join("")}</div>
      ${others}
    </div>
  </section>
  <section class="cta-band"><div class="cta-band__inner glass"><div><h2 class="split">${t.cta}</h2><p>${t.ctaP}</p></div>${btn("contact.html", t.band || t.go, "btn--hero")}</div></section>
</main>`;
  let s = head(frame, { title: v.title, desc: v.desc, url: v.url, ld: [
    ...(fr ? [{ "@type": "WebPage", "@id": `${SITE}/${v.url}`, url: `${SITE}/${v.url}`, name: v.title, description: v.desc, inLanguage: "fr", about: { "@id": ME["@id"] }, isPartOf: { "@id": WEB["@id"] } }]
      : [{ "@type": "Service", "@id": `${SITE}/${v.url}#service`, name: v.h1, serviceType: S.title, description: v.desc, url: `${SITE}/${v.url}`, provider: { "@id": ME["@id"] } }]),
    { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url, jobTitle: ME.jobTitle, sameAs: ME.sameAs },
    fr ? crumbs(["TRASART", ""], [v.h1, v.url]) : crumbs(["Home", ""], ["Services", "services.html"], [v.h1, v.url])] });
  s = s.replace(/<main class="page">[\s\S]*?<\/main>/, () => main).replace('data-page="services"', 'data-page="service"');
  if (fr) s = s.replace(/<main[\s\S]*<\/main>/, m => m.replace(/ ([?:;!])(?=[\s<])/g, "\u00a0$1"));
  if (fr) s = setAlt(s).replace('<html lang="en">', '<html lang="fr">').replace('<meta property="og:type"', '<meta property="og:locale" content="fr_FR" />\n<meta property="og:type"');
  wr(v.url, s);
}

/* ---- articles ---- */
for (const p of C.POSTS) {
  const a = ARTICLES[p.slug], dir = p.cover.replace(/[^/]+$/, "");
  const main = `<main class="page">
  <section class="phero cs-hero art-hero" id="top">
    <p class="crumb"><a href="index.html">TRASART</a><span>/</span><a href="blog.html">Blog</a></p>
    <figure class="cs-cover ph-frame" id="csCover"><img src="${p.cover}" alt="${esc(p.title)}" fetchpriority="high"></figure>
    <h1 class="phero__title cs-title" id="csTitle">${esc(p.title)}</h1>
    <p class="phero__sub">${esc(p.excerpt)}</p>
    ${postMeta(p, " art-meta")}
  </section>
  <section class="wrap">
    <article class="art glass">
      <p class="art__lead">${esc(a.lead)}</p>
      ${a.body.map(b => typeof b === "string" ? `<p>${b}</p>` : b.h ? `<h2>${esc(b.h)}</h2>` : `<figure><img src="${dir}${b.img}" alt="${esc(b.alt)}" width="${b.w}" height="${b.hh}" loading="lazy"><figcaption>${esc(b.cap)}</figcaption></figure>`).join("\n      ")}
    </article>
  </section>
  <section class="cta-band"><div class="cta-band__inner glass"><div><h2 class="split">Let’s build something cool together</h2><p>Let's start with a quick hello to discuss your project goals, needs, and challenges.</p></div>${btn("contact.html", "Start a project", "btn--hero")}</div></section>
</main>`;
  let s = head(frame, { title: a.title, desc: a.desc, url: p.url, image: [p.cover, a.title], ld: [
    { "@type": "BlogPosting", "@id": `${SITE}/${p.url}#article`, headline: a.title, description: a.desc, keywords: a.keywords, url: `${SITE}/${p.url}`, mainEntityOfPage: `${SITE}/${p.url}`, inLanguage: "en", datePublished: p.date, dateModified: p.updated || p.date,
      image: [p.cover, ...a.body.filter(b => b.img).map(b => dir + b.img)].map(abs), author: { "@id": ME["@id"] }, publisher: { "@id": ME["@id"] } },
    { "@type": "Person", "@id": ME["@id"], name: ME.name, url: ME.url, jobTitle: ME.jobTitle, sameAs: ME.sameAs }, crumbs(["Home", ""], ["Blog", "blog.html"], [p.title, p.url])] });
  s = s.replace(/<main class="page">[\s\S]*?<\/main>/, () => main).replace('data-page="services"', 'data-page="article"').replace(/data-depth="[^"]*"/, 'data-depth="-18,-46"').replace('<script src="js/page.js"></script>\n', '<script src="js/page.js"></script>\n<script src="js/depth.js"></script>\n').replace('<meta property="og:type" content="website" />', '<meta property="og:type" content="article" />');
  wr(p.url + ".html", s);
}

/* ---- sitemap + robots ---- */
const today = new Date().toISOString().slice(0, 10), pages = ["", "portfolio.html", "services.html", ...SERVICE_PAGES.map(v => v.url), FRENCH.url, "about.html", "contact.html", "resume.html", "blog.html", ...C.POSTS.map(p => p.url)];
// the real date each page last changed (Google ignores dates that are always "today")
const git = (...a) => { try { return execFileSync("git", ["-C", ROOT, ...a], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim(); } catch { return ""; } };
const dirty = git("status", "--porcelain"), mod = u => { const f = (u || "index").replace(/\.html$/, "") + ".html"; return dirty.includes(f) ? today : git("log", "-1", "--format=%cs", "--", f) || today; };
const entry = (u, imgs = []) => `  <url><loc>${SITE}/${u}</loc><lastmod>${mod(u)}</lastmod>${imgs.map(i => `<image:image><image:loc>${esc(encodeURI(abs(i)))}</image:loc></image:image>`).join("")}</url>`;
wr("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${[...pages.map(u => entry(u)), ...cases.map(p => entry(wurl(p), [p.cover, ...(p.gallery || []).filter(g => g !== p.cover && !/\.mp4$/i.test(g))]))].join("\n")}\n</urlset>\n`);
wr("robots.txt", `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`${cases.length} case studies, ${pages.length + cases.length} pages in the sitemap, ${C.POSTS.length} article(s)`);
