# Legacy Archive: Supabase Online Stack (Auth, Save CAS, Consignment P2P, Ky Ngo RPC)

- **Archived at:** `v3.5 Architecture Convergence (PR-1)`
- **Reason:** Per Design Lock #1 (Backend 1A: `local | firebase`), runtime persistence is unified around LocalStorage Solo mode and Firebase Spark (`Firebase Hosting + Firebase Auth REST + Cloud Firestore CAS Save`). All Supabase PostgREST/GoTrue adapters and PostgreSQL migrations are preserved intact here for reference when opening the P2P Consignment Market via Firebase Cloud Functions.
- **Quarantine policy:** Files in `legacy/` are excluded from production TypeScript, ESLint, Knip, and Vite bundles and must never be imported by `src/**`.

## 1. Archived PostgreSQL Migrations (11 SQL Files)

1. `supabase/migrations/202611220001_wuxia_save_v1_consignment_gacha_bounty.sql` - Initial Save v1, P2P consignment market, gacha state, and bounty tables.
2. `supabase/migrations/202611280001_wuxia_save_v3_wallets_wwm.sql` - Save v3 CAS envelope table (`character_saves_v3`), isolated `player_wallets`, and async WWM signposts/ghosts.
3. `supabase/migrations/202612010001_wuxia_base_security_fixes.sql` - RLS hardening, `service_role` wallet mutation lock, atomic consignment purchase, and server-side gacha RNG.
4. `supabase/migrations/202612040001_wuxia_thuong_gia_zero_deposit.sql` - Thuong Gia origin 0% consignment deposit rule.
5. `supabase/migrations/202612040002_wuxia_unified_market_wallet_v3_2.sql` - Unified 1-wallet P2P market synchronization (`v3.2`).
6. `supabase/migrations/202612150001_wuxia_ky_ngo_async_director.sql` - Server-authoritative async Ky Ngo director and step catalog.
7. `supabase/migrations/202612160001_wuxia_ky_ngo_server_time_security.sql` - Server-clock enforcement and anti-replay guards for Ky Ngo RPCs.
8. `supabase/migrations/202612170001_wuxia_ky_ngo_audit_fixes.sql` - Ky Ngo audit fixes for reward reconciliation and step predicates.
9. `supabase/migrations/202612180001_wuxia_ky_ngo_cooldown_rng_v2.sql` - Cooldown backoff and server RNG v2 adjustments.
10. `supabase/migrations/202612190001_wuxia_testing_readiness_hardening.sql` - Playtest readiness constraints and payload bounds.
11. `supabase/migrations/202612200001_wuxia_phuong_an_2_organic_growth.sql` - Phuong An 2 smooth HP/MP curves and organic six-art / neiLi predicates.

## 2. Archived Client Adapters (`services/`)

- `SupabaseAuthService.ts`, `SupabaseSession.ts`, `SupabaseConfig.ts`, `SupabaseHttp.ts` - GoTrue REST auth & session refresh.
- `SupabaseCloudSaveService.ts` - RPC bridge for `checkpoint_character_save_v3` / `load_character_save_v3`.
- `SupabaseConsignmentService.ts` (& tests) - PostgREST + atomic RPC client for P2P Consignment Market & unified wallet.
- `SupabaseKyNgoService.ts` (& tests) - Online RPC client for server-authoritative Ky Ngo encounters.
- `WuxiaCloudPortV3.ts` (& tests) - Snapshot of the v3.1 cloud port contract (active local stub lives in `src/core/cloud/WuxiaCloudPortV3.ts`).

## 3. Firebase Cloud Functions Migration Map (Future P2P Market Milestone)

| Legacy Supabase Artifact | Target Firebase Architecture (Blaze / Cloud Functions v2) |
|---|---|
| `auth.users` + GoTrue REST | **Firebase Authentication** (`IdentityToolkit` Email/Password REST, live in `src/services/firebase/FirebaseAuthService.ts`) |
| `public.character_saves_v3` + `checkpoint_character_save_v3` | **Cloud Firestore** `character_saves/{uid}` with Security Rules monotonic `revision == resource.data.revision + 1` CAS (live in `firestore.rules`) |
| `public.player_wallets` + `mutate_player_wallet_v3` | **Cloud Firestore** `player_wallets/{uid}` mutated via **Callable Cloud Functions** `runTransaction()` (client `allow write: if false`) |
| `public.consignment_listings` + `create/purchase/cancel_consignment_listing_v3` | **Cloud Firestore** `consignment_listings/{listingId}` + `market_mails/{mailId}` inside atomic Firestore transactions in Cloud Functions v2 (`marketCreateListing`, `marketPurchaseListing`, `marketCancelListing`, `marketClaimMail`) |
| `ky_ngo_roll_or_fetch_v1` / `ky_ngo_resolve_attempt_v1` | **Callable Cloud Functions** reading `character_saves/{uid}` snapshot + server `crypto.randomInt` RNG, or Solo deterministic `LocalKyNgoDirectorStub` |
| `pull_outfit_gacha_v3` | **Callable Cloud Function** `pullOutfitGacha` with `crypto.randomBytes` CSPRNG + Firestore transaction on `player_gacha_state/{uid}` |
