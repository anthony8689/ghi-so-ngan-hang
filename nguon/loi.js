/* ===== LÕI: đọc sổ phụ, tự điền, sổ nhớ, đọc/ghi mẫu Siêu Nhân. Không đụng giao diện. ===== */
const boDau = s => String(s ?? '').replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const chuSo = s => boDau(s).replace(/[^A-Z0-9]/g, '');
const gon = s => String(s ?? '').normalize('NFC').replace(/[\s\u00a0]+/g, ' ').trim();
const soNguyen = s => { if (typeof s === 'number') return Math.round(s); const t = String(s ?? '').replace(/[^\d-]/g, ''); return t && t !== '-' ? Number(t) : 0; };
/** "TÊN – A/C: số" → "TÊN" */
const tenNH = s => gon(String(s ?? '').split(/[–-]\s*A\/C\b/i)[0]).replace(/[\s–-]+$/, '');

/** Tên người thật: bỏ tiền tố tài khoản, ngân hàng chỉ ghi tên ngân hàng thì lấy tên trong nội dung */
function tenThat(g) {
  const t = tenNH(g.ten).replace(/^VND-TGTT-/i, '').replace(/^[A-Z0-9]{4,10}-(?=(CONG TY|CTY|CHI NHANH|BHXH)\b)/i, '');
  if (!/^((NGAN HANG|NH) .*|[A-Z]{2,12}BANK|BIDV|AGRIBANK)$/.test(boDau(t))) return t;
  const m = boDau(g.nd).match(/\bIBFT ([A-Z ]{5,40}?) (CHUYEN|CK|TT|THANH TOAN)\b/); return m ? m[1] : t;
}
const soTK = g => (String(g.ten ?? '').split(/A\/C\b/i)[1] || '').replace(/[^0-9-]/g, '').replace(/^-+/, '');

/* ---------- Đọc sổ phụ PDF (VietinBank eFAST) ---------- */
/* Hai bố cục VietinBank: bản tải từ eFAST và bản quầy/iPay. c = vị trí cột: stt, ngày, nội dung, nợ, có, dư, tên đối ứng, số giao dịch */
const KHUON = [
  { mep: [14.4, 39.1, 102.1, 240, 304.4, 368.9, 433.3, 524, 623, 706.9], c: [0, 1, 2, 3, 4, 5, 6, 7] },
  { mep: [36, 71.4, 113.7, 187.7, 229.9, 272.1, 324.9, 372.4, 430.5, 504.4], c: [0, 1, 2, 3, 4, 5, 7, 9] }
];
const ngayNganHang = s => { let m = s.match(/^(\d{4})-(\d\d)-(\d\d)/); if (m) return m[0]; m = s.match(/^(\d\d)[-/](\d\d)[-/](\d{4})/); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
async function docPDF(buf, tienDo) {
  const task = pdfjsLib.getDocument({ data: new Uint8Array(buf), isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0 });
  let pdf;
  try { pdf = await task.promise; }
  catch (e) { throw new Error(e && e.name === 'PasswordException' ? 'Tệp PDF có mật khẩu. Mở bằng mật khẩu, in lại thành PDF không khóa rồi thả vào.' : 'Không mở được tệp PDF này. Tải lại sổ phụ từ ngân hàng rồi thử lại.'); }
  const gd = []; let dau = null, cuoi = null, tong = null, cur = null, dauTrang = '', coTieuDe = false, K = KHUON[0];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p), H = page.getViewport({ scale: 1 }).height;
    const tc = await page.getTextContent({ disableCombineTextItems: true });
    const chu = [];
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const x0 = it.transform[4], y = H - it.transform[5], w = it.width / it.str.length;
      for (const m of it.str.matchAll(/\S+/g)) chu.push({ t: m[0], x0: x0 + m.index * w, x1: x0 + (m.index + m[0].length) * w, y });
    }
    chu.sort((a, b) => a.y - b.y || a.x0 - b.x0);
    const dong = [];
    for (const c of chu) { const l = dong[dong.length - 1]; if (l && c.y - l.y <= 3) l.c.push(c); else dong.push({ y: c.y, c: [c] }); }
    dong.forEach(l => { l.c.sort((a, b) => a.x0 - b.x0); l.t = l.c.map(c => c.t).join(' ').normalize('NFC'); });
    let batDau = 0;
    const iTD = dong.findIndex(l => /\bDebit\b.*\bCredit\b/i.test(l.t) || /Accounting date/i.test(l.t));
    if (iTD >= 0) { coTieuDe = true; if (/Corresponding/i.test(dong[iTD].t)) K = KHUON[1]; batDau = iTD + 1; if (p === 1) dauTrang = dong.slice(0, iTD).map(l => l.t).join('\n'); }
    if (!coTieuDe) { dauTrang += dong.map(l => l.t).join('\n'); page.cleanup(); continue; }
    for (const l of dong.slice(batDau)) {
      if (/^(Page|Trang) \d+/.test(l.t)) continue;
      if (/Số dư đầu|Beginning Balance/i.test(l.t)) { dau = soNguyen(l.c[l.c.length - 1].t); continue; }
      if (/Số dư cuối kỳ|Ending balance/i.test(l.t)) { cuoi = soNguyen(l.c[l.c.length - 1].t); cur = null; continue; }
      if (/Doanh số|Total of reported/i.test(l.t)) { tong = l.c.map(c => c.t).filter(t => /^[\d,.]+$/.test(t)).slice(-2).map(soNguyen); cur = null; continue; }
      const o = Array(10).fill('');
      for (const c of l.c) { const m = (c.x0 + c.x1) / 2; let i = 0; while (i < 9 && K.mep[i + 1] <= m) i++; o[i] = o[i] ? o[i] + ' ' + c.t : c.t; }
      if (/^\d+$/.test(o[0]) && ngayNganHang(o[1])) { cur = o; gd.push(o); }
      else if (cur && !o[0]) o.forEach((v, i) => { if (v) cur[i] = cur[i] ? cur[i] + ' ' + v : v; });
      else cur = null;
    }
    page.cleanup(); if (tienDo) tienDo(p, pdf.numPages);
    await new Promise(r => setTimeout(r));
  }
  await pdf.destroy();
  if (!gd.length) throw new Error(dauTrang.trim() ? 'Chưa đọc được dạng sổ phụ này. Bản này đọc sổ phụ VietinBank eFAST (bản PDF tải về từ ngân hàng).' : 'Tệp PDF này là ảnh chụp, không có chữ để đọc. Tải bản PDF gốc từ ngân hàng.');
  const v = (o, i) => o[K.c[i]];
  const tk = (dauTrang.match(/Tài khoản số:?\s*(\d{6,})/i) || [])[1] || '';
  const ky = dauTrang.match(/Từ ngày:?\s*(\d\d)-(\d\d)-(\d{4})\s*Đến ngày:?\s*(\d\d)-(\d\d)-(\d{4})/i);
  const ten = gon((dauTrang.match(/Dear (?:Valued )?Customer\s*:\s*(.+)/i) || [])[1]);
  return kiemSo({ tk, ten, tu: ky ? `${ky[3]}-${ky[2]}-${ky[1]}` : ngayNganHang(gd[0][1]), den: ky ? `${ky[6]}-${ky[5]}-${ky[4]}` : ngayNganHang(gd[gd.length - 1][1]), dau, cuoi, tong,
    gd: gd.map(o => ({ stt: +v(o, 0), ngay: ngayNganHang(v(o, 1)), nd: gon(v(o, 2)), no: soNguyen(v(o, 3)), co: soNguyen(v(o, 4)), du: soNguyen(v(o, 5)), ten: gon(v(o, 6)), ref: v(o, 7).replace(/\s/g, '') })) });
}

/** Sổ phụ bản Excel VietinBank */
function docSaoKeExcel(bang) {
  const iT = bang.findIndex(r => r.some(v => /Debit/i.test(v)) && r.some(v => /Credit/i.test(v)));
  if (iT < 0) return null;
  const cot = re => bang[iT].findIndex(v => re.test(String(v ?? '')));
  const C = { stt: cot(/STT/i), ngay: cot(/Date|Ngày/i), nd: cot(/Comment|Mô tả/i), no: cot(/Debit/i), co: cot(/Credit/i), du: cot(/Balance/i), ten: cot(/Offset|đối ứng/i), ref: cot(/Reference|Số giao dịch/i) };
  const dt = bang.slice(0, iT).map(r => r.filter(v => v != null && v !== '').join(' ')).join('\n');
  const so = r => r.filter(v => typeof v === 'number');
  let dau = null, cuoi = null, tong = null; const gd = [];
  for (const r of bang.slice(iT + 1)) {
    const t = r.filter(v => typeof v === 'string').join(' ');
    if (/Beginning Balance/i.test(t)) dau = so(r)[0] ?? null;
    else if (/Ending Balance/i.test(t)) cuoi = so(r)[0] ?? null;
    else if (/Total for report/i.test(t)) tong = so(r).slice(-2);
    else if (r[C.ngay]) {
      const v = r[C.ngay]; let n = '';
      const m = String(v).match(/^(\d\d)\/(\d\d)\/(\d{4})/);
      if (m) n = `${m[3]}-${m[2]}-${m[1]}`; else if (typeof v === 'number') n = ngayTuSo(v);
      if (n) gd.push({ stt: soNguyen(r[C.stt]), ngay: n, nd: gon(r[C.nd]), no: soNguyen(r[C.no]), co: soNguyen(r[C.co]), du: soNguyen(r[C.du]), ten: gon(r[C.ten]), ref: gon(r[C.ref]) });
    }
  }
  if (!gd.length) return null;
  const k = dt.match(/Từ ngày\s*(\d\d)\/(\d\d)\/(\d{4})\s*Đến ngày:?\s*(\d\d)\/(\d\d)\/(\d{4})/i);
  return kiemSo({ tk: (dt.match(/Account No:?\s*(\d{6,})/i) || [])[1] || '', ten: gon((dt.match(/Dear (?:Valued )?Customer\s*:?\s*(.+)/i) || [])[1]), tu: k ? `${k[3]}-${k[2]}-${k[1]}` : gd[0].ngay, den: k ? `${k[6]}-${k[5]}-${k[4]}` : gd[gd.length - 1].ngay, dau, cuoi, tong, gd });
}

/** Kiểm: STT liền, tổng phát sinh, số dư cuối. Lệch thì chỉ rõ dòng */
function kiemSo(s) {
  const no = s.gd.reduce((a, g) => a + g.no, 0), co = s.gd.reduce((a, g) => a + g.co, 0), loi = [];
  s.tongNo = no; s.tongCo = co;
  const thieu = s.gd.filter((g, i) => g.stt !== i + 1);
  if (thieu.length) loi.push('Số thứ tự giao dịch không liền, có thể thiếu dòng (gần STT ' + thieu[0].stt + ').');
  if (s.tong && s.tong.length === 2 && (s.tong[0] !== no || s.tong[1] !== co)) loi.push(`Tổng phát sinh ngân hàng ghi ${tien(s.tong[0])} ra, ${tien(s.tong[1])} vào; cộng từng dòng được ${tien(no)} ra, ${tien(co)} vào.`);
  if (s.dau != null) {
    const cuoiIn = s.cuoi ?? s.gd[s.gd.length - 1].du, tinh = s.dau - no + co;
    if (cuoiIn !== tinh) {
      let d = s.dau; const lech = [];
      for (const g of s.gd) { if (d - g.no + g.co !== g.du) lech.push(g.stt); d = g.du; }
      loi.push(`Số dư cuối ngân hàng ghi ${tien(cuoiIn)}, tính từ các dòng ra ${tien(tinh)}, lệch ${tien(Math.abs(cuoiIn - tinh))}.` + (lech.length && lech.length <= 20 ? ' Số dư không nối ở STT ' + lech.join(', ') + '.' : ''));
    }
  } else loi.push('Không thấy số dư đầu kỳ nên chưa kiểm được số dư cuối.');
  s.loi = loi; return s;
}
const tien = n => Math.round(n || 0).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const ngayVN = s => s ? s.slice(8, 10) + '/' + s.slice(5, 7) + '/' + s.slice(0, 4) : '';
const ngayTuSo = n => new Date(Math.round((Math.floor(n) - 25569) * 864e5)).toISOString().slice(0, 10);
const soTuNgay = s => Math.round(Date.parse(s + 'T00:00:00Z') / 864e5) + 25569;

/* ---------- Đọc / ghi tệp Excel (xlsx) ---------- */
const giaiMa = u8 => new TextDecoder('utf-8').decode(u8), maHoa = s => new TextEncoder().encode(s);
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const tag = (n, t) => Array.from(n.getElementsByTagNameNS('*', t));
const thoat = s => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const soCot = a => { let n = 0; for (const c of a.match(/^[A-Z]+/)[0]) n = n * 26 + c.charCodeAt(0) - 64; return n - 1; };
const tenCot = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
function moXlsx(buf) {
  let z; try { z = fflate.unzipSync(new Uint8Array(buf)); } catch (e) { throw new Error('Không mở được tệp Excel. Nếu là tệp .xls cũ hoặc có mật khẩu, mở bằng Excel rồi Lưu thành .xlsx.'); }
  if (!z['xl/workbook.xml']) throw new Error('Tệp này không phải Excel .xlsx.');
  const rel = {}; tag(xml(giaiMa(z['xl/_rels/workbook.xml.rels'])), 'Relationship').forEach(r => { const t = r.getAttribute('Target'); rel[r.getAttribute('Id')] = t[0] === '/' ? t.slice(1) : 'xl/' + t; });
  const to = {}; tag(xml(giaiMa(z['xl/workbook.xml'])), 'sheet').forEach(s => { const id = Array.from(s.attributes).find(a => a.localName === 'id'); to[s.getAttribute('name')] = rel[id.value]; });
  const chung = z['xl/sharedStrings.xml'] ? tag(xml(giaiMa(z['xl/sharedStrings.xml'])), 'si').map(si => tag(si, 't').filter(t => t.parentNode.localName !== 'rPh').map(t => t.textContent).join('')) : [];
  return { z, to, chung };
}
function docTo(x, ten) {
  const p = x.to[ten]; if (!p || !x.z[p]) return null; const ra = [];
  for (const r of tag(xml(giaiMa(x.z[p])), 'row')) {
    const d = []; for (const c of Array.from(r.children)) {
      const a = c.getAttribute('r'), t = c.getAttribute('t'), v = tag(c, 'v')[0]; let g = null;
      if (t === 'inlineStr') g = tag(c, 't').map(k => k.textContent).join(''); else if (v) g = t === 's' ? x.chung[+v.textContent] : t === 'str' || t === 'e' ? v.textContent : +v.textContent;
      if (g !== null && g !== '') d[a ? soCot(a) : d.length] = g;
    }
    ra[+r.getAttribute('r') - 1] = d;
  }
  for (let i = 0; i < ra.length; i++) ra[i] = ra[i] || [];
  return ra;
}
const COT = { ngay: 'Ngày', tc: 'Thu/Chi', ma: 'Mã nghiệp vụ', quy: 'Quỹ/TK tiền', doi: 'TK đối ứng', st: 'Số tiền', dg: 'Diễn giải', ten: 'Đối tượng', mst: 'MST', nv: 'Nhân viên', km: 'Khoản mục', lt: 'Loại thuế', hd: 'Có hóa đơn', kt: 'Không được trừ', ref: 'Số tham chiếu', gs: 'Ghi sổ' };
/** Mẫu Siêu Nhân: danh mục mã, đối tượng, tài khoản, các dòng người dùng đã điền */
function docMau(x) {
  const tc = docTo(x, 'ThuChi'); if (!tc) return null;
  const iT = tc.findIndex(r => r.some(v => /^Thu\/Chi/.test(v)) && r.some(v => /^Số tiền/.test(v)));
  if (iT < 0) return null;
  const cot = {}; for (const k in COT) { const i = tc[iT].findIndex(v => chuSo(v).startsWith(chuSo(COT[k]))); if (i >= 0) cot[k] = i; }
  const thieu = ['ngay', 'tc', 'ma', 'quy', 'st', 'dg', 'ten'].filter(k => cot[k] == null); if (thieu.length) throw new Error('Tệp mẫu thiếu cột: ' + thieu.map(k => COT[k]).join(', ') + '.');
  const bang = (ten) => { const b = docTo(x, ten) || []; const i = b.findIndex(r => gon(r[0]) === 'Mã'); return i < 0 ? [] : b.slice(i + 1).filter(r => r[0]); };
  const quy = bang('MaQuyTK').map(r => ({ ma: gon(r[0]), ten: gon(r[1]), so: r.slice(2).map(v => String(v ?? '').replace(/\s/g, '')).find(v => /^\d{6,}$/.test(v) && r.some(u => /Tiền gửi/i.test(u))) || '' }));
  return {
    iT, cot, quy,
    nghiepVu: bang('MaNghiepVu').map(r => ({ ma: gon(r[0]), tc: gon(r[1]), ten: gon(r[2]) })),
    khoanMuc: bang('MaKhoanMucCP').map(r => ({ ma: gon(r[0]), ten: gon(r[1]) })),
    doiTuong: bang('DoiTuong').map(r => ({ ma: gon(r[0]), ten: gon(r[1]), mst: r.slice(2).find(v => /^\d{9,}(-\d+)?$/.test(gon(v))) ? gon(r[2]) : '', loai: gon(r.find(v => /Khách hàng|Nhà cung cấp|Thành viên/i.test(v)) || '') })),
    nhanVien: Array.from(new Set(bang('NhanVien').map(r => gon(r[1])).filter(Boolean))),
    daDien: tc.slice(iT + 1).filter(r => typeof r[cot.ngay] === 'number' && typeof r[cot.st] === 'number').map(r => { const o = { ngay: ngayTuSo(r[cot.ngay]), st: Math.round(r[cot.st]) }; for (const k of ['tc', 'ma', 'doi', 'dg', 'ten', 'mst', 'nv', 'km', 'lt', 'hd', 'kt', 'ref', 'gs']) o[k] = cot[k] != null ? gon(r[cot[k]]) : ''; return o; })
  };
}
/** Ghi các dòng vào đúng tệp mẫu gốc: chỉ thay dòng dữ liệu tờ ThuChi, giữ nguyên danh sách chọn, kiểu ô, các tờ khác */
function ghiMau(buf, dong) {
  const x = moXlsx(buf), m = docMau(x), p = x.to['ThuChi'], z = x.z; let s = giaiMa(z[p]);
  const dau = m.iT + 1, kieu = {};
  const rows = s.match(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g) || [];
  const giu = rows.filter(r => +r.match(/\br="(\d+)"/)[1] <= dau);
  const mau = rows.find(r => +r.match(/\br="(\d+)"/)[1] === dau + 1);
  if (mau) for (const c of mau.matchAll(/<c r="([A-Z]+)\d+"(?: s="(\d+)")?/g)) if (c[2]) kieu[soCot(c[1])] = c[2];
  // mẫu còn trống, ô ngày chưa có kiểu: thêm kiểu ngày để không hiện thành số
  if (!kieu[m.cot.ngay] && z['xl/styles.xml']) { const t = giaiMa(z['xl/styles.xml']), k = t.match(/<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/);
    if (k) { const sl = (k[1].match(/<xf\b/g) || []).length; kieu[m.cot.ngay] = String(sl); z['xl/styles.xml'] = maHoa(t.replace(k[0], () => `<cellXfs count="${sl + 1}">${k[1]}<xf numFmtId="14" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>`)); } }
  let ss = z['xl/sharedStrings.xml'] ? giaiMa(z['xl/sharedStrings.xml']) : null; const co = new Map(), them = []; let n = x.chung.length;
  const chuoi = v => { if (!co.has(v)) { co.set(v, n++); them.push(`<si><t xml:space="preserve">${thoat(v)}</t></si>`); } return co.get(v); };
  const kChu = kieu[m.cot.dg] || kieu[m.cot.tc];
  const ra = dong.map((d, i) => {
    const r = dau + 1 + i, o = [];
    for (const k in m.cot) { let v = d[k]; if (v === undefined || v === null || v === '') continue; const c = m.cot[k]; if (k === 'ngay') v = soTuNgay(v);
      const st = kieu[c] || (typeof v === 'string' ? kChu : null), a = ` r="${tenCot(c)}${r}"${st ? ` s="${st}"` : ''}`;
      o.push([c, typeof v === 'number' ? `<c${a}><v>${v}</v></c>` : ss !== null ? `<c${a} t="s"><v>${chuoi(v)}</v></c>` : `<c${a} t="inlineStr"><is><t xml:space="preserve">${thoat(v)}</t></is></c>`]); }
    return `<row r="${r}">${o.sort((a, b) => a[0] - b[0]).map(c => c[1]).join('')}</row>`;
  });
  // không có dòng nào (làm khung trống): để lại một dòng rỗng giữ kiểu ô
  if (!dong.length) ra.push(`<row r="${dau + 1}">${Object.keys(kieu).map(Number).sort((a, b) => a - b).map(c => `<c r="${tenCot(c)}${dau + 1}" s="${kieu[c]}"/>`).join('')}</row>`);
  const a = s.indexOf('<sheetData'), b = s.indexOf('</sheetData>');
  s = s.slice(0, a) + '<sheetData>' + giu.join('') + ra.join('') + s.slice(b);
  const cotCuoi = tenCot(Math.max(...Object.values(m.cot), (docTo(x, 'ThuChi')[m.iT] || []).length - 1));
  s = s.replace(/<autoFilter\b[^>]*?\/>|<autoFilter\b[\s\S]*?<\/autoFilter>/, '').replace(/ filterMode="1"/, '').replace(/<dimension ref="[^"]*"/, `<dimension ref="A1:${cotCuoi}${Math.max(dau + dong.length, dau)}"`)
    .replace(/topLeftCell="[A-Z]+\d+"/g, `topLeftCell="A${dau + 1}"`).replace(/activeCell="[A-Z]+\d+" sqref="[^"]*"/g, `activeCell="A${dau + 1}" sqref="A${dau + 1}"`);
  // danh sách chọn của cột mã nghiệp vụ bị thủng lỗ do thao tác cũ: nối liền lại
  const cm = tenCot(m.cot.ma); s = s.replace(/(<(?:xm:)?sqref>)([^<]*)(<\/(?:xm:)?sqref>)/g, (t, l, v, r) => v.split(' ').every(k => new RegExp('^' + cm + '\\d+(:' + cm + '\\d+)?$').test(k)) ? `${l}${cm}${dau + 1}:${cm}2011${r}` : t);
  z[p] = maHoa(s);
  if (ss !== null) { ss = ss.replace(/<sst\b([^>]*?)\/>/, '<sst$1></sst>').replace('</sst>', them.join('') + '</sst>').replace(/ count="\d+"/, '').replace(/ uniqueCount="\d+"/, ''); z['xl/sharedStrings.xml'] = maHoa(ss); }
  if (z['xl/calcChain.xml']) { delete z['xl/calcChain.xml']; for (const f of ['[Content_Types].xml', 'xl/_rels/workbook.xml.rels']) z[f] = maHoa(giaiMa(z[f]).replace(/<(?:Override|Relationship)\b[^>]*calcChain[^>]*\/>/g, '')); }
  z['xl/workbook.xml'] = maHoa(giaiMa(z['xl/workbook.xml']).replace(/<definedName\b[^>]*_FilterDatabase[^>]*>[^<]*<\/definedName>/g, '').replace(/<definedNames>\s*<\/definedNames>/, ''));
  return fflate.zipSync(z, { level: 6 });
}

/** Tạo tệp Excel đơn giản: dong là các hàng, rong là bề rộng cột, iDau là hàng tiêu đề cột */
function taoXlsx(to, dong, rong, iDau) {
  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', P = 'http://schemas.openxmlformats.org/package/2006', V = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
  const o = (v, r, c) => v === '' || v == null ? '' : typeof v === 'number' ? `<c r="${tenCot(c)}${r}" s="2"><v>${v}</v></c>` : `<c r="${tenCot(c)}${r}" t="inlineStr"${r - 1 === iDau || r < 3 ? ' s="1"' : ''}><is><t xml:space="preserve">${thoat(v)}</t></is></c>`;
  const z = {
    '[Content_Types].xml': `${X}<Types xmlns="${P}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${V}sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${V}worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${V}styles+xml"/></Types>`,
    '_rels/.rels': `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${to}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${X}<Relationships xmlns="${P}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${X}<styleSheet xmlns="${M}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${X}<worksheet xmlns="${M}"><cols>${rong.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${dong.map((d, i) => `<row r="${i + 1}">${d.map((v, c) => o(v, i + 1, c)).join('')}</row>`).join('')}</sheetData></worksheet>`
  };
  for (const f in z) z[f] = maHoa(z[f]); return fflate.zipSync(z, { level: 6 });
}

/* ---------- Tự phân loại ---------- */
const LA_CTY = /CONG TY|\bCTY\b|\bCTCP\b|TNHH|CO PHAN|COMPANY|\bCORP|CHI NHANH|DOANH NGHIEP|HOP TAC XA|\bLTD\b|LIMITED/;
const laTienMat = g => /TIEN MAT(?! BANG)/.test(boDau(tenNH(g.ten) + ' ' + g.nd));
/** Nộp/rút tiền mặt mà nội dung nhắc tiền hàng, vay, mua bán… thì phải để người xem. Vế "để chi trả…" chỉ là mục đích dùng tiền nên bỏ qua */
const tienMatLa = g => { const nd = boDau(g.nd).replace(/(DE )?CHI TRA .*$/, ''); return !/\b(NOP|RUT|NT|RT)\b|TIEN MAT/.test(nd) || /TIEN HANG|MUA|\bBAN\b|\bVAY\b|MUON|GIAI NGAN|TRA (TIEN|NO)|\bCOC\b|\bCTY\b|CONG TY|GOP VON|THU NO|CUOC|VAN CHUYEN|\bTHUE\b|TIET KIEM/.test(nd); };
/** Tiền vào không thể coi là khách lẻ mua hàng */
const khongPhaiKhachLe = (g, ho) => g.co >= 10000000 || (ho.ten && ruotTen(tenNH(g.ten)) === ruotTen(ho.ten)) || /TIET KIEM|TAT TOAN|NHAM|TRA NO|(?<![A-Z])HOAN ?(UNG|TIEN|TRA)|MUON|\bVAY\b|\bCOC\b|GIAI NGAN|GOP VON|TAM UNG|TRA LAI|\bNOP (TIEN|TK|VAO)\b/.test(boDau(g.nd));
/** Khoản dễ ghi sai tiền lớn: để trống nghiệp vụ, không đoán, không chép sổ nhớ */
function phaiHoi(g) {
  const nd = boDau(g.nd);
  if (/(?<![A-Z])(?<!\bK[-. ])HOAN (TRA|TIEN|LAI)\b|TRA LAI TIEN|HUY HOP DONG|HUY HD/.test(nd)) return 'Tiền hoàn trả hoặc hủy hợp đồng, không phải bán hàng';
  if (/\bDONG (TK|TAI KHOAN)\b/.test(nd) && !(g.no && /\bVAY\b/.test(nd))) return 'Đóng tài khoản: có thể là tất toán vay hoặc tiết kiệm';
  return '';
}
/** Chữ "lương" chỉ tính khi đi kèm tiền lương, lương tháng…; "số lượng", "chất lượng", người tên Lương thì không */
const LUONG_RO = /\b(TIEN|TRA|UNG|CHUYEN|TT|CK|THANH TOAN) LUONG\b(?! HANG)|\bLUONG (THANG|T ?\d|KE TOAN|KT|TAI XE|NHAN VIEN|NV|NHAN CONG)\b/, TAI_XE = /(?<!\b(VAN|XE|PHU) )\bTAI XE\b|\bTIEN TAI\b(?! (KHOAN|DON VI|QUAY|CHI NHANH))|\bTX /;
/** Bên kia là một người hay công ty có tài khoản, không phải ngân hàng tự thu, tự trả */
const benNgoai = g => { const t = boDau(tenNH(g.ten)); return !!t && !/^(THU|TRA) |NGAN HANG|\bNH\b|VIETINBANK|CONG THUONG|KHOAN KHACH HANG/.test(t); };
/** Ví điện tử, cổng thanh toán: tiền khách lẻ trả qua ví */
const LA_VI = /MOMO|M[ _-]?SERVICE|DI DONG TRUC TUYEN|ZALO ?PAY|\bZION\b|VN ?PAY|VIETTEL ?(PAY|MONEY)|SHOPEE ?PAY|AIRPAY|PAYOO|VIETUNION|ONEPAY|NGAN LUONG|SMARTPAY|THANH TOAN QUOC GIA/;
/** Sổ in có khi dính chữ: xét cả tên đã bỏ dấu cách */
const LA_VI_LIEN = /DIDONGTRUCTUYEN|THANHTOANQUOCGIA|MSERVICE|VIETTELPAY|VIETTELMONEY/;
const laVi = g => { const t = boDau(tenNH(g.ten)); return !!g.co && (LA_VI.test(t) || LA_VI_LIEN.test(t.replace(/[^A-Z]/g, ''))); };
/** Tài khoản vay VietinBank: sổ ghi tên chủ hộ kèm số 86… */
const tkVay = g => /^86\d{10}$/.test(soTK(g));
/** Tiền công tài xế ghi rõ: tiền tài xế, tiền tài tháng…, không phải chữ tài xế nằm trong việc khác */
const TAI_XE_RO = /\b(TIEN|CONG|LUONG|TRA|UNG) (CONG |LUONG )?(TAI XE|TAI|TX) ?((CUOI |NUA )?THANG\b|T ?\d|NGAY \d|\(?0\d{8}|$)/;
/** Nội dung chuyển khoản sau khi bỏ câu máy ngân hàng và tên người chuyển */
const ruotND = (g, ho) => { let s = ' ' + vetND(g.nd) + ' '; if (ho.ten) s = s.split(' ' + vetND(ho.ten) + ' ').join(' '); return s.replace(/\b(HO KINH DOANH|HKD) [A-Z ]*?(?=\b(CHUYEN|CK|TT|THANH TOAN|TRA|MUA)\b)/g, ' '); };
/** Nghiệp vụ đoán được nhưng còn chỗ dễ sai: trả lý do để tô vàng */
function nghiNgo(g, p, ho) {
  const nd = ruotND(g, ho), tho = boDau(g.nd), ten = boDau(tenThat(g));
  if (p.ma === 'NB' && benNgoai(g) && !/TIEN MAT|VANG TIEN TE/.test(ten)) return 'Nội dung ghi tiền mặt nhưng chuyển cho người khác: kiểm nghiệp vụ';
  if (g.no) {
    if ((p.ma === 'TRAVAY' || p.km === 'CP12') && benNgoai(g) && !tkVay(g)) return 'Nội dung nhắc gốc, lãi nhưng không thấy tài khoản vay: kiểm nghiệp vụ';
    if (p.km === 'CP02' && !LUONG_RO.test(ruotND(g, ho)) && !TAI_XE_RO.test(tho.trim())) return 'Kiểm có phải tiền công không';
    if ((p.km === 'CP05' || p.km === 'CP06') && !/MA (KHACH HANG|KH|HOA DON|HD)\b/.test(tho)) return 'Không thấy mã khách hàng: tiền điện, nước hay mua hàng';
    if (p.ma === 'BHXH' && !/BHXH|BAO HIEM XA HOI/.test(ten)) return 'Nội dung ghi bảo hiểm nhưng chuyển cho người khác';
    if (p.ma === 'TRAVAY' && /GOC LAI/.test(tho)) return 'Ngân hàng thu gộp gốc và lãi: kiểm phần lãi';
    if (p.ma === 'NCC' && !/EPASS|\bVETC\b/.test(ten)) {
      if (/NHAN THO|MANULIFE|PRUDENTIAL|DAI[ -]?ICHI|\bAIA\b|HANWHA|GENERALI|CHUBB|SUN LIFE|\bFWD\b|METLIFE|AGEAS/.test(ten + nd)) return 'Bảo hiểm nhân thọ: có thể là khoản riêng của chủ hộ';
      if (/BAO HIEM/.test(ten)) return 'Phí bảo hiểm: kiểm nghiệp vụ';
      if (/HOC PHI|VIEN PHI|KHAM BENH|DU LICH/.test(nd) || /GIAO DUC|DAO TAO|BENH VIEN|NHA KHOA|DU LICH/.test(ten)) return 'Có thể là khoản riêng của chủ hộ';
      if (/CHUNG KHOAN|CAN HO|UNG HO|TU THIEN/.test(nd) || /CHUNG KHOAN|TU THIEN/.test(ten)) return 'Có thể là khoản riêng của chủ hộ';
      if (/\bVAY\b|MUON|\bCOC\b|GOP VON|TRA GOP|TAM UNG/.test(nd) || LUONG_RO.test(nd) || /TAI CHINH|CREDIT|FINANCE|CHO VAY/.test(ten)) return 'Nội dung hoặc tên nhắc vay, cọc, góp: kiểm nghiệp vụ';
      if (!nd.replace(/CT NHANH( DI)?|CHUYEN (TIEN|KHOAN)|DI QUA|THANH TOAN|\b(QR|NOI DUNG|NAPAS|CK|CT|TT|DI|SO GD)\b| /g, '')) return 'Nội dung không ghi mua gì: kiểm nghiệp vụ';
    }
  } else {
    if (p.ma === 'BH' && !laVi(g) && (/\bVAY\b|MUON|\bCOC\b|GOP VON|GIAI NGAN|TRA LAI|TAM UNG|NHAM|THANH LY(?! HOP DONG)|LOI NHUAN|CO TUC|CHUNG KHOAN|\bDAU TU\b|HOP TAC(?! XA)|\bHOAN (TIEN|UNG|LAI|TRA|COC)\b/.test(nd) || LUONG_RO.test(nd) || /TAI CHINH|CREDIT|FINANCE|NGAN HANG|BAO HIEM|BAO VIET/.test(ten))) return 'Nội dung hoặc tên không giống tiền bán hàng: kiểm nghiệp vụ';
    if (p.ma === 'TK' && !/BOI THUONG/.test(tho)) return 'Công ty bảo hiểm chuyển vào, không ghi bồi thường: kiểm nghiệp vụ';
  }
  return '';
}
const TU_GHI = /^Ghi theo (cách chung|danh mục|Sổ người quen)/;
/** Dòng app tự đoán, chị chưa duyệt: không nhớ cho tháng sau */
const tuDoan = d => d.tt === 'ok' && !d.tay && TU_GHI.test(d.ly || '');
/** Trả về [{ma, km, st}] ; ma='' nghĩa là máy không đoán */
function phanLoai(g) {
  const nd = boDau(g.nd), ten = boDau(tenNH(g.ten)), t = g.no || g.co, r = (ma, km, st) => ({ ma, km: km || '', st: st ?? t });
  if (phaiHoi(g)) return [r('')];
  if (g.no) {
    let m = nd.match(/THU GOC:\s*([\d.,]*)\s*VND\s*-\s*THU LAI:\s*([\d.,]*)\s*VND/);
    if (m) { const a = soNguyen(m[1]); if (a <= t) return [...(a ? [r('TRAVAY', '', a)] : []), ...(t - a ? [r('CP', 'CP12', t - a)] : [])]; }
    m = nd.match(/GOC\s+([\d.]+)\s+LAI\s+[\d.]+/);
    if (m && soNguyen(m[1]) > 0 && soNguyen(m[1]) < t) return [r('TRAVAY', '', soNguyen(m[1])), r('CP', 'CP12', t - soNguyen(m[1]))];
    // khoản vay của chủ hộ: ngân hàng tự thu, tên đối ứng là chính chủ hộ
    const nha = !benNgoai(g) || tkVay(g) || /^(TAT TOAN KHOAN VAY|(THU )?DONG (TK|TAI KHOAN) VAY)\b/.test(nd.trim());
    if (nha && /TAT TOAN|THU GOC|DONG (TK|TAI KHOAN) VAY/.test(nd)) return [r('TRAVAY')];
    if (nha && /THU LAI|LAI NGAN HANG|LAI VAY/.test(nd)) return [r('CP', 'CP12')];
    if (/EPASS|\bVETC\b/.test(ten)) return [r('NCC')];
    const muaDo = /THIET BI|VAT TU|XAY LAP|\bMUA\b|\bONG\b/.test(ten + ' ' + nd);
    if (!muaDo && /CAP NUOC/.test(ten + ' ' + nd)) return [r('CP', 'CP06')];
    if (!muaDo && /DIEN LUC/.test(ten + ' ' + nd)) return [r('CP', 'CP05')];
    if (nha && /^THU PHI/.test(nd) || nha && /PHI SMS|PHI DUY TRI|PHI CHUYEN TIEN|PHI DICH VU NGAN HANG/.test(nd) || /^THU PHI DICH VU/.test(ten)) return [r('CP', 'CP16')];
    if (/BAO HIEM XA HOI/.test(ten) || /BHXH/.test(nd)) return [r('BHXH')];
    if (/KHO BAC|KBNN/.test(ten + ' ' + nd) || /NOP THUE|THANH TOAN THUE|NTDT/.test(nd)) return [r('THUE')];
    if (laTienMat(g)) return [r('NB')];
    if (!LA_CTY.test(ten) && (LUONG_RO.test(nd) || TAI_XE.test(nd))) return [r('CP', 'CP02')];
    if (LA_CTY.test(ten)) return [r('NCC')];
  } else {
    if (!benNgoai(g) && /TRA LAI TAI KHOAN/.test(nd)) return [r('LAI')];
    if (laTienMat(g)) return [r('NB')];
    if (/BOI THUONG/.test(nd) || /BAO VIET|BAO HIEM|PJICO|\bPVI\b/.test(ten) && (LA_CTY.test(ten) || /^BAO HIEM/.test(ten)) && !/TIEN HANG|\bMUA\b|VAN CHUYEN|CUOC/.test(nd)) return [r('TK')];
    if (LA_CTY.test(ten) || laVi(g)) return [r('BH')];
  }
  return [r('')];
}
/** Người và tài khoản đã gặp trong cùng kỳ: ai nhận tiền công, ai bán hàng cho mình; kỳ này có nhiều khách lẻ hay không */
function boiCanh(gd, ho) {
  const cong = new Set(), ban = new Set(), nhan = new Set(), ghi = (s, g) => { s.add(ruotTen(tenThat(g))); if (soTK(g)) s.add(soTK(g)); }; let le = 0, taiXe = 0;
  for (const g of gd) {
    const p = phanLoai(g)[0];
    if (p.km === 'CP02' && !KE_TOAN.test(boDau(g.nd)) && !/TAP VU/.test(boDau(g.nd))) { ghi(cong, g); if (/TAI XE|TIEN TAI\b/.test(boDau(g.nd))) taiXe++; }
    if (g.no && (p.ma === 'NCC' || HANG.test(boDau(g.nd)))) ghi(ban, g);
    if (g.no && benNgoai(g) && ruotTen(tenThat(g)).length > 3) nhan.add(ruotTen(tenThat(g)));
    if (g.co && !p.ma) le++;
  }
  ho.nho.forEach(n => { if (n.ma === 'CP' && /^CP(02|23)$/.test(n.km) && !/kế toán|tạp vụ/i.test(n.dg)) { cong.add(ruotTen(n.ten)); if (/tài xế/i.test(n.dg)) taiXe++; } });
  return { cong, ban, nhan, nhieuLe: le >= 20, taiXe: taiXe > 0 && !(ho.dm && ho.dm.tep), nham: new Set(gd.filter(g => g.no && /\bNHAM\b/.test(boDau(g.nd))).map(g => ruotTen(tenThat(g)) + '|' + g.no)) };
}
const HANG = /PHU TUNG|LOP XE|VO XE|SUA XE|VAT TU|MUA HANG|TIEN HANG/, XANG = /\bDO DAU\b|XANG DAU|TIEN DAU|PETROLIMEX|\bPLX\b/;
/** Lương kế toán: “luong ke toan”, “luong kt thang 6”, “luong thang 9 KT” */
const KE_TOAN = /KE TOAN|\bLUONG (?:(?:THANG|T) ?\d{1,2}(?:[\/. -]\d{4})? )?KT\b/;
const dgCong = (nd, ho) => KE_TOAN.test(nd) ? 'Thanh toán tiền thuê kế toán' : /TAP VU/.test(nd) ? 'Thanh toán tiền thuê tạp vụ' : /TAI XE|TIEN TAI\b|\bTX\b/.test(nd) || (ho.bc && ho.bc.taiXe) ? 'Thanh toán tiền thuê tài xế' : 'Thanh toán tiền công';
const laChu = (dt, ho, ten) => !!dt && /góp vốn|chủ hộ/i.test(dt.loai || '') || (!!ho.ten && ruotTen(ten) === ruotTen(ho.ten));
/** Gợi ý cho khoản máy chưa chắc. Luôn tô vàng để người làm xem lại, kèm lý do. Trả null nếu không có căn cứ nào */
function goiY(g, p, dt, ho) {
  const nd = boDau(g.nd), ten = tenThat(g), bc = ho.bc || { cong: new Set(), ban: new Set(), nhieuLe: true }, co = s => s.has(ruotTen(ten)) || (soTK(g) && s.has(soTK(g)));
  const y = (ma, dg, ly, o) => ({ ma, dg, ly, ...o });
  if (p.ma === 'NCC' && !vetND(g.nd).replace(/CT NHANH( DI)?|CHUYEN (TIEN|KHOAN)|\bQR\b|NOI DUNG|NAPAS| /g, '')) return y('CK', 'Chi khác chưa rõ', 'Chuyển khoản không ghi mua gì: kiểm nghiệp vụ', { kt: 'Có' });
  if (p.ma) return null;
  if (g.no) {
    if (laChu(dt, ho, ten) && !(ho.dm && ho.dm.tep && /\bLAI\b|DONG NGAN HANG/.test(nd) && !/TRA LAI|CHUYEN LAI/.test(nd))) return y('NB', 'Rút tiền ngân hàng về nhập quỹ', 'Chuyển cho chủ hộ');
    if (/LAM RANG|KHAM BENH|NHA KHOA|BENH VIEN|VIEN PHI|HOC PHI|DU LICH|MUNG CUOI|DAM CUOI/.test(nd)) return y('CK', /LAM RANG|NHA KHOA/.test(nd) ? 'Chi ngoài dịch vụ làm răng' : 'Chi ngoài, việc riêng của chủ hộ', 'Giống khoản chi riêng của chủ hộ', { kt: 'Có' });
    if (/LAI VAY|LAI NGAN HANG|TRA LAI (TIEN )?VAY/.test(nd)) return y('CP', !/NGAN HANG/.test(nd) ? 'Trả lãi vay cá nhân' : /GOC/.test(nd) ? 'Trả gốc, lãi ngân hàng' : 'Thu lãi', /NGAN HANG/.test(nd) ? 'Đóng lãi ngân hàng qua tài khoản cá nhân: kiểm lại' : 'Trả lãi vay nhưng chuyển cho cá nhân: kiểm lại', { km: 'CP12' });
    if (/PHU TUNG/.test(nd)) return y('NCC', 'Trả tiền nhà cung cấp (bán phụ tùng xe)', 'Nội dung ghi mua phụ tùng');
    if (HANG.test(nd)) return y('NCC', 'Trả tiền nhà cung cấp', 'Nội dung ghi mua hàng, vật tư');
    if (XANG.test(nd + ' ' + boDau(ten)) && (LA_CTY.test(boDau(dt ? dt.ten : ten)) || /PETROLIMEX|\bPLX\b/.test(nd + ' ' + boDau(ten)))) return y('NCC', 'Thanh toán tiền dầu', 'Mua dầu của cửa hàng xăng dầu: kiểm hóa đơn');
    if (XANG.test(nd)) return y('CP', 'Chi khác (Đổ dầu)', 'Tiền dầu trả cho cá nhân: kiểm hóa đơn', { hd: 'Không', kt: 'Có' });
    if (/CHU KY SO/.test(nd)) return y('CP', 'Mua chữ ký số', 'Mua chữ ký số: kiểm khoản mục', { km: 'CP17' });
    if (/\bTRA NO\b|TRA TIEN (MUON|VAY)/.test(nd) && !/THUE XE|XE NGOAI|THE XE|LUONG|TAI XE/.test(nd)) return y('TRAVAY', 'Trả tiền mượn cá nhân', 'Nội dung ghi trả nợ cho cá nhân');
    if (/THUE XE|XE NGOAI|TIEN THE XE/.test(nd)) return y('CP', dgCong(nd + ' TAI XE', ho), 'Thuê xe ngoài: kiểm khoản mục', { km: 'CP02' });
    if (co(bc.cong)) return y('CP', dgCong(nd, ho), 'Người này có nhận tiền công', { km: 'CP02' });
  } else {
    if (co(bc.cong) && g.co >= 50000000) return y('NB', 'Nộp tiền mặt vào tài khoản ngân hàng', 'Người làm chuyển vào số tiền lớn: nộp hộ tiền của hộ, hay vay mượn');
    if (co(bc.cong)) return y('HU', (bc.taiXe ? 'Tài xế' : 'Người làm') + ' trả lại tiền thanh toán thừa', 'Người này có nhận tiền công, nay chuyển lại', { nv: dt ? dt.ten : ten });
    if (co(bc.ban)) return y('NCCTL', 'NCC hoàn trả tiền', 'Mình từng trả tiền hàng cho người này, nay họ chuyển lại');
    if (laChu(dt, ho, ten)) return y('NB', 'Nộp tiền mặt vào tài khoản ngân hàng', 'Chủ hộ chuyển vào');
    if (dt && /khách hàng/i.test(dt.loai || '')) return y('BH', 'Thu tiền bán hàng', 'Khách có trong danh sách của Siêu Nhân');
    if (/VAN CHUYEN|TIEN XE|CUOC XE/.test(nd)) return y('BH', 'Thu tiền bán hàng', 'Nội dung ghi tiền vận chuyển');
    if (bc.nhieuLe || ho.khachLe) return null;
    if (/CHO VAY|MUON|\bVAY\b/.test(nd) || g.co >= 50000000) return y('VAY', 'Mượn tiền ngoài', 'Cá nhân chuyển vào số tiền lớn: có phải vay, mượn không');
    return y('TK', 'Thu khác', 'Cá nhân chuyển vào, không ghi lý do');
  }
  return null;
}
const DG = { TRAVAY: 'Thu gốc', CP12: 'Thu lãi', CP06: 'Trả tiền nước', CP05: 'Trả tiền điện', CP16: 'Phí ngân hàng', BHXH: 'Nộp BHXH, BHYT, BHTN cho chủ hộ', THUE: 'Nộp thuế', LAI: 'Trả lãi tài khoản DDA', BH: 'Thu tiền bán hàng', NCC: 'Trả tiền nhà cung cấp', CP02: 'Trả tiền công' };
const laNH = d => d.ma === 'TRAVAY' || d.ma === 'LAI' || d.km === 'CP12' || d.km === 'CP16';
const vetND = s => boDau(s).replace(/\S*\d\S*/g, ' ').replace(/[^A-Z]+/g, ' ').trim();
function khoaNho(g, d) {
  const h = g.no ? 'R' : 'V';
  if (laNH(d)) return h + '|NH|' + d.ma + d.km;
  // giữ đủ tên và cả chữ số: "cửa hàng số 1" khác "cửa hàng số 2", hai công ty cùng phần đầu tên là hai công ty
  return h + '|' + d.ma + d.km + '|' + (chuSo(tenThat(g)) || '~' + vetND(g.nd));
}
const PHAP_NHAN = /\b(CONG TY|CTY|CTCP|TNHH|TRACH NHIEM HUU HAN|CO PHAN|CP|MTV|MOT THANH VIEN|TM|DV|THUONG MAI|DICH VU|VA)\b/g;
const ruotTen = s => boDau(s).replace(/&/g, ' ').replace(PHAP_NHAN, ' ').replace(/[^A-Z0-9]/g, '');
/** Tìm trong danh sách đối tượng của Siêu Nhân theo tên ngân hàng ghi */
function timDoiTuong(ten, ds) {
  const a = chuSo(ten); if (a.length < 4) return null;
  let k = ds.filter(d => chuSo(d.ten) === a); if (k.length) return k[0];
  const b = ruotTen(ten); if (b.length < 6) return null;
  k = ds.filter(d => ruotTen(d.ten) === b); if (k.length === 1) return k[0];
  if (b.length < 12) return null; // dưới 12 chữ thì chỉ còn cách dò gần giống
  k = ds.filter(d => { const c = ruotTen(d.ten); return c.length >= 12 && (c.startsWith(b) || b.startsWith(c)); });
  return k.length === 1 ? k[0] : null;
}
const TAT = { GTS: 'GIONG THUY SAN', TS: 'THUY SAN', KTS: 'KY THUAT SO', BHXH: 'BAO HIEM XA HOI', CN: 'CHI NHANH', SX: 'SAN XUAT', XD: 'XAY DUNG', KHCN: 'KHOA HOC CONG NGHE' };
const tuTen = s => Array.from(new Set(boDau(s).replace(/&/g, ' ').replace(/\b[A-Z]+\b/g, t => TAT[t] || t).replace(PHAP_NHAN, ' ').split(/[^A-Z0-9]+/).filter(t => t && t !== 'TAI')));
/** Ngân hàng ghi tên tắt hoặc sai chính tả: dò theo mã số thuế, chữ viết tắt, tên nằm trong tên. Chỉ lấy khi ra đúng một nơi; luôn phải xem lại */
function timGan(g, ds) {
  const ten = tenThat(g), tk = soTK(g); let k = tk.length >= 10 ? ds.filter(d => d.mst && d.mst.replace(/\D/g, '') === tk.replace(/\D/g, '')) : []; if (k.length === 1) return k[0];
  const a = tuTen(ten); if (a.join('').length < 6) return null;
  const i = s => s.join('').replace(/Y/g, 'I'); k = ds.filter(d => i(tuTen(d.ten)) === i(a)); if (k.length === 1) return k[0];
  if (a.length < 2 || a.join('').length < 7) return null;
  k = ds.filter(d => LA_CTY.test(boDau(d.ten)) || /BAO HIEM/.test(boDau(d.ten))).filter(d => { const b = tuTen(d.ten); return a.every(t => b.includes(t)); });
  return k.length === 1 ? k[0] : null;
}
const VET = ['ma', 'km', 'ten', 'mst', 'nv', 'hd', 'kt', 'lt', 'doi'];
/** Tra sổ nhớ: lấy lần gần nhất; cùng nội dung ưu tiên trước. Trả {v, chac, ly} */
function traNho(nho, g, khoa) {
  let e = nho.filter(n => n.k === khoa); if (!e.length) return null;
  const v = vetND(g.nd), cung = e.filter(n => n.nd === v); let hop = cung.length > 0; if (hop) e = cung;
  const thang = e.reduce((m, n) => n.ngay.slice(0, 7) > m ? n.ngay.slice(0, 7) : m, ''); e = e.filter(n => n.ngay.slice(0, 7) === thang);
  const dem = {}; e.forEach(n => { const c = n.ma + '|' + n.km + '|' + chuSo(n.ten); (dem[c] = dem[c] || []).push(n); });
  const nhom = Object.values(dem).sort((a, b) => b.length - a.length), n = nhom[0][nhom[0].length - 1];
  const dg = {}; nhom[0].forEach(k => dg[k.dg] = (dg[k.dg] || 0) + 1); const dgNhieu = Object.keys(dg).sort((a, b) => dg[b] - dg[a])[0];
  return { v: { ...n, dg: dgNhieu }, chac: nhom.length === 1 || (nhom[0].length >= 5 && nhom[0].length >= e.length * 0.8), nhieu: nhom.length, hop };
}
/** Diễn giải nhớ từ tháng cũ có nhắc "tháng 4" thì dời theo tháng của dòng mới */
function doiThang(dg, cu, moi) {
  const c = +cu.slice(0, 4) * 12 + +cu.slice(5, 7), m = +moi.slice(0, 4) * 12 + +moi.slice(5, 7);
  return dg.replace(/(tháng\s*|\bT)(\d{1,2})(\/\d{4})?\b/gi, (t, l, s, n) => { if (+s < 1 || +s > 12) return t; let k = +s + m - c, nam = n ? +n.slice(1) : 0; while (k > 12) { k -= 12; nam++; } while (k < 1) { k += 12; nam--; } return l + (s.length === 2 && k < 10 ? '0' + k : k) + (n ? '/' + nam : ''); });
}
/** Chị đổi khoản mục cho cả nhóm (vd tài xế CP02 sang CP23): lấy cách ghi của tháng gần nhất */
function kmGanNhat(nho, g, p) {
  if (p.ma !== 'CP' || p.km === 'CP12') return null;
  const dau = (g.no ? 'R' : 'V') + (laNH(p) ? '|NH|' : '|') + p.ma + p.km + '|'; const e = nho.filter(n => (n.k + '|').startsWith(dau) && n.ma === 'CP' && n.km);
  const th = e.reduce((m, n) => n.ngay.slice(0, 7) > m ? n.ngay.slice(0, 7) : m, ''), c = e.filter(n => n.ngay.slice(0, 7) === th), dem = {}; c.forEach(n => dem[n.km] = (dem[n.km] || 0) + 1);
  const t = Object.keys(dem).sort((a, b) => dem[b] - dem[a])[0]; return t && c.length >= 2 && dem[t] >= c.length * 0.8 ? { km: t, th } : null;
}
/** Phiếu tiền mặt có nhắc tên người nộp, rút (hai chữ cuối của tên) */
function nguoiRut(g, ds) {
  const nd = ' ' + boDau(g.nd) + ' ', k = ds.filter(d => { const t = boDau(d.ten).trim().split(/\s+/); return !LA_CTY.test(boDau(d.ten)) && t.length >= 2 && nd.includes(' ' + t.slice(-2).join(' ') + ' '); });
  return k.length === 1 ? k[0] : null;
}
/** Nộp, rút tiền mặt: mẫu chị luôn ghi tên chủ hộ, dù người khác đi nộp hay rút. Tên ngân hàng in ra chỉ là tên quỹ */
const chuHo = (ho, tNH) => { const c = ho.doiTuong.filter(d => /góp vốn|chủ hộ/i.test(d.loai || '')); return c.length === 1 ? c[0] : !c.length && ho.ten && (!tNH || /TIEN MAT|VANG TIEN TE/.test(boDau(tNH))) ? { ten: ho.ten } : null; };
/** Phí ngân hàng có nhiều loại: diễn giải đã nhớ chỉ dùng khi cùng là phí SMS hay cùng không phải */
const dgPhi = (g, cu) => { const s = boDau(g.nd + ' ' + g.ten), sms = /SMS/.test(s); return cu && /SMS/i.test(cu) === sms ? cu : sms ? 'Thu phí SMS' : /DICH VU TAI KHOAN/.test(s) ? 'Phí dịch vụ tài khoản' : DG.CP16; };
/** Tiền công trả cho cá nhân: cột Nhân viên ghi luôn tên người nhận */
const laCong = d => d.ma === 'CP' && (d.km === 'CP02' || d.km === 'CP23') && !!d.ten && !LA_CTY.test(boDau(d.ten));
/** Theo mẫu tháng 4 chị điền: tiền bán hàng "Có hóa đơn"; trả gốc vay, bảo hiểm "Không được trừ". Khách lẻ thì không tự ghi có hóa đơn */
const hdKt = d => d.ma === 'BH' && d.ten !== 'Bán cho người tiêu dùng' ? { hd: 'Có', kt: '' } : d.ma === 'TRAVAY' || d.ma === 'BHXH' ? { hd: '', kt: 'Có' } : { hd: '', kt: '' };
/* ---------- Danh mục đối tượng của từng hộ ---------- */
const khoaHo = s => chuSo(boDau(s).replace(/HO KINH DOANH|\bHKD\b/g, ' '));
/** Tệp danh mục đối tượng: dòng đầu ghi tên hộ, rồi bảng Mã, Tên, Loại, MST. Tệp bổ sung cùng khuôn, có chữ "bổ sung" ở phần đầu */
function docDanhMuc(x) {
  for (const t in x.to) {
    const b = docTo(x, t) || [], i = b.findIndex(r => gon(r[0]) === 'Mã' && r.some(v => gon(v) === 'Tên') && r.some(v => gon(v) === 'Loại') && r.some(v => gon(v) === 'MST')); if (i < 0) continue;
    const c = k => b[i].findIndex(v => gon(v) === k), C = { ma: 0, ten: c('Tên'), loai: c('Loại'), mst: c('MST'), goc: c('Tên trên sổ ngân hàng'), ghi: c('Ghi chú') }, dau = b.slice(0, i).map(r => gon(r.filter(v => v != null).join(' '))), ds = [];
    for (const r of b.slice(i + 1)) { const goc1 = C.goc < 0 ? '' : tachTen(r[C.goc])[0] || ''; if (!gon(r[C.ten]) && !goc1) { if (C.goc < 0) break; continue; } ds.push({ ma: gon(r[C.ma]), ten: gon(r[C.ten]) || goc1, mst: gon(r[C.mst]), loai: gon(r[C.loai]), ...(C.goc < 0 ? {} : { goc: tachTen(r[C.goc]), ghi: C.ghi < 0 ? '' : String(r[C.ghi] ?? '').trim() }) }); }
    const tk = gon((dau.map(s => s.match(/Số tài khoản\s*:\s*(\S+)/i)).find(Boolean) || [])[1]), ho = gon((dau.map(s => s.match(/KINH DOANH\s*:\s*(.+)/i)).find(Boolean) || [])[1]);
    if (!ho) throw new Error('Danh mục này không ghi tên hộ ở dòng đầu nên app không biết của hộ nào.');
    if (!ds.length) throw new Error('Danh mục này không có đối tượng nào.');
    return { ho, bo: dau.some(s => /bổ sung/i.test(s)), so: C.goc >= 0, tk, ds };
  }
  return null;
}
const NHA = l => /người nhà/i.test(l) && !/^chờ hỏi|không phải/i.test(l); // "Chờ hỏi: … người nhà hay cho mượn" chưa phải người nhà
const VAI = ['nhà bếp', 'tài xế', 'tạp vụ', 'kế toán'], vaiTrong = nd => /NHA BEP|\bBEP\b/.test(nd) ? 'nhà bếp' : /TAP VU/.test(nd) ? 'tạp vụ' : KE_TOAN.test(nd) ? 'kế toán' : /TAI XE|TIEN TAI\b|\bTX\b/.test(nd) ? 'tài xế' : '';
/* ---------- Sổ người quen: chị khai mỗi người một lần, app nhớ theo từng hộ ---------- */
const tachTen = s => gon(s).split(/\s*;\s*/).filter(Boolean);
const TEN_VAI = { chu: 'Chủ hộ', nha: 'Người nhà', vay: 'Cho mượn tiền', lam: 'Người làm', khach: 'Khách hàng', ncc: 'Nhà cung cấp' };
const vaiTu = l => { l = String(l || ''); return /^(chờ hỏi|chưa rõ|cài đặt)|không phải/i.test(l) ? '' : /chủ hộ|góp vốn/i.test(l) ? 'chu' : /người nhà/i.test(l) ? 'nha' : /mượn|\bvay\b/i.test(l) ? 'vay' : /khách hàng/i.test(l) ? 'khach' : /nhà cung cấp/i.test(l) ? 'ncc' : /người làm|nhân viên/i.test(l) || viecTu(l) ? 'lam' : ''; };
const viecTu = l => VAI.find(v => String(l || '').toLowerCase().includes(v)) || '';
const loaiTu = n => n.vai === 'xoa' ? 'Chờ hỏi: người này là ai' : TEN_VAI[n.vai] + (n.viec && (n.vai === 'nha' || n.vai === 'lam') ? ', ' + n.viec : '');
const khoaNguoi = g => ruotTen(tenThat(g));
const coKhoa = (n, k) => n.goc.some(t => ruotTen(t) === k);
/** Mã lương đổi theo thời gian: "CP23; từ 08/2026: CP02" */
function maTheoNgay(s, ngay) {
  let ra = ''; for (const p of String(s || '').split(';')) { const m = p.match(/từ\s*(\d{1,2})\/(\d{4})\s*:?\s*(.+)/i); if (!m) ra = gon(p); else if (ngay.slice(0, 7) >= m[2] + '-' + m[1].padStart(2, '0')) ra = gon(m[3]); }
  return ra;
}
/** Nội dung còn lại sau khi bỏ tên hai bên, mã số và câu chuyển tiền: để biết có trái với vai đã khai không. Cụm hai chữ bỏ trước, vì tên người có chữ VĂN, TÚ làm VAN CHUYEN, VAT TU mất một nửa */
const conLai = (g, ho, bo) => ghiThem({ ...g, nd: g.nd.replace(/\bHOA DON SO\b/g, 'HOA DON').replace(/\b(VAN CHUYEN|VAN TAI|VAT TU|HANG HOA(?! DON)|TIEN XE(?! TAI))\b/g, t => bo.source.includes(t) ? ' ' : t) }, ho, false).replace(bo, ' ').replace(/ +/g, ' ').trim();
/** Khách hay viết dính việc với số (12345TRA NO, MUON5TR, 123TRANO5): tách chữ khỏi số để không bỏ sót. Mã ngân hàng sinh ra có từ ba cụm chữ xen số trở lên, như 123A45678BC9D, thì giữ nguyên, trừ khi có chữ chỉ việc */
const CHU_VIEC = /^(TRA|LAI|VAY|COC|MUON|NHAM|CHUYEN|HOAN|HUI|LUONG|MUA|BAN|GOP|UNG|TAM|CHO|THUE|PHAT|THUONG|MUNG|DAT|TIEN|NOP|RUT|GOC|GUI|DONG|THANHTOAN|HOC|PHI)/;
const TU_VIEC = /^(VAY|COC|HUI|NO|TRA|LAI|MUON|NHAM|LUONG|GOC|GOP|UNG|HOAN|THUE|PHAT|MUA|BAN)$/;
/** Hai tiếng Việt trở lên viết liền: SUAXE, DAMCUOI */
const NHIEU_TIENG = /^((NGH|NG|NH|TR|TH|CH|KH|GI|GH|PH|QU|[BCDGHKLMNPRSTVX])[AEIOUY]{1,3}(NG|NH|CH|[CMNPT])?){2,}$/;
const CHU_MA = /^(FT|CT|TT|CK|QR|VQR|ICBVC|ICBVVNVX|VNVX|ASCB|MBVCB|BFTVG|DQH|FMUC|BCIN|IBFT|NAPAS|VND|TR|TRIEU|NGAN|KG|TAN|KOVQR)$/;
const LIEN = [['CHUYENTIEN', 'CHUYEN TIEN'], ['CHUYENKHOAN', 'CHUYEN KHOAN'], ['CHUYENNHAM', 'CHUYEN NHAM'], ['THANHTOAN', 'THANH TOAN'], ['VANCHUYEN', 'VAN CHUYEN'], ['TIENHANG', 'TIEN HANG'], ['MUAHANG', 'MUA HANG'], ['HOADON', 'HOA DON'], ['HOANTIEN', 'HOAN TIEN'], ['TRATIEN', 'TRA TIEN'], ['TRANO', 'TRA NO'], ['TRALAI', 'TRA LAI'], ['DATCOC', 'DAT COC'], ['TIENCOC', 'TIEN COC'], ['VAYTIEN', 'VAY TIEN'], ['MUONTIEN', 'MUON TIEN'], ['CHOMUON', 'CHO MUON'], ['CHOVAY', 'CHO VAY'], ['GOPVON', 'GOP VON'], ['TIENLAI', 'TIEN LAI']];
const tachDinh = s0 => {
  // bỏ mã ngân hàng đã biết trước, rồi mọi dấu ngăn thành dấu cách (VAY:5TR, 5TR/VAY)
  let s = boDau(s0).replace(/\bKOVQR(\d[A-Z0-9-]*|\s+[A-Z0-9-]+)/g, ' ').replace(/\b\d+(ASCB|ICBVC|WDKVIC|BFTVG)[A-Z0-9]*/g, ' ').replace(/\b(610[A-Z]|999B)[A-Z0-9]{12}\b/g, ' ').replace(/[^A-Z0-9\s;-]+/g, ' ').replace(/[;-]/g, ' $& ').replace(/[A-Z0-9]*\d[A-Z0-9]*/g, t => {
    const c = t.match(/[A-Z]+/g) || []; if (!c.length) return t;
    const ma = c.length > 2, ra = c.filter(x => ma ? TU_VIEC.test(x) || x.length > 3 && (CHU_VIEC.test(x) || NHIEU_TIENG.test(x)) : x.length > 1 && /[AEIOUY]|^(DC|SN|HP|BH)$/.test(x) && !CHU_MA.test(x));
    return ra.length ? t.replace(/[A-Z]+/g, x => ra.includes(x) ? ' ' + x + ' ' : x) : t;
  });
  for (const [a, b] of LIEN) s = s.replace(new RegExp('\\b' + a, 'g'), b + ' ').replace(new RegExp(a + '\\b', 'g'), ' ' + b);
  return s.replace(/ +/g, ' ').trim();
};
/** Chữ quen trong chuyện mua bán: còn chữ khác thì để chị xem */
const CHUNG = 'TRA TIEN|GUI TIEN|TIEN|TRA|GUI|THANG|DOT|LAN|HOA DON SO|HD SO|HDON SO|DON SO|HD|HDON|NGAY|CONG NO|CONG TY|CTY|TNHH|THEO|(?<!TIEN )CUA|VA|PO|INV|INVOICE|VND|EM|ANH|CHI';
const CHU_BAN = new RegExp('\\b(' + CHUNG + '|VAN CHUYEN|VAN TAI|HANG HOA|TIEN XE(?! TAI)|CUOC XE|MUA HANG|MUA TOM|HANG|KH|CUOC|VC|TOM GIONG|TOM|GIONG|PAYMENT|FOR)\\b', 'g');
const CHU_MUA = new RegExp('\\b(' + CHUNG + '|HANG HOA|SUA XE|PHU TUNG XE|PHU TUNG|LOP XE|VO XE|VAT TU|VAT LIEU|MUA|HANG|NCC|XANG DAU|XANG|DAU DO|DAU|THAY NHOT|NHOT|THIT|RAU|GAO|BAO GIA|DON HANG)\\b', 'g');
/** Cách ghi theo vai chị đã khai. Trả {ma, km, dg, vang} hoặc null khi vai không nói được khoản này là gì; vang là lý do phải xem */
function theoVai(n, g0, ho) {
  const g = { ...g0, nd: tachDinh(g0.nd) }, nd = ruotND(g, ho), hdon = /\bHOA DON\b/.test(nd), an = /\b(TIEN|CHI PHI|TT|THANH TOAN) (AN|COM|NHAU|BIA|NUOC)\b|\bAN (UONG|SANG|TRUA|TOI)\b/.test(nd), la = s => s ? TRAI_VAI : '', rieng = /\bTIEN (LAI|VAY|HUI|COC|THUE)\b/.test(nd) || SANG_QUAN.test(nd);
  if (n.vai === 'vay') { const v = la(an || hdon || SANG_QUAN.test(nd) || conLai(g, ho, /\b(CHO|MUON|VAY|NO|TRA|GOC|HET|DU|THANG|LAN|DOT|LAI TIEN)\b/g)); return g.co ? { ma: 'VAY', dg: 'Mượn tiền ngoài', vang: /\bTRA\b/.test(nd) ? la(1) : v } : { ma: 'TRAVAY', dg: 'Trả tiền mượn cá nhân', vang: /\bLAI\b/.test(nd) ? 'Có nhắc lãi: tách phần gốc, phần lãi' : v }; }
  if (n.vai === 'khach') return g.co ? { ma: 'BH', dg: 'Thu tiền bán hàng', vang: nghiNgo(g, { ma: 'BH' }, ho) || la(an && !ho.khachLe || rieng || /\bNHAM\b|TRA NO|TRA LAI|\bTRA HANG\b|\bNOP TIEN\b|\bBAN (XE|MAY|NHA|DAT|DO)\b|\bHUI\b/.test(nd) || conLai(g, ho, CHU_BAN)) } : { ma: '', vang: 'Chuyển tiền cho khách hàng: trả lại tiền, hay mua hàng của họ' };
  if (n.vai === 'ncc') { if (g.co) return { ma: 'NCCTL', dg: 'NCC hoàn trả tiền', vang: 'Nhà cung cấp chuyển vào: hoàn tiền, hay khoản khác' }; const v = nghiNgo(g, { ma: 'NCC' }, ho); return { ma: 'NCC', dg: XANG.test(nd) || /\bXANG\b/.test(nd) ? 'Thanh toán tiền dầu' : 'Trả tiền nhà cung cấp', vang: v && !/không ghi mua gì/.test(v) ? v : la(an || rieng || /\bDO DAU\b|TRA NO|TRA LAI/.test(nd) || conLai(g, ho, CHU_MUA)) }; }
  if (n.vai === 'lam') return g.co ? { ma: 'HU', dg: 'Người làm trả lại tiền thanh toán thừa', nv: n.ten, vang: 'Người làm chuyển vào: trả lại tiền, hay khoản khác' } : { ma: 'CP', km: 'CP02', dg: n.viec ? 'Thanh toán tiền thuê ' + n.viec : 'Thanh toán tiền công', vang: la(an || hdon || rieng || conLai(g, ho, /\b(LUONG|CONG|THANG|NHA BEP|BEP|TAI XE|TAI|TX|TAP VU|KE TOAN|KT)\b/g)) };
  return null;
}
const SANG_QUAN = /(?<!\bAN )\bSANG (LAI )?(QUAN|TIEM|NHUONG|CUA HANG)\b/;
const TRAI_VAI = 'Nội dung ghi việc khác với vai đã khai trong Sổ người quen: kiểm lại';
/** Gộp danh mục chính với tệp bổ sung của hộ, rút ra chủ hộ, người nhà, vai, câu còn chờ và mức tiền khách lẻ. Không có danh mục thì trả null, app chạy như cũ */
function dungDM(h) {
  const m = h.danhMuc || {}, tep = !!(m.chinh || m.bo), so = h.nguoi || []; if (!tep && !so.length) return null;
  const chinh = m.chinh || [], laCat = d => /^cài đặt\s*:/i.test(d.loai), ds = chinh.map(d => ({ ...d })), cat = (m.bo || []).filter(laCat);
  for (const b of (m.bo || []).filter(d => !laCat(d))) { const c = ds.find(d => chuSo(d.ten) === chuSo(b.ten)); if (c) Object.assign(c, { loai: b.loai || c.loai, mst: b.mst || c.mst }); else ds.push({ ...b }); }
  // điều chị khai trong Sổ người quen đứng trên danh mục
  for (const n of so) {
    const ks = n.goc.map(ruotTen), t = chuSo(n.ten), c = t && ds.find(d => !d.so && chuSo(d.ten) === t) || ds.find(d => !d.so && ks.includes(ruotTen(d.ten))), cu = !c && t && chinh.find(d => chuSo(d.ten) === t), x = c || { ma: '', ten: n.ten, loai: cu ? cu.loai : '', mst: cu ? cu.mst : '' };
    for (let i = ds.length - 1; i >= 0; i--) if (ds[i] !== x && !ds[i].so && ks.includes(ruotTen(ds[i].ten))) ds.splice(i, 1);
    if (!c) ds.push(x); Object.assign(x, { ten: n.ten || x.ten || n.goc[0] || '', mst: n.mst || x.mst, goc: ks, so: n }); if (n.vai) x.loai = loaiTu(n);
  }
  const gt = re => { const d = cat.find(d => re.test(d.ten)); return d ? gon(d.loai.split(':').slice(1).join(':')) : ''; }, luong = {};
  for (const v of VAI) luong[v] = gt(new RegExp('^mã lương ' + v, 'i')); luong[''] = gt(/^mã lương$/i);
  let chu = ds.filter(d => d.so && d.so.vai === 'chu'); if (chu.length !== 1) chu = ds.filter(d => /góp vốn|chủ hộ/i.test(d.loai));
  return { ds, chu: chu.length === 1 ? chu[0] : null, luong, nguong: soNguyen(gt(/^khách lẻ dưới/i)), du: chinh.length > 0, tep };
}
/** Danh mục đứng trước, đối tượng trong tệp mẫu chỉ bù tên còn thiếu */
const doiTuongCua = h => { const c = dungDM(h), a = c ? c.ds.filter(d => !/^chờ hỏi/i.test(d.loai)) : [], co = new Set(a.map(d => chuSo(d.ten))); return a.concat((h.doiTuong || []).filter(d => !co.has(chuSo(d.ten)))); };
/** Phiếu tiền mặt ghi tên người này: đủ tên, hoặc hai chữ cuối */
const coTen = (nd, d) => { const t = boDau(d.ten).trim().split(/\s+/); return (' ' + nd + ' ').includes(' ' + t.slice(-2).join(' ') + ' '); };
/** Bỏ phần ngân hàng tự ghi, mã QR, tên người gửi, tên hộ, câu chuyển tiền, trả tiền ăn. Còn chữ nào là khách có ghi việc riêng, không được tự bỏ qua */
const HAI_TIENG = /^N(GH|G|H)?[AEIOUY]{1,3}(NG|NH|CH|[CMNPT])?(NGH|NG|NH|TR|TH|CH|KH|GI|GH|PH|QU|[BCDGHKLMNPRSTVX])?[AEIOUY]{1,3}(NG|NH|CH|[CMNPT])?$/;
function ghiThem(g, ho, nop) {
  let s = ' ' + boDau(g.nd).replace(/(\d)[.;]+(?=[A-Z])/g, '$1 ').replace(/([A-Z])[.;]+(?=\d)/g, '$1 ').replace(/\b(?:CT )?TU \S*\d\S* .*? TOI \S*\d\S* .*?(?= TAI |;|$)( TAI [A-Z]+)?/g, ' ').replace(/\bKOVQR\s+[A-Z0-9-]+/g, ' ').replace(/\S*\d\S*/g, ' ').replace(/ DEN HO KINH DOANH [A-Z]+ [A-Z]+(?= *(-|;|$))/g, ' ').replace(/[^A-Z]+/g, ' ') + ' ';
  const ten = new Set((boDau(tenNH(g.ten)) + ' ' + boDau(ho.ten || '')).split(/[^A-Z]+/));
  for (const c of ['CT DEN', 'CT NHANH DI QUA', 'CT NHANH DI', 'CT NHANH', 'CHI PHI AN UONG', 'CHI PHI AN', 'DI QUA', 'THOI GIAN GD', 'THOI GIAN', 'NOI DUNG', 'CHUYEN TIEN', 'CHUYEN KHOAN', 'THANH TOAN', 'HOA DON', 'TIEN AN UONG', 'AN UONG', 'AN SANG', 'AN TRUA', 'AN TOI', 'TIEN AN', 'TIEN COM', 'TIEN NUOC', 'TIEN BIA', 'TIEN NHAU'].concat(nop ? ['NOP TIEN MAT', 'NOP TIEN', 'NOP TM', 'NOP', 'TIEN MAT', 'TAI KHOAN', 'CHU HO'] : [])) s = s.replace(new RegExp(' ' + c + '(?= )', 'g'), ' ');
  // ngân hàng có khi ngắt đôi tên (NGUYE N): bỏ tên theo chữ liền, không kể dấu cách
  for (const t of [tenNH(g.ten), ho.ten || '']) { const c = boDau(t).replace(/[^A-Z]/g, ''); if (c.length > 6) s = s.replace(new RegExp(' ' + c.split('').join(' *') + '(?= )', 'g'), ' '); }
  const con = s.split(/ +/).filter(t => t.length > 1 && !ten.has(t) && !/^(CT|CK|TT|TK|TM|QR|VQR|IBFT|MBVCB|VCB|NAPAS|VIETINBANK|VIETCOMBANK|AGRIBANK|BIDV|TECHCOMBANK|MB|ACB|VAO|DEN|TU|TOI|CHO|QUAN|TIEN|TRUA|SANG)$/.test(t));
  // một cụm chữ liền không nguyên nghĩa là mã QR ngân hàng sinh ra, như ABCDEF
  return con.length === 1 && /^N[A-Z]{5}$/.test(con[0]) && !HAI_TIENG.test(con[0]) ? '' : con.join(' ');
}
const tkLa = (n, g) => { const t = soTK(g); return !!t && !!n.tk && n.tk.length > 0 && !n.tk.includes(t); };
/** Người trong danh mục theo khóa tên; tên viết khác chị đã khai đi trước */
const timNguoi = (c, k) => c.ds.find(x => x.goc && x.goc.includes(k)) || c.ds.find(x => ruotTen(x.ten) === k) || null;
/** Áp danh mục của hộ lên một dòng đã điền. mau = dòng lấy theo tệp mẫu chị điền: không đổi nghiệp vụ, không bỏ vàng */
function theoDM(d, g, ho, mau) {
  const c = ho.dm; if (!c) return d;
  const nd = boDau(g.nd), tNH = tenThat(g), k = ruotTen(tNH), hoi = phaiHoi(g), nguoi = k.length > 3 ? timNguoi(c, k) : null, so = nguoi && nguoi.so, vai = so && TEN_VAI[so.vai] ? so.vai : '', rieng = /^(vay|khach|ncc|lam)$/.test(vai), loai = nguoi ? nguoi.loai : '';
  const tenHo = !!ho.ten && khoaHo(tNH) === khoaHo(ho.ten), laNha = NHA(loai), laChuHo = !!nguoi && nguoi === c.chu, coTM = laTienMat(g), ndT = tachDinh(g.nd), nham = /\bNHAM\b|CHUYENNHAM/.test(ndT);
  const xem = ly => { if (d.tt !== 'xem' || !d.ly || /^(Chưa biết nghiệp vụ|Ghi theo)/.test(d.ly)) d.ly = ly; else if (!d.ly.includes(ly)) d.ly = ly + '. ' + d.ly; d.tt = 'xem'; };
  const ok = ly => { if (mau) return; d.tt = 'ok'; d.ly = (vai ? 'Ghi theo Sổ người quen: ' : 'Ghi theo danh mục: ') + ly; };
  // chủ hộ, người nhà chuyển vào là chủ hộ nộp tiền
  if (g.co && c.chu && (laChuHo || laNha || tenHo) && !coTM && !hoi && d.ma !== 'LAI') {
    if (mau && d.ma !== 'NB') xem('Người nhà chuyển vào: góp ý là chủ hộ nộp, mẫu ghi khác');
    else {
      Object.assign(d, { ma: 'NB', km: '', dg: 'Nộp tiền mặt vào tài khoản ngân hàng', nv: '', hd: '', kt: '', lt: '', doi: 'TM' });
      const ly = nham || (ho.bc && ho.bc.nham.has(k + '|' + g.co)) ? 'Khoản này có ghi chuyển nhầm, trả lại: chờ chị báo cách ghi' : /MUON|\bVAY\b|TRA ?(NO|LAI)\b|(?<![A-Z])HOAN/.test(ndT) ? 'Người nhà chuyển vào nhưng nội dung nhắc mượn, trả: đã ghi chủ hộ nộp, kiểm lại' : tenHo ? 'Tài khoản cùng tên hộ chuyển vào: chủ hộ nộp, hay chuyển giữa hai tài khoản' : (ghiThem({ ...g, nd: ndT }, ho, true) || SANG_QUAN.test(ndT)) ? 'Người nhà chuyển vào, nội dung có ghi việc khác: đã ghi chủ hộ nộp, kiểm lại' : (vai === 'nha' || vai === 'chu') && /\bAN (UONG|SANG|TRUA|TOI)\b|\bTIEN (AN|COM|NHAU|BIA|NUOC)\b|\bHOA DON\b/.test(ndT) ? 'Người nhà chuyển vào nhưng nội dung ghi tiền ăn, hóa đơn: chủ hộ nộp, hay khách trả' : '';
      if (ly) { d.tt = 'ok'; xem(ly); } else ok('chủ hộ nộp tiền');
    }
  }
  if (g.no && nham && (laChuHo || laNha)) { if (!mau) Object.assign(d, { ma: 'CK', km: '', dg: 'Chuyển trả lại', nv: '', hd: '', kt: 'Có', lt: '', doi: '' }); xem('Trả lại tiền chuyển nhầm: đã ghi chi khác, không liên quan kinh doanh, xem lại'); }
  // vai chị khai trong Sổ người quen
  const ngoai = benNgoai(g) && !tkVay(g) && !coTM && !hoi && !nham;
  if (!mau && vai === 'nha' && ngoai && g.co && !c.chu) { Object.assign(d, { ma: 'NB', km: '', ten: '', mst: '', dg: 'Nộp tiền mặt vào tài khoản ngân hàng', nv: '', hd: '', kt: '', lt: '', doi: 'TM' }); xem('Người nhà chuyển vào là chủ hộ nộp: khai thêm chủ hộ là ai trong Sổ người quen'); }
  if (!mau && vai === 'nha' && ngoai && g.no && !d.ma) xem('Chuyển cho người nhà: chủ hộ rút tiền, hay khoản khác');
  if (!mau && rieng && ngoai) {
    const ps = phanLoai(g), p = ps[0], t = theoVai(so, g, ho);
    if (ps.length > 1) xem('Ngân hàng tách nhiều khoản: kiểm lại');
    else if (d.tt === 'ok' && !d.ly) { if (d.ma !== t.ma) xem('Lần trước ghi khác với vai đã khai trong Sổ người quen: kiểm lại'); }
    else if (p.ma && p.ma === t.ma && d.ma === t.ma && !/không ghi mua gì/.test(d.ly)) { if (/\b(HUI|VAY|MUON|COC|NHAM|TRA NO(?! (TIEN )?(MUA|HANG)\b)|TRA LAI|TIEN LAI)\b/.test(ruotND({ ...g, nd: ndT }, ho))) xem(t.vang || TRAI_VAI); /* còn lại: nội dung đã rõ và đúng vai, giữ cách ghi theo nội dung */ }
    else if (!t.ma || (p.ma && p.ma !== t.ma && p.ma !== 'BH' && p.ma !== 'NCC')) xem(t.ma ? 'Nội dung ngân hàng không giống vai đã khai trong Sổ người quen: kiểm lại' : t.vang);
    else { Object.assign(d, { ma: t.ma, km: t.km || '', dg: t.dg, nv: t.nv || '', hd: '', kt: '', lt: '', doi: '', ten: nguoi.ten, mst: nguoi.mst || '' }); if (laCong(d)) { d.nv = d.ten; const kg = kmGanNhat(ho.nho, g, { ma: 'CP', km: 'CP02' }); if (kg) d.km = kg.km; } if (t.vang) { d.tt = 'ok'; xem(t.vang); } else ok(TEN_VAI[vai].toLowerCase()); }
  }
  if (!mau && rieng && tenHo && d.tt === 'ok') xem('Tài khoản cùng tên hộ: chuyển giữa hai tài khoản, hay khoản khác');
  if (!mau && rieng && nham && d.tt === 'ok') xem('Nội dung ghi chuyển nhầm: kiểm nghiệp vụ');
  // nộp, rút đều ghi tên chủ hộ
  if (d.ma === 'NB' && c.chu) {
    Object.assign(d, { ten: c.chu.ten, mst: c.chu.mst || '', nv: '' });
    if (coTM && !hoi) {
      const ben = benNgoai(g) && !/TIEN MAT|VANG TIEN TE/.test(boDau(tNH)), nha = c.ds.filter(x => x === c.chu || NHA(x.loai)).some(x => coTen(nd.replace(/[^A-Z ]+/g, ' ').replace(/\s+/g, ' '), x)) || /\bCHU (HO|TAI KHOAN|TK)\b/.test(nd);
      const la = nd.replace(/\b(NOP|RUT|TIEN|MAT|VAO|VE|TU|TK|TAI KHOAN|NT|RT|TM|QUY|NGAN HANG)\b|[^A-Z]/g, '');
      if (ben && !laChuHo) xem('Ghi tiền mặt nhưng chuyển cho người khác: kiểm nghiệp vụ');
      else if (!nha && la) xem('Người nộp hoặc rút không phải chủ hộ, người nhà đã báo: kiểm lại');
      else if (!tienMatLa(g)) ok(g.no ? 'chủ hộ rút tiền' : 'chủ hộ nộp tiền');
    }
  }
  // tiền công ghi theo vai trong danh mục
  if (g.no && d.ma === 'CP' && (/^CP(02|23)$/.test(d.km) || /^Thanh toán tiền (công|thuê (nhà bếp|tài xế|tạp vụ|kế toán))/.test(d.dg))) {
    const v = viecTu(loai), trong = vaiTrong(nd), vai = v || trong;
    if (v) { const m = 'Thanh toán tiền thuê ' + v; if (!d.dg.startsWith(m)) { if (mau) xem('Danh mục ghi người này là ' + v + ', mẫu ghi khác'); d.dg = m; } d.ten = nguoi.ten; d.nv = nguoi.ten; }
    const ma = maTheoNgay(c.luong[vai] || c.luong[''], g.ngay);
    if (/^CP\d+$/i.test(ma)) d.km = ma.toUpperCase(); else if (ma) xem('Mã lương chưa chốt CP02 hay CP23');
    if (v && trong && trong !== v) xem('Nội dung ghi ' + trong + ', danh mục ghi ' + v);
    if (!v && c.du) xem(nguoi ? 'Danh mục chưa ghi vai người này: kiểm khoản mục, diễn giải' : 'Người này chưa có trong danh mục: kiểm tên và vai');
  }
  if (d.ma === 'HU' && !mau && /tài xế/i.test(loai)) d.dg = d.dg.replace(/^Người làm trả lại/, 'Tài xế trả lại');
  // khách lẻ theo mức tiền riêng của hộ
  if (c.nguong && g.co && d.ma !== 'NB' && d.ma !== 'LAI' && !rieng) {
    if (g.co >= c.nguong) xem('Từ ' + tien(c.nguong) + ' trở lên, không phải chủ hộ nộp: kiểm nghiệp vụ');
    else if (!mau && !hoi && (!d.ma || laVi(g) || d.ly === 'Khách lẻ chuyển khoản' || (d.ly === 'Nội dung ghi tiền vận chuyển' && !/VAN CHUYEN/.test(nd.split(boDau(tNH)).join('|')))) && (laVi(g) || !khongPhaiKhachLe(g, ho))) { Object.assign(d, { ma: 'BH', km: '', ten: 'Bán cho người tiêu dùng', mst: '', dg: 'Khách hàng thanh toán hóa đơn', nv: '', hd: '', kt: '' });
      const quen = ho.bc && ho.bc.nhan && k && ho.bc.nhan.has(k);
      if (!laVi(g) && (quen || ghiThem(g, ho))) { d.tt = 'ok'; xem(quen ? 'Người này có nhận tiền của hộ trong kỳ: khách trả, hay trả lại tiền' : 'Nội dung ghi việc khác, chưa chắc khách trả hóa đơn: kiểm nghiệp vụ'); }
      else ok('khách trả dưới ' + tien(c.nguong)); }
    else if (!mau && d.ma === 'BH' && d.tt === 'ok' && !laVi(g) && (khongPhaiKhachLe(g, ho) || /\b(BAN (XE|MAY|NHA|DAT|DO|TU|PHE LIEU)|THANH LY|THANHLY|LUONG|HUI|THUE)\b/.test(ghiThem(g, ho)))) xem('Không giống tiền khách trả hóa đơn: kiểm nghiệp vụ');
    else if (!mau && d.ma === 'BH' && d.tt === 'ok') d.dg = 'Khách hàng thanh toán hóa đơn';
    else if (!d.ma && !hoi) xem('Không giống tiền khách trả hóa đơn: kiểm nghiệp vụ');
  }
  // câu còn chờ chị trả lời
  const cho = loai.match(/^chờ hỏi( tiền vào| tiền ra)?\s*:\s*(.+)/i);
  if (cho && (!cho[1] || /vào/i.test(cho[1]) === !!g.co)) xem('Chờ chị trả lời: ' + cho[2]);
  // tên viết tắt trên sổ ngân hàng: ghi tên chị đã khai
  if (so && d.ma !== 'NB' && d.ma !== 'THUE' && benNgoai(g) && !tkVay(g) && d.ten !== 'Bán cho người tiêu dùng' && d.km !== 'CP12' && !(mau && d.ten)) { if (d.nv && d.nv === d.ten) d.nv = nguoi.ten; d.ten = nguoi.ten; d.mst = nguoi.mst || ''; }
  // trùng tên nhưng số tài khoản lạ: có thể là người khác
  if (!mau && vai && d.tt === 'ok' && !coTM && !LA_CTY.test(boDau(tNH)) && tkLa(so, g)) xem('Trùng tên nhưng số tài khoản khác lần trước: kiểm đúng người');
  // tên và mã số thuế theo danh mục
  // hai người cùng tên ghi sổ: lấy đúng người trên sổ ngân hàng, không lấy theo tên
  const cung = x => ruotTen(x.ten) === ruotTen(d.ten), x = d.ten && (so && cung(nguoi) ? nguoi : c.ds.find(cung));
  if (x && x === nguoi && d.ma !== 'NB' && !so?.mst) { if (so && c.ds.some(y => y !== x && y.mst && y.mst !== x.mst && cung(y))) { if (!mau && !x.mst) d.mst = ''; xem('Trùng tên ghi sổ với người khác có mã số thuế: kiểm đúng người'); } }
  if (x) { const nv = d.nv === d.ten; d.ten = x.ten; if (x.mst) { if (mau && d.mst && String(d.mst) !== x.mst) xem('Mã số thuế trong mẫu khác danh mục'); d.mst = x.mst; } if (nv) d.nv = x.ten; }
  else if (c.du && d.ten && d.tt === 'ok' && d.ten !== 'Bán cho người tiêu dùng' && boDau(d.ten) === d.ten.toUpperCase()) xem('Tên này chưa có trong danh mục: kiểm tên đủ dấu, mã số thuế');
  return d;
}
/** Điền các dòng cho một giao dịch */
function dienDong(g, i, ho) {
  const nh = ho.doiTuong.find(d => /NGAN HANG/.test(boDau(d.ten)) && /CONG THUONG|VIETINBANK/.test(boDau(d.ten)));
  return phanLoai(g).map(p => {
    const d = { g: i, st: p.st, ma: p.ma, km: p.km, ten: '', mst: '', dg: '', nv: '', hd: '', kt: '', lt: '', doi: p.ma === 'NB' ? 'TM' : '', k: khoaNho(g, p), tt: 'ok', ly: '' };
    const hoi = phaiHoi(g), n = hoi ? null : traNho(ho.nho, g, d.k), tNH = tenThat(g);
    if (n) {
      if (laNH(p)) { d.ten = nh ? nh.ten : n.v.ten; d.mst = nh ? nh.mst : n.v.mst; d.dg = p.km === 'CP16' && !n.hop ? dgPhi(g, n.v.dg) : n.v.dg; }
      else { for (const c of VET) if (n.v[c]) d[c] = n.v[c]; if (!n.v.km && n.v.ma !== p.ma) d.km = ''; d.dg = doiThang(n.v.dg, n.v.ngay, g.ngay); if (d.ma !== 'NB') d.doi = '';
        if (!n.chac) { d.tt = 'xem'; d.ly = 'Tháng trước ghi ' + n.nhieu + ' kiểu khác nhau'; }
        else if (!p.ma && !n.hop) { d.tt = 'xem'; d.ly = 'Nội dung chuyển khoản khác lần trước'; }
        else if (/quý|năm \d/i.test(n.v.dg)) { d.tt = 'xem'; d.ly = 'Diễn giải có nhắc quý hoặc năm'; } }
    } else if (laNH(p)) { d.ten = nh ? nh.ten : 'Ngân hàng TMCP Công Thương Việt Nam'; d.mst = nh ? nh.mst : ''; d.dg = p.km === 'CP16' ? dgPhi(g) : DG[p.km] || DG[p.ma]; }
    else {
      const khai = ho.dm && p.ma !== 'NB' && ruotTen(tNH).length > 3 ? ho.dm.ds.find(x => x.so && x.goc.includes(ruotTen(tNH))) : null;
      const dt = khai || (/EPASS/.test(boDau(tNH)) ? (ho.doiTuong.find(x => /GIAO THONG SO/.test(boDau(x.ten))) || { ten: 'CÔNG TY CỔ PHẦN GIAO THÔNG SỐ VIỆT NAM', mst: '0109266456' }) : timDoiTuong(tNH, ho.doiTuong) || (p.ma === 'NB' ? (laTienMat(g) && chuHo(ho, tNH)) || nguoiRut(g, ho.doiTuong) : timGan(g, ho.doiTuong))), gan = !!dt && !khai && !timDoiTuong(tNH, ho.doiTuong) && !/EPASS/.test(boDau(tNH));
      d.ten = dt ? dt.ten : tNH; d.mst = dt ? dt.mst || '' : '';
      d.dg = p.ma === 'NB' ? (g.no ? 'Rút tiền ngân hàng về nhập quỹ' : 'Nộp tiền mặt vào tài khoản ngân hàng') : /EPASS/.test(boDau(tNH)) ? 'Trả phí cước đường bộ (Nộp vào tài khoản Epass)' : p.km === 'CP02' ? dgCong(boDau(g.nd), ho) : p.ma === 'NCC' && XANG.test(boDau(g.nd + ' ' + tNH)) ? 'Thanh toán tiền dầu' : p.ma === 'TK' && /BOI THUONG|BAO HIEM|BAO VIET/.test(boDau(g.nd + ' ' + tNH)) ? 'Thu tiền bồi thường' : DG[p.km] || DG[p.ma] || '';
      const y = hoi ? null : goiY(g, p, dt, ho);
      if (!p.ma) { d.tt = 'xem'; d.ly = 'Chưa biết nghiệp vụ'; } else d.ly = 'Ghi theo cách chung, tên lấy theo ' + (khai ? 'Sổ người quen' : 'sổ ngân hàng'); // nghiệp vụ đã rõ theo nội dung sổ: không bắt xem lại
      if (gan && p.ma === 'NB' && laTienMat(g)) { d.tt = 'xem'; d.ly = 'Tiền mặt: điền tên chủ hộ như mẫu, kiểm lại'; }
      else if (gan) { d.tt = 'xem'; d.ly = 'Tên ngân hàng ghi là “' + tNH + '”: kiểm đúng người'; }
      if (y) { Object.assign(d, { km: '' }, y); d.tt = 'xem'; d.doi = y.ma === 'NB' ? 'TM' : ''; if (d.dg === 'Thu lãi') { d.ten = nh ? nh.ten : 'Ngân hàng TMCP Công Thương Việt Nam'; d.mst = nh ? nh.mst : ''; } }
    }
    const kg = kmGanNhat(ho.nho, g, !p.ma && d.km === 'CP02' ? { ma: 'CP', km: 'CP02' } : p); if (kg && d.ma === 'CP' && !/kế toán/i.test(d.dg) && (!n || kg.th >= n.v.ngay.slice(0, 7) || !d.km)) d.km = kg.km;
    if (!p.ma && !n && g.co && ho.khachLe && khongPhaiKhachLe(g, ho)) { d.tt = 'xem'; d.ly = 'Không giống tiền khách mua hàng: kiểm nghiệp vụ'; }
    else if (!p.ma && !n && g.co && ho.khachLe) { d.ma = 'BH'; d.ten = 'Bán cho người tiêu dùng'; d.mst = ''; d.dg = 'Thu tiền bán hàng'; d.tt = 'ok'; d.ly = 'Khách lẻ chuyển khoản'; }
    if (laVi(g) && p.ma === 'BH' && !n) Object.assign(d, { ten: 'Bán cho người tiêu dùng', mst: '', dg: 'Thu tiền bán hàng', hd: '' });
    const ngo = p.ma && !hoi && !(n && n.hop && n.chac) ? nghiNgo(g, p, ho) : '';
    const nd = boDau(g.nd), xem = ly => { d.tt = 'xem'; d.ly = ly; };
    if (hoi && g.no && /^86\d{10}$/.test(soTK(g))) { d.ma = 'TRAVAY'; d.km = ''; d.ten = nh ? nh.ten : 'Ngân hàng TMCP Công Thương Việt Nam'; d.mst = nh ? nh.mst : ''; d.dg = 'Thu gốc (Đóng TK)'; xem('Đóng tài khoản vay: kiểm phần gốc và lãi'); }
    else if (hoi) { d.ma = ''; d.dg = g.nd.slice(0, 150); xem(hoi); }
    if (d.ma === 'THUE') { d.lt = ''; if (!d.ten) d.ten = 'Kho bạc Nhà nước'; d.dg = 'Nộp thuế'; xem('Nộp thuế: chọn loại thuế, ghi kỳ'); }
    if (d.ma === 'NB') {
      const c = boDau(d.dg); if (!c || (g.no ? /NOP/ : /RUT/).test(c)) d.dg = g.no ? 'Rút tiền ngân hàng về nhập quỹ' : 'Nộp tiền mặt vào tài khoản ngân hàng';
      if (laTienMat(g) && tienMatLa(g) && !(n && n.hop && n.chac)) xem('Nộp hoặc rút tiền mặt nhưng nội dung nhắc việc khác: kiểm nghiệp vụ');
      if (!laTienMat(g)) xem(/[Cc]hủ hộ/.test(d.ly) ? d.ly + ': tiền về quỹ, hay khoản khác' : 'Chuyển khoản, không phải nộp hay rút tiền mặt: kiểm nghiệp vụ');
    }
    if (d.ma === 'CP' && (d.km === 'CP23' || d.km === 'CP02') && /DO DAU|XANG|DAU DIEZEN/.test(nd)) xem('Nội dung có tiền dầu: kiểm khoản mục');
    else if (d.ma === 'CP' && (d.km === 'CP23' || d.km === 'CP02') && /\bPHI XE\b/.test(nd)) xem('Nội dung có phí xe: kiểm khoản mục');
    if (d.km === 'CP12' && /GOC/.test(nd) && !/THU GOC/.test(nd) && p.st === (g.no || g.co)) xem('Có cả gốc lẫn lãi: tách hoặc kiểm lại');
    if (d.ma === 'TRAVAY' && /DONG (TK|TAI KHOAN) VAY/.test(nd) && !/GOC/.test(nd)) xem('Đóng khoản vay: kiểm phần gốc và lãi');
    if (d.ma === 'TK' && !p.ma && /CHUYEN (TIEN|KHOAN)$/.test(vetND(g.nd))) xem('Nội dung không nói tiền gì');
    if (ngo && d.tt !== 'xem') xem(ngo);
    // diễn giải nhớ từ tháng trước mà khách để trống
    if (!d.dg) d.dg = DG[d.km] || DG[d.ma] || g.nd.slice(0, 150);
    if (!d.nv && laCong(d)) d.nv = d.ten;
    if (!d.mst && d.ten) { const x = nh && chuSo(nh.ten) === chuSo(d.ten) ? nh : ho.doiTuong.find(x => x.ten === d.ten); if (x) d.mst = x.mst || ''; }
    if (d.nv && d.nv !== d.ten && chuSo(d.nv) === chuSo(d.ten)) d.nv = d.ten;
    theoDM(d, g, ho);
    const md = hdKt(d); if (!d.hd) d.hd = md.hd; if (!d.kt) d.kt = md.kt;
    return d;
  });
}
/** Điểm giống giữa một giao dịch và một dòng chị điền (đã cùng ngày, cùng tiền) */
function diemGhep(g, p, r) {
  const a = ruotTen(tenThat(g)), b = ruotTen(r.ten), x = vetND(r.dg), y = vetND(g.nd); let s = 0;
  if (r.ref && chuSo(r.ref) === chuSo(g.ref)) s += 16;
  if (a.length > 3 && b.length > 3 && (a === b || (Math.min(a.length, b.length) >= 8 && (a.startsWith(b) || b.startsWith(a))))) s += 8;
  if (p.ma && p.ma === r.ma) s += 4;
  if (x.length > 5 && (y.includes(x) || x.includes(y) && y.length > 5)) s += 2;
  if ((r.tc === 'Chi') === !!g.no) s += 1;
  return s;
}
/** Dòng chị ghi ngược chiều tiền so với sổ ngân hàng. Nộp, rút quỹ xét theo diễn giải, các khoản khác xét theo cột Thu/Chi */
const nguocChieu = (g, r) => { const c = boDau(r.dg); return r.ma === 'NB' ? (g.no ? /NOP TIEN/.test(c) && !/RUT TIEN/.test(c) : /RUT TIEN/.test(c) && !/NOP TIEN/.test(c)) : !!r.tc && (boDau(r.tc) === 'CHI') !== !!g.no; };
/** Ghép sổ phụ với các dòng đã điền tay trong mẫu để học. Nhiều dòng cùng ngày cùng tiền: ghép theo số tham chiếu, tên, nghiệp vụ; còn phân vân thì đánh dấu mo */
/** Mã riêng của một dòng giao dịch trong sổ nhớ: cùng người, cùng ngày hai khoản vẫn phân biệt được */
const maGd = (g, st) => [g.ngay, chuSo(g.ref || ''), g.no, g.co, g.du, st].join('|');
function ghepHoc(ky, daDien) {
  const trong = daDien.filter(r => r.ngay >= ky.tu && r.ngay <= ky.den), nhom = {}, ra = []; let n = 0, c = 0;
  const o = (ngay, st) => nhom[ngay + '|' + st] = nhom[ngay + '|' + st] || { P: [], R: [] };
  ky.gd.forEach((g, i) => { for (const p of phanLoai(g)) { n++; o(g.ngay, p.st).P.push({ g, i, p }); } });
  trong.forEach(r => o(r.ngay, r.st).R.push(r));
  const kR = r => [r.ma, r.km, chuSo(r.ten), r.dg, r.nv, r.hd, r.kt].join('|'), kP = e => chuSo(e.g.ten) + '|' + chuSo(e.g.nd) + '|' + e.p.ma + e.p.km;
  for (const { P, R } of Object.values(nhom)) {
    const cap = P.flatMap(e => R.map(r => ({ e, r, s: diemGhep(e.g, e.p, r) }))), xong = new Set();
    for (const muc of Array.from(new Set(cap.map(x => x.s))).sort((a, b) => b - a)) {
      const lop = cap.filter(x => x.s === muc && !xong.has(x.e) && !xong.has(x.r));
      for (const x of lop) {
        if (xong.has(x.e) || xong.has(x.r)) continue; xong.add(x.e); xong.add(x.r); c++;
        const { e, r } = x, mo = lop.some(v => (v.e === e && kR(v.r) !== kR(r)) || (v.r === r && kP(v.e) !== kP(e) && lop.some(u => u.e === v.e && kR(u.r) !== kR(r))));
        // mẫu thiếu dòng so với sổ mà tên, số tham chiếu không khớp: không biết dòng đó của ai
        const thieu = P.length > R.length && x.s < 8 && P.some(v => kP(v) !== kP(e));
        if (r.ma) ra.push({ i: e.i, p: e.p, r, nguoc: nguocChieu(e.g, r), khong: r.gs === 'Không', mo: mo || thieu, nho: { id: maGd(e.g, e.p.st), mau: true, k: khoaNho(e.g, e.p), nd: vetND(e.g.nd), ngay: e.g.ngay, ma: r.ma, km: r.km, ten: r.ten, mst: r.mst, dg: r.dg, nv: r.nv, hd: r.hd, kt: r.kt, lt: r.lt, doi: r.ma === 'NB' ? 'TM' : '' } });
      }
    }
  }
  ra.sort((a, b) => a.i - b.i);
  return { tong: trong.length, dong: n, khop: c, hoc: ra };
}
/** So hai bản sổ cùng tài khoản: noi[i] = vị trí trong bản cũ của giao dịch mới thứ i (-1 là giao dịch mới), mat = số giao dịch bản mới không có */
function soSo(cu, moi) {
  const noi = moi.map(() => -1), con = new Set(cu.map((g, i) => i));
  for (const kh of [g => g.ref ? [g.ngay, g.no, g.co, chuSo(g.ref)].join('|') : '', g => [g.ngay, g.no, g.co, g.du].join('|'), g => [g.ngay, g.no, g.co, chuSo(g.nd)].join('|')]) {
    const m = {}; for (const i of con) { const k = kh(cu[i]); if (k) (m[k] = m[k] || []).push(i); }
    moi.forEach((g, i) => { if (noi[i] >= 0) return; const l = m[kh(g)]; if (l && l.length) { noi[i] = l.shift(); con.delete(noi[i]); } });
  }
  return { noi, them: noi.filter(i => i < 0).length, mat: con.size };
}
/** Lấy khung mẫu của hộ này cho hộ khác: bỏ sạch đối tượng, nhân viên, hóa đơn, số tài khoản và mọi chữ còn sót của hộ cũ */
function khungSach(buf, tk) {
  const x = moXlsx(ghiMau(buf, [])), { z, to } = x, giu = (ten, loc) => {
    const p = to[ten]; if (!p || !z[p]) return; const b = docTo(x, ten), iT = b.findIndex(r => /^(Mã|Số HĐ|Số hóa đơn)/.test(gon(r[0]))), dau = iT < 0 ? 3 : iT + 1;
    z[p] = maHoa(giaiMa(z[p]).replace(/<row\b[^>]*?(?:\/>|>[\s\S]*?<\/row>)/g, r => { const n = +r.match(/\br="(\d+)"/)[1]; return n <= dau ? r : loc ? loc(r, b[n - 1] || [], n) : ''; }));
  };
  for (const t of ['DoiTuong', 'NhanVien', 'HoaDonConNo']) giu(t);
  // cột: mã, tên, loại, số tài khoản, ngân hàng, số dư
  giu('MaQuyTK', (r, v) => !['TM', 'NH1'].includes(gon(v[0])) ? '' : r.replace(/<c\b([^>]*?)(?:\/>|>[\s\S]*?<\/c>)/g, (c, a) => {
    const i = soCot(a.match(/\br="([A-Z]+)/)[1]), moi = i === 5 ? '0' : gon(v[0]) === 'TM' ? null : i === 1 ? 'Tài khoản ngân hàng' : i === 3 ? tk : i === 4 ? '' : null;
    return moi === null ? c : `<c${a.replace(/ t="[^"]*"/, '')} t="inlineStr"><is><t>${thoat(moi)}</t></is></c>`;
  }));
  // dấu vết của hộ cũ ngoài các ô: đường dẫn thư mục, người tạo, người sửa
  const bo = (f, re) => { if (z[f]) z[f] = maHoa(giaiMa(z[f]).replace(re, (c, a, b) => typeof a === 'string' ? a + b : '')); };
  bo('xl/workbook.xml', /<mc:AlternateContent\b(?:(?!<\/mc:AlternateContent>)[\s\S])*?absPath[\s\S]*?<\/mc:AlternateContent>/g); bo('xl/workbook.xml', /<x15ac:absPath\b[^>]*\/>/g);
  bo('docProps/core.xml', /(<(?:dc:creator|cp:lastModifiedBy|dc:title|dc:subject|dc:description|cp:keywords|cp:category)\b[^>]*>)[^<]*(<\/)/g);
  bo('docProps/app.xml', /(<(?:Company|Manager|HyperlinkBase)>)[^<]*(<\/)/g);
  const ss = 'xl/sharedStrings.xml'; if (z[ss]) {
    const dung = new Set(); for (const f in z) if (/^xl\/worksheets\/[^/]+\.xml$/.test(f)) for (const m of giaiMa(z[f]).matchAll(/<c\b[^>]*\bt="s"[^>]*>\s*<v>(\d+)<\/v>/g)) dung.add(+m[1]);
    let i = 0; z[ss] = maHoa(giaiMa(z[ss]).replace(/<si\b[^>]*?(?:\/>|>[\s\S]*?<\/si>)/g, t => dung.has(i++) ? t : '<si><t></t></si>'));
  }
  return fflate.zipSync(z, { level: 6 }).slice().buffer;
}
/** Dòng xuất ra mẫu Siêu Nhân */
function dongXuat(ky, ho) {
  const q = (ho.quy.find(x => x.so && x.so === ky.tk) || {}).ma || 'NH1';
  const le = d => !d.ma && d.ly === 'Chưa biết nghiệp vụ' && ky.gd[d.g].co, nhieuLe = !ky.khongLe && ky.dong.filter(le).length >= 20;
  return ky.dong.map(d => {
    const g = ky.gd[d.g], o = { ngay: g.ngay, tc: g.no ? 'Chi' : 'Thu', ma: d.ma, quy: q, st: d.st, dg: d.dg, ten: d.ten, mst: d.mst, nv: d.nv, km: d.ma === 'CP' ? d.km : '', lt: d.ma === 'THUE' ? d.lt : '', hd: d.hd, kt: d.kt, ref: g.ref, gs: d.tt === 'xem' ? 'Không' : '' };
    // chưa rõ nghiệp vụ: ghi Chi khác, Thu khác ở dạng nháp để tệp vẫn đủ dòng
    if (!d.ma) { o.ma = g.no ? 'CK' : 'TK'; o.kt = o.kt || (g.no ? 'Có' : ''); o.gs = 'Không'; }
    if (nhieuLe && le(d)) Object.assign(o, { ma: 'BH', hd: '', ten: 'Bán cho người tiêu dùng', mst: '', dg: 'Thu tiền bán hàng' });
    if (d.ma === 'NB') { o.tc = g.no ? 'Thu' : 'Chi'; o.quy = d.doi || 'TM'; o.doi = q; }
    return o;
  });
}
