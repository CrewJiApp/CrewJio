import { render } from "@react-email/render";
import { Resend } from "resend";
import AppStoreLaunch from "../../emails/AppStoreLaunch";
import { createUnsubscribeToken } from "@/lib/unsubscribe-token";
import { DEFAULT_EMAIL_FROM, EMAIL_REPLY_TO } from "@/lib/send-confirmation";

// The one-time "CrewJio is on the App Store" email to the waitlist. Used by scripts/send-launch-email.ts.
// Keys are passed in, never read from a NEXT_PUBLIC_ variable.

export const LAUNCH_SUBJECT = "CrewJio is on the App Store ✈️";

interface Options {
  to: string;
  firstName: string;
  resendApiKey: string;
  unsubscribeSecret: string;
  siteUrl: string;
  from?: string;
  /** Resend ignores a repeat of the same key for 24 hours, so a re-run cannot double send. */
  idempotencyKey?: string;
}

export async function sendAppStoreLaunch(opts: Options): Promise<void> {
  const token = createUnsubscribeToken(opts.to, opts.unsubscribeSecret);
  const unsubscribeUrl = `${opts.siteUrl}/unsubscribe?t=${encodeURIComponent(token)}`;
  const oneClickUrl = `${opts.siteUrl}/api/unsubscribe?t=${encodeURIComponent(token)}`;

  const email = AppStoreLaunch({ firstName: opts.firstName, unsubscribeUrl });
  const [html, text] = await Promise.all([render(email), render(email, { plainText: true })]);

  const resend = new Resend(opts.resendApiKey);
  const { error } = await resend.emails.send(
    {
      from: opts.from ?? (process.env.EMAIL_FROM?.trim() || DEFAULT_EMAIL_FROM),
      to: opts.to,
      replyTo: EMAIL_REPLY_TO,
      subject: LAUNCH_SUBJECT,
      html,
      text,
      headers: {
        "List-Unsubscribe": `<${oneClickUrl}>, <mailto:${EMAIL_REPLY_TO}?subject=unsubscribe>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      },
    },
    opts.idempotencyKey ? { idempotencyKey: opts.idempotencyKey } : undefined,
  );
  if (error) throw new Error(`Resend: ${error.name}: ${error.message}`);
}
