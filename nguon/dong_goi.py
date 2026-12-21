"""Ghép thành một tệp .html chạy không cần mạng. Chạy: python -X utf8 dong_goi.py"""
import base64, pathlib, re
D = pathlib.Path(__file__).parent
doc = lambda p: pathlib.Path(p).read_text(encoding='utf-8')
CSS = doc(D / 'an-binh.css') + doc(D / 'app.css')
js = lambda s: re.sub(r'//# sourceMappingURL=.*', '', s).replace('</script', '<\\/script').replace('<!--', '<\\!--')
h = doc(D / 'khung.html')
phan = [('/*CSS*/', CSS), ('/*THU-VIEN*/', '\n;\n'.join(js(doc(D / 'thu-vien' / f)) for f in ('pdf.min.js', 'pdf.worker.min.js', 'fflate.js'))),
        ('/*LOI*/', js(doc(D / 'loi.js'))), ('/*GIAO-DIEN*/', js(doc(D / 'giao-dien.js') + '\n' + doc(D / 'nguoi.js')))]
phan[3] = (phan[3][0], phan[3][1].replace('/*KHUNG*/', base64.b64encode((D / 'khung-mau.xlsx').read_bytes()).decode()))
for dau, noi in phan:
    assert h.count(dau) == 1, dau
for dau, noi in phan:
    h = h.replace(dau, noi, 1)
ra = D.parent / 'Ghi-so-ngan-hang.html'
ra.write_text(h, encoding='utf-8')
print(ra, round(len(h.encode()) / 1e6, 2), 'MB')
