/* ===== GIAO DIỆN ===== */
const $ = id => document.getElementById(id), e_ = thoat;
let HO = {}, KY = {}, dang = null, chon = -1, locVang = true, hienToi = 200, mauCho = null, khoa = false;

/* ---------- Lưu tại máy ---------- */
let CSDL = null;
const moDB = () => new Promise(r => {
  try {
    const q = indexedDB.open('ghi-so-ngan-hang', 1);
    q.onupgradeneeded = () => { q.result.createObjectStore('ho'); q.result.createObjectStore('ky'); };
    q.onsuccess = () => r(q.result); q.onerror = () => r(null);
  } catch (e) { r(null); }
});
const docKho = t => new Promise(r => {
  if (!CSDL) return r({});
  const o = {}, q = CSDL.transaction(t).objectStore(t).openCursor();
  q.onsuccess = () => { const c = q.result; if (c) { o[c.key] = c.value; c.continue(); } else r(o); };
  q.onerror = () => r({});
});
const khongLuu = () => tin('canh', 'Máy không lưu được phần đang làm. Xuất Excel trước khi đóng cửa sổ.');
/** Ghi một mục; v không có thì xóa mục đó */
function ghiKho(t, k, v) {
  if (!CSDL || khoa) return;
  try { const x = CSDL.transaction(t, 'readwrite'), o = x.objectStore(t); v === undefined ? o.delete(k) : o.put(v, k); x.onabort = khongLuu; } catch (e) { console.error(e); khongLuu(); }
}
const luuKy = k => { k = k || dang; KY[k].luc = Date.now(); ghiKho('ky', k, KY[k]); };
/** Chỉ một cửa sổ được ghi, để hai cửa sổ không đè mất việc của nhau */
const giuCho = cuop => new Promise(ok => {
  if (!navigator.locks) return ok(true);
  navigator.locks.request('ghi-so-ngan-hang', cuop ? { steal: true } : { ifAvailable: true }, l => { ok(!!l); return l && new Promise(() => {}); })
    .catch(e => { if (e.name !== 'AbortError') return ok(true); khoa = true; ve(); });
});

/* ---------- Thông báo ---------- */
function tin(loai, chu, nut) {
  const d = document.createElement('div'), p = document.createElement('p');
  d.className = 'ab-tin' + (loai ? ' ab-' + loai : ''); p.textContent = chu; d.append(p);
  for (const [t, f] of [...(nut || []), ['Đóng', null]]) {
    const b = document.createElement('button'); b.className = 'btn btn-secondary btn-sm'; b.type = 'button'; b.textContent = t;
    b.onclick = () => { d.remove(); if (f) f(); }; d.append(b);
  }
  $('tin').append(d);
}
let henBao;
function bao(s, lui) {
  const b = $('bao'); b.textContent = s; b.hidden = false; clearTimeout(henBao);
  if (lui) { const n = document.createElement('button'); n.type = 'button'; n.className = 'btn btn-secondary btn-sm'; n.textContent = 'Hoàn tác'; n.onclick = () => { b.hidden = true; lui(); }; b.append(n); }
  henBao = setTimeout(() => b.hidden = true, lui ? 8000 : 5000);
}
/** Hộp hỏi nằm cố định trên màn, còn điều kiện thì còn hiện */
function hop(id, chu, nut) {
  const d = $(id); d.hidden = !chu; d.textContent = ''; if (!chu) return;
  const p = document.createElement('p'); p.textContent = chu; d.append(p);
  for (const [t, f] of nut || []) { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn btn-secondary btn-sm'; b.textContent = t; b.onclick = f; d.append(b); }
}
/** Chép lại các dòng sắp đổi để hoàn tác được */
function chup(k, ds) {
  const y = KY[k], cu = ds.map((d, i) => { const b = { ...d }; if (!i) delete b.nhap; return [y.dong.indexOf(d), b]; }), da = y.daSua, x = y.xuat;
  return () => { if (KY[k] !== y) return; cu.forEach(([i, d]) => y.dong[i] = d); y.daSua = da; y.xuat = x; luuKy(k); if (dang === k) { $('oSua').textContent = ''; chon = cu[0][0]; ve(); } bao('Đã trả lại như trước.'); };
}

/* ---------- Nhận tệp ---------- */
const LOI_THA = 'Kéo tệp từ thư mục thả vào khung này, nhiều tệp một lúc cũng được';
let hangDoc = Promise.resolve(), dangDoc = 0;
/** Thả tiếp khi lượt trước chưa đọc xong thì xếp hàng */
function nhanTep(ds) {
  ds = Array.from(ds); if (!ds.length || khoa) return;
  luuDo(); dangDoc++; $('nutChon').disabled = $('nutThem').disabled = true;
  hangDoc = hangDoc.then(() => docTep(ds)).catch(e => { console.error(e); tin('loi', 'App gặp lỗi khi đọc tệp. Tải lại trang rồi thử lại.'); }).then(() => { if (!--dangDoc) $('nutChon').disabled = $('nutThem').disabled = false; });
}
async function docTep(ds) {
  $('tin').textContent = '';
  const so = [], noi = s => { $('tienDo').textContent = s; if (!$('manSoat').hidden) bao(s); };
  for (const f of ds) {
    noi('Đang đọc ' + f.name);
    try {
      const b = await f.arrayBuffer(), dau = String.fromCharCode(...new Uint8Array(b.slice(0, 4)));
      if (dau === '%PDF') so.push(await docPDF(b, (p, n) => { if (n > 20 && p % 5 === 0) noi(`Đang đọc ${f.name}: trang ${p}/${n}`); }));
      else if (dau.startsWith('PK')) {
        const x = moXlsx(b), m = docMau(x);
        const c = !m && docDanhMuc(x);
        if (m) nhanMau(m, b, f.name); else if (c) dmCho.push({ ...c, tep: f.name });
        else {
          let s = null; for (const t in x.to) { s = docSaoKeExcel(docTo(x, t) || []); if (s) break; }
          if (!s) throw new Error('Không nhận ra tệp Excel này. App cần tệp mẫu Mau_ThuChi_HangLoat, danh mục đối tượng hoặc sao kê VietinBank.');
          so.push(s);
        }
      } else throw new Error('Chỉ nhận PDF và Excel .xlsx. Tệp .xls cũ thì mở bằng Excel rồi Lưu thành .xlsx.');
    } catch (e) { console.error(e); tin('loi', f.name + ': ' + (e.message || 'không đọc được')); }
  }
  so.sort((a, b) => a.tu < b.tu ? -1 : 1);
  if (so.length) xemNg = false;
  let dauTien = true; for (const s of so) { nhanSo(s, dauTien); dauTien = false; }
  $('bao').hidden = true; ganDM(); $('tienDo').textContent = LOI_THA;
  apMau(); chon = -1; locVang = true; ve();
  if (mauCho && !$('manSoat').hidden) {
    const ds = Object.values(HO).filter(h => h.mauTen === 'khung tạm' && Object.values(KY).some(y => y.ho === h.tk)), h = HO[KY[dang].ho]; if (!ds.includes(h)) ds.push(h);
    tin('canh', `Tệp mẫu ${mauCho.ten} không ghi số tài khoản ngân hàng nên app chưa biết của hộ nào.`, ds.slice(0, 3).map(h => ['Dùng cho ' + goiHo(h), () => dungMau(h, KY[dang].ho === h.tk ? KY[dang].tk : h.tk)]));
  }
}
/** Nhận tệp mẫu không ghi số tài khoản cho hộ này */
function dungMau(h, tk) {
  const c = mauCho; if (!c) return; mauCho = null; $('tin').textContent = '';
  if (!c.m.quy.some(q => q.so)) c.m.quy = c.m.quy.filter(q => q.ma !== 'NH1').concat({ ma: 'NH1', ten: '', so: tk });
  ganMau(h, c.m, c.b, c.ten); apMau(); chon = -1; ve();
}
/** Mẫu Siêu Nhân cố định nằm sẵn trong app: hộ nào chưa có mẫu riêng thì dùng ngay khung này, ghi số tài khoản của hộ đó */
const KHUNG_MAU = Uint8Array.from(atob('/*KHUNG*/'), c => c.charCodeAt(0)).buffer;
function gan(h) {
  const b = khungSach(KHUNG_MAU, /^\d+$/.test(h.tk) ? h.tk : ''), m = docMau(moXlsx(b));
  Object.assign(h, { quy: m.quy, nghiepVu: m.nghiepVu, khoanMuc: m.khoanMuc, doiTuong: h.doiTuong || [], nhanVien: h.nhanVien || [], daDien: h.daDien || [], mau: b, mauTen: 'khung tạm' }); ghiKho('ho', h.tk, h);
}
const hoCua = tk => Object.values(HO).find(h => h.tk === tk || (h.quy || []).some(q => q.so && q.so === tk));
function ganMau(h, m, b, ten) {
  // thả nhiều tệp mẫu của cùng hộ: giữ các tháng chị đã điền ở tệp trước
  const thang = new Set(m.daDien.map(d => d.ngay.slice(0, 7))), gop = (h.daDien || []).filter(d => !thang.has(d.ngay.slice(0, 7))).concat(m.daDien);
  Object.assign(h, { quy: m.quy, nghiepVu: m.nghiepVu, khoanMuc: m.khoanMuc, doiTuong: m.doiTuong, nhanVien: m.nhanVien.length ? m.nhanVien : h.nhanVien || [], daDien: gop, mau: b, mauTen: ten });
  ghiKho('ho', h.tk, h); moiMau.add(h.tk);
}
/** Danh mục chờ gắn: tìm đúng hộ theo tên, hộ chưa có sổ thì giữ lại tới khi thả sổ */
const dmCho = [];
function ganDM() {
  const con = [], xong = [];
  for (const c of dmCho) {
    const hs = c.so && c.tk ? [hoCua(c.tk)].filter(Boolean) : Object.values(HO).filter(h => khoaHo(c.ho) && khoaHo(h.ten) === khoaHo(c.ho)); if (!hs.length) { con.push(c); continue; }
    if (c.so) { hs.forEach(h => nhapNguoi(h, c.ds)); continue; }
    for (const h of hs) { h.danhMuc = { ...h.danhMuc, [c.bo ? 'bo' : 'chinh']: c.ds }; ghiKho('ho', h.tk, h); moiMau.add(h.tk); }
    xong.push(`${c.ds.length} dòng ${c.bo ? 'danh mục bổ sung' : 'danh mục'} cho ${goiHo(hs[0])}`);
  }
  dmCho.splice(0, dmCho.length, ...con);
  if (xong.length) tin('', `Đã nhận ${xong.join('; ')}.`);
  for (const c of con) tin('canh', `Danh mục ${c.tep} của ${c.ho} chưa dùng được vì app chưa có sổ ngân hàng của hộ này. Thả thêm sổ của hộ đó.`);
}
const moiMau = new Set(), daHoc = [];
function nhanMau(m, b, ten) {
  const so = m.quy.filter(q => q.so).map(q => q.so), cac = Array.from(new Set(so.map(hoCua).filter(Boolean))); let h = cac[0];
  if (!h && so.length) h = HO[so[0]] = { tk: so[0], ten: '', nho: [], khachLe: false };
  // một hộ nhiều tài khoản, sổ thả trước mẫu: gộp về một hộ
  for (const p of cac.slice(1)) {
    for (const k in KY) if (KY[k].ho === p.tk) { KY[k].ho = h.tk; ghiKho('ky', k, KY[k]); }
    h.ten = h.ten || p.ten; h.nho = h.nho.concat(p.nho); h.daDien = (h.daDien || []).concat(p.daDien || []); h.khachLe = h.khachLe || p.khachLe; if (p.danhMuc) h.danhMuc = { ...p.danhMuc, ...h.danhMuc }; if (p.nguoi) h.nguoi = gopNguoi(h.nguoi, p.nguoi); if (hoNg === p.tk) hoNg = h.tk; delete HO[p.tk]; ghiKho('ho', p.tk);
  }
  if (h) ganMau(h, m, b, ten); else mauCho = { m, b, ten };
}
const daLam = y => !!y.dong && !!(y.daSua || y.xuat || y.dong.some(d => d.nhap || d.daXuat));
/** Sổ xuất từ bản app cũ chưa đánh dấu từng dòng */
const danhDauXuat = ky => { for (const y of Object.values(ky)) if (y.xuat && y.dong && !y.dong.some(d => d.daXuat)) y.dong.forEach(d => d.daXuat = true); };
const chiSua = d => !!(d.tay || d.nhap || d.ly === 'Ghi theo dòng cùng người');
const soSua = y => (y.dong || []).filter(chiSua).length;
function nhanSo(s, mo) {
  if (!s.tk) s.tk = 'khong-ro-' + chuSo(s.ten);
  let h = hoCua(s.tk); if (!h) h = HO[s.tk] = { tk: s.tk, ten: '', nho: [], khachLe: false };
  if (s.ten && !h.ten) h.ten = s.ten; ghiKho('ho', h.tk, h);
  const k = s.tk + '|' + s.tu + '|' + s.den, trung = Object.keys(KY).filter(c => KY[c].tk === s.tk && KY[c].tu <= s.den && KY[c].den >= s.tu);
  const c = trung.includes(k) ? k : trung.length === 1 ? trung[0] : null, y = c && KY[c];
  if (y) {
    const { noi, them, mat } = soSo(y.gd, s.gd), ten = tenKy(y), bo = y.dong ? y.dong.filter(d => !noi.includes(d.g) && chiSua(d)).length : 0, boChu = bo ? ` Đổi sang sổ vừa thả sẽ bỏ ${bo} dòng đã sửa.` : '', dat = () => { thaySo(c, k, s, noi); if (mo || dang === c) dang = k; };
    const doi = () => {
      const hh = HO[y.ho], nho = hh.nho.map(n => ({ ...n })), ve2 = () => { chon = -1; $('oSua').textContent = ''; ve(); }; $('tin').textContent = ''; luuDo(); dat(); ve2();
      bao('Đã dùng sổ vừa thả.', () => { if (c !== k) { delete KY[k]; ghiKho('ky', k); } KY[c] = y; hh.nho = nho; ghiKho('ho', hh.tk, hh); if (dang === k) dang = c; luuKy(c); ve2(); });
    };
    if (!them) { // sổ mới không có gì hơn
      if (mo) dang = c;
      if (c !== k) tin('', `Sổ ${tenKy(s)} đã nằm trong sổ ${ten} đang làm, app giữ sổ đang làm.`);
      else if (mat) tin('canh', `Sổ ${ten} vừa thả thiếu ${mat} giao dịch so với sổ đang làm. App giữ sổ đang làm.${boChu}`, [['Dùng sổ vừa thả', doi]]);
      else if (y.dong && mo) tin('', `Sổ ${ten} đã có trong app, mở lại phần đang làm.`, [['Đọc lại từ đầu', () => hoiDocLai(k, s)]]);
      return;
    }
    if (!mat) { dat(); if (y.dong) tin('', `Sổ ${tenKy(s)} có thêm ${them} giao dịch mới. App đã thêm vào và giữ nguyên phần đã làm.` + (y.xuat ? ' Sổ này đã xuất trước đó, lúc xuất lại app sẽ hỏi chỉ lấy giao dịch mới hay lấy cả kỳ.' : '')); return; }
    if (c === k) {
      if (mo) dang = c;
      tin('canh', `Sổ ${ten} vừa thả khác sổ đang làm: thêm ${them}, thiếu ${mat} giao dịch. App giữ sổ đang làm.${boChu}`, [['Dùng sổ vừa thả', doi]]); return;
    }
  }
  if (trung.length) tin('canh', `Sổ ${tenKy(s)} trùng ngày với sổ ${trung.map(c => tenKy(KY[c])).join(', ')} đã có. Xuất cả hai sẽ ghi trùng giao dịch.`);
  if (mo) dang = k;
  KY[k] = { ...s, ho: h.tk }; luuKy(k);
}
/** Đổi sang bản sổ mới của cùng kỳ: giao dịch cũ giữ nguyên dòng đã làm, giao dịch mới thì điền */
function thaySo(c, k, s, noi) {
  const y = KY[c], h = HO[y.ho], m = KY[k] = { ...y, ...s, ho: y.ho, xuat: null, ghi: chuyenGhi(y, s.gd, noi) };
  if (y.dong) m.dong = s.gd.flatMap((g, i) => noi[i] >= 0 ? y.dong.filter(d => d.g === noi[i]).map(d => ({ ...d, g: i })) : dienDong(g, i, hoNho(k)));
  if (c !== k) { delete KY[c]; ghiKho('ky', c); h.nho.forEach(n => { if (n.ky === c) n.ky = k; }); ghiKho('ho', h.tk, h); }
  luuKy(k);
}
/** Đọc lại từ đầu vẫn nhớ dòng nào đã xuất, để lần xuất sau không nhập trùng vào Siêu Nhân */
function giuDaXuat(cu, moi) {
  const { noi } = soSo(cu.gd, moi.gd), gon = d => ['ma', 'km', 'ten', 'dg', 'nv', 'hd', 'kt'].map(c => d[c] || '').join('|');
  for (const d of moi.dong) {
    const l = cu.dong.filter(x => x.daXuat && x.g === noi[d.g]); if (!l.length) continue;
    const x = l.find(x => x.st === d.st); d.daXuat = true; if (!x || x.suaSau || gon(x) !== gon(d)) d.suaSau = true;
  }
}
function hoiDocLai(k, s) {
  const y = KY[k], n = soSua(y), nx = (y.dong || []).filter(d => d.daXuat).length, lam = () => {
    const h = HO[y.ho], nho = h.nho; $('tin').textContent = ''; $('oSua').textContent = ''; KY[k] = { ...s, ho: h.tk, ghi: chuyenGhi(y, s.gd, soSo(y.gd, s.gd).noi) }; dienKy(k); giuDaXuat(y, KY[k]); luuKy(k); daHoc.length = 0; moKy(k);
    tin('', `Đã đọc lại sổ ${tenKy(y)} từ đầu.`, [['Hoàn tác', () => {
      luuDo(); const n2 = KY[k] ? soSua(KY[k]) : 0, tra = () => { $('tin').textContent = ''; $('oSua').textContent = ''; KY[k] = y; h.nho = nho; ghiKho('ho', h.tk, h); luuKy(k); moKy(k); };
      n2 ? tin('canh', `Trả lại bản trước sẽ bỏ ${n2} dòng vừa sửa sau khi đọc lại.`, [['Trả lại bản trước', tra]]) : tra();
    }]]);
  };
  if (!n && !nx) return lam();
  $('tin').textContent = ''; tin('canh', (n ? `Đọc lại sẽ bỏ ${n} dòng đã sửa của sổ ${tenKy(y)}.` : `Đọc lại sẽ điền lại từ đầu sổ ${tenKy(y)}.`) + (nx ? ` ${nx} dòng đã xuất trước đó, app vẫn nhớ để không xuất trùng.` : ''), [['Bỏ và đọc lại', lam]]);
}
const theoNgay = () => Object.keys(KY).sort((a, b) => KY[a].tu < KY[b].tu ? -1 : 1);
/** Điền các kỳ chưa điền, theo thứ tự thời gian để tháng sau học từ tháng trước */
function apMau() {
  for (const k of theoNgay()) { const y = KY[k], h = HO[y.ho]; if (!h.mau) gan(h); if (h.mau && (!y.dong || moiMau.has(h.tk))) daLam(y) ? (moiMau.has(h.tk) && hocLai(k), dienVang(k)) : dienKy(k); }
  moiMau.clear(); if (hocThem.length) bao(`Đã học cách ghi từ tệp mẫu: ${hocThem.splice(0).join(', ')}. Sổ đó đã làm nên app giữ nguyên các dòng.`);
  if (daHoc.length) tin('', `Tệp mẫu đã có phần chị điền: ${daHoc.splice(0).join(', ')}. App lấy theo chị và học cách ghi cho các tháng khác.`);
}
/** Hộ kèm sổ nhớ của các kỳ trước kỳ k */
const hoNho = k => { const y = KY[k], h = HO[y.ho]; const c = { ...h, nho: h.nho.filter(n => n.ky !== k && n.ngay < y.tu) }; c.dm = dungDM(h); c.doiTuong = doiTuongCua(h); c.bc = boiCanh(y.gd, c); return c; };
/** Kỳ đang làm dở: chỉ điền lại giao dịch còn vàng mà chị chưa đụng tới */
function dienVang(k) {
  const y = KY[k], h = hoNho(k);
  y.dong = y.gd.flatMap((g, i) => { const cu = y.dong.filter(d => d.g === i); return cu.every(d => (d.tt === 'xem' || TU_GHI.test(d.ly)) && !d.daXuat && !d.tay && !d.nhap && !/mẫu/.test(d.ly)) ? dienDong(g, i, h) : cu; });
  ghiKho('ky', k, y);
}
/** Kỳ đã làm hoặc đã xuất: giữ nguyên các dòng, chỉ học cách ghi chị điền trong tệp mẫu. Dòng chị sửa trong app thì theo app */
const hocThem = [];
function hocLai(k) {
  const y = KY[k], h = HO[y.ho], hoc = ghepHoc(y, h.daDien || []); if (hoc.khop < 5 || hoc.khop < hoc.tong * 0.6) return;
  const tay = new Set(y.dong.filter(chiSua).map(d => d.g)), co = new Set(), o = n => n.id || n.k + '|' + n.ngay, cu = h.nho.filter(n => n.ky === k);
  const ds = hoc.hoc.filter(x => !x.mo && !x.nguoc && !x.khong && !tay.has(x.i)).map(x => x.nho).filter(n => n.ten && n.dg); ds.forEach(n => co.add(o(n)));
  const gon = a => JSON.stringify(a.map(n => [o(n), ...VET.map(c => n[c] || ''), n.dg]).sort()), moi = cu.filter(n => !co.has(o(n))).concat(ds);
  if (gon(moi) === gon(cu)) return;
  nhoLai(k, moi); hocThem.push(`${tenKy(y)} (${ds.length} dòng)`);
}
/** Nói rõ khi chị để trống cột hóa đơn mà app điền thêm */
const lyMau = (d, n) => 'Theo dòng chị đã điền trong mẫu' + ((d.hd && !n.hd) || (d.kt && !n.kt) ? '. Cột hóa đơn chị để trống, app điền theo mẫu tháng 4' : '');
/** Điền cả kỳ. Mẫu đã có dòng chị điền tay cho kỳ này thì lấy theo chị và ghi vào sổ nhớ */
function dienKy(k) {
  const y = KY[k], h = hoNho(k), hoc = ghepHoc(y, h.daDien || []), dung = hoc.khop >= 5 && hoc.khop >= hoc.tong * 0.6;
  y.dong = y.gd.flatMap((g, i) => dienDong(g, i, h)); y.daSua = false; y.xuat = null;
  if (dung) {
    const da = new Set();
    for (const x of hoc.hoc) {
      const d = y.dong.find(d => !da.has(d) && d.g === x.i && d.st === x.p.st), n = x.nho; if (!d) continue; da.add(d);
      if (laNH(x.p)) { if (n.ma !== x.p.ma || (n.km && n.km !== x.p.km)) { d.tt = 'xem'; d.ly = 'Trong mẫu chị ghi ' + n.ma + ' ' + n.km + ', khác nội dung ngân hàng'; } else { if (n.dg) d.dg = n.dg; if (n.hd) d.hd = n.hd; if (n.kt) d.kt = n.kt; d.tt = 'ok'; d.ly = lyMau(d, n); } }
      else { for (const c of VET) if (n[c]) d[c] = n[c]; const md = hdKt(d); d.hd = n.hd || md.hd; d.kt = n.kt || md.kt; if (d.ma !== 'CP') d.km = ''; if (n.dg) d.dg = n.dg; if (!d.nv && laCong(d)) d.nv = d.ten; d.tt = 'ok'; d.ly = lyMau(d, n); }
      if (x.mo) { d.tt = 'xem'; d.ly = 'Trong mẫu có nhiều dòng cùng ngày, cùng số tiền: kiểm đúng người'; }
      if (x.nguoc) { const g = y.gd[x.i]; d.tt = 'xem'; d.ly = 'Trong mẫu chị ghi ngược chiều, sổ ngân hàng là tiền ' + (g.no ? 'ra' : 'vào') + ': kiểm lại'; if (d.ma === 'NB') d.dg = g.no ? 'Rút tiền ngân hàng về nhập quỹ' : 'Nộp tiền mặt vào tài khoản ngân hàng'; }
      else if (x.khong && d.tt === 'ok') { d.tt = 'xem'; d.ly = 'Trong mẫu dòng này để Ghi sổ = Không: xem lại'; }
      theoDM(d, y.gd[d.g], h, true);
    }
    nhoLai(k, hoc.hoc.filter(x => !x.mo && !x.nguoc && !x.khong).map(x => x.nho));
    daHoc.push(`${tenKy(y)} (${hoc.khop} dòng)`);
  }
  ghiKho('ky', k, y);
}
/** Sổ nhớ giữ 12 tháng gần nhất */
function nhoLai(k, ds) {
  const h = HO[KY[k].ho]; h.nho = h.nho.filter(n => n.ky !== k).concat(ds.filter(n => n.ten && n.dg).map(n => ({ ...n, ky: k })));
  const cu = h.nho.reduce((m, n) => n.ngay > m ? n.ngay : m, ''), han = (+cu.slice(0, 4) - 1) + cu.slice(4);
  h.nho = h.nho.filter(n => n.ngay >= han); ghiKho('ho', h.tk, h);
}
const tenKy = y => y.tu.slice(0, 7) === y.den.slice(0, 7) && +y.den.slice(8) < 28 ? 'tháng ' + +y.tu.slice(5, 7) + '/' + y.tu.slice(0, 4) + ' đến ngày ' + +y.den.slice(8) : y.tu.slice(0, 7) === y.den.slice(0, 7) ? 'tháng ' + +y.tu.slice(5, 7) + '/' + y.tu.slice(0, 4) : ngayVN(y.tu) + ' đến ' + ngayVN(y.den);
const hoa = s => s[0].toUpperCase() + s.slice(1);
const goiHo = h => h.ten || (/^\d/.test(h.tk) ? 'tài khoản …' + h.tk.slice(-4) : 'hộ chưa rõ tên');

/* ---------- Vẽ ---------- */
const tenNB = ra => ra ? 'Rút tiền mặt về quỹ' : 'Nộp tiền mặt vào ngân hàng';
const tenMa = (h, d, ra) => {
  if (!d.ma) return 'Chưa chọn';
  if (d.ma === 'NB') return tenNB(ra);
  if (d.ma === 'CP' && d.km) return d.km + ' ' + (h.khoanMuc.find(k => k.ma === d.km) || { ten: '' }).ten;
  return (h.nghiepVu.find(n => n.ma === d.ma) || { ten: d.ma }).ten;
};
function moKy(k) { luuDo(); xemNg = false; dang = k; chon = -1; $('tim').value = ''; hienToi = 200; locVang = true; ve(); }
function ve() {
  const y = KY[dang], h = y && HO[y.ho], soat = !!(y && y.dong);
  $('manKhoa').hidden = !khoa; $('ben').hidden = khoa; if (khoa) { $('manTha').hidden = $('manSoat').hidden = $('manNguoi').hidden = true; $('tin').textContent = ''; $('bao').hidden = true; return; }
  const coHo = Object.keys(HO).length > 0; if (!coHo) xemNg = false;
  $('manNguoi').hidden = !xemNg; $('manTha').hidden = soat || xemNg; $('manSoat').hidden = !soat || xemNg; $('nutThem').hidden = !soat && !xemNg; $('nutNguoi').hidden = !coHo || xemNg; $('nutLuu').hidden = !Object.keys(KY).length && !Object.keys(HO).length;
  veChon(); if (xemNg) return veNguoi(); if (!soat) return veTha();
  $('tenHo').textContent = goiHo(h) + ', ' + tenKy(y);
  $('tomTat').textContent = `${y.gd.length} giao dịch, tiền ra ${tien(y.tongNo)}, tiền vào ${tien(y.tongCo)}`;
  $('khop').innerHTML = y.loi.length ? '<span class="tag tag-err">Lệch với sổ phụ</span>' : `<span class="tag tag-ok">Khớp sổ phụ, số dư cuối ${tien(y.cuoi ?? y.gd[y.gd.length - 1].du)}</span>`;
  hop('hopLech', y.loi.join(' '));
  $('dsTen').innerHTML = Array.from(new Set(doiTuongCua(h).map(d => d.ten).concat(h.nho.map(n => n.ten)))).map(t => `<option value="${e_(t)}">`).join('');
  $('dsNv').innerHTML = (h.nhanVien || []).map(t => `<option value="${e_(t)}">`).join('');
  hoiKhachLe(y, h); hoiNguoi(h);
  if (chon < 0) chon = y.dong.findIndex(d => d.tt === 'xem');
  veBang(); veO();
}
/** Ô chọn sổ, gom theo hộ, tháng mới ở trên */
function veChon() {
  const ks = theoNgay().reverse(), nhieuTk = h => new Set(ks.filter(k => KY[k].ho === h.tk).map(k => KY[k].tk)).size > 1;
  $('chonKy').hidden = !ks.length;
  $('chonKy').innerHTML = (KY[dang] ? '' : '<option value="">Mở sổ đang làm</option>') + Object.values(HO).filter(h => ks.some(k => KY[k].ho === h.tk)).sort((a, b) => goiHo(a).localeCompare(goiHo(b), 'vi')).map(h =>
    `<optgroup label="${e_(goiHo(h))}">${ks.filter(k => KY[k].ho === h.tk).map(k => { const y = KY[k]; return `<option value="${e_(k)}"${k === dang ? ' selected' : ''}>${e_(hoa(tenKy(y)) + ', ' + goiHo(h) + (nhieuTk(h) ? ', TK …' + y.tk.slice(-4) : ''))}</option>`; }).join('')}</optgroup>`).join('');
}
function veTha() {
  $('coMau').innerHTML = mauCho ? '<span class="tag tag-ok">Đã có 1 tệp mẫu, thả thêm sổ ngân hàng của hộ đó</span>' : '';
}
function hoiKhachLe(y, h) {
  const can = d => d.tt === 'xem' && !d.ma && !d.nhap && y.gd[d.g].co && !phaiHoi(y.gd[d.g]) && !khongPhaiKhachLe(y.gd[d.g], h), ds = y.dong.filter(can);
  if (ds.length < 20 || y.khongLe) return hop('hopLe', '');
  hop('hopLe', `Có ${ds.length} khoản cá nhân chuyển vào. Nếu đây là tiền khách lẻ trả mua hàng, app ghi hết là “Bán cho người tiêu dùng”.`, [['Ghi là bán hàng', () => {
    const cu = h.khachLe, lui = chup(dang, ds); h.khachLe = true; ds.forEach(d => Object.assign(d, d.daXuat ? { suaSau: true } : {}, { ma: 'BH', km: '', ten: 'Bán cho người tiêu dùng', mst: '', dg: 'Thu tiền bán hàng', tt: 'ok', ly: 'Khách lẻ chuyển khoản' }));
    y.daSua = true; y.xuat = null; ghiKho('ho', h.tk, h); luuKy(); chon = -1; $('tin').textContent = ''; ve(); bao(`Đã ghi ${ds.length} khoản là bán hàng.`, () => { h.khachLe = cu; ghiKho('ho', h.tk, h); lui(); });
  }], ['Không, xem từng dòng', () => { y.khongLe = true; luuKy(); ve(); }]]);
}
function dsLoc() {
  const y = KY[dang], q = boDau($('tim').value).trim(), qs = q.replace(/[.,\s]/g, ''), ra = [];
  y.dong.forEach((d, i) => {
    const g = y.gd[d.g];
    if (q ? boDau(d.ten + ' ' + d.dg + ' ' + g.nd + ' ' + g.ten + ' ' + ghiCua(y, g)).includes(q) || (/^\d+$/.test(qs) && String(d.st).includes(qs)) : !locVang || d.tt === 'xem' || i === chon) ra.push(i);
  });
  return ra;
}
function veBang() {
  const y = KY[dang], h = HO[y.ho], n = y.dong.filter(d => d.tt === 'xem').length; if (!n) locVang = false;
  $('locXem').textContent = `Cần xem (${n})`; $('locHet').textContent = `Tất cả (${y.dong.length})`; $('locXem').disabled = !n;
  $('locXem').setAttribute('aria-pressed', locVang); $('locHet').setAttribute('aria-pressed', !locVang);
  const ds = dsLoc(), tro = ds.includes(chon) ? chon : ds[0], o = (t, c) => `<td${c ? ` class="${c}"` : ''} title="${e_(t)}">${e_(t)}</td>`;
  $('than').innerHTML = ds.slice(0, hienToi).map(i => {
    const d = y.dong[i], g = y.gd[d.g];
    return `<tr data-i="${i}" tabindex="${i === tro ? 0 : -1}" class="${d.tt === 'xem' ? 'ab-xem' : ''}${i === chon ? ' ab-chon' : ''}"${i === chon ? ' aria-current="true"' : ''}>${o(g.ngay.slice(8) + '/' + g.ngay.slice(5, 7), 'num')}${o(d.ten || 'Chưa có tên')}${o(g.no ? tien(d.st) : '', 'r')}${o(g.no ? '' : tien(d.st), 'r')}${o(tenMa(h, d, g.no))}${ghiCua(y, g) ? `<td title="${e_(d.dg + '. Ghi chú: ' + ghiCua(y, g))}"><span class="tag tag-info ab-coghi">Có ghi chú</span>${e_(d.dg)}</td>` : o(d.dg)}<td>${d.nhap ? '<span class="tag tag-warn">Sửa dở</span>' : d.tt === 'xem' ? '<span class="tag tag-warn">Cần xem</span>' : tuDoan(d) ? '<span class="tag" title="App tự điền theo nội dung sổ ngân hàng">App điền</span>' : '<span class="tag tag-ok">Xong</span>'}</td></tr>`;
  }).join('') || '<tr><td colspan="7">Không có dòng nào</td></tr>';
  $('them').innerHTML = ds.length > hienToi ? `<button class="btn btn-secondary" type="button">Hiện thêm, còn ${ds.length - hienToi} dòng</button>` : '';
}
function veO() {
  const y = KY[dang], h = HO[y.ho], goc = y.dong[chon], d = goc && { ...goc, ...goc.nhap }, o = $('oSua'), con = y.dong.some(x => x.tt === 'xem');
  if (!d) {
    o.innerHTML = y.xuat ? '<h3>Đã xuất Excel</h3><p class="ab-mo">Mở Siêu Nhân, vào mục nhập thu chi hàng loạt và chọn tệp vừa tải về. App nhớ các dòng đã sửa, đã duyệt để điền tháng sau.</p>'
      : '<h3>Không còn dòng nào cần xem</h3><p class="ab-mo">Bấm Xuất Excel để tải tệp mẫu đã điền. Muốn sửa dòng nào thì bấm vào dòng đó trong bảng.</p>';
    return;
  }
  const g = y.gd[d.g], tc = g.no ? 'Chi' : 'Thu', dangCo = d.ma + '|' + (d.ma === 'CP' ? d.km : ''); let coDangCo = !d.ma; const op = (v, t) => { if (v === dangCo) coDangCo = true; return `<option value="${e_(v)}"${v === dangCo ? ' selected' : ''}>${e_(t)}</option>`; };
  const nv = h.nghiepVu.filter(n => (n.tc.includes(tc) || n.ma === 'NB') && n.ma !== 'CP').filter((n, i, a) => a.findIndex(x => x.ma === n.ma) === i);
  const cs = (id, nhan, v, ds) => `<div class="field"><label for="${id}">${nhan}</label><select class="input" id="${id}">${ds.map(([a, b]) => `<option value="${a}"${a === v ? ' selected' : ''}>${b}</option>`).join('')}</select></div>`;
  const on = (id, nhan, v, ds) => `<label for="${id}">${nhan}</label><input class="input" id="${id}"${ds ? ` list="${ds}"` : ''} value="${e_(v)}">`, cok = [['', 'Để trống'], ['Có', 'Có'], ['Không', 'Không']];
  o.innerHTML = `<div class="ab-goc"><span class="ab-tien num">${tc === 'Chi' ? 'Ra' : 'Vào'} ${tien(d.st)}</span>${d.st !== (g.no || g.co) ? `<span class="num">Tách từ giao dịch ${tien(g.no || g.co)}</span>` : ''}<span class="num">${ngayVN(g.ngay)}, số thứ tự ${g.stt} trên sổ phụ</span><b>${e_(g.ten) || 'Ngân hàng không ghi tên đối ứng'}</b><span>${e_(g.nd)}</span></div>${veQuen(h, g)}
  ${d.nhap ? '<p class="ab-ly">Dòng này đang sửa dở, bấm nút bên dưới để lưu</p>' : ''}
  ${d.ly ? `<p class="${d.tt === 'xem' ? 'ab-ly' : 'ab-mo'}">${e_(d.ly)}</p>` : ''}
  <div class="field" id="fMa"><label for="oMa">Nghiệp vụ</label><select class="input" id="oMa"><option value="|">Chọn nghiệp vụ</option><optgroup label="${tc}">${nv.map(n => op(n.ma + '|', n.ma === 'NB' ? tenNB(g.no) : n.ten)).join('')}</optgroup>${tc === 'Chi' ? `<optgroup label="Chi phí">${op('CP|', 'Chi phí, để phần mềm tự đoán')}${h.khoanMuc.map(k => op('CP|' + k.ma, k.ma + ' ' + k.ten)).join('')}</optgroup>` : ''}</select><span class="err">Chọn nghiệp vụ trước khi sang dòng tiếp</span></div>
  <div class="field">${on('oTen', 'Đối tượng', d.ten, 'dsTen')}</div><div class="field">${on('oDg', 'Diễn giải', d.dg)}</div>
  <details${d.nv || (d.kt || '') !== hdKt(d).kt || ['THUE', 'TU', 'HU'].includes(d.ma) ? ' open' : ''}><summary>Thêm mã số thuế, nhân viên, hóa đơn</summary><div class="field">${on('oMst', 'Mã số thuế', d.mst)}</div><div class="field" id="fNv">${on('oNv', 'Nhân viên', d.nv, 'dsNv')}<span class="err">Tạm ứng và hoàn ứng phải có tên nhân viên</span></div>${cs('oHd', 'Có hóa đơn', d.hd, cok)}${cs('oKt', 'Không được trừ', d.kt, cok)}${cs('oLt', 'Loại thuế', d.lt, [['', 'Để phần mềm tự đoán'], ['GTGT', 'GTGT'], ['TNCN', 'TNCN'], ['TNDN', 'TNDN'], ['TNCNLD', 'TNCN người lao động'], ['KHAC', 'Khác']])}</details>
  <label class="ab-tich" id="apNhom" hidden><input type="checkbox" id="oNhom"${d.tt === 'xem' ? ' checked' : ''}><span></span></label>
  <button class="btn btn-secondary" type="submit" id="nutDung">${d.tt === 'xem' ? 'Đúng, sang dòng tiếp' : 'Lưu dòng này'}</button>
  <div class="field ab-ghichu"><label for="oGhi">Ghi chú cho giao dịch này</label><textarea class="input ab-ghi" id="oGhi" rows="2" aria-describedby="oGhiMo">${e_(ghiCua(y, g))}</textarea><span class="hint" id="oGhiMo">Tự lưu, chỉ xem trong app, không đưa vào Excel</span></div>`;
  const ng = cungNhom(), v = ng.filter(x => x.tt === 'xem').length;
  // mã đang có mà danh sách không có (ví dụ nhà cung cấp trả lại tiền): thêm vào để không bị bỏ trống
  if (!coDangCo) $('oMa').options[0].insertAdjacentHTML('afterend', op(dangCo, tenMa(h, d, g.no)));
  gocO = JSON.stringify(docO());
  $('apNhom').hidden = !ng.length; $('apNhom').querySelector('span').textContent = `Ghi giống vậy cho ${ng.length} dòng khác của người này` + (v ? `, trong đó ${v} dòng đang chờ xem` : ', không dòng nào đang chờ xem');
}
/** Các dòng cùng người, cùng loại: sửa một lần áp cho cả nhóm. Dòng vàng phải cùng cả nội dung */
function cungNhom() {
  const y = KY[dang], d = y.dong[chon]; if (laNH(d) || d.k.endsWith('|~')) return [];
  const v = vetND(y.gd[d.g].nd);
  return y.dong.filter((x, i) => i !== chon && x.k === d.k && !x.tay && !x.nhap && x.tt === d.tt && x.ma === d.ma && x.km === d.km && x.ten === d.ten && (x.tt !== 'xem' || vetND(y.gd[x.g].nd) === v || (d.ma === 'BH' && LA_CTY.test(boDau(y.gd[x.g].ten)))));
}
const O = { ten: 'oTen', dg: 'oDg', mst: 'oMst', nv: 'oNv', hd: 'oHd', kt: 'oKt', lt: 'oLt' };
function docO() { const [ma, km] = $('oMa').value.split('|'), m = { ma, km: km || '' }; for (const c in O) m[c] = gon($(O[c]).value); return m; }
/** Chữ đang gõ mà chưa bấm lưu: cất vào dòng đó, mở lại vẫn còn */
let henDo, gocO = '';
function luuDo() {
  luuGhi();
  clearTimeout(henDo); const y = KY[dang], d = y && y.dong && y.dong[chon]; if (!d || !$('oMa') || khoa) return;
  const m = docO(); if (JSON.stringify(m) === gocO) return; gocO = JSON.stringify(m);
  const doi = Object.keys(m).some(c => m[c] !== gon(c === 'km' && d.ma !== 'CP' ? '' : d[c])), cu = JSON.stringify(d.nhap);
  if (doi) d.nhap = m; else delete d.nhap;
  if (JSON.stringify(d.nhap) !== cu) luuKy();
}
function nhanO(ev) {
  ev.preventDefault(); const y = KY[dang], d = y.dong[chon]; if (!d) return; clearTimeout(henDo);
  const m = docO(), { ma, nv } = m, thieu = (ma === 'TU' || ma === 'HU') && !nv;
  $('fMa').classList.toggle('has-err', !ma); if (!ma) return $('oMa').focus();
  // tên nhân viên app điền theo người nhận tiền: đổi người hay đổi nghiệp vụ thì đổi theo
  if (nv === d.nv && (nv ? laCong(d) && nv === d.ten : !laCong(d)) && ma !== 'HU' && ma !== 'TU') m.nv = laCong(m) ? m.ten : '';
  // hai cột hóa đơn, không được trừ app điền theo nghiệp vụ: đổi nghiệp vụ thì đổi theo, chị đã chọn khác thì giữ
  const cu = hdKt(d), mo = hdKt(m); if (m.hd === d.hd && (d.hd || '') === cu.hd) m.hd = mo.hd; if (m.kt === d.kt && (d.kt || '') === cu.kt) m.kt = mo.kt;
  $('fNv').classList.toggle('has-err', thieu); if (thieu) { $('fNv').closest('details').open = true; return $('oNv').focus(); }
  const dung = !$('apNhom').hidden && $('oNhom').checked ? cungNhom() : [], cuDg = d.dg, vang = d.tt === 'xem', tim = $('tim').value.trim(), truoc = dsLoc(), lui = chup(dang, [d, ...dung]);
  const moi = { ...m, doi: ma === 'NB' ? 'TM' : '' };
  const dau = x => JSON.stringify([x.tt, ...['ma', 'km', 'doi', ...Object.keys(O)].map(c => x[c] || '')]), truocSua = [d, ...dung].map(x => [x, dau(x)]);
  Object.assign(d, moi, { tt: 'ok', ly: 'Chị đã xem', tay: true }); delete d.nhap;
  // chị không sửa diễn giải thì dòng cùng người giữ diễn giải riêng của nó
  for (const x of dung) { const dg = x.dg; Object.assign(x, moi, { tt: 'ok', ly: 'Ghi theo dòng cùng người' }); delete x.nhap; if (moi.dg === cuDg && dg) x.dg = dg; }
  for (const [x, c] of truocSua) if (x.daXuat && dau(x) !== c) x.suaSau = true; // duyệt mà không đổi gì thì tệp đã xuất vẫn đúng
  // chị duyệt đúng người: nhớ thêm số tài khoản mới của người đó
  { const g = y.gd[d.g], t = soTK(g), n = t && coNguoi(g) && (HO[y.ho].nguoi || []).find(n => coKhoa(n, khoaG(g))); const x = n && dungDM(HO[y.ho]).ds.find(x => x.so === n), v = n && theoVai(n, g, HO[y.ho]), dung = x && (n.vai === 'chu' || n.vai === 'nha' ? d.ma === 'NB' : chuSo(d.ten) === chuSo(x.ten) && (!v || v.ma === d.ma));
    if (dung && n.tk && n.tk.length && !n.tk.includes(t)) { n.tk.push(t); n.luc = Date.now(); ghiKho('ho', y.ho, HO[y.ho]); } }
  y.daSua = true; y.xuat = null; luuKy(); bao(dung.length ? `Đã lưu và ghi giống vậy cho ${dung.length} dòng khác.` : 'Đã lưu dòng này.', lui);
  const sauDo = ds => { const c = ds.filter(i => y.dong[i].tt === 'xem'); return c.find(i => i > chon) ?? c[0] ?? -1; };
  if (tim) { const s = sauDo(truoc); if (s >= 0) chon = s; } // đang tìm thì ở lại trong kết quả tìm
  else if (vang || !y.dong.some(x => x.tt === 'xem')) chon = sauDo(y.dong.map((x, i) => i));
  if (!y.dong.some(x => x.tt === 'xem')) $('tin').textContent = '';
  ve(); const r = document.querySelector('.ab-chon'); if (r) r.scrollIntoView({ block: 'nearest' });
  if (y.dong[chon]) ($('oMa').value === '|' ? $('oMa') : $('nutDung')).focus({ preventScroll: true });
}

/* ---------- Xuất ---------- */
function taiVe(u8, ten, loai) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([u8], { type: loai })); a.download = ten;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}
function xuat(qua = {}) {
  luuDo(); const y = KY[dang], h = HO[y.ho], vang = y.dong.filter(d => d.tt === 'xem'), n = y.dong.filter(d => d.nhap), lai = t => () => xuat({ ...qua, [t]: true }); $('tin').textContent = '';
  if (n.length) return tin('canh', `Còn ${n.length} dòng sửa dở chưa lưu. Lưu hoặc bỏ phần sửa dở rồi mới xuất.`, [['Xem dòng đó', () => { $('oSua').textContent = ''; chon = y.dong.indexOf(n[0]); locVang = false; $('tim').value = ''; ve(); const r = document.querySelector('.ab-chon'); if (r) r.scrollIntoView({ block: 'nearest' }); }], ['Bỏ phần sửa dở', () => { n.forEach(d => delete d.nhap); luuKy(); $('oSua').textContent = ''; $('tin').textContent = ''; ve(); }]]);
  if (y.loi.length && !qua.lech) return tin('loi', 'Sổ này lệch với số ngân hàng in. Tải lại sổ phụ từ ngân hàng rồi thả vào là tốt nhất. Xuất bây giờ thì tự đối chiếu lại trong Siêu Nhân.', [['Vẫn xuất', lai('lech')]]);
  const moi = y.dong.filter(d => !d.daXuat), sua = y.dong.filter(d => d.suaSau), keSua = sua.length > 20 ? ` Có ${sua.length} dòng đã xuất rồi mới sửa lại. Nếu tệp trước đã nhập vào Siêu Nhân thì xóa lần nhập đó rồi mới nhập tệp mới.` : sua.length ? ` Có ${sua.length} dòng đã xuất rồi mới sửa lại, cần sửa tay trong Siêu Nhân: ${sua.slice(0, 5).map(d => ngayVN(y.gd[d.g].ngay) + ' ' + tien(d.st)).join('; ')}${sua.length > 5 ? '…' : ''}.` : '';
  if (!moi.length && !qua.phan) return tin('canh', 'Sổ này đã xuất trước đó. Nếu đã nhập tệp trước vào Siêu Nhân thì đừng nhập lại cả tệp, sẽ bị trùng.' + keSua, [['Xuất cả kỳ', lai('phan')]]);
  if (moi.length && moi.length < y.dong.length && !qua.phan) return tin('canh', `${y.dong.length - moi.length} dòng của sổ này đã xuất lần trước, ${moi.length} dòng là mới. Nếu tệp trước đã nhập vào Siêu Nhân thì chỉ xuất dòng mới để không bị trùng.` + keSua, [['Chỉ xuất dòng mới', () => xuat({ ...qua, phan: 'moi' })], ['Xuất cả kỳ', () => xuat({ ...qua, phan: 'het' })]]);
  const dong = qua.phan === 'moi' ? moi : y.dong, tong = dong === y.dong ? y.tongNo + y.tongCo : moi.reduce((s, d) => s + d.st, 0);
  try {
    const u = ghiMau(h.mau, dongXuat({ ...y, dong }, h)), kt = docMau(moXlsx(u)).daDien;
    if (kt.length !== dong.length || kt.reduce((s, d) => s + d.st, 0) !== tong) throw new Error('Tệp xuất không khớp sổ phụ nên app đã dừng, chưa tải về.');
    taiVe(u, `ThuChi_${chuSo(h.ten).slice(0, 30) || y.tk}_${y.tu.slice(5, 7)}-${y.tu.slice(0, 4)}${dong === moi ? '_them' : ''}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    // điều đã học từ mẫu được giữ, trừ dòng chị sửa trong app
    const ma = d => maGd(y.gd[d.g], d.st), sua2 = new Set(y.dong.filter(chiSua).map(ma)), co = new Set(y.dong.map(ma));
    const giu = h.nho.filter(n => n.ky === dang && n.mau && co.has(n.id) && !sua2.has(n.id)).map(n => {
      // ô chị để trống trong mẫu thì nhớ theo dòng app đã điền
      const d = y.dong.find(d => ma(d) === n.id), m = { ...n }; if (d.ma === n.ma && d.ten === n.ten) for (const c of VET) if (!m[c] && d[c]) m[c] = d[c]; return m;
    }), daCo = new Set(giu.map(n => n.id));
    nhoLai(dang, giu.concat(y.dong.filter(d => d.tt === 'ok' && !tuDoan(d) && d.ly !== 'Khách lẻ chuyển khoản' && !daCo.has(ma(d))).map(d => { const g = y.gd[d.g], n = { id: ma(d), k: d.k, nd: vetND(g.nd), ngay: g.ngay, dg: d.dg }; for (const c of VET) n[c] = d[c]; return n; })));
    y.dong.forEach(d => { d.daXuat = true; delete d.suaSau; }); y.xuat = Date.now(); luuKy(); const sau = [];
    // các tháng sau của hộ này học luôn cách ghi vừa xuất
    for (const k of theoNgay()) if (KY[k].ho === y.ho && KY[k].tu > y.tu && KY[k].dong && !KY[k].xuat) { if (daLam(KY[k])) dienVang(k); else dienKy(k); sau.push(tenKy(KY[k])); }
    daHoc.length = 0; chon = -1; ve(); bao(`Đã tải tệp ${dong.length} dòng, ` + (y.loi.length ? 'sổ này còn lệch với ngân hàng.' : 'khớp tổng sổ phụ.') + (sau.length ? ` Đã điền lại ${sau.join(', ')} theo cách ghi mới.` : ''));
    const nhap = dong.filter(d => d.tt === 'xem').length, doan = dong.filter(tuDoan).length, them = doan ? ` ${nhap ? 'Còn' : 'Có'} ${doan} dòng “App điền” là app đoán theo nội dung sổ, chị lướt lại một lượt.` : '';
    const luu = [['Sao lưu ngay', saoLuu]], nhac = ' Nên tải bản sao lưu để máy hỏng vẫn còn sổ đã nhớ.';
    if (!nhap) tin('', 'Tệp đã tải về.' + them + nhac, luu);
    if (nhap) tin('canh', `Tệp đã tải về có ${nhap} dòng app chưa chắc, là các dòng vàng bên dưới. App đã điền tạm và để cột Ghi sổ là “Không”. ` + ($('hopLe').textContent ? 'Nếu các khoản cá nhân chuyển vào là tiền khách lẻ mua hàng thì bấm “Ghi là bán hàng” rồi xuất lại, sẽ hết phần lớn dòng vàng.' : 'Chị sửa thẳng trong Excel, hoặc sửa ở đây rồi xuất lại.') + them + nhac, luu);
  } catch (e) { console.error(e); tin('loi', e.message); }
}

/* ---------- Sao lưu ---------- */
const b64 = b => { const u = new Uint8Array(b); let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
function saoLuu() {
  luuDo();
  taiVe(maHoa(JSON.stringify({ loai: 'ghi-so-ngan-hang', ban: 2, luc: Date.now(), ho: Object.values(HO).map(h => ({ ...h, mau: h.mau ? b64(h.mau) : null })), ky: KY })), 'SaoLuu_GhiSo_' + new Date().toLocaleDateString('sv') + '.json', 'application/json');
  bao('Đã tải bản sao lưu. Cất nơi an toàn vì có tên khách và số tài khoản.');
}
async function moLuu(f) {
  let j;
  try {
    j = JSON.parse(await f.text()); if (j.loai !== 'ghi-so-ngan-hang' || !Array.isArray(j.ho)) throw new Error('sai loại'); j.ky = j.ky || {};
    for (const h of j.ho) { if (!h.tk || !Array.isArray(h.nho)) throw new Error('thiếu dữ liệu'); if (h.mau) { h.mau = Uint8Array.from(atob(h.mau), c => c.charCodeAt(0)).buffer; if (!docMau(moXlsx(h.mau))) throw new Error('mẫu hỏng'); } }
    for (const k in j.ky) if (!Array.isArray(j.ky[k].gd) || !j.ho.some(h => h.tk === j.ky[k].ho)) throw new Error('thiếu sổ');
    danhDauXuat(j.ky);
  } catch (e) { console.error(e); return tin('loi', 'Tệp này không phải bản sao lưu của app, hoặc đã hỏng.'); }
  if (!Object.keys(HO).length) return gopLuu(j);
  const haiBen = Object.keys(j.ky).filter(k => KY[k] && daLam(KY[k]) && daLam(j.ky[k])).map(k => tenKy(KY[k]));
  tin('canh', `Bản sao lưu${j.luc ? ' ngày ' + new Date(j.luc).toLocaleDateString('vi-VN') : ''} có ${j.ho.length} hộ, ${Object.keys(j.ky).length} sổ. Gộp vào máy này: thêm phần còn thiếu, sổ nào có ở cả hai thì giữ bản có phần đã sửa, hai bên đều sửa thì giữ bản sửa sau cùng.` + (haiBen.length ? ` Sổ ${haiBen.join(', ')} có sửa ở cả hai nơi.` : ''), [['Gộp vào', () => { $('tin').textContent = ''; gopLuu(j); }]]);
}
/** Lấy sổ trong bản sao lưu khi máy chưa có, máy chưa sửa gì, hoặc cả hai đều sửa mà bản sao lưu mới hơn */
const layBan = (a, b) => !b || (daLam(a) !== daLam(b) ? daLam(a) : (a.luc || 0) > (b.luc || 0));
/** Gộp bản sao lưu: không bao giờ đè bản mới hơn trên máy */
function gopLuu(j) {
  luuDo(); const cuH = Object.fromEntries(Object.entries(HO).map(([k, h]) => [k, { ...h }])), cuK = structuredClone(KY); let them = 0, moi = 0, giu = 0;
  for (const s of j.ho) {
    const c = hoCua(s.tk) || (s.quy || []).filter(q => q.so).map(q => hoCua(q.so)).find(Boolean), h = c ? { ...c } : { ...s, nho: [] }; s.ve = h.tk;
    const lay = new Set(Object.keys(j.ky).filter(k => j.ky[k].ho === s.tk && layBan(j.ky[k], KY[k]))), co = new Set(c ? c.nho.map(n => n.ky) : []);
    h.nho = (c ? c.nho : []).filter(n => !lay.has(n.ky) || !s.nho.some(x => x.ky === n.ky)).concat(s.nho.filter(n => lay.has(n.ky) || !co.has(n.ky)));
    if (c) { const t = new Set((c.daDien || []).map(d => d.ngay.slice(0, 7))); h.daDien = (c.daDien || []).concat((s.daDien || []).filter(d => !t.has(d.ngay.slice(0, 7)))); h.ten = c.ten || s.ten; h.khachLe = c.khachLe || s.khachLe; if (c.danhMuc || s.danhMuc) h.danhMuc = { ...s.danhMuc, ...c.danhMuc }; if (c.nguoi || s.nguoi) { h.nguoi = gopNguoi(c.nguoi, s.nguoi); moiMau.add(h.tk); } if ((!c.mau || c.mauTen === 'khung tạm' && s.mauTen !== 'khung tạm') && s.mau) for (const t of ['mau', 'mauTen', 'quy', 'nghiepVu', 'khoanMuc', 'doiTuong', 'nhanVien']) h[t] = s[t]; }
    HO[h.tk] = h; ghiKho('ho', h.tk, h);
  }
  for (const k in j.ky) {
    const m = KY[k], g2 = j.ky[k].ghi; if (!layBan(j.ky[k], m)) { if (g2) { KY[k] = { ...m, ghi: { ...g2, ...m.ghi } }; ghiKho('ky', k, KY[k]); } giu++; continue; }
    m ? moi++ : them++; KY[k] = { ...j.ky[k], ghi: { ...(m && m.ghi), ...g2 }, ho: j.ho.find(h => h.tk === j.ky[k].ho).ve }; ghiKho('ky', k, KY[k]);
  }
  apMau(); chon = -1; $('oSua').textContent = ''; ve();
  const ks = theoNgay(), chong = ks.flatMap((a, i) => ks.slice(i + 1).filter(b => KY[a].tk === KY[b].tk && KY[b].tu <= KY[a].den).map(b => `${tenKy(KY[a])} và ${tenKy(KY[b])} của ${goiHo(HO[KY[a].ho])}`));
  if (chong.length) tin('canh', `Sổ trùng ngày: ${chong.join('; ')}. Xuất cả hai sẽ ghi trùng giao dịch, chỉ xuất một sổ.`);
  bao(`Đã mở bản sao lưu: thêm ${them} sổ, lấy bản mới hơn cho ${moi} sổ, giữ bản trên máy cho ${giu} sổ.`, () => {
    for (const [t, O, cu] of [['ho', HO, cuH], ['ky', KY, cuK]]) for (const k of Object.keys(O)) if (O[k] !== cu[k]) { if (cu[k]) O[k] = cu[k]; else delete O[k]; ghiKho(t, k, cu[k]); }
    if (!KY[dang]) dang = null; chon = -1; $('oSua').textContent = ''; $('tin').textContent = ''; ve();
  });
}

/* ---------- Gắn nút ---------- */
$('nutChon').onclick = $('nutThem').onclick = () => $('tep').click();
$('tep').onchange = e => { const f = Array.from(e.target.files); e.target.value = ''; nhanTep(f); };
$('nutMo').onclick = () => $('tepLuu').click();
$('tepLuu').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) moLuu(f); };
$('nutLuu').onclick = saoLuu; $('nutXuat').onclick = () => xuat();
$('chonKy').onchange = e => { if (e.target.value) { $('tin').textContent = ''; moKy(e.target.value); } };
$('locXem').onclick = () => { locVang = true; hienToi = 200; veBang(); };
$('locHet').onclick = () => { locVang = false; hienToi = 200; veBang(); };
$('tim').oninput = () => { hienToi = 200; veBang(); };
$('them').onclick = () => { hienToi += 500; veBang(); };
$('than').onclick = e => { const r = e.target.closest('tr[data-i]'); if (r) chonDong(+r.dataset.i); };
function chonDong(i, bang) { luuDo(); chon = i; veBang(); veO(); const r = document.querySelector('.ab-chon'); if (bang && r) r.focus(); }
$('than').onkeydown = e => {
  const r = e.target.closest('tr[data-i]'); if (!r) return; const k = { ArrowDown: r.nextElementSibling, ArrowUp: r.previousElementSibling, Enter: r, ' ': r }[e.key]; if (k === undefined) return;
  e.preventDefault(); if (k && k.dataset.i) chonDong(+k.dataset.i, true); if (e.key === 'Enter' && $('oMa')) $('oMa').focus();
};
$('oSua').onsubmit = nhanO;
// giữ phím Enter không được duyệt liền nhiều dòng
$('oSua').addEventListener('keydown', e => { if (e.target.id === 'oGhi') return; if (e.key === 'Enter' && e.repeat) e.preventDefault(); });
$('oSua').addEventListener('input', e => { if (e.target.id === 'oDg') e.target.dataset.tay = '1'; if (e.target.id === 'oGhi') { clearTimeout(henGhi); henGhi = setTimeout(luuGhi, 300); return; } if (e.target.id !== 'oNhom') { clearTimeout(henDo); henDo = setTimeout(luuDo, 300); } });
// đóng trang thì kho chính có thể ghi không kịp, cất thêm chữ gõ dở vào chỗ ghi tức thì
addEventListener('pagehide', () => { if ($('oGhi') && KY[dang] && KY[dang].dong[chon] && !khoa) try { localStorage.ghiSoGhi = JSON.stringify([dang, khoaGhi(KY[dang].gd[KY[dang].dong[chon].g]), $('oGhi').value.trim()]); } catch (e) { console.error(e); } luuDo(); const y = KY[dang], d = y && y.dong && y.dong[chon]; if (d && d.nhap && !khoa) try { localStorage.ghiSoDo = JSON.stringify([dang, chon, d.st, d.nhap]); } catch (e) { console.error(e); } }); document.addEventListener('visibilitychange', () => { if (document.hidden) luuDo(); });
$('nutGiu').onclick = async () => { if (await giuCho(true)) { khoa = false; await napKho(); ve(); } };
$('oSua').addEventListener('change', e => {
  if (e.target.id === 'oTen') { const t = doiTuongCua(HO[KY[dang].ho]).find(d => d.ten === gon(e.target.value)); $('oMst').value = t ? t.mst || '' : ''; }
  if (e.target.id === 'oMa' && !KY[dang].dong[chon].ma) { const [a, b] = e.target.value.split('|'); if ((DG[b] || DG[a]) && !$('oDg').dataset.tay) $('oDg').value = DG[b] || DG[a]; }
  if (e.target.id !== 'oNhom') luuDo();
});
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('ab-keo'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('ab-keo'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('ab-keo'); nhanTep(e.dataTransfer.files); });
async function napKho() { HO = await docKho('ho'); KY = await docKho('ky'); danhDauXuat(KY);
  if (!khoa) try {
    const [k, i, st, nhap] = JSON.parse(localStorage.ghiSoDo || '[]'), d = KY[k] && KY[k].dong && KY[k].dong[i]; localStorage.removeItem('ghiSoDo');
    if (d && d.st === st) { d.nhap = nhap; luuKy(k); }
  } catch (e) { console.error(e); }
  if (!khoa) try {
    const [k, ma, t] = JSON.parse(localStorage.ghiSoGhi || '[]'), y = KY[k]; localStorage.removeItem('ghiSoGhi');
    if (y && t !== ((y.ghi && y.ghi[ma]) || '')) { y.ghi = { ...y.ghi, [ma]: t }; luuKy(k); }
  } catch (e) { console.error(e); }
  if (!khoa) apMau(); // sổ thả từ bản cũ còn chờ mẫu: điền luôn
  if (!KY[dang]) dang = null; chon = -1; $('oSua').textContent = ''; }
(async () => {
  CSDL = await moDB(); let ok = await giuCho(); if (!ok) { await new Promise(r => setTimeout(r, 400)); ok = await giuCho(); } khoa = !ok; await napKho();
  if (!CSDL) tin('canh', 'Trình duyệt này không cho app lưu tại máy. Mở bằng Chrome hoặc Edge, không dùng cửa sổ ẩn danh.');
  ve(); ghiNotNguoi();
})();
