"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";

import crest from "@/assets/media/ecl-crest.png";
import { RecaptchaNotice } from "@/components/forms/RecaptchaNotice";
import { api } from "@/lib/api-client";
import { captchaToken, useRecaptcha } from "@/lib/recaptcha-client";

import styles from "./AuthPage.module.css";

type Mode = "login" | "forgot" | "reset";
const copy: Record<Mode, { eyebrow: string; title: string; intro: string; submit: string }> = {
  login: { eyebrow: "Member access", title: "Welcome back.", intro: "Sign in to manage your profile and event responses.", submit: "Sign in" },
  forgot: { eyebrow: "Account recovery", title: "Reset your password.", intro: "Enter your email and we will send you a secure reset link.", submit: "Send reset link" },
  reset: { eyebrow: "Account recovery", title: "Choose a new password.", intro: "Use at least six characters for your new password.", submit: "Update password" },
};

function safeNext(value: string | null) { return value?.startsWith("/") && !value.startsWith("//") && !/[\\\u0000-\u001f]/.test(value) ? value : "/member"; }

/** Sign in and forgot password are checked with reCAPTCHA v3 when a site key is set; reset uses its emailed link. */
const CAPTCHA_ACTION: Partial<Record<Mode, string>> = { login: "login", forgot: "forgot_password" };

export function AuthPage({ mode, siteKey = null }: { mode: Mode; siteKey?: string | null }) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const text = copy[mode];
  const action = CAPTCHA_ACTION[mode];
  const captchaKey = action ? siteKey : null;
  useRecaptcha(captchaKey);

  async function captcha() {
    if (!captchaKey || !action) return undefined;
    try {
      return await captchaToken(captchaKey, action);
    } catch {
      throw new Error("The security check couldn't load. Check your connection, or turn off any content blocker for this page, then try again.");
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(null); setNotice(null);
    try {
      if (mode === "reset" && password.length < 6) throw new Error("Password must contain at least 6 characters.");
      if (mode === "login") {
        const { admin: isAdmin } = await api<{ admin: boolean }>("/api/auth/login", { body: { email, password, captcha: await captcha() } });
        const next = safeNext(new URLSearchParams(window.location.search).get("next"));
        router.replace(isAdmin ? "/admin" : /^\/admin(?:[/?#]|$)/.test(next) ? "/member" : next);
        router.refresh();
      } else if (mode === "forgot") {
        await api("/api/auth/forgot", { body: { email, captcha: await captcha() } });
        setNotice("If an account exists for that email, a reset link is on its way.");
      } else {
        await api("/api/auth/reset", { body: { token: new URLSearchParams(window.location.search).get("token") ?? "", password } });
        setNotice("Your password has been updated. You can now continue to your account.");
      }
    } catch (caught) { setError(caught instanceof Error ? caught.message : "Something went wrong. Please try again."); }
    finally { setBusy(false); }
  }

  return <section className={styles.shell}><div className={styles.card}>
    <Link className={styles.brand} href="/"><Image className={styles.crest} src={crest} alt="" priority /><span>Eko Club Louisiana</span></Link>
    <p className={styles.eyebrow}>{text.eyebrow}</p><h1 className={styles.title}>{text.title}</h1><p className={styles.intro}>{text.intro}</p>
    <form className={styles.form} onSubmit={submit}>
      {mode !== "reset" ? <label className={styles.field}>Email address<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required /></label> : null}
      {mode !== "forgot" ? <label className={styles.field}>Password<input type="password" minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "reset" ? "new-password" : "current-password"} required /></label> : null}
      {error ? <p className={`${styles.message} ${styles.error}`}>{error}</p> : null}{notice ? <p className={styles.message}>{notice}</p> : null}
      <button className={styles.submit} disabled={busy} type="submit">{busy ? "Please wait…" : text.submit}</button>
      {captchaKey ? <RecaptchaNotice className={styles.legal} /> : null}
    </form>
    <nav className={styles.links} aria-label="Account links">
      {mode === "login" ? <><Link href="/forgot-password">Forgot password?</Link><Link href="/join">Not a member? Apply for membership</Link></> : null}
      {mode === "forgot" || mode === "reset" ? <Link href="/login">Return to sign in</Link> : null}
    </nav>
  </div></section>;
}
