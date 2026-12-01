/** Google's required wording when the reCAPTCHA badge is hidden (see .grecaptcha-badge in globals.css). */
export function RecaptchaNotice({ className }: { className?: string }) {
  return (
    <p className={className}>
      This form is protected by reCAPTCHA, and the Google{" "}
      <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">
        Privacy Policy
      </a>{" "}
      and{" "}
      <a href="https://policies.google.com/terms" target="_blank" rel="noreferrer">
        Terms of Service
      </a>{" "}
      apply.
    </p>
  );
}
