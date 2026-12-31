---
name: check-ui
description: Mở bản game vừa build trong Chrome ở 9 cỡ màn hình (PC, laptop, tablet, điện thoại), chụp ảnh, tìm nút bị che hoặc bị cắt và lỗi trang, ghép ảnh trước/sau cho PR. Dùng khi sửa hoặc kiểm tra HUD, bảng, màn đăng nhập, bản đồ, hiệu ứng, hình V4; khi người dùng nói "kiểm tra UI/UX", "chụp màn hình", "gửi ảnh trước/sau", "xem trên điện thoại", "có bị che không"; và trước khi mở PR có thay đổi nhìn thấy được. Không dùng để đo FPS hay dung lượng tải (đã có `pnpm run measure`).
---

# Kiểm tra giao diện bằng ảnh thật

Dùng `test/ui-shots.ts`, đừng viết script điều khiển Chrome mới. Script tự tạo database tạm, tự chạy server và tự dọn. Cần PostgreSQL và trình duyệt của Playwright, như `pnpm run measure`; máy chưa có thì chạy `pnpm exec playwright-core install chromium` một lần.

## 1. Chạy

```bash
pnpm run build && node test/ui-shots.ts --out <thư mục tạm>/after
```

- Chạy đủ 9 cỡ mất khoảng 1 phút. Muốn nhanh thì ghi tên cỡ: `node test/ui-shots.ts phone tablet`.
- Mặc định là khách mới, có màn đăng nhập, tạo nhân vật và thẻ hướng dẫn. Thêm `--rich` để xem bảng khi đã có đồ và Linh Thạch.
- Mỗi lần chỉ chạy một lượt. Nhiều Chrome cùng lúc làm màn đăng nhập quá giờ.

## 2. Đọc báo cáo, rồi xem ảnh

`report.md` nằm cùng thư mục ảnh. Lệnh thoát khác 0 khi có lỗi hoặc có cỡ không chạy được.

| Kết quả | Nghĩa |
|---|---|
| `N problems` | Có nút bị che, bị cắt, menu nhảy hoặc lỗi trang. Danh sách ở dưới bảng. |
| `NOT ASSESSED` | Cỡ đó dừng giữa chừng, xem `stopped-here.jpg`. **Chưa biết tốt hay xấu**, chạy lại riêng cỡ đó, đừng báo là đạt. |
| `ok` | Không có các lỗi trên. Không có nghĩa là đẹp. |

Script chỉ thấy nút bị che, không thấy chữ lệch, hình mờ, màu khó đọc hay bố cục xấu. Luôn mở ảnh của các màn đã sửa, ít nhất một PC, một tablet và một điện thoại. Cột Note ghi phần màn hình mà thế giới không phủ hết: so với bản trước để biết có phải lỗi mới không.

## 3. Màn hình không có trong lượt mặc định

Lượt mặc định chỉ xem đăng nhập, tạo nhân vật, làng, các mục của bảng và bản đồ lớn. Hội thoại, đánh quái, boss, nông trại, bản đồ khác thì viết một cảnh ngắn trong thư mục tạm, không commit:

```ts
import type { Scene } from '<repo>/test/ui-shots.ts';
const scene: Scene = async ({ me, run, shot, press, tap, problem }) => {
  Object.assign(me, { map: 'sect', x: 800, y: 600 }); // `me` là người chơi thật trên server
  await new Promise((r) => setTimeout(r, 3000));      // chờ tải hình của bản đồ
  await press('Digit1'); await shot('skill');
};
export default scene;
```

```bash
node test/ui-shots.ts pc phone --scene <file> --out <thư mục>
```

Hiệu ứng chạy rất nhanh, nên chụp nhiều tấm cách nhau 60–100 ms.

## 4. Ảnh trước và sau

Build bản cũ ở một worktree riêng, rồi cho cùng script chạy bản đó. Như vậy hai lượt chụp giống hệt nhau và không phải đổi nhánh đang làm.

```bash
git worktree add --detach <tạm>/base origin/main
ln -s "$PWD/node_modules" <tạm>/base/node_modules && cp -R public/assets <tạm>/base/public/assets
(cd <tạm>/base && pnpm run build)
TEST_DIST=<tạm>/base/dist-server node test/ui-shots.ts --out <tạm>/before
node test/ui-shots.ts --pair <tạm>/before <tạm>/after phone/login tablet/panel-6 --out <tạm>/pairs
git worktree remove --force <tạm>/base
```

Không ghi tên ảnh thì script ghép mọi ảnh có ở cả hai bên.

## 5. Đưa vào PR

Theo mục "Artifacts bắt buộc khi tạo PR" trong `AGENTS.md`: chỉ đăng ảnh ghép của các màn đã đổi, kèm bảng kết quả. Chạy `gh` ở thư mục repo; đứng ngoài repo thì `gh pr edit --attach` và `gh pr-artifact` báo lỗi "not a git repository", trừ khi đặt `GH_REPO`.

Báo người dùng những gì **chưa** kiểm tra: cỡ không chạy, màn không chụp, và máy thật. Điện thoại ở đây chỉ là giả lập.
