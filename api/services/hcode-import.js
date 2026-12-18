// นำเข้าข้อมูลหน่วยบริการจากไฟล์ของ hcode.moph.go.th (CSV/Excel) — 18 ธ.ค. 2569 (ผู้ใช้เลือก)
// - เทียบด้วยรหัส 5 หลัก, ฟังก์ชันล้วน (ทดสอบได้โดยไม่ใช้ฐานข้อมูล) — เส้นทางอยู่ใน routes/lookups.js
// - สถานะ: "กำลังใช้งาน" = 1, "ยกเลิก" = 2 (ความหมายเดียวกับ chospital.status เดิม) | ค่าว่างในไฟล์ไม่ทับค่าเดิม
// - ช่องที่เทียบ/อัปเดต: สถานะ ชื่อ ที่อยู่ หมู่ รหัสไปรษณีย์ รหัส 9 หลัก จำนวนเตียง
// - hoscodenew ของ chospital เก็บรหัส 9 หลักรูปแบบเดิม (000001800) → เทียบกับคอลัมน์ "รหัส 9 หลัก" ไม่ใช่ "รหัส 9 หลักใหม่" (AA0000018) — ผู้ใช้เลือก (ประเภทหน่วยบริการไม่เทียบ — ใช้ตอนเพิ่มหน่วยใหม่เท่านั้น)

const HCODE_FIELDS = ['status', 'hosname', 'address', 'mu', 'postcode', 'hoscodenew', 'bed'];
const HCODE_FIELD_LABELS = {
    status: 'สถานะการใช้งาน', hosname: 'ชื่อหน่วยบริการ', address: 'ที่อยู่', mu: 'หมู่',
    postcode: 'รหัสไปรษณีย์', hoscodenew: 'รหัส 9 หลัก', bed: 'จำนวนเตียง',
};
const STATUS_ACTIVE = 1;
const STATUS_CLOSED = 2;

// หัวคอลัมน์ในไฟล์ → ชื่อช่อง (เทียบแบบตัดช่องว่าง) — "อัพเดตล่าสุด(เริ่ม ...)" เทียบด้วยคำขึ้นต้น
const HEADER_KEYS = [
    ['ชื่อ', 'name'], ['รหัส 9 หลัก', 'code9'], ['รหัส 5 หลัก', 'code5'],
    ['ประเภทหน่วยบริการสุขภาพ', 'typeText'], ['เตียงที่ใช้จริง', 'bed'], ['สถานะการใช้งาน', 'statusText'],
    ['ที่อยู่', 'address'], ['รหัสจังหวัด', 'provcode'], ['จังหวัด', 'provname'], ['รหัสอำเภอ', 'distid'],
    ['อำเภอ/เขต', 'distname'], ['รหัสตำบล', 'subdist'], ['หมู่', 'mu'], ['รหัสไปรษณีย์', 'postcode'],
    ['วันที่ปิดบริการ', 'closedDate'],
];
const REQUIRED_KEYS = ['name', 'code5', 'statusText'];

const normHeader = (h) => String(h ?? '').replace(/^\uFEFF/, '').replace(/\s+/g, ' ').trim();

// ค่าในเซลล์: ไฟล์ส่งรหัสเป็น ="00123" (กันเลข 0 หาย) — ตัดออก, "-" = ว่าง
function cleanCell(v) {
    if (v === null || v === undefined) return '';
    let s = String(v).trim();
    const m = /^="(.*)"$/.exec(s);
    if (m) s = m[1].trim();
    if (s === '-') return '';
    return s;
}

// แม็ปหัวคอลัมน์ → ดัชนี (คืน null ถ้าขาดคอลัมน์จำเป็น)
function headerIndex(headers) {
    const hs = (headers || []).map(normHeader);
    const idx = {};
    for (const [label, key] of HEADER_KEYS) {
        const i = hs.indexOf(label);
        if (i >= 0) idx[key] = i;
    }
    const upd = hs.findIndex(h => h.startsWith('อัพเดตล่าสุด'));
    if (upd >= 0) idx.updatedAt = upd;
    const missing = REQUIRED_KEYS.filter(k => idx[k] === undefined);
    return { idx, missing };
}

// ที่อยู่ในไฟล์มีป้ายว่าง เช่น "21/10 ชั้น - ห้อง - หมู่บ้าน - ซอย - ถนน -" → "21/10"
function cleanAddress(s) {
    let a = String(s || '').replace(/\s+/g, ' ').trim();
    a = a.replace(/(^|\s)(ชั้น|ห้อง|หมู่บ้าน|ซอย|ถนน|อาคาร)\s+-(?=\s|$)/g, '$1');
    return a.replace(/\s+/g, ' ').trim();
}

function statusFromText(t) {
    const s = String(t || '').trim();
    if (s === 'กำลังใช้งาน') return STATUS_ACTIVE;
    if (s === 'ยกเลิก') return STATUS_CLOSED;
    return null;
}

// ค่าที่จะเขียนลง chospital (ตามความยาวคอลัมน์) — ค่าที่ใส่ไม่ได้ = '' (ไม่เทียบ/ไม่ทับ)
function fileFieldValues(rec) {
    const digits = (v, n) => (new RegExp(`^\\d{1,${n}}$`).test(v) ? v : '');
    const bed = /^\d+$/.test(rec.bed) && rec.bed.length <= 5 ? String(Number(rec.bed)) : '';
    return {
        status: rec.status,
        hosname: rec.name.slice(0, 255),
        address: cleanAddress(rec.address).slice(0, 255),
        mu: digits(rec.mu, 2) ? rec.mu.padStart(2, '0') : '', // ระบบเก็บ 2 หลัก (00, 03)
        postcode: /^\d{5}$/.test(rec.postcode) ? rec.postcode : '',
        hoscodenew: /^\d{9}$/.test(rec.code9) ? rec.code9 : '',
        bed: bed === '0' ? '' : bed,
    };
}

// แถวดิบ (array) → ระเบียน | null (ไม่มีรหัส 5 หลัก / สถานะอ่านไม่ได้)
function rowToRecord(row, idx) {
    const get = (k) => (idx[k] === undefined ? '' : cleanCell(row[idx[k]]));
    // Excel อาจเก็บรหัสเป็นตัวเลข (เลข 0 นำหน้าหาย) — เติมกลับตามความยาว
    const code = (k, n) => { const v = get(k); return /^\d+$/.test(v) && v.length < n ? v.padStart(n, '0') : v; };
    const code5 = code('code5', 5);
    if (!/^\d{5}$/.test(code5)) return null;
    const rec = {
        code5, name: get('name').replace(/\s+/g, ' '), code9: code('code9', 9), typeText: get('typeText'),
        bed: get('bed'), statusText: get('statusText'), address: get('address'), provcode: code('provcode', 2),
        provname: get('provname'), distid: code('distid', 4), distname: get('distname'), subdist: code('subdist', 6),
        mu: get('mu'), postcode: get('postcode'), closedDate: get('closedDate'), updatedAt: get('updatedAt'),
    };
    rec.status = statusFromText(rec.statusText);
    if (!rec.name) return null;
    return rec;
}

// ตาราง (แถวแรก = หัวคอลัมน์) → { records, skipped, missing } — รหัสซ้ำในไฟล์ = ใช้แถวที่อัปเดตล่าสุด (แถวท้าย)
function parseHcodeTable(aoa) {
    if (!Array.isArray(aoa) || aoa.length === 0) return { records: [], skipped: 0, missing: REQUIRED_KEYS.slice() };
    const { idx, missing } = headerIndex(aoa[0]);
    if (missing.length) return { records: [], skipped: 0, missing };
    const byCode = new Map();
    let skipped = 0;
    for (const row of aoa.slice(1)) {
        if (!Array.isArray(row) || row.every(c => cleanCell(c) === '')) continue;
        const rec = rowToRecord(row, idx);
        if (!rec) { skipped++; continue; }
        byCode.set(rec.code5, rec);
    }
    return { records: [...byCode.values()], skipped, missing: [] };
}

// ข้อความประเภทในไฟล์ → รหัส chostype (ชื่อตรง หรือชื่อที่ไฟล์เขียนต่างไป) | null = ให้ผู้ดูแลเลือกเอง
const TYPE_ALIASES = {
    'ศูนย์สุขภาพชุมชน ของ รพ. / เมือง (ศสม.)': '08',
    'ศูนย์บริการสาธารณสุข อปท.': '13',
};
function mapHostype(typeText, chostypes) {
    const t = String(typeText || '').replace(/\s+/g, ' ').trim();
    if (!t) return null;
    const hit = (chostypes || []).find(c => String(c.hostypename || '').replace(/\s+/g, ' ').trim() === t);
    if (hit) return String(hit.hostypecode);
    const alias = TYPE_ALIASES[t];
    return alias && (chostypes || []).some(c => String(c.hostypecode) === alias) ? alias : null;
}

const sameVal = (field, a, b) => {
    const x = String(a ?? '').trim();
    const y = String(b ?? '').trim();
    if (field === 'bed' || field === 'status') return x !== '' && y !== '' ? Number(x) === Number(y) : x === y;
    if (field === 'address' || field === 'hosname') return x.replace(/\s+/g, ' ') === y.replace(/\s+/g, ' ');
    return x === y;
};

// เทียบกับ chospital — local = แถว chospital, records = จาก parseHcodeTable
// คืน changed (รหัสที่มีในระบบและต่างกัน), added (มีในไฟล์ จังหวัดเดียวกับระบบ แต่ไม่มีในระบบ), missing (มีในระบบ ไม่มีในไฟล์)
function compareHospitals(local, records, { chostypes = [], districts = [] } = {}) {
    const localMap = new Map((local || []).map(h => [String(h.hoscode).trim(), h]));
    const provinces = new Set((local || []).map(h => String(h.provcode || String(h.distid || '').slice(0, 2)).trim()).filter(Boolean));
    const distSet = new Set((districts || []).map(d => String(d.distid)));
    const changed = [];
    const added = [];
    const seen = new Set();
    let unchanged = 0;
    let otherProvince = 0;
    for (const rec of records || []) {
        const h = localMap.get(rec.code5);
        const vals = fileFieldValues(rec);
        if (h) {
            seen.add(rec.code5);
            const diffs = [];
            for (const f of HCODE_FIELDS) {
                const to = vals[f];
                if (to === null || to === undefined || to === '') continue; // ค่าว่างในไฟล์ไม่ทับ
                const from = h[f] === null || h[f] === undefined ? '' : String(h[f]).trim();
                if (!sameVal(f, from, to)) diffs.push({ field: f, from, to: String(to) });
            }
            if (diffs.length) changed.push({ hoscode: rec.code5, hosname: h.hosname, hostype: h.hostype, distid: h.distid, closed_date: rec.closedDate, diffs });
            else unchanged++;
            continue;
        }
        if (!provinces.has(rec.provcode)) { otherProvince++; continue; }
        const hostype = mapHostype(rec.typeText, chostypes);
        const distOk = /^\d{4}$/.test(rec.distid) && (!distSet.size || distSet.has(rec.distid));
        added.push({
            hoscode: rec.code5, hosname: vals.hosname, type_text: rec.typeText, hostype, distid: distOk ? rec.distid : null,
            distname: rec.distname, status: rec.status, status_text: rec.statusText, closed_date: rec.closedDate,
            values: vals, subdist: /^\d{6}$/.test(rec.subdist) ? rec.subdist : '',
            problem: !distOk ? 'ไม่พบอำเภอในระบบ' : (rec.status === null ? 'อ่านสถานะไม่ได้' : null),
        });
    }
    const missing = (local || []).filter(h => !seen.has(String(h.hoscode).trim()) && provinces.size && records && records.length)
        .map(h => ({ hoscode: String(h.hoscode).trim(), hosname: h.hosname, status: h.status }));
    changed.sort((a, b) => a.hoscode.localeCompare(b.hoscode));
    added.sort((a, b) => a.hoscode.localeCompare(b.hoscode));
    return {
        changed, added, missing, unchanged, other_province: otherProvince,
        summary: {
            file_records: (records || []).length, matched: seen.size, changed: changed.length, added: added.length, missing: missing.length, unchanged,
            to_close: changed.filter(c => c.diffs.some(d => d.field === 'status' && Number(d.to) === STATUS_CLOSED)).length,
            to_open: changed.filter(c => c.diffs.some(d => d.field === 'status' && Number(d.to) === STATUS_ACTIVE)).length,
        },
    };
}

module.exports = {
    HCODE_FIELDS, HCODE_FIELD_LABELS, STATUS_ACTIVE, STATUS_CLOSED, cleanCell, cleanAddress, statusFromText, headerIndex,
    parseHcodeTable, mapHostype, fileFieldValues, compareHospitals,
};
