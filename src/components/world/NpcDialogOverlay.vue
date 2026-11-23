<script setup lang="ts">
// Compact NPC dialog overlay for Wu Xing trade masters, Beggar intel, magistrate, or red-name refusals.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ActiveNpcDialogState } from '@/stores/worldHudStore'

interface Props {
  dialog: ActiveNpcDialogState
}

const props = defineProps<Props>()
const emit = defineEmits<{
  (e: 'close'): void
  (e: 'openProfession'): void
}>()

const { t } = useI18n()

const blockedBodyKey = computed(() => {
  if (props.dialog.blockedReason === 'sat_khi_locked') return 'npc.satKhiBlocked'
  if (props.dialog.blockedReason === 'sect_restricted') return 'npc.sectRestrictedBlocked'
  if (props.dialog.blockedReason === 'in_breakthrough_arena') return 'npc.inArenaBlocked'
  return props.dialog.dialogKey
})

const roleLabel = computed(() => {
  const key = `npc.roleLabels.${props.dialog.kind}`
  return t(key)
})
</script>

<template>
  <div class="npc-dialog-backdrop" data-testid="npc-dialog-overlay" @click.self="emit('close')">
    <article class="npc-dialog-card">
      <header class="npc-head">
        <div>
          <strong>{{ dialog.blockedReason ? t('npc.blockedTitle') : t(dialog.nameKey) }}</strong>
          <span class="role-pill">{{ roleLabel }}</span>
        </div>
        <button
          type="button"
          class="close-btn"
          data-testid="btn-close-npc-dialog"
          @click="emit('close')"
        >
          {{ t('npc.closeBtn') }}
        </button>
      </header>
      <p class="dialog-body">
        {{ dialog.blockedReason ? t(blockedBodyKey) : t(dialog.dialogKey) }}
      </p>
      <footer
        v-if="!dialog.blockedReason && dialog.kind === 'open_profession_master'"
        class="dialog-actions"
      >
        <button
          type="button"
          class="action-btn"
          data-testid="btn-npc-open-profession"
          @click="emit('openProfession')"
        >
          {{ t('npc.openProfessionBtn') }}
        </button>
      </footer>
    </article>
  </div>
</template>

<style scoped>
.npc-dialog-backdrop {
  position: absolute;
  inset: 0;
  z-index: 25;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 24px 20px 88px;
  background: rgba(8, 12, 10, 0.45);
}
.npc-dialog-card {
  width: min(560px, 92vw);
  padding: 12px 16px;
  border-radius: 8px;
  border: 1px solid #8a7342;
  background: rgba(20, 26, 22, 0.96);
  color: #efe5cf;
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.65);
}
.npc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 6px;
}
.role-pill {
  margin-left: 8px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid #485b4e;
  background: #1f2823;
  font-size: 11px;
  color: #cbd8ce;
}
.dialog-body {
  margin: 0;
  font-size: 13px;
  line-height: 1.5;
}
.close-btn {
  padding: 4px 10px;
  border-radius: 4px;
  border: 1px solid #8a7342;
  background: #2f2615;
  color: #fae19e;
  font-size: 12px;
  cursor: pointer;
}
.dialog-actions {
  margin-top: 10px;
  display: flex;
  justify-content: flex-end;
}
.action-btn {
  padding: 5px 12px;
  border-radius: 4px;
  border: 1px solid #d6b262;
  background: #2b3829;
  color: #f4d68c;
  font-size: 12px;
  cursor: pointer;
}
</style>
