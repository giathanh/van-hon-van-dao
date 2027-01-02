# Lượng tải lần đầu và độ mượt

Bảng số gốc để so trước và sau mỗi thay đổi đồ họa. Tài liệu này chỉ đo, không tối ưu.

## Cách đo

Cần PostgreSQL đang chạy (`docker compose up -d postgres`), trình duyệt của Playwright (`pnpm exec playwright-core install chromium`, chạy một lần) và bộ hình trong `public/assets`.

```bash
pnpm run measure
```

Lệnh build game, mở server đã build trên một cổng trống với database tạm, rồi điều khiển Chrome không cửa sổ. Mất khoảng 3 phút, xong thì in ra bảng như bên dưới và xóa database tạm. Đừng dùng máy vào việc nặng trong lúc đo. Muốn dùng trình duyệt khác thì đặt `CHROME_PATH`.

Muốn so sánh thì đo cả hai commit trên cùng một máy và cùng một trình duyệt, rồi thay phần "Số gốc" nếu nhận mức mới.

## Số gốc

- Commit: `a881f1f` (code game giống `cd71b01` trên `main`), ngày đo: 2026-12-27
- Trình duyệt: Chrome/159.0.8154.113 (không cửa sổ), WebGL: ANGLE (Apple, ANGLE Metal Renderer: Apple M4, Unspecified Version)
- Máy đo: Apple M4, 10 nhân, 16 GB RAM, Darwin 27.3.0

|  | PC | Điện thoại (giả lập) |
| --- | --- | --- |
| Màn hình | 1920×1080, tỉ lệ điểm ảnh 1 | 812×375, tỉ lệ điểm ảnh 3 |
| Mạng giả lập | 50 Mbps, trễ 20 ms | 9 Mbps, trễ 165 ms |
| Làm chậm CPU | không | 4 lần |
| Tải tới màn đăng nhập | 9,41 MB, 57 file | 9,41 MB, 57 file |
| Tải tới khi vào Sương Khẩu (cộng dồn) | 10,46 MB, 78 file | 10,46 MB, 78 file |
| Tải tới khi sang Thiên Phong Sơn (cộng dồn) | 12,44 MB, 100 file | 12,44 MB, 100 file |
| Mở trang tới lúc hiện form đăng nhập | 0,14 giây | 0,57 giây |
| Mở trang tới lúc hiện đủ nền làng sau form | 1,95 giây | 10,24 giây |
| Bấm "Vào chơi" tới lúc điều khiển được | 0,27 giây | 1,24 giây |
| Mức dự kiến (trung bình / 5% chậm nhất) | 60 / không đặt FPS | 45 / 30 FPS |
| Đứng yên ở Sương Khẩu, 30 giây | 60,0 / 59,5 FPS: **đạt** | 60,0 / 59,5 FPS: **đạt** |
| Đánh quái liên tục, 30 giây | 60,0 / 59,5 FPS: **đạt** | 59,9 / 58,2 FPS: **đạt** |
| Quái hạ được trong lúc đo | 16 | 16 |

Năm file nặng nhất trong lần tải đầu (tới khi vào Sương Khẩu):

| File | Dung lượng |
| --- | --- |
| `/assets/index-BL-EN8bL.js` | 2,26 MB |
| `/assets/canh-chung-0-6_bzQdxV.webp` | 1,19 MB |
| `/assets/ground-k37kCCyr.jpg` | 1,18 MB |
| `/assets/village-0-CKIXvAZZ.webp` | 1,17 MB |
| `/assets/ground-east-CxPLzDMR.jpg` | 1,16 MB |

## Sau khi nén mã game (#231)

JS và CSS được nén gzip lúc build, file có mã băm nằm trong `dist/build/` và được trình duyệt giữ một năm. Đo cùng ngày, cùng máy, cảnh FPS rút còn 5 giây (`MEASURE_SECONDS=5`) nên chỉ so phần tải:

|  | Trước (`20f3a9a`) | Sau |
| --- | --- | --- |
| File JS | 2.256.795 byte | 669.426 byte |
| File CSS | 61.105 byte | 13.952 byte |
| Tải tới màn đăng nhập | 9,50 MB | 7,86 MB |
| Tải tới khi vào Sương Khẩu (cộng dồn) | 10,54 MB | 8,91 MB |

## Bỏ qua vật cảnh ngoài khung nhìn

Đo ngày 2027-01-01, điện thoại giả lập, cảnh FPS 20 giây, sáu vòng xen kẽ bản trước (`a2f176f`) và bản sau. Máy đo đang bận (tải trung bình 6–29) nên từng vòng lệch nhiều; bảng lấy trung vị của FPS trung bình.

|  | Trước | Sau |
| --- | --- | --- |
| Đứng yên ở Sương Khẩu | 53,1 FPS | 59,9 FPS |
| Đánh quái liên tục | 43,8 FPS | 49,5 FPS |

FPS của 5% khung chậm nhất khi đánh quái vẫn chưa đạt 30 ở đa số vòng. Cần đo lại trên máy rảnh và máy thật.

Trong làng, khoảng 400–440 trên 547 vật không phải vẽ và khoảng 290 tween đung đưa, nhấp nháy được dừng (`src/client/offscreen.ts`).

## Cảnh đông người

`MEASURE_CROWD` bỏ các cảnh thường và chỉ đo một trận boss ngoài cổng Tây Sương Khẩu: 30 rồi 60 người cùng tung đủ mọi chiêu, một nửa vừa đi vừa đánh, boss báo vùng đỏ 6 giây một lần. Người, boss và chiêu do `test/crowd-stage.ts` đặt thẳng vào phòng chơi của tiến trình đo, trong game thật không có cách nào bật.

```bash
pnpm run build
MEASURE_CROWD=30,60 node test/measure.ts                      # FPS trên PC và điện thoại giả lập
MEASURE_CROWD=30,60 MEASURE_LEVEL=full node test/measure.ts   # mức hiệu ứng đầy đủ
MEASURE_CROWD=30 MEASURE_VIDEO=/tmp/vhvd-crowd node test/measure.ts # quay clip, không lấy số FPS của lần này
```

Muốn có clip trước khi sửa thì build bản cũ ở một thư mục khác rồi thêm `TEST_DIST=<thư mục>/dist-server`. Mức cần đạt: 60 người giữ từ 30 FPS trên điện thoại tầm trung; điện thoại giả lập chỉ để so trước và sau, số chính thức phải đo trên máy thật và ghi rõ tên máy.

### FPS ngày 02/01/2027 trên Apple M2

Mỗi ô ghi FPS trung bình và FPS của 5% khung chậm nhất. Mỗi cảnh đo 30 giây với hiệu ứng tự động, không quay video. Số đo trên điện thoại thật ở mục dưới.

| Thiết bị | Số người | main 4f0094c | Tích hợp |
| --- | ---: | ---: | ---: |
| PC | 30 | 59,9 / 58,3 | 59,9 / 57,0 |
| PC | 60 | 59,9 / 57,0 | 60,0 / 59,5 |
| Điện thoại (giả lập) | 30 | 57,5 / 32,4 | 59,8 / 55,3 |
| Điện thoại (giả lập) | 60 | 35,9 / 16,5 | 60,0 / 58,9 |

Khi 10 người cùng mở Lĩnh Vực, cả PC và điện thoại giả lập đều đạt trung bình 60 FPS.

### FPS trên điện thoại thật, ngày 02/01/2027

iPhone 14 (iOS 27.2.1), Safari cầm ngang 750×280 còn thanh địa chỉ, cắm dây USB, hiệu ứng tự động, mỗi cảnh 30 giây. Mỗi số là một lần đo.

| Số người | Trung bình | 5% khung chậm nhất | Khung lâu nhất |
| ---: | ---: | ---: | ---: |
| 30 | 52,0 | 36,4 | 46 ms |
| 60 | 39,7 | 30,1 | 42 ms |

Điện thoại giả lập cho 60 FPS ở cùng cảnh, nên không dùng nó để đoán số của máy thật. iPhone 14 mạnh hơn máy tầm trung, nên vẫn cần đo thêm trên một máy Android tầm trung.

```bash
pnpm run build
PHONE_HOST=<địa chỉ máy tính mà điện thoại thấy> node test/measure-phone.ts   # rồi mở link được in ra trên điện thoại
```

### Tải kết nối và giao tranh ngày 02/01/2027

Đo trên Apple M2, Node 25.8.1 và PostgreSQL 17. Mỗi hàng là một lượt chạy. Thời gian vào tính từ lúc client đầu kết nối tới khi đủ người. Độ trễ gồm cả client và server trong cùng tiến trình.

| Client | Bản | Vào đủ (ms) | Gửi bản cập nhật p95 (ms) | Độ trễ vòng lặp p95 (ms) | Đã lưu khi rời |
| ---: | --- | ---: | ---: | ---: | ---: |
| 90 | main 4f0094c | 411 | — | — | 90 |
| 90 | Tích hợp | 452 | 8,6 | 13 | 90 |
| 200 | Tích hợp | 909 | 19,0 | 23 | 200 |
| 400 | Tích hợp | 1.850 | 29,8 | 39 | 400 |
| 500 | Nới trần trong phép đo | 2.365 | 34,5 | 52 | 500 |

Ở 200–500 client, mở đồng loạt gặp lỗi kết nối khi tạo tài khoản. Chạy lại bằng `LOAD_WAVE=40 LOAD_CLIENTS=400 node test/load.ts` và thay số client theo bảng. Từng đợt 40 chỉ áp dụng khi tạo tài khoản và vào phòng. Sau đó toàn bộ client cùng di chuyển và gửi tin. Giữ giới hạn 400 vì ở 500 client, độ trễ vòng lặp p95 vượt 50 ms.

Trong lượt `LOAD_COMBAT=1 node test/load.ts`, 20 client mở 10 Lĩnh Vực và tung 20 chiêu. Máy chủ gom 500 nhịp sát thương thành 5 đợt. Thời gian gửi p95 là 2,3 ms và độ trễ vòng lặp p95 là 11,4 ms.

## Đọc số thế nào

- **Điện thoại là giả lập trên máy tính**, không phải số đo trên máy thật. Chrome chỉ làm chậm CPU và mạng, không làm chậm card đồ họa, nên điện thoại thật có thể chậm hơn. Đạt ở đây chưa chắc đạt trên máy thật.
- **60 FPS là trần**: Chrome không cửa sổ vẽ tối đa 60 khung mỗi giây, nên bảng không cho biết game còn dư sức bao nhiêu.
- **5% khung hình chậm nhất**: lấy 5% khung có khoảng cách tới khung trước dài nhất, rồi tính FPS trung bình của riêng nhóm đó. FPS được làm tròn tới số nguyên trước khi so với mức dự kiến.
- **Lượng tải** là số byte thật qua mạng, gồm cả tiêu đề HTTP, với bộ nhớ đệm trống. "File" là mỗi lượt tải HTTP, tính cả vài lượt gọi API, không tính WebSocket. Mỗi mốc chốt sau khi mạng im 1,5 giây. Mốc Thiên Phong Sơn gồm cả hình chiêu và quái tải trong lúc đánh ở Sương Khẩu, nên có thể lệch vài file giữa các lần đo.
- **Hiện form đăng nhập** là lần vẽ đầu tiên của trang. Nền làng phía sau hiện muộn hơn nên có dòng riêng.
- **Điều khiển được** là khung hình đầu tiên sau khi thế giới thay màn đăng nhập. Script bấm phím đi ngay sau đó và kiểm tra trên server là nhân vật có di chuyển.
- **Đánh quái** dùng chế độ treo máy ở bãi Linh Thỏ ngoài cổng Tây. Script đặt nhân vật thẳng tới bãi quái và cổng thay vì đi bộ. Trong cảnh đứng yên, sau 12 giây nhân vật tự ngồi thiền như khi chơi thật.
- Chỉ đo lúc 13:21 trời quang và một người chơi. Chưa đo ban đêm hay mưa bão; boss và chỗ đông người đo riêng bằng `MEASURE_CROWD`.

## Chỗ nặng, nên tách thành issue riêng

- **Màn đăng nhập tải gần hết phần của Sương Khẩu.** 9,41 trong 10,46 MB tải trước khi người chơi bấm gì, vì nền đăng nhập là cảnh làng thật. Trên mạng 9 Mbps, nền này mất khoảng 10 giây mới hiện đủ, dù form đã dùng được sau 0,6 giây.
- **Hai ảnh nền của làng** (`ground`, `ground-east`) nặng 2,34 MB, bằng gần một phần tư lần tải đầu.
