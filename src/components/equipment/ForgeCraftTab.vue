<script setup lang="ts">
// Blueprint-Gated Forging workbench tab (Huong 2B):
// Requires 1 Blueprint (Basic or Masterwork) + optional Precious Mineral (1/2/3/5 by realm tier) +
// forging materials + Silver + Hoat Luc, awarding Cong Tuong EXP.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaDropdownButton, { type WuxiaDropdownOption } from '@/components/common/WuxiaDropdownButton.vue'
import WuxiaRichText from '@/components/common/WuxiaRichText.vue'
import type { CombatEquipmentSlotId, EquipmentSlice } from '@/core/contracts/equipment'
import {
  WEAPON_QUALIFICATION_KEYS,
  type WeaponQualificationKey,
} from '@/core/contracts/qualifications'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import {
  computeRealForgeSilverCost,
  REAL_FORGE_RECIPES,
  resolveRealForgeMaterialCosts,
} from '@/core/equipment/RealForgingSystem'
import type { CraftMinigameGrade } from '@/core/homestead/CraftMinigameGradePolicy'
import {
  ALL_BLUEPRINTS_CATALOG,
  BLUEPRINT_BY_ID,
  getMineralForgeCostByTier,
  PRECIOUS_MINERAL_CATALOG,
  type ForgeBlueprintDef,
  type PreciousMineralId,
} from '@/data/equipment/blueprintsAndMineralsCatalog'
import {
  resolveEquipmentItemIconUrl,
  resolveItemIconUrlById,
} from '@/ui/wuxiaItemIcons'
import CongTuongForgeModal from './CongTuongForgeModal.vue'
import {
  formatV3StatRichText,
  formatV3StatValue,
  resolveBlueprintPassiveDisplay,
  resolveMineralDisplayDetails,
} from './equipmentUiHelpers'

const props = defineProps<{
  readonly equipment: EquipmentSlice
  readonly congTuongScore: number
  readonly v3Contracts?: V3OwnerUiContractsBundle | null
}>()

const emit = defineEmits<{
  (
    e: 'forgeEquipment',
    payload: {
      readonly blueprintId: string
      readonly slotId?: CombatEquipmentSlotId
      readonly weaponType?: WeaponQualificationKey
      readonly mineralId?: string
      readonly minigameGrade?: CraftMinigameGrade
    },
  ): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key

const initialBlueprint =
  ALL_BLUEPRINTS_CATALOG.find((b) => (props.equipment.materials[b.blueprintId] ?? 0) > 0) ??
  ALL_BLUEPRINTS_CATALOG[0]!

const selectedBlueprintId = ref<string>(initialBlueprint.blueprintId)
const selectedSlot = ref<CombatEquipmentSlotId>(initialBlueprint.allowedSlots[0]!)
const selectedWeaponType = ref<WeaponQualificationKey>(initialBlueprint.fixedWeaponType ?? 'sword')
const selectedMineralId = ref<PreciousMineralId | ''>('')
const forgeModalOpen = ref(false)

const WEAPON_LABEL_KEYS: Readonly<Record<WeaponQualificationKey, string>> = {
  fist: 'v3.weapons.quyen',
  sword: 'v3.weapons.kiem',
  saber: 'v3.weapons.dao',
  spear_staff: 'v3.weapons.con',
  dual_dagger: 'v3.weapons.amkhi',
  hidden_flute: 'v3.weapons.amluat',
}

const activeBlueprint = computed<ForgeBlueprintDef>(
  () => BLUEPRINT_BY_ID[selectedBlueprintId.value] ?? ALL_BLUEPRINTS_CATALOG[0]!,
)

const resolvedSlot = computed<CombatEquipmentSlotId>(() => {
  const allowed = activeBlueprint.value.allowedSlots
  return allowed.includes(selectedSlot.value) ? selectedSlot.value : allowed[0]!
})

const resolvedWeaponType = computed<WeaponQualificationKey | undefined>(() => {
  if (resolvedSlot.value !== 'weapon') return undefined
  return activeBlueprint.value.fixedWeaponType ?? selectedWeaponType.value
})

const activeRecipe = computed(() => REAL_FORGE_RECIPES[activeBlueprint.value.realmId])
const ownedBlueprintCount = computed(() => props.equipment.materials[activeBlueprint.value.blueprintId] ?? 0)
const activePassiveDetails = computed(() => resolveBlueprintPassiveDisplay(activeBlueprint.value.passiveId))

const blueprintDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() =>
  [...ALL_BLUEPRINTS_CATALOG]
    .map((bp, index) => ({
      bp,
      index,
      owned: props.equipment.materials[bp.blueprintId] ?? 0,
    }))
    .sort((a, b) => {
      const hasA = a.owned > 0 ? 1 : 0
      const hasB = b.owned > 0 ? 1 : 0
      if (hasA !== hasB) return hasB - hasA
      return a.index - b.index
    })
    .map(({ bp, owned }) => {
      const baseName = tr(bp.nameKey)
      const realmLabel = tr(`realms.${bp.realmId}`)
      const label = baseName.includes(realmLabel) ? baseName : `${baseName} (${realmLabel})`
      return {
        value: bp.blueprintId,
        label,
        icon: resolveItemIconUrlById(bp.blueprintId) ?? undefined,
        badge: `x${owned}`,
      }
    }),
)

const slotDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() =>
  activeBlueprint.value.allowedSlots.map((slotId) => ({
    value: slotId,
    label: tr(`equipment.slots.${slotId}`),
    icon: resolveEquipmentItemIconUrl(
      slotId,
      slotId === 'weapon' ? (activeBlueprint.value.fixedWeaponType ?? selectedWeaponType.value) : undefined,
      activeBlueprint.value.bespokeTemplateId,
      activeBlueprint.value.tierIndex,
    ),
  })),
)

const weaponDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() =>
  WEAPON_QUALIFICATION_KEYS.map((wk) => ({
    value: wk,
    label: tr(WEAPON_LABEL_KEYS[wk]),
    icon: resolveEquipmentItemIconUrl(
      'weapon',
      wk,
      activeBlueprint.value.bespokeTemplateId,
      activeBlueprint.value.tierIndex,
    ),
  })),
)

const craftPreviewIcon = computed(() =>
  resolveEquipmentItemIconUrl(
    resolvedSlot.value,
    resolvedWeaponType.value,
    activeBlueprint.value.bespokeTemplateId,
    activeBlueprint.value.tierIndex,
  ),
)

const silverCost = computed(() =>
  computeRealForgeSilverCost(activeBlueprint.value.realmId, props.congTuongScore),
)

const availableActivityEnergy = computed(() => {
  const raw = props.v3Contracts?.hudHeaderAndPools?.pools?.activityEnergy
  if (typeof raw === 'number' && Number.isFinite(raw)) return Math.floor(raw)
  return props.v3Contracts === undefined ? 240 : 0
})

const materialRows = computed(() =>
  Object.entries(resolveRealForgeMaterialCosts(activeBlueprint.value.realmId, resolvedSlot.value)).map(
    ([matId, required]) => {
      const owned = props.equipment.materials[matId] ?? 0
      return {
        matId,
        label: tr(`materials.${matId}`),
        owned,
        required,
        enough: owned >= required,
      }
    },
  ),
)

const mineralRequiredQty = computed(() => getMineralForgeCostByTier(activeBlueprint.value.tierIndex))

const mineralOptions = computed(() =>
  PRECIOUS_MINERAL_CATALOG.map((m) => ({
    mineralId: m.mineralId,
    label: tr(m.nameKey),
    desc: tr(m.descKey),
    owned: props.equipment.materials[m.mineralId] ?? 0,
  })),
)

const mineralDropdownOptions = computed<readonly WuxiaDropdownOption[]>(() => {
  const reqQty = mineralRequiredQty.value
  const sorted = [...mineralOptions.value]
    .map((mineral, index) => ({ mineral, index }))
    .sort((a, b) => {
      const usableA = a.mineral.owned >= reqQty ? 1 : 0
      const usableB = b.mineral.owned >= reqQty ? 1 : 0
      if (usableA !== usableB) return usableB - usableA
      const ownedA = a.mineral.owned > 0 ? 1 : 0
      const ownedB = b.mineral.owned > 0 ? 1 : 0
      if (ownedA !== ownedB) return ownedB - ownedA
      return a.index - b.index
    })
  return [
    { value: '', label: tr('v3.forge.craft.mineralNone') },
    ...sorted.map(({ mineral }) => ({
      value: mineral.mineralId,
      label: mineral.label,
      icon: resolveItemIconUrlById(mineral.mineralId) ?? undefined,
      badge: `(${mineral.owned}/${reqQty})`,
      disabled: mineral.owned < reqQty,
    })),
  ]
})

const selectedMineralOption = computed(() =>
  selectedMineralId.value
    ? mineralOptions.value.find((m) => m.mineralId === selectedMineralId.value) ?? null
    : null,
)

watch([selectedMineralOption, mineralRequiredQty], ([opt, reqQty]) => {
  if (opt && opt.owned < reqQty) {
    selectedMineralId.value = ''
  }
})

const selectedMineralPreview = computed(() =>
  selectedMineralId.value
    ? resolveMineralDisplayDetails(
        selectedMineralId.value,
        activeBlueprint.value.tierIndex,
        resolvedSlot.value,
      )
    : null,
)

const isReadyToForge = computed(() => {
  const bagCap = props.equipment.unlockedBagSlots ?? 40
  if (props.equipment.bag.length >= bagCap) return false
  if (ownedBlueprintCount.value < 1) return false
  if (props.congTuongScore < activeRecipe.value.minCongTuongScore) return false
  if (availableActivityEnergy.value < activeRecipe.value.activityEnergyCost) return false
  if (props.equipment.silver < silverCost.value) return false
  if (selectedMineralOption.value && selectedMineralOption.value.owned < mineralRequiredQty.value) {
    return false
  }
  return materialRows.value.every((row) => row.enough)
})

function selectBlueprintById(blueprintId: string): void {
  const bp = BLUEPRINT_BY_ID[blueprintId] ?? ALL_BLUEPRINTS_CATALOG[0]!
  selectedBlueprintId.value = bp.blueprintId
  if (!bp.allowedSlots.includes(selectedSlot.value)) {
    selectedSlot.value = bp.allowedSlots[0]!
  }
  if (bp.fixedWeaponType) {
    selectedWeaponType.value = bp.fixedWeaponType
  }
}

function triggerForge(): void {
  if (!isReadyToForge.value) return
  forgeModalOpen.value = true
}

function handleForgeModalComplete(payload: { readonly grade: CraftMinigameGrade; readonly score: number }): void {
  forgeModalOpen.value = false
  emit('forgeEquipment', {
    blueprintId: activeBlueprint.value.blueprintId,
    slotId: resolvedSlot.value,
    ...(resolvedWeaponType.value ? { weaponType: resolvedWeaponType.value } : {}),
    ...(selectedMineralId.value ? { mineralId: selectedMineralId.value } : {}),
    minigameGrade: payload.grade,
  })
}
</script>

<template>
  <div class="craft-grid" data-testid="forge-craft-tab">
    <WuxiaCard as="section" :title="tr('v3.forge.craft.selectTitle')" class="craft-card craft-select-card">
      <div class="craft-group">
        <span class="craft-lbl">{{ tr('v3.forge.craft.blueprintLabel') }}</span>
        <WuxiaDropdownButton
          :model-value="activeBlueprint.blueprintId"
          :options="blueprintDropdownOptions"
          :label="tr('v3.forge.craft.blueprintLabel')"
          list-width="match"
          select-test-id="forge-craft-bp-select"
          @update:model-value="selectBlueprintById"
        />
        <div v-if="activePassiveDetails" class="craft-passive-box" data-testid="forge-craft-passive-preview">
          <strong>{{ tr('equipment.tooltip.blueprintPassiveTitle') }}: {{ tr(activePassiveDetails.nameKey) }}</strong>
          <p class="craft-assist-desc"><WuxiaRichText :text="tr(activePassiveDetails.descKey)" /></p>
        </div>
      </div>

      <div class="craft-row-2col">
        <div class="craft-group">
          <span class="craft-lbl">{{ tr('v3.forge.craft.slotLabel') }}</span>
          <WuxiaDropdownButton
            v-if="activeBlueprint.allowedSlots.length > 1"
            :model-value="resolvedSlot"
            :options="slotDropdownOptions"
            :label="tr('v3.forge.craft.slotLabel')"
            size="sm"
            list-width="match"
            select-test-id="forge-craft-slot-select"
            @update:model-value="(val) => { selectedSlot = val as CombatEquipmentSlotId }"
          />
          <div v-else class="craft-readonly-tag" data-testid="forge-craft-slot-readonly">
            <img
              :src="resolveEquipmentItemIconUrl(resolvedSlot, resolvedWeaponType, activeBlueprint.bespokeTemplateId, activeBlueprint.tierIndex)"
              alt=""
              aria-hidden="true"
              class="craft-mini-icon"
            />
            <span>{{ tr(`equipment.slots.${resolvedSlot}`) }}</span>
          </div>
        </div>

        <div v-if="resolvedSlot === 'weapon' && activeBlueprint.selectableWeaponType" class="craft-group">
          <span class="craft-lbl">{{ tr('v3.forge.craft.weaponTypeLabel') }}</span>
          <WuxiaDropdownButton
            :model-value="selectedWeaponType"
            :options="weaponDropdownOptions"
            :label="tr('v3.forge.craft.weaponTypeLabel')"
            size="sm"
            list-width="match"
            select-test-id="forge-craft-weapon-select"
            @update:model-value="(val) => { selectedWeaponType = val as WeaponQualificationKey }"
          />
        </div>

        <div v-else-if="resolvedSlot === 'weapon' && resolvedWeaponType" class="craft-group">
          <span class="craft-lbl">{{ tr('v3.forge.craft.weaponTypeLabel') }}</span>
          <div class="craft-readonly-tag" data-testid="forge-craft-weapon-readonly">
            <img
              :src="resolveEquipmentItemIconUrl('weapon', resolvedWeaponType, activeBlueprint.bespokeTemplateId, activeBlueprint.tierIndex)"
              alt=""
              aria-hidden="true"
              class="craft-mini-icon"
            />
            <span>{{ tr(WEAPON_LABEL_KEYS[resolvedWeaponType]) }}</span>
          </div>
        </div>
      </div>

      <div class="craft-group">
        <span class="craft-lbl">
          {{ tr('v3.forge.craft.mineralLabel', { qty: mineralRequiredQty }) }}
        </span>
        <WuxiaDropdownButton
          :model-value="selectedMineralId"
          :options="mineralDropdownOptions"
          :label="tr('v3.forge.craft.mineralNone')"
          placement="up"
          list-width="match"
          select-test-id="forge-craft-mineral-select"
          @update:model-value="(val) => { selectedMineralId = val as PreciousMineralId | '' }"
        />
        <div v-if="selectedMineralPreview" class="craft-passive-box" data-testid="forge-craft-mineral-desc">
          <span v-if="selectedMineralPreview.pianxiang">
            <WuxiaRichText :text="tr('equipment.tooltip.mineralPianxiangLabel', { nature: tr(`v3.pianxiang.${selectedMineralPreview.pianxiang}`) })" />
            +{{ selectedMineralPreview.pianxiangVal }}
          </span>
          <span v-for="row in selectedMineralPreview.statRows" :key="row.statKey">
            <WuxiaRichText :literal="row.statKey === 'maxMp'" :text="formatV3StatRichText(tr, row.statKey)" /> {{ formatV3StatValue(row.statKey, row.kind, row.value) }}
          </span>
          <span v-if="selectedMineralPreview.grantsHeavyCritSource">
            {{ tr('equipment.tooltip.mineralHeavyCritGrant') }}
          </span>
        </div>
      </div>
    </WuxiaCard>

    <WuxiaCard as="aside" :title="tr('v3.forge.craft.recipeTitle')" class="craft-card">
      <div class="craft-preview-banner">
        <img
          :src="craftPreviewIcon"
          alt=""
          aria-hidden="true"
          class="craft-preview-thumb"
        />
        <div class="craft-preview-meta">
          <strong class="craft-preview-name">
            {{ tr(`equipment.slots.${resolvedSlot}`) }}
            <template v-if="resolvedWeaponType">
              &middot; {{ tr(WEAPON_LABEL_KEYS[resolvedWeaponType]) }}
            </template>
          </strong>
          <span class="craft-preview-realm">
            {{ tr(`realms.${activeBlueprint.realmId}`) }} &middot; {{ tr(activeBlueprint.nameKey) }}
          </span>
        </div>
      </div>

      <div class="craft-costs">
        <div class="cost-row" :class="{ 'is-short': ownedBlueprintCount < 1 }" data-testid="forge-craft-bp-cost-row">
          <span class="craft-btn-inner">
            <img
              v-if="resolveItemIconUrlById(activeBlueprint.blueprintId)"
              :src="resolveItemIconUrlById(activeBlueprint.blueprintId)!"
              alt=""
              aria-hidden="true"
              class="craft-mini-icon"
            />
            {{ tr(activeBlueprint.nameKey) }}
          </span>
          <strong>{{ ownedBlueprintCount }} / 1</strong>
        </div>
        <div
          class="cost-row"
          :class="{ 'is-short': congTuongScore < activeRecipe.minCongTuongScore }"
        >
          <span>{{ tr('v3.forge.craft.minScoreLabel') }}</span>
          <strong>{{ congTuongScore }} / {{ activeRecipe.minCongTuongScore }}</strong>
        </div>
        <div
          class="cost-row"
          :class="{ 'is-short': availableActivityEnergy < activeRecipe.activityEnergyCost }"
        >
          <span>{{ tr('v3.forge.craft.activityEnergyLabel') }}</span>
          <strong>{{ availableActivityEnergy }} / {{ activeRecipe.activityEnergyCost }}</strong>
        </div>
        <div class="cost-row" :class="{ 'is-short': equipment.silver < silverCost }">
          <span>{{ tr('jianghu.rewards.silver') }}</span>
          <strong>{{ Math.floor(equipment.silver) }} / {{ silverCost }}</strong>
        </div>
        <div
          v-for="mat in materialRows"
          :key="mat.matId"
          class="cost-row"
          :class="{ 'is-short': !mat.enough }"
        >
          <span class="craft-btn-inner">
            <img
              v-if="resolveItemIconUrlById(mat.matId)"
              :src="resolveItemIconUrlById(mat.matId)!"
              alt=""
              aria-hidden="true"
              class="craft-mini-icon"
            />
            {{ mat.label }}
          </span>
          <strong>{{ mat.owned }} / {{ mat.required }}</strong>
        </div>
        <div
          v-if="selectedMineralOption"
          class="cost-row"
          :class="{ 'is-short': selectedMineralOption.owned < mineralRequiredQty }"
          data-testid="forge-craft-mineral-cost-row"
        >
          <span class="craft-btn-inner">
            <img
              v-if="resolveItemIconUrlById(selectedMineralOption.mineralId)"
              :src="resolveItemIconUrlById(selectedMineralOption.mineralId)!"
              alt=""
              aria-hidden="true"
              class="craft-mini-icon"
            />
            {{ selectedMineralOption.label }}
          </span>
          <strong>{{ selectedMineralOption.owned }} / {{ mineralRequiredQty }}</strong>
        </div>
      </div>

      <div class="craft-exp-pill" data-testid="forge-craft-exp-pill">
        {{ tr('v3.forge.craft.expRewardHint', { exp: activeRecipe.congTuongExpGain }) }}
      </div>

      <WuxiaActionButton
        class="craft-cta"
        :filter-art="false"
        :gold="isReadyToForge"
        :disabled="!isReadyToForge"
        data-testid="btn-forge-craft-equipment"
        @click="triggerForge"
      >
        {{ tr('v3.forge.craft.forgeBtn') }}
      </WuxiaActionButton>
    </WuxiaCard>

    <CongTuongForgeModal
      v-if="forgeModalOpen"
      :slot-label="tr(`equipment.slots.${resolvedSlot}`)"
      :realm-label="tr(`realms.${activeBlueprint.realmId}`)"
      @close="forgeModalOpen = false"
      @complete="handleForgeModalComplete"
    />
  </div>
</template>

<style scoped>
.craft-grid { display: grid; grid-template-columns: 1.35fr 1fr; gap: 10px; min-height: 360px; }
.craft-card.wx-card { display: flex; flex-direction: column; gap: 12px; min-height: 0; }
.craft-select-card.wx-card { clip-path: none; z-index: 2; }
.craft-group { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.craft-row-2col { display: grid; grid-template-columns: repeat(auto-fit, minmax(176px, 1fr)); gap: 10px; align-items: start; }
.craft-lbl { font-size: 11.5px; font-weight: 700; color: #f1dca3; }
.craft-readonly-tag {
  display: inline-flex; align-items: center; gap: 7px; height: 36px; padding: 0 11px;
  border-radius: 5px; border: 1px solid rgba(196, 158, 86, 0.42); background: rgba(13, 19, 15, 0.85);
  color: #f2e3c2; font-size: 13px; font-weight: 700;
}
.craft-btn-inner { display: inline-flex; align-items: center; gap: 5px; }
.craft-mini-icon { width: 16px; height: 16px; object-fit: contain; flex-shrink: 0; }
.craft-passive-box {
  display: flex; flex-direction: column; gap: 3px; padding: 6px 8px; border-radius: 5px;
  border: 1px solid rgba(70, 181, 147, 0.35); background: rgba(16, 36, 28, 0.72);
  font-size: 11px; color: #96f0d5; line-height: 1.4;
}
.craft-preview-banner {
  display: flex; align-items: center; gap: 10px; padding: 7px 10px; border-radius: 6px;
  border: 1px solid rgba(212, 175, 94, 0.45); background: rgba(14, 19, 16, 0.88);
}
.craft-preview-thumb {
  width: 44px; height: 44px; object-fit: contain; flex-shrink: 0; border-radius: 5px;
  border: 1px solid rgba(212, 175, 94, 0.4); background: rgba(24, 28, 26, 0.9); padding: 2px;
}
.craft-preview-meta { display: flex; flex-direction: column; gap: 2px; }
.craft-preview-name { font-size: 13px; color: #fff1cc; }
.craft-preview-realm { font-size: 11px; color: #cbbba0; }
.craft-assist-desc { margin: 2px 0 0; font-size: 11px; color: #96f0d5; line-height: 1.4; }
.craft-costs {
  display: flex; flex-direction: column; gap: 6px; padding: 9px 10px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.35); background: rgba(12, 17, 14, 0.85); font-size: 12px;
}
.cost-row { display: flex; justify-content: space-between; align-items: center; color: #d5f2e4; }
.cost-row.is-short { color: #f69d8b; }
.craft-exp-pill {
  padding: 6px 10px; border-radius: 6px; border: 1px solid #46b593;
  background: rgba(34, 96, 76, 0.25); color: #96f0d5; font-size: 12px; font-weight: 700; text-align: center;
}
.craft-cta { width: 100%; margin-top: auto; }
</style>
