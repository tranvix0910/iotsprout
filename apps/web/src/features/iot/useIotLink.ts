"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { browserLink, type IotLink, type LinkState, type NetMessage } from "./link";

const CONNECTING: LinkState = { mode: "connecting" };

/** The shared link and its state; undefined link while rendering on the server. */
export function useIotLink(): { link: IotLink | undefined; state: LinkState } {
  const [link, setLink] = useState<IotLink>();
  useEffect(() => setLink(browserLink()), []);
  const state = useSyncExternalStore(
    (fn) => link?.watch(fn) ?? (() => {}),
    () => link?.state ?? CONNECTING,
    () => CONNECTING,
  );
  return { link, state };
}

/** The latest messages in the user's space, newest last, re-rendering on each one. */
export function useMessages(link: IotLink | undefined, max = 50): NetMessage[] {
  const [messages, setMessages] = useState<NetMessage[]>([]);
  useEffect(() => {
    if (!link) return;
    setMessages(link.log.slice(-max));
    return link.onMessage(() => setMessages(link.log.slice(-max)));
  }, [link, max]);
  return messages;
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
