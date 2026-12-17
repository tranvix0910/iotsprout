import RAPIER from "@dimforge/rapier3d-compat";

let ready: Promise<void> | undefined;

/** Loads the Rapier WASM once. Await it before createWorld. */
export function initPhysics(): Promise<void> {
  return (ready ??= RAPIER.init());
}

export { RAPIER };
