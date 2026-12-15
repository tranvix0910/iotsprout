// microSD card on SPI (CS = D10) with SdFat: read a file, append to another, list the root.
#include <SdFat.h>

SdFat sd;

void setup() {
  Serial.begin(115200);
  if (!sd.begin(10)) {
    Serial.println("init failed");
    return;
  }
  Serial.println(sd.fatType());
  File32 f = sd.open("HELLO.TXT");
  if (f) {
    while (f.available()) Serial.write(f.read());
    f.close();
  } else {
    Serial.println("no HELLO.TXT");
  }
  File32 log = sd.open("LOG.TXT", O_WRONLY | O_CREAT | O_APPEND);
  log.println("written by the sketch");
  log.close();
  sd.ls(LS_SIZE);
  Serial.println("done");
}

void loop() {}
