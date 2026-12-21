"""Tạo sổ phụ GIẢ (tên, số tài khoản, số tiền đều bịa) để chạy thử app."""
import pathlib, openpyxl
GD = [('01/10/2026', 'NGUYEN VAN MAU chuyen tien hang', 0, 12_500_000, 'NGUYEN VAN MAU'),
      ('02/10/2026', 'Thu phi SMS', 55_000, 0, 'THU PHI DICH VU'),
      ('05/10/2026', 'Thanh toan tien hang', 8_000_000, 0, 'CONG TY TNHH THU NGHIEM A'),
      ('10/10/2026', 'chuyen tien luong tai xe thang 9', 9_000_000, 0, 'TRAN VAN THU'),
      ('15/10/2026', 'cho muon', 0, 3_000_000, 'LE THI VI DU'),
      ('20/10/2026', 'Nop tien mat', 0, 20_000_000, 'HO KINH DOANH VI DU')]
def tao(noi):
    wb = openpyxl.Workbook(); ws = wb.active; du = dau = 50_000_000
    for d in ['Dear Customer: HO KINH DOANH VI DU', 'Account No: 100000000001', 'Từ ngày 01/10/2026 Đến ngày: 31/10/2026']: ws.append([d])
    ws.append(['STT', 'Ngày (Date)', 'Mô tả (Comment)', 'Nợ (Debit)', 'Có (Credit)', 'Số dư (Balance)', 'Tên đối ứng (Offset)', 'Số giao dịch (Reference)'])
    ws.append(['Beginning Balance', None, None, None, None, dau])
    for i, (n, nd, no, co, ten) in enumerate(GD, 1):
        du += co - no; ws.append([i, n, nd, no, co, du, ten, f'GIA{i:05d}'])
    ws.append(['Total for report', None, None, sum(g[2] for g in GD), sum(g[3] for g in GD)])
    ws.append(['Ending Balance', None, None, None, None, du]); wb.save(noi); return noi
if __name__ == '__main__': print(tao(pathlib.Path(__file__).parent / 'so-phu-gia.xlsx'))
