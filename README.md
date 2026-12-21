# Unseal

## Portfolio

[Try the interactive gift demo](https://unseal-b38.pages.dev/) · No account needed

Unseal turns personal messages, photos and links into a sealed digital letter. A sender can write the cards alone or invite friends to contribute notes and review them before sharing the gift.

**How the reveal works**

- **Demo:** the browser downloads all five sample cards with the page. Break the seal, pick a card and watch it flip. The demo saves the choice in local storage when available. **Replay demo** clears just that demo’s progress.
- **Published pick-one gift:** the sealed response contains presentation settings, envelope copy and the card count. Opening returns opaque slots. The first successful pick fixes the result for that link in Postgres. The API returns the selected card, including a temporary photo URL if needed. Subsequent visits show the same card.
- **Published open-all gift:** opening returns every included card. The reader loads photos as needed.

**Stack:** Vite, Sass, vanilla JavaScript, GSAP and canvas-confetti for the player. React and TypeScript for the builder. Cloudflare Pages Functions and Workers, Neon Auth, Postgres with RLS, Neon Data API and private Neon Object Storage.

**20-second builder walkthrough** — Start signed in with a pick-one draft ready.

| Time | Action |
| --- | --- |
| 0–7 s | Add two cards and paste a short message into each. |
| 7–11 s | Choose **Seal & Send**, confirm and copy the recipient link. |
| 11–15 s | Paste the link into a private browser window. |
| 15–20 s | Break the seal, choose a card and hold on the reveal. |

---

## Original Vite + SCSS starter notes

### Project Structure

```text
├── src/
│   ├── font/                  # Local web fonts
│   ├── img/                   # Images and raster assets
│   ├── js/
│   │   └── script.js          # Main JavaScript entry point
│   ├── logo/                  # Brand logos and SVG assets
│   └── sass/
│       ├── base/              # Global variables, mixins, and base styles
│       ├── blocks/            # Component and section styles
│       ├── libs/
│       │   └── modern-normalize.min.css
│       ├── pxtorem.scss       # Custom px-to-rem conversion function
│       └── style.scss         # Main stylesheet
├── .gitignore
├── index.html                 # Main HTML entry point
├── package.json
├── package-lock.json
└── vite.config.js             # Vite & Rollup multi-page configuration
```

## Getting Started

1. Click **Use this template** → **Create a new repository** on GitHub.
2. Clone your new repository and install dependencies:
   ```bash
   git clone [https://github.com/Zeroqe/](https://github.com/Zeroqe/)<your-repo-name>.git
   cd <your-repo-name>
   npm i
   ```
3. Start the local development server:
   ```bash
   npm run dev
   ```

## Available Scripts

| Command           | Description                                                    |
| :---------------- | :------------------------------------------------------------- |
| `npm run dev`     | Starts the Vite dev server with Hot Module Replacement (HMR)   |
| `npm run build`   | Compiles and bundles production assets into the `dist/` folder |
| `npm run preview` | Locally previews the production build from `dist/`             |

## Dependency Maintenance

Check for outdated packages:

```bash
npm outdated
```

Update **Vite** to the latest version:

```bash
npm i -D vite@latest
```

Update **all dependencies** in `package.json` (including major versions):

```bash
npx npm-check-updates -u
npm i
```

## Built-in Helpers

- **`px` to `rem` conversion:** Import the helper at the top of any `.scss` file with `@use "pxtorem" as *;` and pass unitless pixel values (e.g., `font-size: rem(18);`).
- **Multi-page builds:** When adding new HTML pages (e.g., `about.html`), register them inside `build.rollupOptions.input` in `vite.config.js`.
