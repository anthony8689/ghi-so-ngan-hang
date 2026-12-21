"""Mở app trong trình duyệt ẩn, thả sổ giả, so tổng tiền rồi xuất Excel. Chạy: python thu/chay_thu.py"""
import pathlib, tempfile, openpyxl
from playwright.sync_api import sync_playwright
from tao_so_mau import tao, GD
D = pathlib.Path(__file__).resolve().parent; loi = []
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_context(accept_downloads=True).new_page()
    pg.on('pageerror', lambda e: loi.append(str(e))); pg.goto((D.parent / 'Ghi-so-ngan-hang.html').as_uri()); pg.wait_for_timeout(400)
    pg.set_input_files('#tep', str(tao(D / 'so-phu-gia.xlsx'))); pg.wait_for_function('Object.keys(KY).length === 1', timeout=20000); pg.wait_for_timeout(500)
    k = pg.evaluate('(() => { const y = Object.values(KY)[0]; return { no: y.tongNo, co: y.tongCo, gd: y.gd.length, loi: y.loi, dong: y.dong.map(d => [d.ma, d.st, d.ten, d.tt]) } })()')
    with pg.expect_download() as t: pg.click('#nutXuat')
    ra = pathlib.Path(tempfile.mkdtemp()) / 'ra.xlsx'; t.value.save_as(ra); b.close()
hang = [r for r in openpyxl.load_workbook(ra)['ThuChi'].iter_rows(min_row=5, values_only=True) if r[6]]
for d in k['dong']: print(d)
assert not loi and not k['loi'], (loi, k['loi'])
assert (k['no'], k['co'], k['gd']) == (sum(g[2] for g in GD), sum(g[3] for g in GD), len(GD))
assert sum(r[6] for r in hang) == k['no'] + k['co'], 'tổng tiền trong Excel không khớp sổ'
print('ĐẠT:', k['gd'], 'giao dịch,', len(hang), 'dòng Excel, tổng khớp')
