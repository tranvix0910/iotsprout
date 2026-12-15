#include "IoTSproutMQTT.h"

#include <Wire.h>
#include <string.h>

namespace {
const uint8_t CMD_APPEND = 0x01;
const uint8_t CMD_PUBLISH = 0x02;
const uint8_t CMD_SUBSCRIBE = 0x03;
const uint8_t CMD_UNSUBSCRIBE = 0x04;
const uint8_t CMD_CLEAR = 0x05;
const uint8_t CMD_STATUS = 0x10;
const uint8_t CMD_READ = 0x11;
const uint8_t CMD_POP = 0x12;
const uint8_t CHUNK = 31;  // Wire's 32-byte buffer minus the command byte
}  // namespace

bool IoTSproutMQTT::begin() {
  Wire.begin();
  return command(CMD_CLEAR);
}

bool IoTSproutMQTT::command(uint8_t cmd, int arg) {
  Wire.beginTransmission(ADDRESS);
  Wire.write(cmd);
  if (arg >= 0) Wire.write((uint8_t)arg);
  return Wire.endTransmission() == 0;
}

bool IoTSproutMQTT::append(const uint8_t* data, unsigned int length) {
  while (length > 0) {
    uint8_t n = length > CHUNK ? CHUNK : length;
    Wire.beginTransmission(ADDRESS);
    Wire.write(CMD_APPEND);
    Wire.write(data, n);
    if (Wire.endTransmission() != 0) return false;
    data += n;
    length -= n;
  }
  return true;
}

bool IoTSproutMQTT::sendTopic(uint8_t cmd, const char* topic) {
  return command(CMD_CLEAR) && append((const uint8_t*)topic, strlen(topic)) && command(cmd);
}

bool IoTSproutMQTT::connected() { return status(nullptr) & 0x01; }

bool IoTSproutMQTT::publish(const char* topic, const char* payload, bool retain) {
  return publish(topic, (const uint8_t*)payload, strlen(payload), retain);
}

bool IoTSproutMQTT::publish(const char* topic, const uint8_t* payload, unsigned int length,
                            bool retain) {
  const uint8_t zero = 0;
  return command(CMD_CLEAR) && append((const uint8_t*)topic, strlen(topic)) &&
         append(&zero, 1) && append(payload, length) && command(CMD_PUBLISH, retain ? 1 : 0);
}

bool IoTSproutMQTT::subscribe(const char* filter) { return sendTopic(CMD_SUBSCRIBE, filter); }

bool IoTSproutMQTT::unsubscribe(const char* filter) {
  return sendTopic(CMD_UNSUBSCRIBE, filter);
}

void IoTSproutMQTT::onMessage(IoTSproutMessageCallback callback) { callback_ = callback; }

uint8_t IoTSproutMQTT::status(uint16_t* length) {
  if (!command(CMD_STATUS) || Wire.requestFrom(ADDRESS, (uint8_t)3) != 3) return 0;
  uint8_t s = Wire.read();
  uint16_t len = Wire.read();
  len |= (uint16_t)Wire.read() << 8;
  if (length) *length = len;
  return s;
}

void IoTSproutMQTT::loop() {
  uint16_t length;
  while (status(&length) & 0x02) {
    // Messages longer than the buffer are cut short; the callback sees what fits.
    uint16_t keep = length > IOTSPROUT_MQTT_MAX_MESSAGE ? IOTSPROUT_MQTT_MAX_MESSAGE : length;
    uint16_t got = 0;
    if (!command(CMD_READ)) return;
    while (got < keep) {
      uint8_t n = keep - got > 32 ? 32 : keep - got;
      Wire.requestFrom(ADDRESS, n);
      while (Wire.available() && got < keep) message_[got++] = Wire.read();
    }
    message_[got] = 0;
    command(CMD_POP);

    size_t topicLen = strnlen(message_, got);
    if (callback_ && topicLen < got) {
      callback_(message_, (const uint8_t*)message_ + topicLen + 1, got - topicLen - 1);
    }
  }
}
