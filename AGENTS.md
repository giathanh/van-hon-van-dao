# AGENTS.md — Vạn Hồn Vấn Đạo

Hướng dẫn và quy ước bắt buộc khi làm việc với repo `van-hon-van-dao`.

## Tổng quan & Tech Stack

- **Thể loại**: MMORPG tu tiên 2D trên trình duyệt.
- **Client**: Phaser 4 + Vite 8 + TypeScript (`src/client/`, build ra `dist/`).
- **Server**: Colyseus 0.18 + Express 5 + PostgreSQL (`src/server/`, build ra `dist-server/`).
- **Runtime**: một tiến trình Node.js phục vụ cả static client, REST API (`/api/*`), `/health` và WebSocket trên cổng `2567`.
- **Package manager**: `pnpm` (phiên bản khóa trong `package.json`), ESM (`"type": "module"`).

## Lệnh thường dùng

```bash
pnpm install
docker compose up -d postgres
export DATABASE_URL=postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu

pnpm run dev:server     # :2567 (tsx watch)
pnpm run dev:client     # :5173 (vite.config.ts proxy REST + Colyseus WS sang :2567)

pnpm run typecheck      # client, server (build ra dist-server/), rồi test và script .ts (tsconfig.tools.json)
pnpm run lint           # oxlint (.oxlintrc.json): quên await, import và biến thừa; chạy sau typecheck vì test đọc kiểu từ dist-server/
pnpm run build          # vite build && pnpm run build:server
pnpm test               # build server rồi chạy test/*.test.ts trên PostgreSQL thật
node test/load.ts       # load test 20 client (LOAD_CLIENTS=N để đổi số lượng, quá `WORLD_CAPACITY` thì tự nới phòng để thử giới hạn mới)
pnpm run measure        # build rồi đo lượng tải lần đầu và FPS bằng Chrome (docs/performance.md)

# Khôi phục public/assets (bị gitignore, phân phối qua GitHub Release ghim trong scripts/assets.lock, có kiểm tra SHA-256)
FETCH_ONLY=public/assets sh scripts/fetch-assets.sh
pnpm run cleanup        # liệt kê rác chiếm ổ cứng (worktree đã merge, file tạm, bộ đệm build, image không tên); thêm --yes để xóa
pnpm run art            # tải ảnh nguồn, cắt lại ảnh chuyển động, chạy kiểm tra chuẩn hóa (Python 3.12+ và design/requirements.txt)
pnpm run art:write      # như trên và tạo lại son-thon, quai, lop, trang-suc, atlas, icon, catalog
```

- CI (`.github/workflows/ci.yml`) chia file test cho hai máy, mỗi máy chạy 3 file cùng lúc. Một file quá dài thì tách ra; đừng tăng số file chạy cùng lúc vì nhiều test đánh theo thời gian thật, máy bận là lỗi.
- Test yêu cầu PostgreSQL thật (mỗi file test tự tạo và xóa DB riêng). Đổi địa chỉ bằng `TEST_DATABASE_URL` nếu khác `postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu`.

## Cấu trúc chính

| Đường dẫn | Vai trò |
|---|---|
| `src/server/WorldRoom.ts` | Phòng chơi Colyseus: di chuyển, chiêu thức, quái/boss, bí cảnh, reconnect, `savePlayer`/`reloadPlayer` |
| `src/server/character.ts` | Đọc, khóa hàng và ghi nhân vật (`withMyCharacter`, `withCharacters`, `lockCharacters`, `withDefaults`) |
| `src/server/player-data.ts` | Một nơi khai báo dữ liệu nào của `Player` được nạp, lưu và mang sang phiên mới (`PLAYER_RULES`), cùng các bảng theo phiên của phòng (`SessionTables`); trường mới phải có luật ở đây mới biên dịch được (`test/player-data.test.ts`) |
| `src/server/stats.ts` | Nguồn chân lý cho `REALMS`, `TITLE_BONUSES`, `beastBonus`, `gearBonus`, `computeBonus`, `derivedStats`, `guildBonusPct`, `partyBonusPct` |
| `src/server/rules.ts` | Luật thuần dùng chung giữa server và client (`SKILLS`, `COOLDOWN_MS`, `TOP_LAYER`, `LAYER_CULTIVATION`, `tribulationNeed`, `realmProgress`) — không import module chỉ có ở server |
| `src/server/weapon-rules.ts` | Bảng số của 8 vũ khí (luật thuần, dùng chung): hệ số sức mạnh của từng chiêu, tầm đánh thường, Q, W, phần trăm hồi máu của E và lời giới thiệu ở màn tạo nhân vật. Chỉ sửa số ở đây; đọc qua `weaponSkills(vũ khí)` và `healSkill` trong `rules.ts` |
| `src/server/cast-rules.ts` | `castStats`: một nơi trả lời một lần ra chiêu tốn gì và làm được gì (hồi chiêu, linh lực, tầm, hệ số, hồi máu, hút máu, mức hiệu ứng). Phòng chơi hỏi qua `WorldRoom.castStats()`, bảng thông tin chiêu, Tự ra chiêu và Treo máy gọi thẳng; đừng đọc `COOLDOWN_MS` hay `SKILL_STATS` cho năm chiêu ở chỗ khác. Game thật luôn trả số gốc trong bảng (`plainCast`) |
| `src/server/skill-growth-rules.ts` | Kỹ năng lớn lên theo 9 đại cảnh, cấp và nhánh (luật thuần, số tạm). Chưa có trong game thật: chỉ server test nối `grownCast` vào `castStats` bằng `/dev?stage=`. Trong Huyết Sa và Vấn Kiếm Đài không tính. Bảng sát thương ở từng đại cảnh: `design/mo-phong-dai-canh.ts` |
| `src/server/defense-rules.ts` | Loại sát thương, thuộc tính, xuyên giáp và chân thương của vũ khí, phòng thủ theo loài và máu bù trừ (`defendedHp`). `BASE_MONSTERS` giữ máu gốc để mô phỏng, game đọc `MONSTERS`. |
| `src/server/damage-rules.ts` | Sát thương đòn của người chơi lên quái (`resolveDamage`, luật thuần, dùng chung): số hiện trên màn hình, phần thật sự trừ vào máu (cũng là số để chia thưởng) và phần đánh dư, cùng bảng bậc đòn `HIT_TIERS` (chí mạng, cực chí mạng). Server và bảng thông tin chiêu đều gọi hàm này, đừng tự cộng lại (`test/damage-rules.test.ts`) |
| `src/server/damage-over-time.ts` | Sát thương theo thời gian lên quái (luật thuần, dùng chung, giờ do bên gọi đưa vào): bảng số `OVER_TIME`, chiêu nào gây hiệu ứng gì (`woundOf`), chiêu nào kích nổ (`burstOf`), cách chia một đòn thành đòn đầu và các nhịp (`splitOverTime`), và sổ ghi ai đang gây gì trên con nào (`Wounds`) |
| `src/server/vi-format.ts` | Số và giờ kiểu Việt Nam (dùng chung). Node trong image chỉ có dữ liệu tiếng Anh nên code server không gọi `toLocaleString` hay `Intl` (`test/vi-format.test.ts`) |
| `src/server/sects.ts` | 9 tông môn và bảng đổi tên tông cũ (dùng chung). Lý do ghép: `docs/story/game-name-mapping.md` |
| `src/server/world.ts` | Dữ liệu 12 bản đồ, cổng, NPC và quái (`bicanh:*` tạo động trong room, `nongtrai:<characterId>` là nông trại riêng) |
| `src/server/farm.ts`, `farm-rules.ts` | Nông trại: API `/api/farm/*` và luật thuần dùng chung với client (giống cây, vật nuôi, giá, vị trí ô ruộng và chuồng, `baseMap`) |
| `src/server/shop.ts`, `shop-rules.ts` | Cửa hàng: API `/api/shop` và luật thuần dùng chung với client (trang bị theo bậc `GRADES`, vật phẩm có lượt mua mỗi ngày). Giá trang phục vẫn ở `fashion-rules.ts`, thú cưỡi và cánh ở `extras.ts` |
| `src/server/tower-rules.ts`, `tower.ts` | Tháp Thử Thách sau Đạp Thiên: máu và đòn của Tháp Linh theo tầng, danh hiệu tháp, mùa theo tháng (luật thuần, dùng chung), ghi thành tích và API `/api/tower` |
| `src/server/monster-camps.ts` | Bãi quái: khai báo trong `MONSTER_CAMPS` của `world.ts` (tâm, bán kính, loài, 5–7 con), số con và giờ hồi sinh 8–20 giây theo số người đang săn, đi lại trong bãi, đi vòng vật cản hoặc quay về (luật thuần, `test/monster-camps.test.ts`, đo thời gian: `node test/monster-camps-bench.ts`). Đang để trống: quái ở các bản đồ hiện có vẫn đặt tay |
| `src/server/monster-kinds.ts` | Bốn bậc (`TIERS`) và sáu vai (`ROLES`) của quái: cỡ, máu, đòn, hồi sinh, hành vi, hệ số thưởng `kindPay`, hướng mặt và đòn sau lưng (luật thuần, dùng chung). `Fight` giữ trạng thái của một trận, tự bỏ khi quái hồi sinh hoặc về tới bãi |
| `src/client/monster-marks.ts` | Dấu hiệu của bậc và vai dưới chân quái: màu, vòng, giáp trước lưng đỏ, dấu đất của quái rình. Cỡ hình và chỗ đặt tên ở `monsterLook` trong `monster-tex.ts` |
| `src/server/world-boss.ts` | Lịch, máu và tên của boss thế giới (luật thuần, dùng chung với client) |
| `src/server/world-events.ts` | Sự kiện theo giờ và thời tiết: Lôi Văn Thú khi giông, Dạ Linh Thảo lúc nửa đêm (luật thuần, dùng chung với client) |
| `src/server/drops.ts`, `design/mo-phong-roi-do.ts` | Quái nào rơi bậc nào và tỉ lệ (server gieo, người chơi xem ở Cửa hàng → Đồ rơi), và mô phỏng số giờ để đủ bộ, cùng thu nhập mỗi giờ ở bãi có đủ bậc và vai so với hiện nay. Chỉ số từng món ở `DROP_GEAR` trong `shop-rules.ts` |
| `design/mo-phong-vu-khi.ts` | So thời gian hạ mục tiêu của 8 vũ khí trước và sau khi đổi luật, ở cảnh giới đầu, giữa, cuối và trong Huyết Sa; lệch quá 12% thì báo lỗi. Luật sát thương mới thì thêm một hàm `Strike` rồi gọi `compare` |
| `design/mo-phong-tu-vi.ts` | Mô phỏng đường lên Đạp Thiên: chạy đúng bộ Treo máy trên bản đồ thật để đo tu vi mỗi giờ, rồi in thời gian tới từng cảnh giới của người chơi 1 giờ và 10 giờ mỗi ngày (`test/pace.test.ts`) |
| `src/server/moderation.ts`, `moderation-rules.ts` | Chặn, báo cáo và quản trị: API `/api/moderation/*`, giới hạn dùng chung với client |
| `src/server/announcement.ts`, `src/client/announcement.ts`, `src/client/admin/announcement.ts` | Thông báo toàn server của quản trị viên: lưu trong `server_announcement` và gửi tới mọi bản đồ qua `state.announcement`, dải thông báo trên HUD cùng chỗ đặt nó, tab Thông báo của `/admin` (`test/announcement.test.ts`) |
| `src/server/map-channels.ts` | Kênh bản đồ (luật thuần, dùng chung): số chỗ của cả thế giới `WORLD_CAPACITY`, số người mỗi kênh, xếp kênh, giờ đóng kênh, và `sameChannel(a, b)` để hỏi hai thứ có gặp nhau không |
| `src/server/view-range.ts` | Ai đủ gần để gửi cho một người chơi (luật thuần): khung nhìn rộng nhất (dừng ở mép bản đồ như camera), hai lề bắt đầu và ngừng gửi, lưới ô vuông `NearGrid` (`test/view-range.test.ts`) |
| `src/server/passages.ts` | Luật đứng ở đâu thì sang được bản đồ khác (dùng chung): gần cổng, hoặc bước vào khu ruộng Sơn Thôn để tới nông trại (không có cổng) |
| `src/client/loading-gate.ts`, `loading-screen.ts` | Màn hình loading `#loading`: che khi vào game và khi đổi sang bản đồ chưa có atlas hay nền, tự đóng sau 10 giây khi đổi bản đồ; khi vào game thì sau 10 giây không có tiến triển, tối đa 30 giây (`test/loading-gate.test.ts`) |
| `src/client/farm.ts`, `farm.json`, `farm/*.png` | Cảnh nông trại, bố cục trang trí (`scenery`: vật có chân chặn đường, `pixel`: đạo cụ nhỏ, không chặn) và hình pixel art, nằm trong git. Mọi hình của nông trại, kể cả nền `nen/nongtrai.webp`, sinh bằng `pixel-art/nong-trai/build.py` theo `ART_GUIDE.md`: đặt ở `scale` 1 và tọa độ chẵn, không co, không xoay. Dời ruộng, chuồng hay đường thì sửa `ground.py` |
| `src/server/{auth,economy,social,progression,life,extras}.ts` | REST routers theo từng hệ |
| `src/server/account-deletion.ts` | Xóa tài khoản sau 7 ngày chờ: trả lại những gì người khác đang gửi gắm (đấu giá, giao dịch, thư), chuyển chức bang và đội, rồi xóa hẳn |
| `src/client/main.ts` | Phaser scene, bản đồ, VFX, điều khiển |
| `admin.html`, `src/client/admin/` | Trang `/admin` đăng nhập riêng, không nạp Phaser. Thêm tab quản trị trong `sections.ts`. |
| `donate.html`, `src/client/donate/` | Trang `/donate` công khai, không nạp Phaser. Thông tin nhận tiền chỉ ở `info.ts`; để `null` thì trang báo chưa mở, `demo: true` thì trang cảnh báo đừng chuyển tiền (đang dùng số và QR giả, phải thay trước khi lên production). Lối vào: màn hình đăng nhập và thẻ Tài khoản. Quản trị viên bật, tắt ở tab Ủng hộ của `/admin` (`src/server/donate.ts`, mặc định bật); tắt thì ẩn lối vào và trang chỉ báo tạm đóng (`test/donate.test.ts`). |
| `src/client/panel.ts` | Bảng của từng mục (mục và tab con khai báo trong `panel-navigation.ts`) gọi REST API và gửi room message |
| `src/client/hud.ts`, `hud.css`, `index.html` | HUD bằng HTML/CSS đặt trên canvas |
| `src/client/giao-dien/`, `skill-icons.ts` | Khung gỗ, khung boss và 42 icon chiêu, sinh bằng `design/giao-dien.py` |
| `src/client/hud-fold.ts` | Trạng thái thu nhỏ của avatar, bảng nhiệm vụ, nhóm nút chiêu: đọc, lưu trên máy người chơi (luật thuần, `test/hud-fold.test.ts`) |
| `src/client/chat.ts`, `chat-state.ts` | Khung chat: tab kênh, người nhận, tin chưa đọc, và luật thuần (`test/chat-state.test.ts`). Khung nền kính tối cả ngày lẫn đêm, có hai dạng: lúc nghỉ chỉ còn vài dòng tin, lớp `.mo` là mở đủ tab và ô nhập. Tự nghỉ sau 8 giây không dùng hoặc khi bấm vào bản đồ (`hud.ts`), không tự nghỉ khi đang gõ |
| `src/client/fullscreen.ts` | Toàn màn hình trên điện thoại: tự bật khi vào game, nút Phóng to/Thu nhỏ cạnh bản đồ nhỏ (`test/fullscreen.test.ts`). Cài lên màn hình chính: `public/manifest.webmanifest` (`test/pwa.test.ts`) |
| `src/client/map-sketch.ts` | Vẽ tay bản đồ nhỏ và bản đồ lớn từ cảnh vật thật, kèm ký hiệu và chú giải |
| `src/client/village.json` | Bố cục vẽ tay của Sơn Thôn (kiểm tra tự động bởi `test/village.test.ts`) |
| `src/client/son-thon/`, `repo-art.ts` | Art của bản đồ đầu, nằm trong git và được ưu tiên hơn file cùng tên trong `public/assets`; sinh bằng `design/dung-son-thon.py` và `design/chuan-hoa-sprite.py` |
| `src/client/nen/`, `accents.ts` | Nền vẽ liền của 10 bản đồ ngoài làng (`design/dung-nen.py`) và của nông trại (`pixel-art/nong-trai/ground.py`), ô nào là nước hoặc hư không (`nen.json`, kiểm tra bởi `test/ground.test.ts`) và chuyển động riêng từng vùng |
| `src/client/quai/` | Quái, boss và thú cưỡi đã chuẩn hóa, cũng do `repo-art.ts` nạp; sinh bằng `design/chuan-hoa-sprite.py`. Trên bản đồ, hình V4 hoặc khung mờ thay chỗ hình ở đây và ở `son-thon/` (xem dòng `v4-preview.ts`) |
| `src/client/looks.ts`, `story-lines.ts`, `portraits.ts`, `chan-dung/` | Hội thoại: sprite và chân dung của từng NPC, lời thoại kèm biểu cảm theo 10 chương (mục tiêu và thưởng ở `src/server/story.ts`), ảnh sinh bằng `design/chan-dung.py` (`test/story-lines.test.ts`) |
| `src/client/held-keys.ts` | Phím di chuyển đang giữ, tự nhả khi trình duyệt có thể nuốt mất `keyup` (Cmd trên macOS, menu chuột phải, mất focus) |
| `src/client/auto-farm.ts` | Tự ra chiêu (`AutoStrike`) và treo máy: chọn mục tiêu, chiêu, hồi máu, điểm dừng (luật thuần, `test/auto-farm.test.ts`) và cài đặt lưu trên máy người chơi |
| `src/client/walk-target.ts` | Điểm đến khi click chuột hoặc chạm (`WalkTarget`), ngón tay giữ trên bản đồ để lái (`SteeringFinger`): hướng đi, dừng khi tới, giới hạn vùng đi được, đổi tọa độ trang sang bản đồ (luật thuần) |
| `src/client/view.ts` | Độ phóng của thế giới, số điểm ảnh thật của canvas (có trần) và vùng nhìn thấy của vật gắn cố định trên màn hình. Người chơi chọn một trong 3 mức nhìn Xa, Vừa (mặc định), Gần bằng nút cạnh bản đồ nhỏ (`ZOOM_LEVELS`, lưu trên máy) (số liệu thuần) |
| `src/client/player-menu.ts` | Menu khi bấm vào người chơi khác: bấm trúng ai, thế nào là một cú chạm, các mục và chỗ đặt menu (luật thuần, `test/player-menu.test.ts`); phần vẽ là `person()` trong `hud.ts` |
| `src/server/terrain.ts`, `water-map.ts`, `scenery.ts` | Nước, nhà, cây và đồ vật chặn mọi nhân vật, qua nước chỉ bằng cầu: luật dùng chung cho server và client, kèm tìm đường vòng cho click chuột và treo máy. `water-map.ts` do `design/vung-nuoc.py` sinh. `scenery.ts` do `design/vat-can.ts` sinh: vật gì đứng ở đâu trên mọi bản đồ (client vẽ các vùng ngoài làng từ đây) và phần chân không đi qua được |
| `src/client/region.ts` | Cây, nhà, đạo cụ, người và thú nhỏ của từng bản đồ (`REGIONS`), chỗ đặt chúng (`dress`), art của NPC (`npcArt`) |
| `src/client/atlas.ts`, `atlas/` | Nạp và giải phóng atlas theo bản đồ. Ảnh trong atlas vẫn gọi bằng tên sprite cũ; sinh bằng `design/dong-atlas.py` |
| `src/client/icon/` | Icon trang bị và linh thú cho bảng, cũng do `design/dong-atlas.py` sinh |
| `src/client/loose-art.ts` | Hình của `public/assets` mà game tải bằng file lẻ, ngoài hình trong atlas và trong git. Chỉ những hình này (cùng thư mục `v4`, `hud`) được chép vào `dist/assets/`; hình khác vẫn còn trong gói hình, cần dùng lại thì thêm tên vào đây (`test/loose-art.test.ts` báo khi thiếu hoặc thừa) |
| `design/sprite-dung.ts`, `catalog.py`, `portal/` | Danh sách sprite đang hiện trong game, và trang catalog ghi trạng thái từng sprite |
| `src/client/v4-preview.ts`, `design/v4-test.py` | **V4 là đồ họa duy nhất** của nhân vật, quái và cảnh vật. Game đọc `public/assets/v4/`, `files.json` liệt kê hình đang có. Hình nào chưa có V4 thì hiện khung mờ ghi tên loại như `alt` của `<img>`, không dùng lại hình cũ (hiệu ứng, giao diện và nông trại vẫn giữ hình riêng). Nhân vật nam là chibi 3,5 đầu (một áo, một kiếm, một góc nhìn). Chạy `python design/v4-test.py ../van-hon-van-dao-story-catalog` để dựng thư mục từ hình đã duyệt, chỉ thêm hình khi chủ dự án đã duyệt (`test/v4-preview.test.ts`) |
| `src/client/poses.ts`, `animator.ts` | Khung chuyển động của mọi nhân vật (số liệu thuần và phần chạy trong scene). Nhịp đòn thường của từng vũ khí chỉ ở bảng `BEATS`, mỗi dòng đủ 420 ms; hết pha lấy đà là lúc đòn rời tay (`releaseIn`) |
| `src/client/tribulation.ts`, `tribulation-fx.ts` | Cảnh độ kiếp quanh nhân vật của mình: dòng thời gian, số HUD được hiện trước khi công bố kết quả (luật thuần, `test/tribulation.test.ts`) và phần vẽ từ art trong `chieu/` |
| `src/client/skill-tiers.ts`, `skill-fx.ts`, `chieu/` | Lớp hiệu ứng chiêu theo cảnh giới, màu theo hệ, mức hiệu ứng (số liệu thuần, phần vẽ, và ảnh sinh bằng `design/chieu-canh-gioi.py`) |
| `src/client/crowd-view.ts`, `crowd-layers.ts` | Chỗ đông người: chiêu của người khác nhỏ, mờ và gọn dần theo số người trên màn hình (bảng `OTHER_LOOKS`), chỉ 30 người gần nhất (`CLEAR`) và đồng đội được vẽ rõ, người khác đứng một dáng (luật thuần). Chiêu của người khác luôn nằm trong hai lớp của `CrowdLayers`, chìm dưới vùng đỏ khi boss báo; thêm hiệu ứng mới cho người khác thì đặt vào đó (`put`), và không dùng `OtherLook` cho chiêu của mình. Dựng cảnh 30, 60 người để quay hoặc đo FPS: `MEASURE_CROWD=30,60 node test/measure.ts` (`test/crowd-stage.ts`) |
| `src/client/skill-smoke.ts` | Khói tối dưới chiêu và lõi sáng trên chiêu, tạo một lần từ khung hình của chiêu (`test/skill-smoke.test.ts`). Khói chồng nhau chia chung độ đậm; mức hiệu ứng gọn thì tắt cả hai |
| `src/client/skill-frames.ts`, `spell-art.ts`, `atlas/chieu-<vũ khí>-0.webp` | Bộ 8 khung vẽ sẵn của 40 chiêu: nhịp và chỗ đặt (số liệu thuần, `test/skill-frames.test.ts`), và phần phát. Tên khung suy từ tên chiêu (`spellFrames` trong `fx.ts`). Atlas của vũ khí chỉ nạp khi sắp đánh, và bỏ khi rời bản đồ; chưa nạp xong thì hiện ảnh cũ trong `HIT_FX` |
| `src/client/ult-beat.ts`, `hit-stop.ts` | Tuyệt kỹ của chính mình làm tối nền, khựng hình và đẩy lùi quái (luật thuần và phần vẽ, test cùng tên) |
| `src/server/fashion-rules.ts`, `src/client/{wardrobe,dressing,fashion-panel}.ts` | Thời trang: danh mục và mã `look` dùng chung, tô lớp và vị trí đồ (số liệu thuần), ghép khung, bảng thử đồ |
| `src/client/lop/`, `trang-suc/` | Bản đồ lớp của 32 khung đi mặc định và các món cắt từ ảnh mẫu; sinh bằng `design/tach-lop.py` |
| `src/client/daylight.ts`, `lighting.ts` | Ánh sáng, bóng đổ và đèn theo giờ, theo mùa (số liệu thuần và phần vẽ) |
| `src/server/village-life.ts`, `src/client/village-view.ts` | Lịch sinh hoạt của người Sơn Thôn (luật thuần theo giờ, dùng chung) và phần vẽ: dân làng, khói bếp, thuyền, cá, hạc, người ngự kiếm |
| `src/server/weather.ts`, `src/client/weather-view.ts` | Thời tiết từng vùng (luật thuần theo giờ, dùng chung) và phần vẽ mưa, giông, bão tuyết, sao băng, tro lửa |
| `src/client/ground-tiles.ts`, `ground-tiles/` | Nền bản đồ ghép từ mảnh 1024×1024: chỉ giữ mảnh đang thấy và một vòng quanh đó, mảnh lỗi thì tự tải lại (luật thuần, `test/ground-tiles.test.ts`). Bản đồ nào có `ground-tiles/<map>/overview.webp` thì dùng mảnh, bản đồ nhỏ và bản đồ lớn đọc chính ảnh đó. Hiện chỉ có Sương Khẩu |
| `design/ground-tiles.ts` | Cắt nền V4 của Sương Khẩu thành các mảnh trên và ảnh thu nhỏ (cần `dwebp`, `cwebp`). Nền V4 của làng (`public/assets/v4/map/ground*.webp`) đổi thì phải chạy lại `node design/ground-tiles.ts` |
| `src/client/offscreen.ts` | Không vẽ vật cảnh ngoài khung nhìn (qua `cameraFilter`, không đụng `visible`) và dừng tween đứng tại chỗ có data `IDLE_TWEEN` (`test/offscreen.test.ts`). Chỉ gắn data đó cho tween không dời vật đi xa |
| `src/client/parallax.ts` | Lớp cảnh trôi lệch tốc độ so với mặt đất, đang thử ở Vực Khởi Nguyên (`test/parallax.test.ts`) |
| `src/server/world-clock.ts`, `clock.ts`, `src/client/world-time.ts` | Đồng hồ thế giới theo giờ Việt Nam, chung cho mọi người chơi |
| `db/schema.sql` | Schema idempotent chạy lại mỗi lần server khởi động |
| `src/server/metrics.ts` | Số liệu vận hành và `GET /metrics` (cần `METRICS_TOKEN`, không chứa tên, email hay token). Linh Thạch sinh/tiêu đếm bằng trigger trong `db/schema.sql`: thêm chỗ mới giữ Linh Thạch thì thêm trigger và cộng vào `stonesTotal` |
| `src/server/play-time.ts`, `player-stats.ts` | Người chơi đi tới đâu và có quay lại không, ở tab Tổng quan của `/admin` (chỉ số tổng, bỏ tài khoản quản trị và demo). Mốc đầu tiên do trigger trong `db/schema.sql` ghi vào `character_milestones` (`milestones_of`); thời gian chơi và phần treo máy cộng trong bộ nhớ, ghi vào `play_days` mỗi phút và khi rời (`test/player-stats.test.ts`) |
| `scripts/backup.ts`, `backup.Dockerfile` | Sao lưu database mỗi ngày (compose profile `backup`, chỉ cho production). Khôi phục: `DEPLOY.md` |
| `test/ui-shots.ts`, `test/chrome.ts` | Chụp game đã build ở 9 cỡ màn hình, báo nút bị che hoặc bị cắt, ghép ảnh trước/sau (skill `check-ui`). `chrome.ts` mở Chromium bằng `playwright-core`, dùng chung với `measure.ts`: `ui-shots` dùng bản nhẹ (headless shell), `measure` dùng bản đầy đủ. Cài trình duyệt một lần, và lại sau khi nâng `playwright-core`: `pnpm exec playwright-core install chromium` |
| `scripts/pack-assets.ts` | Đóng gói hình mới từ gói đang ghim và so khác biệt, không tự đăng (skill `release-assets`, `test/pack-assets.test.ts`) |
| `test-server/` | Server test không giới hạn chạy bằng Docker Compose (cổng 2568) để kiểm tra đồ hoạ. `patch.ts` gỡ giới hạn lúc build image; đổi dòng nó thay thì sửa theo (`test/test-server.test.ts`). `training.ts` đặt bù nhìn để đo sát thương bằng `/dev?dummies=1`, kèm hồi chiêu và linh lực của game thật, và cho thử kỹ năng ở từng đại cảnh bằng `/dev?stage=R7T3`; game thật không có file này. Hạ quái phải hỏi `scheduledMonster(id)` trước khi trả thưởng, nếu không bù nhìn sẽ cho thưởng |
| `src/client/damage-text.ts` | Màu và cỡ số sát thương theo bậc đòn (số liệu thuần), vẽ bằng `hitText` trong `main.ts`. Không dùng màu đỏ, vì đỏ là màu cảnh báo của boss |
| `src/client/damage-meter.ts`, `damage-meter-panel.ts` | Bảng đo sát thương của chính mình, chỉ nạp khi mở game bằng `?dps=1`: phần tính (luật thuần) và phần vẽ. Đọc `hpDamage` của message `vfx`. Thêm cách chia mới (loại sát thương…) thì thêm trường vào `MeterHit` và một mục vào `BREAKDOWNS`, không sửa phần vẽ |
| `src/client/wound-view.ts` | Phần nhìn của sát thương theo thời gian: quầng màu dưới chân quái, giọt máu hoặc khói, tên hiệu ứng cạnh tên quái, số nhỏ bay lệch sang bên |
| `test/review-fixes.test.ts` | Test hồi quy cho các lỗi review đã sửa |

## Quy tắc kỹ thuật & bất biến

### 1. TypeScript & Module
- **Mọi code đều viết bằng TypeScript**, kể cả test, script và công cụ trong `design/`, `docs/story/tools/`. Không thêm file `.js`, `.mjs`, `.cjs`, `.jsx`; `test/ts-only.test.ts` báo lỗi nếu có (trừ `.claude/`).
- Node chạy thẳng file `.ts` (`node test/x.test.ts`) nhưng chỉ bỏ kiểu, không kiểm tra kiểu: luôn chạy `pnpm run typecheck`. Trong test và script, import phải ghi đủ đuôi file, import kiểu bằng `import type`, không dùng `enum` hay parameter property.
- Import tương đối trong `src/server/*` bắt buộc có đuôi `.js` (`moduleResolution: "NodeNext"`).
- Giữ `useDefineForClassFields: false` ở cả `tsconfig.json` và `tsconfig.server.json` (cần cho decorator `@type` của Colyseus Schema).
- Lint dùng `oxlint` với `oxlint-tsgolint`, không dùng `typescript-eslint` vì nó chưa hỗ trợ TypeScript 7. Lời gọi `async` không cần chờ thì ghi `void`, và hàm đó phải tự bắt lỗi. Luật nào tắt thì ghi lý do trong `.oxlintrc.json`. Không định dạng lại code hàng loạt.

### 2. PostgreSQL, Transaction & Đồng bộ online
- **Thứ tự khóa chống deadlock**: luôn khóa hàng `characters` trước (đã sort theo `id` qua `lockCharacters`/`withCharacters`), sau đó mới khóa bảng khác (`market_listings`, `auctions`, `trades`, `parties`).
- Mọi REST API thay đổi nhân vật phải đi qua `withMyCharacter` hoặc `withCharacters`. Không ghi trực tiếp bảng `characters` bỏ qua cơ chế flush/reload.
- `WorldRoom.savePlayer` lưu theo phần chênh (`delta`) so với `savedBase` và **không** ghi đè `realm`.
- API chỉ đọc không được kích hoạt `reload()` (tránh vòng lặp client `syncState` → `GET /story`).
- Thay đổi schema trong `db/schema.sql` phải idempotent (`add column if not exists`, `create index if not exists`) và đặt ở cuối file.

### 3. Server Authority & Bảo mật
- Không tin chỉ số chiến đấu gửi từ client (`setBonus` cố ý là handler rỗng). Mọi bonus tính trên server trong `src/server/stats.ts`.
- Token đăng nhập mang `users.token_version`; đổi hoặc đặt lại mật khẩu tăng số đó, nên kiểm tra token luôn qua `verifyToken` (đọc DB), và phiên đang trong phòng bị đẩy ra qua `onlineCharacters.revoke()` dưới `withCharacterLock`. Thư gửi qua `src/server/mail.ts`; địa chỉ trong liên kết lấy từ `APP_URL`, không lấy từ header `Host`.
- Mọi khóa tra bảng do client gửi lên phải đi qua `pick()` hoặc `Object.hasOwn` để chặn `constructor`/`__proto__`. Kiểm tra số lượng tiền/giá bằng `amount()`.
- Production (`NODE_ENV=production`) bắt buộc `AUTH_SECRET` tối thiểu 32 ký tự. Không thêm header CORS mở rộng.
- Trên client, mọi dữ liệu từ người chơi/server phải gán qua `textContent` (không dùng `innerHTML`).

- **Ai nhận được gì**: mỗi client có một `StateView`, chỉ thấy người chơi và quái cùng `map`, cùng kênh và ở gần: bắt đầu gửi khi còn cách khung nhìn dưới 300px, ngừng khi xa hơn 550px (`SHOW_MARGIN`, `HIDE_MARGIN` trong `view-range.ts`). Khung nhìn quanh nhân vật, dừng ở mép bản đồ như camera, cỡ là hằng số 2259×942, vùng rộng nhất `src/client/view.ts` có thể hiện; đổi mức nhìn hay `MAX_VIEW_W` thì sửa cả hai, và không nhận cỡ màn hình từ client. Đồng đội cùng bản đồ, cùng kênh và boss thế giới luôn được gửi. `onBeforePatch` trong `WorldRoom.ts` tự cập nhật khi có ai di chuyển, đổi `map` hoặc đổi đội; đừng gọi `view.add` hay `view.remove` ở chỗ khác. Số liệu riêng của người chơi gắn `@view(OWNER)`, chỉ chính chủ nhận; thêm trường mới vào `Player` thì quyết định người khác có cần thấy không. Client không được coi `state.players` là danh sách người trực tuyến, cũng không được coi `state.monsters` là mọi con quái của bản đồ: cần biết bãi ở xa thì đọc `MONSTERS` trong `world.ts` (như Treo máy). `state.monsters` là map theo `id`, đừng xóa rồi đặt lại cùng một `id` (`test/same-map.test.ts`, `test/view-range.test.ts`, đo băng thông và thời gian mỗi lượt gửi: `node test/bandwidth.ts`).
- **Kênh bản đồ** (`map-channels.ts`, khác kênh chat): một bản đồ chia thành nhiều kênh trong cùng một phòng. So người với người hay người với quái thì gọi `sameChannel(a, b)`, không so `map`; bảng theo bản đồ thì lấy khóa `zoneOf()`. `channel` 0 là bản đồ không chia kênh (bí cảnh, tháp, Huyết Sa, nông trại, động phủ) hoặc thứ mọi kênh cùng thấy (boss thế giới, Lôi Văn Thú). Chỗ nào đổi `p.map` thì gọi `settleChannel` ngay sau đó; quên thì `onBeforePatch` làm thay. `vfx()` tự gửi theo kênh của người ra chiêu (`fromId`).
  - Vào bản đồ: theo đồng đội nếu kênh đó dưới 80 người, không thì vào kênh đông nhất còn dưới 60, hết chỗ mới mở kênh. Kênh của đồng đội đầy thì báo.
  - Kênh 1 giữ id quái của `world.ts`; kênh khác có id riêng mỗi lần mở (`fixedMonsterId` trả về id gốc). Kênh trống 60 giây mới đóng, lâu hơn giờ hồi sinh dài nhất, để ra vào không làm quái sống lại sớm; tăng giờ hồi sinh thì tăng `CHANNEL_CLOSE_MS`.
  - Tự đổi kênh: phải rời giao chiến 10 giây, không có quái ở gần, mỗi phút một lần, và chỉ sang kênh đang mở.
  - Phòng đầy thì người mới nhận lỗi 409 "Máy chủ đã đầy", không mở thế giới thứ hai. Chỉ đổi `WORLD_CAPACITY` khi có số đo của `test/load.ts`.
- **Chặn và xử phạt**: mọi đường để người này gửi thứ gì cho người khác (chat, thư, lời mời, giao dịch) phải gọi `assertCanContact` hoặc lọc theo `contacts.blocked`. Token còn hạn chưa đủ: chỗ nào nhận token phải gọi `assertNotBanned`. Kết nối không có nhân vật chỉ nghe được chat. Quyền quản trị chỉ cấp bằng SQL (`users.is_admin`), mọi thao tác quản trị ghi `moderation_log`.

### 4. Luật gameplay, kinh tế & cân bằng
- **Chí mạng**: mỗi đòn của người chơi trúng quái gieo một bậc trên server (`HIT_TIERS`: 91% thường, 8% ×1,6, 1% ×2,4), gửi kèm `vfx.hitTier` cho mọi người ở gần; client không tự gieo. Gọi `resolveDamage` không có `roll` là đòn thường: bảng thông tin chiêu, Treo máy chọn chiêu và Huyết Sa. Đòn của quái và hồi máu không có bậc. Số ngẫu nhiên chỉ lấy từ `roll()` của `WorldRoom`; `test/helpers.ts` cho nó luôn ra đòn thường, test cần bậc khác thì gán `roll` trên phòng.
- **Phòng thủ của quái**: trong `resolveDamage`, sau khi gieo bậc, cực chí mạng bỏ qua một nửa giáp hoặc hồn kháng còn lại sau xuyên giáp. Chân thương không bị phòng thủ giảm. Sau đó nhân tương khắc và hệ số bậc rồi làm tròn một lần. Đòn giảm từ 15% hiện chữ Đỡ. Đổi số thì chạy `node design/mo-phong-vu-khi.ts`, chênh lệch thời gian giữa vũ khí nhanh và chậm nhất trên từng bản đồ tối đa 25%, trung bình lệch tối đa 5%.
- **Hạ quái**: `payKill` chia Linh Thạch và tu vi theo sát thương (`monsterDamage`, `splitReward`), tổng đúng bằng thưởng một người đánh; bonus bang/đội tính riêng cho từng người. Ai góp sát thương cũng được `+1` lượt hạ quái. Thú Cốt cộng dồn theo phần sát thương (`stats.boneShare`), đủ 3 thì được 1. Quái hồi đầy máu thì xóa sát thương đã ghi.
- **Nhịp lên cảnh giới**: chơi 1 giờ mỗi ngày thì Trúc Cơ sau 30–45 phút, Đạp Thiên sau 28–42 giờ chơi. Số nằm ở `layerNeed`, `tribulationNeed`, `bridgeNeed`, `huntDailyCap` trong `rules.ts`; đổi chúng, hay đổi máu, vị trí, thời gian hồi sinh của quái, sát thương chiêu thì chạy lại `pnpm run build:server && node design/mo-phong-tu-vi.ts` (`test/pace.test.ts` báo khi lệch).
- **Quái thấp cấp**: `levelPct` giữ đủ tu vi tới 3 cấp dưới mình, sau đó mỗi cấp bớt 20%, thấp nhất 10%. Chỉ giảm tu vi, và không áp cho boss thế giới, Lôi Văn Thú.
- **Hạn mức săn**: tu vi từ hạ quái, boss và Nghịch Mệnh Châu nhận đủ tới `huntDailyCap` (khoảng 2 giờ săn đúng cấp) mỗi ngày giờ Việt Nam, phần vượt còn 25% (`HUNT_OVER_PCT`). Linh Thạch và đồ rơi giữ nguyên. Chia thưởng và cộng bonus bang, đội trước, rồi mới tính cấp quái và hạn mức của từng người. Mọi tu vi từ đánh quái phải đi qua `earnHunt` trong `WorldRoom.ts`; phòng chơi là nơi duy nhất ghi `state.hunt`, lên cảnh giới không đặt lại (`test/hunt-cap.test.ts`).
- **Boss**: chỉ `world-boss` (`Cổ Lôi Giao`) chia thưởng thêm `600` Linh Thạch / `300` tu vi và chia `30` chiến công theo sát thương. Nó ra theo lịch trong `world-boss.ts` (12, 20, 22 giờ theo đồng hồ thế giới, báo trước 10 phút, ở lại 30 phút), không ai gọi được. Máu 18.000, mỗi nhân vật đánh thêm cộng 9.000 một lần cho mỗi lần ra (mọi khách không có nhân vật tính chung là một). Lần hạ ghi vào `world_boss_kills` trước khi trả thưởng, để khởi động lại không ra hay trả lần nữa. Boss thường thưởng theo cấp (`level * 8` LT, `25 + level * 10` tu vi), `+10` chiến công cho người kết liễu, hồi sinh sau `30s`. Quái thường hồi sinh sau `6s`.
- **Bậc và vai quái**: khai báo `tier`, `role` theo từng loài trong `MONSTER_CAMPS`; quái đặt tay, Bí cảnh, Tháp và boss thế giới để trống cả hai nên giữ nguyên cỡ, đòn và thưởng. `maxHp` của loài là máu con thường, bậc và vai nhân lên. Cỡ lớn thì bị đánh trúng và đánh tới từ xa hơn (`reachTo`), client và server phải dùng chung hàm đó. Thưởng, tỉ lệ rơi và phần Thú Cốt nhân `kindPay`, tính theo thời gian hạ chứ không theo máu; đổi số thì chạy lại `node design/mo-phong-roi-do.ts`, mỗi giờ không được hơn hiện nay 20%. +10 chiến công chỉ cho boss. Đầu lĩnh luôn báo vòng đỏ (`CHIEFTAIN_SLAM`), quái rình chưa lộ (`hidden`) thì không ai đánh trúng và luôn có dấu đất. Hỗ trợ không bao giờ hồi đầy máu, vì đầy máu là xóa sát thương đã ghi. Xem thử: `/dev?camp=1` của server test.
- **Quái đuổi**: tốc độ ở `chaseSpeed` (`rules.ts`): 60 px/giây ở Sương Khẩu, 120 ở bản đồ khác, 160 với boss; về bãi nhanh gấp `HOMING`. Boss và quái trên Lv20 không với tới ai thì phóng linh đạn (`BOSS_SHOT`, 2,5 giây một lần, tầm 340px, sát thương bằng đòn cận chiến). Đổi các số này thì chạy `test/boss-kite.test.ts` (người mới chạy vòng quanh không được hạ quái trên Lv20) và `test/boss-leash.test.ts` (vẫn hạ được quái ngoài thôn, boss bị kéo xa thì tự về).
- **Sự kiện** (`world-events.ts`, `tickEvents` trong `WorldRoom.ts`): Lôi Văn Thú ra ở Huyết Nham Hiệp khi trời giông trong khoảng 17–20 giờ (`STORM_HOURS`, báo trước 5 phút, khoảng 3 cơn mỗi ngày), thưởng như 5 người săn, mỗi cơn giông chỉ trả một lần (`storm_beast_kills`). Dạ Linh Thảo mọc ở Thiên Phong Sơn 30 phút từ nửa đêm (báo trước 10 phút), mỗi nhân vật hái một lần mỗi đêm, được 5 Linh Thảo (`night_herb_picks`). Client chỉ hiện theo `state.events` và `state.nightHerb`, không tự tính. Xem thử bằng `WORLD_CLOCK=2026-12-24T23:55`.
- **Cảnh giới nên có** của bản đồ (`realmOfMap`) là cảnh giới của quái yếu nhất ở đó, client nhận qua `Portal.realm`. Chỉ để báo trên cổng, bản đồ và khi vào vùng quá sức, không chặn ai. Riêng Thiên Phong Sơn (`sect`) ghi là cảnh giới của quái, vì chương 2 đưa người Ngưng Khí tới đó mà không cần đánh (`src/client/realm-advice.ts`, `interact.ts`).
- **Tab Tu luyện**: Cầu Đạp Thiên, Ý Cảnh và Bản Nguyên chỉ hiện từ cảnh giới gần dùng tới hoặc khi đã dùng (`cultivationShown` trong `rules.ts`; `state.originsUsed` giữ mục Bản Nguyên sau khi bỏ cái cuối); chỉ ẩn trên bảng, server vẫn nhận ở mọi cảnh giới.
- **Vùng đỏ boss (telegraph)**: giãn nhịp tối thiểu `4.5s` giữa hai boss cùng kênh bản đồ (`mapUltReadyAt`, khóa `zoneOf`; boss thế giới tính chung với mọi kênh), `12s` mỗi boss (`bossUltReadyAt`), chỉ báo khi có người trong tầm `650px`.
- **Bí cảnh**: cấp quái là cảnh giới của người thấp nhất trong số người thật sự vào (`dungeonLevel`), máu theo `dungeonHp`, rương theo `dungeonChest` (`rules.ts`). Bậc đồ rơi theo cấp đó và không hơn bậc của bản đồ có quái cùng cấp (cấp 1–5 không rơi), nên không ai mượn người yếu để lấy đồ mạnh. Bảng, lời rủ và tin lúc vào đều dùng `dungeonNote` (`drops.ts`) để báo trước (`test/dungeon-level.test.ts`). Tính thời gian chờ (`DUNGEON_COOLDOWN_MS`) ngay khi vào (`dungeon enter`), không chờ tới lúc mở rương. Vào cùng đội (`dungeon party`): chỉ người nhận lời (`accept`) mới bị đưa vào, mỗi người tính thời gian chờ riêng; máu quái và thưởng hạ quái nhân theo số người vào (`Monster.crowd`), mỗi người mở rương một lần, đủ thưởng. Mỗi lượt có mã bản đồ riêng và chỉ bị xóa khi người cuối cùng rời (`leaveDungeon`).
- **Tháp Thử Thách**: chỉ nhân vật Đạp Thiên, một mình, không giới hạn lượt, vì vậy hạ Tháp Linh không trả Linh Thạch, tu vi, đồ rơi hay lượt hạ quái; thêm phần thưởng lặp lại được thì phải thêm giới hạn lượt. Mỗi tầng là một bản đồ `bicanh:thap-*` riêng (không có rương bí cảnh), phải hạ trong 90 giây. Vào tầng thì đầy máu và linh lực, ra thì trả về số lúc bắt đầu leo; bại hay hết giờ về chỗ cũ, không phạt. Mùa là tháng giờ Việt Nam, ghi theo lúc hạ; chỉ mùa đã kết thúc mới phát thưởng cho 3 hạng đầu. Thưởng chỉ là ngoại hình (`floor`, `prize` trong `fashion-rules.ts`, cửa hàng không bán) và danh hiệu tháp hiện trên bảng xếp hạng, không chiếm ô danh hiệu đang đeo và không cộng chỉ số.
- **Hệ số vũ khí** (`WEAPON_RULES`, số tạm): sát thương = làm tròn(gốc + (`power` + `bonus`) × `scalePct` / 100); hệ số 0 là chiêu không đánh ai. Gốc, linh lực và hồi chiêu chung cho mọi vũ khí (`SKILL_STATS`). R luôn gấp ít nhất 2,5 lần đòn thường, trừ Trượng. Treo máy chọn chiêu mạnh nhất theo chính công thức đó (`autoSkills`) và đứng cách mục tiêu bằng tầm vũ khí trừ 60px. Đổi bảng thì chạy lại `node design/mo-phong-vu-khi.ts`, `mo-phong-tu-vi.ts` và `mo-phong-roi-do.ts`.
- **Đòn trúng quái**: mọi nguồn sát thương của người chơi lên quái đi qua `hitMonster`, rồi `killMonster` khi hết máu (`WorldRoom.ts`). Hai hàm này lo ghi sát thương, hiệu ứng, trả thưởng và hồi sinh, đúng một lần cho mỗi lần chết; đừng tự trừ `hp` của quái. Sát thương của một chiêu lấy từ `strikeOn`, vì hàm này tính cả đòn sau lưng quái giáp dày.
- **Sát thương theo thời gian** (`OVER_TIME`, số tạm): W của Quạt, Trượng, Bút gây 40% ngay, rồi 5 nhịp 15% cách nhau 1 giây, chốt số lúc tung chiêu. Trúng lại thì tính lại từ đầu; mỗi người một hiệu ứng riêng trên mỗi con. R của Quạt làm các nhịp chảy máu còn lại của chính mình nổ ngay gấp đôi. Lên boss, mỗi nhịp tối đa 0,5% máu tối đa, kể cả khi nổ. Nhịp không chí mạng, không kích hoạt gì thêm, và không bao giờ gây lên người chơi. Hết khi quái chết, chạy về bãi vì bị kéo quá xa (`returning`) hoặc bị xóa, và khi người đánh trọng thương, rời bản đồ, rớt mạng (`endEffect`). Một bộ đếm chung (`tickWounds`) gom các nhịp cùng lúc thành một message `ticks`, mỗi người chỉ nhận phần của quái mình đang thấy và nhịp của mình. Không tạo bộ đếm riêng cho từng hiệu ứng. Đổi số thì chạy lại `node design/mo-phong-vu-khi.ts`.
- **Chiêu E** (`HEAL_SKILLS`, `healSkill` trong `rules.ts`, số tạm): Kiếm, Quyền, Quạt, Cung có thêm tác dụng cho mình, Bút và Thương cho cả đội, Đao và Trượng chỉ hồi máu. Phần trăm hồi máu nằm ở `WEAPON_RULES`, không ghi lại ở `HEAL_SKILLS`. Tác dụng kéo dài nằm ở `Player.effect` phía server (client chỉ đếm theo message `effect`), tung lại thì tính lại giờ; trọng thương, đổi bản đồ, rớt mạng và thoát game thì hết, nên chỗ nào mới đổi `p.map` phải gọi `endEffect`. Giảm sát thương áp trong `damage()`; tăng tốc không cộng với thú cưỡi và cánh (`setSpeed`). Kiếm rút ngắn Q, W, R ở server rồi báo `cooldownCut` (`test/heal-skills.test.ts`, mô phỏng `design/mo-phong-kiem.ts`; người mới treo máy 10 phút: `node test/hunt.ts`).
- **PvP chỉ trong Huyết Sa Chiến Trường**: ngoài bản đồ riêng `bicanh:huyet-sa`, đòn chỉ tìm quái. Giữ handler rỗng `pvp` cho trang cũ. Ghi danh 20:50–21:00 giờ Việt Nam, đấu 15 phút, 5–10 người mỗi bên. Chỉ đánh phe đối diện ngoài trại. Hạ đối thủ +5 điểm, độc chiếm vòng giữa +1 mỗi 5 giây. Giữ vị trí và máu, linh lực trước trận khi lưu. Chỉ ghi thành tích và huy hiệu cho người thắng có hoạt động, không cộng chiến công, tu vi hay tiền. Đòn dùng hệ số vũ khí với `power` 100 như nhau, nhưng mọi vũ khí chung tầm của Kiếm (`fieldReach`), vì ai cũng chạy bằng nhau nên tầm xa sẽ thành lợi thế không phải trả giá.
- **Tương thích chỉ số khởi đầu**: `test/worldroom.test.ts` kiểm tra sát thương/bonus khởi đầu chính xác (chưa danh hiệu, chưa bang, chưa đội, linh thú cấp 1). `beastBonus` chỉ cộng khi `level > 1` hoặc đã tiến hóa.
- **Xóa tài khoản**: thêm bảng hoặc cột trỏ tới nhân vật (theo id hay theo tên) thì phải xử lý trong `account-deletion.ts`. API ghi một dòng trỏ tới nhân vật khác phải khóa cả hàng người đó bằng `withCharacters`, để không ghi vào người đang bị xóa. Đặt lại mật khẩu qua email thì hủy lệnh xóa đang chờ; đổi mật khẩu trong game thì không. Báo cáo và nhật ký quản trị giữ tên kèm `(đã xóa)`, để nút xử phạt theo tên không trúng người mới đặt lại tên đó.
- **Nông trại**: mỗi nhân vật một bản đồ riêng; so tên bản đồ của người chơi với cổng/NPC phải qua `baseMap()`. Tiến độ nằm ở `state.farm`, thời gian chín do server tính. Phím F không bao giờ mua vật nuôi.
- **Cửa hàng**: mỗi ô trang bị giữ một món, mua hoặc rèn chỉ được lên bậc (`gearRefusal`), mua thì giữ cấp cường hóa, rèn thì về +0. Linh Thảo phải bán trên 12 Linh Thạch (nhiệm vụ tông môn trả 25 cho 2 cái). Không bán đan tăng tu vi. Đồ mua không tính vào `stats.herbs`.
- **Đồ rơi**: 6 bậc sau Địa phẩm chỉ rơi từ quái, không bán. Mỗi con quái chết gieo một lần, ra nhiều nhất một món cho một người, chọn theo phần sát thương; trong Bí cảnh tỉ lệ nhân theo số người vào cùng (`crowd`) như thưởng. Món rơi nằm trong `state.inventory` theo tên nên giao dịch được, mặc vào thì gắn với nhân vật và không tháo ra; vẫn theo `gearRefusal` và giữ cấp cường hóa. Phân giải được 1 mảnh cùng bậc, 3 mảnh đổi 1 món tự chọn. Không đổi tên món hoặc bậc đã phát hành nếu chưa chuyển dữ liệu cũ (túi, chợ, đấu giá, giao dịch). Đổi tên quái, tỉ lệ hoặc thời gian hồi sinh thì chạy lại `node design/mo-phong-roi-do.ts` (`test/drops.test.ts`).
- **Trần công**: `BONUS_CAP` (120) chỉ áp cho nguồn ngoài trang bị; công của món đồ và cấp cường hóa (`gearBonus`) cộng riêng. Thêm món mạnh hơn `PIECE_ATK_CAP` hoặc `PIECE_HP_CAP` thì nâng số đó. Thêm nguồn công làm tổng ngoài trang bị vượt 120 thì phải báo người chơi trước khi họ tốn Linh Thạch (`test/bonus-cap.test.ts` báo).
- **Chuyển Linh Thạch**: chỉ nhân vật từ Trúc Cơ hoặc tài khoản đã xác nhận email (`users.email_verified_at`) mới chuyển được Linh Thạch cho người khác (`assertCanTransfer` trong `transfer.ts`); máy chủ chưa bật gửi email (`mailReady()`) thì chỉ còn đường Trúc Cơ; thêm đường chuyển mới thì phải gọi nó. Thư và giao dịch riêng đi qua `sendStones`, mỗi người nhận tối đa 10.000 mỗi ngày giờ Việt Nam (`state.received`, tính lúc gửi thư chứ không phải lúc nhận). Tiền bán ở chợ và đấu giá không tính. Trong test, `player()` có email đã xác nhận, `newcomer()` không có email; `boot()` bật gửi thư và chặn thư thật.
- **Đan dược**: tu vi từ đan mỗi ngày (giờ Việt Nam) không quá 10% `tribulationNeed` của cảnh giới đang có (`pillDailyCap`; dược viên đầy đủ luyện được hơn 100.000 tu vi mỗi giờ, nên trần cao hơn sẽ thành đường tắt), tính theo tổng đã dùng trong ngày (`state.pills`), lên cảnh giới không đặt lại. Viên vượt mức bị từ chối, không mất.
- **Câu cá, hái thảo, kỳ ngộ**: ba hoạt động dùng chung một trần tu vi mỗi ngày giờ Việt Nam bằng 10% `tribulationNeed` (`activityDailyCap`, `state.activities`), tính riêng với trần thiền định, lên cảnh giới không đặt lại. Hết trần vẫn làm được và vẫn nhận Linh Ngư, Linh Thảo. Kỳ ngộ chỉ trả Linh Thạch trong `ENCOUNTER_STONE_LIMIT` (10) lần đầu mỗi ngày (`test/activity-cap.test.ts`).
- **Độ kiếp**: thành công ở mọi cảnh giới thì tu vi về 0, không giữ phần dư (để một lần đầy tu vi không trả được hai cảnh giới); thất bại mất 30%. Chỉ Ngưng Khí cần đủ 15 tầng.
- **Thiền định**: server giữ `player.meditating` (đồng bộ cho mọi người thấy) và tính phần hồi; di chuyển, ra chiêu, bị đánh, đổi bản đồ hay rớt mạng thì đứng dậy. Hồi nhanh hơn (`MEDITATE_REGEN`) và cho tu vi chỉ sau khi rời giao tranh 4 giây. Tu vi là 1% `tribulationNeed` mỗi phút, tối đa 10% mỗi ngày giờ Việt Nam (`meditationDailyCap`, `state.meditation`), lên cảnh giới không đặt lại. Phòng chơi là nơi duy nhất ghi `state.meditation`.
- **Đồng hồ thế giới**: người, ánh sáng, thời tiết, lịch boss thế giới theo `worldClock` (giờ Việt Nam). Cây trồng, thời gian chờ, giới hạn ngày vẫn theo `Date.now()`. Muốn xem trước một giờ khác thì đặt `WORLD_CLOCK=2026-12-24T18:30` và `WORLD_CLOCK_SPEED`; test chạy ở giờ trời quang (`test/helpers.ts`).
- **NPC Sơn Thôn đi lại**: vị trí lấy từ `state.npcs`, không lấy từ `NPCS`. Mọi điểm dừng trong `PLACES` phải thoáng, `test/village-life.test.ts` kiểm tra. NPC có tên không bao giờ vào trong nhà, để lúc nào cũng có người nói chuyện.
- **Sông hồ, nhà, cây**: `terrain.ts` chặn cả người đi bộ, cưỡi thú và ngự kiếm; quái đặt tay không bị chặn, quái theo bãi (`monster-camps.ts`) thì có. Đổi nền bản đồ (`dung-nen.py`, `dung-son-thon.py`) thì chạy lại `python3 design/vung-nuoc.py`. Đổi `village.json`, `farm.json`, `region.ts`, vị trí trong `world.ts` hoặc ảnh vật cảnh thì chạy lại `node design/vat-can.ts`; phần tử thứ năm `true` của một dòng `scenery` là vật lật ngang. Chỉ phần chân (móng nhà, gốc cây) chặn đường, mái và tán thì không. `test/terrain.test.ts` kiểm tra mọi cổng, NPC, quái vẫn tới được và hai bờ Sơn Thôn chỉ nối nhau qua cầu.
- **Mưa** tự tưới ruộng khi người chơi mở nông trại và tăng tu vi khi câu cá (mưa 1,5 lần, giông 2 lần).
- **Treo máy** chỉ gửi đúng message và gọi đúng API như khi chơi tay; không tự qua cổng, vào bí cảnh hay độ kiếp. Server đánh con quái gần nhất, nên client phải kiểm tra mục tiêu đó trước khi ra chiêu. Tổng nhận được lấy từ message `gain`.
- **Hội thoại NPC & vùng an toàn**: server xác nhận NPC, bản đồ và khoảng cách trước khi bảo vệ riêng người đọc. Ngoài bảo vệ hội thoại (45 giây, gia hạn 10 giây cuối, chờ 12 giây sau khi đóng hoặc đánh boss), mọi NPC còn có vùng an toàn bán kính `NPC_SAFE_RADIUS` (`180 px`) cho người không giao chiến (tạm vô hiệu `NPC_SAFE_COMBAT_MS = 10s` sau khi chủ động đánh quái, lưu qua đăng nhập lại), và vừa qua cổng truyền tống có `PORTAL_SAFE_MS` (`4s`) miễn sát thương tới khi ra chiêu. Quái ngoài thôn xuất hiện cách mọi NPC và điểm đáp cổng ít nhất `MONSTER_SIGHT` (`340 px`); mất mục tiêu thì tự đi về bãi thay vì đứng canh quanh NPC. Tự ra chiêu tạm dừng khi đang tự dẫn đường tới NPC hoặc đứng yên bình trong vùng an toàn quanh NPC. Đòn đã xếp hàng trước lúc mở thoại vẫn xử lý xong trước khi cấp bảo vệ.
- **Tự ra chiêu** (`AutoStrike`, mặc định bật, tắt trong bảng Treo máy): người chơi tự đi, client tự gửi `normal` khi có quái trong tầm, không tự đi, hồi máu hay tốn linh lực. Không đánh khi đang thiền, nói chuyện hoặc mất kết nối, và không mở đầu với boss thế giới (đánh tay trúng một đòn thì mới đánh tiếp). Đang treo máy thì nhường treo máy.
- **Xếp hạng**: luôn sắp theo `bridge desc` (cầu chỉ tính từ Đại Thiên Tôn trở lên, cảnh giới thấp hơn tính là 0), thứ tự cảnh giới trong `REALMS`, `layer desc`, rồi mới tới `cultivation desc`.
- **Thành tựu**: mọi điều kiện danh hiệu phải đạt được trong dữ liệu hiện có (ví dụ `Đạo Tâm Kiên Định` = `4` khớp 4 trải nghiệm `HOA_PHAM`).

### 5. Bản đồ, HUD & Asset
- File Vite sinh ra có mã băm nằm ở `dist/build/` và được lưu đệm một năm; `public/assets` chép sang `dist/assets/` không có mã băm nên trình duyệt luôn hỏi lại. Đừng gộp hai thư mục: tên như `cast-chudat-attack-0` trông giống có mã băm.
- `public/assets/` bị gitignore và tải qua `scripts/fetch-assets.sh` (POSIX `sh`, ưu tiên `curl`/`wget`). Giữ bước tải/cache trong cả `Dockerfile` và `.github/workflows/ci.yml`. Các bước đầu của `Dockerfile` và `test-server/Dockerfile` phải giống hệt nhau (`test/asset-lock.test.ts`), và chỉ chép những file lúc build cần; `scripts/check-image.sh` kiểm tra image đang chạy.
- **Nguồn hình chính thức** là repo [`ntrhieu98/van-hon-van-dao-story-catalog`](https://github.com/ntrhieu98/van-hon-van-dao-story-catalog): sheet gốc đã duyệt nằm ở `assets/sheets/` (nhân vật ở `nhan-vat/`, chân dung ở `chan-dung/`), gói ảnh cho game là GitHub Release `v*-assets` được ghim trong `scripts/assets.lock`. Vẽ và duyệt hình mới ở repo đó trước, phát hành tag mới, rồi đổi cả ba dòng `ASSET_REPO`, `ASSET_TAG`, `ASSET_SHA256` ở đây. Không quay lại gói cũ của `ntrhieu98/mmorpg2d-tu-tien` vì không còn tải được (404).
- Khung `anim-*`/`cast-*` cắt từ `src/client/assets-raw` bằng `design/cat-sprite.py`: mọi khung của một bộ chung một cỡ canvas, chân ở mép dưới (riêng khung gốc của Đạo Ảnh lệch cỡ, `dong-atlas.py` chuẩn hóa khi đóng atlas). Sửa ảnh xong phải phát hành tag asset mới và đổi `ASSET_TAG` cùng `ASSET_SHA256` trong `scripts/assets.lock`.
- Thêm hoặc đổi sprite trên bản đồ (`region.ts`, `world.ts`, `monster-tex.ts`) thì chạy lại `pnpm run build:server && python design/dong-atlas.py && python design/catalog.py`. `test/atlas.test.ts` báo nếu quên. Sprite chưa có trong atlas thì phải ghi tên trong `src/client/loose-art.ts` mới hiện.
- Rời bản đồ thì atlas của nó bị giải phóng. Đừng giữ tham chiếu tới texture của bản đồ cũ; lấy lại theo tên khi vẽ.
- Art nhân vật, quái và bản đồ theo `design/chuan-phong-cach.md`; riêng nông trại theo `ART_GUIDE.md`. Chữ và thanh HP phải nằm trên lớp ánh sáng (depth 8) để đọc được ban đêm.
- Không để vật trang trí trên bản đồ che spawn, cổng, NPC hoặc quái:
  - Sơn Thôn (`village.json`) được kiểm tra tự động bởi `test/village.test.ts` (và không dùng tên từ nguyên tác).
  - Các bản đồ ngoài làng (hàm `scatter` trong `design/vat-can.ts`) phải dùng đúng đạo cụ/hạt theo theme (không đặt tre/hoa đào/liễu ở Huyết Hải, Tuyết Vực, Hỏa Phượng, map vũ trụ/bí cảnh) và đi qua kiểm tra vùng thoáng `isClear`.
- Hiệu ứng chiêu đi qua `planFor` trong `skill-tiers.ts`: đánh thường không dùng lớp lớn, lĩnh vực chỉ phủ mặt đất (dưới nhân vật và vùng đỏ của boss). Vùng cảnh báo chạy theo giờ thật và tắt khi đòn nổ; viền của nó (`WARN_EDGE_DEPTH`) nằm trên hiệu ứng của mọi người chơi, kể cả của mình.
- Thời trang không được đụng chỉ số. Đổi khung đi của `char`/`charf` thì chạy lại `design/tach-lop.py` để bản đồ lớp khớp từng điểm ảnh.
- Chiêu 4 (`rageMode`) không được phủ tối hoặc đặt chân dung lớn che giữa màn hình trong lúc boss đánh.
- Cửa sổ nhỏ dùng chuột (`@media(max-width:1000px),(max-height:560px)`): `#system` phải chừa khoảng trống phía dưới (`calc(100vh - 108px)` / `100dvh`) để không che hàng nút chiêu `.chieu`. Trên cảm ứng (`pointer: coarse`) `#system` chiếm toàn màn hình, cách mép 8px; riêng điện thoại cầm ngang thì `#system` là một cột ở giữa (khối cuối `hud.css`), chừa cụm nút bên phải để chuyển bảng.
- Điện thoại chơi ngang: cầm dọc chỉ hiện `#rotate`; bố cục ngang thấp (từ 667×375, và 798×275 khi còn thanh địa chỉ) nằm trong khối `@media(pointer:coarse) and (orientation:landscape) and (max-height:560px)` của `hud.css`, kèm hai khối nhỏ cho màn hẹp (dưới 740px) và thấp (dưới 340px). Không có cần điều khiển trên màn hình: chạm vào bản đồ để đi. Khung chat ở góc trái dưới, mở và gập bằng tab icon chat ở cạnh phải khung (gập thì tab nằm sát góc trái dưới) (tự lên mép trên khi gõ chữ, vì bàn phím che nửa dưới), chiêu ở giữa, cụm nút bên phải (một hàng, gập vào mép phải bằng tab › bên trái), nút toàn màn hình cạnh bản đồ nhỏ, dưới bản đồ nhỏ là thanh "Nhiệm vụ" (bấm để gập, mở nội dung), rộng bằng cụm nút. Bảng Nhân vật ở đây bỏ các dòng khung avatar đã có (lớp `trung` trong `drawSheet`). Người dùng muốn giao diện ở đây thật nhỏ, nên riêng khối này: ô chiêu nhận chạm 32×40, nút trong cụm nút và trong bảng cao 38, chữ phụ 10px (`--co-10`, không dùng ở màn hình khác); vùng chiêu không có nút thu gọn.
- Khi đổi tên quái trong `src/server/world.ts`, giữ khớp sprite mapping ở `src/client/monster-tex.ts` và chạy `test/monster-tex.test.ts`.

## Quy ước Git: Commit & Branch

- Commit theo [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/). `type` được dùng: `feat`, `fix`, `build`, `chore`, `ci`, `docs`, `style`, `refactor`, `perf`, `test`, `revert`.
- Nhánh theo [Conventional Branch 1.1.0](https://conventionalbranch.org/). `type` được dùng: `feature/` hoặc `feat/`, `bugfix/` hoặc `fix/`, `hotfix/`, `release/`, `chore/`; nhánh do AI agent tạo dùng thêm `ai/`, `claude/`, `codex/`, `copilot/`, `cursor/`. Có số ticket thì đưa vào tên, ví dụ `feature/issue-123-new-login`.
- **Ngôn ngữ bắt buộc (tiếng Anh)**: mọi tên nhánh (branch name), commit message, và comment (comment trong code, PR/issue comment) do agent tạo phải viết bằng **tiếng Anh** (không dùng tiếng Việt có dấu hoặc không dấu).
- **Issue viết bằng tiếng Việt**: tiêu đề và nội dung issue do agent tạo hoặc sửa phải là **tiếng Việt có dấu**, dễ hiểu với người không đọc code, kể cả tên các mục (`Cần làm gì`, `Tiêu chí hoàn thành`, `Bị chặn bởi`). Giữ nguyên tên file, hàm, lệnh, nhãn, thông báo lỗi và tiền tố `type(scope):` nếu có, ví dụ `fix(farm): bỏ phản hồi nông trại cũ sau khi đăng xuất`. Câu hỏi gửi người dùng trong comment của issue cũng viết bằng tiếng Việt; các comment khác vẫn theo quy tắc tiếng Anh ở trên.
- **Artifacts bắt buộc khi tạo PR**: mọi PR do agent tạo phải có bằng chứng lấy từ đúng code của PR, đăng ở cả tab **Artifacts** của PR và mục `## Artifacts` trong mô tả:
  - Thay đổi nhìn thấy được (gameplay, HUD, bản đồ, hiệu ứng): ảnh chụp màn hình, thêm GIF hoặc video nếu là chuyển động; sửa giao diện có sẵn thì kèm ảnh trước và sau.
  - Thay đổi không nhìn thấy được (server, DB, build): phần kết quả chính của lệnh đã chạy (`pnpm test`, `node test/load.ts`, output của API). PR chỉ sửa tài liệu thì ghi `N/A` kèm lý do trong mô tả, không cần đăng lên tab.
  - Đăng lên tab: viết báo cáo Markdown bằng tiếng Anh rồi chạy `gh pr-artifact publish <PR> --name verification-report --body-file report.md --attach ./demo.mp4`. Mọi ảnh và video đính kèm phải được nhắc tới trong báo cáo. Push thêm commit làm đổi kết quả thì đăng lại cùng `--name` để cập nhật.
  - Đưa ảnh và video vào mô tả: `gh pr edit <PR> --body-file body.md --attach ./demo.mp4`.
  - Lệnh `gh pr-artifact` cần extension `github/gh-pr-artifact` (public preview). Chưa có thì hỏi người dùng trước khi cài; không dùng được thì vẫn giữ mục trong mô tả và báo người dùng.
  - Không dùng đường dẫn trên máy cá nhân, không commit ảnh và video vào nhánh code. Không để lộ token, email hoặc dữ liệu người chơi thật.

## Dọn dẹp sau khi xong việc

Mỗi worktree chiếm khoảng 340 MB và mỗi lần build image để lại thêm bộ đệm, nên việc xong thì phải dọn:

- **File tạm**: ảnh chụp, hồ sơ Chrome, log đặt chung trong một thư mục `vhvd-<việc>` ở thư mục tạm của máy và xóa khi xong. Tắt server, Chrome do mình mở.
- **Worktree**: PR đã merge thì xóa worktree của mình bằng công cụ đã tạo ra nó (`ExitWorktree` với `remove`, `orca worktree rm`, hoặc `git worktree remove <đường dẫn>` chạy từ thư mục chính). Ứng dụng tự quản lý worktree theo phiên thì để ứng dụng dọn. PR còn mở thì giữ, vì còn phải sửa theo review.
- **Không ép xóa**: không dùng `--force` hay `discard_changes`, không xóa worktree của phiên khác bằng tay. Git từ chối thì báo người dùng còn file gì.
- **Rác cũ**: chạy `pnpm run cleanup` và báo người dùng dung lượng có thể lấy lại. Chỉ thêm `--yes` khi họ đồng ý.

## Quy trình sửa & kiểm tra

- Đọc `FIXES.md` trước khi đổi tên nhân vật, địa danh, tông môn hoặc file ảnh (có danh sách tên/ảnh theo nguyên tác còn tồn đọng).
- Không tự ý sửa bộ template trong `.claude/` trừ khi được yêu cầu.
- Với sửa lỗi gameplay/kinh tế/bảo mật: bổ sung test hồi quy vào `test/review-fixes.test.ts` (hoặc file test tương ứng).
- Trước khi hoàn tất: chạy `pnpm run typecheck && pnpm run lint && pnpm run build` và `pnpm test` (thêm `node test/load.ts` nếu chạm `WorldRoom.ts`, khóa DB hoặc giao dịch đồng thời).
- Không tự commit/push khi chưa được yêu cầu, trừ khi người dùng đang làm việc với bạn đã cho phép từ trước (ví dụ lưu trong memory của họ) và chỉ trong phạm vi họ cho phép; khi làm theo PR thì tách nhánh riêng theo từng mục thay đổi và đặt tên nhánh theo Conventional Branch.

## Agent skills

### Issue tracker

Issue và spec nằm trong GitHub Issues của `giathanh/van-hon-van-dao` (dùng `gh`). Xem `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: một `GLOSSARY.md` và `docs/adr/` ở gốc repo, chỉ tạo khi cần. Xem `docs/agents/domain.md`.

### Skill trong `.claude/`

Phần lớn là bộ Claude Code Game Studios 1.3.0, viết chủ yếu cho Godot, Unity và Unreal. Với game này:

- **Viết riêng cho game này:** `/check-ui` khi đổi hoặc kiểm tra thứ nhìn thấy được, `/release-assets` khi phát hành gói hình. Hai skill này được sửa bình thường, không thuộc bộ mẫu.
- **Nên dùng:** `/balance-check` khi đổi số liệu cân bằng; `/quick-design` cho thay đổi gameplay nhỏ; `/ux-design` và `/ux-review` cho màn hình mới; `/perf-profile` khi đã có số đo thật.
- **Chỉ dùng khi được yêu cầu:** các skill `team-*`, vì gọi nhiều agent và tốn token.
- **Không dùng:** `/asset-audit` (không quét đúng thư mục hình của game); `/art-bible` và `/asset-spec` (đã có `design/chuan-phong-cach.md`).
- **Đã đổi tên:** `/system-gdd` và `/game-security-audit` là `/design-system` và `/security-audit` của bộ gốc, vì tên gốc trùng với skill cá nhân ở `~/.claude/skills` và bị che mất. Cập nhật bộ này thì đổi lại tên.
- **Hỏi trước khi ghi file:** agent hay skill bảo hỏi "May I write" thì bỏ qua khi tạo file mới hoặc sửa file trong phạm vi được giao. Chỉ hỏi khi ghi đè cả file, xóa hoặc đổi tên file có sẵn, hoặc ghi ngoài phạm vi đó.
- **Rule trong `.claude/rules/`:** chỉ `skill-authoring.md` áp dụng cho repo này. Các rule còn lại viết cho thư mục và engine khác, có chỗ trái với luật ở đây (ví dụ cấm test dùng database).
- Luật trong file này được ưu tiên hơn hướng dẫn của skill và agent trong bộ này.
