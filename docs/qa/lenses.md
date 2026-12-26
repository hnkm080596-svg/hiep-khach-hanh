# Bộ Lens Review Thiết Kế & Săn Lỗi (70/30 — `v3.1.1`)

Ưu tiên **70% lỗi ở các mặt coding agent dễ bỏ sót** và **30% bảo mật / toàn vẹn dữ liệu thực dụng**.
Mọi kết luận phải dựa trên bằng chứng đọc code hoặc lệnh chạy thật; không có ledger hay certificate.

## Phạm vi kiểm chứng game

CI chạy `npm run verify` cho game hiện hành và giữ bước Playwright khi có đủ asset. Bộ kiểm tra game vẫn cấm nhập mã từ tools vào src, kiểm tra bundle bản đồ đã xuất, mùa, thời tiết, GLB, Kỳ Ngộ và lưu game.

Hai lệnh riêng chỉ dành cho checkout có đủ nguồn dự phòng. `npm run verify:mcs` kiểm tra Map Creation Studio. `npm run test:legacy-sql` kiểm tra tĩnh bốn migration trong `legacy/supabase-online`. Cả hai đều nằm ngoài điều kiện phát hành game.

---

## [runtime-wiring] 1. Nối mạch Runtime & Chống Xanh Giả
*Kích hoạt: `src/App.vue`, `src/main.ts`, `src/stores/**`, `src/game/**`, `src/components/**`, `src/core/idle/**`, `src/core/world/**`, `tests/**`, `scripts/**`, `qa/**`*
1. Tick loop thật (`App.vue` / `Ws3dWorldHost` / `GameClock`, 1Hz & 60Hz `1 lượt = 2.0s`) có thực sự gọi `update(dt)` trên trình duyệt?
2. Command từ Vue/WS3D hoặc event từ `eventBus` có gắn handler thật và cập nhật UI state không, hay bị rớt/no-op?
3. Có test nào mock luôn hàm đang kiểm tra hoặc chỉ test helper mà bỏ qua luồng thật từ đầu vào đến kết quả?
4. Có branch lỗi hoặc fallback nào nuốt lỗi im lặng (`catch {}`) khiến runtime chết mà UI vẫn bình thường?
5. `npm run verify` và smoke test có chứng minh được tiến trình thật (thời gian tăng, tọa độ đổi) thay vì chỉ kiểm tra element tồn tại?

## [ownership] 2. Quyền sở hữu State & Một nguồn sự thật
*Kích hoạt: `src/core/**`, `src/stores/**`, `src/App.vue`, `src/main.ts`*
1. Mỗi mảnh mutable state có đúng MỘT domain owner được quyền ghi không? Chỉ số tổng 7 tầng có được lắp ghép động qua `UnitStatAssembler` thay vì lưu trùng phái sinh vào Save?
2. Pinia store hoặc WS3D host có đang giữ bản sao stale của state thuộc `src/core/**` rồi tự tính lệch nhau?
3. Orchestrator (`stores/`, `App.vue`) có chỉ điều phối thứ tự gọi, hay đang phình thành God file chứa luật nghiệp vụ?
4. Có hai file khác module phải sửa song song vì chia sẻ ngầm cấu trúc dữ liệu không?
5. Có side-effect ghi state xảy ra trong hàm getter/selector/render thuần không?

## [lifecycle-time] 3. Vòng đời, Thời gian & Thứ tự
*Kích hoạt: `src/core/idle/**`, `src/core/world/**`, `src/stores/**`, `src/game/**`, `src/App.vue`, `src/main.ts`*
1. Chuỗi khởi tạo giữ đúng thứ tự `restore_slices -> reset_runtime -> settle_offline`?
2. Trần Chu Thiên Offline (`28,800s` = `8h`, mở rộng `10h`) có tách biệt hoàn toàn với `MAX_BACKGROUND_TAB_STEP_SECONDS` (`30s`) VÀ không kẹp nhầm chu kỳ hồi `24h` (`86,400s`) của 3 Quỹ tiêu hao + đồng hồ chín Gia Viên 3D?
3. Kết toán offline gọi 2 lần liên tiếp (double-restore / hot-reload / tab resume) có idempotent (`utcDayBucket` tăng đơn điệu `>`) không?
4. Nguồn thời gian có đi qua `TimeAuthority` / `GameClock` thay vì tự gọi `Date.now()` / `performance.now()` rải rác?
5. Khi đổi zone (`BreakthroughTrial` / `tieu_vien_gia_vien`), reload hoặc unmount Vue, các `timer`, `rAF`, listener và VRAM WebGL WS3D có được hủy sạch?

## [save-integrity] 4. Save Schema `v3` & Tính tách rời dữ liệu
*Kích hoạt: `src/core/foundation/**`, `src/core/idle/**`, `src/core/sect/**`*
1. `restore(save(s))` có giữ nguyên toàn bộ 14 slices (`SAVE_SCHEMA_VERSION = 3`) mà không rơi field hay làm lệch `netPaidInsight` / `spellJingjieLevels` / `equippedPassiveIds`?
2. Snapshot trả ra từ `save()` hoặc đọc sang UI có được clone tách rời (`detached`) khỏi object sống trong core?
3. Restore có vô tình cộng dồn lại phần thưởng, `ProgressReceiptLedger`, hoặc item đã nhận trước khi save?
4. Khi save bị thiếu field tùy chọn, sai `schema_version`, giá trị âm/NaN hoặc payload hỏng, validator slice có từ chối/chuẩn hóa an toàn?
5. Mọi state bền vững của Môn Phái/hệ thống có đăng ký slice validator riêng, không sao chép `unlockedMasteryFlags` hay `masteredSixArtsCount` trùng `progression`/`sixArtsHomestead`?

## [domain-economy] 5. Invariant Domain & Biên số học (`《下一站江湖Ⅰ》` + 3 Quỹ)
*Kích hoạt: `src/core/idle/**`, `src/core/sect/**`*
1. Với mọi cấp phát tài nguyên/kho đồ: `delivered + overflow === requested`; giao dịch Chợ/Hủy niêm yết thất bại khi đầy túi có giữ nguyên trạng thái không làm mất đồ?
2. Cả **3 Quỹ `24h`** (`Hoạt Lực`, `Tinh Lực`, `Thể Lực`) có tách bạch hoàn toàn (trừ khi thực sự thưởng/thu hoạch theo luật WWM) và chuyển đổi **Trà Đạo Chuyển Khí** có chặn chặt `-20%` phí, `<= 30%` đầu ra LẪN `<= 30%` đầu vào, không tràn `> 100%`?
3. `totalInsightGained` có đơn điệu không giảm VÀ không cộng khoản hoàn **Tán Công `80%`**; Tán Công có tính trên **`netPaidInsight`** (chặn in vô hạn Cảm Ngộ) và xóa nguyên tử nút, chiêu, bị động, `xinfaLevel`, `spellJingjieLevels`?
4. Pipeline 9 bước (`60/120/200/300`, `4.7117*x^1.2674`, `2.3558*x^1.2674`, sàn Nội Phòng `0.25`, sàn Kháng `0.15`, `×0.67` theo `GetMainPianxiang()`, `EXCHANGE_PIANXIANG` tổng sau mũ `×0.85`, `-MP [96] <= 50%`) có xử lý sạch `Attr_i = 0` (chống `0/0 = NaN`), `log(0)`, tổng âm và làm tròn ổn định?
5. Có nguồn sinh Bạc / vật phẩm vô hạn (bỏ qua `SilverLedger`, `dissolveBagEquipment`, `Daily Export Cap`, reroll `RQ-LEG-*`) bị hở không?

## [presentation-boundary] 6. Ranh giới Hiển thị ↔ Logic & Suy giảm êm
*Kích hoạt: `src/core/world/**`, `src/stores/**`, `src/game/**`, `src/components/**`, `src/presentation/**`, `src/locales/**`, `src/App.vue`, `src/main.ts`, `tools/map-creation-studio/**`*
1. Vue component và WS3D scene có chỉ đọc snapshot, hiển thị và gửi command; không tự tính sát thương, drop rate hay đổi state core trực tiếp?
2. Lỗi render hoặc thiếu asset (`composite`/`layers` sprite pack, GLB 6 vũ khí `kiem/dao/con/quyen/amkhi/amluat`, audio Flow, anim `rest`) có suy giảm êm mà không làm kẹt vòng tick?
3. Asset tuân thủ WS3D `46.0 × 28.52 px/m` (`Bip001` cho Gacha Full Model Swap) và sprite Level B (`128x128 NEAREST` hoặc `256x256 LINEAR`, `footPivot`, ưu tiên `entry.composite`, dùng `rest` không `meditate`)?
4. Toàn bộ text hiển thị có đi qua `vue-i18n` (`vi.json` & `en.json` parity) và hợp đồng UI (`OWNER-DESIGNED`) có đủ rõ để chủ dự án nhìn vào hiểu ngay (`3 Quỹ`, `castBlockReason`, `offNaturePenalty` / `exchangePianxiangActive`, `layers[0..6]`, `Tán Công 80%`)?
5. Thao tác chính trên UI/HUD (kể cả mobile touch) có phản hồi rõ, không trùng phím (`[4] R` vs `[Z]` ngồi nghỉ) và không rò debug thô?

## [extensibility-intake] 7. Mở rộng Nội dung, Hiệu năng & Cách ly Di sản
*Kích hoạt: `src/core/**`, `src/data/**`, `src/game/**`, `src/presentation/**`, `tools/**`, `scripts/qa/**`, `qa/**`*
1. Thêm Môn Phái, võ công hoặc vật phẩm mới có đòi sửa `src/core/**` ngoài `src/core/sect/modules/<sect>/` và data registry?
2. Có nhánh `if (sectId === ...)` / `switch (sectId)` / `if (skillId === ...)` lọt vào core chung thay vì đi qua `8` port `MartialSectKit` (`pianxiangChannelHook`, `combatGaugeHook`...)?
3. Code mới hoặc module intake từ `E:\tutienidle` có còn sót di sản (`Phaser`, `three` trong `src/core/**`, `NatalWeapon`, `WuXing`, `DoKiep`, `HyperbolicRating`, `K_zone`, `VanDaoEngine`, `DongFu`, `HanhDao`, `equipmentRolls`), `as any`, hoặc adapter rỗng?
4. File production có giữ dưới ngưỡng (`warn 400 / fail 700 LOC`, `cognitive <= 25`), zero-GC 60Hz, không phình `index-*.js >= 900KB`?
5. Nếu là module intake: đã đủ 5 bước trong `docs/qa/intake/_template.md` và vượt qua `npm run intake:check`?

## [boundary-security] 8. Validate Ranh giới (`zod`) & Vệ sinh Secret
*Kích hoạt: `src/core/foundation/**`, `src/data/**`, `src/presentation/**`, `tools/**`, `scripts/*`, `.env.example`, `package.json`, `vite.config.ts`, `playwright.config.ts`*
1. Dữ liệu qua ranh giới tin cậy (Save `v3`, manifest/JSON từ đĩa, payload server) có parse bằng `zod` và sinh type TS từ schema thay vì ép `as`?
2. Có key bí mật, token, service-role key hay `.env` thật bị hardcode hoặc rò vào bundle client / log kiểm thử?
3. Đường dẫn đọc/ghi ở tooling (Map Studio server) có chặn path traversal (`..`), tên rỗng và giới hạn kích thước?
4. Chuỗi hiển thị / dữ liệu map ngoài có tránh `eval`, `new Function`, hoặc gán `innerHTML` thô gây XSS?
5. Dependency hoặc script build mới thêm có sạch, không chèn lệnh shell thiếu kiểm soát input?

## [online-authority] 9. Server Authority & Chống Đua Lệnh (Supabase `Solo-First`)
*Kích hoạt: các module online Supabase (`src/services/supabase/**`, `supabase/migrations/**`)*
1. Thao tác Cloud Save CAS, Chợ Ký Gửi (`10%` thuế, `2%` cọc) và Gacha Outfit có chạy **RPC-only (`REVOKE ALL FROM PUBLIC`)** kèm `idempotency_key` nguyên tử trên server?
2. Server có tách ví `player_wallets` + `market_mail_claims` khỏi `character_saves` và tự tính giá trị, thuế, cọc, pity Gacha (không tin số client gửi)?
3. Hai request song song trên cùng số dư hoặc phiên niêm yết có chống double-spend / nhân đôi vật phẩm (`FOR UPDATE`)?
4. `ghost_snapshots`, `world_signposts` và `homestead_snapshots` có kiểm tra xác thực từ trạng thái server và giới hạn chống spam (Hộ Tiêu hiện `100% PvE`, PvP Cướp Tiêu & `Sát Khí` ở trạng thái Dormant)?
5. Khi mất kết nối hoặc timeout RPC, client có lưu WAL `PendingSaveJournal` và đồng bộ lại từ trạng thái authoritative?

---

## Quy trình Review Độc lập & Design Review
- **Review diff:** Chạy `node scripts/qa/check-lens-map.mjs --files <ds_file>` lấy đúng tập lens kích hoạt; reviewer ở context mới chỉ đọc diff + lens tương ứng và trả finding `Critical / High / Medium / Low` kèm `file:line`.
- **Design review trước khi code:** Đối chiếu spec `docs/design/wuxia-reboot/` (`v3.1.1`) với 9 lens trên; ghi rõ `owner`, `state`, `invariant mới` và `test dự kiến`.
