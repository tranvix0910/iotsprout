import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** The brand card used for every Open Graph image: a kicker, a title and the sprout mark. */
export function ogImage({ kicker, title }: { kicker: string; title: string }) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "#1c1917",
          backgroundImage: "radial-gradient(#57534e 1.5px, transparent 1.5px)",
          backgroundSize: "28px 28px",
          color: "#fafaf9",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34 }}>
          <div style={{ width: 26, height: 26, borderRadius: 13, background: "#fbbf24" }} />
          <span style={{ fontWeight: 700 }}>IoTSprout</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <span style={{ fontSize: 30, color: "#fbbf24" }}>{kicker}</span>
          <span style={{ fontSize: 76, fontWeight: 700, lineHeight: 1.05, maxWidth: 1000 }}>
            {title}
          </span>
        </div>
        <div style={{ display: "flex", gap: 16, fontSize: 26, color: "#d6d3d1" }}>
          <span>Wire</span>
          <span style={{ color: "#57534e" }}>→</span>
          <span>Code</span>
          <span style={{ color: "#57534e" }}>→</span>
          <span>Run in your browser</span>
        </div>
      </div>
    ),
    OG_SIZE,
  );
}
