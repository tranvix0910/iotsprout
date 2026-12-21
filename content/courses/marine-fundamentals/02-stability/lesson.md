---
title: "Hull stability"
slug: 02-stability
order: 2
summary: Find a hull's centre of buoyancy, metacentre and metacentric height, and see how a high centre of gravity makes a boat capsize.
durationMinutes: 50
level: intermediate
parts: []
goals:
  - Explain the centre of gravity, the centre of buoyancy and the metacentre
  - Compute the metacentric height GM of a box hull
  - Compute the righting moment at a heel angle
  - Predict the roll period
---

A boat floats if buoyancy matches its weight. Whether it stays **upright** is a different question: it depends on where the weight sits and how the hull's shape moves the buoyancy when it tilts. Every boat robot in this site is checked against this.

### Three points

- **G**, the centre of gravity, where the weight acts. Heavy things low (batteries, motors) bring it down.
- **B**, the centre of buoyancy, the centre of the displaced water. For a box hull it is at half the draft.
- **M**, the **metacentre**. When the hull heels a little, B moves sideways towards the deeper side. The buoyancy then acts on a line that crosses the centre line at M.

### Metacentric height

GM = KB + BM − KG, all measured up from the keel K:

- KB = T / 2 for a box.
- BM = I / V, where I = L B³ / 12 is the second moment of the waterplane area about the centre line, and V is the displaced volume.
- KG is the height of G.

If GM > 0, the heeled boat's weight and buoyancy make a **righting moment** that rolls it back:

M_right = m × g × GM × sin(heel)

If GM < 0, the same pair of forces rolls it further over: it capsizes.

### Roll period

A stable hull rocks back and forth with a period of about T = 2π k / √(g × GM), where k is the radius of gyration for roll (roughly 0.35 × beam). Large GM rocks fast and jerky ("stiff"); small GM rocks slowly ("tender").

How the hull's numbers become a righting moment:

```blocks
title Metacentric height
row kb:"KB = T/2" -> s:sum -> gm:"GM" -> mr:"M = m·g·GM·sin(heel)" -> out:io:"rights or capsizes"
row bm:"BM = I / V"@0
row kg:"KG (load height)"@0
edge bm -> s
edge kg -> s "−"
```

## Step 1: BM

The hull: 40 × 20 cm, 1.6 kg, draft 2.0 cm. Fill in the second moment of area:

```cpp
float I = L * B * B * B / 12;
```

I = 0.4 × 0.008 / 12 = 2.67 × 10⁻⁴ m⁴, V = 1.6 litres, so BM = 16.7 cm. A wide, shallow hull has a big BM.

**Hint:** B is cubed, so beam matters enormously. Doubling the width multiplies BM by eight. That is why catamarans are so stable.

## Step 2: GM for three loads

- Battery low, G at 4 cm: GM = 1 + 16.7 − 4 = 13.7 cm. Very stable.
- A mast with a camera, G at 12 cm: GM = 5.7 cm. Still stable, but less.
- A tall mast, G at 25 cm: GM = −7.3 cm. It capsizes.

**Hint:** KB uses half the draft. Putting B at the waterline makes the boat look more stable than it is.

## Step 3: Righting moment and roll period

At 10° of heel the low-battery boat has a righting moment of 0.372 N·m. Its roll period is 0.38 s: a stiff little hull.

```simulator
solution
```

**Hint:** The GM formula is for small angles (under about 10–15°). At large angles the deck edge goes under and the hull shape changes; real stability curves are computed from the full shape.

### Common mistakes

- **Using L B³ for pitch.** That is the roll formula; pitch uses B L³ and is always much stiffer.
- **Forgetting the payload's height.** A camera on a mast can turn a stable boat into one that flips.
- **Water inside the hull.** Loose water sloshes to the low side and reduces GM (the **free surface effect**).
- **Testing only in calm water.** Waves and turns add heeling moments.

### Exercises

1. Make the hull 30 cm wide. What is the new GM with G at 12 cm?
2. How high can G go before the 20 cm hull capsizes?
3. Add 0.5 kg of ballast at the keel. Find the new draft, KG and GM.

## Quiz

```yaml
- question: "A boat is stable when…"
  options: ["G is above M", "M is above G (GM > 0)", "B is above G", "The hull is long"]
  answer: 1
  explanation: "With M above G the heeled forces make a moment back towards upright."
- question: "Doubling a box hull's beam multiplies BM by about…"
  options: ["2", "4", "8", "1"]
  answer: 2
  explanation: "BM = L B³ / (12 V). For the same boat mass V is the same, and B³ grows 8 times."
- question: "What moves when a boat heels?"
  options: ["G", "B, towards the deeper side", "K", "Nothing"]
  answer: 1
  explanation: "The displaced water's shape changes, so its centre moves."
- question: "A boat with a very large GM…"
  options: ["Rolls slowly", "Rolls quickly and jerkily", "Capsizes", "Sinks"]
  answer: 1
  explanation: "The roll period shrinks as √GM grows: a stiff hull."
```
