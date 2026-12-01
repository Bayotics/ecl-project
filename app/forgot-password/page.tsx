import { AuthPage } from "@/components/auth/AuthPage";
import { recaptchaSiteKey } from "@/lib/server/recaptcha";
export default function ForgotPasswordPage() { return <AuthPage mode="forgot" siteKey={recaptchaSiteKey()} />; }
