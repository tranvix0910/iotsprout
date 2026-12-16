"use client";
import { useEffect, useState } from "react";

let loading: Promise<unknown> | undefined;

/**
 * Registers the @wokwi/elements web components and the drawings of the logic parts, the
 * analog parts and the modules IoTSprout draws itself. They touch `window`, so load them
 * client-side.
 */
export function useWokwiElements(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    loading ??= Promise.all([
      import("@wokwi/elements"),
      import("./logicElements").then((m) => m.defineLogicElements()),
      import("./analogElements").then((m) => m.defineAnalogElements()),
      import("./moduleElements").then((m) => m.defineModuleElements()),
      import("./boardElements").then((m) => m.defineBoardElements()),
    ]);
    loading.then(() => live && setReady(true));
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
