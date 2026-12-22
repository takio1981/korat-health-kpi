// รายงานสรุปการบันทึกผลงานตัวชี้วัด (22 ธ.ค. 2569 — ผู้ใช้สั่ง: สรุปรายกลุ่มงาน + รายตัวชี้วัด เลือกช่วงได้)
// ผู้ใช้เลือก: แถบใหม่ในรายงานสรุปผล, ผลงานข้อย่อย/กิจกรรมนับรวมเป็นการบันทึกของตัวชี้วัดหลัก,
//   ช่วง = ทั้งปีงบ (ผลงานของปีงบ) | เดือนของผลงาน (month_bh) | เดือนปฏิทินที่บันทึก | ช่วงวันที่บันทึก (ตั้งแต่–ถึง)
//   ข้อมูล = จำนวนรายการที่บันทึก, หน่วยบริการที่บันทึกแล้ว/ยังไม่บันทึก (ในช่วง), สถานะตรวจสอบปัจจุบัน
//            + จำนวนที่อนุมัติ/ส่งกลับ/ปลดล็อคในช่วง (เฉพาะช่วงวันที่/เดือนปฏิทิน), ผู้บันทึก
// หน่วยนับ: "คู่" = ตัวชี้วัด × หน่วยบริการที่ต้องกรอก (มีแถวใน kpi_results ของปีงบ — ความหมายเดียวกับแถบอื่น)
//           "รายการ" = ช่องผลงานรายเดือนของคู่ (หลัก หรือข้อย่อย/กิจกรรมของเดือนนั้นมีผลงาน)
// เวลาบันทึก = recorded_at (services/result-stamps.js — เปลี่ยนเฉพาะเมื่อค่าผลงานเปลี่ยน) ไม่ใช่ created_at
const db = require('../db');
const { resultScopeFor } = require('./report-scope');
const { addItypeFilter } = require('./indicator-types');
const { loadDeptRoster } = require('./dept-roster');
const { currentFiscalYear } = require('../core/fiscal-year');

const MONTH_BH = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const MONTH_TH = { 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.', 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.' };
const QUARTER_END = new Set([12, 3, 6, 9]);
const PERIODS = ['year', 'perf_month', 'rec_month', 'rec_date'];
const pct = (n, d) => (d > 0 ? Math.round(n / d * 10000) / 100 : null);

function validDate(s) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s || ''))) return false;
    const d = new Date(s + 'T00:00:00Z');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

/** ตรวจ + แปลงตัวกรองช่วง (ฟังก์ชันล้วน) → { period, month_bh?, from, to (YYYYMMDD), label } | { error } */
function parsePeriod(q = {}) {
    const period = q.period || 'year';
    if (!PERIODS.includes(period)) return { error: 'ช่วงเวลาไม่ถูกต้อง' };
    if (period === 'year') return { period, label: 'ทั้งปีงบประมาณ' };
    if (period === 'perf_month') {
        const m = Number(q.month_bh);
        if (!Number.isInteger(m) || m < 1 || m > 12) return { error: 'กรุณาเลือกเดือนของผลงาน' };
        return { period, month_bh: m, label: 'ผลงานเดือน ' + MONTH_TH[m] };
    }
    if (period === 'rec_month') {
        const s = String(q.rec_month || '');
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(s)) return { error: 'กรุณาเลือกเดือนที่บันทึก (ปี-เดือน)' };
        const [y, m] = s.split('-');
        const last = new Date(Date.UTC(Number(y), Number(m), 0)).getUTCDate();
        return { period, rec_month: s, from: Number(y + m + '01'), to: Number(y + m + String(last).padStart(2, '0')),
            label: `บันทึกในเดือน ${MONTH_TH[Number(m)]} ${Number(y) + 543}` };
    }
    const from = String(q.date_from || ''), to = String(q.date_to || '');
    if (!validDate(from) || !validDate(to)) return { error: 'กรุณาเลือกช่วงวันที่บันทึก' };
    if (from > to) return { error: 'วันที่เริ่มต้องไม่หลังวันที่สิ้นสุด' };
    return { period, date_from: from, date_to: to, from: Number(from.replace(/-/g, '')), to: Number(to.replace(/-/g, '')),
        label: from === to ? `บันทึกวันที่ ${thDate(from)}` : `บันทึกวันที่ ${thDate(from)} – ${thDate(to)}` };
}
function thDate(s) { const [y, m, d] = s.split('-').map(Number); return `${d} ${MONTH_TH[m]} ${y + 543}`; }

/** ts 'YYYYMMDDhhmmss' (ข้อความ) → วันที่ YYYYMMDD (ตัวเลข) */
const dayOf = (ts) => (ts ? Number(String(ts).slice(0, 8)) : 0);
const isoOf = (ts) => (ts ? `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)} ${ts.slice(8, 10)}:${ts.slice(10, 12)}:${ts.slice(12, 14)}` : null);
const isDateMode = (per) => per.period === 'rec_month' || per.period === 'rec_date';
const inWindow = (ts, per) => !!ts && dayOf(ts) >= per.from && dayOf(ts) <= per.to;

/** คู่นี้ต้องกรอกในช่วงนี้หรือไม่ — เดือนของผลงาน: ตัวชี้วัดบันทึกรายไตรมาส เฉพาะเดือนสุดท้ายของไตรมาส */
function pairRequired(p, per) {
    if (per.period === 'perf_month' && p.quarter && !QUARTER_END.has(per.month_bh)) return false;
    return true;
}

function cellStatus(c) {
    if (c.lk || c.st === 'Approved' || c.st === 'Appeal') return 'approved';
    if (c.st === 'Resubmit' || c.st === 'Rejected') return 'returned';
    return 'pending';
}

/**
 * สรุปของคู่ 1 คู่ในช่วง (ฟังก์ชันล้วน) — p.cells: [{ m: month_bh, f: มีผลงาน, st, lk, rec, recBy, apr, rej, unl }]
 * (rec/apr/rej/unl = 'YYYYMMDDhhmmss' หรือ '')
 */
function pairSummary(p, per) {
    const out = { cells: 0, months: [], approved: 0, pending: 0, returned: 0, ev_approved: 0, ev_rejected: 0, ev_unlocked: 0, recorders: new Map(), last: '' };
    for (const c of p.cells || []) {
        if (!c.f) continue;   // เดือนที่มีแต่เป้าหมาย (อนุมัติ "ถึงเดือน" ล็อคเดือนว่างด้วย) ไม่นับทั้งรายการและเหตุการณ์
        if (isDateMode(per)) {
            if (inWindow(c.apr, per)) out.ev_approved++;
            if (inWindow(c.rej, per)) out.ev_rejected++;
            if (inWindow(c.unl, per)) out.ev_unlocked++;
        }
        if (per.period === 'perf_month' && c.m !== per.month_bh) continue;
        if (isDateMode(per) && !inWindow(c.rec, per)) continue;
        out.cells++;
        out.months.push(c.m);
        out[cellStatus(c)]++;
        if (c.recBy) out.recorders.set(String(c.recBy), (out.recorders.get(String(c.recBy)) || 0) + 1);
        if (c.rec && c.rec > out.last) out.last = c.rec;
    }
    out.months.sort((a, b) => MONTH_BH.indexOf(a) - MONTH_BH.indexOf(b));
    return out;
}

function emptyGroup(key, name) {
    return { gkey: key, gname: name, pairs: 0, recorded_pairs: 0, recorded_cells: 0, approved_cells: 0, pending_cells: 0, returned_cells: 0,
        approved_events: 0, rejected_events: 0, unlocked_events: 0, _hos: new Set(), _hosRec: new Set(), _ind: new Set(), _rec: new Map(), _last: '' };
}
function addGroup(g, p, s) {
    g.pairs++;
    g._hos.add(p.hospcode); g._ind.add(p.indicator_id);
    if (s.cells > 0) { g.recorded_pairs++; g._hosRec.add(p.hospcode); }
    g.recorded_cells += s.cells; g.approved_cells += s.approved; g.pending_cells += s.pending; g.returned_cells += s.returned;
    g.approved_events += s.ev_approved; g.rejected_events += s.ev_rejected; g.unlocked_events += s.ev_unlocked;
    for (const [u, n] of s.recorders) g._rec.set(u, (g._rec.get(u) || 0) + n);
    if (s.last > g._last) g._last = s.last;
}
function finishGroup(g, users, topN = 5) {
    const { _hos, _hosRec, _ind, _rec, _last, ...r } = g;
    r.not_recorded_pairs = r.pairs - r.recorded_pairs;
    r.recording_pct = pct(r.recorded_pairs, r.pairs);
    r.hospital_count = _hos.size;
    r.recorded_hospitals = _hosRec.size;
    r.not_recorded_hospitals = _hos.size - _hosRec.size;
    r.indicator_count = _ind.size;
    r.recorder_count = _rec.size;
    r.recorders = [..._rec.entries()].sort((a, b) => b[1] - a[1]).slice(0, topN).map(([id, cells]) => ({ user_id: Number(id), name: userName(users, id), cells }));
    r.last_recorded_at = isoOf(_last);
    return r;
}
function userName(users, id) {
    const u = users && users.get(String(id));
    if (!u) return 'ผู้ใช้ #' + id;
    const n = [u.firstname, u.lastname].filter(Boolean).join(' ').trim();
    return n || u.username || ('ผู้ใช้ #' + id);
}

/**
 * คำนวณสรุป (ฟังก์ชันล้วน) — pairs: [{ indicator_id, hospcode, ind_name, dept_id, dept_name, main_name, quarter, cells }]
 * users: Map(id → { firstname, lastname, username }) → { overall, by_dept, by_indicator }
 */
function computeRecordingSummary(pairs, per, users) {
    const overall = emptyGroup('all', 'ทั้งหมด');
    const byDept = new Map(), byInd = new Map();
    for (const p of pairs) {
        if (!pairRequired(p, per)) continue;
        const s = pairSummary(p, per);
        addGroup(overall, p, s);
        const dk = String(p.dept_id ?? '0');
        if (!byDept.has(dk)) byDept.set(dk, emptyGroup(dk, p.dept_name || 'ไม่ระบุกลุ่มงาน'));
        addGroup(byDept.get(dk), p, s);
        const ik = String(p.indicator_id);
        if (!byInd.has(ik)) {
            const g = emptyGroup(ik, p.ind_name || ('ตัวชี้วัด #' + ik));
            Object.assign(g, { indicator_id: p.indicator_id, dept_id: p.dept_id ?? null, dept_name: p.dept_name || '', main_indicator_name: p.main_name || '', result_formula: p.result_formula || null });
            byInd.set(ik, g);
        }
        addGroup(byInd.get(ik), p, s);
    }
    const sortName = (a, b) => String(a.gname).localeCompare(String(b.gname), 'th');
    return {
        overall: finishGroup(overall, users, 10),
        by_dept: [...byDept.values()].map(g => finishGroup(g, users)).sort(sortName),
        by_indicator: [...byInd.values()].map(g => finishGroup(g, users)).sort(sortName),
    };
}

/** แถวรายหน่วยบริการของตัวชี้วัด 1 ตัว (ฟังก์ชันล้วน) */
function hospitalRows(pairs, per, users) {
    return pairs.filter(p => pairRequired(p, per)).map(p => {
        const s = pairSummary(p, per);
        return {
            hospcode: p.hospcode, hosname: p.hosname || p.hospcode, distname: p.distname || '', zone: p.zone || '', hostype_name: p.hostype_name || '',
            recorded: s.cells > 0, recorded_cells: s.cells, months: s.months.map(m => MONTH_TH[m]),
            approved_cells: s.approved, pending_cells: s.pending, returned_cells: s.returned,
            approved_events: s.ev_approved, rejected_events: s.ev_rejected, unlocked_events: s.ev_unlocked,
            last_recorded_at: isoOf(s.last),
            recorders: [...s.recorders.entries()].sort((a, b) => b[1] - a[1]).map(([id, cells]) => ({ user_id: Number(id), name: userName(users, id), cells })),
        };
    }).sort((a, b) => (a.recorded === b.recorded ? String(a.hosname).localeCompare(String(b.hosname), 'th') : (a.recorded ? 1 : -1)));
}

// ---------------- โหลดข้อมูล ----------------
const TS = (col) => `IFNULL(DATE_FORMAT(${col}, '%Y%m%d%H%i%s'), '')`;
const filledSql = (a) => `NULLIF(TRIM(${a}.actual_value), '') IS NOT NULL`;

/**
 * โหลดคู่ + ช่องผลงานตามขอบเขตผู้เรียก — q: { year_bh, dept_id, indicator_id, zone, distid, hostype, itype }
 * ตัวกรองหน่วยบริการทำในหน่วยความจำ (chospital คนละ collation — ไม่ JOIN ตรง)
 */
async function loadPairs(user, q, year) {
    const { c, p } = await resultScopeFor(user);
    const cond = [...c], params = [...p];
    if (q.dept_id) { cond.push('i.dept_id = ?'); params.push(q.dept_id); }
    if (q.indicator_id) { cond.push('r.indicator_id = ?'); params.push(Number(q.indicator_id)); }
    addItypeFilter(cond, 'i.id', q.itype, 'i.fiscal_year');
    const cellExpr = `CONCAT_WS('|', r.month_bh, IF(${filledSql('r')}, 1, 0), IFNULL(r.status, ''), IFNULL(r.is_locked, 0),
        ${TS('r.recorded_at')}, IFNULL(r.recorded_by, ''), ${TS('r.approved_at')}, ${TS('r.rejected_at')}, ${TS('r.unlocked_at')})`;
    const conn = await db.getConnection();
    let rows;
    try {
        await conn.query('SET SESSION group_concat_max_len = 65536');
        [rows] = await conn.query(`
            SELECT r.indicator_id, r.hospcode, MAX(i.kpi_indicators_name) AS ind_name, MAX(i.dept_id) AS dept_id,
                   MAX(i.main_indicator_id) AS main_id, MAX(i.quarter_mode) AS quarter_mode, MAX(i.result_formula) AS result_formula,
                   GROUP_CONCAT(${cellExpr} SEPARATOR ';') AS cells
            FROM kpi_results r
            JOIN kpi_indicators_fy i ON i.id = r.indicator_id AND i.fiscal_year = r.year_bh
            WHERE r.year_bh = ? AND ${cond.join(' AND ')}
            GROUP BY r.indicator_id, r.hospcode`, [year, ...params]);
    } finally { conn.release(); }

    const indIds = [...new Set(rows.map(r => Number(r.indicator_id)))];
    // ผลงานข้อย่อย/กิจกรรม (นับรวมเป็นการบันทึกของตัวชี้วัดหลัก — ผู้ใช้เลือก) เฉพาะข้อ/กิจกรรมที่เปิดใช้งาน
    const subSel = (a) => `${a}.hospcode, ${a}.month_bh, IF(${filledSql(a)}, 1, 0) AS f, IFNULL(${a}.status, '') AS st, IFNULL(${a}.is_locked, 0) AS lk,
        ${TS(a + '.recorded_at')} AS rec, IFNULL(${a}.recorded_by, '') AS rec_by, ${TS(a + '.approved_at')} AS apr, ${TS(a + '.rejected_at')} AS rej, ${TS(a + '.unlocked_at')} AS unl`;
    const subEv = (a) => `(${filledSql(a)} OR ${a}.approved_at IS NOT NULL OR ${a}.rejected_at IS NOT NULL OR ${a}.unlocked_at IS NOT NULL)`;
    const [subs] = indIds.length ? await db.query(`
        SELECT si.indicator_id, ${subSel('sr')}
        FROM kpi_sub_results sr JOIN kpi_sub_indicators si ON si.id = sr.sub_indicator_id AND si.is_active = 1
        WHERE sr.year_bh = ? AND si.indicator_id IN (?) AND ${subEv('sr')}
        UNION ALL
        SELECT si.indicator_id, ${subSel('ar')}
        FROM kpi_activity_results ar JOIN kpi_sub_activities a ON a.id = ar.activity_id AND a.is_active = 1
        JOIN kpi_sub_indicators si ON si.id = a.sub_indicator_id AND si.is_active = 1
        WHERE ar.year_bh = ? AND si.indicator_id IN (?) AND ${subEv('ar')}`, [year, indIds, year, indIds]) : [[]];

    const [[depts], [mains], [hos], [dists], [types]] = await Promise.all([
        db.query('SELECT id, dept_name FROM departments'),
        db.query('SELECT id, main_indicator_name FROM kpi_main_indicators'),
        db.query('SELECT hoscode, hosname, distid, zone, hostype FROM chospital'),
        db.query('SELECT distid, distname FROM co_district'),
        db.query('SELECT hostypecode, hostypename FROM chostype'),
    ]);
    const deptN = new Map(depts.map(r => [String(r.id), r.dept_name]));
    const mainN = new Map(mains.map(r => [String(r.id), r.main_indicator_name]));
    const hosM = new Map(hos.map(r => [String(r.hoscode).trim(), r]));
    const distN = new Map(dists.map(r => [String(r.distid), r.distname]));
    const typeN = new Map(types.map(r => [String(r.hostypecode), r.hostypename]));
    const pk = (ind, h) => ind + '|' + String(h).trim();

    const pairMap = new Map();
    for (const r of rows) {
        const h = hosM.get(String(r.hospcode).trim()) || {};
        const cells = new Map();
        for (const x of String(r.cells || '').split(';').filter(Boolean)) {
            const [m, f, st, lk, rec, recBy, apr, rej, unl] = x.split('|');
            cells.set(Number(m), { m: Number(m), f: f === '1', st, lk: lk === '1', rec, recBy, apr, rej, unl, main: true });
        }
        pairMap.set(pk(r.indicator_id, r.hospcode), {
            indicator_id: Number(r.indicator_id), hospcode: String(r.hospcode).trim(), ind_name: r.ind_name, result_formula: r.result_formula,
            dept_id: r.dept_id, dept_name: deptN.get(String(r.dept_id)) || '', main_name: mainN.get(String(r.main_id)) || '',
            quarter: r.quarter_mode === 'quarter',
            hosname: h.hosname || r.hospcode, distid: h.distid ? String(h.distid) : '', distname: distN.get(String(h.distid)) || '',
            zone: h.zone ? String(h.zone) : '', hostype: h.hostype ? String(h.hostype) : '', hostype_name: typeN.get(String(h.hostype)) || '',
            _cells: cells,
        });
    }
    mergeSubCells(pairMap, subs, pk);

    let pairs = [...pairMap.values()].map(({ _cells, ...x }) => ({ ...x, cells: [..._cells.values()] }));
    const zones = q.zone ? String(q.zone).split(',').map(s => s.trim()).filter(Boolean) : null;
    pairs = pairs.filter(x => (!q.distid || x.distid === String(q.distid)) && (!q.hostype || x.hostype === String(q.hostype)) && (!zones || zones.includes(x.zone)));
    return pairs;
}

/**
 * รวมผลงานข้อย่อย/กิจกรรมเข้าช่องของตัวชี้วัดหลัก (ฟังก์ชันล้วน — แก้ pairMap)
 * มีผลงาน = หลักหรือระดับล่างมีค่า | เวลา/ผู้บันทึก = ล่าสุดของทุกแหล่งที่มีค่า | สถานะ = แถวหลักของเดือนนั้น (ไม่มี = แหล่งล่าสุด)
 * เหตุการณ์อนุมัติ/ส่งกลับ/ปลดล็อค = ล่าสุดของทุกแหล่ง (การอนุมัติส่งต่อจากหลักไประดับล่างในเวลาเดียวกัน)
 */
function mergeSubCells(pairMap, subs, pk) {
    for (const s of subs) {
        const pair = pairMap.get(pk(s.indicator_id, s.hospcode));
        if (!pair) continue;   // คู่ที่ไม่ต้องกรอก (ไม่มีแถวหลักของปีงบ) / นอกขอบเขต
        const m = Number(s.month_bh);
        let c = pair._cells.get(m);
        if (!c) { c = { m, f: false, st: '', lk: false, rec: '', recBy: '', apr: '', rej: '', unl: '', main: false }; pair._cells.set(m, c); }
        const f = Number(s.f) === 1;
        if (f) {
            if (!c.main && (!c.f || s.rec > c.rec)) { c.st = s.st; c.lk = Number(s.lk) === 1; }
            if (s.rec && s.rec > c.rec) { c.rec = s.rec; c.recBy = String(s.rec_by || ''); }
            c.f = true;
        }
        for (const k of ['apr', 'rej', 'unl']) if (s[k] && s[k] > (c[k] || '')) c[k] = s[k];
    }
}

async function loadUsers(ids) {
    const list = [...ids].filter(Boolean).map(Number).filter(Number.isInteger);
    if (!list.length) return new Map();
    const [rows] = await db.query('SELECT id, firstname, lastname, username FROM users WHERE id IN (?)', [list]);
    return new Map(rows.map(r => [String(r.id), r]));
}
const recorderIds = (pairs) => { const s = new Set(); for (const p of pairs) for (const c of p.cells) if (c.recBy) s.add(c.recBy); return s; };

/** สรุปรายกลุ่มงาน + รายตัวชี้วัด ตามขอบเขตผู้เรียก — คืน { error } เมื่อตัวกรองช่วงผิด */
async function loadRecordingSummary(user, q = {}) {
    const per = parsePeriod(q);
    if (per.error) return { error: per.error };
    const year = /^\d{4}$/.test(String(q.year_bh || '')) ? String(q.year_bh) : String(currentFiscalYear());
    const [pairs, roster] = await Promise.all([
        loadPairs(user, q, year),
        loadDeptRoster(user, { year_bh: year, dept_id: q.dept_id, itype: q.itype }),
    ]);
    const users = await loadUsers(recorderIds(pairs));
    const out = computeRecordingSummary(pairs, per, users);
    // กลุ่มงานครบทุกกลุ่มในขอบเขต (หัวข้อรายชื่อกลุ่มงานในรายงานใช้ roster — 29 พ.ย. 2569)
    const rmap = new Map(roster.map(r => [String(r.dept_id), r]));
    const have = new Set(out.by_dept.map(r => r.gkey));
    out.by_dept = [
        ...out.by_dept.map(r => ({ ...r, ind_active: rmap.get(r.gkey)?.ind_active ?? null, ind_inactive: rmap.get(r.gkey)?.ind_inactive ?? null, no_pairs: false })),
        ...roster.filter(r => !have.has(String(r.dept_id))).map(r => ({ ...finishGroup(emptyGroup(String(r.dept_id), r.dept_name || 'ไม่ระบุ'), users),
            ind_active: r.ind_active, ind_inactive: r.ind_inactive, no_pairs: true })),
    ];
    return { year_bh: year, period: per, date_mode: isDateMode(per), ...out };
}

/** รายหน่วยบริการของตัวชี้วัด 1 ตัว (คลิกจากแถวตัวชี้วัด) */
async function loadRecordingSummaryHospitals(user, q = {}) {
    const per = parsePeriod(q);
    if (per.error) return { error: per.error };
    if (!Number(q.indicator_id)) return { error: 'กรุณาระบุตัวชี้วัด' };
    const year = /^\d{4}$/.test(String(q.year_bh || '')) ? String(q.year_bh) : String(currentFiscalYear());
    const pairs = await loadPairs(user, q, year);
    const users = await loadUsers(recorderIds(pairs));
    return { year_bh: year, period: per, date_mode: isDateMode(per), rows: hospitalRows(pairs, per, users) };
}

module.exports = {
    parsePeriod, pairSummary, computeRecordingSummary, hospitalRows, mergeSubCells,
    loadRecordingSummary, loadRecordingSummaryHospitals, PERIODS, MONTH_TH,
};
