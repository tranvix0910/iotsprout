"use client";
import dynamic from "next/dynamic";

// The dashboard connects from the browser only (WebSocket, localStorage).
export const DashboardClient = dynamic(() => import("./DashboardView"), {
  ssr: false,
  loading: () => <p className="text-stone-400">Loading the dashboard…</p>,
});
