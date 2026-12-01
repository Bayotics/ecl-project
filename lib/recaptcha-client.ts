"use client";

import { useEffect } from "react";

/**
 * Google reCAPTCHA v3 in the browser, for the forms that use it (membership application, sign in,
 * forgot password). The script loads only on those pages; the server checks the token (lib/server/recaptcha).
 */
declare global {
  interface Window {
    grecaptcha?: {
      ready(callback: () => void): void;
      execute(siteKey: string, options: { action: string }): Promise<string>;
    };
  }
}

/** Loads Google's script once the form is on screen. Without a site key (local development) nothing loads. */
export function useRecaptcha(siteKey: string | null | undefined) {
  useEffect(() => {
    if (!siteKey || document.querySelector("script[data-recaptcha]")) return;
    const script = document.createElement("script");
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(siteKey)}`;
    script.async = true;
    script.dataset.recaptcha = "";
    document.head.append(script);
  }, [siteKey]);
}

/** Waits for Google's script, then gets a token for this submission. */
export async function captchaToken(siteKey: string, action: string): Promise<string> {
  for (let waited = 0; !window.grecaptcha?.execute; waited += 200) {
    if (waited >= 10000) throw new Error("reCAPTCHA did not load");
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const recaptcha = window.grecaptcha;
  await new Promise<void>((resolve) => recaptcha.ready(resolve));
  return recaptcha.execute(siteKey, { action });
}
