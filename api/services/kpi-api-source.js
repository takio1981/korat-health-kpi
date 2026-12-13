// ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออก <table_process> โดยตรง (13 ธ.ค. 2569 — ผู้ใช้เลือก)
// - ตั้งค่าต่อตัวชี้วัด (super_admin เท่านั้น) ตาราง kpi_api_sources — ตัวชี้วัดที่เปิดใช้ = การส่งออกปกติ (performKpiExport/checkKpiChanges) ข้ามตัวนี้
// - รูปแบบ JSON 2 แบบ: 'monthly' = 1 แถวต่อหน่วยบริการ × เดือน | 'wide' = 1 แถวต่อหน่วยบริการ มี 12 เดือน — data_path ชี้ array (เช่น data.items)
// - ค่าว่างไม่ทับ ไม่ลบแถว (เขียนเฉพาะช่องที่ API มีค่าและต่างจากเดิม) | ปีงบตามที่ API ส่งมา (ไม่มีฟิลด์ปี = ปีที่สั่งดึง) | ใส่ {year} ใน URL ได้
// - ยืนยันตัวตน: none | bearer | header | query (ค่าลับเข้ารหัส bkEncrypt) | URL: https ทุกที่, http เฉพาะเครือข่ายภายใน (ตรวจ IP ที่ resolve ได้ทุกตัว)
// - ดึงตามเวลา: วันในสัปดาห์ + เวลา ต่อตัวชี้วัด (jobs/kpi-api-source.js) ไม่ส่ง KHD ต่อ

const dns = require('dns').promises;
const net = require('net');
const db = require('../db');
const kpiFormula = require('../kpi-formula');
const { bkEncrypt, bkDecrypt } = require('./backup');
const { currentFiscalYear } = require('../core/fiscal-year');

const MONTHS = ['m10', 'm11', 'm12', 'm01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09'];
const FORMATS = ['monthly', 'wide'];
const AUTH_TYPES = ['none', 'bearer', 'header', 'query'];
const FETCH_TIMEOUT_MS = 30000;
const MAX_BYTES = 20 * 1024 * 1024;
const MAX_ROWS = 50000;
const VALUE_MAX = 100;

const MONTH_NAMES = {
    jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
    'ม.ค.': 1, 'ก.พ.': 2, 'มี.ค.': 3, 'เม.ย.': 4, 'พ.ค.': 5, 'มิ.ย.': 6, 'ก.ค.': 7, 'ส.ค.': 8, 'ก.ย.': 9, 'ต.ค.': 10, 'พ.ย.': 11, 'ธ.ค.': 12,
};

function apiErr(status, code, message) { const e = new Error(message); e.status = status; e.code = code; return e; }

// ---------- ฟังก์ชันล้วน ----------

/** เดือน (1–12, "01", "m10", "oct", "ต.ค.") → คีย์คอลัมน์ m01…m12 | ไม่รู้จัก = null */
function monthKeyOf(v) {
    if (v === null || v === undefined) return null;
    let s = String(v).trim().toLowerCase();
    if (/^m\d{1,2}$/.test(s)) s = s.slice(1);
    let n = /^\d{1,2}$/.test(s) ? Number(s) : (MONTH_NAMES[s] || MONTH_NAMES[s.slice(0, 3)] || null);
    if (!n || n < 1 || n > 12) return null;
    return 'm' + String(n).padStart(2, '0');
}

/** ปีงบ พ.ศ. 4 หลัก (2500–2699) | อื่น = null (ไม่เดาแปลง ค.ศ.) */
function fiscalYearOf(v) {
    const s = String(v ?? '').trim();
    if (!/^\d{4}$/.test(s)) return null;
    const n = Number(s);
    return n >= 2500 && n <= 2699 ? s : null;
}

/** รหัสหน่วยบริการ: ตัวเลขที่ขาด 0 นำหน้า → เติมให้ครบ 5 หลัก */
function hospcodeOf(v) {
    if (v === null || v === undefined) return null;
    let s = String(v).trim();
    if (/^\d{1,5}$/.test(s)) s = s.padStart(5, '0');
    return /^[0-9A-Za-z]{5}$/.test(s) ? s : null;
}

/** ค่าในช่อง: ว่าง = null, ตัวเลข/ข้อความ = string, อื่น (object/array/boolean) = undefined (ค่าไม่ถูกต้อง) */
function cellOf(v) {
    if (v === null || v === undefined) return null;
    if (typeof v === 'number') return Number.isFinite(v) ? String(v) : undefined;
    if (typeof v === 'string') { const t = v.trim(); return t === '' ? null : t; }
    return undefined;
}

/** อ่านค่าตาม path "a.b.0.c" — ว่าง = ตัว json เอง */
function pickPath(obj, path) {
    const p = String(path || '').trim();
    if (!p) return obj;
    let cur = obj;
    for (const k of p.split('.')) {
        if (cur === null || cur === undefined || typeof cur !== 'object') return undefined;
        if (!Object.prototype.hasOwnProperty.call(cur, k)) return undefined;
        cur = cur[k];
    }
    return cur;
}

const FIELD_RE = /^[A-Za-z0-9_\-. ก-๙]{1,64}$/;
const DEFAULT_MAP = {
    monthly: { hospcode: 'hospcode', year: 'byear', month: 'month', value: 'result', target: 'target', result: '' },
    wide: { hospcode: 'hospcode', year: 'byear', target: 'target', result: 'result', ...Object.fromEntries(MONTHS.map(m => [m, m])) },
};
const REQUIRED_MAP = { monthly: ['hospcode', 'month', 'value'], wide: ['hospcode'] };

/** ตรวจ/ทำความสะอาดการจับคู่ฟิลด์ — ช่องว่าง = ไม่ใช้ | คืน object หรือ throw 400 */
function normalizeFieldMap(format, input) {
    const base = DEFAULT_MAP[format];
    const src = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
    const out = {};
    for (const k of Object.keys(base)) {
        const raw = Object.prototype.hasOwnProperty.call(src, k) ? src[k] : base[k];
        const v = raw === null || raw === undefined ? '' : String(raw).trim();
        if (v && !FIELD_RE.test(v)) throw apiErr(400, 'BAD_FIELD_MAP', `ชื่อฟิลด์ของ "${k}" ไม่ถูกต้อง`);
        out[k] = v;
    }
    for (const k of REQUIRED_MAP[format]) if (!out[k]) throw apiErr(400, 'BAD_FIELD_MAP', `ต้องระบุชื่อฟิลด์ของ "${k}"`);
    if (format === 'wide' && !MONTHS.some(m => out[m]) && !out.result && !out.target) throw apiErr(400, 'BAD_FIELD_MAP', 'ต้องระบุฟิลด์ของเดือนอย่างน้อย 1 เดือน หรือผลงาน/เป้าหมาย');
    return out;
}

/** วันในสัปดาห์ "1,2,3" (1 = จ. … 7 = อา.) */
function normalizeDays(v) {
    const arr = (Array.isArray(v) ? v : String(v ?? '').split(',')).map(x => parseInt(String(x).trim(), 10)).filter(n => n >= 1 && n <= 7);
    return [...new Set(arr)].sort((a, b) => a - b).join(',');
}

/** URL ปลายทาง (ตรวจรูปแบบ — การตรวจ IP ภายในของ http ทำตอนดึงจริง) */
function normalizeUrl(v) {
    const s = String(v ?? '').trim();
    if (!s || s.length > 1000) throw apiErr(400, 'BAD_URL', 'กรุณาระบุ URL ของ API (ไม่เกิน 1000 ตัวอักษร)');
    let u;
    try { u = new URL(s.replace(/\{year\}/g, '2570')); } catch (e) { throw apiErr(400, 'BAD_URL', 'URL ไม่ถูกต้อง'); }
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw apiErr(400, 'BAD_URL', 'รองรับเฉพาะ https:// และ http:// (เครือข่ายภายใน)');
    if (u.username || u.password) throw apiErr(400, 'BAD_URL', 'ห้ามใส่ชื่อผู้ใช้/รหัสผ่านใน URL — ใช้การยืนยันตัวตนด้านล่าง');
    return s;
}

/** IP เครือข่ายภายใน (http อนุญาตเฉพาะกลุ่มนี้) */
function isPrivateIp(ip) {
    if (net.isIPv4(ip)) {
        const [a, b] = ip.split('.').map(Number);
        return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
    }
    if (net.isIPv6(ip)) {
        const s = ip.toLowerCase();
        if (s.startsWith('::ffff:')) return isPrivateIp(s.slice(7));
        return s === '::1' || s.startsWith('fc') || s.startsWith('fd') || s.startsWith('fe80');
    }
    return false;
}

/**
 * แปลงแถว JSON → Map 'hospcode|byear' → { hospcode, byear, target, result, m10…m09 }
 * defaultYear = ปีที่สั่งดึง (แถวไม่มีฟิลด์ปี) | knownHospcodes (Set) = รหัสที่มีจริงใน chospital (ไม่ส่ง = ไม่ตรวจ)
 */
function parseApiRows(rows, cfg, defaultYear, knownHospcodes) {
    const map = cfg.field_map;
    const skipped = { bad_hospcode: 0, unknown_hospcode: 0, bad_year: 0, bad_month: 0, bad_value: 0, too_long: 0, not_object: 0 };
    const entries = new Map();
    const get = (row, f) => (f ? pickPath(row, f) : undefined);
    const setCell = (entry, col, raw) => {
        const v = cellOf(raw);
        if (v === undefined) { skipped.bad_value++; return; }
        if (v === null) return;                                     // ค่าว่าง = ไม่เปลี่ยนค่าเดิม
        if (v.length > VALUE_MAX) { skipped.too_long++; return; }
        entry[col] = v;
    };
    for (const row of rows) {
        if (!row || typeof row !== 'object' || Array.isArray(row)) { skipped.not_object++; continue; }
        const hc = hospcodeOf(get(row, map.hospcode));
        if (!hc) { skipped.bad_hospcode++; continue; }
        if (knownHospcodes && !knownHospcodes.has(hc)) { skipped.unknown_hospcode++; continue; }
        const yRaw = map.year ? get(row, map.year) : undefined;
        const byear = yRaw === undefined || yRaw === null || yRaw === '' ? defaultYear : fiscalYearOf(yRaw);
        if (!byear) { skipped.bad_year++; continue; }
        let mKey = null;
        if (cfg.json_format === 'monthly') {
            mKey = monthKeyOf(get(row, map.month));
            if (!mKey) { skipped.bad_month++; continue; }
        }
        const key = `${hc}|${byear}`;
        let entry = entries.get(key);
        if (!entry) { entry = { hospcode: hc, byear }; entries.set(key, entry); }
        if (cfg.json_format === 'monthly') {
            setCell(entry, mKey, get(row, map.value));
        } else {
            for (const m of MONTHS) if (map[m]) setCell(entry, m, get(row, map[m]));
        }
        if (map.target) setCell(entry, 'target', get(row, map.target));
        if (map.result) setCell(entry, 'result', get(row, map.result));
    }
    return { entries, skipped };
}

/** ผลงาน (result) เมื่อ API ไม่ส่งมา: สูตร (ที่ไม่อ้างปีที่แล้ว/ค่าเพิ่มเติม) → สะสม = รวม → ปกติ = ค่าเดือนล่าสุด (เหมือนการส่งออก) */
function computeResult(entry, indicator) {
    const formula = kpiFormula.activeFormula(indicator);
    if (formula && !kpiFormula.usesPrevYear(formula) && kpiFormula.formulaVarNames(formula).length === 0) {
        try { return kpiFormula.evaluateFormula(formula, entry, entry.target); } catch (e) { /* สูตรผิด = ใช้วิธีปกติ */ }
    }
    const vals = MONTHS.map(m => entry[m]).filter(v => v !== undefined && v !== null && v !== '');
    if (!vals.length) return null;
    if (Number(indicator.is_cumulative) === 1) {
        const nums = vals.filter(v => !isNaN(parseFloat(v)));
        if (!nums.length) return null;
        const s = Math.round(nums.reduce((a, v) => a + parseFloat(v), 0) * 100) / 100;
        return String(s);
    }
    return vals[vals.length - 1];
}

function sameVal(a, b) {
    const x = a === null || a === undefined ? '' : String(a).trim();
    const y = b === null || b === undefined ? '' : String(b).trim();
    if (x === y) return true;
    if (x !== '' && y !== '' && !isNaN(Number(x)) && !isNaN(Number(y))) return Number(x) === Number(y);
    return false;
}

const WRITE_COLS = ['target', 'result', ...MONTHS];

/** เทียบกับแถวเดิม → { inserts: [entry], updates: [{ entry, cols }], unchanged } — ค่าว่างไม่ทับ */
function diffEntries(entries, existing) {
    const inserts = [], updates = [];
    let unchanged = 0;
    for (const [key, e] of entries) {
        const old = existing.get(key);
        if (!old) { inserts.push(e); continue; }
        const cols = WRITE_COLS.filter(c => e[c] !== undefined && e[c] !== null && !sameVal(e[c], old[c]));
        if (cols.length) updates.push({ entry: e, cols }); else unchanged++;
    }
    return { inserts, updates, unchanged };
}

// ---------- ฐานข้อมูล ----------

function rowToConfig(r) {
    let fm = {};
    try { fm = JSON.parse(r.field_map || '{}') || {}; } catch (e) { fm = {}; }
    return {
        indicator_id: r.indicator_id, is_enabled: Number(r.is_enabled) === 1, url: r.url, auth_type: r.auth_type || 'none',
        auth_name: r.auth_name || '', has_secret: !!r.auth_secret_enc, json_format: r.json_format || 'monthly', data_path: r.data_path || '',
        field_map: fm, schedule_enabled: Number(r.schedule_enabled) === 1, days_of_week: r.days_of_week || '', time_of_day: r.time_of_day || '',
        last_run_at: r.last_run_at, last_status: r.last_status, last_message: r.last_message, last_count: r.last_count,
        updated_at: r.updated_at,
    };
}

async function loadRow(indicatorId) {
    const [rows] = await db.query('SELECT * FROM kpi_api_sources WHERE indicator_id = ?', [indicatorId]);
    return rows[0] || null;
}

async function getConfig(indicatorId) {
    const r = await loadRow(indicatorId);
    return r ? rowToConfig(r) : null;
}

async function listConfigs() {
    const [rows] = await db.query('SELECT * FROM kpi_api_sources ORDER BY indicator_id');
    return rows.map(rowToConfig);
}

/** ตรวจค่าตั้งค่าจากหน้าจอ — saved = แถวเดิม (ค่าลับไม่ส่ง = ใช้ค่าเดิมเฉพาะ origin ของ URL เดิม) */
function normalizeInput(b, saved) {
    const url = normalizeUrl(b.url);
    const auth_type = AUTH_TYPES.includes(b.auth_type) ? b.auth_type : 'none';
    const auth_name = String(b.auth_name ?? '').trim();
    if ((auth_type === 'header' || auth_type === 'query') && !/^[A-Za-z0-9_\-.]{1,100}$/.test(auth_name)) {
        throw apiErr(400, 'BAD_AUTH', auth_type === 'header' ? 'กรุณาระบุชื่อ header (เช่น x-api-key)' : 'กรุณาระบุชื่อพารามิเตอร์ (เช่น key)');
    }
    let secretEnc = null;
    if (auth_type !== 'none') {
        const sec = b.auth_secret === undefined || b.auth_secret === null ? '' : String(b.auth_secret);
        if (sec) {
            if (sec.length > 2000) throw apiErr(400, 'BAD_AUTH', 'ค่าลับยาวเกิน 2000 ตัวอักษร');
            secretEnc = bkEncrypt(sec);
        } else if (saved && saved.auth_secret_enc && sameOrigin(saved.url, url)) {
            secretEnc = saved.auth_secret_enc;
        } else {
            throw apiErr(400, 'BAD_AUTH', 'กรุณากรอกค่าลับ (token/key) — เปลี่ยนโดเมนของ URL ต้องกรอกใหม่');
        }
    }
    const json_format = FORMATS.includes(b.json_format) ? b.json_format : 'monthly';
    const data_path = String(b.data_path ?? '').trim();
    if (data_path && !/^[A-Za-z0-9_\-.]{1,200}$/.test(data_path)) throw apiErr(400, 'BAD_PATH', 'ตำแหน่งข้อมูล (data path) ใช้ได้เฉพาะ a-z 0-9 _ - . (เช่น data.items)');
    const field_map = normalizeFieldMap(json_format, b.field_map);
    const schedule_enabled = !!b.schedule_enabled;
    const days_of_week = normalizeDays(b.days_of_week);
    const time_of_day = String(b.time_of_day ?? '').trim();
    if (schedule_enabled) {
        if (!days_of_week) throw apiErr(400, 'BAD_SCHEDULE', 'กรุณาเลือกวันที่ดึงข้อมูลอย่างน้อย 1 วัน');
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time_of_day)) throw apiErr(400, 'BAD_SCHEDULE', 'เวลาไม่ถูกต้อง (HH:MM)');
    }
    return { is_enabled: !!b.is_enabled, url, auth_type, auth_name: auth_type === 'header' || auth_type === 'query' ? auth_name : '', auth_secret_enc: secretEnc,
        json_format, data_path, field_map, schedule_enabled, days_of_week, time_of_day: /^([01]\d|2[0-3]):[0-5]\d$/.test(time_of_day) ? time_of_day : '' };
}

function sameOrigin(a, b) {
    try { return new URL(String(a).replace(/\{year\}/g, '2570')).origin === new URL(String(b).replace(/\{year\}/g, '2570')).origin; } catch (e) { return false; }
}

async function saveConfig(indicatorId, body, userId) {
    const [ind] = await db.query('SELECT id FROM kpi_indicators WHERE id = ?', [indicatorId]);
    if (!ind.length) throw apiErr(404, 'NOT_FOUND', 'ไม่พบตัวชี้วัด');
    const saved = await loadRow(indicatorId);
    const c = normalizeInput(body || {}, saved);
    await db.query(`INSERT INTO kpi_api_sources (indicator_id, is_enabled, url, auth_type, auth_name, auth_secret_enc, json_format, data_path, field_map,
            schedule_enabled, days_of_week, time_of_day, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE is_enabled = VALUES(is_enabled), url = VALUES(url), auth_type = VALUES(auth_type), auth_name = VALUES(auth_name),
            auth_secret_enc = VALUES(auth_secret_enc), json_format = VALUES(json_format), data_path = VALUES(data_path), field_map = VALUES(field_map),
            schedule_enabled = VALUES(schedule_enabled), days_of_week = VALUES(days_of_week), time_of_day = VALUES(time_of_day), updated_by = VALUES(updated_by)`,
    [indicatorId, c.is_enabled ? 1 : 0, c.url, c.auth_type, c.auth_name || null, c.auth_secret_enc, c.json_format, c.data_path || null, JSON.stringify(c.field_map),
        c.schedule_enabled ? 1 : 0, c.days_of_week || null, c.time_of_day || null, userId || null]);
    return getConfig(indicatorId);
}

async function deleteConfig(indicatorId) {
    const [r] = await db.query('DELETE FROM kpi_api_sources WHERE indicator_id = ?', [indicatorId]);
    return r.affectedRows > 0;
}

/** สร้างคำขอ (URL + header) — ค่าลับอยู่ใน header/query เท่านั้น ไม่บันทึกลง log */
function buildRequest(cfg, secret, year) {
    const u = new URL(String(cfg.url).replace(/\{year\}/g, encodeURIComponent(year)));
    const headers = { Accept: 'application/json' };
    if (cfg.auth_type === 'bearer' && secret) headers.Authorization = `Bearer ${secret}`;
    if (cfg.auth_type === 'header' && secret) headers[cfg.auth_name] = secret;
    if (cfg.auth_type === 'query' && secret) u.searchParams.set(cfg.auth_name, secret);
    return { url: u, headers };
}

async function assertHostAllowed(u, lookup = dns.lookup) {
    if (u.protocol === 'https:') return;
    if (u.protocol !== 'http:') throw apiErr(400, 'BAD_URL', 'รองรับเฉพาะ https/http');
    const host = u.hostname.replace(/^\[|\]$/g, '');
    let addrs;
    if (net.isIP(host)) addrs = [host];
    else {
        try { addrs = (await lookup(host, { all: true })).map(a => a.address); } catch (e) { throw apiErr(502, 'API_DNS', `หาที่อยู่ของ ${host} ไม่พบ`); }
    }
    if (!addrs.length || !addrs.every(isPrivateIp)) throw apiErr(400, 'HTTP_NOT_INTERNAL', 'http:// ใช้ได้เฉพาะเครือข่ายภายใน — API ภายนอกต้องเป็น https://');
}

/** ดึง JSON — timeout 30 วินาที, ไม่ตาม redirect, ไม่เกิน 20 MB | ข้อผิดพลาดจากปลายทาง = 502 (ห้าม 401) */
async function fetchApiJson(cfg, secret, year, opts = {}) {
    const fetchImpl = opts.fetchImpl || global.fetch;
    const { url, headers } = buildRequest(cfg, secret, year);
    await assertHostAllowed(url, opts.lookup);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), opts.timeoutMs || FETCH_TIMEOUT_MS);
    let res;
    try {
        res = await fetchImpl(url.toString(), { method: 'GET', headers, redirect: 'manual', signal: ac.signal });
    } catch (e) {
        clearTimeout(timer);
        throw apiErr(502, e.name === 'AbortError' ? 'API_TIMEOUT' : 'API_CONNECT', e.name === 'AbortError' ? 'API ไม่ตอบภายใน 30 วินาที' : `เชื่อมต่อ API ไม่ได้: ${e.message}`);
    }
    try {
        if (res.status >= 300 && res.status < 400) throw apiErr(502, 'API_REDIRECT', `API ส่งต่อไปที่อื่น (HTTP ${res.status}) — กรุณาใช้ URL ปลายทางจริง`);
        if (!res.ok) throw apiErr(502, 'API_HTTP', `API ตอบกลับ HTTP ${res.status}`);
        const len = Number(res.headers && res.headers.get && res.headers.get('content-length'));
        if (len && len > MAX_BYTES) throw apiErr(502, 'API_TOO_LARGE', 'ข้อมูลจาก API ใหญ่เกิน 20 MB');
        const text = await res.text();
        if (text.length > MAX_BYTES) throw apiErr(502, 'API_TOO_LARGE', 'ข้อมูลจาก API ใหญ่เกิน 20 MB');
        try { return JSON.parse(text); } catch (e) { throw apiErr(502, 'API_NOT_JSON', 'ข้อมูลจาก API ไม่ใช่ JSON'); }
    } finally { clearTimeout(timer); }
}

const tableNameOf = (tp) => String(tp || '').trim().replace(/-/g, '_');

async function ensureExportTable(conn, table) {
    const monthCols = MONTHS.map(m => `${m} VARCHAR(100) DEFAULT NULL`).join(', ');
    await conn.query(`CREATE TABLE IF NOT EXISTS \`${table}\` (hospcode VARCHAR(5) NOT NULL, byear VARCHAR(4) NOT NULL, target VARCHAR(100) DEFAULT NULL,
        result VARCHAR(100) DEFAULT NULL, ${monthCols}, create_date DATETIME DEFAULT CURRENT_TIMESTAMP,
        update_date DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP, PRIMARY KEY (hospcode, byear)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`);
    const [cols] = await conn.query(`SHOW COLUMNS FROM \`${table}\``);
    const have = new Set(cols.map(c => c.Field));
    for (const c of WRITE_COLS) if (!have.has(c)) await conn.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${c}\` VARCHAR(100) DEFAULT NULL`);
}

async function loadExisting(conn, table, years) {
    const map = new Map();
    if (!years.length) return map;
    let rows;
    try { [rows] = await conn.query(`SELECT * FROM \`${table}\` WHERE byear IN (?)`, [years]); } catch (e) { return map; } // ยังไม่มีตาราง
    for (const r of rows) map.set(`${String(r.hospcode).trim()}|${String(r.byear).trim()}`, r);
    return map;
}

const _running = new Set();

/**
 * ดึงและเขียน 1 ตัวชี้วัด
 * opts: { year, trigger: 'manual'|'schedule'|'preview', userId, dryRun, config (ตั้งค่าที่ยังไม่บันทึก — preview), fetchImpl, lookup }
 */
async function runApiSource(indicatorId, opts = {}) {
    const year = fiscalYearOf(opts.year) || currentFiscalYear();
    const [inds] = await db.query('SELECT id, kpi_indicators_name, table_process, is_cumulative, result_formula FROM kpi_indicators WHERE id = ?', [indicatorId]);
    const indicator = inds[0];
    if (!indicator) throw apiErr(404, 'NOT_FOUND', 'ไม่พบตัวชี้วัด');
    const table = tableNameOf(indicator.table_process);
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(table)) throw apiErr(400, 'BAD_TABLE', 'ตัวชี้วัดนี้ยังไม่มีชื่อตาราง (table_process) ที่ถูกต้อง');

    const saved = await loadRow(indicatorId);
    let cfg, secret;
    if (opts.config) {
        const c = normalizeInput(opts.config, saved);
        cfg = c; secret = c.auth_secret_enc ? bkDecrypt(c.auth_secret_enc) : '';
    } else {
        if (!saved) throw apiErr(404, 'NOT_CONFIGURED', 'ยังไม่ได้ตั้งค่าการดึงผลงานจาก API ของตัวชี้วัดนี้');
        cfg = rowToConfig(saved); secret = saved.auth_secret_enc ? bkDecrypt(saved.auth_secret_enc) : '';
        if (saved.auth_secret_enc && !secret) throw apiErr(500, 'SECRET_UNREADABLE', 'ถอดรหัสค่าลับของ API ไม่ได้ — กรุณาบันทึกค่าลับใหม่');
        cfg.field_map = normalizeFieldMap(cfg.json_format, cfg.field_map);
    }
    if (!opts.dryRun && _running.has(indicatorId)) throw apiErr(409, 'API_SOURCE_BUSY', 'กำลังดึงข้อมูลของตัวชี้วัดนี้อยู่');

    const started = Date.now();
    if (!opts.dryRun) _running.add(indicatorId);
    try {
        const json = await fetchApiJson(cfg, secret, year, opts);
        const rows = pickPath(json, cfg.data_path);
        if (!Array.isArray(rows)) throw apiErr(422, 'API_NOT_ARRAY', cfg.data_path ? `ไม่พบรายการ (array) ที่ตำแหน่ง "${cfg.data_path}"` : 'ข้อมูลจาก API ไม่ใช่รายการ (array) — ระบุตำแหน่งข้อมูล เช่น data');
        if (rows.length > MAX_ROWS) throw apiErr(422, 'API_TOO_MANY', `ข้อมูลเกิน ${MAX_ROWS.toLocaleString()} แถว`);
        const [hos] = await db.query('SELECT hoscode FROM chospital');
        const known = new Set(hos.map(h => String(h.hoscode).trim()));
        const { entries, skipped } = parseApiRows(rows, cfg, year, known);
        const computed = !cfg.field_map.result;
        if (computed) for (const e of entries.values()) { const r = computeResult(e, indicator); if (r !== null && r !== undefined && r !== '') e.result = String(r).slice(0, VALUE_MAX); }
        const years = [...new Set([...entries.values()].map(e => e.byear))].sort();
        const conn = await db.getConnection();
        try {
            const existing = await loadExisting(conn, table, years);
            const plan = diffEntries(entries, existing);
            const out = {
                indicator_id: indicatorId, table, year, years, rows_in: rows.length, entries: entries.size, skipped,
                inserted: plan.inserts.length, updated: plan.updates.length, unchanged: plan.unchanged, result_computed: computed,
                sample: [...entries.values()].slice(0, 20),
                changes: plan.updates.slice(0, 20).map(u => ({ hospcode: u.entry.hospcode, byear: u.entry.byear, cols: u.cols.map(c => ({ col: c, before: existing.get(`${u.entry.hospcode}|${u.entry.byear}`)[c], after: u.entry[c] })) })),
            };
            if (opts.dryRun) return out;
            if (entries.size) {
                await ensureExportTable(conn, table);   // DDL ก่อนเริ่มธุรกรรม (commit เอง)
                await conn.beginTransaction();
                try {
                    for (const e of plan.inserts) {
                        const cols = ['hospcode', 'byear', ...WRITE_COLS.filter(c => e[c] !== undefined && e[c] !== null)];
                        await conn.query(`INSERT INTO \`${table}\` (${cols.map(c => `\`${c}\``).join(', ')}) VALUES (?) ON DUPLICATE KEY UPDATE hospcode = hospcode`, [cols.map(c => e[c])]);
                    }
                    for (const u of plan.updates) {
                        await conn.query(`UPDATE \`${table}\` SET ${u.cols.map(c => `\`${c}\` = ?`).join(', ')} WHERE hospcode = ? AND byear = ?`,
                            [...u.cols.map(c => u.entry[c]), u.entry.hospcode, u.entry.byear]);
                    }
                    await conn.commit();
                } catch (e) { await conn.rollback(); throw e; }
            }
            out.duration_ms = Date.now() - started;
            delete out.sample; delete out.changes;
            await recordRun(indicatorId, opts, 'success', out, null);
            return out;
        } finally { conn.release(); }
    } catch (e) {
        if (!opts.dryRun) await recordRun(indicatorId, opts, 'error', { duration_ms: Date.now() - started, year }, e.message).catch(() => {});
        throw e;
    } finally {
        if (!opts.dryRun) _running.delete(indicatorId);
    }
}

async function recordRun(indicatorId, opts, status, out, errorMsg) {
    const count = (out.inserted || 0) + (out.updated || 0);
    const msg = status === 'success'
        ? `ปีงบ ${(out.years || []).join(', ') || '-'}: เพิ่ม ${out.inserted || 0} แก้ไข ${out.updated || 0} เท่าเดิม ${out.unchanged || 0}`
        : String(errorMsg || '').slice(0, 500);
    await db.query('UPDATE kpi_api_sources SET last_run_at = NOW(), last_status = ?, last_message = ?, last_count = ? WHERE indicator_id = ?',
        [status, msg, count, indicatorId]);
    await db.query(`INSERT INTO kpi_api_source_logs (indicator_id, trigger_type, status, year_bh, rows_in, inserted, updated_count, unchanged, skipped_json, error_msg, duration_ms, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [indicatorId, opts.trigger || 'manual', status, out.year || null, out.rows_in || 0, out.inserted || 0, out.updated || 0, out.unchanged || 0,
        out.skipped ? JSON.stringify(out.skipped) : null, errorMsg ? String(errorMsg).slice(0, 1000) : null, out.duration_ms || 0, opts.userId || null]);
}

async function listLogs(indicatorId, limit = 30) {
    const [rows] = await db.query(`SELECT l.*, u.username FROM kpi_api_source_logs l LEFT JOIN users u ON u.id = l.user_id
        WHERE l.indicator_id = ? ORDER BY l.id DESC LIMIT ?`, [indicatorId, Math.min(Math.max(Number(limit) || 30, 1), 200)]);
    return rows;
}

/** รหัสตัวชี้วัดที่เปิดดึงจาก API (การส่งออกปกติข้าม) */
async function apiSourcedIndicatorIds() {
    try {
        const [rows] = await db.query('SELECT indicator_id FROM kpi_api_sources WHERE is_enabled = 1');
        return new Set(rows.map(r => Number(r.indicator_id)));
    } catch (e) { return new Set(); }
}

module.exports = {
    MONTHS, FORMATS, AUTH_TYPES, DEFAULT_MAP,
    monthKeyOf, fiscalYearOf, hospcodeOf, cellOf, pickPath, normalizeFieldMap, normalizeDays, normalizeUrl, isPrivateIp,
    parseApiRows, computeResult, diffEntries, sameVal, buildRequest, assertHostAllowed, fetchApiJson,
    getConfig, listConfigs, saveConfig, deleteConfig, runApiSource, listLogs, apiSourcedIndicatorIds, tableNameOf,
};
