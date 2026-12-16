"use client";
import { useSyncExternalStore } from "react";
import { browserLink, type IotLink, type LinkState, type NetMessage } from "./link";

const CONNECTING: LinkState = { mode: "connecting" };
const NONE: readonly NetMessage[] = [];
const noop = () => () => {};
// The link exists only in the browser; render nothing link-related on the server.
const clientLink = () => (typeof window === "undefined" ? undefined : browserLink());

/** The shared link and its state; undefined link while rendering on the server. */
export function useIotLink(): { link: IotLink | undefined; state: LinkState } {
  const link = useSyncExternalStore(noop, clientLink, () => undefined);
  const state = useSyncExternalStore(
    (fn) => link?.watch(fn) ?? (() => {}),
    () => link?.state ?? CONNECTING,
    () => CONNECTING,
  );
  return { link, state };
}

/** The latest messages in the user's space, newest last, re-rendering on each one. */
export function useMessages(link: IotLink | undefined, max = 50): readonly NetMessage[] {
  const all = useSyncExternalStore(
    (fn) => link?.onMessage(fn) ?? (() => {}),
    () => link?.snapshot ?? NONE,
    () => NONE,
  );
  return all.length > max ? all.slice(-max) : all;
}

export function describeLink(s: LinkState): string {
  if (s.mode === "connecting") return "Connecting…";
  if (s.mode === "broker")
    return s.connected ? `Connected to the broker as ${s.prefix}` : "Broker offline, reconnecting…";
  if (s.reason === "signed-out")
    return "In this page only. Sign in to use the real broker (and real boards).";
  if (s.reason === "off") return "In this page only: no broker is configured on this server.";
  return `In this page only: ${s.message ?? "the broker could not be reached"}.`;
}
