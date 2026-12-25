/** Whether a correctly signed token is still good. Rejects when that cannot be found out. */
export type TokenCheck = (token: string) => Promise<boolean>;

/** Asks the web app (POST /api/mqtt/check): 204 means valid, 401 revoked, expired or suspended. */
export function httpCheck(url: string, timeoutMs = 5000): TokenCheck {
  return async (token) => {
    const res = await fetch(url, {
      method: "POST",
      headers: { authorization: `Bearer ${token}` },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 204) return true;
    if (res.status === 401) return false;
    throw new Error(`Token check answered HTTP ${res.status}`);
  };
}
