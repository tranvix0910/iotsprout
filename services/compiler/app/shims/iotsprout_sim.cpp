// IoTSprout ESP32 simulation harness. The compiler adds this file to every ESP32 sketch.
//
// QEMU's ESP32 GPIO model does not expose pin levels, so this file replaces the Arduino
// pin functions and reports them over UART1, which the simulator reads as a second serial
// port. UART0 (Serial) is left to the sketch. Line protocol, one message per line:
//   firmware -> simulator   D <gpio> <0|1> <ms>                    digital output level
//                           P <gpio> <duty> <max> <freq_hz> <ms>   PWM (analogWrite, ledcWrite)
//                           T <gpio> <freq_hz> <duration_ms> <ms>  tone(); freq 0 = noTone()
//                           R <ms>                                 booted, waiting for inputs
//                           H <ms>                                 heartbeat, once a second
//   simulator -> firmware   I <gpio> <0|1|2>                       input level; 2 = not driven
//                           A <gpio> <millivolts>                  analog input
//                           S                                      all inputs sent
// Before setup() the firmware sends R and waits up to 200 ms for S, so the levels the
// simulator already holds (a pressed button, a pot position) are in place when setup() runs.
// pinMode, digitalWrite, digitalRead, attach/detachInterrupt and analogRead* replace the
// core's weak definitions. analogWrite, ledcAttach*, ledcWrite, tone and noTone are wrapped
// with the linker's --wrap (see app/main.py), because the core does not mark them weak.
#include <Arduino.h>
#include "hal/uart_ll.h"

#define NPINS SOC_GPIO_PIN_COUNT

// On the ESP32-S3 and C3 DevKits LED_BUILTIN is the addressable RGB LED, numbered
// SOC_GPIO_PIN_COUNT + its GPIO (48 and 8). The core would drive it over RMT; here it is a
// plain GPIO, so Blink with LED_BUILTIN reports that pin like any other.
#ifdef RGB_BUILTIN
static inline uint8_t gpioOf(uint8_t pin) {
  return pin == RGB_BUILTIN ? RGB_BUILTIN - SOC_GPIO_PIN_COUNT : pin;
}
#else
static inline uint8_t gpioOf(uint8_t pin) { return pin; }
#endif

extern "C" {
void __pinMode(uint8_t pin, uint8_t mode);
void __digitalWrite(uint8_t pin, uint8_t val);
void __real_analogWrite(uint8_t pin, int value);
bool __real_ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution);
bool __real_ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel);
bool __real_ledcWrite(uint8_t pin, uint32_t duty);
}

static portMUX_TYPE mux = portMUX_INITIALIZER_UNLOCKED;
static uint8_t modes[NPINS];
static int8_t outLevel[NPINS];
static int8_t driven[NPINS];  // level the simulator drives on an input; -1 = not driven
static uint16_t millivolts[NPINS];
static uint8_t ledcBits[NPINS];
static uint32_t ledcFreq[NPINS];
static uint8_t adcBits = 12;
static char rxLine[32];
static uint8_t rxLen;
static volatile bool synced;

struct Isr {
  voidFuncPtrArg fn;
  void *arg;
  bool withArg;
  int mode;
  int8_t last;
};
static Isr isrs[NPINS];

static void ARDUINO_ISR_ATTR putNum(char *&p, uint32_t v) {
  char tmp[10];
  int n = 0;
  do {
    tmp[n++] = '0' + v % 10;
    v /= 10;
  } while (v);
  while (n) *p++ = tmp[--n];
}

// Sends one message: a letter followed by numbers, then the current millis().
static void ARDUINO_ISR_ATTR emit(char kind, const uint32_t *nums, int count) {
  char buf[64];
  char *p = buf;
  *p++ = kind;
  for (int i = 0; i < count; i++) {
    *p++ = ' ';
    putNum(p, nums[i]);
  }
  *p++ = ' ';
  putNum(p, millis());
  *p++ = '\n';
  // Write the whole line at once so lines from different tasks never interleave. The FIFO
  // only stays full while the simulator is not reading, so wait outside the critical section.
  uint32_t len = p - buf;
  for (;;) {
    portENTER_CRITICAL_SAFE(&mux);
    bool fits = uart_ll_get_txfifo_len(&UART1) >= len;
    if (fits) uart_ll_write_txfifo(&UART1, (const uint8_t *)buf, len);
    portEXIT_CRITICAL_SAFE(&mux);
    if (fits) return;
    if (!xPortInIsrContext()) vTaskDelay(1);
  }
}

static void ARDUINO_ISR_ATTR handleLine() {
  rxLine[rxLen] = 0;
  char kind = rxLine[0];
  if (kind == 'S') synced = true;
  char *p = rxLine + 1;
  uint32_t a = strtoul(p, &p, 10), b = strtoul(p, &p, 10);
  if (a >= NPINS) return;
  if (kind == 'I') driven[a] = b > 1 ? -1 : (int8_t)b;
  if (kind == 'A') millivolts[a] = b > 3300 ? 3300 : b;
}

// Reads whatever the simulator has sent since the last call.
static void ARDUINO_ISR_ATTR pollInputs() {
  portENTER_CRITICAL_SAFE(&mux);
  for (uint32_t n = uart_ll_get_rxfifo_len(&UART1); n; n--) {
    uint8_t c;
    uart_ll_read_rxfifo(&UART1, &c, 1);
    if (c == '\n') {
      handleLine();
      rxLen = 0;
    } else if (rxLen < sizeof(rxLine) - 1) {
      rxLine[rxLen++] = c;
    }
  }
  portEXIT_CRITICAL_SAFE(&mux);
}

static int ARDUINO_ISR_ATTR levelOf(uint8_t pin) {
  if ((modes[pin] & OUTPUT) == OUTPUT) return outLevel[pin];
  if (driven[pin] >= 0) return driven[pin];
  return (modes[pin] & PULLUP) ? HIGH : LOW;
}

// Reads inputs every millisecond and runs pin interrupts from here, since the simulator
// cannot raise a GPIO IRQ. Also sends the heartbeat the simulator measures speed with.
static void pollLoop(void *) {
  uint32_t lastBeat = millis();
  for (;;) {
    pollInputs();
    if (millis() - lastBeat >= 1000) {
      lastBeat = millis();
      emit('H', nullptr, 0);
    }
    for (int pin = 0; pin < NPINS; pin++) {
      Isr &h = isrs[pin];
      if (!h.fn) continue;
      int8_t now = levelOf(pin);
      bool fire = now != h.last && (h.mode == CHANGE || (h.mode == RISING && now) ||
                                    (h.mode == FALLING && !now) || (h.mode == ONHIGH && now) ||
                                    (h.mode == ONLOW && !now));
      h.last = now;
      if (fire) h.withArg ? h.fn(h.arg) : ((voidFuncPtr)h.fn)();
    }
    vTaskDelay(1);
  }
}

extern "C" {

void ARDUINO_ISR_ATTR pinMode(uint8_t pin, uint8_t mode) {
  pin = gpioOf(pin);
  if (pin >= NPINS) return;
  __pinMode(pin, mode);
  modes[pin] = mode;  // driven[] is the outside circuit's level, so pinMode leaves it alone
  if ((mode & OUTPUT) == OUTPUT) {
    uint32_t m[] = {pin, (uint32_t)outLevel[pin]};
    emit('D', m, 2);
  }
}

void ARDUINO_ISR_ATTR digitalWrite(uint8_t pin, uint8_t val) {
  pin = gpioOf(pin);
  if (pin >= NPINS) return;
  __digitalWrite(pin, val);
  int8_t level = val ? 1 : 0;
  if (outLevel[pin] == level) return;
  outLevel[pin] = level;
  if ((modes[pin] & OUTPUT) == OUTPUT) {
    uint32_t m[] = {pin, (uint32_t)level};
    emit('D', m, 2);
  }
}

int ARDUINO_ISR_ATTR digitalRead(uint8_t pin) {
  pin = gpioOf(pin);
  if (pin >= NPINS) return LOW;
  pollInputs();
  return levelOf(pin);
}

static void attach(uint8_t pin, voidFuncPtrArg fn, void *arg, bool withArg, int mode) {
  if (pin >= NPINS) return;
  pollInputs();
  isrs[pin] = {fn, arg, withArg, mode, (int8_t)levelOf(pin)};
}

void attachInterruptArg(uint8_t pin, voidFuncPtrArg fn, void *arg, int mode) {
  attach(pin, fn, arg, true, mode);
}

void attachInterrupt(uint8_t pin, voidFuncPtr fn, int mode) {
  attach(pin, (voidFuncPtrArg)fn, nullptr, false, mode);
}

void detachInterrupt(uint8_t pin) {
  if (pin < NPINS) isrs[pin].fn = nullptr;
}

// The ADC is not emulated (reads hang on the ESP32-S3 and C3), so readings come from the
// simulator. Full scale is 3.3 V.
uint16_t analogRead(uint8_t pin) {
  if (pin >= NPINS) return 0;
  pollInputs();
  return (uint32_t)millivolts[pin] * ((1u << adcBits) - 1) / 3300;
}

uint32_t analogReadMilliVolts(uint8_t pin) {
  if (pin >= NPINS) return 0;
  pollInputs();
  return millivolts[pin];
}

void analogReadResolution(uint8_t bits) {
  if (bits >= 1 && bits <= 16) adcBits = bits;
}

void __wrap_analogWrite(uint8_t pin, int value) {
  __real_analogWrite(pin, value);
  if (pin >= NPINS) return;
  // analogWrite uses 8-bit resolution at 1 kHz unless analogWriteResolution/Frequency change it
  uint32_t m[] = {pin, (uint32_t)value, 255, 1000};
  emit('P', m, 4);
}

bool __wrap_ledcAttach(uint8_t pin, uint32_t freq, uint8_t resolution) {
  if (pin < NPINS) ledcBits[pin] = resolution, ledcFreq[pin] = freq;
  return __real_ledcAttach(pin, freq, resolution);
}

bool __wrap_ledcAttachChannel(uint8_t pin, uint32_t freq, uint8_t resolution, uint8_t channel) {
  if (pin < NPINS) ledcBits[pin] = resolution, ledcFreq[pin] = freq;
  return __real_ledcAttachChannel(pin, freq, resolution, channel);
}

bool __wrap_ledcWrite(uint8_t pin, uint32_t duty) {
  bool ok = __real_ledcWrite(pin, duty);
  if (pin < NPINS && ledcBits[pin]) {
    uint32_t m[] = {pin, duty, (1u << ledcBits[pin]) - 1, ledcFreq[pin]};
    emit('P', m, 4);
  }
  return ok;
}

// tone() aborts inside QEMU on the ESP32-S3 and C3, so the real one is never called.
void __wrap__Z4tonehjm(uint8_t pin, unsigned int freq, unsigned long duration) {
  if (pin >= NPINS) return;
  uint32_t m[] = {pin, freq, (uint32_t)duration};
  emit('T', m, 3);
}

void __wrap__Z6noToneh(uint8_t pin) {
  if (pin >= NPINS) return;
  uint32_t m[] = {pin, 0, 0};
  emit('T', m, 3);
}

// Called by the core just before setup(): every pin starts undriven, then the simulator
// sends the inputs it already holds.
void initVariant() {
  for (int i = 0; i < NPINS; i++) driven[i] = -1;
  emit('R', nullptr, 0);
  for (int i = 0; i < 200 && !synced; i++) {
    pollInputs();
    delay(1);
  }
  xTaskCreate(pollLoop, "iotsprout-poll", 4096, nullptr, 2, nullptr);
}

}  // extern "C"
