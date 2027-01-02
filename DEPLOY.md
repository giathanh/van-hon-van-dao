# Đưa lên server

Chưa có bước nào ở đây được chạy thử. Bản này mới chạy trên máy cá nhân bằng Docker Compose.

## Biến môi trường

| Biến | Yêu cầu |
|---|---|
| `NODE_ENV` | `production`. Khi đó server từ chối khởi động nếu `AUTH_SECRET` thiếu hoặc yếu |
| `DEMO_ENABLED` | Đặt `false` khi triển khai. Mặc định bật ở môi trường phát triển. Chế độ production luôn thu hồi quyền và phiên của tài khoản demo, vẫn giữ dữ liệu nhân vật. Dùng cơ sở dữ liệu riêng cho production. |
| `AUTH_SECRET` | Chuỗi ngẫu nhiên từ 32 ký tự, ví dụ `openssl rand -hex 32`. Đổi giá trị này sẽ đăng xuất mọi người |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL, từ bản 18. Bản cũ hơn thì server không khởi động được vì thiếu `uuidv7()` |
| `TRUST_PROXY` | Số proxy đứng trước server, thường là `1`. Thiếu biến này, giới hạn số lần đăng nhập và giới hạn gọi API khi chưa đăng nhập sẽ tính chung cho mọi người chơi |
| `PORT` | Mặc định 2567 |
| `METRICS_TOKEN` | Mã để xem số liệu, từ 32 ký tự. Bỏ trống thì `/metrics` tắt. Xem [Số liệu](#số-liệu) |
| `BREVO_API_KEY` | Khóa API của [Brevo](https://www.brevo.com), để gửi thư lấy lại mật khẩu và thư xác nhận email |
| `MAIL_FROM` | Địa chỉ người gửi đã xác minh trong Brevo |
| `APP_URL` | Địa chỉ người chơi mở game, ví dụ `https://game.example.com`. Trên Render không cần đặt |

Thiếu một trong ba biến cuối thì game vẫn chạy, nhưng nút "Quên mật khẩu?" báo chưa bật gửi email, và chỉ nhân vật từ Ngưng Hồn trở lên chuyển được Linh Thạch cho người khác vì không ai xác nhận được email. Không có tên miền riêng vẫn gửi được sau khi xác minh một địa chỉ người gửi, nhưng thư dễ vào spam.

## Cách 1: Render

1. Đẩy nội dung thư mục `van-hon-van-dao/` lên gốc một repo GitHub.
2. Render, New, Blueprint, chọn repo. Render đọc `render.yaml`.
3. Mở URL Render cấp và kiểm tra `/health`.

Xem lại giới hạn của gói miễn phí (server ngủ, database có hạn dùng) trước khi mời người chơi.

## Cách 2: VPS

`docker-compose.yml` dành cho máy cá nhân: mật khẩu PostgreSQL có sẵn trong file và hai cổng chỉ mở cho `127.0.0.1`. Trước khi dùng trên VPS:

1. Đổi mật khẩu PostgreSQL ở cả service `postgres` và `DATABASE_URL`, rồi bỏ dòng `ports` của `postgres`.
2. Đặt `NODE_ENV`, `AUTH_SECRET`, `TRUST_PROXY` cho service `server`.
3. Đặt Caddy hoặc Nginx phía trước để có HTTPS và WSS, trỏ vào `127.0.0.1:2567`.
4. Bật sao lưu tự động (mục dưới) và thử khôi phục một lần.

## Cách 3: VPS sau Cloudflare (đề xuất)

Chưa triển khai: repo chưa có service `cloudflared` và file Compose cho production.

![Kiến trúc: người chơi đi qua DNS, CDN và Tunnel của Cloudflare tới game trên VPS, database sao lưu sang R2, quản trị viên triển khai qua SSH](docs/cloudflare-architecture.svg)

- **A. Người chơi**: Cloudflare lo HTTPS/WSS và CDN, rồi chuyển qua Tunnel tới `cloudflared` trên VPS. `cloudflared` tự kết nối ra ngoài nên VPS không cần mở cổng web.
- **B. Sao lưu**: service `backup` gửi bản đã mã hoá lên R2, cài theo mục [Sao lưu tự động](#sao-lưu-tự-động).
- **C. Quản trị**: vào VPS qua SSH để chạy Docker Compose, chỉ cho đăng nhập bằng khoá SSH.

Vẫn làm bước 1, 2 và 4 của Cách 2; Tunnel thay cho Caddy hoặc Nginx ở bước 3. Đặt `TRUST_PROXY=1` khi Tunnel nối thẳng vào game, `2` nếu còn Caddy hoặc Nginx ở giữa. Tắt Rocket Loader và các tính năng tự chèn script của Cloudflare vì CSP của game có thể chặn chúng.

## Sao lưu tự động

Chỉ dùng cho production. `docker compose up` bình thường không chạy service này.

Mỗi ngày lúc 3 giờ sáng (giờ Việt Nam) service `backup` chạy `pg_dump`, giữ 14 bản mới nhất trong volume `backups` và trên nơi cất ngoài máy chủ. Nếu lúc khởi động đã quá hạn thì sao lưu ngay. Lỗi thì gửi tin vào webhook và thử lại sau 1 giờ. Nếu chỉ lỗi ở bước tải lên, lần thử sau gửi lại đúng bản đã có, nên nơi cất hỏng nhiều ngày thì trên máy vẫn là mỗi ngày một bản. Một lệnh chạy quá 30 phút cũng tính là lỗi.

### Cài đặt

Tạo file `backup.env` cạnh `docker-compose.yml` (đã nằm trong `.gitignore`), rồi `chmod 600 backup.env`. Ví dụ với Cloudflare R2:

```sh
# Nơi cất: <tên remote>:<bucket>/<thư mục>
BACKUP_REMOTE=crypt:
# Webhook Discord hoặc Slack
BACKUP_ALERT_WEBHOOK=https://discord.com/api/webhooks/...

# Remote rclone đặt bằng biến môi trường, loại nào rclone hỗ trợ cũng được
RCLONE_CONFIG_R2_TYPE=s3
RCLONE_CONFIG_R2_PROVIDER=Cloudflare
RCLONE_CONFIG_R2_ACCESS_KEY_ID=...
RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=...
RCLONE_CONFIG_R2_ENDPOINT=https://<account-id>.r2.cloudflarestorage.com

# Bản sao lưu có email và mật khẩu đã băm: nên mã hoá trước khi gửi đi.
# Mật khẩu tạo bằng `docker compose run --rm backup rclone obscure 'mật-khẩu-dài'`.
# Cất mật khẩu gốc ở nơi khác máy chủ, mất nó thì không mở được bản sao lưu.
RCLONE_CONFIG_CRYPT_TYPE=crypt
RCLONE_CONFIG_CRYPT_REMOTE=r2:ten-bucket/cuutieu
RCLONE_CONFIG_CRYPT_PASSWORD=...
```

Tuỳ chọn thêm: `BACKUP_KEEP` (số bản giữ lại, mặc định 14), `BACKUP_HOUR` (giờ Việt Nam, mặc định 3), `BACKUP_TIMEOUT_MINUTES` (mặc định 30). Đổi mật khẩu PostgreSQL thì sửa cả `DATABASE_URL` của service `backup`.

```sh
docker compose --profile backup up -d --build
docker compose --profile backup run --rm backup node backup.ts once   # sao lưu thử ngay
docker compose --profile backup run --rm backup node backup.ts list
docker compose --profile backup ps                                    # unhealthy: quá 26 giờ chưa có bản mới
```

Cảnh báo do chính service `backup` gửi. Nếu cả máy chủ hoặc container đó chết thì không có tin nào, nên thỉnh thoảng vẫn nên xem `list`.

### Khôi phục

Lệnh `restore` luôn tạo database mới và từ chối tên đã có, nên không ghi đè dữ liệu đang chạy. Bản không còn trên máy được tải từ nơi cất về.

1. Chọn bản: `docker compose --profile backup run --rm backup node backup.ts list`
2. Khôi phục sang database mới, lệnh in ra số tài khoản, nhân vật và tổng Linh Thạch để đối chiếu:
   `docker compose --profile backup run --rm backup node backup.ts restore <tên-bản>.dump cuutieu_restore`
3. Nếu chỉ thử thì xoá đi: `docker compose exec postgres dropdb -U cuutieu cuutieu_restore`
4. Nếu khôi phục thật, dừng server rồi đổi tên hai database (bản cũ được giữ lại):
   ```sh
   docker compose stop server
   docker compose exec postgres psql -U cuutieu -d postgres -c 'alter database cuutieu rename to cuutieu_old'
   docker compose exec postgres psql -U cuutieu -d postgres -c 'alter database cuutieu_restore rename to cuutieu'
   docker compose up -d server
   ```

### Lần khôi phục đã thử (27/12/2026)

Thử trên máy phát triển bằng Apple container, không phải Docker Compose: database nháp 3 nhân vật, PostgreSQL 17, container `node:24-alpine` cài đúng các gói của `scripts/backup.Dockerfile`, remote rclone `crypt` trỏ vào một thư mục.

| Bước | Kết quả |
|---|---|
| `node backup.ts once` | Tạo một bản, file trên nơi cất có tên đã mã hoá |
| Xoá bản trên máy rồi `node backup.ts restore <bản>.dump drill_restore` | Tải lại từ nơi cất, `users=3 characters=3 spirit_stones=300`, khớp database gốc |
| `restore` lần nữa vào cùng tên | Bị từ chối: `already exists` |
| Sao lưu với sai mật khẩu database | Báo `Sao lưu thất bại`, mã thoát 1 |

CI build image này và chạy một lần sao lưu thật với database của CI. Chưa thử: chạy service bằng Docker Compose, nơi cất thật trên cloud, webhook Discord/Slack thật. Thử lại các bước trên khi đưa lên production.

Nâng phiên bản chính của PostgreSQL: sửa mọi chỗ mà `test/postgres-version.test.ts` kiểm tra, vì `pg_dump` cũ hơn server sẽ không sao lưu được. Volume của bản cũ không dùng thẳng được, cách chuyển ở mục [Chuyển dữ liệu từ PostgreSQL 17 sang 18](README.md#chuyển-dữ-liệu-từ-postgresql-17-sang-18).

Máy chủ mới tinh: chạy `docker compose up -d postgres`, tạo lại `backup.env`, rồi làm từ bước 1.

## Số liệu

Đặt `METRICS_TOKEN` (`openssl rand -hex 32`) cho service `server`, rồi:

```sh
curl -H "Authorization: Bearer $METRICS_TOKEN" https://<tên-miền>/metrics
```

Trả về số người đang trực tuyến, tổng Linh Thạch trong game và 30 ngày gần nhất (giờ Việt Nam): đỉnh người trực tuyến, số lần lưu nhân vật lỗi, số request API, số lỗi 5xx, thời gian phản hồi trung bình và lớn nhất (ms), số request chậm hơn 500 ms, Linh Thạch sinh ra và tiêu đi. Không có tên, email hay token.

- Linh Thạch chuyển giữa người chơi (thư, chợ, giao dịch, đấu giá) không tính; thuế thì tính là tiêu đi. Góp quỹ bang tính là tiêu đi vì quỹ không rút ra được.
- Số được cộng và trừ gộp trong từng giao dịch database.
- Số đếm ghi xuống database mỗi phút, server tắt đột ngột thì mất tối đa một phút.
- Quản trị viên xem cùng số liệu này ở tab **Tổng quan** của trang `/admin`, không cần `METRICS_TOKEN`.

## Database đã có dữ liệu

Server chạy `db/schema.sql` mỗi lần khởi động: thêm cột và index còn thiếu, nhưng không thêm ràng buộc CHECK vào bảng đã có. Sao lưu trước, rồi chạy tay trên database cũ:

```sql
alter table characters add check (spirit_stones >= 0);
alter table guilds add check (fund >= 0);
```

Nếu lệnh báo lỗi nghĩa là dữ liệu cũ đang có số âm, cần sửa trước khi mở server.

Nhân vật cũ còn giữ tên Đạo Ảnh và pháp bảo trước khi đổi (bảng "Tên đã đổi" trong [FIXES.md](FIXES.md)) không được chuyển tự động. Các tên đó nằm trong cột `state`, cần tự viết lệnh `update` nếu muốn giữ.

## Địa chỉ của client và server

Client và server phải chung một địa chỉ. Server không gửi header CORS, nên trang đặt ở tên miền khác sẽ không vào được game.

## Ảnh nguồn

`Dockerfile` và CI tải `public/assets` bằng `scripts/fetch-assets.sh`, theo bản phát hành ghim trong `scripts/assets.lock` và kiểm tra SHA-256. Khi phát hành bộ ảnh mới, sửa `ASSET_TAG` và `ASSET_SHA256` trong file đó (lấy mã bằng `shasum -a 256 assets-<tag>.tar.gz`). Image luôn dùng ảnh của bản phát hành đó, không lấy `public/assets` trên máy build, nên ảnh tự sửa phải được phát hành trước. Docker chỉ tải lại khi `scripts/assets.lock` đổi hoặc bộ đệm build đã bị xóa. Cách tạo lại và kiểm tra ảnh chuyển động: mục "Tạo lại ảnh chuyển động và atlas" trong `README.md`.

## Triển khai hai cụm độc lập (#500)

Dùng `docker-compose.cluster.yml` riêng cho mỗi cụm. Compose mặc định vẫn dành cho một máy chủ. Tệp `.env.s1` và `.env.s2` đặt quyền 600, không commit. Điền riêng từng dòng dưới, dùng `openssl rand -hex 32` **một lần cho mỗi khóa và mỗi mật khẩu**. Dùng ký tự hex để mật khẩu an toàn trong URL. Không export biến cùng tên ở shell vì chúng sẽ ghi đè env-file.

```dotenv
CLUSTER_ID=s1
GAME_PORT=2567
APP_URL=https://s1.example.com
CLUSTER_ORIGINS=s1=https://s1.example.com,s2=https://s2.example.com
AUTH_SECRET=
METRICS_TOKEN=
POSTGRES_PASSWORD=
GAME_DB_PASSWORD=
BACKUP_HOUR=3
```

S2 thay ID bằng s2, cổng 2569, APP_URL bằng origin S2, giờ sao lưu 4. Reverse proxy từng tên miền vào cổng tương ứng, cả REST và WS. Cấu hình rclone, BACKUP_REMOTE và webhook riêng trong `.env.backup.s1`, `.env.backup.s2` theo phần sao lưu ở trên. Script tự thêm s1 hoặc s2 vào thư mục local và remote. Không dùng chung project name hoặc gắn chung volume.

```sh
cluster_compose() {
  local id="$1"
  shift
  docker compose --env-file ".env.$id" -f docker-compose.cluster.yml "$@"
}
cluster_compose s2 --profile backup up -d --build
cluster_compose s2 exec backup node backup.ts once
```

Postgres khởi tạo trên volume trống, không mở cổng ra host. Tài khoản game chỉ sở hữu DB cùng tên. Server xác minh tên DB, role và dòng duy nhất của `public.cluster_identity` rồi giữ advisory lock trước lần sửa schema đầu tiên. Khóa dùng phiên PostgreSQL riêng nên không đặt transaction pooler phía trước. Mất kết nối giữ khóa thì server thoát. Khi đổi phiên bản, dừng nhận người mới, dừng server cũ rồi mới bật server mới.

### Đổi 20 cảnh giới sang 9 đại cảnh

Lúc khởi động, server đổi mỗi nhân vật còn tên cảnh giới cũ đúng một lần, giữ tu vi, sao lưu hàng cũ trong `realm_backup_402` và gửi thư cho người chơi. Chạy lại không đổi thêm. Muốn quay lại bản cũ: dừng game, chạy `DATABASE_URL=... node scripts/restore-realms.ts`, rồi mới bật code cũ.

Đưa dữ liệu cũ vào S1 bằng cách dừng ghi bản cũ, dump và phục hồi vào DB mới do `cluster_compose s1 up -d postgres` tạo trước khi bật server. Dùng `pg_restore --no-owner` bằng role cuutieu_s1, giữ bảng cluster_identity đã tạo sẵn, kiểm tra tổng tiền và nhân vật trước khi chuyển DNS. Giữ DB cũ ngoại tuyến để quay lại nếu cần. Không đưa dữ liệu S1 vào S2.

### Diễn tập phục hồi riêng S2

Chọn tên dump trong lệnh list. Chỉ cấp quyền tạo DB trong lúc phục hồi. Dùng tên mới có tiền tố cuutieu_s2_. Không chép đè DB đang phục vụ.

```sh
cluster_compose s2 exec backup node backup.ts list
cluster_compose s2 exec postgres psql -U postgres -c 'alter role cuutieu_s2 createdb'
cluster_compose s2 exec backup node backup.ts restore "$DUMP" cuutieu_s2_trial
cluster_compose s2 exec postgres psql -U postgres -c 'alter role cuutieu_s2 nocreatedb'
```

Thu hồi quyền cả khi lệnh restore lỗi. Đối chiếu thống kê in ra, kiểm tra giao dịch S1 trong lúc phục hồi. Nếu cần chuyển sang DB đã phục hồi, dừng riêng server và backup S2, ngắt kết nối DB cũ, đổi tên cuutieu_s2 thành tên lưu trữ rồi đổi tên bản phục hồi thành cuutieu_s2. Khởi động lại S2 và kiểm tra /health. Bản phục hồi khác cụm sẽ bị từ chối vì marker không khớp.
