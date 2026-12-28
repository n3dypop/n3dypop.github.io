# n3dypop

The portfolio site of [n3dypop](https://github.com/n3dypop), at <https://n3dypop.github.io/>. One silver chain runs from the top of the page to the bottom. Thirteen works from GitHub hang from it as charms, in four families with an hour of the day each, and the sunlight on the wall behind them goes from morning to night as the page scrolls. Held to the light, the silver throws what a work puts on a screen onto the wall. At dusk there is a small game that strings beads on a necklace, one note each.

![The name n3dypop in silver letters on a chain, in front of a sunlit wall](public/og.jpg)

- The silver, the stones and their shadows are drawn as the page is shown, with [three.js](https://threejs.org/) and WebGL 2.
- Every sound is synthesized in the browser. The page is silent until sound is turned on or the game is started.
- The game can be played with a mouse, by touch or from the keyboard, against the clock or without one.
- The page follows `prefers-reduced-motion`. Without WebGL or scripts, or when they cannot be loaded, it shows photographs and the same words.
- Japanese and English. No cookies, no analytics, no requests to other hosts.

## Development

Needs Node.js 22.12 or later.

```sh
npm install
npm run dev      # http://localhost:5178
npm run build    # type-checks, then writes dist/
npm run preview  # serves dist/ at http://localhost:5179
```

Every push to `main` is built and published on GitHub Pages ([workflow](.github/workflows/pages.yml)). The page itself uses relative URLs and also works in a subdirectory; only `404.html`, the canonical address and link preview in `index.html`, and the address on saved pictures are tied to the domain root.

## Layout

| Path | What it holds |
| --- | --- |
| `index.html`, `404.html` | The words of the page, and the page for addresses that do not exist |
| `src/works.ts` | The works, written into the page as HTML at build time |
| `src/site/` | The name, the chain with its charms, the light of the day, the dark room |
| `src/game/` | The game: falling beads, the necklace, saving a picture |
| `src/audio/` | Instruments, song and mixer |
| `src/gl/` | Silver, stones, beads, chain, wall and shadows |
| `src/assets/`, `public/og.jpg`, `public/apple-touch-icon.png` | The room the silver reflects, screens of the works, and photographs of the page for browsers without WebGL, for link previews and as an icon |
| `src/fonts/` | Fonts cut down to the characters in use |
| `public/silver/` | Generated charms: gzip-compressed meshes |

## License

MIT. See [LICENSE](LICENSE).

[LINE Seed JP](public/licenses/line-seed-jp-OFL.txt) is under the SIL Open Font License 1.1. three.js is under the MIT License; the build writes its notice to `dist/licenses/packages.txt`.

Product names are trademarks of their owners. The works shown are unofficial and not affiliated with them.
