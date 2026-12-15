import { appendFile } from "node:fs/promises";

/** Sends the sign-in link. Swappable so tests and local development need no mail server. */
export interface MailTransport {
  readonly kind: "smtp" | "log";
  send(message: { to: string; url: string }): Promise<void>;
}

type Env = Record<string, string | undefined>;

/**
 * Picks how magic links go out: SMTP when EMAIL_SERVER is set; outside production, the
 * server log (and AUTH_EMAIL_OUTBOX, a file, when set). Undefined means email sign-in is off.
 */
export function pickTransport(env: Env = process.env): MailTransport | undefined {
  if (env.EMAIL_SERVER) return smtpTransport(env.EMAIL_SERVER, env.EMAIL_FROM);
  if (env.NODE_ENV !== "production") return logTransport(env.AUTH_EMAIL_OUTBOX);
  return undefined;
}

export function logTransport(outbox?: string): MailTransport {
  return {
    kind: "log",
    async send({ to, url }) {
      console.info(`[auth] Sign-in link for ${to}: ${url}`);
      if (outbox) await appendFile(outbox, JSON.stringify({ to, url }) + "\n");
    },
  };
}

export function smtpTransport(
  server: string,
  from = "IoTSprout <no-reply@localhost>",
): MailTransport {
  return {
    kind: "smtp",
    async send({ to, url }) {
      // Loaded on first use so builds without email never touch nodemailer.
      const { createTransport } = await import("nodemailer");
      await createTransport(server).sendMail({
        to,
        from,
        subject: "Sign in to IoTSprout",
        text: `Sign in to IoTSprout:\n${url}\n\nThe link works once and expires in 10 minutes. If you did not ask for it, ignore this email.\n`,
        html: `<p>Sign in to IoTSprout:</p><p><a href="${escapeHtml(url)}">Sign in</a></p><p>The link works once and expires in 10 minutes. If you did not ask for it, ignore this email.</p>`,
      });
    },
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
