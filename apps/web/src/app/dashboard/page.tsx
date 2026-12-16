import type { Metadata } from "next";
import { SiteHeader } from "@/components/SiteHeader";
import { DashboardClient } from "@/features/iot/DashboardClient";

export const metadata: Metadata = {
  title: "Device dashboard",
  description: "Gauges, charts, switches and text bound to your MQTT topics, live.",
};

export default function DashboardPage() {
  return (
    <>
      <SiteHeader title="Device dashboard" />
      <main className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-8">
        <DashboardClient />
      </main>
    </>
  );
}
