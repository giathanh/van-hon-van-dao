# Vạn Hồn Vấn Đạo: bản chạy trên máy

MMORPG tu tiên 2D trên trình duyệt. Client Phaser 4 (Vite, TypeScript), server Colyseus 0.18 giữ toàn bộ luật chơi, dữ liệu trong PostgreSQL. Một server phục vụ cả trang game, API và WebSocket trên cổng 2567.

Thư mục này là bản đã sửa của gói `cuu-tieu-tien-canh-production.zip`. Danh sách lỗi đã sửa và phần chưa làm nằm trong [FIXES.md](FIXES.md).

## Chạy thử

Cần Docker. Trên macOS, xem [cách cài Docker Desktop](#trên-macos-bằng-docker-desktop). Để chơi ngay bằng nhân vật Chí Tôn có quyền quản trị, xem [cách đăng nhập tài khoản demo](#tài-khoản-demo-trên-server-hiện-tại).

```bash
docker compose up -d --build
```

Mở <http://localhost:2567>, bấm **Vào luôn** để vào màn **Chọn nhân vật** rồi bấm **Vào chơi** (hoặc đăng ký bằng email). Server tự tạo bảng khi khởi động.

- Dừng, giữ dữ liệu: `docker compose down`
- Dừng, xóa luôn dữ liệu: `docker compose down -v`

Nếu không đặt `AUTH_SECRET`, server tự sinh khóa mới mỗi lần khởi động và mọi người phải đăng nhập lại. Nhân vật khách khi đó không lấy lại được, nên hãy gắn email trong tab Tài khoản nếu muốn giữ.

Tài khoản đã gắn email đổi mật khẩu trong tab Tài khoản. Nhân vật dưới Ngưng Hồn phải xác nhận email (mở liên kết trong thư) mới chuyển được Linh Thạch cho người khác. Lấy lại mật khẩu và xác nhận email cần thêm `BREVO_API_KEY`, `MAIL_FROM` và `APP_URL` (xem [DEPLOY.md](DEPLOY.md)).

### Thông báo giao dịch và âm thanh

Khi bán được hàng, thắng đấu giá hoặc bị vượt giá, bạn sẽ thấy thông báo trên màn hình và trong khung chat. Nếu đang ngoại tuyến, bạn sẽ nhận tin khi vào lại nhân vật. Máy chủ tự chốt phiên hết giờ theo đợt tối đa 20 phiên mỗi 2 giây.

Mở **Cài đặt → Âm thanh** để bật, tắt và chỉnh âm lượng riêng cho **Nhạc nền** và **Âm thanh hiệu ứng**. Dùng công tắc hoặc kéo thanh âm lượng về 0 để tắt. Khi bật lại, mỗi mục sẽ trở về mức âm lượng gần nhất đã lưu trên thiết bị. Phím **M** bật hoặc tắt nhạc nền. Nếu trình duyệt tạm dừng âm thanh, chạm vào màn hình để nghe tiếp.

Nhạc nền [Vân Lộ – Hoài Hương](src/client/van-lo.mp3) dài 2 phút 24 giây, được tạo riêng cho game bằng Sound. [Hồ sơ bản nhạc](docs/audio/van-lo.md) ghi lại mô tả sáng tác và cách xử lý bản thu. Nhạc mặc định tắt. Vào game rồi nhấn **M** để nghe. Trình duyệt chỉ tải nhạc khi bật và tự lặp khi hết bài. Tắt rồi bật lại trong cùng phiên sẽ nghe tiếp từ chỗ đã dừng.

Bộ hiệu ứng [effects.wav](src/client/effects.wav) gồm 20 mẫu tạo mới bằng Sound, cắt và phối riêng cho game (PCM mono 24 kHz, 375 KiB). Trình duyệt tải một tệp khi người chơi tương tác và đã bật hiệu ứng. Bảng `EFFECTS` trong `src/client/game-audio.ts` ghi vị trí, độ dài mỗi mẫu theo mili giây và số biến thể liên tiếp.

Khi tự đánh, hãy nghe tiếng vung vũ khí lúc đòn rời tay và tiếng va chạm khi sát thương hiện trên quái. Đổi giữa Kiếm, Cung và Quyền để nghe sự khác biệt. Tuyệt kỹ có tiếng trúng nặng hơn. Tiếng trầm khi mất máu, âm ngân khi hồi phục hoặc lên tầng và hai nhịp chiêng trống báo vùng đỏ của boss có thể nghe riêng với nhạc nền tắt. Chạy `node --test test/combat-audio.test.ts test/game-audio.test.ts` để kiểm tra các sự kiện và ranh giới từng mẫu.

### Tài khoản demo trên server hiện tại

Trong môi trường phát triển, `DEMO_ENABLED=true` là mặc định. Khi có `DATABASE_URL`, server tự tạo tài khoản quản trị **demo@test.local** trước khi nhận kết nối. Nhân vật **Demo Kiếm** ở cảnh giới Chí Tôn, mặc đủ bộ Khởi Nguyên +10 và tuân theo luật chiến đấu bình thường. Nhân vật dùng chung bản đồ, bảng xếp hạng và kinh tế với người chơi khác. Chỉ dùng với dữ liệu phát triển.

#### Đăng nhập lần đầu bằng Docker Compose

1. Nếu muốn tự chọn mật khẩu, đặt `DEMO_PASSWORD` dài 16–128 ký tự trong `.env` trước lần khởi động đầu. Để trống nếu muốn server tự sinh mật khẩu.
2. Chạy `docker compose up -d --build --wait` từ thư mục gốc. Nếu đã chạy ở bước **Chạy thử**, chuyển sang bước tiếp theo.
3. Nếu server tự sinh mật khẩu, chạy hai lệnh dưới đây trong terminal riêng. Thay `<id>` ở lệnh thứ hai bằng ID trong đường dẫn mà lệnh đầu trả về. Lưu mật khẩu trước khi thay container vì tệp nằm trong container.

   ```bash
   docker compose logs server | grep 'Generated password file'
   docker compose exec server cat '/home/node/.vhvd-demo-<id>.password'
   ```

4. Mở <http://localhost:2567> trong cửa sổ riêng tư để tránh mất nhân vật khách chưa gắn email. Nhập `demo@test.local` và mật khẩu rồi bấm **Đăng nhập**. Game sẽ mở thẳng nhân vật **Demo Kiếm**.

Khi chạy Node trực tiếp, xuất `DEMO_PASSWORD` trong shell hoặc đọc tệp `~/.vhvd-demo-<id>.password` theo đường dẫn trong log.
#### Tắt demo hoặc lấy lại quyền truy cập

- Khởi động lại giữ nguyên nhân vật và mật khẩu. Thay đổi `DEMO_PASSWORD` sau lần tạo đầu không đổi mật khẩu đã lưu. Nếu mất tệp mật khẩu hoặc không thấy đường dẫn trong log, dùng `grant` bên dưới.
- Để tắt demo, đặt `DEMO_ENABLED=false` trong `.env` rồi chạy `docker compose up -d --wait`. Server thu hồi quyền quản trị, mật khẩu và phiên đăng nhập, đồng thời giữ dữ liệu nhân vật. `NODE_ENV=production` luôn thực hiện bước này.
- Nếu email hoặc tên nhân vật đã thuộc người khác, server báo lỗi và giữ nguyên dữ liệu. Có thể tắt demo để khởi động tiếp.

Để cấp lại quyền hoặc xử lý mất mật khẩu, đặt `DEMO_ENABLED=true` trong môi trường phát triển, giữ PostgreSQL chạy và dừng dịch vụ game. Trong Bash hoặc Zsh, nhập mật khẩu mới sau lệnh `read`.

```bash
docker compose stop server
read -rs DEMO_PASSWORD
export DEMO_PASSWORD
docker compose run --rm --no-deps server node dist-server/demo-cli.js grant
unset DEMO_PASSWORD
docker compose up -d --wait
```

Khi chạy trực tiếp, dùng `node dist-server/demo-cli.js grant` sau khi build và đặt `DATABASE_URL`. Thay `grant` bằng `reset` để khôi phục nhân vật hoặc `revoke` để thu hồi quyền. Hai lệnh này không cần mật khẩu. Xem [chi tiết các lệnh](test-server/README.md#chuẩn-bị-lại-hoặc-kết-thúc-buổi-demo).

### Server test không giới hạn

Để kiểm tra đồ hoạ và animation trên máy hoặc staging, chạy cạnh bản chính ở cổng 2568. Xem [test-server/README.md](test-server/README.md).

### Trên macOS bằng Docker Desktop

Cả team dùng [Docker Desktop](https://www.docker.com/products/docker-desktop/). App có sẵn lệnh `docker` và `docker compose`.

**Giấy phép:** miễn phí cho cá nhân, giáo dục, dự án mã nguồn mở phi thương mại và công ty nhỏ (dưới 250 nhân viên **và** doanh thu dưới 10 triệu USD mỗi năm). Trường hợp khác phải mua. Xem [điều khoản hiện tại](https://docs.docker.com/subscription/desktop-license/).

#### Cài lần đầu

```bash
brew install --cask docker-desktop
open -a Docker           # Mở app, đồng ý điều khoản, chờ tới khi báo đang chạy
docker compose version   # In ra số phiên bản là đã dùng được
```

Docker Desktop hỗ trợ bản macOS hiện tại và hai bản lớn liền trước.

Trước khi chạy game lần đầu, vào **Settings → Resources**, đặt **Disk usage limit** khoảng 40 GB để Docker không chiếm hết ổ cứng. Đừng giảm số này về sau: Docker sẽ xóa ổ đĩa cũ, mất hết container và nhân vật.

#### Chạy hằng ngày

Mở Docker Desktop trước, rồi chạy trong thư mục dự án:

```bash
docker compose up -d --build --wait   # Lần đầu, hoặc sau khi sửa code
docker compose up -d --wait           # Bật lại, không build
docker compose ps                     # Xem trạng thái
docker compose logs -f server         # Xem log server
docker compose up -d postgres         # Chỉ bật PostgreSQL để dev với pnpm run dev:*
docker compose stop                   # Dừng tạm
docker compose down                   # Dừng và xóa container, giữ dữ liệu
```

Mở <http://localhost:2567>. Thêm `-v` vào `down` là xóa luôn mọi nhân vật. Chạy từ worktree nào cũng dùng chung một bộ container và một database, nên lần `up --build` sau cùng quyết định code đang chạy.

Image tự tải bộ hình ghim trong `scripts/assets.lock` và không lấy hình trong `public/assets` trên máy. Muốn xem hình vừa sửa thì chạy `pnpm run play` hoặc `pnpm run dev:*`. Thêm file mới mà lúc build cần tới thì khai báo ở cả `Dockerfile`, `.dockerignore` và hai file tương ứng trong `test-server/`.

Lỗi `Cannot connect to the Docker daemon` nghĩa là Docker Desktop chưa mở: chạy `open -a Docker`.

#### Dung lượng ổ cứng

```bash
docker system df          # Xem image, container, volume và bộ đệm build
docker builder prune      # Xóa bộ đệm build; lần build sau sẽ chậm hơn
docker image prune        # Xóa image cũ không còn tên
```

Nhân vật nằm trong volume `van-hon-van-dao_pgdata`. Đừng chạy `docker volume prune -a`, `docker system prune --volumes`, hay **Clean / Purge data** trong app nếu muốn giữ.

### Chuyển dữ liệu từ PostgreSQL 17 sang 18

Chỉ cần làm một lần, nếu máy đã chạy game bằng Docker Compose từ trước khi dự án lên PostgreSQL 18. Dấu hiệu: `postgres` không khởi động được, `docker compose logs postgres` báo `there appears to be PostgreSQL data in: /var/lib/postgresql`. Dữ liệu cũ vẫn còn nguyên.

**Không cần giữ nhân vật cũ**: `docker compose down -v` rồi `docker compose up -d --build --wait`.

**Cần giữ**: chạy từng khối, khối nào lỗi thì dừng lại.

```bash
# 1. Mở dữ liệu cũ bằng bản 17 và sao lưu ra file
docker compose down
docker run -d --rm --name pg17 -v van-hon-van-dao_pgdata:/var/lib/postgresql/data postgres:17-alpine
docker exec pg17 sh -c 'until pg_isready -q -U cuutieu; do sleep 1; done'
docker exec pg17 pg_dump -U cuutieu -Fc cuutieu > ~/cuutieu.dump
docker stop pg17
ls -lh ~/cuutieu.dump   # nặng 0B thì dừng lại

# 2. Chép volume cũ sang tên khác, phòng khi cần quay lại
docker run --rm -v van-hon-van-dao_pgdata:/from:ro -v van-hon-van-dao_pgdata17:/to postgres:17-alpine cp -a /from/. /to/

# 3. Tạo volume mới và khôi phục
docker volume rm van-hon-van-dao_pgdata
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U cuutieu -d cuutieu --clean --if-exists --exit-on-error < ~/cuutieu.dump
docker compose up -d --build --wait
```

Vào game thấy đủ nhân vật rồi thì xóa `~/cuutieu.dump` (có dữ liệu tài khoản, không gửi cho ai) và chạy `docker volume rm van-hon-van-dao_pgdata17`.

Server test dùng dữ liệu riêng, xóa đi tạo lại là đủ: `docker compose -f test-server/docker-compose.yml down -v`. Nhánh cũ còn dùng bản 17 thì không mở được volume của bản 18, nên hãy merge `main` vào nhánh đó trước khi chạy `docker compose up`.

### Dọn ổ cứng

Hướng dẫn từng bước, kèm cách chuyển từ Apple `container` sang Docker Desktop: [docs/disk-cleanup.md](docs/disk-cleanup.md).

```bash
pnpm run cleanup                        # Chỉ liệt kê, chưa xóa gì
pnpm run cleanup --yes                  # Xóa những gì vừa liệt kê
pnpm run cleanup --yes --only cache     # Chỉ một loại: worktrees, temp hoặc cache
pnpm run cleanup --hours 2              # Tính cả thứ đã để yên từ 2 giờ trước (mặc định 24)
```

Lệnh dọn worktree đã merge, file tạm của test và ảnh chụp, bộ đệm build và image cũ không còn tên. Worktree còn thay đổi chưa commit, chưa merge, có file riêng như `.env` hoặc đang có chương trình chạy thì được giữ, kèm lý do. Database, container đang chạy và image có tên không bị đụng tới. Hai thứ cuối dùng chung cho mọi dự án trên máy, nên dự án khác cũng có thể build chậm hơn một lần.

## Phát triển

Cần Node.js 22.18 trở lên (bản đầu tiên của dòng 22 chạy thẳng file `.ts`) và pnpm. CI và các image chạy Node 26, nên dùng bản này là sát nhất. Node 22 và 24 có sẵn corepack: chạy `corepack enable`. Node 25 trở lên: `npm install -g corepack` rồi `corepack enable`. Corepack tự dùng đúng phiên bản pnpm ghi trong `package.json`.

```bash
pnpm install
docker compose up -d postgres
export DATABASE_URL=postgres://cuutieu:cuutieu_dev@127.0.0.1:5432/cuutieu
pnpm run dev:server   # :2567
pnpm run dev:client   # :5173, chạy ở cửa sổ khác
```

Nếu server trong Docker đang chạy ở cổng 2567, dừng nó trước bằng `docker compose stop server`.

PowerShell dùng `$env:DATABASE_URL = "..."` thay cho `export`.

## Kiểm tra

```bash
pnpm run typecheck        # client, server, rồi test và script viết bằng .ts
pnpm run lint             # quên await, import và biến thừa; chạy sau typecheck
pnpm test                 # cần PostgreSQL đang chạy, mỗi file test tự tạo rồi xóa database riêng
node test/load.ts         # LOAD_CLIENTS=50 để đổi số người chơi giả lập
```

Test dùng PostgreSQL thật vì khóa hàng và transaction là phần dễ sai nhất. Đặt `TEST_DATABASE_URL` nếu PostgreSQL không ở địa chỉ mặc định.

## Chặn, báo cáo và quản trị

Trong mục **Khác → Bạn bè**, hoặc bấm vào tên người khác trong khung chat, người chơi chặn hoặc báo cáo được. Người bị chặn không còn gửi được chat, thư, lời mời kết bạn và đề nghị giao dịch cho người đã chặn.

Quyền quản trị do người vận hành cấp thẳng trong cơ sở dữ liệu, cho một tài khoản đã gắn email:

```sql
update users set is_admin = true where email = 'quan-tri@example.com';
```

Mở [trang quản trị](http://localhost:2567/admin) ở `/admin` trên máy chủ game (khi chạy Vite là [http://localhost:5173/admin](http://localhost:5173/admin)). Đăng nhập bằng email và mật khẩu của tài khoản đã được cấp quyền. Trang này không yêu cầu vào game hay tạo nhân vật. Phiên quản trị được lưu riêng trong tab trình duyệt. Đăng xuất ở đây không đăng xuất game.

- **Báo cáo** hiện số báo cáo đang chờ và đoạn chat đi kèm. Server giữ tối đa một giờ chat gần nhất trong bộ nhớ. Báo cáo đã gửi vẫn còn sau khi khởi động lại, kèm nội dung chat nguyên văn và thư đã lọc từ.
- **Người chơi** hiển thị 20 tài khoản mỗi trang, mới nhất trước. Tìm theo một phần tên nhân vật hoặc email, lọc theo trạng thái rồi chọn một dòng để xem chi tiết và xử phạt. Email được che một phần. Trạng thái trực tuyến được kiểm tra khi tải bảng, còn bản đồ và Linh Thạch lấy từ lần lưu gần nhất.
- **Xử phạt** dùng để cấm chat, khóa tài khoản, xem danh sách đang bị phạt và gỡ hình phạt. Khi khóa, người chơi bị đưa ra khỏi game và token cũ hết dùng được.
- **Nhật ký** ghi lại các thao tác quản trị.

## Phím

| Phím | Việc |
|---|---|
| WASD | Di chuyển |
| Chuột trái, chạm | Đi tới chỗ bấm trên bản đồ; giữ và rê ngón tay để đi theo ngón tay; bấm vào người chơi khác để mở menu |
| Space, 1–4 | Đánh thường, kỹ năng. Tới gần quái thì tự đánh thường, tắt ở **Cài đặt > Treo máy** |
| G, H | Pháp bảo, dùng Hồi Xuân Đan |
| F | Nói chuyện, đóng hội thoại, qua cổng |
| T, X | Treo máy (cài đặt ở **Cài đặt > Treo máy**), thiền |
| V | Đổi tạo hình Đạo Ảnh |
| C, L, J | Bảng nhân vật, nhiệm vụ, danh sách phím |
| Z | Bản đồ lớn có chú giải |
| Y, U, O, Q | Chợ và đấu giá, thư và bạn, tông môn cùng bang và tổ đội, Đạo Ảnh |
| I / E, K | Túi đồ, Tu luyện trên thanh dưới |
| M | Nhạc |
| Esc | Đóng hội thoại, bảng nhân vật hoặc phím, bảng của từng mục |

Ô chiêu, ô đan, danh mục và thẻ nhiệm vụ trên màn hình đều bấm được.

Boss thế giới Cổ Lôi Giao ra ở Huyết Nham Hiệp lúc 12, 20 và 22 giờ mỗi ngày (giờ Việt Nam), được báo trước 10 phút và ở lại tối đa 30 phút.

Điểm danh, cửa hàng, chợ, đấu giá, động phủ, thư, tông môn, bang hội và các hệ khác nằm trong các mục của bảng mở từ thanh dưới.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `src/server/WorldRoom.ts` | Phòng chơi: di chuyển, chiến đấu, boss, bí cảnh |
| `src/server/character.ts` | Đọc, khóa và ghi nhân vật. Mọi API đổi nhân vật đều đi qua đây |
| `src/server/{auth,economy,social,progression,life,extras}.ts` | API theo từng hệ |
| `src/server/stats.ts` | Cảnh giới, HP, sát thương, tốc độ |
| `src/server/rules.ts` | Kỹ năng, thời gian hồi chiêu, mốc cảnh giới. Server và client dùng chung |
| `src/server/world.ts` | 11 map, cổng, NPC, quái |
| `src/client/main.ts`, `panel.ts` | Màn chơi và bảng của từng mục |
| `src/client/hud.ts`, `hud.css` | HUD bằng HTML/CSS đặt trên canvas, khung HTML nằm trong `index.html` |
| `design/anh-hud.py` | Tạo icon và chân dung WebP cho HUD vào `public/assets/hud/` |
| `db/schema.sql` | Bảng và ràng buộc, chạy lại nhiều lần được |
| `design/dong-atlas.py`, `design/catalog.py` | Đóng sprite thành atlas theo bản đồ, dựng lại catalog |
| `scripts/assets.lock`, `scripts/fetch-assets.sh`, `scripts/rebuild-art.sh` | Bản phát hành ảnh nguồn đã ghim (tag và SHA-256), script tải có kiểm tra, quy trình tạo lại ảnh một lệnh |
| `portal/` | Trang giới thiệu tĩnh kèm catalog sprite, mở `portal/index.html` |
| `assets-unused/` | Ảnh không còn dùng, không vào bản build |

Khi thêm API đổi tiền hoặc vật phẩm: khóa hàng nhân vật trước (nhiều nhân vật thì theo thứ tự id), rồi mới khóa hàng khác. Làm ngược thứ tự có thể gây deadlock.

## Tạo lại ảnh chuyển động và atlas

Ảnh nguồn (`public/assets`, `src/client/assets-raw`) không nằm trong git. Chúng được tải từ bản phát hành GitHub ghi trong `scripts/assets.lock` (repo, tag và mã SHA-256). Script tải kiểm tra mã này trước khi giải nén: sai mã thì dừng, không giải nén gì. Đổi tag hoặc ảnh thì cập nhật cả ba dòng trong `scripts/assets.lock`; khóa cache của CI và dấu `.release` trong từng thư mục ảnh đi theo file này nên không máy nào dùng nhầm ảnh cũ.

Từ một bản clone sạch, chỉ cần một lệnh (cần Python 3.12 trở lên, `pnpm install` đã chạy):

```bash
python3 -m pip install -r design/requirements.txt
pnpm run art          # tải và kiểm tra ảnh nguồn, cắt lại ảnh chuyển động, chạy mọi kiểm tra chuẩn hóa. Không ghi gì vào file đã theo dõi
pnpm run art:write    # như trên, rồi tạo lại src/client/{son-thon,quai,lop,trang-suc,atlas,icon} và catalog; xem `git status` trước khi commit
```

`pnpm run art` cũng chạy trong CI. Lệnh báo lỗi (thoát khác 0) khi: tải sai mã SHA-256; một bộ `anim-*`/`cast-*` cắt từ ảnh gốc bị thiếu, rỗng hoặc lệch cỡ canvas (`design/kiem-khung.py`); một khung chuyển động trong atlas lệch canvas hoặc chân không ở mép dưới (`design/dong-atlas.py --check`); hoặc ảnh nhân vật, quái, atlas dưới 95 điểm chuẩn hóa (`design/chuan-hoa-sprite.py --check`, `design/dong-atlas.py --check`). Ảnh trong `public/assets` vẫn lấy từ bản phát hành; bước cắt chỉ để kiểm tra, không ghi đè lên đó.

## Giới hạn

- Chỉ chạy một tiến trình server. Muốn chạy nhiều tiến trình phải thêm Redis và cách khác để đồng bộ nhân vật đang online.
- Có 6 chương chính tuyến. Chưa có công thành, raid, sư đồ, đạo lữ, sự kiện xoay vòng.
- Trên điện thoại nên xoay ngang. Màn dọc chơi được nhưng khung hình nhỏ.
