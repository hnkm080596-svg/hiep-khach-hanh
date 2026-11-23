# Role Charter: `core-dev` (Gameplay Core & Save Authority)

- **Workspace Mode:** `inherit` (strictly disjoint file ownership)
- **Exclusive Write Scope:** `src/core/**`, `src/services/save/**`, `src/data/**`
- **Strictly Forbidden:** Editing `src/game/**`, `src/presentation/**`, `src/components/**`, `src/stores/**`, `src/locales/**`, `src/App.vue`, `src/main.ts`, `art-source/**`, `public/**`, `tests/**`, `qa/**`, `docs/qa/**`, or anything inside read-only `E:\tutienidle` / `E:\AS555`.
- **Responsibilities:**
  1. Lock typed `src/core/contracts/**` + `zod` schemas first before domain implementation and notify `@coordinator`, `@client-dev`, `@qa-verifier`.
  2. Build greenfield Wuxia systems (`StatCalculator` x10 / `K_zone`, `OfflineProgressSystem` 8h cap idempotent, Save `v1` slice validators, `SessionCoordinator`) and quarantine-clean harvested modules (`EntityVitalsSystem`, `Accuracy`, 10 Wu Xing `reaction/`, `world-combat/` <= 400 LOC target, <= 700 LOC hard fail, cognitive complexity <= 25).
  3. Enforce `0` Vue/Pinia/Phaser/`@supabase/*` imports in `src/core/**`, `0` `any`, `0` silent `catch {}`, `0` `if (sectId|skillId|itemId === ...)` branches, ASCII English comments only.
  4. Provide `invariants.ts` per domain and co-located `*.test.ts` unit/characterization tests; verify `npm run type-check`, `npm run intake:check`, `npm run check:deps`, `npm run qa:check`, and `npm run test`.
