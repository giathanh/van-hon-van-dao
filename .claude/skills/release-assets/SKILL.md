---
name: release-assets
description: Phát hành gói hình mới cho game từ repo catalog - đóng gói, so với bản trước, chạy thử với game, đăng GitHub Release, cập nhật scripts/assets.lock và mở PR. Dùng khi người dùng nói "phát hành hình", "phát hành gói assets", "đóng bản asset", "đưa hình V4 vào game", "cập nhật assets mới nhất", hoặc hỏi gói hiện tại có gì, còn thiếu hình nào ("chưa có chibi à?"). Không dùng để vẽ hay duyệt hình, và không dùng cho hình nằm trong git như `src/client/farm/`.
---

# Phát hành gói hình

Hình nằm ngoài git: game tải gói ghim trong `scripts/assets.lock` (repo, tag, SHA-256). Repo chứa gói là **công khai** và mọi máy đã tải thì không lấy lại được, nên thứ tự ở đây là **thử với game trước, đăng sau**.

Chỉ hỏi gói đang có gì thì chạy bước 2 và 3 rồi trả lời, dừng ở đó.

## 1. Chỉ lấy hình đã duyệt

Mỗi hình mới phải có dòng trong `handoff/duyet.md` của repo `van-hon-van-dao-story-catalog`. Hình không có dòng đó thì bỏ ra ngoài và báo người dùng. Không tự ghi thêm dòng duyệt, và "làm tiếp đi" không phải là duyệt hình.

## 2. Đưa hình vào `public/assets`

- **Hình V4:** thêm hoặc đổi đường dẫn trong `design/v4-test.py`, rồi chạy `python design/v4-test.py ../van-hon-van-dao-story-catalog`. Đọc các dòng `missing:` nó in ra.
- **Hình khác** (icon, sprite cũ, `src/client/assets-raw`): chép vào đúng chỗ, giữ tên file. Đổi sprite cũ thì chạy thêm `pnpm run art:write`.

Kéo bản mới nhất của cả hai repo trước, nếu không gói mới có thể làm mất hình của gói trước.

## 3. Đóng gói

```bash
node scripts/pack-assets.ts v0.1.9-assets public/assets/v4 --out <thư mục tạm>
```

Tag là số kế tiếp của tag trong `scripts/assets.lock`. Chỉ ghi các đường dẫn muốn thay, vì `public/assets` trên máy có thể lẫn hình nháp. Phần còn lại lấy nguyên từ gói đang ghim.

Script không đăng gì. Nó dừng khi không có gì khác, khi hình lẫn metadata hoặc đường dẫn máy cá nhân, và khi `files.json` ghi hình không có trong gói. Đọc `notes.md`:

- **Removed** và **Changed** phải đúng ý định. Mất hình không giải thích được thì dừng và tìm nguyên nhân.
- **Bảng V4** cho biết từng nhóm có bao nhiêu hình, còn thiếu gì. Đây là câu trả lời cho "có chibi chưa?". Con số chỉ nói có hình, không nói hình đẹp hay đủ tư thế.

## 4. Chạy thử với game, trước khi đăng

1. Chép ba dòng cuối của `notes.md` vào `scripts/assets.lock`.
2. Lấy gói từ máy, đúng cách mà CI sẽ lấy: `ASSET_BASE_URL=file://<thư mục tạm> FETCH_ONLY=public/assets sh scripts/fetch-assets.sh`. Có đổi `src/client/assets-raw` thì bỏ `FETCH_ONLY`.
3. `pnpm run typecheck && pnpm run lint && pnpm run build` và `pnpm test`.
4. Theo skill `check-ui`: chụp nơi có hình mới (bản đồ, quái, nhân vật) trên PC và điện thoại, rồi nhìn từng ảnh. Gói tăng nhiều dung lượng thì chạy thêm `pnpm run measure`.

Sai thì sửa rồi quay lại bước 3. Muốn đóng gói lại phải trả `scripts/assets.lock` về bản cũ trước (`git checkout scripts/assets.lock`), vì script lấy gói nền từ file đó.

## 5. Đăng

Chỉ đăng khi người dùng đã bảo phát hành. Nếu họ mới bảo chuẩn bị thì đưa bảng khác biệt và ảnh, rồi hỏi.

Thay câu "NOT CHECKED YET" trong `notes.md` bằng những gì đã kiểm tra và chưa kiểm tra, viết bằng tiếng Anh. Sau đó:

```bash
gh release create <tag> <thư mục tạm>/assets-<tag>.tar.gz -R <ASSET_REPO> --target main --title "Assets v0.1.9" --notes-file <thư mục tạm>/notes.md
FETCH_ONLY=public/assets sh scripts/fetch-assets.sh
```

Lệnh thứ hai tải lại từ GitHub và so SHA-256; báo sai mã thì chưa được mở PR. Không thay file hay xóa một tag đã đăng, vì nhánh và máy khác có thể đã ghim nó. Đăng nhầm thì ra số kế tiếp.

## 6. Mở PR cho game

Đổi `scripts/assets.lock` cùng `design/v4-test.py` nếu có, theo quy ước PR và Artifacts trong `AGENTS.md`. Người chơi chỉ thấy hình mới khi PR được merge và game được triển khai lại, nên nói rõ điều này khi báo xong.

Báo người dùng: gói có thêm gì, còn thiếu nhóm nào, đã thử gì và chưa thử gì, link release và link PR.
