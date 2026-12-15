// IoTSproutMQTT: MQTT for sketches running in the IoTSprout simulator.
//
// The sketch talks over I2C (Wire) to a virtual network module at address 0x42. The
// simulator owns the real connection, so topics here are relative to your own space:
// "led" in the sketch is "u/<your user id>/led" on the broker.
//
// Wire protocol (master = sketch). Each write transaction starts with a command byte:
//   0x01 APPEND  data...  append up to 31 bytes to the outgoing buffer
//   0x02 PUBLISH flags    publish buffer as topic '\0' payload; flags bit0 = retain
//   0x03 SUBSCRIBE        subscribe to the topic filter in the buffer
//   0x04 UNSUBSCRIBE      unsubscribe from the topic filter in the buffer
//   0x05 CLEAR            empty the outgoing buffer
//   0x10 STATUS           next read returns [status, lenLo, lenHi]
//                         status bit0 = connected, bit1 = message waiting;
//                         len = bytes in the waiting message (topic '\0' payload)
//   0x11 READ             next read returns the next bytes of the waiting message
//   0x12 POP              drop the waiting message
#pragma once

#include <Arduino.h>

#ifndef IOTSPROUT_MQTT_MAX_MESSAGE
#define IOTSPROUT_MQTT_MAX_MESSAGE 128  // topic + payload of a received message, in bytes
#endif

typedef void (*IoTSproutMessageCallback)(const char* topic, const uint8_t* payload,
                                         unsigned int length);

class IoTSproutMQTT {
 public:
  static const uint8_t ADDRESS = 0x42;

  // Starts Wire. Returns false when no network module answers.
  bool begin();
  // True while the simulator is connected to the broker.
  bool connected();
  bool publish(const char* topic, const char* payload, bool retain = false);
  bool publish(const char* topic, const uint8_t* payload, unsigned int length,
               bool retain = false);
  bool subscribe(const char* filter);
  bool unsubscribe(const char* filter);
  void onMessage(IoTSproutMessageCallback callback);
  // Call often from loop(): delivers waiting messages to the callback.
  void loop();

 private:
  bool command(uint8_t cmd, int arg = -1);
  bool append(const uint8_t* data, unsigned int length);
  bool sendTopic(uint8_t cmd, const char* topic);
  uint8_t status(uint16_t* length);

  IoTSproutMessageCallback callback_ = nullptr;
  char message_[IOTSPROUT_MQTT_MAX_MESSAGE + 1];
};
