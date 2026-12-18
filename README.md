<picture>
  <source media="(prefers-color-scheme: dark)" srcset="public/brand/vegam-logo-dark.svg">
  <img src="public/brand/vegam-logo.svg" alt="vegam" height="56">
</picture>

# Vegam landing page

The source for [vegam.fyi](https://vegam.fyi/), a static site built with Vite and Three.js.

## Build

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev      # development server
npm run build    # production site in dist/
npm run preview  # serve dist/
```

## Test

```sh
npx playwright install chromium
npm run build
npm test
```

Set `CHROMIUM_PATH` to use an existing Chromium executable.

## Deploy

[pages.yml](.github/workflows/pages.yml) builds, tests and publishes `dist/` to
GitHub Pages on every push to `main`.

## License

This site is released under the [MIT license](LICENSE). It includes:

- COBOTTA PRO 900 meshes by DENSO WAVE from the
  [COBOTTA PRO 900 visualization package](https://github.com/Kira-Benton/cobotta_pro_900/tree/e8d1093d829865e7b84f6a0db9b7e6ec6fd8b414/cobotta_pro_900_visualization),
  under [Apache 2.0](public/cobotta/LICENSE). See [NOTICE](public/cobotta/NOTICE.txt) for changes.
- [Three.js](public/THREE-LICENSE.txt), under the MIT license.
- Theme colors, theme script and navigation icons from
  [vegam-demos](https://github.com/hashb/vegam-demos), under the
  [MIT license](public/VEGAM-DEMOS-LICENSE.txt).
