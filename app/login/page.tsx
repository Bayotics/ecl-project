import { AuthPage } from "@/components/auth/AuthPage";
import { recaptchaSiteKey } from "@/lib/server/recaptcha";
export default function LoginPage() { return <AuthPage mode="login" siteKey={recaptchaSiteKey()} />; }
