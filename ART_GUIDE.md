# ART_GUIDE: đồ họa khu Nông Trại

> **Trạng thái: đã duyệt ngày 30/12/2026, đủ bộ và đang dùng trong game.** Mọi hình do `pixel-art/nong-trai/build.py` vẽ ra.
>
> **Phạm vi:** mọi hình của bản đồ `nongtrai`. Đây là nguồn duy nhất cho khu này. Các bản đồ khác vẫn theo `design/chuan-phong-cach.md`; chỗ hai tài liệu khác nhau thì trong nông trại theo file này.

Phong cách: pixel art nông trại ấm áp, hình khối tròn, viền tối rõ, nắng từ góc trên bên trái, kiến trúc và trang phục phương Đông.

## 1. Lưới pixel

| Mục | Quy định |
|---|---|
| Lưới | Một điểm ảnh gốc = 2×2 đơn vị bản đồ. Vẽ ở 1x, xuất 2x bằng nearest-neighbor, đặt vào game ở `scale 1` |
| Cấm | Scale lẻ, xoay, `setDisplaySize` không phải bội số nguyên, trộn hình 1x, 2x, 3x trong một cảnh |
| Alpha | Chỉ 0 hoặc 255. Không khử răng cưa, không mờ, không gradient |
| Vị trí | Tọa độ chẵn, để mọi hình cùng nằm trên một lưới |
| Định dạng | PNG hoặc WebP không mất dữ liệu. Không dùng WebP nén mất dữ liệu cho pixel art |
| Số màu | Tối đa 24 mỗi hình, chỉ lấy từ bảng màu mục 2 |

Bóng dưới chân vật nuôi là hình đặc `bong-*`, mép cứng, game hiện ở một độ mờ duy nhất. Bóng đổ theo giờ của nhà, cây và đạo cụ do game tạo như ở mọi bản đồ.

## 2. Bảng màu

Mỗi chất liệu là một dải từ bóng (ngả lạnh) tới sáng (ngả ấm). Tên biến ở `pixel-art/nong-trai/palette.py`; thêm màu thì thêm vào đó và vào bảng này.

| Dải | Màu, từ tối tới sáng | Dùng cho |
|---|---|---|
| Viền | `#1e1016` | Viền ngoài của mọi vật |
| Điểm sáng | `#fffdf0` | Ánh mắt, mặt nước, hoa trắng |
| GRASS | `#3f6b34` `#558540` `#6b9a48` `#8bb257` | Nền cỏ; cố ý xỉn hơn LEAF để cây nổi lên |
| LEAF | `#193826` `#29602e` `#499433` `#7ec444` `#c5eb73` | Cây trồng, tán cây |
| SOIL | `#3c2118` `#57321f` `#7a4a2b` `#a36d3e` `#cf9961` | Luống ruộng, đường đất, nón lá |
| WOOD | `#422419` `#6e4026` `#a36a3b` `#d19b5e` | Hàng rào, cột, cửa, khung giao diện |
| STONE | `#3d4450` `#5f6a75` `#8b959a` `#b9bfb8` | Giếng, móng nhà, bậc thềm |
| SLATE | `#22343f` `#36525c` `#527781` `#83a6a6` | Mái ngói |
| CREAM | `#6b6169` `#a39991` `#d6ccb8` `#eee5d1` | Tường vôi, vải, lông trắng, nền giao diện |
| GOLD | `#734218` `#b87a20` `#eab633` `#ffe878` | Lúa, rơm, gà, đèn trong nhà |
| CAR | `#7d2c18` `#c75220` `#f2882a` `#ffc25e` | Cà rốt, quả hồng, mỏ gà |
| PIG | `#783244` `#be5b6e` `#eb93a4` `#fccad2` | Heo, mõm bò, hoa hồng |
| MEAT | `#661b2a` `#b83a44` `#e66b6e` | Thịt |
| SPOT | `#3b231b` `#6e4128` `#ba965f` | Đốm bò, móng, sừng, tóc |
| SKIN | `#8a4b32` `#c98257` `#eab98a` | Da người |
| TEAL | `#1f4a63` `#3d82a3` `#90cbe0` | Nước, nút bấm |
| RED | `#6e1f24` `#bd3c30` | Dây buộc, mào gà |

## 3. Viền, ánh sáng, góc nhìn

- **Viền:** 1 điểm ảnh gốc, màu `#1e1016`, bao kín bên ngoài, không chèn góc. Bên trong tách chất liệu bằng màu tối của dải, không dùng màu viền. Gạch nền và luống ruộng không có viền ngoài.
- **Ánh sáng:** từ trên bên trái. Mặt trên và trái dùng tông sáng, mặt phải và dưới dùng tông tối. Dưới mái hiên có một hàng tối. Ánh sáng theo giờ do game phủ lên, không vẽ sẵn vào hình.
- **Góc nhìn:** 3/4 từ trên xuống, mặt trước quay thẳng về người xem. Nhà thấy mái và mặt trước, không xoay chéo kiểu isometric. Vật tròn (giếng, chậu) có miệng là elip bẹt. Vật nuôi nhìn nghiêng, mặc định quay phải, quay trái thì lật ngang.
- **Chi tiết:** theo cụm có chủ ý (viên đá, hàng ngói, cụm lá), không rải nhiễu.

## 4. Kích thước (điểm ảnh gốc) và neo

Neo ở giữa cạnh dưới. Mọi khung của một chuyển động dùng chung canvas và neo.

| Nhóm | Canvas | Ghi chú |
|---|---|---|
| Gạch nền | 16×16 | Ghép kín khi lặp 3×3 |
| Luống ruộng | 64×48 | Hai hàng, ba cây mỗi hàng |
| Cây trồng | 18×20 mỗi cây, ngô 18×24; cả luống 58×44, ngô 58×48 | Ba giai đoạn bên dưới |
| Gà, heo, dê, bò | 32×28, 42×28, 46×36, 62×44 | Giữ cỡ đã có. Gà to hơn thật để dễ thấy và dễ bấm |
| Người | 32×44, thân cao khoảng 39 | Khoảng 4,5 đầu; không chibi |
| Nhà, kho rơm | 104×92, 116×98 | Cửa cao hơn thân người không kể nón |
| Cây to | rộng 38–96, cao 64–86 | Chừa hai cột mỗi bên cho viền và gió |
| Đạo cụ | tới 68×70 | Lớn nhất là guồng nước |
| Icon | 16×16 | 2x trên bản đồ; 2x hoặc 3x trong bảng (`img.nong` trong `hud.css`) |
| Bong bóng, dấu trên luống | 24×28, 10×10 | Viền vàng: có sản phẩm. Viền xanh: đang đói |

## 5. Quy định từng nhóm

- **Địa hình:** cỏ trơn là chính, cụm cỏ khoảng một nửa, hoa khoảng 1/17. Đường đất có bốn cạnh, bốn góc ngoài, bốn góc trong; đường rộng ít nhất hai ô. `ground.py` ghép sẵn thành một ảnh nền 800×550 cho cả bản đồ; mỗi chuồng một loại nền riêng.
- **Cây trồng:** ba giai đoạn khớp luật game `mam`, `lon`, `chin`. Mầm cao khoảng 6, lớn khoảng 11, chín khoảng 16. Chỉ giai đoạn chín mới có màu riêng của nông sản, để nhìn là biết thu hoạch được. Chân cây không dời giữa các giai đoạn.
- **Vật nuôi:** đứng 2 khung (520 ms), đi 4 khung (130 ms), ăn 2 khung (260 ms), xếp ngang thành một dải `<tên>-khung.png`. Con vật chỉ ăn khi đã được cho ăn. Máy bật giảm chuyển động thì mọi thứ đứng yên.
- **Nhân vật:** tóc, nón, áo phải khớp chân dung hội thoại trong `src/client/chan-dung/`.
- **Nhà và đạo cụ:** cùng bốn dải WOOD, STONE, SLATE, CREAM; màu nhấn là RED hoặc đèn GOLD.
- **Cây to:** tán chia thành cụm, mỗi cụm sáng tối riêng, ranh giới giữa hai tông có răng lá. Đung đưa bằng khung thứ hai (`-gio`) dời cả hàng 1 điểm, không xoay hình.
- **Giao diện:** nông trại chỉ có hình riêng cho icon, bong bóng và dấu trên luống. Khung bảng và nút bấm là của chung mọi bản đồ nên giữ nguyên. Không vẽ chữ vào hình; chữ do game viết bằng Alegreya Sans.

## 6. Kết quả rà soát và cách xử lý

"Cỡ pixel" là số điểm trên bản đồ cho mỗi điểm ảnh của hình, đo trước khi sửa. Hiện mọi hình của nông trại đều là 2.

| Nhóm | Cỡ pixel cũ | Vấn đề cũ | Đã làm |
|---|---|---|---|
| Cây trồng, vật nuôi, cọc, luống | 2 | Cây trồng viền thiếu; vật nuôi trượt một khung hình | Viền đủ; mỗi con 8 khung |
| 10 icon nông sản | 3, co lẻ | Méo ở cỡ nhỏ | Vẽ lại 16×16 |
| Nhà, chuồng, đạo cụ, cây to, đèn | 0,33–0,95 | Tranh thu nhỏ, mỗi hình một tỉ lệ, góc nhìn lệch | Vẽ lại cả bộ, nhìn thẳng |
| Lão Nông | 0,34 | Tranh thu nhỏ | Vẽ lại theo chân dung, 2 khung |
| Nền | 0,5 | Lặp hoa văn, có gradient | Ghép từ gạch 16×16, WebP không mất dữ liệu |
| Rào bên | 2 | Ray bị xoay 90° | Có hình riêng `thanh-doc` |

Hai điều chủ ý giữ nguyên vì ảnh hưởng mọi bản đồ:

1. **Tỉ lệ màn hình.** Game vẽ ở chiều cao 800 rồi kéo vừa cửa sổ, nên trên màn 1080 mỗi điểm bị nhân 1,35 và làm mịn. Muốn nét tuyệt đối phải đổi cách co giãn, việc này ảnh hưởng mọi bản đồ.
2. **Người chơi** dùng chung cho mọi bản đồ và gắn với hệ thời trang, nên không đổi trong đợt này. Người chơi sẽ còn khác nét với nông trại.

## 7. Quy trình

1. Sửa hoặc thêm hình trong module đúng nhóm ở `pixel-art/nong-trai/`: `plants.py`, `animals.py`, `things.py`, `items.py`, `ground.py`.
2. Chạy `python3 pixel-art/nong-trai/build.py`. Lệnh báo lỗi nếu có màu ngoài bảng, mép mờ, quá 24 màu, hình bị cắt ở mép, bản 2x lệch lưới, hoặc chân vật nuôi nhảy giữa các khung.
3. Xem `preview.png`, `silhouettes.png` và `ingame-mock.png`.
4. Đổi `farm.json` hoặc cỡ hình trong `scenery` thì chạy lại `node design/vat-can.ts`. Dời ruộng, chuồng hay đường thì sửa cả `ground.py`.
5. Hướng hình mới hẳn thì vẽ một mẫu và chờ duyệt trước khi vẽ cả bộ.

| Nơi | Nội dung |
|---|---|
| `pixel-art/nong-trai/masters/` | PNG trong suốt ở cỡ gốc |
| `pixel-art/nong-trai/sheets/` | Sprite sheet từng nhóm, kèm JSON (ô, neo, thời lượng) |
| `src/client/farm/`, `src/client/nen/nongtrai.webp` | Bản 2x và nền mà game nạp |
