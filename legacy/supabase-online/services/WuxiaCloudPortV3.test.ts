// Unit tests for WuxiaCloudPortV3 (CAS save v3 idempotency, world_signposts <=3 & <=140 chars
// + spam report auto-hide, GhostSnapshotV31 strict Layer-0 schema, and HomesteadSnapshotV3).

import { describe, expect, it } from 'vitest'
import { createInitialLayer0BaseStats, createInitialWeaponMasteries } from '@/core/stats/CompactRealmCaps'
import { LocalWuxiaCloudStub } from './WuxiaCloudPortV3'

describe('WuxiaCloudPortV3 & Async WWM Contracts (v3.1.1, Ch. #16)', () => {
  it('enforces CAS revision check & idempotency_key deduplication on schema_version = 3', () => {
    const cloud = new LocalWuxiaCloudStub()
    const r1 = cloud.checkpointSaveCas({
      userId: 'u1',
      expectedRevision: 0,
      savedAtMs: 1_000,
      payload: {},
      idempotencyKey: 'idem_1',
    })
    expect(r1).toEqual({ ok: true, revision: 1, schemaVersion: 3, deduplicated: false })

    // Retry with same idempotency_key returns deduplicated success.
    const r1Dup = cloud.checkpointSaveCas({
      userId: 'u1',
      expectedRevision: 0,
      savedAtMs: 1_000,
      payload: {},
      idempotencyKey: 'idem_1',
    })
    expect(r1Dup).toEqual({ ok: true, revision: 1, schemaVersion: 3, deduplicated: true })

    // Stale expectedRevision rejected cleanly.
    const stale = cloud.checkpointSaveCas({
      userId: 'u1',
      expectedRevision: 0,
      savedAtMs: 2_000,
      payload: {},
      idempotencyKey: 'idem_2',
    })
    expect(stale.ok).toBe(false)
    expect(stale.reason).toBe('cas_revision_mismatch')

    // Legacy schema version in payload rejected cleanly.
    const badVer = cloud.checkpointSaveCas({
      userId: 'u1',
      expectedRevision: 1,
      savedAtMs: 3_000,
      payload: { version: 1 },
      idempotencyKey: 'idem_bad_ver',
    })
    expect(badVer.ok).toBe(false)
    expect(badVer.reason).toBe('invalid_schema_version')
  })

  it('enforces world_signposts cap (<=3), length (<=140), auto-hide at 5 reports, and Ghost/Homestead schemas', () => {
    const cloud = new LocalWuxiaCloudStub()
    expect(
      cloud.placeSignpost({
        signpostId: 'sp_long',
        authorId: 'u1',
        zoneId: 'starter_courtyard',
        posX: 0,
        posY: 0,
        body: 'x'.repeat(141),
        nowMs: 1_000,
      }).reason,
    ).toBe('invalid_signpost_length')

    for (let i = 1; i <= 3; i += 1) {
      expect(
        cloud.placeSignpost({
          signpostId: `sp_${i}`,
          authorId: 'u1',
          zoneId: 'starter_courtyard',
          posX: i,
          posY: i,
          body: `Tip ${i}: Use [Q] parry!`,
          nowMs: 1_000 + i,
        }).ok,
      ).toBe(true)
    }
    expect(
      cloud.placeSignpost({
        signpostId: 'sp_4',
        authorId: 'u1',
        zoneId: 'starter_courtyard',
        posX: 4,
        posY: 4,
        body: 'Fourth signpost blocked',
        nowMs: 2_000,
      }).reason,
    ).toBe('signpost_limit_reached')

    // 5 spam reports auto-hide signpost cleanly.
    for (let r = 0; r < 5; r += 1) cloud.reportSignpost('sp_1')
    expect(cloud.listZoneSignposts('starter_courtyard').map((s) => s.signpostId)).toEqual(['sp_2', 'sp_3'])

    // Strict GhostSnapshotV31 accepts Layer-0 only and rejects forged assembled fields!
    const validGhost = {
      snapshotId: 'g1',
      ownerUserId: 'u1',
      displayName: 'Lenh Ho Xung',
      realmId: 'grandmaster',
      martialSectId: 'vo_dang',
      layer0BaseStats: createInitialLayer0BaseStats(),
      layer0WeaponMasteries: createInitialWeaponMasteries(),
      bodyChapters: { bodyLevel: 24, toiCotLevel: 20, unlockedMeridianCount: 4 },
      xinfaDeck: { mainScrollId: 'vo_dang_thai_cuc_than_cong', subScrollIds: ['an_si_ngu_phu'] },
      scrollGraphsById: { vo_dang_thai_cuc_than_cong: ['tc_n1_attr'] },
      equippedBySlot: { weapon: { itemId: 'truong_kiem_tinh_luyen', enhanceLevel: 5, mineralId: 'van_thiet_sa', blueprintPassiveId: 'khinh_kiem_xuyen_hu' } },
      equippedSkillLoadout: { slot1: 'vo_dang_thai_cuc_kiem', slot2: null, slot3: null, slot4: null, slotQ: null },
      equippedPassiveIds: ['passive_steady_stance'],
      selectedTalentIds: [],
      mingJi: { mainMingJiId: 'kiem', subMingJiIds: ['tam'] },
      sixArtsCombatScores: { y_thuat: 50, doc_thuat: 0, cam_nghe: 40, ky_nghe: 80 },
      cosmetics: { spritePackId: 'hero_default', equippedOutfitId: null },
      publishedAtMs: 5_000,
    }
    expect(cloud.publishGhostSnapshot(validGhost).ok).toBe(true)
    expect(cloud.publishGhostSnapshot({ ...validGhost, forgedMaxHp: 999_999 }).ok).toBe(false)

    expect(
      cloud.publishHomesteadSnapshot({
        ownerUserId: 'u1',
        displayName: 'Lenh Ho Xung',
        homesteadLevel: 6,
        unlockedHermitScrollCount: 2,
        updatedAtMs: 6_000,
      }).ok,
    ).toBe(true)
  })
})
