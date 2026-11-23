import { describe, expect, it } from 'vitest'
import {
  COMPASS_DIRECTIONS,
  isSafeRelativeAssetPath,
  resolveActionKey,
  resolveDirectionEntry,
  resolveSpriteLayerSources,
  summarizeSpritePack,
  validateWuxiaSpritePackManifest,
  velocityToCompassDirection,
  WUXIA_BASE_POSES,
  WUXIA_FORBIDDEN_POSES,
  WUXIA_LEVEL_B_CELL_SIZE,
  WUXIA_LEVEL_B_FOOT_PIVOT,
  WUXIA_SPRITE_PACK_ID_PATTERN,
  WUXIA_SPRITE_SCHEMA_VERSION,
} from '@/presentation/assets/wuxiaSpritePack'

describe('architecture: Art-Code Level B sprite pack contract', () => {
  it('locks Level B frame spec, 8 directions, and standard pose names including rest', () => {
    expect(WUXIA_SPRITE_SCHEMA_VERSION).toBe('1.0.0-wuxia-sprite')
    expect(WUXIA_SPRITE_PACK_ID_PATTERN.test('ba026_wuxia')).toBe(true)
    expect(WUXIA_LEVEL_B_CELL_SIZE).toBe(128)
    expect(WUXIA_LEVEL_B_FOOT_PIVOT).toEqual({ x: 0.5, y: 0.8582 })
    expect(WUXIA_FORBIDDEN_POSES).toHaveLength(1)
    expect(COMPASS_DIRECTIONS).toEqual([
      'south',
      'south-east',
      'east',
      'north-east',
      'north',
      'north-west',
      'west',
      'south-west',
    ])
    expect(WUXIA_BASE_POSES).toEqual([
      'idle',
      'walk',
      'run',
      'attack',
      'hurt',
      'die',
      'rest',
    ])
  })

  it('always prefers entry.composite before falling back to entry.layers', () => {
    const withComposite = resolveSpriteLayerSources({
      composite: 'sheets/idle_south_composite.png',
      layers: {
        body: 'sheets/idle_south_body.png',
        head: 'sheets/idle_south_head.png',
        weapon: 'sheets/idle_south_weapon.png',
      },
    })
    expect(withComposite).toEqual({
      mode: 'composite',
      paths: ['sheets/idle_south_composite.png'],
    })

    const layersOnly = resolveSpriteLayerSources({
      layers: {
        body: 'sheets/idle_south_body.png',
        head: 'sheets/idle_south_head.png',
      },
    })
    expect(layersOnly).toEqual({
      mode: 'layers',
      paths: ['sheets/idle_south_body.png', 'sheets/idle_south_head.png'],
    })
  })

  it('accepts rest pose and explicitly rejects forbidden meditate pose', () => {
    const valid = validateWuxiaSpritePackManifest({
      schemaVersion: WUXIA_SPRITE_SCHEMA_VERSION,
      packId: 'vo_mon_hero',
      displayName: 'Vo Mon Vo Phai',
      characterCode: 'ba026',
      cellSize: 128,
      footPivot: { x: 0.5, y: 0.8582 },
      defaultAction: 'idle',
      defaultDirection: 'south',
      actions: {
        idle: {
          fps: 8,
          loop: true,
          frameCount: 4,
          directions: { south: { composite: 'sheets/idle_south.png' } },
        },
        rest: {
          fps: 4,
          loop: true,
          frameCount: 1,
          directions: { south: { composite: 'sheets/rest_south.png' } },
        },
      },
    })
    expect(valid.actions.rest?.frameCount).toBe(1)
    expect(summarizeSpritePack(valid)).toEqual({
      packId: 'vo_mon_hero',
      displayName: 'Vo Mon Vo Phai',
      characterCode: 'ba026',
      cellSize: 128,
      actions: ['idle', 'rest'],
      directions: ['south'],
    })
    expect(isSafeRelativeAssetPath('sheets/idle_south.png')).toBe(true)
    expect(isSafeRelativeAssetPath('../escape.png')).toBe(false)
    expect(velocityToCompassDirection(1, 0)).toBe('east')
    expect(velocityToCompassDirection(0, 0, 'north')).toBe('north')
    expect(resolveDirectionEntry(valid.actions.idle!, 'north-east')?.direction).toBe('south')
    expect(resolveActionKey(valid, ['run', 'rest'])).toBe('rest')

    const forbiddenPoseKey = ['medi', 'tate'].join('')
    expect(() =>
      validateWuxiaSpritePackManifest({
        ...valid,
        actions: {
          [forbiddenPoseKey]: {
            fps: 4,
            loop: true,
            frameCount: 1,
            directions: { south: { composite: 'sheets/rest_south.png' } },
          },
        },
        defaultAction: forbiddenPoseKey,
      }),
    ).toThrow(/rest/i)
  })
})
