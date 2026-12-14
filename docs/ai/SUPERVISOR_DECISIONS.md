# Supervisor decisions required

No decision below is assumed approved. Current implementation remains limited to initialization, Client deposits, and Client-plus-backend-attested milestone release in the isolated Anchor program.

1. **Dispute authority:** mutual Client/Freelancer agreement only, or a named independent arbiter/multisig? Define threshold, appointment/removal, conflicts, and whether arbiter can act only on a disputed allocation.
2. **Cancellation/refunds:** when can either party initiate; must cancellation be mutual; exact tracked-deposit refund allocation; how handle already released milestones and partial funding?
3. **Expiry and inactive participants:** choose notice periods and objective conditions. Time alone should not transfer funds. Define process if a participant loses keys or never responds.
4. **Rent and account closure:** record rent payer, destination on close, conditions to close, and treatment of unsolicited lamports. Decide how already deployed account-layout versions would be handled.
5. **Backend signer governance:** confirm client-plus-attestor model, custody of signer key, multisig/rotation governance and emergency response. No backend-only payment authority is proposed.
6. **Data and settlement authority:** approve finalized chain state as custody/accounting authority and Supabase as workflow/index, including reconciliation operator/audit controls.
7. **Legacy migration baseline:** The future mechanism is decided: official Supabase CLI. The live project has no `supabase_migrations.schema_migrations` relation, and available evidence cannot identify the prior execution mechanism or prove file-by-file application. Review and approve a concrete, read-only schema reconciliation and legacy baseline plan before any live history mutation. This does not authorize an escrow migration.
8. **Local migration test runtime - completed:** The supervisor authorized isolated local testing. Rootless Podman and required packages are installed in Ubuntu 24.04 WSL; this enabled local migration reconstruction and rollback tests only. No Windows-wide Docker installation or live Supabase operation occurred.


Until decisions 1-6 are resolved, do not implement new refund/cancellation/dispute/close fund-moving instructions. Decision 7 is needed to clear the migration-history procedure blocker, not to authorize a history change, migration, or deployment. Decision 8 is complete and authorizes local testing only.
