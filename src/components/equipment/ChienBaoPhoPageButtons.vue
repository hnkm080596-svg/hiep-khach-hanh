<script setup lang="ts">
// Compact 3-button Chien Bao Pho switcher inside EquipmentPaperdoll ([1][2][3], no caption).
import { computed, onBeforeUnmount, onDeactivated, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ConfirmModal from '@/components/common/ConfirmModal.vue'
import { pushSystemNotification } from '@/composables/useSystemNotification'
import { useTooltip, type WuxiaTooltipPayload } from '@/composables/useTooltip'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import {
  getChienBaoPhoPageStatuses,
  type ChienBaoPhoPageDescriptor,
} from '@/core/equipment/ChienBaoPhoSystem'
import { wuxiaControlUrl } from '@/ui/wuxiaChrome'

const props = withDefaults(
  defineProps<{
    equipment: EquipmentSlice
    v3Contracts?: V3OwnerUiContractsBundle | null
  }>(),
  {
    v3Contracts: null,
  },
)

const emit = defineEmits<{
  (e: 'switchEquipmentPage', pageIndex: number): void
  (e: 'unlockEquipmentPage'): void
}>()

const { t, te } = useI18n()
const { showTooltip, hideTooltip } = useTooltip()
const coinIconUrl = wuxiaControlUrl('resource-coin-v1')
const pendingUnlockPage = ref<ChienBaoPhoPageDescriptor | null>(null)

function tr(key: string, params?: Record<string, string | number>): string {
  return te(key) ? (params ? t(key, params) : t(key)) : key
}

const selfStats = computed(() => props.v3Contracts?.automaticRealm?.selfStats)
const pageDescriptors = computed(() =>
  getChienBaoPhoPageStatuses(
    props.equipment,
    selfStats.value ? { genGu: selfStats.value.genGu, tiLi: selfStats.value.tiLi } : undefined,
  ),
)

function formatSilver(amount: number): string {
  return amount.toLocaleString('en-US')
}

function getButtonClass(status: ChienBaoPhoPageDescriptor['status']): string {
  if (status === 'active') return 'is-active'
  if (status === 'unlocked') return 'is-unlocked'
  if (status === 'unlockable') return 'is-unlockable'
  return 'is-locked-ineligible'
}

function resolveIneligibleMessage(desc: ChienBaoPhoPageDescriptor): string {
  if (!desc.requirementMet) {
    if (desc.requiredTiLiOrGenGu) {
      return tr('equipment.chienBaoPho.statReqOrHint', {
        need: desc.requiredGenGu,
        genGu: desc.currentGenGu,
        tiLi: desc.currentTiLi,
      })
    }
    return tr('equipment.chienBaoPho.statReqGenGuHint', {
      need: desc.requiredGenGu,
      genGu: desc.currentGenGu,
    })
  }
  return tr('equipment.chienBaoPho.prereqPreviousHint', {
    prev: desc.pageIndex,
    num: desc.pageNumber,
  })
}

function buildTooltipPayload(desc: ChienBaoPhoPageDescriptor): WuxiaTooltipPayload {
  const title = tr('equipment.chienBaoPho.pageTab', { num: desc.pageNumber })
  if (desc.status === 'active') {
    return {
      title,
      description: tr('equipment.chienBaoPho.activeTooltip', { num: desc.pageNumber }),
      maxWidthPx: 260,
    }
  }
  if (desc.status === 'unlocked') {
    return {
      title,
      description: tr('equipment.chienBaoPho.switchTooltip', { num: desc.pageNumber }),
      maxWidthPx: 260,
    }
  }
  if (desc.status === 'unlockable') {
    const costStr = formatSilver(desc.silverCost)
    return {
      title,
      description: tr('equipment.chienBaoPho.unlockHint', {
        num: desc.pageNumber,
        cost: costStr,
      }),
      resources: [
        {
          label: tr('equipment.silverUnit'),
          have: props.equipment.silver,
          need: desc.silverCost,
          iconUrl: coinIconUrl,
          met: props.equipment.silver >= desc.silverCost,
        },
      ],
      maxWidthPx: 270,
    }
  }
  return {
    title,
    description: resolveIneligibleMessage(desc),
    maxWidthPx: 270,
  }
}

function onButtonHover(event: MouseEvent, desc: ChienBaoPhoPageDescriptor): void {
  const el = event.currentTarget as HTMLElement | null
  if (!el) return
  showTooltip(el, buildTooltipPayload(desc))
}

function onButtonClick(desc: ChienBaoPhoPageDescriptor): void {
  hideTooltip()
  if (desc.status === 'active') return
  if (desc.status === 'unlocked') {
    emit('switchEquipmentPage', desc.pageIndex)
    return
  }
  if (desc.status === 'unlockable') {
    pendingUnlockPage.value = desc
    return
  }
  pushSystemNotification(resolveIneligibleMessage(desc), 'info')
}

function confirmUnlock(): void {
  if (!pendingUnlockPage.value) return
  pendingUnlockPage.value = null
  emit('unlockEquipmentPage')
}

function cancelUnlock(): void {
  pendingUnlockPage.value = null
}

const confirmTitle = computed(() =>
  pendingUnlockPage.value
    ? tr('equipment.chienBaoPho.confirmUnlockTitle', { num: pendingUnlockPage.value.pageNumber })
    : '',
)

const confirmMessage = computed(() =>
  pendingUnlockPage.value
    ? tr('equipment.chienBaoPho.confirmUnlockMessage', {
        num: pendingUnlockPage.value.pageNumber,
        cost: formatSilver(pendingUnlockPage.value.silverCost),
      })
    : '',
)

const canAffordPendingUnlock = computed(() =>
  Boolean(pendingUnlockPage.value && props.equipment.silver >= pendingUnlockPage.value.silverCost),
)

const confirmBullets = computed(() => {
  if (!pendingUnlockPage.value) return []
  const bullets = [
    tr('equipment.chienBaoPho.confirmUnlockCostBullet', {
      cost: formatSilver(pendingUnlockPage.value.silverCost),
    }),
    tr('equipment.chienBaoPho.confirmUnlockBalanceBullet', {
      silver: formatSilver(props.equipment.silver),
    }),
  ]
  if (!canAffordPendingUnlock.value) {
    bullets.push(tr('equipment.chienBaoPho.confirmInsufficientBullet'))
  }
  return bullets
})

onDeactivated(() => {
  hideTooltip()
  pendingUnlockPage.value = null
})

onBeforeUnmount(() => {
  hideTooltip()
  pendingUnlockPage.value = null
})
</script>

<template>
  <div class="cbp-btn-row" data-testid="chien-bao-pho-buttons" role="group" :aria-label="tr('equipment.chienBaoPho.title')">
    <button
      v-for="desc in pageDescriptors"
      :key="desc.pageIndex"
      type="button"
      class="cbp-num-btn"
      :class="getButtonClass(desc.status)"
      :data-testid="`btn-equip-page-${desc.pageIndex}`"
      :data-state="desc.status"
      :aria-pressed="desc.status === 'active'"
      :aria-disabled="desc.status === 'locked_ineligible' ? 'true' : undefined"
      @mouseenter="onButtonHover($event, desc)"
      @mouseleave="hideTooltip"
      @click="onButtonClick(desc)"
    >
      {{ desc.pageNumber }}
    </button>

    <Teleport to="body">
      <ConfirmModal
        :open="pendingUnlockPage !== null"
        :title="confirmTitle"
        :message="confirmMessage"
        :bullet-items="confirmBullets"
        :confirm-label="tr('equipment.chienBaoPho.confirmUnlockBtn')"
        :cancel-label="tr('equipment.chienBaoPho.cancelBtn')"
        :z-index="140"
        @confirm="confirmUnlock"
        @cancel="cancelUnlock"
      />
    </Teleport>
  </div>
</template>

<style scoped>
.cbp-btn-row {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.cbp-num-btn {
  width: 28px;
  height: 28px;
  padding: 0;
  border-radius: 5px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-family: var(--hk-font-ui);
  font-size: 13px;
  font-weight: 800;
  line-height: 1;
  cursor: pointer;
  transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.12s ease, background 0.12s ease;
}

.cbp-num-btn.is-active {
  background: linear-gradient(180deg, #f3d689 0%, #cf9d3d 100%);
  border: 1.5px solid #6e450a;
  color: #2b1806;
  box-shadow: 0 0 0 1px rgba(255, 240, 190, 0.55) inset, 0 2px 5px rgba(58, 36, 9, 0.28);
}

.cbp-num-btn.is-unlocked {
  background: linear-gradient(180deg, #faf1db 0%, #e4d2a8 100%);
  border: 1px solid #967236;
  color: #3a2a14;
  box-shadow: 0 1px 2px rgba(40, 26, 8, 0.16);
}

.cbp-num-btn.is-unlocked:hover {
  border-color: #6b4712;
  background: linear-gradient(180deg, #fff6df 0%, #ecdab0 100%);
  transform: translateY(-1px);
}

.cbp-num-btn.is-unlockable {
  background: linear-gradient(180deg, #2d302b 0%, #191c18 100%);
  border: 1.5px solid #9e7e42;
  color: #e9cc84;
  box-shadow: 0 1px 4px rgba(0, 0, 0, 0.42);
}

.cbp-num-btn.is-unlockable:hover {
  border-color: #d8af5a;
  color: #fff0be;
  transform: translateY(-1px);
}

.cbp-num-btn.is-locked-ineligible {
  background: #aba69d;
  border: 1px solid #7d7870;
  color: #545049;
  opacity: 0.72;
  cursor: not-allowed;
}
</style>
