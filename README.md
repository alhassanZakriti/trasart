# TRASART

An immersive portfolio told as a night dive: a 3D ocean surface in the hero, a submarine holding the projects, and a sea floor with an octopus at the bottom of the page. Built with Three.js, GSAP and Lenis as a static site, so there is no build step.

## Pages
`index.html` (home), `portfolio.html`, `work-<slug>.html` (case studies, generated from `project.html`), `services.html`, `blog.html`, `about.html`, `contact.html`.

## Editing content
All text lives in `js/content.js`: projects and case studies, skills, testimonials, services, the process, the about copy and the blog posts. The blog posts are still placeholders.

- **Project images:** put a cover at `assets/projects/<slug>.jpg`; an optional looping clip at `assets/projects/<slug>.mp4`.
- **Contact form:** set `CONTACT.endpoint` (a form-service URL) or `CONTACT.email` in `js/content.js`.
- **Resume:** the header links to `assets/resume.pdf`.

## After editing content: search engines
Run `node tools/build-seo.mjs`. It rebuilds the case-study pages, the text inside the HTML, titles, descriptions, structured data, `sitemap.xml` and `robots.txt` from `js/content.js`.

## Running locally
Run `node tools/serve.mjs`, then open http://localhost:8126. It uses the same addresses as Vercel: pages have no `.html` (`/blog` is served from `blog.html`, old `.html` links redirect).
