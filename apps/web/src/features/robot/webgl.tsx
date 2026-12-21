"use client";
import { Component, type ReactNode } from "react";

/** Whether this browser can make a WebGL context (false on the server). */
export function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    return false;
  }
}

/**
 * Catches a 3D renderer that throws (no context, driver crash) so only the view is replaced by
 * `fallback`, not the whole page with the user's unsaved code.
 */
export class SceneBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
