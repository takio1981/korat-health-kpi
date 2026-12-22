// เส้นทาง: รายงานและกราฟ (kpi-summary, /report/*)
// ย้ายจาก server.js (ระยะ 4 ของการแยกโมดูล — 25 ต.ค. 2569) แบบคำต่อคำ: ห้ามแก้ตรรกะในการย้าย
// ลงทะเบียนเส้นทางกับ apiRouter ตอนถูก require — server.js require ไฟล์นี้ที่ตำแหน่งเดิมของเส้นทางชุดนี้ (ลำดับเส้นทางสำคัญ)

const db = require('../db');
const { activeIndicatorSql, targetCondOf, targetHasSql, targetPassSql } = require('../core/sql');
const { apiRouter } = require('../core/router');
const { authenticateToken } = require('../core/auth');
const { getDistrictId, ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT, deptIdsOf } = require('../core/access');
const { addZoneFilter } = require('../core/zones');
const { ITYPE_ALL, ITYPE_KEYS, ITYPE_LABELS, itypeCond, addItypeFilter, itypeLabel } = require('../services/indicator-types');
const { districtZoneMap } = require('../services/zones');
const crypto = require('crypto');
const { aiLimiter } = require('../core/security');
const { callLlm, sendAiError, createAiCache, ensureAiArea, AiError } = require('../services/ai');
const { buildRecordingSummaryInput, RECORDING_SYSTEM_PROMPT, summaryPrompt } = require('../services/ai-report');
const { loadRecordingStats } = require('../services/recording-stats');
const { tabKey, buildTabInput, tabSystemPrompt, tabPrompt } = require('../services/ai-report-tabs');
const { computeForecasts, summarizeByIndicator, summarizeByDistrict } = require('../services/forecast');
const { explainForecast } = require('../services/ai-forecast');
const { chartScopeClauses } = require('../services/report-scope');
const { summarizeDeptKpi } = require('../services/report-dept-kpi');
const { loadDeptRoster } = require('../services/dept-roster');
const { loadRecordingSummary, loadRecordingSummaryHospitals } = require('../services/recording-summary');
const { reportPairsSql, SUM_TARGET, SUM_ACTUAL, RATIO_PCT, RECORDED } = require('../services/report-pairs');

// GET /kpi-summary — ดึงข้อมูลจาก summary table (เร็วมาก ไม่ต้อง JOIN)
// ผลงานรายเดือนของปีงบที่แล้ว (year_bh - 1) จาก kpi_summary ตามขอบเขตสิทธิ์เดียวกับรายงาน (chartScopeClauses)
// ใช้เป็นค่าอ้างอิง "เตือนค่าที่อาจผิดปกติ" ตอนบันทึกผลงานในหน้า dashboard (frontend/src/app/shared/anomaly.ts) — อ่านอย่างเดียว
// hospcodes (ไม่บังคับ, คั่นด้วยจุลภาค ≤ 300) = จำกัดเฉพาะหน่วยบริการที่แสดงอยู่ในตาราง
apiRouter.get('/kpi-summary/prev-year-months', authenticateToken, async (req, res) => {
    try {
        const year = String(req.query.year_bh || '').trim();
        if (!/^\d{4}$/.test(year)) return res.status(400).json({ success: false, message: 'กรุณาระบุปีงบประมาณ (year_bh) เป็นตัวเลข 4 หลัก' });
        const prevYear = String(Number(year) - 1);
        const scope = await chartScopeClauses(req.user);
        const c = [...scope.c, 's.year_bh = ?'], p = [...scope.p, prevYear];
        const hospcodes = String(req.query.hospcodes || '').split(',').map(h => h.trim()).filter(h => /^[0-9A-Za-z]{1,20}$/.test(h)).slice(0, 300);
        if (hospcodes.length > 0) { c.push('s.hospcode IN (?)'); p.push(hospcodes); }
        const [rows] = await db.query(
            `SELECT s.indicator_id, s.hospcode, s.oct, s.nov, s.dece, s.jan, s.feb, s.mar, s.apr, s.may, s.jun, s.jul, s.aug, s.sep
             FROM kpi_summary s JOIN kpi_indicators_fy i ON i.id = s.indicator_id AND i.fiscal_year = s.year_bh
             WHERE ${c.join(' AND ')} LIMIT 20000`, p);
        res.json({ success: true, year_bh: prevYear, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

apiRouter.get('/kpi-summary', authenticateToken, async (req, res) => {
    try {
        const user = req.user;
        const conditions = [];
        const params = [];

        if (req.query.year && req.query.year !== '') { conditions.push('s.year_bh = ?'); params.push(req.query.year); }
        if (req.query.hospcode) { conditions.push('s.hospcode = ?'); params.push(req.query.hospcode); }
        if (req.query.dept) { conditions.push('s.dept_name = ?'); params.push(req.query.dept); }
        if (req.query.district) { conditions.push('s.distname = ?'); params.push(req.query.district); }
        if (req.query.indicator) { conditions.push('s.kpi_indicators_name = ?'); params.push(req.query.indicator); }
        if (req.query.main) { conditions.push('s.main_indicator_name = ?'); params.push(req.query.main); }
        conditions.push(activeIndicatorSql('s.indicator_id', 's.year_bh')); // เฉพาะตัวชี้วัดที่เปิดใช้งาน

        // Role-based filter
        if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role) && user.deptId != null) {
            conditions.push('s.dept_name IN (SELECT dept_name FROM departments WHERE id IN (?))');
            params.push(deptIdsOf(user));
        } else if (user.role !== 'super_admin' && !ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role) && user.hospcode) {
            conditions.push('s.hospcode = ?');
            params.push(user.hospcode);
        }

        const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
        const [rows] = await db.query(`SELECT * FROM kpi_summary s ${where} ORDER BY s.year_bh DESC, s.main_indicator_name, s.kpi_indicators_name LIMIT 500`, params);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// ========== Report Summary APIs ==========

// ตัวชี้วัดแบบร้อยละ (9 ธ.ค. 2569 — ผู้ใช้สั่ง: ชื่อขึ้นต้น "ร้อยละ" / หน่วยนับ % หรือ ร้อยละ) — ใช้ใน GROUP BY s.indicator_id (alias i = kpi_indicators_fy)
// เป้าหมายของแต่ละแห่งเป็นร้อยละ รวมกันไม่มีความหมาย (34 แห่ง × 100 = 3400) → เป้าหมายรวม = จำนวนหน่วยบริการที่มีเป้าหมาย,
// ผลงานรวม = จำนวนหน่วยบริการที่ผ่านเกณฑ์, ร้อยละ = ผ่าน ÷ มีเป้าหมาย (target_mode = 'units') | ตัวชี้วัดอื่น = ผลรวมเหมือนเดิม ('sum')
const PCT_IND = `(TRIM(MAX(i.kpi_indicators_name)) LIKE 'ร้อยละ%' OR TRIM(MAX(i.unit)) IN ('%', 'ร้อยละ') OR MAX(i.result_choice) = 1)`;   // + ผลงานแบบตัวเลือก (17 ธ.ค. 2569)
const HOS_WITH_TARGET = `SUM(CASE WHEN ${targetHasSql('s.target_value', targetCondOf('s'), 's.manual_pct')} THEN 1 ELSE 0 END)`;
const HOS_PASSED = `SUM(CASE WHEN ${targetPassSql('s.last_actual', 's.target_value', targetCondOf('s'), 's.manual_pct')} THEN 1 ELSE 0 END)`;

// รายงานสรุป: รายข้อตัวชี้วัด
async function reportByIndicatorRows(user, query = {}, opts = {}) {
    const { year_bh, dept_id, distid, hostype } = query;
    let whereClauses = [];
    let params = [];

    // === Role-based filtering (ใช้ kpi_summary) ===
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        else if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (year_bh) { whereClauses.push('s.year_bh = ?'); params.push(year_bh); }
    if (dept_id) { whereClauses.push('s.dept_id = ?'); params.push(dept_id); }
    if (distid) { whereClauses.push('s.distid = ?'); params.push(distid); }
    if (hostype) { whereClauses.push('s.hostype = ?'); params.push(hostype); }
    addZoneFilter(whereClauses, params, 's.distid', query.zone);
    addItypeFilter(whereClauses, 's.indicator_id', query.itype, 's.year_bh'); // ประเภทตัวชี้วัด (20 พ.ย. 2569)
    whereClauses.push(activeIndicatorSql('s.indicator_id', 's.year_bh')); // เฉพาะตัวชี้วัดที่เปิดใช้งาน

    const whereStr = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';
    // ทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มีผลงาน — 28 พ.ย. 2569) ดู services/report-pairs.js
    const src = reportPairsSql(year_bh);
    const sql = `
        SELECT
            s.indicator_id,
            MAX(s.kpi_indicators_name) AS kpi_indicators_name,
            MAX(s.main_indicator_name) AS main_indicator_name,
            MAX(s.dept_name) AS dept_name,
            MAX(s.dept_id) AS dept_id,
            MAX(i.criterion) AS ind_criterion,
            MAX(i.result_formula) AS result_formula,
            MAX(i.target_condition) AS ind_target_condition,
            s.year_bh,
            -- ยอดรวมของทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มีผลงาน — 28 พ.ย. 2569 ผู้ใช้สั่ง) เป้าหมาย/ผลงานที่ไม่ใช่ตัวเลข = ไม่นับ
            -- ร้อยละ (achievement_pct) = ผลงานรวม ÷ เป้าหมายรวม × 100 (เดิม = ร้อยละหน่วยบริการที่ผ่านเกณฑ์ เฉพาะที่มีผลงาน)
            -- ลำดับคอลัมน์ = ลำดับในไฟล์ Excel: เป้าหมาย → ผลงานรวม → ร้อยละ → รพ. → รายเดือน
            -- ตัวชี้วัดร้อยละ = นับหน่วยบริการ (PCT_IND ด้านบน)
            CASE WHEN ${PCT_IND} THEN ${HOS_WITH_TARGET} ELSE ${SUM_TARGET} END AS target_value,
            CASE WHEN ${PCT_IND} THEN ${HOS_PASSED} ELSE ${SUM_ACTUAL} END AS total_actual,
            CASE WHEN ${PCT_IND} THEN (CASE WHEN ${HOS_WITH_TARGET} = 0 THEN 0 ELSE ROUND(${HOS_PASSED} / ${HOS_WITH_TARGET} * 100, 2) END) ELSE ${RATIO_PCT} END AS achievement_pct,
            COUNT(DISTINCT s.hospcode) AS hospital_count,
            COUNT(DISTINCT CASE WHEN ${RECORDED} THEN s.hospcode END) AS recorded_hospitals,
            CASE WHEN ${PCT_IND} THEN 'units' ELSE 'sum' END AS target_mode,
            MAX(CASE WHEN TRIM(s.target_value) REGEXP '^-{0,1}[0-9]+([.][0-9]+){0,1}$' THEN CAST(s.target_value AS DECIMAL(20,4)) END) AS target_max,
            SUM(CAST(s.oct AS DECIMAL(20,4))) AS oct,
            SUM(CAST(s.nov AS DECIMAL(20,4))) AS nov,
            SUM(CAST(s.dece AS DECIMAL(20,4))) AS dece,
            SUM(CAST(s.jan AS DECIMAL(20,4))) AS jan,
            SUM(CAST(s.feb AS DECIMAL(20,4))) AS feb,
            SUM(CAST(s.mar AS DECIMAL(20,4))) AS mar,
            SUM(CAST(s.apr AS DECIMAL(20,4))) AS apr,
            SUM(CAST(s.may AS DECIMAL(20,4))) AS may_val,
            SUM(CAST(s.jun AS DECIMAL(20,4))) AS jun,
            SUM(CAST(s.jul AS DECIMAL(20,4))) AS jul,
            SUM(CAST(s.aug AS DECIMAL(20,4))) AS aug,
            SUM(CAST(s.sep AS DECIMAL(20,4))) AS sep,
            -- จำนวน hospcode ที่มี target — ใช้เทียบความสำเร็จ
            ${HOS_WITH_TARGET} AS hospitals_with_target,
            -- จำนวน hospcode ที่ผ่านเกณฑ์ (ตามเงื่อนไขเป้าหมาย ≥ > ≤ < = — targetPassSql)
            ${HOS_PASSED} AS hospitals_passed
        FROM ${src.sql} s
        LEFT JOIN kpi_indicators_fy i ON i.id = s.indicator_id AND i.fiscal_year = s.year_bh
        ${whereStr}
        GROUP BY s.indicator_id, s.year_bh
        ORDER BY achievement_pct DESC, MAX(s.main_indicator_name), MAX(s.kpi_indicators_name)
        ${opts.noLimit ? '' : 'LIMIT 500'}
    `;
    const [rows] = await db.query(sql, [...src.params, ...params]);
    return rows;
}

// รายงานสรุป: สรุปข้อมูลตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569) — แถวรายตัวชี้วัดชุดเดียวกับแถบรายข้อตัวชี้วัด (ไม่จำกัด 500 แถว) จัดกลุ่มตามกลุ่มงาน
async function deptKpiReport(user, query = {}) {
    // ทุกกลุ่มงานในขอบเขต แม้ไม่มีตัวชี้วัด/เป้าหมาย/ผลงาน + จำนวนตัวชี้วัดเปิด/ปิดการบันทึก (29 พ.ย. 2569)
    const [rows, roster] = await Promise.all([
        reportByIndicatorRows(user, query, { noLimit: true }),
        loadDeptRoster(user, { year_bh: query.year_bh, dept_id: query.dept_id, itype: query.itype }),
    ]);
    return summarizeDeptKpi(rows, roster);
}
apiRouter.get('/report/by-dept-kpi', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, ...(await deptKpiReport(req.user, req.query)) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-dept-kpi error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลสรุปตัวชี้วัดของกลุ่มงานได้' });
    }
});
// รายงานสรุปการบันทึกผลงานตัวชี้วัด (22 ธ.ค. 2569) — services/recording-summary.js | ขอบเขตตามผู้เรียก, ช่วง period = year | perf_month | rec_month | rec_date
apiRouter.get('/report/recording-summary', authenticateToken, async (req, res) => {
    try {
        const out = await loadRecordingSummary(req.user, req.query);
        if (out.error) return res.status(400).json({ success: false, message: out.error });
        res.json({ success: true, ...out });
    } catch (error) {
        console.error('Report recording-summary error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลสรุปการบันทึกผลงานได้' });
    }
});
apiRouter.get('/report/recording-summary/hospitals', authenticateToken, async (req, res) => {
    try {
        const out = await loadRecordingSummaryHospitals(req.user, req.query);
        if (out.error) return res.status(400).json({ success: false, message: out.error });
        res.json({ success: true, ...out });
    } catch (error) {
        console.error('Report recording-summary hospitals error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงรายชื่อหน่วยบริการได้' });
    }
});
apiRouter.get('/report/by-indicator', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, data: await reportByIndicatorRows(req.user, req.query) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-indicator error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลรายงานได้' });
    }
});

// รายงานสรุป: รายหน่วยบริการ
async function reportByHospitalRows(user, query = {}) {
    const { year_bh, dept_id, distid, hostype } = query;
    let whereClauses = [];
    let params = [];

    // === Role-based filtering (ใช้ kpi_summary) ===
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        else if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (year_bh) { whereClauses.push('s.year_bh = ?'); params.push(year_bh); }
    if (dept_id) { whereClauses.push('s.dept_id = ?'); params.push(dept_id); }
    if (distid) { whereClauses.push('s.distid = ?'); params.push(distid); }
    if (hostype) { whereClauses.push('s.hostype = ?'); params.push(hostype); }
    addZoneFilter(whereClauses, params, 's.distid', query.zone);
    addItypeFilter(whereClauses, 's.indicator_id', query.itype, 's.year_bh'); // ประเภทตัวชี้วัด (20 พ.ย. 2569)
    whereClauses.push(activeIndicatorSql('s.indicator_id', 's.year_bh')); // เฉพาะตัวชี้วัดที่เปิดใช้งาน

    const whereStr = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';
    // ทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มีผลงาน — 28 พ.ย. 2569) ดู services/report-pairs.js
    const src = reportPairsSql(year_bh);
    const sql = `
        SELECT
            s.hospcode,
            MAX(s.hosname) AS hosname,
            MAX(s.distid) AS distid,
            MAX(s.distname) AS distname,
            MAX(s.hostype) AS hostype,
            s.year_bh,
            COUNT(DISTINCT s.indicator_id) AS indicator_count,
            ${SUM_TARGET} AS total_target,
            ${SUM_ACTUAL} AS total_actual,
            COUNT(DISTINCT CASE WHEN ${RECORDED} THEN s.indicator_id END) AS recorded_indicators,
            -- จำนวนตัวชี้วัดที่มี target (ใช้เป็นตัวหารของ % สำเร็จ)
            SUM(CASE WHEN ${targetHasSql('s.target_value', targetCondOf('s'), 's.manual_pct')} THEN 1 ELSE 0 END) AS indicators_with_target,
            -- จำนวนตัวชี้วัดที่ผ่านเกณฑ์ (ตามเงื่อนไขเป้าหมาย ≥ > ≤ < = — targetPassSql)
            SUM(CASE WHEN ${targetPassSql('s.last_actual', 's.target_value', targetCondOf('s'), 's.manual_pct')}
                     THEN 1 ELSE 0 END) AS indicators_passed,
            -- % สำเร็จ = passed / with_target × 100 (ไม่ใช่ SUM(actual)/SUM(target))
            -- ร้อยละ = ผลงานรวม ÷ เป้าหมายรวม × 100 (28 พ.ย. 2569 — เดิมนับคู่ที่ผ่านเกณฑ์)
            ${RATIO_PCT} AS achievement_pct,
            SUM(CASE WHEN s.indicator_status = 'Approved' THEN 1 ELSE 0 END) AS approved_count,
            SUM(s.pending_count) AS pending_count
        FROM ${src.sql} s
        ${whereStr}
        GROUP BY s.hospcode, s.year_bh
        ORDER BY achievement_pct DESC, MAX(s.distname), MAX(s.hosname)
    `;
    const [rows] = await db.query(sql, [...src.params, ...params]);
    // ชื่อประเภทหน่วยบริการ (มุมมองรายหน่วยบริการของแถบกลุ่มงานและสถานะการบันทึก — 29 พ.ย. 2569) ดึงแยก: chostype คนละ collation
    const types = [...new Set(rows.map(r => r.hostype).filter(Boolean))];
    if (types.length) {
        const [tn] = await db.query('SELECT hostypecode, hostypename FROM chostype WHERE hostypecode IN (?)', [types]);
        const m = new Map(tn.map(t => [String(t.hostypecode), t.hostypename]));
        rows.forEach(r => { r.hostypename = m.get(String(r.hostype)) || null; });
    }
    return rows;
}
apiRouter.get('/report/by-hospital', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, data: await reportByHospitalRows(req.user, req.query) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-hospital error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลรายงานได้' });
    }
});

// รายงานสรุป: รายอำเภอ
async function reportByDistrictRows(user, query = {}) {
    const { year_bh, dept_id, distid, hostype } = query;
    let whereClauses = [];
    let params = [];

    // === Role-based filtering (ใช้ kpi_summary) ===
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        else if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (year_bh) { whereClauses.push('s.year_bh = ?'); params.push(year_bh); }
    if (dept_id) { whereClauses.push('s.dept_id = ?'); params.push(dept_id); }
    if (distid) { whereClauses.push('s.distid = ?'); params.push(distid); } // ตัวกรองอำเภอ (28 พ.ย. 2569 — เดิมไม่ใช้ เลือกอำเภอแล้วตารางไม่เปลี่ยน)
    if (hostype) { whereClauses.push('s.hostype = ?'); params.push(hostype); }
    addZoneFilter(whereClauses, params, 's.distid', query.zone);
    addItypeFilter(whereClauses, 's.indicator_id', query.itype, 's.year_bh'); // ประเภทตัวชี้วัด (20 พ.ย. 2569)
    whereClauses.push(activeIndicatorSql('s.indicator_id', 's.year_bh')); // เฉพาะตัวชี้วัดที่เปิดใช้งาน

    const whereStr = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';
    // ทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มีผลงาน — 28 พ.ย. 2569) ดู services/report-pairs.js
    const src = reportPairsSql(year_bh);
    const sql = `
        SELECT
            s.distid,
            MAX(s.distname) AS distname,
            s.year_bh,
            COUNT(DISTINCT s.hospcode) AS hospital_count,
            COUNT(DISTINCT s.indicator_id) AS indicator_count,
            ${SUM_TARGET} AS total_target,
            ${SUM_ACTUAL} AS total_actual,
            COUNT(DISTINCT CASE WHEN ${RECORDED} THEN CONCAT(s.indicator_id, '|', s.hospcode) END) AS recorded_pairs,
            COUNT(DISTINCT CONCAT(s.indicator_id, '|', s.hospcode)) AS total_pairs,
            -- count-based achievement (ไม่ใช่ SUM ratio)
            SUM(CASE WHEN ${targetHasSql('s.target_value', targetCondOf('s'), 's.manual_pct')} THEN 1 ELSE 0 END) AS pairs_with_target,
            SUM(CASE WHEN ${targetPassSql('s.last_actual', 's.target_value', targetCondOf('s'), 's.manual_pct')}
                     THEN 1 ELSE 0 END) AS pairs_passed,
            -- ร้อยละ = ผลงานรวม ÷ เป้าหมายรวม × 100 (28 พ.ย. 2569 — เดิมนับคู่ที่ผ่านเกณฑ์)
            ${RATIO_PCT} AS achievement_pct
        FROM ${src.sql} s
        ${whereStr}
        GROUP BY s.distid, s.year_bh
        ORDER BY achievement_pct DESC, MAX(s.distname)
    `;
    const [rows] = await db.query(sql, [...src.params, ...params]);
    return rows;
}
apiRouter.get('/report/by-district', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, data: await reportByDistrictRows(req.user, req.query) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-district error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลรายงานได้' });
    }
});

// รายงานสรุป: รายปีงบประมาณ
async function reportByYearRows(user, query = {}) {
    const { dept_id, distid, hostype } = query;
    let whereClauses = [];
    let params = [];

    // === Role-based filtering (ใช้ kpi_summary) ===
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        else if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('s.distid = ?'); params.push(distid_auto); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { whereClauses.push('s.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { whereClauses.push('s.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (dept_id) { whereClauses.push('s.dept_id = ?'); params.push(dept_id); }
    if (distid) { whereClauses.push('s.distid = ?'); params.push(distid); }
    if (hostype) { whereClauses.push('s.hostype = ?'); params.push(hostype); }
    addZoneFilter(whereClauses, params, 's.distid', query.zone);
    addItypeFilter(whereClauses, 's.indicator_id', query.itype, 's.year_bh'); // ประเภทตัวชี้วัด (20 พ.ย. 2569)
    whereClauses.push(activeIndicatorSql('s.indicator_id', 's.year_bh')); // เฉพาะตัวชี้วัดที่เปิดใช้งาน

    const whereStr = whereClauses.length > 0 ? 'WHERE ' + whereClauses.join(' AND ') : '';
    // ทุกหน่วยบริการที่ต้องกรอก (มีผลงาน + ยังไม่มีผลงาน — 28 พ.ย. 2569) ดู services/report-pairs.js
    const src = reportPairsSql(null);
    const sql = `
        SELECT
            s.year_bh,
            COUNT(DISTINCT s.indicator_id) AS indicator_count,
            COUNT(DISTINCT s.hospcode) AS hospital_count,
            ${SUM_TARGET} AS total_target,
            ${SUM_ACTUAL} AS total_actual,
            COUNT(DISTINCT CASE WHEN ${RECORDED} THEN CONCAT(s.indicator_id, '|', s.hospcode) END) AS recorded_pairs,
            COUNT(DISTINCT CONCAT(s.indicator_id, '|', s.hospcode)) AS total_pairs,
            -- count-based achievement (ไม่ใช่ SUM ratio)
            SUM(CASE WHEN ${targetHasSql('s.target_value', targetCondOf('s'), 's.manual_pct')} THEN 1 ELSE 0 END) AS pairs_with_target,
            SUM(CASE WHEN ${targetPassSql('s.last_actual', 's.target_value', targetCondOf('s'), 's.manual_pct')}
                     THEN 1 ELSE 0 END) AS pairs_passed,
            -- ร้อยละ = ผลงานรวม ÷ เป้าหมายรวม × 100 (28 พ.ย. 2569 — เดิมนับคู่ที่ผ่านเกณฑ์)
            ${RATIO_PCT} AS achievement_pct,
            SUM(CASE WHEN s.indicator_status = 'Approved' THEN 1 ELSE 0 END) AS approved_count,
            SUM(s.pending_count) AS pending_count
        FROM ${src.sql} s
        ${whereStr}
        GROUP BY s.year_bh
        ORDER BY achievement_pct DESC, s.year_bh DESC
    `;
    const [rows] = await db.query(sql, [...src.params, ...params]);
    return rows;
}
apiRouter.get('/report/by-year', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, data: await reportByYearRows(req.user, req.query) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-year error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลรายงานได้' });
    }
});

// ========== กราฟและสถิติ (หน้า /charts แท็บกราฟ) ==========
// รวมผลทุกมิติใน SQL จาก kpi_summary ทั้งหมด (ไม่จำกัด 500 แถวแบบ /kpi-summary เดิม) — ใช้เกณฑ์ "ผ่าน" เดียวกับการ์ดสถิติ
// และรายงาน 4 แถบ: คู่ (ตัวชี้วัด × หน่วยบริการ) ที่มีเป้าหมาย > 0 และผลงานล่าสุด (last_actual) ≥ เป้าหมาย
// ร้อยละ = ผ่าน ÷ มีเป้าหมาย × 100 (นับเป็นคู่ ไม่ SUM ค่าดิบข้ามตัวชี้วัด เพราะหน่วยนับต่างกัน)
const CHART_MONTHS = [
    ['oct', 'ต.ค.'], ['nov', 'พ.ย.'], ['dece', 'ธ.ค.'], ['jan', 'ม.ค.'], ['feb', 'ก.พ.'], ['mar', 'มี.ค.'],
    ['apr', 'เม.ย.'], ['may', 'พ.ค.'], ['jun', 'มิ.ย.'], ['jul', 'ก.ค.'], ['aug', 'ส.ค.'], ['sep', 'ก.ย.']
];

// มีเป้าหมาย/ผ่าน ตามเงื่อนไขเป้าหมายของตัวชี้วัด (i.target_condition — CHART_FROM_SQL JOIN kpi_indicators อยู่แล้ว) ตรงกับการ์ด /dashboard-stats
const _cHas = targetHasSql('s.target_value', 'i.target_condition', 's.manual_pct');

// ห้ามใช้ "?" ใน regex — mysql2 ตีความ ? ทุกตัวเป็น placeholder แม้อยู่ใน string literal ของ SQL
const _cNum = (col) => `TRIM(${col}) REGEXP '^-{0,1}[0-9]+([.][0-9]+){0,1}$'`;

const CHART_METRICS_SQL = `
    COUNT(*) AS pairs,
    COUNT(DISTINCT s.indicator_id) AS indicator_count,
    COUNT(DISTINCT s.hospcode) AS hospital_count,
    SUM(CASE WHEN ${_cHas} THEN 1 ELSE 0 END) AS with_target,
    SUM(CASE WHEN ${targetPassSql('s.last_actual', 's.target_value', 'i.target_condition', 's.manual_pct')} THEN 1 ELSE 0 END) AS passed,
    SUM(CASE WHEN NULLIF(TRIM(s.last_actual),'') IS NOT NULL THEN 1 ELSE 0 END) AS recorded,
    SUM(CASE WHEN COALESCE(s.pending_count,0) > 0 THEN 1 ELSE 0 END) AS pending_pairs`;

// รายเดือน: recorded = มีค่าในเดือนนั้น | eligible/passed = เทียบค่าเดือนนั้นกับเป้าหมาย เฉพาะตัวชี้วัดแบบปกติ
// (ไม่รวมตัวชี้วัดสะสม/มีสูตร เพราะค่ารายเดือนของตัวชี้วัดเหล่านั้นไม่ใช่ "ผลงาน ณ เดือนนั้น")
// + ไม่รวมตัวชี้วัดที่กรอกผลงาน/ร้อยละเอง (29 ต.ค. 2569 — ค่ารายเดือนไม่ใช่ผลงาน/ร้อยละที่ใช้ตัดสิน)
// ร้อยละรายเดือนเทียบเป้าหมายรวมไม่ได้กับตัวชี้วัดเป้าหมายรายเดือน
const _cBase = "(COALESCE(i.is_cumulative,0) = 0 AND COALESCE(i.result_manual,0) = 0 AND COALESCE(i.pct_manual,0) = 0 AND (i.target_monthly IS NULL OR i.target_monthly = ''))";
const _cNoFormula = "(i.result_formula IS NULL OR TRIM(i.result_formula) = '')";
const _qMode = "COALESCE(i.quarter_mode,'')";
const _QMODES = "('quarter','month_sum','month_last','month_avg')";
const _cNormal = `(${_cBase} AND ${_cNoFormula} AND ${_qMode} NOT IN ${_QMODES})`;
// วัดผลรายไตรมาส (11 พ.ย. 2569): นับเฉพาะเดือนสุดท้ายของไตรมาส (ธ.ค./มี.ค./มิ.ย./ก.ย.) ด้วย "ค่าของไตรมาส" — กติกาเดียวกับ quarterValues() ใน kpi-formula
// (บันทึกรายไตรมาส = ค่าเดือนสุดท้าย | รวม = ผลรวม | เฉลี่ย = ค่าเฉลี่ยของเดือนที่มีค่า | เดือนสุดท้าย = ค่าล่าสุดที่บันทึกในไตรมาส)
// ตัวชี้วัดที่มีสูตรอื่นนอกจากสูตรค่าไตรมาสล่าสุด (LASTQ) ยังไม่นับ — ค่ารายเดือนของสูตรอื่นไม่ใช่ผลงาน ณ เดือนนั้น
const _cQuarter = `(${_cBase} AND ${_qMode} IN ${_QMODES} AND (${_cNoFormula} OR UPPER(REPLACE(TRIM(i.result_formula),' ','')) IN ('LASTQ(SUM)','LASTQ(AVG)','LASTQ(LAST)')))`;
const CHART_QUARTER_OF = { dece: ['oct', 'nov', 'dece'], mar: ['jan', 'feb', 'mar'], jun: ['apr', 'may', 'jun'], sep: ['jul', 'aug', 'sep'] };
function chartQuarterValueSql(endMonth) {
    const [na, nb, nc] = CHART_QUARTER_OF[endMonth].map(m => `(CASE WHEN ${_cNum('s.' + m)} THEN CAST(TRIM(s.${m}) AS DECIMAL(20,4)) END)`);
    const sum = `(CASE WHEN COALESCE(${na},${nb},${nc}) IS NULL THEN NULL ELSE COALESCE(${na},0) + COALESCE(${nb},0) + COALESCE(${nc},0) END)`;
    const cnt = `((${na} IS NOT NULL) + (${nb} IS NOT NULL) + (${nc} IS NOT NULL))`;
    return `(CASE ${_qMode} WHEN 'quarter' THEN ${nc} WHEN 'month_sum' THEN ${sum} WHEN 'month_avg' THEN ${sum} / NULLIF(${cnt},0) ELSE COALESCE(${nc},${nb},${na}) END)`;
}

const CHART_MONTHLY_SQL = CHART_MONTHS.map(([m]) => {
    const q = CHART_QUARTER_OF[m] ? chartQuarterValueSql(m) : null;
    const qElig = q ? ` + CASE WHEN ${_cQuarter} AND ${_cHas} AND ${q} IS NOT NULL THEN 1 ELSE 0 END` : '';
    const qPass = q ? ` + CASE WHEN ${_cQuarter} AND ${q} IS NOT NULL AND ${targetPassSql(q, 's.target_value', 'i.target_condition')} THEN 1 ELSE 0 END` : '';
    return `
    SUM(CASE WHEN NULLIF(TRIM(s.${m}),'') IS NOT NULL THEN 1 ELSE 0 END) AS rec_${m},
    SUM(CASE WHEN ${_cNormal} AND ${_cHas} AND ${_cNum('s.' + m)} THEN 1 ELSE 0 END${qElig}) AS elig_${m},
    SUM(CASE WHEN ${_cNormal} AND ${_cNum('s.' + m)} AND ${targetPassSql('s.' + m, 's.target_value', 'i.target_condition')} THEN 1 ELSE 0 END${qPass}) AS pass_${m}`;
}).join(',');

function chartPct(n, d) { return Number(d) > 0 ? Math.round(Number(n) / Number(d) * 10000) / 100 : 0; }

function chartRow(r) {
    const o = { ...r };
    for (const k of ['pairs', 'indicator_count', 'hospital_count', 'with_target', 'passed', 'recorded', 'pending_pairs']) o[k] = Number(r[k] || 0);
    o.not_passed = o.with_target - o.passed;
    o.no_target = o.pairs - o.with_target;
    o.achievement_pct = chartPct(o.passed, o.with_target);
    o.recording_pct = chartPct(o.recorded, o.pairs);
    return o;
}

function chartMonthly(r) {
    return CHART_MONTHS.map(([m, label]) => {
        const rec = Number(r[`rec_${m}`] || 0), elig = Number(r[`elig_${m}`] || 0), pass = Number(r[`pass_${m}`] || 0);
        return { month: m, label, recorded: rec, eligible: elig, passed: pass, pass_pct: chartPct(pass, elig), recording_pct: chartPct(rec, Number(r.pairs || 0)) };
    });
}

// chartScopeClauses ย้ายไป services/report-scope.js (22 พ.ย. 2569 — ใช้ร่วมกับศูนย์งานผู้ดูแล)

const CHART_FROM_SQL = `
    FROM kpi_summary s
    JOIN kpi_indicators_fy i ON i.id = s.indicator_id AND i.fiscal_year = s.year_bh
    LEFT JOIN kpi_main_indicators mi ON mi.id = i.main_indicator_id
    LEFT JOIN main_yut y ON y.id = COALESCE(mi.yut_id, i.main_yut)`;  // ยุทธศาสตร์: จากหมวดหมู่หลัก ถ้าไม่มีหมวดหมู่ใช้ kpi_indicators.main_yut

// คำนวณข้อมูลกราฟ/สถิติทั้งหมดตามขอบเขต role + ตัวกรอง — ใช้ร่วม GET /report/chart-stats และ POST /report/ai-summary (7 พ.ย. 2569)
async function computeChartStats(user, q) {
        const { year_bh, yut_id, main_id, dept_id, indicator_id, distid, hostype } = q;
        const scope = await chartScopeClauses(user);

        // ปีงบที่มีข้อมูล (ตามขอบเขต role) — ใช้เป็นตัวเลือกปี
        const [yearRows] = await db.query(
            `SELECT DISTINCT s.year_bh ${CHART_FROM_SQL} WHERE ${scope.c.join(' AND ')} ORDER BY s.year_bh DESC`, scope.p);
        const years = yearRows.map(r => String(r.year_bh));
        const year = year_bh ? String(year_bh) : (years[0] || '');

        // ตัวเลือก dropdown — ขอบเขต role + ปี (ไม่ขึ้นกับตัวกรองอื่น)
        const baseC = [...scope.c, 's.year_bh = ?'], baseP = [...scope.p, year];
        const [optRows] = await db.query(`
            SELECT DISTINCT y.id AS yut_id, y.yut_name, mi.id AS main_id, mi.main_indicator_name,
                   s.dept_id, s.dept_name, s.indicator_id, i.kpi_indicators_name, s.distid, s.distname, s.hostype
            ${CHART_FROM_SQL} WHERE ${baseC.join(' AND ')}`, baseP);

        // ตัวกรองที่ผู้ใช้เลือก
        const c = [...baseC], p = [...baseP];
        const eqFilter = (col, v, num) => {
            if (v === undefined || v === null || v === '') return;
            if (num && !/^\d+$/.test(String(v))) { c.push('1 = 0'); return; } // id ไม่ใช่ตัวเลข → ไม่มีข้อมูล
            c.push(`${col} = ?`); p.push(num ? Number(v) : String(v));
        };
        if (yut_id === '0') c.push('y.id IS NULL'); else eqFilter('y.id', yut_id, true);
        if (main_id === '0') c.push('mi.id IS NULL'); else eqFilter('mi.id', main_id, true);
        if (dept_id === '0') c.push('s.dept_id IS NULL'); else eqFilter('s.dept_id', dept_id, true);
        eqFilter('s.indicator_id', indicator_id, true);
        eqFilter('s.distid', distid, false);
        eqFilter('s.hostype', hostype, false);
        addZoneFilter(c, p, 's.distid', q.zone);
        addItypeFilter(c, 's.indicator_id', q.itype, 's.year_bh');
        const where = 'WHERE ' + c.join(' AND ');

        const groupQuery = (keySql, nameSql, extra = '') => db.query(`
            SELECT ${keySql} AS gkey, ${nameSql} AS gname ${extra}, ${CHART_METRICS_SQL}
            ${CHART_FROM_SQL} ${where} GROUP BY ${keySql}`, p);

        const [[overallRows], [yutRows], [mainRows], [deptRows], [indRows], [distRows], [hostypeRows], [mainMonthRows], [deptMonthRows], [hostypeNames]] = await Promise.all([
            db.query(`SELECT ${CHART_METRICS_SQL}, ${CHART_MONTHLY_SQL} ${CHART_FROM_SQL} ${where}`, p),
            groupQuery('COALESCE(y.id, 0)', "COALESCE(MAX(y.yut_name), 'ไม่ระบุยุทธศาสตร์')"),
            groupQuery('COALESCE(mi.id, 0)', "COALESCE(MAX(mi.main_indicator_name), 'ไม่ระบุหมวดหมู่')", ", MAX(y.yut_name) AS yut_name"),
            groupQuery('COALESCE(s.dept_id, 0)', "COALESCE(MAX(s.dept_name), 'ไม่ระบุกลุ่มงาน')"),
            groupQuery('s.indicator_id', 'MAX(i.kpi_indicators_name)',
                ", MAX(mi.main_indicator_name) AS main_indicator_name, MAX(s.dept_name) AS dept_name, MAX(i.criterion) AS criterion, MAX(i.target_condition) AS target_condition, MAX(i.result_formula) AS result_formula"
                + ", MAX(i.r9) AS r9, MAX(i.moph) AS moph, MAX(i.ssj) AS ssj, MAX(i.rmw) AS rmw, MAX(i.`other`) AS `other`, MAX(i.ceo_policy) AS ceo_policy, MAX(i.inspection_kpi) AS inspection_kpi"),
            groupQuery("COALESCE(s.distid, '')", "COALESCE(MAX(s.distname), 'ไม่ระบุอำเภอ')"),
            groupQuery("COALESCE(s.hostype, '')", "MAX(s.hostype)"),
            db.query(`SELECT COALESCE(mi.id, 0) AS gkey, COALESCE(MAX(mi.main_indicator_name), 'ไม่ระบุหมวดหมู่') AS gname, COUNT(*) AS pairs, ${CHART_MONTHLY_SQL}
                      ${CHART_FROM_SQL} ${where} GROUP BY COALESCE(mi.id, 0)`, p),
            db.query(`SELECT COALESCE(s.dept_id, 0) AS gkey, COALESCE(MAX(s.dept_name), 'ไม่ระบุกลุ่มงาน') AS gname, COUNT(*) AS pairs, ${CHART_MONTHLY_SQL}
                      ${CHART_FROM_SQL} ${where} GROUP BY COALESCE(s.dept_id, 0)`, p),
            // ชื่อประเภทหน่วยบริการแยก query (chostype คนละ collation กับ kpi_summary — ไม่ JOIN ตรง)
            db.query('SELECT hostypecode, hostypename FROM chostype'),
        ]);
        // แยกตามประเภทตัวชี้วัด (20 พ.ย. 2569) — ตัวชี้วัดหนึ่งตัวอยู่ได้หลายประเภท จึงนับแยกแต่ละประเภท (UNION ALL) ไม่ใช่ GROUP BY
        const [itypeRows] = await db.query(
            ITYPE_ALL.map(k => `SELECT '${k}' AS gkey, ${CHART_METRICS_SQL}, ${CHART_MONTHLY_SQL} ${CHART_FROM_SQL} ${where} AND ${itypeCond(k, 'i')}`).join(' UNION ALL '),
            ITYPE_ALL.flatMap(() => p));
        // โซนของแต่ละอำเภอ (ตัวเลือกโซน + กรองรายการอำเภอตามโซนฝั่งหน้าจอ)
        const [zoneRows] = await db.query("SELECT distid, MAX(zone) AS zone FROM chospital WHERE zone IS NOT NULL AND zone <> '' GROUP BY distid");
        const zoneOfDist = new Map(zoneRows.map(r => [String(r.distid), String(r.zone)]));
        for (const [d, z] of await districtZoneMap()) zoneOfDist.set(d, z);   // โซนของอำเภอจากหน้าจัดการโซน (9 พ.ย. 2569) มาก่อน

        const typeName = new Map(hostypeNames.map(h => [String(h.hostypecode), h.hostypename]));
        const byPct = (a, b) => b.achievement_pct - a.achievement_pct || b.with_target - a.with_target || String(a.gname).localeCompare(String(b.gname), 'th');
        const mapGroup = (rows) => rows.map(chartRow).sort(byPct);
        const overall = chartRow(overallRows[0] || {});

        // การกระจายของตัวชี้วัดตามช่วงร้อยละผ่านเกณฑ์ (เฉพาะตัวที่มีเป้าหมาย)
        const byIndicator = mapGroup(indRows);
        const buckets = [
            { key: 'b0', label: '0–49%', min: 0, max: 50 }, { key: 'b50', label: '50–79%', min: 50, max: 80 },
            { key: 'b80', label: '80–99%', min: 80, max: 100 }, { key: 'b100', label: '100%', min: 100, max: Infinity }
        ].map(b => ({ ...b, count: byIndicator.filter(r => r.with_target > 0 && r.achievement_pct >= b.min && r.achievement_pct < b.max).length }));
        buckets.forEach(b => { delete b.min; delete b.max; });

        const uniq = (arr, key) => [...new Map(arr.filter(r => r[key] != null).map(r => [r[key], r])).values()];
        return {
            success: true,
            year_bh: year,
            options: {
                years,
                yuts: uniq(optRows, 'yut_id').map(r => ({ id: r.yut_id, name: r.yut_name })).sort((a, b) => a.id - b.id),
                mains: uniq(optRows, 'main_id').map(r => ({ id: r.main_id, name: r.main_indicator_name, yut_id: r.yut_id })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')),
                depts: uniq(optRows, 'dept_id').map(r => ({ id: r.dept_id, name: r.dept_name })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')),
                indicators: uniq(optRows, 'indicator_id').map(r => ({ id: r.indicator_id, name: r.kpi_indicators_name, main_id: r.main_id, dept_id: r.dept_id })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')),
                districts: uniq(optRows, 'distid').map(r => ({ id: r.distid, name: r.distname, zone: zoneOfDist.get(String(r.distid)) || null })).sort((a, b) => String(a.name).localeCompare(String(b.name), 'th')),
                zones: [...new Set(uniq(optRows, 'distid').map(r => zoneOfDist.get(String(r.distid))).filter(Boolean))].sort((a, b) => Number(a) - Number(b)),
                itypes: ITYPE_ALL.map(k => ({ id: k, name: ITYPE_LABELS[k] })),
                hostypes: uniq(optRows, 'hostype').map(r => ({ id: r.hostype, name: typeName.get(String(r.hostype)) || r.hostype })).sort((a, b) => String(a.id).localeCompare(String(b.id))),
            },
            overall,
            monthly: chartMonthly(overallRows[0] || {}),
            by_yut: mapGroup(yutRows),
            by_main: mapGroup(mainRows),
            by_dept: mapGroup(deptRows),
            by_indicator: byIndicator,
            by_district: mapGroup(distRows),
            by_hostype: mapGroup(hostypeRows).map(r => ({ ...r, gname: typeName.get(String(r.gkey)) || (r.gkey ? `ประเภท ${r.gkey}` : 'ไม่ระบุประเภท') })),
            // ครบทุกประเภท (R9/MOPH/SSJ/RMW/อื่น ๆ) แม้ไม่มีข้อมูล — "ไม่ระบุประเภท" แสดงเมื่อมีข้อมูลเท่านั้น
            by_itype: ITYPE_ALL.map(k => itypeRows.find(r => r.gkey === k) || { gkey: k })
                .map(r => ({ ...chartRow(r), gkey: r.gkey, gname: ITYPE_LABELS[r.gkey], months: chartMonthly(r) }))
                .filter(r => r.gkey !== 'none' || r.pairs > 0),
            heatmap_main: mainMonthRows.map(r => ({ gkey: r.gkey, gname: r.gname, months: chartMonthly(r) })),
            heatmap_dept: deptMonthRows.map(r => ({ gkey: r.gkey, gname: r.gname, months: chartMonthly(r) })),
            distribution: buckets,
        };
}

// แถบกราฟและสถิติ = รายงานการบันทึกผลงาน เชิงปริมาณ + คุณภาพ (28 พ.ย. 2569 — ผู้ใช้สั่ง แทน chart-stats ผ่าน/ไม่ผ่านเกณฑ์ในหน้าจอ)
apiRouter.get('/report/recording-stats', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, ...(await loadRecordingStats(req.user, req.query)) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report recording-stats error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลการบันทึกผลงานได้' });
    }
});

apiRouter.get('/report/chart-stats', authenticateToken, async (req, res) => {
    try {
        res.json(await computeChartStats(req.user, req.query));
    } catch (error) {
        console.error('Report chart-stats error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลกราฟได้' });
    }
});

// สรุปผลการดำเนินงานด้วย AI (7 พ.ย. 2569) — ใช้ตัวเลขชุดเดียวกับหน้ากราฟ (ขอบเขต role + ตัวกรอง) ส่งเฉพาะตัวเลขรวม
// สิทธิ์หน้า charts (prefix /report/) — ผลแคช 1 ชม. ต่อชุดข้อมูลเดียวกัน (refresh: true = สร้างใหม่)
const _aiSummaryCache = createAiCache();
apiRouter.post('/report/ai-summary', authenticateToken, aiLimiter, async (req, res) => {
    try {
        await ensureAiArea('chart_summary');
        const q = {};
        for (const k of ['year_bh', 'yut_id', 'main_id', 'dept_id', 'indicator_id', 'distid', 'hostype', 'zone', 'itype']) {
            if (req.body?.[k] !== undefined && req.body[k] !== null && req.body[k] !== '') q[k] = String(req.body[k]);
        }
        // 28 พ.ย. 2569: แถบกราฟ = รายงานการบันทึกผลงาน (services/recording-stats.js) ไม่ใช่ผ่าน/ไม่ผ่านเกณฑ์
        const stats = await loadRecordingStats(req.user, q);
        const input = buildRecordingSummaryInput(stats, q);
        if (!input.overall.pairs) return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลการบันทึกตามตัวกรองนี้ — ยังสรุปไม่ได้' });
        const key = crypto.createHash('sha256').update(JSON.stringify(input)).digest('hex');
        if (!req.body?.refresh) {
            const hit = _aiSummaryCache.get(key);
            if (hit) return res.json({ success: true, ...hit, cached: true });
        }
        const out = await callLlm({ feature: 'report_summary', userId: req.user.userId, system: RECORDING_SYSTEM_PROMPT, prompt: summaryPrompt(input), maxTokens: 2500 });
        const result = { summary: out.text, model: out.model, generated_at: new Date().toISOString(), year_bh: input.year_bh, scope: input.filters };
        _aiSummaryCache.set(key, result);
        res.json({ success: true, ...result, cached: false });
    } catch (e) {
        sendAiError(res, e, 'สร้างสรุปด้วย AI ไม่สำเร็จ');
    }
});

// AI สรุป/วิเคราะห์รายงานสรุปผลรายแถบ (15 พ.ย. 2569) — server คำนวณรายงานของแถบนั้นใหม่ด้วยตัวคำนวณเดียวกับหน้าจอ (ขอบเขต role + ตัวกรอง)
// ไม่รับตัวเลขจาก client | ไม่ส่งรหัส/ชื่อหน่วยบริการรายแห่งเข้า prompt (services/ai-report-tabs.js) | สิทธิ์หน้า charts (prefix /report/) | แคช 1 ชม. ต่อชุดข้อมูล
const _aiTabCache = createAiCache();
const _thaiFiscalYear = (d = new Date()) => require('../core/fiscal-year').currentFiscalYear(d); // เวลาไทย (core/fiscal-year)
async function describeReportFilters(q) {
    const f = {};
    const one = async (sql, v) => { try { const [[r]] = await db.query(sql, [v]); return r ? Object.values(r)[0] : null; } catch { return null; } };
    if (q.dept_id) f['กลุ่มงาน'] = (await one('SELECT dept_name FROM departments WHERE id = ?', q.dept_id)) || q.dept_id;
    if (q.zone) f['โซน'] = String(q.zone).split(',').map(z => 'โซน ' + z.trim()).join(', ');
    if (q.distid) f['อำเภอ'] = (await one('SELECT distname FROM co_district WHERE distid = ?', q.distid)) || q.distid;
    if (q.itype && itypeLabel(q.itype)) f['ประเภทตัวชี้วัด'] = itypeLabel(q.itype);
    if (q.hostype) f['ประเภทหน่วยบริการ'] = (await one('SELECT hostypename FROM chostype WHERE hostypecode = ?', q.hostype)) || q.hostype;
    return f;
}
apiRouter.post('/report/ai-tab-summary', authenticateToken, aiLimiter, async (req, res) => {
    try {
        await ensureAiArea('report_tab');
        const b = req.body || {};
        const key = tabKey(String(b.tab || ''), String(b.view || ''));
        if (!key) return res.status(400).json({ success: false, message: 'ไม่รู้จักแถบรายงานนี้' });
        const q = {};
        for (const k of ['year_bh', 'dept_id', 'distid', 'hostype', 'zone', 'itype']) {
            if (b[k] !== undefined && b[k] !== null && b[k] !== '') q[k] = String(b[k]);
        }
        if (key !== 'by-year' && !q.year_bh) return res.status(400).json({ success: false, message: 'กรุณาเลือกปีงบประมาณ' });
        // ตัวกรองที่แต่ละแถบใช้จริง (ตรงกับหน้าจอ — 28 พ.ย. 2569): รายปีงบไม่ใช้ปีงบ (แสดงทุกปี) นอกนั้นใช้ทุกตัวกรอง
        if (key === 'by-year') delete q.year_bh;
        let data;
        switch (key) {
            case 'by-indicator': data = await reportByIndicatorRows(req.user, q); break;
            case 'by-hospital': data = await reportByHospitalRows(req.user, q); break;
            case 'by-district': data = await reportByDistrictRows(req.user, q); break;
            case 'by-year': data = await reportByYearRows(req.user, q); break;
            case 'recording-status:by-indicator': data = await recordingStatusByIndicator(req.user, q); break;
            case 'recording-status:by-hospital': data = await recordingStatusByHospital(req.user, q); break;
            case 'by-dept': data = await deptSummaryReport(req.user, q); break;
            case 'by-dept-kpi': data = await deptKpiReport(req.user, q); break;
        }
        const ctx = { year_bh: q.year_bh, filters: await describeReportFilters(q), currentFiscalYear: String(_thaiFiscalYear()) };
        if (key === 'by-hospital') {
            const [types] = await db.query('SELECT hostypecode, hostypename FROM chostype');
            ctx.hostypeNames = Object.fromEntries(types.map(t => [String(t.hostypecode), t.hostypename]));
        }
        const input = buildTabInput(key, data, ctx);
        if (!input.has_data) return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลในรายงานนี้ตามตัวกรอง — ยังสรุปไม่ได้' });
        delete input.has_data;
        const cacheKey = crypto.createHash('sha256').update(key + '|' + JSON.stringify(input)).digest('hex');
        if (!b.refresh) {
            const hit = _aiTabCache.get(cacheKey);
            if (hit) return res.json({ success: true, ...hit, cached: true });
        }
        const out = await callLlm({ feature: 'report_tab_summary', userId: req.user.userId, system: tabSystemPrompt(key), prompt: tabPrompt(input), maxTokens: 2500 });
        const result = { summary: out.text, model: out.model, generated_at: new Date().toISOString(), tab: key, report: input.report, scope: input.filters };
        _aiTabCache.set(cacheKey, result);
        res.json({ success: true, ...result, cached: false });
    } catch (e) {
        if (!(e instanceof AiError) && e.status) return res.status(e.status).json({ success: false, message: e.message });
        sendAiError(res, e, 'สร้างสรุปด้วย AI ไม่สำเร็จ');
    }
});

// ระบบเตือนล่วงหน้า (ข้อเสนอแนวคิด — 8 พ.ย. 2569) ระยะที่ 2: ตัวชี้วัดเสี่ยง — คาดการณ์ผลงาน ณ สิ้นปีงบของทุกคู่ตามขอบเขตเดียวกับรายงาน
// คืนเฉพาะคู่ระดับเสี่ยงสูง/เฝ้าระวัง/ขาดการรายงาน (จำนวนทุกระดับใน counts) — ตัวกรองยุทธศาสตร์/หมวดหมู่/กลุ่มงาน/อำเภอ ทำที่หน้าจอจากฟิลด์ของแต่ละแถว
apiRouter.get('/report/forecast', authenticateToken, async (req, res) => {
    try {
        const scope = await chartScopeClauses(req.user);
        const out = await computeForecasts(scope, { year: req.query.year_bh || undefined, through: req.query.through });
        res.json({ success: true, ...out, by_indicator: summarizeByIndicator(out.items), by_district: summarizeByDistrict(out.items) });
    } catch (e) {
        res.status(e.status || 500).json({ success: false, message: e.message });
    }
});

// ระบบเตือนล่วงหน้า ระยะที่ 4: AI อธิบายรายการตัวชี้วัดเสี่ยงตามตัวกรองบนหน้าจอ — server คำนวณใหม่ตามขอบเขตของผู้เรียกเสมอ (ไม่รับรายการจาก client)
// ส่งเฉพาะจำนวน/ชื่อตัวชี้วัด/อำเภอ/ร้อยละที่คาด ไม่มีรหัส/ชื่อหน่วยบริการ | ไม่มีรายการเสี่ยง = ไม่เรียก AI
apiRouter.post('/report/forecast/ai-explain', authenticateToken, aiLimiter, async (req, res) => {
    try {
        const b = req.body || {};
        const scope = await chartScopeClauses(req.user);
        const fc = await computeForecasts(scope, { year: b.year_bh || undefined, through: b.through });
        const filters = {};
        for (const k of ['status', 'yut', 'dept', 'zone', 'district', 'itype']) if (b[k] !== undefined && b[k] !== null && b[k] !== '') filters[k] = String(b[k]);
        const out = await explainForecast(fc, { userId: req.user.userId, filters, refresh: b.refresh === true });
        res.json({ success: true, ...out });
    } catch (e) {
        if (!(e instanceof AiError) && e.status) return res.status(e.status).json({ success: false, message: e.message });
        sendAiError(res, e, 'AI อธิบายตัวชี้วัดเสี่ยงไม่สำเร็จ');
    }
});

// รายงาน: สถานะการบันทึก (Monitor) — ดูว่าตัวชี้วัดใดมีการบันทึก/ไม่ได้บันทึก คิดเป็น %
//   - total_hospitals  = จำนวน hospcode ที่อยู่ใน kpi_results (มี target หรือ actual ใดๆ) ของตัวชี้วัดนั้น
//   - recorded_hospitals = จำนวน hospcode ที่มี actual_value ในเดือนใดๆ (ไม่ว่า target จะตั้งหรือไม่)
//   - recording_pct    = recorded / total × 100
async function recordingStatusByIndicator(user, query = {}) {
    const { year_bh, dept_id, distid, hostype } = query;
    if (!year_bh) {
        throw Object.assign(new Error('ต้องระบุปีงบประมาณ'), { status: 400 });
    }

    let indicatorWhere = ['r.year_bh = ?', 'i.is_active = 1'];
    let params = [year_bh];

    // Role-based scope (เทียบกับ kpi_indicators i, kpi_results r)
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { indicatorWhere.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { indicatorWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid_auto); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { indicatorWhere.push('r.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { indicatorWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid_auto); }
        if (user.deptId != null) { indicatorWhere.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { indicatorWhere.push('r.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { indicatorWhere.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (dept_id) { indicatorWhere.push('i.dept_id = ?'); params.push(dept_id); }
    if (distid) { indicatorWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid); }
    if (hostype) { indicatorWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE hostype = ?)'); params.push(hostype); }
    addZoneFilter(indicatorWhere, params, 'r.hospcode', query.zone, 'hos');
    addItypeFilter(indicatorWhere, 'r.indicator_id', query.itype, 'r.year_bh');

    const whereStr = 'WHERE ' + indicatorWhere.join(' AND ');

    // Per-indicator recording stats
    const sql = `
        WITH hospital_records AS (
            SELECT
                r.indicator_id,
                r.year_bh,
                r.hospcode,
                MAX(CASE WHEN NULLIF(TRIM(r.actual_value), '') IS NOT NULL THEN 1 ELSE 0 END) AS has_recorded,
                MAX(CASE WHEN NULLIF(TRIM(r.target_value), '') IS NOT NULL THEN 1 ELSE 0 END) AS has_target
            FROM kpi_results r
            JOIN kpi_indicators_fy i ON i.id = r.indicator_id AND i.fiscal_year = r.year_bh
            ${whereStr}
            GROUP BY r.indicator_id, r.year_bh, r.hospcode
        )
        SELECT
            i.id AS indicator_id,
            i.kpi_indicators_name,
            i.criterion,
            i.target_condition,
            i.result_formula,
            mi.main_indicator_name,
            d.dept_name,
            hr.year_bh,
            COUNT(*) AS total_hospitals,
            SUM(hr.has_recorded) AS recorded_hospitals,
            SUM(hr.has_target) AS target_hospitals,
            COUNT(*) - SUM(hr.has_recorded) AS missing_hospitals,
            CASE WHEN COUNT(*) = 0 THEN 0
                 ELSE ROUND(SUM(hr.has_recorded) / COUNT(*) * 100, 2)
            END AS recording_pct
        FROM hospital_records hr
        JOIN kpi_indicators_fy i ON i.id = hr.indicator_id AND i.fiscal_year = hr.year_bh
        LEFT JOIN kpi_main_indicators mi ON mi.id = i.main_indicator_id
        LEFT JOIN departments d ON d.id = i.dept_id
        GROUP BY i.id, hr.year_bh
        ORDER BY recording_pct DESC, mi.main_indicator_name, i.kpi_indicators_name
        LIMIT 1000
    `;
    const [rows] = await db.query(sql, params);

    // Summary (overall)
    const totalIndicators = rows.length;
    const fullyRecorded = rows.filter(r => Number(r.recording_pct) >= 100).length;
    const notRecorded = rows.filter(r => Number(r.recording_pct) === 0).length;
    const partiallyRecorded = totalIndicators - fullyRecorded - notRecorded;
    const avgPct = totalIndicators === 0 ? 0 :
        Math.round(rows.reduce((s, r) => s + Number(r.recording_pct || 0), 0) / totalIndicators * 100) / 100;

    return {
        summary: {
            total_indicators: totalIndicators,
            fully_recorded: fullyRecorded,
            partially_recorded: partiallyRecorded,
            not_recorded: notRecorded,
            avg_recording_pct: avgPct
        },
        data: rows
    };
}
apiRouter.get('/report/recording-status', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, ...(await recordingStatusByIndicator(req.user, req.query)) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report recording-status error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลสถานะการบันทึกได้' });
    }
});

// รายงาน: สถานะการบันทึก รายหน่วยบริการ (Monitor — Per Hospital)
//   - total_indicators   = จำนวนตัวชี้วัดที่ รพ. นั้นต้องบันทึก (มีใน kpi_results ของปีนั้น)
//   - recorded_indicators = จำนวนตัวชี้วัดที่ รพ. มี actual_value ในเดือนใดๆ
//   - missing_indicators = total - recorded (ตัวที่ยังค้าง)
//   - recording_pct      = recorded / total × 100
//   เรียงจาก recording_pct ASC (ค้างมากสุดขึ้นก่อน) เพื่อให้ admin จับตา รพ. ที่ล่าช้าได้ง่าย
async function recordingStatusByHospital(user, query = {}) {
    const { year_bh, dept_id, distid, hostype } = query;
    if (!year_bh) {
        throw Object.assign(new Error('ต้องระบุปีงบประมาณ'), { status: 400 });
    }

    let whereClauses = ['r.year_bh = ?', 'i.is_active = 1'];
    let params = [year_bh];

    // Role-based scope (เดียวกับ /report/recording-status)
    if (user.role === 'super_admin') {
        // เห็นทั้งหมด
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { whereClauses.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else if (user.role === 'admin_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid_auto); }
    } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
        if (user.hospcode) { whereClauses.push('r.hospcode = ?'); params.push(user.hospcode); }
    } else if (user.role === 'user_cup') {
        const distid_auto = await getDistrictId(user.hospcode);
        if (distid_auto) { whereClauses.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid_auto); }
        if (user.deptId != null) { whereClauses.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    } else {
        if (user.hospcode) { whereClauses.push('r.hospcode = ?'); params.push(user.hospcode); }
        if (user.deptId != null) { whereClauses.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
    }
    if (dept_id) { whereClauses.push('i.dept_id = ?'); params.push(dept_id); }
    if (distid) { whereClauses.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); params.push(distid); }
    if (hostype) { whereClauses.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE hostype = ?)'); params.push(hostype); }
    addZoneFilter(whereClauses, params, 'r.hospcode', query.zone, 'hos');
    addItypeFilter(whereClauses, 'r.indicator_id', query.itype, 'r.year_bh');

    const whereStr = 'WHERE ' + whereClauses.join(' AND ');

    const sql = `
        WITH hospital_indicators AS (
            SELECT
                r.hospcode,
                r.year_bh,
                r.indicator_id,
                MAX(CASE WHEN NULLIF(TRIM(r.actual_value), '') IS NOT NULL THEN 1 ELSE 0 END) AS has_recorded
            FROM kpi_results r
            JOIN kpi_indicators_fy i ON i.id = r.indicator_id AND i.fiscal_year = r.year_bh
            ${whereStr}
            GROUP BY r.hospcode, r.year_bh, r.indicator_id
        )
        SELECT
            hi.hospcode,
            MAX(h.hosname) AS hosname,
            MAX(h.distid) AS distid,
            MAX(cd.distname) AS distname,
            MAX(h.hostype) AS hostype,
            MAX(ct.hostypename) AS hostypename,
            hi.year_bh,
            COUNT(*) AS total_indicators,
            SUM(hi.has_recorded) AS recorded_indicators,
            COUNT(*) - SUM(hi.has_recorded) AS missing_indicators,
            CASE WHEN COUNT(*) = 0 THEN 0
                 ELSE ROUND(SUM(hi.has_recorded) / COUNT(*) * 100, 2)
            END AS recording_pct
        FROM hospital_indicators hi
        LEFT JOIN chospital h ON h.hoscode = hi.hospcode
        LEFT JOIN co_district cd ON cd.distid = h.distid
        LEFT JOIN chostype ct ON ct.hostypecode = h.hostype
        GROUP BY hi.hospcode, hi.year_bh
        ORDER BY recording_pct ASC, hi.hospcode
        LIMIT 1000
    `;
    const [rows] = await db.query(sql, params);

    // Summary (overall)
    const totalHospitals = rows.length;
    const fullyRecorded = rows.filter(r => Number(r.recording_pct) >= 100).length;
    const notRecorded = rows.filter(r => Number(r.recording_pct) === 0).length;
    const partiallyRecorded = totalHospitals - fullyRecorded - notRecorded;
    const avgPct = totalHospitals === 0 ? 0 :
        Math.round(rows.reduce((s, r) => s + Number(r.recording_pct || 0), 0) / totalHospitals * 100) / 100;

    return {
        summary: {
            total_hospitals: totalHospitals,
            fully_recorded: fullyRecorded,
            partially_recorded: partiallyRecorded,
            not_recorded: notRecorded,
            avg_recording_pct: avgPct
        },
        data: rows
    };
}
apiRouter.get('/report/recording-status/by-hospital', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, ...(await recordingStatusByHospital(req.user, req.query)) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report recording-status/by-hospital error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลสถานะการบันทึก (รายหน่วยบริการ) ได้' });
    }
});

// รายงาน: ตัวชี้วัดที่ค้างบันทึกของหน่วยบริการ (drill-down)
//   ใช้ดูว่า รพ. นั้นค้างตัวชี้วัดไหนบ้าง (สำหรับปุ่ม "ดูรายละเอียด" ในแถว by-hospital)
apiRouter.get('/report/recording-missing/by-hospital/:hospcode', authenticateToken, async (req, res) => {
    try {
        const user = req.user;
        const { year_bh, dept_id } = req.query;
        const { hospcode } = req.params;
        if (!year_bh || !hospcode) {
            return res.status(400).json({ success: false, message: 'ต้องระบุปีงบประมาณ + hospcode' });
        }

        // 29 พ.ย. 2569 (รวมแถบกลุ่มงานและสถานะการบันทึก): ขอบเขต = chartScopeClauses ตัวเดียวกับรายงานทุกแถบ (เดิม role 'user'/ROLE อื่นไม่ถูกจำกัด)
        //   + "บันทึกแล้ว" = RECORDED ของ reportPairsSql (รวมผลงานข้อย่อย/กรอกเอง) ให้ตรงกับจำนวนในตารางรายหน่วยบริการ
        const scope = await chartScopeClauses(user);
        const where = [...scope.c, 's.hospcode = ?'], params = [...scope.p, hospcode];
        if (dept_id) { where.push('s.dept_id = ?'); params.push(dept_id); }
        addItypeFilter(where, 's.indicator_id', req.query.itype, 's.year_bh'); // ประเภทตัวชี้วัด (20 พ.ย. 2569)
        const src = reportPairsSql(year_bh);
        const [rows] = await db.query(`
            SELECT s.indicator_id, MAX(s.kpi_indicators_name) AS kpi_indicators_name, MAX(i.criterion) AS criterion, MAX(i.target_condition) AS target_condition,
                   MAX(i.result_formula) AS result_formula, MAX(s.main_indicator_name) AS main_indicator_name, MAX(s.dept_name) AS dept_name, MAX(s.target_value) AS target_value
            FROM ${src.sql} s JOIN kpi_indicators_fy i ON i.id = s.indicator_id AND i.fiscal_year = s.year_bh
            WHERE ${where.join(' AND ')}
            GROUP BY s.indicator_id
            HAVING MAX(${RECORDED}) = 0
            ORDER BY MAX(s.main_indicator_name), MAX(s.kpi_indicators_name)
            LIMIT 500`, [...src.params, ...params]);
        res.json({ success: true, hospcode, year_bh, data: rows });
    } catch (error) {
        console.error('Report recording-missing/by-hospital error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลตัวชี้วัดที่ค้างบันทึกได้' });
    }
});

// รายงาน: สรุปรายกลุ่มงาน (Dept Summary)
//   - แต่ละกลุ่มงาน: ตัวชี้วัดทั้งหมด / คีย์แล้ว (มีอย่างน้อย 1 รพ.บันทึก actual) / ยังไม่คีย์
//   - avg_coverage_pct = % รพ.ที่บันทึกเฉลี่ยข้ามทุกตัวชี้วัดของ dept
//   สิทธิ์: super_admin ดูทุก dept, admin_ssj ดูเฉพาะ dept ตัวเอง
async function deptSummaryReport(user, query = {}) {
    const { year_bh, hostype, dept_id, distid } = query;
    if (!year_bh) {
        return { summary: { total_depts: 0, fully_covered: 0, not_entered: 0, avg_coverage_pct: 0 }, data: [] };
    }

    let cteWhere = ['r.year_bh = ?'];
    let cteParams = [year_bh];
    let deptFilter = '';
    let deptFilterParam = null;

    // Role-based scope
    if (user.role === 'super_admin') {
        // เห็นทุก dept
    } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
        if (user.deptId != null) { deptFilter = 'AND i.dept_id IN (?)'; deptFilterParam = deptIdsOf(user); }
    } else {
        // role อื่นไม่ควรเห็น dept summary แต่ให้กรองตาม dept ตัวเองไว้
        if (user.deptId != null) { deptFilter = 'AND i.dept_id IN (?)'; deptFilterParam = deptIdsOf(user); }
    }

    let hostypeJoin = '';
    if (hostype) {
        hostypeJoin = 'JOIN chospital ch ON ch.hoscode = r.hospcode';
        cteWhere.push('ch.hostype = ?');
        cteParams.push(hostype);
    }
    // อำเภอ (28 พ.ย. 2569 — เดิมแถบนี้ไม่มีตัวกรองอำเภอ/กลุ่มงาน)
    if (distid) { cteWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); cteParams.push(distid); }
    addZoneFilter(cteWhere, cteParams, 'r.hospcode', query.zone, 'hos');
    addItypeFilter(cteWhere, 'r.indicator_id', query.itype, 'r.year_bh');

    const cteWhereStr = cteWhere.join(' AND ');
    // ประเภทตัวชี้วัด: กรองรายการตัวชี้วัดของกลุ่มงานด้วย (เดิมกรองเฉพาะส่วนนับการบันทึก — จำนวนตัวชี้วัดไม่เปลี่ยน 20 พ.ย. 2569)
    const indItype = []; addItypeFilter(indItype, 'i.id', query.itype, 'i.fiscal_year');

    // params สำหรับ query หลัก (ปีงบของ JOIN kpi_indicators_fy — ตัวชี้วัดรายปีงบ 30 พ.ย. 2569)
    const queryParams = [...cteParams, String(year_bh)];
    if (deptFilterParam != null) queryParams.push(deptFilterParam);
    let deptPick = '';
    if (dept_id) { deptPick = 'AND d.id = ?'; queryParams.push(dept_id); }

    const sql = `
        WITH ind_stats AS (
            SELECT
                r.indicator_id,
                COUNT(DISTINCT r.hospcode) AS total_hosp,
                COUNT(DISTINCT CASE WHEN NULLIF(TRIM(r.actual_value), '') IS NOT NULL THEN r.hospcode END) AS recorded_hosp
            FROM kpi_results r
            ${hostypeJoin}
            WHERE ${cteWhereStr}
            GROUP BY r.indicator_id
        )
        SELECT
            d.id AS dept_id,
            d.dept_name,
            COUNT(DISTINCT i.id) AS total_indicators,
            COUNT(DISTINCT CASE WHEN IFNULL(ist.recorded_hosp, 0) > 0 THEN i.id END) AS entered_indicators,
            COUNT(DISTINCT CASE WHEN IFNULL(ist.recorded_hosp, 0) = 0 THEN i.id END) AS not_entered_indicators,
            IFNULL(ROUND(
                100.0 * SUM(IFNULL(ist.recorded_hosp, 0)) / NULLIF(SUM(IFNULL(ist.total_hosp, 0)), 0)
            , 1), 0) AS avg_coverage_pct
        FROM departments d
        JOIN kpi_indicators_fy i ON i.dept_id = d.id AND i.fiscal_year = ? AND i.is_active = 1
        LEFT JOIN ind_stats ist ON ist.indicator_id = i.id
        WHERE 1=1 ${deptFilter} ${deptPick} ${indItype.map(c => 'AND ' + c).join(' ')}
        GROUP BY d.id, d.dept_name
        ORDER BY d.dept_name
    `;
    const [[found], roster] = await Promise.all([
        db.query(sql, queryParams),
        // ทุกกลุ่มงานในขอบเขต แม้ไม่มีตัวชี้วัด + จำนวนตัวชี้วัดเปิด/ปิดการบันทึก (29 พ.ย. 2569)
        loadDeptRoster(user, { year_bh, dept_id, itype: query.itype }, { ownDeptOnly: true }),
    ]);
    const rmap = new Map(roster.map(r => [String(r.dept_id), r]));
    const haveIds = new Set(found.map(r => String(r.dept_id)));
    const rows = [
        ...found,
        ...roster.filter(r => !haveIds.has(String(r.dept_id))).map(r => ({
            dept_id: r.dept_id, dept_name: r.dept_name, total_indicators: 0, entered_indicators: 0, not_entered_indicators: 0, avg_coverage_pct: 0,
        })),
    ].map(r => {
        const ro = rmap.get(String(r.dept_id));
        return { ...r, ind_active: ro ? ro.ind_active : null, ind_inactive: ro ? ro.ind_inactive : null, no_indicators: !(Number(r.total_indicators) > 0) };
    }).sort((a, b) => (a.no_indicators - b.no_indicators) || String(a.dept_name).localeCompare(String(b.dept_name), 'th'));

    // ตัวเลขสรุปนับเฉพาะกลุ่มงานที่มีตัวชี้วัด (กลุ่มงานที่ไม่มีตัวชี้วัดแสดงในตารางแต่ไม่นับเป็น "ยังไม่บันทึก")
    const withInd = rows.filter(r => !r.no_indicators);
    const totalDepts = rows.length;
    const fullyCovered = withInd.filter(r => Number(r.entered_indicators) === Number(r.total_indicators)).length;
    const notEntered = withInd.filter(r => Number(r.entered_indicators) === 0).length;
    const avgPct = withInd.length === 0 ? 0 :
        Math.round(withInd.reduce((s, r) => s + Number(r.avg_coverage_pct || 0), 0) / withInd.length * 10) / 10;

    return {
        summary: {
            total_depts: totalDepts, fully_covered: fullyCovered, not_entered: notEntered, avg_coverage_pct: avgPct,
            depts_with_indicators: withInd.length, depts_no_indicators: totalDepts - withInd.length,
            ind_active: roster.reduce((s, r) => s + r.ind_active, 0), ind_inactive: roster.reduce((s, r) => s + r.ind_inactive, 0),
        },
        data: rows
    };
}
apiRouter.get('/report/by-dept-summary', authenticateToken, async (req, res) => {
    try {
        res.json({ success: true, ...(await deptSummaryReport(req.user, req.query)) });
    } catch (error) {
        if (error.status) return res.status(error.status).json({ success: false, message: error.message });
        console.error('Report by-dept-summary error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลสรุปรายกลุ่มงานได้' });
    }
});

// รายงาน: drill-down รายชื่อหน่วยบริการของตัวชี้วัด (by-dept-summary/hospitals)
//   - filter=recorded → รพ.ที่มี actual_value แล้ว
//   - filter=missing  → รพ.ที่ยังไม่มี actual_value (แต่มี record ใน kpi_results)
//   - filter ไม่ส่ง   → ทั้งหมด
apiRouter.get('/report/by-dept-summary/hospitals', authenticateToken, async (req, res) => {
    try {
        const { year_bh, indicator_id, filter, hostype } = req.query;
        if (!year_bh || !indicator_id) {
            return res.status(400).json({ success: false, message: 'ต้องระบุปีงบประมาณและตัวชี้วัด' });
        }

        // ขอบเขต: role ที่เห็นเฉพาะกลุ่มงานตัวเอง ดูได้เฉพาะตัวชี้วัดของกลุ่มงานตัวเอง (28 พ.ย. 2569 — เดิมไม่ตรวจ)
        if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(req.user.role) && req.user.deptId != null) {
            const [[ind]] = await db.query('SELECT dept_id FROM kpi_indicators WHERE id = ?', [indicator_id]);
            if (!ind || !deptIdsOf(req.user).map(String).includes(String(ind.dept_id))) return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์ดูตัวชี้วัดของกลุ่มงานอื่น' });
        }
        // 29 พ.ย. 2569 (รวมแถบกลุ่มงานและสถานะการบันทึก — เปิดทุกสิทธิ์): ขอบเขตหน่วยบริการตาม role (chartScopeClauses — เดิมไม่จำกัด
        //   admin_cup/admin_hos เห็นหน่วยบริการทั้งจังหวัดของตัวชี้วัด) + "บันทึกแล้ว" = RECORDED ของ reportPairsSql ตรงกับจำนวนในตาราง
        const scope = await chartScopeClauses(req.user);
        const where = [...scope.c, 's.indicator_id = ?'], params = [...scope.p, indicator_id];
        if (hostype) { where.push('s.hostype = ?'); params.push(hostype); }
        if (req.query.distid) { where.push('s.distid = ?'); params.push(req.query.distid); }
        addZoneFilter(where, params, 's.distid', req.query.zone);

        let having = '';
        if (filter === 'recorded') having = 'HAVING has_recorded = 1';
        else if (filter === 'missing') having = 'HAVING has_recorded = 0';
        const src = reportPairsSql(year_bh);
        const [rows] = await db.query(`
            SELECT s.hospcode, MAX(COALESCE(s.hosname, s.hospcode)) AS hosname, MAX(s.hostype) AS hostype, MAX(s.distname) AS distname,
                   MAX(${RECORDED}) AS has_recorded
            FROM ${src.sql} s JOIN kpi_indicators_fy i ON i.id = s.indicator_id AND i.fiscal_year = s.year_bh
            WHERE ${where.join(' AND ')}
            GROUP BY s.hospcode
            ${having}
            ORDER BY MAX(s.distname), MAX(s.hosname)
            LIMIT 500`, [...src.params, ...params]);
        // ชื่อประเภทหน่วยบริการดึงแยก (chostype คนละ collation — ไม่ JOIN กับ UNION)
        const types = [...new Set(rows.map(r => r.hostype).filter(Boolean))];
        if (types.length) {
            const [tn] = await db.query('SELECT hostypecode, hostypename FROM chostype WHERE hostypecode IN (?)', [types]);
            const m = new Map(tn.map(t => [String(t.hostypecode), t.hostypename]));
            rows.forEach(r => { r.hostypename = m.get(String(r.hostype)) || null; });
        }
        res.json({ success: true, data: rows });
    } catch (error) {
        console.error('Report by-dept-summary/hospitals error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงรายชื่อหน่วยบริการได้' });
    }
});

// รายงาน: drill-down ตัวชี้วัดของกลุ่มงาน (by-dept-summary/indicators)
//   - ดูว่าแต่ละตัวชี้วัดใน dept นั้น มีกี่ รพ. คีย์แล้ว / ยังไม่คีย์
apiRouter.get('/report/by-dept-summary/indicators', authenticateToken, async (req, res) => {
    try {
        const user = req.user;
        const { year_bh, dept_id, hostype } = req.query;
        if (!year_bh || !dept_id) {
            return res.status(400).json({ success: false, message: 'ต้องระบุปีงบประมาณและกลุ่มงาน' });
        }

        // Role check: admin_ssj ดูได้เฉพาะ dept ตัวเอง
        if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role) && user.deptId != null && !deptIdsOf(user).map(String).includes(String(dept_id))) {
            return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์ดูกลุ่มงานอื่น' });
        }

        let cteWhere = ['r.year_bh = ?'];
        let cteParams = [year_bh];
        let hostypeJoin = '';
        if (hostype) {
            hostypeJoin = 'JOIN chospital ch ON ch.hoscode = r.hospcode';
            cteWhere.push('ch.hostype = ?');
            cteParams.push(hostype);
        }
        if (req.query.distid) { cteWhere.push('r.hospcode IN (SELECT hoscode FROM chospital WHERE distid = ?)'); cteParams.push(req.query.distid); }
        addZoneFilter(cteWhere, cteParams, 'r.hospcode', req.query.zone, 'hos');
        addItypeFilter(cteWhere, 'r.indicator_id', req.query.itype, 'r.year_bh');
        const cteWhereStr = cteWhere.join(' AND ');
        const indItype = []; addItypeFilter(indItype, 'i.id', req.query.itype, 'i.fiscal_year'); // รายการตัวชี้วัดของกลุ่มงานตามประเภทด้วย

        const sql = `
            WITH ind_stats AS (
                SELECT
                    r.indicator_id,
                    COUNT(DISTINCT r.hospcode) AS total_hosp,
                    COUNT(DISTINCT CASE WHEN NULLIF(TRIM(r.actual_value), '') IS NOT NULL THEN r.hospcode END) AS recorded_hosp
                FROM kpi_results r
                ${hostypeJoin}
                WHERE ${cteWhereStr}
                GROUP BY r.indicator_id
            )
            SELECT
                i.id AS indicator_id,
                i.kpi_indicators_name,
                i.result_formula,
                mi.main_indicator_name,
                IFNULL(ist.total_hosp, 0) AS total_hospitals,
                IFNULL(ist.recorded_hosp, 0) AS recorded_hospitals,
                IFNULL(ist.total_hosp, 0) - IFNULL(ist.recorded_hosp, 0) AS missing_hospitals,
                CASE WHEN IFNULL(ist.total_hosp, 0) = 0 THEN 0
                     ELSE ROUND(IFNULL(ist.recorded_hosp, 0) / ist.total_hosp * 100, 1)
                END AS recording_pct
            FROM kpi_indicators_fy i
            LEFT JOIN ind_stats ist ON ist.indicator_id = i.id
            LEFT JOIN kpi_main_indicators mi ON mi.id = i.main_indicator_id
            WHERE i.fiscal_year = ? AND i.dept_id = ? AND i.is_active = 1 ${indItype.map(c => 'AND ' + c).join(' ')}
            ORDER BY recording_pct DESC, mi.main_indicator_name, i.kpi_indicators_name
        `;
        const queryParams = [...cteParams, String(year_bh), dept_id];
        const [rows] = await db.query(sql, queryParams);
        res.json({ success: true, data: rows });
    } catch (error) {
        console.error('Report by-dept-summary/indicators error:', error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูลตัวชี้วัดของกลุ่มงานได้' });
    }
});

module.exports = { reportByIndicatorRows, reportByHospitalRows, reportByDistrictRows, reportByYearRows, recordingStatusByIndicator, recordingStatusByHospital, deptSummaryReport, computeChartStats, CHART_MONTHS, _cHas, _cNum, CHART_METRICS_SQL, _cNormal, CHART_MONTHLY_SQL, chartPct, chartRow, chartMonthly, chartScopeClauses, CHART_FROM_SQL };
