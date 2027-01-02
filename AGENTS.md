# AGENTS.md — Vạn Hồn Vấn Đạo

Hướng dẫn và quy ước bắt buộc khi làm việc với repo `van-hon-van-dao`.

> **File này phải dưới 32 KB** (32.768 byte): Codex chỉ đọc tới đó, phần sau bị bỏ qua. Ở đây chỉ giữ luật áp cho mọi việc; chi tiết từng hệ viết vào `docs/agents/`. Kiểm tra bằng `wc -c AGENTS.md`.

## Đọc thêm trước khi sửa

Các file dưới đây có luật bắt buộc, không phải tài liệu tham khảo. Đọc phần liên quan **trước khi** sửa code:

| Sắp sửa gì | Đọc |
|---|---|
| Bất kỳ file nào trong `src/`, `design/`, `test/`, `scripts/` | Dòng của file đó trong `docs/agents/code-map.md` |
| Chiến đấu, quái, boss, chiêu, cảnh giới, thưởng, tiền, vật phẩm, nhiệm vụ, NPC, thời tiết, xóa tài khoản | Mục cùng tên trong `docs/agents/gameplay-rules.md` |
| Bản đồ, HUD, popup, CSS, sprite, atlas, hiệu ứng, gói hình | `docs/agents/ui-assets.md` |
| Issue, hoặc thuật ngữ và ADR | `docs/agents/issue-tracker.md`, `docs/agents/domain.md` |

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
pnpm run db:types       # sinh lại src/server/db-types.ts sau khi đổi db/schema.sql (cần PostgreSQL); thêm --verify để chỉ kiểm tra
pnpm run measure        # build rồi đo lượng tải lần đầu và FPS bằng Chrome (docs/performance.md)

# Khôi phục public/assets (bị gitignore, phân phối qua GitHub Release ghim trong scripts/assets.lock, có kiểm tra SHA-256)
FETCH_ONLY=public/assets sh scripts/fetch-assets.sh
pnpm run cleanup        # liệt kê rác chiếm ổ cứng (worktree đã merge, file tạm, bộ đệm build, image không tên); thêm --yes để xóa
pnpm run art            # tải ảnh nguồn, cắt lại ảnh chuyển động, chạy kiểm tra chuẩn hóa (Python 3.12+ và design/requirements.txt)
pnpm run art:write      # như trên và tạo lại son-thon, quai, lop, trang-suc, atlas, icon, catalog
```

- CI (`.github/workflows/ci.yml`) chia file test cho hai máy, mỗi máy chạy 3 file cùng lúc. Một file quá dài thì tách ra; đừng tăng số file chạy cùng lúc vì nhiều test đánh theo thời gian thật, máy bận là lỗi.
- PostgreSQL 18, cùng một phiên bản chính ở mọi file compose, CI và `pg_dump` của image sao lưu (`test/postgres-version.test.ts`). Volume mount vào `/var/lib/postgresql`, không thêm `/data`.
- Test yêu cầu PostgreSQL thật (mỗi file test tự tạo và xóa DB riêng). Đổi địa chỉ bằng `TEST_DATABASE_URL` nếu khác `postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu`.
## Cấu trúc chính

Bảng đầy đủ từng file, kèm ghi chú bắt buộc: `docs/agents/code-map.md`. Những chỗ hay dùng nhất:

| Đường dẫn | Vai trò |
|---|---|
| `src/server/WorldRoom.ts` | Phòng chơi Colyseus: di chuyển, chiêu thức, quái, boss, bí cảnh, kết nối lại |
| `src/server/character.ts`, `player-data.ts` | Đọc, khóa và ghi nhân vật; trường mới của `Player` phải có luật trong `PLAYER_RULES` |
| `src/server/{auth,economy,social,progression,life,extras}.ts` | REST routers theo từng hệ |
| `src/server/stats.ts` | Nguồn chân lý cho chỉ số và bonus |
| `src/server/rules.ts` và các file `*-rules.ts` | Luật thuần dùng chung cho server và client, không import module chỉ có ở server |
| `src/server/query.ts`, `db/schema.sql` | Mọi truy vấn và schema |
| `src/server/world.ts` | Dữ liệu bản đồ, cổng, NPC, quái |
| `src/client/main.ts` | Phaser scene, bản đồ, hiệu ứng, điều khiển |
| `src/client/panel.ts`, `hud.ts`, `hud.css`, `index.html` | Bảng của từng mục và HUD bằng HTML/CSS |
| `src/client/auto-farm.ts` | Tự ra chiêu và Treo máy |
| `admin.html`, `donate.html` | Trang `/admin` và `/donate`, không nạp Phaser |
| `design/`, `scripts/` | Mô phỏng cân bằng, công cụ sinh hình, sao lưu, đóng gói |
| `test/` | Test trên PostgreSQL thật, chụp giao diện, đo tải |

## Quy tắc kỹ thuật & bất biến

### 1. TypeScript & Module
- **Mọi code đều viết bằng TypeScript**, kể cả test, script và công cụ trong `design/`, `docs/story/tools/`. Không thêm file `.js`, `.mjs`, `.cjs`, `.jsx`; `test/ts-only.test.ts` báo lỗi nếu có (trừ `.claude/`).
- Node chạy thẳng file `.ts` (`node test/x.test.ts`) nhưng chỉ bỏ kiểu, không kiểm tra kiểu: luôn chạy `pnpm run typecheck`. Trong test và script, import phải ghi đủ đuôi file, import kiểu bằng `import type`, không dùng `enum` hay parameter property.
- Import tương đối trong `src/server/*` bắt buộc có đuôi `.js` (`moduleResolution: "NodeNext"`).
- Giữ `useDefineForClassFields: false` ở cả `tsconfig.json` và `tsconfig.server.json` (cần cho decorator `@type` của Colyseus Schema).
- Lint dùng `oxlint` với `oxlint-tsgolint`, không dùng `typescript-eslint` vì nó chưa hỗ trợ TypeScript 7. Lời gọi `async` không cần chờ thì ghi `void`, và hàm đó phải tự bắt lỗi. Luật nào tắt thì ghi lý do trong `.oxlintrc.json`. Không định dạng lại code hàng loạt.

### 2. PostgreSQL, Transaction & Đồng bộ online
- **Viết truy vấn**: dùng `qb` với `run`, `first`, `changed` của `query.ts`, không gọi `.query()` với chuỗi SQL. Trong `tx()` hay `withCharacters` thì đưa `client` của nó, không đưa `pool`. Câu nào viết bằng `qb` khó đọc hơn SQL (báo cáo, CTE, JSON) thì dùng `` sql`...` `` của Kysely kèm kiểu của hàng; kiểu đó tự khai nên không được kiểm tra. Kysely bỏ qua cột có giá trị `undefined` khi cập nhật: muốn xóa giá trị thì ghi `null`. Chỉ `db.ts`, `tx()`, `cluster-lock.ts` và hai file đổi dữ liệu lúc khởi động (`realm-migration.ts`, `soul-ring-migrate.ts`) giữ SQL thường.
- **Thứ tự khóa chống deadlock**: luôn khóa hàng `characters` trước (đã sort theo `id` qua `lockCharacters`/`withCharacters`), sau đó mới khóa bảng khác (`market_listings`, `auctions`, `trades`, `parties`).
- Mọi REST API thay đổi nhân vật phải đi qua `withMyCharacter` hoặc `withCharacters`. Không ghi trực tiếp bảng `characters` bỏ qua cơ chế flush/reload.
- `WorldRoom.savePlayer` lưu theo phần chênh (`delta`) so với `savedBase` và **không** ghi đè `realm`.
- API chỉ đọc không được kích hoạt `reload()` (tránh vòng lặp client `syncState` → `GET /story`).
- Thay đổi schema trong `db/schema.sql` phải idempotent (`add column if not exists`, `create index if not exists`) và đặt ở cuối file. Đổi xong thì chạy `pnpm run db:types` và commit file kiểu.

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

Con số và luật của từng hệ: `docs/agents/gameplay-rules.md`. Luôn đúng ở mọi hệ:

- **Một cửa cho mỗi việc**: sát thương lên quái qua `hitMonster` rồi `killMonster`; tính đòn bằng `resolveDamage`; hồi chiêu, linh lực, tầm lấy từ `castStats`; tu vi từ đánh quái qua `earnHunt`; chuyển Linh Thạch phải qua `assertCanTransfer`. Không tự trừ `hp`, không tự cộng thưởng.
- Số ngẫu nhiên trong chiến đấu chỉ lấy từ `roll()` của `WorldRoom`; client không tự gieo.
- PvP chỉ có trong Huyết Sa Chiến Trường và Vấn Kiếm Đài.
- Chỗ nào đổi `p.map` phải gọi `settleChannel` và `endEffect`. So hai thứ có gặp nhau không thì dùng `sameChannel`, so tên bản đồ thì qua `baseMap()`.
- Giới hạn ngày tính theo ngày giờ Việt Nam, và lên cảnh giới không đặt lại.
- Treo máy và Tự ra chiêu chỉ gửi đúng message và gọi đúng API như khi chơi tay.
- Thời trang và thưởng Tháp Thử Thách không cộng chỉ số.
- Thêm bảng hoặc cột trỏ tới nhân vật thì xử lý trong `account-deletion.ts`.
- **Đổi số cân bằng thì chạy lại mô phỏng tương ứng** trong `design/mo-phong-*.ts`; mục của từng hệ ghi rõ file nào và ngưỡng nào.

### 5. Bản đồ, HUD & Asset

Luật đầy đủ: `docs/agents/ui-assets.md`. Những điểm hay quên:

- V4 là đồ họa duy nhất của nhân vật, quái và cảnh vật. Chưa có hình thì hiện khung mờ, không dùng lại hình cũ.
- `public/assets/` bị gitignore, lấy từ gói ghim trong `scripts/assets.lock`. Nguồn hình là repo `ntrhieu98/van-hon-van-dao-story-catalog`.
- Đổi sprite trên bản đồ thì chạy lại `pnpm run build:server && python design/dong-atlas.py && python design/catalog.py`. Đổi vị trí vật cảnh thì chạy lại `node design/vat-can.ts`.
- Vật trang trí không được che spawn, cổng, NPC hoặc quái. Hiệu ứng không được che vùng đỏ của boss.
- Popup không được che thanh menu, và chơi được trên điện thoại ngang từ 667×375. Đổi giao diện thì kiểm tra bằng `/check-ui`.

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
