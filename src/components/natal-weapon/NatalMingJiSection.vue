<script setup lang="ts">
// Live 13-character Ming Ji behavioral telemetry grid, top-3 recommender, and permanent crystallization.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ELEMENTS, type ElementType } from '@/core/foundation/element'
import {
  MING_JI_CHARACTER_IDS,
  type MingJiCandidateScore,
  type MingJiCharacterId,
  type NatalWeaponSlice,
} from '@/core/contracts/natalWeapon'
import { MING_JI_INSCRIPTIONS } from '@/data/natal-weapon/natalWeaponCatalog'

interface Props {
  natalWeapon: NatalWeaponSlice
  candidates: readonly MingJiCandidateScore[]
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'crystallize', characterId: MingJiCharacterId): void }>()
const { t } = useI18n()

const DAMAGE_ELEMENT_KEYS: readonly ('physical' | ElementType)[] = ['physical', ...ELEMENTS]

const candidateRankMap = computed(() => {
  const map = new Map<MingJiCharacterId, { readonly rank: number; readonly score: number }>()
  props.candidates.forEach((c, idx) => {
    map.set(c.characterId, { rank: idx + 1, score: c.score })
  })
  return map
})

function isCandidateEligible(charId: MingJiCharacterId): boolean {
  return (
    props.natalWeapon.stage >= 3 &&
    props.natalWeapon.inscribedCharacterId === null &&
    candidateRankMap.value.has(charId)
  )
}
</script>

<template>
  <section class="mj-section card" data-testid="natal-mingji-telemetry">
    <div class="row-between">
      <h3>{{ t('mingJi.title') }}</h3>
      <span class="badge">
        {{
          natalWeapon.inscribedCharacterId
            ? t('mingJi.inscribedBadge', {
                name: t(MING_JI_INSCRIPTIONS[natalWeapon.inscribedCharacterId].nameKey),
              })
            : natalWeapon.stage === 2
              ? t('mingJi.stage2PreviewBadge')
              : natalWeapon.stage >= 3
                ? t('mingJi.readyBadge')
                : t('mingJi.lockedBadge')
        }}
      </span>
    </div>
    <p class="hint">{{ t('mingJi.telemetryHint') }}</p>

    <div class="telemetry-grid">
      <div class="stat-pill">{{ t('mingJi.counters.kills') }}: {{ natalWeapon.telemetry.killsTotal }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.reactions') }}: {{ natalWeapon.telemetry.reactionsTriggered }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.wardAbsorbed') }}: {{ natalWeapon.telemetry.wardAbsorbed }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.directHpLost') }}: {{ natalWeapon.telemetry.directHpLost }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.effectiveHeal') }}: {{ natalWeapon.telemetry.effectiveHeal }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.lethalGuards') }}: {{ natalWeapon.telemetry.lethalGuardsTriggered }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.convoys') }}: {{ natalWeapon.telemetry.convoysCompleted }}</div>
      <div class="stat-pill">{{ t('mingJi.counters.sectDuties') }}: {{ natalWeapon.telemetry.sectDutiesCompleted }}</div>
    </div>

    <div class="sub-counters">
      <span v-for="el in DAMAGE_ELEMENT_KEYS" :key="el" class="mini-pill">
        {{ t(`elements.${el}`) }}: {{ natalWeapon.telemetry.damageByElement[el] }}
      </span>
      <span v-for="el in ELEMENTS" :key="`craft_${el}`" class="mini-pill">
        {{ t(`professions.elements.${el}`) }}: {{ natalWeapon.telemetry.professionCraftsByElement[el] }}
      </span>
    </div>

    <div class="top3-bar">
      <strong>{{ t('mingJi.top3Title') }}:</strong>
      <span v-for="(cand, idx) in candidates" :key="cand.characterId" class="top3-pill">
        #{{ idx + 1 }} {{ t(MING_JI_INSCRIPTIONS[cand.characterId].nameKey) }}
        ({{ cand.score.toFixed(1) }})
      </span>
    </div>

    <div class="char-grid">
      <article
        v-for="charId in MING_JI_CHARACTER_IDS"
        :key="charId"
        class="char-card"
        :class="{
          'is-inscribed': natalWeapon.inscribedCharacterId === charId,
          'is-candidate': candidateRankMap.has(charId),
        }"
      >
        <div class="row-between">
          <strong>{{ t(MING_JI_INSCRIPTIONS[charId].nameKey) }}</strong>
          <span class="cat-pill">
            {{ t(`mingJi.categories.${MING_JI_INSCRIPTIONS[charId].category}`) }}
          </span>
        </div>
        <p class="char-desc">{{ t(MING_JI_INSCRIPTIONS[charId].descriptionKey) }}</p>
        <div class="row-between">
          <span v-if="candidateRankMap.has(charId)" class="rank-pill">
            #{{ candidateRankMap.get(charId)!.rank }}
          </span>
          <span v-else class="rank-muted">-</span>
          <button
            type="button"
            class="act-btn"
            :disabled="!isCandidateEligible(charId)"
            :data-testid="`btn-crystallize-${charId}`"
            @click="emit('crystallize', charId)"
          >
            {{
              natalWeapon.inscribedCharacterId === charId
                ? t('mingJi.inscribedDoneBtn')
                : t('mingJi.crystallizeBtn')
            }}
          </button>
        </div>
      </article>
    </div>
  </section>
</template>

<style scoped>
.mj-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card {
  padding: 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.row-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.hint,
.char-desc {
  margin: 0;
  font-size: 11px;
  color: #a9bdb0;
}
.badge,
.cat-pill,
.top3-pill {
  padding: 2px 6px;
  border-radius: 4px;
  border: 1px solid #485e4f;
  background: #1d2822;
  font-size: 11px;
}
.telemetry-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 5px;
}
.stat-pill,
.mini-pill {
  padding: 3px 6px;
  border-radius: 4px;
  background: #111814;
  border: 1px solid #2b3a31;
  font-size: 11px;
}
.sub-counters,
.top3-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  align-items: center;
  font-size: 11px;
}
.char-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(195px, 1fr));
  gap: 7px;
}
.char-card {
  padding: 7px;
  border: 1px solid #2f3e35;
  border-radius: 5px;
  background: #121a15;
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.char-card.is-candidate {
  border-color: #6a8a5e;
}
.char-card.is-inscribed {
  border-color: #d6b262;
  background: #232013;
}
.rank-pill {
  color: #f4d68c;
  font-weight: 600;
  font-size: 11px;
}
.rank-muted {
  color: #6a7d71;
  font-size: 11px;
}
.act-btn {
  padding: 3px 8px;
  border: 1px solid #4c6455;
  border-radius: 4px;
  background: #213027;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
