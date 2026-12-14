import { NextRequest, NextResponse } from "next/server";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { readBoundedJson } from "@/lib/http/bounded-json";

export const runtime = "nodejs";

const UUID_PATTERN = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const SIGNATURE_BASE64_LENGTH = 88;
const MAX_REQUEST_BODY_BYTES = 4096;

function jsonError(error: string, status: number) {
  return NextResponse.json({ error }, { status });
}

function validRequestOrigin(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (!origin) return false;

  try {
    const parsed = new URL(origin);
    return parsed.origin === request.nextUrl.origin && origin === parsed.origin;
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function decodeSignature(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || value.length !== SIGNATURE_BASE64_LENGTH) {
    return null;
  }

  // Buffer's base64 decoder is intentionally permissive. Round-tripping rejects
  // whitespace, alternate alphabets, missing padding, and other non-canonical
  // encodings before signature verification.
  const decoded = Buffer.from(value, "base64");
  if (decoded.length !== nacl.sign.signatureLength || decoded.toString("base64") !== value) {
    return null;
  }

  return new Uint8Array(decoded);
}

function registrationErrorResponse(code: string | undefined, message: string | undefined) {
  if (code === "23505") {
    return jsonError("A wallet is already registered to this account or linked to another account.", 409);
  }

  if (code === "P0001") {
    const normalizedMessage = message?.toLowerCase() ?? "";
    if (normalizedMessage.includes("expired")) {
      return jsonError("The wallet verification challenge has expired. Request a new challenge.", 410);
    }
    if (normalizedMessage.includes("already consumed") || normalizedMessage.includes("no longer valid")) {
      return jsonError("The wallet verification challenge has already been used or is no longer valid.", 409);
    }
    if (normalizedMessage.includes("not found for user")) {
      return jsonError("The wallet verification challenge was not found.", 404);
    }
  }

  return null;
}

export async function POST(request: NextRequest) {
  if (!validRequestOrigin(request)) {
    return jsonError("Invalid request origin.", 403);
  }

  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  if (contentType !== "application/json") {
    return jsonError("Content-Type must be application/json.", 415);
  }

  const parsedBody = await readBoundedJson(request, MAX_REQUEST_BODY_BYTES);
  if (!parsedBody.ok && parsedBody.tooLarge) {
    return jsonError("Request body exceeds the 4096-byte limit.", 413);
  }
  if (!parsedBody.ok) {
    return jsonError("Malformed JSON request body.", 400);
  }
  const body = parsedBody.body;

  if (!isRecord(body)) {
    return jsonError("Request body must contain challengeId and signature.", 400);
  }

  const fields = Object.keys(body);
  if (
    fields.length !== 2 ||
    !fields.includes("challengeId") ||
    !fields.includes("signature")
  ) {
    return jsonError("Only challengeId and signature are accepted.", 400);
  }

  const { challengeId, signature: encodedSignature } = body;
  if (typeof challengeId !== "string" || !UUID_PATTERN.test(challengeId)) {
    return jsonError("Invalid challenge ID.", 400);
  }

  const signature = decodeSignature(encodedSignature);
  if (!signature) {
    return jsonError("Invalid signature encoding or length.", 400);
  }

  let supabase;
  try {
    supabase = await createClient();
  } catch {
    return jsonError("Authentication service is unavailable.", 503);
  }

  if (!supabase) {
    return jsonError("Authentication service is unavailable.", 503);
  }

  let user;
  try {
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) {
      return jsonError("Authentication required.", 401);
    }
    user = data.user;
  } catch {
    return jsonError("Authentication service is unavailable.", 503);
  }

  let profile;
  try {
    const { data, error } = await supabase
      .from("profiles")
      .select("role, role_confirmed")
      .eq("id", user.id)
      .maybeSingle();

    if (error) {
      return jsonError("Unable to verify the ProofFlow profile.", 503);
    }
    profile = data;
  } catch {
    return jsonError("Unable to verify the ProofFlow profile.", 503);
  }

  if (
    !profile ||
    !profile.role_confirmed ||
    !["client", "freelancer"].includes(profile.role)
  ) {
    return jsonError("A confirmed Client or Freelancer profile is required.", 403);
  }

  let admin;
  try {
    admin = createAdminClient();
  } catch {
    return jsonError("Wallet verification service is unavailable.", 503);
  }

  let challenge;
  try {
    const { data, error } = await admin
      .from("wallet_verification_challenges")
      .select("id, user_id, wallet_address, message, expires_at, consumed_at")
      .eq("id", challengeId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (error) {
      return jsonError("Unable to load the wallet verification challenge.", 503);
    }
    challenge = data;
  } catch {
    return jsonError("Unable to load the wallet verification challenge.", 503);
  }

  if (!challenge) {
    // The same response covers unknown IDs and challenges owned by another user.
    return jsonError("The wallet verification challenge was not found.", 404);
  }

  if (challenge.consumed_at !== null) {
    return jsonError("The wallet verification challenge has already been used.", 409);
  }

  const expiresAt = Date.parse(challenge.expires_at);
  if (!Number.isFinite(expiresAt)) {
    return jsonError("The wallet verification challenge is invalid.", 500);
  }
  if (expiresAt <= Date.now()) {
    return jsonError("The wallet verification challenge has expired. Request a new challenge.", 410);
  }

  let walletPublicKey: PublicKey;
  try {
    walletPublicKey = new PublicKey(challenge.wallet_address);
    if (walletPublicKey.toBase58() !== challenge.wallet_address) {
      return jsonError("The stored wallet address is invalid.", 500);
    }
  } catch {
    return jsonError("The stored wallet address is invalid.", 500);
  }

  if (typeof challenge.message !== "string" || challenge.message.length === 0) {
    return jsonError("The wallet verification challenge is invalid.", 500);
  }

  const messageBytes = new TextEncoder().encode(challenge.message);
  let signatureIsValid = false;
  try {
    signatureIsValid = nacl.sign.detached.verify(
      messageBytes,
      signature,
      walletPublicKey.toBytes(),
    );
  } catch {
    signatureIsValid = false;
  }

  if (!signatureIsValid) {
    return jsonError("The wallet signature is invalid.", 401);
  }

  // This single RPC both consumes the challenge and inserts the wallet. Never
  // call consume_wallet_verification_challenge separately from this endpoint.
  try {
    const { data: walletId, error } = await admin.rpc("register_verified_wallet", {
      p_challenge_id: challengeId,
      p_user_id: user.id,
      p_wallet_address: challenge.wallet_address,
    });

    if (error) {
      const mappedError = registrationErrorResponse(error.code, error.message);
      if (mappedError) return mappedError;
      return jsonError("Unable to register the verified wallet.", 503);
    }

    if (!walletId) {
      return jsonError("Unable to register the verified wallet.", 503);
    }
  } catch {
    return jsonError("Unable to register the verified wallet.", 503);
  }

  return NextResponse.json({
    status: "verified",
    walletAddress: challenge.wallet_address,
  });
}
