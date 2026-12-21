import { describe, expect, it } from 'vitest'
import type { ClockSource } from './clock'
import {
  ELEMENTS,
  getWuxingRelation,
  WUXING_GENERATING,
  WUXING_OVERCOMING,
  type WuxingRelation,
} from './element'
import { EventBus } from './eventBus'
import {
  asBuffInstanceId,
  asCombatEntityId,
  type BuffInstanceId,
  type CombatEntityId,
} from './ids'
import {
  getRealmTierIndex,
  isRealmId,
  LIVE_REALM_IDS,
  REALM_IDS,
} from './realm'
import {
  SAVE_RESTORE_PHASES,
  SAVE_SCHEMA_VERSION,
  type SaveRestorePhase,
  type SaveSliceRegistry,
  type SaveSliceValidator,
} from './saveContracts'
import { WORLD_25D_GROUND_Y_RATIO } from './spatial25d'

describe('core foundation primitives', () => {
  it('models Wu Xing generating and overcoming cycles accurately', () => {
    expect(ELEMENTS).toEqual(['metal', 'wood', 'water', 'fire', 'earth'])
    expect(WUXING_GENERATING.wood).toBe('fire')
    expect(WUXING_OVERCOMING.fire).toBe('metal')

    const expectedSinh: readonly [typeof ELEMENTS[number], typeof ELEMENTS[number]][] = [
      ['wood', 'fire'],
      ['fire', 'earth'],
      ['earth', 'metal'],
      ['metal', 'water'],
      ['water', 'wood'],
    ]
    for (const [src, dst] of expectedSinh) {
      const rel: WuxingRelation = getWuxingRelation(src, dst)
      expect(rel).toBe('sinh')
    }

    const expectedKhac: readonly [typeof ELEMENTS[number], typeof ELEMENTS[number]][] = [
      ['wood', 'earth'],
      ['earth', 'water'],
      ['water', 'fire'],
      ['fire', 'metal'],
      ['metal', 'wood'],
    ]
    for (const [src, dst] of expectedKhac) {
      expect(getWuxingRelation(src, dst)).toBe('khac')
    }

    expect(getWuxingRelation('metal', 'metal')).toBe('neutral')
    expect(getWuxingRelation('fire', 'wood')).toBe('neutral')
  })

  it('validates canonical English realm IDs and 0-based tier indices', () => {
    expect(REALM_IDS).toEqual([
      'postnatal',
      'innate',
      'grandmaster',
      'great_grandmaster',
      'martial_sovereign',
      'martial_monarch',
    ])
    expect(LIVE_REALM_IDS).toEqual([
      'postnatal',
      'innate',
      'grandmaster',
      'great_grandmaster',
    ])
    expect(isRealmId('postnatal')).toBe(true)
    expect(isRealmId('martial_monarch')).toBe(true)
    expect(isRealmId('unknown_realm')).toBe(false)
    expect(getRealmTierIndex('postnatal')).toBe(0)
    expect(getRealmTierIndex('great_grandmaster')).toBe(3)
    expect(getRealmTierIndex('martial_monarch')).toBe(5)
  })

  it('provides branded ID helpers, EventBus pub/sub, and core type contracts', () => {
    const entityId: CombatEntityId = asCombatEntityId('hero_1')
    const buffId: BuffInstanceId = asBuffInstanceId('buff_1')
    expect(entityId).toBe('hero_1')
    expect(buffId).toBe('buff_1')
    expect(WORLD_25D_GROUND_Y_RATIO).toBe(0.62)

    const bus = new EventBus<{ readonly hit: { readonly damage: number } }>()
    const received: number[] = []
    const off = bus.on('hit', (payload) => received.push(payload.damage))
    bus.emit('hit', { damage: 42 })
    off()
    bus.emit('hit', { damage: 99 })
    expect(received).toEqual([42])
    bus.clear()

    const mockClock: ClockSource = {
      nowMs: () => 1000,
      subscribe: () => () => {},
    }
    expect(mockClock.nowMs()).toBe(1000)

    const phase: SaveRestorePhase = SAVE_RESTORE_PHASES[0]
    expect(phase).toBe('restore_slices')
    expect(SAVE_SCHEMA_VERSION).toBe(3)

    const validators = new Map<string, SaveSliceValidator<unknown>>()
    const registry: SaveSliceRegistry = {
      register: (v) => validators.set(v.sliceKey, v),
      get: (k) => validators.get(k),
      listKeys: () => [...validators.keys()],
    }
    registry.register({
      sliceKey: 'clock',
      validate: (raw) => ({ ok: typeof raw === 'number', value: raw, errors: [] }),
    })
    expect(registry.listKeys()).toEqual(['clock'])
    expect(registry.get('clock')?.validate(100).ok).toBe(true)
  })
})
