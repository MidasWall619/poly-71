// FurForm Game Boy embroidery bridge: lets the computer stand in for the Game Boy on a Jaguar JN-100 / JN-2000
// (with the EM-2000 embroidery arm) or Singer IZEK 1500 sewing machine. Board: any 5 V Arduino (Uno, Nano, Pro
// Micro 5 V). The link cable carries 5 V signals; a 3.3 V board needs level shifting.
//
// Wiring, from a Game Boy link port socket (the machine's own cable plugs into it):
//   port pin 2 (SO, the Game Boy's output)  ->  Arduino D3
//   port pin 3 (SI, the Game Boy's input)   ->  Arduino D4
//   port pin 5 (SC, the clock)              ->  Arduino D2
//   port pin 6 (GND)                        ->  Arduino GND
//   port pin 1 (5 V) and pin 4: leave unconnected
//
// How a byte goes over (from Shonumi's notes on these machines): the machine clocks in the byte while the Game Boy
// listens to the clock ("external" transfer, and the machine's status comes back in it), then the Game Boy clocks
// out 0x00 itself ("internal" transfer, 8192 Hz) and the machine answers 0xFF.
//
// Talking to it over USB serial at 115200 baud:
//   'V'                      -> "KKGB 1\n"
//   'S'                      -> 'S', status   (sends 0x80, which asks the machine for its status)
//   'D', n high, n low, n bytes
//                            -> 'K', last status        when every byte went over
//                            -> 'T', i high, i low      if the machine stopped clocking at byte i
// The computer sends at most 64 bytes per 'D' and waits for the answer before the next.

const uint8_t SC = 2, SO = 3, SI = 4;
const unsigned long FIRST_EDGE_US = 3000000UL;  // the machine may take its time before clocking a byte
const unsigned long BIT_EDGE_US = 20000UL;      // once a byte starts, its bits come quickly
const unsigned int HALF_BIT_US = 61;            // 8192 Hz

static bool waitFor(uint8_t level, unsigned long timeout) {
  unsigned long t0 = micros();
  while (digitalRead(SC) != level)
    if (micros() - t0 > timeout) return false;
  return true;
}

// The machine drives the clock: our bit goes out on each falling edge, theirs is read on the rising edge.
static int externalByte(uint8_t out) {
  pinMode(SC, INPUT_PULLUP);
  uint8_t in = 0;
  for (int i = 7; i >= 0; i--) {
    if (!waitFor(LOW, i == 7 ? FIRST_EDGE_US : BIT_EDGE_US)) return -1;
    digitalWrite(SO, (out >> i) & 1);
    if (!waitFor(HIGH, BIT_EDGE_US)) return -1;
    in = (in << 1) | (digitalRead(SI) ? 1 : 0);
  }
  return in;
}

// We drive the clock.
static uint8_t internalByte(uint8_t out) {
  pinMode(SC, OUTPUT);
  digitalWrite(SC, HIGH);
  uint8_t in = 0;
  for (int i = 7; i >= 0; i--) {
    digitalWrite(SC, LOW);
    digitalWrite(SO, (out >> i) & 1);
    delayMicroseconds(HALF_BIT_US);
    digitalWrite(SC, HIGH);
    in = (in << 1) | (digitalRead(SI) ? 1 : 0);
    delayMicroseconds(HALF_BIT_US);
  }
  pinMode(SC, INPUT_PULLUP);
  return in;
}

// One byte the way the Game Boy sends it. Returns the machine's status byte, or -1 if it didn't clock.
static int sendByte(uint8_t b) {
  int status = externalByte(b);
  if (status < 0) return -1;
  internalByte(0x00);
  return status;
}

static int readByte() {
  unsigned long t0 = millis();
  while (!Serial.available())
    if (millis() - t0 > 2000) return -1;
  return Serial.read();
}

void setup() {
  pinMode(SC, INPUT_PULLUP);
  pinMode(SI, INPUT_PULLUP);
  pinMode(SO, OUTPUT);
  digitalWrite(SO, HIGH);
  Serial.begin(115200);
}

void loop() {
  if (!Serial.available()) return;
  int c = Serial.read();
  if (c == 'V') {
    Serial.print("KKGB 1\n");
  } else if (c == 'S') {
    int s = sendByte(0x80);
    if (s < 0) {
      Serial.write('T');
      Serial.write((uint8_t)0);
      Serial.write((uint8_t)0);
    } else {
      Serial.write('S');
      Serial.write((uint8_t)s);
    }
  } else if (c == 'D') {
    int hi = readByte(), lo = readByte();
    if (hi < 0 || lo < 0) return;
    unsigned int n = (hi << 8) | lo;
    uint8_t buf[64];
    if (n > sizeof(buf)) n = sizeof(buf);
    for (unsigned int i = 0; i < n; i++) {
      int v = readByte();
      if (v < 0) return;
      buf[i] = v;
    }
    int last = 0;
    for (unsigned int i = 0; i < n; i++) {
      last = sendByte(buf[i]);
      if (last < 0) {
        Serial.write('T');
        Serial.write((uint8_t)(i >> 8));
        Serial.write((uint8_t)i);
        return;
      }
    }
    Serial.write('K');
    Serial.write((uint8_t)last);
  }
}
