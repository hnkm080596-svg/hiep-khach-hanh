<script setup lang="ts">
// Seamless Model-B inner card title (Dai Kim Tuyen Tan Bien): centered title flanked by fading gold/bronze filigree lines & diamonds.
withDefaults(
  defineProps<{
    label: string
    tone?: 'dark' | 'paper'
  }>(),
  {
    tone: 'dark',
  },
)
</script>

<template>
  <h2 class="wx-card-title" :class="{ 'wx-card-title--paper': tone === 'paper' }">
    <span class="wx-card-title__orn wx-card-title__orn--left" aria-hidden="true">
      <span class="wx-card-title__line" />
      <span class="wx-card-title__diamond" />
    </span>
    <span class="wx-card-title__label">{{ label }}</span>
    <span class="wx-card-title__orn wx-card-title__orn--right" aria-hidden="true">
      <span class="wx-card-title__diamond" />
      <span class="wx-card-title__line" />
    </span>
  </h2>
</template>

<style scoped>
.wx-card-title {
  --wx-title-color: #f4dfae;
  --wx-title-shadow: 0 1px 2px rgba(0, 0, 0, 0.72);
  --wx-title-line-soft: rgba(196, 152, 74, 0.24);
  --wx-title-line-strong: rgba(228, 186, 102, 0.88);
  --wx-title-diamond-bg: linear-gradient(135deg, #f7df9d 0%, #c6923f 100%);
  --wx-title-diamond-glow: 0 0 5px rgba(232, 189, 102, 0.55);
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  width: 100%;
  max-width: 100%;
  min-height: 22px;
  margin: 0;
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--wx-title-color);
  font: 700 14px/1.28 var(--pc-font-body, 'PC Paper Serif', serif);
  letter-spacing: 0.03em;
  text-align: center;
  text-shadow: var(--wx-title-shadow);
  white-space: nowrap;
}

.wx-card-title--paper {
  --wx-title-color: #3d2710;
  --wx-title-shadow: 0 1px 0 rgba(255, 248, 228, 0.7);
  --wx-title-line-soft: rgba(154, 108, 38, 0.22);
  --wx-title-line-strong: rgba(140, 96, 28, 0.85);
  --wx-title-diamond-bg: linear-gradient(135deg, #b88432 0%, #7a5016 100%);
  --wx-title-diamond-glow: 0 0 3px rgba(138, 94, 28, 0.28);
}

.wx-card-title__label {
  flex: 0 1 auto;
  overflow: hidden;
  text-overflow: ellipsis;
}

.wx-card-title__orn {
  flex: 1 1 16px;
  min-width: 8px;
  max-width: 74px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  pointer-events: none;
}

.wx-card-title__line {
  flex: 1 1 auto;
  height: 1.5px;
  border-radius: 999px;
}

.wx-card-title__orn--left .wx-card-title__line {
  background: linear-gradient(90deg, transparent 0%, var(--wx-title-line-soft) 30%, var(--wx-title-line-strong) 100%);
}

.wx-card-title__orn--right .wx-card-title__line {
  background: linear-gradient(270deg, transparent 0%, var(--wx-title-line-soft) 30%, var(--wx-title-line-strong) 100%);
}

.wx-card-title__diamond {
  flex: none;
  width: 5px;
  height: 5px;
  transform: rotate(45deg);
  background: var(--wx-title-diamond-bg);
  box-shadow: var(--wx-title-diamond-glow);
}
</style>
