---
title: "Quad-plane VTOL: from hover to wing flight"
slug: 04-vtol-transition
order: 4
summary: "Take off like a drone and fly like a plane: a quad-plane climbs on four lift motors, speeds up on a pusher, hands its weight to the wing as the airspeed builds, and stops the lift motors once the wing carries it."
durationMinutes: 90
level: advanced
parts: [esc, servo, mpu6050, bmp280, gps-neo6m]
goals:
  - Explain why a VTOL needs a transition, and what goes wrong in it
  - Blend two control systems (a quad mixer and plane surfaces) on one airframe
  - Hand the weight from the rotors to the wing as speed builds
  - Read the stall speed off the lift equation and choose the switch-over speed
---

A plane needs a runway. A drone needs a lot of power and flies for minutes. A **quad-plane** does both: four lift motors take it straight up like a quadcopter, then a pusher motor accelerates it until the wing carries the weight, and the lift motors stop. The tricky part is the middle, the **transition**, where neither system can hold it up alone.

The plane is a 1.2 m quad-plane. Four 2212 motors with 10" props stand on booms under the wing (ESCs on D9, D10, D11 and D6, numbered as the quadcopter's: front right, rear right, rear left, front left). A fifth 2212 pushes from the back of the pod (ESC on D5). One servo moves the ailerons (D3) and one the elevator (D4). A 4S 1500 pack, an MPU6050, a BMP280 and a NEO-6M complete it. It weighs about 1.6 kg.

### Two ways to hold it up

In the hover, the four rotors carry all 15.7 N. In wing flight, the wing does:

L = ½ρV²·S·C_L

With S = 0.24 m² and C_L at most about 1.0 before the stall, the wing alone holds the weight only above

V = √(2 · 15.7 / (1.225 · 0.24 · 1.0)) ≈ 10.3 m/s

At 13 m/s it holds the weight at C_L ≈ 0.63, comfortably below the stall. So the sketch:

1. **hovers** as a quad at 8 m until 10 s;
2. **transitions**: the pusher runs at full power, and the quad's share of the throttle falls from 1 at 4 m/s to 0 at `CUT_AT` (13 m/s), so the wing takes over as fast as it can lift;
3. flies on the **wing** once the speed passes `WING_AT`: lift motors off, pusher holding 14 m/s, elevator holding the height.

```blocks
title Flight modes
row hover:state:"hover (quad)" -> trans:state:"transition" -> wing:state:"wing"
note hover "t ≥ 10 s"
note trans "speed > WING_AT"
```

### Why the wing loops run all the time

The aileron and elevator loops run in every phase. In the hover there is no airspeed, so the surfaces do almost nothing, and the quad's motors hold the attitude. As the speed builds the surfaces start to bite, and by the end of the transition they are flying the plane. So there is no moment when control is handed over all at once.

### What goes wrong

The classic transition failure is stopping the lift motors too early. Below about 10 m/s the wing cannot hold the plane. If the motors stop at 5 m/s, the plane drops until it has picked up the speed it lacked, and close to the ground that is a crash. The other way round, flying too long on the lift motors at speed, costs battery and puts heavy loads on the booms.

## Step 1: Check the wiring

The pusher ESC goes to D5 and the elevator servo to D4. Check my work confirms both.

**Hint:** Five ESCs and two servos means seven pulse outputs. Servo.h on a Nano drives up to 12 with Timer1, which is why the sketch does not use `analogWrite()` on D9 or D10.

## Step 2: Transition with no hand-over

Run the start project. In it `share = 0;` in the transition, so the lift motors stop the moment the pusher starts, at 10 s, standing still. The plane drops several metres while the pusher accelerates it to flying speed. It fails the "holds 8 m ± 1.5 m" check.

**Hint:** Watch "Height" fall and "Speed" rise. The wing starts lifting as the speed builds, too late.

## Step 3: Hand the weight over

Replace `share = 0;` with:

```cpp
share = constrain(1 - (fwd - 4) / (CUT_AT - 4), 0, 1);
```

```blocks
title The hand-over
row alt:"quad altitude loop" -> mul:"× share" -> lift:"4 lift ESCs" -> plane:plant:"quad-plane"
row fwd:io:"forward speed"@0 sh:"share = 1 at 4 m/s … 0 at CUT_AT"@1
row att:"attitude corrections (not scaled)"@1 push:"pusher ESC (full)"@2
edge fwd -> sh
edge sh -> mul
edge att -> lift
edge push -> plane
```

Below 4 m/s the quad carries everything. Between 4 and 13 m/s its share falls in a straight line, and at 13 m/s it is zero. The quad's altitude loop still runs through the hand-over. If the wing lifts less than expected, the error grows and the motors push harder.

Run it. The quad-plane climbs to 8 m and hovers. At 10 s the pusher starts, and about 4 s later it is flying on the wing at 14 m/s, the lift motors stopped, still within a metre of 8 m. The checker wants 8 m ± 0.6 m in the hover, ± 1.5 m through the transition and on the wing, no more than 20° of tilt, and the plane over the first circuit corner on the wing.

```simulator
solution
```

**Hint:** The quad's throttle is multiplied by `share`, but its attitude corrections are not. So the quad keeps the plane level right up to the end of the hand-over.

### Common mistakes

- **Cutting the lift motors early.** Below the wing's stall speed it cannot hold the plane, and it drops.
- **No elevator trim on the wing.** On the wing the plane needs about 3° of nose-up to hold its height at 13 m/s. Without it, it slowly sinks.
- **Pusher too weak.** If the pusher cannot reach `CUT_AT`, the transition never ends and the battery drains.
- **Fighting quad and wing.** If the quad's pitch loop wants level while the elevator wants nose-up, they fight. Here the quad holds level and the elevator only bites at speed.

## Step 4: Going further

- Add the back-transition: slow the pusher, bring the lift motors back in as the speed falls below 13 m/s, and land vertically on the runway.
- Transition into a 5 m/s headwind (set the sandbox's wind). Does it happen sooner or later, and why? (The wing needs airspeed, not ground speed.)
- Lower `CUT_AT` step by step and find the speed where the height check starts to fail. Compare it with the stall speed worked out above.

**Hint:** The GPS measures ground speed. In a headwind the airspeed is higher than the GPS says, so a real quad-plane uses an airspeed sensor (a pitot tube).

## Quiz

```yaml
- question: The wing area is 0.24 m², the plane weighs 15.7 N and the wing stalls at C_L = 1.0. Roughly what is the slowest speed the wing alone can hold it?
  options:
    - About 10 m/s
    - About 5 m/s
    - About 20 m/s
  answer: 0
  explanation: V = √(2W / (ρ S C_L)) = √(2 × 15.7 / (1.225 × 0.24 × 1.0)) ≈ 10.3 m/s.
- question: What goes wrong if the lift motors stop at 5 m/s?
  options:
    - The wing cannot yet hold the weight, so the plane drops until it is fast enough
    - Nothing, the pusher holds it up
    - It climbs too fast
  answer: 0
  explanation: The wing's lift grows with V². At 5 m/s it is about a quarter of what is needed.
- question: Why do the aileron and elevator loops run during the hover too?
  options:
    - With no airspeed they do almost nothing, and as speed builds they take over gradually, with no sudden hand-over
    - To keep the servos warm
    - They help the quad lift
  answer: 0
  explanation: A surface's force grows with V², so running the loops all the time blends the two control systems automatically.
```
