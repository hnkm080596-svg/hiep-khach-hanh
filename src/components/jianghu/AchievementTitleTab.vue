<script setup lang="ts">
// Cao Vo Achievements, Receipt-Guarded Rewards, Consignment Slot Bonus, and Title Equiper.
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { BASE_CONSIGNMENT_SLOTS } from '@/core/contracts/professionEconomy'
import type { WuxiaRewardBundle } from '@/core/contracts/wuxiaContent'
import type { M5ActionCommand, M5UiSnapshot } from '@/core/orchestration/SessionM5Actions'

interface Props {
  m5Snapshot: M5UiSnapshot
  marketSlotBonus: number
}

const props = defineProps<Props>()
const emit = defineEmits<{ (e: 'action', cmd: M5ActionCommand): void }>()
const { t, te } = useI18n()

const unlockedTitles = computed(() => props.m5Snapshot.wuxiaContent.unlockedTitleIds)
const equippedTitleId = computed(() => props.m5Snapshot.wuxiaContent.equippedTitleId)
const claimedCount = computed(() => props.m5Snapshot.achievements.filter((a) => a.claimed).length)

function formatTitleName(titleId: string): string {
  const key = `titles.${titleId}.name`
  return te(key) ? t(key) : titleId
}

function formatAchievementRewards(rewards: WuxiaRewardBundle): string {
  const parts: string[] = []
  if (rewards.silver) parts.push(`+${rewards.silver} ${t('jianghu.rewards.silver')}`)
  if (rewards.outfitTokens) parts.push(`+${rewards.outfitTokens} ${t('jianghu.rewards.outfitTokens')}`)
  if (rewards.cosmeticSilk) parts.push(`+${rewards.cosmeticSilk} ${t('jianghu.rewards.cosmeticSilk')}`)
  if (rewards.marketSlotBonusDelta) {
    parts.push(`+${rewards.marketSlotBonusDelta} ${t('jianghu.rewards.marketSlots')}`)
  }
  if (rewards.titleId) {
    parts.push(`${t('jianghu.rewards.titlePrefix')}: ${formatTitleName(rewards.titleId)}`)
  }
  return parts.join(' | ')
}
</script>

<template>
  <div class="achieve-tab">
    <section class="card">
      <div class="row-between">
        <div>
          <h3>{{ t('jianghu.achievements.titleHeader') }}</h3>
          <p class="hint">
            {{
              t('jianghu.achievements.summaryLine', {
                claimed: claimedCount,
                total: m5Snapshot.achievements.length,
                titles: unlockedTitles.length,
              })
            }}
          </p>
        </div>
        <span class="slot-badge" data-testid="badge-consignment-slot-bonus">
          {{
            t('jianghu.achievements.marketSlotBadge', {
              total: BASE_CONSIGNMENT_SLOTS + marketSlotBonus,
              bonus: marketSlotBonus,
            })
          }}
        </span>
      </div>

      <div class="title-rack">
        <span class="meta">
          {{ t('jianghu.achievements.equippedTitleLabel') }}:
          <strong>
            {{ equippedTitleId ? formatTitleName(equippedTitleId) : t('jianghu.achievements.noTitleEquipped') }}
          </strong>
        </span>
        <button
          v-if="equippedTitleId"
          type="button"
          class="act-btn"
          data-testid="btn-unequip-title"
          @click="emit('action', { kind: 'title_equip', titleId: null })"
        >
          {{ t('jianghu.achievements.unequipTitleBtn') }}
        </button>
      </div>

      <div v-if="unlockedTitles.length > 0" class="title-grid">
        <button
          v-for="titleId in unlockedTitles"
          :key="titleId"
          type="button"
          class="chip-btn"
          :class="{ 'is-active': equippedTitleId === titleId }"
          :data-testid="`btn-equip-title-${titleId}`"
          @click="emit('action', { kind: 'title_equip', titleId })"
        >
          {{ formatTitleName(titleId) }}
        </button>
      </div>
      <p v-else class="hint">{{ t('jianghu.achievements.noTitlesUnlockedHint') }}</p>
    </section>

    <div class="ach-list">
      <article
        v-for="ach in m5Snapshot.achievements"
        :key="ach.achievementId"
        class="ach-row"
        :data-testid="`achievement-card-${ach.achievementId}`"
      >
        <div class="row-between">
          <div>
            <strong>{{ t(ach.nameKey) }}</strong>
            <span class="cat-pill">{{ t(`jianghu.achievements.categories.${ach.category}`) }}</span>
          </div>
          <span class="meta">{{ Math.min(ach.progress, ach.targetCount) }} / {{ ach.targetCount }}</span>
        </div>
        <p class="desc">{{ t(ach.descriptionKey) }}</p>
        <div class="row-between">
          <span class="reward-line">{{ formatAchievementRewards(ach.rewards) }}</span>
          <span v-if="ach.claimed" class="done-tag">{{ t('jianghu.achievements.claimedTag') }}</span>
          <button
            v-else
            type="button"
            class="act-btn primary"
            :disabled="!ach.unlocked"
            :data-testid="`btn-achievement-claim-${ach.achievementId}`"
            @click="emit('action', { kind: 'achievement_claim', achievementId: ach.achievementId })"
          >
            {{ ach.unlocked ? t('jianghu.achievements.claimBtn') : t('jianghu.achievements.lockedBtn') }}
          </button>
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.achieve-tab,
.ach-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.card,
.ach-row {
  padding: 9px 10px;
  border: 1px solid #35463b;
  border-radius: 6px;
  background: #17201b;
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.row-between,
.title-rack,
.title-grid {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
.title-grid {
  justify-content: flex-start;
}
.card h3 {
  margin: 0;
  font-size: 13px;
  color: #e6c678;
}
.hint,
.meta,
.desc,
.reward-line {
  margin: 0;
  font-size: 11px;
  color: #b7cabd;
}
.reward-line {
  color: #e2cb8d;
}
.slot-badge,
.cat-pill,
.done-tag {
  padding: 2px 6px;
  border-radius: 4px;
  font-size: 10px;
  border: 1px solid #485e4f;
  background: #131a16;
  color: #d7e4da;
}
.slot-badge {
  border-color: #b58d40;
  color: #f4d68c;
}
.done-tag {
  border-color: #537c5b;
  color: #9ae0a8;
}
.chip-btn,
.act-btn {
  padding: 4px 8px;
  border: 1px solid #485e4f;
  border-radius: 4px;
  background: #1f2b24;
  color: #efe5cf;
  font-size: 11px;
  cursor: pointer;
}
.chip-btn.is-active,
.act-btn.primary {
  border-color: #d6b262;
  color: #f4d68c;
  background: #302816;
}
.act-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
</style>
