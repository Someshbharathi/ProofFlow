import "server-only";

import { PublicKey } from "@solana/web3.js";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { EscrowIdentityError, validateEscrowIdentity, type EscrowRole } from "./identity-validation";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isCanonicalSolanaAddress(address: string): boolean {
  try {
    const key = new PublicKey(address);
    return key.toBase58() === address;
  } catch {
    return false;
  }
}

/**
 * Resolves the authenticated actor, project assignment and both registered
 * Devnet wallet identities. All wallet addresses are loaded from user_wallets;
 * callers cannot provide participant IDs or wallet addresses.
 */
export async function resolveEscrowIdentity(projectId: string, expectedActorRole: EscrowRole) {
  if (!UUID_PATTERN.test(projectId)) throw new EscrowIdentityError("project_invalid");
  const supabase = await createClient();
  if (!supabase) throw new EscrowIdentityError("unauthenticated");
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) throw new EscrowIdentityError("unauthenticated");
  const userId = authData.user.id;

  const [profileResult, projectResult, membershipResult] = await Promise.all([
    supabase.from("profiles").select("id,role,role_confirmed").eq("id", userId).maybeSingle(),
    supabase.from("projects").select("id,client_id,status").eq("id", projectId).maybeSingle(),
    supabase.from("project_memberships").select("id,project_id,client_id,freelancer_id,status")
      .eq("project_id", projectId).eq("status", "active"),
  ]);
  if (profileResult.error || projectResult.error || membershipResult.error) throw new EscrowIdentityError("assignment_invalid");
  if (!profileResult.data || !projectResult.data || !membershipResult.data) {
    return validateEscrowIdentity({
      authenticatedUserId: userId,
      expectedActorRole,
      profile: profileResult.data,
      project: projectResult.data,
      activeMemberships: membershipResult.data ?? [],
      participantProfiles: [],
      wallets: [],
    });
  }
  const membership = membershipResult.data;
  if (membership.length !== 1) {
    return validateEscrowIdentity({ authenticatedUserId: userId, expectedActorRole, profile: profileResult.data,
      project: projectResult.data, activeMemberships: membership, participantProfiles: [], wallets: [] });
  }
  const participantIds = [membership[0].client_id, membership[0].freelancer_id];
  const admin = createAdminClient();
  const [walletsResult, participantProfilesResult] = await Promise.all([
    admin.from("user_wallets").select("user_id,wallet_address,network,verified_at").in("user_id", participantIds),
    admin.from("profiles").select("id,role,role_confirmed").in("id", participantIds),
  ]);
  if (participantProfilesResult.error) throw new EscrowIdentityError("role_invalid");
  if (walletsResult.error) throw new EscrowIdentityError("wallet_invalid");
  const result = validateEscrowIdentity({
    authenticatedUserId: userId,
    expectedActorRole,
    profile: profileResult.data,
    project: projectResult.data,
    activeMemberships: membership,
    participantProfiles: participantProfilesResult.data ?? [],
    wallets: walletsResult.data ?? [],
  });
  if (!isCanonicalSolanaAddress(result.client.walletAddress) || !isCanonicalSolanaAddress(result.freelancer.walletAddress)) {
    throw new EscrowIdentityError("wallet_invalid");
  }
  return result;
}
