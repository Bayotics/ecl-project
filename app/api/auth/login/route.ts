import { clearSession, setSession, verifyPassword } from "@/lib/auth/session";
import { collection, requireDatabase } from "@/lib/db/mongo";
import { isValidEmail } from "@/lib/email";
import { ApiError, handle, requireHuman, text } from "@/lib/server/api";

export async function POST(request: Request) {
  return handle(request, { body: 8192, limit: ["login", 10, 600] }, async ({ data }) => {
    const email = text(data.email, 254).toLowerCase();
    const password = typeof data.password === "string" ? data.password : "";
    if (!isValidEmail(email) || !password) throw new ApiError("Enter your email address and password.");
    await requireHuman(request, data, "login");
    const user = await collection(await requireDatabase(), "users").findOne({ email });
    if (!user || !(await verifyPassword(password, user.password_hash))) {
      await clearSession();
      throw new ApiError("Invalid email or password.", 401);
    }
    if (!user.email_confirmed_at) throw new ApiError("Your email address hasn't been confirmed yet. Use \"Forgot password?\" to confirm it and choose a password.", 403);
    await setSession(user.id);
    return { admin: user.role === "admin" };
  });
}
