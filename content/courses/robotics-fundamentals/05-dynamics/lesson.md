---
title: "Dynamics basics"
slug: 05-dynamics
order: 5
summary: Use Newton's second law to find a robot's drive force, acceleration, grip limit and steepest slope, then simulate it speeding up step by step.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Turn wheel torque into a drive force
  - Apply F = m a with rolling resistance and gravity on a slope
  - Explain when wheels slip
  - Simulate motion with Euler integration
---

Kinematics says how the robot moves if the wheels turn. **Dynamics** says whether they can: how much force the motors make, how fast that accelerates the robot's mass, and when the tyres let go. The sandbox's physics engine does this for every body, 1000 times a second. Doing it by hand for one robot tells you what to expect and why.

### From torque to force

A wheel of radius r with torque τ on it pushes the floor back with a force F = τ / r, and the floor pushes the robot forward with the same force. A smaller wheel gives more force from the same motor but less speed.

A DC motor's torque is highest at a standstill (**stall torque**) and falls in a straight line to zero at its **no-load speed**. At ground speed v:

τ(v) = τ_stall × (1 − v / v_max)

### Newton's second law

The robot speeds up by a = F_net / m, where F_net is the drive force minus everything that resists:

- **Rolling resistance**: C_rr × m × g, with C_rr ≈ 0.01–0.05 for small rubber tyres on a hard floor.
- **Gravity on a slope** of angle α: m × g × sin α.
- **Air drag**, tiny at robot speeds; ignored here.

### Grip

Tyres can only push as hard as friction allows: F_max = μ × N, with N the weight on the driven wheels and μ about 0.6–0.9 for rubber on a floor. Ask for more and the wheel spins.

One Euler step of the robot's motion, repeated every dt:

```blocks
title From torque to motion
row pwm:io:"motor torque τ(v)" -> f:"F = τ / r, capped at μN" -> s:sum -> a:"a = F_net / m" -> v:"v += a·dt" -> x:io:"x += v·dt"
row res:"rolling + slope"@2
edge res -> s "−"
back v -> pwm "speed lowers torque"
```

## Step 1: The drive force

The robot weighs 1.2 kg and has two 65 mm wheels with 0.08 N·m each at stall (after the gearbox). Fill in `driveForce()`:

```cpp
float torque = STALL_TORQUE * (1 - v / TOP_SPEED);
return 2 * torque / WHEEL_R;
```

At v = 0 that is 2 × 0.08 / 0.0325 = 4.92 N.

**Hint:** WHEEL_R is the radius, half of the 65 mm diameter. Dividing by the diameter halves the force.

## Step 2: Acceleration, grip and slopes

The sketch then works out:

- Rolling resistance: 0.03 × 1.2 × 9.81 = 0.35 N. Net force 4.57 N, so a = 3.81 m/s².
- Grip: 0.7 × 1.2 × 9.81 = 8.24 N. The motors make 4.92 N, so the wheels do not spin. With stronger motors they would, and more torque would not help.
- Steepest slope: the motors must beat m g sin α plus rolling, so α = asin(4.57 / 11.77) = 22.8°.

**Hint:** All the weight here sits on the two drive wheels. On a car with a caster carrying part of the weight, use only the share on the driven wheels for the grip.

## Step 3: Simulate it with Euler steps

Force depends on speed, so the acceleration changes as the robot speeds up. The simplest way to follow that is **Euler integration**: chop time into small steps dt and repeat

- a = F(v) / m
- v = v + a × dt
- x = x + v × dt

With dt = 1 ms the robot reaches 90% of its top speed after 0.25 s and 6.4 cm. That is why a robot that "drives 20 cm" with a timed `delay()` covers less than expected: it spends the first few centimetres speeding up.

```simulator
solution
```

**Hint:** Make dt small compared with how fast things change. Here the robot's time constant is about 0.1 s, so 1 ms steps are plenty. The sandbox runs its physics at 1 kHz for the same reason.

### Try it in the sandbox

Open the [2WD car that drives a square](/playground?example=robot-square), press Run, and open the telemetry's speed plot. The curve rises fast and flattens, like the Euler run here. Then try the [4WD skid-steer car](/playground?example=robot-4wd) spinning on the spot, where the tyres must slide sideways and the grip limit decides how fast it can turn.

### Common mistakes

- **Diameter for radius.** F = τ / r.
- **Forgetting the gearbox.** The torque at the wheel is the motor's torque times the gear ratio (times its efficiency). The next lesson covers it.
- **Too large a time step.** With dt larger than the time constant, Euler integration overshoots and can even blow up.
- **Assuming more torque always helps.** Past the grip limit the wheel just spins.

### Exercises

1. Double the mass. What happens to the acceleration and the steepest slope?
2. Change the wheel to 100 mm. Find the new force, top speed (scale it by the radius) and time to 90% speed.
3. Add a 10° slope to the Euler loop. What top speed does the robot reach uphill?

## Quiz

```yaml
- question: "A wheel of radius 0.05 m has 0.1 N·m of torque. What force does it push with?"
  options: ["0.005 N", "0.5 N", "2 N", "20 N"]
  answer: 2
  explanation: "F = τ / r = 0.1 / 0.05 = 2 N."
- question: "Where is a DC motor's torque highest?"
  options: ["At no-load speed", "At half speed", "At stall (zero speed)", "It is constant"]
  answer: 2
  explanation: "Torque falls linearly from its stall value at 0 rpm to zero at no-load speed."
- question: "A robot's motors could push 10 N, but μ m g is only 6 N. What happens at full power?"
  options:
    [
      "It accelerates with 10 N",
      "The wheels spin and it pushes with about 6 N",
      "It stops",
      "The motors burn out at once",
    ]
  answer: 1
  explanation: "Friction limits the force the tyres can pass to the floor; beyond that they slip."
- question: "In Euler integration, what do you update each step?"
  options:
    [
      "Only the position",
      "Speed from acceleration, then position from speed",
      "Only the force",
      "The mass",
    ]
  answer: 1
  explanation: "a = F / m, then v += a dt, then x += v dt."
```
