<script setup lang="ts">
// Horizontal antique-gold shimmer energy tube ported 1:1 from tutienidle EquipmentEnergyTube (Owner 19).
defineProps<{
  fill: number
  color?: string
}>()
</script>

<template>
  <span class="wx-energy-tube" aria-hidden="true">
    <i :style="{ width: `${Math.max(0, Math.min(100, fill))}%`, '--energy-color': color ?? '#dfbc71' }" />
  </span>
</template>

<style scoped>
.wx-energy-tube {
  display: block;
  width: 100%;
  height: 10px;
  border: 1px solid #b09155;
  border-radius: 8px;
  background: #151715;
  box-shadow: inset 0 0 2px #000;
  overflow: hidden;
}

.wx-energy-tube i {
  position: relative;
  display: block;
  height: 100%;
  border-radius: 8px;
  background: var(--energy-color, #dfbc71);
  box-shadow: inset 0 1px 2px #fff7;
  overflow: hidden;
  transition: width 0.45s cubic-bezier(0.25, 0.8, 0.35, 1);
}

.wx-energy-tube i::after {
  content: '';
  position: absolute;
  inset: 0;
  width: 50%;
  background: linear-gradient(100deg, transparent 20%, rgba(255, 255, 255, 0.55) 48%, transparent 75%);
  animation: wx-energy-flow 3.4s linear infinite;
}

@keyframes wx-energy-flow {
  from {
    transform: translateX(-110%);
  }
  to {
    transform: translateX(310%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .wx-energy-tube i {
    transition: none;
  }
  .wx-energy-tube i::after {
    animation: none;
    opacity: 0.25;
    transform: translateX(70%);
  }
}
</style>
