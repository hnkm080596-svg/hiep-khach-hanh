# Carbon b652770 integration and verification

Base: Ny stable `df60c966fffcd33838ee42f12134367f4325e4da`.
Imported: Carbon `b652770eb8508ab4d1a5938429a3e3b274e12831`, cherry-picked as `fd7d834`; online fixes and Online V1 specification preserved. No deployment or change to master.

## Gameplay repair

- Sect quest journal now exposes eligible and active quests from the sect registry, including entry, rank trials, commissions, rites, penance and secret manuals. Guidance resolves the real giver/turn-in NPC and current objective; interaction requires the proper world zone and range.
- Raw quest-advance dispatch cannot progress a sect quest. Typed settled enemy deaths, non-lethal spar victory and formation victory are wired to objective targets. Manual actions derive the objective from persisted active state and consume validated materials atomically. No quest action fabricated by an arbitrary delta or remote claim.
- Fresh recruitment opens the quest journal and requires entry receipts (actual entry reward enrolls after a successful trial); a returning lawful member can still rejoin. Reward-only rank clearance and conversion duties cannot be directly requested from the public session.
- Claims use the actual recorded step choices and check zone, current affiliation and completion. Failed enrollment does not consume the receipt or grant other rewards.
- World ticks pass live timed statuses into periodic T5 cleanses. Test coverage includes both T5 passives with real heal-cut/slow status and cooldown.
- Legacy rank clearance inference was already present in Carbon; full restore regression now verifies both rank-2 sect saves, repeated restore, preserved rank and resources, and explicit zero distinction.

## Asset delivery

This repository intentionally excludes binary asset packs. Keep the original five used-asset archives and the four additional files from `hotfix-ny-v3.8-thieu-lam-vo-dang-sync.zip` in the project's public directory. Do not overwrite code from that zip after checking out this branch. The four new assets are:

- `public/assets/hd2d/auras/aura_thieu_lam_tay_tuy_kinh.webp` — SHA-256 `574e6005404409405a92d43b0b786b0bc30c6dd735a5ca05d4669779e197c3cd`

- `public/assets/hd2d/auras/aura_vo_dang_tien_thien_thai_cuc_dien.webp` — SHA-256 `24c3884335944727a8f9842b391e7bb5067990e395544a26cf2a945013e24365`

- `public/assets/ui/wuxia-ui/xinfa/books/thieu_lam_tay_tuy_kinh.png` — SHA-256 `12374cb54bafbcc5e235a15cec4b6d79371d303eae1232077bb73ad837ef16c9`

- `public/assets/ui/wuxia-ui/xinfa/books/vo_dang_tien_thien_thai_cuc_dien.png` — SHA-256 `dd5dd09d460f2638bd6edd67831a744f5be3ea4fcbc912d6cb0b60baacfe9f43`

## Validation scope

The regression uses real session APIs, actual world coordinates, and the same actor-settlement callbacks as combat; it does not claim a human played all 46 quests end-to-end. The production browser smoke creates a guest, enters Van Te Dao, verifies tick advancement, opens sect recruitment, checks both entry quests in the journal, and activates world guidance. No Firebase deployment or live multi-account economy test was performed.
