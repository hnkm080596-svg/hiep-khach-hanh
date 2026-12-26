import { describe, expect, it } from 'vitest'
import { SAVE_RESTORE_PHASES, SAVE_SCHEMA_VERSION } from '@/core/foundation/saveContracts'
import { extractImportSpecifiers, readRepoFile, walkRepoFiles } from './helpers/scanFiles'

const V3_SUPABASE_TABLES = [
  'character_saves_v3',
  'save_mutation_receipts_v3',
  'player_wallets',
  'consignment_listings_v3',
  'market_mail_claims',
  'world_signposts',
  'ghost_snapshots',
  'homestead_snapshots',
  'outfit_gacha_pulls_v3',
] as const

const V3_SUPABASE_RPCS = [
  'checkpoint_character_save_v3',
  'mutate_player_wallet_v3',
  'create_consignment_listing_v3',
  'claim_market_mail_v3',
  'create_or_report_signpost_v3',
  'publish_ghost_snapshot_v3',
  'publish_homestead_snapshot_v3',
  'pull_outfit_gacha_v3',
] as const

describe('architecture: save v3 contract, kernel sync, and supabase RLS hardening', () => {
  it('locks clean Save schema version 3 and restore-before-offline phases', () => {
    expect(SAVE_SCHEMA_VERSION).toBe(3)
    expect(SAVE_RESTORE_PHASES).toEqual([
      'restore_slices',
      'reset_runtime',
      'settle_offline',
    ])
  })

  it('SessionCoordinator keeps GameKernel synchronized across save, restore, offline settle, and 60Hz/1Hz ticks', () => {
    const coordSrc = readRepoFile('src/core/orchestration/SessionCoordinator.ts')
    const helperSrc = readRepoFile('src/core/orchestration/SessionCoordinatorHelpers.ts')
    const combined = `${coordSrc}\n${helperSrc}`

    expect(coordSrc).toContain('this.kernel.restoreSlices(')
    expect(coordSrc).toContain('this.kernel.resetAllRuntime()')
    expect(coordSrc).toContain('this.kernel.settleAllOffline(')
    expect(coordSrc).toContain('this.kernel.step60Hz(')
    expect(coordSrc).toContain('this.kernel.step1Hz(')
    expect(combined).toContain('kernel.saveAllSlices()')
  })

  it.runIf(process.env.HKH_LEGACY_SQL === '1')('[legacy-sql] Supabase v3 migration enforces RLS, REVOKE from PUBLIC/anon/authenticated, SELECT policies, and hardened RPCs', () => {
    const sql = readRepoFile('legacy/supabase-online/supabase/migrations/202611280001_wuxia_save_v3_wallets_wwm.sql')
    for (const table of V3_SUPABASE_TABLES) {
      expect(sql).toContain(`REVOKE ALL ON TABLE public.${table} FROM PUBLIC, anon, authenticated;`)
      expect(sql).toContain(`ALTER TABLE public.${table} ENABLE ROW LEVEL SECURITY;`)
      expect(sql).toMatch(new RegExp(`CREATE POLICY\\s+\\w+\\s+ON\\s+public\\.${table}\\b`))
    }
    for (const rpc of V3_SUPABASE_RPCS) {
      expect(sql).toContain(`CREATE OR REPLACE FUNCTION public.${rpc}(`)
      expect(sql).toMatch(new RegExp(`REVOKE ALL ON FUNCTION public\\.${rpc}\\([^)]*\\) FROM PUBLIC, anon;`))
      expect(sql).toMatch(new RegExp(`GRANT EXECUTE ON FUNCTION public\\.${rpc}\\([^)]*\\) TO authenticated;`))
    }
  })

  it.runIf(process.env.HKH_LEGACY_SQL === '1')('[legacy-sql] Supabase security fix migration 202612010001 locks wallet RPC to service_role, caps save payload/version, adds atomic purchase & server gacha RNG', () => {
    const fixSql = readRepoFile('legacy/supabase-online/supabase/migrations/202612010001_wuxia_base_security_fixes.sql')
    expect(fixSql).toContain(
      'REVOKE ALL ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;',
    )
    expect(fixSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.mutate_player_wallet_v3(BIGINT, BIGINT, TEXT) TO service_role;',
    )
    expect(fixSql).toContain('octet_length(p_payload::text) > 524288')
    expect(fixSql).toContain("NOT (p_payload ? 'version') OR (p_payload->>'version') <> '3'")
    expect(fixSql).toContain('v_active_listings >= 17')
    expect(fixSql).toContain('CREATE OR REPLACE FUNCTION public.purchase_consignment_listing_v3(')
    expect(fixSql).toContain('FLOOR(v_listing.total_price_silver * 0.90)::BIGINT')
    expect(fixSql).toContain("'itemPayload', v_mail.item_payload")
    expect(fixSql).toContain('REVOKE ALL ON TABLE public.player_gacha_state_v3 FROM PUBLIC, anon, authenticated;')
    expect(fixSql).toContain('ALTER TABLE public.player_gacha_state_v3 ENABLE ROW LEVEL SECURITY;')
    expect(fixSql).toContain('DROP FUNCTION IF EXISTS public.pull_outfit_gacha_v3(TEXT, TEXT, INTEGER, TEXT);')
    expect(fixSql).toContain('CREATE OR REPLACE FUNCTION public.pull_outfit_gacha_v3(')
    expect(fixSql).toContain('gen_random_bytes(')
    expect(fixSql).toContain(
      'GRANT EXECUTE ON FUNCTION public.pull_outfit_gacha_v3(TEXT, INTEGER, TEXT) TO authenticated;',
    )
  })

  it('Pinia stores never import OfflineProgressSystem or GameClock offline helpers', () => {
    const storeFiles = walkRepoFiles('src/stores', ['.ts']).filter(
      (f) => !f.endsWith('.test.ts'),
    )
    const violations: string[] = []

    for (const file of storeFiles) {
      const specs = extractImportSpecifiers(readRepoFile(file))
      for (const spec of specs) {
        if (/OfflineProgressSystem|GameClock/.test(spec)) {
          violations.push(`${file} -> ${spec}`)
        }
      }
    }
    expect(violations).toEqual([])
  })

  it('firebase.json publishes assets/sprites/** with immutable cache and firestore.rules enforces CAS schemaVersion 3', () => {
    const firebaseCfg = JSON.parse(readRepoFile('firebase.json')) as {
      hosting?: {
        ignore?: string[]
        headers?: Array<{ source?: string; headers?: Array<{ key?: string; value?: string }> }>
      }
    }
    const ignoreList = firebaseCfg.hosting?.ignore ?? []
    expect(ignoreList).not.toContain('assets/sprites/**')
    expect(ignoreList).not.toContain('/assets/sprites/**')
    const spriteHeader = (firebaseCfg.hosting?.headers ?? []).find(
      (entry) => entry.source === '/assets/sprites/**',
    )
    expect(spriteHeader).toBeDefined()
    expect(
      spriteHeader?.headers?.some(
        (h) => h.key === 'Cache-Control' && h.value?.includes('immutable'),
      ),
    ).toBe(true)

    const firestoreRules = readRepoFile('firestore.rules')
    expect(firestoreRules).toContain('data.schemaVersion == 3')
    expect(firestoreRules).toContain('request.resource.data.revision == 1')
    expect(firestoreRules).toContain('isValidCasIncrement()')
    expect(firestoreRules).toContain('allow delete: if false;')
  })
})
