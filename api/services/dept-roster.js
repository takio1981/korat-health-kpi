// รายชื่อกลุ่มงานทั้งหมดในขอบเขตผู้เรียก + จำนวนตัวชี้วัดที่เปิด/ปิดใช้งาน (29 พ.ย. 2569 — ผู้ใช้สั่ง)
// หน้ารายงานสถิติทุกหัวข้อที่แสดงรายชื่อกลุ่มงานต้องแสดงครบทุกกลุ่มงาน แม้ไม่มีตัวชี้วัด/เป้าหมาย/ผลงาน
// และบอกจำนวนตัวชี้วัดที่เปิดการบันทึก (kpi_indicators.is_active = 1) / ปิดการบันทึก (= 0) ของกลุ่มงานนั้น
//
// ขอบเขตกลุ่มงาน (ตรงกับ chartScopeClauses/resultScopeFor): super_admin + admin_cup/admin_hos/admin_sso = ทุกกลุ่มงาน,
//   role อื่นที่มีกลุ่มงาน = กลุ่มงานหลัก + กลุ่มงานเพิ่มเติม (deptIdsOf) — opts.ownDeptOnly = ทุก role ยกเว้น super_admin เห็นเฉพาะของตัวเอง (แถบสรุปรายกลุ่มงาน)
// กลุ่มงานที่แสดง = กลุ่มงานที่เปิดใช้งาน (departments.is_active = 1) หรือมีตัวชี้วัดอยู่
// ตัวกรองระดับตัวชี้วัด (ยุทธศาสตร์/หมวดหมู่หลัก/ตัวชี้วัด/ประเภทตัวชี้วัด) = นับเฉพาะตัวชี้วัดที่ตรง และซ่อนกลุ่มงานที่ไม่มีตัวชี้วัดตรงเลย
const db = require('../db');
const { ROLE_SCOPE_OWN_DEPT, deptIdsOf } = require('../core/access');
const { addItypeFilter } = require('./indicator-types');

/** รหัสกลุ่มงานที่ผู้เรียกเห็นได้ — null = ทุกกลุ่มงาน */
function rosterDeptIds(user, opts = {}) {
    if (!user || user.role === 'super_admin') return null;
    if (user.deptId == null) return null;
    if (opts.ownDeptOnly || ROLE_SCOPE_OWN_DEPT.includes(user.role)) return deptIdsOf(user);
    return null;
}

/**
 * q: { dept_id, yut_id, main_id, indicator_id, itype, year_bh } — year_bh (30 พ.ย. 2569) = นับเฉพาะตัวชี้วัดในปีงบนั้น ตามค่าของปีนั้น
 * คืน [{ dept_id, dept_name, ind_active, ind_inactive }] เรียงตามชื่อ
 */
async function loadDeptRoster(user, q = {}, opts = {}) {
    const ids = rosterDeptIds(user, opts);
    const indC = [];
    const indP = [];
    if (q.yut_id) { indC.push('COALESCE(mi.yut_id, i.main_yut) = ?'); indP.push(q.yut_id); }
    if (q.main_id) { indC.push('i.main_indicator_id = ?'); indP.push(q.main_id); }
    if (q.indicator_id) { indC.push('i.id = ?'); indP.push(q.indicator_id); }
    const fy = /^\d{4}$/.test(String(q.year_bh || '')) ? String(q.year_bh) : null;
    addItypeFilter(indC, 'i.id', q.itype, fy ? 'i.fiscal_year' : undefined);
    const indFiltered = indC.length > 0;
    if (fy) { indC.push('i.fiscal_year = ?', 'i.in_year = 1'); indP.push(fy); }
    const [counts] = await db.query(`
        SELECT i.dept_id, SUM(CASE WHEN i.is_active = 1 THEN 1 ELSE 0 END) AS act, SUM(CASE WHEN i.is_active = 1 THEN 0 ELSE 1 END) AS inact
        FROM ${fy ? 'kpi_indicators_fy' : 'kpi_indicators'} i LEFT JOIN kpi_main_indicators mi ON mi.id = i.main_indicator_id
        WHERE i.dept_id IS NOT NULL ${indC.map(c => 'AND ' + c).join(' ')}
        GROUP BY i.dept_id`, indP);
    const cnt = new Map(counts.map(r => [String(r.dept_id), { a: Number(r.act) || 0, n: Number(r.inact) || 0 }]));
    const [depts] = await db.query('SELECT id, dept_name, IFNULL(is_active, 1) AS is_active FROM departments');
    return depts
        .filter(d => (ids == null || ids.map(String).includes(String(d.id))) && (!q.dept_id || String(q.dept_id) === String(d.id)))
        .map(d => {
            const c = cnt.get(String(d.id)) || { a: 0, n: 0 };
            return { dept_id: Number(d.id), dept_name: d.dept_name || '', ind_active: c.a, ind_inactive: c.n, _show: indFiltered ? c.a + c.n > 0 : (Number(d.is_active) === 1 || c.a + c.n > 0) };
        })
        .filter(d => d._show)
        .map(({ _show, ...d }) => d)
        .sort((a, b) => a.dept_name.localeCompare(b.dept_name, 'th'));
}

/** ข้อความหมายเหตุใต้ชื่อกลุ่มงาน (ใช้ทั้ง AI/Excel ฝั่ง server ได้) */
function rosterNote(r) {
    if (!r) return '';
    const a = Number(r.ind_active) || 0, n = Number(r.ind_inactive) || 0;
    if (a + n === 0) return 'ยังไม่มีตัวชี้วัด';
    return `เปิดการบันทึก ${a} · ปิดการบันทึก ${n} ตัวชี้วัด`;
}

module.exports = { loadDeptRoster, rosterDeptIds, rosterNote };
