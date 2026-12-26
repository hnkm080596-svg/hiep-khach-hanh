# Hiệp Khách Hành v3.8 — Bàn giao đợt chất võ hiệp

Bản gốc: `2986d1020b89bdc18733856aa44b874249975f20`. Nhánh `ny/v3.8-stabilization`. Đợt này không tích hợp bundle online mới, không deploy.

| Đợt | Thay đổi |
|---|---|
| 1 | Lời nhắn từ Vân Tê Đảo, nhật ký ưu tiên hành trình nhập môn, chỉ dẫn thực tế không ép hành trình tuyến tính; thông báo offline ngắn gọn. |
| 2 | 37 lời chào NPC, 9 lời đồn địa phương, chú thích nghiệp vụ tách khỏi thoại nhập vai; người qua đường và quầy hàng có lời chào, phản ứng mưa/chạng vạng. Xem HKH-v38-npc.md. |
| 3 | Phân biệt khảo thí và lựa chọn của Thiếu Lâm/Võ Đang; lưu phiên bản tuyến cho nhiệm vụ đã nhận để bảo toàn bước và biên lai. Đối chiếu 46 nhiệm vụ tại HKH-v38-46-quests.md. |
| 4 | Giải nghĩa điều khiển đánh tay, tự đánh và tự săn; phản hồi trận đầu lấy kinh nghiệm và chi phí thực tế, kể cả khi thiếu Thể Lực; hướng dẫn Diễn Võ/Mộc Nhân; gọn chữ và tỷ lệ sprite màn tạo nhân vật. |

Giữ nguyên phân vai Hoạt Lực/Tinh Lực/Thể Lực, giá và công thức thưởng, điều kiện tiếp cận/cày cuốc; không thêm hạn giờ, quota nghề, kỹ năng hay tài nguyên miễn phí. Không sửa MCS/legacy.

## Playtest Chromium

- Khách mới: tạo nhân vật, Vân Tê Đảo, mô phỏng tiếp tục chạy, đọc thư, J/hành trình, đi đò tới Thủy Vân Trấn: 478 asset, không lỗi JS hoặc request asset.
- Hai tuyến hiển thị trong J, dịch vụ nâng ngựa mở được tại trấn: 507 asset, không lỗi JS hoặc request asset. Mở bảng mua bán và áp tiêu trong các lượt riêng; chưa hoàn thành một giao dịch hoặc chuyến áp tiêu đầy đủ trong trình duyệt.
- Trận sơn tặc đầu: hai lượt độc lập dùng cùng hồ sơ khách thử nghiệm được đặt gần sơn tặc, không tăng chỉ số/tài nguyên. Đánh tay bằng U (tắt tự đánh) và tự đánh đều hạ địch, nhận +32 Võ Học, dùng 6 Thể Lực, mở điều kiện nhận mốc Sơ Chiến Lục Lâm; mỗi lượt 356 asset, không lỗi JS hoặc request asset. Đây là fixture kiểm thử chiến đấu qua giao diện thật, không phải một lượt đi bộ tự nhiên từ đầu đến cuối.
- Màn tạo nhân vật đã được xem tại 1440, 1024 và 960 px; xem J, Tâm Pháp, Diễn Võ, dịch vụ NPC và HUD chiến đấu. Không khẳng định đã chơi thủ công toàn bộ nội dung 46 nhiệm vụ; kiểm tra tự động hai tuyến và tương thích save cũ bổ sung cho các lượt UI.

## Kiểm tra tự động

`REQUIRE_BINARY_ASSETS=1 npm run verify`: thành công. Type-check, lint, dependency, unused-code checks, QA và 8/8 canary đều qua; Vitest 294/294 file, 1.482 test pass, 5 skip hiện hữu, 0 fail; production build và bundle split pass. Có cảnh báo kích thước chunk/LOC nhưng không chặn build.
