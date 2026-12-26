import { describe, expect, it } from 'vitest'
import { SessionCoordinator } from './SessionCoordinator'
import { TimeAuthority } from '../idle/TimeAuthority'
import { createDefaultMartialSectRegistry } from '../sect/defaultSectRegistry'
import { currentSectQuestStep } from './SessionSectQuestWorld'
import { advanceWuxiaQuestProgress } from '../quest/WuxiaQuestSystem'
import { enrollReturningSectMemberForTest } from './sectEnrollmentTestFixture'
import { getWorldZoneOrM3Catalog } from '../../data/world/giaHungTownCatalog'
import type { WorldEnemyActor } from '../world-combat/WorldCombatEnemyAi'

const NOW = 1_800_000_000_000
function newSession() {
  const session = new SessionCoordinator({ timeAuthority: new TimeAuthority({ wallNow: () => NOW, monotonicNow: () => 0 }), storage: { loadRaw: () => null, saveRaw: () => {} } })
  session.bootOrRestore(NOW)
  return session
}
function warp(session: SessionCoordinator, zoneId: string, position: { x: number; y: number }, mutate?: (s: ReturnType<SessionCoordinator['getDetachedSlices']>) => void) {
  const s = session.getDetachedSlices()
  s.world.currentZoneId = zoneId
  s.world.position = position
  if (!s.world.unlockedZoneIds.includes(zoneId)) s.world.unlockedZoneIds.push(zoneId)
  mutate?.(s)
  expect(session.restoreAndSettle({ version: 3, savedAtMs: NOW, slices: s }, NOW).restored).toBe(true)
}
function currentStep(session: SessionCoordinator, id: string) {
  const snap = session.getM5Snapshot()
  const entry = snap.sectQuests?.find(q => q.def.questId === id)
  const active = snap.wuxiaContent.activeQuests.find(q => q.questId === id)
  return entry && currentSectQuestStep(entry.def, active)
}
function interact(session: SessionCoordinator, questId: string, choiceId?: string) {
  const step = currentStep(session, questId)
  expect(step).toBeDefined()
  return session.performM5Action({ kind: 'quest_interact', questId, stepId: step!.stepId, choiceId })
}
function npcPos(zoneId: string, npcId: string) {
  return getWorldZoneOrM3Catalog(zoneId)!.npcPlacements!.find(n => n.npcId === npcId)!.position
}
describe('Carbon production quest journal and trusted world progression', () => {
  it('rejects remote entry and raw delta, tracks the real spawn callback, and awards once at the correct NPC', () => {
    const s = newSession()
    const id = 'SQ-TL-01'
    expect(s.getM5Snapshot().sectQuests?.map(q => q.def.questId)).toEqual(expect.arrayContaining(['SQ-TL-01', 'SQ-VD-01']))
    expect(s.performM5Action({ kind: 'quest_accept', questId: id }).reason).toBe('quest_target_out_of_range')
    const hub = 'sect_tung_son_thieu_lam'
    warp(s, hub, npcPos(hub, 'npc_thieu_lam_huyen_tu'))
    expect(s.enrollSect('thieu_lam').reason).toBe('entry_quest_required')
    warp(s, 'foot_thieu_lam', npcPos('foot_thieu_lam', 'npc_tram_dich'))
    expect(s.performM5Action({ kind: 'quest_accept', questId: id }).ok).toBe(true)
    expect(interact(s, id).ok).toBe(true)
    expect(s.performM5Action({ kind: 'quest_advance', questId: id, delta: 2 }).reason).toBe('quest_world_action_required')
    expect(s.performM5Action({ kind: 'quest_select_branch', questId: id, branchId: 'choice_persuade' }).ok).toBe(true)
    warp(s, hub, { x: 500, y: 360 })
    // Invoke the same registered callback reached after the real hit resolver has settled a death.
    // Wrong actor type and duplicate callback cannot progress the active target.
    const callback = s.combatRuntime.activityBridge.getCallbacks()!.onWorldEnemyDefeated!
    const defeated = (spawnId: string) => ({ spawnSpec: { spawnId, templateId: 'dao_khach_giang_ho' }, id: spawnId, combatEntity: { alive: false } } as unknown as WorldEnemyActor)
    const wrong = defeated('spawn_thieu_lam_outer_cung_thu')
    callback({ target: wrong, killerId: 'player', nowMs: NOW })
    expect(s.getM5Snapshot().wuxiaContent.activeQuests.find(q => q.questId === id)?.progressCount).toBe(0)
    const first = defeated('spawn_thieu_lam_outer_dao_khach')
    callback({ target: first, killerId: 'player', nowMs: NOW })
    callback({ target: first, killerId: 'player', nowMs: NOW })
    expect(s.getM5Snapshot().wuxiaContent.activeQuests.find(q => q.questId === id)?.progressCount).toBe(1)
    callback({ target: defeated('spawn_thieu_lam_outer_dao_khach'), killerId: 'player', nowMs: NOW })
    expect(currentStep(s, id)?.objectiveKind).toBe('interact_shrine')
    expect(interact(s, id).reason).toBe('quest_target_out_of_range')
    warp(s, hub, { x: 2600, y: 1200 })
    expect(interact(s, id).ok).toBe(true)
    expect(s.performM5Action({ kind: 'quest_claim', questId: id }).reason).toBe('quest_target_out_of_range')
    warp(s, hub, npcPos(hub, 'npc_thieu_lam_huyen_tich'))
    const silver = s.getDetachedSlices().equipment!.silver
    expect(s.performM5Action({ kind: 'quest_claim', questId: id, branchId: 'choice_subdue' }).ok).toBe(true)
    expect(s.getDetachedSlices().equipment!.silver).toBe(silver + 60)
    expect(s.getM5Snapshot().wuxiaContent.questReceipts[id]?.branchChoiceId).toBe('choice_persuade')
    expect(s.performM5Action({ kind: 'quest_claim', questId: id }).ok).toBe(false)
    expect(s.getDetachedSlices().equipment!.silver).toBe(silver + 60)
    expect(s.getM5Snapshot().sectQuests?.some(q => q.def.questId === 'SQ-TL-02')).toBe(true)
  })

  it('starts the real entry spar at the appropriate NPC and grants enrollment only after victory and oath', () => {
    const s = newSession()
    const hub = 'sect_tung_son_thieu_lam', id = 'SQ-TL-02'
    const elder = npcPos(hub, 'npc_thieu_lam_huyen_tich')
    warp(s, hub, elder, state => { state.wuxiaContent!.questReceipts['SQ-TL-01'] = { claimedAtMs: NOW, branchChoiceId: 'choice_persuade' } })
    expect(s.performM5Action({ kind: 'quest_accept', questId: id }).ok).toBe(true)
    expect(interact(s, id, 'choice_vow_hegemony').details?.retryNodeId).toBe('tl02_retry_vow')
    expect(currentStep(s, id)?.objectiveKind).toBe('talk_npc')
    expect(interact(s, id, 'choice_vow_protect_life').ok).toBe(true)
    expect(interact(s, id).details?.trialStarted).toBe(true)
    expect(s.combatRuntime.hasDynamicActorsWithTag('npc_spar')).toBe(true)
    const callback = s.combatRuntime.activityBridge.getCallbacks()!.onNonLethalSparFloorReached!
    const actor = { id: 'spar_thieu_lam_huyen_tich' } as WorldEnemyActor
    callback({ winner: 'npc', sparActor: actor, nowMs: NOW })
    expect(currentStep(s, id)?.objectiveKind).toBe('spar_npc')
    expect(interact(s, id).details?.trialStarted).toBe(true)
    callback({ winner: 'player', sparActor: actor, nowMs: NOW })
    expect(currentStep(s, id)?.objectiveKind).toBe('talk_npc')
    const abbot = npcPos(hub, 'npc_thieu_lam_huyen_tu')
    warp(s, hub, abbot)
    expect(interact(s, id, 'choice_join_xuat_gia').ok).toBe(true)
    expect(s.getDetachedSlices().sect?.activeSectId).toBeNull()
    expect(s.performM5Action({ kind: 'quest_claim', questId: id }).ok).toBe(true)
    expect(s.getDetachedSlices().sect?.activeSectId).toBe('thieu_lam')
    expect(s.getDetachedSlices().xinfaV3?.ownedScrollIds).toContain('thieu_lam_thien_tong_van_thu')
    expect(s.getDetachedSlices().sect?.contribution).toBe(50)
    expect(s.performSectAction({ kind: 'duty', dutyId: 'grant_rank_clearance', params: { clearanceIndex: 3 } }).reason).toBe('quest_world_action_required')
    expect(s.getDetachedSlices().sect?.sectStateById.thieu_lam?.rankTrialClearedIndex).toBe(0)
  })

  it.each([
    ['thieu_lam', 'sect_tung_son_thieu_lam', 'tl_tang_luc_dat_ma', 'xuat_gia'],
    ['vo_dang', 'sect_vo_dang', 'wd_chan_vo_ho_phap', undefined],
  ] as const)('restores old %s rank 2 without granting rewards or treating explicit zero as missing', (sectId, hub, rank, branch) => {
    const s = newSession()
    const pos = getWorldZoneOrM3Catalog(hub)!.safeSpawn
    warp(s, hub, pos)
    expect(enrollReturningSectMemberForTest(s, sectId, branch).ok).toBe(true)
    const before = s.getDetachedSlices()
    const silver = before.equipment!.silver
    const insight = before.player.insightCurrent
    warp(s, hub, pos, state => {
      state.sect!.rankId = rank
      delete state.sect!.sectStateById[sectId]!.rankTrialClearedIndex
    })
    for (let i = 0; i < 2; i++) {
      expect(s.getDetachedSlices().sect?.rankId).toBe(rank)
      expect(s.getDetachedSlices().sect?.sectStateById[sectId]?.rankTrialClearedIndex).toBe(2)
      expect(s.getDetachedSlices().equipment!.silver).toBe(silver)
      expect(s.getDetachedSlices().player.insightCurrent).toBe(insight)
      warp(s, hub, pos)
    }
    warp(s, hub, pos, state => { state.sect!.sectStateById[sectId]!.rankTrialClearedIndex = 0 })
    expect(s.getDetachedSlices().sect?.sectStateById[sectId]?.rankTrialClearedIndex).toBe(0)
  })

  it('previews the next Võ Đang promotion and T5 gate without lowering requirements or leaking other sect quests', () => {
    const s = newSession()
    const hub = 'sect_vo_dang', quest = 'SQ-VD-04', pos = npcPos(hub, 'npc_vo_dang_du_lien_chau')
    const entry = (id: string) => s.getM5Snapshot().sectQuests?.find(q => q.def.questId === id)
    expect(entry(quest)).toBeUndefined()
    warp(s, hub, pos)
    expect(enrollReturningSectMemberForTest(s, 'vo_dang').ok).toBe(true)
    warp(s, hub, pos, state => {
      state.player.realmId = 'innate'
      state.sect!.rankId = 'wd_tu_tieu_dao_si'
      state.sect!.contribution = 900
      state.sect!.sectStateById.vo_dang!.rankTrialClearedIndex = 1
      state.sect!.sectStateById.vo_dang!.hiepNghiaTam = 100
    })
    expect(entry(quest)).toMatchObject({ action: 'locked', lockReason: 'realm_requirement_unmet', nearby: false, def: { requiredRealmId: 'grandmaster' } })
    expect(entry('SQ-VD-05')).toBeUndefined()
    expect(entry('SQ-VD-19A')).toBeUndefined()
    expect(entry('SQ-TL-04')).toBeUndefined()
    expect(s.performM5Action({ kind: 'quest_accept', questId: quest }).reason).toBe('realm_requirement_unmet')
    warp(s, hub, pos, state => {
      state.player.realmId = 'grandmaster'
      state.sect!.contribution = 899
    })
    expect(entry(quest)).toMatchObject({ action: 'locked', lockReason: 'insufficient_sect_contribution' })
    warp(s, hub, pos, state => { state.sect!.contribution = 900 })
    expect(entry(quest)).toMatchObject({ action: 'accept', nearby: true })
    expect(s.performM5Action({ kind: 'quest_accept', questId: quest }).ok).toBe(true)
    expect(entry(quest)?.action).toBe('interact')

    const secret = 'SQ-VD-19A', elder = npcPos(hub, 'npc_vo_dang_truong_tam_phong')
    warp(s, hub, elder, state => {
      state.wuxiaContent!.activeQuests = state.wuxiaContent!.activeQuests.filter(q => q.questId !== quest)
      state.wuxiaContent!.questReceipts[quest] = { claimedAtMs: NOW }
      state.wuxiaContent!.questReceipts['SQ-VD-08'] = { claimedAtMs: NOW }
      state.sect!.rankId = 'wd_chan_vo_ho_phap'
      state.sect!.sectStateById.vo_dang!.rankTrialClearedIndex = 2
      state.sect!.contribution = 2000
      state.duongThanh!.npcAffinityById.npc_vo_dang_truong_tam_phong = 60
    })
    expect(entry(quest)).toBeUndefined()
    expect(entry(secret)).toMatchObject({ action: 'locked', lockReason: 'realm_requirement_unmet', def: { requiredRealmId: 'great_grandmaster' } })
    expect(entry('SQ-VD-19B')).toBeUndefined()
    warp(s, hub, elder, state => { state.player.realmId = 'great_grandmaster' })
    expect(entry(secret)).toMatchObject({ action: 'locked', lockReason: 'insufficient_sect_rank' })
    warp(s, hub, elder, state => {
      state.sect!.rankId = 'wd_chan_truyen_chap_su'
      state.sect!.sectStateById.vo_dang!.rankTrialClearedIndex = 3
    })
    expect(entry(secret)).toMatchObject({ action: 'accept', nearby: true })
    expect(s.performM5Action({ kind: 'quest_accept', questId: secret }).ok).toBe(true)
  })

  it('requires and consumes four real materials exactly once and preserves receipts across save restore', () => {
    const s = newSession()
    const hub = 'sect_vo_dang', id = 'SQ-VD-09', pos = npcPos(hub, 'npc_vo_dang_truong_tung_khe')
    warp(s, hub, pos)
    expect(enrollReturningSectMemberForTest(s, 'vo_dang').ok).toBe(true)
    warp(s, hub, pos, state => { state.equipment!.materials.cam_thao = 3 })
    expect(s.performM5Action({ kind: 'quest_accept', questId: id }).ok).toBe(true)
    expect(interact(s, id).reason).toBe('insufficient_quest_materials')
    expect(s.getDetachedSlices().equipment!.materials.cam_thao).toBe(3)
    const raw = s.getDetachedSlices()
    expect(advanceWuxiaQuestProgress({ wuxiaSlice: raw.wuxiaContent!, questId: id, delta: 4, sectRegistry: createDefaultMartialSectRegistry() }).reason).toBe('quest_context_required')
    warp(s, hub, pos, state => { state.equipment!.materials.cam_thao = 4 })
    expect(interact(s, id).ok).toBe(true)
    expect(s.getDetachedSlices().equipment!.materials.cam_thao).toBe(0)
    expect(s.performM5Action({ kind: 'quest_claim', questId: id }).ok).toBe(true)
    warp(s, hub, pos)
    expect(s.getM5Snapshot().wuxiaContent.recurringSchedule.claimedDailyIds).toContain(id)
    expect(s.performM5Action({ kind: 'quest_claim', questId: id }).ok).toBe(false)
    expect(s.getDetachedSlices().equipment!.materials.cam_thao).toBe(0)
  })
})
