---
title: "Flying wing: elevon mixing"
slug: 02-flying-wing-elevons
order: 2
summary: "A plane with no tail: why a swept wing can still be stable, how two elevons do the job of ailerons and elevator, and the few lines of mixing that make a hand-launched wing climb and circle."
durationMinutes: 75
level: advanced
parts: [esc, servo, mpu6050, bmp280, gps-neo6m]
goals:
  - Explain how a tailless swept wing stays stable in pitch
  - Mix pitch and roll commands onto two elevons
  - Fly a hand launch with an autopilot that protects against the stall
---

The trainer has a tail: a small wing far behind that keeps the nose where it belongs. A flying wing has none. It is a single swept wing with a motor at the back, and it is a favourite for long-range FPV because there is almost nothing to drag. The tail's job is done by the wing's own shape and by its two control surfaces, the **elevons**.

The wing is a 1 m swept EPP wing. A 2212 motor with a 9×6 pusher prop sits at the trailing edge (ESC on D9), with a 3S 1300 pack in the nose and a belly skid. Two SG90s move the elevons: left on D3, right on D5. It carries the same avionics as the trainer and weighs about 0.5 kg. It is hand-launched: the sandbox holds it in the launcher's hand for 5 s while the sketch calibrates, then throws it at 10 m/s.

### Stable without a tail

Sweep puts the wing tips behind the centre of the wing. With the tips slightly twisted down (washout), the tips act like a tailplane. If the nose rises, the tips gain lift, and because they are behind the centre of mass they push the nose back down. For this to work the centre of mass must sit ahead of the neutral point, here about 15 mm ahead. That is why the battery is in the nose.

### Elevons

Each elevon is a flap on one wing's trailing edge. One flap per side has to do two jobs:

- **Pitch**: both elevons move the same way. Both trailing edges up push the back of the wing down, so the nose goes up.
- **Roll**: the elevons move opposite ways. Left down and right up rolls right.

So each servo gets the sum of the two commands:

```blocks
title Elevon mixing
row p:io:"pitchCmd" -> sl:sum:"left" -> l:"left elevon (D3)" -> wing:plant:"flying wing"
row r:io:"rollCmd" -> sr:sum:"right" -> rt:"right elevon (D5)"
edge p -> sr + "pitch"
edge r -> sl - "roll"
edge rt -> wing
note sl "left = pitch − roll"
note sr "right = pitch + roll"
```

```
left  = pitch − roll
right = pitch + roll
```

Here more than 90° on an elevon servo lifts its trailing edge. A pitch-up command raises both. A roll-right command lowers the left one (more lift on the left wing) and raises the right one. Getting one sign wrong is the classic flying wing crash, so check on the bench: stick back, both trailing edges up; stick right, the right one up.

### The launch

A hand launch gives the wing about 10 m/s, only a little above its stall speed. So for the first seconds the autopilot must not pull up hard. The sketch adds a stall guard to the wanted pitch: if the GPS speed falls under 9 m/s, it subtracts 3° of nose-up for every m/s below. That trades height for speed until the wing has some margin again.

## Step 1: Check the wiring

The left elevon's signal goes to D3 and the right one's to D5. Check my work confirms both.

**Hint:** The two elevon servos are mounted mirror images of each other. On the real wing, one of them turns the other way for the same pulse, and a transmitter's mixer reverses it. In this sketch both are mounted so that more than 90° lifts the trailing edge.

## Step 2: Throw it without mixing

Run the start project. In it both elevons are held at 0. The motor runs and the wing leaves the hand at 10 m/s. With no control it flies its trim, a shallow glide or climb, straight ahead. Nothing banks it into the circle, so it never reaches the first circuit corner.

**Hint:** "Roll" stays near 0 in the Telemetry panel. A trimmed flying wing flies straight, but it will not turn on its own.

## Step 3: Mix pitch and roll

Replace the two `surface(..., 0)` lines with:

```cpp
surface(left, pitchCmd - ROLL_SIGN * rollCmd);
surface(right, pitchCmd + ROLL_SIGN * rollCmd);
```

`pitchCmd` and `rollCmd` come from the same PD loops as the trainer's, with smaller gains: a flying wing's elevons are close to its centre, so each degree does less. Run it. The wing climbs to 10 m, and after 8 s it banks 20° left and circles. The checker wants it above 4 m from 10 s on, never more than 45° of bank, and its circle to pass over the first circuit corner.

```simulator
solution
```

**Hint:** If it rolls right when it should roll left and spirals in, the roll mix is backwards. Swap the signs, or set `ROLL_SIGN` to −1.

### Common mistakes

- **Roll mixed backwards.** Each correction rolls the wing further into the bank. It spirals into the ground within seconds of the throw.
- **Pitch mixed backwards.** Both elevons go down when the autopilot wants the nose up. The wing dives right off the hand.
- **Too much up after the launch.** Right off the hand the wing is near the stall. Pull up and it stalls, drops a wing and hits the ground. The stall guard prevents this.
- **Battery too far back.** Past the neutral point the wing is unstable in pitch and tumbles.

## Step 4: Going further

- Make it fly a figure eight: bank left for one circle, then right for one.
- Use the GPS to circle a point: aim the bank at a heading 90° from the bearing to the point.
- Try a 30° bank. How much more nose-up does the wing need to hold its height, and why? (In a bank the lift must be 1/cos(bank) times the weight.)

**Hint:** That is why the sketch adds `0.15 * abs(roll)` to the wanted pitch.

## Quiz

```yaml
- question: Stick back on a flying wing. What do the elevons do?
  options:
    - Both trailing edges go up
    - Left goes up, right goes down
    - Both go down
  answer: 0
  explanation: Pitch moves both elevons the same way; trailing edges up push the back of the wing down and the nose up.
- question: What keeps a tailless swept wing stable in pitch?
  options:
    - The swept, washed-out tips sit behind the centre of mass and act like a tailplane
    - The motor's thrust
    - The elevons alone
  answer: 0
  explanation: With the centre of mass ahead of the neutral point, any nose-up gust raises the tips' lift and pushes the nose back down.
- question: The wing leaves the hand at 10 m/s and the stall is at 8 m/s. What should the autopilot avoid?
  options:
    - Pulling up hard before it has gained speed
    - Running the motor
    - Holding the wings level
  answer: 0
  explanation: Pulling up raises the angle of attack. Near the stall speed that is the quickest way to stall.
```
