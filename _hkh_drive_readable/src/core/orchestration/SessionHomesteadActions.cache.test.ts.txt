// Regression test verifying SessionHomesteadActions avoids per-frame structuredClone / exportModuleUiContract during Du Tien Dao activities.

import { describe, expect, it, vi } from 'vitest'
import { SIX_ARTS_HOMESTEAD_MODULE_ID } from '../homestead/SixArtsHomesteadModule'
import { TimeAuthority } from '../idle/TimeAuthority'
import { SessionCoordinator } from './SessionCoordinator'
import { resolveActiveIslandActivityMeta } from './SessionHomesteadActions'

describe('SessionHomesteadActions island activity UI contract caching', () => {
  it('avoids repeated exportModuleUiContract calls across frames in the same epoch while tracking live progress01', () => {
    let wallMs = 1_760_600_000_000
    let monoMs = 0
    const clock = new TimeAuthority({ wallNow: () => wallMs, monotonicNow: () => monoMs })
    const coordinator = new SessionCoordinator({ timeAuthority: clock })
    coordinator.startNewCharacter({
      characterName: 'Cache Tester',
      originId: 'vo_gia',
      gender: 'male',
      wuXing: 6,
      fuYuan: 4,
      hairId: 'default',
      outfitId: 'default',
    })
    const startRes = coordinator.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'start_island_activity',
      payload: { spotId: 'drill_khinh_cong' },
    })
    expect(startRes.ok).toBe(true)

    const kernel = (coordinator as unknown as { kernel: Parameters<typeof resolveActiveIslandActivityMeta>[0] }).kernel
    const spy = vi.spyOn(kernel, 'exportModuleUiContract')

    // First read in this epoch captures contract once; subsequent reads in same frame + future ticks hit peek cache (0 exportModuleUiContract calls).
    const first = resolveActiveIslandActivityMeta(kernel)
    expect(first?.spotId).toBe('drill_khinh_cong')
    expect(first?.progress01).toBe(0)
    expect(spy).toHaveBeenCalledTimes(1)

    const secondSameFrame = resolveActiveIslandActivityMeta(kernel)
    expect(secondSameFrame).toBe(first)
    expect(spy).toHaveBeenCalledTimes(1)

    for (let i = 0; i < 15; i += 1) {
      wallMs += 50
      monoMs += 50
      coordinator.stepFrame(50)
    }

    // Even after 15 ticks (0.75s out of 4.4s ~ 0.17) while activity is running, resolveActiveIslandActivityMeta tracks rising progress01 cleanly.
    const mid = resolveActiveIslandActivityMeta(kernel)
    expect(mid?.spotId).toBe('drill_khinh_cong')
    expect(mid?.progress01).toBeCloseTo(0.75 / 4.4, 2)
    expect(spy.mock.calls.length).toBeLessThanOrEqual(2)

    // Cancel clears cached activity cleanly on next frame.
    const cancelRes = coordinator.dispatchKernelCommand({
      moduleId: SIX_ARTS_HOMESTEAD_MODULE_ID,
      action: 'cancel_island_activity',
    })
    expect(cancelRes.ok).toBe(true)
    const afterCancel = resolveActiveIslandActivityMeta(kernel)
    expect(afterCancel).toBeNull()
  })
})
