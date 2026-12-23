---
title: "Sailing upwind: apparent wind and tacking"
slug: 04-sailing-upwind
order: 4
summary: An RG65-style sailboat reads its wind vane, trims its sail with a winch servo and steers with a rudder to reach a buoy straight upwind by tacking. Learn how a sail is a wing, what apparent wind is, why a keel lets a boat sail across the wind, and why no boat can sail straight into it.
durationMinutes: 90
level: advanced
parts: [servo, wind-sensor]
goals:
  - Explain how a sail makes lift from the apparent wind, and how the keel turns it into forward motion
  - Work out the apparent wind from the true wind and the boat's own velocity
  - Read a wind vane on an analog pin and steer to keep a set angle to the wind
  - Reach a point straight upwind by tacking, and explain why pointing at it fails
---

A sailboat has no motor, yet it can sail **toward** the wind. This lesson shows how, and has your robot do it. The boat is a 650 mm RG65-class radio sailboat: a light hull, a 200 mm fin keel with a 500 g lead bulb, a swing rig (mast, boom and mainsail turn together on the mast step), a sail winch servo that lets the sheet in and out, a rudder on an SG90 and a wind vane with an anemometer on the foredeck.

Open the **Sandbox**. The sailing lake is 30 × 30 m, and a steady 4 m/s wind blows from the north. The red buoy is 12 m straight upwind of the boat.

### A sail is a wing

Wind flowing round a curved sail at a small angle of attack does the same as water round a rudder: it makes **lift**, a force across the wind, much larger than the drag along it. With the sail's area A (0.079 m² here), air density ρ = 1.225 kg/m³ and apparent wind speed v:

L = ½ · ρ · v² · A · C_L, D = ½ · ρ · v² · A · C_D

A soft sail stalls early, at about 15°: beyond that the air breaks away from its back and lift falls.

### The keel turns sideways force into forward motion

Lift is across the wind, so on most headings it pushes the boat partly forward and partly sideways. The keel stops the sideways part. It is a deep, thin foil: as soon as the boat slips sideways a little, the water meets the keel at an angle (the **leeway** angle, a few degrees) and the keel makes its own lift, sideways the other way. Most of the sail's sideways push is cancelled by the keel, and what is left is the forward part. The keel's lead bulb also sits 20 cm under the water, which gives a big righting moment against the heel.

### Apparent wind

The wind the sail feels is not the true wind. A moving boat makes its own wind, equal and opposite to its velocity, like the wind on your face when you cycle on a still day. The **apparent wind** is:

w_apparent = w_true − v_boat

Sailing across the wind, the apparent wind comes from further ahead than the true wind and is a little stronger. That is why sailors pull their sails in as the boat speeds up. The wind vane on the boat measures the apparent wind, which is exactly what the sail feels.

### The no-go zone and tacking

Point the boat straight into the wind and the sail flaps like a flag: there is no angle of attack, no lift, and the wind pushes the boat backward. Sailors call it being **in irons**. A sail can only make useful lift with the wind at least 35–45° off the bow. This sector is the **no-go zone**.

So to reach a point straight upwind, the boat sails 45° to one side of the wind for a while, then turns through the wind (a **tack**) and sails 45° to the other side, zig-zagging upwind. Each leg makes progress to windward of v · cos 45° ≈ 0.7 · v. Sailing 50° off makes the boat faster, but each metre sailed gains less; 40° gains more per metre but goes slower. Close to the best is about 45° for this boat.

### The wind vane

The vane's 16 positions each close a different resistor; with a 10 kΩ pull-up the voltage on A0 tells the direction. The starter's `windAngle()` reads A0, picks the nearest of the 16 voltages, and returns where the wind comes from in degrees relative to the bow: 0 dead ahead, positive on the right (starboard), negative on the left (port). The vane only gives 22.5° steps, which is fine for steering.

### Why no compass?

A sailboat heels 25–30° when sailing upwind. A magnetometer without tilt compensation then reads tens of degrees off, because part of the Earth's strong vertical field leaks into its horizontal axes. Steering by the wind vane is simpler and, upwind, what racing sailors do anyway: they sail by the angle to the wind.

The sailing sketch trims the sail to the apparent wind and tacks toward the buoy:

```blocks
title Sailing upwind
row vane:"wind vane" -> aw:"apparent wind" -> trim:"sail trim (winch)" -> sail:"sail lift" -> keel:"keel resists sideways" -> boat:plant:"boat"
row tack:state:"tack left / right"@2 -> rud:"rudder servo"@3
edge rud -> boat
back boat -> aw "boat velocity"
```

## Step 1: Wire the rudder, the winch and the vane

| Part pin    | Board pin | What it is                                      |
| ----------- | --------- | ----------------------------------------------- |
| wind1 VANE  | A0        | wind direction (analog)                         |
| wind1 SPEED | D2        | anemometer pulses (not used here)               |
| rudder PWM  | D10       | rudder servo                                    |
| winch PWM   | D11       | sail winch: 0° sheet all in, 180° sheet all out |

**Hint:** Both servos share the 5V and GND rails with the board; on a real boat give them their own receiver battery.

## Step 2: Trim the sail

The winch servo sets how far the boom may swing out: 0° holds it on the centreline, 180° lets it out 85°. The wind pushes the boom out against the sheet. For sailing upwind the sheet is in tight:

```cpp
winch.write(27);  // sheet in: close-hauled, the boom about 13° off the centreline
```

Run the sandbox with the rudder centred and try other winch angles on a reach (wind from the side). Watch the speed: too far in and the sail stalls, too far out and it flaps.

**Hint:** On a reach, the best trim lets the sail out until it just starts to flap at the front, then pulls it back a little.

## Step 3: Tack upwind

```cpp
const float OFF_WIND = 45;            // how close to the wind the boat sails
const unsigned long TACK_MS = 5000;   // time on each tack
int side = 1;                         // +1: wind on the right, -1: on the left
unsigned long tackedAt = 0;

void loop() {
  if (millis() - tackedAt > TACK_MS) {  // tack: put the wind on the other side
    side = -side;
    tackedAt = millis();
  }
  // Too close to the wind: bear away. Too far off: head up. More than 90 turns right.
  float error = windAngle() - side * OFF_WIND;
  rudder.write(constrain(90 + 0.8 * error, 55, 125));
  delay(20);
}
```

- `side * OFF_WIND` is where the wind should be: 45° on the right on one tack, 45° on the left on the other.
- If the wind comes from 67° on the right instead of 45°, the error is +22°: the boat is too far off the wind. Turning right brings the bow toward the wind, so the rudder goes more than 90.
- Every 5 s the target switches sides, and the same controller swings the bow through the wind onto the other tack. The boat loses speed in the tack, so tacks cost time; the legs must not be too short.

The checker runs 30 s. The boat must reach the windward buoy and never capsize. The solution gets there in about 20 s.

```simulator
solution
```

**Hint:** If the boat sits pointing into the wind and drifts back, `OFF_WIND` is too small or the rudder is the wrong way round. If it goes nowhere on a reach, check that the winch has the sheet in.

### Common mistakes

- **Pointing at the buoy.** The buoy is dead upwind: steering to it puts the boat in irons.
- **Sheet out when going upwind.** A loose sail flaps; the boat cannot point closer than about 70° and makes little progress to windward.
- **Tacking too often.** Each tack costs speed. A tack every second never lets the boat get going.
- **Mixing up the sign.** The rudder moves the stern. More than 90 turns the boat to the right.

## Step 4: Exercises and going further

- **Exercise:** Try OFF_WIND 35°, 40°, 50° and 60°. Which reaches the buoy fastest? Plot the boat's speed and its progress to windward (Position z) in the sandbox.
- **Exercise:** Make the boat sail back downwind to its start. Where does the sheet go? (All out: the sail then catches the wind like a parachute.)
- **Exercise:** Use the anemometer on D2 (2.4 km/h per pulse per second) to trim the sail by wind speed: in stronger wind, let it out a little so the boat heels less.
- **Going further:** Racing sailors talk about **velocity made good** (VMG), the speed toward the wind: v · cos(angle). A boat's polar diagram shows its speed at every wind angle, and the best upwind angle is where VMG peaks.
- **Going further:** Real autonomous sailboats (the World Robotic Sailing Championship, or ocean drones) add a GPS, a tilt-compensated compass and a path planner that decides when to tack from where the target is, not on a timer.

**Hint:** Change one thing at a time and compare the time the grader reports for reaching the buoy.

## Quiz

```yaml
- question: The true wind blows at 4 m/s from the north. The boat sails east at 1 m/s. Where does the apparent wind come from?
  options:
    - Exactly from the north, at 4 m/s
    - From a little east of north, at about 4.1 m/s
    - From the east
  answer: 1
  explanation: "Apparent wind = true wind − boat velocity. The boat's own 1 m/s 'headwind' comes from the east, so the sum comes from 14° east of north (atan(1/4)), at √(16 + 1) ≈ 4.1 m/s."
- question: What does the keel do?
  options:
    - Only adds weight
    - It resists sideways motion with its own lift and gives a righting moment with its lead bulb
    - It pushes the boat forward
  answer: 1
  explanation: The keel turns most of the sail's sideways push into a sideways force the other way, so the forward part is left; its bulb low down keeps the boat upright.
- question: Why can the boat not reach the buoy by steering straight at it?
  options:
    - The buoy is too far
    - "The buoy is dead upwind: the sail makes no lift with the wind straight ahead, and the boat is pushed back"
    - The rudder is too small
  answer: 1
  explanation: That is the no-go zone. The boat has to zig-zag at about 45° to the wind.
- question: The boat sails 45° off the wind at 0.9 m/s. How fast does it gain ground to windward?
  options:
    - 0.9 m/s
    - About 0.64 m/s
    - 0.45 m/s
  answer: 1
  explanation: 0.9 × cos 45° = 0.64 m/s. That is the velocity made good.
```
