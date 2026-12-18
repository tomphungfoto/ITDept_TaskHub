# IT Dept - Task Hub

Ứng dụng web giao việc và theo dõi tiến độ cho một tổ/nhóm nhỏ. Chạy trên **Google Apps Script**, lưu dữ liệu trong **Google Sheets**. Dùng được trên điện thoại (iOS/Android) và máy tính qua trình duyệt, không cần cài đặt, không cần máy chủ.

## Tính năng

- **Đăng nhập bằng tên đăng nhập (username) + mã PIN.** Không cần tài khoản Google hay tài khoản nào khác. Mỗi người tự đổi username và PIN trong mục **Tài khoản**. Phiên đăng nhập giữ 90 ngày.
- **Ảnh đại diện:** mỗi người tự tải ảnh lên trong mục **Tài khoản**. Quản trị đổi được ảnh cho bất kỳ ai. Ảnh tự cắt vuông, thu nhỏ còn 200×200 px và hiện ở thanh trên cùng, thẻ Tổng quan, thẻ công việc, ý kiến và chat. Người chưa có ảnh hiện chữ cái đầu của tên.
- **Giao việc:** tên việc, nội dung, **người chủ trì**, **người phối hợp** (nhiều người), hạn hoàn thành, mức ưu tiên.
- **Cập nhật tiến độ:** trạng thái (Mới giao / Đang làm / Chờ duyệt / Hoàn thành), % tiến độ, báo cáo vào **nhật ký**.
- **Ghi chú công việc** riêng cho từng việc, ai có liên quan cũng sửa được, ghi lại người sửa cuối.
- **Ý kiến trao đổi** trên từng việc. Có ý kiến mới thì app hiện pop-up và chuông 🔔 đếm số chưa đọc, đồng thời gửi email cho quản trị (tắt bằng `EMAIL_ADMIN_ON_COMMENT = false` trong `Code.gs`).
- **Cảnh báo hạn:** quá hạn, hạn hôm nay, còn ≤ 2 ngày.
- **Tổng quan** theo từng người. **Biểu đồ vòng tròn** của cả tổ và từng người, mọi thành viên đều xem được.
- **Đã hoàn thành:** danh sách việc đã xong của cả tổ, gom theo tháng, ghi rõ người chủ trì, người phối hợp và đúng hạn hay trễ hạn. Mọi người đều xem được.
- **Chat cả tổ** (nút 💬 góc dưới bên phải): nhắn tin, **gửi file** tối đa 10 MB (lưu trong thư mục Google Drive của người triển khai), xem trước ảnh, có pop-up và số đếm tin chưa đọc.
- **Copy tin nhắc** / **báo cáo tổng hợp** để dán vào Zalo.
- **Email nhắc việc tự động** 7:45 sáng thứ 2–6: mỗi người nhận danh sách việc quá hạn hoặc sắp đến hạn của mình, quản trị nhận thêm bản tổng hợp.
- **Phân quyền:**
  - **Quản trị:** thấy toàn bộ việc và số liệu của mọi người, được xóa việc.
  - **Thành viên:** xem được việc và biểu đồ của cả tổ. Các ô số liệu trên cùng và thẻ Tổng quan chỉ tính việc của mình. Chỉ cập nhật được việc mình chủ trì, phối hợp hoặc đã giao. Chỉ người giao việc hoặc quản trị mới sửa được nội dung việc. Quyền được kiểm tra ở phía máy chủ.

## Cấu trúc

```
src/
  Code.gs           Máy chủ: đọc/ghi Sheet, đăng nhập PIN, phân quyền, email nhắc việc
  Index.html        Giao diện web (HTML/CSS/JS thuần, không thư viện)
  appsscript.json   Cấu hình dự án (múi giờ, quyền truy cập web app)
.clasp.json.example Mẫu cấu hình clasp
```

Dữ liệu nằm trong bảng tính chứa script:

| Sheet | Nội dung |
|---|---|
| `Tasks` | Mỗi dòng một việc: `id, title, desc, who, co, due, prio, status, pct, by, created, done, updated, note, noteBy, noteAt, log, cmts` (`co`, `log`, `cmts` lưu dạng JSON) |
| `Team` | `Tên` (tên hiển thị), `Mã PIN`, `Email`, `Quản trị (TRUE/FALSE)`, `Tên đăng nhập` (tự tạo từ tên nếu để trống, vd. "Ngọc Anh" → `ngocanh`) |
| `Avatars` | Ảnh đại diện: `name, ver, data` (`data` là ảnh JPEG nhỏ dạng data URL). Tự tạo khi cần, xóa dòng để xóa ảnh |
| `Chat` | Tin nhắn chat: `id, at, who, txt, fname, furl, fid, mime, size` |

## Cài đặt (thủ công, khoảng 10 phút)

1. Tạo một Google Sheet mới, chọn **Tiện ích mở rộng → Apps Script**.
2. Dán nội dung `src/Code.gs` vào file `Code.gs`. Tạo file HTML tên `Index`, dán nội dung `src/Index.html`. Bấm **Lưu**.
3. *(Tùy chọn)* Bấm **⚙ Cài đặt dự án**, bật "Hiển thị tệp kê khai appsscript.json", rồi dán nội dung `src/appsscript.json`.
4. Chọn hàm **`setup`**, bấm **Chạy** và cấp quyền. Thao tác này tạo sheet `Tasks`, `Team` với mã PIN ngẫu nhiên.
5. Mở sheet **Team**: sửa tên thành viên, điền email, đặt cột Quản trị.
6. **Triển khai → Tùy chọn triển khai mới → Ứng dụng web**:
   - Thực thi dưới dạng: **Tôi**
   - Người có quyền truy cập: **Bất kỳ ai**
7. Chọn hàm **`installTrigger`** rồi bấm **Chạy** để bật email nhắc việc tự động.
8. Gửi link web app và mã PIN cho từng thành viên.

**Cập nhật code:** dán code mới, Lưu, rồi vào **Triển khai → Quản lý bản triển khai → ✏️ → Phiên bản mới → Triển khai**. Link web app giữ nguyên.

## Cài đặt bằng clasp (đồng bộ từ repo)

```bash
npm install -g @google/clasp
clasp login

# Dự án đã có (gắn với Google Sheet): lấy Script ID tại Apps Script → ⚙ Cài đặt dự án
cp .clasp.json.example .clasp.json   # rồi điền scriptId
clasp push                           # đẩy src/ lên Apps Script
clasp deploy -i <DEPLOYMENT_ID>      # cập nhật bản triển khai hiện có, giữ nguyên link
```

> `.clasp.json` đã nằm trong `.gitignore`. Không commit Script ID của dự án thật lên repo công khai.

## Các hàm chạy tay trong Apps Script

| Hàm | Tác dụng |
|---|---|
| `setup()` | Tạo sheet `Tasks`, `Team` (chạy 1 lần) |
| `installTrigger()` | Bật email nhắc việc ~7:45 sáng hằng ngày, tự bỏ qua thứ 7 và CN |
| `testReminders()` | Gửi thử email nhắc ngay (chỉ gửi vào ngày làm việc) |

## Lưu ý bảo mật

- Mã PIN lưu dạng văn bản trong sheet `Team`. Chỉ chia sẻ bảng tính cho người quản trị.
- File gửi qua chat được chia sẻ chế độ **"Bất kỳ ai có đường liên kết"** để thành viên không cần tài khoản Google vẫn mở được. Không gửi tài liệu mật qua chat.
- Đây là công cụ quản lý công việc nội bộ đơn giản, **không dùng cho thông tin mật**.
- Gmail cá nhân gửi được khoảng 100 email/ngày qua MailApp, Google Workspace được nhiều hơn.
