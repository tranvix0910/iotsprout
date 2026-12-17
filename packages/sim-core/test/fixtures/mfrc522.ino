// MFRC522 fixture: SS 10, RST 9 on the hardware SPI bus. Prints the chip version, then each
// new card's UID and its block 4 read with the factory key A, and writes block 4 once.
#include <SPI.h>
#include <MFRC522.h>

MFRC522 rfid(10, 9);
MFRC522::MIFARE_Key key;

void setup() {
  Serial.begin(9600);
  SPI.begin();
  rfid.PCD_Init();
  Serial.print("version ");
  Serial.println(rfid.PCD_ReadRegister(MFRC522::VersionReg), HEX);
  for (byte i = 0; i < 6; i++) key.keyByte[i] = 0xFF;
}

void loop() {
  if (!rfid.PICC_IsNewCardPresent() || !rfid.PICC_ReadCardSerial()) return;
  Serial.print("uid");
  for (byte i = 0; i < rfid.uid.size; i++) {
    Serial.print(' ');
    if (rfid.uid.uidByte[i] < 0x10) Serial.print('0');
    Serial.print(rfid.uid.uidByte[i], HEX);
  }
  Serial.println();
  Serial.print("sak ");
  Serial.println(rfid.uid.sak, HEX);
  MFRC522::StatusCode s = rfid.PCD_Authenticate(MFRC522::PICC_CMD_MF_AUTH_KEY_A, 4, &key, &rfid.uid);
  Serial.print("auth ");
  Serial.println(rfid.GetStatusCodeName(s));
  byte data[16] = {'I', 'o', 'T', 'S', 'p', 'r', 'o', 'u', 't', 0, 0, 0, 0, 0, 0, 0};
  s = rfid.MIFARE_Write(4, data, 16);
  Serial.print("write ");
  Serial.println(rfid.GetStatusCodeName(s));
  byte buffer[18];
  byte size = sizeof(buffer);
  s = rfid.MIFARE_Read(4, buffer, &size);
  Serial.print("read ");
  Serial.print(rfid.GetStatusCodeName(s));
  Serial.print(' ');
  for (byte i = 0; i < 9; i++) Serial.write(buffer[i]);
  Serial.println();
  rfid.PICC_HaltA();
  rfid.PCD_StopCrypto1();
}
