# Server test không giới hạn

Bản game riêng để người hoặc agent kiểm tra đồ hoạ UI và animation. Có PostgreSQL và dữ liệu riêng, chạy cùng lúc với bản chính (cổng 2567) được.

**Khác bản chính:** chiêu không tốn linh lực và cách nhau 0,45 giây, không cần có quái vẫn ra hiệu ứng, không chết, không hết Linh Thạch hay vật phẩm, không phải chờ bí cảnh, boss, câu cá, hái thuốc, Cửa hàng không cần cảnh giới và không hết lượt mua mỗi ngày, cây chín sau 10–50 giây. Muốn có hồi chiêu và linh lực như bản chính thì bật bù nhìn hoặc `real=1`, xem [Đo sát thương](#đo-sát-thương-bằng-bù-nhìn).

## Chạy trên máy

Cần Docker. Chạy ở thư mục gốc của repo:

```bash
docker compose -f test-server/docker-compose.yml up -d --build --wait
```

Mở <http://localhost:2568>. Lần đầu phải tải thư viện và bộ hình, các lần sau dùng cache của Docker.

| Việc | Lệnh (thêm `docker compose -f test-server/docker-compose.yml` phía trước) |
|---|---|
| Tắt, giữ dữ liệu | `down` |
| Mở lại, không build | `up -d --wait` |
| Cập nhật theo code mới | `up -d --build --wait` |
| Xoá sạch, tạo lại 8 tài khoản test và tài khoản demo nếu bật ở lần mở sau | `down -v` |
| Xem log | `logs -f server` |

## Chạy ở staging

Server này không có giới hạn và mật khẩu tài khoản test nằm trong file này, nên khi máy khác vào được thì bắt buộc có khóa. Thiếu `TEST_KEY` (tối thiểu 16 ký tự) server sẽ không khởi động.

```bash
export TEST_KEY=$(openssl rand -hex 16) AUTH_SECRET=$(openssl rand -hex 32)
echo "$TEST_KEY"   # cất vào nơi giữ mật khẩu của team, không commit
export TEST_BIND=0.0.0.0
docker compose -f test-server/docker-compose.yml up -d --build --wait
```

- Mỗi trình duyệt mở `http://<máy staging>:2568/?key=<TEST_KEY>` một lần, sau đó dùng bình thường.
- Có reverse proxy trên cùng máy thì đặt `TEST_BIND=127.0.0.1` và vẫn đặt `TEST_KEY`. Nên có HTTPS, vì khóa đi qua mạng.
- Khóa chặn trang game, API, phòng chơi và `/dev`. Đừng dùng server này với dữ liệu người chơi thật.

| Biến | Mặc định | Ý nghĩa |
|---|---|---|
| `TEST_BIND` | `127.0.0.1` | Địa chỉ nhận kết nối |
| `TEST_PORT` | `2568` | Cổng |
| `TEST_KEY` | trống | Khóa truy cập, bắt buộc khi `TEST_BIND` khác `127.0.0.1` |
| `AUTH_SECRET` | ngẫu nhiên mỗi lần mở | Đặt cố định để không phải đăng nhập lại |
| `WORLD_CLOCK` | `2026-12-24T13:21` | Giờ trong game lúc khởi động |

## Tài khoản

`test1@test.local` đến `test8@test.local`, mật khẩu `test12345`. Có sẵn mọi thú cưỡi, cánh, thời trang, danh hiệu và Đạo Ảnh.

| Số | Nhân vật | Cảnh giới | Số | Nhân vật | Cảnh giới |
|---|---|---|---|---|---|
| 1 | Test Kiếm | Khai Hồn tầng 5 | 5 | Test Cung | Hóa Linh |
| 2 | Test Đao | Ngưng Hồn | 6 | Test Quạt | Quy Nguyên |
| 3 | Test Trượng | Luyện Phách | 7 | Test Thương | Thiên Tượng |
| 4 | Test Quyền | Thông Mạch | 8 | Test Bút | Chí Tôn tầng 9 |

## Tài khoản demo riêng

Tài khoản **demo@test.local** có nhân vật **Demo Kiếm** và toàn quyền quản trị trong game. Server test dùng cơ sở dữ liệu riêng với [server chính](../README.md#tài-khoản-demo-trên-server-hiện-tại). Tám tài khoản kiểm thử ở trên vẫn hoạt động như cũ.

### Tạo và đăng nhập

Mặc định server tự tạo tài khoản ngay lần khởi động đầu. Nếu chưa đặt `DEMO_PASSWORD`, lấy đường dẫn tệp mật khẩu từ `docker compose -f test-server/docker-compose.yml logs server`, rồi dùng `docker compose -f test-server/docker-compose.yml exec server cat <đường-dẫn>` trước khi thay container.

Nếu muốn đặt mật khẩu riêng ngay từ đầu, chạy các lệnh sau trong Bash hoặc Zsh trước lần khởi động đầu và nhập 16–128 ký tự sau lệnh `read`. Trên staging giữ nguyên các biến bảo vệ máy chủ. Lưu mật khẩu trong trình quản lý mật khẩu.

```bash
export DEMO_ENABLED=1
read -rs DEMO_PASSWORD
export DEMO_PASSWORD
docker compose -f test-server/docker-compose.yml up -d --build --wait
unset DEMO_PASSWORD DEMO_ENABLED
```

Mở <http://localhost:2568> hoặc địa chỉ staging đã mở khóa. Chọn đăng nhập bằng email **demo@test.local** và mật khẩu đã lưu. Mở **Tài khoản** để xem báo cáo và quản lý xử phạt. Mọi thao tác xử phạt đều có nhật ký. Giữ kín cấu hình và thông tin môi trường của container vì chúng có thể chứa mật khẩu.

Nhân vật ở Chí Tôn tầng 9, đã vượt 9 cầu, Cổ Thần 9 sao, mặc đủ bộ Khởi Nguyên +10, cưỡi Thái Cổ Lôi Long và mang Thất Thải Tiên Dực. Văn Thú đã tiến hóa ở cấp 21. Chỉ số ban đầu là 3.548 máu, 860 linh lực, 572 sức mạnh và 378 công cộng thêm.

Khởi động lại giữ nguyên nhân vật và mật khẩu. Nếu email hoặc tên thuộc người khác, quá trình khởi động báo lỗi và giữ nguyên dữ liệu. Đặt `DEMO_ENABLED=false` rồi khởi động lại để thu hồi quyền và vô hiệu hóa mật khẩu cùng các phiên đăng nhập. Sau khi bật lại, dùng `grant` để cấp quyền mới.

### Chuẩn bị lại hoặc kết thúc buổi demo

Dừng dịch vụ game để ngắt các phiên đang chơi và tránh ghi đè dữ liệu từ phòng cũ. Giữ PostgreSQL chạy. Chọn một lệnh ở bảng dưới để thay cho `reset` nếu cần.

```bash
docker compose -f test-server/docker-compose.yml stop server
docker compose -f test-server/docker-compose.yml run --rm --no-deps server node test-server/start.ts reset
docker compose -f test-server/docker-compose.yml up -d --wait
```

| Lệnh | Tác dụng |
|---|---|
| `reset` | Khôi phục vị trí, trang bị, túi đồ và tiến độ của nhân vật demo. Giữ tài khoản, mật khẩu, quyền, bang hội, bạn bè, thư, nhật ký và các nhân vật khác. |
| `revoke` | Thu hồi quyền quản trị, vô hiệu hóa mật khẩu, các phiên và liên kết đặt lại mật khẩu cũ. Khởi động lại vẫn giữ trạng thái thu hồi. |
| `grant` | Cấp lại quyền hoặc đổi mật khẩu cho đúng tài khoản demo đã tạo. Chạy lại hai dòng `read` và `export DEMO_PASSWORD` trước lệnh `run`, rồi `unset DEMO_PASSWORD` trước khi bật lại server. Các phiên cũ hết hiệu lực. |

## Đo sát thương bằng bù nhìn

Chạy từ đầu tới cuối, ở thư mục gốc của repo:

1. Mở server:

   ```bash
   docker compose -f test-server/docker-compose.yml up -d --build --wait
   ```

2. Mở <http://localhost:2568/?dps=1> rồi đăng nhập `test5@test.local`, mật khẩu `test12345` (nhân vật Test Cung). Bảng đo nằm ở mép trái. Server có `TEST_KEY` thì mở `/?key=<TEST_KEY>` trước, rồi mới mở `/?dps=1`.
3. Đặt bù nhìn, bằng trình duyệt ở tab khác hoặc bằng lệnh dưới. Nhân vật được đưa tới chỗ trống gần nhất không có quái, đầy máu và linh lực:

   ```bash
   dev() { curl -sG http://localhost:2568/dev --data-urlencode "name=$1" "${@:2}"; }
   dev "Test Cung" -d map=village -d dummies=1
   ```

4. Bấm **Xóa** trên bảng rồi đánh. Con đứng riêng ở bên phải, hai con đứng sát nhau ở bên trái. Đòn luôn trúng con gần nhất.
5. Đối chiếu: `training.dummies[].dealt` là số máu server đã trừ từ lúc đặt bù nhìn, cộng cả ba con phải bằng dòng Tổng trên bảng (nếu chưa bấm Xóa giữa chừng). Đặt lại bù nhìn thì số này về 0; thoát game hoặc tải lại trang thì phần của nhân vật bị xóa.

   ```bash
   dev "Test Cung"
   ```

6. Đổi vũ khí rồi đo tiếp: `dev "Test Cung" --data-urlencode weapon=Đao -d dummies=1`. Các vũ khí: Kiếm, Đao, Trượng, Quyền, Cung, Quạt, Thương, Bút.
7. Dọn bù nhìn, chiêu lại không giới hạn: `dev "Test Cung" -d dummies=0`. Tắt server: `docker compose -f test-server/docker-compose.yml down`.

- Bù nhìn có 5.000 máu, hết máu thì đầy lại ngay, đứng yên, không đánh trả và không cho Linh Thạch, tu vi, đồ rơi hay lượt hạ quái.
- `dummies=1` bật luôn hồi chiêu và linh lực của game thật cho riêng nhân vật đó. Muốn đổi riêng phần này thì thêm `real=0` hoặc `real=1`; `real=1` dùng được cả khi không có bù nhìn.
- Bảng chỉ cộng đòn của chính mình, tính phần máu thật sự mất, không tính phần đánh dư. Nghỉ quá 3 giây thì khoảng nghỉ không tính vào thời gian đánh. Đánh chưa đủ 1 giây thì tính là 1 giây.
- `?dps=1` cũng mở được bảng ở game thật, nhưng ở đó không có bù nhìn.

## Thử kỹ năng ở từng đại cảnh

Cùng một chiêu, đổi đại cảnh là thấy nó khác đi (luật ở `src/server/skill-growth-rules.ts`). Chỉ server test có phần này. Đổi được ngay khi đang chơi, không cần nhân vật mới. Chạy từ đầu tới cuối, ở thư mục gốc của repo:

1. Mở server:

   ```bash
   docker compose -f test-server/docker-compose.yml up -d --build --wait
   ```

2. Mở <http://localhost:2568/?dps=1>, đăng nhập `test1@test.local`, mật khẩu `test12345` (nhân vật Test Kiếm). Muốn hiệu ứng không tự giảm thì chạy `localStorage.setItem('cuutieu-hieu-ung','full')` trong console rồi tải lại trang.
3. Đặt bù nhìn và chọn bậc 1. Hồi chiêu và linh lực tự chuyển sang như game thật:

   ```bash
   dev() { curl -sG http://localhost:2568/dev --data-urlencode "name=$1" "${@:2}"; }
   dev "Test Kiếm" -d map=village -d dummies=1 -d stage=R1T1
   ```

4. Di chuột vào một ô chiêu (điện thoại: giữ ngón tay) để xem đại cảnh và tầng, bậc, cấp, nhánh và các số. Bấm **Xóa** trên bảng đo rồi đánh.
5. Lên bậc 2, 3, 4 rồi đánh lại cùng chiêu đó. Dễ thấy nhất là chiêu R:

   ```bash
   dev "Test Kiếm" -d stage=R4T1
   dev "Test Kiếm" -d stage=R7T1
   dev "Test Kiếm" -d stage=R9T1
   dev "Test Kiếm" -d stage=R9T1 -d domain=1   # như đang đứng trong Lĩnh Vực
   ```

6. Thử cấp và nhánh của riêng chiêu Q: `dev "Test Kiếm" -d stage=R7T3 -d skill=q -d level=6 -d branch=2`.
7. Đối chiếu ba con số: sát thương trên bảng thông tin chiêu, số bay ra, và `training.growth[].skills.q.damage` trong kết quả của `/dev`. Máu server đã trừ là `training.dummies[].dealt` (đòn làm bù nhìn hết máu thì chỉ tính phần máu còn lại). Chỉ so bằng đòn thường: đòn chí mạng được nhân thêm sau đó.
8. Đổi vũ khí: thêm `--data-urlencode weapon=Đao` hoặc `weapon=Trượng`. Đại cảnh, cấp và nhánh được giữ nguyên.
9. Trở về luật của game thật: `dev "Test Kiếm" -d stage=0`. Dọn bù nhìn và bỏ giới hạn: `-d dummies=0`.

| Tham số | Giá trị |
|---|---|
| `stage` | `R1T1` đến `R9T9`, `0` = luật của game thật. Chưa đặt mà dùng tham số khác thì lấy theo cảnh giới của nhân vật |
| `skill` | `normal`, `q`, `w`, `e`, `r`: chiêu mà `level` và `branch` áp vào. Bỏ trống là cả năm chiêu |
| `level` | 1–9. Ở R1 không quá số tầng. Xuống đại cảnh thấp thì cấp vượt trần tự hạ |
| `branch` | `1` hoặc `2`, cần cấp 3. `0` = bỏ chọn |
| `domain` | `1` = tính như đang đứng trong Lĩnh Vực, chỉ có tác dụng ở R9 |

- `stage` chỉ đổi kỹ năng, không đổi máu và sức mạnh của nhân vật. Muốn đổi cả hai thì thêm `realm=`.
- Nhánh hiện chỉ được ghi nhận và hiện trên bảng, chưa có tác dụng: hai nhánh làm gì sẽ quyết định ở #401. Mở rộng vùng trúng ở bậc 3 cũng chưa có, vì chiêu hiện chỉ trúng một con.
- Hút máu (Đao) và hồi máu chỉ thấy khi nhân vật đang mất máu: thêm `-d hp=50`.
- Đòn thường và Q dùng ít lớp hiệu ứng hơn R, nên bậc 3 và 4 của chúng trông giống bậc 2 (W giống bậc 3).
- Trong Huyết Sa mọi người ngang sức nên đại cảnh, cấp và nhánh không tính.
- Bảng tính sẵn cho 8 vũ khí ở R1, R4, R7, R9: `pnpm run build:server && node design/mo-phong-dai-canh.ts`.

## Hướng dẫn cho agent

- Mỗi agent dùng một tài khoản riêng: đăng nhập trùng thì phiên cũ bị đá ra.
- Phím: Space và 1–4 là chiêu, G pháp bảo, H đan, F tương tác, Z bản đồ.
- Trước khi xem hiệu ứng, chạy `localStorage.setItem('cuutieu-hieu-ung','full')` trong console rồi tải lại trang, nếu không game tự giảm hiệu ứng khi máy chậm.
- Đổi trạng thái bằng `/dev` (GET) khi nhân vật đang trong game, ghép tham số tuỳ ý:

```text
/dev                                              người online và mọi giá trị hợp lệ
/dev?name=Test Cung&map=tuyetvuc&x=700&y=500      sang bản đồ khác
/dev?name=Test Cung&realm=Luyện Phách&weapon=Đao      đổi cảnh giới, vũ khí
/dev?name=Test Cung&hour=21&weather=baotuyet      đổi giờ, thời tiết
/dev?name=Test Cung&hp=0                          ngã xuống rồi hồi sinh
/dev?name=Test Cung&god=0                         cho phép chết như bình thường
/dev?name=Test Cung&map=cave&camp=1              ba bãi quái mẫu đủ bốn bậc, sáu vai quanh nhân vật
/dev?name=Test Cung&camp=0                        dọn các bãi mẫu
/dev?name=Test Cung&dummies=1                     ba bù nhìn để đo sát thương, hồi chiêu và linh lực như game thật (0 = dọn)
/dev?name=Test Kiếm&stage=R7T3&skill=q&level=6&branch=2   kỹ năng ở một đại cảnh (stage=0 = luật game thật)
/dev?name=Test Cung&real=1                        chỉ bật hồi chiêu và linh lực như game thật (0 = tắt)
```

Bãi quái mẫu (`camp`) chỉ có ở server test, game thật không có cách nào tạo ra. `camp=1` đặt cả ba bãi, hoặc chọn một bãi:

| Giá trị | Có gì |
|---|---|
| `tiers` | Boss, đầu lĩnh, tinh anh và thường của cùng một loài đứng cạnh nhau |
| `pack` | Một con hỗ trợ và ba con bầy đàn |
| `mixed` | Giáp dày, bắn xa, rình và cận chiến |

Cấp quái theo cảnh giới của nhân vật. Mỗi lúc chỉ có một bộ bãi mẫu. Nên dùng `map=cave` (`&x=800&y=600`), bản đồ không có NPC, cổng hay quái khác: quái không xuất hiện cách NPC và cổng dưới 340 px nên ở nơi khác có thể thiếu con. Tinh anh hồi sinh sau 60 giây, đầu lĩnh 5 phút, boss 30 phút; muốn có lại ngay thì gọi `camp=1` lần nữa.

Boss thế giới ra mỗi giờ trong game ở `sea` và ở lại tới giờ sau. Hạ rồi thì đổi sang giờ chưa hạ (`/dev?hour=15`) để boss ra lại.

Giờ và thời tiết chung cho cả server, nên khi nhiều agent chạy cùng lúc chỉ để một agent đổi.

## Khi sửa code game

Giới hạn được gỡ lúc build image bằng `patch.ts`, trong code game không có công tắc nào. Nếu `test/test-server.test.ts` báo lỗi thì một dòng mà `patch.ts` thay đã đổi: sửa lại dòng đó trong `patch.ts`.

Bù nhìn nằm ở `training.ts`, chỉ được chép vào image. Nó bọc các hàm `scheduledMonster`, `preyOf` và `onMessage` của phòng chơi thay vì sửa từng dòng: đường nào hạ quái cũng phải hỏi `scheduledMonster(id)` trước khi trả thưởng thì bù nhìn mới không cho gì. Kỹ năng theo đại cảnh cũng vậy: `training.ts` bọc `castStats` của phòng chơi, còn trang web đọc `castStats` trong `cast-rules.ts` đã được `patch.ts` nối với luật mới. Thêm tham số cho `/dev` thì thêm một dòng vào `COMMANDS` trong file đó.
