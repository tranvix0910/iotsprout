---
title: "Project: smart garden"
slug: 05-smart-garden
order: 5
summary: "The capstone: a garden that measures its soil, waters itself with a pump relay, reports to the dashboard and raises alerts."
durationMinutes: 60
level: intermediate
parts: [potentiometer, relay, led, resistor]
goals:
  - Combine a sensor, an actuator and MQTT in one device
  - Use two thresholds (hysteresis) so a pump does not flicker
  - Let a dashboard switch the device's behaviour, and send alerts
---

Time to put the course together. You will build a **smart garden**: it reads the soil moisture, switches a water pump on when the soil is dry and off when it is wet, publishes everything to the broker, lets you switch automatic watering off from the dashboard, and raises an alert when the soil gets very dry.

In the simulator a knob stands in for the soil moisture probe: turned down is dry, turned up is wet. A real probe gives the same kind of voltage.

The [dashboard](/dashboard) already starts with widgets for this project: a moisture gauge and chart, the pump state, an "Automatic watering" switch and the alerts.

## Step 1: Wire the garden

The parts are placed for you. Wire them:

1. **Soil probe** (the knob): **SIG** to **A0**, **VCC** to **5V**, **GND** to **GND**.
2. **Pump relay**: **COIL1** to **pin 7**, **COIL2** to **GND**.
3. **Alert LED**: **pin ~9** to the resistor, the resistor to the LED's **A** leg, and the LED's **C** leg to **GND**.

A **relay** is a switch worked by an electromagnet. A small current from pin 7 through its **coil** pulls the contacts over, and those contacts can switch a much bigger load, like a 12 V pump, that the Arduino could never power itself. The pump circuit stays completely separate from the board.

What you should see: the four wiring checks pass.

**Hint:** In a real build, drive the relay coil through a transistor and a diode (most relay modules have both on board). A bare coil needs more current than a pin can give.

## Step 2: Connect and listen

Set `PUMP` and `ALERT_LED` as outputs, start MQTT, register `onMessage` and subscribe to `garden/auto`. Publish the pump's starting state, `off`, retained on `garden/pump`, so the dashboard knows it from the start.

In `onMessage`, `on` on `garden/auto` sets a variable `automatic` to `true`. `off` sets it to `false` and also switches the pump off.

What you should see: the sketch compiles and the dashboard's Pump widget shows `off`.

**Hint:** Keep the payload check from Remote control: compare the length and the bytes with `memcmp`.

## Step 3: Publish the moisture

Every 500 ms, read A0, turn it into a percentage with `map(analogRead(SOIL), 0, 1023, 0, 100)` and publish it on `garden/moisture`. Use the `millis()` timer, not `delay`, so `garden/auto` messages still arrive.

What you should see: the gauge and chart on the dashboard follow the knob.

**Hint:** With the knob at its starting position the garden publishes `68`.

## Step 4: Water automatically

A simple rule would be "pump on below 40 %, off above 40 %". But a reading that hovers around 40 % would click the pump on and off many times a second. Real controllers use two thresholds instead, called **hysteresis**:

```cpp
if (automatic) {
  if (moisture < DRY) setPump(true);       // DRY = 30
  else if (moisture > WET) setPump(false); // WET = 60
}
```

Between 30 % and 60 % nothing changes, so the pump keeps doing what it was doing.

```blocks
title Pump with hysteresis
row off:state:"PUMP OFF" on:state:"PUMP ON"
edge off -> on "auto and < 30 %"
back on -> off "> 60 % or auto off"
note off "30–60 %: no change"
```

Write `setPump(on)` so it only acts on a change: it sets the pin, remembers the state, and publishes `on` or `off` retained on `garden/pump`. Publishing only changes keeps the broker quiet.

What you should see: turn the knob down, and the relay clicks on; turn it up past 60 %, and it switches off. Flip "Automatic watering" off on the dashboard, and dry soil no longer starts the pump.

**Hint:** If the pump runs while the soil is wet, the two comparisons are swapped.

## Step 5: Raise alerts

Below 20 % the plants are in trouble. When the soil becomes very dry, light the alert LED and publish a retained alert on `garden/alert`, for example `Soil is very dry: 14%`. When it recovers, turn the LED off and publish `ok`. As with the pump, act only when the state changes.

`snprintf(alert, sizeof alert, "Soil is very dry: %d%%", moisture)` builds the text. `%d` is replaced by the number, and `%%` prints a percent sign.

What you should see: the Alerts widget shows the message and the LED lights; both clear when you turn the knob up.

**Hint:** Keep a variable `alerting` and compare it with `moisture < VERY_DRY`, so the alert is sent once, not every 500 ms.

## Quiz

```yaml
- question: Why does the garden use two thresholds (30 % and 60 %) instead of one?
  options:
    - So the pump does not switch on and off rapidly when the reading hovers near one value
    - Because the sensor has two outputs
    - To save memory
  answer: 0
  explanation: That gap is called hysteresis. Thermostats and pumps use it so they do not wear out.
- question: What does the relay do in this circuit?
  options:
    - It measures the soil moisture
    - It lets a small current from the Arduino switch a separate, bigger pump circuit
    - It connects the Arduino to WiFi
  answer: 1
  explanation: The coil is driven by pin 7; its contacts switch the pump's own power supply.
- question: Why are the pump state and the alert published as retained messages?
  options:
    - Retained messages are faster
    - A dashboard opened later still shows the current pump state and alert
    - The broker refuses messages that are not retained
  answer: 1
  explanation: Without retain, a dashboard opened after the change would show nothing until the next change.
- question: Why publish the pump state only when it changes?
  options:
    - It keeps the broker and dashboards quiet, and each message then means something happened
    - MQTT can only send each message once
    - Because the relay can only switch once
  answer: 0
  explanation: Readings are sent on a timer; states are sent on change.
```
