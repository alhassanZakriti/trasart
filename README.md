# TRASART

An immersive portfolio told as a night dive: a 3D ocean surface in the hero, a submarine holding the projects, and a sea floor with an octopus at the bottom of the page. Built with Three.js, GSAP and Lenis as a static site, so there is no build step.

## Pages
`index.html` (home), `portfolio.html`, `project.html?p=<slug>` (case studies), `services.html`, `blog.html`, `about.html`, `contact.html`.

## Editing content
All text lives in `js/content.js`: projects and case studies, skills, testimonials, services, the process, the about copy and the blog posts. The blog posts are still placeholders.

- **Project images:** put a cover at `assets/projects/<slug>.jpg`; an optional looping clip at `assets/projects/<slug>.mp4`.
- **Contact form:** set `CONTACT.endpoint` (a form-service URL) or `CONTACT.email` in `js/content.js`.
- **Resume:** the header links to `assets/resume.pdf`.

## Running locally
Serve the folder with any static server, for example `python3 -m http.server`, then open http://localhost:8000.
