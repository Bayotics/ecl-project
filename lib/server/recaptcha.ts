import "server-only";

/**
 * Google reCAPTCHA v3 (invisible, score based). The page gets a token for an action; this asks Google
 * whether the token is genuine, for that action, and from a likely person.
 *
 * Keys come from google.com/recaptcha/admin (type: score based, v3), with the site's domains listed:
 * NEXT_PUBLIC_RECAPTCHA_SITE_KEY (public, used by the page) and RECAPTCHA_SECRET_KEY (server only).
 * RECAPTCHA_MIN_SCORE is optional (0.0 to 1.0, default 0.5).
 */
export const recaptchaSiteKey = () => process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY || null;

export const isCaptchaConfigured = () => Boolean(recaptchaSiteKey() && process.env.RECAPTCHA_SECRET_KEY);

/** In local development without keys the check is skipped; a production deployment always needs them. */
export const isCaptchaRequired = () => isCaptchaConfigured() || process.env.NODE_ENV === "production";

export type CaptchaResult = "passed" | "failed" | "unreachable";

export async function verifyCaptcha(token: string, action: string, ip: string): Promise<CaptchaResult> {
  const secret = process.env.RECAPTCHA_SECRET_KEY;
  if (!secret || !token || token.length > 4000) return "failed";
  const params = new URLSearchParams({ secret, response: token });
  if (ip !== "unknown") params.set("remoteip", ip);
  try {
    const response = await fetch("https://www.google.com/recaptcha/api/siteverify", {
      method: "POST",
      body: params,
      signal: AbortSignal.timeout(8000),
      cache: "no-store",
    });
    if (!response.ok) return "unreachable";
    const result = (await response.json()) as { success?: boolean; score?: number; action?: string };
    const minScore = Number(process.env.RECAPTCHA_MIN_SCORE ?? 0.5);
    const passed = result.success === true && result.action === action && (result.score ?? 0) >= (Number.isFinite(minScore) ? minScore : 0.5);
    return passed ? "passed" : "failed";
  } catch {
    return "unreachable";
  }
}
