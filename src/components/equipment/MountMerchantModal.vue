<script setup lang="ts">
// Ma Phu (Thuong Nhan Buon Ngua) linear Mount Upgrade modal/embedded panel (Tier 1..10, v3.2 #17).
// Available in safe towns (town_gia_hung, town_lac_duong, town_hac_thuy); blocked in combat.
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import WuxiaActionButton from '@/components/common/WuxiaActionButton.vue'
import WuxiaButton from '@/components/common/WuxiaButton.vue'
import WuxiaCard from '@/components/common/WuxiaCard.vue'
import WuxiaHelpButton from '@/components/common/WuxiaHelpButton.vue'
import type { EquipmentSlice } from '@/core/contracts/equipment'
import {
  getMountTierDef,
  getNextMountUpgradeDef,
  isBeastMountSpecies,
  isMountMerchantTown,
  MAX_MOUNT_TIER,
  MOUNT_BEAST_CATALOG,
  MOUNT_TIER_CATALOG,
  resolveActiveMountCompanionDef,
  resolveMountState,
  type MountSpeciesKind,
} from '@/core/equipment/MountUpgradeSystem'
import { buildStandaloneModalHelpTooltip } from '@/ui/panelHelpTooltips'
import { resolveItemIconUrlById, resolveMountIconUrl } from '@/ui/wuxiaItemIcons'

const props = defineProps<{
  equipment: EquipmentSlice
  currentZoneId?: string
  embedded?: boolean
}>()

const emit = defineEmits<{
  (e: 'upgradeMount'): void
  (e: 'selectMount', mountId: string): void
  (e: 'guideZone', zoneId: string): void
  (e: 'close'): void
}>()

const { t, te } = useI18n()
const tr = (key: string, params?: Record<string, string | number>) =>
  te(key) ? (params ? t(key, params) : t(key)) : key
const mountHelpTooltip = computed(() => buildStandaloneModalHelpTooltip('mount_merchant', tr))

const mountState = computed(() => resolveMountState(props.equipment))
const currentDef = computed(() => getMountTierDef(mountState.value.tier))
const activeCompanion = computed(() =>
  resolveActiveMountCompanionDef(mountState.value.tier, mountState.value.mountId),
)
const nextDef = computed(() => getNextMountUpgradeDef(props.equipment))
const nextBeastDef = computed(() =>
  nextDef.value ? (MOUNT_BEAST_CATALOG.find((b) => b.unlockTier === nextDef.value!.tier) ?? null) : null,
)
const inSafeMountTown = computed(() => isMountMerchantTown(props.currentZoneId))
const activeTab = ref<MountSpeciesKind>(
  isBeastMountSpecies(props.equipment.mountState?.mountId) ? 'beast' : 'horse',
)
watch(() => props.equipment.mountState?.mountId, (id) => {
  if (id) activeTab.value = isBeastMountSpecies(id) ? 'beast' : 'horse'
})

const ladderRows = computed(() => {
  const tier = mountState.value.tier
  const eqId = activeCompanion.value?.mountId ?? null
  if (activeTab.value === 'beast') {
    return MOUNT_BEAST_CATALOG.map((b) => ({
      tier: b.unlockTier,
      mountId: b.mountId,
      nameKey: b.nameKey,
      speedPct: Math.round((getMountTierDef(b.unlockTier)?.moveSpeedBonus ?? 0) * 100),
      isOwned: tier >= b.unlockTier,
      isEquipped: tier >= b.unlockTier && eqId === b.mountId,
      isNext: tier + 1 === b.unlockTier,
    }))
  }
  return MOUNT_TIER_CATALOG.map((h) => ({
    tier: h.tier,
    mountId: h.mountId,
    nameKey: h.nameKey,
    speedPct: Math.round(h.moveSpeedBonus * 100),
    isOwned: tier >= h.tier,
    isEquipped: tier >= h.tier && eqId === h.mountId,
    isNext: tier + 1 === h.tier,
  }))
})

const materialRows = computed(() => {
  const target = nextDef.value
  if (!target) return []
  return Object.entries(target.materialCosts).map(([matId, required]) => {
    const owned = props.equipment.materials[matId] ?? 0
    return { matId, label: tr(`materials.${matId}`), owned, required, enough: owned >= required }
  })
})

const canAffordNext = computed(() => {
  const target = nextDef.value
  if (!target || !inSafeMountTown.value || props.equipment.silver < target.silverCost) return false
  return materialRows.value.every((row) => row.enough)
})
</script>

<template>
  <section
    class="ma-phu-panel"
    :class="{ 'is-modal': !embedded }"
    data-testid="mount-merchant-modal"
  >
    <header v-if="!embedded" class="ma-phu-head">
      <div>
        <h2 class="ma-phu-title">{{ tr('equipment.mounts.ui.title') }}</h2>
      </div>
      <div class="ma-phu-head-right">
        <span class="ma-phu-silver">{{ tr('equipment.silverLabel', { silver: Math.floor(equipment.silver) }) }}</span>
        <WuxiaHelpButton :tooltip="mountHelpTooltip" variant="paper" test-id="mount-merchant-help-btn" />
        <WuxiaButton variant="secondary" size="sm" data-testid="btn-close-ma-phu" @click="emit('close')">
          {{ tr('hud.m2.close') }}
        </WuxiaButton>
      </div>
    </header>

    <div v-if="!inSafeMountTown" class="ma-phu-town-warn" data-testid="ma-phu-town-warning">
      <span>{{ tr('equipment.mounts.ui.townRequiredHint') }}</span>
      <WuxiaButton
        variant="secondary"
        size="sm"
        data-testid="btn-guide-ma-phu-town"
        @click="emit('guideZone', 'town_gia_hung')"
      >
        {{ tr('world.giaHungTown') }}
      </WuxiaButton>
    </div>

    <div class="ma-phu-grid">
      <WuxiaCard as="section" :title="tr('equipment.mounts.ui.currentCardTitle')" class="ma-phu-card">
        <template v-if="currentDef && activeCompanion">
          <div class="ma-phu-badge-row">
            <div class="ma-phu-title-lead">
              <img
                :src="resolveMountIconUrl(activeCompanion.mountId, currentDef.tier)"
                alt=""
                aria-hidden="true"
                class="ma-phu-hero-thumb"
              />
              <strong class="ma-phu-name" data-testid="ma-phu-current-name">
                {{ tr('equipment.mounts.ui.tierTitle', { tier: currentDef.tier, name: tr(activeCompanion.nameKey) }) }}
              </strong>
            </div>
            <span class="ma-phu-speed-pill" data-testid="ma-phu-current-speed">
              +{{ Math.round(currentDef.moveSpeedBonus * 100) }}% {{ tr('v3.equipment.statLabels.mountMoveSpeedBonus') }}
            </span>
          </div>
          <p class="ma-phu-lore">{{ tr(activeCompanion.flavorKey) }}</p>
        </template>
        <template v-else>
          <strong class="ma-phu-name" data-testid="ma-phu-current-name">{{ tr('equipment.mounts.ui.noMountTitle') }}</strong>
          <p class="ma-phu-lore">{{ tr('equipment.mounts.ui.noMountDesc') }}</p>
        </template>

        <div class="ma-phu-species-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="ma-phu-tab-btn"
            :class="{ 'is-active': activeTab === 'horse' }"
            :aria-selected="activeTab === 'horse'"
            data-testid="tab-mount-horses"
            @click="activeTab = 'horse'"
          >
            {{ tr('equipment.mounts.ui.tabWarhorses') }}
          </button>
          <button
            type="button"
            role="tab"
            class="ma-phu-tab-btn"
            :class="{ 'is-active': activeTab === 'beast' }"
            :aria-selected="activeTab === 'beast'"
            data-testid="tab-mount-beasts"
            @click="activeTab = 'beast'"
          >
            {{ tr('equipment.mounts.ui.tabBeasts') }}
          </button>
        </div>

        <p v-if="mountState.tier >= 1" class="ma-phu-switch-hint">
          {{ tr('equipment.mounts.ui.switchCompanionHint') }}
        </p>

        <div class="ma-phu-ladder" data-testid="ma-phu-tier-ladder">
          <button
            v-for="row in ladderRows"
            :key="row.mountId"
            type="button"
            class="ma-phu-step"
            :class="{
              'is-owned': row.isOwned,
              'is-current': row.isEquipped,
              'is-next': row.isNext,
            }"
            :disabled="!row.isOwned"
            :data-testid="`btn-select-mount-${row.mountId}`"
            @click="row.isOwned && !row.isEquipped && emit('selectMount', row.mountId)"
          >
            <img
              :src="resolveMountIconUrl(row.mountId, row.tier)"
              alt=""
              aria-hidden="true"
              class="ma-phu-step-thumb"
            />
            <span class="step-num">{{ tr('equipment.mounts.ui.tierShort', { tier: row.tier }) }}</span>
            <span class="step-name">{{ tr(row.nameKey) }}</span>
            <strong v-if="row.isEquipped" class="step-riding-tag">{{ tr('equipment.mounts.ui.equippedBadge') }}</strong>
            <strong v-else class="step-spd">+{{ row.speedPct }}%</strong>
          </button>
        </div>
      </WuxiaCard>

      <WuxiaCard as="aside" :title="tr('equipment.mounts.ui.upgradeCardTitle')" class="ma-phu-card">
        <template v-if="nextDef">
          <div class="ma-phu-next-head">
            <div class="ma-phu-title-lead">
              <img
                :src="resolveMountIconUrl(nextDef.mountId, nextDef.tier)"
                alt=""
                aria-hidden="true"
                class="ma-phu-hero-thumb"
              />
              <strong class="ma-phu-next-name" data-testid="ma-phu-next-name">
                {{ tr('equipment.mounts.ui.tierTitle', { tier: nextDef.tier, name: tr(nextDef.nameKey) }) }}
              </strong>
            </div>
            <span class="ma-phu-speed-pill">
              +{{ Math.round(nextDef.moveSpeedBonus * 100) }}% {{ tr('v3.equipment.statLabels.mountMoveSpeedBonus') }}
            </span>
          </div>
          <p class="ma-phu-lore">{{ tr(nextDef.flavorKey) }}</p>

          <div v-if="nextBeastDef" class="ma-phu-beast-unlock" data-testid="ma-phu-next-beast-unlock">
            <img
              :src="resolveMountIconUrl(nextBeastDef.mountId, nextBeastDef.unlockTier)"
              alt=""
              aria-hidden="true"
              class="ma-phu-beast-unlock-thumb"
            />
            <div class="ma-phu-beast-unlock-copy">
              <span class="ma-phu-beast-unlock-label">{{ tr('equipment.mounts.ui.unlocksBeastLabel') }}</span>
              <strong>{{ tr(nextBeastDef.nameKey) }}</strong>
            </div>
          </div>

          <div class="ma-phu-costs">
            <div class="cost-row" :class="{ 'is-short': equipment.silver < nextDef.silverCost }">
              <span>{{ tr('jianghu.rewards.silver') }}</span>
              <strong>{{ Math.floor(equipment.silver) }} / {{ nextDef.silverCost }}</strong>
            </div>
            <div
              v-for="mat in materialRows"
              :key="mat.matId"
              class="cost-row"
              :class="{ 'is-short': !mat.enough }"
            >
              <span class="ma-phu-cost-label">
                <img
                  v-if="resolveItemIconUrlById(mat.matId)"
                  :src="resolveItemIconUrlById(mat.matId)!"
                  alt=""
                  aria-hidden="true"
                  class="ma-phu-cost-thumb"
                />
                {{ mat.label }}
              </span>
              <strong>{{ mat.owned }} / {{ mat.required }}</strong>
            </div>
          </div>

          <WuxiaActionButton
            class="ma-phu-cta"
            :filter-art="false"
            :gold="canAffordNext"
            :disabled="!canAffordNext"
            data-testid="btn-upgrade-mount"
            @click="emit('upgradeMount')"
          >
            {{
              mountState.tier === 0
                ? tr('equipment.mounts.ui.acquireTier1Btn')
                : tr('equipment.mounts.ui.upgradeToTierBtn', { tier: nextDef.tier })
            }}
          </WuxiaActionButton>
        </template>
        <div v-else class="ma-phu-max" data-testid="ma-phu-max-tier">
          <strong>{{ tr('equipment.mounts.ui.maxTierTitle', { max: MAX_MOUNT_TIER }) }}</strong>
          <p class="ma-phu-lore">{{ tr('equipment.mounts.ui.maxTierDesc') }}</p>
        </div>
      </WuxiaCard>
    </div>
  </section>
</template>

<style scoped>
.ma-phu-panel { display: flex; flex-direction: column; gap: 10px; min-height: 0; }
.ma-phu-panel.is-modal {
  width: min(860px, 94vw); max-height: 82vh; overflow-y: auto; padding: 14px 16px;
  border-radius: 10px; border: 2px solid #b58d46; background: #f2e4c8; color: #302519;
  box-shadow: 0 20px 52px rgba(0, 0, 0, 0.65);
}
.ma-phu-head, .ma-phu-head-right, .ma-phu-badge-row, .ma-phu-next-head, .ma-phu-town-warn {
  display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap;
}
.ma-phu-title { margin: 0; font-size: 18px; color: #3a2711; }
.ma-phu-silver {
  padding: 3px 10px; border-radius: 999px; border: 1px solid #b28a43;
  background: rgba(244, 224, 174, 0.92); color: #5b3e11; font-size: 12px; font-weight: 700;
}
.ma-phu-town-warn {
  padding: 7px 11px; border-radius: 6px; border: 1px solid #b86734;
  background: rgba(184, 103, 52, 0.16); color: #6a2e0c; font-size: 12px; font-weight: 600;
}
.ma-phu-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 10px; min-height: 360px; }
.ma-phu-card.wx-card { display: flex; flex-direction: column; gap: 8px; min-height: 0; }
.ma-phu-title-lead { display: flex; align-items: center; gap: 8px; min-width: 0; }
.ma-phu-hero-thumb {
  width: 44px; height: 44px; object-fit: contain; flex-shrink: 0; border-radius: 6px;
  border: 1px solid rgba(212, 175, 94, 0.55); background: rgba(14, 19, 16, 0.88); padding: 2px;
}
.ma-phu-step-thumb { width: 22px; height: 22px; object-fit: contain; flex-shrink: 0; border-radius: 3px; }
.ma-phu-cost-label { display: inline-flex; align-items: center; gap: 5px; }
.ma-phu-cost-thumb { width: 18px; height: 18px; object-fit: contain; flex-shrink: 0; }
.ma-phu-name, .ma-phu-next-name { font-size: 15px; color: #f6e7c4; }
.ma-phu-speed-pill {
  padding: 2px 8px; border-radius: 999px; border: 1px solid #46b593;
  background: rgba(46, 128, 103, 0.25); color: #8eead0; font-size: 11.5px; font-weight: 700;
}
.ma-phu-lore { margin: 0; font-size: 12px; line-height: 1.45; color: #d6c5a3; }
.ma-phu-species-tabs { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; margin-top: 2px; }
.ma-phu-tab-btn {
  padding: 5px 10px; border-radius: 5px; border: 1px solid rgba(178, 138, 67, 0.42);
  background: rgba(14, 19, 16, 0.72); color: #cbb996; font-size: 12px; font-weight: 700; cursor: pointer;
}
.ma-phu-tab-btn.is-active { border-color: #f0c45a; background: rgba(74, 54, 22, 0.92); color: #fff2cf; }
.ma-phu-switch-hint { margin: 0; font-size: 11px; color: #b7c8b8; }
.ma-phu-ladder {
  display: grid; grid-template-columns: 1fr 1fr; gap: 5px; margin-top: 2px;
  max-height: 230px; overflow-y: auto; scrollbar-width: none;
}
.ma-phu-ladder::-webkit-scrollbar { display: none; }
.ma-phu-step {
  display: flex; align-items: center; justify-content: space-between; gap: 5px; width: 100%;
  padding: 4px 7px; border-radius: 4px; border: 1px solid rgba(178, 138, 67, 0.3);
  background: rgba(14, 19, 16, 0.85); color: #a7997e; font-size: 11px; text-align: left;
}
.ma-phu-step:not(:disabled) { cursor: pointer; }
.ma-phu-step:disabled { opacity: 0.72; cursor: default; }
.ma-phu-step.is-owned { border-color: #46b593; color: #d5f6ea; }
.ma-phu-step.is-owned:hover:not(.is-current) { border-color: #8eead0; background: rgba(24, 38, 32, 0.92); }
.ma-phu-step.is-current { border-color: #f0c45a; background: rgba(65, 50, 22, 0.9); color: #fff2cf; }
.ma-phu-step.is-next { border-style: dashed; border-color: #e8b85c; color: #f3dfb3; }
.step-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1 1 auto; }
.step-riding-tag {
  padding: 1px 5px; border-radius: 999px; background: rgba(240, 196, 90, 0.22);
  color: #f8da86; font-size: 10px; flex-shrink: 0;
}
.ma-phu-beast-unlock {
  display: flex; align-items: center; gap: 8px; padding: 6px 9px; border-radius: 6px;
  border: 1px solid rgba(218, 174, 78, 0.45); background: rgba(42, 32, 18, 0.65);
}
.ma-phu-beast-unlock-thumb { width: 30px; height: 30px; object-fit: contain; flex-shrink: 0; border-radius: 4px; }
.ma-phu-beast-unlock-copy { display: flex; flex-direction: column; gap: 1px; font-size: 11.5px; color: #f6e7c4; }
.ma-phu-beast-unlock-label { font-size: 10.5px; color: #d8c39a; }
.ma-phu-costs {
  display: flex; flex-direction: column; gap: 5px; padding: 8px 10px; border-radius: 6px;
  border: 1px solid rgba(178, 138, 67, 0.35); background: rgba(12, 17, 14, 0.82); font-size: 12px;
}
.cost-row { display: flex; justify-content: space-between; align-items: center; color: #d8efde; }
.cost-row.is-short { color: #f69d8b; }
.ma-phu-cta { width: 100%; margin-top: auto; }
.ma-phu-max { margin: auto; text-align: center; display: flex; flex-direction: column; gap: 6px; color: #f5df9c; }
</style>
