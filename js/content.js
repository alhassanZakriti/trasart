/* =========================================================
   TRASART — all editable site content, shared by every page.
   Edit here; index.html and the five sub-pages read from it.
   ========================================================= */
window.TRASART_CONTENT = (() => {
  // Covers / videos: assets/projects/<slug>.jpg and optional .mp4 — picked up automatically.
  // `cats` drives the filters on the Portfolio page.
  const PROJECTS = [
    { slug: "tabla-onboarding", short: "Tabla Onboarding", title: "Tabla — Restaurant Onboarding", year: "2026", type: "Product design · Onboarding flow", cats: ["UI/UX", "Web"],
      cover: "assets/projects/tabla-onboarding/cover.jpg", gallery: ["assets/projects/tabla-onboarding/01.jpg", "assets/projects/tabla-onboarding/02.jpg", "assets/projects/tabla-onboarding/03.jpg", "assets/projects/tabla-onboarding/04.jpg", "assets/projects/tabla-onboarding/05.jpg", "assets/projects/tabla-onboarding/06.jpg", "assets/projects/tabla-onboarding/07.jpg"],
      desc: "A six-step self-serve onboarding flow that takes a restaurant from sign-up to a working Tabla account: registration, email verification, importing the business profile from Google, contact details, weekly opening hours with lunch and dinner services, and floors and tables, with a progress stepper across the top and a dark green interface throughout.",
      tags: ["Figma", "UX flow", "Product design"], link: "" },
    { slug: "doed", title: "Doed", year: "2026", type: "Branding · UI/UX · Web", cats: ["Branding", "UI/UX", "Web"],
      desc: "Led branding, UI/UX design, and website development for a Dutch client — building their visual identity from the ground up and translating it into a fully functional, user-friendly website.",
      tags: ["Brand identity", "UI/UX", "Web development"], link: "",
      cover: "assets/projects/doed/cover.jpg", gallery: ["assets/projects/doed/01.jpg", "assets/projects/doed/02.jpg"] },
    { slug: "modual", title: "Modual", year: "2026", type: "Website · UI/UX", cats: ["UI/UX", "Web"],
      cover: "assets/projects/modual/cover.jpg", gallery: ["assets/projects/modual/01.jpg", "assets/projects/modual/02.jpg"],
      desc: "The website of Modual, a Dutch IT partner for managed hosting, cloud and 24/7 support: a dark interface with a violet-to-coral gradient accent, glowing icon tiles for its areas of expertise and a Dutch/English language switch.",
      tags: ["UI/UX", "Web development", "Bilingual NL/EN"], link: "https://modual.tech" },
    { slug: "codell", title: "Codell", year: "", type: "Website · UI/UX", cats: ["UI/UX", "Web"],
      cover: "assets/projects/codell/cover.jpg", gallery: ["assets/projects/codell/01.jpg", "assets/projects/codell/02.jpg"],
      desc: "The website of Codell, a quality-management and strategy consultancy for Dutch healthcare providers: a deep navy and gold palette, a confident type-led hero with key figures, and calm card layouts for its approach and services.",
      tags: ["UI/UX", "Web development"], link: "https://codell.nl" },
    { slug: "twenty4traffic", title: "Twenty4Traffic", year: "", type: "Websites · UI/UX", cats: ["UI/UX", "Web"],
      cover: "assets/projects/twenty4traffic/cover.jpg", gallery: ["assets/projects/twenty4traffic/01.jpg", "assets/projects/twenty4traffic/02.jpg"],
      desc: "A hub site and a dedicated sub-site for Twenty4Traffic, a Dutch staffing company with two divisions: the hub splits visitors between cleaning services in teal and traffic controllers in orange, and the traffic-controller site leads with a bold condensed headline over on-site photography.",
      tags: ["UI/UX", "Web development"], link: "https://www.twenty4traffic.nl" },
    { slug: "dar-ddif", hidden: true, title: "Dar ddif", year: "2025", type: "Project", cats: [], desc: "", tags: [], link: "" },
    { slug: "its-my-agency", title: "IT’S MY AGENCY", year: "2025", type: "Creative Portfolio Website", cats: ["UI/UX", "Motion"],
      desc: "A modern, visually engaging website concept designed for a creative digital agency — bold typography, fluid layouts and a seamless experience highlighting services, past work and team culture.",
      tags: ["Figma", "Framer Motion", "React", "GSAP"], link: "https://www.itsmyagency.com",
      cover: "assets/projects/its-my-agency/cover.jpg",
      gallery: ["assets/projects/its-my-agency/01.jpg", "assets/projects/its-my-agency/02.jpg", "assets/projects/its-my-agency/03.jpg"],
      cs: {
        sub: "A modern, visually engaging website concept designed for a creative digital agency.",
        meta: { Duration: "2 months", Role: "UI/UX Designer & Motion Designer", Client: "Concept Project", Type: "Design" },
        overview: "IT'S MY AGENCY represents a bold approach to digital agency branding, emphasizing creativity, innovation, and human connection. The design challenges traditional agency websites by incorporating playful animations, bold typography, and an unconventional layout that reflects the agency's creative spirit.",
        challenge: "Most digital agency websites follow predictable patterns with corporate aesthetics that fail to showcase true creativity. The challenge was to design a website that would immediately communicate the agency's innovative approach while maintaining professional credibility and clear information hierarchy.",
        solution: "I created a visually striking design that breaks conventional rules through asymmetrical layouts, bold color choices, and interactive elements. The design incorporates micro-animations, custom illustrations, and a unique navigation system that guides users through the agency's story and capabilities.",
        outcome: "The design concept received positive feedback from the design community, showcasing on Behance with over 500 appreciations. The bold approach successfully demonstrated how agencies can differentiate themselves through thoughtful design while maintaining usability and conversion goals.",
        process: [
          ["Inspiration & Concept", "Developing the creative direction and visual identity", ["Researched contemporary design trends and agency positioning", "Created mood boards exploring bold, unconventional aesthetics", "Developed the 'IT'S MY AGENCY' concept emphasizing personal ownership", "Established core design principles: Bold, Human, Innovative, Authentic"]],
          ["Brand Identity Design", "Creating a cohesive visual identity system", ["Designed custom typography that reflects the agency's personality", "Developed a vibrant color palette balancing energy with professionalism", "Created brand elements including logos, icons, and graphic patterns", "Established design guidelines for consistent brand application"]],
          ["UX Research & Planning", "Structuring user experience and information architecture", ["Mapped user journeys for potential clients and talent", "Created wireframes focusing on unconventional but intuitive navigation", "Planned content strategy highlighting agency personality and expertise", "Designed conversion paths optimized for lead generation"]],
          ["UI Design & Prototyping", "Crafting the visual interface and interactive elements", ["Designed high-fidelity mockups with attention to visual hierarchy", "Created interactive prototypes demonstrating key animations", "Developed a component library for consistent design implementation", "Designed responsive layouts ensuring great experience across devices"]],
          ["Motion Design & Animation", "Bringing the design to life through thoughtful animation", ["Designed micro-interactions that enhance user engagement", "Created loading animations and page transitions", "Developed hover states and scroll-triggered animations", "Ensured all animations serve a functional purpose beyond aesthetics"]]
        ],
        gallery: 4, videos: [], links: [["Visit itsmyagency.com", "https://www.itsmyagency.com"]] } },
    { slug: "tabla", title: "Tabla.ma", cover: "assets/projects/tabla/cover.jpg", video: "assets/projects/tabla/loop.mp4", gallery: ["assets/projects/tabla/01.jpg", "assets/projects/tabla/02.jpg", "assets/projects/tabla/03.jpg", "assets/projects/tabla/04.jpg", "assets/projects/tabla/05.jpg", "assets/projects/tabla/06.jpg", "assets/projects/tabla/07.jpg", "assets/projects/tabla/08.jpg"], year: "2024", type: "Restaurant Booking & Management Platform", cats: ["Web", "UI/UX"],
      desc: "A comprehensive full-stack web application designed to simplify restaurant reservations and table management — real-time availability, an intuitive interface and an efficient admin dashboard for bookings, reviews and restaurant profiles.",
      tags: ["Next.js", "TypeScript", "Tailwind CSS", "Node.js", "Express.js", "MongoDB", "Stripe API", "React Query", "i18next"], link: "https://manage.tabla.ma",
      cs: {
        sub: "A comprehensive full-stack web application designed to simplify restaurant reservations and table management.",
        meta: { Duration: "4 months", Role: "Full-Stack Developer & UI/UX Designer", Client: "Startup Project", Type: "Dev" },
        overview: "Tabla.ma revolutionizes the restaurant industry by providing a seamless booking experience for customers and powerful management tools for restaurant owners. The platform bridges the gap between diners seeking convenience and restaurants needing efficient reservation management.",
        challenge: "Traditional restaurant booking systems were fragmented, often requiring phone calls or third-party platforms with high commissions. Restaurants needed a unified solution that could handle reservations, table management, customer data, and payment processing while providing an excellent user experience for both staff and customers.",
        solution: "I developed a comprehensive full-stack application featuring real-time table availability, automated booking confirmations, integrated payment processing, and a robust admin dashboard. The solution includes multi-language support, responsive design, and advanced analytics for restaurant optimization.",
        outcome: "The platform successfully reduced booking-related calls by 80%, increased customer satisfaction scores by 35%, and helped partner restaurants optimize their table turnover by 25%. The intuitive interface led to a 90% user retention rate among restaurant staff.",
        process: [
          ["Research & Discovery", "Understanding the restaurant industry pain points and user needs", ["Conducted interviews with 15 restaurant owners and 50+ potential customers", "Analyzed competitor platforms and identified gaps in the market", "Created user personas for both restaurant staff and diners", "Mapped out the complete booking journey and identified friction points"]],
          ["Design & Architecture", "Creating intuitive interfaces and robust system architecture", ["Designed wireframes and prototypes using Figma", "Created a comprehensive design system with consistent components", "Planned the database schema and API architecture", "Designed responsive layouts for desktop, tablet, and mobile devices"]],
          ["Development & Implementation", "Building the full-stack application with modern technologies", ["Implemented the frontend using Next.js and TypeScript for type safety", "Built RESTful APIs with Node.js and Express.js", "Integrated MongoDB for flexible data storage", "Added real-time features using WebSocket connections", "Implemented Stripe for secure payment processing"]],
          ["Testing & Optimization", "Ensuring reliability, performance, and user satisfaction", ["Conducted extensive unit and integration testing", "Performed user acceptance testing with beta restaurants", "Optimized database queries and implemented caching strategies", "Load tested the system to handle peak reservation times"]],
          ["Deployment & Launch", "Successfully launching and monitoring the platform", ["Deployed the application using modern CI/CD practices", "Set up monitoring and analytics to track user behavior", "Created comprehensive documentation for restaurant onboarding", "Provided training sessions for early adopter restaurants"]]
        ],
        gallery: 5, videos: [], links: [["View live project", "https://manage.tabla.ma"]] } },
    { slug: "uranus-study", title: "Uranus Study", year: "", type: "Educational Web Application", cats: ["UI/UX", "Web"],
      desc: "A sleek and minimalist educational platform designed to help students study efficiently through structured lessons, interactive content and progress tracking — clean layout, calm palette, intuitive navigation.",
      tags: ["Figma", "TypeScript", "React.js", "Framer Motion"], link: "https://www.behance.net/gallery/152158131/Uranus-Study-WebApp",
      cover: "assets/projects/uranus-study/cover.jpg",
      cs: {
        sub: "A sleek and minimalist educational platform designed to help students study efficiently.",
        meta: { Duration: "3 months", Role: "UI/UX Designer & Frontend Developer", Client: "Educational Startup", Type: "Design" },
        overview: "Uranus Study reimagines online education by creating a focused, distraction-free learning environment. The platform emphasizes clarity, progress tracking, and adaptive learning paths to help students achieve their educational goals more effectively.",
        challenge: "Traditional learning platforms often overwhelm students with cluttered interfaces and complex navigation. Students needed a clean, intuitive platform that could help them focus on learning while providing clear progress indicators and personalized study paths.",
        solution: "I designed a minimalist interface with careful attention to typography, spacing, and color psychology. The platform features progressive disclosure of information, gamified progress tracking, and adaptive content recommendations based on learning patterns.",
        outcome: "The design successfully reduced cognitive load for learners, resulting in 40% longer study sessions and improved completion rates. The clean interface and intuitive navigation contributed to positive user feedback and increased engagement metrics.",
        process: [
          ["Educational Research", "Understanding learning behaviors and educational psychology", ["Studied cognitive load theory and its application to interface design", "Interviewed students and educators about current platform pain points", "Analyzed successful educational apps and identified best practices", "Researched color psychology and typography for optimal reading experiences"]],
          ["Product Strategy", "Defining the educational approach and feature set", ["Developed user personas based on different learning styles", "Created feature prioritization matrix focusing on core learning needs", "Planned adaptive learning algorithms and progress tracking systems", "Designed gamification elements that motivate without distracting"]],
          ["Design System Creation", "Building a cohesive and scalable design foundation", ["Created typography scale optimized for reading comprehension", "Developed color palette supporting focus and reducing eye strain", "Designed component library with accessibility considerations", "Established spacing and layout principles for content hierarchy"]],
          ["Interface Design", "Crafting user-centered learning experiences", ["Designed dashboard with clear progress visualization", "Created lesson layouts optimizing content consumption", "Developed interactive elements supporting different learning modes", "Designed responsive layouts ensuring consistent experience across devices"]],
          ["User Testing & Iteration", "Validating design decisions through user feedback", ["Conducted usability testing with target student demographics", "A/B tested different layout approaches and interaction patterns", "Gathered feedback on content readability and navigation clarity", "Iterated designs based on learning outcome improvements"]]
        ],
        gallery: 4, videos: [], links: [["Behance post", "https://www.behance.net/gallery/152158131/Uranus-Study-WebApp"]] } },
    { slug: "innunik", title: "INNUNIK", cover: "assets/projects/innunik/cover.jpg", video: "assets/projects/innunik/loop.mp4", gallery: ["assets/projects/innunik/01.jpg", "assets/projects/innunik/02.jpg", "assets/projects/innunik/03.jpg", "assets/projects/innunik/04.jpg", "assets/projects/innunik/05.jpg", "assets/projects/innunik/06.jpg"], year: "", type: "Brand Identity Design", cats: ["Branding", "Motion"],
      desc: "A branding project creating a unique visual identity for a fictional company — logo, color palette, typography, animation, advertising videos and brand guidelines reflecting the company's values and mission.",
      tags: ["Illustrator", "Photoshop", "After Effects", "Premiere Pro"], link: "",
      cs: {
        sub: "A comprehensive branding project creating a unique visual identity for a fictional company.",
        meta: { Duration: "2 months", Role: "Brand Designer & Motion Graphics Artist", Client: "Concept Project", Type: "Design" },
        overview: "INNUNIK represents innovation and uniqueness in the technology sector. The brand identity explores the intersection of human creativity and technological advancement, creating a visual language that appeals to forward-thinking businesses and creative professionals.",
        challenge: "Creating a brand identity that stands out in the crowded technology space while conveying innovation, reliability, and human-centered design. The challenge was to develop a cohesive visual system that could work across digital and print applications while remaining memorable and distinctive.",
        solution: "I developed a dynamic brand identity featuring a modular logo system, vibrant color palette, and flexible design elements. The identity includes animated brand elements, comprehensive guidelines, and applications across various touchpoints demonstrating the brand's versatility.",
        outcome: "The INNUNIK brand identity successfully demonstrates contemporary branding principles and received positive reception in design communities. The comprehensive brand system showcases the ability to create cohesive, scalable brand identities that can evolve with growing businesses.",
        process: [
          ["Brand Strategy & Positioning", "Defining the brand's core values and market position", ["Developed brand personality and core values around innovation and uniqueness", "Created competitive analysis identifying differentiation opportunities", "Defined target audience personas and brand perception goals", "Established brand voice and communication principles"]],
          ["Concept Development", "Exploring visual directions and creative concepts", ["Generated multiple logo concepts exploring different visual metaphors", "Experimented with typography combinations and custom letterforms", "Explored color psychology and palette options", "Created mood boards capturing the brand's emotional territory"]],
          ["Logo Design & Refinement", "Creating the central brand mark and variations", ["Refined the chosen concept through multiple iterations", "Developed logo variations for different use cases and sizes", "Ensured scalability and legibility across all applications", "Created animated logo versions for digital applications"]],
          ["Brand System Development", "Building a comprehensive visual identity system", ["Developed color palette with primary, secondary, and accent colors", "Selected and customized typography for headlines and body text", "Created graphic elements and pattern library", "Designed iconography and illustration style guidelines"]],
          ["Brand Applications", "Demonstrating the brand across various touchpoints", ["Designed business cards, letterheads, and corporate stationery", "Created digital applications including website headers and social media", "Developed packaging concepts and promotional materials", "Produced brand video demonstrating animated elements"]]
        ],
        gallery: 4,
        videos: [["INNUNIK Brand Identity Showcase", "Complete brand identity presentation showcasing the logo, colors, and brand applications"], ["INNUNIK Brand Animation", "Motion graphics and animated brand elements bringing the identity to life"]],
        links: [] } },
    /* ---- from the design folder (assets/projects/<slug>/) ---- */
    { slug: "digital-paintings", title: "Digital Paintings", year: "2025", type: "Digital painting", cats: ["Artwork"],
      cover: "assets/projects/digital-paintings/cover.jpg", gallery: ["assets/projects/digital-paintings/01.jpg", "assets/projects/digital-paintings/02.jpg", "assets/projects/digital-paintings/03.jpg", "assets/projects/digital-paintings/04.jpg", "assets/projects/digital-paintings/05.jpg", "assets/projects/digital-paintings/06.jpg", "assets/projects/digital-paintings/07.jpg", "assets/projects/digital-paintings/08.jpg", "assets/projects/digital-paintings/09.jpg", "assets/projects/digital-paintings/10.jpg", "assets/projects/digital-paintings/11.jpg", "assets/projects/digital-paintings/12.jpg"],
      desc: "Personal digital paintings: lone figures in vast landscapes, eclipses, moonlit mountains and neon interiors, exploring light, solitude and colour. Pieces include Lucent, Two Worlds in One, Life in a Spectrum and Eclipse's Reality.",
      tags: ["Digital painting", "Illustration", "Photoshop"], link: "" },
    { slug: "logofolio", title: "Logofolio 0.1", year: "2022", type: "Logo collection", cats: ["Branding"],
      cover: "assets/projects/logofolio/cover.jpg", gallery: ["assets/projects/logofolio/01.jpg", "assets/projects/logofolio/02.jpg", "assets/projects/logofolio/03.jpg", "assets/projects/logofolio/04.jpg", "assets/projects/logofolio/05.jpg", "assets/projects/logofolio/06.jpg", "assets/projects/logofolio/07.jpg", "assets/projects/logofolio/08.jpg", "assets/projects/logofolio/09.jpg"],
      desc: "A 2022 collection of logo marks presented by the Brandisly team: Kujira Restaurant, Cron, Artchain, VeaGlobal, LANE, Commune Beni Bouayach, Az Trans Belgium, Upper Express and Half Paint, each reduced to a single-colour mark built on simple geometry.",
      tags: ["Logo design", "Illustrator", "Brandisly"], link: "" },
    { slug: "tabla-social", title: "Tabla.ma — Social", year: "2025", type: "Social media campaign", cats: ["Social", "Branding"],
      cover: "assets/projects/tabla-social/cover.jpg", gallery: ["assets/projects/tabla-social/01.jpg", "assets/projects/tabla-social/02.jpg", "assets/projects/tabla-social/03.jpg", "assets/projects/tabla-social/04.jpg", "assets/projects/tabla-social/05.jpg", "assets/projects/tabla-social/06.jpg", "assets/projects/tabla-social/07.jpg"],
      desc: "A French-language Instagram series for Tabla.ma that names restaurant owners' everyday problems (bookings scattered across notebooks, WhatsApp, DMs and the phone, and tables lost to no-shows) and answers each with the product: one booking link, with every reservation confirmed and tracked.",
      tags: ["Social media", "Photoshop", "Copywriting"], link: "" },
    { slug: "phoenix", title: "Phoenix Fulfillment", year: "2022", type: "Explainer video & logo", cats: ["Motion", "Branding"],
      cover: "assets/projects/phoenix/cover.jpg", video: "assets/projects/phoenix/loop.mp4", gallery: ["assets/projects/phoenix/01.jpg", "assets/projects/phoenix/02.jpg", "assets/projects/phoenix/03.jpg", "assets/projects/phoenix/04.jpg", "assets/projects/phoenix/05.jpg"],
      client: "Phoenix Fulfillment", desc: "Client project: an Arabic-language animated explainer for Phoenix Fulfillment, a storage and delivery service, together with its logo: flat illustration in a warm sand-and-brown palette, with kinetic Arabic typography carrying the story.",
      tags: ["After Effects", "Illustrator", "Motion design"], link: "" },
    { slug: "adalou", title: "Adalou Delivery", year: "2023", type: "Explainer video", cats: ["Motion"],
      cover: "assets/projects/adalou/cover.jpg", video: "assets/projects/adalou/loop.mp4", gallery: ["assets/projects/adalou/01.jpg", "assets/projects/adalou/02.jpg", "assets/projects/adalou/03.jpg", "assets/projects/adalou/04.jpg"],
      client: "Adalou Delivery", desc: "Client project: an animated explainer in Arabic for Adalou Delivery, a Moroccan parcel-delivery company: flat character illustration in the brand's red and blush palette, walking through storage, delivery and cash on delivery.",
      tags: ["After Effects", "Illustrator", "Character animation"], link: "" },
    { slug: "music-releases", title: "Music Release Artwork", year: "2024", type: "Cover art · Thumbnails · Canvas", cats: ["Artwork", "Motion"],
      cover: "assets/projects/music-releases/cover.jpg",
      gallery: ["assets/projects/music-releases/01.jpg", "assets/projects/music-releases/02.jpg", "assets/projects/music-releases/03.jpg", "assets/projects/music-releases/loop.mp4", "assets/projects/music-releases/ralla-buya-reel.mp4", "assets/projects/music-releases/04.jpg", "assets/projects/music-releases/05.jpg", "assets/projects/music-releases/azzough-canvas.mp4"],
      desc: "Release visuals for two Amazigh music singles, each delivered as a full set: square cover art, a YouTube thumbnail, a vertical Instagram reel and an animated Spotify Canvas. Ralla Buya (Abeqquy) by Badr Bouskouchi pairs a cut-out portrait in traditional dress with floating polaroids on violet; Azzough by Med Ziani sets a lone silhouette in a dark green forest, with Tifinagh lettering in gold.",
      tags: ["Cover art", "Photoshop", "After Effects", "Spotify Canvas"], link: "" },
    { slug: "logo-animations", title: "Logo Animations", year: "2021", type: "Motion design", cats: ["Motion", "Branding"],
      cover: "assets/projects/logo-animations/cover.jpg", video: "assets/projects/logo-animations/loop.mp4",
      gallery: ["assets/projects/logo-animations/connect.mp4", "assets/projects/logo-animations/01.jpg"],
      desc: "Animated logo reveals: a concept animation of the crest of Commune Beni Bouayach drawn stroke by stroke, and the Connect mark assembled from bouncing shapes.",
      tags: ["After Effects", "Logo animation"], link: "" },
    /* ---- maths (study folder) ---- */
    { slug: "operations-research", title: "Operations Research Algorithms", short: "Operations Research", year: "2024", type: "Applied mathematics · Python", cats: ["Maths"],
      cover: "assets/projects/operations-research/cover.jpg",
      gallery: ["assets/projects/operations-research/01.jpg", "assets/projects/operations-research/02.jpg", "assets/projects/operations-research/03.jpg", "assets/projects/operations-research/04.jpg"],
      desc: "Team project (FST Mohammedia, Mathematical & Computer Engineering) implementing classic operations-research algorithms from scratch in Python with NumPy: Dijkstra and Bellman–Ford shortest paths — including negative edge weights and detection of absorbing circuits — a Ford–Fulkerson maximum-flow routine built on Bellman–Ford, the Hungarian method for assignment, and the north-west-corner and least-cost methods for transport problems. On the project's 4×4 assignment example the Hungarian method finds the minimum total cost of 28. Written up in two LaTeX reports with worked examples, iteration tables and code walkthroughs.",
      tags: ["Python", "NumPy", "Graph theory", "Linear programming", "LaTeX"], link: "" },
    { slug: "stacker-reclaimer", title: "Stacker–Reclaimer Simulation", short: "Stacker–Reclaimer", year: "2025", type: "Simulation · Python", cats: ["Maths"],
      cover: "assets/projects/stacker-reclaimer/cover.jpg",
      gallery: ["assets/projects/stacker-reclaimer/01.jpg", "assets/projects/stacker-reclaimer/02.jpg", "assets/projects/stacker-reclaimer/03.jpg"],
      desc: "A day-by-day simulation of a bulk-material stockyard: a stacker builds piles along a lane while a reclaimer, starting a few days later, recovers them. Each machine moves a fixed distance per day, returns to the lane middle at each edge, and every day's pile is offset laterally so the movement patterns of both machines can be read on one chart. Lane length, daily travel, reclaim delay and pile gap are parameters.",
      tags: ["Python", "Matplotlib", "Simulation", "Modelling"], link: "" },
    { slug: "error-correcting-codes", title: "Error-Correcting Codes", short: "Error-Correcting Codes", year: "2024", type: "Coding theory · Python", cats: ["Maths"],
      cover: "assets/projects/error-correcting-codes/cover.jpg",
      gallery: ["assets/projects/error-correcting-codes/01.jpg", "assets/projects/error-correcting-codes/02.jpg"],
      desc: "Coursework in coding theory implemented in Python: minimum distance and correction capacity of a linear code, linearity tests, encoding with a generator matrix, deriving the generator matrix from a parity-check matrix, the Hamming (7,4) code, syndromes, cosets and standard-array decoding — e.g. the received word 1011101 has syndrome 001 and is corrected to 1001101. A second assignment covers cyclic codes over GF(2) with the galois library: polynomial division, factoring xⁿ + 1 into irreducibles, and generator and control matrices.",
      tags: ["Python", "NumPy", "galois", "Coding theory", "Linear algebra"], link: "" }
  ];

  const DESIGN_GROUPS = [
    ["Motion Graphic", ["Visual direction", "Storyboarding", "Animation principles", "Typography in motion", "Compositing & effects", "Sound & rhythm sync"]],
    ["UI/UX DESIGN", ["Research & user flows", "Information architecture", "Interaction design", "Visual/UI design", "Prototyping", "Usability testing"]],
    ["Branding", ["Brand strategy", "Naming & voice", "Logo design", "Color & typography system", "Visual identity system", "Brand guidelines"]],
    ["Art & Illustration", ["Concept development", "Style exploration", "Composition", "Character/subject design", "Color theory & lighting", "Rendering & finishing"]],
    ["Publication Design", ["Editorial concept", "Grid & layout systems", "Typography", "Image & content integration", "Composition & pacing", "Print/digital production"]]
  ];
  const INTRO = "I propose an end-to-end design process that spans my skills in Digital Product Design for websites and mobile applications, with a high-standard UI/Visual and UX prudence.";
  // Skill tabs — from the CV (Technical skills, Education, Experience) and the previous trasart site.
  const SKILLS = [
    { tab: "Design", title: "Design skill sets",
      text: "Interfaces, identities and visuals designed end to end — from user flows and wireframes to polished UI, brand systems and illustration.",
      groups: [
        ["UI/UX Design", ["User flows", "Wireframing", "Prototyping", "Visual/UI design", "Design systems", "Responsive layouts", "Onboarding flows"]],
        ["Branding", ["Logo design", "Visual identity", "Colour & typography", "Brand guidelines", "Social media design"]],
        ["Graphic & Illustration", ["Graphic design", "Digital painting", "Illustration", "Cover art", "Print & publication"]],
        ["Tools", ["Figma", "Illustrator", "Photoshop", "Adobe Creative Cloud"]]
      ] },
    { tab: "Coding", title: "Coding skill sets",
      text: "Full-stack engineering with React, Next.js and Django — from the core of Tabla, a booking platform used daily by 15 restaurant groups, to marketing sites and dashboards.",
      groups: [
        ["Front end", ["React", "Next.js", "Refine", "Tailwind CSS", "TypeScript", "JavaScript", "HTML", "CSS", "Angular", "Vue.js"]],
        ["Back end", ["Python", "Django", "Express.js", "Node.js", "PHP", "Java", "Spring Boot", "MongoDB"]],
        ["Other languages", ["C", "R", "MATLAB"]],
        ["Engineering practice", ["REST APIs", "Client management systems", "Payments (Stripe)", "Internationalisation (i18next)", "Deployment (Vercel)"]]
      ] },
    { tab: "Maths", title: "Maths skill sets",
      text: "An engineering degree in Mathematics and Computer Science (FST Mohammedia, 2025) — structure, rigour and problem solving behind every product decision.",
      groups: [
        ["Mathematics", ["Linear algebra", "Calculus", "Statistics", "Mathematical modelling", "Data analysis"]],
        ["Problem solving", ["Algorithm design", "Systems thinking", "Critical analysis", "Debugging"]],
        ["Scientific computing", ["Python", "MATLAB", "R", "C"]],
        ["Education", ["Engineering degree — FSTM, 2022–2025", "Bachelor's — FST Al Hoceima, 2019–2022"]]
      ] },
    { tab: "Video", title: "Video skill sets",
      text: "Motion graphics and video for brands and products — explainers, logo animations and campaign assets, including a year with 3POS (Germany) as motion & graphic designer.",
      groups: [
        ["Motion graphics", ["Explainer videos", "Logo animation", "Kinetic typography", "UI animation", "Character animation"]],
        ["Video", ["Editing", "Social & campaign assets", "Music release visuals", "Spotify Canvas"]],
        ["Craft", ["Storyboarding", "Animation principles", "Compositing", "Sound & rhythm sync"]],
        ["Tools", ["After Effects", "Premiere Pro", "Illustrator"]]
      ] }
  ];

  const LOREM = "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.";
  // Testimonials — the clients' and colleagues' own words as relayed by Al Hassan. Photos to be added later (img: "").
  const TESTIMONIALS = [
    { name: "Anas Choukri", role: "- Ex-CEO & partner, Tabla.ma", img: "",
      text: "Al Hassan’s creativity should never be left out. Whenever I have a project, I end up calling him for his creative eye." },
    { name: "Fouad Aarassi", role: "- Co-founder, Modual", img: "",
      text: "Al Hassan is one of the kindest people I have ever met, and working with him is as easy as it gets. His creativity and knowledge leave me no choice but to invite him onto my projects." },
    { name: "Guido", role: "- CEO, DOED", img: "",
      text: "Al Hassan has a creative side I rarely see. I barely know anyone with that mix of creativity, professionalism and skill." },
    { name: "Hanaa Sbai", role: "- Java professor, FSTM", img: "",
      text: "When Al Hassan isn’t in class, you feel the void. He always thinks differently from the others to find a solution to a problem." },
    { name: "Mostafa Hanin", role: "- Final-year project supervisor", img: "",
      text: "The way Al Hassan prepared and presented his final-year project was exceptional." }
  ];

  // Set ONE: a form-service POST URL (Formspree, Basin, your API…) or your email address.
  const CONTACT = { endpoint: "", email: "" };

  /* ---------- Services page (built from the Figma skill sets + the form's service chips) ---------- */
  const SERVICES = [
    { n: "01", title: "Web design", lead: "Websites and web apps designed end to end — from research and flows to a polished, high-standard UI.",
      items: DESIGN_GROUPS[1][1], for: "Brands that need a site that is clear, usable and memorable." },
    { n: "02", title: "Branding", lead: "Visual identities built from the ground up: strategy, naming and voice, logo, colour and type systems, guidelines.",
      items: DESIGN_GROUPS[2][1], for: "New ventures and rebrands that need a coherent identity." },
    { n: "03", title: "Product design", lead: "Digital products for web and mobile, shaped with structure and analytical thinking, then built in clean code.",
      items: ["Information architecture", "Interaction design", "Prototyping", "Design systems", "Front-end development", "Usability testing"], for: "Teams turning a complex problem into a clear product." },
    { n: "04", title: "Motion & video", lead: "Motion graphics that give ideas rhythm and emotion — from storyboard to final composite.",
      items: DESIGN_GROUPS[0][1], for: "Launches, explainers and brand moments that need movement." }
  ];
  // Draft process copy — edit to match how you actually work.
  const PROCESS = [
    ["Dive in", "A first conversation about goals, needs and constraints."],
    ["Map", "Research, structure and flows — order before pixels."],
    ["Shape", "Concepts, visual direction and prototypes you can react to."],
    ["Build", "Design system, final UI, motion and code, crafted together."],
    ["Surface", "Launch, hand-off and the next steps."]
  ];

  /* ---------- About page (from the Figma "About me" copy) ---------- */
  const ABOUT = {
    lead: "I'm a multidisciplinary creator driven by the desire to make ideas both intelligent and intuitive.",
    body: [
      "My background in mathematics gives me a deep appreciation for structure, clarity, and problem-solving, while my work as a designer and motion graphic artist allows me to give ideas form, rhythm, and emotion.",
      "As a developer, I bring these elements to life through functional, elegant code. And as a writer, I aim to capture the thought behind the form — to give meaning as much weight as mechanics.",
      "I don’t see disciplines as boundaries but as tools. Whether I’m building an interface, animating a concept, writing a narrative, or solving a technical challenge, I approach each project with the same intention."
    ],
    roles: [
      ["Mathematics", "Structure, clarity and problem-solving."],
      ["Design", "Giving ideas form."],
      ["Motion", "Giving ideas rhythm and emotion."],
      ["Code", "Bringing them to life, functional and elegant."],
      ["Writing", "Capturing the thought behind the form."]
    ],
    principles: ["Think with precision", "Design with feeling", "Create with purpose"]
  };

  /* ---------- Blog (SAMPLE posts — replace with your own) ---------- */
  // PLACEHOLDER posts — replace with your own articles (slug, cat, date YYYY-MM-DD, read minutes, title, excerpt, body paragraphs).
  const PH = "Placeholder text — your article goes here.";
  const POSTS = [1, 2, 3, 4, 5].map(i => ({
    slug: `article-${i}`, cat: "Category", date: `2026-0${6 - i}-01`, read: 5, placeholder: true,
    title: `Article title ${i}`, excerpt: "Placeholder excerpt — a one- or two-line summary of the article.",
    body: [PH, PH, PH]
  }));

  // normalise media: cover / looping video paths, and a simple case study for projects that have real images but no write-up
  PROJECTS.forEach(p => {
    p.cover = p.cover || `assets/projects/${p.slug}.jpg`;
    p.video = p.video || "";
    p.gallery = p.gallery || [];
    if (!p.cs && p.gallery.length) p.cs = { simple: true, sub: p.type, meta: { Discipline: (p.cats || []).join(" · ") || p.type, Client: p.client || (p.concept ? "Concept" : "") },
      overview: p.desc, process: [], gallery: 0, videos: [], links: p.link ? [["Visit", p.link]] : [] };
  });
  for (let k = PROJECTS.length - 1; k >= 0; k--) if (PROJECTS[k].hidden) PROJECTS.splice(k, 1);   // unfinished work stays out of the site
  PROJECTS.forEach(p => { if (p.cs?.meta) for (const k in p.cs.meta) if (!p.cs.meta[k]) delete p.cs.meta[k]; });
  return { PROJECTS, SKILLS, TESTIMONIALS, CONTACT, SERVICES, PROCESS, ABOUT, POSTS };
})();
