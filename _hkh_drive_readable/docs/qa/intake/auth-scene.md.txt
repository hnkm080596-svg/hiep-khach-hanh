# Intake: `auth-scene`

> Max 1p. `E:\tutienidle` read-only.

## 1. Source & Scope
- `E:\tutienidle\game\src\components\onboarding\AuthEntryScreen.vue`, `components/scenes/login/*`, `services/auth/*`, `services/supabase/{SupabaseConfig,SupabaseHttp,SupabaseSession}.ts`, `composables/{useDialogFocus,useAuthSceneMusic,resumeSession}.ts` -> `src/components/onboarding/AuthEntryScreen.vue`, `src/components/scenes/login/*`, `src/services/auth/*`, `src/services/supabase/*`, `src/composables/*`, `src/stores/authSettingsStore.ts`
- Adapted to Wuxia (`Hiep Khach Hanh`, crimson `Hiep` seal wordmark, Wuxia tips, `@accounts.hiep-khach-hanh.invalid`, `hiep_khach_hanh.auth.session.v1`, solo-first `MockAuthService` + GoTrue `SupabaseAuthService`, removed `masterAccess` & `testSandbox`).

## 2. Baseline Characterization
- `src/services/auth/AuthService.test.ts` & `src/components/onboarding/AuthEntryScreen.test.ts` -> credential validation, solo/online auth factory, Supabase token refresh, resume detection, drawer/settings/exit/music flows.

## 3. Quarantine
- [x] `intake:check` 0 err/warn; `check:deps` clean; 0 legacy Xianxia symbols (`DongFu`/`MainScene`/`tien-hiep`/`meditate`/`linh`), 0 `as any`/stubs, 0 wall-clock `Date.now()` in presentation/components/stores.

## 4. Size & Complexity
- [x] All new prod files `<= 360` LOC, cognitive `<= 25`, ASCII comments.

## 5. Verification
- `npm run intake:check` + `npm run verify` + Playwright E2E `auth-scene.spec.ts` PASS | Lenses: `ownership`, `save-integrity`, `boundary-security`, `presentation-boundary`, `runtime-wiring`.
