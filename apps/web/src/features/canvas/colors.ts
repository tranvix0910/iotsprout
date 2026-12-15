/** Wire colours offered in the properties panel, with how they are drawn. */
export const WIRE_COLORS: Record<string, string> = {
  green: "#22c55e",
  red: "#ef4444",
  black: "#44403c",
  blue: "#3b82f6",
  yellow: "#facc15",
  orange: "#f97316",
  white: "#f5f5f4",
  purple: "#a855f7",
};

export const wireColor = (name: string) => WIRE_COLORS[name] ?? name;
