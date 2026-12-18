# Intake: `wuxia-ui-foundation`

> Max 1p. `E:\tutienidle` read-only.

## 1. Source & Scope
- `E:\tutienidle\game\src\ui\{tokens.ts,huyenKimChrome.ts,huyen-kim-chrome.json}`, `assets\{huyen-kim.tokens.css,pc-paper-type.css,pc-paper-scene.css,tien-hiep-ui.css}`, `components\common\{primitives\InkNineSlice.vue,ErrorBoundary.vue,LoadingScreen.vue,ConfirmModal.vue,ToastContainer.vue,Tooltip.vue,SlotView.vue}`, `public\assets\{fonts,ui\tien-hiep-2026-10}` -> `src/ui/*`, `src/assets/*`, `src/components/{common,shell}/*`, `public/assets/{fonts,ui/wuxia-ui}/*` | Ch. #04 Sec 3.

## 2. Baseline Characterization
- `src/ui/wuxiaUiFoundation.test.ts` -> 44/44 ready 9-slice slots verified on disk, `--hk-*` CSS-to-TS token parity, `--pc-*`/`--wx-art-*` root installation, 4-channel `WuxiaAudioBridge`, `Ws3dPostPipeline.setDofEnabled`, `SettingsDrawer` + `ErrorBoundary` + `ConfirmModal` + `ToastContainer`.

## 3. Quarantine
- [x] `intake:check` 0 err/warn; `check:deps` clean (plus `components-domain-no-cross-import`); 0 legacy Xianxia symbols/paths, 0 `as any`/stubs, 0 wall-clock `Date.now()` in presentation/stores.

## 4. Size & Complexity
- [x] All new prod files `<= 320` LOC (and reduced `WorldViewport.vue` `< 380` LOC), cognitive `<= 25`, ASCII comments.

## 5. Verification
- `npm run intake:check` + `npm run verify` + Wave 0 Playwright captures PASS | Lenses: `runtime-wiring`, `presentation-boundary`, `lifecycle-time`, `ownership`, `extensibility-intake`.
