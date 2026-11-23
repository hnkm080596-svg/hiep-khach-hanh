# Bộ Lens Review Thiết Kế & Săn Lỗi (70/30)

Ưu tiên **70% lỗi ở các mặt coding agent dễ bỏ sót** và **30% bảo mật / toàn vẹn dữ liệu thực dụng**.
Mọi kết luận phải dựa trên bằng chứng đọc code hoặc lệnh chạy thật; không có ledger hay certificate.

---

## [runtime-wiring] 1. Nối mạch Runtime & Chống Xanh Giả
*Kích hoạt: `src/App.vue`, `src/main.ts`, `src/stores/**`, `src/game/**`, `src/components/**`, `src/core/idle/**`, `src/core/world/**`, `tests/**`, `scripts/**`, `qa/**`*
1. Tick loop trong ứng dụng thật (`App.vue` / `PhaserHost` / `GameClock`) có thực sự gọi `update(dt)` khi chạy trên trình duyệt không?
2. Command từ Vue/Phaser hoặc event từ `eventBus` có gắn handler thật và cập nhật state hiển thị không, hay bị rớt/no-op?
3. Có test nào mock luôn hàm đang kiểm tra hoặc chỉ test helper mà không chạm đường chạy thật từ đầu vào đến kết quả không?
4. Có branch lỗi hoặc fallback nào nuốt lỗi im lặng (`catch {}`) khiến runtime chết mà log/UI vẫn bình thường?
5. Khi chạy `npm run verify` và smoke test, các assertion có chứng minh được tiến trình thật (thời gian tăng, tọa độ đổi) thay vì chỉ kiểm tra element tồn tại?

## [ownership] 2. Quyền sở hữu State & Một nguồn sự thật
*Kích hoạt: `src/core/**`, `src/stores/**`, `src/App.vue`, `src/main.ts`*
1. Mỗi mảnh mutable state có đúng MỘT domain owner được quyền ghi không? Có module ngoài nào tự ý sửa field của domain khác?
2. Pinia store hoặc Phaser scene có đang giữ bản sao stale/cache của state thuộc `src/core/**` rồi tự tính toán lệch nhau không?
3. Orchestrator (`stores/`, `App.vue`) có chỉ làm nhiệm vụ điều phối thứ tự gọi, hay đang phình thành God file chứa luật nghiệp vụ?
4. Có hai file khác module nhưng luôn phải sửa song song cùng lúc vì chia sẻ ngầm cấu trúc dữ liệu không?
5. Có side-effect ghi state xảy ra trong hàm getter/selector/render thuần không?

## [lifecycle-time] 3. Vòng đời, Thời gian & Thứ tự
*Kích hoạt: `src/core/idle/**`, `src/core/world/**`, `src/stores/**`, `src/game/**`, `src/App.vue`, `src/main.ts`*
1. Chuỗi khởi tạo có giữ đúng thứ tự `restore_slices -> reset_runtime -> settle_offline` không?
2. Trần offline `DEFAULT_MAX_OFFLINE_SECONDS` (`28,800s` = 8h) có tách biệt hoàn toàn với `MAX_BACKGROUND_TAB_STEP_SECONDS` không?
3. Kết toán offline gọi 2 lần liên tiếp (double-restore / hot-reload / tab resume) có ra đúng cùng kết quả (`idempotent`) không?
4. Nguồn thời gian có đi qua `TimeAuthority` / `GameClock` thay vì tự gọi `Date.now()` / `performance.now()` rải rác trong logic gameplay?
5. Khi đổi scene, reload, hoặc unmount component Vue, các `timer`, `requestAnimationFrame`, listener và tài nguyên Phaser có được hủy sạch để không chạy trùng tick?

## [save-integrity] 4. Save `v1` & Tính tách rời dữ liệu
*Kích hoạt: `src/core/foundation/**`, `src/core/idle/**`, `src/core/sect/**`*
1. `restore(save(s))` có giữ nguyên toàn bộ trạng thái tương đương `s` mà không rơi field, lệch kiểu số thập phân (`Ngũ Căn`), hay mất trạng thái đang chờ?
2. Snapshot trả ra từ `save()` hoặc đọc sang UI có được clone tách rời (`detached`) khỏi object sống trong core không?
3. Restore có vô tình cộng dồn lại phần thưởng, nhiệm vụ hoặc item đã nhận trước khi save không?
4. Khi save bị thiếu field tùy chọn, sai `version`, giá trị âm/NaN hoặc payload hỏng, validator slice có từ chối/chuẩn hóa an toàn thay vì làm crash hoặc reset trắng dữ liệu?
5. Toàn bộ state bền vững mới của Môn Phái/hệ thống đã đăng ký slice validator riêng khớp schema `v1` chưa?

## [domain-economy] 5. Invariant Domain & Biên số học Kinh tế
*Kích hoạt: `src/core/idle/**`, `src/core/sect/**`*
1. Với mọi cấp phát tài nguyên/kho đồ: `delivered + overflow === requested`; giao dịch thất bại (không đủ tiền/chỗ) có giữ số dư không đổi?
2. Thể Lực (`ClaimResourcePool`, chu kỳ `24h`) có chỉ bị trừ khi thực sự trả thưởng không? Nghề nghiệp và thử lại Lôi Đài có tiêu tốn `0` Thể Lực?
3. `totalInsightGained` có đơn điệu không giảm ngay cả khi tiêu `insightCurrent` để mở nút Tâm Pháp?
4. Công thức `Ngũ Căn ×10` (`10..10,000` hỗ trợ thập phân) và rating hyperbolic `Cap * Rating / (Rating + K_zone)` có xử lý sạch biên `0`, số âm, `NaN`, `Infinity`, chia cho `0` và làm tròn ổn định?
5. Có nguồn sinh tài nguyên/EXP vô hạn nào (auto-farm lặp vô hạn, reset cooldown khi reload, hủy giao dịch được hoàn quá số gốc) bị hở không?

## [presentation-boundary] 6. Ranh giới Hiển thị ↔ Logic & Suy giảm êm
*Kích hoạt: `src/core/world/**`, `src/stores/**`, `src/game/**`, `src/components/**`, `src/presentation/**`, `src/locales/**`, `src/App.vue`, `src/main.ts`, `tools/map-creation-studio/**`*
1. Vue component và Phaser scene có chỉ đọc snapshot, hiển thị và gửi command; không tự tính sát thương, drop rate hay đổi state core trực tiếp?
2. Lỗi render hoặc thiếu asset (`composite` / `layers` sprite pack, audio, animation `rest`) có suy giảm êm mà không làm kẹt simulation hay đóng băng vòng tick?
3. Contract sprite Level B có tuân thủ `128x128`, `NEAREST`, `footPivot`, ưu tiên `entry.composite` trước `entry.layers`, và dùng `rest` (không `meditate`)?
4. Toàn bộ text hiển thị người chơi có đi qua `vue-i18n` và đủ key ở cả `src/locales/vi.json` lẫn `en.json`?
5. Thao tác chính trên UI/HUD có trạng thái phản hồi rõ, không chặn thao tác chuột/phím và không rò dữ liệu debug thô?

## [extensibility-intake] 7. Mở rộng Nội dung, Hiệu năng & Cách ly Di sản
*Kích hoạt: `src/core/**`, `src/data/**`, `src/game/**`, `src/presentation/**`, `tools/**`, `scripts/qa/**`, `qa/**`*
1. Thêm Môn Phái, võ công hoặc vật phẩm mới có đòi sửa `src/core/**` ngoài `src/core/sect/modules/<sect>/` và data registry không?
2. Có điều kiện rẽ nhánh `if (sectId === ...)` / `switch (sectId)` / `if (skillId === ...)` lọt vào code core chung thay vì đi qua `MartialSectKit`?
3. Code mới hoặc module cherry-pick từ `E:\tutienidle` có còn sót ký hiệu di sản (`TurnBattle`, `CombatScene`, `VanDaoEngine`, `DongFu`, `HanhDao`, `GemCombatRuntime`, `equipmentRolls`, nghề `linh`), `as any`, hoặc adapter rỗng?
4. File production có giữ dưới ngưỡng (`warn 400 / fail 700 LOC`, `cognitive <= 25`), không vòng lặp `O(n²)` mỗi frame 60Hz, không phình `index-*.js >= 900KB`?
5. Nếu là module intake: đã đủ 5 bước trong `docs/qa/intake/_template.md` và vượt qua `npm run intake:check` chưa?

## [boundary-security] 8. Validate Ranh giới (`zod`) & Vệ sinh Secret
*Kích hoạt: `src/core/foundation/**`, `src/data/**`, `src/presentation/**`, `tools/**`, `scripts/*`, `.env.example`, `package.json`, `vite.config.ts`, `playwright.config.ts`*
1. Dữ liệu đi qua ranh giới tin cậy (Save `v1`, manifest/JSON từ đĩa, payload từ server/worker) có được parse bằng schema `zod` và sinh type TS trực tiếp từ schema thay vì ép kiểu `as`?
2. Có key bí mật, token, service-role key, chuỗi kết nối nội bộ, hoặc `.env` thật bị hardcode hay rò vào bundle client / log kiểm thử không?
3. Đường dẫn đọc/ghi file ở tooling (ví dụ Map Studio server) có chặn path traversal (`..`), tên file rỗng và giới hạn kích thước đầu vào?
4. Chuỗi hiển thị hoặc dữ liệu map/manifest ngoài có tránh `eval`, `new Function`, hoặc gán `innerHTML` thô gây XSS không?
5. Dependency hoặc script build mới thêm có sạch, không chèn lệnh shell thiếu kiểm soát input?

## [online-authority] 9. Server Authority & Chống đua lệnh (Phase 4+)
*Kích hoạt: các module online Supabase / VPS khi mở từ Phase 4 (chưa kích hoạt ở Phase 0–1)*
1. Thao tác tốn tài nguyên / nhận thưởng / Chợ Ký Gửi / Gacha Outfit có yêu cầu `idempotencyKey` và xử lý nguyên tử ở server không?
2. Server có tự tính lại giá trị, thuế chợ (`10%`), cọc (`2%`), cooldown và xác suất Gacha thay vì tin số client gửi?
3. Hai request song song trên cùng số dư hoặc cùng phiên niêm yết chợ có bị double-spend hoặc nhân đôi vật phẩm không?
4. Luật PvP Cướp Tiêu / Truy Nã / tài nguyên hiếm `Shared` có kiểm tra khoảng cách, trạng thái và quyền sở hữu tại `AuthoritativeGameServer`?
5. Khi mất kết nối hoặc timeout RPC, client có đồng bộ lại từ trạng thái authoritative thay vì giữ trạng thái lạc quan sai?

---

## Quy trình Review Độc lập & Design Review
- **Review diff:** Chạy `node scripts/qa/check-lens-map.mjs --files <ds_file>` để lấy đúng tập lens kích hoạt. Mở một agent reviewer ở **context mới**, chỉ đọc diff + các mục lens tương ứng; trả về danh sách finding `Critical / High / Medium / Low` kèm `file:line`. Finding từ `Medium` trở lên phải sửa hoặc có xác nhận chấp thuận của owner; không ghi ledger/certificate.
- **Design review trước khi code** (cho Môn Phái mới hoặc hệ thống lớn): đối chiếu spec trong `docs/design/wuxia-reboot/` với 9 lens trên; ghi ngắn gọn `owner`, `state`, `invariant mới` và `test dự kiến` trước khi viết code.
