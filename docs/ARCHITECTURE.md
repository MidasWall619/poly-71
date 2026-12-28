# How FurForm fits together

This is the map for a developer opening the code for the first time. Read it before changing anything big. For
setting up and the day-to-day rules, see [CONTRIBUTING.md](../CONTRIBUTING.md).

## The shape of the app

FurForm is one web app (TypeScript, built by Vite) that runs in three wrappers:

| Wrapper | Where | Notes |
| --- | --- | --- |
| Desktop | `electron/` | A window, native menus and file dialogs. Loads the built app from `dist/` over the `cub://` scheme. |
| iPhone and iPad | `ios/` | Capacitor. `npm run ios` builds and opens Xcode. |
| Browser | `dist/` | The same files, hosted anywhere. |

Only `src/app/platform.ts` knows which wrapper it's in. Everything else asks it to save, open or store files.

The app has two sections that share nothing but the window:

- **3D Design**: solid modelling. Its state is `docStore` (`src/app/store.ts`).
- **Circuit**: schematic, 3D build of the circuit, simulation and the tube tools. Its state is `circuitStore`
  (`src/app/cstore.ts`), with its own undo, its own 3D engine (`src/app/cview.ts`) and its own saving. **Nothing in
  the Circuit section may change the 3D design**, and the tests check this.

## Threads

Heavy work never runs on the main thread, so the interface never freezes.

```
 main thread (src/app)                         workers
 ┌──────────────────────────┐   postMessage    ┌──────────────────────────────────────────┐
 │ docStore ─────────────────┼────────────────▶│ geometry kernel  src/kernel/worker.ts    │
 │                          │◀────────────────┼  OpenCascade (exact solids), Manifold    │
 │ viewport (three.js)      │   meshes          │  (meshes), saved-mesh cache              │
 │                          │                  └──────────────────────────────────────────┘
 │ circuitStore             │                  ┌──────────────────────────────────────────┐
 │ simclient ───────────────┼────────────────▶│ simulator  src/app/simworker.ts          │
 │                          │                  │  runs src/shared/sim.ts                  │
 │                          │────────────────▶│ ngspice  src/app/ngworker.ts (on demand) │
 │ liveaudio ───────────────┼────────────────▶│ audio worklet  src/app/simworklet.ts     │
 └──────────────────────────┘                  └──────────────────────────────────────────┘
```

Code in `src/shared` has no browser or DOM dependencies, so the workers, the main thread and the Node test scripts
can all use it.

## 3D Design

**The document** (`src/shared/types.ts`) is plain JSON: a list of nodes. A node is a base shape plus a list of steps
(round, push, hollow, repeat), so a part is a recipe, not a lump. Change the base and the steps run again; a step
that no longer fits is skipped and flagged, never fatal.

**One document, replaced rather than edited.** `docStore.set(newDoc)` swaps the whole thing. Undo, autosave and
"rebuild only what changed" all fall out of that: the store compares node objects by identity and sends only changed
ones to the kernel (`Store.sync`).

**The kernel** (`src/kernel`) turns nodes into exact solids with OpenCascade (through replicad) and then into
meshes. Imported STL, OBJ and 3MF files stay as dense meshes (`mesh.ts`, using Manifold). Exports (STEP, STL, OBJ,
3MF, DXF, drawings) are made here too.

**Edges and faces are remembered by position and direction** relative to the part's size, so a rounded corner stays
rounded when the box grows. See `find` in `src/kernel/build.ts`.

**Caching**, fastest first:

1. The main thread keeps the latest mesh per node (`docStore.built`).
2. The kernel keeps exact solids and meshes by geometry key (`build.ts`, in memory, up to 400).
3. The kernel saves finished meshes in IndexedDB between launches (`src/kernel/meshcache.ts`). The key includes
   `KERNEL_BUILD`, a hash of `src/kernel`, `src/shared` and the lockfile made by `vite.config.ts`, so a code change
   can never show a stale mesh.
4. `public/kernel/starter-meshes.bin` ships the meshes of the design a new user starts with, so even the first launch
   doesn't build the mascot (14 s on an ordinary laptop). Remake it with `npm run starter-meshes` after changing the
   kernel; an out-of-date pack is ignored, which costs speed only.

**The pointer tools** are `src/app/tools.ts` (picking, dragging, measuring) with `src/app/tools/` for exact-value
changes, the size overlay, the ruler, the value box and the shelf. **The panels** are `src/app/ui.ts` with
`src/app/ui/` for the top bar, shelf, details panel, bottom bar and command bar.

**Sketches** are drawn in `src/app/sketchmode.ts`. A sketch keeps its lines, arcs and circles as plain entities
(`params.entities`) and its rules as `params.constraints`: shape rules (level, upright, parallel, square, tangent,
same centre, joined, on a curve, middle, mirror, pin) and sizes (length, distance, radius or diameter, angle).
`src/app/sketch/constraints.ts` is the vocabulary (names, badges, what can go on what, renumbering after a delete).
`src/app/sketch/solver.ts` keeps the rules: every point is two numbers and every circle radius one, touching points
share their numbers, each rule becomes one or two equations, and a weighted least-change Newton solve makes them all
zero. The rank of the equations' slopes gives the freedom left (`freedom`), which colours free lines blue and says
"Fully set". A shape rule that clashes or repeats is refused; a size in that position becomes a reference size, shown
in brackets. The kernel never sees the rules: it builds from the solved entities.

`src/app/sketch/edit.ts` changes the geometry itself (trim, extend, fillet, offset, mirror) and makes the shapes
that come with their own rules (polygon, slot, rectangle from its centre, tangent arc). Construction pieces carry
`con: true` and are skipped by `regionsOf`. Named sizes live in `doc.params`; `src/shared/expr.ts` looks them up in
every number box, and a sketch size typed with a name keeps it in `x` so `src/app/named.ts` can bring it up to date
when the name changes.

**The history** (`src/shared/history.ts`). Every part, group and change carries `seq`, its place in the history,
given out by `numberFeatures` when a change is committed. Rolling back keeps the full node list in `doc.rolled.full`
and sets `doc.nodes` to the design at the marker (`cutAt`: later parts left out, later changes dropped, later groups
taken apart), so the rest of the app needs no changes to work on the rolled-back design. New work goes in at the
marker with a fractional `seq`. `rollForward` merges the edits back by node id and replays the later features. A
feature switched off has `off: true`; the kernel skips it. `src/app/timeline.ts` is the strip across the top.

**Splines and ellipses** (`src/shared/curves.ts`). A spline runs through its fit points as a centripetal
Catmull-Rom curve; each stretch is exactly one cubic Bézier, so the engine builds it exactly
(`makeBezierCurve`). An ellipse is a centre, two radii and a turn. Both can be trimmed (drawn from parameter s to e).
In `regionsOf` they are a third kind of piece (`k: 'f'`), split where other curves cross them (found numerically and
refined to 1e-12), and turned back into exact Bézier and elliptical-arc pieces for the outline. In the solver a
spline's fit points are points, and an ellipse adds its two radii and turn as numbers; a trimmed one also has its two
ends, held on the curve by equations.

**Assemblies** (`src/shared/joints.ts`). `doc.joints` ties a spot on a moving part (b) to a spot on another (a):
each spot is a point and direction in the part's own frame. The joint type says which ways b may still move and
holds a value for each (degrees or mm), with optional limits. `settleJoints` runs on every change (`Store.live`). A
first pass walks out from the part each group hangs from (a locked part, or one no joint moves) and places each part
from the first joint that reaches it; with no loops, that is the answer. When joints close a loop, `solveAssembly`
moves part poses and joint values together by least-change Newton: a part dragged by hand is held, a typed value is
kept exactly, limits are enforced by pinning a value at its limit and solving again. If the loop can't close, the
parts stay where they were. Joints carry history numbers like features.

**Contact and interference.** With a contact set on (`doc.contact`), `Store.keepApart` checks the set's meshes after
every change (`src/shared/collide.ts`: does an edge of one cross a face of the other, or a point just inside one lie
inside the other; resting flush doesn't count) and, if they would pass into each other, makes the change only as far
as they go before touching. The clash check (`interference` in the kernel) intersects every pair of solids exactly. `src/app/joints.ts` is the picking,
controls, badges and animation.

**Finding a step's edges and faces again** (`find` in `src/kernel/build.ts`). A reference holds a face's or edge's
kind, place (relative to the part's box and in mm), normal or direction, size, radius, and for an edge the normals of
the two faces it lies between. Matching scores each candidate on what it's like and where it is, assigns best
first without sharing, falls back to what it's like alone when exactly one candidate fits, and gathers the pieces
of a split straight edge. Notes about such matches go to the step list, where Pick again (`src/app/repick.ts`) rolls
the history back to just before the step to choose again.

**Loft and sweep** (`src/kernel/sweep.ts`). A loft or sweep node's children are sketches, placed relative to it, so
they stay editable (the sketcher opens a child sketch in its world place: `src/app/sketch/nested.ts`, and writes
back only its drawing). A sketch with `params.op: 'lines'` is kept as lines: never solid, drawn as curves
(`linesBuilt`), picked by its lines, left out of exports and groups (`isLines` in `src/shared/paths.ts`). A loft is
`BRepOffsetAPI_ThruSections` through each child's biggest closed area (holes paired by where they sit), or, with a
lines child, a pipe shell carrying the profiles along it as a centre line. A sweep is `BRepOffsetAPI_MakePipeShell`:
corrected Frenet (or a fixed frame for "keeps facing one way"), sharp corners mitred, a linear law for the end size, a
guide curve made with the least-turning (double reflection) frame for twist, and for a guide rail the rail as the
guide plus a size law sampled from where the rail crosses each square-on plane. `src/shared/paths.ts` chains a lines
sketch into a path and splits, trims and measures it exactly.
A loft with guide rails or set end conditions goes through `src/kernel/loftguide.ts` instead: the profiles are
matched point to point, each point follows a cubic Hermite curve (Catmull-Rom slopes, ends set by the condition), the
rails correct the sections (one rail stretches, two give a similarity transform, more spread the misses by Shepard
weights), and the sections, spaced closer at the ends, go to ThruSections as B-spline edges. "Carry on from the face"
needs the part under the profile: `src/app/loftlink.ts` finds it and stores a copy on the loft, so the kernel sees it.

**Rounding mesh edges** (`src/kernel/meshround.ts`). A rolling ball: centres are surface points pushed out by the
radius and kept only where they're at least that far from the surface (a BVH answers that); every vertex near the
picked edges moves to the nearest point of the region the ball can't reach, found by bisection to the crease and an
exact nearest point on the local planes so corners land exactly. Concave edges roll the ball from the outside.
Smooth meshes (scans) are rounded everywhere at once.

**Sewing patterns** (`src/shared/pattern/`). `flatten.ts` welds and refines the mesh, cuts it along seam planes and
drawn seams (shortest paths), splits it into pieces, and flattens each: LSCM to start (a sparse Cholesky with RCM
ordering), then ARAP to even out the stretch. `layout.ts` adds the allowance (rounded offsets, untangled), notches,
seam letters and the fur direction, finds mirrored pairs and packs pieces across the fabric width; it writes SVG, DXF
and tiled print pages. `bodyform.ts` builds the body form from measurements (superellipse rings matched to each
circumference) and its default seams. The Pattern dialog is `src/app/pattern.ts`; the work runs in the kernel
worker.
`parts.ts` draws handpaws, tails, ears and feetpaws straight in 2D from measurements, and `partSheet` gives them the
same allowance, marks and layout. `resize.ts` grades someone's own SVG or PDF pattern by two ratios (round for width,
length for height); `src/app/patternlib.ts` is the window, and renders PDF pages with the same pdf.js as Books.

**Section view** (`src/app/section.ts`). One `THREE.Plane` in `viewport.clip`, put on every part's materials; moving
the cut changes the plane in place, so the slider costs nothing. The cut faces come from the kernel (`sectionCaps`:
each solid intersected with a large flat face), exact, with their areas.

**Drawings** (`src/app/sheet.ts` lays out the views; `src/app/drawdlg.ts` is the editor). Dimensions placed by hand
are kept in `doc.sheet.dims` in each view's own millimetres (`src/shared/drawdims.ts`), fixed to the corner, middle
or centre they were snapped to. When the views are drawn again each end looks for the same kind of point where it
would now be (scaled with the view's outline), then where it was; one that can't find its point is kept and drawn red.
The number is always measured from the geometry as it is.

**Motion studies** (`src/shared/motion.ts`, strip in `src/app/motion.ts`). Keys of joint values over time, straight
between keys. At each moment `poseAt` sets the keyed values and solves the assembly from the moment before (so a
linkage keeps to the way it closes). Playing only ever calls `docStore.live`; the committed design
(`docStore.committed`) never changes, and editing anything closes the study and puts the parts back first.

**Photos to 3D** (`src/shared/photo/`, run in `src/app/photoworker.ts`, dialog in `src/app/photoscan.ts`). The
printed mat (`mat.ts`) is a ring of square markers, each a 4 × 4 code; `markers.ts` finds them (local threshold,
blobs, convex hull to a square, each side pinned to the edge to a fraction of a pixel, cells read). `calib.ts` finds
the lens (focal length, centre, two radial bend terms) and every photo's place: homographies, Zhang's focal length,
then bundle adjustment, dropping misreads. `silhouette.ts` tells the object from the background (colours learned
from the photo's edges and the paper, shadow allowed; the markers read cell by cell against what was printed).
`carve.ts` builds the visual hull: each photo gives a signed distance to its outline (exact distance transform), a
point's value is the least of those in millimetres, and marching tetrahedra on a grid (coarse first, then fine only
near the surface, following it into neighbouring blocks) gives a closed mesh. `scan.ts` runs it all.
Without the mat, `features.ts` finds corners on the object (FAST on a contrast-evened image, two sizes, ranked by
Harris) and describes each with a SIFT-like 128-number histogram; `sfm.ts` matches photos (likeliest pairs first),
checks each pair with an essential matrix, and, where most of a pair's matches lie on one flat face, with a
homography instead, keeping the two or so motions it allows (Faugeras' decomposition). Tracks join matches across
photos. It starts from the best-spread pair that isn't flat, then places photos one at a time from the spots already
in 3D (PnP, or a flat-face fit), from a placed neighbour's motion scaled by those spots, or, where only neighbours
are matched, from where two neighbours' directions cross; every place must agree with its matches to all placed
neighbours. Bundle adjustment (Schur complement, Huber loss) settles it all. `scan.ts` then finds up (the cameras
spread least that way), carves with no floor, and finds the table where the solid's outline starts closing in as
fast as the lowest photos look down (a sudden bend for a flat bottom, a gradual one for a round one); the size is
the height the person gives. Markings on the table (inside or out of the outline but on the table's plane) place
photos but don't count as the object's; a plain object is found where every photo's outline points, and its top from
the solid's shape. Everything runs from a fixed random seed, so the same photos give the same part.
`depth.ts` then carves what outlines can't see (both ways of scanning): for each photo, plane-sweep stereo against
two or three neighbours 8° to 40° away (NCC on 5×5 windows, about 400 px wide), searching from just in front of the
outline solid to well behind it. A depth is kept only for a sharp, unambiguous peak on a textured patch away from
the outline; a point is empty where at least two photos saw past it, and `carve.ts` takes the least of that and the
outline value.
`test/photoscene.ts` makes the test photos by tracing rays.

**Drawing** (`src/app/view.ts`) redraws only when something changes (`viewport.draw()` asks for one frame). How hard
it works is set by `src/app/graphics.ts`: full, or light for weak machines, picked automatically.

## Circuit

**The circuit** (`src/shared/circuit.ts`) is plain JSON too: parts, wires, and a 3D position for each part. The
schematic (`schem.ts`, `schematic.ts`) and the 3D build (`circuit3d.ts`) both read and write it, so a change in either
shows in the other.

**The simulator** is FurForm's own: nodal analysis with Newton's method, time steps by backward Euler or the
second-order BDF2, and tube curves from published SPICE models (`tubemodel.ts`). It is checked against the bundled
ngspice (`test/bench*.mjs`) and against the tube synthesizer's reference decks (`test/synth.ts`, stages T0 to T3).

| File | What it does |
| --- | --- |
| `src/shared/sim.ts` | The `Sim` class: builds the equations, solves the operating point, steps through time (fixed or variable steps) |
| `src/shared/sparse.ts` | The sparse LU used above 100 nodes: minimum-degree order, symbolic factorisation once, numbers each Newton iteration |
| `src/shared/sim/stamps/` | One function per kind of part, turning it into resistors, capacitors, sources, tubes… (`STAMPS` in `index.ts`) |
| `src/shared/sim/elements.ts` | The element types those functions add, and physical constants |
| `src/shared/sim/tubes.ts` | Tube curves tabulated for fast lookup |
| `src/shared/sim/smallsignal.ts`, `measure.ts`, `spice.ts` | AC and noise analysis; workbench response, distortion and live audio; SPICE export |
| `src/shared/sim/types.ts`, `values.ts`, `linalg.ts` | Inputs and results; reading values like "100k 1/2W"; the dense solvers |
| `src/shared/spice/` | The SPICE engine: deck reader (`deck.ts`), devices (`devices.ts`: diodes, Gummel-Poon BJTs, level 1 MOSFETs, JFETs), behavioural expressions, and `.control` lines (`control.ts`) |
| `src/shared/chips.ts`, `chips2.ts`, `logic.ts` | Chips from their data: analog families as SPICE text (op-amps, comparators, 555, regulators, gates, switches, TL494, MC34063…); logic that remembers (counters, registers, ROM, RAM) as devices |
| `src/shared/specs.ts`, `modelfiles.ts`, `pintables.ts` | Reading data-sheet tables, filled value tables, makers' model files, switch pin tables, part numbers, values by reference and memory images |
| `src/shared/netimport.ts`, `importparts.ts` | KiCad netlists in, every part and pin, with the import report |
| `src/shared/partof.ts` | Part of a design run alone (held edges, swapped parts), and the averaged supply for long runs |

How a solve goes:

- **Sources are Norton equivalents** (1e6 S); a 0 V source another element reads the current of is a 1 mOhm ammeter,
  so a POLY source of that current stays well conditioned. Every node has gmin (1e-12 S) to ground, and a part joined
  to the rest by nothing at all gets one 1 kohm tie (it carries no current).
- **Small circuits** fold their linear nodes away (a Schur complement) and run Newton on the nonlinear ones. **Big
  ones** (over 100 nodes) factor the whole matrix sparsely each Newton iteration, with pivots on the diagonal; a pivot
  that would make a multiplier over 1e10 is reported, and the step is taken again smaller.
- **The operating point** tries Newton, then gmin stepping, then source stepping (steps that shrink where one fails),
  then switches the circuit on (supplies rising over 1 ms) and runs it until it stops moving. One that never stops
  (an oscillator) says so and names the nets still moving.
- **Variable time steps** (`advance()`): each step's error is judged on capacitor voltages, junction charges and
  inductor currents against a prediction through the last three points; over the limit, every element's state is put
  back (`save()`) and the step taken again smaller. Sizes halve or double, so most steps stay second order. A step
  that switched something is taken again until the switching lands within dtMax/512. Chip models' delay capacitors
  (`Clag`) aren't judged.
- **Switching inside chip models** is either a steep smooth step (gates, comparators, switches: a gain of about 100
  at the threshold) or a latch that changes only between steps (the 555, TL494, MC34063): a hard step inside Newton
  chatters at its threshold.

**The tube designer's physics** is `physics()` in `src/shared/tubephys.ts`, one function in labelled stages (geometry,
temperature, amplification, space charge, gas, operating point, heat), each step recorded with its formula. Its
materials, constants, design types, presets, microwave tubes and stage sweep are in `src/shared/tubephys/`.

**The 3D build of a circuit** is `plan()` in `src/app/circuit3d.ts`. Each part's shape comes from `geometry()` in
`src/app/circuit3d/geometry.ts`, which calls one builder per kind from `src/app/circuit3d/parts/`. CRTs, wiring and
the tube catalogue lookups have their own files beside it.

**The Circuit editor** is `src/app/schematic.ts` (the section and its controls) with the rest in `src/app/schematic/`:
its shared state (`state.ts`), the sheet, editing, the inspector, files, the 3D view and the panels.

**Part data, with sources, never guesses.** Anything a calculation needs beyond a part's marked value (capacitances,
ratings, leakage, emissivity…) comes from `src/shared/partdata.ts`. Every value carries the source it came from.
If a value is missing, the analysis that needs it refuses to run and says which value is missing (`MissingData`);
nothing is ever assumed. Values come from, in order:

1. the part itself (`part.data`),
2. the library by the whole value (`kind|22U 25V`), then by its first word, then by a relay's coil voltage, then by
   the part's maker part number (the MPN field) and by an ordering code that starts with a known part number
   (`G6A-274P-ST-US-DC5` is the G6A-274P with a 5 V coil),
3. the library for that kind of part (`kind|*`).

The library is the user's (`localStorage['kk.partdata']`), merged with what ships: `src/app/partlib-seed.json` and the
data-sheet table `src/shared/specs/part-values.json` (each value with its sheet and page). Tables the owner loads
(filled values, part numbers, values by reference) join it for the session. Every value is labelled data sheet, maker
model, calculated, measured or generic, and the label goes with it into every result.

The shipped library is made from the user's filled sheet and from values two data books agree on; see
`tools/books/README.md`.

## Books

`src/app/books.ts` shows the user's own tube manuals: full-text search, and the real scanned page for any tube.

- `public/books/index.json` ships with the app: titles, page counts and which pages hold each tube's entry. It holds
  no text from the books.
- The PDFs and the recognised text (`FurForm book text.kkbooks`) are the user's. On desktop they live in the
  `Books` folder next to the program (subfolders allowed), served over `cub://app/bookfiles/`. Elsewhere they're added
  with **Add books** and kept in IndexedDB.
- A PDF is matched to its book by exact size, then by name.
- PDFs are read in pieces as pages are shown (`PDFDataRangeTransport`), one book at a time, and the page text is
  dropped when the window closes, so big books don't fill the memory.

## Saving and storage

| What | Where |
| --- | --- |
| The open 3D design, and the last 40 versions | IndexedDB `cub`: `now`, `versions` |
| Big imported meshes | IndexedDB `cub`: `meshes` (`assets.ts`), outside the document so undo never copies them |
| User's PDFs and book text | IndexedDB `cub`: `books`, `booktext` |
| Saved part meshes | IndexedDB `kittykad-meshes` |
| Part data library | `localStorage['kk.partdata']` |
| Window settings (simulation, etching, vision, graphics) | `localStorage['kk.*']` |

## Rules the code keeps

- **Offline.** Nothing is fetched from the internet at run time. Fonts, the PDF reader, ngspice and the CAD engine
  ship inside the app. The only network use is opening a maker's page when the user asks.
- **No invented numbers.** A figure shown or used in a calculation comes from a model, a measurement or a cited
  source. If it's an estimate, it says so on screen.
- **Plain words on screen.** Messages say what happened and what to do, in the user's language, not the code's.
- **The Circuit section never touches the 3D design.**

## Where to start for common changes

| To… | Look at |
| --- | --- |
| add a basic shape | `src/kernel/shapes.ts` (describe it), `base()` in `src/kernel/build.ts` (build it) |
| add a maker library part | a builder in `src/kernel/mechparts2.ts` (its name in `MECH2`) and an entry in `src/kernel/shapes2.ts` with `lib` and `about`; bought-part sizes go in a sourced table at the top of the builder's file |
| add a maker library kit | `KITS` in `src/app/makerkits.ts` (`lib` puts it in a section) and a fit check in `test/mechparts2.ts` |
| add a camera mount or adapter front | `src/kernel/camparts.ts` (`E_FRONTS` for a new Sony E adapter front); screw fronts get their real thread cut in `base()` in `src/kernel/mesh.ts` |
| add an inch thread size | `UNC` in `src/kernel/threads.ts` |
| change the mouse controls | `mouseButtons` and `pivot()` in `src/app/view.ts`; picking and dragging parts in `attachCanvas()` in `src/app/tools.ts` |
| change the turn arrows | `arrows()` and `arcGrip()` in `src/app/tools/overlay.ts` (drawing, for one part and for several) and `turnDrag()` in `src/app/tools.ts` (the two-ring protractor) |
| change the resize handles | `one()` and `many()` in `src/app/tools/overlay.ts`; the `size`, `high`, `all` and `alltop` drags in `grab()` in `src/app/tools.ts` |
| change even scaling | `evenOnly()` and `scaleAllOf()` in `src/kernel/shapes.ts` say which parts scale through `params.scaleAll`; `base()` in `src/kernel/build.ts` and `src/kernel/mesh.ts` apply it; `scaleNode()` in `src/app/store.ts` sets it |
| change the SpaceMouse | `src/app/spacemouse.ts` (reading the device, moving the view or part) and `src/app/spacedlg.ts` (its window) |
| add a typed command | the list at the bottom of `src/app/commands.ts` |
| add a part kind to the circuit | `KIND` in `src/shared/circuit.ts`; its symbol in `src/app/schem.ts`; its 3D builder in `src/app/circuit3d/parts/` (and a line in `geometry()`); its stamp in `src/shared/sim/stamps/` (and a line in `STAMPS`); its data fields in `DEFS` in `src/shared/partdata.ts` |
| add a data field for parts | `DEFS` in `src/shared/partdata.ts` |
| add a tube to the catalogue | `src/app/tubedata.ts` (one line per type) |
| add a species of critter | `SPECIES` in `src/app/sona/species.ts` |
| add clothes or an accessory | `ITEMS` in `src/app/sona/wardrobe.ts` |
| add a backdrop | `SCENES` in `src/app/sona/scenes.ts` |
| add a library kit | `tools/library/` (check the licence first) |

## The test handle

The built app puts `window.cub` on the page for the browser tests: `cub.S` is `docStore`, `cub.V` is `viewport`,
`cub.A` is `actions`, `cub.Sk` is `sketcher`, and `cub.circuit` is the Circuit section's API. The short names are
kept so old tests keep working; use the full names in app code.

**Embroidery** (`src/shared/embroidery/`, window in `src/app/embroidery.ts`). `design.ts` is the machine's view: needle
positions in tenths of a millimetre, y down, each a stitch, jump, trim, thread change or end; `normalize` splits moves
to fit a format. `digitize.ts` turns sketch areas and lines into stitches: fills are scanline rows in a rotated frame,
split into pieces wherever the number of crossings changes and sewn back and forth, with staggered needle points and
a cross-row underlay; satin zigzags across a path's normals; runs resample a path. `formats.ts` writes DST, PES/PEC,
JEF, EXP, VP3, XXX and U01 after pyembroidery's layouts; `charts.ts` holds the Brother and Janome thread charts. The
tests read every file back with pyembroidery when it is installed. `gameboy.ts` turns a design into the Jaguar/Singer
link-cable stream (one session per thread, cut into 128-byte packets as the Game Boy does) and reads it back by the
same rules; `firmware/gb-embroidery-bridge` is the Arduino bridge, with a PC simulation of the machine in its `test`
folder. `lettering.ts` lays out words: Hershey stroke fonts (`hershey.ts`) as satin columns split at sharp turns, or
the app's outline fonts (opentype.js) as areas with holes. `picture.ts` auto-digitises a picture: Lab k-means, speck
merging by connected components, pixel-edge tracing, simplifying, and a fill angle across thin areas.

