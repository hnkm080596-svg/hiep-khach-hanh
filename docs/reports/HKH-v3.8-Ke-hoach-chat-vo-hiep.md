# Hiệp Khách Hành v3.8 — Đợt chỉnh trải nghiệm và chất võ hiệp

**Bản gốc:** nhánh `ny/v3.8-stabilization`, commit `2986d1020b89bdc18733856aa44b874249975f20`.
**Mục tiêu:** loại bỏ cảm giác game được ráp từ các checklist, câu thoại quảng cáo và bộ nhiệm vụ sao chép; biến các cơ chế hiện có thành trải nghiệm có lý do, nhân vật và hậu quả. Không đánh đồng “AI quá” với mọi tính năng tự động hay mọi chữ Hán Việt.

## Nguyên tắc không thay đổi
- RPG kiếm hiệp chủ động, solo-first. Online chỉ bổ trợ nghề phụ/giao dịch, chat và thành trấn; không mở rộng multiplayer bắt buộc.
- Giữ tiến triển cày cuốc, 3 nguồn lực: Hoạt Lực cho nghề/khai thác, Tinh Lực cho dưỡng thành, Thể Lực cho chiến đấu; không thêm quota ngày hay hạn giờ nghề; không dễ hóa thăng phẩm, bí tịch hoặc bỏ điều kiện.
- Không thêm cơ chế lớn chỉ để chữa cảm giác máy móc. Tận dụng NPC, cảnh vật, nhiệm vụ, minigame, hệ thống tương tác và asset hiện hữu. Không sửa legacy/MCS, không triển khai Firebase, không thay đổi save người chơi hoặc làm mất biên lai.
- Giữ bản sắc Sơn Hà Đồ, vận hành Tâm Pháp, đồ hình võ học. Cân bằng, nguồn gốc phần thưởng, giới hạn tiếp cận và logic xác thực quest phải giữ hoặc được chứng minh tương đương.

## Đợt 1 — Mở đầu và cuộc hành trình (P0)
**Hiện trạng:** Khởi tạo nhân vật → xuất hiện cạnh giá binh khí, chỉ có một dòng log; J mặc định hiển thị nhật nhiệm. Sơ Nhập Giang Hồ là 6 mốc thưởng; mốc “Thử Tay Gia Viên” mô tả hái dược/cầm kỳ nhưng luyện kiếm cũng hoàn thành.

**Thực hiện**
1. Thêm một cảnh/đoạn dẫn nhập ngắn lấy Vân Tê Đảo làm nơi người chơi tự học trước khi xuất thế: một người đưa đò hoặc lời nhắn ở gia viên (chọn cách dùng asset và cơ chế NPC/tương tác hiện có), giải thích vì sao chiếc thuyền tới Thủy Vân Trấn là cơ hội hành tẩu. Không áp đặt xuất thân, thiên mệnh hay cốt truyện dài; cho bỏ qua và rời đảo bất kỳ lúc nào.
2. Tổ chức 6 mốc hiện hữu thành một hành trình có hướng dẫn đúng chỗ: xem nội công, thử một hoạt động gia viên, xuống bến, gặp người ở trấn, chiến đầu tiên, chọn hướng. Không đổi ID hoặc biến mốc thành khóa cứng; thay mô tả/hướng dẫn đúng với predicate thực tế, đặc biệt PROLOGUE_02. Giữ thưởng, biên lai cũ, không thưởng thêm vì tình tiết mới.
3. J ưu tiên Chương mở đầu với tân thủ; sau đó ưu tiên nhiệm vụ đang làm/kỳ ngộ đã khám phá, không tự ép mở nhiều modal. Gợi ý một hành động tiếp theo có dẫn lộ thật; không để nhiệm vụ chưa mở nhìn như có thể nhận.
4. Chuyển popup thu hoạch ngoại tuyến rất nhỏ thành một dòng thông báo hoặc mục xem lại không chặn thao tác; giữ con số và nghiệp vụ thưởng như cũ, không tự nhận hai lần.

**Nghiệm thu:** tạo từng xuất thân đại diện, có lý do để tự bước vào giang hồ và có thể bỏ qua; thử Diễn Võ + hoạt động nghề khác đều tiến đúng mô tả; rời đảo trước khi hoàn thành mốc vẫn hợp lệ; save đã/ chưa hoàn thành mốc khôi phục đúng; không mất/nhân đôi thưởng; thực tế UI mở màn và đến Thủy Vân Trấn.

## Đợt 2 — Thoại NPC, thành trấn và giảm cảm giác bảng dữ liệu (P0/P1)
**Hiện trạng:** chủ tiệm nói “Hàng hóa thiết yếu tại Thương Hội đều giao dịch minh bạch bằng Bạc.” Trạm dịch nói “mở khóa vĩnh viễn”, tiêu đầu nói “tiêu hao Hoạt Lực khi hoàn thành”. Nhiều alias NPC khác vùng dùng chung thoại; tại Thủy Vân Trấn người đứng cạnh quầy không tương tác dù giống NPC thật.

**Thực hiện**
1. Lập danh mục thoại hiển thị VI/EN và người nói, tối thiểu Thạch Khê Thôn, Thủy Vân Trấn, Trung Châu Thành, Ô Nham Biên Trấn, Thiếu Lâm và Võ Đang. Tách lời nhân vật khỏi quy tắc, tỷ lệ, giá, điều kiện và giải thích kỹ thuật: đưa phần sau vào tooltip, lựa chọn hướng dẫn hoặc panel dịch vụ. Không xóa thông tin cần để chơi.
2. Viết câu ngắn, khác giọng theo nghề/địa vực và mục đích. Chủ hàng tò mò chuyện thương lộ/mặt hàng thiếu; người trạm quan tâm đường sá; tiêu đầu lo an nguy người và hàng; người nhà chùa dùng lời điềm tĩnh, người Võ Đang thiên về quan sát/đạo lý. Không biến mỗi NPC thành triết gia. Ví dụ chủ tiệm: “Thuyền vừa cập bến đấy à? Mấy hôm nay đường bộ chẳng yên, thuốc và sắt lên giá. Cần gì cứ xem.” Nếu câu nhắc giá phải phù hợp thực tế, không bịa biến động giá.
3. Với NPC alias, chia nội dung theo địa phương/nhân vật, giữ ID canonical cho dịch vụ dùng chung, affinity, quà, võ học, unlock và migration; không tạo hệ thống thoại mới. Chợ đen không nên nói y như thương hội đứng đắn. Lựa chọn khóa bởi xuất thân/hảo cảm có nhãn tự nhiên, điều kiện chi tiết ở tooltip; không để lộ lựa chọn bí mật không cần thiết.
4. Rà từng avatar/prop người ở hai thành trấn đầu; gắn affordance nhất quán: NPC tương tác có tên/hiện E khi gần, NPC dân thường có câu chào ngắn hoặc hình dáng rõ là background. Tận dụng lịch hiện hữu cho 2–3 hành vi nhỏ, không nhân lên hàng chục NPC không có vai trò hoặc tạo hệ thống dân cư mới. Không để giả tương tác/nhấp không phản hồi.
5. Nhật nhiệm, tuần nhiệm, Nhàn Du, bảng thưởng và cap kỳ ngộ vẫn chạy, nhưng chuyển vào mục riêng (ví dụ “Việc thường ngày”), không là màn hình chính; không hiển thị 0/2 kỳ ngộ như checklist ở HUD/tab đầu. Giữ nơi xem thông tin giới hạn minh bạch, nhất là trước khi người chơi dùng tài nguyên.

**Nghiệm thu:** ít nhất 10 NPC tiêu biểu có 1 nhận diện, 1 đoạn thoại có ích và khác giọng; cùng dịch vụ vẫn mua bán/tặng quà/nhận võ học đúng; bản dịch đầy đủ; E/guidance và NPC thực tế đúng phạm vi; nhật/tuần, Nhàn Du, kỳ ngộ vẫn ghi tiến độ và nhận thưởng đúng. Screenshot đối chiếu trước/sau, thử 3 dịch vụ thật.

## Đợt 3 — Bản sắc môn phái bằng cách chơi (P1)
**Hiện trạng:** 23 quest Thiếu Lâm và 23 Võ Đang có khung gần trùng: trạm dịch → thảo khấu → dâng hương; khảo thí phẩm 2 dùng cùng spawn `spawn_bandit_ambush_3`, `spawn_road_hiem_dia_bandit_2`. T5 cùng khung vật liệu → tam vấn → tam thử → đại sư. Đổi địa danh thôi chưa tạo trải nghiệm riêng.

**Thực hiện**
- Điều tra toàn bộ 46 nhiệm vụ, phân loại các mục tiêu/nhánh sao chép; tạo bảng cũ/mới ghi ID, mục tiêu thực tế, địa điểm, dữ liệu điều kiện, thưởng, độ khó và migration. Giữ các quest dùng chung hợp lý (ủy thác nghề, ví dụ nộp 4 Cam Thảo); không cố làm khác mọi thứ.
- Nhập môn/khảo thí: Thiếu Lâm thử kiềm chế, trọng người yếu thế, thử tịnh tâm và giới luật bằng cơ chế đang có (lựa chọn có hậu quả, spar 1 HP, Phật pháp/biên độ, cứu trợ/chiến đấu); Võ Đang thử linh hoạt, hóa giải xung đột và dưỡng đạo tâm qua lựa chọn chiến thuật, hiệp nghĩa, Thái Cực, spar/đối thủ đúng đặc trưng. Chọn các spawn/NPC đăng ký thực sự khác nhau cho những thử thách chính; không bịa event, không biến đánh khó thành một cú bấm thoại miễn phí. Những khác biệt phải có hiệu lực thật lên tiêu chí tiến độ hoặc kết quả, không chỉ lời văn.
- T5: tạo cao trào riêng của từng môn (Tẩy Tủy Kinh: thử giữ định và vượt Võ Chướng; Tiên Thiên Thái Cực Điển: thử điều hòa và hóa giải). Giữ 4 chương, độ khó ngang nhau, tier, phần thưởng, phẩm 3 và Đại Tông Sư. Không thêm yêu cầu nghề online/đồ mua chợ.
- Giữ receipt ID, quest đã hoàn tất không reset. Đối với quest đang làm, không tự ý đổi step index/ID hoặc semantics: cần mapping phiên bản hoặc đường hỗ trợ an toàn, test save cũ. Giữ các chốt sửa Carbon: địa điểm thật, spawn thật, thắng spar thật, nộp vật liệu thật, lựa chọn khóa theo kết quả, không raw delta, không thưởng trùng.

**Nghiệm thu:** chơi hai tuyến đầu độc lập, ít nhất một khảo thí tương ứng khác mục tiêu thực sự; test 23+23 quest cả logic/hệ thống và fixture save đang dở; chứng minh độ khó/chi phí tương đương, không bỏ cổng realm/contribution/biên độ. Nếu không đủ dữ liệu để thay một endgame quest, ghi rõ blocker và không giảm độ khó bằng workaround.

## Đợt 4 — Combat tân thủ và độ nhất quán giao diện (P1/P2)
**Hiện trạng:** đánh sơn tặc đầu tiên tự cast khi vào tầm, nhân vật chưa học thân pháp; người chơi đứng đổi đòn, chưa hiểu mục tiêu/chủ động. Màn tạo nhân vật đẹp nhưng sprite pixel lớn lệch tranh; quá nhiều thuật ngữ Hán Việt.

- Giữ auto đánh/auto hunt là tùy chọn, không thay đổi combat nền. Làm rõ sự khác nhau (tự tung đòn khi có mục tiêu và tự đi săn); ngay trận luyện đầu cho thử giữ cự ly, tránh dấu báo chiêu, chờ cooldown, sử dụng tài nguyên. Chỉ dạy cơ chế có thật; nếu thân pháp chưa học, hướng dẫn di chuyển và cách học chứ không cho skill miễn phí. Tận dụng Mộc Nhân/Diễn Võ hiện có, không bắt người mới cày hoặc tạo minigame mới.
- Sau trận đầu cho phản hồi rõ ràng: hạ sơn tặc, phần thưởng/Thể Lực đã dùng, tiến độ hướng đi. Test cả auto bật/tắt, manual attack và giao diện khóa khi thiếu tài nguyên.
- Dọn UI: “Sáng Tạo Hiệp Khách” → “Tạo Nhân Vật” hoặc “Khởi Tạo Hiệp Khách”; “Hiệp Danh” → “Tên”, tiêu đề vừa đủ, giữ tên môn phái/tâm pháp/cảnh giới; giải nghĩa khi lần đầu gặp Lục Căn và ba nguồn lực. Tránh title chồng, thuật ngữ hoa mỹ nhưng thiếu nghĩa. Dùng pixel preview đúng tỷ lệ, giữ tranh thủy mặc khung, không thêm asset mới không rõ nguồn.
- Kiểm tra giao diện 1440×900, 1024×768 và màn hẹp được hỗ trợ; icon/nút đọc được, không mất khả năng truy cập giao dịch và luyện võ.

**Nghiệm thu:** chơi trận đầu bằng tay và chế độ auto; rõ lý do chiến thắng/thua, thông báo hợp lý, không tăng sức mạnh khởi đầu. Chụp UI tạo nhân vật, quest, NPC, Tâm Pháp, thành trấn và combat sau chỉnh; kiểm chứng không đứt asset hoặc lỗi JS.

## Quy trình thực thi và bàn giao
1. Xác minh base và branch, đọc AGENTS.md và docs balance/online hiện có. Không ghi đè worktree người khác; nếu origin mới hơn tích hợp có kiểm tra, không force-push. Viết tài liệu này vào docs/design hoặc docs/reports, không vượt ngân sách active docs/qa.
2. Dọn Đợt 1/2 trước (ưu tiên lỗi có thể xác minh nhanh). Tách commit nhỏ theo đợt; mỗi đợt review diff, targeted tests, chạy UI thực tế và so sánh. Đợt 3/4 tiếp theo, không gộp logic lớn với đổi wording để dễ rollback.
3. Tiêu chí kết thúc: toàn bộ type-check, lint, dependency, Knip, QA và canaries, test đầy đủ với binary assets khi có, build và smoke thật. Baseline: 294 file, 1.472 pass, 5 skip legacy/MCS, 0 fail. Số test có thể tăng, không giảm để né vấn đề. Thực tế chơi qua tạo nhân vật → đảo → trấn → một trận đầu, kiểm tra cả Thiếu Lâm/Võ Đang bằng fixture riêng rồi chơi tối thiểu đoạn chủ lực. Nói rõ những phần chưa chơi, không gọi smoke test là playtest toàn bộ.
4. Push fast-forward nhánh `ny/v3.8-stabilization` sau nghiệm thu; master không đổi, không deploy. Nếu một đợt còn blocker, bàn giao commit đã xác minh và ghi rõ việc còn lại. Báo cáo ngắn thay đổi, regression, ảnh/trích thoại trước và sau, hash, rủi ro tồn đọng.
