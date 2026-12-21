---
title: "Sphere robot: rolling from the inside"
slug: 03-sphere-robot
order: 3
summary: A ball with a motor and a pendulum inside rolls by shifting its own centre of mass. Work out the torque the pendulum makes, roll to a target and brake by swinging the pendulum back.
durationMinutes: 50
level: advanced
parts: [l298n]
goals:
  - Explain how shifting the centre of mass inside a shell makes it roll
  - Work out the most torque a pendulum drive can give from its mass and swing
  - Plan a move in open loop, accelerate, brake and settle
  - Explain why a sphere robot rocks after it stops
---

A Sphero, a BB-8 toy or a hamster ball robot has no wheels outside: the whole shell rolls. The drive inside does not push on the floor at all. It moves weight around, and gravity does the rest.

The robot in the **Sandbox** tab is a clear 120 mm shell. Inside, an axle runs across it, and a pendulum hangs from the axle: the battery, the Uno and an N20 gear motor, 0.25 kg of the robot's 0.4 kg. The motor turns the pendulum about the axle, against the shell. A target spot is marked 1.8 m ahead. Roll there and stop.

### How weight makes torque

At rest the pendulum hangs straight down, its centre of mass under the axle, and the shell sits still. When the motor turns, it pushes the pendulum forward and the shell backward with the same torque (Newton's third law). The pendulum swings forward until its weight, now off to the side of the axle, balances the motor torque. Its weight m_p·g acting at a distance d·sin θ from the axle twists the shell forward:

τ = m_p · g · d · sin θ

d is the distance from the axle to the pendulum's centre of mass and θ its angle from straight down. That twist rolls the shell forward. The most it can ever give is at θ = 90°, the pendulum horizontal:

τ_max = m_p · g · d ≈ 0.25 × 9.81 × 0.03 ≈ 0.07 N·m

This is why sphere robots are gentle: their drive torque is capped by how heavy and how far from the axle the pendulum is, whatever the motor can do. Turn the motor harder and the pendulum swings up past horizontal and spins around inside the shell, which then barely moves.

### Rolling without slipping

The shell rolls without slipping on the floor, so it moves forward by its radius times the angle it turns: x = R·φ. One turn of a 120 mm ball is 2π × 0.06 ≈ 0.38 m.

The motor moves the pendulum; gravity rolls the shell:

```blocks
title Pendulum drive
row ard:"Arduino" -> mot:"N20 on the axle" -> pend:"pendulum tilts by θ" -> tq:"τ = m_p·g·d·sin θ" -> shell:plant:"shell rolls, x = R·φ"
back shell -> pend "reaction swings it back"
```

## Step 1: Check the wiring

The L298N's channel A drives the motor: ENA on D6 (PWM), IN1 on D8 and IN2 on D7. Its 12V input is on VIN (the battery) and GND on GND. In a real sphere robot all of this rides inside the shell; on the canvas it is drawn beside it.

**Hint:** ENA must be on a PWM pin (marked ~ on the Uno) for analogWrite to set the speed.

## Step 2: Roll forward

The sketch does the whole move in `setup()`, in **open loop**: it does not measure where the ball is, it follows timings worked out beforehand. Write the first part, the roll:

```cpp
Serial.println("roll");
drive(SPEED);
delay(ROLL_MS);
```

Half power for 1.3 s swings the pendulum forward and holds it there, so the shell keeps speeding up. By then the ball rolls at about 0.5 m/s.

**Hint:** Open loop is fine for a demonstration. For anything that must arrive at a precise place, add a sensor: an IMU for the shell's rotation, or wheel odometry.

## Step 3: Brake

A ball rolls on a long way when you let it go. To stop, the drive must push the other way: swing the pendulum **back**, so its weight sits behind the axle and twists the shell backward.

```cpp
Serial.println("brake");
drive(-SPEED);
delay(BRAKE_MS);
```

Then the motor goes to duty 0. Its shorted winding brakes the pendulum to the shell, and what is left of the rocking dies away. The ball comes to rest near the target.

Run it, then check your work.

**Hint:** If the ball stops short of the target, brake for less time; if it rolls past, brake for longer or roll for less.

## Step 4: Common mistakes, and going further

**Driving the wrong way.** The pendulum swings the way the motor pushes it, and the shell rolls that way. Get the sign wrong and the ball rolls away from the target.

**Full power.** At full power the pendulum swings higher and the ball goes faster: by the time the brake starts it has much more to lose, and the same brake leaves it rolling past.

**The rocking.** A sphere robot never stops dead: the pendulum and the shell swing against each other like a double pendulum. In this sandbox the ball keeps rocking by about a centimetre for a long time, because the simulator has no rolling resistance between the shell and the floor. A real shell on carpet settles faster.

**Exercises:**

- Find the roll and brake times that stop the ball 1 m ahead instead of 1.8 m.
- Make the ball go around a square. A single pendulum cannot steer; real sphere robots tilt the pendulum sideways with a second motor or use two wheels inside the shell. Which would you add, and how would it turn the ball?
- Add an MPU6050 inside the shell and stop when the gyro says the shell has turned 1.8 m / 0.06 m = 30 rad.

**Hint:** The Telemetry panel shows Position x (the ball's centre) and Speed.

## Quiz

```yaml
- question: What makes the shell roll?
  options:
    - The motor pushes on the floor
    - The pendulum's weight, swung off to one side of the axle, twists the shell
    - Air inside the shell
  answer: 1
  explanation: The motor swings the pendulum; its weight acting off-centre gives a torque m_p·g·d·sin θ on the shell.
- question: What limits the most torque a pendulum drive can give?
  options:
    - The motor's stall torque only
    - The pendulum's mass and its distance from the axle, m_p·g·d
    - The floor's friction only
  answer: 1
  explanation: Once the pendulum is horizontal, its weight's lever arm cannot grow; a stronger motor only spins it round.
- question: How do you brake a sphere robot?
  options:
    - Turn the motor off
    - Swing the pendulum backward so its weight twists the shell the other way
    - Lock the axle
  answer: 1
  explanation: Turning the motor off leaves the ball rolling; it must be pushed back the same way it was pushed forward.
- question: A 120 mm ball turns once. How far does it roll?
  options:
    - "About 0.12 m"
    - "About 0.38 m"
    - "About 0.75 m"
  answer: 1
  explanation: One turn rolls it 2πR = 2π × 0.06 m ≈ 0.38 m.
```
