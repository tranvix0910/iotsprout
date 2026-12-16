type Env = Record<string, string | undefined>;

export interface ProviderStatus {
  id: "github" | "google" | "email";
  name: string;
  configured: boolean;
  /** What to set to turn it on, shown on the sign-in page. */
  missing: string[];
}

export interface AuthStatus {
  /** True when AUTH_SECRET and DATABASE_URL are set and at least one provider is on. */
  enabled: boolean;
  missing: string[];
  providers: ProviderStatus[];
}

const need = (env: Env, ...keys: string[]) => keys.filter((k) => !env[k]);

/** Which sign-in methods the environment turns on. Nothing here throws when env is empty. */
export function authStatus(env: Env = process.env, hasMailTransport: boolean): AuthStatus {
  const base = need(env, "AUTH_SECRET", "DATABASE_URL");
  const oauth = (id: "github" | "google", name: string): ProviderStatus => {
    const missing = need(env, `AUTH_${id.toUpperCase()}_ID`, `AUTH_${id.toUpperCase()}_SECRET`);
    return { id, name, configured: missing.length === 0, missing };
  };
  const providers = [
    oauth("github", "GitHub"),
    oauth("google", "Google"),
    {
      id: "email" as const,
      name: "Email link",
      configured: hasMailTransport,
      missing: hasMailTransport ? [] : ["EMAIL_SERVER"],
    },
  ];
  return {
    enabled: base.length === 0 && providers.some((p) => p.configured),
    missing: base,
    providers,
  };
}
