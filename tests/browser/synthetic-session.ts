import { createServerClient } from "@supabase/ssr";
import type { BrowserContext } from "@playwright/test";
import type { SupabaseClient } from "@supabase/supabase-js";

// Existing synthetic fixtures must keep their passwords. Issue a one-time
// local session in memory. No email delivery, URL navigation or saved state.
export async function signInFixture(context: BrowserContext, admin: SupabaseClient, clientId: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const parsed = new URL(url);
  if (url !== process.env.PROOFFLOW_BROWSER_SUPABASE_URL || parsed.protocol !== "http:" ||
      !["localhost","127.0.0.1","::1"].includes(parsed.hostname) || parsed.pathname !== "/") {
    throw new Error("Wrong fixture stack.");
  }
  const { data } = await admin.auth.admin.getUserById(clientId);
  const email = data.user?.email;
  if (!email || !/^client-[a-f0-9]{16}@example\.invalid$/.test(email)) throw new Error("Expected a synthetic Client.");
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (link.error || link.data.user.id !== clientId) throw new Error("Could not prepare fixture sign-in.");
  const client = createServerClient(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    cookies: {
      getAll: () => [],
      setAll: async cookies => {
        await context.addCookies(cookies.map(({ name, value }) => ({ name, value, url: "http://localhost:3111/" })));
      },
    },
  });
  const session = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "email" });
  if (session.error || session.data.user?.id !== clientId) throw new Error("Fixture sign-in failed.");
}
