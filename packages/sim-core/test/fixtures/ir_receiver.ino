// IR receiver on D2, decoded with IRremote. Prints "protocol address command repeat".
#include <IRremote.hpp>

void setup() {
  Serial.begin(115200);
  IrReceiver.begin(2);
  Serial.println("ready");
}

void loop() {
  if (IrReceiver.decode()) {
    Serial.print(getProtocolString(IrReceiver.decodedIRData.protocol));
    Serial.print(' ');
    Serial.print(IrReceiver.decodedIRData.address, HEX);
    Serial.print(' ');
    Serial.print(IrReceiver.decodedIRData.command, HEX);
    Serial.println((IrReceiver.decodedIRData.flags & IRDATA_FLAGS_IS_REPEAT) ? " R" : "");
    IrReceiver.resume();
  }
}
