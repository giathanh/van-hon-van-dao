# Dọn ổ cứng trên macOS

Dành cho người trong team bị đầy ổ cứng khi làm việc với dự án. Đang dùng Docker thì chỉ cần phần 1. Còn dùng Apple `container` thì làm thêm phần 2, vì dự án đã chuyển hẳn sang Docker Desktop.

## 1. Dọn rác của dự án

Commit việc đang làm dở, mở Docker Desktop nếu có, rồi lấy code mới:

```bash
git switch main
git pull
```

Xem có bao nhiêu rác. Lệnh này chưa xóa gì:

```bash
pnpm run cleanup
```

Đọc danh sách, thấy ổn thì xóa:

```bash
pnpm run cleanup --yes
```

- Worktree còn việc dở, chưa merge hoặc đang được dùng thì được giữ, kèm lý do. Nhánh git và database không bị đụng tới.
- Lệnh chỉ tính những thứ đã để yên hơn 24 giờ. Nếu báo ít rác, đóng các phiên agent rồi thử `pnpm run cleanup --hours 2`.
- Nên chạy lại mỗi tuần một lần. Các tùy chọn khác ở mục [Dọn ổ cứng](../README.md#dọn-ổ-cứng) trong README.

## 2. Chuyển từ Apple `container` sang Docker Desktop

### Sao lưu nhân vật

Bỏ qua nếu không cần giữ nhân vật cũ.

```bash
container stop cuutieu-server
container exec cuutieu-pg pg_dump -U cuutieu -Fc cuutieu > ~/cuutieu.dump
ls -lh ~/cuutieu.dump
```

**Có lỗi, hoặc file nặng 0B, thì dừng lại và đừng làm bước tiếp theo.** File này có dữ liệu tài khoản: không gửi cho ai, không commit.

### Gỡ Apple `container`

Bước này xóa hẳn mọi container, image và database trong đó, kể cả của dự án khác. Xem trước bằng `container ls -a` và `container volume ls`.

```bash
container system stop
brew uninstall container
rm -rf "$HOME/Library/Application Support/com.apple.container"
```

### Cài Docker Desktop

Làm theo mục [Trên macOS bằng Docker Desktop](../README.md#trên-macos-bằng-docker-desktop) trong README. Đặt **Disk usage limit** khoảng 40 GB **trước** khi chạy game, vì giảm số này về sau sẽ xóa hết dữ liệu.

### Khôi phục nhân vật và chạy game

Chạy trong thư mục dự án. Lệnh khôi phục thay toàn bộ dữ liệu trong database mới, nên chỉ làm một lần, trước khi chơi trên Docker. Không có file sao lưu thì chỉ chạy lệnh cuối.

```bash
docker compose up -d --wait postgres
docker compose exec -T postgres pg_restore -U cuutieu -d cuutieu --clean --if-exists < ~/cuutieu.dump
docker compose up -d --build --wait
```

Mở <http://localhost:2567> và kiểm tra đủ nhân vật rồi mới xóa `~/cuutieu.dump`.

> Sao lưu và khôi phục đã thử trên PostgreSQL 17 trong Apple `container` (31/12/2026), chưa thử trên Docker Desktop.
