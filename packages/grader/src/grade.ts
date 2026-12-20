import {
  conductiveNetlist,
  describeCheckpoint,
  describeStep,
  isWorldRule,
  needsRun,
  needsWorld,
  partDef,
  pinKey,
  SEQUENCE_GAP_MS,
  stepRange,
  TOGGLE_WINDOW_MS,
  type Checkpoint,
  type Checkpoints,
  type PartState,
  type PinActivity,
  type Project,
  type SequenceStep,
  type WorldRuleType,
} from "@iotsprout/circuit";
import {
  ARDUINO_PINS,
  AVR_BOARDS,
  AvrRunner,
  UNO,
  LoopbackNetwork,
  NETWORK_MODULE_ADDRESS,
  NetworkMux,
  loadHex,
  type NetworkModule,
  topicMatches,
  usesNetwork,
  type ArduinoPin,
  type LoopbackMessage,
} from "@iotsprout/sim-core";
import { CircuitGlue, isOutput, outputLevel } from "./glue";

export interface RuleResult {
  rule: Checkpoint;
  /** What the rule checks, for the checklist. */
  description: string;
  passed: boolean;
  /** Why it passed or failed, in words a learner understands. */
  reason: string;
  /** A measured score, for timed rules (lapTime, pushOut): milliseconds. */
  value?: number;
}

export interface GradeResult {
  passed: boolean;
  results: RuleResult[];
}

/** A rule about the robot in its sandbox; a Sandbox evaluates it. */
export type WorldRule = Extract<Checkpoint, { type: WorldRuleType }>;
type CircuitRule = Exclude<Checkpoint, { type: WorldRuleType }>;

/**
 * The physics side of a graded robot run, made by a SandboxFactory once the board exists:
 * it attaches the device models and the actuator and sensor bridges, runs the CPU and the
 * world in lockstep, records what the world rules need and evaluates them at the end.
 */
export interface Sandbox {
  /** Board pins device models drive; the circuit glue leaves them alone. */
  readonly drives: ReadonlySet<string>;
  /** Runs the CPU and the world together for `ms` simulated ms. */
  runFor(ms: number): void;
  evaluate(rule: WorldRule): { passed: boolean; reason: string; value?: number };
  free(): void;
}
/**
 * `net`, when the sketch uses IoTSproutMQTT, makes network modules on the run's in-memory
 * broker: the boards of the other robots in a several-robot sandbox (T15.27) get one each.
 */
export type SandboxFactory = (
  runner: AvrRunner,
  project: Project,
  cp: Checkpoints,
  net?: () => NetworkModule,
  /** Publishes on the run's broker as something outside the sketches (camera frames, T15.29). */
  publish?: (topic: string, payload: Uint8Array) => void,
) => Sandbox;

export interface GradeOptions {
  /** How often the circuit is re-resolved, in simulated ms. Inputs react within one step. */
  stepMs?: number;
  /**
   * Physics for world rules (reachZone, followLine...): `worldSandbox` from
   * "@iotsprout/grader/world", after `await initPhysics()`. Kept out of this module so
   * circuit-only grading never loads Rapier.
   */
  sandbox?: SandboxFactory;
  /**
   * A program outside the firmware on the run's broker (A12: a trained model that reads camera
   * frames and publishes steering). Called once with the in-memory broker before the run.
   */
  network?: (broker: LoopbackNetwork) => void;
}

interface Edge {
  t: number;
  high: boolean;
}

/** Everything observed during a run that rules are evaluated against. */
interface Trace {
  serial: { text: string; at: number[] };
  /** Each level change of an output pin: when, and the new level. */
  toggles: Map<ArduinoPin, Edge[]>;
  /** Board pin output levels at each sample time (undefined: not an output). */
  levels: Map<number, Partial<Record<ArduinoPin, boolean>>>;
  /** Part states at each sample time. */
  parts: Map<number, Record<string, PartState>>;
  runMs: number;
  /** MQTT traffic through the in-memory broker, with the time of each message. */
  mqtt: { messages: (LoopbackMessage & { at: number })[]; subscriptions: Set<string> } | undefined;
}

/**
 * Run the learner's compiled sketch headless against their circuit for `checkpoints.runMs` of
 * simulated time and evaluate every rule. Deterministic: only simulated time is used.
 * `hex` may be undefined when every rule is about wiring (`needsRun` is false).
 */
export function grade(
  project: Project,
  hex: string | undefined,
  checkpoints: Checkpoints,
  options: GradeOptions = {},
): GradeResult {
  let trace: Trace;
  let sandbox: Sandbox | undefined;
  if (needsWorld(checkpoints) && !options.sandbox)
    throw new Error("These checkpoints need the 3D sandbox (see GradeOptions.sandbox)");
  if (needsRun(checkpoints)) {
    if (hex === undefined) throw new Error("These checkpoints need the compiled sketch");
    ({ trace, sandbox } = run(
      project,
      hex,
      checkpoints,
      options.stepMs ?? 1,
      options.sandbox,
      options.network,
    ));
  } else {
    const none = { serial: { text: "", at: [] }, toggles: new Map(), levels: new Map() };
    trace = { ...none, parts: new Map(), runMs: checkpoints.runMs, mqtt: undefined };
  }
  try {
    const results = checkpoints.rules.map((rule) => {
      const r: { passed: boolean; reason: string; value?: number } = isWorldRule(rule)
        ? sandbox!.evaluate(rule)
        : evaluate(rule, project, trace);
      return { rule, description: describeCheckpoint(rule), ...r };
    });
    return { passed: results.every((r) => r.passed), results };
  } finally {
    sandbox?.free();
  }
}

function run(
  project: Project,
  hex: string,
  cp: Checkpoints,
  stepMs: number,
  makeSandbox: SandboxFactory | undefined,
  outside?: (broker: LoopbackNetwork) => void,
): { trace: Trace; sandbox: Sandbox | undefined } {
  if (!(stepMs > 0)) throw new Error("stepMs must be positive");
  for (const input of cp.inputs)
    if ("part" in input && !project.parts.some((p) => p.id === input.part))
      throw new Error(`Checkpoint input refers to unknown part "${input.part}"`);

  // The project's AVR board (the Uno for most lessons; the Mega for big maps, T15.28).
  const engine = partDef(project.board)?.board?.engine;
  const board = engine && Object.hasOwn(AVR_BOARDS, engine) ? AVR_BOARDS[engine as "mega"] : UNO;
  const runner = new AvrRunner(loadHex(hex, board.flashBytes), board as typeof UNO);
  // Sketches using IoTSproutMQTT get a broker in memory, so MQTT lessons grade offline.
  let loop: LoopbackNetwork | undefined;
  let mux: NetworkMux | undefined;
  const messages: (LoopbackMessage & { at: number })[] = [];
  if (usesNetwork(project.code)) {
    loop = new LoopbackNetwork();
    // A mux, so the boards of several robots share the broker (T15.27).
    mux = new NetworkMux(loop);
    runner.addI2CDevice(NETWORK_MODULE_ADDRESS, mux.module());
    loop.attach(mux);
    loop.onMessage((m) => messages.push({ ...m, at: runner.millis }));
    outside?.(loop);
  }
  const sandbox = needsWorld(cp)
    ? makeSandbox?.(
        runner,
        project,
        cp,
        mux && (() => mux.module()),
        loop && ((topic, payload) => loop.send(topic, payload)),
      )
    : undefined;
  const glue = new CircuitGlue(runner, sandbox?.drives);
  const trace: Trace = {
    serial: { text: "", at: [] },
    toggles: new Map(),
    levels: new Map(),
    parts: new Map(),
    runMs: cp.runMs,
    mqtt: loop && { messages, subscriptions: loop.subscriptions },
  };

  runner.onSerial((text) => {
    trace.serial.text += text;
    for (let i = 0; i < text.length; i++) trace.serial.at.push(runner.millis);
  });
  // Count level changes only while the pin is an output; without pinMode(OUTPUT) a
  // digitalWrite just switches the internal pull-up, which does not light anything.
  // avr8js reports a pin only when its level changes, so every report is one toggle.
  runner.onArduinoPin((pin) => {
    if (isOutput(runner, pin)) {
      const times = trace.toggles.get(pin) ?? [];
      if (times.length === 0) trace.toggles.set(pin, times);
      times.push({ t: runner.millis, high: outputLevel(runner, pin) });
    }
  });

  const ruleTimes = cp.rules.flatMap((r) =>
    (r.type === "pinStateAfter" || r.type === "partState") && r.afterMs !== undefined
      ? [r.afterMs]
      : [],
  );
  const times = new Set([0, cp.runMs, ...ruleTimes, ...cp.inputs.map((i) => i.atMs)]);
  for (let t = stepMs; t < cp.runMs; t += stepMs) times.add(t);
  const inputs = [...cp.inputs].sort((a, b) => a.atMs - b.atMs);

  let current = project;
  let now = 0;
  for (const t of [...times].sort((a, b) => a - b)) {
    if (t > now) (sandbox ?? runner).runFor(t - now);
    now = t;
    while (inputs[0] && inputs[0].atMs <= t) {
      const input = inputs.shift()!;
      if (!("part" in input)) {
        loop?.send(input.topic, input.payload, input.retain);
        continue;
      }
      const { part, props } = input;
      current = {
        ...current,
        parts: current.parts.map((p) =>
          p.id === part ? { ...p, props: { ...p.props, ...props } } : p,
        ),
      };
    }
    const res = glue.sync(current);
    trace.parts.set(t, res.parts);
    const levels: Partial<Record<ArduinoPin, boolean>> = {};
    for (const pin of ARDUINO_PINS)
      if (isOutput(runner, pin)) levels[pin] = outputLevel(runner, pin);
    trace.levels.set(t, levels);
  }
  return { trace, sandbox };
}

const ok = (reason: string) => ({ passed: true, reason });
const fail = (reason: string) => ({ passed: false, reason });
const ms = (t: number) => `${Math.round(t)} ms`;

function evaluate(rule: CircuitRule, project: Project, trace: Trace) {
  switch (rule.type) {
    case "serialContains": {
      const { text, at } = trace.serial;
      const i = text.indexOf(rule.text);
      if (i < 0) {
        const seen = text.trim();
        return fail(
          seen
            ? `Serial output does not contain "${rule.text}". It printed: "${clip(seen)}"`
            : `Nothing was printed to Serial. Did you call Serial.begin() and Serial.print()?`,
        );
      }
      const when = at[i + rule.text.length - 1] ?? 0;
      if (rule.withinMs !== undefined && when > rule.withinMs)
        return fail(`"${rule.text}" was printed at ${ms(when)}, later than ${ms(rule.withinMs)}`);
      return ok(`"${rule.text}" was printed at ${ms(when)}`);
    }

    case "pinToggles": {
      const toggles = trace.toggles.get(rule.pin) ?? [];
      let best = 0;
      for (let lo = 0, hi = 0; hi < toggles.length; hi++) {
        while (toggles[hi]!.t - toggles[lo]!.t > rule.withinMs) lo++;
        best = Math.max(best, hi - lo + 1);
      }
      if (best >= rule.minTimes)
        return ok(`${rule.pin} toggled ${best} times within ${ms(rule.withinMs)}`);
      if (toggles.length === 0)
        return fail(
          `${rule.pin} never changed as an output. Check pinMode(${pinNumber(rule.pin)}, OUTPUT) and the pin number in digitalWrite.`,
        );
      return fail(
        `${rule.pin} toggled only ${best} times within ${ms(rule.withinMs)} (needs ${rule.minTimes}). Check your delay() values.`,
      );
    }

    case "pinPeriod":
      return pinPeriod(rule, trace);

    case "sequence":
      return sequence(rule, project, trace);

    case "pinStateAfter": {
      const level = trace.levels.get(rule.afterMs)?.[rule.pin];
      const want = rule.high ? "HIGH" : "LOW";
      if (level === undefined)
        return fail(
          `${rule.pin} is not an output at ${ms(rule.afterMs)}. Did you call pinMode(${pinNumber(rule.pin)}, OUTPUT)?`,
        );
      return level === rule.high
        ? ok(`${rule.pin} is ${want} at ${ms(rule.afterMs)}`)
        : fail(`${rule.pin} is ${level ? "HIGH" : "LOW"} at ${ms(rule.afterMs)}, expected ${want}`);
    }

    case "partConnected":
      return connected(rule, project);

    case "mqttPublishes": {
      if (!trace.mqtt) return fail(noNetwork);
      const own = trace.mqtt.messages.filter((m) => m.from === "sketch");
      const onTopic = own.filter((m) => m.topic === rule.topic);
      const hit = onTopic.find(
        (m) =>
          (rule.text === undefined || utf8.decode(m.payload).includes(rule.text)) &&
          (rule.retain === undefined || m.retain === rule.retain),
      );
      if (!hit) {
        if (!own.length)
          return fail(
            `The sketch never published anything. Wait for mqtt.connected() and call mqtt.publish("${rule.topic}", ...).`,
          );
        if (!onTopic.length)
          return fail(
            `Nothing was published to "${rule.topic}". The sketch published to: ${[...new Set(own.map((m) => `"${m.topic}"`))].slice(0, 5).join(", ")}`,
          );
        const sample = utf8.decode(onTopic.at(-1)!.payload);
        if (rule.retain && !onTopic.some((m) => m.retain))
          return fail(
            `"${rule.topic}" is published without retain. Pass true as the last argument.`,
          );
        return fail(
          `"${rule.topic}" never got a message containing "${rule.text}". Last message: "${clip(sample)}"`,
        );
      }
      if (rule.withinMs !== undefined && hit.at > rule.withinMs)
        return fail(
          `The first matching message on "${rule.topic}" came at ${ms(hit.at)}, later than ${ms(rule.withinMs)}`,
        );
      return ok(
        `Published "${clip(utf8.decode(hit.payload))}" to "${rule.topic}" at ${ms(hit.at)}`,
      );
    }

    case "mqttSubscribes": {
      if (!trace.mqtt) return fail(noNetwork);
      const subs = [...trace.mqtt.subscriptions];
      const match = subs.find((f) => topicMatches(f, rule.topic));
      if (match) return ok(`Subscribed to "${match}", which receives "${rule.topic}"`);
      return fail(
        subs.length
          ? `No subscription receives "${rule.topic}". The sketch subscribed to: ${subs.map((f) => `"${f}"`).join(", ")}`
          : `The sketch never subscribed. Call mqtt.subscribe("${rule.topic}") after mqtt.connected().`,
      );
    }

    case "partState": {
      if (!project.parts.some((p) => p.id === rule.part))
        return fail(`There is no part "${rule.part}" in the circuit`);
      const matches = (s: PartState | undefined) =>
        (rule.lit === undefined || (s?.lit ?? false) === rule.lit) &&
        (rule.active === undefined || (s?.active ?? false) === rule.active);
      const what = [
        rule.lit !== undefined && (rule.lit ? "lit" : "off"),
        rule.active !== undefined && (rule.active ? "active" : "inactive"),
      ]
        .filter(Boolean)
        .join(" and ");
      if (rule.afterMs !== undefined) {
        return matches(trace.parts.get(rule.afterMs)?.[rule.part])
          ? ok(`${rule.part} is ${what} at ${ms(rule.afterMs)}`)
          : fail(`${rule.part} is not ${what} at ${ms(rule.afterMs)}. Check its wiring and code.`);
      }
      for (const [t, parts] of trace.parts)
        if (matches(parts[rule.part])) return ok(`${rule.part} was ${what} at ${ms(t)}`);
      return fail(
        `${rule.part} was never ${what} during the ${ms(trace.runMs)} run. Check its wiring and code.`,
      );
    }
  }
}

function pinPeriod(rule: Extract<Checkpoint, { type: "pinPeriod" }>, trace: Trace) {
  const rises = (trace.toggles.get(rule.pin) ?? []).filter((e) => e.high).map((e) => e.t);
  const periods = rises.slice(1).map((t, i) => t - rises[i]!);
  const range = `${ms(rule.minMs)}–${ms(rule.maxMs)}`;
  if (periods.length === 0)
    return fail(
      rises.length === 0
        ? `${rule.pin} never switched on as an output. Check pinMode(${pinNumber(rule.pin)}, OUTPUT) and digitalWrite.`
        : `${rule.pin} switched on only once during the ${ms(trace.runMs)} run. It should repeat every ${range}.`,
    );
  let best = 0;
  let run = 0;
  for (const p of periods) {
    run = p >= rule.minMs && p <= rule.maxMs ? run + 1 : 0;
    best = Math.max(best, run);
  }
  const typical = [...periods].sort((a, b) => a - b)[Math.floor(periods.length / 2)]!;
  if (best >= rule.cycles) return ok(`${rule.pin} repeated every ${ms(typical)}`);
  if (typical < rule.minMs || typical > rule.maxMs)
    return fail(
      `${rule.pin} repeats every ${ms(typical)}, but it should be every ${range}. Check your delay() values.`,
    );
  return fail(
    `${rule.pin} repeated every ${range} only ${best} times in a row (needs ${rule.cycles}). Check your delay() values.`,
  );
}

/** Index of the first edge after `t`. */
function edgeAfter(edges: Edge[], t: number) {
  let lo = 0;
  let hi = edges.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (edges[mid]!.t <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** What an output pin did at `t` (see `PinActivity`). */
function activity(trace: Trace, pin: ArduinoPin, t: number): PinActivity {
  const now = trace.levels.get(t)?.[pin];
  if (now === undefined) return "low";
  const edges = trace.toggles.get(pin) ?? [];
  const changes = edgeAfter(edges, t) - edgeAfter(edges, t - TOGGLE_WINDOW_MS);
  return changes >= 2 ? "toggling" : now ? "high" : "low";
}

function stepHolds(step: SequenceStep, trace: Trace, t: number): boolean {
  const parts = trace.parts.get(t) ?? {};
  for (const [id, want] of Object.entries(step.parts ?? {})) {
    const s = parts[id];
    if (want.lit !== undefined && (s?.lit ?? false) !== want.lit) return false;
    if (want.active !== undefined && (s?.active ?? false) !== want.active) return false;
  }
  for (const [pin, want] of Object.entries(step.pins ?? {}) as [ArduinoPin, PinActivity][])
    if (activity(trace, pin, t) !== want) return false;
  return true;
}

/**
 * Walks the run once: waits for step 0, then stays in step k while it holds and moves to step
 * k + 1 when that one starts. A short moment where neither holds is a transition.
 */
function sequence(rule: Extract<Checkpoint, { type: "sequence" }>, project: Project, trace: Trace) {
  for (const s of rule.steps)
    for (const id of Object.keys(s.parts ?? {}))
      if (!project.parts.some((p) => p.id === id))
        return fail(`There is no part "${id}" in the circuit`);
  const times = [...trace.parts.keys()]
    .filter((t) => t >= (rule.fromMs ?? 0))
    .sort((a, b) => a - b);
  const { steps } = rule;
  const name = (k: number) => `"${describeStep(steps[k]!)}"`;
  const tooShort = (k: number, lasted: number) =>
    fail(
      `${name(k)} lasted only ${ms(lasted)}, it should last ${stepRange(steps[k]!)}. Check your delay() values.`,
    );
  let k = -1;
  let start = 0;
  let seen = 0;
  // A first step already on at the first sample started earlier, so its length is unknown.
  let cut = false;
  for (const t of times) {
    if (k < 0) {
      if (stepHolds(steps[0]!, trace, t)) [k, start, seen, cut] = [0, t, t, t === times[0]];
      continue;
    }
    const step = steps[k]!;
    if (stepHolds(step, trace, t)) {
      seen = t;
      if (step.maxMs !== undefined && t - start > step.maxMs)
        return fail(
          `${name(k)} lasted longer than ${ms(step.maxMs)} (from ${ms(start)}). Check your delay() values.`,
        );
      continue;
    }
    const lasted = t - start;
    if (k === steps.length - 1) {
      if (step.minMs !== undefined && seen - start < step.minMs) return tooShort(k, seen - start);
      break;
    }
    if (stepHolds(steps[k + 1]!, trace, t)) {
      if (step.minMs !== undefined && lasted < step.minMs && !(k === 0 && cut))
        return tooShort(k, lasted);
      [k, start, seen] = [k + 1, t, t];
      continue;
    }
    if (t - seen > SEQUENCE_GAP_MS)
      return fail(
        `After ${name(k)} (${ms(seen - start)}), the next state should be ${name(k + 1)}, but at ${ms(t)} it was neither.`,
      );
  }
  if (k < 0)
    return fail(
      `${name(0)} never happened${rule.fromMs ? ` after ${ms(rule.fromMs)}` : ""} during the ${ms(trace.runMs)} run.`,
    );
  const last = steps[k]!;
  if (k < steps.length - 1)
    return fail(
      `The run ended in ${name(k)}; ${name(k + 1)} never came. ${last.maxMs !== undefined ? `It should last at most ${ms(last.maxMs)}.` : ""}`.trim(),
    );
  if (last.minMs !== undefined && seen - start < last.minMs) return tooShort(k, seen - start);
  return ok(`Saw all ${steps.length} states in order`);
}

function connected(rule: Extract<Checkpoint, { type: "partConnected" }>, project: Project) {
  const part = project.parts.find((p) => p.id === rule.part);
  if (!part) return fail(`There is no part "${rule.part}" in the circuit`);
  if (!partDef(part.type).pins.some((p) => p.name === rule.pin))
    return fail(`${rule.part} has no pin "${rule.pin}"`);
  const target = targetPin(rule.toNet, project);
  if (!target) return fail(`Cannot find "${rule.toNet}" in the circuit`);
  const net = conductiveNetlist(project);
  const a = net.netOf.get(pinKey({ part: rule.part, pin: rule.pin }));
  const b = net.netOf.get(pinKey(target));
  return a !== undefined && a === b
    ? ok(`${rule.part} pin ${rule.pin} reaches ${rule.toNet}`)
    : fail(`${rule.part} pin ${rule.pin} is not connected to ${rule.toNet}. Check your wires.`);
}

/** "uno:13", "r1:2", "13", "D13", "A0", "GND", "5V" → a part pin. */
function targetPin(toNet: string, project: Project) {
  const [partId, pin] = toNet.includes(":") ? toNet.split(/:(.*)/s) : [undefined, toNet];
  const part = partId
    ? project.parts.find((p) => p.id === partId)
    : project.parts.find((p) => p.type === "arduino-uno");
  if (!part || pin === undefined) return undefined;
  const names = partDef(part.type).pins.map((p) => p.name);
  const candidates = [pin, /^D\d+$/.test(pin) ? pin.slice(1) : pin, `${pin}.1`];
  const name = candidates.find((n) => names.includes(n));
  return name ? { part: part.id, pin: name } : undefined;
}

const utf8 = new TextDecoder();
const noNetwork =
  "The sketch does not use MQTT. Add #include <IoTSproutMQTT.h> and call mqtt.begin() in setup().";
const pinNumber = (pin: ArduinoPin) => (pin[0] === "D" ? pin.slice(1) : pin);
const clip = (s: string) => (s.length > 60 ? `${s.slice(0, 60)}…` : s);
