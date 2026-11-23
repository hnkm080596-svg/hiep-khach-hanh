# Hiệp Khách Hành — Swarm Status

- **Current Milestone:** **M2 — Progression, Breakthrough Arena, Talents & Equipment (PHASE 2 INTEGRATION — HOLD ART CHANGES UNTIL USER CONFIRMATION)**
- **Completed Milestones:** M0 + M1 Vertical Slice (`http://localhost:5909/` live playtest running cleanly with approved M1 assets + real Gu Long WAV ambient audio + `F3` / `Va Chạm [F3]` collision debug toggle).
- **Art Reversion Logged:** Removed self-drawn `WorldHd2d{PixelTextures,PropsLayer,Atmosphere}.ts` cleanly from `WorldScene.ts`; `v3` AI concept rejected by user for bright/cartoonish palette. Locked strict rule: **ZERO unapproved self-drawn art + strict desaturated/earthy Gu Long Song/Ming palette**.
- **Active Workers (`workspace: inherit`, strictly disjoint scopes):**
  - `core-dev`: Addressing QA 70/30 `#46` & `#48` findings on M2 Core (`WorldCombatM2Bridge` kill/thorns routing, deterministic starter talent opt-in, `EquipmentSystem` gem refund on dissolve, `BodyProgression` hidden trial action).
  - `client-dev`: Building M2 UI & Breakthrough Arena Renderer cleanly over HMR.
  - `art-dev`: Standby in `art-source/` ONLY (ZERO files written to `public/assets/**` or `src/game/**` without user approval).
  - `qa-verifier`: M2 property/simulation suites + awaiting Phase 2 fixes for full Phase 3 `verify` + E2E.
