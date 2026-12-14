import { randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readBoundedJson } from "@/lib/http/bounded-json";

export const runtime = "nodejs";

// Keep headroom for host/database clock skew under the database's five-minute cap.
const CHALLENGE_LIFETIME_MS = 4 * 60 * 1000 + 30 * 1000;
const MAX_REQUEST_BODY_BYTES = 1024;

export async function POST(request: NextRequest) {
  try {
    // Reject cross-origin requests.
    const origin = request.headers.get("origin");

    if (!origin || new URL(origin).origin !== request.nextUrl.origin) {
      return NextResponse.json(
        { error: "Invalid request origin." },
        { status: 403 },
      );
    }

    const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
    if (contentType !== "application/json") {
      return NextResponse.json({ error: "Content-Type must be application/json." }, { status: 415 });
    }

    const parsedBody = await readBoundedJson(request, MAX_REQUEST_BODY_BYTES);
    if (!parsedBody.ok && parsedBody.tooLarge) {
      return NextResponse.json({ error: "Request body exceeds the 1024-byte limit." }, { status: 413 });
    }
    if (!parsedBody.ok) {
      return NextResponse.json({ error: "Malformed JSON request body." }, { status: 400 });
    }
    const body = parsedBody.body;
    if (typeof body !== "object" || body === null || Array.isArray(body) ||
        Object.keys(body).length !== 1 || !("walletAddress" in body)) {
      return NextResponse.json({ error: "Request body must contain only walletAddress." }, { status: 400 });
    }

    // Authenticate using the user's Supabase session.
    const supabase = await createClient();

    if (!supabase) {
      return NextResponse.json(
        { error: "Authentication service is unavailable." },
        { status: 503 },
      );
    }

    const { data: { user }, error: authError } =
      await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Authentication required." },
        { status: 401 },
      );
    }

    // Only confirmed ProofFlow profiles can register wallets.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role, role_confirmed")
      .eq("id", user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      !profile.role_confirmed ||
      !["client", "freelancer"].includes(profile.role)
    ) {
      return NextResponse.json(
        { error: "A confirmed Client or Freelancer profile is required." },
        { status: 403 },
      );
    }

    // Validate and canonicalize the Solana wallet address.
    const suppliedAddress = body.walletAddress;

    if (
      typeof suppliedAddress !== "string" ||
      suppliedAddress.length < 32 ||
      suppliedAddress.length > 44
    ) {
      return NextResponse.json(
        { error: "Invalid Solana wallet address." },
        { status: 400 },
      );
    }

    let walletAddress: string;

    try {
      walletAddress = new PublicKey(suppliedAddress).toBase58();

      if (walletAddress !== suppliedAddress) {
        throw new Error("Non-canonical address");
      }
    } catch {
      return NextResponse.json(
        { error: "Invalid Solana wallet address." },
        { status: 400 },
      );
    }

    // Generate a unique, single-use challenge within the database's five-minute limit.

    const nonce = randomBytes(32).toString("hex");
    const issuedAt = new Date();
    const expiresAt = new Date(
      issuedAt.getTime() + CHALLENGE_LIFETIME_MS,
    );

    const message = [
      `${request.nextUrl.host} wants you to sign in with your Solana account:`,
      walletAddress,
      "",
      "ProofFlow wallet ownership verification",
      "",
      `URI: ${request.nextUrl.origin}`,
      "Version: 1",
      "Chain ID: solana:devnet",
      `Nonce: ${nonce}`,

      `Issued At: ${issuedAt.toISOString()}`,
      `Expiration Time: ${expiresAt.toISOString()}`,
    ].join("\n");

    // Store the challenge using the server-only admin client.
    const admin = createAdminClient();

    const {
  data: challengeId,
  error: challengeError,
} = await admin.rpc("create_wallet_verification_challenge", {
  p_user_id: user.id,
  p_wallet_address: walletAddress,
  p_message: message,
  p_expires_at: expiresAt.toISOString(),
});

if (challengeError || !challengeId) {
  console.error(
    "[ProofFlow] Wallet challenge creation failed:",
    challengeError,
  );

  const isRateLimited = challengeError?.message
    ?.includes("rate limit exceeded");

  return NextResponse.json(
    {
      error: isRateLimited
        ? "Too many verification attempts. Please try again later."
        : "Unable to create wallet verification challenge.",
    },
    { status: isRateLimited ? 429 : 500 },
  );
}

    return NextResponse.json({
      challengeId,
      message,
      expiresAt: expiresAt.toISOString(),
    });
  } catch (error) {
    console.error("[ProofFlow] Wallet challenge endpoint error:", error);

    return NextResponse.json(
      { error: "Unable to process wallet verification request." },
      { status: 500 },
    );
  }
}
