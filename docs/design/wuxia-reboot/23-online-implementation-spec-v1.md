# 23 — HIỆP KHÁCH HÀNH ONLINE V1: ĐẶC TẢ TRIỂN KHAI

**HKH-ONLINE-1.0 | 26/12/2026 | Baseline 1b6c89b6341a85aec98af001b423d9b2e4a66601 | ny/v3.8-stabilization**

Tài liệu dành cho agent lập trình, QA và thiết kế. Đặc tả chi tiết hóa chương 21–22. Chưa implement/deploy V1. Các mô tả PvP/co-op/Supabase trong chương 14 và 16 không thuộc Online V1. Tham số ghi DEFAULT là baseline staging, chưa phải balance cuối được playtest.

## 1. Product contract

**Game solo-first active RPG kiếm hiệp + kinh tế nghề và cộng đồng online.** Không MMO; giữ thế giới PvE, chiến đấu, AI, cốt truyện, gia viên, khám phá và minigame solo. Chỉ mở:
1. Ký Gửi P2P giữa người chơi, nguồn đầu ra cho nghề phụ.
2. Chat thế giới, chat thành trấn và thông báo hệ thống.
3. Vùng an toàn Thủy Vân Trấn có thể thấy hiệp khách thật, di chuyển, đứng/ngồi, xem ngoại hình; không va chạm, damage, chia sẻ quái hoặc can thiệp quest.

Out of scope: PvP, co-op, raid, bang chiến, cướp tài nguyên, voice, DM, đấu giá, trade trực tiếp, tiền thật/cash-out. Không xóa fallback legacy, MCS, asset; không mở lock M7 hàng loạt.

**Bất biến:** một Bạc duy nhất, Hoạt Lực 360/Tinh Lực 240/Thể Lực 480–840 hồi 24h theo chương 21. Nghề/gather dùng HL, dưỡng thành Tinh Lực, combat loot Thể Lực. Không cooldown nghề, quota sản xuất hoặc hạn số lượt mới. Kinh tế thật dựa trên công sức, mastery và cung–cầu; người thích đánh quái vẫn solo được. Không mất earned reward vì túi đầy; khi chưa nhận được phải giữ entitlement. Không dùng trạng thái máy client để xác nhận tài sản có thể trao đổi.

### User story và tiêu chí sản phẩm

| ID | Hành vi | Đạt khi |
|---|---|---|
| U01 | Tạo/đăng nhập, chơi, lưu, quay lại | Không mất progress khi thoát thường; lỗi mạng được báo và retry |
| U02 | Chọn nghề, sản xuất, bán | Hàng có provenance, tiêu tài nguyên một lần, không nhân đôi |
| U03 | Mua/hủy/nhận đồ | Giá, tiền, phí, hàng đúng; túi đầy giữ entitlement |
| U04 | Chat người thật | Identity chính thức, channel scoped, spam/report/block |
| U05 | Vào trấn thấy người thật | Cùng shard, không ghost, không ảnh hưởng solo |
| U06 | Reconnect/đổi thiết bị/đổi zone | Fencing đúng, no stale write, no duplicate, fallback solo |

## 2. Ba profile mode và authority

| Mode | Save | Economy | Social |
|---|---|---|---|
| LOCAL_SOLO | Local guest cũ | Tài sản riêng, không P2P | Offline |
| CLOUD_SOLO_LEGACY | Firebase Save CAS v3 hiện hành | Tài sản riêng, không tự nhập chợ | Chat/town có thể mở riêng khi auth đạt |
| ONLINE_ECONOMY_V1 | Canonical server state + private solo checkpoint | Một ví Bạc, quỹ/sản xuất/inventory có thể trade được server xác minh | Chat/presence độc lập flags |

Mode do server cấp. Alpha V1 dùng profile tổng hợp mới tại staging, không reset game hiện có. Migration public ở §11. Khi mất mạng, không ngăn khám phá, chiến đấu riêng và cốt truyện không ảnh hưởng shared economy; reward/trading có giá trị chung cần connection xác nhận. Action có ticket đang pending retry đúng receipt sau reconnect. UI phân biệt pending/confirmed, không cộng Bạc giả. Không cho client chọn mode rồi import arbitrary local save.

- Client: Vue/Three/WS3D, simulation solo 60Hz, AI/quái, render, input, animation, minigame; state private non-economic.
- Server: auth/UID/lease, time, economy revision, wallet, inventory lot/instance, quỹ liên quan, mastery/recipe/realm/stats **có ảnh hưởng đến kinh tế**, action receipt, listing/escrow/delivery, social identity.
- Không phải dựng authoritative combat 60Hz multiplayer. Nhưng mọi đường cấp Bạc dùng chung hoặc hàng có thể trao đổi phải xác minh ở action settlement. Hash client, CAS, App Check, receipt local không chứng minh gameplay thật.
- Không trust raw client localSilver, quantity nhận được, score, rare tier, XP, timestamp, victory flag hoặc item payload. Dữ liệu solo không được ghi đè canonical. Bạc hiện một ví, server quản lý nguồn/cap/chuyển khoản; không thêm loại tiền online thứ hai.

## 3. Kiến trúc và layout repo

    Client render/kernel -> OnlineSessionPort / ActionPort / MarketPort / SocialPort
      -> versioned Callable API (auth UID + session fence + request ID)
      -> server services + pure TS shared catalog/rules
      -> Firestore transaction: wallet/inventory/receipt/listing/ledger/delivery
      -> chat channel + RTDB town presence grant, outbox hậu commit
      <- canonical delta / ACK / revision
    Local profile -> existing local owner, không gọi server economy.

**DEFAULT V1:** Firebase Auth/Hosting/Firestore giữ nguyên. Server economy dùng Cloud Functions HTTPS Callable v2 + Admin SDK/transaction; realtime presence dùng Firebase Realtime Database, không ghi position vào full Firestore save. Chat dùng scoped Firestore listener. Không chạy gameplay VPS 60Hz. Nếu benchmark presence không đạt, thay riêng PresencePort bằng WS nhỏ, không rewrite game.

Auth hiện dùng REST + sessionStorage. Trước dùng SDK realtime, tạo SessionTokenPort duy nhất UID/token/refresh/epoch; Firebase Auth SDK adapter với session persistence cho online V1, login lại có hướng dẫn, không copy refresh token qua SDK hoặc dùng ID token như custom token. CloudSaveService lấy identity/token từ cùng adapter. Giữ local mock và REST regression. Function callable lấy auth context, còn rules Admin SDK bypass nên handler luôn authorize actor/owner/version.

Functions production yêu cầu Blaze; emulator phát triển trước. Không upgrade billing, deploy hoặc thử production nếu Minh chưa duyệt. Staging project synthetic riêng. Pin SDK/CLI version, log metrics, budget alert/max instances, kiểm chứng chi phí pilot. Nếu chưa duyệt phí, báo blocker, không bỏ bảo mật để dùng direct write. Tài liệu: [Firestore transaction](https://firebase.google.com/docs/firestore/manage-data/transactions), [Callable API](https://firebase.google.com/docs/functions/callable), [RTDB presence](https://firebase.google.com/docs/database/web/offline-capabilities), [App Check](https://firebase.google.com/docs/app-check), [Functions setup/billing](https://firebase.google.com/docs/functions/get-started).

**Owner/module đề xuất:** packages/online-contracts (strict DTO, pure TS rules); functions/src/session, actions, economy, market, social, ops. src/services/online ports; src/services/market/ConsignmentServiceFactory implement server adapter; src/services/multiplayer/TownPresencePort (không duel/co-op). UI CommerceHallPanel, ConsignmentMarketTab, WorldViewport, worldHudStore projection, Settings/chat HUD. tests/online emulator + tests/e2e/online. firestore.rules/indexes và database.rules. Không import Firebase SDK/Three/Vue vào core thuần TS. Không God store. Giữ AGENTS/QA, tách helper khi vượt LOC, không xóa legacy SQL.

## 4. Identity, session, common API contract

UID lấy từ verified provider token, không từ payload. Public character ID/validated display name (không lộ UID/email). Session claim một active economy writer/account; nếu lease khác còn active trả SESSION_TAKEOVER_REQUIRED, xác nhận người dùng mới tăng generation. Tất cả mutating economy/checkpoint endpoints kiểm tra UID + generation + lease **trong transaction**. Thiết bị cũ không ghi được dù token còn hạn. Heartbeat DEFAULT 30s, TTL 90s, renew không tốn lực. Logout save ACK hoặc explicit warning/recovery, release lease, leave town, clear per-UID state. Server token refresh/revoke và account provider recovery policy; không dùng email .invalid làm recovery thật. Alpha dùng synthetic only, recovery cho public trước mở thật.

    MutateRequest<T> = { contractVersion:1, requestId:UUID, sessionGeneration:integer,
                         baseEconomyRevision?:integer, payload:T }
    MutationOk<T> = { ok:true, requestId, serverTimeMs, economyRevision,
                      result:T, delta?:{fromRevision,toRevision,changedFields} }
    MutationErr = { ok:false, requestId, serverTimeMs, code, retryable, currentRevision? }

Strict schema reject unknown fields, quantities/price negative, nonfinite, fractional, overflow, invalid Unicode; size bounds per operation. Integer Bạc, checked arithmetic. Idempotency (uid, operation, requestId) stores payload digest & result reference; same key+payload same result, same key/different payload REQUEST_ID_REUSE. Action settlement key actionId unique independent of requestId; no replay. If timeout/ACK lost query status or retry same key, not new request. Session stale cannot mutate, new active session reads own historical receipt. Retain unresolved actions/entitlements, do not TTL-delete valid owed assets. Stable IDs/seeds/time outside automatic retry; tx callback no external emit. Outbox after tx. Delta only apply if fromRevision matches and correct UID/session, duplicate no-op, stale response discard, gap fetch snapshot. Revision for wallet separate heartbeat/presence.

| Error | Client behavior |
|---|---|
| UNAUTHENTICATED / TOKEN_EXPIRED | Refresh once; keep pending, re-login if needed |
| SESSION_STALE / TAKEOVER_REQUIRED | Freeze mutations; reload/takeover confirm |
| TIMEOUT / UNKNOWN_OUTCOME / CLOUD_UNAVAILABLE | Query/retry same requestId; no success giả |
| REVISION_CONFLICT / CATALOG_VERSION_MISMATCH | Reconcile snapshot/catalog; no overwrite |
| INSUFFICIENT_ACTIVITY/SPIRIT/STAMINA | Show needed/current, no other restrictions |
| INVALID_ACTION/PROOF / WRONG_LOCATION | No reward; hint legal rule |
| RESERVATION_EXPIRED / ALREADY_SETTLED | Query state or receipt; no duplicate |
| INSUFFICIENT_SILVER/MATERIALS / INELIGIBLE_ITEM | No mutation, feedback |
| LISTING_CHANGED / LISTING_NOT_ACTIVE / SELF_PURCHASE / LISTING_SLOTS_FULL | Refresh; no charge |
| BAG_FULL / DELIVERY_ALREADY_CLAIMED | Hold entitlement or return old receipt |
| CHAT_MUTED / CHAT_RATE_LIMIT / CHANNEL_FORBIDDEN | No send, preserve draft, feedback |
| SHARD_FULL / PRESENCE_GRANT_EXPIRED | Other shard or solo fallback |
| FEATURE_DISABLED / SERVER_MAINTENANCE | Lock feature, preserve pending/owned assets |

Localized VI/EN, don't expose raw stack/provider credentials. Payload max proposal: 4KB market/chat, 64KB validated action proof prototype, checkpoint cap existing 900KB with byte check; oversized fail atomically. Limits technical, not gameplay caps.

## 5. Data model Online Schema Version 1

New collections separate from legacy save CAS v3. Canonical write server-only, private default deny, projected public docs separate (FireStore read gives whole document). Admin function enforces owner/auth/schema/state/rate, not rely on rules alone.

| Logical path | Required fields | Authority |
|---|---|---|
| accounts/{uid} | publicCharacterId, mode, status, schemaVersion, originSaveRevision?, createdAt | server, private |
| active_sessions/{uid} | generation, leaseId, expiry, lastHeartbeat | server |
| online_profiles/{uid} | economyRevision, catalogVersion, realm/selfLucCan/recipe/mastery/unlocks used for economy, classification | server own |
| online_pools/{uid} | revision, activity/spirit/stamina {available,reserved,cap,lastRefillAt,carry} | server time |
| wallets/{uid} | availableSilver,reservedSilver,earnedEscrowSilver,revision,dayBucketUTC,dailyGeneralEarned,lifetime source summary | one wallet |
| wallet_escrow/{uid}/batches/{id} | amount,sourceReceiptId,earnedAt,state | existing general reward FIFO, not market deposit |
| inventory/{uid}/stacks/{id} | itemId,gradeKey,availableQty,reservedQty,bindMode,version,lot allocation | canonical, current stack max 1000 |
| item_lots/{lotId} | itemId,sourceActionId,originalQty,ruleVersion,issuedAt,allocation lineage | server provenance |
| equipment_instances/{id} | owner,templateId,verified modifiers,blueprint/mineral,rating/bind/lock/location,sourceReceiptId,revision | phase after materials |
| prepared_actions/{uid}/actions/{id} | kind,node/recipe/encounter,zone,ruleVersion,challenge,lease/reservation,state,expiry | server-only |
| action_receipts/{uid}/events/{id} | digest,outcome,consumed,credits/revision,committedAt | durable |
| mutation_ids/{uid}/keys/{op+requestId} | digest,resultRef,status,revision,time | idempotency |
| economy_ledger/{txId} | parties,entries(source/sink/transfer/reserve),lot/receipt refs,server time | append-only private audit |
| market_listings/{id} | private seller,public item summary,quantity,price,quoteRev,state,escrowRef,expiry | server; separate public projections |
| market_escrow/{listingId} | allocations,depositReserved,seller,amount,state | same tx as listing |
| market_trades/{tradeId} | listing,buyer/seller,total,tax,refund,deliveryId,receipt,time | terminal private participants |
| deliveries/{uid}/items/{id} | entitlement type,allocations,trade/returnRef,state,createdAt,claimedAt | owed property durable |
| saved_checkpoints/{uid}/snapshots/{rev} | allowed private solo/UI state,baseEconomyRev,serverAck,hash,schema | server CAS |
| outbox/{eventId} | effect,sourceTxId,target,state,retryAt | idempotent worker |
| online_flags/{env} | protocolMin,catalogVersion,flags,maintenance/readOnly | server controls |

Lot allocation bounded, compact/merge without losing total or provenance; equipment instance one owner/location. Direct client-write deny shared docs. Existing character_saves rules owner/CAS/default deny retained for solo-legacy. Economy mode ignores legacy economic blob; never import direct UIDs/silver. Canonical version != SAVE_SCHEMA_VERSION 3. Firestore indexes listing active+category/item/price+ID, seller history, delivery status/time, expiry queries, chat sequence/time; cursor pages 30. Payload/proof string exemptions if no queries (benchmark). No full private collection list. App Check after monitor in staging, alongside auth/rules and transaction limits, not anti-cheat by itself.

## 6. Time và settlement authoritative

Server timestamps exclusively for shared quỹ, UTC day bucket, expiry, offline grants, reward receipts. Regen existing 24h policy, integer/fixed precision carry; available+reserved <= cap. Client clock predicts HUD only; no extra earned value from changing clock/reloading. Offline Chu Thiên 24h cap at 1/3 current rate for state affecting eligibility, trusted elapsed in online. Keep actual solo simulation local.

Action machine: NONE -> PREPARED/RESERVED -> SETTLED terminal | CANCELLED | EXPIRED. Prepare verifies UID/lease, actual contextual eligibility, catalog, mastery, inputs and availability; reserves exact relevant HL/Tinh Lực/Thể Lực and ingredients atomically, returns actionId/seed/challenge/ruleVersion. No new wait. Combat dungeon enter free; paid claims valid offer x1/2/3 and charge only on claim. Client plays real existing activity, submit bounded proof trace; server validates legal sequence/outcome/inputs/version, computes quality/reward from catalog, not raw result. For economic-value combat, headless deterministic verifier or server encounter receipt with validated outcome needed; if verifier not ready, market stays disabled for profile/mint source, don't accept arbitrary win. Bot/anomaly monitoring distinct; validated input does not prove human.

Settle verifies reservation/actionId/owner/generation, consumes resources exactly once, issues lot/instance/mastery/ledger, canonical revision/delta; same receipt on duplicate. If bag/escrow full hold entitlement/offer, no silent loss. Cancel releases unspent reserve exactly once, no XP/reward; technical abandoned reservation TTL initial 15 min configurable longer for legitimate activity, renewal/resume; not cooldown/day quota. On network loss query action status then same claim; committed asset never erased by expiry.

| Route needing inventory | Existing owner | Required authority |
|---|---|---|
| Mining/herbs/crop/fish/wood/silk | SessionIslandCraftActions, homestead engines | server node eligibility/minigame proof, mastery, HL, loot lot. No fake IDs |
| Forge/alchemy/poison/brew | GearForge, SessionHerbsAlchemyActions, SixArtsHomesteadModule | exact recipe and owned ingredient lots, HL, quality derived, no free XP |
| World kills/boss/dungeon | SessionCoordinatorHelpers, WorldCombatSettlement, ClaimResourcePool | valid encounter/offer, server reward and paid TL; no client numbers |
| Quest/Kỳ Ngộ/NPC/escort | WuxiaRewardApplier, KyNgoRewardApplier, SessionWorldActivityActions, NPC gift | objective receipts, actual input/gift, convoy verification |
| Buy/sell/dissolve/consume/enhance | EquipmentSystem, SilverLedger, MarketMount | verified owned items, fees, source/sink and cap; no repeated claim |
| Realm/mastery/self Luc Can/recipe gates | current kernel | only economy-relevant values authoritative; changes through valid progression |
| Market receipts/refunds | new market service | transfer + sink/reserve, never mint |
| Legacy MCS/Wu Xing/PvP/online stubs | fallback/locked | not active shared assets; verify all reachable routes before feature ON |

Do exhaustive static audit every creditSilver and direct equipment.silver, item quantity mutations, rare/mastery/stat creation. Classify each active path as validated canonical or private/disabled. Zero unclassified mint/sink before market flag. One canonical available Bạc; server general daily cap from actual computeDailySilverCapFromLucCanSum 550..6000, current 14d FIFO earned escrow per v3.8, no separate fish quota. Market proceeds transfer, not counted general cap, not duplicative credit. Earned escrow vs listing deposit/owed delivery distinct. Preserve earned item/claim when full. No syncUnifiedWallet(localSilver) API allowed to trust balance. Server current quote and displayed cap derived same rule constants.

## 7. Ký Gửi P2P — business rules and state machine

### 7.1 Product default

Chợ tại panel Thương Hội hiện có: tab NPC giữ nguyên, thêm P2P. MVP buy toàn listing, không partial-fill/bidding/direct trade. Seller tự chia stack. Public catalog whitelist server: verified raw common materials và consumables thực dùng (rèn/đan/độc/rượu). Bước tiếp theo rare materials và gear do server tạo; bí kíp quest, chỉ số, quỹ, tài sản bound/locked/equipped/mount, đặc phẩm không chứng minh nguồn gốc không trade. Không thêm SKU rác, không ép Cầm/Kỳ phải tạo hàng. Giá do người chơi đặt, không có arbitrage NPC vô hạn.

| Param | DEFAULT V1 |
|---|---|
| active listing slots | 3 cơ bản, đến 8 theo canonical giới hạn hiện hành; không có export daily count quota |
| stack qty | 1..1000 theo MAX_STACK_AMOUNT + lot balance; equipment qty 1 (sau MVP) |
| unitPrice | 1..1.000.000 B kỹ thuật, total ≤1.000.000.000 và kiểm tra integer; điều chỉnh theo playtest |
| TTL listing | 48h server time; item trả nguyên sau expiry |
| deposit | ceil(total × 2%), min 1 B, reserve seller; hoàn lại khi bán thành công |
| sales tax | round-half-up(total × 10%), clamp 0..total; sink seller proceeds |
| cancel/expiry | trả đúng lot/gear vào delivery; forfeited deposit công khai (đề xuất cần Minh duyệt thay phí cũ) |
| delivery | entitlement bền vững không hết hạn mất tài sản; riêng notification history có thể dọn |
| list queries | 30/page cursor, lowest unit price + createdAt + listingId stable; full listing |

No quota nghề/ngày. Listing slots/TTL kiểm soát storefront, không khóa production HL. UI server quote mọi phí, số tiền net; old homestead_export_quota_exceeded không áp thêm cho verified P2P. Mọi hold/deposit thực hiện canonical, no optimistic deduction.

### 7.2 Transaction workflows

    Client draft -> ACTIVE (seller item and deposit reserved)
      -> SOLD (buyer charge, seller payable, tax sink, delivery)
      -> CANCELLED (return original items, disclosed fee)
      -> EXPIRED (same terminal handling)

**Create:** check feature flag, uid+generation, profile eligibility, requested item/lot ownership + available qty, bind/lock, price/qty/slot, money available. Tx atomically move item allocations from available to market escrow, availableSilver -= deposit; reservedSilver += deposit; create exact listing+escrow+idempotency record+ledger. Never copy item into both bag and listing. On fail zero mutation.

**Browse/quote:** public safe projection only, status ACTIVE excluding expired server-time. Exact qty, unit-price, total, tax/deposit seller info, quoteRevision and expiresAt. Price immutable while active for MVP; seller cancel/new listing if changed. Cursors no expensive offset. Buyer confirms exact quote; stale quote fails without charge.

**Purchase:** in same tx read listing+escrow+both wallets+request receipt, verify active and server now < expiry, quoteRevision, buyer≠seller, funds, exact escrow/quantity. Buyer available -= total; seller available += total-tax+deposit; seller reserved -= deposit; tax sink += tax. Move exact lot/instance to owed buyer delivery. Mark SOLD, stable tradeId, receipt and revision. No second claim of seller Bạc (mail is receipt). On tx retry same outcome. If bag full, buyer paid goods retained in delivery, not rejected/lost after payment.

Example 10 gỗ × 100 B: total 1.000; seller reserve 20; buyer pays 1.000; tax 100; seller receives 900 + 20 reserve return. Net seller +900, buyer -1.000, total player Bạc -100. Cancel/expiry returns goods and sinks the announced 20 fee. No mint extra 20.
**Race:** buy vs buy, buy vs cancel, buy vs expiry share ACTIVE/revision precondition; only one valid transition, others get terminal status and no mutation. Server expiry lazy on touch + periodic worker idempotent, no side effect inside retried tx. Outbox emits receipt after commit.
**Delivery:** OWED -> CLAIMED. owner UID, claimId/requestId, allocation/instance, canonical bag capacity exact (existing page/stack logic). If full: OWED unchanged, feedback, no partial. Retry claimed returns old receipt, does not append inventory. Buyer claim puts goods into bag/storage as catalog allows, no forced auto-equip. Seller returned items same ID/grade; no deletion when notification TTL ends. Record admin recovery for corrupt entitlement.

**UI:** reuse CommerceHallPanel/ConsignmentMarketTab; Mua, Đăng ký gửi, Gian hàng của ta, Thư nhận hàng; sort/filter category/tier/price, icon, qty, actual seller display name optional, price/unit + total. Create confirmation full fees/net/expiry; buy confirmation exact quote and delivery. Busy button request ID, pending after ambiguous error, retry same ID/query status; disabled reason for bound/slots/low funds. Empty/loading/maintenance/offline, safe refresh; mailbox pending and inventory capacity, no UI success without ACK. Tax/deposit/remaining slots from server config not duplicate hardcodes. NPC shop alone still works in supported mode. Never allow LocalConsignmentMarket to write online wallet or goods; use existing port implementation replacement not delete fallback.

## 8. Chat V1 and moderation

Channels WORLD and TOWN:{townId}:{shardId}; SYSTEM backend-only. MVP no guild/DM/voice, no attachment/HTML. Model messages = messageId, channelId, publicCharacterId, serverDisplayNameSnapshot, text, serverCreatedAt, kind PLAYER/SYSTEM, moderationState. Raw UID/roles/email not public. Preferences blockedPublicIds, mutedChannels, reports private owned, staff moderation audited.

Input trim NFC, 1..200 Unicode codepoints, reject invalid controls but keep Vietnamese accents; render escaped text. Auth uid+lease and channel membership. TOWN only if valid active grant; leave town unsubscribes. DEFAULT burst 5 /10s + 30/min per UID, tunable abuse limit, not gameplay. Server time and order serverTimestamp+messageId, server creates author and SYSTEM messages; client cannot supply name/role. Idempotent send keyed by requestId/messageId, retry same ID (no dup). History 30/page cursor, bounded recent listener; proposed 7d chat retention + separate report retention policy, confirm before public. Mute/block/report, staff review & reason/expiry, no automatic account ban solely due to reports or shared IP. No token/private save logs.

UI chat dock tabs, unread badge, mute toggle/hidden chat, pending spinner, reconnect status, text draft on network loss. Do not send stale draft after account/channel switch. Blocked peer filtered in message UI and server enforced in targeted privacy features; user can turn chat off. Moderation errors server-safe VI/EN. Connection to social not prerequisite for solo.

## 9. Thành trấn online light-social presence

**Whitelist MVP:** town_gia_hung (Thủy Vân Trấn), real registry ID. Other towns only after geometry/FPS/latency test; not automatically regionCategory=town. Solo outside town unchanged; no remote collider/aggro, reward, peer combat targeting, shared NPC quest/resource scheduling. Cosmetic position/emote only, optional inspect appearance public summary. No tradeable stats disclosed via peer projection.

**Membership:** server townJoin verifies UID/current lease, online opt-in, unlocked town/context; chooses shard via allocator. DEFAULT soft cap 24, hard 30; benchmark with 25 synthetic clients; 40–50 only after load gate, not target promised. Server-issued presenceGrantId, peerId pseudonymous, townId/shardId, generation, mapVersion, expiry, allowed bounds. Claim/reserve capacity transaction Firestore, mirror RTDB grant via outbox idempotent. Cross-store writes not atomic: reservation REQUESTED→GRANTED only ACK after mirror present; timeout/fail expires/releases counted slot; rejoin/leave reconcile. Only one active grant per generation, invalidate old generation on takeover, TTL cleanup.

RTDB logical structure:
- presenceGrants/{uid}: server-only writes, own read, peerId, townId/shardId, generation, expiresAt, allowed bounds. Client can't set grants or choose arbitrary room.
- townPresence/{town}/{shard}/peers/{peerId}: location x,z, quantized heading, animation, seq, updatedAt; own write iff verified grant, auth UID mapped peerId, correct town+shard, generation, expiry, field shape, finite bounded coordinates, advances sequence. Client write cannot change actor/appearance/name.
- peerPublicProfiles/{peerId}: server-projected name/validated outfit/sprite ID/emote allowlist; only scoped readers. No account identifiers, wallet/gear stats/private save.
- onDisconnect removes current grant's peer node only; old-session disconnect must not delete a new grant/avatar (unique peerId per presence lease). Stale peers expire/fade. Renew grant under active lease. Server/rules enforce scoped read and own write, no global presence subscription.

**Transport profile DEFAULT:** moving 4Hz (2–5Hz tuning), threshold position/heading delta, sequence, stationary heartbeat ~15s, expire/fade after 45s; heartbeat separate membership feed, not movement broadcast. Interpolation buffer ~150ms, extrapolation max 0.5s; actual scene transition teleport and cancel old interpolation. Bounded subscription interest cells/radius; cap renderer 20 nearby peers adaptive 10–30. Rendering cap alone doesn't reduce network: 25 players all-to-all movement at 2–5Hz = 1.200–3.000 delta deliveries/sec before overhead. Measure actual per-client + aggregate bytes and frame time, subscribe only relevant cells/shard subset; if RTDB interest model cannot enforce scoped efficiently, reduce shard/rate or use WS adapter. Reuse hero assets, fallback appearance, pool render objects. No 60Hz movement broadcast.

State SOLO→JOINING→ONLINE→RECONNECTING→ONLINE or SOLO_FALLBACK. Only show online after server ACK and real subscription active. Timeout/shard full/offline -> solo town without blocking quest. Zone token/generation discards late response. Leaving portal/travel/logout unsubscribes and release grant before scene; reconnect claim snapshot, no duplicate avatar. Toggle hide peers for FPS/privacy, toggle leave online town. UI badge true status + actual peer count. Transport remote stub from prior patch must never claim success just because URL set.

## 10. API catalogue V1 (logical Callable endpoints)

All mutations use common envelope §4, auth-derived UID, session, strict Zod and bounded request. No actorUid, grant amount or raw item attributes as authority in input. Output serverTime/revision/receipt/delta. Functions naming chosen by implementation, contracts and errors mandatory.

| Operation | Required logical input | Output/side effect |
|---|---|---|
| onlineBootstrap | clientVersion,protocolVersion,catalogVersion | mode,gates,serverTime,requireUpgrade |
| sessionClaim | takeoverConsent,optional label | generation,lease,expiry,projection |
| sessionHeartbeat/release | leaseId | renew/revoke, presence grant invalidate |
| economyGetSnapshot | knownRevision? | own balances/quỹ/inventory/progress/pending receipts |
| economyMutationStatus | operation,requestId | own committed/pending/unknown |
| actionPrepare | kind,node/recipe/encounterId,owned inputs,quantity,zone,ruleVersion | actionId,challenge,reservation,cost,expiry |
| actionSettle | actionId,proofType,bounded proof,ruleVersion | computed reward/receipt/delta |
| actionCancel/Get | actionId | terminal status or exact release |
| rewardOfferClaim | offerId,multiplier 1/2/3 | validate earned offer, paid stamina once, reward delta |
| npcBuy/npcSell/equipmentDissolve | catalog/item IDs,quantity,quote version | server price, item/wallet change |
| checkpointPut/Get | base checkpoint revision,base economy revision,private allowed fields | save ACK revision or conflict, no canonical overwrite |
| marketBrowse/Own | cursor,filters/status,sort | safe projection page |
| marketGetQuote | listingId | exact qty,total,quoteRevision,deadline |
| marketCreateListing | stack/instanceId,itemKind,qty,unitPrice | listing ID, exact held item/deposit, delta |
| marketPurchase | listingId,quoteRevision | tradeId,deliveryId,charge/tax,delta |
| marketCancel | listingId,expectedQuoteRevision | return delivery, fee, receipt |
| deliveryList/Claim | cursor or deliveryId | owed state or one-time inventory delta |
| chatHistory/Send | channelId,cursor / channelId,text | history page / messageId,time |
| chatBlock/Report | publicCharacterId,setting / messageId,category,note | preference/private case |
| townJoin/Renew/Leave | townId,mapVersion / grantId | membership,peerId,shard,expiry,network state |
| ops/adminModeration | authenticated role + case/target,reason | audited operator result |

Example result (not client payload): ok:true, actionId:act-example, state:SETTLED, activitySpent:10, lots:[{lotId:lot-example,itemId:canonical-item,qty:2}], economyRevision:105; client at rev104 apply delta once then ignore repeat rev105. If at rev103, fetch snapshot/delta sequence.

## 11. Save, pending recovery, migration

Existing correct fixes (b3fe95e): cloud exit requires ACK positive revision; error/timeout stays active with banner, retry; invalid cloud config fail closed; stale responses rejected, CAS conflict freezes progress. Preserve. Abrupt browser kill/mobile background may lose not-ACK private local progression. New phase adds durable minimal outbox + canonical state, not guarantee networkless unverifiable reward.

- Economy revision independent of private checkpoint rev. Server checkpoint allowlist non-economic solo fields, catalog/version and account ownership. Do not persist full canonical state inside editable save blob or read it back as economics. Canonical state always rebuild projection on restore; old client can't change it. Existing save order restore→reset runtime→settle offline, server trusted elapsed for canonical state.
- Before exit, block user mutations, flush pending settled receipts + checkpoint, wait ACK or show retry. beforeunload warning best-effort, keepalive not guarantee. Client IndexedDB/session outbox minimal UID/mode/actionId/requestId/baseRevision/generation/proof/digest; no raw token/password, no authoritative balance. On same account reconnect query server actions/receipts/snapshot before retry. Wrong UID never read/send; stale generation resync with valid lease and ask server status. Server owes/receipts persist if device lost; private unconfirmed progress may be lost, clear UX.
- If conflict, freeze shared mutation and show reload/resume/cancel, no last-write-wins. If last ACK unknown, query receipt. New profile creation server-idempotent, network/permission error != no account. Only verified missing doc creates.
- Recovery: current synthetic email auth limitations require real verified email/identity provider/support route + policy reset/revoke before public launch. Don't change legacy username IDs implicitly. Logout clears identity/presence per UID; don't erase pending action entitlement.
- **Migration DEFAULT staging only:** new ECONOMY_V1 test profiles in separate environment. Existing solo saves untouched; keep private utility of old resources. Client-owned legacy blob cannot prove provenance; never silently grant tradeable legacy rare gear/Bạc. Public migration option recommended preserve old private progress and bound assets; choose audited initial canonical wallet/progression grants for eligibility after Minh approves. One mode/profile active at a time, no local/online double spend.
- Migration dry-run: UID, source rev/schema, counts and candidate conversions, backup immutable, no writes; approved migration with idempotent migrationId, CAS exact source rev, mapping receipt, no destructive reset. Repeated reload/import must not mint. Rollback preserves solo predecessor, canonical shared transactions cannot be reversed unilaterally. Feature disabled read/claim/refund if safe; don't strand committed goods.

## 12. Security, monitoring, cost and availability

- Auth rules default deny; use official SDK/provider, App Check if supported and monitor before enforcement, rate limit sensitive endpoints, no secret in VITE variables/repo/logs, least privilege backend service account, no admin credentials client. CSP/render text only, review third-party scripts and injection risk. Admin role verification and action audit.
- Emulator tests rules: unauthenticated deny, owner allowed own private read, cross UID/list/write denied, canonical writes denied even owner, legacy CAS correct create/rev+1/default deny; stale session/wrong grant/write profile projection denied. RTDB rules membership scope + own peer fields + server time/seq/bounds checks. Functions must implement own checks because Admin SDK bypasses rules. Staging only, production configuration/rules version confirmed separately.
- Feature flags server-side: ONLINE_AUTH, ECONOMY_WRITE, MARKET_READ, MARKET_WRITE, DELIVERY_CLAIM, CHAT, TOWN_PRESENCE independent. Default false; local client flag cannot unlock server. Market read-only while writes paused, committed deliveries still safe claim; if incident warrants pause claims retain all rights. PvP/coop/guild always locked. Version min supported, maintenance/rollback with no destructive migration.
- Logs requestId/actionId/server revision/error codes/timing, sanitized UID hash/role; no messages full text in normal ops logs, no credentials. Alerts on ledger nonconservation, negative/duplicate asset (stop writes), unknown receipt stuck, spike failure/retry, session fence anomalies, lease expiry, stale grant, rate abuse, p95 latency, quota/budget; operator runbook disable affected feature, preserve evidence, reconcile transaction/lot/delivery, recovery script dry-run and approval. Backup/export canonical data, restore rehearsal isolated, validate totals and receipts after restore. Never manual credit without ledger reason/admin idempotency.
- **Targets to benchmark, not SLAs promised:** p95 API ACK <750ms launch region synthetic, p95 chat delivery <2s, presence interpolation <250ms moving, cleanup stale ≤60s; zero financial invariant breach even under concurrency/retry. Client FPS within 15% solo baseline on target device for 20 visible peers; adaptive culling. Measure 25 agents in one shard moving/idling/reconnect; interest subscriptions and aggregate/per-client bytes measured before render. All-to-all delta 1.2k–3k/sec at 25 × 24 peers ×2–5Hz; reduce fanout.
- Cost model: checkpoint interval 45s implies <=80 writes/active account/hour before dedupe, 100 active ≈8k/h + extras. Market transaction touches measured docs; chat listener reads ~messages × active authorized subscribers; presence bytes across subscribers, not renderer count. Record p50/p95 docs/request + payload, DB index costs, requests/second, cloud quota and actual billed usage. Do not promise free production; staging emulator first, bounded instances/budget, Minh approves billing.

## 13. QA / Definition of Done

Baseline prior 1444 pass, 5 intentional legacy skip (not evidence V1 passes), local mock network smoke 6/6 normal and outage fixed. New gates run full repo npm run verify + test:online:emulator + deterministic tests + 2-browser Playwright synthetic + performance pilot. Use fake test accounts, block production endpoints. Separate defect ledger and QA reports.

| ID | Test | Expected |
|---|---|---|
| A01 | auth missing/invalid/expired/config typo | fail closed; no mock success online |
| A02 | login A then B, late reply A | B ownership intact; request A cannot write under B |
| A03 | same UID 2 devices, takeover | latest generation only mutates, old paused |
| A04 | stale tokens, logout, wrong UID, read/list unauthorized | deny; privacy intact |
| S01 | network normal creation/travel/save/relogin | exact state/ACK rev |
| S02 | Firestore/Functions unavailable while leaving | stay active, banner retry; reconnect restores |
| S03 | server commit but response lost, same request retry | same receipt/delta, not double grant |
| S04 | app close after pending then reload | query own status, valid recovery; no other UID leak |
| S05 | CAS conflict/quarantine and reload, old snapshot | no overwrite; freeze valuable mutations |
| S06 | mode/schema migration dry-run + repeated restore | save old preserved, idempotent, no unverified assets |
| E01 | 3 quỹ regen 24h/midnight/clock skew | trusted server equality; cap/precision correct |
| E02 | 0 HL, prepare+cancel, empty inventory, fake catalog | no economy result, exact reserve return |
| E03 | prepare valid gather/craft, settle twice/new requestId | cost/EXP/lot once |
| E04 | expiry/cancel/settle race; timeout retry | one terminal, no duplicated fee/reward |
| E05 | impossible minigame proof, invented node/wrong zone/tier | reject no grant |
| E06 | world combat/dungeon forged outcome, crafted client Bạc payload | no canonical mint |
| E07 | NPC buy/sell/dissolve, bound item | canonical source/sink and proper checks |
| E08 | full silver escrow + full material bag | hold claim or entitled delivery, no lost paid reward |
| E09 | legacy local save modifies balance → market buy | cannot spend unverified Bạc |
| E10 | randomized conservation property: sum entry, lot split/merge, reserve | nonnegative, no mint/duplicate except explicit source |
| M01 | list verified stack, same goods consumed/listed again | hold and exact fee; second rejects |
| M02 | price/qty invalid, cast overflow, insufficient Bạc | zero mutations |
| M03 | buy quoted listing by B, seller receives net, buyer delivery | exact arithmetic 1000/20/100 example |
| M04 | simultaneous two buyers & duplicate request | one purchase, loser no charge |
| M05 | buy/cancel/expiry race | one terminal, correct fee and goods |
| M06 | expired/stale quote/self buy | rejects; unchanged |
| M07 | full bag purchase, retry claim after space | OWED survives, claim once |
| M08 | expired mail notification, delivery re-query | entitlement persists |
| M09 | own/cross-user listing/delivery and direct data write | correct permissions, private details hidden |
| M10 | market paused while escrow/delivery pending | assets safe, recovery path exists |
| C01 | normal CHAT WORLD and TOWN, actual identity | correct channel, escaping, sender server owned |
| C02 | forgery SYSTEM/actor, invalid text/oversize, spam | reject/mute feedback, no privilege |
| C03 | duplicate messageId, reconnect/reload | no duplicate render, cursor history |
| C04 | block/mute/report, admin role | correct UX/privacy, private case, audit |
| P01 | two browser contexts enter same Thủy Vân Trấn | peer appears/moves/emotes, cosmetic only |
| P02 | other zone/other shard unauthorized read | no peer leaks, no wrong-zone update |
| P03 | forged peer/position/seq/grant, stale lease | rejected |
| P04 | leave/portal/tab kill, rejoin and old disconnect | no ghost/duplicate; new avatar unaffected |
| P05 | shard full; mirror outbox failure | no capacity leak, fallback solo, reconnect |
| P06 | no network social service, 25 users moving/idling/reconnect | solo content intact; bytes/fps targets with interest culling |
| F01 | default flags off, old client, version mismatch | no online mutation/UI fake connection |

QA proof includes screenshots/JSON of both normal and offline, test logs exact commit, emulator configuration, seed/test count; no live account/secret. A unit pass doesn't prove rules are deployed. Load/cost tests staged. All P0 economic invariants pass before enabling market. Explicit feature gates individually not global M7 flip.

## 14. Implementation handoff matrix and code references

| Workstream | Existing path to inspect | Integrate |
|---|---|---|
| auth/session/save | services/firebase/FirebaseAuthService.ts, FirebaseSession.ts, FirebaseCloudSaveService.ts, save/CloudSaveSyncHelper.ts, WorldViewport/useWorldViewportMount | port authority/fence/checkpoint/outbox, preserve b3fe95e behavior |
| shared economy | core/economy/SilverLedger.ts, contracts/professionEconomy.ts, equipment/EquipmentSystem.ts | pure rules, server canonical wallet/lot/provenance |
| action verifiers | SessionIslandCraftActions, minigame engines/MinigameReceipt, ClaimResourcePool, WorldCombatSettlement | prepare→settle server verifier, local paths preserved |
| trade | services/market/ConsignmentServiceFactory.ts, core/market/LocalConsignmentMarket.ts, CommerceHallPanel.vue, ConsignmentMarketTab.vue | staged server port; no duplicate mutation |
| presence | services/multiplayer/WorldMultiplayerClientService.ts, useWorldM7Controller, WorldViewport, Ws3dWorldHost | independent TownPresencePort/peer renderer; don't unlock duel |
| chat | M7 local projection/locale | ChatPort + channel scoped server + UI |
| flags | core/contracts/launchScope.ts and server config | per feature, existing global locks keep multiplayer off |
| tests | src/services/firebase tests, existing save/property/QA; new emulator suite | test all above; no production data |

Agent deliver named contracts/types, endpoint schema docs, migration scripts dry-run, database rules tests, generated data/index config, UI tests, source provenance route map, emulator output, git commits. Document every departure from roadmap. Keep local and online branches clean. No secret files, large assets, generated dist or database dumps.

## 15. Milestones and dependencies — acceptance-driven

| Milestone | Depends | Deliverable / gate |
|---|---|---|
| M0 reliability | current b3fe95e | Preserve exit ACK/auth conflicts; add recovery/outbox, unify SDK identity, emulator rules/CI; staging ready, feature flags OFF |
| M1 canonical economy foundation | M0, approved staging infra | session/time/pools/wallet/lot/provenance/ledger & receipts, canonical projection, no raw wallet sync, tests A/S/E; profile fresh alpha only |
| M2 action authority & market material/consumables | M1 | all active mint sources verified or intentionally private/disabled; MVP chợ transaction and UI, source/sink tests; only now allow staged market |
| M3 town + chat | M0 authenticated session; can develop independently of M2 | one town, genuine transport, shard grant, chat moderation/rate, 2 accounts + 25-peer performance; separate server flags |
| M4 pilot / tuning | M2+M3 gates | 7/14/30 day sim or test cohort, supply/demand and wallet telemetry, recovery rehearsal, rare/gear only after verifier, expansion by town allowlist |
| M5 public alpha | Minh approves migration/budget & gates all pass | phased rollout, monitor, feature kill switches, recovery plan, no legacy deletion |

The work order prioritizes market integrity; social transport may begin once M0 is stable. No calendar promises without implementation estimates; define scope MVP first and deliver sequential reviewable changes. PvP/co-op remain permanently out of this V1 spec.

## 16. Tuning defaults, balance validation, decisions needing Minh approval

One player can spend 360 HL/day fully recovered, e.g. 36 common gather 10 HL or 18 precious 20 HL. Not forced to grind daily. Model 7/14/30 days at mastery 0/50/100/150/200, mix pass/good/perfect (do not assume everybody perfect). Compare net profit/HL after material purchase + fees, not gross sales; XP/day, time-to-afford craft/upgrade, recipe demand, price spread, sell-through/stock, rare supply by tier, count real sources/sinks/transfer; no one profession always several times more rewarding. Test fighter buys materials/gear, craft specialist sells, gather specialist supplies, mixed solo. Keep solo economy playable without relying on other users. Server law and UI one SSOT.
Decisions required before public: (1) billing provider budget/region, no paid plan auto enabled; (2) recovery route/migration old profile—preserve solo, no unverified assets transfer; (3) listing fee/cancel policy 2%/10% initial, expiry and material whitelist after simulation; (4) social moderation/retention/privacy and capacities after pilot; (5) all currency mint paths verified or excluded explicitly. No approval needed to implement/test staged spec under current scope; never activate public economy on these assumptions.

## 17. Release definition

For each phase: verified baseline and clean checkout -> implement tests -> local/emulator -> two synthetic browser smoke with typed errors -> full verify -> report exact test/commit and outstanding limitations -> review -> protected staging/approval for live. Branch stabilization or separate feature branch, no force/master, no production data modified without authorization. Store evidence and requirement mapping. The accepted online V1 endpoint is a good solo game with real market/chat/presence, not a multiplayer engine.
