# Krishna Prasad Bhavaraju

Personal research portfolio with an interactive energy landscape, selected projects, photography and music. Astro builds a static site for GitHub Pages. Three.js renders the landscape and a classical Hopfield network computes memory recall.

## Run locally

Use Node.js 24 LTS and npm. The server listens on `127.0.0.1`.

```sh
npm ci
npm run dev
npm test
npm run build
npm run preview
```

Run the development and production preview commands in separate terminals. Astro writes the production build to `dist/`.

## Update the portfolio

| Edit | File or folder |
| --- | --- |
| Name, descriptor, navigation, professional links, illustration and video | [Site settings](src/config/site.ts) |
| About introduction | [About Markdown](src/content/about.md) |
| Project titles, descriptions, actions, captions and credits | [Work entries](src/content/work/) |
| Scientific image files | [Public images](public/images/) |
| Colours, fonts, spacing and transitions | [Design tokens](src/styles/theme.css) |
| Terrain geometry and starting camera view | [Terrain settings](src/landscape/terrain.ts) |
| Stored memories and computed energy | [Hopfield model](src/hopfield/model.mjs) |

For a new research figure, put the web image in its project folder and update the JSON entry. Supply dimensions, alt text, a caption and a link to the original. For small labels use a larger image in `detail`. To link to a poster, put the approved PDF in `public/documents/` and add a `file-pdf` link to the project JSON.

### Photography

Create a folder such as `src/content/photography/london/` with web-ready images and a `collection.json` file. Use lowercase, hyphenated image filenames ending in `.jpg`, `.jpeg`, `.webp`, `.png` or `.avif`. Files are discovered in filename order with the specified cover shown first. Put smaller copies for the stack in a \`previews/\` subfolder using the same filenames. Export public copies without EXIF or GPS metadata.

```json
{
  "title": "London",
  "cover": "tower-bridge.webp",
  "photos": {
    "tower-bridge.webp": {
      "alt": "Tower Bridge seen across the Thames",
      "caption": "Tower Bridge"
    }
  }
}
```

### Interactive homepage

The ball follows the local slope of an illustrative heightfield. The memory experiment updates a twelve-unit recurrent network and computes each energy value from the binary state and the trained weights. **States and energy** shows the recall trace. The nested editor accepts custom inputs and shows which unit was updated. Stable states can settle outside the three stored memories.

Direct navigation works without JavaScript. The memory experiment also works with the static terrain fallback when WebGL is unavailable. Tests verify all 4,096 network inputs, downhill terrain paths and local project assets.

[Font Awesome Free icon licence](public/icons/font-awesome-license.txt)

## Deploy to GitHub Pages

In the `bkrishna-prasad.github.io` repository, select **Settings → Pages → Build and deployment → Source → GitHub Actions**. The workflow tests and builds pushes to `main`. To rerun a deployment, select **Actions → Deploy to GitHub Pages → Run workflow** and choose `main`.

Review committed files before publishing. After the workflow succeeds, check the homepage, three section pages and linked assets over HTTPS in a signed-out browser. To restore a previous deployment, revert the deployment commit and push the revert to `main`.
