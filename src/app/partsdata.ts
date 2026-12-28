// The parts library: everything besides vacuum tubes that turns up in valve-era and early solid-state parts lists.
// Each part: what it is, what it is used for, ratings and tolerances, how to identify it, how it fails, safety, and how the simulator should treat it.
// Figures are typical published values; individual makers differ.
export interface Part {
  n: string;
  cat: string;
  use: string;
  spec: [string, string][];
  tol?: string;
  id?: string;
  fail?: string;
  safe?: string;
  era?: string;
  sim?: string;
  aka?: string[];
}
/** Categories of the parts library. */
export const CATS: Record<string, string> = {
  res: 'Resistors',
  pot: 'Potentiometers and rheostats',
  cap: 'Capacitors',
  var: 'Variable capacitors',
  ind: 'Inductors and chokes',
  xfmr: 'Transformers',
  relay: 'Relays and stepping switches',
  merc: 'Mercury devices',
  gas: 'Neon and gas-filled devices',
  rect: 'Metal and semiconductor rectifiers',
  xtor: 'Transistors',
  diode: 'Diodes',
  lamp: 'Lamps, ballasts and regulators',
  crt: 'CRT and television parts',
  xtal: 'Crystals and resonators',
  meter: 'Meters',
  xdcr: 'Microphones, speakers and pickups',
  power: 'Vibrators, dynamotors and batteries',
  sw: 'Switches, fuses and sockets',
  mem: 'Early memory devices',
};
const partEntry = (cat: string, n: string, use: string, spec: [string, string][], more: Partial<Part> = {}): Part => ({
  n,
  cat,
  use,
  spec,
  ...more,
});
/** The parts library: everything besides tubes found in valve-era and early solid-state parts lists. */
export const PARTS: Part[] = [
  // ---------- resistors ----------
  partEntry(
    'res',
    'Carbon composition resistor',
    'General-purpose resistor of almost every valve-era set: grid leaks, plate loads, cathode bias, dividers',
    [
      ['Power', '1/4, 1/2, 1 and 2 W'],
      ['Range', '1 Ω to 22 MΩ'],
      ['Working voltage', '250 V (1/4 W) to 750 V (2 W)'],
      ['Noise', 'Higher than film types, rising with voltage across it'],
    ],
    {
      tol: '±5% (gold band), ±10% (silver), ±20% (no band)',
      id: 'Colour bands: first digit, second digit, multiplier, tolerance. Pre-1950s parts use body-end-dot: body colour = first digit, end = second digit, dot = multiplier',
      fail: 'Drifts high with age and damp, often 10 to 30%. High-value parts (over 100 kΩ) drift most. Cracks if overheated',
      era: '1920s to 1980s',
      sim: 'Resistor with tolerance and an ageing drift you can apply',
      aka: ['Allen-Bradley', 'Erie', 'IRC BT', 'dog bone'],
    },
  ),
  partEntry(
    'res',
    'Wirewound power resistor',
    'Supply droppers, cathode resistors of output stages, bleeders, heater droppers in AC/DC sets',
    [
      ['Power', '3 to 200 W'],
      ['Range', '0.1 Ω to about 100 kΩ'],
      ['Build', 'Nichrome or constantan wire on ceramic, vitreous enamel or cement coated'],
    ],
    {
      tol: '±1 to ±10%',
      id: 'Value usually printed; older vitreous types colour-coded',
      fail: 'Opens when a turn burns through; enamel crazes. Inductance can matter above audio',
      era: '1920s to now',
      sim: 'Resistor plus series inductance',
    },
  ),
  partEntry(
    'res',
    'Carbon film resistor',
    'Lower-noise replacement for carbon composition from the 1950s',
    [
      ['Power', '1/8 to 2 W'],
      ['Tempco', 'About −200 to −1000 ppm/°C'],
    ],
    { tol: '±2 to ±5%', id: 'Colour bands', fail: 'Fairly stable. Can open if pulsed hard', era: '1950s onward' },
  ),
  partEntry(
    'res',
    'Metal film resistor',
    'Precision dividers, meter multipliers, low-noise audio',
    [
      ['Power', '1/8 to 1 W'],
      ['Tempco', '±15 to ±100 ppm/°C'],
    ],
    { tol: '±0.1 to ±1%', id: 'Five colour bands', era: '1960s onward' },
  ),
  partEntry(
    'res',
    'Meter shunt and multiplier',
    'Precision resistors that turn a 1 mA movement into a voltmeter or ammeter',
    [['Typical', 'Manganin wire, ±0.1 to ±1%']],
    { tol: '±0.1 to ±1%', sim: 'R = (Vfull / Im) − Rm for a multiplier; R = Im Rm / (I − Im) for a shunt' },
  ),
  partEntry(
    'res',
    'Thermistor (NTC)',
    'Inrush limiting in series-heater sets, temperature sensing, bias stabilisation',
    [
      ['Cold resistance', 'Tens of ohms to megohms'],
      ['B value', '3000 to 4500 K'],
    ],
    { id: 'Disc or rod, value printed', sim: 'R(T) = R25 exp(B(1/T − 1/298))', era: '1930s onward' },
  ),
  partEntry(
    'res',
    'Silicon-carbide varistor (Thyrite)',
    'Surge arresters and spark suppression across relay coils and lines',
    [['Law', 'I ∝ V^n, n about 3 to 6']],
    { era: 'GE Thyrite, 1930s', sim: 'Power-law conductance' },
  ),
  // ---------- potentiometers ----------
  partEntry(
    'pot',
    'Carbon-track potentiometer',
    'Volume, tone and balance controls',
    [
      ['Tapers', 'Audio (log) or linear'],
      ['Power', '0.1 to 0.5 W'],
    ],
    {
      tol: '±20%',
      id: 'Older US: A = log, B = linear in some makers, reversed in others. Check the track',
      fail: 'Scratchy as the track wears; wiper lifts',
      sim: 'Two resistors joined at the wiper, set by the knob',
    },
  ),
  partEntry(
    'pot',
    'Wirewound rheostat',
    'Filament rheostats of 1920s battery sets, power and motor control',
    [
      ['Power', '2 to 300 W'],
      ['Range', '1 Ω to 50 kΩ'],
    ],
    { era: '1920s onward' },
  ),
  // ---------- capacitors ----------
  partEntry(
    'cap',
    'Paper capacitor (waxed or moulded)',
    'Coupling, bypass and filtering in sets up to the 1960s',
    [
      ['Range', '0.001 to 2 µF'],
      ['Voltage', '200 to 1600 V'],
    ],
    {
      tol: '±10 to ±20%',
      id: 'Printed tubular; moulded ones colour-banded (the Sprague "bumblebee")',
      fail: 'Leaks badly with age. A leaky coupling capacitor drags the next grid positive and can destroy the output tube. Replace them all in a restoration',
      era: '1920s to 1960s',
      sim: 'Capacitor with a leakage resistance you can lower to show the fault',
    },
  ),
  partEntry(
    'cap',
    'Paper-in-oil capacitor',
    'High-voltage filtering in transmitters and power supplies; motor run',
    [
      ['Range', '0.1 to 100 µF'],
      ['Voltage', 'Up to tens of kV'],
    ],
    {
      tol: '±10%',
      safe: 'Many made before 1979 contain PCB oil. Don’t open them; dispose of them as hazardous waste. Big ones hold a lethal charge: discharge before touching',
      era: '1920s to 1980s',
    },
  ),
  partEntry(
    'cap',
    'Silver mica capacitor',
    'Tuned circuits, oscillators, filters: anywhere stability matters',
    [
      ['Range', '1 pF to 10 nF'],
      ['Voltage', '300 to 500 V'],
      ['Tempco', 'About +30 ppm/°C'],
    ],
    {
      tol: '±1 to ±10%',
      id: 'JAN/EIA six-dot code: read the top row left to right, then the bottom row right to left',
      fail: 'Very stable. Silver migration can short old ones in damp',
      sim: 'Ideal capacitor, low loss',
    },
  ),
  partEntry(
    'cap',
    'Ceramic disc capacitor',
    'Bypassing, coupling at RF, temperature compensation',
    [
      ['Range', '1 pF to 0.1 µF'],
      ['Voltage', '50 V to 6 kV'],
      ['Dielectrics', 'NP0 (stable), N750 (compensating), Z5U and Y5V (high value, unstable)'],
    ],
    {
      tol: 'NP0 ±5%; Z5U +80/−20%',
      id: 'Value printed or colour dots; the tempco is the first band',
      fail: 'Z5U values fall with voltage and temperature',
      era: '1940s onward',
    },
  ),
  partEntry(
    'cap',
    'Aluminium electrolytic',
    'Supply filtering, cathode bypass, coupling in transistor gear',
    [
      ['Range', '1 to 10 000 µF'],
      ['Voltage', '6 to 600 V'],
      ['Can types', 'Multi-section cans such as 40+40+20 µF 450 V'],
    ],
    {
      tol: '−20/+80% (older), ±20%',
      id: 'Value and voltage printed. Polarity marked',
      fail: 'Dries out (value drops, ESR rises). After years in storage the oxide must be re-formed by bringing voltage up slowly through a resistor',
      safe: 'Reversed or over-voltage parts can burst',
      era: '1930s onward',
      sim: 'Capacitor plus ESR and leakage',
    },
  ),
  partEntry(
    'cap',
    'Wet electrolytic',
    'Supply filtering in 1930s sets; liquid electrolyte in a can',
    [['Voltage', 'Up to about 500 V']],
    { fail: 'Electrolyte dries; can leak', era: '1930s' },
  ),
  partEntry(
    'cap',
    'Tantalum capacitor',
    'Compact, stable filtering and coupling in solid-state gear',
    [
      ['Range', '0.1 to 470 µF'],
      ['Voltage', '2 to 50 V'],
    ],
    {
      tol: '±10 to ±20%',
      fail: 'Shorts, sometimes with fire, if over-voltaged or reverse-biased',
      era: '1950s onward',
    },
  ),
  partEntry(
    'cap',
    'Leyden jar',
    'Early capacitor of spark transmitters and induction-coil experiments',
    [['Typical', 'About 1 nF per jar, tens of kV']],
    { era: '1745 to the 1910s', sim: 'C = ε₀ εr A / d' },
  ),
  // ---------- variable capacitors ----------
  partEntry(
    'var',
    'Air variable capacitor',
    'Tuning in receivers and transmitters',
    [
      ['Broadcast gang', '10 to 365 pF per section'],
      ['Shortwave', '15 to 140 pF'],
      ['Types', 'Single, ganged, split-stator, butterfly, differential'],
    ],
    {
      id: 'Count plates; plate spacing sets the voltage rating',
      fail: 'Bent plates short; dirty wiper is noisy',
      sim: 'Capacitor set by the dial; the plate shape gives straight-line capacitance, wavelength or frequency',
    },
  ),
  partEntry(
    'var',
    'Vacuum variable capacitor',
    'Transmitter tank circuits and antenna tuners',
    [
      ['Range', '5 to 3000 pF'],
      ['Voltage', '3 to 30 kV'],
    ],
    { era: 'Jennings, 1940s onward' },
  ),
  partEntry(
    'var',
    'Compression trimmer (mica)',
    'Alignment trimmers and padders in IF and RF stages',
    [['Range', '3 to 1000 pF']],
    { fail: 'Drifts; mica cracks' },
  ),
  // ---------- inductors ----------
  partEntry(
    'ind',
    'Filter choke',
    'Smooths rectified B+ in a choke-input or capacitor-input filter',
    [
      ['Typical', '5 to 30 H at 50 to 300 mA'],
      ['DC resistance', '50 to 500 Ω'],
    ],
    {
      fail: 'Shorted turns; insulation breaks down to the frame',
      sim: 'Inductor with DC resistance; inductance falls as DC rises (open the coil designer)',
    },
  ),
  partEntry(
    'ind',
    'Swinging choke',
    'Choke-input filters with varying load, such as class B and transmitter supplies',
    [['Typical', '20 H at 50 mA falling to 5 H at 300 mA']],
    { sim: 'Inductance that falls with current' },
  ),
  partEntry(
    'ind',
    'RF choke',
    'Keeps RF out of supply leads and plate feeds',
    [
      ['Typical', '2.5 mH pi-wound (National R-100), 1 mH'],
      ['Current', '100 to 500 mA'],
    ],
    { fail: 'Self-resonance where you least want it' },
  ),
  partEntry(
    'ind',
    'IF transformer',
    'The tuned coupling between IF stages: 455 kHz AM, 10.7 MHz FM, 4.5 MHz TV sound',
    [['Build', 'Two tuned coils in a can, slug or trimmer tuned']],
    {
      id: 'Colour of the leads (RMA): blue plate, red B+, green grid, black or white return',
      fail: 'Silver mica capacitors inside fail (the "white crumbly" fault)',
    },
  ),
  partEntry(
    'ind',
    'Spark coil (Ruhmkorff)',
    'High voltage for spark transmitters, X-ray tubes and demonstrations',
    [['Output', '10 to 300 kV, spark length up to tens of cm']],
    { era: '1850s to the 1920s', sim: 'Open the coil designer, induction coil shape' },
  ),
  partEntry(
    'ind',
    'Ignition coil',
    'Car ignition: a 12 V primary interrupted by points makes a 20 to 40 kV spark',
    [['Ratio', 'About 100:1']],
    { sim: 'Induction coil shape in the coil designer' },
  ),
  partEntry(
    'ind',
    'Loading coil',
    'Lengthens a short antenna electrically; telephone line loading (Pupin coil)',
    [['Telephone', '88 mH every 1830 m (H88 loading)']],
    { era: '1900 onward' },
  ),
  // ---------- transformers ----------
  partEntry(
    'xfmr',
    'Power transformer',
    'Steps mains to B+ high voltage, rectifier filament (5 V) and heater (6.3 V) windings',
    [['Typical', '350-0-350 V 100 mA, 5 V 3 A, 6.3 V 3 A']],
    {
      id: 'RMA colours: black primary, red HV with red-yellow centre tap, yellow rectifier filament, green heater',
      fail: 'Overheats if a rectifier or filter capacitor shorts. Smell of hot varnish',
      safe: 'The HV winding is lethal',
      sim: 'Ideal transformer plus winding resistance and leakage',
    },
  ),
  partEntry(
    'xfmr',
    'Output transformer',
    'Matches the high impedance of output tubes to a low-impedance loudspeaker',
    [
      ['Single-ended', '2.5 to 5 kΩ to 4, 8, 16 Ω, with an air gap'],
      ['Push-pull', '4 to 10 kΩ plate-to-plate'],
    ],
    {
      id: 'Blue plate, red B+ (centre tap), brown second plate; secondary taps marked',
      fail: 'Primary opens if a tube shorts; never run a tube amp without a load',
      sim: 'Ideal transformer, primary inductance and leakage set the bandwidth (coil designer, transformer shape)',
    },
  ),
  partEntry(
    'xfmr',
    'Interstage transformer',
    'Couples a driver to a push-pull or class A2/B grid',
    [['Ratio', '1:1 to 1:3']],
    {
      era: '1920s to 1940s, revived in boutique amps',
    },
  ),
  partEntry(
    'xfmr',
    'Microphone and line input transformer',
    'Balanced inputs, impedance matching, step-up for ribbon and moving-coil sources',
    [['Ratios', '1:10 for ribbon mics; 600:600 Ω line']],
    { id: 'Mu-metal can for hum shielding' },
  ),
  partEntry(
    'xfmr',
    'Variac (variable autotransformer)',
    'Brings old equipment up slowly; bench supplies',
    [['Range', '0 to 130 or 0 to 260 V']],
    { safe: 'Not isolated from the mains' },
  ),
  // ---------- relays ----------
  partEntry(
    'relay',
    'Telephone-type relay',
    'Switching in telephone exchanges, radar, computers and test sets',
    [
      ['Coil', '6 to 110 V DC, a few hundred to a few thousand ohms'],
      ['Contacts', 'Up to 12 springs, form A (make), B (break) and C (changeover)'],
    ],
    {
      id: 'Western Electric types E, U and Y; British Post Office 3000 and 600 types',
      fail: 'Contacts pit and stick; adjustment drifts',
      sim: 'Coil with pull-in and drop-out currents; contacts switch with a delay and bounce',
      aka: ['BPO 3000', 'Western Electric U type', 'Siemens flat relay'],
    },
  ),
  partEntry(
    'relay',
    'Stepping switch (uniselector, Strowger)',
    'Dial-telephone exchanges, counters, sequencers, early computing',
    [
      ['Positions', '10 to 25 per bank, several banks'],
      ['Coil', '24 to 50 V DC'],
    ],
    { era: 'Strowger 1891; used into the 1980s', sim: 'Advances one position per pulse' },
  ),
  partEntry(
    'relay',
    'Reed relay',
    'Fast, sealed low-level switching: test gear, telephone switching',
    [
      ['Contacts', 'Sealed in glass, about 0.5 A'],
      ['Speed', 'About 1 ms'],
    ],
    { era: 'Bell Labs, 1936' },
  ),
  partEntry(
    'relay',
    'Thermal time-delay relay',
    'Holds off B+ until tube heaters are warm',
    [
      ['Delay', '2 to 120 s'],
      ['Base', 'Octal or noval, like a tube'],
    ],
    { id: 'Amperite types: for example 115N030 = 115 V heater, normally open, 30 s', era: '1940s onward' },
  ),
  partEntry(
    'relay',
    'Vacuum relay',
    'Switches RF and high voltage in transmitters and antenna changeovers',
    [['Voltage', 'Up to tens of kV']],
    { era: 'Jennings, Kilovac' },
  ),
  partEntry(
    'relay',
    'Polarised relay',
    'Telegraph repeaters and sensitive DC detection, using a permanent magnet',
    [['Sensitivity', 'Down to microwatts']],
    { era: 'Telegraphy, 1850s onward' },
  ),
  partEntry(
    'relay',
    'Latching relay',
    'Holds its state without power: one pulse to set, one to reset',
    [['Types', 'Mechanical latch or magnetic']],
    {},
  ),
  partEntry(
    'relay',
    'Contactor',
    'Switches motors, heaters and transmitter HV',
    [['Contacts', '10 to hundreds of amps']],
    {},
  ),
  // ---------- mercury ----------
  partEntry(
    'merc',
    'Mercury tilt switch',
    'Thermostats (on a bimetal coil), level and tilt sensing, silent switching',
    [
      ['Rating', '0.5 to 10 A at line voltage'],
      ['Tilt', 'About 5 to 15° to change state'],
    ],
    {
      safe: 'Contains liquid mercury. Don’t break it. Recycle as hazardous waste',
      era: '1920s to 2000s',
      sim: 'Switch closed when the tilt passes the set angle',
    },
  ),
  partEntry(
    'merc',
    'Mercury-wetted relay',
    'Bounce-free, long-life switching in test gear and telephone switching',
    [
      ['Life', 'Billions of operations'],
      ['Mounting', 'Upright, within about 30°'],
    ],
    { id: 'Western Electric 275 types; C. P. Clare HG series', safe: 'Contains mercury', era: '1950s to 1990s' },
  ),
  partEntry(
    'merc',
    'Mercury-arc rectifier',
    'Big DC supplies for trams, railways, electrolysis and broadcast transmitters',
    [
      ['Arc drop', 'About 15 to 25 V, almost independent of current'],
      ['Current', 'Tens to thousands of amps'],
      ['Build', 'Glass bulb with a mercury pool cathode and several anodes, or a steel tank'],
    ],
    {
      safe: 'Mercury vapour; very high voltages; the arc gives off UV',
      era: 'Hewitt 1902; used into the 1970s',
      sim: 'Diode with a fixed arc drop that needs ignition',
    },
  ),
  partEntry(
    'merc',
    'Mercury-vapour rectifier tube',
    'Transmitter HV supplies: 866A, 872A, 83',
    [['Tube drop', 'About 15 V']],
    {
      id: 'See the Tube Lab',
      safe: 'Let the filament warm 30 s before HV; mount upright',
    },
  ),
  partEntry(
    'merc',
    'Mercury delay line',
    'Acoustic memory of early computers (EDSAC, UNIVAC I)',
    [['Delay', 'About 1 ms per 1.5 m of mercury']],
    { era: '1940s to 1950s' },
  ),
  partEntry(
    'merc',
    'Mercury cell (battery)',
    'Stable reference cells for meters, cameras and hearing aids',
    [['Voltage', '1.35 V, very flat discharge']],
    { safe: 'Contains mercury; banned in many places', era: '1940s to 1990s' },
  ),
  // ---------- gas ----------
  partEntry(
    'gas',
    'NE-2 neon lamp',
    'Pilot lights, relaxation oscillators, voltage indicators, logic and memory in early experiments',
    [
      ['Breakdown', 'About 65 V AC, 90 V DC'],
      ['Maintaining', 'About 60 V'],
      ['Current', '0.5 mA with 220 kΩ in series at 120 V AC'],
    ],
    {
      id: 'Wire-ended T-2 glass. NE-2H is the bright version: 1.9 mA, 30 kΩ',
      fail: 'Darkens and needs more volts with age; slow to strike in the dark',
      sim: 'Glow tube: off below breakdown, then holds near its maintaining voltage',
    },
  ),
  partEntry(
    'gas',
    'NE-51 neon lamp',
    'Panel pilot light on a bayonet base',
    [['Current', 'About 0.3 mA, with 220 kΩ at 120 V']],
    {},
  ),
  partEntry(
    'gas',
    'Argon glow lamp',
    'Ultraviolet glow indicators; the AR-1 and AR-4',
    [['Breakdown', 'About 135 V']],
    {},
  ),
  partEntry(
    'gas',
    'Gas discharge surge arrester',
    'Protects telephone lines and antenna inputs from lightning',
    [['Spark-over', '75 V to several kV']],
    { safe: 'Some older arresters and TR switches contain a small radioactive primer. Don’t break them' },
  ),
  partEntry(
    'gas',
    'Spark gap',
    'Spark transmitters, Tesla coils, overvoltage protection',
    [['Breakdown', 'About 3 kV per mm in dry air at sea level']],
    { era: '1890s onward' },
  ),
  partEntry(
    'gas',
    'TR and ATR switch tube',
    'Protects a radar receiver while the transmitter fires',
    [['Build', 'Gas-filled resonant cavity']],
    { era: '1940s radar' },
  ),
  partEntry(
    'gas',
    'Plasma ball and Geissler tube',
    'Demonstrations of gas discharge colours: neon red, argon violet, mercury blue, helium pink',
    [],
    { era: 'Geissler 1857' },
  ),
  // ---------- rectifiers ----------
  partEntry(
    'rect',
    'Selenium rectifier',
    'B+ rectifier in AC/DC sets, battery chargers, bias supplies',
    [
      ['Per plate', 'About 20 to 26 V RMS reverse, about 1 V forward'],
      ['Current', 'Set by plate area: about 50 mA per square inch'],
    ],
    {
      fail: 'Forward drop rises with age; finally burns',
      safe: 'A failing one gives off toxic, foul-smelling fumes. Ventilate the room and replace it with a silicon diode and a resistor',
      era: '1930s to 1960s',
      sim: 'Diode with a soft knee and series resistance',
    },
  ),
  partEntry(
    'rect',
    'Copper-oxide rectifier',
    'Meter rectifiers in multimeters, battery chargers',
    [['Per plate', 'About 6 to 8 V reverse']],
    { era: '1920s onward' },
  ),
  partEntry(
    'rect',
    'Tungar bulb',
    'Argon-filled rectifier for battery chargers',
    [['Current', '2 to 15 A at low voltage']],
    {
      era: '1910s to 1950s',
    },
  ),
  // ---------- diodes ----------
  partEntry(
    'diode',
    '1N34A germanium point-contact diode',
    'Detectors in crystal sets and FM ratio detectors; meter rectifiers',
    [
      ['Reverse', '60 V'],
      ['Forward', 'About 0.3 V at 1 mA'],
      ['Current', '50 mA'],
    ],
    { era: '1946 onward', sim: 'Diode, Is high and n about 1.3' },
  ),
  partEntry(
    'diode',
    'Cat’s whisker crystal detector',
    'The first radio detectors: galena, carborundum, silicon',
    [['Adjust', 'Find a sensitive spot with the whisker']],
    { era: '1906 to the 1920s' },
  ),
  partEntry(
    'diode',
    '1N4007 silicon rectifier',
    'Modern drop-in for tube and selenium rectifiers',
    [
      ['Reverse', '1000 V'],
      ['Forward', '1.1 V max at 1 A'],
      ['Current', '1 A average, 30 A surge'],
    ],
    { sim: 'Silicon diode' },
  ),
  partEntry(
    'diode',
    'Zener diode',
    'Voltage reference and regulation; replaces gas regulators',
    [
      ['Range', '2.4 to 200 V'],
      ['Power', '0.4 to 50 W'],
    ],
    { era: '1950s onward' },
  ),
  partEntry(
    'diode',
    'Tunnel diode',
    'Microwave oscillators and very fast switches',
    [['Feature', 'Negative resistance region']],
    { era: 'Esaki, 1957' },
  ),
  // ---------- transistors ----------
  partEntry(
    'xtor',
    'CK722',
    'The first transistor sold to hobbyists: hearing aids and kits',
    [
      ['Type', 'PNP germanium junction'],
      ['Gain', 'β about 12 to 40'],
    ],
    { era: 'Raytheon, 1953' },
  ),
  partEntry(
    'xtor',
    '2N107',
    'GE’s hobbyist audio transistor',
    [
      ['Type', 'PNP germanium'],
      ['Collector', '−6 V, 10 mA'],
      ['Gain', 'β about 20'],
    ],
    { era: '1955' },
  ),
  partEntry(
    'xtor',
    'OC71',
    'Mullard audio amplifier transistor',
    [
      ['Type', 'PNP germanium'],
      ['Collector', '−30 V, 10 mA'],
      ['Gain', 'β about 47'],
    ],
    { era: '1954' },
  ),
  partEntry(
    'xtor',
    'OC44 / OC45',
    'Mullard RF and IF transistors of early pocket radios',
    [['Type', 'PNP germanium alloy']],
    {},
  ),
  partEntry(
    'xtor',
    'AC128',
    'Germanium output and the Fuzz Face pedal',
    [
      ['Type', 'PNP germanium'],
      ['Collector', '−32 V, 1 A'],
      ['Gain', 'β about 60 to 175'],
    ],
    { fail: 'Leakage rises with heat: germanium gear changes with temperature' },
  ),
  partEntry(
    'xtor',
    '2N404',
    'Germanium switching transistor of early computers',
    [
      ['Type', 'PNP germanium'],
      ['Collector', '−24 V, 100 mA'],
    ],
    {},
  ),
  partEntry('xtor', '2N1305', 'Germanium switching for logic', [['Type', 'PNP germanium']], {}),
  partEntry(
    'xtor',
    '2N2222A',
    'General-purpose small-signal switch and amplifier',
    [
      ['Type', 'NPN silicon'],
      ['Collector', '40 V, 600 mA'],
      ['Gain', 'β 100 to 300'],
    ],
    { era: '1962 onward', sim: 'Ebers-Moll or Gummel-Poon model' },
  ),
  partEntry(
    'xtor',
    '2N3055',
    'Power output and series regulators',
    [
      ['Type', 'NPN silicon'],
      ['Collector', '60 V, 15 A, 115 W'],
    ],
    { era: '1960s onward' },
  ),
  partEntry(
    'xtor',
    '2N5457 JFET',
    'High-impedance inputs; behaves much like a pentode',
    [
      ['Type', 'N-channel JFET'],
      ['Idss', '1 to 5 mA'],
    ],
    {},
  ),
  // ---------- lamps and regulators ----------
  partEntry('lamp', '#47 pilot lamp', 'Dial lights', [['Rating', '6.3 V 0.15 A, bayonet']], {}),
  partEntry('lamp', '#44 pilot lamp', 'Dial lights', [['Rating', '6.3 V 0.25 A, bayonet']], {}),
  partEntry(
    'lamp',
    'Ballast tube',
    'Drops series-heater voltage in AC/DC sets; current regulator',
    [['Build', 'Iron wire in hydrogen, in a tube envelope']],
    { id: 'Amperite and RMA numbered types', era: '1930s to 1940s' },
  ),
  partEntry(
    'lamp',
    'Barretter',
    'Current regulator for valve heaters and early TV; also an RF power sensor',
    [['Build', 'Iron filament in hydrogen']],
    {},
  ),
  // ---------- CRT and TV ----------
  partEntry(
    'crt',
    'Flyback (horizontal output) transformer',
    'Makes the CRT’s high voltage and horizontal sweep',
    [
      ['Frequency', '15 750 Hz (525-line) or 10 125 Hz (405-line)'],
      ['Output', '10 to 25 kV'],
    ],
    {
      safe: 'The CRT holds its charge for days. Discharge the anode to the chassis with a grounding probe before touching',
      sim: 'Coil designer, transformer shape',
    },
  ),
  partEntry(
    'crt',
    'Deflection yoke',
    'Saddle or toroidal coils round the CRT neck that steer the beam',
    [['Typical', 'Horizontal a few mH, vertical tens of mH']],
    { sim: 'Coil designer, yoke shape' },
  ),
  partEntry(
    'crt',
    'Focus coil',
    'Electromagnetic focusing of early TV picture tubes',
    [['Typical', 'Hundreds of ohms, tens of mA']],
    { era: '1940s TV' },
  ),
  partEntry('crt', 'Ion trap magnet', 'Keeps heavy ions from burning a brown spot in early picture tubes', [], {
    era: '1940s to early 1950s',
  }),
  partEntry('crt', 'Width and linearity coils', 'Adjustable inductors that set picture width and straightness', [], {}),
  partEntry(
    'crt',
    'Oscilloscope deflection plates',
    'Electrostatic deflection in instrument CRTs',
    [['Sensitivity', 'About 20 to 100 V per cm']],
    { sim: 'y = L l Vd / (2 d Va)' },
  ),
  // ---------- crystals ----------
  partEntry(
    'xtal',
    'FT-243 quartz crystal',
    'The WWII crystal holder: transmitter and receiver frequency control',
    [
      ['Range', '1 to 20 MHz'],
      ['Stability', 'About ±0.01%'],
    ],
    {
      id: 'Frequency stamped on the holder; can be ground or etched to move it',
      era: '1940s',
      sim: 'Butterworth-Van Dyke model: series RLC with a parallel capacitance',
    },
  ),
  partEntry(
    'xtal',
    'Tuning fork and quartz oscillator',
    'Frequency standards for labs',
    [['Stability', 'Parts per million and better']],
    {},
  ),
  // ---------- meters ----------
  partEntry(
    'meter',
    'Moving-coil meter (D’Arsonval)',
    'The panel meter of nearly all test gear',
    [['Typical', '0 to 1 mA, 50 to 100 Ω coil']],
    { tol: '±2% of full scale', sim: 'Resistor that shows the current' },
  ),
  partEntry('meter', 'Moving-iron meter', 'AC current and voltage on power panels', [], {}),
  partEntry('meter', 'Thermocouple RF ammeter', 'Measures RF current into an antenna', [], {}),
  partEntry('meter', 'VTVM probe', 'High-impedance measurement: 11 MΩ input', [], {
    sim: 'See the Tube Lab, instrumentation',
  }),
  // ---------- transducers ----------
  partEntry(
    'xdcr',
    'Field-coil loudspeaker',
    'Electrodynamic speaker of 1930s and 40s sets. Its field coil often doubles as the B+ filter choke',
    [
      ['Field', '500 to 2500 Ω'],
      ['Voice coil', '2 to 16 Ω'],
    ],
    { sim: 'Field coil is an inductor and resistor in the supply' },
  ),
  partEntry(
    'xdcr',
    'Permanent-magnet loudspeaker',
    'Alnico and later ferrite speakers',
    [['Impedance', '3.2, 4, 8, 16 Ω']],
    {},
  ),
  partEntry('xdcr', 'Carbon microphone', 'Telephones and early broadcast; needs a DC bias current', [], {
    era: '1878 onward',
  }),
  partEntry('xdcr', 'Crystal microphone and pickup', 'Rochelle-salt element with high output', [], {
    fail: 'Ruined by heat and humidity',
  }),
  partEntry(
    'xdcr',
    'Ribbon microphone',
    'Broadcast and studio, such as the RCA 44 and 77',
    [['Output', 'Very low; needs a step-up transformer']],
    { fail: 'A puff of air or phantom power can stretch the ribbon' },
  ),
  // ---------- power ----------
  partEntry(
    'power',
    'Vibrator',
    'Chops 6 or 12 V DC so a transformer can make B+ in car and portable radios',
    [
      ['Rate', 'About 115 Hz'],
      ['Types', 'Synchronous (rectifies too) and non-synchronous'],
    ],
    { fail: 'Contacts weld or wear; the buffer capacitor fails', era: '1930s to 1950s' },
  ),
  partEntry(
    'power',
    'Dynamotor',
    'Rotary converter for mobile and aircraft transmitters',
    [['Typical', '12 or 28 V in, 250 to 1000 V out']],
    {},
  ),
  partEntry(
    'power',
    'A, B and C batteries',
    'Filament (A), plate (B, 45 to 90 V) and grid-bias (C) batteries of early sets',
    [],
    { era: '1920s' },
  ),
  // ---------- switches ----------
  partEntry(
    'sw',
    'Wafer rotary switch',
    'Band switching and range selection',
    [['Build', 'Phenolic or ceramic wafers, shorting or non-shorting']],
    {},
  ),
  partEntry('sw', 'Tube sockets', 'UX4, octal, loctal, noval, 7-pin miniature, compactron and more', [], {
    id: 'See each tube’s base in the Tube Lab',
  }),
  // ---------- memory ----------
  partEntry('mem', 'Williams tube', 'CRT memory of early computers', [['Capacity', '1024 to 2048 bits']], {
    era: '1947',
  }),
  partEntry(
    'mem',
    'Magnetic core memory',
    'Ferrite rings threaded with wires; memory from the 1950s to the 1970s',
    [['Cycle', 'Down to about 1 µs']],
    {},
  ),
];
