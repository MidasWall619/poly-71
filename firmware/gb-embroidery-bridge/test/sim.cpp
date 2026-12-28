// A simulated Jaguar/Singer machine on the link cable, to run the bridge firmware on a PC (test/embroidery.ts).
#include "Arduino.h"
#include <cstdio>
#include <deque>
// A simulated machine on the link: during the "external" half it clocks 8 bits (100 us period) and reads the
// bridge's SO on each rising edge, while putting its status on SI; during the "internal" half it reads SO when the
// bridge raises SC and answers 0xFF.
static double t = 0;              // microseconds
static int scMode = INPUT_PULLUP; // who drives SC
static int scOut = 1, so = 1;
static double extStart = -1;      // when the machine starts clocking the current byte
static uint8_t status = 0x46;     // the EM-2000 attached, small hoop, pedal down
static std::vector<uint8_t> got;  // bytes the machine received in external halves
static uint8_t cur = 0; static int bits = 0;
static std::vector<uint8_t> internalGot; static uint8_t icur = 0; static int ibits = 0;
static int lastScExt = 1;
static int machineSC() {
  if (extStart < 0) return 1;
  double dt = t - extStart;
  if (dt < 0) return 1;
  int k = (int)(dt / 100);
  if (k >= 8) return 1;
  return (dt - k * 100) < 50 ? 0 : 1;
}
static void tick(double us) {
  for (double s = 0; s < us; s += 1) {
    t += 1;
    if (scMode != OUTPUT) {
      int sc = machineSC();
      if (sc == 1 && lastScExt == 0) { cur = (cur << 1) | so; if (++bits == 8) { got.push_back(cur); bits = 0; cur = 0; extStart = -1; } }
      lastScExt = sc;
    }
  }
}
void pinMode(uint8_t p, uint8_t m) { if (p == 2) { scMode = m; if (m != OUTPUT && extStart < 0 && bits == 0) extStart = t + 300; } }
int digitalRead(uint8_t p) {
  tick(1);
  if (p == 2) return scMode == OUTPUT ? scOut : machineSC();
  if (p == 4) {
    if (scMode == OUTPUT) return 1; // answers 0xFF on internal transfers
    int sc = machineSC(); (void)sc;
    double dt = t - extStart; int k = (int)(dt / 100); if (k < 0) k = 0; if (k > 7) k = 7;
    return (status >> (7 - k)) & 1;
  }
  return 1;
}
void digitalWrite(uint8_t p, uint8_t v) {
  if (p == 3) so = v;
  if (p == 2) { if (scOut == 0 && v == 1) { icur = (icur << 1) | so; if (++ibits == 8) { internalGot.push_back(icur); ibits = 0; icur = 0; } } scOut = v; }
}
unsigned long micros() { tick(1); return (unsigned long)t; }
unsigned long millis() { return (unsigned long)(t / 1000); }
void delayMicroseconds(unsigned int us) { tick(us); }
std::deque<uint8_t> inq; std::vector<uint8_t> outq;
int SerialT::available() { return inq.size(); }
int SerialT::read() { if (inq.empty()) return -1; int v = inq.front(); inq.pop_front(); return v; }
void SerialT::write(uint8_t b) { outq.push_back(b); }
void SerialT::print(const char* s) { while (*s) outq.push_back(*s++); }
SerialT Serial;
#include "../gb-embroidery-bridge.ino"
int main() {
  setup();
  uint8_t msg[] = {'D', 0, 6, 0x80, 0x80, 0x80, 0x86, 0xB9, 0x5A};
  for (auto b : msg) inq.push_back(b);
  for (int i = 0; i < 2000 && !inq.empty(); i++) loop();
  for (int i = 0; i < 5; i++) loop();
  printf("machine got:"); for (auto b : got) printf(" %02X", b); printf("\n");
  printf("internal got:"); for (auto b : internalGot) printf(" %02X", b); printf("\n");
  printf("bridge said:"); for (auto b : outq) printf(" %02X", b); printf("\n");
  outq.clear(); inq.push_back('V'); loop(); printf("version: %.*s", (int)outq.size(), (char*)outq.data());
}
