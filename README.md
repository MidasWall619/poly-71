# FurForm

A furry solid modeller for Mac, Windows and Linux. Drag shapes onto a fluffy rug like TinkerCAD, push and round them like Shapr3D, and type exact commands like AutoCAD. A black cat with green eyes lives in it, and you can swap in a critter of your own.

## Run it

You need [Node.js](https://nodejs.org) 22 or newer.

```
npm install
npm run app          # build and open the desktop app
npm run dev          # work on it in a browser, with live reload
npm test             # geometry checks plus a real mouse-and-keyboard run
```

Make the desktop versions:

```
npm run package:folders   # release/FurForm-2.2.0-win-x64.zip and -linux-x64.zip, each a folder with Books/ inside
npm run dist:mac          # on a Mac: release/FurForm-2.2.0-mac-arm64.dmg
```

Working on the code? Read [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Your tube books

The Books window searches your tube manuals and shows the real scanned page for any tube, from the Tube Lab, from a
tube in a circuit, or from a cited value. On the desktop, put the PDFs in the `Books` folder next to the program
(subfolders are fine). In a browser or on a phone, use **Add books**. The books stay on your computer; the app ships
only their titles and page numbers. See [tools/books/README.md](tools/books/README.md) for how the data was made.

## Circuits and simulation

The Circuit section draws schematics, builds them in 3D and simulates them with FurForm's own engine (ngspice runs
beside it for comparison). Whole KiCad netlists come in with every part and pin. Parts simulate from their data:
tubes from published models, chips and transistors from data-sheet values or their makers' SPICE models, logic that
remembers, relays and switches with any number of contacts. Every value carries its source, and a part with no
sourced data is kept without a model and named in every result, never filled with a guess.

Big boards solve with a sparse solver; time runs can choose their own step sizes under an error limit (tick
**Variable time steps** in the Simulate window). Your design's own files (netlists, wiring, memory images, measured
values) are loaded from the File menu and stay on your computer: none of it belongs in this repository.

## Slow computers

FurForm picks light graphics by itself on machines without graphics hardware or with little memory. Type
`graphics light`, `graphics full` or `graphics auto` in the command bar to choose.

## iPhone and iPad

You need a Mac with Xcode (free in the App Store), and iOS 17 or newer on the device.

```
npm install
npm run ios          # builds FurForm and opens it in Xcode
```

In Xcode:

1. Click **App** at the top of the left sidebar, then the **Signing & Capabilities** tab.
2. Pick your own name under **Team**. Add your Apple account there if it's empty.
3. If it says the bundle identifier is taken, change `app.cub.mobile` to something of your own.
4. Plug in the iPhone, choose it in the bar at the top, and press the play button.
5. The first time, iOS asks you to turn on Developer Mode, and to trust yourself under Settings, General, VPN & Device Management.

With a free Apple account the app stops opening after 7 days until you press play again. After changing FurForm, run `npm run ios:update`, then press play.

On a touch screen: tap a part to pick it, drag a picked part to move it, drag anywhere else to look around, pinch to zoom. Saving opens the share sheet.

## Android phones and tablets

You need Android Studio (free, for Mac, Windows and Linux), and Android 7.0 or newer on the phone or tablet.

```
npm install
npm run android      # builds FurForm and opens it in Android Studio
```

Or unzip the Android Studio project from a release and open its `android` folder in Android Studio.

1. Wait for Android Studio to finish setting up the project (the bar at the bottom). The first time it downloads the parts of the Android SDK it needs.
2. On the phone, turn on Developer options (Settings, About phone, tap **Build number** seven times), then turn on **USB debugging** in them.
3. Plug in the phone, allow the computer when it asks, choose the phone in the bar at the top, and press the play button.

To get a file you can copy to the phone instead, use **Build, Build App Bundle(s) / APK(s), Build APK(s)**. Android Studio shows where it put `app-debug.apk`. Open that on the phone, and allow installing from that app when Android asks.

After changing FurForm, run `npm run android:update`, then press play.

## How it fits together

The full map is in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). In short:

| Folder | What's in it |
| --- | --- |
| `src/shared` | Code with no screen: the document and circuit formats, the simulator, tube physics, part data, number entry, sketch regions |
| `src/kernel` | Geometry, in a background worker: builds exact solids from the document, makes meshes, drawings, STEP, STL and DXF |
| `src/app` | The interface. `store` holds the design and undo, `view` draws it, `tools` handles the pointer, `sketchmode` is flat drawing, `commands` is the command bar |
| `src/app/critters.ts` | Fursonas: the presets, theme colours, the mascot's face, the 3D figure and the con badge |
| `src/app/sona/` | The fursona studio: the look's data (`model.ts`), species (`species.ts`), the drawing (`head.ts`, `body.ts`, `doll.ts`), clothes (`wardrobe.ts`), backdrops (`scenes.ts`) and the studio screen (`studio.ts`) |
| `src/shared/trace.ts` | Picture tracing: edges, the magnetic lasso, one-tap outlines, fitting to lines and arcs, straightening tilted photos |
| `src/kernel/mesh.ts`, `meshround.ts` | The dense-mesh engine: STL and OBJ at full detail, cutting, joining, rounding edges, export |
| `src/shared/embroidery`, `src/app/embroidery.ts`, `firmware` | Embroidery: digitising, machine files, the Game Boy machines and their USB bridge |
| `src/shared/pattern`, `src/app/patternlib.ts` | Sewing patterns: cutting along seams, flattening, layout, SVG/DXF/print, the body form, patterns from measurements, and resizing a pattern file |
| `src/kernel/threads.ts`, `maker.ts` | The maker toolbox. Metric sizes are one table in `threads.ts` |
| `src/kernel/mechparts.ts`, `mechparts2.ts`, `gears.ts`, `worm.ts`, `vslot.ts` | The maker library's parts. Bought-part sizes (washers, NEMA, servos, boards, cells, GT2, LM8UU, T8, MGN12, chains, fans, panel parts, lens mounts) are tables at the top, each with its source |
| `src/app/makerlib.ts`, `makerkits.ts` | The Maker library window, and its simple machine kits as plain data |
| `src/kernel/suit.ts` | Fursuit parts worked out from a measurement: head base, follow-me eyes, teeth, claws, horns, fan mounts, soles |
| `src/app/library.ts`, `findlist.ts` | The fursuit library, the person's own files, and links to makers' pages |
| `public/library` | The kits that ship with the app, with credits in `licences/CREDITS.txt` |
| `tools/library` | How those kits were made from the originals |
| `src/shared/name.ts` | The app's name, and where else it's written |
| `src/app/fur.ts` | The fluff shader. Looks only, never part of the exported shape |
| `electron` | The desktop window, menus and file dialogs |
| `ios` | The Xcode project, managed by Capacitor |
| `src/app/schematic.ts`, `cstore.ts`, `circuit3d.ts` | The Circuit section: schematic, its own store and undo, the 3D build |
| `src/shared/sim.ts`, `src/app/simulate.ts` | FurForm's own circuit simulator and the Simulate window (with ngspice beside it) |
| `src/shared/partdata.ts` | Part data with sources; analyses refuse to guess |
| `src/app/books.ts` | The Books window |
| `src/app/graphics.ts`, `src/kernel/meshcache.ts` | Light graphics for weak machines, and meshes saved between launches |
| `tools/books` | How the tube data and the book index are made from the scanned manuals |
| `tools/icons` | Draws the app icons; `tools/egg-bands.py` makes the egg colours for them and for the wordmark |
| `test` | `npm test`, and `npm run perf` for speed and memory |

Ideas the code leans on:

- **A part is a recipe, not a lump.** A node is a base shape plus a list of steps (round, push, hollow, repeat). Change the base and the steps run again. A step that no longer fits is skipped and flagged, never fatal.
- **Edges and faces are remembered by position and direction** relative to the part's size, so a rounded corner stays rounded when the box grows. See `find` in `src/kernel/build.ts`.
- **One document, replaced rather than edited.** Undo, autosave and "rebuild only what changed" all come free from that.

- **Two engines, one design.** Shapes are exact until something that only exists as triangles (an imported mesh, a real screw thread) joins them; that group is then worked out as a mesh. STEP files and drawings show threads as plain cylinders, as engineers do.
- **Figures are loose overlapping pieces** until they're printed. STL export merges everything into one watertight skin with Manifold (`src/kernel/merge.ts`).

To add a species: one entry in `SPECIES` in `src/app/sona/species.ts`. To add a piece of clothing: one entry in `ITEMS` in `src/app/sona/wardrobe.ts`.

To add a maker library part: a builder in `src/kernel/mechparts2.ts` (its name in `MECH2`), and an entry in `src/kernel/shapes2.ts` with `lib` (its section), `about` and `shelf: false`. To add a kit: an entry in `KITS` in `src/app/makerkits.ts` (with `lib` to show it in a section).

To add a library kit: check its licence lets you share it, list it in `tools/library/fetch.py`, then run `fetch.py`, `pack.mjs` and `covers.mjs` in that order.

To add a basic shape: describe it in `src/kernel/shapes.ts`, build it in `base()` in `src/kernel/build.ts`. The shelf, handles, panel and thumbnails pick it up.

## Not built yet

Scanning a plain, one-colour object without the mat needs something patterned under it, and its dips and flat tops
come out a little full: with nothing to match on them, only their outline is known. Embroidery doesn't write Bernina ART or
Husqvarna HUS files, or talk to older machines over their makers' own serial links; the Game Boy machines' link is
untested on real hardware. Picture-to-stitches suits flat-colour artwork; photos come out simplified. Circuit boards
aren't yet laid out to KiCad's level. The simulator has no model yet for computer chips (their programs aren't
written), converters with their own counting logic, or bucket-brigade delay lines; coils acting on a tube's electrons
are the next stage. Running part of a design alone and the averaged supply are in the engine but not yet in the
Simulate window.

## Licences

The files in `public/library` belong to the people who made them and keep their own licences, which include GPL-3.0, AGPL-3.0, CC BY, CC BY-SA, CC BY-NC and MIT. They're listed with sources in `public/library/licences/CREDITS.txt`. Keep that folder with the app if you share it. The P3 Matrix protogen is for non-commercial use, and the feline head model may not be sold.

FurForm used to be called KittyKAD, and before that Cub. Designs saved under those names still open: `.furform`, `.kitty` and `.cub` files are the same inside, and the desktop app keeps using the old settings folder if it finds one.

FurForm's own code is MIT, except `src/kernel/vslot.ts`, the V-slot profile: it incorporates OpenBuilds, LLC design work shared under CC BY-SA 4.0, by way of Matthew Yates' openbuildsParts models, and keeps that licence. The geometry kernel is Open CASCADE, used through `replicad-opencascadejs`, under LGPL 2.1. It ships as its own replaceable `.wasm` file, and if you give FurForm to other people, include that licence. replicad, three.js and Electron are MIT. Capacitor and three-mesh-bvh are MIT. Manifold is Apache 2.0. The embroidery file layouts and thread charts follow pyembroidery, MIT (`licences/pyembroidery-MIT.txt`); the stroke
lettering is the public-domain Hershey fonts, from hersheytext, MIT (`licences/hersheytext-MIT.txt`). Fredoka and Archivo Black are under the SIL Open Font License.
