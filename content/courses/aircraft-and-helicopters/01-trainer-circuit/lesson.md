---
title: "Trainer plane: take off, fly a circuit, land"
slug: 01-trainer-circuit
order: 1
summary: "How a wing lifts and why it stalls, what ailerons, elevator and rudder do, and an Arduino autopilot that takes a 1 m trainer off the runway, flies the airfield circuit on GPS and lands it in the zone."
durationMinutes: 120
level: advanced
parts: [esc, servo, mpu6050, bmp280, gps-neo6m]
goals:
  - Work out a wing's lift from L = ½ρV²·S·C_L and the speed it needs to fly
  - Explain angle of attack and the stall, and why the stall speed matters on landing
  - Say what ailerons, elevator and rudder each do and how a servo moves them
  - Write cascaded attitude loops for a plane (bank and pitch to surface angles)
  - Fly a mission with phases (take-off roll, circuit, final approach, flare, rollout)
---

A drone holds itself up with its motors. A plane holds itself up with the air flowing over its wing, and the motor only has to overcome drag. That is why a plane flies five times longer on the same battery. The price is that a plane must keep moving: below a certain speed the wing stops lifting and the plane falls. This lesson is about that wing, the three surfaces that steer the plane, and an autopilot that flies a whole circuit.

The plane is a 1 m high-wing trainer: an EPO foam fuselage, a Clark-Y wing set at +2° to the fuselage, a tailplane with an elevator, a fin with a rudder, and tricycle gear on foam wheels. A 2212 920 KV motor turns a 9×6 prop on ESC D9. One SG90 moves both ailerons (D3), one the elevator (D5) and one the rudder (D6). An MPU6050 and a BMP280 sit on I2C, and a NEO-6M GPS on the Nano's RX. It weighs about 0.95 kg.

### How a wing lifts

The wing is tilted slightly to the air flowing past it. That tilt is the **angle of attack**, α. Air leaving the trailing edge is turned downward, and pushing air down pushes the wing up. The lift is

L = ½ · ρ · V² · S · C_L

where ρ is the air's density (1.225 kg/m³ at sea level), V the airspeed, S the wing area and C_L the lift coefficient. For a thin wing C_L grows in a straight line with α, about 0.1 per degree for a long wing (less for a short one: the sim uses the lifting-line slope 2π·AR/(AR + 2) per radian, where AR is span²/area).

For our trainer S = 1.0 m × 0.18 m = 0.18 m². To hold 0.95 kg (9.3 N) at 12 m/s:

C_L = 9.3 / (0.5 × 1.225 × 12² × 0.18) = 0.59

That is about 5° of angle of attack. Fly at 8 m/s and the wing needs C_L = 1.3, which is near what any wing can give. Speed matters squared.

### Drag

A wing that lifts also drags. Part of the drag is skin friction, which grows with V². The other part is **induced drag**: the price of turning air downward, C_Di = C_L² / (π · e · AR). It is largest when the plane flies slowly and needs a high C_L. So flying slowly costs power too, and there is a best speed in between. For this trainer it is about 11 to 12 m/s.

### The stall

C_L does not grow forever. Past about 15° the air can no longer follow the curved top of the wing. It breaks away, the lift falls and the drag jumps. That is the **stall**. The stall depends on angle, not speed. But at low speed the wing needs a high angle to make enough lift, so a slow plane is close to the stall. The speed at which even the stall angle is not enough is the stall speed. For this trainer it is about 8 m/s.

In the simulator each wing is cut into strips. Every strip has its own α from its own airflow, including the plane's roll and yaw rates. Each strip's lift follows the straight line up to the stall and then blends to a flat plate's lift. The Telemetry panel shows each wing's α and how many strips have stalled.

### The control surfaces

Each surface is a hinged flap on the back of a wing. Putting a flap down raises that wing's lift, as if the wing had more angle of attack (thin-airfoil theory gives the effectiveness from the flap's share of the chord).

- **Ailerons**, one on each wing tip, move opposite ways: left down and right up rolls the plane right. Here one servo moves both. More than 90° rolls right.
- **Elevator** on the tailplane. Trailing edge up pushes the tail down, so the nose goes up. More than 90° pitches the nose up.
- **Rudder** on the fin. It yaws the nose left or right. More than 90° yaws the nose right.

A plane turns by **banking**: rolled 20° left, part of the wing's lift points left and pulls the plane round. The rudder only helps keep the nose pointing along the turn.

### Why it is stable

The centre of mass sits about 25% back from the wing's leading edge, ahead of the **neutral point** (where the wing and tail's extra lift acts when α changes). If a gust raises the nose, both wing and tail lift more. The tail is far behind, so it wins and pushes the nose back down. Move the battery back past the neutral point and the plane is unstable in pitch, which the autopilot then has to fight.

## Step 1: Check the wiring

The aileron servo's signal goes to D3, the elevator's to D5 and the ESC's to D9. Check my work confirms all three. The rudder is on D6, the BMP280 and MPU6050 share A4 (SDA) and A5 (SCL), and the GPS's TX goes to the Nano's RX (D0).

**Hint:** On a real plane, power the servos from the ESC's BEC (its 5 V output), not from the Nano's 5 V pin. Four servos moving at once can pull hundreds of milliamps.

## Step 2: Read the sketch

The sketch is long, and every line is there to read. The parts are:

1. **The flight-controller core** from the drone courses: the MPU6050 driver, gyro calibration and the PID type.
2. **`planeAttitude()`**: attitude for a plane. A drone's filter pulls roll toward the accelerometer's "down". In a banked turn a plane's accelerometer also feels the turn, and in a balanced turn it reads "level" at any bank. So the sketch takes the turn's acceleration (speed × turn rate) out of the reading first. It also turns body rates into roll, pitch and heading rates with the Euler angle equations, because in a bank the yaw gyro no longer measures heading change alone.
3. **`updateHeight()`**: the BMP280 fused with the accelerometer, as in the altitude-hold lesson.
4. **`updatePosition()`**: GPS once a second, and dead reckoning in between (fly the position forward along the heading at the GPS speed). The GPS track also corrects the gyro heading's slow drift.
5. **The mission**: five phases in `loop()`.

The phases:

```blocks
title The mission's phases
row roll:state:"roll" -> nav:state:"nav" -> final:state:"final" -> flare:state:"flare" -> out:state:"rollout"
note roll "speed > MIN_SPEED"
note nav "last corner < 12 m"
note final "height < 1.5 m"
note flare "4 s"
```

| Phase     | What happens                                                           | Leaves when                         |
| --------- | ---------------------------------------------------------------------- | ----------------------------------- |
| `roll`    | Full throttle, rudder keeps it straight down the runway                | GPS speed over `MIN_SPEED` (10 m/s) |
| `nav`     | Climb to each corner's height, bank toward each corner                 | The last corner is within 12 m      |
| `final`   | Line up on the runway, follow a 1:20 glide path, power holds the speed | Height under 1.5 m                  |
| `flare`   | Power back, nose up just enough to slow the sink to 0.2 m/s            | 4 s later                           |
| `rollout` | Motor off, no steering, full up elevator, the grass stops it           | (the end)                           |

```blocks
title Navigation above, attitude below (pitch shown; roll is the same)
row phase:io:"mission phase" -> want:"wanted pitch" -> s:sum -> pd:"PD: 2·e − 0.3·rate" -> elev:"elevator servo" -> plane:plant:"plane"
row imu:"planeAttitude() (MPU6050)"@3
back plane -> imu "body rates, accel"
edge imu -> s - "pitch"
note pd "limited to ±25°"
```

**Hint:** Every phase sets only two numbers for the attitude loops, a wanted bank and a wanted pitch, plus the throttle. The attitude loops then turn those into surface angles. That split (navigation above, attitude below) is the cascade from the multirotor course.

## Step 3: Fly without the pitch loop

Run the start project. In the start project `float e = 0;`, so the elevator never moves. The plane rolls down the runway, lifts off once it is fast enough (the wing's +2° incidence lifts it), and then flies wherever its trim takes it. Nothing holds the height, so it never flies the circuit's corners.

**Hint:** Watch "Pitch" and "Height" in the Telemetry panel. The plane is stable, so it does not dive. It simply climbs or sinks to wherever its trim settles.

## Step 4: Write the pitch loop

Replace the line with:

```cpp
float e = constrain(2 * (wantPitch - pitch) - 0.3 * pitchRate, -25, 25);
```

This is a PD loop. The pitch error times 2 gives degrees of elevator, and the pitch rate times −0.3 damps it (the "D" part, taken from the gyro so it has no kick). The result is limited to ±25°, the elevator's travel.

Run it. The plane takes off, climbs to 8 m and turns left at the first corner. It flies back west along the far side of the circuit at 10 m, lines up and lands in the yellow zone. The checker wants:

- the four corners in order
- the height between 5 and 13 m on the circuit
- no more than 40° of bank or pitch
- the plane in the landing zone at the end, down on its wheels

```simulator
solution
```

**Hint:** The aileron loop right below it, `1.2 * (wantRoll - roll) - 0.15 * rollRate`, has the same shape. Roll needs less gain than pitch because the ailerons are bigger and farther out.

### Common mistakes

- **Aileron servo reversed.** Every roll correction rolls the plane further. It rolls over on its first turn. Real transmitters have a "servo reverse" switch for this. Here it is `AILERON_SIGN`. Always check on the bench that a right stick moves the right aileron up.
- **Flying too slowly.** Lower `MIN_SPEED` and the plane leaves the ground near the stall. It mushes along nose-high, and any turn stalls the inner wing first.
- **Pulling up to climb on the approach.** On the glide path the throttle, not the elevator, sets the speed. Pull up without power and the plane slows toward the stall.
- **Steering hard on the ground.** A nose wheel swung round at speed trips the plane over a wing. The rollout steers not at all.

## Step 5: The stall in the sandbox

Open the starter from the Fixed-wing page, and in the code change the `nav` phase's pitch limit from `12` to `25`. Then make the corner heights 30 m. The plane now asks for a steep climb. Watch the wing's α in Telemetry rise past 15°, the "stalled" count jump and the nose drop. The tail is still flying when the wing stalls, so the nose falls and the wing recovers by itself. That is a stable plane's built-in stall recovery.

**Hint:** The world test `aircraft.test.ts` proves the stall: full up elevator at low power drives α past 15°, the first stalled strip appears above 14°, and the lift falls to under 80% of its peak.

## Step 6: Going further

- Fly a right-hand circuit: mirror the corners (z positive) and swap the bank sign in the turns.
- Add a go-around: if the plane is more than 10 m off the centre line at 3 m height, climb back to 8 m and fly the last corner again.
- Make the approach steeper (`GLIDE = 0.08`). How much longer is the float in the flare, and why?

**Hint:** A steeper approach is faster at the same pitch. The extra energy has to go somewhere before the wheels touch, and it goes into the float.

## Quiz

```yaml
- question: A wing makes 9.3 N of lift at 12 m/s. How much does it make at 6 m/s at the same angle of attack?
  options:
    - About 2.3 N
    - About 4.7 N
    - About 9.3 N
  answer: 0
  explanation: Lift grows with V². Half the speed gives a quarter of the lift, 9.3 / 4 = 2.3 N.
- question: What causes a stall?
  options:
    - The angle of attack passing about 15°, where the air breaks away from the top of the wing
    - Flying below a fixed speed whatever the angle
    - The motor stopping
  answer: 0
  explanation: A stall is about angle. It happens at low speed only because the wing then needs a high angle to make enough lift.
- question: The left aileron goes down and the right one goes up. Which way does the plane roll?
  options:
    - Right
    - Left
    - It pitches up instead
  answer: 0
  explanation: The left wing lifts more and the right one less, so the left wing rises and the plane rolls right.
- question: On the final approach the plane is slow. What should the autopilot do?
  options:
    - Add power; on the glide path the throttle sets the speed
    - Pull the nose up
    - Bank harder
  answer: 0
  explanation: Pulling up trades speed for height and moves the wing toward the stall. Power adds energy.
- question: Why does a plane's accelerometer read "level" in a balanced turn?
  options:
    - It feels gravity and the turn's push together, and in a balanced turn their sum points straight down the plane's own floor
    - The gyro corrects it
    - Accelerometers cannot measure bank
  answer: 0
  explanation: That is why the sketch takes the turn's acceleration (speed × turn rate) out of the reading before trusting it.
```
