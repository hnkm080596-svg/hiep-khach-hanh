<script setup lang="ts">
// Pure 1:1 tutienidle Hiep Tich panel: 3 fixed columns, zero tabs, zero Luc Chien (Owner 03).
import type { ProgressionSlice, TalentDef } from '@/core/contracts/progression'
import type { FiveBaseStats } from '@/core/contracts/stats'
import type { V3KernelAction } from '@/core/contracts/v3Actions'
import type { V3OwnerUiContractsBundle } from '@/core/contracts/v3UiContracts'
import type { RealmId } from '@/core/foundation/realm'
import type { WeaponMasteryKey } from '@/core/stats/CompactRealmCaps'
import CharacterCoreColumn from './CharacterCoreColumn.vue'
import CharacterDetailColumn from './CharacterDetailColumn.vue'
import CharacterIdentityColumn from './CharacterIdentityColumn.vue'

withDefaults(
  defineProps<{
    baseStats: FiveBaseStats
    progression: ProgressionSlice
    talentDefs?: readonly TalentDef[]
    v3Contracts?: V3OwnerUiContractsBundle | null
    playerName?: string
    playerRealmId?: RealmId
    playerSectId?: string | null
    equippedTitleId?: string | null
    equippedWeaponType?: WeaponMasteryKey
    insightPool?: number
    equippedCombatKitId?: string
  }>(),
  {
    talentDefs: () => [],
    v3Contracts: null,
    playerName: '',
    playerRealmId: 'postnatal',
    playerSectId: null,
    equippedTitleId: null,
    equippedWeaponType: 'quyen',
    insightPool: 0,
    equippedCombatKitId: '',
  },
)

defineEmits<{
  (e: 'v3Action', cmd: V3KernelAction): void
}>()
</script>

<template>
  <section class="cf-panel-content" data-testid="character-progression-panel">
    <CharacterIdentityColumn
      :player-name="playerName"
      :player-realm-id="playerRealmId"
      :player-sect-id="playerSectId"
      :equipped-title-id="equippedTitleId"
      :base-stats="baseStats"
      :progression="progression"
      :v3-contracts="v3Contracts"
    />

    <CharacterCoreColumn
      :player-realm-id="playerRealmId"
      :base-stats="baseStats"
      :equipped-weapon-type="equippedWeaponType"
      :v3-contracts="v3Contracts"
    />

    <CharacterDetailColumn :v3-contracts="v3Contracts" />
  </section>
</template>

<style scoped>
.cf-panel-content {
  display: grid;
  grid-template-columns: 28% 39% 1fr;
  gap: 14px;
  height: 100%;
  min-height: 0;
  padding-top: 8px;
  box-sizing: border-box;
}

@media (max-width: 960px) {
  .cf-panel-content {
    grid-template-columns: 1fr;
    height: auto;
  }
}
</style>
