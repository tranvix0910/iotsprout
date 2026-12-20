---
title: "Thrust and propellers"
slug: 01-thrust-and-props
order: 1
summary: Compute a propeller's thrust from its speed, a quadcopter's thrust-to-weight ratio and hover throttle, and the ideal power to hover.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Use the thrust coefficient formula T = Ct ρ n² D⁴
  - Explain why thrust grows with the square of speed
  - Find the hover rpm and the thrust-to-weight ratio
  - Estimate hover power from momentum theory
---

A propeller is a rotating wing. Each blade pushes air down; the air pushes the blade up. To make a drone fly, the props together must push at least the drone's weight, and to steer it they must push more than that.

### The thrust formula

Measured on a thrust stand, a propeller's thrust follows:

T = C_T × ρ × n² × D⁴

- C_T: the **thrust coefficient**, a number for that prop shape (about 0.08–0.15 for small drone props).
- ρ: air density, 1.225 kg/m³ at sea level.
- n: speed in **revolutions per second**.
- D: diameter in metres.

Thrust grows with the **square** of speed: twice the rpm is four times the thrust. It also grows with D⁴, which is why big slow props are more efficient than small fast ones.

### Thrust-to-weight

**Thrust-to-weight** (T/W) = total max thrust / weight. Below 1 the drone cannot take off. About 2 is a gentle camera drone; racing quads reach 8–10. Spare thrust is what lets a drone climb, tilt and fight wind.

### Hover

To hover, the props together push exactly the weight. Each rotor of a quad carries a quarter. Because thrust goes with rpm², the hover rpm is the max rpm × √(hover share).

### Momentum theory

The simplest model of a rotor pushes a column of air of area A down. The ideal power to make thrust T is:

P = T^1.5 / √(2 ρ A)

Real props need about 1.5–2 times this. It shows why bigger props need less power for the same thrust.

From prop speed to whether the drone can hover:

```blocks
title Prop thrust to hover
row n:io:"prop speed n" -> t:"T = C_T·ρ·n²·D⁴" -> tot:"× number of rotors" -> tw:"thrust-to-weight" -> hov:io:"hover rpm, hover power"
```

## Step 1: Thrust of one prop

Fill in `thrust()`:

```cpp
float n = rpm / 60;
return CT * RHO * n * n * pow(D, 4);
```

A 5 inch prop (0.127 m), C_T = 0.11, at 30000 rpm (500 rev/s): T = 0.11 × 1.225 × 250000 × 0.00026 = 8.76 N, about 893 g.

**Hint:** If you get a thrust millions of times too big, you used rpm directly. n is in revolutions per second.

## Step 2: Thrust-to-weight and hover

The drone weighs 600 g, 5.89 N. Four props make 35 N: T/W = 6.0.

Each rotor carries 1.47 N, 17% of its max. The hover rpm is 30000 × √0.17 = 12293 rpm, 41% of max speed. Because of the square, 17% of thrust needs 41% of speed.

**Hint:** A drone's throttle stick usually sets motor speed (or the PWM that controls it), not thrust. Hover often sits near 40–50% stick for that reason.

## Step 3: Hover power

The disc area of a 5 inch prop is 0.0127 m². Four rotors at 1.47 N each need ideally 40.5 W. With real losses, a 4S battery (14.8 V) supplies about 5 A to hover.

```simulator
solution
```

**Hint:** The power formula uses T^1.5: doubling the drone's weight needs 2.8 times the power, not twice.

### Try it in the sandbox

The multirotor models in `packages/world` use this same thrust law with each prop's catalog C_T, and a first-order lag for the motor's speed. The drones course flies them.

### Common mistakes

- **rpm instead of rev/s.**
- **Thrust proportional to rpm.** It is rpm².
- **Diameter in inches.** Convert: 1 inch = 0.0254 m.
- **Planning a drone near T/W = 1.** It can hover but not climb, turn or fight a gust.

### Exercises

1. What C_T would a 7 inch prop need to make the same thrust at 20000 rpm?
2. A 1.2 kg drone with the same props: what is its T/W and hover rpm?
3. Compare the ideal hover power of the 600 g drone with 3 inch props (same total thrust).

## Quiz

```yaml
- question: "A prop's speed doubles. Its thrust…"
  options: ["Doubles", "Quadruples", "Stays the same", "Halves"]
  answer: 1
  explanation: "T ∝ n², so 2× speed gives 4× thrust."
- question: "A quad weighs 1 kg and each motor makes 500 g max. What is T/W?"
  options: ["0.5", "1", "2", "4"]
  answer: 2
  explanation: "4 × 500 g = 2 kg of thrust for 1 kg of weight: T/W = 2."
- question: "Each rotor needs 25% of its max thrust to hover. At what fraction of max speed?"
  options: ["25%", "50%", "75%", "6%"]
  answer: 1
  explanation: "Speed ∝ √thrust: √0.25 = 0.5."
- question: "Why are bigger props more efficient for the same thrust?"
  options:
    [
      "They spin faster",
      "They move more air more slowly, which needs less power",
      "They are lighter",
      "They are not",
    ]
  answer: 1
  explanation: "Ideal power is T^1.5 / √(2ρA): a larger disc area A means less power."
```
