# Ghi sổ ngân hàng (bản thử 1.7)

App một tệp HTML, chạy ngay trong Chrome, không cần cài và không gửi số liệu đi đâu. Thả sổ phụ VietinBank (PDF hoặc Excel) vào, app điền sẵn tệp Excel theo mẫu nhập thu chi hàng loạt của phần mềm HKD Siêu Nhân KT. Dòng nào chưa chắc thì tô vàng để kế toán xem lại.

## Dùng thử
Mở `Ghi-so-ngan-hang.html` bằng Chrome, thả `thu/so-phu-gia.xlsx` vào. Sổ này là số liệu bịa.

## Sửa mã
| Tệp | Việc |
|---|---|
| `nguon/loi.js` | Đọc sổ phụ, đoán nghiệp vụ, đọc và ghi Excel |
| `nguon/nguoi.js` | Sổ người quen của từng hộ |
| `nguon/giao-dien.js`, `khung.html`, `app.css`, `an-binh.css` | Màn hình |
| `nguon/khung-mau.xlsx` | Mẫu nhập trống |

Sửa trong `nguon/`, đừng sửa thẳng `Ghi-so-ngan-hang.html`. Sửa xong thì đóng gói và chạy thử:

```
pip install playwright openpyxl
playwright install chromium
python -X utf8 nguon/dong_goi.py
python -X utf8 thu/chay_thu.py
```

## Luật phải giữ
- Tổng tiền vào, tiền ra trong Excel phải khớp sổ ngân hàng từng đồng.
- Không chắc thì tô vàng và ghi lý do, không tự đoán.
- App không được gọi ra mạng.
- Không đưa sổ phụ, tên khách, số tài khoản thật lên kho này. Kho công khai, ai cũng xem được.

## Việc còn lại
- Chưa nhập thử vào phần mềm Siêu Nhân thật.
- Mới đọc được sổ phụ VietinBank, chưa có ngân hàng khác.
- Chưa chạy trên máy của người dùng thật.

## Cách gửi phần sửa
Bấm **Fork**, sửa trên bản của bạn rồi gửi **Pull request**. Chủ kho xem và chạy thử trước khi nhận.

## Bản quyền
Mã của An Bình AI, giữ mọi quyền. Thư viện trong `nguon/thu-vien/` theo giấy phép riêng đi kèm (pdf.js, fflate).
