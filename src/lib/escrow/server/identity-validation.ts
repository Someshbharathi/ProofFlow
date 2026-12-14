export type EscrowRole = "client" | "freelancer";
export type WalletIdentityRecord = {
  user_id: string;
  wallet_address: string;
  network: string;
  verified_at: string | null;
};

export type EscrowIdentityInput = {
  authenticatedUserId: string | null;
  expectedActorRole: EscrowRole;
  profile: { id: string; role: string; role_confirmed: boolean } | null;
  participantProfiles: { id: string; role: string; role_confirmed: boolean }[];
  project: { id: string; client_id: string; status: string } | null;
  activeMemberships: { id: string; project_id: string; client_id: string; freelancer_id: string; status: string }[];
  wallets: WalletIdentityRecord[];
};

export type EscrowIdentityResult = {
  actorUserId: string;
  actorRole: EscrowRole;
  projectId: string;
  projectStatus: string;
  membershipId: string;
  client: { userId: string; walletAddress: string };
  freelancer: { userId: string; walletAddress: string };
};

export class EscrowIdentityError extends Error {
  readonly code: "unauthenticated" | "role_invalid" | "project_invalid" | "assignment_invalid" | "wallet_invalid";

  constructor(code: "unauthenticated" | "role_invalid" | "project_invalid" | "assignment_invalid" | "wallet_invalid") {
    super("Escrow identity could not be verified.");
    this.name = "EscrowIdentityError";
    this.code = code;
  }
}

/** Pure fail-closed validation shared by the database resolver and unit tests. */
export function validateEscrowIdentity(input: EscrowIdentityInput): EscrowIdentityResult {
  const { authenticatedUserId, expectedActorRole, profile, project, activeMemberships, wallets } = input;
  if (!authenticatedUserId) throw new EscrowIdentityError("unauthenticated");
  if (!profile || profile.id !== authenticatedUserId || profile.role !== expectedActorRole || profile.role_confirmed !== true) {
    throw new EscrowIdentityError("role_invalid");
  }
  if (!project || !project.id || !project.client_id) throw new EscrowIdentityError("project_invalid");
  if (project.status !== "in_progress") throw new EscrowIdentityError("project_invalid");
  if (activeMemberships.length !== 1) throw new EscrowIdentityError("assignment_invalid");
  const membership = activeMemberships[0];
  if (membership.project_id !== project.id || membership.client_id !== project.client_id ||
      membership.status !== "active" || membership.client_id === membership.freelancer_id ||
      (expectedActorRole === "client" && authenticatedUserId !== membership.client_id) ||
      (expectedActorRole === "freelancer" && authenticatedUserId !== membership.freelancer_id)) {
    throw new EscrowIdentityError("assignment_invalid");
  }
  const expectedUsers = new Set([membership.client_id, membership.freelancer_id]);
  const participantProfilesById = new Map<string, EscrowIdentityInput["participantProfiles"]>();
  for (const participantProfile of input.participantProfiles) {
    if (!expectedUsers.has(participantProfile.id)) throw new EscrowIdentityError("role_invalid");
    const records = participantProfilesById.get(participantProfile.id) ?? [];
    records.push(participantProfile);
    participantProfilesById.set(participantProfile.id, records);
  }
  const clientProfiles = participantProfilesById.get(membership.client_id) ?? [];
  const freelancerProfiles = participantProfilesById.get(membership.freelancer_id) ?? [];
  if (clientProfiles.length !== 1 || clientProfiles[0].role !== "client" || clientProfiles[0].role_confirmed !== true ||
      freelancerProfiles.length !== 1 || freelancerProfiles[0].role !== "freelancer" || freelancerProfiles[0].role_confirmed !== true) {
    throw new EscrowIdentityError("role_invalid");
  }
  const byUser = new Map<string, WalletIdentityRecord[]>();
  for (const wallet of wallets) {
    if (!expectedUsers.has(wallet.user_id)) continue;
    const entries = byUser.get(wallet.user_id) ?? [];
    entries.push(wallet);
    byUser.set(wallet.user_id, entries);
  }
  if (wallets.some((wallet) => !expectedUsers.has(wallet.user_id)) || byUser.size !== 2 ||
      [...expectedUsers].some((id) => byUser.get(id)?.length !== 1)) throw new EscrowIdentityError("wallet_invalid");
  const clientWallet = byUser.get(membership.client_id)![0];
  const freelancerWallet = byUser.get(membership.freelancer_id)![0];
  if ([clientWallet, freelancerWallet].some((wallet) => wallet.network !== "devnet" || !wallet.verified_at ||
      !Number.isFinite(Date.parse(wallet.verified_at)) || !wallet.wallet_address) ||
      clientWallet.wallet_address === freelancerWallet.wallet_address) throw new EscrowIdentityError("wallet_invalid");
  return {
    actorUserId: authenticatedUserId,
    actorRole: expectedActorRole,
    projectId: project.id,
    projectStatus: project.status,
    membershipId: membership.id,
    client: { userId: membership.client_id, walletAddress: clientWallet.wallet_address },
    freelancer: { userId: membership.freelancer_id, walletAddress: freelancerWallet.wallet_address },
  };
}
