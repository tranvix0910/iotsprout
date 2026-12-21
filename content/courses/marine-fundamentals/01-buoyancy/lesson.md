---
title: "Buoyancy"
slug: 01-buoyancy
order: 1
summary: Use Archimedes' principle to find how deep a hull floats, how much it can carry, and how much ballast trims an underwater robot to neutral.
durationMinutes: 40
level: beginner
parts: []
goals:
  - State Archimedes' principle
  - Compute a box hull's draft in fresh and salt water
  - Find the payload for a given freeboard
  - Trim an underwater robot to neutral buoyancy
---

A steel ship floats; a steel bolt sinks. The difference is not the material but how much water each pushes aside. This lesson works out the numbers for a small robot boat and an underwater robot.

### Archimedes' principle

A body in water is pushed up by a force equal to the **weight of the water it displaces**:

F_b = ρ × g × V_displaced

with ρ the water's density (1000 kg/m³ fresh, about 1025 kg/m³ sea water).

A floating body sinks until the displaced water weighs as much as the body. For a box hull of length L and beam (width) B, the depth it floats at, the **draft** T, is:

T = m / (ρ × L × B)

The height of hull above the water is the **freeboard**. Too little and waves come in.

### Neutral buoyancy

An underwater robot (ROV) should neither float up nor sink. Its total mass must equal ρ × its volume. Builders add lead (**ballast**) or foam until it hangs still.

The forces that set how deep a hull floats:

```blocks
title Weight against buoyancy
row m:io:"mass m (hull + load)" -> w:"weight m·g" -> s:sum -> t:"draft T = m / (ρ·L·B)" -> fb:io:"freeboard"
row v:io:"displaced volume"@1 -> b:"buoyancy ρ·g·V"@2
edge b -> s
note s "floats where they balance"
```

## Step 1: Buoyancy of the whole hull

The hull is 40 × 20 × 12 cm. Fully under water it would displace 9.6 litres, a buoyancy of 94.2 N. The boat weighs only 1.6 kg (15.7 N), so it floats high.

**Hint:** Buoyancy depends on the volume under water, not on the boat's weight. The weight decides how much of the hull goes under.

## Step 2: The draft

Fill in `draft()`:

```cpp
float draft(float massKg, float rho) { return massKg / (rho * L * B); }
```

1.6 kg in fresh water: 1.6 / (1000 × 0.4 × 0.2) = 2.00 cm. In sea water 1.95 cm: denser water holds it up with less volume.

**Hint:** The formula uses mass, not weight. g cancels: it is on both sides of "displaced water weighs as much as the boat".

## Step 3: Payload and ballast

Keeping 3 cm of freeboard, the hull can float 9 cm deep: 0.4 × 0.2 × 0.09 = 7.2 litres, 7.2 kg. Minus the boat, that is 5.60 kg of payload.

The ROV has a volume of 4.2 litres and a mass of 4.0 kg. The water pushes it up with 1.96 N more than its weight: it floats. Adding 0.20 kg of ballast trims it to neutral.

```simulator
solution
```

**Hint:** Trim an ROV slightly positive (it floats up very slowly), so it comes back to the surface if it loses power.

### Common mistakes

- **Weight in newtons in the draft formula.** The draft comes out 9.81 times too deep.
- **No freeboard margin.** A boat loaded to the top floods with the first wave.
- **Forgetting air inside.** A sealed ROV's volume includes its air; a leak that floods it changes everything.
- **Fresh-water trim in the sea.** The ROV becomes positive in salt water. Re-trim.

### Exercises

1. How much heavier can the boat be in sea water for the same draft?
2. A cylinder ROV, 10 cm diameter and 50 cm long. What mass makes it neutral?
3. A catamaran with two 40 × 8 cm hulls carries 1.6 kg. What is its draft?

## Quiz

```yaml
- question: "Archimedes' principle says the buoyant force equals…"
  options:
    [
      "The body's weight",
      "The weight of the water displaced",
      "The water's pressure",
      "The body's volume",
    ]
  answer: 1
  explanation: "F_b = ρ g V of the displaced water."
- question: "The same boat goes from fresh to salt water. Its draft…"
  options: ["Increases", "Decreases slightly", "Stays the same", "Doubles"]
  answer: 1
  explanation: "Denser water needs less displaced volume for the same weight."
- question: "A 2 kg box hull 50 × 20 cm. Its draft in fresh water is…"
  options: ["0.2 cm", "2 cm", "20 cm", "4 cm"]
  answer: 1
  explanation: "2 / (1000 × 0.5 × 0.2) = 0.02 m = 2 cm."
- question: "Why trim an ROV slightly positive?"
  options:
    ["It is faster", "So it floats up if it loses power", "It uses less battery", "For stability"]
  answer: 1
  explanation: "A slightly buoyant robot returns to the surface by itself."
```
