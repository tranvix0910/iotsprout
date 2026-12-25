"use client";
import { useState } from "react";

interface DeviceToken {
  token: string;
  username: string;
  userId: string;
  prefix: string;
  tls: { host: string; port: number } | null;
  expiresAt: number;
}

/**
 * What a physical board needs to join the user's MQTT space: host, port, username, a 30-day
 * token as the password, and the topic prefix. Used by the "Real ESP32" lesson.
 */
export function DeviceCredentials() {
  const [creds, setCreds] = useState<DeviceToken>();
  const [error, setError] = useState<string>();
  const [revoked, setRevoked] = useState(false);

  const get = async () => {
    setError(undefined);
    setRevoked(false);
    try {
      const res = await fetch("/api/mqtt/token?for=device", { method: "POST" });
      const body = (await res.json()) as { status?: string; error?: string } & DeviceToken;
      if (body.status === "ok") return setCreds(body);
      setError(
        body.status === "signed-out"
          ? "Sign in to get credentials for a board."
          : body.status === "off"
            ? "No broker is configured on this server."
            : (body.error ?? `HTTP ${res.status}`),
      );
    } catch {
      setError("Could not reach the server.");
    }
  };

  const revoke = async () => {
    if (!confirm("Revoke the credentials of all your boards? Each one needs a new password."))
      return;
    setError(undefined);
    setRevoked(false);
    try {
      const res = await fetch("/api/mqtt/token", { method: "DELETE" });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        return setError(body.error ?? `HTTP ${res.status}`);
      }
      setCreds(undefined);
      setRevoked(true);
    } catch {
      setError("Could not reach the server.");
    }
  };

  const row = (label: string, value: string, id: string) => (
    <div className="contents">
      <dt className="text-stone-400">{label}</dt>
      <dd className="font-mono break-all text-stone-100" data-testid={id}>
        {value}
      </dd>
    </div>
  );

  return (
    <section
      aria-labelledby="device-heading"
      className="flex flex-col gap-2 rounded-lg border border-stone-800 p-4 text-sm"
    >
      <h2 id="device-heading" className="font-semibold">
        Connect a real board
      </h2>
      <p className="text-stone-400">
        A physical ESP32 can join the same space. These credentials last 30 days; treat the password
        like any other password.
      </p>
      {!creds && (
        <button
          type="button"
          onClick={get}
          className="self-start rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
        >
          Show board credentials
        </button>
      )}
      <button
        type="button"
        onClick={revoke}
        className="self-start rounded-md border border-stone-600 px-3 py-1 font-medium focus-visible:ring-2 focus-visible:ring-sprout focus-visible:outline-none"
      >
        Revoke all board credentials
      </button>
      {revoked && (
        <p role="status" className="text-stone-300">
          Revoked. Connected boards are cut off within a minute.
        </p>
      )}
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {creds && (
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          {row("Host", creds.tls?.host ?? "not configured (MQTT_TLS_HOST)", "device-host")}
          {row("Port (TLS)", String(creds.tls?.port ?? 8883), "device-port")}
          {row("Username", creds.username, "device-username")}
          {row("Password", creds.token, "device-password")}
          {row("Topic prefix", creds.prefix, "device-prefix")}
          {row("Expires", new Date(creds.expiresAt * 1000).toLocaleString(), "device-expires")}
        </dl>
      )}
    </section>
  );
}
