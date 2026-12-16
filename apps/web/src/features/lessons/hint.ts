/**
 * Splits a step's Markdown into the instructions and the closing "**Hint:**" paragraph
 * (content/courses/README.md), so the hint can stay hidden until asked for.
 */
export function splitHint(body: string): { body: string; hint: string | undefined } {
  const m = /(?:^|\n\n)\*\*Hint:?\*\*[ \t]*([\s\S]*)$/.exec(body);
  if (!m) return { body, hint: undefined };
  return { body: body.slice(0, m.index).trim(), hint: m[1]!.trim() };
}
