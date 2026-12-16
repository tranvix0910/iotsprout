import { z } from "zod";

/** A topic inside the user's space, as a sketch writes it ("garden/moisture"). */
const Topic = z
  .string()
  .trim()
  .min(1, "Give the widget a topic.")
  .max(128)
  .refine((t) => !/[+#\0]/.test(t), "A widget topic cannot contain + or #.")
  .refine((t) => !t.startsWith("/") && !t.includes("//"), "Topic levels cannot be empty.");
const Title = z.string().trim().min(1, "Give the widget a title.").max(60);
const Id = z.string().regex(/^[A-Za-z0-9_-]{1,40}$/);

const base = { id: Id, title: Title, topic: Topic };

export const Widget = z.discriminatedUnion("kind", [
  /** A dial between min and max for a numeric payload. */
  z
    .object({
      ...base,
      kind: z.literal("gauge"),
      min: z.number().finite().default(0),
      max: z.number().finite().default(100),
      unit: z.string().max(12).default(""),
    })
    .refine((w) => w.max > w.min, { message: "max must be above min", path: ["max"] }),
  /** The last numeric payloads over time. */
  z.object({ ...base, kind: z.literal("chart"), unit: z.string().max(12).default("") }),
  /** Publishes `on` or `off` (retained, so a sketch that starts later still gets it). */
  z.object({
    ...base,
    kind: z.literal("switch"),
    on: z.string().max(64).default("on"),
    off: z.string().max(64).default("off"),
  }),
  /** The last payload as text. */
  z.object({ ...base, kind: z.literal("text") }),
]);
export type Widget = z.infer<typeof Widget>;
export type WidgetKind = Widget["kind"];

export const MAX_WIDGETS = 24;
export const DashboardBody = z.object({
  widgets: z
    .array(Widget)
    .max(MAX_WIDGETS, `A dashboard holds ${MAX_WIDGETS} widgets at most.`)
    .refine((ws) => new Set(ws.map((w) => w.id)).size === ws.length, "Widget ids must differ."),
});

/** A payload as a number, or undefined ("23.5", "23.5 C" and JSON numbers all count). */
export function payloadNumber(text: string): number | undefined {
  const m = /^\s*(-?\d+(?:\.\d+)?(?:e[-+]?\d+)?)/i.exec(text);
  const n = m ? Number(m[1]) : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Where the needle sits, 0 to 1. */
export const gaugeFraction = (value: number, min: number, max: number) =>
  Math.min(1, Math.max(0, (value - min) / (max - min)));

/** What a fresh dashboard shows: the smart-garden capstone's topics. */
export const STARTER_WIDGETS: Widget[] = [
  {
    id: "moisture",
    kind: "gauge",
    title: "Soil moisture",
    topic: "garden/moisture",
    min: 0,
    max: 100,
    unit: "%",
  },
  {
    id: "moisture-chart",
    kind: "chart",
    title: "Moisture over time",
    topic: "garden/moisture",
    unit: "%",
  },
  { id: "pump", kind: "text", title: "Pump", topic: "garden/pump" },
  {
    id: "auto",
    kind: "switch",
    title: "Automatic watering",
    topic: "garden/auto",
    on: "on",
    off: "off",
  },
  { id: "alert", kind: "text", title: "Alerts", topic: "garden/alert" },
];

/** The dashboard as stored in this browser when the learner is signed out. */
export const LOCAL_KEY = "iotsprout:dashboard:v1";
export function parseWidgets(data: unknown): Widget[] | undefined {
  const r = DashboardBody.safeParse({ widgets: data });
  return r.success ? r.data.widgets : undefined;
}
