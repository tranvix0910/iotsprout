---
title: "Twin-propeller boat: floating and thrust"
slug: 01-twin-boat
order: 1
summary: A catamaran with two thrusters on an L298N crosses a pool. Learn why it floats, how deep it sits, why it stays upright, and why a boat keeps going after the motors stop.
durationMinutes: 60
level: beginner
parts: [l298n]
goals:
  - Explain buoyancy with Archimedes' principle and work out how deep a hull sits
  - Explain why a wide hull stays upright (the centre of buoyancy moves as it heels)
  - Drive two thrusters from an L298N and steer by running them at different speeds
  - Use water drag to stop a boat, and predict how far it coasts
---

Your first water robot is a small survey catamaran: two 600 mm pontoons joined by a deck plate, an Uno, an L298N motor driver, a 2S 18650 pack and two mini thrusters, one under the stern of each pontoon. It looks like a 2WD car, and it is driven like one: left thruster on the L298N's channel A, right one on channel B. The difference is the ground under it. There is none, so first you need to understand why it does not sink.

Open the **Sandbox** tab. The boat floats in a 6 × 4 m pool with 50 cm of water. The green circle 3 m ahead is the finish buoy.

### Why a boat floats: Archimedes

Push an empty bottle under water and you feel it push back. The water around any object presses on it, and the pressure grows with depth: p = ρ·g·h, with ρ the density of water (997 kg/m³ for fresh water), g = 9.81 m/s² and h the depth. The bottom of the object is deeper than its top, so the water pushes up on the bottom harder than it pushes down on the top. Add it all up and you get **Archimedes' principle**:

F_buoyancy = ρ · g · V_submerged

The water pushes up with the weight of the water the object pushes out of the way. A hull sinks until that force equals its weight:

ρ · V_submerged = m, so V_submerged = m / ρ

Your boat weighs 0.73 kg, so it sinks until it has pushed away 0.73 kg of water: 0.73 / 997 = 0.73 L. Each pontoon is a 70 mm tube, 600 mm long, about 2.2 L. Together they hold 4.4 L, so the boat floats with only a sixth of the pontoons under water, about 3 cm deep. That spare volume is its **reserve buoyancy**: you could load 3.6 kg more before the decks went under.

### Why it stays upright

A floating boat has two centres. Its weight acts at the **centre of mass** G. The buoyant force acts at the **centre of buoyancy** B, the centre of the water it pushes away. Level, B is straight under G and nothing turns.

Now heel the boat a little to the right. The right pontoon goes deeper and the left one comes up: the underwater shape moves to the right, and B moves with it, outward past G. Buoyancy now pushes up on the right of G while gravity pulls down at G, and the pair of forces turns the boat back upright. That is called a **righting moment**. A catamaran's pontoons are 20 cm apart, so B moves a long way as it heels and the boat is very stiff. A narrow canoe moves B only a little and feels tippy.

The simulator does exactly this. It cuts every part of the hull into small cells, checks how much of each cell is under the surface, and pushes up on each cell with ρ·g·(its volume under water). Shape and trim come out on their own.

### Thrust and drag

Each thruster is a small propeller in a duct. Its datasheet gives the **bollard pull**, the thrust when the boat is tied up: 0.6 kgf (5.9 N) ahead, less astern. Propeller thrust grows with the square of its speed, and the motor's speed with its voltage, so half the PWM gives about a quarter of the thrust.

Moving through water, the boat feels **drag** against its motion:

F_drag = ½ · ρ · C_d · A · v²

A is the area facing the flow and C_d the drag coefficient: about 0.2 for a pontoon with a round nose moving end-on, 1 or more sideways. Drag grows with the square of speed, so the boat speeds up until drag equals thrust. Two 5.9 N thrusters against ½ · 997 · 0.2 · (2 × 0.0049 m²) · v² give v ≈ 2.4 m/s; in the sandbox the thrusters also lose thrust as the boat speeds up (the water already arrives at the propeller), and it settles at about 1.8 m/s.

There are no brakes on a boat. When the thrusters stop, only drag slows it, and since drag falls with v², the boat coasts a long way. Plan your stops.

Two thrusters push and steer; the water lifts and slows:

```blocks
title Twin-propeller boat
row ard:"Arduino" -> drv:"L298N" -> thr:"2 thrusters" -> s:sum -> boat:plant:"catamaran"
row drag:"drag ∝ v²"@2
edge drag -> s "−"
back boat -> drag "speed"
```

## Step 1: Wire the L298N

The motor driver is already on the canvas. Check the two enable pins, which set each thruster's speed with PWM:

| L298N pin | Board pin | What it does                            |
| --------- | --------- | --------------------------------------- |
| ENA       | D9        | left thruster speed (PWM)               |
| IN1, IN2  | D8, D7    | left thruster direction                 |
| IN3, IN4  | D5, D4    | right thruster direction                |
| ENB       | D3        | right thruster speed (PWM)              |
| 12V, GND  | VIN, GND  | the pack feeds the motors and the board |

**Hint:** Both enable pins must be PWM pins (marked ~ on the Uno). D9 and D3 are.

## Step 2: Read the driver code

The starter sketch has the same `drive(left, right)` helper as the 2WD car lessons:

```cpp
void drive(int left, int right) {
  left = constrain(left, -255, 255);
  right = constrain(right, -255, 255);
  digitalWrite(IN1, left >= 0 ? HIGH : LOW);
  digitalWrite(IN2, left >= 0 ? LOW : HIGH);
  digitalWrite(IN3, right >= 0 ? HIGH : LOW);
  digitalWrite(IN4, right >= 0 ? LOW : HIGH);
  analogWrite(ENA, abs(left));
  analogWrite(ENB, abs(right));
}
```

A positive speed spins a thruster ahead, a negative one astern. Equal speeds push the boat straight. A faster left thruster pushes the left side harder, so the boat turns right, the same as a tank or a 2WD car.

**Hint:** Try `drive(255, 100)` for a few seconds in the sandbox and watch the boat curve to the right.

## Step 3: Cross the pool and stop

Fill in `setup()`:

```cpp
void setup() {
  driverPins();
  drive(200, 200);   // both thrusters at the same speed: straight ahead
  delay(1800);       // about 2.5 m, then it coasts
  drive(0, 0);       // the boat coasts and stops in the water's drag
}
```

At PWM 200 each thruster gives (200 / 255)² = 61% of its full thrust, and the boat reaches about 1.5 m/s within a second. It reaches the buoy after about 2.1 s, coasts on for a metre or so and stops before the far wall. Run it and watch the telemetry: **Position y** stays near 0.5 m (the water level) the whole time, and the speed falls off slowly after the stop.

The checker runs 6 s. The boat must stay afloat and upright, reach the finish buoy within 3.5 s, and touch no wall.

```simulator
solution
```

**Hint:** If the boat hits the far wall, it is coasting too far: stop the thrusters earlier. If it never reaches the buoy, check that both speeds have the same sign.

### Common mistakes

- **One thruster wired or coded backward.** `drive(200, -200)` spins the boat on the spot. On a real boat you would swap the thruster's two wires, or negate that side in code.
- **Forgetting to stop.** Water drag is small at low speed, so a boat never stops quickly. It runs into the wall at the far end of the pool.
- **Expecting brakes.** `drive(0, 0)` lets the propellers spin down; it does not hold the boat. To stop sooner, run the thrusters astern for a moment, as a ship does.

## Step 4: Exercises and going further

- **Exercise:** How heavy a load could the boat carry before the pontoons go under? (4.4 L of pontoons, 0.73 kg of boat.) Check your answer: about 3.6 kg.
- **Exercise:** Make the boat do a full circle and come back to where it started. Try `drive(220, 120)` and time it.
- **Exercise:** Stop the boat in half the distance by running both thrusters astern (`drive(-200, -200)`) for 300 ms after the stop.
- **Going further:** Real survey catamarans carry a sonar, a GPS and a compass, and drive in lawn-mower lines over a lake to map its depth. Lesson 3 adds the GPS and compass.
- **Going further:** Thrusters have a pitch speed: when the water arrives at the propeller as fast as its blades screw through it, it stops pushing. That is why a boat's top speed is limited even with no drag.

**Hint:** Try one exercise at a time and watch the telemetry plot of speed over time.

## Quiz

```yaml
- question: A boat weighs 2 kg. How much fresh water does it push away when it floats?
  options:
    - 2 L (2 kg of water)
    - It depends on the shape of the hull
    - 20 L
  answer: 0
  explanation: "A floating hull sinks until the water it pushes away weighs as much as the boat: 2 kg, which is 2 L of fresh water. The shape decides how deep that is, not how much."
- question: Why does a catamaran feel more stable than a narrow canoe?
  options:
    - It is heavier
    - When it heels, its centre of buoyancy moves far to the low side, making a large righting moment
    - Its motors are bigger
  answer: 1
  explanation: The wide pontoons move the underwater volume, and with it the centre of buoyancy, a long way as the boat heels. Buoyancy then pushes the low side back up.
- question: The left thruster runs at 255 and the right one at 100. Which way does the boat turn?
  options:
    - Left
    - Right
    - It goes straight
  answer: 1
  explanation: The left side is pushed harder, so the bow swings to the right, as with a 2WD car or a tank.
- question: Why does a boat keep moving a long way after its thrusters stop?
  options:
    - Water has no friction
    - Drag falls with the square of the speed, so at low speed almost nothing slows it down
    - The current pushes it
  answer: 1
  explanation: At half the speed the drag is a quarter. The slower the boat goes, the weaker the force that slows it, so it coasts for a long time.
```
