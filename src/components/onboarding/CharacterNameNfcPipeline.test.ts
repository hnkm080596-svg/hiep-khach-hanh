// @vitest-environment jsdom
import { createApp, h, nextTick } from 'vue'
import { createI18n } from 'vue-i18n'
import { describe, expect, it } from 'vitest'
import {
  applyCharacterCreationToSlices,
  characterCreationDraftSchema,
} from '@/core/character/CharacterCreationSystem'
import { remotePlayerInspectCardSchema } from '@/core/contracts/multiplayer'
import { playerSliceSchema } from '@/core/contracts/saveSlices'
import { SessionCoordinator } from '@/core/orchestration/SessionCoordinator'
import { createInitialSessionSlices } from '@/core/orchestration/SessionRestoreHelper'
import { STARTER_ZONE_DEF } from '@/data/maps/starterZoneManifest'
import en from '@/locales/en.json'
import viLocale from '@/locales/vi.json'
import { LocalWuxiaCloudStub } from '@/services/supabase/WuxiaCloudPortV3'
import CharacterCreationScreen from './CharacterCreationScreen.vue'

describe('Vietnamese character name NFC pipeline across all stages', () => {
  const NFD_NAME = 'Nguy\u0065\u0302\u0303n Th\u0069\u0323 A\u0301nh'
  const NFC_NAME = 'Nguyễn Thị Ánh'
  const TALL_24_NFC = 'Nguyễn Thế Ẩn Ức Ưng Đỗ '
    .trim()
    .slice(0, 24)
    .normalize('NFC')
  const TALL_24_NFD = TALL_24_NFC.normalize('NFD')

  it('normalizes NFD to NFC in CharacterCreationSystem schema and slice application', () => {
    const parsed = characterCreationDraftSchema.parse({
      characterName: `  ${TALL_24_NFD}  `,
      gender: 'male',
      originId: 'thuong_gia',
    })
    expect(parsed.characterName).toBe(TALL_24_NFC)

    const slices = createInitialSessionSlices(1_700_000_000_000, STARTER_ZONE_DEF)
    applyCharacterCreationToSlices(slices, {
      characterName: NFD_NAME,
      gender: 'male',
      originId: 'thuong_gia',
    })
    expect(slices.player.characterName).toBe(NFC_NAME)
  })

  it('auto-heals legacy NFD saves in playerSliceSchema and emits NFC in SessionCoordinator WorldCombatSnapshot', () => {
    const slices = createInitialSessionSlices(1_700_000_000_000, STARTER_ZONE_DEF)
    const healed = playerSliceSchema.parse({
      ...slices.player,
      characterName: NFD_NAME,
    })
    expect(healed.characterName).toBe(NFC_NAME)

    // Legacy whitespace-only optional characterName heals cleanly to undefined instead of crashing save load.
    const healedBlank = playerSliceSchema.parse({
      ...slices.player,
      characterName: '   ',
    })
    expect(healedBlank.characterName).toBeUndefined()

    // Verify end-to-end SessionCoordinator snapshot emits NFC even when initialized with an NFD name
    const coordinator = new SessionCoordinator()
    coordinator.bootOrRestore()
    coordinator.applyCharacterCreation({
      characterName: NFD_NAME,
      gender: 'male',
      originId: 'thuong_gia',
    })
    expect(coordinator.getDetachedSlices().player.characterName).toBe(NFC_NAME)
    expect(coordinator.getSnapshot().player.displayName).toBe(NFC_NAME)
  })

  it('normalizes NFD display names across multiplayer inspect cards and cloud snapshots', () => {
    const card = remotePlayerInspectCardSchema.parse({
      peerId: 'peer_1',
      displayName: NFD_NAME,
      realmId: 'postnatal',
      martialSectId: null,
      equippedCombatKitId: 'vo_mon_basic',
      equippedOutfitId: 'outfit_vo_mon_nam_default',
      spritePackId: 'hero_mortal_auth',
      equippedTitleId: null,
      stance: 'walk',
      satKhi: 0,
      zoneId: 'tieu_vien_gia_vien',
    })
    expect(card.displayName).toBe(NFC_NAME)

    const cloud = new LocalWuxiaCloudStub()
    const homestead = cloud.publishHomesteadSnapshot({
      ownerUserId: 'user_1',
      displayName: NFD_NAME,
      homesteadLevel: 1,
      unlockedHermitScrollCount: 0,
      updatedAtMs: 1_000,
    })
    expect(homestead.ok).toBe(true)
    expect(homestead.snapshot?.displayName).toBe(NFC_NAME)
  })

  it('normalizes NFD input on blur and confirm in CharacterCreationScreen', async () => {
    const emitted: { characterName: string }[] = []
    const i18n = createI18n({
      legacy: false,
      locale: 'vi',
      fallbackLocale: 'en',
      messages: { vi: viLocale, en },
    })
    const host = document.createElement('div')
    document.body.appendChild(host)
    const app = createApp({
      render: () =>
        h(CharacterCreationScreen, {
          onConfirm: (draft: { characterName: string }) => emitted.push(draft),
        }),
    }).use(i18n)
    app.mount(host)

    const input = host.querySelector('[data-testid="input-char-name"]') as HTMLInputElement
    expect(input).not.toBeNull()
    // DOM maxlength must allow decomposed 24-char Vietnamese NFD paste (>= 48 UTF-16 code units) before NFC normalization.
    expect(Number(input.getAttribute('maxlength'))).toBeGreaterThanOrEqual(48)

    // Pasting a 24-char Vietnamese NFD string (>30 UTF-16 code units) preserves all 24 composed NFC chars cleanly.
    const nfc24 = 'Nguyễn Thế Ẩn Ức Trầm Mặ'
    const nfd24 = nfc24.normalize('NFD')
    expect(nfd24.length).toBeGreaterThan(24)
    input.value = nfd24
    input.dispatchEvent(new Event('input'))
    await nextTick()
    expect(input.value).toBe(nfc24)

    // Verify NFD -> NFC on blur and confirm as well.
    input.value = NFD_NAME
    input.dispatchEvent(new Event('input'))
    await nextTick()
    input.dispatchEvent(new Event('blur'))
    await nextTick()
    expect(input.value).toBe(NFC_NAME)

    const confirmBtn = host.querySelector(
      '[data-testid="btn-confirm-character-creation"]',
    ) as HTMLButtonElement
    confirmBtn.click()
    await nextTick()
    expect(emitted).toHaveLength(1)
    expect(emitted[0]?.characterName).toBe(NFC_NAME)

    app.unmount()
    host.remove()
  })
})
