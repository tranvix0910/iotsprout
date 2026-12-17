// T15.30 lockstep spike firmware. Every SYNC_MS simulated milliseconds it stops at the
// iots_pt label; the host (lockstep_spike.py) breaks there over QEMU's gdbstub, reads buf[1]
// (the firmware's millis()), writes a "sensor" value into buf[0] and moves PC past the label.
// Serial prints a running checksum of the values it saw, so two runs can be compared.
#ifndef SYNC_MS
#define SYNC_MS 1
#endif
volatile uint32_t buf[2];
extern "C" char iots_pt[], iots_pt_end[];
extern "C" void __attribute__((noinline)) iots_sync() {
  asm volatile(".global iots_pt\n.global iots_pt_end\niots_pt:\n_nop\niots_pt_end:\n" ::: "memory");
}
uint32_t sum = 0;
void setup() {
  Serial.begin(115200);
  Serial.printf("ADDR %lx %lx %lx\n", (unsigned long)iots_pt, (unsigned long)iots_pt_end,
                (unsigned long)buf);
}
void loop() {
  static uint32_t last = 0, lastPrint = 0;
  uint32_t now = millis();
  if (now != last && now % SYNC_MS == 0) {
    last = now;
    buf[1] = now;
    iots_sync();
    sum = sum * 31 + buf[0];
  }
  if (now - lastPrint >= 500) {
    lastPrint = now;
    Serial.printf("T %lu %lu %lu\n", now, (unsigned long)buf[0], sum);
  }
}
