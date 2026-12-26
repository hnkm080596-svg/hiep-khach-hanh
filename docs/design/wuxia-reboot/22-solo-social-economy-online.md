# 22 — Hiệp Khách Hành: Solo RPG, Chợ Nghề, Chat và Thành Trấn Online (v3.8+)

**Bản thiết kế phát triển đề xuất · 26/12/2026**
Hướng đã chốt với Minh: game active wuxia RPG giống Wandering Sword kết hợp lớp xã hội của Where Winds Meet. Gameplay, AI, cốt truyện, phụ bản, boss, gia viên và nghề **chủ yếu solo**. Chỉ phát triển giao dịch nghề phụ, chat và thấy người khác tại thành trấn. Không phải MMO. Kế thừa [21 — Active progression balance](./21-balance-v38-active-progression.md). Những mục PvP/co-op/đấu đội/boss chung trong chương 16 là dự phòng, không thuộc MVP; không triển khai hoặc mở khóa chúng. Không thay đổi hệ thống combat, asset, MCS/legacy.

## 1. Trải nghiệm người chơi

**Vòng đời một ngày:** người chơi phiêu lưu; chiến đấu có thể tiêu Thể Lực, tu luyện dùng Tinh Lực, nghề dùng Hoạt Lực. Người tập Công Tượng bán khoáng thạch và trang bị; người luyện đan mua dược liệu, bán đan; người chơi chỉ thích chiến đấu có thể chi bạc kiếm được để mua đồ thích hợp thay vì phải max tất cả nghề. Người thích làm nghề vẫn có thể tự dùng đồ hoặc bán, không cần vào PvP. Sau khi về thành trấn, thấy hiệp khách khác, đọc chat, xem cửa hàng và nhận hàng; rời thành trấn quay về thế giới riêng không gián đoạn.

- **Một nhân vật, một ví Bạc**, không có tiền PvP/tiền server mới, không có điểm nghề mua bằng thời gian.
- Hoạt Lực 360, Tinh Lực 240, Thể Lực 480–840 hồi trong 24h theo thiết kế v3.8. Tiêu theo hoạt động, không quota số lượt nghề/ngày, không cooldown mới.
- Người chơi chọn 1–2 nghề đầu tư nhiều, nhưng có thể đổi nghề. Chênh lệch từ mastery và nguồn vật liệu, không ép đi theo một đường duy nhất.
- Vị trí nhân vật người khác chỉ là **bóng hình xã hội trong vùng an toàn**. Không chặn đường, không chiếm tài nguyên, không gây sát thương, không kéo quái, không can thiệp người chơi solo. NPC/quest/time riêng vẫn hoạt động.
- Có thể ẩn người khác/ẩn chat; người chơi không dùng tính năng online vẫn hưởng gần như toàn bộ nội dung.

## 2. Phạm vi MVP và ranh giới tin cậy

| Hệ thống | Runtime | Quyền quyết định |
|---|---|---|
| Render WS3D, di chuyển solo, AI/quái, cốt truyện, hiệu ứng, minigame | Client 60Hz hiện có | Client cho trải nghiệm; tiến độ/tài sản có giá trị trao đổi phải được server xác nhận tại ranh giới cấp thưởng |
| Tài khoản, hồ sơ, phiên, revision, thời gian chung | Firebase/service | Server xác thực UID, session generation và base revision |
| Hoạt Lực dùng cho hàng hóa bán được, nguyên liệu, thành phẩm, khoản bạc từ PvE/NPC/quest | Server transaction khi settle hành động tạo hoặc tiêu tài sản trao đổi | Không nhập các số dư do client tự khai |
| Ví Bạc, inventory có quyền trao đổi, listing, escrow, giao dịch, thư nhận hàng | Server canonical | Atomic, idempotent, quản lý nguồn gốc và sở hữu |
| Chat và presence thành trấn | Service realtime nhẹ | Server/provider xác thực danh tính, phạm vi thành trấn/shard, rate limit |
| Tu luyện, võ học nhân vật, content không trao đổi | Chủ yếu client + checkpoint | Chỉ xác minh điều kiện có ảnh hưởng tới hàng hóa hoặc hồ sơ công khai; không phải mô phỏng toàn bộ combat server |

Một số quỹ/tiến độ đã được xác định trong save client. **Không đồng bộ bằng cách lấy localSilver rồi ghi đè server wallet**. Trước khi mở chợ thật, tất cả đường mint/sink của Bạc có khả năng đưa vào giao dịch phải được canonical hóa. Một ví Bạc có thể chứa nhiều trạng thái kế toán (available/reserved/pending) nhưng UI không tạo hai loại tiền. Save solo cũ có thể giữ nguyên để chơi cá nhân; đồ không chứng minh nguồn gốc không được tự chuyển thành hàng P2P. Chính sách chuyển tài sản cũ phải được Minh chốt trước alpha, không reset nhầm save.

## 3. Nghề phụ và thị trường: cốt lõi kinh tế

### 3.1 Dòng cung–cầu

| Hướng nghề | Bán ra chính ở MVP | Người mua & nhu cầu |
|---|---|---|
| Khai khoáng, chặt cây, câu cá, canh nông, vườn dược, nuôi tằm | Nguyên liệu đã xác thực, phân loại chất lượng và nguồn vùng | Công Tượng/Y Thuật/Độc Thuật/Tửu Nghệ |
| Công Tượng | Nguyên liệu xử lý, phôi, trang bị chế tạo đủ điều kiện trao đổi | Người đánh PvE đang nâng cấp build; thợ rèn chuyên sâu |
| Y Thuật | Đan hồi phục, thuốc hỗ trợ, giải độc theo catalog | Combat và khám phá |
| Độc Thuật | Độc phẩm tiêu hao hợp lệ | Người có build sử dụng độc |
| Tửu Nghệ | Danh tửu tiêu hao | Tu luyện và hỗ trợ combat; tôn trọng giới luật môn phái |
| Cầm/Kỳ | Tâm cảnh, mastery cá nhân là chính | Không bắt buộc biến thưởng non-tradable thành hàng bán. Sau này có thể bổ sung dịch vụ/trang trí xã hội nếu công thức rõ ràng |

Mọi món mở bán phải có đối tượng mua thật. Bắt đầu **nguyên liệu phổ thông + đan/rượu tiêu hao đã có catalog**, sau đó mới mở đồ hiếm và trang bị có instance; không làm nhiều SKU mới chỉ để chợ đông. Trang bị hoặc phần thưởng nhân vật độc bản/đã nhận tutorial, bí kíp quest, mastery, Hoạt Lực/Tinh Lực/Thể Lực không bán. Tách thuộc tính `bound` / `tradable` / `escrowed` ở server. Đồ đã đính nhận/khóa quest giữ nguyên quy tắc.

### 3.2 Chợ ký gửi tại Thương Hội

Dùng UI CommerceHall/ConsignmentMarketTab hiện có, giữ tab mua NPC và chợ P2P tách biệt.
1. **Đăng ký gửi:** chọn vật phẩm đủ điều kiện, số lượng, giá đơn vị, xem tổng, thuế và tiền ký gửi trước xác nhận. Server khóa/di chuyển số lượng khỏi inventory có thể tiêu thụ, kiểm tra quyền sở hữu và phí.
2. **Duyệt mua:** lọc loại, tier, giá đơn vị, số lượng; sắp giá; hiển thị lịch sử giá tổng hợp khi đủ dữ liệu (không hiển thị lịch sử ví của người bán). Không lấy raw ID tài khoản công khai.
3. **Mua:** server kiểm tra listing còn tồn tại, đơn vị còn đủ, ví buyer khả dụng, cấm tự mua, transaction thanh toán và tạo quyền nhận hàng. Không mua được cùng một item hai lần.
4. **Nhận:** seller có bạc ghi ledger; buyer lấy vật phẩm qua mailbox nếu inventory chật. Mail nhận vật phẩm dùng claim ID một lần; không để tài sản đã thanh toán biến mất vì túi đầy.
5. **Hủy/hết hạn:** trả vật phẩm thật vào mailbox, giữ nguyên phẩm chất/instance, hiển thị rõ quy tắc phí. Tình trạng lịch sử có thể dọn; **quyền nhận hàng/tiền hợp lệ không hết hạn mất tài sản**. Giữ listing TTL 48h như code hiện tại, không chuyển thành quota nghề. Chỉ expiration của listing, không mất hàng.

**Mốc baseline để mô phỏng (không mặc định là balance cuối):** 3 ô ký gửi cơ bản, mở đến 8 theo lợi thế nhân vật; thuế bán 10%, ký gửi 2%, TTL 48h theo `professionEconomy.ts`. Đề xuất ký gửi hoàn trả khi bán thành công; nếu hủy/hết hạn giữ khoản phí nhỏ đã công bố, hàng trả nguyên vẹn. Không tự thêm thuế ẩn. 10% tax là sink; không cấp bạc mới khi chuyển giữa các người chơi. Bạc NPC/PvE theo cap farm hiện hành, tiền bán P2P là chuyển khoản, không trừ quota farm lần hai. Số dư có thể vượt mức bạc cap kiếm trong ngày, cap không phải giới hạn sở hữu. Thực hiện thử nghiệm trước thay đổi thông số.

**Bảo vệ nền kinh tế:** không đặt giá tự động thay người chơi; cảnh báo giá bất thường, phát hiện self-trade/circular trade từ ledger (không tự khóa tài khoản dựa duy nhất vào IP/giá), ngăn nhân đôi hoặc nhập đồ từ save chỉnh sửa. Giá NPC đóng vai trò tham chiếu/sink phù hợp, không có nguồn mua-bán NPC tạo lợi nhuận vô hạn. Không thêm hàng premium bán sức mạnh. Nếu thiếu nguồn nguyên liệu cho luyện đan/rèn, tăng giá trị nghề và cân recipe theo supply, không cưỡng ép delay.

### 3.3 Canonical settlement

Ba bước chung cho hoạt động tạo tài sản trao đổi (gather/forge/alchemy/brew và bạc chiến đấu):
- **Start/prepare:** xác thực UID, session generation, actionId, địa điểm/điều kiện, Hoạt Lực hoặc Thể Lực hiện có, recipe/ingredient do catalog server giữ, version luật. Server tạo receipt hoặc vé hoạt động ràng buộc một lần; có thể reserve tài nguyên cho transaction, hủy hợp lệ trả reserve. Không thêm thời gian chờ hoặc hạn lượt.
- **Play:** minigame/combat chạy cục bộ, kết quả chỉ là claim cần xác minh. Thiết kế verifier theo từng loại: server tính loot từ seed/recipe/mastery đã ghi; kiểm tra transcript hợp lệ và outcome theo luật deterministic. Với phần chiến đấu giàu giá trị kinh tế, chỉ cho quyền giao dịch khi đường xác minh thắng hợp lệ được thực hiện. Không tin client tự khai Perfect, XP, rarity, item payload, currency delta; không giả định một client receipt/weak map là bằng chứng server.
- **Settle:** một transaction tiêu quỹ và materials đúng một lần, sinh item/lot/provenance, ghi ledger, trả canonical version/delta và receipt. Retry cùng actionId trả kết quả cũ, không trừ hoặc thưởng thêm. Khi client offline, khóa thao tác kinh tế chung, cho retry pending hợp lệ sau reconnect; có thể chơi nội dung solo không tạo tài sản chung. Không hợp nhất số dư client bằng "last write wins".

Giữ luật cày cuốc: mastery càng cao càng nâng hiệu quả, rare tier và chất lượng; cùng HL và nguồn lực không được vượt đường cong bằng batch/replay. Không chủ trương kiểm soát người chơi bằng cooldown thay HL. Tinh Lực vẫn dùng cho dưỡng thành, Thể Lực cho loot/claim, điều kiện cảnh giới/recipe từ catalog thống nhất.

## 4. Chat (không đồng bộ combat)

**Tab:** Thế giới, Thành trấn hiện tại, thông báo hệ thống/giao dịch. MVP không cần kênh PvP, bang hội, voice hoặc inbox DM. Bật/tắt kênh, mute/block, report. Server gắn danh tính từ UID, displayName đã duyệt; client không tự gửi tên người gửi, role, thông báo hệ thống. Thông báo giao dịch lấy từ chính transaction, không từ user chat.

- Text giới hạn chiều dài (đề xuất 200 ký tự) và escape/render dạng text; không nhận HTML/ảnh/file trong MVP.
- Chống spam: rate limit theo tài khoản/cụm tin nhắn và giới hạn kích thước, ví dụ burst nhỏ + rolling quota kỹ thuật có lý do rõ. Không phải giới hạn nghề. Lưu lịch sử ngắn/bounded, phân trang 30–50 tin, tránh tải toàn bộ. Có report pipeline và quyền admin/audit, không public token, email thật, UID hoặc private save.
- Khi rớt mạng, hiện trạng thái "đang kết nối lại", không tạo tin giả thành công; retry bằng messageId, không gửi trùng. Người dùng có thể ẩn chat hoàn toàn mà solo vẫn chạy.
- UI sử dụng World HUD đúng thẩm mỹ kiếm hiệp, chỉ mở chat tại dock; không lấn không gian gameplay/không bắt buộc mở.

## 5. Thành trấn online (view-only social presence)

**MVP một trấn: Thủy Vân Trấn**. Mở online hub khi nhập thành và đã đăng nhập; rời qua trạm dịch/portal thì unsubscribe trước khi switch zone. Không mở giới ngoài thành hoặc đồng bộ boss/quest/AI/nhà riêng. Không cần người chơi chuyển map multiplayer riêng: render peers trên lớp actor visuals hiện có, stream vị trí và emote đơn giản.

- Shard/instance do service cấp, auth UID + session generation, map zone allowlist, có capacity. Alpha đề xuất 20–30 người/instance, benchmark sau hướng 40–50 theo contract cũ; không hứa đạt trước đo thực tế. Người cùng thành có thể khác shard khi đầy. Không cho client tự chọn shard ID không hợp lệ.
- Position/presence chỉ gồm public character ID, tên hiển thị, outfit/appearance catalog validated, position/heading, animation (đi/chạy/đứng/ngồi/đàn), server updatedAt. Không gửi inventory, số bạc, stats đầy đủ hoặc dữ liệu tài khoản. Vị trí clamp biên thành; không có va chạm, damage hay reward từ peer.
- Test update rate 2–5 Hz lúc di chuyển, heartbeat khoảng 15s khi đứng, expire khoảng 45s mất heartbeat, unsubscribe khi thoát; client interpolation 100–250ms. Các con số là profile thử nghiệm, không ràng buộc thời gian gameplay. Interest management theo vùng, chỉ render số peer gần đủ để duy trì FPS; reuse sprite/GLB/assets của hero, pool renderer, không tải nguyên bản đồ mỗi peer.
- Connection thực: chỉ báo "online" sau ACK. Nếu mất kết nối, ẩn stale peers và quay về town solo; không ngắt cốt truyện, NPC, shop. Reconnect handshake và chuyển zone chống ghost duplicate; privacy tùy chọn ẩn/cấm nhìn thấy người khác.

## 6. Hạ tầng và dữ liệu (giữ Firebase trước)

Hiện có Firebase Auth + Firestore REST save, CAS v3, Firebase hosting. Giữ client/asset pipeline và local kernel. Không phục hồi legacy SQL Supabase như source active chỉ để có giao dịch. Đề xuất dùng **lớp server nhỏ** (Functions/API service + Firestore transaction) cho các thao tác kinh tế; presence dùng realtime transport phù hợp (Firebase Realtime Database với presence/onDisconnect hoặc WS nhỏ nếu benchmark cần). Chat có thể bắt đầu same service + subscription; không dùng full Firestore save/60Hz để broadcast position. Chọn nhà cung cấp sau khi đo và xác nhận ngân sách/quota; không tự nâng plan hay trả phí.

| State | Owner và access chủ yếu |
|---|---|
| `character_saves/{uid}` | Save solo checkpoint riêng, CAS; private owner read |
| `accounts/{uid}`, `active_sessions/{uid}` | UID, generation, version, server time; client đọc phần của mình; server writes |
| `wallets/{uid}`, `inventory/{uid}/lots/{lotId}` | Canonical Bạc và lot/instance có nguồn gốc; client read own; server transaction |
| `action_receipts/{uid}/events/{actionId}`, `economy_ledger` | Idempotency, server cost/reward/version/audit, append-resistant, retention có kiểm soát |
| `listings/{listingId}` | Public projection listing; server write; seller internal UID restricted |
| `deliveries/{uid}/items/{deliveryId}` | Owed items/proceeds, server claim exactly once, private |
| `town_presence/{townId}/{shardId}` | Minimal public projection, trust session and expiry, no full-save writes |
| `chat_channels/{channelId}/messages/{messageId}` | Auth + membership, text quota, server send time, block/report; moderation metadata private |

Server endpoints/contracts (proposed) `session.claim/resume`, `action.prepare/settle/cancel`, `market.create/purchase/cancel/claim`, `presence.join/update/leave`, `chat.send/report`. UID lấy từ token xác thực, actionId unique theo UID + operation, client input validate strict; response có server revision và pending info; session fencing chặn stale writes. Request size/rate bounds, App Check nếu phù hợp, private admin permissions, no secrets in repo. Do not trust direct client writes for shared collections. Health checks/tracing and controlled error codes. Firestore rules + staging tests, not just REST fixture.

## 7. Kế hoạch triển khai và gate

| Phase | Deliverable | Gate trước khi mở |
|---|---|---|
| 0. Online reliability (đợt sửa hiện tại) | Xác nhận save trước rời game, config fail-closed, warning khi chưa đồng bộ, CAS conflict chặn progress; auth stale response/remote stub | Mất mạng → không thoát, reconnect → save và reload đúng; full regressions; emulator/rules và account recovery vẫn cần staging |
| 1. Authority foundation | UID/session/time, wallet/inventory ledger, item provenance, migration policy, deterministic reward validator và offline reconciliation | Owner isolation, simultaneous spends, replay, stale token/session, no client mint. Test 2 account/device synthetic. Không bật chợ shared khi chưa đạt |
| 2. Craft/gather + market pilot | Tích hợp sản xuất/nhận hàng theo HL; MVP vật liệu thường/consumable; listing/purchase/mail/sink | 2 người mua cùng listing chỉ 1 transaction thắng; no negative inventory/wallet; no duplicated/granted item; full bag safe; escrow cancel/expire; account reconnect |
| 3. Chat + town pilot | Một trấn, authenticated presence/chat, mute/block/report, UI reconnect; optional toggle | 2 tài khoản thấy nhau, đi qua portal không ghost, offline solo không lỗi; rate/spam tests; 20–30 peer test FPS/network |
| 4. Mở rộng có kiểm soát | Thêm 4 trấn theo data, tier chất lượng/hàng hiếm/trang bị có provenance, monitoring UX and economy | Playtest 7/14/30 ngày; không nghề thống trị, giá/volume/lạm phát trong giới hạn, server spend/retry/health đáp ứng, backup restore rehearsal |

Phần phase 3 không phụ thuộc hoàn chỉnh market để phát triển kỹ thuật, song ưu tiên phase 1–2 trước khi có giao dịch thật. PvP/co-op/raid/guild war **out of scope**, không cần phục vụ việc mở online này. Không triển khai tắt lock hàng loạt. MCS/legacy giữ dự phòng. Không commit binary lớn, không đẩy master/deploy production mà không có yêu cầu.

## 8. Cân bằng và số liệu để quyết định

Mô phỏng nghiệp vụ với current v3.8 baseline theo nghề, 360 HL mỗi ngày nếu tập trung; so sánh mastery 0/50/100/150/200, chi phí nguyên liệu thật. Không cố định mọi người đều Perfect. Chạy mẫu các lối chơi: 100% chiến đấu; thợ rèn tập trung; người nấu đan; người khai thác bán nguyên liệu; hỗn hợp. Tính:
- Profit Bạc / HL sau nguyên liệu, thuế, phí, tồn kho chưa bán; median/p90, không gross sales. Mục tiêu các nghề có cơ hội hữu ích khác nhau, tránh một nghề luôn cao hơn nhiều lần.
- Time-to-afford theo mốc gear/tu luyện; giá nguyên liệu đầu vào, lượng tiêu thụ đan/rượu, tồn kho và tỷ lệ sell-through. Không buộc người chơi giao dịch nếu muốn solo tự túc.
- Ledger: total minted/sunk/transferred/reserved; số dư âm hay item duplicate phải bằng 0; transfer conservation. Theo dõi lạm phát/chênh giá theo tier và ít nhất 7–30 ngày mô phỏng.
- UX: checkpoint ACK/fail/conflict, thời gian recovery, abandoned listings; average active users in town; FPS/frame time, bytes/s, peer expiry; chat delivery/duplicate/report. Bảo mật và lỗi mất tiến độ là gate cứng, giá thị trường là thứ theo dõi/chỉnh.
- Hạ tầng: ghi/đọc save mỗi active user (45s hiện tại), requests theo market/action, chat/presence throughput, latency, error/retry, chi phí theo số người đồng thời. Đo pilot, không tính phí dựa trên giả định số người quan tâm.

**Chốt:** Đầu tư server vào tính công bằng của công sức người chơi và giao tiếp xã hội, không bê toàn bộ trò chơi solo lên server. Hãy làm chợ thật tốt và an toàn trước, sau đó làm thành trấn "có người sống" thay vì cố xây MMO.
