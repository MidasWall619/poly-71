// The tube catalogue. One line per type:
// name | also sold as | structure | job | grade | base | heater V/A | max plate V | max plate W | typical mu, gm (mA/V), rp (kΩ) | notes
// Structure: D diode, DD twin diode, T triode, TT twin triode, P pentode, BT beam tetrode, TP triode-pentode, DT diode-triode, DDT twin diode-triode,
//   DDP twin diode-pentode, H heptode/hexode converter, TH triode-heptode/hexode, GR gas regulator, GTY gas thyratron, VTY vacuum thyratron, IND tuning eye,
//   NX nixie, DK dekatron, VFD, CRT, PT phototube, PMT photomultiplier, CAM camera tube, GM Geiger-Müller, KL klystron, MAG magnetron, TWT travelling wave,
//   EM electrometer, NOI noise diode, BAL ballast, KRY krytron, IGN ignitron, BD beam deflection, NUV nuvistor triode, TTET twin tetrode
// Job: bc broadcast transmitter, xray X-ray generation, heat RF and microwave heating, accel accelerators and fusion, pre audio preamp, pow audio power, rf RF/IF amplifier, conv converter/mixer, det detector, rect rectifier, defl TV deflection/damper,
//   reg voltage regulator/reference, sw switching and pulse, ind indicator/display, tx transmitting, uhf UHF and microwave, crt cathode ray display,
//   sense light and radiation sensing, comp computing, inst instrumentation and measurement, osc oscillator, video video amplifier
// Grade: c consumer, i industrial or premium long-life, m military or ruggedised, s scientific and laboratory
// Ratings are the published design-centre figures as commonly listed in tube manuals. Always check the maker's own sheet before running near a limit.
export const RAW = `
12AX7|ECC83,7025,5751,6681,CV4004,E83CC,6N4,ECC803S|TT|pre|c|Noval 9A|12.6/0.15 or 6.3/0.3|330|1.2|100,1.6,62.5|High-mu twin triode. The guitar and hi-fi preamp workhorse
12AT7|ECC81,6201,6679,CV4024,E81CC,6060|TT|rf|c|Noval 9A|12.6/0.15 or 6.3/0.3|300|2.5|60,5.5,10.9|High-mu twin triode for VHF amplifiers, mixers, phase inverters and reverb drivers
12AU7|ECC82,5814A,6189,CV4003,E82CC,6680,ECC802S|TT|pre|c|Noval 9A|12.6/0.15 or 6.3/0.3|330|2.75|17,2.2,7.7|Medium-mu twin triode. Drivers, cathode followers, phase inverters
12AY7|6072|TT|pre|i|Noval 9A|12.6/0.15 or 6.3/0.3|300|1.5|44,1.75,25|Low-noise medium-mu twin triode for microphone and phono stages
12AZ7|ECC814|TT|pre|c|Noval 9A|12.6/0.225 or 6.3/0.45|300|2.5|60,4.4,13.6|Like the 12AT7 with a stronger heater
12BH7A|12BH7|TT|pre|c|Noval 9A|12.6/0.3 or 6.3/0.6|300|3.5|16.5,3.1,5.3|Medium-mu twin triode for vertical deflection and drivers
12AV7|5965|TT|rf|c|Noval 9A|12.6/0.225 or 6.3/0.45|300|2.7|41,8.5,4.8|High-gm twin triode
5965|12AV7|TT|comp|i|Noval 9A|12.6/0.225 or 6.3/0.45|300|2.2|47,6,7.8|Computer-rated twin triode for flip-flops, long life with long cutoff
6DJ8|ECC88,6922,E88CC,6N23P,7DJ8,PCC88,CV2492|TT|rf|c|Noval 9AJ|6.3/0.365|130|1.5|33,12.5,2.6|Frame-grid twin triode for cascode VHF tuners. Loved in hi-fi
6922|E88CC,CV2492,6DJ8,6N23P-EV|TT|rf|i|Noval 9AJ|6.3/0.3|220|1.5|33,12.5,2.6|Premium long-life 6DJ8 for instruments
7308|E188CC|TT|rf|i|Noval 9AJ|6.3/0.335|220|1.65|32,12.5,2.6|Special-quality 6DJ8 for computers and instruments
6CG7|6FQ7|TT|pre|c|Noval 9AJ|6.3/0.6|330|3.5|20,2.6,7.7|The 6SN7's sections in a noval bulb
6SN7GT|6SN7,6SN7GTB,6SN7W,VT-231,CV1988,ECC32,6N8S|TT|pre|c|Octal 8BD|6.3/0.6|450|5|20,2.6,7.7|Medium-mu twin triode. Drivers, phase inverters, oscillators. Huge production
6SL7GT|6SL7,5691,6N9S,VT-229,CV569|TT|pre|c|Octal 8BD|6.3/0.3|275|1|70,1.6,44|High-mu twin triode, octal
6N1P|6N1P-EV,6N1P-VI|TT|pre|c|Noval|6.3/0.6|300|2.2|35,4.5,7.8|Soviet medium-mu twin triode
6N2P|6N2P-EV|TT|pre|c|Noval|6.3/0.34|300|1|97.5,2.25,43|Soviet high-mu twin triode, near a 12AX7 with a different pinout
6N3P|6N3P-E,2C51,5670,6185|TT|rf|m|Noval|6.3/0.35|300|1.5|36,6,6|Soviet copy of the 2C51/5670 twin triode
6N6P|6N6P-I|TT|pow|c|Noval|6.3/0.75|300|4.8|20,11,1.8|Soviet high-current twin triode. Small power stages and drivers
6N8S|6SN7|TT|pre|c|Octal|6.3/0.6|330|2.75|20.5,2.6,7.7|Soviet 6SN7
6N9S|6SL7|TT|pre|c|Octal|6.3/0.3|300|1.1|70,1.6,44|Soviet 6SL7
6N13S|6AS7|TT|reg|c|Octal|6.3/2.5|250|13|2.1,5.5,0.4|Soviet 6AS7 regulator twin triode
6N30P-DR||TT|pow|m|Noval|6.3/0.83|250|4|15,18,0.9|Soviet rugged high-current twin triode
6N16B||TT|rf|m|Subminiature flying leads|6.3/0.4|150|0.9|25,5,5|Soviet subminiature twin triode
6AS7G|6080,6N13S,A1834,ECC230|TT|reg|i|Octal 8BD|6.3/2.5|250|13|2,7,0.28|Low-mu twin power triode for series regulators and OTL amplifiers
6080|6AS7G,6080WA|TT|reg|i|Octal 8BD|6.3/2.5|250|13|2,7,0.28|Industrial 6AS7
6082||TT|reg|i|Octal 8BD|26.5/0.6|250|13|2,7,0.28|26.5 V heater 6AS7 for aircraft
5687||TT|sw|i|Noval 9H|12.6/0.45 or 6.3/0.9|330|4.2|17,11.5,1.5|Computer twin triode with strong current
6CA4|EZ81|D|rect|c|Noval 9M|6.3/1|500|0|||Full-wave rectifier, about 150 mA
ECC99||TT|pow|c|Noval|12.6/0.4 or 6.3/0.8|400|5|22,9.5,2.3|JJ twin power triode
ECC40||TT|pre|c|Rimlock|6.3/0.6|300|1.5|32,2.9,11|Rimlock twin triode
ECC85|6AQ8|TT|rf|c|Noval|6.3/0.435|300|2.5|57,6,9.7|FM tuner twin triode
ECC86|6GM8|TT|rf|c|Noval|6.3/0.33|30|0.5|14,2.6,5.4|Space-charge twin triode for 6-12 V car radios
ECC84|6CW7|TT|rf|c|Noval|6.3/0.335|180|1.5|24,6,4|Cascode VHF twin triode
ECC189|6ES8|TT|rf|c|Noval|6.3/0.365|130|1.8|33,12.5,2.6|Remote-cutoff frame-grid cascode twin triode
6BQ7A|6BZ7,6BS8|TT|rf|c|Noval 9AJ|6.3/0.4|250|2|38,6.4,5.9|Cascode TV tuner twin triode
6J6|ECC91,6J6WA,CV858|TT|rf|c|Miniature 7BF|6.3/0.45|300|1.5|38,5.3,7.1|Common-cathode VHF twin triode. Mixers, oscillators
2C51|5670,6N3P,396A|TT|rf|i|Miniature 8CJ|6.3/0.3|300|1.5|35,5.5,6.3|Long-life VHF twin triode from Western Electric
5670|2C51,6N3P,WE396A|TT|rf|i|Miniature|6.3/0.35|300|1.5|35,5.5,6.3|Ruggedised 2C51
6SC7||TT|pre|c|Octal 8S|6.3/0.3|250|1|70,1.6,53|Common-cathode high-mu twin triode
6F8G||TT|pre|c|Octal|6.3/0.6|250|2.5|20,2.6,7.7|Glass forerunner of the 6SN7
6C8G||TT|pre|c|Octal|6.3/0.3|250|1|36,2.6,22.5|
53|6A6|TT|pow|c|7-pin|2.5/2|300|5|35,3.2,11|Class B twin triode for battery-era radios
6N7|6N7G|TT|pow|c|Octal|6.3/0.8|300|5|35,3.2,11|Class B twin triode
19|1J6G|TT|pow|c|6-pin|2/0.26|135|0|||Battery class B twin triode
12AT6||DDT|det|c|Miniature 7BT|12.6/0.15|330|0.5|70,1.2,58|Twin diode-triode for AM detection and first audio
6AT6|EBC90|DDT|det|c|Miniature 7BT|6.3/0.3|330|0.5|70,1.2,58|Twin diode-triode
6AV6|EBC91|DDT|det|c|Miniature 7BT|6.3/0.3|330|0.5|100,1.6,62.5|High-mu twin diode-triode, a 12AX7 section with detector diodes
12AV6||DDT|det|c|Miniature 7BT|12.6/0.15|330|0.5|100,1.6,62.5|All American Five detector and first audio
6SQ7|6SQ7GT|DDT|det|c|Octal 8Q|6.3/0.3|250|0.5|100,1.1,91|Octal twin diode high-mu triode
6Q7|6Q7G|DDT|det|c|Octal|6.3/0.3|250|0.5|70,1.2,58|
75||DDT|det|c|6-pin|6.3/0.3|250|0.5|100,1.1,91|
EBC81|6BD7|DDT|det|c|Noval|6.3/0.23|250|0.5|70,1.2,58|
EABC80|6AK8,6T8|DDT|det|c|Noval|6.3/0.45|300|1|70,1.6,44|Triple diode-triode for AM/FM receivers
6AL5|EB91,D77,6EB5,5726,6097|DD|det|c|Miniature 6BT|6.3/0.3|420|0|||Twin diode for FM ratio detectors and clamps
6H6|6H6GT,EB34,D63|DD|det|c|Octal 7Q|6.3/0.3|420|0|||Octal twin diode
5726|6AL5W|DD|det|m|Miniature 6BT|6.3/0.3|420|0|||Ruggedised 6AL5
6C4|EC90,6100,CV133|T|rf|c|Miniature 6BG|6.3/0.15|300|3.5|17,2.2,7.7|One half of a 12AU7 in a 7-pin bulb
6AB4|EC92|T|rf|c|Miniature 5CE|6.3/0.15|300|2.5|60,5.5,10.9|One half of a 12AT7
6J4|6J4WA|T|uhf|c|Miniature 7BQ|6.3/0.4|150|2.5|55,12,4.5|Grounded-grid UHF triode
6AF4A|6DZ4|T|uhf|c|Miniature 7DK|6.3/0.225|150|2|15,6.6,2.3|UHF oscillator triode for TV tuners
6CW4|7586|NUV|rf|c|Nuvistor 12AQ|6.3/0.135|135|1|65,12.5,5.4|High-mu nuvistor triode for TV tuners
7586||NUV|rf|i|Nuvistor 12AQ|6.3/0.135|250|1|35,11.5,3|Medium-mu nuvistor triode for instruments
7895||NUV|rf|i|Nuvistor 12AQ|6.3/0.135|110|1|64,9.4,6.8|High-mu nuvistor triode
8056||NUV|rf|i|Nuvistor|6.3/0.135|110|1|12.5,10,1.25|Low-voltage nuvistor triode
13CW4||NUV|rf|c|Nuvistor 12AQ|13.5/0.06|135|1|65,12.5,5.4|Series-heater 6CW4
7587||NUV|rf|i|Nuvistor tetrode 12AS|6.3/0.15|110|1.6|0,10.6,0|Sharp-cutoff nuvistor tetrode
6S45P|6S45P-E|T|rf|m|Noval|6.3/0.44|150|7.8|52,45,1.2|Soviet very high transconductance triode
6S3P|6S3P-EV|T|uhf|m|Noval|6.3/0.3|150|2.2|50,19.5,2.6|Soviet high-gm triode
6S4P||T|uhf|m|Noval|6.3/0.3|150|2.2|60,19.5,3|
6C45P|6S45P|T|rf|m|Noval|6.3/0.44|150|7.8|52,45,1.2|Common spelling of the Soviet 6S45P
6S33S|6C33C,6C33C-B|TT|reg|m|Octal-like 11-pin|12.6/3.3 or 6.3/6.6|450|60|2.7,40,0.08|Huge Soviet regulator twin triode, loved for OTL amps
6C33C|6S33S,6C33C-B|TT|reg|m|11-pin|12.6/3.3 or 6.3/6.6|450|60|2.7,40,0.08|Soviet MiG-25 era regulator triode
6S41S||T|pow|c|Octal|6.3/2.5|250|25|3.6,16,0.23|Soviet power triode
6S19P||T|reg|m|Noval|6.3/1|350|11|2.4,7.5,0.42|Soviet regulator triode
2A3|6A3,6B4G|T|pow|c|4-pin UX4|2.5/2.5|300|15|4.2,5.25,0.8|Directly heated audio power triode, the single-ended classic
6B4G|2A3|T|pow|c|Octal 5S|6.3/1|325|15|4.2,5.25,0.8|2A3 with a 6.3 V filament on an octal base
300B|WE300B,VT-300B|T|pow|i|4-pin UX4|5/1.2|450|36|3.85,5.5,0.7|Western Electric's directly heated power triode for theatre and telephone amplifiers
45||T|pow|c|4-pin UX4|2.5/1.5|275|10|3.5,2.2,1.6|Directly heated triode from 1929 radios
71A|71|T|pow|c|4-pin UX4|5/0.25|180|5|3,1.7,1.75|Early output triode
50||T|pow|c|4-pin UX4|7.5/1.25|450|25|3.8,2.1,1.8|Directly heated power triode of 1929 radios
10|VT-25|T|pow|c|4-pin UX4|7.5/1.25|425|15|8,1.33,6|Classic power triode, also a transmitting oscillator
211|VT-4C|T|tx|m|Jumbo 4-pin|10/3.25|1250|100|12,3.1,3.8|Thoriated filament transmitting triode used in SE audio
845||T|pow|c|Jumbo 4-pin|10/3.25|1250|100|5.3,3.1,1.7|Low-mu power triode for big audio and modulators
805||T|tx|c|Jumbo 4-pin|10/3.25|1500|125|50,0,0|Zero-bias class B modulator triode
811A|811|T|tx|c|4-pin UX4|6.3/4|1500|65|160,0,0|Zero-bias triode, famous in amateur linear amplifiers
572B|T160L|T|tx|c|4-pin UX4|6.3/4|2750|160|170,0,0|Zero-bias high-mu triode for HF linear amplifiers
3-500Z|8802|T|tx|c|Giant 5-pin|5/14.5|4000|500|160,0,0|Eimac high-mu zero-bias power triode
3-1000Z|8164|T|tx|c|Giant 5-pin|7.5/21.3|3000|1000|200,0,0|
8877|3CX1500A7|T|tx|c|Ceramic, special|5/10|4000|1500|200,0,0|Ceramic grounded-grid triode, forced air
3CX100A5|7289,2C39A|T|uhf|m|Disk seal|6/1.05|1000|100|100,22,0|Planar ceramic UHF triode
2C39A|2C39,7289,3CX100A5|T|uhf|m|Lighthouse disk seal|6.3/1|1000|100|100,22,0|Disk-seal UHF triode
2C40||T|uhf|m|Lighthouse disk seal|6.3/0.75|500|6.5|36,4.8,0|Lighthouse triode, to 3.3 GHz
2C43||T|uhf|m|Lighthouse disk seal|6.3/0.9|500|12|48,6.5,0|Lighthouse triode for pulse oscillators
416B||T|uhf|i|Planar disk seal|6.3/0.75|400|14|250,50,5|Bell planar triode for microwave relay, among the highest gm ever made
955||T|uhf|c|Acorn 5-pin|6.3/0.15|250|1.6|25,2,12.5|Acorn triode to about 600 MHz
954||P|uhf|c|Acorn 5-pin|6.3/0.15|250|1|0,1.4,1500|Acorn sharp-cutoff pentode
956||P|uhf|c|Acorn 5-pin|6.3/0.15|250|1|0,1.8,800|Acorn remote-cutoff pentode
1S4||P|pow|c|Miniature|1.4/0.1|90|0|||Battery output pentode
6L6GC|6L6,6L6G,6L6GB,6L6WGC,5881,KT66,7581,EL37,CV1947|BT|pow|c|Octal 7AC|6.3/0.9|500|30|0,6,22.5|The classic beam power tube. Fender, Marshall and countless PA amps
6L6|6L6G,6L6GA,6L6GB,6L6GC|BT|pow|c|Octal 7AC|6.3/0.9|360|19|0,6,22.5|Original 1936 metal beam tetrode
5881|6L6WGB,6L6WGA|BT|pow|i|Octal 7AC|6.3/0.9|400|23|0,6,22.5|Industrial and military 6L6
7581A|7581|BT|pow|i|Octal 7AC|6.3/0.9|500|35|0,6.6,22.5|Hard-working 6L6 for organ and PA amps
KT66|6L6GC|BT|pow|c|Octal|6.3/1.3|500|25|0,7,22.5|GEC's kinkless tetrode. Leak, Quad, early Marshall
KT88|6550|BT|pow|c|Octal|6.3/1.6|800|42|0,11.5,12|Big GEC beam tetrode for hi-fi power amps
6550|6550A,KT88,KT90|BT|pow|c|Octal 7S|6.3/1.6|600|42|0,11,15|Tung-Sol beam power tube for big hi-fi and bass amps
KT77||BT|pow|c|Octal|6.3/1.4|800|25|0,10.5,23|EL34-like beam tetrode
KT120||BT|pow|c|Octal|6.3/1.8|850|60|0,12,0|Modern high-power KT88 follower
KT150||BT|pow|c|Octal|6.3/2|850|70|0,12,0|Modern egg-shaped high-power tetrode
EL34|6CA7,KT77,CV1741,E34L,6P27S|P|pow|c|Octal 8ET|6.3/1.5|800|25|11,11,15|Power pentode of the British sound: Marshall, Hiwatt, Leak
6CA7|EL34|P|pow|c|Octal 8ET|6.3/1.5|800|25|11,11,15|American name for the EL34
EL84|6BQ5,6P14P,7189,7320,E84L|P|pow|c|Noval 9CV|6.3/0.76|300|12|19,11.3,38|Small power pentode. Vox AC30, record players, small hi-fi
6BQ5|EL84|P|pow|c|Noval 9CV|6.3/0.76|300|12|19,11.3,38|American name for the EL84
7189|7189A,EL84|P|pow|c|Noval 9CV|6.3/0.76|400|13.2|19,11.3,38|Higher-voltage EL84
6P14P|EL84|P|pow|c|Noval|6.3/0.76|300|12|19,11.3,38|Soviet EL84
6P14P-EV||P|pow|m|Noval|6.3/0.76|300|12|19,11.3,38|Soviet rugged long-life EL84
EL86|6CW5|P|pow|c|Noval|6.3/0.76|250|12|0,10,0|High-current pentode for transformerless output
EL81|6CJ6|P|defl|c|Noval|6.3/1.05|250|8|0,6,0|Horizontal output pentode
EL509|6KG6|BT|defl|c|Magnoval|6.3/2|7000|30|0,0,0|TV line output tube, also used in audio
EL500|6GB5|BT|defl|c|Magnoval|6.3/1.38|7000|12|0,14,0|TV horizontal output
EL36|6CM5|BT|defl|c|Octal|6.3/1.25|7000|12|0,14,0|TV horizontal output
EL37||P|pow|c|Octal|6.3/1.4|800|25|0,11,0|British power pentode
EL3N|EL3|P|pow|c|Side contact|6.3/0.9|250|9|0,9,0|Pre-war European output pentode
EL41|6CK5|P|pow|c|Rimlock|6.3/0.71|250|9|0,10,0|Rimlock output pentode
EL95|6DL5|P|pow|c|Miniature|6.3/0.2|250|6|0,5,0|Low-power output pentode
6V6GT|6V6,6V6G,6V6GTA,6P6S,CV511|BT|pow|c|Octal 7AC|6.3/0.45|350|14|0,4.1,50|Beam power tube of the Fender Champ and Deluxe and many radios
6V6|6V6G,6V6GT|BT|pow|c|Octal 7AC|6.3/0.45|315|12|0,4.1,50|Original metal 6V6
6P6S|6V6|BT|pow|c|Octal|6.3/0.45|350|13.2|0,4.1,50|Soviet 6V6
6AQ5|6AQ5A,6005,6095,6P1P,EL90|BT|pow|c|Miniature 7BZ|6.3/0.45|275|12|0,4.1,52|6V6 in a 7-pin miniature bulb
6005|6AQ5W|BT|pow|m|Miniature 7BZ|6.3/0.45|275|12|0,4.1,52|Ruggedised 6AQ5
6P1P|6AQ5|BT|pow|c|Noval|6.3/0.5|250|12|0,4.9,0|Soviet output tetrode, close to a 6AQ5 in a noval base
6F6|6F6G,6F6GT|P|pow|c|Octal 7S|6.3/0.7|375|11|0,2.5,78|Power pentode from 1935
42|6F6|P|pow|c|6-pin|6.3/0.7|315|11|0,2.5,78|
6K6GT|6K6|P|pow|c|Octal|6.3/0.4|315|8.5|0,2.3,90|Small power pentode
41|6K6|P|pow|c|6-pin|6.3/0.4|250|8.5|0,2.2,68|
47||P|pow|c|5-pin|2.5/1.75|250|0|0,2.5,60|Early directly heated output pentode
2A5||P|pow|c|6-pin|2.5/1.75|315|11|0,2.5,78|
6Y6G|6Y6GT|BT|pow|c|Octal|6.3/1.25|200|12.5|0,7,18|Low-voltage, high-current beam power
25L6GT|25L6|BT|pow|c|Octal 7AC|25/0.3|200|10|0,8,0|Series-heater output tube
50L6GT||BT|pow|c|Octal 7AC|50/0.15|200|10|0,9.5,0|AC/DC radio output
50C5|50B5|BT|pow|c|Miniature 7CV|50/0.15|135|5.5|0,7.5,0|The output tube of the All American Five radio
35C5||BT|pow|c|Miniature 7CV|35/0.15|135|5.5|0,5.8,0|Series-heater output tube
6CM6||BT|pow|c|Noval|6.3/0.45|315|12|0,4.1,0|
6973||BT|pow|c|Noval|6.3/0.45|440|12|0,4.8,0|Noval beam power used in organs and small hi-fi
7868||P|pow|c|Novar|6.3/0.8|550|19|0,10.2,0|Novar power pentode
7591A|7591|BT|pow|c|Octal|6.3/0.8|550|19|0,10.2,29|Fisher and Ampeg output tube
6CZ5||BT|pow|c|Noval|6.3/0.45|350|12|0,6,0|
6GW6|6DQ6|BT|defl|c|Octal|6.3/1.2|770|17.5|0,8,0|Horizontal output
6DQ6B|6DQ6A,6GW6|BT|defl|c|Octal|6.3/1.2|770|18|0,7.3,0|TV horizontal output, also seen in amps
6146B|8298A,6146,6146A,QE05/40|BT|tx|c|Octal 7CK|6.3/1.125|750|35|4.5,7,0|Transmitting beam tetrode, top cap. The amateur radio favourite
6146W|7212|BT|tx|m|Octal 7CK|6.3/1.25|750|35|4.5,7,0|Military 6146
807|5933,QE06/40,VT-100,ATS25,HY61,CV124|BT|tx|m|5-pin UX5 top cap|6.3/0.9|750|30|0,6,0|Wartime transmitting beam tetrode
1625|807|BT|tx|m|7-pin|12.6/0.45|750|30|0,6,0|12.6 V 807 for aircraft transmitters
1619||BT|tx|m|Octal|2.5/2|400|11|0,3.9,0|Filament beam tetrode for wartime transmitters
6L6GA|6L6|BT|pow|c|Octal|6.3/0.9|360|19|0,6,22.5|Smaller glass 6L6
2E26||BT|tx|c|Octal|6.3/0.8|600|12.5|0,3.5,0|VHF mobile transmitting tetrode
5763||P|tx|c|Noval|6.0/0.75|350|12|0,6,0|VHF driver pentode
QQE03/12|6360|TTET|tx|c|Noval|6.3/0.82 or 12.6/0.41|300|2x2.5|0,0,0|Twin tetrode for VHF transmitters
QQE06/40|5894|TTET|tx|c|Septar 7-pin|6.3/1.8 or 12.6/0.9|600|2x20|0,0,0|Twin tetrode to 500 MHz
829B|3E29|TTET|tx|m|Septar|6.3/2.25 or 12.6/1.125|750|40|0,0,0|Twin beam tetrode for radar and VHF
4-65A|8165|BT|tx|c|Giant 5-pin|6/3.5|3000|65|0,4,0|Eimac glass radial-beam tetrode
4-125A|4D21,6155|BT|tx|c|Giant 5-pin|5/6.5|3000|125|5.2,2.45,0|Eimac glass tetrode for broadcast
4-250A|5D22,6156|BT|tx|c|Giant 5-pin|5/14.5|4000|250|5.1,4,0|
4-400A|8438|BT|tx|c|Giant 5-pin|5/14.5|4000|400|0,0,0|
4-1000A|8166|BT|tx|c|Giant 5-pin|7.5/21|6000|1000|0,0,0|
4CX250B|7203,QEL1/150,GU-34B|BT|tx|c|Ceramic 9-pin special|6/2.6|2000|250|5,0,0|Ceramic forced-air tetrode for VHF
4CX1000A|8168|BT|tx|c|Ceramic special|6/9|3000|1000|0,0,0|
4CX1500B|8660|BT|tx|c|Ceramic special|6/10.5|3000|1500|0,0,0|
GU-50|GU50|P|tx|m|Special 7-pin|12.6/0.7|1000|40|0,4,0|Soviet transmitting pentode, popular in amateur amps and SE audio
GU-29|829B|TTET|tx|m|Special|6.3/2.25|750|40|0,0,0|Soviet twin beam tetrode
GU-74B|4CX800A|BT|tx|m|Ceramic|12.6/3.6|2000|600|0,0,0|Soviet ceramic tetrode
GI-7B||T|tx|m|Ceramic|12.6/2.15|2500|350|100,23,0|Soviet metal-ceramic triode for amateur linears
GS-35B||T|tx|m|Ceramic|12.6/2.65|2500|1500|0,37,0|Soviet ceramic triode, legal-limit linears
GK-71||P|tx|m|Special|20/3|1500|125|0,0,0|Soviet transmitting pentode
813|QB2/250|BT|tx|m|Giant 7-pin|10/5|2500|125|8.5,3.75,0|Big glass beam tetrode for HF broadcast and amps
814||BT|tx|c|Giant 5-pin|10/3.25|1500|50|0,0,0|
815||TTET|tx|m|Octal|6.3/1.6 or 12.6/0.8|500|25|0,0,0|Twin beam tetrode
6JS6C||BT|defl|c|Novar|6.3/2.25|990|30|0,0,0|Sweep tube widely used in amateur linear amplifiers
6KD6||BT|defl|c|Compactron 12-pin|6.3/2.85|990|33|0,0,0|Sweep tube, amateur linears
6LQ6|6JE6C|BT|defl|c|Novar|6.3/2.5|990|30|0,0,0|Heavy-duty sweep tube
6HF5||BT|defl|c|Compactron 12-pin|6.3/2.25|990|28|0,0,0|
6LF6||BT|defl|c|Compactron|6.3/2|990|40|0,0,0|
6AU5GT||BT|defl|c|Octal|6.3/1.25|5500|10|0,5.6,0|Early TV horizontal output
6BG6G|6BG6GA|BT|defl|c|Octal top cap|6.3/0.9|500|20|0,6,0|Early TV horizontal output
12GN7A|12GN7|P|video|c|Noval|12.6/0.6 or 6.3/1.2|400|5.5|0,36,0|Very high gm video pentode
12BY7A|12BY7,12BV7|P|video|c|Noval 9BF|12.6/0.3 or 6.3/0.6|300|6.5|0,11,0|Video amplifier, also a driver in amateur transmitters
6CL6||P|video|c|Noval|6.3/0.65|450|7.5|0,11,0|Video amplifier
6AG7|6AG7Y|P|video|c|Octal|6.3/0.65|300|9|0,11,0|Video and frequency multiplier pentode
6AC7|1852,EF14|P|video|c|Octal|6.3/0.45|300|3|0,9,1000|Early high-gm video pentode, wartime radar workhorse
6SJ7|6SJ7GT,6SJ7Y,5693|P|pre|c|Octal 8N|6.3/0.3|300|2.5|0,1.65,1000|Octal sharp-cutoff pentode
6SK7|6SK7GT|P|rf|c|Octal 8N|6.3/0.3|300|4|0,2,800|Octal remote-cutoff pentode for IF
6SG7||P|rf|c|Octal|6.3/0.3|300|3|0,4.7,1000|Octal semi-remote-cutoff pentode
6SH7||P|rf|c|Octal|6.3/0.3|300|2.5|0,4.9,900|Octal sharp-cutoff high-gm pentode
6J7|6J7G|P|pre|c|Octal|6.3/0.3|300|0.75|0,1.2,1500|Top-cap sharp-cutoff pentode
6K7|6K7G|P|rf|c|Octal|6.3/0.3|300|2.25|0,1.45,800|Top-cap remote-cutoff pentode
6C6|77|P|pre|c|6-pin top cap|6.3/0.3|250|0.75|0,1.2,1500|
6D6|78|P|rf|c|6-pin top cap|6.3/0.3|250|2.25|0,1.6,800|
EF86|6267,6F22,Z729,CV2901,6BK8|P|pre|c|Noval 9CQ|6.3/0.2|300|1|0,2.2,2500|Low-noise audio pentode: Vox AC30, Mullard 5-20, tape recorders
6267|EF86|P|pre|i|Noval 9CQ|6.3/0.2|300|1|0,2.2,2500|Industrial EF86
EF37A||P|pre|c|Octal top cap|6.3/0.2|300|1|0,1.8,2500|Low-noise pentode for microphone amps
EF80|6BX6,6F1P|P|video|c|Noval|6.3/0.3|300|2.5|0,7.4,0|Wideband pentode for TV and instruments
EF184|6EJ7|P|video|c|Noval|6.3/0.3|250|2.5|0,15.6,0|Frame-grid IF and video pentode
EF183|6EH7|P|rf|c|Noval|6.3/0.3|250|2.5|0,14,0|Remote-cutoff frame-grid IF pentode
EF89|6DA6|P|rf|c|Noval|6.3/0.2|250|2.25|0,3.6,1000|Remote-cutoff IF pentode for radios
EF85|6BY7|P|rf|c|Noval|6.3/0.3|250|2.5|0,6,0|Remote-cutoff pentode
EF91|6AM6,CV138,Z77|P|rf|c|Miniature 7BD|6.3/0.3|300|2.5|0,7.5,1000|Wartime British high-gm pentode
EF92|6CQ6,CV131|P|rf|c|Miniature|6.3/0.2|250|2|0,2,1000|Remote-cutoff miniature pentode
EF95|6AK5,5654,6F1B,CV850|P|uhf|c|Miniature 7BD|6.3/0.175|180|1.7|0,5,690|VHF sharp-cutoff pentode
6AK5|EF95,5654,6AK5W,6J1P,403B|P|uhf|m|Miniature 7BD|6.3/0.175|180|1.7|0,5.1,690|Wartime VHF pentode
5654|6AK5W,6096|P|uhf|m|Miniature 7BD|6.3/0.175|180|1.7|0,5.1,690|Ruggedised 6AK5
6J1P|6AK5,6Zh1P|P|uhf|m|Miniature|6.3/0.175|150|1.6|0,5.2,0|Soviet 6AK5
6AU6|6AU6A,EF94,6136,6J4P|P|rf|c|Miniature 7BK|6.3/0.3|330|3.5|0,5.2,1000|Sharp-cutoff miniature pentode, radios and instruments
6136|6AU6WA|P|rf|m|Miniature 7BK|6.3/0.3|330|3.5|0,5.2,1000|Ruggedised 6AU6
6BA6|EF93,5749,6K4P,W727|P|rf|c|Miniature 7CC|6.3/0.3|300|3|0,4.4,1500|Remote-cutoff IF pentode of countless radios
12BA6||P|rf|c|Miniature 7CC|12.6/0.15|300|3|0,4.4,1500|All American Five IF amplifier
6BD6||P|rf|c|Miniature|6.3/0.3|300|3|0,2,0|Remote-cutoff pentode
6CB6A|6CB6|P|rf|c|Miniature 7CM|6.3/0.3|330|2.25|0,6.2,0|TV IF pentode
6BH6||P|rf|c|Miniature|6.3/0.15|300|3.6|0,4.6,1400|
6BJ6||P|rf|c|Miniature|6.3/0.15|300|3|0,3.6,1300|Remote-cutoff
6BZ6||P|rf|c|Miniature|6.3/0.3|330|2|0,6.1,0|
6DK6||P|rf|c|Miniature|6.3/0.3|330|2.5|0,9.8,0|
6EW6||P|rf|c|Miniature|6.3/0.4|330|3.1|0,14,0|TV IF pentode
6GM6||P|rf|c|Miniature|6.3/0.4|330|3.1|0,13,0|
6AH6|6AH6WA|P|video|c|Miniature|6.3/0.45|300|3.2|0,9,0|Instrument wideband pentode
6CS6||H|conv|c|Miniature|6.3/0.3|300|1.1|0,0,0|Gated-beam pentagrid for TV sync and noise gates
6BN6||BD|det|c|Miniature|6.3/0.3|330|1|0,0,0|Gated-beam discriminator for FM and TV sound
6BE6|EK90,5750|H|conv|c|Miniature 7CH|6.3/0.3|300|1|0,0.45,0|Pentagrid converter of countless AM radios
12BE6||H|conv|c|Miniature 7CH|12.6/0.15|300|1|0,0.45,0|All American Five converter
6SA7|6SA7GT|H|conv|c|Octal 8R|6.3/0.3|300|1|0,0.45,0|Octal pentagrid converter
6A8|6A8G|H|conv|c|Octal|6.3/0.3|300|1|0,0.55,0|
6K8|6K8G|TH|conv|c|Octal|6.3/0.3|250|0|0,0.35,0|Triode-hexode converter
ECH81|6AJ8|TH|conv|c|Noval|6.3/0.3|250|1.7|0,0.775,0|Triode-heptode converter of European radios
ECH83|6DS8|TH|conv|c|Noval|6.3/0.3|30|0.5|0,0,0|Low-voltage converter for car radios
ECH42|6CU7|TH|conv|c|Rimlock|6.3/0.23|250|1.5|0,0.75,0|
1R5|DK91|H|conv|c|Miniature 7AT|1.4/0.05|90|0|0,0.3,0|Battery pentagrid converter
1T4|DF91|P|rf|c|Miniature 6AR|1.4/0.05|90|0|0,0.9,800|Battery remote-cutoff pentode
1U5|DAF91|DDP|det|c|Miniature|1.4/0.05|90|0|||Battery diode-pentode
3S4|DL92|P|pow|c|Miniature|1.4/0.1 or 2.8/0.05|90|0|0,1.4,0|Battery output pentode
3V4|DL94|P|pow|c|Miniature|1.4/0.1 or 2.8/0.05|90|0|0,2.2,0|
1L4||P|rf|c|Miniature|1.4/0.05|110|0|0,1,0|
3A5||TT|tx|m|Miniature|1.4/0.22 or 2.8/0.11|135|2|15,1.8,8.3|Battery VHF twin triode, walkie-talkies
3Q4|DL95|P|pow|c|Miniature|1.4/0.1|90|0|0,2.15,0|
6BM8|ECL82,6F3P|TP|pow|c|Noval 9EX|6.3/0.78|600|7|0,6.4,20|Triode-pentode for record players and TV
ECL82|6BM8|TP|pow|c|Noval|6.3/0.78|600|7|70,6.4,20|
ECL86|6GW8|TP|pow|c|Noval|6.3/0.7|600|9|100,10,48|Audio triode-pentode, ECC83-like triode
ECL80|6AB8|TP|pow|c|Noval|6.3/0.3|250|3.5|0,3.3,0|
ECL84|6DX8|TP|video|c|Noval|6.3/0.72|250|4|0,10.4,0|TV video triode-pentode
ECL85|6GV8|TP|defl|c|Noval|6.3/0.9|250|7|0,7.5,0|TV vertical deflection
ECF80|6BL8|TP|conv|c|Noval|6.3/0.43|250|1.7|0,6.2,400|Triode-pentode mixer and oscillator
ECF82|6U8A,6U8|TP|conv|c|Noval|6.3/0.45|250|1.7|0,5.2,0|
6U8A|6U8,ECF82,6F1P|TP|conv|c|Noval 9AE|6.3/0.45|330|3|40,8.5,0|American triode-pentode for TV and instruments
6AN8A|6AN8|TP|video|c|Noval|6.3/0.45|330|2.8|0,5,0|Triode-pentode used in Dynaco amplifiers
6GH8A|6GH8,6EA8|TP|conv|c|Noval|6.3/0.45|330|2.8|0,7.5,0|Triode-pentode
6EA8||TP|conv|c|Noval|6.3/0.45|330|2.8|0,6.4,0|
7199||TP|pre|c|Noval|6.3/0.45|330|2.4|17,7.5,0|Triode-pentode for the Dynaco ST-70 driver
6F3P|6BM8|TP|pow|c|Noval|6.3/0.78|250|7|0,6.4,0|Soviet ECL82
6F5P||TP|pow|c|Noval|6.3/0.9|250|7|0,10,0|Soviet triode-pentode
EL83|6CK6|P|video|c|Noval|6.3/0.71|250|9|0,10.5,0|
5U4GB|5U4G,5U4,5AS4,5931,U52,5Z3P|D|rect|c|Octal 5T|5/3|1550 PIV|0|||Big directly heated full-wave rectifier, about 275 mA
5Y3GT|5Y3,5Y3G,6087,5Ts4S|D|rect|c|Octal 5T|5/2|1400 PIV|0|||Full-wave rectifier of countless radios and small amps, about 125 mA
5AR4|GZ34,5U4-like|D|rect|c|Octal 5DA|5/1.9|1550 PIV|0|||Indirectly heated slow-start full-wave rectifier, about 250 mA
GZ34|5AR4,CV1377|D|rect|c|Octal|5/1.9|1550 PIV|0|||Mullard's slow-warm rectifier
5V4GA|5V4G,GZ32|D|rect|c|Octal 5L|5/2|1400 PIV|0|||Indirectly heated full-wave rectifier, 175 mA
5R4GY|5R4GYA,5R4WGY|D|rect|m|Octal 5T|5/2|2800 PIV|0|||High-voltage full-wave rectifier for transmitters
5Z3|5Z3P|D|rect|c|4-pin UX4|5/3|1400 PIV|0|||
80||D|rect|c|4-pin UX4|5/2|1400 PIV|0|||The rectifier of 1930s radios
83||D|rect|c|4-pin UX4|5/3|1550 PIV|0|||Mercury-vapour full-wave rectifier
GZ37||D|rect|c|Octal|5/2.8|1550 PIV|0|||High-current indirectly heated rectifier
GZ33||D|rect|c|Octal|5/3|1550 PIV|0|||
EZ80|6V4|D|rect|c|Noval|6.3/0.6|1000 PIV|0|||Small full-wave rectifier, 90 mA
EZ81|6CA4|D|rect|c|Noval|6.3/1|1000 PIV|0|||Full-wave rectifier, 150 mA
6X4|EZ90,6202,6063|D|rect|c|Miniature 7CF|6.3/0.6|1250 PIV|0|||Miniature full-wave rectifier
6X5GT|6X5,EZ35|D|rect|c|Octal|6.3/0.6|1250 PIV|0|||
5R4|5R4GY|D|rect|m|Octal|5/2|2800 PIV|0|||
35W4||D|rect|c|Miniature|35/0.15|330 PIV|0|||Half-wave rectifier of the All American Five radio
35Z5GT|35Z5|D|rect|c|Octal|35/0.15|700 PIV|0|||Half-wave AC/DC rectifier
117Z3||D|rect|c|Miniature|117/0.04|330 PIV|0|||
UY85|38A3|D|rect|c|Noval|38/0.1|700 PIV|0|||
6AX4GTB|6AX4|D|defl|c|Octal|6.3/1.2|4400 PIV|0|||TV damper diode
6AU4GTA|6AU4|D|defl|c|Octal|6.3/1.8|4500 PIV|0|||TV damper diode
1B3GT|1G3GT|D|rect|c|Octal|1.25/0.2|30000 PIV|0|||TV high-voltage rectifier
1X2B||D|rect|c|Noval|1.25/0.2|18000 PIV|0|||TV high-voltage rectifier
3B2||D|rect|c|Noval|3.15/0.22|30000 PIV|0|||
866A|866|D|rect|c|4-pin|2.5/5|10000 PIV|0|||Mercury-vapour transmitter rectifier with its blue glow
872A||D|rect|c|4-pin|5/6.75|10000 PIV|0|||Bigger mercury-vapour rectifier
816||D|rect|c|4-pin|2.5/2|7500 PIV|0|||Small mercury-vapour rectifier
3B28||D|rect|m|4-pin|2.5/5|10000 PIV|0|||Xenon-filled 866A replacement
6D22S||D|defl|m|Octal|6.3/1.8|6000 PIV|0|||Soviet damper diode, popular as an audio rectifier
5C3S|5U4|D|rect|c|Octal|5/3|1700 PIV|0|||Soviet 5U4
5Ts4S|5Y3|D|rect|c|Octal|5/2|1350 PIV|0|||Soviet 5Y3
OA2|150C4,0A2,GR150A|GR|reg|c|Miniature 5BO|none|150|0|||Neon-argon regulator, 150 V, 5-30 mA
OB2|108C1|GR|reg|c|Miniature 5BO|none|108|0|||Regulator, 108 V
OC2||GR|reg|c|Miniature|none|75|0|||Regulator, 75 V
OA3|VR75|GR|reg|c|Octal|none|75|0|||Octal regulator, 75 V
OB3|VR90|GR|reg|c|Octal|none|90|0|||Octal regulator, 90 V
OC3|VR105|GR|reg|c|Octal|none|105|0|||Octal regulator, 105 V
OD3|VR150|GR|reg|c|Octal|none|150|0|||Octal regulator, 150 V
OG3|85A2|GR|reg|i|Miniature|none|85|0|||Precision voltage reference tube, 85 V
85A2|OG3,0G3|GR|reg|i|Miniature|none|85|0|||Reference tube, stable to a fraction of a volt
5651||GR|reg|i|Miniature|none|87|0|||Voltage reference tube for instruments
STV150/20|150B2|GR|reg|c|Octal|none|150|0|||European regulator
2D21|EN91,5727|GTY|sw|c|Miniature 7BN|6.3/0.6|650|0|||Xenon tetrode thyratron for relays, timers and motor controls
5727|2D21W|GTY|sw|m|Miniature 7BN|6.3/0.6|650|0|||Ruggedised 2D21
884|6Q5G|GTY|sw|c|Octal|6.3/0.6|350|0|||Argon triode thyratron for oscilloscope sweeps
885||GTY|sw|c|5-pin|2.5/1.4|350|0|||
2050||GTY|sw|c|Octal|6.3/0.6|650|0|||Argon tetrode thyratron
3C45|6130|GTY|sw|m|4-pin|6.3/2.5|3000|0|||Hydrogen thyratron for radar pulse modulators
5C22||GTY|sw|m|Special|6.3/11|16000|0|||Big hydrogen thyratron for radar modulators
4C35||GTY|sw|m|Special|6.3/6|8000|0|||Hydrogen thyratron
5948|1754|GTY|sw|m|Special|6.3/22|25000|0|||High-power hydrogen thyratron
KN22||KRY|sw|s|Special|none|5000|0|||Krytron: cold-cathode switch for nanosecond pulses
NL-5550A|ignitron|IGN|sw|i|Special|none|1500|0|||Ignitron: mercury-pool switch for welders and big rectifiers
6E5|6G5,6U5|IND|ind|c|6-pin|6.3/0.3|250|0|||Original 1935 magic eye tuning indicator
6AF6G||IND|ind|c|Octal|6.3/0.15|250|0|||Twin-sector tuning eye
6E1P|EM80|IND|ind|c|Noval|6.3/0.3|250|0|||Soviet tuning eye
EM34|6CD7|IND|ind|c|Octal|6.3/0.2|250|0|||Twin-sensitivity magic eye
EM80|6BR5|IND|ind|c|Noval|6.3/0.3|250|0|||Fan-shaped tuning indicator
EM84|6FG6|IND|ind|c|Noval|6.3/0.21|250|0|||Bar tuning indicator found in tape recorders
EM87|6HU6|IND|ind|c|Noval|6.3/0.3|250|0|||
DM70|1M3|IND|ind|c|Subminiature|1.4/0.025|90|0|||Battery exclamation-mark indicator
EM81|6DA5|IND|ind|c|Noval|6.3/0.3|250|0|||
6BR5|EM80|IND|ind|c|Noval|6.3/0.3|250|0|||
6HU6||IND|ind|c|Noval|6.3/0.3|250|0|||
IN-14||NX|ind|c|Long leads|none|170 strike|0|||Soviet side-view nixie with digits and a decimal point
IN-12A|IN-12B|NX|ind|c|Long leads|none|170 strike|0|||Soviet top-view nixie
IN-18||NX|ind|c|Long leads|none|170 strike|0|||Big Soviet nixie, 40 mm digits
IN-8-2||NX|ind|c|Long leads|none|170 strike|0|||Side-view nixie
ZM1210||NX|ind|c|Special|none|170 strike|0|||Mullard top-view nixie
B5870||NX|ind|c|Special|none|170 strike|0|||Burroughs nixie
GN-4|B5991|NX|ind|c|Special|none|170 strike|0|||
GC10B||DK|comp|s|Octal|none|400 strike|0|||Dekatron counting tube: a glowing dot steps round ten cathodes
GC10/4B||DK|comp|s|Octal|none|400 strike|0|||Selector dekatron with four outputs
OG-4||DK|comp|s|Special|none|400|0|||Soviet dekatron
IV-11||VFD|ind|c|Long leads|1.5/0.1|24-30|0|||Soviet seven-segment vacuum fluorescent display
IV-18||VFD|ind|c|Long leads|5/0.085|24-50|0|||Soviet eight-digit VFD
IV-6||VFD|ind|c|Long leads|1/0.05|24|0|||
IV-12||VFD|ind|c|Long leads|1/0.1|24|0|||
5965A||TT|comp|i|Noval|12.6/0.225 or 6.3/0.45|300|2.2|47,6,0|
5963||TT|comp|i|Noval|12.6/0.15 or 6.3/0.3|250|1.5|21,0,0|Computer twin triode
5844||TT|comp|i|Miniature|6.3/0.3|275|1|35,3.6,0|Computer twin triode
6211||TT|comp|i|Noval|12.6/0.3 or 6.3/0.6|300|1.6|0,0,0|
7062||TT|comp|i|Noval|12.6/0.3|275|1.5|0,0,0|
6BL7GTA|6BL7|TT|defl|c|Octal|6.3/1.5|500|10|15,7,2.15|Twin triode for vertical deflection and drivers
6BX7GT|6BX7|TT|defl|c|Octal|6.3/1.5|500|10|10,7.6,1.3|
6CK4||T|defl|c|Octal|6.3/1.25|550|12|6.7,5.5,1.2|Vertical deflection triode
6EM7||TT|defl|c|Octal|6.3/0.9|330|1.5|68,1.6,0|Twin triode, vertical oscillator and output
6FQ7|6CG7|TT|pre|c|Noval|6.3/0.6|330|3.5|20,2.6,7.7|
6EW7||TT|defl|c|Noval|6.3/0.9|330|10|6,0,0|
6GU7||TT|defl|c|Noval|6.3/0.6|330|10|0,0,0|
5842|417A|T|uhf|i|Noval|6.3/0.3|180|4|43,25,1.8|Western Electric low-noise very high gm triode, prized for phono stages
417A|5842|T|uhf|i|Noval|6.3/0.3|180|4|43,25,1.8|Bell microwave relay triode
437A||T|uhf|i|Noval|6.3/0.4|200|4.5|43,47,0.9|Bell triode with extreme transconductance
6CB5||BT|defl|c|Octal|6.3/2.5|7000|26|0,0,0|
7027A|7027|BT|pow|c|Octal|6.3/0.9|600|35|0,6,22.5|Heavy-duty 6L6 with separate g3 pins, Ampeg amps
7591||BT|pow|c|Octal|6.3/0.8|550|19|0,10.2,29|
6CW5||P|pow|c|Noval|6.3/0.76|250|12|0,10,0|
8417||BT|pow|c|Octal|6.3/1.6|660|35|0,23,12|High-gm beam power tube from Ampeg SVT
6GK6||P|pow|c|Noval|6.3/0.76|300|13.2|0,11.3,0|
6HG8|ECF86|TP|conv|c|Noval|6.3/0.34|250|2|0,10,0|
6KD8||TP|conv|c|Noval|6.3/0.45|330|2.8|0,6,0|
6LM8||TP|conv|c|Noval|6.3/0.45|330|2.8|0,0,0|
12BL6||P|rf|c|Miniature|12.6/0.15|30|0.5|0,1.4,0|Low-voltage car radio pentode
12K5||P|pow|c|Miniature|12.6/0.4|30|1|0,7,0|Space-charge output tetrode for 12 V car radios
12DZ6||P|rf|c|Miniature|12.6/0.19|30|0.5|0,3.8,0|Car radio RF pentode
12AD6||H|conv|c|Miniature|12.6/0.15|30|0.5|0,0.35,0|Car radio converter
12FX5||BD|pre|c|Miniature|12.6/0.2|30|0.5|0,0,0|
6JU8A|6JU8|DD|det|c|Noval|6.3/0.6|300|0|||Quad diode for color TV demodulators
6HS8||BD|det|c|Noval|6.3/0.3|300|0|||Dual-plate beam deflection for color demodulators
7360||BD|sw|i|Noval|6.3/0.35|300|0|||Beam deflection tube for balanced modulators and SSB
6AR8||BD|det|c|Noval|6.3/0.3|300|0|||Sheet-beam color demodulator
6BE7||H|conv|c|Miniature|6.3/0.3|300|0|0,0,0|
6CA5||BT|pow|c|Miniature|12.6/1.2|135|5|0,0,0|
6DT6||BD|det|c|Miniature|6.3/0.3|330|1|0,0,0|Quadrature FM detector
6GX6||BD|det|c|Miniature|6.3/0.3|330|1|0,0,0|
5-125B|4E27A|P|tx|c|Giant 7-pin|5/7.5|4000|125|0,0,0|
QB5/1750||BT|tx|c|Special|7.5/21|6000|1000|0,0,0|
VT-1||T|det|m|4-pin|4/1.1|40|0|6,0,0|1917 Western Electric receiving triode for the US Army
VT-2||T|tx|m|4-pin|7/1.3|350|0|7,0,0|1918 Army transmitting triode
UX-201A|01A|T|det|c|4-pin UX4|5/0.25|135|0|8,0.8,10|The defining tube of 1920s radios
UV-199|199|T|det|c|4-pin|3.3/0.063|90|0|6.25,0.4,15.5|Small battery triode of the 1920s
WD-11|WD-12|T|det|c|4-pin|1.1/0.25|45|0|5.6,0.4,15.5|Dry-cell triode from 1922
30||T|det|c|4-pin|2/0.06|90|0|9.3,0.9,10.3|Battery triode
76||T|pre|c|5-pin|6.3/0.3|250|0|13.8,1.45,9.5|
27||T|pre|c|5-pin|2.5/1.75|275|0|9,1,9.25|First widely used indirectly heated triode
56||T|pre|c|5-pin|2.5/1|250|0|13.8,1.45,9.5|
6C5|6C5G,6C5GT|T|pre|c|Octal|6.3/0.3|300|2.5|20,2,10|Octal general-purpose triode
6J5|6J5GT,6J5G,L63,CV1067|T|pre|c|Octal 6Q|6.3/0.3|300|2.5|20,2.6,7.7|One half of a 6SN7
6F5|6F5G,6F5GT|T|pre|c|Octal top cap|6.3/0.3|300|0|100,1.5,66|High-mu octal triode
6SF5||T|pre|c|Octal|6.3/0.3|300|0|100,1.5,66|
76||T|pre|c|5-pin|6.3/0.3|250|0|13.8,1.45,9.5|
CK512AX||P|pre|m|Subminiature|0.625/0.02|45|0|0,0,0|Hearing-aid and proximity-fuse subminiature
5718||T|uhf|m|Subminiature T3|6.3/0.15|165|0|27,5.8,4.7|Subminiature UHF triode for proximity fuses and airborne gear
5840||P|rf|m|Subminiature T3|6.3/0.15|165|0|0,5,0|Subminiature pentode
5899||P|rf|m|Subminiature|6.3/0.15|165|0|0,4.5,0|Subminiature remote-cutoff pentode
6021||TT|rf|m|Subminiature|6.3/0.3|165|0|35,5.4,6.5|Subminiature twin triode
5703||T|uhf|m|Subminiature|6.3/0.2|165|0|25,5,5|
6111||TT|pre|m|Subminiature|6.3/0.3|165|0|20,5,4|Subminiature twin triode
6112||TT|pre|m|Subminiature|6.3/0.3|165|0|70,2.5,28|Subminiature high-mu twin triode
6205||P|rf|m|Subminiature|6.3/0.15|165|0|0,0,0|
6J1B||P|rf|m|Subminiature|6.3/0.2|150|0|0,5,0|Soviet subminiature pentode
5751|5751WA,12AX7|TT|pre|i|Noval 9A|12.6/0.175 or 6.3/0.35|330|0.8|70,1.2,58|Long-life, mu 70 version of the 12AX7
6201|12AT7WA|TT|rf|i|Noval 9A|12.6/0.15 or 6.3/0.3|300|2.5|60,5.5,10.9|Long-life 12AT7
5814A|5814,12AU7WA|TT|pre|i|Noval 9A|12.6/0.175 or 6.3/0.35|330|2.75|17,2.2,7.7|Long-life 12AU7
6189|12AU7WA|TT|pre|m|Noval 9A|12.6/0.15 or 6.3/0.3|330|2.75|17,2.2,7.7|Ruggedised 12AU7
6681|12AX7A|TT|pre|i|Noval 9A|12.6/0.15 or 6.3/0.3|330|1.2|100,1.6,62.5|Industrial 12AX7
7025|12AX7A|TT|pre|i|Noval 9A|12.6/0.15 or 6.3/0.3|330|1.2|100,1.6,62.5|Low-hum 12AX7 with a spiral heater
6EU7||TT|pre|c|Noval|6.3/0.3|330|1|100,1.6,62.5|Low-noise high-mu twin triode for phono
6FQ5A||T|rf|c|Miniature|6.3/0.18|135|2.2|72,15,0|
6GK5||T|uhf|c|Miniature|6.3/0.18|135|2|78,15,5.2|VHF tuner triode
6HA5||T|uhf|c|Miniature|6.3/0.18|135|2|0,0,0|
6DS4||NUV|rf|c|Nuvistor|6.3/0.135|135|1|63,10.5,0|
6DV4||NUV|rf|c|Nuvistor|6.3/0.135|135|1|35,11.5,0|
5823||GTY|sw|c|Miniature|none|200|0|||Cold-cathode trigger tube for relays and counters
0A4G|OA4G|GTY|sw|c|Octal|none|225|0|||Cold-cathode triode for carrier-current relay switching
Z900T||GTY|sw|c|Miniature|none|200|0|||Cold-cathode trigger tube
5696||GTY|sw|m|Miniature|6.3/0.15|500|0|||Miniature thyratron
6012||GTY|sw|c|Miniature|6.3/0.6|650|0|||
6D4||GTY|sw|c|Miniature|6.3/0.25|350|0|||Argon triode thyratron, also a noise source
5722||NOI|inst|s|Miniature|4.5/1.5 filament|200|0|||Temperature-limited noise diode, the standard noise source for receiver tests
5949||NOI|inst|s|Special|none|0|0|||Gas-discharge noise source
2AP1||CRT|crt|c|Duodecal|6.3/0.6|1000|0|||2 inch oscilloscope tube
3BP1|3BP1A|CRT|crt|c|Duodecal|6.3/0.6|2000|0|||3 inch oscilloscope tube
5BP1|5BP1A|CRT|crt|c|Duodecal|6.3/0.6|2000|0|||5 inch green oscilloscope tube
5UP1||CRT|crt|c|Duodecal|6.3/0.6|3000|0|||
5ADP1||CRT|crt|c|Special|6.3/0.6|10000|0|||Post-accelerator oscilloscope tube
5CP1||CRT|crt|c|Duodecal|6.3/0.6|4000|0|||
3RP1||CRT|crt|c|Diheptal|6.3/0.6|4000|0|||
DG7-32||CRT|crt|c|Special|6.3/0.3|500|0|||Small European oscilloscope tube
7JP4||CRT|crt|c|Duodecal|6.3/0.6|6000|0|||Early 7 inch TV picture tube
10BP4||CRT|crt|c|Duodecal|6.3/0.6|10000|0|||1947 TV picture tube
5FP7||CRT|crt|m|Duodecal|6.3/0.6|4000|0|||Long-persistence radar PPI tube
7BP7||CRT|crt|m|Duodecal|6.3/0.6|7000|0|||Radar display tube
12DP7||CRT|crt|m|Special|6.3/0.6|7000|0|||Radar PPI tube
21AXP22||CRT|crt|c|Special|6.3/0.6|25000|0|||Early round color picture tube
929||PT|sense|s|Octal|none|250|0|||Vacuum phototube, blue-sensitive, film sound and light measurement
868||PT|sense|c|4-pin|none|90|0|||Gas phototube for cinema sound
1P39||PT|sense|s|Octal|none|100|0|||Vacuum phototube
1P28||PMT|sense|s|11-pin|none|1250|0|||9-stage side-on photomultiplier for spectrophotometers
931A||PMT|sense|s|11-pin|none|1250|0|||The classic side-on photomultiplier, used in scintillation counters
1P21||PMT|sense|s|11-pin|none|1250|0|||Low-dark-current 931A for photometry and astronomy
6199||PMT|sense|s|Special|none|1250|0|||Head-on photomultiplier for scintillation
6655A||PMT|sense|s|Special|none|1500|0|||Head-on photomultiplier
6810A||PMT|sense|s|Special|none|2500|0|||14-stage photomultiplier for nuclear physics
2050A|2050|GTY|sw|c|Octal|6.3/0.6|650|0|||
6326||CAM|sense|c|Special|6.3/0.6|300|0|||Vidicon camera tube
7038||CAM|sense|c|Special|6.3/0.6|300|0|||Vidicon
5820||CAM|sense|c|Special|6.3/0.6|1500|0|||Image orthicon, the studio camera tube of the 1950s
1850A||CAM|sense|c|Special|6.3/0.6|1200|0|||Iconoscope, the first practical TV camera tube
LND712||GM|sense|s|Special|none|500|0|||End-window Geiger-Müller tube for alpha, beta and gamma
SBM-20||GM|sense|m|Special|none|400|0|||Soviet Geiger-Müller tube used in countless counters
STS-5||GM|sense|m|Special|none|400|0|||Soviet Geiger-Müller tube
SI-29BG||GM|sense|m|Special|none|400|0|||Small Soviet gamma tube
J305||GM|sense|c|Special|none|400|0|||Chinese Geiger-Müller tube
6993||GM|sense|m|Special|none|900|0|||US civil-defence Geiger-Müller tube
5886||EM|inst|s|Subminiature|1.25/0.0092|10|0|0,0.025,0|Electrometer pentode for pH meters and ionisation chambers, grid current below 1e-14 A
5889||EM|inst|s|Subminiature|1.25/0.0092|10|0|0,0,0|Electrometer tetrode
CK5886|5886|EM|inst|s|Subminiature|1.25/0.0092|10|0|0,0.025,0|
FP-54||EM|inst|s|Special|2.5/0.11|12|0|0,0,0|1931 GE Pliotron electrometer tube, grid current near 1e-15 A
959||P|uhf|c|Acorn 5-pin|1.25/0.05|135|0|0,0,0|Battery acorn pentode
2K25|723A/B|KL|uhf|m|Special|6.3/0.44|300|0|||X-band reflex klystron, local oscillator of wartime radar
723A/B|2K25|KL|uhf|m|Special|6.3/0.44|300|0|||Reflex klystron for X-band
2K22||KL|uhf|m|Special|6.3/0.44|300|0|||Reflex klystron
417A/B||KL|uhf|s|Special|6.3/0.6|1000|0|||Reflex klystron
2J32||MAG|uhf|m|Special|6.3/1.5|20000|0|||S-band cavity magnetron for radar
2J42||MAG|uhf|m|Special|6.3/0.6|5000|0|||X-band magnetron
4J52||MAG|uhf|m|Special|6.3/2|15000|0|||X-band pulse magnetron
725A||MAG|uhf|m|Special|6.3/1|12000|0|||X-band magnetron of wartime airborne radar
2M107||MAG|uhf|c|Special|3.3/14|4000|0|||Microwave-oven magnetron at 2.45 GHz
QK-622||TWT|uhf|s|Special|6.3/0.5|1500|0|||Travelling-wave tube
3-400Z|8163|T|tx|c|Giant 5-pin|5/14.5|4000|400|200,0,0|
6CB6||P|rf|c|Miniature|6.3/0.3|300|2|0,6.2,0|
6EH7|EF183|P|rf|c|Noval|6.3/0.3|250|2.5|0,12.5,0|
6EJ7|EF184|P|video|c|Noval|6.3/0.3|250|2.5|0,15.6,0|
6CL8A||TP|conv|c|Noval|6.3/0.45|330|2.5|0,0,0|Triode-tetrode
6LQ8||TP|conv|c|Noval|6.3/0.45|330|2.5|0,0,0|
6T9||TP|pow|c|Compactron|6.3/0.93|330|4.5|0,0,0|Compactron triode-pentode
6AF11||TP|pow|c|Compactron|6.3/0.9|330|0|0,0,0|Compactron with two triodes and a pentode
6D10||T|pre|c|Compactron|6.3/0.45|330|1|0,0,0|Triple triode compactron
6AG11||TP|pow|c|Compactron|6.3/0.9|330|0|0,0,0|
12AE10||P|pow|c|Compactron|12.6/0.45|330|0|0,0,0|Twin pentode compactron
6C10||T|pre|c|Compactron|6.3/0.6|330|1|100,1.6,0|Triple high-mu triode compactron, used in Ampeg and organs
12DW7|ECC832,7247|TT|pre|c|Noval 9A|12.6/0.15 or 6.3/0.3|330|1.2|100 and 17,1.6 and 2.2,62.5 and 7.7|One 12AX7 half and one 12AU7 half
12AT7WA|6201|TT|rf|m|Noval 9A|12.6/0.15 or 6.3/0.3|300|2.5|60,5.5,10.9|Military 12AT7
12AU7WA|6189,5814A|TT|pre|m|Noval 9A|12.6/0.15 or 6.3/0.3|330|2.75|17,2.2,7.7|Military 12AU7
12AX7WA|5751WA|TT|pre|m|Noval 9A|12.6/0.15 or 6.3/0.3|330|1.2|100,1.6,62.5|Military 12AX7
833A||T|bc|i|Special 2-post|10/10|4000|450|35,0,0|Thoriated-tungsten triode: 300 W in still air, 450 W with forced air. Finals and modulators of 1 kW AM broadcast transmitters
833C||T|bc|i|Special 2-post|10/10|4000|450|35,0,0|Later 833 with a sturdier grid, same ratings
203A||T|tx|c|Jumbo 4-pin|10/3.25|1250|100|25,0,0|Classic 1930s thoriated transmitting triode, 100 W plate dissipation
211E||T|tx|c|Jumbo 4-pin|10/3.25|1250|100|12,0,0|Military 211 variant for transmitters and modulators
838||T|tx|c|Jumbo 4-pin|10/3.25|1250|100|0,0,0|Zero-bias triode for class B audio modulators of small AM transmitters
812A||T|tx|c|Medium 4-pin|6.3/4|1500|65|29,0,0|Medium-mu glass transmitting triode, amateur and mobile
304TL||T|tx|c|Special|5/26 or 10/13|3000|300|12,0,0|Eimac low-mu triode with a big tantalum plate, glows cherry red at full load
250TH||T|tx|c|Special|5/10.5|4000|250|37,0,0|Eimac high-mu triode with tantalum plate
100TH||T|tx|c|Special|5/6.3|3000|100|35,0,0|Eimac triode, radiation cooled
450TH||T|bc|i|Special|7.5/12|6000|450|38,0,0|Eimac triode used in broadcast finals
3CX400A7|8874|T|tx|c|Ceramic|6.3/3|2500|400|200,0,0|Ceramic grounded-grid triode for VHF and UHF linear amplifiers
3CX800A7||T|tx|c|Ceramic|13.5/1.5|2250|800|200,0,0|Indirectly heated ceramic triode for 1.5 kW HF and VHF amplifiers
3CX1200A7||T|bc|i|Ceramic special|7.5/21|5000|1200|200,0,0|Ceramic triode for FM broadcast and HF amplifiers
3CX3000A7||T|bc|i|Ceramic special|7.5/51|5000|3000|200,0,0|Ceramic high-mu triode for broadcast and industrial service
3CX10000A7||T|bc|i|Ceramic special|7.5/100|7000|10000|200,0,0|10 kW ceramic triode for broadcast transmitters
3CX15000A7||T|bc|i|Ceramic special||10000|15000|200,0,0|15 kW ceramic triode for FM broadcast and RF heating
4X150A||BT|uhf|c|Special|6/2.6|1250|150|5,0,0|Early Eimac external-anode tetrode for VHF and UHF
4CX350A|8321|BT|tx|c|Ceramic special|6/2.9|2500|350|5,0,0|Ceramic tetrode, 350 W, linear service to VHF
8122||BT|tx|i|Special|13.5/1.3|2200|400|0,0,0|RCA ceramic beam power tube for mobile and SSB linears
4D32||BT|tx|m|Special|6.3/3.75|750|50|0,0,0|Wartime beam tetrode for transmitters and modulators
4CX5000A|8170|BT|bc|i|Ceramic special|7.5/75|7500|5000|5,0,0|Ceramic tetrode; same electrical design as the 4CX10,000D with a smaller anode
4CX10000D|8171|BT|bc|i|Ceramic special|7.5/75|7500|10000|5,0,0|10 kW ceramic tetrode. About 16 kW out in class C telegraphy; AM broadcast, modulators and HF
4CX15000A|8281|BT|bc|i|Ceramic special|6.3/164|10000|15000|5,0,0|15 kW radial-beam tetrode, full ratings to 110 MHz and reduced to 225 MHz. HF and FM broadcast, still made by CPI
4CX15000R||BT|bc|i|Ceramic special|6.3/164|10000|15000|5,0,0|4CX15,000A with a mesh filament for lower filament inductance: FM at 108 MHz and VHF TV to 225 MHz
4CX20000A||BT|bc|i|Ceramic special||10000|20000|0,0,0|20 kW ceramic tetrode for FM and TV broadcast
4CX35000C|8349|BT|bc|i|Ceramic special||10000|35000|0,0,0|35 kW ceramic tetrode for FM and HF broadcast and RF heating
4CV100000C|8351|BT|bc|i|Ceramic special|||100000|0,0,0|Vapour-cooled 100 kW tetrode for HF and AM broadcast
4CM500000G||BT|bc|i|Coaxial||0|500000|0,0,0|CPI tetrode, 500 kW anode dissipation with water/vapour multiphase cooling; drop-in for the Thomson TH 558
TH558||BT|bc|i|Coaxial|23/500||500000|0,0,0|Thomson giant multiphase-cooled tetrode for megawatt LF, MF and HF broadcast. About 74 kg
TH563||BT|bc|i|Coaxial|5.2/210|||0,0,0|Liquid-cooled UHF tetrode to 1 GHz; about 30 kW combined vision and sound in UHF TV
TH680||DIA|bc|i|Coaxial||||0,0,0|Diacrode: a TH 563 with a double-height cathode and an RF short at both ends, about 60 kW in UHF TV
TH628||DIA|accel|s|Coaxial||||0,0,0|Diacrode for accelerators and fusion; compared at 200 MHz with the TH 526 tetrode at 13.9 dB gain
TH526||BT|accel|s|Coaxial||||0,0,0|High-power tetrode used in accelerators and fusion tokamaks around 200 MHz
TH347||BT|bc|i|Coaxial||||0,0,0|Forced-air coaxial tetrode for band IV/V TV transmitters and translators, to 1000 MHz. About 2.3 kg
TH555A||BT|bc|i|Coaxial||||0,0,0|Liquid-cooled transmitter tetrode
892R|892|T|bc|i|Special|11/60|15000|0|50,0,0|Air-radiator version of the water-cooled 892; RCA AM broadcast finals of the 1940s
207||T|bc|i|Special||15000|0|0,0,0|Early water-cooled triode; about 22.5 kW out in RCA's listing. 1920s and 1930s broadcast
880||T|bc|i|Special|||0|0,0,0|Water-cooled triode, about 46 kW out
9C25||T|bc|i|Special|||0|0,0,0|Water-cooled triode, about 50 kW out
9C21||T|bc|i|Special|||0|0,0,0|Water-cooled triode, about 61 kW out
5771||T|bc|i|Special|||0|0,0,0|Water-cooled triode, about 55 kW out
5671||T|bc|i|Special|11/285||0|0,0,0|Giant air-cooled triode, about 100 kW out; the workhorse of 50 kW AM stations in RCA BTA-50 transmitters. Early ones weighed about 350 lb with chute
5770||T|bc|i|Special|||0|0,0,0|Water-cooled triode, about 117 kW out
6949||T|bc|i|Special|||0|0,0,0|Super-power triode, about 600 kW in class B RF telephony at 10 MHz
862A||T|bc|i|Special|||100000|0,0,0|Western Electric 100 kW water-cooled triode of the 1930s superpower AM era
GU-78B||BT|tx|m|Coaxial|27/3.7|3300|2500|0,0,0|Indirectly heated tetrode for distributed and SSB amplifiers to 250 MHz
GU-84B||BT|tx|m|Coaxial|27/3.4|3200|2500|0,0,0|Oxide-cathode tetrode for linear amplifiers to 250 MHz
GU-43B||BT|tx|m|Special|12.6/6.6|3300|1000|0,0,0|Indirectly heated tetrode to 100 MHz, often compared to the 4CX1000
GU-81M||P|tx|m|Special 2 top caps|12.6/11|3000|450|0,5.5,0|Thoriated-tungsten transmitting pentode, 450 W (600 W momentary); a favourite for HF linears
GU-92A||BT|accel|s|Special|9/135|8000|25000|0,0,0|Water-cooled 25 kW tetrode for scientific service
GK-12A||T|heat|i|Special|6/275|11000|25000|0,0,0|Water-cooled 25 kW triode for RF heating
K275W||IOT|bc|i|Special||||0,0,0|Eimac Klystrode inductive output tube: 75 kW peak of sync in vision service, 23 dB gain, 470 to 815 MHz
K2D130W||IOT|bc|i|Special||||0,0,0|Eimac digital (8VSB) IOT: 130 kW peak, 31 kW average, at least 22 dB gain, dispenser cathode, water-cooled collector
IOT 4480||IOT|bc|i|Special||||0,0,0|Stellant UHF-TV inductive output tube for 470 to 810 MHz
TH793||IOT|accel|s|Special||36000||0,0,0|Thales 80 kW CW IOT, 470 to 760 MHz, 22.5 dB, 36 kV 3.3 A beam, 67% efficient. Four make 300 kW for Diamond Light Source
K2H80W||IOT|accel|s|Special||||0,0,0|Eimac TV-IOT derivative with water-cooled anode and cavity, up to 80 kW CW for linacs
VKL9130B||IOT|accel|s|Special||||0,0,0|30 kW CW L-band IOT adapted for higher pulsed power at Daresbury
5045||KL|accel|s|Special||350000||0,0,0|SLAC S-band (2856 MHz) six-cavity klystron: 65 MW peak for 3.5 µs at 180 Hz, 350 kV 414 A beam, 53 dB gain, dispenser cathode. Hundreds powered the two-mile linac
VKS-8333||KL|accel|s|Special||||0,0,0|CPI 150 MW S-band (2998 MHz) pulsed klystron, 3 µs
TH2153||KL|accel|s|Special||||0,0,0|Thales 150 MW S-band pulsed klystron, 1.2 µs
TH2094||KL|accel|s|Special||||0,0,0|Thales 35 MW S-band pulsed klystron, 4.5 µs
YK1600||KL|accel|s|Special||||0,0,0|Valvo 35 MW S-band pulsed klystron, 4.5 µs
XL4||KL|accel|s|Special||440000||0,0,0|SLAC X-band (11.424 GHz) klystron, 75 MW for 1.2 µs, 440 kV 350 A beam, solenoid focused
E37202||KL|accel|s|Special||350000||0,0,0|Toshiba C-band klystron, 50 MW peak for 2.5 µs; 66 of them drive the SACLA X-ray laser
TH2089||KL|accel|s|Special||101000||0,0,0|352 MHz CW klystron, about 1.3 MW at up to 101 kV and 21 A, 60 to 65% efficient. LEP at CERN and the APS synchrotron
VKP-7953||KL|accel|s|Special||||0,0,0|CPI UHF klystron family for 500 MHz accelerators, grown from the UHF-TV klystron
2M236||MAG|heat|c|Special|3.3/10|4150||0,0,0|Panasonic microwave-oven magnetron: 920 W at 2460 MHz, 300 mA
2M248||MAG|heat|c|Special|3.15/10|4850||0,0,0|Toshiba oven magnetron: 1030 W at 330 mA, 2450 to 2470 MHz; 4.85 kV peak anode maximum
2M214||MAG|heat|c|Special|3.3/10|4400||0,0,0|LG oven magnetron, 860 to 950 W at 2.45 GHz
2M218||MAG|heat|c|Special|3.3/10|4200||0,0,0|Oven magnetron, about 900 W at 2458 MHz
2M164||MAG|heat|i|Special|4/12|3500||0,0,0|Toshiba industrial heating magnetron at 2450 MHz, 550 mA; stays stable into a mismatch up to VSWR 4
MAG2M167BM12||MAG|heat|i|Special|3.3/10|4100||0,0,0|CoberMuegge 900 W air-cooled magnetron at 2450 MHz, 1.2 A peak
VGT-8110||GYR|accel|s|Special||80000||0,0,0|CPI 110 GHz gyrotron: 1 MW for 10 s, 80 kV 40 A beam, 31% efficient, Gaussian output. Plasma heating on the DIII-D tokamak
TH1507||GYR|accel|s|Special||||0,0,0|Thales 140 GHz megawatt gyrotron with diamond window for Wendelstein 7-X; 1 MW for 30 min
ITER 170 GHz (Japan)||GYR|accel|s|Special||||0,0,0|QST-Canon ITER gyrotron: 1 MW for 800 s at 55%; energy record of 2.88 GJ (0.8 MW for an hour)
KIT 2 MW coaxial||GYR|accel|s|Special||||0,0,0|Karlsruhe 170 GHz coaxial-cavity gyrotron prototype; record 2.2 MW at 48% in 1 ms pulses
Crookes X-ray tube||XR|xray|s|Special|none|||0,0,0|Cold-cathode gas tube of Röntgen's 1895 discovery. The gas pressure set the voltage, and the tube hardened as gas was used up
Coolidge tube||XR|xray|s|Special||100000||0,0,0|W. D. Coolidge's 1913 hot-cathode X-ray tube: heated tungsten filament, tungsten target, hard vacuum. Current and voltage set separately, the pattern of nearly every X-ray tube since
RAD-14||XR|xray|i|Special||150000||0,0,0|Varex rotating-anode insert: 80 mm 12° tungsten-rhenium on molybdenum target, 212 kJ (300 kHU) anode heat, focal spots 0.3 to 1.5 mm, up to about 95 kW in short exposures
RAD-94||XR|xray|i|Special||150000||0,0,0|Varex rotating-anode insert, 14° target with graphite backing, 0.4/0.8 mm spots, 15 and 45 kW
A-144||XR|xray|i|Special||150000||0,0,0|Varex 71 mm rotating-anode insert, 222 kJ (300 kHU), radiography and fluoroscopy
MCS-7080||XR|xray|i|Special||150000||0,0,0|Varex CT insert, 200 mm anode, 5.4 MJ (7.5 MHU) heat content
GS-54715-L||XR|xray|i|Special||150000||0,0,0|Varex CT insert, 166 mm anode on a liquid-metal bearing, 3.8 MJ (5.4 MHU), 7° target
MCS-71715||XR|xray|i|Special|||4000|0,0,0|Varex CT tube assembly, 8.34 MJ (11.7 MHU), 4 kW continuous input
L9181-02||XR|xray|s|Special||130000|39|0,0,0|Hamamatsu sealed microfocus source, 40 to 130 kV, 10 to 300 µA, 5 µm focal spot at 4 W; power supply built in
L10801||XR|xray|s|Special||230000||0,0,0|Hamamatsu open microfocus source, 230 kV 1 mA, replaceable cathode
L10711-26||XR|xray|s|Special||160000||0,0,0|Hamamatsu 160 kV open microfocus source, 0.2 µm resolution mode
MAGNUM 50 kV|ULTRA-LITE MAGNUM|XR|xray|s|Special||50000|4|0,0,0|Moxtek metal-ceramic handheld-XRF source: grounded anode, 5 to 200 µA, 4 W, W, Rh, Ag, Pd or Mo targets
Mini-X|Mini-X2|XR|xray|s|Special||50000|4|0,0,0|Amptek USB-controlled X-ray source for XRF, built on the Comet EDiX tube; warns with a light and beeper when on
6BD4||T|reg|c|Octal||20000|20|0,0,0|Early colour-TV high-voltage shunt regulator (RCA CT-100): 20 kV, 20 W, 1.5 mA. Leaded glass because it gives off soft X-rays in normal use
6BK4|6BK4A,6BK4B,6BK4C|T|reg|c|Octal|6.3/0.2|||0,0,0|Colour-TV shunt regulator across the 25 kV supply. A soft X-ray source, especially if the HV runs high; later versions went to leaded glass and old ones often turn brown
3A3|3A3A,3A3B,3A3C|D|rect|c|Octal|3.15/0.22|30000 PIV|0|0,0,0|Colour-TV high-voltage rectifier, another soft X-ray source in the HV cage
913||CRT|crt|i|Octal|6.3/0.6|500|0|0,0,0|RCA 1-inch CRT in a metal envelope (1937), electrostatic, for small monitors and modulation checks
902||CRT|crt|c|Special|2.5/2.1|600|0|0,0,0|Early 2-inch electrostatic oscillograph tube of the late 1930s
12LP4|12LP4A|CRT|crt|c|Duodecal|6.3/0.6|11000|0|0,0,0|12-inch round black-and-white picture tube, magnetic deflection and focus, ion trap (about 1949)
16AP4||CRT|crt|c|Duodecal|6.3/0.6|14000|0|0,0,0|16-inch round picture tube with a metal cone, 70° magnetic deflection (about 1950)
17BP4|17BP4A|CRT|crt|c|Duodecal|6.3/0.6|16000|0|0,0,0|17-inch rectangular black-and-white picture tube, 70°, ion trap (early 1950s)
15GP22||CRT|crt|c|Special|6.3/1.8|20000|0|0,0,0|15-inch round shadow-mask colour tube of the 1954 RCA CT-100, the first mass-made colour set; three guns, very long neck section
21in 90° black-and-white (late 1950s)||CRT|crt|c|Duodecal|6.3/0.6|18000|0|0,0,0|Generic late-1950s 21-inch 90° rectangular picture tube; sizes approximate
19in 114° black-and-white (1960s)||CRT|crt|c|Special|6.3/0.45|20000|0|0,0,0|Generic 1960s short-neck 114° tube; sizes approximate
25in 90° shadow-mask colour (1960s)||CRT|crt|c|Special|6.3/0.9|25000|0|0,0,0|Generic 1960s rectangular delta-gun colour tube; sizes approximate
Trinitron 13in (1968)||CRT|crt|c|Special|6.3/0.9|25000|0|0,0,0|Generic early aperture-grille colour tube with a single three-beam gun; sizes approximate
20in 110° in-line colour (1970s)||CRT|crt|c|Special|6.3/0.7|27000|0|0,0,0|Generic 1970s in-line gun colour tube with a self-converging yoke; sizes approximate
14in 90° colour monitor (1980s)||CRT|crt|c|Special|6.3/0.7|25000|0|0,0,0|Generic 1980s computer monitor tube; sizes approximate
17in flat-square monitor (1990s)||CRT|crt|c|Special|6.3/0.7|26000|0|0,0,0|Generic 1990s flat-square monitor tube; sizes approximate
8x10 cm scope CRT (1960s)||CRT|crt|i|Special|6.3/0.3|10000|0|0,0,0|Generic rectangular oscilloscope tube with post-deflection acceleration; sizes approximate
Viewfinder 1.5in (1980s)||CRT|crt|c|Special|6.3/0.1|5000|0|0,0,0|Generic camcorder viewfinder tube; sizes approximate
`;
