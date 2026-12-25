/** Small pixel-art icons, drawn from rows of letters: each letter is a colour, a dot is empty. */
const COLORS: Record<string, string> = {
  g: "#6cc24a",
  l: "#a5e36f",
  d: "#3f7d3a",
  y: "#fbbf24",
  s: "#57534e",
  w: "#fafaf9",
  r: "#f87171",
  k: "#1c1917",
};

const ICONS = {
  sprout: [
    ".......ll.",
    ".ll...lggg",
    "lggg..gggd",
    "gggdd.ggd.",
    ".gdd.dd...",
    "...ddd....",
    "....dd....",
    "....dd....",
    "....dd....",
  ],
  wire: [
    "rrr.........",
    "rwr.........",
    "rrr.........",
    ".y..........",
    ".y..........",
    ".yyyyyyyyy..",
    ".........y..",
    ".........y..",
    "........ggg.",
    "........gwg.",
    "........ggg.",
  ],
  code: [
    "............",
    "...y....y...",
    "..yy....yy..",
    ".yy..ww..yy.",
    "yy...ww...yy",
    "yy..ww....yy",
    ".yy.ww...yy.",
    "..yy....yy..",
    "...y....y...",
    "............",
    "............",
  ],
  run: [
    "............",
    "gg..........",
    "gggg........",
    "gggggg......",
    "gggggggg....",
    "gggggggg....",
    "ggggggdd....",
    "ggggdd......",
    "ggdd........",
    "dd..........",
    "............",
  ],
  check: [".......k", "......kk", "k....kk.", "kk..kk..", ".kkkk...", "..kk...."],
  beginner: ["......ss", "......ss", "...ss.ss", "...ss.ss", "yy.ss.ss", "yy.ss.ss"],
  intermediate: ["......ss", "......ss", "...yy.ss", "...yy.ss", "yy.yy.ss", "yy.yy.ss"],
  advanced: ["......yy", "......yy", "...yy.yy", "...yy.yy", "yy.yy.yy", "yy.yy.yy"],
} satisfies Record<string, string[]>;

export type PixelIconName = keyof typeof ICONS;

/** Decorative: the text beside it always says the same thing. `scale` is CSS pixels per dot. */
export function PixelIcon({
  name,
  scale = 2,
  className = "",
}: {
  name: PixelIconName;
  scale?: number;
  className?: string;
}) {
  const rows = ICONS[name];
  const [w, h] = [rows[0]!.length, rows.length];
  const paths: Record<string, string> = {};
  rows.forEach((row, y) =>
    [...row].forEach((c, x) => {
      if (c !== ".") paths[c] = `${paths[c] ?? ""}M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg
      aria-hidden
      viewBox={`0 0 ${w} ${h}`}
      width={w * scale}
      height={h * scale}
      shapeRendering="crispEdges"
      className={`shrink-0 ${className}`}
    >
      {Object.entries(paths).map(([c, d]) => (
        <path key={c} fill={COLORS[c]} d={d} />
      ))}
    </svg>
  );
}

/** A course's level with one, two or three lit bars in front. */
export function CourseLevel({ level }: { level: string }) {
  return (
    <>
      {level in ICONS && (
        <PixelIcon name={level as PixelIconName} className="mr-1.5 inline align-baseline" />
      )}
      <span className="capitalize">{level}</span>
    </>
  );
}
