<script setup lang="ts">
// Pure data-driven sect martial skill preview grouped by weapon path (Rule A13 pure: zero sectId branches).
import { computed, onBeforeUnmount, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import SlotView from '@/components/common/SlotView.vue'
import { resolveV3SkillIconName } from '@/components/world/controlSchemeLabels'
import { useTooltip } from '@/composables/useTooltip'
import type { EquipmentRarity } from '@/core/contracts/equipment'
import type { V3MartialSkillEntry } from '@/data/xinfa/v3MartialSkillsCatalog'
import { resolveWeaponProjection } from '@/ui/wuxiaCalligraphyProjection'
import { wuxiaSkillIconUrl } from '@/ui/wuxiaChrome'
import {
  buildSectMartialWeaponPaths,
  type SectMartialBranchKey,
  type SectMartialWeaponPath,
} from './sectPresentationThemes'

const props = defineProps<{
  sectId: string
  preferredBranch?: SectMartialBranchKey | null
}>()

const { t, te, locale } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()

const paths = computed<readonly SectMartialWeaponPath[]>(() => buildSectMartialWeaponPaths(props.sectId))
const activeBranchKey = ref<SectMartialBranchKey>('kiem')

function syncActiveBranch(preferred?: SectMartialBranchKey | null): void {
  const list = paths.value
  if (list.length === 0) return
  if (preferred && list.some((p) => p.branchKey === preferred)) {
    activeBranchKey.value = preferred
    return
  }
  if (!list.some((p) => p.branchKey === activeBranchKey.value)) {
    activeBranchKey.value = list[0]!.branchKey
  }
}

watch(
  () => [props.sectId, props.preferredBranch] as const,
  ([, preferred]) => syncActiveBranch(preferred),
  { immediate: true },
)

const currentPath = computed<SectMartialWeaponPath | null>(
  () => paths.value.find((p) => p.branchKey === activeBranchKey.value) ?? paths.value[0] ?? null,
)

function formatBranchTabLabel(path: SectMartialWeaponPath): string {
  if (path.branchKey === 'than_phap') {
    return te('sects.short.thanPhapTab') ? t('sects.short.thanPhapTab') : 'Thân Pháp'
  }
  if (path.weaponKey) {
    return locale.value === 'vi' ? resolveWeaponProjection(path.weaponKey).word : t(`v3.weapons.${path.weaponKey}`)
  }
  return path.branchKey
}

function formatTierLabel(tier: string | undefined): string {
  if (tier === 'tuyet') return te('sects.short.tierTuyet') ? t('sects.short.tierTuyet') : 'Tuyệt'
  if (tier === 'tran') return te('sects.short.tierTran') ? t('sects.short.tierTran') : 'Trấn'
  if (tier === 'than') return te('sects.short.tierThan') ? t('sects.short.tierThan') : 'Thân'
  return te('sects.short.tierVo') ? t('sects.short.tierVo') : 'Võ'
}

function resolveTierRarity(tier: string | undefined): EquipmentRarity {
  if (tier === 'tran') return 'legendary'
  if (tier === 'tuyet') return 'epic'
  if (tier === 'than') return 'rare'
  return 'uncommon'
}

function resolveSkillIcon(skill: V3MartialSkillEntry): string {
  return wuxiaSkillIconUrl(resolveV3SkillIconName(skill))
}

function formatSkillName(skill: V3MartialSkillEntry): string {
  return te(skill.nameKey) ? t(skill.nameKey) : skill.skillId
}

function showSkillPreviewTooltip(ev: MouseEvent | FocusEvent, skill: V3MartialSkillEntry, path: SectMartialWeaponPath): void {
  const el = ev.currentTarget as HTMLElement | null
  showTooltip(el, {
    title: formatSkillName(skill),
    badge: `${formatBranchTabLabel(path)} · ${formatTierLabel(skill.skillTier)}`,
    description: te(skill.descKey) ? t(skill.descKey) : undefined,
  })
}

const martialPathsTitle = computed(() => t('sects.short.martialPathsTitle'))

onDeactivated(hideTooltip)
onBeforeUnmount(hideTooltip)
</script>

<template>
  <section
    v-if="paths.length > 0"
    class="martial-paths-box"
    :data-testid="`sect-martial-paths-${sectId}`"
  >
    <header class="paths-head">
      <span class="paths-title">{{ martialPathsTitle }}</span>
      <div class="paths-tabs" role="tablist">
        <button
          v-for="path in paths"
          :key="path.branchKey"
          type="button"
          role="tab"
          class="path-tab"
          :class="{ 'is-active': currentPath?.branchKey === path.branchKey }"
          :aria-selected="currentPath?.branchKey === path.branchKey"
          :data-testid="`sect-weapon-tab-${sectId}-${path.branchKey}`"
          @click="activeBranchKey = path.branchKey"
        >
          {{ formatBranchTabLabel(path) }}
        </button>
      </div>
    </header>

    <div v-if="currentPath" class="path-skills-row" :data-testid="`sect-path-skills-${currentPath.branchKey}`">
      <div
        v-for="skill in currentPath.skills"
        :key="skill.skillId"
        class="path-skill-chip"
        tabindex="0"
        :data-testid="`sect-preview-skill-${skill.skillId}`"
        @mouseenter="showSkillPreviewTooltip($event, skill, currentPath)"
        @focus="showSkillPreviewTooltip($event, skill, currentPath)"
        @mouseleave="hideTooltip"
        @blur="hideTooltip"
      >
        <span class="path-skill-slot">
          <SlotView
            variant="item"
            size="sm"
            fill-container
            suppress-tooltip
            :rarity="resolveTierRarity(skill.skillTier)"
            :icon="resolveSkillIcon(skill)"
            :label="formatSkillName(skill)"
          />
        </span>
        <span class="path-skill-meta">
          <em class="path-tier-tag" :class="`is-${skill.skillTier ?? 'vo'}`">{{ formatTierLabel(skill.skillTier) }}</em>
          <strong class="path-skill-name">{{ formatSkillName(skill) }}</strong>
        </span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.martial-paths-box {
  margin-top: 6px; padding: 8px 10px; border-radius: 5px;
  border: 1px solid var(--sect-border-soft); background: rgba(10, 13, 18, 0.56);
  display: flex; flex-direction: column; gap: 7px;
}
.paths-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 6px; }
.paths-title { font-size: 11px; font-weight: 700; color: var(--sect-accent-strong); letter-spacing: 0.02em; }
.paths-tabs { display: inline-flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.path-tab {
  padding: 2px 9px; border-radius: 999px; border: 1px solid var(--sect-border-soft);
  background: rgba(15, 19, 25, 0.72); color: var(--sect-muted);
  font-family: inherit; font-size: 10.5px; font-weight: 700; cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease, color 140ms ease;
}
.path-tab:hover { border-color: var(--sect-border); color: var(--sect-text); }
.path-tab.is-active {
  border-color: var(--sect-border); background: var(--sect-badge-bg); color: var(--sect-badge-text);
}
.path-skills-row { display: grid; grid-template-columns: repeat(auto-fit, minmax(112px, 1fr)); gap: 6px; }
.path-skill-chip {
  display: flex; align-items: center; gap: 7px; padding: 4px 6px; border-radius: 4px;
  border: 1px solid rgba(255, 255, 255, 0.08); background: rgba(16, 20, 26, 0.64);
  cursor: help; min-width: 0; transition: border-color 140ms ease, transform 120ms ease;
}
.path-skill-chip:hover, .path-skill-chip:focus-visible {
  border-color: var(--sect-border); transform: translateY(-1px); outline: none;
}
.path-skill-slot { width: 32px; height: 32px; flex-shrink: 0; }
.path-skill-meta { display: flex; flex-direction: column; gap: 1px; min-width: 0; flex: 1 1 auto; }
.path-tier-tag {
  align-self: flex-start; font-style: normal; font-size: 9.5px; font-weight: 700;
  padding: 0 5px; border-radius: 3px; line-height: 1.35;
  background: rgba(190, 152, 82, 0.2); color: var(--sect-accent);
}
.path-tier-tag.is-tuyet { background: rgba(166, 108, 228, 0.22); color: #dfc4ff; }
.path-tier-tag.is-tran { background: rgba(232, 162, 56, 0.26); color: #ffe29a; }
.path-tier-tag.is-than { background: rgba(74, 178, 214, 0.22); color: #b3ecff; }
.path-skill-name {
  font-size: 11px; font-weight: 700; color: var(--sect-text); line-height: 1.25;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
</style>
