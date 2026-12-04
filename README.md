# Krishna Prasad Bhavaraju

[bkrishna-prasad.github.io](https://bkrishna-prasad.github.io/) is a personal portfolio for computational neuroscience, selected research, photography and music. Astro generates the static site. TypeScript, SVG and CSS power the interactive Snowline homepage, river journey and shared galleries.

## Local development

Use Node.js 24 LTS and npm. Run these commands from the repository root.

```sh
npm ci
npm run dev
# In another terminal:
npm test
npm run build
npm run preview
```

Both servers bind to `127.0.0.1`. The production build goes to `dist/`. GitHub Actions tests and builds `main` for GitHub Pages.

## Structure and content

- `src/pages/`, `src/layouts/` and `src/components/` define routes, the shared shell and reusable interface elements.
- `src/snowline/` contains the terrain profile, Hopfield model, rider playback and homepage artwork.
- `src/content/` holds the biography, career milestones, project entries and photography collections.
- `public/` holds directly served assets. `test/` holds automated checks.

| To update | Edit |
| --- | --- |
| Name, tagline, navigation, profile links, artwork or performance | [`src/config/site.ts`](src/config/site.ts) |
| Biography | [`src/content/about.md`](src/content/about.md) |
| Career milestones and logos | [`src/content/journey.json`](src/content/journey.json), [`src/config/journey-logos.ts`](src/config/journey-logos.ts) and `public/images/about/journey/` |
| Research projects, figures and document links | [`src/content/work/`](src/content/work/), `public/images/` and `public/documents/` |
| Colours, type and spacing | [`src/styles/theme.css`](src/styles/theme.css) |

Add a project as a new JSON entry in `src/content/work/`. Set its `order` and use an existing entry for the figure, caption and link fields. Add approved figures and downloadable PDFs to the matching asset directories.

Photography collections are discovered in [`src/content/photography/`](src/content/photography/). Each location folder needs a `collection.json` and web-ready images. Set the cover with the `cover` filename and edit each image's `caption` and `alt` separately under `photos`. Matching images in `previews/` provide smaller stack assets. Export both sizes without GPS, EXIF or XMP metadata.

## Copyright and credits

© 2026 Krishna Prasad Bhavaraju. All rights reserved where applicable. Third-party libraries, publications, datasets, artwork and other credited materials remain subject to their respective licences and rights holders.

Scientific figure and artwork credits accompany the relevant content. The [Virtual Reality Lab](https://virtualrealitylab.netlify.app/) mark is credited under [CC BY-NC-ND 4.0](https://creativecommons.org/licenses/by-nc-nd/4.0/). See also the [Font Awesome Free icon licence](public/icons/font-awesome-license.txt).
