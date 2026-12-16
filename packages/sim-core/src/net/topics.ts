/** MQTT filter rules: `+` and `#` fill a whole level, and `#` only comes last. */
export function validFilter(filter: string): boolean {
  if (!filter) return false;
  const levels = filter.split("/");
  return levels.every(
    (l, i) => (!/[+#]/.test(l) || l === "+" || l === "#") && (l !== "#" || i === levels.length - 1),
  );
}

/** A topic a client may publish to: not empty and no wildcards. */
export const validTopic = (topic: string) => topic.length > 0 && !/[+#]/.test(topic);

/** Whether `topic` matches the subscription `filter` (MQTT 3.1.1 section 4.7). */
export function topicMatches(filter: string, topic: string): boolean {
  const f = filter.split("/");
  const t = topic.split("/");
  for (let i = 0; i < f.length; i++) {
    if (f[i] === "#") return true;
    if (i >= t.length || (f[i] !== "+" && f[i] !== t[i])) return false;
  }
  return f.length === t.length;
}
