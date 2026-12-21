/* ===== SỔ NGƯỜI QUEN: mỗi hộ một sổ, khai một lần dùng cho mọi tháng ===== */
let xemNg = false, hoNg = null, locNg = 'chua', hienNg = 100, moNg = '', giuNg = new Set();
const nhoKhoa = new WeakMap(), khoaG = g => { let k = nhoKhoa.get(g); if (k === undefined) nhoKhoa.set(g, k = khoaNguoi(g)); return k; };
/** Giao dịch với một người hay công ty cụ thể, không phải ngân hàng, tiền mặt, ví điện tử */
const coNguoi = g => benNgoai(g) && !tkVay(g) && !laTienMat(g) && !laVi(g) && khoaG(g).length > 3;
const kyCua = h => theoNgay().filter(k => KY[k].ho === h.tk && KY[k].dong);
/** Mọi người của một hộ, gom các cách viết tên đã khai là một người */
function dsNguoi(h) {
  const so = h.nguoi || [], dm = dungDM(h), m = new Map(), theoK = new Map();
  const moi = (id, n) => { const p = { id, n, ten: new Map(), vao: 0, ra: 0, sl: 0, vang: 0, gd: [], tk: new Set() }; m.set(id, p); return p; };
  for (const n of so) { const p = moi(n.goc.length ? ruotTen(n.goc[0]) : 'tay-' + n.id, n); n.goc.forEach(t => { p.ten.set(ruotTen(t), t); theoK.set(ruotTen(t), p); }); }
  for (const k of kyCua(h)) {
    const y = KY[k], vang = new Set(y.dong.filter(d => d.tt === 'xem').map(d => d.g));
    y.gd.forEach((g, i) => {
      if (!coNguoi(g)) return; const c = khoaG(g); let p = theoK.get(c); if (!p) theoK.set(c, p = moi(c, null));
      if (!p.ten.has(c)) p.ten.set(c, tenThat(g)); p.vao += g.co || 0; p.ra += g.no || 0; p.sl++; if (vang.has(i)) p.vang++; p.gd.push({ g, k, vang: vang.has(i) }); const t = soTK(g); if (t) p.tk.add(t);
    });
  }
  for (const p of m.values()) {
    const x = dm && (p.n ? dm.ds.find(d => d.so === p.n) : timNguoi(dm, p.id)), l = x ? x.loai : '';
    p.hien = { ten: (x && x.ten) || Array.from(p.ten.values())[0] || '', mst: (x && x.mst) || '', vai: vaiTu(l), viec: viecTu(l), ghi: (p.n && p.n.ghi) || '' };
    p.chua = !p.hien.vai && p.vang > 0;
  }
  return Array.from(m.values()).sort((a, b) => b.chua - a.chua || b.vao + b.ra - a.vao - a.ra);
}
const nhanVai = (v, w) => v ? TEN_VAI[v] + (w ? ', ' + w : '') : 'Chưa rõ';
const CHON_VAI = [['', ''], ['chu', ''], ['nha', ''], ...VAI.map(w => ['nha', w]), ...VAI.map(w => ['lam', w]), ['lam', ''], ['vay', ''], ['khach', ''], ['ncc', '']];
const taoNguoi = t => ({ id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), goc: [], ten: '', mst: '', vai: '', viec: '', ghi: '', tk: [], luc: Date.now(), ...t });
/** Công ty này đã khai ở hộ khác: chỉ gợi ý, chị bấm mới nhận. Người thường không gợi ý vì dễ trùng tên */
function goiYHo(h, p) {
  if (p.hien.mst || !LA_CTY.test(boDau(Array.from(p.ten.values()).join(' ')))) return null;
  for (const o of Object.values(HO)) if (o !== h) { const dm = dungDM(o); if (!dm) continue; for (const k of p.ten.keys()) { const x = timNguoi(dm, k); if (x && x.mst) return { ten: x.ten, mst: x.mst, ho: o }; } }
  return null;
}
/** Các dòng theo số thứ tự giao dịch, để sổ vài nghìn dòng vẫn nhanh */
const khoTheoG = new WeakMap(), theoG = y => { let m = khoTheoG.get(y.dong); if (!m) { m = new Map(); y.dong.forEach(d => m.has(d.g) ? m.get(d.g).push(d) : m.set(d.g, [d])); khoTheoG.set(y.dong, m); } return m; };
/** Điền lại các dòng app còn chưa chắc sau khi khai vai. Dòng chị đã sửa tay giữ nguyên. Dòng vàng đã xuất thì đổi và nhớ là đã sửa sau khi xuất */
function dienLai(h, ks) {
  let doi = 0, daXuat = 0, giu = 0; const net = d => ['ma', 'km', 'ten', 'mst', 'dg', 'nv', 'hd', 'kt', 'tt', 'ly'].map(c => d[c] || '').join('|');
  for (const k of kyCua(h)) {
    const y = KY[k]; let hn = null, co = false, xuat = false;
    const dong = y.gd.flatMap((g, i) => {
      const cu = theoG(y).get(i) || []; if (ks && !ks.has(khoaG(g))) return cu;
      if (!cu.length || !cu.every(d => (d.tt === 'xem' || !d.daXuat && (TU_GHI.test(d.ly) || d.ly === 'Khách lẻ chuyển khoản' && (h.nguoi || []).some(n => n.vai && coKhoa(n, khoaG(g))))) && !d.tay && !d.nhap && !/mẫu/.test(d.ly))) {
        // dòng trắng đã xuất thì không tự đổi, chỉ đếm để nhắc chị
        if (cu.length && cu.every(d => d.daXuat && d.tt === 'ok' && !d.tay && !d.nhap && !/mẫu/.test(d.ly)) && coNguoi(g)) { const m = dienDong(g, i, hn = hn || hoNho(k)); if (m.length !== cu.length || m.some((d, j) => d.ma !== cu[j].ma || d.ten !== cu[j].ten || String(d.mst || '') !== String(cu[j].mst || ''))) giu += cu.length; }
        return cu;
      }
      const moi = dienDong(g, i, hn = hn || hoNho(k)); if (moi.length === cu.length && moi.every((d, j) => net(d) === net(cu[j]))) return cu;
      co = true; doi += moi.length; if (cu.some(d => d.daXuat)) { xuat = true; daXuat += moi.length; moi.forEach(d => { d.daXuat = true; d.suaSau = true; }); } return moi;
    });
    if (co) { y.dong = dong; if (xuat) y.xuat = null; luuKy(k); }
  }
  return { doi, daXuat, giu };
}
/** Đổi sổ người của một hộ, điền lại dòng, báo và cho hoàn tác */
function suaSo(h, lam, ks, loi) {
  if (khoa) return; const cu = structuredClone(h.nguoi || []), cuK = kyCua(h).map(k => [k, KY[k], KY[k].dong, KY[k].xuat]);
  h.nguoi = structuredClone(h.nguoi || []); lam(h.nguoi); ghiKho('ho', h.tk, h);
  const r = ks === false ? null : dienLai(h, ks), con = kyCua(h).reduce((s, k) => s + KY[k].dong.filter(d => d.tt === 'xem').length, 0);
  const lui = () => { h.nguoi = cu; ghiKho('ho', h.tk, h); for (const [k, y, dong, xuat] of cuK) if (KY[k] === y && y.dong !== dong) { y.dong = dong; y.xuat = xuat; luuKy(k); } chon = -1; $('oSua').textContent = ''; ve(); bao('Đã trả lại như trước.'); };
  chon = -1; $('oSua').textContent = '';
  bao((loi || 'Đã nhớ.') + (r && r.doi ? ` App điền lại ${r.doi} dòng${r.daXuat ? `, trong đó ${r.daXuat} dòng đã xuất trước đó, nên xuất lại` : ''}.` : '') + (r && r.giu ? ` Có ${r.giu} dòng đã xuất giữ như cũ, nay khác với Sổ người quen: kiểm và sửa tay nếu cần.` : '') + (r && cuK.length ? ` Hộ này còn ${con} dòng cần xem.` : ''), lui);
  return r;
}
function moNguoi(tk, tim, mo) {
  luuDo(); hoNg = tk || (KY[dang] && KY[dang].ho) || Object.keys(HO)[0]; xemNg = true; hienNg = 100; moNg = mo || ''; giuNg = new Set(); $('timNg').value = tim || ''; locNg = !tim && dsNguoi(HO[hoNg]).some(p => p.chua) ? 'chua' : 'het'; $('tin').textContent = ''; ve(); scrollTo(0, 0);
}
function locNguoi(ds) {
  const q = boDau($('timNg').value).trim(); if (q) return ds.filter(p => boDau([...p.ten.values(), p.hien.ten, p.hien.mst, p.hien.ghi, nhanVai(p.hien.vai, p.hien.viec)].join(' ')).includes(q));
  return locNg === 'chua' ? ds.filter(p => p.chua || giuNg.has(p.id)) : ds;
}
let dsDang = [];
function veNguoi() {
  if (!HO[hoNg]) hoNg = Object.keys(HO)[0]; const h = HO[hoNg]; if (!h) { xemNg = false; return ve(); }
  $('chonHo').innerHTML = Object.values(HO).sort((a, b) => goiHo(a).localeCompare(goiHo(b), 'vi')).map(x => `<option value="${e_(x.tk)}"${x === h ? ' selected' : ''}>${e_(goiHo(x))}</option>`).join('');
  dsDang = dsNguoi(h); demNguoi();
  const ds = locNguoi(dsDang), tim = $('timNg').value.trim(); if (!tim && locNg === 'chua') ds.forEach(p => giuNg.add(p.id));
  $('thanNg').innerHTML = ds.slice(0, hienNg).map(p => dongNguoi(h, p)).join('') || `<tr><td colspan="7" class="ab-trong">${tim ? `Chưa có ai tên “${e_(tim)}”. <button type="button" class="btn btn-secondary btn-sm" data-o="themTay">Thêm người này vào sổ</button>` : dsDang.length ? 'Không còn ai chưa rõ. Bấm Tất cả để xem những người đã khai.' : 'Thả sổ ngân hàng của hộ này vào, app sẽ tự lập danh sách.'}</td></tr>`;
  $('themNg').innerHTML = ds.length > hienNg ? `<button class="btn btn-secondary" type="button">Hiện thêm, còn ${ds.length - hienNg} người</button>` : '';
  $('dsGop').innerHTML = moNg ? dsDang.filter(p => p.id !== moNg).slice(0, 2000).map(p => `<option value="${e_(p.ten.size ? Array.from(p.ten.values())[0] : p.hien.ten)}">`).join('') : '';
}
function demNguoi() {
  const n = dsDang.filter(p => p.chua).length; $('locChua').textContent = `Chưa rõ (${n})`; $('locNgHet').textContent = `Tất cả (${dsDang.length})`;
  $('locChua').setAttribute('aria-pressed', locNg === 'chua'); $('locNgHet').setAttribute('aria-pressed', locNg !== 'chua'); $('nutHoi').disabled = !n; $('nutNgXuat').disabled = !dsDang.length;
}
const ttNguoi = (h, p) => {
  const y = goiYHo(h, p), m = p.hien.mst && !/^(\d{10}(-?\d{3})?|\d{12})$/.test(p.hien.mst);
  return `${p.vang ? `<span class="tag tag-warn">${p.vang} khoản cần xem</span>` : p.sl ? '<span class="tag tag-ok">Đã xong</span>' : ''}${m ? '<span class="ab-ly">Mã số thuế thường có 10, 12 hoặc 13 số</span>' : ''}${y ? `<button type="button" class="btn btn-secondary btn-sm ab-goiy" data-o="nhan" title="Đã khai ở ${e_(goiHo(y.ho))}">Điền theo hộ khác: ${e_(y.ten)}, MST ${e_(y.mst)}</button>` : ''}`;
};
function dongNguoi(h, p) {
  const i = 'ng' + dsDang.indexOf(p), ten = Array.from(p.ten.values()), v = p.hien, mo = moNg === p.id, o = (c, nhan, gt) => `<td data-nhan="${nhan}"><label class="sr" for="${i + c}">${nhan} của ${e_(v.ten)}</label>${gt}</td>`;
  const inp = c => `<input class="input" id="${i + c}" data-o="${c}" value="${e_(v[c])}" autocomplete="off">`;
  const ds = CHON_VAI.some(([a, b]) => a === v.vai && b === v.viec) ? CHON_VAI : [...CHON_VAI, [v.vai, v.viec]];
  const op = ([a, b]) => `<option value="${a}|${b}"${a === v.vai && b === v.viec ? ' selected' : ''}>${nhanVai(a, b)}</option>`;
  return `<tr data-p="${e_(p.id)}"><td data-nhan="Tên trên sổ ngân hàng"><b>${ten.map(e_).join('<br>') || 'Chưa có trên sổ ngân hàng'}</b><div class="ab-ttng" data-tt>${ttNguoi(h, p)}</div>${p.sl ? `<button type="button" class="btn btn-text btn-sm" data-o="mo" aria-expanded="${mo}">${mo ? 'Ẩn giao dịch' : `Xem ${p.sl} giao dịch`}</button>` : ''}</td>
  <td class="r num" data-nhan="Tiền vào">${p.vao ? tien(p.vao) : ''}</td><td class="r num" data-nhan="Tiền ra">${p.ra ? tien(p.ra) : ''}</td>
  ${o('vai', 'Vai', `<select class="input" id="${i}vai" data-o="vai">${ds.map(op).join('')}</select>`)}${o('ten', 'Tên ghi vào sổ kế toán', inp('ten'))}${o('mst', 'Mã số thuế', inp('mst'))}
  ${o('ghi', 'Ghi chú', `<textarea class="input ab-ghi" id="${i}ghi" data-o="ghi" rows="1">${e_(v.ghi)}</textarea>`)}</tr>${mo ? `<tr class="ab-ct" data-p="${e_(p.id)}"><td colspan="7"><ul>${p.gd.slice(-30).reverse().map(({ g, vang }) => `<li${vang ? ' class="ab-vang"' : ''}><span class="num">${ngayVN(g.ngay)}</span><b class="num">${g.no ? 'Ra' : 'Vào'} ${tien(g.no || g.co)}</b><span>${e_(g.nd)}</span></li>`).join('')}</ul>${p.gd.length > 30 ? `<p class="ab-mo">Mới hiện 30 khoản gần nhất trong ${p.gd.length} khoản.</p>` : ''}
  <div class="ab-gop"><label for="${i}gop">Ngân hàng còn ghi người này bằng tên khác</label><input class="input" id="${i}gop" data-gop list="dsGop" placeholder="Chọn tên kia"><button type="button" class="btn btn-secondary" data-o="gop">Gộp làm một</button>${ten.length > 1 ? ten.slice(1).map(t => `<button type="button" class="btn btn-secondary" data-o="tach" data-ten="${e_(t)}">Tách ${e_(t)}</button>`).join('') : ''}</div></td></tr>` : ''}`;
}
/** Lấy dòng trong sổ người để sửa, chưa có thì lập */
const layNguoi = (so, p, them) => { let n = p.n && so.find(x => x.id === p.n.id); if (!n) { so.push(n = taoNguoi({ goc: Array.from(p.ten.values()) })); them = true; } n.luc = Date.now(); if (them) n.tk = Array.from(new Set([...(n.tk || []), ...p.tk])); return n; };
const tatCa = v => v === 'chu' || v === 'nha'; // chủ hộ, người nhà ảnh hưởng cả dòng nộp rút tiền mặt
function doiNguoi(o) {
  const tr = o.closest('tr[data-p]'), p = dsDang.find(x => x.id === tr.dataset.p), h = HO[hoNg], c = o.dataset.o; if (!p) return;
  let v = c === 'ghi' ? o.value.trim() : gon(o.value), ks = new Set(p.ten.keys());
  if (c === 'vai') {
    const [a, b] = v.split('|'), chu = dsDang.find(x => x !== p && x.hien.vai === 'chu');
    if (a === 'chu' && chu) { o.value = p.hien.vai + '|' + p.hien.viec; $('tin').textContent = ''; tin('canh', `Hộ này đã có chủ hộ là ${chu.hien.ten}. Nếu đúng là người khác thì đổi vai của ${chu.hien.ten} trước.`); $('tin').scrollIntoView({ block: 'nearest' }); return; }
    if (tatCa(a) || tatCa(p.hien.vai)) ks = null;
    suaSo(h, so => { const n = layNguoi(so, p, true); n.vai = a || (p.hien.vai ? 'xoa' : ''); n.viec = b; }, ks, a ? `Đã nhớ ${p.hien.ten} là ${nhanVai(a, b).toLowerCase()}.` : `Đã để ${p.hien.ten} là chưa rõ.`);
  } else { if (v === p.hien[c]) return; suaSo(h, so => { layNguoi(so, p)[c] = v; }, c === 'ghi' ? false : tatCa(p.hien.vai) ? null : ks); }
  // chỉ đổi chữ trạng thái, không vẽ lại ô để chị gõ tiếp ô bên cạnh không bị mất chỗ
  dsDang = dsNguoi(h); demNguoi();
  for (const r of $('thanNg').querySelectorAll('tr[data-p]:not(.ab-ct)')) { const q = dsDang.find(x => x.id === r.dataset.p), t = r.querySelector('[data-tt]'); if (q && t) t.innerHTML = ttNguoi(h, q); }
  if (c === 'ten' && !v) { const q = dsDang.find(x => x.id === p.id); if (q) o.value = q.hien.ten; }
}
function bamNguoi(b) {
  const h = HO[hoNg], c = b.dataset.o;
  if (c === 'themTay') { const t = gon($('timNg').value); suaSo(h, so => so.push(taoNguoi({ ten: t })), false, `Đã thêm ${t}. Chọn vai cho người này.`); return veNguoi(); }
  const p = dsDang.find(x => x.id === b.closest('tr').dataset.p); if (!p) return; const ks = tatCa(p.hien.vai) ? null : new Set(p.ten.keys());
  if (c === 'mo') { moNg = moNg === p.id ? '' : p.id; veNguoi(); const n = $('thanNg').querySelector(`tr[data-p="${CSS.escape(p.id)}"] [data-o=mo]`); if (n) n.focus(); return; }
  if (c === 'nhan') { const y = goiYHo(h, p); if (y) suaSo(h, so => Object.assign(layNguoi(so, p), { ten: y.ten, mst: y.mst }), ks, `Đã ghi ${y.ten}.`); }
  if (c === 'tach') suaSo(h, so => { const n = layNguoi(so, p), t = b.dataset.ten; n.goc = n.goc.filter(x => x !== t); so.push(taoNguoi({ goc: [t] })); }, null, `Đã tách ${b.dataset.ten} thành người riêng.`);
  if (c === 'gop') {
    const o = b.parentNode.querySelector('[data-gop]'), k = ruotTen(o.value), q = k && dsDang.find(x => x !== p && (x.ten.has(k) || ruotTen(x.hien.ten) === k));
    if (!q) { bao('Chọn một tên có trong danh sách.'); return o.focus(); }
    if (q.hien.vai && p.hien.vai && (q.hien.vai !== p.hien.vai || q.hien.viec !== p.hien.viec)) { $('tin').textContent = ''; return tin('canh', `${p.hien.ten} là ${nhanVai(p.hien.vai, p.hien.viec).toLowerCase()}, còn ${q.hien.ten} là ${nhanVai(q.hien.vai, q.hien.viec).toLowerCase()}. Chọn cùng vai cho hai tên rồi gộp.`); }
    suaSo(h, so => {
      const n = layNguoi(so, p), m = q.n && so.find(x => x.id === q.n.id); n.goc = Array.from(new Set([...n.goc, ...q.ten.values()])); n.tk = Array.from(new Set([...n.tk, ...q.tk]));
      if (!n.ten) n.ten = p.hien.ten; if (!p.hien.vai && q.hien.vai) { n.vai = q.hien.vai; n.viec = q.hien.viec; } if (!p.hien.mst) n.mst = q.hien.mst;
      if (m) { if (m.ghi) n.ghi = [n.ghi, m.ghi].filter(Boolean).join('. '); so.splice(so.indexOf(m), 1); }
    }, null, `Đã gộp ${q.hien.ten} vào ${p.hien.ten}.`);
    moNg = p.id;
  }
  veNguoi();
}
/** Câu hỏi soạn sẵn để dán gửi chủ hộ */
function cauHoi(h) {
  const ds = dsNguoi(h).filter(p => p.chua), dong = ds.map((p, i) => {
    const v = p.gd.filter(x => x.vang), gd = v.slice(0, 5).map(({ g }) => `- ${ngayVN(g.ngay)}: ${g.no ? 'mình chuyển ra' : 'chuyển vào'} ${tien(g.no || g.co)}, nội dung “${gon(g.nd).slice(0, 120)}”`);
    return `${i + 1}. ${Array.from(p.ten.values()).join(' / ')}\n${gd.join('\n')}${v.length > 5 ? `\n- và ${v.length - 5} khoản nữa` : ''}`;
  });
  return { n: ds.length, chu: `${goiHo(h)}: nhờ anh/chị cho biết những người dưới đây là ai (người nhà, người làm, cho mượn tiền, khách hàng hay nhà cung cấp) và khoản tiền này là tiền gì.\n\n${dong.join('\n\n')}` };
}
async function chepHoi(h) {
  const { n, chu } = cauHoi(h); if (!n) return bao('Không còn ai chưa rõ.');
  let ok = false; try { await navigator.clipboard.writeText(chu); ok = true; } catch (e) { const t = document.createElement('textarea'); t.value = chu; document.body.append(t); t.select(); try { ok = document.execCommand('copy'); } catch (_) { ok = false; } t.remove(); }
  if (ok) return bao(`Đã chép câu hỏi về ${n} người. Dán vào Zalo để gửi chủ hộ.`);
  $('tin').textContent = ''; tin('canh', 'Trình duyệt không cho chép tự động. Bôi đen chữ bên dưới rồi bấm Ctrl+C.'); const t = document.createElement('textarea'); t.className = 'input ab-chep'; t.setAttribute('aria-label', 'Câu hỏi gửi chủ hộ'); t.value = chu; $('tin').lastChild.append(t); t.select();
}
/* ---------- Xuất, nhập bằng Excel ---------- */
function xuatNguoi(h) {
  const ds = dsNguoi(h), dong = [['SỔ NGƯỜI QUEN'], ['HỘ KINH DOANH: ' + goiHo(h)], ['Số tài khoản: ' + h.tk], ['Sửa các cột Tên, Loại, MST, Ghi chú rồi thả lại tệp vào app. Cột Loại ghi một trong các vai: ' + CHON_VAI.map(v => nhanVai(...v)).join(' / ')], [],
    ['Mã', 'Tên trên sổ ngân hàng', 'Tên', 'Loại', 'MST', 'Ghi chú', 'Tiền vào', 'Tiền ra'],
    ...ds.map((p, i) => ['N' + String(i + 1).padStart(3, '0'), Array.from(p.ten.values()).join('; '), p.hien.ten, nhanVai(p.hien.vai, p.hien.viec), p.hien.mst, p.hien.ghi, p.vao, p.ra])];
  taiVe(taoXlsx('NguoiQuen', dong, [8, 44, 44, 24, 18, 44, 16, 16], 5), `SoNguoiQuen_${chuSo(h.ten).slice(0, 30) || h.tk}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); bao(`Đã tải sổ ${ds.length} người.`);
}
/** Nhận lại tệp Excel: ô có chữ thì lấy, ô trống hay “Chưa rõ” thì giữ điều đã khai trong app */
function nhapNguoi(h, ds) {
  const cu = dsNguoi(h), la = [], gap = new Map(); let chu = cu.find(p => p.hien.vai === 'chu');
  // một người ghi hai dòng trong tệp: gộp lại, hai vai khác nhau thì hỏi chứ không tự chọn
  ds = ds.filter(r => {
    const ks = r.goc.length ? r.goc.map(ruotTen) : ['tay-' + chuSo(r.ten)], a = ks.map(k => gap.get(k)).find(Boolean); if (!a) { const o = { ...r }; ks.forEach(k => gap.set(k, o)); Object.assign(r, { o }); return true; }
    a.goc = Array.from(new Set([...a.goc, ...r.goc])); ks.forEach(k => gap.set(k, a)); a.mst = a.mst || r.mst; a.ghi = a.ghi || r.ghi; const v = vaiTu(a.loai) + viecTu(a.loai), w = vaiTu(r.loai) + viecTu(r.loai);
    if (!a.lech && v && w && v !== w) { a.lech = true; la.push(`${r.ten} (hai dòng ghi hai vai: ${a.loai}, ${r.loai})`); } else if (!v) a.loai = r.loai; if (a.lech) a.loai = ''; return false;
  }).map(r => r.o);
  const doi = ds.map(r => {
    const ks = r.goc.map(ruotTen), p = cu.find(p => ks.some(k => p.ten.has(k))) || cu.find(p => !r.goc.length && chuSo(p.hien.ten) === chuSo(r.ten)), v = p ? p.hien : { ten: r.goc[0] || '', mst: '', vai: '', viec: '', ghi: '' };
    let vai = vaiTu(r.loai), viec = viecTu(r.loai); if (!vai && r.loai && !/^(chưa rõ|chờ hỏi)/i.test(r.loai)) la.push(`${r.ten} (${r.loai})`);
    if (vai === 'chu') { if (chu && chu !== p) { la.push(`${r.ten} (đã có chủ hộ khác)`); vai = viec = ''; } else chu = p || r; }
    const m = {}; if (r.ten && r.ten !== v.ten) m.ten = r.ten; if (r.mst && r.mst !== v.mst) m.mst = r.mst; if (r.ghi && r.ghi !== v.ghi) m.ghi = r.ghi; if (vai && (vai !== v.vai || viec !== v.viec)) Object.assign(m, { vai, viec });
    // gộp tên khai trong tệp: chỉ khi các tên kia chưa thuộc người khác đã khai
    const them = p ? r.goc.filter(t => !p.ten.has(ruotTen(t)) && !cu.some(q => q !== p && q.n && q.ten.has(ruotTen(t)))) : []; return Object.keys(m).length || them.length ? { p, r, m, them } : null;
  }).filter(Boolean);
  if (doi.length) suaSo(h, so => { for (const { p, r, m, them } of doi) { let x; if (p) x = layNguoi(so, p, !!m.vai); else so.push(x = taoNguoi({ goc: r.goc, ten: r.ten })); Object.assign(x, m); x.goc = Array.from(new Set([...x.goc, ...them])); } }, null, `Đã nhận sổ người quen của ${goiHo(h)}: ${doi.length} người có thay đổi.`);
  else bao(`Sổ người quen của ${goiHo(h)} không có gì mới.`);
  if (la.length) tin('canh', `App chưa nhận vai của ${la.slice(0, 5).join('; ')}${la.length > 5 ? ` và ${la.length - 5} người nữa` : ''}. Chọn lại trong Sổ người quen.`);
}
/** Gộp hai sổ người: trùng người thì lấy bản khai sau, tên viết khác chỉ bản cũ có thì vẫn giữ */
function gopNguoi(a, b) {
  const ra = []; for (const n of [...(a || []), ...(b || [])].sort((x, y) => (y.luc || 0) - (x.luc || 0))) {
    if (ra.some(x => x.id === n.id) && !n.goc.length) continue;
    const tay = !n.goc.length && ra.find(x => chuSo(x.ten) === chuSo(n.ten)); if (tay) { tay.mst = tay.mst || n.mst; tay.ghi = tay.ghi || n.ghi; continue; }
    const co = new Set(ra.flatMap(x => x.goc.map(ruotTen))), goc = n.goc.filter(t => !co.has(ruotTen(t))); if (n.goc.length && !goc.length) continue;
    ra.push({ ...n, goc, ...(ra.some(x => x.id === n.id) ? { id: taoNguoi().id } : {}) });
  } return ra;
}
/* ---------- Ghi chú riêng từng giao dịch ---------- */
const khoaGhi = g => maGd(g, 0), ghiCua = (y, g) => (y.ghi && y.ghi[khoaGhi(g)]) || '';
/** Đổi sang bản sổ khác của cùng kỳ: ghi chú đi theo giao dịch */
const chuyenGhi = (cu, gd, noi) => { const ra = { ...cu.ghi }; gd.forEach((g, i) => { const t = noi[i] >= 0 && ghiCua(cu, cu.gd[noi[i]]); if (t) ra[khoaGhi(g)] = t; }); return ra; };
let henGhi;
function luuGhi() {
  clearTimeout(henGhi); const y = KY[dang], o = $('oGhi'), d = y && y.dong && y.dong[chon]; if (!o || !d || khoa) return;
  const g = y.gd[d.g], t = o.value.trim(); if (t === ghiCua(y, g)) return; y.ghi = { ...y.ghi, [khoaGhi(g)]: t }; luuKy();
}
/** Dòng đang xem là của ai theo sổ người quen */
function veQuen(h, g) {
  if (!coNguoi(g)) return ''; const dm = dungDM(h), x = dm && timNguoi(dm, khoaG(g)), v = x ? vaiTu(x.loai) : '', ghi = x && x.so && x.so.ghi;
  return `<div class="ab-quen"><span>${v ? `Trong sổ người quen: <b>${e_(nhanVai(v, viecTu(x.loai)))}</b>` : 'Chưa rõ người này là ai'}${ghi ? `<br>${e_(ghi)}` : ''}</span><button type="button" class="btn btn-secondary btn-sm" id="nutKhai">${v ? 'Sửa vai' : 'Khai người này'}</button></div>`;
}
function hoiNguoi(h) {
  const ds = $('hopLe').hidden ? dsNguoi(h) : [], n = ds.filter(p => p.chua).length, chu = ds.filter(p => p.n && p.n.vai === 'chu');
  if (chu.length > 1) return hop('hopNguoi', `Sổ người quen của hộ này đang có ${chu.length} chủ hộ: ${chu.map(p => p.hien.ten).join(', ')}. Chọn lại để chỉ còn một người.`, [['Chọn lại', () => moNguoi(h.tk, 'CHỦ HỘ')]]);
  hop('hopNguoi', n ? `Hộ này có ${n} người chưa rõ là ai. Khai một lần trong Sổ người quen, các tháng sau app tự nhớ.` : '', [['Khai ngay', () => moNguoi(h.tk)], ['Chép câu hỏi gửi chủ hộ', () => chepHoi(h)]]);
}
$('nutNguoi').onclick = () => moNguoi(); $('nutVe').onclick = () => { xemNg = false; chon = -1; $('tin').textContent = ''; ve(); };
$('chonHo').onchange = e => moNguoi(e.target.value);
$('locChua').onclick = () => { locNg = 'chua'; giuNg = new Set(); $('timNg').value = ''; hienNg = 100; veNguoi(); };
$('locNgHet').onclick = () => { locNg = 'het'; $('timNg').value = ''; hienNg = 100; veNguoi(); };
$('timNg').oninput = () => { hienNg = 100; veNguoi(); }; $('themNg').onclick = () => { hienNg += 200; veNguoi(); };
$('thanNg').addEventListener('change', e => { if (e.target.matches('[data-o]')) doiNguoi(e.target); });
$('thanNg').addEventListener('click', e => { const b = e.target.closest('button[data-o]'); if (b) bamNguoi(b); });
$('nutHoi').onclick = () => chepHoi(HO[hoNg]); $('nutNgXuat').onclick = () => xuatNguoi(HO[hoNg]); $('nutNgNhap').onclick = () => $('tep').click();
$('oSua').addEventListener('click', e => { if (e.target.id === 'nutKhai') { const y = KY[dang], g = y.gd[y.dong[chon].g]; moNguoi(y.ho, tenThat(g)); } });
/** Tải lại hay đóng trang khi ô trong Sổ người quen đang gõ dở: cất lại, mở app thì ghi nốt */
addEventListener('pagehide', () => { const o = document.activeElement, tr = o && xemNg && !khoa && o.closest('#thanNg tr[data-p]'); if (tr && /^(ten|mst|ghi)$/.test(o.dataset.o)) try { localStorage.ghiSoNguoi = JSON.stringify([hoNg, tr.dataset.p, o.dataset.o, o.value]); } catch (e) { console.error(e); } });
function ghiNotNguoi() {
  let a; try { a = JSON.parse(localStorage.ghiSoNguoi || '[]'); localStorage.removeItem('ghiSoNguoi'); } catch (e) { return console.error(e); }
  const [tk, id, c, v0] = a, h = HO[tk], p = h && !khoa && dsNguoi(h).find(x => x.id === id); if (!p) return;
  const v = c === 'ghi' ? v0.trim() : gon(v0); if (v !== (p.hien[c] || '')) suaSo(h, so => { layNguoi(so, p)[c] = v; }, c === 'ghi' ? false : tatCa(p.hien.vai) ? null : new Set(p.ten.keys()), `Đã ghi nốt phần gõ dở của ${p.hien.ten}.`);
}
