# Vegam landing page

A static site built with Vite, Three.js, and a custom WebGL shader.

## Run locally

Use Node.js 22.12 or newer.

```sh
npm ci
npm run dev
```

Run `npm run build` to generate the deployable site in `dist/`. Use
`npm run preview` to serve that build. Asset paths are relative so the same
build can be served at a domain root or inside a project directory.

## Project links

[.env](.env) contains the public source and documentation URLs. Source
links point to [hashb/vegam](https://github.com/hashb/vegam). The documentation
still uses the live development guide. Change `VITE_DOCS` when the docs
move and rebuild. Use URLs without trailing slashes.

The installation tabs use the distribution names from `pyproject.toml`
and `Cargo.toml` in hashb/vegam. Both are published as
[pyvegam](https://pypi.org/project/pyvegam/) and
[vegam](https://crates.io/crates/vegam).
The C++ source and WebAssembly demos have separate links.

## Hero illustration

[src/robot.js](src/robot.js) assembles the seven COBOTTA PRO 900 links and
solves for a downward-facing tool. [src/motions.js](src/motions.js) defines
a scripted path. The palletizing scene uses a 1,200 × 800 × 144 mm
[EPAL 1 pallet](https://www.epal-pallets.org/eu-en/load-carriers/epal-euro-pallet).
The 380 × 280 × 200 mm cartons and 440 mm conveyor height are illustrative
choices. The arm stacks two layers on the near side of the pallet and
returns the cartons to the conveyor. The “Try palletizing” link opens the interactive
Vegam demo, which runs the planner in WebAssembly using a UR5.

The perspective camera follows mouse movement across the viewport. A soft
blur keeps the text readable over the scene. Playback pauses when the
figure is offscreen or the tab is hidden. Reduced motion disables camera
movement and autoplay. The transparent WebP in `public/cobotta/` shows the
opening frame during loading and when WebGL is unavailable.

## Test the production build

```sh
npx playwright install chromium
npm run build
npm test
```

Set `CHROMIUM_PATH` to use an existing Chromium executable.

## Deploy

[.github/workflows/pages.yml](.github/workflows/pages.yml) builds the site,
runs the tests and publishes `dist/` on GitHub Pages on every push to `main`.
Pull requests only build and test. Set **Settings > Pages > Source** to
**GitHub Actions**. The custom domain is set on that same page, so the site
needs no `CNAME` file.

## Credits

- COBOTTA PRO 900 by DENSO WAVE, converted to binary glTF from the
  [COBOTTA PRO 900 visualization package](https://github.com/Kira-Benton/cobotta_pro_900/tree/e8d1093d829865e7b84f6a0db9b7e6ec6fd8b414/cobotta_pro_900_visualization).
  See [changes and attribution](public/cobotta/NOTICE.txt) and [Apache 2.0](public/cobotta/LICENSE).
- [Three.js](public/THREE-LICENSE.txt) is bundled locally.
- [Vegam demos](https://github.com/hashb/vegam-demos) supplies the
  [theme colors](src/theme.css), [theme script](public/theme.js), and navigation
  icons. These are local copies under
  the [MIT license](public/VEGAM-DEMOS-LICENSE.txt). The theme defaults to the
  system preference and remembers manual overrides on this origin.

## Benchmark data

[The comparison](src/benchmark.js) uses the published
[UR5e timings](https://demos.vegam.fyi/benchmarks/ur5e/results/m4-max/scaling.csv).
For each grid size, use the median `compute_ms` for `output=constant` and
`case=all`. Divide each baseline's unrounded time by Vegam's before rounding
the speedup. The measurements cover second-order path timing through position
sampling. They do not measure robot travel time or the cost of jerk constraints.
