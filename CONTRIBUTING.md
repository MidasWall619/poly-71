# Working on FurForm

Start with [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for how the pieces fit. This page is the day-to-day.

## Setting up

You need Node.js 22 or newer, and Google Chrome for the browser tests (set `CHROME` to its path if it isn't at
`/usr/bin/google-chrome`).

```
npm install
npm run dev        # the app in a browser, reloading as you edit
npm run app        # build and open the desktop app
```

## Before you send a change

```
npm run format     # lays the code out (Prettier); never argue about spacing
npm run check      # type-checks everything and confirms the layout
npm test           # every suite: geometry volumes, then the built app driven by a real mouse and keyboard
```

`npm test` takes a while (the photo scanning suites alone are several minutes). While working on one area, run just its
suites, for example `ONLY=embroidery,embroidery-ui npm test` (it builds the app only when a UI suite is named), or run
one on its own after `npx vite build`:

| Suite | Covers |
| --- | --- |
| `test/geometry.ts` (through `npm test`) | every shape against its textbook volume |
| `test/physics.ts` (through `npm test`) | every preset tube design and the default coil against a saved snapshot of all their figures |
| `test/build3d.ts` (through `npm test`) | the Circuit section's 3D build of every part kind on every board against a saved snapshot |
| `test/solids-and-handles.mjs`, `sketch-and-files.mjs`, `tracing.mjs`, `touch.mjs`, `workshop.mjs` | 3D Design |
| `test/furry.mjs`, `library.mjs` | critters and the fursuit library |
| `test/circuits.mjs`, `schematic.mjs` | the Circuit section, and that it never touches the 3D design |
| `test/bench.mjs`, `bench2.mjs`, `simulate.mjs` | the simulator, checked against ngspice |
| `test/partdata.mjs` | part data with sources, and refusing to guess |
| `test/emvision.mjs`, `eraparts.mjs`, `ask.mjs` | spectrum vision, era parts, the question box |
| `test/books.mjs` | the Books window. Set `BOOKS_DIR` and `BOOKS_TEXT` to also test real PDFs |
| `test/perf.mjs` (`npm run perf`) | start-up time and memory with the CPU slowed 4x. Not pass or fail: compare before and after |

Every bug fix comes with a test that fails without it. The two snapshot tests fail on any change in results; after a
deliberate change, rerun that one with `--update` (see the top of the test file) and say why in the commit.

## How the code is written

- **Names say what a thing is.** `docStore`, `circuitStore`, `viewport`, not `S`, `CS`, `V`. Short names are fine for
  a loop index or a value used on the next line; anything that lives longer gets a real name.
- **Every file starts with a comment** saying what it is for. Every exported function, class and constant that isn't
  obvious from its name gets a `/** … */` comment: what it does, and anything surprising (units, who calls it, what
  happens on failure).
- **Comments explain why, not what.** The code says what it does.
- **Units are millimetres, volts, amps, ohms, farads, seconds and watts**, unless a name says otherwise (`…Mm`,
  `…Px`, `…Pf`).
- **`src/shared` has no DOM.** It runs in workers and in Node tests.
- **Heavy work goes in a worker.** If something takes more than about 50 ms, it doesn't run on the main thread.
- **Draw on demand.** Call `viewport.draw()` after a change; never start an animation loop that runs when nothing
  moves.
- **Free what you load.** Big buffers (PDFs, meshes, page text) are dropped when their window closes.

## Restructuring safely

`tools/dev/` holds the scripts used to split the big files and rename things, all driven by the TypeScript compiler
so every reference moves together:

| Script | Does |
| --- | --- |
| `move.ts` + `fiximports.ts` | moves top-level declarations to another file and rewires imports |
| `extract-cases.ts`, `extract-ifchain.ts` | turns each case of a big `switch` or `if … else if` chain into its own function |
| `methods-out.ts` | moves methods out of a class into functions that take the instance |
| `lets-to-state.ts` | gathers a module's variables into one state object so its functions can be split |
| `rename-members.ts`, `rename-by-type.ts`, `rename.ts` | renames members, top-level names, or short locals after their types |
| `same-build.py` | compares two builds: a pure rename must leave the minified app the same |

Run one with `npx esbuild tools/dev/<name>.ts --bundle --platform=node --format=esm --packages=external
--outfile=test/out/<name>.mjs && node test/out/<name>.mjs …`, then `npm run check` and the tests.

## The rules that make FurForm what it is

- **Offline.** Nothing is fetched from the internet while the app runs. Ship it with the app or don't use it.
- **No invented numbers.** Every figure comes from a model, a measurement or a cited source. Part data carries its
  source, and an analysis with a missing value refuses to run rather than assume one.
- **The Circuit section never changes the 3D design.**
- **Plain words on screen.** Say what happened and what to do next. No jargon the user didn't type themselves.

## Speed and memory

FurForm should run well on old and cheap machines. `npm run perf` reports start-up time and memory on a slowed CPU
with no graphics hardware; run it before and after anything that could affect speed.

What keeps it fast:

- Saved meshes (`src/kernel/meshcache.ts`): an unchanged part is never rebuilt, even after a restart.
- `public/kernel/starter-meshes.bin`: the starting design's meshes ship with the app. **Run
  `npm run starter-meshes` after changing anything in `src/kernel` or `src/shared`**, or the first launch gets slow
  again (it stays correct; an out-of-date file is ignored).
- Light graphics (`src/app/graphics.ts`): chosen automatically on weak machines; `graphics light` or `graphics full`
  in the command bar.
- Sections, windows and engines (Circuit, Books, ngspice, the PDF reader) load only when first opened.

## Making releases

```
npm run package:folders   # release/FurForm-<version>-win-x64.zip and -linux-x64.zip, each a folder with Books/
npm run dist:mac          # on a Mac: release/FurForm-<version>-mac-arm64.dmg
npm run ios               # on a Mac with Xcode
```

Bump `version` in `package.json` first. The book data is rebuilt with `npm run books` (see
[tools/books/README.md](tools/books/README.md)).
