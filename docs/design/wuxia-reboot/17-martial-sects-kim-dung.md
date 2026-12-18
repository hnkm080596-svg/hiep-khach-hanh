# 17 — Hệ Thống Môn Phái Võ Lâm (Kim Dung), Trận Pháp Xuất Sư 3D & Cô Lập Luật A13 (`v3.3`)

> **Phiên bản:** `v3.3 — Playable World & Combat (Wave 36)` | **Tham chiếu code:** `src/core/sect/`, `src/core/sect/SectExitTrialRuntime.ts`, `src/core/combat/EntityVitalsSystem.ts`, `src/components/sect/{SectCodexCard,SectSanctumTab}.vue`, `tests/architecture/martialSectIsolation.test.ts` | **Liên chương:** [05 — `16` Tâm Pháp DAG `v3.3`](./05-cultivation-realms-heart-methods.md), [08 — Võ Học Tự Do & Khóa Thực Chiến](./08-martial-arts-combat-heart-methods.md), [08A — Port *Giang Hồ Truyện 1*](./08a-jianghu1-xinfa-skills-complete-port.md), [08B — Bách Khoa Kim Dung](./08b-kim-dung-complete-martial-arts-compendium.md), [09 — Cây DAG & Tán Công `80%`](./09-node-tree-hanhdao-talents.md), [10 — 5 Thiên Hướng & Sát Thương 9 Bước](./10-combat-pipeline-stats-elements.md), [17A — Bách Khoa 15 Bộ Kim Dung](./17a-kim-dung-sects-encyclopedia.md).

---

## 1. Định Vị & Phạm Vi Live `v3.2` (`#13 & A7`)

- **Tinh thần Kim Dung Truyện (Rule A13) & Tách Rời `100%` Khỏi `Xinfa` (`v3.2`):** Từng môn phái sở hữu **Sơn Môn WS3D riêng**, **`signatureMechanic` độc bản**, **Tàng Kinh Các** truyền thụ Tâm Pháp V3, và **Võ Kỹ Rời** (lắp tự do vào `[1..4][Q]`, kiểm tra Khóa Vũ Khí lúc cast; ô `[Q]` chỉ hiện khi lắp chiêu `parry`). **Quan trọng:** Quan hệ gia nhập/rời phái tách rời **`100%`** khỏi `Xinfa` (`0` khóa môn phái trong `Xinfa` — rời/phản phái không bao giờ khóa hay xóa bí kíp đã học!).
- **Phạm Vi Mở Cửa Trong Bản Live `v3.2` (`Bảo Toàn Nguyên Vẹn Đặc Tả 5 Phái`):**
  - **Live Đầy Đủ (`2` Đại Phái):** **`Thiếu Lâm Tự`** (`sect_thieu_lam` — [17B](./17b-sect-01-thieu-lam.md)) và **`Võ Đang Phái`** (`sect_vo_dang` — [17C](./17c-sect-02-vo-dang.md)) được dựng lại sạch 100% gắn trực tiếp với Tâm Pháp DAG `v3.2` và Sơn Môn thật!
  - **Tạm Khóa `"Chưa Mở"` Trên UI Live (`3` Phái):** **`Ngũ Độc Giáo`** ([17D](./17d-sect-03-ngu-doc.md)), **`Đào Hoa Đảo`** ([17E](./17e-sect-04-dao-hoa-dao.md)), và **`Cái Bang`** ([17F](./17f-sect-05-cai-bang.md)) hiển thị trạng thái **`"Chưa Mở"`** trong `SectPanel.vue`; toàn bộ tài liệu đặc tả cơ chế `17A–17F` được **bảo toàn nguyên vẹn** để mở tiếp ở đợt sau.
- **Trạng thái `Sát Khí` (`1A`):** Toàn bộ `Sát Khí > 0` & `Phạt Mức A` giữ trạng thái **Dormant (`dormantSatKhi = 0`)** trong bản `100% PvE`.

---

## 2. Vòng Đời Gia Nhập, Công Vụ Thật, `Lĩnh Hội` & Phản Phái (`v3.2`)

1. **Khởi đầu (`Vô Môn Vô Phái` — `martialSectId = null`):**
   - Nhân vật xuất phát với `6 Xuất Thân` (`Lục Căn = 0 + Xuất Thân`) tại **Vân Tê Đảo**, tự do luyện Dưỡng Thành, `6` Lục Nghệ và học Tâm Pháp Tân Thủ Cơ Bản trước khi chọn bái nhập sơn môn (hoặc Tán Tu tự do).
2. **Bắt Buộc Đến Tận Sơn Môn Để `Bái Nhập` (`0` Nút Khảo Nghiệm Giả Từ Xa, Khóa Khi Chiến Đấu):**
   - **Xóa sạch cơ chế click 3 lần `advance_trial` từ xa!** `enrollSect` và `performSectAction` đều bị khóa (`locked_in_combat`) khi đang giao tranh.
   - Để `Bái Nhập` **Thiếu Lâm**, nhân vật bắt buộc phải trực tiếp di chuyển vào bản đồ **`sect_tung_son_thieu_lam`** (Tung Sơn Thiếu Lâm Tự); để `Bái Nhập` **Võ Đang**, bắt buộc đứng trong bản đồ **`sect_vo_dang`** (Võ Đang Sơn) — nút `Bái Nhập` chỉ khả dụng tại đúng Sơn Môn (nếu ở vùng khác sẽ dẫn đường tới Sơn Môn).
   - **Tách rời hoàn toàn Gia Nhập ↔ `Xinfa`:** `enrollSect` không tự chèn bí kíp vào `Xinfa`; sau khi bái nhập, người chơi nhận **quyển Tâm Pháp V3 khởi đầu (`requiredRankIndex: 0`, `contributionCost: 0`)** trực tiếp qua **`Tàng Kinh Các`** (`unlock_v3_scroll` → `SessionCoordinator.impartHeartMethodScroll`)!
   - Mỗi thời điểm chỉ gia nhập tối đa **`1`** Môn Phái.
3. **Công Vụ Tự Động Ngày / Tuần Thật (Xóa `3` Nút Công Vụ `0`-Phí) & `Tàng Kinh Các`:**
   - **Xóa sạch `3` nút bấm `0`-phí (`weekly_chore`, `chant`, `penance`) khỏi `SectSanctumTab.vue`:** Chỉ giữ **Bảng Công Vụ Tự Động Ngày/Tuần (`SECT_AUTO_DUTY_CATALOG`: `3` nhiệm vụ ngày + `2` nhiệm vụ tuần)** tự đếm từ hành động thật (đánh quái, điều tức, chế tác/luyện tập). Khi nhận thưởng công vụ tự động (`claim_auto_duty`), hệ thống cộng `Cống Hiến` đồng thời gọi port **`combatGaugeHook.onAutoDutyClaimed`** (không nhánh `sectId`): cộng **`phatPhapPoints`** cho Thiếu Lâm (`+4` Ngày / `+12` Tuần Xuất Gia / `+8` Tuần Tục Gia) và **`hiepNghiaTam`** cho Võ Đang (`+10` Ngày / `+25` Tuần). Chỉ giữ lại 2 nút nghi lễ chuyển nhánh/hoàn thành rời phái (`convert_to_xuat_gia` & `clear_lawful_exit`).
   - **`Tàng Kinh Các` (`SectSanctumTab.vue` / `SectCodexCard.vue`, `unlock_v3_scroll` → `impartHeartMethodScroll`):** Chỉ hiển thị & truyền thụ **Tâm Pháp DAG V3** (hiển thị bìa sách thư pháp Ông Đồ riêng; **xóa sạch hoàn toàn `combatBoxes` rời ngoài Tâm Pháp**). Tiêu tốn đúng **`Cống Hiến`** (`0` cho quyển khởi đầu Bậc 0) + kiểm tra **`Phẩm Cấp`** (`rankId`) & nhánh (`branch`, vd *Dịch Cân Kinh* cho Xuất Gia) để truyền thụ trực tiếp vào `xinfa_v3`.
   - **Cổng Offline & `Lệ Khí` V3 (`#C6, #C10.2`):**
     - **`settleOfflineSectHooks` chỉ chạy khi có Chủ Tâm Pháp và `report.insightGained > 0`.**
     - **Võ Đang (`offlineSettlementHook`):** Đọc đúng `xinfaDeck.mainScrollId` của V3 để tích `cleanPerfectChuThienCount` (mở trọn giảm thương `0.16`).
     - **Thiếu Lâm (`offlineSettlementHook` & `Lệ Khí`):** Tính sàn Phật Pháp theo đúng `rankId`; tính tải **`Lệ Khí`** trực tiếp từ `autoActivePassiveIds` của các Tâm Pháp V3 (`passive_tl_*`). Giới luật **Thiếu Lâm Xuất Gia** chặn cả **Rượu** lẫn **Cá (`isMeat: true` — `sect_precept_blocks_meat`)**.
4. **Luật Rời Phái Hợp Pháp — `2` Trận Pháp Xuất Sư 3D (`SectExitTrialRuntime.ts`, Rule A13) & Phản Phái (`v3.3`):**
   - **Trận Pháp Xuất Sư 3D (Rule A13 thuần dữ liệu — `0` nhánh `if (sectId === ...)`):** Khai báo tập trung trong `SECT_EXIT_FORMATIONS` tại `src/core/sect/SectExitTrialRuntime.ts`, khởi chạy qua `SessionCoordinator.startSectExitTrial(formationId)` và ghi toàn bộ sinh lực qua `EntityVitalsSystem`:
     - **`Thập Bát Đồng Nhân Trận` (`thap_bat_dong_nhan` — Thiếu Lâm `sect_tung_son_thieu_lam`):** `3` đợt × `6` La Hán Đồng Nhân (`18` mục tiêu, `mob_moc_nhan_za001`), **`25%` phản chấn cận chiến** (`reflectRate: 0.25`), không chia sát thương (`sharedDamageLink: false`).
     - **`Chân Võ Thất Tiệt Trận` (`chan_vo_that_tiet` — Võ Đang `sect_vo_dang`):** `1` đợt × `7` Kiếm Khách Thất Tiệt liên kết (`boss_tam_ma_tong_su`), **chia đều `1/7` sát thương toàn trận** qua `EntityVitalsSystem.applySharedGroupDamage` (`sharedDamageLink: true`) + **`10%` phản chấn** (`reflectRate: 0.10`).
   - **Không bao giờ khóa hay xóa Tâm Pháp V3 đã học (`0` Sect-Lock trong `Xinfa`):** Vượt Trận Pháp Xuất Sư (Rời Phái Hợp Pháp) hay Phản Phái đều giữ nguyên quyền dùng toàn bộ Tâm Pháp V3 & Võ Kỹ trong `xinfa_v3`. **Chỉ `Tán Công` (`80%` `netPaidInsight` & `netPaidCombatExp`) mới quên bí kíp!**
   - **Phản Phái** mất chức vị & cống hiến môn phái, ghi `betrayalRecord`, và chịu thời gian chờ nhập phái mới (`7 ngày`) kiểm tra đơn điệu bằng **`rejoinCooldownUntilMs > nowMs`**.

---

## 3. Kho Sử Liệu 15 Bộ Kim Dung & Kiến Trúc Cô Lập Luật A13 (`MartialSectKit`)

- Kho sử liệu 15 bộ tiểu thuyết tổng hợp tại **[Phụ Lục 17A](./17a-kim-dung-sects-encyclopedia.md)** và toàn bộ võ học 15 bộ tổng hợp tại **[Phụ Lục 08B](./08b-kim-dung-complete-martial-arts-compendium.md)**.
- **Tích hợp Động Cơ Tâm Pháp DAG `v3.2` (`1 Chủ 100% + 1..3 Phụ 33.3%` + `100%` `Thiên Phú Tâm Pháp`):**
  - Đệ tử vận công Tâm Pháp ở Ô Chủ hoặc Ô Phụ tự động kích hoạt **`100%`** các **`Thiên Phú Tâm Pháp`** đã mở trên quyển đó (`XinfaCombatEffectsV3.ts` + `6 Quán Thông`), phối tự do cùng Tâm Pháp Giang Hồ để kích **`GuantongRegistry`** và **`AoyiRegistry`** mà **không bị sect-lock**.
  - Nếu `skill.pianxiangType !== GetMainPianxiang()` chịu phạt **`×0.67`**, hóa giải qua **`EXCHANGE_PIANXIANG`** ($\sum \text{Base}_i \times R_p \times 0.85$) từ `Thiên Phú Tâm Pháp` của *Thái Cực*, *Dịch Cân Kinh*, hoặc *Bát Quái Sinh Môn*.
- **Hợp đồng `MartialSectModule` & `8` Ports `MartialSectKit` (Rule A13):**
  - Core (`src/core/combat/**`, `SaveSystem`) **tuyệt đối `0` nhánh `if (sectId === ...)`** (`tests/architecture/martialSectIsolation.test.ts` & `.dependency-cruiser.cjs`).
  - Mỗi phái sống trong `src/core/sect/modules/<sect>/`, đăng ký qua `MartialSectRegistry`, tự validate state và nối qua **`8` port chuẩn**: `combatGaugeHook` *(gồm `onAutoDutyClaimed`)*, `pianxiangChannelHook`, `passiveWeightHook` *(đọc trực tiếp trên `autoActivePassiveIds` V3)*, `merchantPriceHook`, `pkComplianceHook`, `offlineSettlementHook`, `professionSynergyHook`, `marketIntelHook`.

---

## 4. Năm Môn Phái Theo `5 Thiên Hướng` (`2` Live · `3` Tạm Khóa `"Chưa Mở"` — Bảo Toàn 5/5 Đặc Tả)

| Thiên Hướng Chủ Đạo | Môn Phái | Trạng Thái UI Live `v3.2` | Cơ Chế Đặc Trưng Riêng (Rule A13) | Đặc Tả Chi Tiết |
|---|---|---|---|---|
| **`Cương · Dương`** (`gang`, `yang`) | **Thiếu Lâm Tự** | **✅ Live** *(Bái Nhập tại `sect_tung_son_thieu_lam`)* | `Phật Pháp vs Lệ Khí` (trên `autoActivePassiveIds` V3 `passive_tl_*`), **Xuất Gia vs Tục Gia** (`Xuất Gia` cấm rượu & cá `isMeat: true`), `Dịch Cân Kinh` (`EXCHANGE_PIANXIANG`), `5` Tâm Pháp DAG (quyển đầu `0` Cống Hiến qua `Tàng Kinh Các`) + `[Q]` *Kim Chung Phản Chấn*. | [17B](./17b-sect-01-thieu-lam.md) |
| **`Nhu · Dương`** (`rou`, `yang`) + **`EXCHANGE_PIANXIANG`** | **Võ Đang Phái** | **✅ Live** *(Bái Nhập tại `sect_vo_dang`)* | Vòng **`Thái Cực Lưỡng Nghi`** (`Thái Cực Ý >= 3` → `EXCHANGE_PIANXIANG` `3A`), **`[2] W` `1.0s` Tá Lực** + **`[Q]`** *Tá Lực Đả Lực / Thái Cực Hóa Kình*, Độ Thuần *Thuần Dương Vô Cực* (tích qua `mainScrollId` khi `insightGained > 0`), `5` Tâm Pháp DAG (quyển đầu `0` Cống Hiến qua `Tàng Kinh Các`). | [17C](./17c-sect-02-vo-dang.md) |
| **`Độc · Âm`** (`du`, `yin`) | **Ngũ Độc Giáo** | **🔒 Khóa (`"Chưa Mở"`)** *(Bảo toàn đặc tả)* | **`Ngũ Cổ Độc Dẫn`**, linh trùng **`Bản Mệnh Cổ`**, thanh **`Độc Chướng Nội Thân`**, **Độc Thuật (`0..200`)** + Độc Vực `150`. | [17D](./17d-sect-03-ngu-doc.md) |
| **`Âm · Nhu`** (`yin`, `rou`) + **`EXCHANGE_PIANXIANG`** | **Đào Hoa Đảo** *(Đông Hải)* | **🔒 Khóa (`"Chưa Mở"`)** *(Bảo toàn đặc tả)* | **`Bát Quái Bát Môn`** (`EXCHANGE_PIANXIANG`), âm công **`Bích Hải`** (`amluat`), **`Lục Nghệ Nhập Đạo`**, **`Đoạn Cân Lệnh`**. | [17E](./17e-sect-04-dao-hoa-dao.md) |
| **`Cương · Dương · Nhu`** (`gang`, `yang`, `rou`) | **Cái Bang** | **🔒 Khóa (`"Chưa Mở"`)** *(Bảo toàn đặc tả)* | **`Khất Cái 1→9 Túi`** (`Tình Báo`), **`Ô Y vs Tịnh Y`** (`8..17` ô Chợ P2P), **`Hào Khí & Túy Hào`**, **`Huyết Sát Lệnh`**. | [17F](./17f-sect-05-cai-bang.md) |

---

## 5. Lộ Trình Triển Khai (`v3.3 -> Kế Tiếp`)

1. **Đợt Live `v3.2–v3.3` (`Thiếu Lâm` & `Võ Đang`):** Hoàn thiện Bái Nhập tại Sơn Môn, `5` Công Khóa Tự Động (`0` nút công vụ 0-phí), `Tàng Kinh Các` mở thẳng Tâm Pháp DAG V3 (`0` sect-lock), `offlineSettlementHook`, và **`2` Trận Pháp Xuất Sư 3D** (`Thập Bát Đồng Nhân Trận` & `Chân Võ Thất Tiệt Trận` qua `SectExitTrialRuntime.ts`). Ba phái còn lại (**Ngũ Độc, Đào Hoa Đảo, Cái Bang**) giữ nguyên khóa `"Chưa Mở"` (bản đồ vẫn mở tham quan + ngoại vi có bãi quái & Đại Boss Hoàng Kim).
2. **Đợt Kế Tiếp (`17D → 17F`):** Lần lượt mở khóa **Ngũ Độc Giáo**, **Đào Hoa Đảo**, và **Cái Bang** theo đúng các tài liệu đặc tả đã bảo toàn nguyên vẹn (`17D`, `17E`, `17F`) và mở rộng thêm phái từ [17A](./17a-kim-dung-sects-encyclopedia.md) & [08B](./08b-kim-dung-complete-martial-arts-compendium.md).
