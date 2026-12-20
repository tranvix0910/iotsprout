import { MECH_PARTS } from "@iotsprout/robot";
import { describe, expect, it } from "vitest";
import {
  aspectRatio,
  flapEffectiveness,
  OSWALD,
  stripForce,
  wingCoefficients,
  WING_BLEND_DEG,
} from "./wing";
import { flapStep, rotorHeadConstants, rotorHeadForce, flapTau } from "./rotorHead";

const RAD = Math.PI / 180;
const trainer = MECH_PARTS["wing-1000"]!.wing!;
const flat = { ...trainer, alpha0Deg: 0 };

describe("wing model", () => {
  it("lift grows as a·(α − α₀) and the induced drag as C_L² / (π e AR)", () => {
    const ar = aspectRatio(trainer);
    expect(ar).toBeCloseTo(5.556, 3);
    // a = 2π·AR/(AR+2) = 4.62 per radian by hand.
    expect(trainer.clAlpha).toBeCloseTo((2 * Math.PI * 5.56) / 7.56, 6);
    const { cl, cd } = wingCoefficients(trainer, 5 * RAD);
    expect(cl).toBeCloseTo(trainer.clAlpha * 8.5 * RAD, 6);
    expect(cd).toBeCloseTo(0.02 + (cl * cl) / (Math.PI * OSWALD * ar), 6);
    // A Clark-Y lifts at zero incidence and lifts nothing at α₀.
    expect(wingCoefficients(trainer, 0).cl).toBeCloseTo(trainer.clAlpha * 3.5 * RAD, 6);
    expect(wingCoefficients(trainer, -3.5 * RAD).cl).toBeCloseTo(0, 9);
  });

  it("stalls above the stall angle: lift peaks at 15° and falls past it", () => {
    const at = (deg: number) => wingCoefficients(trainer, deg * RAD);
    expect(at(14.9).stalled).toBe(false);
    expect(at(15.1).stalled).toBe(true);
    const peak = at(15).cl;
    // C_L,max = a·(α_stall − α₀) = 4.62 · 18.5° = 1.49.
    expect(peak).toBeCloseTo(trainer.clAlpha * 18.5 * RAD, 6);
    expect(at(15 + WING_BLEND_DEG).cl).toBeLessThan(0.8 * peak);
    expect(at(30).cl).toBeLessThan(at(15).cl);
    // Drag jumps when the flow separates.
    expect(at(25).cd).toBeGreaterThan(3 * at(12).cd);
    // Past the blend it is a flat plate: C_L = 1.1 sin 2α_e.
    expect(at(40).cl).toBeCloseTo(1.1 * Math.sin(2 * 43.5 * RAD), 6);
  });

  it("is continuous through the stall (no jump in force)", () => {
    let last = wingCoefficients(trainer, 10 * RAD).cl;
    for (let d = 10.05; d < 30; d += 0.05) {
      const cl = wingCoefficients(trainer, d * RAD).cl;
      expect(Math.abs(cl - last)).toBeLessThan(0.03);
      last = cl;
    }
  });

  it("a symmetric section is odd in α; flow from behind is a flat plate", () => {
    for (const d of [3, 10, 20, 50])
      expect(wingCoefficients(flat, -d * RAD).cl).toBeCloseTo(
        -wingCoefficients(flat, d * RAD).cl,
        9,
      );
    expect(wingCoefficients(flat, Math.PI).cl).toBeCloseTo(0, 9);
  });

  it("flap effectiveness from thin-airfoil theory", () => {
    expect(flapEffectiveness(0)).toBeCloseTo(0, 9);
    expect(flapEffectiveness(1)).toBeCloseTo(1, 9);
    // E = 0.25: θ_f = acos(−0.5) = 2π/3, τ = 1 − (2π/3 − √3/2)/π = 0.609.
    expect(flapEffectiveness(0.25)).toBeCloseTo(
      1 - ((2 * Math.PI) / 3 - Math.sqrt(3) / 2) / Math.PI,
      9,
    );
    // A flap down adds lift like more angle of attack.
    const t = flapEffectiveness(0.2);
    expect(wingCoefficients(flat, 0, t * 10 * RAD).cl).toBeCloseTo(
      wingCoefficients(flat, t * 10 * RAD).cl,
      9,
    );
  });

  it("strip force: ½ρV²S·C_L up for air from ahead and below, drag along the flow", () => {
    const c = { x: 1, y: 0, z: 0 },
      n = { x: 0, y: 1, z: 0 };
    // Flying at 12 m/s along +x with the air coming 5° from below.
    const a = 5 * RAD;
    const w = { x: -12 * Math.cos(a), y: 12 * Math.sin(a), z: 0 };
    const r = stripForce(flat, 0.18, w, c, n, 0, 1.225);
    const { cl, cd } = wingCoefficients(flat, a);
    const q = 0.5 * 1.225 * 144 * 0.18;
    expect(r.alpha).toBeCloseTo(a, 9);
    expect(r.lift).toBeCloseTo(q * cl, 9);
    expect(r.drag).toBeCloseTo(q * cd, 9);
    // Lift is perpendicular to the flow, drag along it.
    const fl = q * cl,
      fd = q * cd;
    expect(r.force.y).toBeCloseTo(fl * Math.cos(a) + fd * Math.sin(a), 9);
    expect(r.force.x).toBeCloseTo(fl * Math.sin(a) - fd * Math.cos(a), 9);
    // A symmetric 0.18 m² wing at 12 m/s and 5° lifts about 6.4 N (C_L = 0.40).
    expect(r.force.y).toBeGreaterThan(6);
    expect(r.force.y).toBeLessThan(7);
    expect(stripForce(flat, 0.18, { x: 0, y: 0, z: 0 }, c, n, 0, 1.225).force).toEqual({
      x: 0,
      y: 0,
      z: 0,
    });
  });
});

describe("rotor head model", () => {
  const main = rotorHeadConstants(MECH_PARTS["rotor-head-450"]!.rotorHead!);

  it("solidity and hover inflow by hand", () => {
    // σ = N c / (π R) = 2 · 0.035 / (π · 0.36) = 0.0619.
    expect(main.sigma).toBeCloseTo(0.07 / (Math.PI * 0.36), 9);
    const om = (2600 * 2 * Math.PI) / 60;
    const th = 6 * RAD;
    const f = rotorHeadForce(main, om, th);
    // Hover: λ = √(C_T/2) and C_T = (σa/2)(θ/3 − λ/2).
    expect(f.inflow).toBeCloseTo(Math.sqrt(f.ct / 2), 4);
    expect(f.ct).toBeCloseTo(((main.sigma * main.a) / 2) * (th / 3 - f.inflow / 2), 6);
    const tip = om * 0.36;
    expect(f.thrust).toBeCloseTo(f.ct * 1.225 * Math.PI * 0.36 ** 2 * tip * tip, 6);
    // A 450 heli at 2600 rpm and 6° lifts about its own 0.8 kg.
    expect(f.thrust).toBeGreaterThan(7);
    expect(f.thrust).toBeLessThan(14);
    // Power: induced C_T·λ plus profile σ·C_d0/8.
    expect(f.power).toBeGreaterThan(60);
    expect(f.power).toBeLessThan(250);
  });

  it("thrust grows with pitch and Ω², falls in a climb, rises with forward speed", () => {
    const om = 270;
    const t = (th: number, climb = 0, fwd = 0) =>
      rotorHeadForce(main, om, th * RAD, climb, fwd).thrust;
    expect(t(0)).toBeCloseTo(0, 6);
    expect(t(-6)).toBeCloseTo(-t(6), 6);
    expect(t(8)).toBeGreaterThan(t(6));
    expect(rotorHeadForce(main, 2 * om, 6 * RAD).thrust).toBeCloseTo(4 * t(6), 6);
    expect(t(6, 2)).toBeLessThan(t(6));
    // Translational lift: forward flight lowers the induced inflow.
    expect(t(6, 0, 8)).toBeGreaterThan(1.1 * t(6));
  });

  it("near zero collective the thrust is near zero and continuous (the inflow solve stays bracketed)", () => {
    // 0.025° at 208 rad/s once made a bare Newton step land on λ = 0.045 and push 11 N downward.
    for (const om of [100, 208, 270, 400])
      for (const deg of [-0.1, -0.025, 0, 0.0004 / RAD, 0.025, 0.1]) {
        const f = rotorHeadForce(main, om, deg * RAD);
        expect(Math.abs(f.thrust)).toBeLessThan(0.5);
        expect(Math.sign(f.thrust) * Math.sign(deg) >= 0).toBe(true);
      }
    for (let deg = -12; deg <= 12; deg += 0.01) {
      const a = rotorHeadForce(main, 208, deg * RAD).thrust;
      const b = rotorHeadForce(main, 208, (deg + 0.01) * RAD).thrust;
      expect(b).toBeGreaterThanOrEqual(a - 1e-9);
      expect(b - a).toBeLessThan(0.1);
    }
  });

  it("the disc follows the cyclic with τ_β and lags a turning body", () => {
    const om = 270;
    const tb = flapTau(main, om);
    expect(tb).toBeCloseTo(16 / (3 * om), 9);
    let b = 0;
    for (let i = 0; i < Math.round(tb / 0.001); i++) b = flapStep(main, om, b, 0.1, 0, 0.001);
    expect(b).toBeCloseTo(0.1 * (1 - Math.exp(-1)), 3);
    // A body pitching at 1 rad/s leaves the disc behind by τ_β.
    let lag = 0;
    for (let i = 0; i < 500; i++) lag = flapStep(main, om, lag, 0, 1, 0.001);
    expect(lag).toBeCloseTo(-tb, 6);
  });
});
