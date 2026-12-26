<script setup lang="ts">
import { useI18n } from 'vue-i18n'
const emit = defineEmits<{ dismiss: []; journal: []; dock: [] }>()
const { t } = useI18n()
</script>

<template>
  <aside class="ferry" data-testid="ferry-letter">
    <strong>{{ t('prologue.letter.title') }}</strong>
    <p>{{ t('prologue.letter.text') }}</p>
    <button data-testid="ferry-dock" @click="emit('dock')">{{ t('prologue.letter.dock') }}</button>
    <button data-testid="ferry-journal" @click="emit('journal')">{{ t('prologue.letter.book') }}</button>
    <button data-testid="ferry-dismiss" @click="emit('dismiss')">{{ t('prologue.letter.skip') }}</button>
  </aside>
</template>

<style scoped>
.ferry { position:absolute; z-index:12; top:14%; left:50%; transform:translateX(-50%); width:min(390px, 86vw); box-sizing:border-box; pointer-events:none; background:linear-gradient(110deg,#f5e8c7,#e5ce9f); padding:12px 18px; border:3px double #987243; box-shadow:0 5px 22px #120f0980; color:#352817; font:16px/1.4 var(--pc-font-body) }
strong { color:#853d26 }
p { margin:4px 0 8px }
button { pointer-events:auto; color:#fff1ca; background:#324940; border:1px solid #977742; padding:6px 9px; margin:2px; cursor:pointer; font:inherit; font-size:14px }
button:last-child { background:transparent; color:#453324 }
button:hover, button:focus-visible { background:#793b29; color:#fff }
</style>
