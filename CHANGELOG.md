# Changes

## 2.2.0

### Handles on every part, as in TinkerCAD

- Every picked part now has corner and top handles, not just the plain shapes: gears, screws, bearings, camera mounts, fursuit pieces, sweeps, imports and groups too. Parts with no width and depth of their own to stretch grow and shrink evenly, through a new overall scale (`scaleAll`) that keeps their own sizes as they are. The details panel shows it, and says when a catalogue part is no longer the standard size it names.
- Shift keeps proportions on every handle, corners, edge middles and top, in all three directions, with the far corner held still (Alt holds the middle). Steps such as pushes and holes scale with the part.
- Several picked parts get shared handles: resize them all evenly together, spacing included, and turn them together; on the plate they land back on it.
- Labels show the percentage while scaling evenly.

### Turning

- The protractor is two rings: the inner one, ticked every 15°, snaps to 15°; move out to the outer one, ticked every degree, for single degrees. The ring in use is bold, the other fades.
- The Z turn arrow stands further off the corner, and handles sit above the arrows where they cross, so you never grab one for the other.

### Fixes

- The iOS project zip now carries the three Capacitor plugin packages its Swift package list points to, so it builds on its own; `ios/make-ipa.command` builds an unsigned .ipa for sideloading.
- Scaling a sweep evenly (typed sizes or a group resize) changed its end taper instead of its size.
- Shift on a plain shape's corner didn't scale its steps or hold the far corner still.

## 2.1.0

### Moving around and turning, as in TinkerCAD

- Drag the empty ground or right-drag anywhere to orbit; the middle button, or Shift with the right, pans; the wheel zooms to the pointer. The orbit swings round whatever is in the middle of the view, at a calmer speed.
- Curved turn arrows on the picked part, drawn in perspective round each of its axes: Z's at the nearest bottom corner, X's and Y's over the near sides. Dragging one shows a protractor ring; near the ring it snaps to 15°, further out it turns by single degrees.
- A part sitting on the plate stays on it however it's turned (arrows, the `turn` command or the panel). A part lifted on purpose stays lifted.

### SpaceMouse

- 3Dconnexion SpaceMouse support (USB HID, read directly) in the desktop app and in Chrome and Edge: File → SpaceMouse. Six-axis view flying in 3Dconnexion's object mode with the plate kept level; a part mode that moves and turns the picked part as one undo step; buttons for fit and mode; speed, one-motion-at-a-time and per-axis reversing, with live bars for each motion.

## 2.0.0

FurForm 2.0 is a maker's release: a library of ready-made mechanical parts and machines, inch hardware, and camera mounts, with every bought-part size taken from a standard, a data sheet or independent measurements that agree, and listed in the manual.

### Maker library

- A Maker library window (top of Maker bits, or `makerlib`): every ready-made mechanical part by section, with a picture, a line on what it's for, and search.
- 30 new parts. Simple machines: link bar, fulcrum, pulley, wheel, crank. Gears and motion: gear rack, ring gear, herringbone gear, GT2 pulley, cam, ratchet wheel, pawl. Shafts: shaft collar, shaft coupler, bushing, clevis pin. Fasteners: washer, nut trap, magnet pocket, dowel pin. Joints: ball joint, living hinge. Frames: L bracket, hole grid plate, pipe clamp. Motors, boards and power: stepper motor mount, servo pocket, board mount, battery holder. Handles: pull handle.
- 11 kits of the simple machines, put together and tied: lever, wheel and axle, pulley, inclined plane, wedge, screw, gear train, rack and pinion, cam and follower, ratchet and pawl, belt drive start. Gears come in mesh and pins through their holes; the tests check both.
- Sizes that must fit bought parts (washers, NEMA motors, servos, Raspberry Pi and Arduino Uno holes, 18650 and AA cells, GT2 belt) come from tables with their sources, listed in the manual.
- Size boxes three across show their unit smaller, so the numbers fit.
- 20 more parts. Linear motion: rod clamp, LM8UU bearing holder, T8 nut mount, MGN12 rail, block outline and carriage plate. Drives: worm and worm wheel, bevel gear, Geneva drive, belt idler, belt tensioner, chain sprocket (ANSI 25, 35, 40, 41). Extrusion: OpenBuilds V-slot 2020 and 2040 (CC BY-SA 4.0), slide-in T-nut, corner bracket. Panel cutouts: round, flatted and rectangular holes, rocker switches, USB-C, 0.96 inch OLED, 16×2 LCD, fan grilles for 40 to 140 mm fans. Cable management: drag chain link, cable clip, zip-tie anchor, grommet. Camera: lens adapter spacer for 11 mounts.
- Nine more kits: planetary gearbox, worm drive, bevel gears, Geneva drive, MGN12 linear rail, rod and bearing slide, V-slot frame corner, tripod mount plate, M42 and T-mount rings. Kits can sit in their own library section.
- Inch threads: bolts, nuts, threaded holes, threaded rods and screw holes take #4-40, #6-32, 1/4-20 and 3/8-16 (ASME sizes). Nuts can be a threaded ring or a square plate.
- The worm's real teeth are a twisted mesh, built in a fraction of a second.
- Camera mounts from verified third-party sizes: a Sony E adapter in one piece with a Pentax K, M42 × 1, T-mount or open front (any flange distance from 21 mm), real threads on the screw fronts, a bayonet mount part (Sony E lens side, Pentax K camera side), and a GoPro-style mount with two or three prongs. E-mount sizes are the middle of four independent printed adapters; K-mount sizes come from GOST 24692-81 and three printed parts; GoPro from five sources. The manual lists each range.

## 1.4.0

### Units

- Every size on screen now says its unit: "40 mm" on the handles and the sketch sizes, inside each length box in the details panel, on the rug's scale and on the ruler's zero.
- A units button under the view cube shows the design's unit and cycles mm, cm and in; the details panel has a Units switch too. File → Units and the `units` command still work.
- Centimetres join millimetres and inches (`units cm`; File → Units → Centimetres). The drawing sheet's Units cell names the unit in full.

### Fursona studio

- Snakes: Snake, Cobra, Ball python, Red-tailed boa and Hognose under "Scales and fins"; a cobra's hood (with the ears), a hognose's upturned snout (with the muzzles), a forked tongue (with the mouths) and a snake's tail.
- Two new markings: a python's blotches and a boa's saddles. They show on the head, body, arms, legs, snake tail and coil. With a tail tip, a coil's last saddles take the tip's colour, as on a red-tailed boa.
- A Lower body choice on the Body tab: legs, or a serpent's coil for a naga or lamia of any species. Socks, shoes and trouser legs stay on but don't show on a coil, and the wardrobe says so.
- Ready-made Prism the unicorn, Cinder the dragon and Sly the snake in My critters. (Unicorns and dragons were already species, under "Dragons and mythic".)
- Looks saved before this have legs.

## 1.3.0

### App icon

- The app icon is a stylized "FF" painted like the "Form" of the wordmark: the spectrum Easter egg's colours tilted 33 degrees, red at the top left to violet at the bottom right (without the crack), a cream-gold edge and a gloss, on a night-purple tile with a few sparkles. The same icon is used on the Mac, Windows, Linux, iPhone, iPad and Android, and by the web page. Void stays the app's mascot inside. `tools/icons/make.mjs` draws them all.

### Fursona studio

The Fursona button opens a full fursona designer, a dress-up doll maker in the spirit of the early-2000s ones: KiSS paper-doll sets, Dollz, the Flash doll and avatar makers, and Gaia Online's avatars.

- Fifty species to start from, chosen from what furries actually pick (the International Anthropomorphic Research Project's 2020 survey: wolves, dragons, foxes, dogs, house cats, big cats, deer, hyenas, rabbits, raccoons, bears, otters, skunks, horses, sergals, phoenixes and more), plus protogens, kobolds, birds, sharks and orcas. Each is a starting point: every part can be swapped, so hybrids are easy.
- Parts: five head shapes, twelve muzzles, seventeen ears, eight kinds of horns, nineteen tails, two kinds of wings, four kinds of hands and feet, three builds, cheek and chest fluff, whiskers, spines and gills.
- Seventeen markings that can be worn together, seven eye styles, seven mouths, blush, freckles, lashes, odd eyes and thirteen hairstyles with a colour shine.
- Eighty-six clothes and accessories in thirteen slots, each in two colours of your choice, many in prints.
- Twelve backdrops (one see-through, for pictures) and four poses.
- From the old dress-up games: each tab has its own palette; point at an item to try it on; drag items onto the doll; dice for one tab or for everything.
- Undo and redo, a PNG picture of your fursona, and any number of saved fursonas.
- The corner critter, the app's colours, the rug, the 3D figure and the con badge all follow your fursona. Critters saved by earlier versions are carried over.

## 1.2.1

- The FurForm wordmark in the top bar is the name alone now; Void, the black cat, is still the app's mascot and the default critter everywhere else, and still on the app icon.
- The "Form" of FurForm in the top bar is painted with the colours of the unwrapped spectrum Easter egg, bands rising to the right at 33 degrees, with the egg's white crack as a thin white wiggly line and the colours flowing around it. While the app runs the painting scrolls left to right along its bands, as if the egg were turning (one turn every 16 seconds, no seam); the letters stay still. With reduced motion turned on it holds still, the crack in the "o", red in the F and violet and magenta in the m.

## 1.2.0

Whole boards simulate: transistors, op-amps, timers and logic from their data and their makers' SPICE models, relays with any number of contacts, a sparse solver for whole boards, operating points found on 30 of the tube synthesizer's 31 boards, part of a design run on its own, and time steps that choose themselves under an error limit.

### Running big circuits (stage 2)

- Variable time steps with an error limit (R2.4), for audio runs (`adaptive`) and deck runs: each step's error is judged on what stores energy, as SPICE does (capacitors, junction charges, inductor and winding currents), against a prediction through the last three points; a step over the limit is taken back (every element's state is saved and put back) and taken again smaller; one Newton could only take in pieces is taken again at the size that worked; a step that switched something is taken again until the switching lands within dtMax/512. On the 12AU7 section deck it agrees with fixed steps to 5 digits in half the steps.
- Averaged supply for long runs (R2.4): the supply's sheets left out, every rail held at the mean a run of the whole circuit settled to, rising over 1 ms, with a label saying what isn't simulated (ripple, and how the rails move with load and time).
- A part of a circuit joined to the rest by nothing at all gets one 1 kohm tie to ground (it carries no current): its voltage had been set by nothing but gmin, so each Newton solve left noise there.
- Logic gates read their inputs as steep smooth steps (gain about 100 at the threshold) and drive their delay with a current, not an ideal voltage; comparators, analog switches and the 555 the same. The 555's flip-flop is a latch that changes between steps. Hard steps inside Newton chattered at a threshold and stopped a variable step at nanoseconds.
- The 555 test's frequency now allows for the discharge transistor's saturation (13.3 ohm in the table).

- Operating point (R2.3): after Newton and gmin stepping, every source is raised from zero in steps that shrink where one fails and grow where it works; as a last resort the circuit is switched on (supplies rising over 1 ms) and run with growing steps until it stops moving, then solved once more from there. When it never stops moving (an oscillator, or a latch with no state of rest) the result says so, how long it ran, and which nets were still moving.
- A 0 V source that another element reads the current of is a 1 mOhm ammeter instead of 1 uOhm. The LM13700 maker model now solves with no bias current, and the dense and sparse solvers agree to 6 digits on it (they differed by 0.3 %).
- The sparse solver judges a small pivot by how much it makes the rows it is used on grow, not by the size of its own row: a node fed by a current-controlled source, or an unused op-amp input, no longer stops it.
- Boards: 30 of the 31 boards now find their operating point. Board 19 (an oscillator board) has no state of rest; it reports the nets still moving.
- Test T2.3: ladders of 100 to 2,000 nets; 500 to 2,000 nets takes 4.8 times as long for the working point and 5.8 times for 2 ms of sound (the dense solver grew with the cube).

- Run part of a design alone (R2.2): keep one sheet, a list of parts or the parts on a group of nets; every net where they meet the rest is an edge, held by a fixed source (a voltage or any SPICE source) or left open where the parts it met are simply not there. The result lists the edge and every part each edge stands in for, and can swap a kept part for SPICE text. Imported netlists now keep each net's name and each part's sheet.
- Op-amp, comparator and sample-and-hold models: the input offset is in the gain expression instead of a voltage source between two inner nodes (a floating input pair joined by an ideal source cancelled to nothing in double precision, so an unused section of a quad op-amp stopped every step), and an op-amp output with nothing on it has a 100 Mohm bleed to its gain node. Boards 06, 17 and 18 now find their operating point.
- A part simulated from SPICE text keeps its own pin names: a port called "k" no longer turns into the second pin.
- An inner node that won't settle is named by the model's own node name ("inside U4007 (its node x1.ip)").
- Tests T2.1 (the four tube section decks, 28 checks) and T2.2 (the same section cut from netlist 01-02). The reference numbers were made with every capacitor starting uncharged; started that way, the decks agree to 3–4 digits.

### Parts and data (stage 1)

- A part whose value is a panel label ("SPEED") takes its resistance, capacitance or inductance from its part number field, by its kind ("9 mm potentiometer 10k linear", or an Alps ordering code such as "…-B10K-…"), and says so in a warning.
- Inductors: DC resistance read from data sheet rows (Bourns 1120, 2100LL, RLB); ordering-code matching also tries the part number without its maker's name.

- **A SPICE engine inside FurForm.** It reads decks and makers' model files: subcircuits with parameters, `.model` cards, transistors (Gummel-Poon), MOSFETs (level 1), JFETs, diodes with capacitance and breakdown, behavioural B sources, E, F, G and H sources (POLY too), switches, coupled inductors. A deck's own `.control` lines run as written: op, alter, ac, tran (uic too), print and meas.
- **Imported chips simulate from their data:** op-amps, comparators, 555 timers, regulators, CMOS and 74HC gates, analog switches, sample and hold, tube heaters. A pinout is used only where the design's own pin names agree with the maker's; otherwise the part keeps no model and the import report says why. Transistors, FETs and diodes take the maker's SPICE model, pasted or loaded from its file in the Data panel.
- **Part values from data sheets ship with the library**, each with its sheet and page. More load from any data-sheet table (File, Load part values from a data-sheet table).
- **Relays** with any number of changeover contacts, coil inductance and operate and release times: a diode across the coil slows the release, as it should.
- **Logic chips that remember:** registers, shift registers, counters, decoders, multiplexers, comparators, line drivers, monostables, oscillator cans, ROMs (their contents loaded as hex in the Data panel) and static RAM, by their pin names or the maker's pinout. Each switches at its own input threshold and drives through its output resistance, from the data sheet. Schmitt NAND gates (74HC132) keep their hysteresis.
- **More chips from their data:** fixed and adjustable negative regulators, LDOs and references, TL431 shunt references, ULN2003 transistor arrays, current-output DACs, TL494 and MC34063 switching controllers (their oscillators, latches and outputs), ICL7660 charge pumps, resistor networks, 7-segment LED displays, nixie tubes and thermistors.
- **Relays come in from KiCad** by their pin names, or by the usual A1/A2 and 11/12/14 numbering.
- **A part's maker part number** (the MPN field of a KiCad design) finds its data, and so does an ordering code ("G6A-274P-ST-US-DC5" is the G6A-274P with a 5 V coil). A table of part numbers for values loads from File, Load part numbers for values.
- **Filled value tables** load from File, Load part values: one row per value with its unit, label and source. Units are converted (a gain in V/V, a logic level in volts at a stated supply); a relay's coil inductance is filed by coil voltage, so a 5 V relay never takes a 24 V coil's figure.
- **Values for parts by reference** (File, Load values for parts by reference), for SELECT parts chosen at build time; a part marked "not fitted" is left out of the simulation, and the results say so.
- **Memory images** load into ROM chips with their table (which file, which chip, which addresses), each file checked against its checksum. A ROM with no image reads as erased (every byte FF), as an unprogrammed one does.
- **Power MOSFETs' VDMOS models** run, as a level 1 MOSFET with their resistances, body diode and capacitances. Model cards with library notes in them (mfg=, Vceo=, Icrating=) are read, the notes left out.
- **Fixed: a pot labelled for a tube** ("GRID A") is no longer taken for an audio-taper pot.
- **Makers' model files** load many at once (File, Load makers' model files), with an optional links table saying which model in which file is which part; each file is checked against the table's checksum.
- The data-sheet table now also gives diode curves (from three or more forward points), zener breakdown, monostable timing, Schmitt thresholds and the new families' values: 352 values for 99 parts.
- Parts FurForm still has no model for say why: computer chips (they run programs, which aren't written), converters with their own counting logic, and bucket-brigade delay lines.
- **Big boards solve with a sparse solver** (above 100 nodes): the work grows with the wiring, not with the cube of the node count. Board 27 (250 nodes) now steps about six times faster than before, with the same results to four digits.
- An operating point that won't settle names the nets still moving when it stopped, by a part pin on each ("U101.6").
- Operating points of hard circuits are found by gmin stepping (now for any circuit with nonlinear parts, not only SPICE devices); a time step that doesn't settle is taken again in halves.
- **Fixed: a pot's taper letter** is read only right after its value, so "100k ZERO A" (a trimmer for channel A) is linear.

## 1.1.0

Whole boards come in from KiCad without losing anything, and three faults that gave wrong answers without a warning are fixed.

- **Nothing is skipped on import.** Every part of a KiCad netlist comes in with every pin. A part FurForm has no model for yet keeps all its pins on the sheet, marked "no model", and every simulation result names the parts it left out. Connectors, test points and holes come in as places to connect.
- **The import report** lists every part in the file: simulated, kept without a model (and why), or a place to connect. It also shows how each value was read and which values aren't numbers yet. It can be saved as a CSV file.
- **Tube sockets** ask which tube goes in them; choosing one fills both halves and the heater.
- **Switches with any number of poles and positions**, when their pin names settle which pins each position joins (rotary switches, two-pole toggles, BCD thumbwheels, switched jacks). Pick the position in the inspector. A switch whose pins don't settle it asks for its pin table, and takes one from a CSV file (File, Load pin tables for switches); where the table says how its values were found, the inspector shows it.
- **Chips of several sections** (dual and quad op-amps, comparators, gates, resistor networks) know their sections and real pin numbers.
- A design's own reference numbers are kept, and CHASSIS (the case metal) stays a net of its own, apart from GND.
- **Fixed: zener and suppressor diodes now break down backwards** (SPICE BV and IBV). Zeners are known by their KiCad symbol or part number.
- **Fixed: values with a rating read correctly.** "1 1W" is 1 ohm, "10 3W wirewound" is 10, "4R7" is 4.7. This also corrects output transformers written like "5k:8 5W", whose secondary read as 8.5 ohms.
- SPICE imports read the file's diode models, keep supplies ideal, and skip `.control` blocks.

## 1.0.1

KittyKAD is now **FurForm**. Same app, new name: "KittyKAD" was too close to KittyCAD, another company's registered name for CAD software.

- New designs save as `.furform`. `.kitty` and `.cub` files still open, and the desktop app double-clicks open all three.
- Nothing you saved goes missing. The desktop app keeps using its KittyKAD (or Cub) settings folder when it finds one, and the phone apps and the web version keep their saved designs, circuits, parts and books.
- An Android Studio project, alongside the iPhone and iPad one (`npm run android`).

## 1.0.0

**Embroidery lettering.** In the Embroidery window, Add lettering: type words (Enter for more lines), pick a font
and a height, and they're stitched under the rest of the design. Sans and Script are single-stroke fonts sewn as
satin columns, the classic embroidery lettering (from 4 mm tall), or as a triple line for tiny text. Round and Bold
(the app's own fonts) are filled, with their holes left open (from 8 mm), or bordered in satin or a line.
- Satin column width follows the letter height (about a ninth, 0.8 to 4 mm). Strokes are split where they turn
  sharply, so columns don't fold, and the dot on an i or j is one short bar.
- The Hershey stroke fonts are public domain (from the hersheytext package, MIT).

**Pictures into stitches.** Add a picture (a PNG or JPEG): give a width and a number of thread colours, and it is
turned into stitches.
- Colours are grouped the way eyes see them (in CIE Lab), specks too small to stitch are merged into their
  neighbours, and each area is traced with its holes.
- The background (the colour round the edge, or see-through pixels) is left out, unless you untick that.
- Thin lines are sewn across their length, like satin; wide areas are filled at an angle that changes per colour.
  Big areas go first and details on top, each colour in the order that keeps jumps short.
- Each colour is one entry in the list, so its stitch type, angle and colour can be changed.
- The same picture always gives the same stitches. It suits logos and drawings with flat colours; photos come out
  simplified.

**The Embroidery window.** It opens from the shelf (Fursuit bits), or from the command bar, with or without sketches
picked. Each entry can be moved, left out or put in a different order.

**Editing early steps.** A round, bevel, push or hollow now finds its edges and faces again far more reliably after
something earlier in the part changes:
- Edges remember the two faces they lie between, and their length; round edges and holes remember their radius.
- A moved feature is found by what it's like when nothing is near where it was, as long as only one thing fits.
  The step then says it was found again by its shape, so you can check it.
- An edge that something earlier cut into pieces brings all its pieces.
- References are matched best-first, so two edges never claim the same one. A straight edge is matched along its old
  line and length.
- When it can't tell (two alike holes moved far), it says so instead of guessing.
- Pick again, on any step with a note or an error, shows the part as it was just before that step. Click the edges or
  faces, then Use these, and it rolls forward.
- Designs from earlier versions keep working. Checked against parts built fresh with the right edges picked: a hole
  moved across a part, an edge split by a notch, a pushed face pushed further, a box made taller and hollowed. Each
  gives exactly the same volume.

**Faster checks while working.** `ONLY=embroidery,embroidery-ui npm test` runs just the named suites.

## 0.15.0

**Embroidery.** Pick sketches and choose Embroider (or type `embroider`): each closed area becomes stitches, and each
lines sketch a line of them. Each one can be a fill, a satin border or a running line, in its own thread colour,
sewn in the order you set. You see it as thread in the hoop, and it warns when it doesn't fit.
- Fill: rows at any angle, needle points staggered so no lines show, an underlay first, holes left open, and the
  edges widened a little against the thread's pull. Satin: a zigzag band of any width along a path, round holes too.
  Running line: single or triple. Tie-in and tie-off stitches, and trims between parts more than 3 mm apart.
- Saves for machines in 8 formats: DST (Tajima, read by nearly every machine), PES and PEC (Brother, Babylock),
  JEF (Janome, Elna, Kenmore), EXP (Melco, Bernina), VP3 (Husqvarna Viking, Pfaff), XXX (Singer) and U01 (Barudan).
  The layouts follow pyembroidery (MIT), and every file is read back by pyembroidery in the tests: every stitch in
  place and in order, and every thread change.
- Not written: Bernina ART (encrypted, undocumented) and Husqvarna HUS (compressed); those machines read EXP or VP3.
- Game Boy embroidery machines: the Jaguar JN-2000 with the EM-2000 arm (and the JN-100 and Singer IZEK 1500), driven
  over their link cable through a USB bridge (a 5 V Arduino; its firmware saves from the window). Built from Shonumi's
  notes on the machines and how his emulator reads the bytes. It sends one thread at a time, and a calibration square
  sets how far a step goes. It hasn't been tried on a real machine: the notes don't give the step size or the
  checksum's byte order, so those are settings. The firmware is checked against a simulated machine, on a PC.
- Other USB and serial machines: most take the file on a USB stick or card. Direct serial links to older machines use
  each maker's own undocumented protocol, so they aren't included.

## 0.14.0

**Loft guide rails and end conditions.** A loft can now follow one or more sketches kept as lines as guide rails
("A lines sketch is: rails"). One rail stretches the sections towards it, two move and scale them to touch both, and
more correct the remaining misses smoothly. Every rail has to run through every profile, or the loft says which one it
misses. Each end can be free, leave straight out of its profile (with a strength and a tilt), or carry on from the
face it sits on, so a loft grows smoothly out of a part's side.
- Checked: straight-out ends 5587.5 mm³ against 5587.5; two rails 25271 against 25272; carrying on from a box, the
  join covers 899.5 of the 900 mm² face, with no dip below it.

**Sewing patterns sized to you.** Pick a part and Pattern: draw or place the seams (centre line, front and back, a
ring round at a height, or your own clicked on the part), mark openings, and get flat pieces with seam allowance,
notches, letters matching each seam's two sides, mirrored pairs and the fur direction. Each piece is coloured by how
much it stretches. Save as SVG or DXF, or print at full size on A4, Letter or A3 (tiled with overlaps, crosses and a
100 mm check line).
- Body form (under Fursuit bits): type in 25 measurements, each explained, and get a torso, arms, legs and head built
  to them, with seams already placed. The armholes are cut to your armhole measurement. The boxes start empty; your
  measurements stay on your device.
- Checked: a tube opens to 62.84 × 60.02 against 62.82 × 60; a cone keeps its area (5618 against 5619 mm²); a
  sphere in 12 gores stretches 2.4%; the sleeve's edges come out 439.4 and 170.1 mm against 440 and 170.

**Fursuit pattern library.** Sewing patterns under Fursuit bits, in three parts:
- Made to your size: handpaws (four puffy fingers), a tail in 2 or 4 panels, ears that cup, and sock feetpaws,
  each drawn from a few measurements, with the bodysuit and head through the body form. Every seam that is sewn to
  another comes out the same length (the feetpaw sides meet the sole exactly), and the window says so.
- From makers: free patterns on their makers' pages, linked with their terms, not copied.
- Resize a pattern you have: open a PDF or SVG you downloaded, type a measurement it was made for and yours (a round
  sets the width, a length the height) and print it at the new size, or save the resized SVG. The file stays on your
  device. A PDF page's size comes from the file itself; an SVG with no units is flagged to check against the 100 mm line.
- I found no fursuit sewing patterns under an open licence to include. Patterns that allow it can be added with credit.

**Rounding mesh edges.** Round now works on meshes, photo scans and imported STLs included. Pick sharp edges and
round them, or round the whole mesh at once (a smooth scan has no sharp edges to pick). It rolls a ball of the
radius along the inside and outside, so corners blend properly.
- Checked: a 20 mm cube with every edge at 3 mm, 7570.9 mm³ against an exact 7572.6; one edge 7931.0 against 7931.3;
  an L-shape's inside corner 9039.4 against 9040.2.

**Scanning plain objects without the mat.** A plain object stood on something patterned (newspaper, a cutting mat)
now scans: the pattern under it places the photos, and the object is found where every photo looks. Spots on the table
just in front of the object no longer count as the object's own. A plain cylinder on newspaper, 48 photos: 35
placed, 45.0 × 45.3 × 55.1 mm against 44 × 44 × 55, volume 4.5% over. A patterned object still scans on its own
(48 of 48).

**Dips, cups and flat tops.** Where a surface has pattern, the scan now matches it between neighbouring photos and
carves to the depth it finds, with and without the mat. A cup used to come out filled to the brim; plain surfaces still
come out a little full, since there is nothing to match.
- Checked on ray-traced photos on the mat: a speckled cup, 10.8% over its true volume (82.7% from outlines alone); a
  speckled box, 3.3% over (7.1% before), 26.4 mm tall against 25; a plain sphere unchanged at 0.5%.
- Depths are only trusted where two photos agree, away from the object's outline and on textured patches. That keeps
  the edges of round things from being shaved.

## 0.13.0

**Photos to 3D without the mat.** In Scan, choose Without the mat, give the object's real height, and take photos
all round it on a plain table: three circles, low, halfway and from above, about 24 photos a circle. Where each photo
was taken from is worked out from the object's own markings, so it needs pattern, print or texture all over; a plain
one-colour object is turned away with a pointer to the mat. If the photos record their focal length, that is used.
- Matching copes with flat faces: a pair of photos that only share one flat side (where the usual method can't tell
  how the camera moved) keeps the two or so motions that side allows, and the right one is picked by what the other
  photos say. A photo matched only to its neighbours is placed where their directions cross.
- The table is found from the shape: the solid is carved with no floor, and the floor is where its outline starts
  closing in as fast as the lowest photos look down. A flat bottom shows a sudden bend there; a round one bends in
  gradually and its tip is used.
- The same photos always give the same part.
- Checked on ray-traced handheld photos (each camera tilted and shifted a little, 1200 × 900): a patterned cylinder,
  48 photos, all placed, cameras within 1.2 mm of where they were, 44.5 × 43.8 × 55.0 mm against 44 × 44 × 55,
  volume 5% under; a sphere, 48 of 48, 59.1 × 59.0 × 60.0 against 60 across, volume 6% under; a box with 24 photos
  a circle, 72 of 72, volume 4% under (with 16 a circle only 36 of 48 were placed, as some photos shared too little
  with the next). 48 photos took about 2½ minutes in the app.

## 0.12.0

**Loft and sweep**
- Loft: pick two or more sketches and Loft. It goes through them in the order picked, with smooth or straight sides,
  optionally closing back round to the first, or finishing in a point. With a sketch kept as lines among them, it
  follows that as a centre line. Holes loft too when every profile has the same number.
- Sweep: pick a closed sketch and a sketch kept as lines (a path), and Sweep. The profile turns with the path or keeps
  facing one way; it can go part of the way, twist, and change size by the end. A second lines sketch is a guide
  rail: the profile turns and grows to keep touching it. Sharp corners in the path are mitred.
- "Lines only" in the sketcher keeps a drawing as lines with nothing solid; a drawing that doesn't close is kept that
  way by itself. Line sketches are picked by clicking on their lines.
- The profiles and paths stay editable inside the loft or sweep (Edit sketch), and Take apart gives them back.
- The geometry test checks 20 lofts and sweeps against their formulas, including a twist's end turned by the right
  angle and a curved guide rail against the matching revolve.

**Section view** (Section, or `section x`): cut the view across X, Y or Z or along a picked flat face, move the cut
with a slider or a typed offset, or flip to keep the other side. The cut faces are worked out exactly, filled and
hatched, with their area. Nothing in the design changes.

**Drawings with dimensions you place**: Size (level, upright, or along the line with Shift), Diameter, Radius and
Angle, snapped to corners, middles and centres. Drag to move, Delete to remove, Overall sizes on or off. They are kept
with the design, follow it when it changes (a lost one shows red), and go into the SVG and the DXF (their own layer,
the numbers as text).

**Motion studies** (Motion study on a joint's bar, or `motion`): joint values keyed at moments in time, played,
scrubbed, looped, made longer or shorter, and saved as a video (WebM). Every moment solves the whole assembly, closed
loops included. Playing never changes the design; editing closes the study.

**Photos to 3D** (Scan, or `scan`): print the photo mat, stand the object in its ring, take photos all round and
choose them. Each photo's camera (focal length, lens bend and place) is worked out from the markers, the object is
told from the background, and the solid that fits every outline comes out closed, at true size, as a mesh part you
can save as STL. Draft, Fine and Finest detail. Checked on ray-traced photos of known objects: cameras placed to
within half a millimetre, a sphere's volume within 1.5%. Flat tops and hollows come out a little full unless some
photos look at them almost side-on.


## 0.11.0

**Splines and ellipses** in sketches (Shapes menu).
- Splines run smoothly through the points you click. Press Enter to finish one open, or click the first point again
  to close it. Each stretch is an exact cubic Bézier, so parts built from them are exact.
- Ellipses: click the centre, the end of one axis, then how wide. Major and minor radii can be set as sizes.
- Both trim, mirror and offset. A trimmed piece stays exactly on the original curve, and its new ends are held on
  whatever cut them. Fit points and ellipse centres join, pin and drag like other points, and a spline can be made
  tangent to a line or arc where they meet.
- The geometry test now checks ellipses, elliptical arcs, closed splines and a spline closed by a line against
  their formulas.

**Joints**
- Closed loops are solved: a part can be held by several joints (a four-bar linkage, a scissor lift). Driving a value
  or dragging a part moves the whole loop. A loop that can't close leaves the parts where they were. Tested against
  the textbook geometry of a four-bar linkage through a full turn of the crank.
- Joints are in the history timeline: numbered, rolled back and forward, switched off, moved and deleted like any
  feature.
- Contact sets (Contact, or `contact`): parts in the set stop where they meet instead of passing through each other,
  whether moved by hand, driven by a joint or animated. Resting flat against each other is allowed.
- Clash check (Clash check, or `clash`): finds every pair of parts that overlap, with the exact overlapping volume,
  shown in red.


## 0.10.0

**Sketching**
- New shapes: polygon (any number of sides, with equal sides on a guide circle), slot, rectangle from its centre, and
  tangent arc (carries on smoothly from the end of a line or curve). Slot, centre rectangle and polygon take typed
  sizes.
- New edits: trim (cut a piece away up to where it crosses something), extend (run a line on to the next thing),
  fillet (round a corner, with tangent rules and its radius as a size), offset (a copy of a chain of lines and arcs,
  or a circle, a set distance to one side), mirror (with mirror rules, so the copy follows the original).
- Construction lines (X): dashed guides that carry rules but never make an area.
- Project: brings a part's edges into a sketch on its face, pinned in place.
- Named sizes (File, Named sizes, or `sizes width 40`): use a name in any box that takes a number ("width/2 + 3").
  A sketch size typed with a name stays tied to it, marked ƒ, and follows when the name changes, even after the part
  is made.

**History timeline**, across the top of the view: every part, group and change in the order it was made.
- Drag the marker, or pick "Roll back to here", to see and edit the design as it was. New work goes in at the
  marker. Roll to end replays every later feature on top of the changes.
- Double-click a change to edit its size; right-click to switch it off, move it earlier or later, or delete it.
- Saved with the design, and undoable like everything else.

**Assemblies with joints**: pick two parts, Joint, click the spot on the part that moves and then where it joins.
Round edges snap to their centre, flat faces to theirs.
- Rigid, hinge, slider, cylinder, planar and ball joints, each value typed in degrees or mm, with limits.
- Moving a jointed part keeps it to its joint; moving the part it hangs from carries it along, down a chain.
- Animate plays a joint through its range. Joints save with the design and undo.

Tests: `test/constraints.ts` (78 checks), `test/history.ts` (25), `test/joints.ts` (25), and browser tests
`sketch-tools`, `history-ui` and `joints-ui`.


## 0.9.0

**Sketch rules (constraints) and sizes that stay exact**, the core of other CAD sketchers.

- Shape rules: level, upright, parallel, square, in line, equal, tangent, same centre, join, on a line or curve,
  middle of a line, mirror across a line, and pin. Pick one or two things in Edit (Shift-click, or tap on a touch
  screen) and the bar offers only the rules that fit.
- Sizes: length, distance (straight, across or up), distance from a line, gap between parallel lines, diameter,
  radius and angle. Each shows as a box on the sketch; type a new value and the drawing follows. D adds the first
  size that fits what is picked.
- Rules made while drawing: rectangles come level and upright, a line drawn level or upright stays so, a point put on
  the middle of a line stays there, and typed sizes (40, 40,20, a diameter) become size rules.
- Dragging keeps every rule: drag a corner of a sized rectangle and the whole rectangle moves.
- Freedom shown as in other CAD: once a sketch has rules, lines still free to move are blue, fully set ones dark, and
  the bar says how many ways the drawing can still move or "Fully set".
- A rule that clashes with the others, or is already decided by them, is refused with a reason. A size in that
  position is kept as a reference size in brackets, which shows the size without setting it.
- Rules are saved with the part, undo with everything else, scale with the part, and come back when the sketch is
  edited.
- Tests: `test/constraints.ts` checks the solver against hand-worked answers (freedom counts for each shape, every
  rule, clashes, drags, a 400-line outline); `test/constraints-ui.mjs` drives it with a mouse and keyboard.


## 0.8.0

**The big files split into focused modules.** Each split was done by the TypeScript compiler's own refactorings, so
every import moved with the code, and checked by the tests and two new snapshot tests.

| Was | Now |
| --- | --- |
| `src/shared/sim.ts`, 2,799 lines | 1,061 lines for the engine, plus `src/shared/sim/`: one function per part kind in `stamps/`, element types, tube tables, solvers, SPICE export, AC and noise, workbench measurements |
| `src/shared/tubephys.ts`, 2,263 lines | 695 lines for `physics()`, plus `src/shared/tubephys/`: constants, materials, design types, presets, microwave tubes, stage sweep |
| `src/app/circuit3d.ts`, 2,143 lines | 406 lines, plus `src/app/circuit3d/`: one builder per part kind in `parts/`, CRTs, wiring, tube lookups, mesh helpers |
| `src/app/schematic.ts`, 1,910 lines | 555 lines, plus `src/app/schematic/`: editor state, sheet, editing, inspector, files, 3D view, panels |
| `src/app/tools.ts`, 1,465 lines | 685 lines, plus `src/app/tools/`: shared state, exact-value changes, size overlay, ruler, value box, shelf |
| `src/app/ui.ts`, 1,179 lines | 192 lines, plus `src/app/ui/`: top bar, shelf, details panel, bottom bar, command bar |

The largest file is now about 1,250 lines (the sketcher, one class), and most of the next largest are data tables.

**Short names replaced.** About 1,300 one- and two-letter variables were named after their types (`c` → `circuit`,
`p` → `part`, `n` → `node`, `d` → `dialog`, `m` → `mesh`…), and 50 short top-level helpers given real names
(`currentCircuit`, `matrixOf`, `newMesh`, `makeGrid`, `softPlus`…). The simulator's element lists and types are
named too (`resistors`, `capacitors`, `CoupledWindings`, `TubeElement`…). Renames of local variables were checked by
building the app before and after: the minified output was identical.

What stays short on purpose: loop counters and coordinates (`i`, `j`, `x`, `y`), maths symbols that follow the
formula they implement, physical constants (`KB`, `VT`, `CL`) and event handlers' `e`.

**Fixes.** The desktop app could still fetch spell-check dictionaries from Google at start, because the 0.7.0 fix ran
too late. Every session is now set up as it's created, and three launches in a row made no outside connections.

**New tests.** `test/physics.ts` checks every preset tube design and the default coil against a snapshot of all their
figures; `test/build3d.ts` checks the 3D build of every part kind on every board. Both run in `npm test`.

## 0.7.0

**Faster on slow computers**

- Finished part meshes are kept between launches, so an unchanged design opens without being rebuilt. The mascot
  alone used to take about 14 seconds to build on every start.
- The starting design's meshes ship with the app, so the very first launch is fast too.
- A reopened design is loaded in one batch and drawn once, instead of part by part.
- Light graphics: no edge smoothing, normal sharpness and no shadows, about three times less drawing work. Chosen
  automatically when there's no graphics hardware or little memory. `graphics light`, `graphics full` or
  `graphics auto` in the command bar.
- Books reads PDFs in pieces as pages are shown, keeps one book open at a time, keeps one copy of the page text, and
  gives the memory back when its window closes. A zoomed page is capped at 12 million pixels.

Measured with the CPU slowed four times and no graphics hardware: first launch 24.8 s → 6.1 s, later launches
21.6 s → about 5 to 6 s, one frame of the 3D view 968 ms → 289 ms in light graphics.

**Fixes**

- The desktop app no longer contacts Google on start (Chromium's spell checker was fetching dictionaries).

**Easier to work on**

- All code laid out by Prettier (the built app was byte-for-byte the same afterwards).
- One-letter global names replaced with real ones by the compiler (`docStore`, `viewport`, `actions`,
  `circuitStore`, `sketcher`, `platform`, `THREE`, `replicad`…).
- Every exported function, type and constant has a doc comment.
- New: `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`, `tools/books/README.md`, `.editorconfig`.
- New scripts: `npm run check`, `format`, `perf`, `starter-meshes`, `package:folders`, `books`.
- The tube-book pipeline now lives in `tools/books` with project-relative paths, and rebuilds the shipped data
  exactly. Run on the fully read books it adds 11 more agreed values (heater and capacitance figures for the 6F5,
  6X5, 6A6 and others).
- Version control (git) from this release on.

## 0.6.0

- Books: search every page of your tube manuals and see the real scanned page from a tube, a circuit part or a cited
  value. On the desktop, a Books folder next to the program.
- Windows and Linux zips with the program and its Books folder inside one KittyKAD folder.
