# Chọn lối chơi

## Binh khí

Sát thương gốc, linh lực và hồi chiêu giống nhau ở mọi binh khí để không đổi nhịp săn của người mới. Khác biệt đến từ hệ số sức mạnh, tầm đánh, phần trăm hồi máu (bảng số trong `src/server/weapon-rules.ts`) và hiệu ứng của từng bộ chiêu khi đánh quái. Trong Huyết Sa, mọi binh khí chung một tầm.

| Binh khí | Điểm mạnh | Đánh đổi |
|---|---|---|
| Kiếm | Đánh đều, dễ dùng. E giúp rút ngắn hồi chiêu khi đánh | Phải đánh liên tục để tận dụng |
| Đao | R mạnh nhất và hút máu | Tầm ngắn, phải áp sát. Đánh dư máu quái không hồi thêm |
| Thương | Tầm dài, R mạnh. W làm chậm, E che cả đội | Chống chịu cá nhân kém Quyền |
| Trượng | W để lại sương độc, E hồi nhiều máu nhất, R hồi máu cả đội | Mất đòn đánh R, W phải chờ mới đủ sát thương |
| Quyền | Hồi máu khá, Q làm chậm, W choáng, E giảm sát thương | Tầm ngắn nhất, không che cho đội |
| Cung | Tầm xa nhất, E tăng tốc để giữ cự ly | Đòn nhẹ hơn, hồi máu ít, tốc độ không cộng với thú |
| Quạt | W gây chảy máu, R làm phần chảy máu còn lại nổ gấp đôi, E hồi linh lực | Hồi ít máu nhất, W phải chờ mới đủ sát thương |
| Bút | Q, W mạnh, Q trói, W để lại tử khí, E hồi cho đồng đội | Quái bị trói vẫn đánh được, W phải chờ mới đủ sát thương |

Trên quái, W của Trượng, Quạt và Bút gây 40% ngay và 75% nữa trong 5 giây. Đánh lại sớm thì tính lại từ đầu nên mất các nhịp chưa tới. Hiệu ứng này không có trong Huyết Sa.

## Tu luyện

Đổi một điểm công lấy 10 HP hoặc 5 MP. Mỗi Ý Cảnh có ngân sách 8 điểm, mỗi Bản Nguyên 6 điểm. Chọn một Ý Cảnh và tối đa ba Bản Nguyên khác nhau. Công cộng chung trần 120 với danh hiệu, linh thú và Cổ Thần. Tăng mức tối đa không tự hồi máu hay linh lực.

| Nhóm | Lựa chọn | Công | HP | MP |
|---|---|---:|---:|---:|
| Ý Cảnh | Sinh Tử | 8 | 0 | 0 |
| | Nhân Quả | 4 | 20 | 10 |
| | Chân Giả | 2 | 0 | 30 |
| | Luân Hồi | 2 | 60 | 0 |
| | Sát Lục | 7 | 10 | 0 |
| | Cấm Chế | 0 | 80 | 0 |
| | Thời Gian | 0 | 0 | 40 |
| | Không Gian | 0 | 40 | 20 |
| Bản Nguyên | Kim | 5 | 10 | 0 |
| | Mộc | 0 | 60 | 0 |
| | Thủy | 0 | 0 | 30 |
| | Hỏa | 5 | 0 | 5 |
| | Thổ | 2 | 40 | 0 |
| | Lôi | 5 | 4 | 3 |
| | Sinh Tử | 0 | 30 | 15 |
| | Nhân Quả | 2 | 0 | 20 |
| | Thái Sơ | 2 | 20 | 10 |

## Pháp bảo và thú cưỡi

| Lựa chọn | Điểm mạnh | Đánh đổi |
|---|---|---|
| Nghịch Mệnh Châu | Tu vi khi vừa giao tranh, chịu hạn mức săn | Hồi 22% HP |
| Phá Hồn Tiên | Hồi 32% HP | Không hồi MP |
| Phong Tiên Ấn | Hồi 12% MP | Hồi 24% HP |
| Tiên Hạc, Cửu Vĩ Hồ, Hỏa Phượng, Thái Cổ Lôi Long | Cùng tăng 50% tốc độ | Giá 200, 350, 600, 1.000 Linh Thạch chỉ phân biệt ngoại hình. Con bay vẫn chịu vật cản |
