<script setup lang="ts">
// Owner-designed 3-column Huyen Kim Vo Hoc panel (Items 16-19 & 22-VoHoc):
// Left: Filtered SlotView Library | Center: Square Diamond Stage + Progression Card | Right: Noi Thi Inspector.
import { getActivePinia } from 'pinia'
import { computed, onActivated, onDeactivated, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { pushSystemNotification, watchSystemNotification } from '@/composables/useSystemNotification'
import type { ProgressionSlice } from '@/core/contracts/progression'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { SkillSlotKey } from '@/core/xinfa/XinfaContracts'
import { useAuthSettingsStore } from '@/stores/authSettingsStore'
import { useWorldHudStore } from '@/stores/worldHudStore'
import VoHocDiamondStage from './VoHocDiamondStage.vue'
import VoHocSkillInspector from './VoHocSkillInspector.vue'
import VoHocSkillLibrary from './VoHocSkillLibrary.vue'
import VoHocSkillProgressionCard from './VoHocSkillProgressionCard.vue'
import {
  buildVoHocPanelViewModel,
  type VoHocInteractionMode,
  type VoHocPianxiangFilter,
  type VoHocRoleFilter,
  type VoHocWeaponFilter,
} from './voHocViewModel'

const props = withDefaults(
  defineProps<{
    progression?: ProgressionSlice | null
    equippedCombatKitId?: string
    v3Contracts?: V3OwnerUiContractsBundle | null
    v3ActionError?: string | null
    v3ActionErrorSeq?: number
    inCombat?: boolean
  }>(),
  {
    progression: null,
    equippedCombatKitId: undefined,
    v3Contracts: null,
    v3ActionError: null,
    v3ActionErrorSeq: 0,
    inCombat: undefined,
  },
)

const emit = defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
}>()

const { t, te } = useI18n()
const piniaActive = Boolean(getActivePinia())
const authSettings = piniaActive ? useAuthSettingsStore() : null
const hudStore = piniaActive ? useWorldHudStore() : null

const selectedSlotKey = ref<SkillSlotKey | null>(null)
const selectedSkillId = ref<string | null>(null)
const interactionMode = ref<VoHocInteractionMode>('idle')
const draggingSkillId = ref<string | null>(null)

const roleFilter = ref<VoHocRoleFilter>('all')
const pianxiangFilter = ref<VoHocPianxiangFilter>('all')
const weaponFilter = ref<VoHocWeaponFilter>('all')
const onlyMatchingWeapon = ref(false)

const isInCombat = computed(() =>
  props.inCombat !== undefined ? props.inCombat : Boolean(hudStore?.isInCombat),
)

const vm = computed(() =>
  buildVoHocPanelViewModel({
    v3Contracts: props.v3Contracts,
    progression: props.progression,
    equippedCombatKitId: props.equippedCombatKitId,
    selectedSlotKey: selectedSlotKey.value,
    selectedSkillId: selectedSkillId.value,
    roleFilter: roleFilter.value,
    pianxiangFilter: pianxiangFilter.value,
    weaponFilter: weaponFilter.value,
    onlyMatchingWeapon: onlyMatchingWeapon.value,
    controlScheme: authSettings?.controlScheme ?? 'mouse_keyboard',
  }),
)

const draggingSlotRole = computed<SkillSlotKey | null>(() => {
  if (!draggingSkillId.value) return null
  return vm.value.learnedSkills.find((s) => s.skillId === draggingSkillId.value)?.slotRole ?? null
})

watch(
  () => vm.value.learnedSkills,
  (list) => {
    if (selectedSkillId.value && !list.some((s) => s.skillId === selectedSkillId.value)) {
      selectedSkillId.value = null
      if (interactionMode.value === 'skill_first') interactionMode.value = 'idle'
    }
  },
)

const resolvedError = computed(() => {
  if (!props.v3ActionError) return null
  const key = `v3.voHoc.errors.${props.v3ActionError}`
  return te(key) ? t(key) : t('v3.voHoc.errors.unknown_error')
})
watchSystemNotification(resolvedError, 'error', () => props.v3ActionErrorSeq ?? 0)

function clearSelection(): void {
  selectedSlotKey.value = null
  selectedSkillId.value = null
  interactionMode.value = 'idle'
  draggingSkillId.value = null
}

function guardNotInCombat(): boolean {
  if (!isInCombat.value) return true
  const msg = te('v3.voHoc.errors.blocked_in_combat')
    ? t('v3.voHoc.errors.blocked_in_combat')
    : 'Đang trong giao tranh, không thể thay đổi võ học!'
  pushSystemNotification(msg, 'error')
  return false
}

function handleSelectSlot(slotKey: SkillSlotKey): void {
  const slotSkill = vm.value.diamondSlots.find((s) => s.meta.slotKey === slotKey)?.skill ?? null
  const activeSkill = vm.value.selectedSkill
  if (
    interactionMode.value === 'skill_first' &&
    activeSkill &&
    (slotKey === 'slot1' || slotKey === 'slot3') &&
    activeSkill.slotRole === slotKey &&
    activeSkill.isLearned &&
    !activeSkill.sectLocked &&
    (activeSkill.equippedInSlot !== slotKey || activeSkill.isStarterFallback)
  ) {
    handleEquipSkill(slotKey, activeSkill.skillId)
    return
  }

  if (interactionMode.value === 'slot_first' && selectedSlotKey.value === slotKey) {
    clearSelection()
    return
  }

  selectedSlotKey.value = slotKey
  interactionMode.value = 'slot_first'
  selectedSkillId.value = slotSkill ? slotSkill.skillId : null
}

function handleSelectSkill(skillId: string): void {
  const item = vm.value.learnedSkills.find((s) => s.skillId === skillId)
  if (!item) return
  if (
    interactionMode.value === 'slot_first' &&
    (selectedSlotKey.value === 'slot1' || selectedSlotKey.value === 'slot3') &&
    item.slotRole === selectedSlotKey.value &&
    item.isLearned &&
    !item.sectLocked
  ) {
    handleEquipSkill(selectedSlotKey.value, skillId)
    return
  }
  selectedSlotKey.value = null
  selectedSkillId.value = skillId
  interactionMode.value = 'skill_first'
}

function handleEquipSkill(slotKey: SkillSlotKey, skillId: string): void {
  if (slotKey !== 'slot1' && slotKey !== 'slot3') return
  if (!guardNotInCombat()) return
  selectedSlotKey.value = null
  selectedSkillId.value = skillId
  interactionMode.value = 'idle'
  emit('v3Action', { kind: 'xinfa_v3.equip_skill', slotKey, skillId })
}

function handleUnequipSlot(slotKey: SkillSlotKey): void {
  if (slotKey !== 'slot1' && slotKey !== 'slot3') return
  if (!guardNotInCombat()) return
  clearSelection()
  emit('v3Action', { kind: 'xinfa_v3.equip_skill', slotKey, skillId: null })
}

function handleDropSkill(slotKey: SkillSlotKey, skillId: string): void {
  draggingSkillId.value = null
  const item = vm.value.learnedSkills.find((s) => s.skillId === skillId)
  if (!item || !item.isLearned || item.sectLocked) return
  if ((slotKey !== 'slot1' && slotKey !== 'slot3') || item.slotRole !== slotKey) {
    const msg = te('v3.voHoc.errors.slot_role_mismatch')
      ? t('v3.voHoc.errors.slot_role_mismatch')
      : 'Chiêu thức không đúng loại của ô này.'
    pushSystemNotification(msg, 'warning')
    return
  }
  handleEquipSkill(slotKey, skillId)
}

function handleUpgradeBasicSkill(skillId: string): void {
  emit('v3Action', { kind: 'xinfa_v3.upgrade_basic_skill', skillId })
}

function handleChangeRoleFilter(value: VoHocRoleFilter): void {
  roleFilter.value = value
  clearSelection()
}

function handleChangePianxiangFilter(value: VoHocPianxiangFilter): void {
  pianxiangFilter.value = value
  clearSelection()
}

function handleChangeWeaponFilter(value: VoHocWeaponFilter): void {
  weaponFilter.value = value
  clearSelection()
}

function handleChangeOnlyMatchingWeapon(value: boolean): void {
  onlyMatchingWeapon.value = value
  clearSelection()
}

function handleResetFilters(): void {
  roleFilter.value = 'all'
  pianxiangFilter.value = 'all'
  weaponFilter.value = 'all'
  onlyMatchingWeapon.value = false
  clearSelection()
}

onActivated(clearSelection)
onDeactivated(clearSelection)
</script>

<template>
  <section class="vh-shell" data-testid="martial-arts-panel" @click.self="clearSelection">
    <div class="vh-grid" @click.self="clearSelection">
      <VoHocSkillLibrary
        :skills="vm.filteredSkills"
        :total-count="vm.learnedSkills.length"
        :selected-skill-id="vm.selectedSkill?.skillId ?? null"
        :role-filter="roleFilter"
        :pianxiang-filter="pianxiangFilter"
        :weapon-filter="weaponFilter"
        :only-matching-weapon="onlyMatchingWeapon"
        :interaction-mode="interactionMode"
        :active-slot-key="selectedSlotKey"
        @select-skill="handleSelectSkill"
        @equip-skill="handleEquipSkill"
        @drag-skill-start="(id) => { draggingSkillId = id }"
        @drag-skill-end="() => { draggingSkillId = null }"
        @update:role-filter="handleChangeRoleFilter"
        @update:pianxiang-filter="handleChangePianxiangFilter"
        @update:weapon-filter="handleChangeWeaponFilter"
        @update:only-matching-weapon="handleChangeOnlyMatchingWeapon"
        @reset-filters="handleResetFilters"
      />

      <div class="vh-center-col" data-testid="vohoc-center-col" @click.self="clearSelection">
        <VoHocDiamondStage
          :held-weapon="vm.heldWeapon"
          :main-pianxiang="vm.mainPianxiang"
          :global-exchange-active="vm.globalExchangeActive"
          :diamond-slots="vm.diamondSlots"
          :selected-slot-key="selectedSlotKey"
          :interaction-mode="interactionMode"
          :selected-skill="vm.selectedSkill"
          :dragging-skill-id="draggingSkillId"
          :dragging-slot-role="draggingSlotRole"
          :in-combat="isInCombat"
          @select-slot="handleSelectSlot"
          @equip-skill="handleEquipSkill"
          @unequip-skill="handleUnequipSlot"
          @drop-skill="handleDropSkill"
          @clear-selection="clearSelection"
        />

        <VoHocSkillProgressionCard
          :skill="vm.selectedSkill"
          :jingjie-tiers="vm.jingjieTiers"
          @upgrade-basic-skill="handleUpgradeBasicSkill"
        />
      </div>

      <VoHocSkillInspector
        :skill="vm.selectedSkill"
        :held-weapon="vm.heldWeapon"
        :main-pianxiang="vm.mainPianxiang"
        :selected-slot-key="selectedSlotKey"
        :jingjie-tiers="vm.jingjieTiers"
        :control-scheme="authSettings?.controlScheme ?? 'mouse_keyboard'"
      />
    </div>
  </section>
</template>

<style scoped>
.vh-shell {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 6px;
  height: 100%;
  min-height: 0;
  padding-top: 2px;
  color: #f3e4c4;
}

.vh-grid {
  flex: 1 1 auto;
  min-height: 0;
  display: grid;
  grid-template-columns: minmax(0, 320fr) minmax(0, 340fr) minmax(0, 348fr);
  gap: 12px;
}

.vh-center-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  min-height: 0;
  height: 100%;
}

@container (max-width: 760px) {
  .vh-grid {
    grid-template-columns: 1fr;
    overflow-y: auto;
    scrollbar-width: none;
    padding-bottom: 6px;
  }
  .vh-grid::-webkit-scrollbar {
    display: none;
  }
  .vh-center-col {
    height: auto;
  }
  .vh-center-col :deep(.vh-parchment-stage) {
    width: min(100%, 342px);
    margin-inline: auto;
  }
}
</style>
