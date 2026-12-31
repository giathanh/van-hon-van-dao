# Plan: lưu trữ và phân phối hình ảnh, âm thanh

- **Trạng thái:** đề xuất, chưa triển khai phần nào.
- **Ngày viết:** 31/12/2026, theo commit `1501b37` trên `main`.
- **Dành cho:** agent hoặc người triển khai. Đọc cùng `AGENTS.md`, `DEPLOY.md` và `.claude/skills/release-assets/SKILL.md`.
- **Phạm vi file này:** chỉ là kế hoạch, không kèm code. Giá và giới hạn dịch vụ tra ngày 31/12/2026, phải kiểm tra lại trước khi đăng ký.

## 1. Tóm tắt quyết định

Dùng **Cloudflare R2 kèm tên miền riêng** (ví dụ `cdn.tenmien.com`):

- Server game chỉ phục vụ HTML, JS, CSS, API và WebSocket.
- Hình và âm thanh đi qua CDN, tên file có mã băm nội dung, lưu đệm một năm.
- Hình gốc, nhạc gốc và gói build nằm ở kho **riêng tư**, tách khỏi kho công khai.
- Không điền địa chỉ CDN thì game đọc hình từ chính server, nên máy cá nhân, CI và test không cần tài khoản Cloudflare.

Chi phí dự kiến lúc phát triển: **0 USD/tháng cho R2**. Khi mở game cần thêm tên miền. Chuyển repo game sang riêng tư có thể phát sinh phí CI đáng kể, xem [mục 5.3](#53-chi-phí-ẩn-ci-khi-repo-game-thành-riêng-tư).

### Chủ dự án cần quyết trước

| # | Quyết định | Đề xuất | Chặn giai đoạn |
|---|---|---|---|
| Q1 | Tài khoản Cloudflare nào giữ R2, ai có quyền quản trị | Tài khoản của chủ dự án, bật xác thực hai lớp | 2 |
| Q2 | Tên miền của game | Mua một tên miền, đưa DNS về Cloudflare | 4 (nên có từ 3) |
| Q3 | Chuyển repo catalog sang riêng tư | Có. Repo thuộc tài khoản `ntrhieu98` nên chủ tài khoản đó phải tự đổi | 2 |
| Q4 | Chuyển repo game sang riêng tư | Có, nhưng chỉ sau khi chọn cách chạy CI ở mục 5.3 | Không chặn |

Giai đoạn 1 không phụ thuộc quyết định nào, làm được ngay.

## 2. Hiện trạng

### Hình và âm thanh đang nằm ở đâu

| Nhóm | Nơi lưu | Cách tới người chơi |
|---|---|---|
| `public/assets` (2.311 file, gồm hình V4 khoảng 25 MB) | Gói trên GitHub Release của repo catalog, ghim trong `scripts/assets.lock` | Tải lúc build, chép sang `dist/assets`, server game gửi |
| `src/client/assets-raw` (ảnh nguồn để cắt khung) | Cùng gói trên | Không gửi cho người chơi, chỉ dùng ở bước art của CI |
| Hình trong `src/client/**` (atlas, nền, quái, nông trại, chân dung...) | Git của repo game | Vite gắn mã băm, đặt ở `dist/build`, server game gửi |
| Âm thanh: `van-lo.mp3` (2,0 MB), `effects.wav` (384 KB) | Git của repo game | Như dòng trên |
| Sheet gốc đã duyệt (thư mục `assets` khoảng 177 MB) | Git của repo catalog | Không gửi cho người chơi |

Một bản build trên máy ngày 31/12 (trước khi có âm thanh): `dist/assets` khoảng 98 MB với 1.527 file, `dist/build` khoảng 33 MB. Chín gói đã phát hành (v0.1.0 tới v0.1.8) cộng lại khoảng 1,6 GB, gói mới nhất 198 MB.

### Vấn đề

1. **File trong `dist/assets` không được lưu đệm lâu dài.** `src/server/index.ts` gửi với `max-age=0`, nên trình duyệt phải hỏi lại từng file mỗi lần. Cloudflare mặc định cũng không lưu đệm phản hồi `max-age=0`, nên chỉ đặt Cloudflare phía trước server thì các hình này không nhanh hơn.
2. **Server game gánh toàn bộ hình ảnh**, dùng chung băng thông với WebSocket.
3. **Bản gốc đang công khai.** Cả hai repo đều công khai, ai cũng tải được sheet gốc và mọi gói hình.
4. **GitHub Releases không phải CDN cho game.** Nó hợp để giữ gói build, không cho đặt tên miền riêng, header lưu đệm hay CORS.

### Điều đang làm tốt, phải giữ

- Gói hình ghim bằng tag và SHA-256, có dấu `.release` để không tải lại vô ích.
- File qua Vite đã có mã băm và lưu đệm một năm.
- Nhạc chỉ tải khi người chơi bật. Hiệu ứng tải sau thao tác đầu tiên.
- Phát hành hình theo thứ tự thử trước, đăng sau.

## 3. So sánh giải pháp

### Yêu cầu

- Gần như miễn phí khi phát triển, chi phí dễ đoán khi mở game.
- Từ phát triển sang production chỉ đổi cấu hình.
- Tải nhanh ở Việt Nam, bản mới không bị lẫn hình cũ.
- Tách được bản gốc khỏi bản phát hành.
- Không khóa chặt vào một nhà cung cấp.

### Bảng so sánh

| Giải pháp | Phí lưu trữ | Phí băng thông | Ưu điểm | Nhược điểm | Kết luận |
|---|---|---|---|---|---|
| **Cloudflare R2 + tên miền riêng** | 10 GB đầu miễn phí, sau đó 0,0185 USD/GB/tháng | Không tính phí. 10 triệu lượt đọc/tháng miễn phí, sau đó 0,36 USD/triệu | CDN đi kèm, API kiểu S3, có kho riêng tư. `DEPLOY.md` đã định dùng Cloudflare và R2 | Cần tên miền trên Cloudflare, phải qua bước thanh toán khi đăng ký, chưa đo tốc độ ở Việt Nam | **Chọn** |
| Bunny CDN | Cần nơi chứa file gốc | Châu Á 0,03 USD/GB. Gói Volume 0,005 USD/GB nhưng chỉ có 10 điểm phát | Dễ dùng, đặt được trước R2 | Trả tiền theo lượng tải | **Dự phòng** nếu Cloudflare chậm ở Việt Nam |
| Backblaze B2 | 10 GB đầu miễn phí, sau đó 6,95 USD/TB/tháng | Miễn phí tới 3 lần lượng lưu trữ, hoặc qua CDN đối tác | Rẻ khi có nhiều TB | Vẫn cần CDN riêng. Dự án mới dùng vài GB nên không tiết kiệm được gì | Không chọn |
| Cloudflare Workers Static Assets | Không tính riêng | Lượt tải file tĩnh miễn phí | Đơn giản, có CDN | Gói miễn phí tối đa 20.000 file mỗi phiên bản, 25 MiB mỗi file, nên không chứa được gói build 198 MB. Vẫn phải có thêm kho riêng tư | Không chọn, vì thành hai hệ thống |
| Server game sau CDN Cloudflare miễn phí | Không thêm | Tính vào VPS | Ít thay đổi nhất, không cần CORS | Điều khoản cho phép Cloudflare hạn chế nếu phần lớn nội dung là hình, âm thanh mà không dùng dịch vụ như R2. Server vẫn phải giữ mọi hình | Chỉ là bước đệm sau giai đoạn 1 |
| Giữ nguyên GitHub Releases | Miễn phí | Miễn phí | Đang chạy ổn cho build | Không giải quyết phần người chơi tải và phần bảo mật | Giữ làm bản dự phòng trong lúc chuyển |

AWS S3 kèm CloudFront chưa được khảo sát giá: dự án không dùng AWS và R2 đã đáp ứng đủ yêu cầu.

### Vì sao chọn R2

1. **Chi phí:** băng thông thường là khoản lớn nhất của game nhiều hình, và R2 không tính khoản này.
2. **Một chỗ dùng từ đầu tới cuối:** từ thử nghiệm sang production chỉ thêm tên miền và đổi địa chỉ.
3. **Khớp hướng đã có:** kiến trúc đề xuất trong `DEPLOY.md` đã dùng Cloudflare, và bản sao lưu database cũng dự định gửi lên R2.
4. **Dễ rời đi:** R2 dùng API kiểu S3 và game chỉ biết một địa chỉ gốc. Muốn đổi thì chép file rồi đổi địa chỉ, hoặc đặt Bunny trước R2.

## 4. Kiến trúc đích

| Thành phần | Nội dung | Ai đọc được |
|---|---|---|
| Server game | HTML, JS, CSS, font, icon ứng dụng, **mã QR ủng hộ**, API, WebSocket | Công khai |
| Bucket phát hành, ví dụ `vhvd-cdn` | Hình và âm thanh đã xuất cho game, tên có mã băm | Công khai qua tên miền CDN |
| Bucket nguồn, ví dụ `vhvd-source` | Sheet gốc, nhạc gốc, gói build theo tag | Riêng tư |
| Bucket sao lưu | Bản sao database đã mã hoá, theo `DEPLOY.md` | Riêng tư, token riêng |

### Quy ước

- **Mã băm theo nội dung từng file**, không theo tag của cả gói. Chín gói ra trong sáu ngày và các gói liền nhau thường chỉ khác một phần nhỏ. Nếu băm theo gói, mỗi lần phát hành người chơi phải tải lại tất cả.
- **Danh sách tra tên** từ tên gốc sang tên có mã băm được tạo lúc build và nằm trong JS. Danh sách không được là một file tên cố định bị lưu đệm.
- **Không ghi đè, không dùng lại tên.** File trên CDN chỉ có thêm, dọn theo mục 7.
- **Header của mọi file trên CDN:** lưu đệm một năm, `immutable`, đúng kiểu nội dung.
- **Địa chỉ CDN là biến lúc build**, để trống là dùng server game. Tên gợi ý: `VITE_ASSET_ORIGIN`. Không đặt là `ASSET_BASE_URL` vì `scripts/fetch-assets.sh` đã dùng tên đó cho nơi tải gói.
- **JS, CSS và mã QR không lên CDN.** Nhờ vậy người chiếm được bucket không chèn được mã vào game hay đổi nơi nhận tiền.
- **Hình trong `src/client/**` vẫn ở git** vì nó đổi cùng code trong một PR. Chỉ cách phân phối thay đổi.

### Quy ước âm thanh

- Bản gốc WAV nằm ở bucket nguồn. Bản phát trong game vẫn ở git khi tổng dung lượng còn dưới 20 MB, vượt mức thì chuyển vào gói hình.
- Nhạc: giữ MP3 hoặc dùng AAC (`.m4a`). Không dùng Ogg Opus làm định dạng duy nhất vì chưa xác nhận được Safari hỗ trợ.
- Hiệu ứng: giữ một file gộp như hiện nay. Nếu đổi sang định dạng nén, phải kiểm tra lại bảng `EFFECTS` vì bộ nén có thể thêm khoảng lặng ở đầu file.
- Giữ nguyên lúc tải: nhạc khi người chơi bật, hiệu ứng sau thao tác đầu tiên.
- Mỗi bản nhạc mới có hồ sơ nguồn gốc như `docs/audio/van-lo.md`.

## 5. Chi phí

### 5.1 Lúc phát triển

| Khoản | Phần miễn phí mỗi tháng | Dự án dùng | Chi phí |
|---|---|---|---|
| Lưu trữ R2 | 10 GB | Khoảng 1,7 GB (chín gói và một bản phát hành) | 0 USD |
| Lượt ghi | 1 triệu | Khoảng 2.000 cho lần đầu, sau đó chỉ file thay đổi | 0 USD |
| Lượt đọc | 10 triệu | Vài lượt cho mỗi lần build | 0 USD |
| Băng thông | Không tính phí | | 0 USD |

Với gói 198 MB, 10 GB chứa được khoảng 50 gói nếu không để thứ gì khác. Bản sao lưu database trong cùng tài khoản dùng chung 10 GB này.

### 5.2 Khi mở game

Giả định mỗi người mới tải 50 MB qua 200 file. Đây **không phải số đo**. Số gần nhất là 12,44 MB và 100 file cho hai bản đồ đầu, đo ngày 27/12, trước khi có hình V4. Giai đoạn 0 đo lại rồi cập nhật bảng.

| Người mới mỗi tháng | Lượng tải | Lượt đọc nếu CDN không đỡ lượt nào | R2 | Bunny (châu Á, 0,03 USD/GB) |
|---|---|---|---|---|
| 1.000 | 50 GB | 200.000 | 0 USD | 1,5 USD |
| 10.000 | 500 GB | 2 triệu | 0 USD | 15 USD |
| 100.000 | 5 TB | 20 triệu | 3,6 USD, về 0 nếu CDN đỡ từ một nửa | 150 USD |

Bảng chưa gồm phí lưu trữ. Ví dụ giữ 50 GB trên R2 thì thêm khoảng 0,74 USD/tháng.

Khoản ngoài bảng: tên miền (xem giá lúc mua), VPS và database.

**R2 không tự dừng khi vượt mức miễn phí**, phần vượt bị tính tiền. Cảnh báo ngân sách của Cloudflare chỉ báo, không chặn, nên phải đặt ngay khi tạo tài khoản.

### 5.3 Chi phí ẩn: CI khi repo game thành riêng tư

GitHub Actions miễn phí cho repo công khai. Với repo riêng tư, gói Free có 12 USD mỗi tháng, bằng 2.000 phút Linux (0,006 USD/phút).

Từ 23 tới 31/12, repo game chạy 1.006 lượt CI, khoảng 3.060 phút tính từ lúc bắt đầu tới lúc xong. Nếu giữ nhịp này cả tháng thì khoảng 10.000 phút, tức **khoảng 50 USD/tháng** ngoài phần miễn phí. Đây là giai đoạn làm dồn dập nên con số có thể giảm.

| Cách | Chi phí | Ghi chú |
|---|---|---|
| Giữ repo game công khai, chỉ đóng repo catalog | 0 USD | Bảo vệ được sheet gốc. Mã nguồn và hình trong `src/client` vẫn lộ |
| **Riêng tư và tự chạy CI trên máy của mình** | 0 USD tiền phút | Đề xuất khi muốn đóng repo. Phải có máy bật thường xuyên, có Docker, và được cập nhật |
| Riêng tư và giảm lượt CI | Tuỳ số phút còn lại | Ví dụ bỏ các bước nặng khi PR chỉ sửa tài liệu |
| Riêng tư, giữ nguyên | Khoảng 50 USD/tháng theo nhịp hiện tại | Đơn giản nhất |

Không gắn máy chạy CI riêng vào repo khi repo còn công khai, vì PR từ người lạ có thể chạy lệnh trên máy đó.

## 6. Bảo mật

### 6.1 Giới hạn phải chấp nhận

Không thể ngăn hoàn toàn việc sao chép: trình duyệt phải tải hình và âm thanh thì mới hiện và phát được. Mục tiêu là giữ kín **bản gốc**, không cho ai sửa file phát hành, giảm dùng ké, và có bằng chứng khi cần yêu cầu gỡ.

### 6.2 Biện pháp

| Rủi ro | Biện pháp |
|---|---|
| Lộ sheet và nhạc gốc | Repo catalog và bucket nguồn để riêng tư. Tắt truy cập công khai và `r2.dev` ở bucket nguồn |
| Lộ hình chưa công bố | Chỉ đưa lên CDN file mà bản build đang dùng. Không tải nguyên `public/assets`, vì trong đó có cả hình cũ và hình không dùng |
| Lộ khoá R2 | Mỗi việc một token, chỉ đủ quyền và chỉ đúng bucket (bảng dưới). Không đặt khoá trong git, log hay image Docker |
| File bị thay nội dung | Tên có mã băm, gói build kiểm tra SHA-256, bật khoá chống xoá và ghi đè cho gói build |
| Chèn mã độc qua CDN | JS và CSS ở server game. CSP chỉ cho tên miền CDN ở hình, âm thanh và kết nối tải file, không cho ở `script-src` |
| Trang khác dùng ké hình | Luật WAF chặn khi có `Referer` từ trang lạ, xem lưu ý dưới |
| Chi phí tăng bất thường | Cảnh báo ngân sách, xem số lượt đọc hằng tuần trong tháng đầu |
| Metadata lộ thông tin cá nhân | Giữ bước kiểm tra của `scripts/pack-assets.ts`, áp dụng thêm cho file lên CDN và âm thanh |

| Token | Quyền | Dùng ở |
|---|---|---|
| Đọc gói build | Chỉ đọc, bucket nguồn | CI, build Docker, máy lập trình viên |
| Phát hành CDN | Đọc và ghi, bucket phát hành | Chỉ bước phát hành trên `main` |
| Phát hành gói | Đọc và ghi, bucket nguồn | Người phát hành hình |
| Sao lưu | Đọc và ghi, bucket sao lưu | Service `backup` |

### 6.3 Lưu ý dễ sai

- **Hotlink Protection có sẵn của Cloudflare không áp dụng cho WebP** (chỉ `gif`, `ico`, `jpg`, `jpeg`, `png`), mà hình V4 đều là WebP. Vì vậy phải dùng luật WAF tự viết, gói miễn phí có 5 luật.
- **Phải cho qua yêu cầu không có `Referer`.** Server game đang gửi `Referrer-Policy: no-referrer`, nên yêu cầu hợp lệ từ game cũng không có `Referer`. Vì thế luật này chỉ chặn nhúng thông thường.
- **CORS không phải lớp chống sao chép.** Nó chỉ quản lý trình duyệt, không chặn công cụ tải.
- **Bí mật khi build Docker** phải truyền bằng cơ chế secret của Docker, không dùng `ARG` hay `ENV`, vì hai cách đó lưu lại trong image hoặc lịch sử build.
- **Đóng repo không thu hồi được bản đã tải.** Khi đóng, sao và người theo dõi của repo bị xoá.

Không làm: chặn chuột phải, chặn F12, mã hoá hình trong client, đóng dấu lên hình trong game. Chúng dễ vượt qua, làm game chậm hoặc xấu đi.

### 6.4 Pháp lý (chủ dự án)

- Thêm thông báo bản quyền vào game và hai repo. Cả hai repo hiện không có giấy phép cho phần do dự án làm.
- Giữ file gốc, lịch sử chỉnh sửa và ngày tạo. Cân nhắc đăng ký tại Cục Bản quyền tác giả.
- Nhạc hiện tại và một phần hình do AI tạo. Hỏi luật sư về mức bảo hộ và điều khoản thương mại của công cụ đã dùng.

## 7. Các giai đoạn triển khai

Mỗi giai đoạn là một PR riêng, làm theo thứ tự, theo quy ước nhánh, commit và Artifacts trong `AGENTS.md`.

### Giai đoạn 0: đo số gốc

**Việc cần làm**
- Chạy `pnpm run measure` trên `main` hiện tại, ghi vào `docs/performance.md`: lượng tải, số file, thời gian, cho PC và điện thoại giả lập.
- Đo thêm lần vào thứ hai khi đã có bộ nhớ đệm: số yêu cầu và số byte.
- Cập nhật giả định ở mục 5.2.

**Xong khi:** có số trước và sau V4, cùng số của lần vào thứ hai.

### Giai đoạn 1: tên file có mã băm (chưa cần tài khoản)

**Việc cần làm**
- Lúc build, tạo bản có mã băm của những file `public/assets` mà game có thể gọi, đặt ở thư mục riêng, kèm danh sách tra tên. Không trộn với `dist/assets`, vì tên như `cast-chudat-attack-0` trông giống có mã băm.
- Tạo **một chỗ duy nhất** trong client đổi tên asset thành địa chỉ. Thay mọi nơi đang tự ghép `assets/`:
  - `src/client/repo-art.ts` (`artUrl`)
  - `src/client/hud.ts` (`hudIcon`)
  - `src/client/v4-preview.ts` (`FOLDER` và `files.json`)
  - `src/client/hero-preview.ts`
  - `index.html`: cả thẻ `img` lẫn script nội tuyến, Vite không tự đổi phần này
  - `src/client/admin/admin.css` (`bg-village.png`), có thể để lại địa chỉ cũ
- Server gửi thư mục mới với lưu đệm một năm, thiếu file thì trả 404.
- Khi chạy dev và test không qua build, địa chỉ vẫn là tên gốc.
- Giữ đường dẫn cũ thêm một bản phát hành cho người chưa tải lại trang.

**Bẫy**
- File lẻ nào của `public/assets` được đưa vào bản build là do `src/client/loose-art.ts` ghi. Thêm chỗ gọi hình mới thì phải thêm tên ở đó.
- Hình V4 chưa có vẫn phải hiện khung mờ, không được thành lỗi tải.
- CSP tính mã băm của script nội tuyến từ HTML đã build, nên phải sửa HTML trước khi server đọc.

**Xong khi**
- Lần vào thứ hai không tải lại hình nào và không hỏi lại server cho hình có mã băm.
- Đổi một hình thì chỉ tên hình đó đổi.
- Có test cho header, 404 và việc mọi mục trong danh sách đều có file thật. Các test sẵn có vẫn qua, nhất là `static`, `v4-preview`, `atlas`, `monster-tex`, `asset-lock`.

### Giai đoạn 2: kho riêng tư cho bản gốc và gói build

**Cần trước:** Q1, Q3.

**Việc cần làm**
- Tạo bucket nguồn, chọn vùng châu Á - Thái Bình Dương, tắt truy cập công khai, đặt cảnh báo ngân sách.
- Chép cả chín gói cũ lên, giữ nguyên tên và SHA-256, để nhánh cũ vẫn build được.
- Cho `scripts/fetch-assets.sh` tải từ bucket riêng tư bằng token chỉ đọc. `ASSET_BASE_URL` hiện chỉ đổi được địa chỉ, chưa gửi được thông tin đăng nhập. Script phải tiếp tục là POSIX `sh` và chạy trên Alpine.
- Giữ GitHub làm nguồn dự phòng trong thời gian chuyển.
- Thêm bí mật vào mọi nơi tải gói: `.github/workflows/ci.yml`, `Dockerfile`, `test-server/Dockerfile`, Render (kiểm tra cách Render truyền secret lúc build).
- Cập nhật bước đăng gói trong skill `release-assets` và mục 8, `README.md`, `DEPLOY.md`, `AGENTS.md`.
- Chép sheet gốc và nhạc gốc lên bucket nguồn làm bản sao thứ hai.
- **Sau khi mọi thứ ở trên chạy được**, chủ tài khoản `ntrhieu98` mới chuyển repo catalog sang riêng tư.

**Xong khi**
- CI, build Docker và máy mới đều lấy được gói từ R2 và qua kiểm tra SHA-256.
- Thiếu hoặc sai token thì báo lỗi rõ ràng, không in token.
- Tải không có token thì bị từ chối. Không tìm thấy token trong image Docker hay log CI.

### Giai đoạn 3: đưa hình và âm thanh lên CDN thử nghiệm

**Cần trước:** giai đoạn 1 và 2. Nên có Q2. Chưa có tên miền thì dùng tạm `r2.dev` để thử chức năng, nhưng **không dùng để đo tốc độ** vì nó bị giới hạn và không lưu đệm.

**Việc cần làm**
- Tạo bucket phát hành và bước tải lên: chỉ tải file còn thiếu, đặt đúng header, tải xong thì kiểm tra lại. Công cụ viết bằng TypeScript.
- Thêm biến địa chỉ CDN cho cả hai nhóm: file ở giai đoạn 1, và hình, âm thanh do Vite sinh. JS và CSS vẫn ở server game. Tuỳ chọn `renderBuiltUrl` của Vite làm được việc này nhưng còn thử nghiệm, nên phải có test.
- Mở CORS cho đúng các địa chỉ của game.
- Sửa CSP trong `src/server/index.ts` ở `img-src`, `media-src` và `connect-src`, chỉ khi có địa chỉ CDN. Chính sách này dùng cả cho `/admin` và `/donate`.

**Bẫy khi hình khác tên miền**
- Game đọc điểm ảnh ở `v4-preview.ts`, `dressing.ts`, `lighting.ts`, `skill-smoke.ts` (hình trong atlas lấy qua `atlas.ts`) và dùng WebGL. Hình phải được tải ở chế độ CORS ẩn danh, nếu không trình duyệt báo lỗi bảo mật.
- Nhạc đi qua `createMediaElementSource` trong `game-audio.ts`. Thiếu CORS thì nhạc **im lặng mà không báo lỗi**.
- Cùng một file mà nơi tải có CORS, nơi không, có thể dùng nhầm bản đệm thiếu header. Mọi chỗ tải bằng JS phải cùng một chế độ. Hình nền trong CSS không gửi yêu cầu CORS, nên đừng dùng chung file với WebGL.
- Đổi cấu hình CORS thì phải xoá bộ nhớ đệm CDN của tên miền đó.

**Xong khi**
- Đi hết các bản đồ, mở thời trang, nông trại, hội thoại, bật nhạc và hiệu ứng mà không có lỗi CSP hay CORS. Thử trên Chrome và Safari, cả iPhone thật.
- Để trống biến địa chỉ thì game chạy như giai đoạn 1.
- Ảnh trước và sau từ skill `check-ui` giống nhau.
- Đo từ Viettel, VNPT và FPT, cả giờ cao điểm. Hình từ CDN không chậm hơn từ server game, nếu chậm hơn thì thử Bunny đặt trước R2 rồi mới sang giai đoạn 4.

### Giai đoạn 4: production

**Cần trước:** Q2 và kết quả đo ở giai đoạn 3.

**Việc cần làm**
- Gắn tên miền CDN vào bucket phát hành, tắt `r2.dev`, bật Smart Tiered Cache.
- Kiểm tra luật lưu đệm cho WebP, PNG, JPG, MP3 và WAV. WAV và M4A không có trong danh sách Cloudflare tự lưu đệm, nên cần một Cache Rule.
- Thêm luật WAF chống dùng ké theo mục 6.3.
- Thứ tự phát hành trong CI: **build, tải file lên CDN, kiểm tra đủ file, rồi mới triển khai server**. Tải lên lỗi thì dừng.
- Giữ image của bản trước để quay lui.

**Xong khi**
- Lần gọi thứ hai cho cùng một file báo trúng bộ nhớ đệm CDN.
- Sau một tuần, tỉ lệ trúng bộ nhớ đệm từ 90%.
- Đã thử quay lui một lần và người đang mở trang cũ không bị mất hình.

### Giai đoạn 5: vận hành

- **Dọn file cũ:** chỉ xoá file không còn trong danh sách của 5 bản phát hành gần nhất và đã ngừng dùng trên 30 ngày. **Không dùng luật tự xoá theo tuổi file của R2**, vì hình tải lên từ lâu có thể vẫn đang dùng.
- **Gói build:** giữ gói đang ghim ở `main` và 10 gói gần nhất, cùng mọi gói mà nhánh còn dùng.
- **Hằng tháng:** xem dung lượng, lượt đọc, chi phí và ngày hết hạn token.
- **Khi lộ token:** thu hồi, tạo mới, đối chiếu mã băm của file trên bucket với danh sách phát hành.

## 8. Cách cập nhật hình và âm thanh

Mục này dành cho việc cập nhật hằng ngày. Quy trình chi tiết cho agent nằm ở `.claude/skills/release-assets/SKILL.md`. Nếu hai nơi khác nhau thì làm theo skill và sửa lại mục này.

Chủ dự án chỉ cần **duyệt** và **bảo phát hành**, ví dụ: "Phát hành hình mới đã duyệt vào game". Người chơi chỉ thấy thay đổi sau khi PR được merge **và** game được triển khai lại.

### 8.1 Thay đổi này đi đường nào

| Loại | Nơi sửa | Cách làm |
|---|---|---|
| Hình V4 (nhân vật, quái, cảnh vật, nền) | Repo catalog, khai báo trong `design/v4-test.py` | 8.2 |
| Icon HUD, sprite cũ, `src/client/assets-raw` | `public/assets` hoặc `src/client/assets-raw` trên máy, giữ nguyên tên file | 8.2 |
| Hình trong `src/client/**` (nông trại, chân dung, hiệu ứng, atlas...) | Git của repo game | 8.3 |
| Nhạc và hiệu ứng âm thanh | Git của repo game | 8.4 |

### 8.2 Hình trong gói

1. **Duyệt.** Mỗi hình có một dòng trong `handoff/duyet.md` của repo catalog, chỉ ghi khi chủ dự án đã duyệt. Hình chưa duyệt không được vào gói.
2. **Lấy bản mới nhất của cả hai repo.** Bỏ qua bước này thì gói mới có thể làm mất hình của gói trước.
3. **Đưa hình vào đúng chỗ.** Hình V4: sửa đường dẫn trong `design/v4-test.py` rồi chạy script, đọc các dòng `missing:`. Đổi sprite cũ thì chạy thêm `pnpm run art:write`.
4. **Đóng gói** bằng `scripts/pack-assets.ts` với tag kế tiếp, chỉ ghi các đường dẫn muốn thay. Xem danh sách hình thêm, đổi, mất. Mất hình không giải thích được thì dừng.
5. **Thử trước khi đăng.** Ghi tag và SHA-256 mới vào `scripts/assets.lock`, lấy gói từ máy, chạy typecheck, lint, build, test, rồi chụp game bằng skill `check-ui` và nhìn từng ảnh.
6. **Đăng gói** khi chủ dự án đã bảo phát hành, rồi tải lại từ nơi đăng để so SHA-256.
7. **Mở PR** với `scripts/assets.lock`, và `design/v4-test.py` nếu có đổi. Kèm ảnh trước và sau.
8. **Merge, triển khai lại, rồi mở game thật để xem hình mới.**

Bước nào không chạy được thì ghi rõ trong PR là chưa kiểm tra, không coi là đạt.

### 8.3 Hình nằm trong git

1. Hình do script sinh ra thì sửa nguồn rồi chạy lại script tương ứng trong `AGENTS.md`, không sửa tay file kết quả. Ví dụ hình nông trại sinh bằng `pixel-art/nong-trai/build.py`.
2. Đổi sprite trên bản đồ thì đóng lại atlas và catalog theo `AGENTS.md`.
3. Chạy test, chụp ảnh trước và sau, mở PR. Không cần gói mới.

### 8.4 Âm thanh

1. Cất bản gốc WAV ở bucket nguồn. Trước giai đoạn 2 thì chủ dự án tự giữ một bản ngoài git.
2. Xuất bản phát trong game theo quy ước ở mục 4, thay file trong `src/client/`: nhạc là `van-lo.mp3`, hiệu ứng là `effects.wav`.
3. Đổi `effects.wav` thì cập nhật bảng `EFFECTS` trong `src/client/game-audio.ts`, vì bảng này ghi vị trí và độ dài từng tiếng.
4. Ghi nguồn gốc và SHA-256 vào hồ sơ trong `docs/audio/`.
5. Chạy `test/game-audio.test.ts` và `test/combat-audio.test.ts`, rồi nghe thử trong game: chỗ nối vòng của nhạc, tiếng đánh, tiếng cảnh báo boss.
6. Mở PR.

### 8.5 Thay đổi theo từng giai đoạn

| Việc | Hiện nay | Sau giai đoạn 1 | Sau giai đoạn 2 | Sau giai đoạn 4 |
|---|---|---|---|---|
| Đăng gói (8.2, bước 6) | GitHub Release của repo catalog | Không đổi | Bucket nguồn, riêng tư | Bucket nguồn, riêng tư |
| Ai gửi hình cho người chơi | Server game | Server game | Server game | CDN. CI tự tải file còn thiếu lên trước khi triển khai server |
| Người chơi cũ nhận hình mới | Trình duyệt hỏi lại server từng hình trong gói | Chỉ tải hình đã đổi | Chỉ tải hình đã đổi | Chỉ tải hình đã đổi, không cần xoá bộ nhớ đệm CDN |

Không tải tay file lên bucket phát hành. Mọi file ở đó phải đến từ bước phát hành trong CI, để danh sách tra tên và file luôn khớp nhau.

### 8.6 Khi cập nhật nhầm

- **Hình sai đã vào game:** mở PR trả `scripts/assets.lock` (và `design/v4-test.py`) về bản trước rồi triển khai lại. Hình trong git và âm thanh thì hoàn tác commit.
- **Gói đã đăng bị sai:** ra gói với số kế tiếp. Không thay file hay xoá tag đã đăng, vì nhánh và máy khác có thể đã ghim nó.
- **Lỡ công khai hình chưa duyệt:** báo chủ dự án ngay. Gỡ xuống vẫn nên làm, nhưng bản đã bị tải thì không thu hồi được.

## 9. Rủi ro và cách quay lui

| Rủi ro | Dấu hiệu | Cách xử lý |
|---|---|---|
| Cloudflare chậm với nhà mạng Việt Nam | Số đo ở giai đoạn 3 | Đặt Bunny trước R2 rồi đổi địa chỉ |
| CDN hoặc R2 gián đoạn | Hình không hiện, API vẫn chạy | Triển khai bản build để trống địa chỉ CDN. Vì vậy bản build phải tiếp tục kèm đủ hình cho tới khi CDN chạy ổn định ít nhất một tháng |
| Triển khai server trước khi file lên đủ | Lỗi 404 với hình mới | Bước kiểm tra bắt buộc ở giai đoạn 4 |
| Chi phí tăng bất thường | Cảnh báo ngân sách | Xem file nào bị gọi nhiều, thêm luật WAF |
| Cloudflare đổi giá | Thông báo của Cloudflare | Chép sang kho S3 khác, đổi địa chỉ |

## 10. Ngoài phạm vi

- Vẽ lại, đổi kích thước hay nén lại hình.
- Tải trước toàn bộ hình hoặc chơi khi mất mạng.
- Chạy nhiều server game (issue `giathanh/van-hon-van-dao#354`).
- Chuyển hình trong `src/client/**` ra khỏi git.

## 11. Hướng dẫn cho agent triển khai

1. Đọc lại `main`: tên file và số liệu ở đây đúng tại commit ghi đầu trang, có thể đã đổi.
2. Hỏi chủ dự án các quyết định còn thiếu của giai đoạn đang làm. Không tự tạo tài khoản, mua tên miền, nhập thẻ, đổi chế độ công khai của repo hay xoá gói cũ.
3. Mỗi lần chỉ làm một giai đoạn, xong tiêu chí mới sang giai đoạn sau.
4. Trước khi xong: `pnpm run typecheck`, `pnpm run lint`, `pnpm run build`, `pnpm test`. Thay đổi cách tải hình thì chạy thêm `pnpm run measure` và skill `check-ui`.
5. Cập nhật phần trạng thái đầu file này sau mỗi giai đoạn.

## 12. Nguồn

- [Giá R2](https://developers.cloudflare.com/r2/pricing/), [giới hạn R2 và `r2.dev`](https://developers.cloudflare.com/r2/platform/limits/), [bucket công khai và tên miền](https://developers.cloudflare.com/r2/buckets/public-buckets/)
- [CORS của R2](https://developers.cloudflare.com/r2/buckets/cors/), [token R2](https://developers.cloudflare.com/r2/api/tokens/), [khoá chống xoá](https://developers.cloudflare.com/r2/buckets/bucket-locks/)
- [Lưu đệm mặc định](https://developers.cloudflare.com/cache/concepts/default-cache-behavior/), [Tiered Cache](https://developers.cloudflare.com/cache/how-to/tiered-cache/), [Hotlink Protection](https://developers.cloudflare.com/waf/tools/scrape-shield/hotlink-protection/), [luật WAF](https://developers.cloudflare.com/waf/custom-rules/)
- [Điều khoản CDN của Cloudflare](https://www.cloudflare.com/service-specific-terms-application-services/), [giới hạn Workers](https://developers.cloudflare.com/workers/platform/limits/)
- [Giá Bunny CDN](https://bunny.net/pricing/cdn/), [giá Backblaze B2](https://www.backblaze.com/cloud-storage/pricing)
- [GitHub Releases](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases), [phí GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions), [giá mỗi phút](https://docs.github.com/en/billing/reference/actions-runner-pricing)
- [Tuỳ chọn địa chỉ nâng cao của Vite](https://vite.dev/guide/build#advanced-base-options)
