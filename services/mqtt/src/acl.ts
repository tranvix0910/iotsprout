/**
 * A user may publish and subscribe only under `u/<userId>/`. Wildcards are allowed inside
 * that prefix (e.g. `u/alice/#`), never above it.
 */
export function allowedTopic(userId: string, topic: string): boolean {
  const prefix = `u/${userId}/`;
  return topic.startsWith(prefix) && topic.length > prefix.length;
}
