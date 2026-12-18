<script setup lang="ts">
// Calligraphic Wuxia wordmark header ('Hiep Khach Hanh' + crimson 'Hiep' seal).
import { useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { prepareRenderedImage } from '@/presentation/assets/prepareRenderedImage'
import { LOGIN_ART } from './loginArt'

const wordmark = useTemplateRef<HTMLImageElement>('wordmark')
const { t } = useI18n()

defineExpose({
  prepare: (signal: AbortSignal) => prepareRenderedImage(wordmark.value, signal),
})
</script>

<template>
  <header class="login-logo" data-hkh-region="logo-block">
    <h1 class="login-logo__title">
      <img
        ref="wordmark"
        class="login-logo__wordmark"
        :src="LOGIN_ART.wordmark"
        :alt="t('onboarding.auth.wordmark')"
        draggable="false"
      />
    </h1>
  </header>
</template>

<style scoped>
.login-logo {
  margin: 0 0 8px;
}
.login-logo__title {
  margin: 0;
}
.login-logo__wordmark {
  display: block;
  width: 100%;
  height: auto;
  filter: drop-shadow(0 2px 6px rgba(255, 244, 212, 0.72));
}
</style>
