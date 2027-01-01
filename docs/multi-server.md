# Quyết định triển khai nhiều máy chủ (#354)

Chọn phương án A, tài khoản và thế giới độc lập. Giữ dữ liệu hiện tại ở S1. S2 khởi tạo trống. Người chơi phải đăng ký lại trên S2, không chuyển nhân vật, giao dịch, chat hay vào bang xuyên cụm. Hiển thị giới hạn này trước khi chọn. Mục tiêu là tăng tổng sức chứa. Một cụm vẫn có thể gián đoạn khi bảo trì.

## Vì sao chọn cách này

- WorldRoom giới hạn số khách mỗi phòng (lúc quyết định là 200, nay là `WORLD_CAPACITY` trong `src/server/map-channels.ts`). Đăng ký world ở index.ts chưa đảm bảo chỉ có một phòng. Phòng thứ hai có thể tạo thêm boss và chia cắt người chơi dù cùng DB.
- Khóa nhân vật và flush/reload ở character.ts chỉ điều phối trong tiến trình. Chạy hai bản sao chung DB có thể ghi sai khi API và WebSocket ở hai nơi. Sticky session cũng không xử lý giao dịch giữa hai người ở hai node.
- Dùng chung users cần giải quyết thu hồi phiên, cấm và xóa tài khoản toàn hệ thống. Tách DB giữ các thao tác đó trong phạm vi một cụm, kể cả khi hai cụm có user ID trùng nhau.

## Thứ tự triển khai

1. #500 tách hạ tầng. Mỗi hostname phục vụ static, REST và WS cùng origin, bỏ cấu hình VITE_COLYSEUS_URL trỏ cố định. Tách cả khóa ký, token metrics, role DB, APP_URL và lịch backup. Khóa độc quyền theo DB trước recoverReservedPills và các sweep, dừng ghi khi mất khóa. Khi thay phiên bản, ngừng nhận kết nối, lưu và dừng tiến trình cũ trước khi khởi động bản mới.
2. #501 giữ một phòng world mỗi cụm. Tính chỗ đã đặt và phiên chờ reconnect khi nhận khách, từ chối khi đầy. Trạng thái công khai chỉ gồm khả dụng, đầy hoặc bảo trì. Khi tranh chỗ cuối, kết quả từ server là quyết định cuối cùng.
3. #502 đặt danh sách origin tin cậy trước đăng nhập. Chuyển trang toàn phần, không mang token hoặc email qua URL. Khi không lấy được trạng thái thì báo chưa rõ. Nếu S2 lỗi, tắt lựa chọn S2 và giữ DB để khôi phục, không chuyển yêu cầu ghi sang S1.
4. #503 kiểm tra hai cụm. Tạo cùng tên ở hai DB, thử dùng chéo token, đổi mật khẩu, chat, mua bán và hạ boss ở S1, xác nhận S2 độc lập. Tranh suất cuối cùng và thử reconnect. Dừng rồi khôi phục S2 trong lúc S1 tiếp tục giao dịch. Theo dõi số phòng, phiên, độ trễ và lỗi theo cụm.

## Khi nào xem lại

Nếu cần hơn `WORLD_CAPACITY` người trong cùng thế giới hoặc chuyển node không mất phiên, đánh giá B chia theo bản đồ để giữ một chủ sở hữu cho mỗi boss. Cần bàn giao nhân vật nguyên tử, khóa có số thế hệ để loại bỏ ghi từ chủ cũ, định tuyến flush/reload, phát chat liên node và điều phối sweep. Trước khi chuyển phải thử hai tiến trình chung PostgreSQL và Redis, kể cả mất node giữa lúc giao dịch.

## Chọn máy chủ trước khi đăng nhập

Khai báo cùng danh sách trên cả hai máy chủ, ví dụ `CLUSTER_ORIGINS=s1=https://s1.example.com,s2=https://s2.example.com`. Mỗi cụm cần có `CLUSTER_ID` riêng và `APP_URL` khớp đúng địa chỉ của mình. Chỉ dùng HTTPS ở production. Trong môi trường phát triển có thể dùng HTTP cho localhost hoặc 127.0.0.1. Bỏ trống danh sách để ẩn bộ chọn.

Ứng dụng Node phục vụ HTML và `GET /api/cluster/list`. Nó hỏi `/api/cluster/status` từng địa chỉ đã cấu hình, chịu lỗi từng cụm, không theo redirect và dùng chung kết quả 10 giây. Máy chủ cần truy cập được các địa chỉ công khai này. Trình duyệt cập nhật mỗi 15 giây khi trang đăng nhập đang mở. Cụm đầy, bảo trì hoặc chưa rõ tình trạng không có liên kết chuyển sang. Khi vào game, phòng quyết định còn chỗ hay không. Nếu một cụm ngừng phục vụ cả trang đăng nhập, người chơi cần truy cập thẳng địa chỉ cụm còn hoạt động.
