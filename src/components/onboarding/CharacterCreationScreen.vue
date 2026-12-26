<script setup lang="ts">
// Character Creation screen (Scene 01B) pairing the centered Pham Nhan showcase plaque on the left
// with original trial-creation-panel-v2 framing (exact 1315x1196 aspect ratio) and expanded 6-Origin dossier on the right.
import { computed, getCurrentInstance, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthSceneMusic } from '@/composables/useAuthSceneMusic'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import {
  pickRandomWuxiaName,
  type CharacterCreationDraft,
} from '@/core/character/CharacterCreationSystem'
import {
  CHARACTER_NAME_MAX_LENGTH,
  normalizeCharacterName,
  normalizeCharacterNameInput,
} from '@/core/foundation/characterName'
import {
  DEFAULT_ORIGIN_ID,
  getOriginById,
  type OriginId,
} from '@/data/character/originsCatalog'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { wuxiaControlSvgUrl, wuxiaControlUrl, wuxiaRuntimeUrl, wuxiaSourceUrl } from '@/ui/wuxiaChrome'
import CharacterCreationHeroStage from './CharacterCreationHeroStage.vue'
import CharacterCreationTalentCard from './CharacterCreationTalentCard.vue'
import SceneDesignCanvas from './SceneDesignCanvas.vue'

const emit = defineEmits<{
  (e: 'confirm', draft: CharacterCreationDraft): void
  (e: 'back'): void
}>()

const { t, te } = useI18n()
if (getCurrentInstance()?.appContext.config.globalProperties.$pinia) {
  useAuthSceneMusic()
}
const trHelp = (key: string, params?: Record<string, string | number>): string =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const creationHelpTooltip = computed(() =>
  buildStandaloneModalHelpTooltip('character_creation', trHelp),
)

const characterName = ref<string>(pickRandomWuxiaName('male'))
const isComposingName = ref<boolean>(false)
const originId = ref<OriginId>(DEFAULT_ORIGIN_ID)
const nameError = ref<boolean>(false)

const selectedOrigin = computed(() => getOriginById(originId.value))
const activeWardrobe = computed(() => selectedOrigin.value.wardrobe.male)
const canSubmit = computed(() => normalizeCharacterName(characterName.value).length > 0)

const artStyleVars = computed(() => ({
  backgroundImage: `url('${wuxiaSourceUrl('shared-paper-page-v1')}')`,
  '--trial-panel': `url('${wuxiaControlUrl('trial-creation-panel-v2')}')`,
  '--btn-primary-art': `url('${wuxiaControlSvgUrl('btn9-primary')}')`,
  '--btn-secondary-art': `url('${wuxiaControlSvgUrl('btn9-secondary')}')`,
  '--btn-pressed-art': `url('${wuxiaControlSvgUrl('btn9-pressed')}')`,
}))
const cloudUrl = wuxiaRuntimeUrl('cloud-ornament@2x')
const sealRedUrl = '/assets/ui/creation-v4/art/seal_red.png'

function handleRandomName(): void {
  characterName.value = pickRandomWuxiaName('male')
  nameError.value = false
}

function handleSelectOrigin(nextOrigin: OriginId): void {
  originId.value = nextOrigin
}

function handleNameInput(event: Event): void {
  nameError.value = false
  if (isComposingName.value || (event as InputEvent).isComposing) return
  const el = event.target as HTMLInputElement | null
  if (!el) return
  const clamped = normalizeCharacterNameInput(el.value, CHARACTER_NAME_MAX_LENGTH)
  if (clamped !== el.value) {
    el.value = clamped
    characterName.value = clamped
  }
}

function handleNameCompositionEnd(event: CompositionEvent): void {
  isComposingName.value = false
  const el = event.target as HTMLInputElement | null
  if (!el) return
  const clamped = normalizeCharacterNameInput(el.value, CHARACTER_NAME_MAX_LENGTH)
  el.value = clamped
  characterName.value = clamped
}

function handleNameBlur(): void {
  isComposingName.value = false
  characterName.value = normalizeCharacterName(characterName.value)
}

function handleConfirm(): void {
  const normalized = normalizeCharacterName(characterName.value)
  if (!normalized) {
    nameError.value = true
    return
  }
  characterName.value = normalized
  nameError.value = false
  emit('confirm', {
    characterName: normalized,
    gender: 'male',
    hairId: activeWardrobe.value.hairId,
    outfitId: activeWardrobe.value.outfitId,
    originId: originId.value,
  })
}
</script>

<template>
  <SceneDesignCanvas>
    <main
      class="trial-creation-scene"
      :style="artStyleVars"
      data-testid="character-creation-screen"
      data-hkh-scene="character-creation"
    >
      <div class="trial-paper-frame" aria-hidden="true" />

      <button
        type="button"
        class="trial-back-btn"
        data-testid="btn-back-character-creation"
        @click="emit('back')"
      >
        {{ t('onboarding.creation.backBtn') }}
      </button>

      <header class="trial-heading">
        <div class="trial-heading-copy">
          <span class="trial-eyebrow">{{ t('onboarding.creation.eyebrow') }}</span>
          <h1 class="trial-main-title">{{ t('onboarding.creation.title') }}</h1>
        </div>
        <p class="pool-key">{{ t('onboarding.creation.poolKey') }}</p>
        <img class="trial-heading-cloud" :src="cloudUrl" alt="" aria-hidden="true" />
      </header>

      <CharacterCreationHeroStage />

      <aside class="original-panel-board">
        <WuxiaHelpButton
          class="creation-help-btn"
          :tooltip="creationHelpTooltip"
          variant="dark"
          test-id="creation-help-btn"
        />
        <div class="name-band">
          <div class="name-row">
            <div class="name-left">
              <div class="name-eyebrow">&#9670; {{ t('onboarding.creation.nameLabel') }}</div>
              <div class="name-brush-line">
                <input
                  id="char-name-input"
                  v-model="characterName"
                  type="text"
                  maxlength="72"
                  class="hero-name-input"
                  data-testid="input-char-name"
                  :placeholder="t('onboarding.creation.namePlaceholder')"
                  @compositionstart="isComposingName = true"
                  @compositionend="handleNameCompositionEnd"
                  @input="handleNameInput"
                  @blur="handleNameBlur"
                />
                <label for="char-name-input" class="name-edit-hint">
                  {{ t('onboarding.creation.editNameHint') }}
                </label>
              </div>
              <svg class="gold-brush-svg" viewBox="0 0 460 8" preserveAspectRatio="none" aria-hidden="true">
                <path d="M 1,4 C 120,2 280,6 458,3.5" fill="none" stroke="#d8ab56" stroke-width="1.8" stroke-linecap="round" opacity="0.88" />
              </svg>
            </div>
            <button
              type="button"
              class="seal-chop-btn"
              data-testid="btn-random-name"
              @click="handleRandomName"
            >
              <span class="seal-box" aria-hidden="true">
                <img :src="sealRedUrl" alt="" />
                <span>{{ t('onboarding.creation.sealGlyph') }}</span>
              </span>
              <span class="seal-label">{{ t('onboarding.creation.randomName') }}</span>
            </button>
          </div>
          <p v-if="nameError" class="trial-error" data-testid="char-name-error">
            {{ t('onboarding.creation.nameRequiredError') }}
          </p>
        </div>

        <CharacterCreationTalentCard
          :origin-id="originId"
          @select-origin="handleSelectOrigin"
        />

        <button
          type="button"
          class="trial-begin-btn"
          data-testid="btn-confirm-character-creation"
          :disabled="!canSubmit"
          @click="handleConfirm"
        >
          {{ t('onboarding.creation.confirmBtn') }}
        </button>
      </aside>
    </main>
  </SceneDesignCanvas>
</template>

<style scoped>
.trial-creation-scene, .trial-creation-scene *, .trial-creation-scene *::before, .trial-creation-scene *::after { box-sizing: border-box; }
.trial-creation-scene { position: absolute; inset: 0; overflow: hidden; isolation: isolate; background-color: #f4e7cc; background-size: 100% 100%; background-repeat: no-repeat; color: #211c13; font-family: var(--pc-font-body); }
.trial-paper-frame { position: absolute; inset: 5px; z-index: 30; pointer-events: none; border: 1px solid #b28a43; outline: 1px solid rgba(178, 138, 67, 0.48); outline-offset: -5px; }
.trial-back-btn { position: absolute; top: 20px; left: 22px; min-width: 126px; min-height: 44px; padding: 8px 18px; border: 0; background: transparent; color: #f4e4c0; text-shadow: 0 1px 2px rgba(20, 12, 4, 0.85); font: 700 17px/1.28 var(--pc-font-body); cursor: pointer; z-index: 15; isolation: isolate; transition: filter 120ms ease, transform 90ms ease; }
.trial-back-btn::before { content: ''; position: absolute; inset: 0; z-index: -1; border-style: solid; border-color: transparent; border-width: 14px 20px; border-image: var(--btn-secondary-art) 18 26 fill / 14px 20px stretch; pointer-events: none; }
.trial-back-btn:hover::before { border-image-source: var(--btn-primary-art); filter: brightness(1.06); }
.trial-back-btn:active { transform: translateY(1px); }
.trial-back-btn:active::before { border-image-source: var(--btn-pressed-art); filter: none; }
.trial-heading { position: absolute; left: 175px; right: 42px; top: 16px; height: 76px; border-bottom: 1px solid rgba(176, 138, 71, 0.75); display: flex; align-items: center; }
.trial-heading::after { content: '\25C7'; position: absolute; bottom: -9px; left: 50%; color: #a98135; font-size: 16px; line-height: 16px; background: #f5e8cd; padding: 0 7px; }
.trial-heading-copy { display: flex; flex-direction: column; justify-content: center; gap: 1px; z-index: 1; }
.trial-eyebrow { font-size: 10px; font-weight: 700; letter-spacing: 0.22em; color: #8c6427; text-transform: uppercase; }
.trial-main-title { margin: 0; font: 400 39px/1.25 var(--pc-font-title); padding-block: 2px; color: #2b2012; letter-spacing: -0.02em; }
.pool-key { margin:0 0 0 58px; color:#4d3823; font-size:17px; max-width:680px; line-height:1.45; z-index:1 }
.trial-heading-cloud { position: absolute; right: 12px; top: -6px; width: 255px; height: 86px; object-fit: contain; opacity: 0.44; pointer-events: none; }
.original-panel-board { position: absolute; top: 109px; right: 42px; width: 704px; height: 640px; padding: 34px 44px 46px; color: #f3e4c3; background: var(--trial-panel) center / contain no-repeat; display: flex; flex-direction: column; gap: 10px; z-index: 6; }
.creation-help-btn { position: absolute; top: 14px; right: 16px; z-index: 12; }
.name-band { display: flex; flex-direction: column; }
.name-row { display: flex; align-items: center; justify-content: space-between; gap: 18px; padding: 2px 18px 0 34px; }
.name-left { flex: 1; min-width: 0; }
.name-eyebrow { font-size: 9.5px; font-weight: 700; letter-spacing: 0.22em; color: #cba560; margin-bottom: 1px; }
.name-brush-line { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.hero-name-input { min-width: 0; flex: 1; border: 0; outline: 0; padding: 3px 0 2px; background: transparent; font: 400 35px/1.32 var(--pc-font-title); color: #fff4d8; text-shadow: 0 2px 6px rgba(0, 0, 0, 0.78); }
.hero-name-input::placeholder { color: #b7a37a; font-size: 20px; }
.name-edit-hint { font-size: 11px; color: #bca980; cursor: text; white-space: nowrap; }
.gold-brush-svg { width: 100%; height: 8px; display: block; margin-top: 2px; }
.seal-chop-btn { display: flex; align-items: center; gap: 8px; padding: 4px 10px; border: 1px solid rgba(212, 168, 88, 0.42); background: rgba(20, 14, 10, 0.42); border-radius: 3px; cursor: pointer; transition: filter 0.14s ease, border-color 0.14s ease; }
.seal-chop-btn:hover { border-color: #f4d081; filter: brightness(1.12); }
.seal-box { position: relative; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; }
.seal-box img { width: 34px; height: 34px; object-fit: contain; }
.seal-box span { position: absolute; font: 700 11px var(--pc-font-body); color: #fff0d0; }
.seal-label { font: 700 12px var(--pc-font-body); color: #f3dcab; white-space: nowrap; }
.trial-error { margin: 2px 0 0; padding-left: 34px; font-size: 11.5px; color: #f59c8f; font-weight: 600; }
.trial-begin-btn { position: absolute; left: 50%; bottom: 20px; transform: translate(-50%, 50%); width: 345px; min-height: 54px; padding: 10px 28px; border: 0; background: transparent; color: #fff7e0; font: 700 22px/1.28 var(--pc-font-body); letter-spacing: 0.03em; text-shadow: 0 2px 5px rgba(24, 14, 4, 0.92); cursor: pointer; z-index: 8; isolation: isolate; transition: filter 140ms ease, transform 90ms ease; }
.trial-begin-btn::before { content: ''; position: absolute; inset: 0; z-index: -1; border-style: solid; border-color: transparent; border-width: 18px 26px; border-image: var(--btn-primary-art) 18 26 fill / 18px 26px stretch; pointer-events: none; }
.trial-begin-btn:hover:not(:disabled)::before { filter: brightness(1.09) drop-shadow(0 0 8px rgba(240, 198, 102, 0.55)); }
.trial-begin-btn:active:not(:disabled) { transform: translate(-50%, calc(50% + 1px)); }
.trial-begin-btn:active:not(:disabled)::before { border-image-source: var(--btn-pressed-art); filter: none; }
.trial-begin-btn:disabled { cursor: not-allowed; filter: grayscale(0.75) brightness(0.75); }
</style>
