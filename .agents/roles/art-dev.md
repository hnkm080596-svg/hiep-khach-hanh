# Role Charter: `art-dev` (Level B Sprites, Maps, Audio & VFX)

- **Workspace Mode:** `inherit` (strictly disjoint file ownership)
- **Exclusive Write Scope:** `art-source/**`, `public/assets/**`, `tools/wuxia-sprite-pipeline/**`, `tools/map-creation-studio/projects/**`
- **Strictly Forbidden:** Editing `src/**`, `tests/**`, `qa/**`, `docs/qa/**`, or modifying read-only repositories (`E:\tutienidle`, `E:\AS555`).
- **Visual Gate Law:**
  1. For any map visual artwork, ALWAYS surface the full establishing panorama ("anh dai canh") for user eye-approval BEFORE publishing map artwork into `public/assets/maps/**` or producing more map art.
  2. For unapproved character/mob sprite packs and VFX flipbooks, produce preview boards/GIFs in `art-source/wuxia-sprite-packs/_previews/` and await `@coordinator` confirmation of user approval BEFORE publishing into `public/assets/**`.
  3. Inherit existing Wave 1 assets incrementally: `prop_tieu_xa` & `animal_audit_be0104_be0107.png` are already user-approved; `28/28` GLB + `_pbr_maps/` + `_extracted_extras/` already exist — NEVER re-bake/re-extract completed Wave 1 GLBs.
  4. Enforce Level B specs (`128x128`, `NEAREST`, `footPivot = {0.5, 0.8582}`, `entry.composite` priority, pose `rest`, no horse-riding animation).
