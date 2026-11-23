// Pillar 3 2.5D 3-Phase Breakthrough Arena Runtime (1000x800 dais, r=380px).
// Enforces a non-null BreakthroughPlayerSkillPort (4 real skills), equipmentSuppressed mode,
// 9 waves across Mind Demon -> Inner Fire -> Grandmaster Phantom, and zero-penalty retreat.

import {
  BREAKTHROUGH_ARENA_DIMENSIONS,
  MIND_DEMON_SEAL_CHOICES,
  type BreakthroughArenaCommand,
  type BreakthroughArenaSnapshot,
  type BreakthroughOutcome,
  type BreakthroughPhaseId,
  type BreakthroughPlayerSkillPort,
  type MindDemonSealChoice,
} from '../contracts/breakthrough'
import {
  SKILL_SLOT_IDS,
  type CombatSkillDef,
  type SkillSlotId,
} from '../contracts/combat'
import type { RealmId } from '../foundation/realm'
import type { WorldPoint } from '../foundation/spatial25d'
import {
  buildBreakthroughSkillHudSlots,
  clampPointToDais,
  DAIS_CENTER as DAIS,
  daisGroundDistance,
  MAX_ARENA_PLAYER_DIST_PX as MAX_PLAYER_DIST_PX,
  phaseForBreakthroughWave as phaseForWave,
  QI_NODE_INTERACT_RADIUS_PX,
  TOTAL_BREAKTHROUGH_WAVES as TOTAL_WAVES,
} from './BreakthroughArenaHelpers'

export interface BreakthroughArenaConfig {
  readonly targetRealmId: RealmId
  readonly playerMaxHp: number
  readonly playerMaxMp: number
  readonly playerAttackPower: number
  readonly playerMoveSpeedPxPerSec: number
  readonly skillPort: BreakthroughPlayerSkillPort
  readonly equipmentSuppressed: boolean
  readonly initialWaveIndex?: number
}

export class BreakthroughArenaRuntime {
  private readonly targetRealmId: RealmId
  private readonly playerMaxHp: number
  private readonly playerMaxMp: number
  private readonly playerAttackPower: number
  private readonly playerMoveSpeedPxPerSec: number
  private readonly skillPort: BreakthroughPlayerSkillPort
  private readonly equipmentSuppressed: boolean

  private waveIndex: number
  private phase: BreakthroughPhaseId
  private timerSeconds = 0
  private playerPosition: WorldPoint = { x: DAIS.x, y: DAIS.y + 135 }
  private playerHp: number
  private playerMp: number
  private playerWard = 0

  private bossPosition: WorldPoint = { x: DAIS.x, y: DAIS.y - 95 }
  private bossHp = 100
  private bossMaxHp = 100
  private mindDemonShieldUp = false
  private expectedMindDemonSeal: MindDemonSealChoice | null = null

  private innerFireRingRadiusPx: number = BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx
  private qiNodes: WorldPoint[] = []

  private parryWindowRemainingSec = 0
  private parryTelegraphTimerSec = 3.2
  private bossAttackCooldownSec = 1.6
  private invulnerableRemainingSec = 0

  private readonly slotCooldowns: Record<SkillSlotId, number> = {
    auto: 0,
    special: 0,
    agile: 0,
    ultimate: 0,
  }

  private outcome: BreakthroughOutcome = {
    status: 'ongoing',
    equipmentSuppressedCleared: false,
    unlockedTalentRollPending: false,
    zeroPenalty: true,
  }

  constructor(config: BreakthroughArenaConfig) {
    if (!config.skillPort) {
      throw new Error('BreakthroughArenaRuntime requires a non-null BreakthroughPlayerSkillPort')
    }
    this.targetRealmId = config.targetRealmId
    this.playerMaxHp = Math.max(100, config.playerMaxHp)
    this.playerMaxMp = Math.max(50, config.playerMaxMp)
    this.playerAttackPower = Math.max(10, config.playerAttackPower)
    this.playerMoveSpeedPxPerSec = Math.max(80, config.playerMoveSpeedPxPerSec)
    this.skillPort = config.skillPort
    this.equipmentSuppressed = config.equipmentSuppressed

    this.playerHp = this.playerMaxHp
    this.playerMp = this.playerMaxMp
    this.waveIndex = Math.max(1, Math.min(TOTAL_WAVES, config.initialWaveIndex ?? 1))
    this.phase = phaseForWave(this.waveIndex)
    this.setupWave(this.waveIndex)
  }

  private setupWave(wave: number): void {
    this.waveIndex = wave
    this.phase = phaseForWave(wave)
    const suppressionScale = this.equipmentSuppressed ? 1.15 : 1.0
    const baseHp = Math.round(this.playerAttackPower * (6 + wave * 2.2) * suppressionScale)
    this.bossMaxHp = Math.max(120, baseHp)
    this.bossHp = this.bossMaxHp
    this.bossPosition = { x: DAIS.x, y: DAIS.y - 95 }
    this.bossAttackCooldownSec = 1.4

    if (this.phase === 'mind_demon') {
      this.mindDemonShieldUp = true
      this.expectedMindDemonSeal = MIND_DEMON_SEAL_CHOICES[(wave - 1) % 3] ?? 'M1'
      this.qiNodes = []
      this.innerFireRingRadiusPx = BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx
      this.parryWindowRemainingSec = 0
      return
    }

    this.mindDemonShieldUp = false
    this.expectedMindDemonSeal = null

    if (this.phase === 'inner_fire') {
      this.innerFireRingRadiusPx = 350
      this.qiNodes = [
        { x: DAIS.x - 120, y: DAIS.y + 30 },
        { x: DAIS.x + 120, y: DAIS.y + 30 },
      ]
      this.parryWindowRemainingSec = 0
      return
    }

    this.innerFireRingRadiusPx = BREAKTHROUGH_ARENA_DIMENSIONS.daisRadiusPx
    this.qiNodes = []
    this.parryTelegraphTimerSec = 2.5
    this.parryWindowRemainingSec = 0
  }

  dispatchCommand(command: BreakthroughArenaCommand, dtSeconds = 0.016): void {
    if (this.outcome.status !== 'ongoing') return

    if (command.kind === 'retreat') {
      this.outcome = {
        status: 'retreated',
        equipmentSuppressedCleared: false,
        unlockedTalentRollPending: false,
        zeroPenalty: true,
      }
      return
    }

    if (command.kind === 'move_direction') {
      const len = Math.hypot(command.dx, command.dy)
      if (len > 0.0001) {
        const step = this.playerMoveSpeedPxPerSec * Math.max(0.016, dtSeconds)
        this.playerPosition = clampPointToDais(
          {
            x: this.playerPosition.x + (command.dx / len) * step,
            y: this.playerPosition.y + (command.dy / len) * step,
          },
          MAX_PLAYER_DIST_PX,
        )
      }
      return
    }

    if (command.kind === 'channel_seal') {
      this.handleChannelSeal(command.seal)
      return
    }

    if (command.kind === 'focus_ward_or_parry') {
      this.handleFocusWardOrParry()
      return
    }

    if (command.kind === 'cast_skill') {
      this.handleCastSkill(command.slotId)
    }
  }

  private handleChannelSeal(seal: MindDemonSealChoice): void {
    if (this.phase !== 'mind_demon' || !this.expectedMindDemonSeal) return
    if (seal === this.expectedMindDemonSeal) {
      this.mindDemonShieldUp = false
      this.damageBoss(Math.round(this.bossMaxHp * 0.35))
      if (this.bossHp > 0 && this.outcome.status === 'ongoing') {
        const nextIdx = (MIND_DEMON_SEAL_CHOICES.indexOf(seal) + 1) % 3
        this.expectedMindDemonSeal = MIND_DEMON_SEAL_CHOICES[nextIdx] ?? 'M1'
      }
      return
    }
    // Wrong seal drains minor MP without permanent loss.
    this.playerMp = Math.max(0, this.playerMp - 8)
  }

  private handleFocusWardOrParry(): void {
    if (this.phase === 'inner_fire') {
      const nearNode = this.qiNodes.some(
        (node) =>
          Math.hypot(this.playerPosition.x - node.x, this.playerPosition.y - node.y) <=
          QI_NODE_INTERACT_RADIUS_PX,
      )
      if (nearNode) {
        const wardGain = Math.round(this.playerMaxHp * 0.28)
        this.playerWard = Math.min(Math.round(this.playerMaxHp * 0.6), this.playerWard + wardGain)
        this.playerMp = Math.min(this.playerMaxMp, this.playerMp + Math.round(this.playerMaxMp * 0.2))
      }
      return
    }

    if (this.phase === 'grandmaster_phantom' && this.parryWindowRemainingSec > 0) {
      this.parryWindowRemainingSec = 0
      this.parryTelegraphTimerSec = 3.8
      this.invulnerableRemainingSec = 1.0
      // Successful parry deals crisp poise + HP counter damage.
      this.damageBoss(Math.max(50, Math.round(this.playerAttackPower * 3.2)))
    }
  }

  private handleCastSkill(slotId: SkillSlotId): void {
    const equipped = this.skillPort.getEquippedSkills()
    const skill: CombatSkillDef = equipped[slotId]
    if (this.slotCooldowns[slotId] > 0 || this.playerMp < skill.mpCost) return

    const dist = Math.hypot(
      this.bossPosition.x - this.playerPosition.x,
      this.bossPosition.y - this.playerPosition.y,
    )
    if (dist > Math.max(140, skill.engageRangePx + 45)) return

    this.playerMp = Math.max(0, this.playerMp - skill.mpCost)
    this.slotCooldowns[slotId] = Math.max(0.4, skill.cooldownSec)
    const mult = Math.max(0.2, this.skillPort.computeSkillDamageMultiplier(skill))
    const shieldFactor = this.mindDemonShieldUp ? 0.35 : 1.0
    this.damageBoss(Math.round(this.playerAttackPower * mult * shieldFactor))
  }

  private damageBoss(rawDamage: number): void {
    if (rawDamage <= 0 || this.outcome.status !== 'ongoing') return
    this.bossHp = Math.max(0, this.bossHp - rawDamage)
    if (this.bossHp > 0) return

    if (this.waveIndex < TOTAL_WAVES) {
      this.setupWave(this.waveIndex + 1)
      return
    }

    this.phase = 'settled'
    this.outcome = {
      status: 'victory',
      nextRealmId: this.targetRealmId,
      equipmentSuppressedCleared: this.equipmentSuppressed,
      unlockedTalentRollPending: true,
      zeroPenalty: true,
    }
  }

  private applyPlayerDamage(amount: number): void {
    if (amount <= 0 || this.invulnerableRemainingSec > 0 || this.outcome.status !== 'ongoing') return
    let remaining = amount
    if (this.playerWard > 0) {
      const absorbed = Math.min(this.playerWard, remaining)
      this.playerWard -= absorbed
      remaining -= absorbed
    }
    this.playerHp = Math.max(0, this.playerHp - remaining)
    if (this.playerHp <= 0) {
      // Zero permadeath or penalty: collapse safely returns the martial artist outside.
      this.outcome = {
        status: 'retreated',
        equipmentSuppressedCleared: false,
        unlockedTalentRollPending: false,
        zeroPenalty: true,
      }
    }
  }

  step(dtSeconds: number): BreakthroughArenaSnapshot {
    const dt = Number.isFinite(dtSeconds) && dtSeconds > 0 ? Math.min(0.25, dtSeconds) : 0
    if (this.outcome.status !== 'ongoing' || dt <= 0) {
      return this.getSnapshot()
    }

    this.timerSeconds += dt
    this.invulnerableRemainingSec = Math.max(0, this.invulnerableRemainingSec - dt)
    this.playerMp = Math.min(this.playerMaxMp, this.playerMp + 12 * dt)

    for (const slotId of SKILL_SLOT_IDS) {
      if (this.slotCooldowns[slotId] > 0) {
        this.slotCooldowns[slotId] = Math.max(0, this.slotCooldowns[slotId] - dt)
      }
    }

    this.stepBossAndHazard(dt)
    return this.getSnapshot()
  }

  private stepBossAndHazard(dt: number): void {
    const dx = this.playerPosition.x - this.bossPosition.x
    const dy = this.playerPosition.y - this.bossPosition.y
    const dist = Math.hypot(dx, dy)
    if (dist > 85) {
      const bossSpeed = this.phase === 'grandmaster_phantom' ? 115 : 85
      this.bossPosition = clampPointToDais(
        {
          x: this.bossPosition.x + (dx / dist) * bossSpeed * dt,
          y: this.bossPosition.y + (dy / dist) * bossSpeed * dt,
        },
        MAX_PLAYER_DIST_PX,
      )
    }

    if (this.phase === 'inner_fire') {
      this.innerFireRingRadiusPx = Math.max(150, this.innerFireRingRadiusPx - 14 * dt)
      const playerDistFromCenter = daisGroundDistance(this.playerPosition, DAIS)
      if (playerDistFromCenter > this.innerFireRingRadiusPx) {
        this.applyPlayerDamage(Math.round(this.playerMaxHp * 0.1 * dt))
      }
    } else if (this.phase === 'grandmaster_phantom') {
      if (this.parryWindowRemainingSec > 0) {
        this.parryWindowRemainingSec = Math.max(0, this.parryWindowRemainingSec - dt)
        if (this.parryWindowRemainingSec === 0) {
          this.applyPlayerDamage(Math.round(this.playerMaxHp * 0.22))
          this.parryTelegraphTimerSec = 3.5
        }
      } else {
        this.parryTelegraphTimerSec -= dt
        if (this.parryTelegraphTimerSec <= 0) {
          this.parryWindowRemainingSec = 1.2
        }
      }
    }

    this.bossAttackCooldownSec -= dt
    if (this.bossAttackCooldownSec <= 0 && dist <= 130) {
      this.bossAttackCooldownSec = 1.8
      this.applyPlayerDamage(Math.round(this.playerMaxHp * 0.08))
    }
  }

  getSnapshot(): BreakthroughArenaSnapshot {
    const skillSlots = buildBreakthroughSkillHudSlots(
      this.skillPort.getEquippedSkills(),
      this.slotCooldowns,
      this.playerMp,
    )

    return {
      targetRealmId: this.targetRealmId,
      phase: this.phase,
      waveIndex: this.waveIndex,
      totalWaves: TOTAL_WAVES,
      equipmentSuppressed: this.equipmentSuppressed,
      timerSeconds: Math.round(this.timerSeconds * 100) / 100,
      playerPosition: { ...this.playerPosition },
      playerHp: Math.round(this.playerHp),
      playerMaxHp: this.playerMaxHp,
      playerMp: Math.round(this.playerMp),
      playerMaxMp: this.playerMaxMp,
      playerWard: Math.round(this.playerWard),
      bossPosition: { ...this.bossPosition },
      bossHp: Math.round(this.bossHp),
      bossMaxHp: this.bossMaxHp,
      expectedMindDemonSeal: this.expectedMindDemonSeal,
      innerFireRingRadiusPx: Math.round(this.innerFireRingRadiusPx * 10) / 10,
      qiNodes: this.qiNodes.map((n) => ({ ...n })),
      parryWindowRemainingSec: Math.round(this.parryWindowRemainingSec * 100) / 100,
      skillSlots,
      outcome: { ...this.outcome },
    }
  }
}
