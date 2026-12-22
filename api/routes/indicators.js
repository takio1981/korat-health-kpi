// เส้นทาง: ยุทธศาสตร์ หมวดหมู่หลัก ตัวชี้วัด ข้อย่อย กิจกรรม ผลงานหลายระดับ
// ย้ายจาก server.js (ระยะ 4 ของการแยกโมดูล — 25 ต.ค. 2569) แบบคำต่อคำ: ห้ามแก้ตรรกะในการย้าย
// ลงทะเบียนเส้นทางกับ apiRouter ตอนถูก require — server.js require ไฟล์นี้ที่ตำแหน่งเดิมของเส้นทางชุดนี้ (ลำดับเส้นทางสำคัญ)

const db = require('../db');
const kpiRollup = require('../kpi-rollup');
const { normalizeTargetMonthly } = require('../kpi-target');
const { normalizeQuarterMode, isQuarterEntryMonth } = require('../kpi-formula');
const { ROLE_ADMIN_ALL, ROLE_SCOPE_DISTRICT, ROLE_SCOPE_HOSPCODE, ROLE_SCOPE_OWN_DEPT, foreignWriteHospcodes, getDistrictId, getPermsForUser, hasPageAccess, requireAction, canAccessHospcode, hospcodesOutOfWriteScope, deptIdsOf, closedHospcodes, HOSPITAL_CLOSED_CODE, hospitalClosedMessage } = require('../core/access');
const { getDataEntryLockState, DATA_ENTRY_LOCKED_MESSAGE } = require('../services/data-entry-lock');
const { ROLLED_SUB_MESSAGE, activeSubTree, getHierarchyMaxLevels, loadSubAggregates, rolledSubIds, subLevelIn } = require('../services/hierarchy');
const { _actorLabel, normTargetCondition, normalizeEvalMode, normalizeOffTypes } = require('../services/indicator-fields');
const { apiRouter } = require('../core/router');
const { parseActiveFlag, ACTIVE_FLAG_REQUIRED } = require('../core/validate');
const { authenticateToken, isSuperAdmin, requireSuperAdminStrict } = require('../core/auth');
const { customVarsOf, normalizeCustomVars, parseFormulaInput } = require('../services/formula-vars');
const { getUserAuditInfo, logKpiSaveAudit } = require('../services/kpi-audit');
const { notifyLineAction } = require('../core/notify');
const { refreshSummaryAfterSubSave, scheduleSummaryRefresh } = require('../services/summary');
const { normalizeFiscalYears, invalidFiscalYears } = require('../services/fiscal-years');
const { indicatorReadiness } = require('../services/indicator-readiness');
const { currentFiscalYear } = require('../core/fiscal-year');
const { refreshKhdReportsSnapshot, getSnapshotStatus } = require('../services/khd-snapshot');
const { khdLimiter } = require('../core/security');
const { normYear, upsertIndicatorYear, ensureIndicatorInYear, removeIndicatorsFromYear, copyYear, yearsOfIndicators, syncIndicatorYears } = require('../services/indicator-fy');
const { normalizeValueFormat, parseValueFormat } = require('../kpi-value-format');
const { checkValueFormatInput, valueFormatError, loadValueFormats } = require('../services/value-format');
const { UPSERT_RECORDED_SQL, recordedPair, dbNow } = require('../services/result-stamps');

// --- CRUD Main Yut (ยุทธศาสตร์) ---
apiRouter.get('/main-yut', authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT * FROM main_yut ORDER BY id');
        res.json({ success: true, data: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching strategies' });
    }
});

apiRouter.post('/main-yut', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    const { yut_name, yut_code, description, sort_order } = req.body;
    if (!yut_name) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อยุทธศาสตร์' });
    try {
        await db.query(
            'INSERT INTO main_yut (yut_name, yut_code, description, sort_order) VALUES (?, ?, ?, ?)',
            [yut_name, yut_code || null, description || null, sort_order || 0]
        );
        res.json({ success: true, message: 'Created successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.put('/main-yut/:id', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    const { yut_name, yut_code, description, sort_order, is_active } = req.body;
    if (!yut_name) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อยุทธศาสตร์' });
    try {
        await db.query(
            'UPDATE main_yut SET yut_name=?, yut_code=?, description=?, sort_order=?, is_active=? WHERE id=?',
            [yut_name, yut_code || null, description || null, sort_order || 0, is_active ? 1 : 0, req.params.id]
        );
        res.json({ success: true, message: 'Updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.delete('/main-yut/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM main_yut WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting strategy' });
    }
});

// --- CRUD Main Indicators (ตัวชี้วัดหลัก) ---
apiRouter.get('/main-indicators', authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT mi.*, my.yut_name 
            FROM kpi_main_indicators mi 
            LEFT JOIN main_yut my ON mi.yut_id = my.id 
            ORDER BY mi.id
        `);
        res.json({ success: true, data: rows });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error fetching main indicators' });
    }
});

apiRouter.post('/main-indicators', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    const name = req.body.main_indicator_name || req.body.indicator_name;
    const { yut_id, main_indicator_code, description, sort_order } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อหมวดหมู่หลัก' });
    try {
        await db.query(
            'INSERT INTO kpi_main_indicators (main_indicator_name, yut_id, main_indicator_code, description, sort_order) VALUES (?, ?, ?, ?, ?)',
            [name, yut_id || null, main_indicator_code || null, description || null, sort_order || 0]
        );
        res.json({ success: true, message: 'Created successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.put('/main-indicators/:id', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    const name = req.body.main_indicator_name || req.body.indicator_name;
    const { yut_id, main_indicator_code, description, sort_order, is_active } = req.body;
    if (!name) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อหมวดหมู่หลัก' });
    try {
        await db.query(
            'UPDATE kpi_main_indicators SET main_indicator_name=?, yut_id=?, main_indicator_code=?, description=?, sort_order=?, is_active=? WHERE id=?',
            [name, yut_id || null, main_indicator_code || null, description || null, sort_order || 0, is_active ? 1 : 0, req.params.id]
        );
        res.json({ success: true, message: 'Updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.delete('/main-indicators/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM kpi_main_indicators WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting main indicator' });
    }
});

// --- CRUD KPI Indicators (ตัวชี้วัดย่อย) ---
apiRouter.get('/indicators', authenticateToken, async (req, res) => {
    try {
        const user = req.user;
        let whereClause = '';
        const params = [];
        // กรองตาม dept ของ user — เฉพาะ role ที่ scope คือ "dept ตัวเอง" (ROLE_SCOPE_OWN_DEPT)
        // เดิมกรองด้วย user.deptId != null ตรงๆ ทำให้ admin_cup/admin_hos/admin_sso (scope "ทุก dept") โดนจำกัดผิดๆ
        // เวลาบัญชีของ role เหล่านั้นบังเอิญมี dept_id ติดตัวอยู่ (พบจริงจากข้อมูล — admin_cup 11/20 บัญชีมี dept_id)
        const conds = [];
        if (ROLE_SCOPE_OWN_DEPT.includes(user.role) && user.deptId != null) {
            conds.push('i.dept_id IN (?)');
            params.push(deptIdsOf(user));
        }
        // ค่าเริ่มต้น: เฉพาะตัวชี้วัดที่เปิดใช้งาน (dropdown ทั่วระบบ) — ?include_inactive=1 ให้หน้าจัดการตัวชี้วัดเห็นทุกตัว
        // (เฉพาะ role ที่เข้าหน้า kpi-manage ได้ — role อื่นส่งมาก็ได้แค่ตัวที่เปิดใช้งาน)
        const includeInactive = String(req.query.include_inactive || '') === '1' && hasPageAccess(user.role, 'kpi-manage');
        if (!includeInactive) conds.push('i.is_active = 1');
        // ปีงบ (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ): ?year_bh= → ค่าของปีนั้น (สถานะ/เกณฑ์/ประเภท/ยุทธศาสตร์/หมวดหมู่/น้ำหนัก) + in_year
        //   ไม่ส่ง = ค่าในตารางหลักแบบเดิม (ใช้กับหน้าที่ไม่มีปีงบ)
        const fy = normYear(req.query.year_bh);
        if (fy) { conds.unshift('i.fiscal_year = ?'); params.unshift(fy); }
        if (conds.length) whereClause = 'WHERE ' + conds.join(' AND ');
        const [rows] = await db.query(`
            SELECT i.*, mi.main_indicator_name, COALESCE(mi.yut_id, i.main_yut) AS yut_id, my.yut_name, d.dept_name,
                   COALESCE(rc.cnt, 0) + COALESCE(src.cnt, 0) AS result_count
            FROM ${fy ? 'kpi_indicators_fy' : 'kpi_indicators'} i
            LEFT JOIN kpi_main_indicators mi ON i.main_indicator_id = mi.id
            LEFT JOIN main_yut my ON my.id = COALESCE(mi.yut_id, i.main_yut)
            LEFT JOIN departments d ON i.dept_id = d.id
            LEFT JOIN (
                SELECT indicator_id, COUNT(*) AS cnt FROM kpi_results
                WHERE actual_value IS NOT NULL AND actual_value != '' GROUP BY indicator_id
            ) rc ON rc.indicator_id = i.id
            LEFT JOIN (
                SELECT si.indicator_id, COUNT(*) AS cnt FROM kpi_sub_results sr
                JOIN kpi_sub_indicators si ON sr.sub_indicator_id = si.id
                WHERE sr.actual_value IS NOT NULL AND sr.actual_value != '' GROUP BY si.indicator_id
            ) src ON src.indicator_id = i.id
            ${whereClause}
            ORDER BY i.id DESC
        `, params);
        // ปีงบของตัวชี้วัด (จากแถวรายปี) — ตัวที่แยกปีแล้ว: khd_fiscal_year = รายการปีงบที่อยู่จริง (ป้าย/ตัวกรองปีงบเดิมในหน้าจัดการใช้ต่อได้)
        const yMap = await yearsOfIndicators(db, rows.map(r => r.id));
        for (const r of rows) {
            const ys = yMap.get(r.id) || [];
            r.fy_years = ys.map(y => y.year);
            if (Number(r.fy_scoped) === 1) r.khd_fiscal_year = r.fy_years.join(',') || null;
            if (!fy) r.in_year = 1;
        }
        res.json({ success: true, data: rows, year_bh: fy });
    } catch (error) {
        console.error('Error fetching indicators:', error);
        res.status(500).json({ success: false, message: 'Error fetching indicators' });
    }
});

apiRouter.post('/indicators/bulk-import', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    const { rows } = req.body;
    if (!Array.isArray(rows) || rows.length === 0)
        return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลสำหรับนำเข้า' });
    const results = [];
    for (const row of rows) {
        const { kpi_indicators_name, kpi_indicators_id, main_indicator_id, dept_id, target_percentage, target_condition, criterion, weight, kpi_indicators_code, table_process, description, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, evaluation_mode, required_off_types, is_cumulative, use_sub_indicator_export, result_formula } = row;
        const formula = parseFormulaInput(result_formula);
        if (formula.error) { results.push({ name: kpi_indicators_name, status: 'error', message: formula.error }); continue; }
        try {
            const [r] = await db.query(
                `INSERT INTO kpi_indicators (kpi_indicators_name, kpi_indicators_id, main_indicator_id, dept_id, target_percentage, target_condition, criterion, weight, kpi_indicators_code, table_process, description, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, evaluation_mode, required_off_types, is_cumulative, use_sub_indicator_export, result_formula)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [kpi_indicators_name, kpi_indicators_id || null, main_indicator_id || null, dept_id || null, target_percentage || null, normTargetCondition(target_condition), criterion || null, weight || null, kpi_indicators_code || null, table_process || null, description || null, r9 ? 1 : 0, moph ? 1 : 0, ssj ? 1 : 0, rmw ? 1 : 0, other ? 1 : 0, ceo_policy ? 1 : 0, inspection_kpi ? 1 : 0, normalizeEvalMode(evaluation_mode), normalizeOffTypes(required_off_types), is_cumulative ? 1 : 0, use_sub_indicator_export ? 1 : 0, formula.value]
            );
            results.push({ name: kpi_indicators_name, status: 'success', id: r.insertId });
        } catch (e) {
            results.push({ name: kpi_indicators_name, status: 'error', message: e.message });
        }
    }
    const inserted = results.filter(r => r.status === 'success').length;
    const errors = results.filter(r => r.status === 'error');
    try {
        const actor = await _actorLabel(req.user.userId);
        notifyLineAction('indicator_change',
            `📥 นำเข้าตัวชี้วัดจาก Excel\n` +
            `👤 ${actor}\n` +
            `✅ สำเร็จ: ${inserted} รายการ` +
            (errors.length ? `\n❌ ผิดพลาด: ${errors.length} รายการ` : '')
        );
    } catch (_) {}
    res.json({ success: true, inserted, errors, results });
});

// แนะนำรหัสสำหรับตัวชี้วัดใหม่ — ผู้ใช้ไม่ต้องคิดรหัสเอง (11 ต.ค. 2569)
//   ชื่อตาราง (table_process) = kpi_<กลุ่มงาน>_<ลำดับ 3 หลัก> เช่น kpi_dh_001 — <กลุ่มงาน> = รหัสย่อกลุ่มงานถ้าเป็น a-z/0-9 (dh, ncd, ems)
//   ไม่งั้นใช้ d<id 2 หลัก> (เช่น d07) / ไม่เลือกกลุ่มงาน = gen — ลำดับ = เลขถัดจากค่าสูงสุดที่มีอยู่ของ prefix เดียวกัน (ไม่ซ้ำ)
//   รหัสตัวชี้วัด (kpi_indicators_code) = ชื่อตารางแบบใช้ขีดกลาง (ตามรูปแบบข้อมูลเดิม เช่น excellence-indicator-1-1)
//   รหัสอ้างอิง (kpi_indicators_id) ไม่สร้างให้ — ในข้อมูลจริงคือเลขรายงานของ KHD ใช้เฉพาะตัวชี้วัดที่มาจาก KHD
async function suggestIndicatorCodes(conn, deptId) {
    let key = 'gen';
    if (deptId) {
        const [dRows] = await conn.query('SELECT id, dept_code FROM departments WHERE id = ?', [deptId]);
        if (dRows[0]) {
            const c = String(dRows[0].dept_code || '').trim().toLowerCase();
            key = /^[a-z][a-z0-9]{0,9}$/.test(c) ? c : 'd' + String(dRows[0].id).padStart(2, '0');
        }
    }
    const prefix = `kpi_${key}_`;
    const [rows] = await conn.query('SELECT table_process FROM kpi_indicators WHERE table_process LIKE ?', [prefix.replace(/_/g, '\\_') + '%']);
    let max = 0;
    for (const r of rows) {
        const m = String(r.table_process).slice(prefix.length).match(/^(\d+)$/);
        if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    const table_process = prefix + String(max + 1).padStart(3, '0');
    return { table_process, kpi_indicators_code: table_process.replace(/_/g, '-') };
}

// GET /indicators/readiness?year_bh= — ความพร้อมของตัวชี้วัดที่เปิดใช้งาน (22 พ.ย. 2569 — ระยะ 5 lean งานผู้ดูแล)
// ตรวจแบบกฎ อ่านอย่างเดียว (services/indicator-readiness.js) — ผู้ที่เข้าหน้าจัดการตัวชี้วัดได้, ROLE_SCOPE_OWN_DEPT เห็นเฉพาะกลุ่มงานตัวเอง
apiRouter.get('/indicators/readiness', authenticateToken, async (req, res) => {
    const user = req.user;
    if (!hasPageAccess(user.role, 'kpi-manage')) return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์เข้าถึงหน้าจัดการตัวชี้วัด' });
    const year = req.query.year_bh ? String(req.query.year_bh) : String(currentFiscalYear());
    if (!/^\d{4}$/.test(year)) return res.status(400).json({ success: false, message: 'ปีงบประมาณต้องเป็นตัวเลข 4 หลัก' });
    try {
        const deptId = ROLE_SCOPE_OWN_DEPT.includes(user.role) && user.deptId != null ? user.deptId : null;
        res.json({ success: true, data: await indicatorReadiness({ yearBh: year, deptId }) });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// POST /khd-snapshot/refresh — อ่านสถานะรายงาน KHD ใหม่ทันที (ปกติอ่านวันละครั้งโดย jobs/khd-snapshot.js) — อ่าน KHD อย่างเดียว
// path ไม่อยู่ใต้ /indicators/ (กันชนกับ /indicators/:id/...) และไม่อยู่ใน PAGE_ACCESS_RULES
apiRouter.post('/khd-snapshot/refresh', authenticateToken, requireSuperAdminStrict, khdLimiter, async (req, res) => {
    try {
        const r = await refreshKhdReportsSnapshot();
        if (!r.ok) return res.status(502).json({ success: false, message: `อ่านสถานะรายงาน KHD ไม่สำเร็จ: ${r.error}` });
        await db.query('INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
            [req.user.userId, 'KHD_SNAPSHOT_REFRESH', 'khd_reports_snapshot', JSON.stringify({ count: r.count }), req.ip]).catch(() => {});
        res.json({ success: true, data: await getSnapshotStatus(), message: `อัปเดตสถานะรายงาน KHD ${r.count} รายการ` });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

apiRouter.get('/indicators/suggest-code', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    try {
        const deptId = req.query.dept_id ? Number(req.query.dept_id) : null;
        res.json({ success: true, data: await suggestIndicatorCodes(db, Number.isFinite(deptId) ? deptId : null) });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

apiRouter.post('/indicators', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    const { kpi_indicators_name, kpi_indicators_id, main_indicator_id, dept_id, target_percentage, target_condition, criterion, weight, kpi_indicators_code, table_process, description, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, evaluation_mode, required_off_types, is_cumulative, use_sub_indicator_export, result_formula } = req.body;
    // ชื่อตัวชี้วัดต้องมี (22 พ.ย. 2569 — เดิมบันทึกตัวชี้วัดไม่มีชื่อได้ ตรวจเฉพาะตอนนำเข้า Excel)
    if (!String(kpi_indicators_name ?? '').trim()) return res.status(400).json({ success: false, code: 'NAME_REQUIRED', message: 'กรุณาระบุชื่อตัวชี้วัด' });
    if (table_process && !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(table_process)) {
        return res.status(400).json({ success: false, message: 'table_process ต้องเป็น a-z, A-Z, 0-9, _ ขึ้นต้นด้วยตัวอักษร' });
    }
    // ค่าเพิ่มเติมที่ตั้งชื่อเอง + สูตรร้อยละ (ตรวจชื่อตัวแปรในสูตรตามค่าที่ประกาศ)
    const cvars = normalizeCustomVars(req.body.custom_vars);
    if (cvars.error) return res.status(400).json({ success: false, message: cvars.error });
    const cvKeys = cvars.list.map(v => v.key);
    const formula = parseFormulaInput(result_formula, cvKeys);
    if (formula.error) return res.status(400).json({ success: false, message: formula.error });
    const pctF = parseFormulaInput(req.body.pct_formula, cvKeys, ['result'], 'สูตรร้อยละ');
    if (pctF.error) return res.status(400).json({ success: false, message: pctF.error });
    // รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569)
    const vfc = checkValueFormatInput({ ...req.body, result_formula: formula.value }, {}, 'indicator');
    if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
    if (req.body.khd_fiscal_year !== undefined && invalidFiscalYears(req.body.khd_fiscal_year).length) {
        return res.status(400).json({ success: false, message: 'ปีงบประมาณไม่ถูกต้อง: ' + invalidFiscalYears(req.body.khd_fiscal_year).join(', ') + ' (ใช้ปี พ.ศ. 4 หลัก)' });
    }
    try {
        // ไม่ได้กรอกชื่อตาราง → ระบบสร้างรหัสให้อัตโนมัติ (รหัสตัวชี้วัดสร้างตามถ้าไม่ได้กรอก)
        let tpFinal = table_process && String(table_process).trim() ? String(table_process).trim() : null;
        let codeFinal = kpi_indicators_code && String(kpi_indicators_code).trim() ? String(kpi_indicators_code).trim() : null;
        if (!tpFinal) {
            const sug = await suggestIndicatorCodes(db, dept_id || null);
            tpFinal = sug.table_process;
        }
        if (!codeFinal) codeFinal = tpFinal.replace(/_/g, '-');
        const [r] = await db.query(
            `INSERT INTO kpi_indicators (kpi_indicators_name, kpi_indicators_id, main_indicator_id, dept_id, target_percentage, target_condition, criterion, weight, kpi_indicators_code, table_process, description, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, evaluation_mode, required_off_types, is_cumulative, use_sub_indicator_export, result_formula)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [kpi_indicators_name, kpi_indicators_id || null, main_indicator_id || null, dept_id || null, target_percentage || null, normTargetCondition(target_condition), criterion || null, weight || null, codeFinal, tpFinal, description || null, r9 ? 1 : 0, moph ? 1 : 0, ssj ? 1 : 0, rmw ? 1 : 0, other ? 1 : 0, ceo_policy ? 1 : 0, inspection_kpi ? 1 : 0, normalizeEvalMode(evaluation_mode), normalizeOffTypes(required_off_types), is_cumulative ? 1 : 0, use_sub_indicator_export ? 1 : 0, formula.value]
        );
        // LINE notify: created
        try {
            const actor = await _actorLabel(req.user.userId);
            notifyLineAction('indicator_change',
                `➕ สร้างตัวชี้วัดใหม่\n` +
                `👤 ${actor}\n` +
                `🆔 ID: ${r.insertId}\n` +
                `📌 ${kpi_indicators_name}` +
                `\n🔑 table_process: ${tpFinal}`
            );
        } catch (_) {}
        await saveHierarchyFields(db, 'kpi_indicators', r.insertId, req.body);
        // ปีงบ (30 พ.ย. 2569): สร้างจากหน้าจัดการตัวชี้วัดที่เลือกปีงบ = ตัวชี้วัดอยู่ในปีงบนั้น (ค่าเดียวกับที่บันทึก)
        const fy = normYear(req.body.fiscal_year);
        if (fy) {
            const extra = {};
            for (const k of ['ceo_policy', 'inspection_kpi', 'yut', 'main_yut']) if (req.body[k] !== undefined) extra[k] = req.body[k];
            await upsertIndicatorYear(db, r.insertId, fy, extra, req.user.userId);   // ค่าเดียวกับตารางหลัก (ผู้ว่าฯ/ตรวจราชการ ลงทั้ง 2 ตาราง)
        }
        res.json({ success: true, message: 'Created successfully', id: r.insertId, table_process: tpFinal, kpi_indicators_code: codeFinal, fiscal_year: fy });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.put('/indicators/:id', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    const { kpi_indicators_name, kpi_indicators_id, main_indicator_id, dept_id, target_percentage, target_condition, criterion, weight, kpi_indicators_code, is_active, table_process, description, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, evaluation_mode, required_off_types, is_cumulative, use_sub_indicator_export, result_formula } = req.body;
    // ชื่อตัวชี้วัดต้องมี — UPDATE ด้านล่างเขียนชื่อทุกครั้ง: ไม่ส่ง/ว่าง = ชื่อหาย (22 พ.ย. 2569)
    if (!String(kpi_indicators_name ?? '').trim()) return res.status(400).json({ success: false, code: 'NAME_REQUIRED', message: 'กรุณาระบุชื่อตัวชี้วัด' });
    // ค่าเพิ่มเติมที่ตั้งชื่อเอง + สูตรร้อยละ — ไม่ส่ง custom_vars/pct_formula มา = ใช้ค่าเดิม (ผู้เรียกเดิมไม่กระทบ)
    let cvKeys;
    let pctRaw = req.body.pct_formula;
    let curRow = {};
    {
        const [cur] = await db.query('SELECT custom_vars, pct_formula, table_process, value_format, is_cumulative, result_manual, pct_manual, quarter_mode, target_monthly, target_percentage, criterion FROM kpi_indicators WHERE id = ?', [req.params.id]).catch(() => [[]]);
        // ตรวจรูปแบบ table_process เฉพาะเมื่อเปลี่ยนค่า (12 พ.ย. 2569): ข้อมูลเดิมบางตัวมีขีดกลาง (เช่น kpi-main-2568-1901)
        // เดิมตรวจทุกครั้ง → แก้ไขตัวชี้วัดนั้นไม่ได้เลยแม้ไม่ได้แตะ table_process (400 บน production)
        if (table_process && table_process !== (cur[0]?.table_process ?? null) && !/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(table_process)) {
            return res.status(400).json({ success: false, code: 'INVALID_TABLE_PROCESS', message: 'table_process ต้องเป็น a-z, A-Z, 0-9, _ ขึ้นต้นด้วยตัวอักษร' });
        }
        const cvars = req.body.custom_vars !== undefined ? normalizeCustomVars(req.body.custom_vars) : { list: customVarsOf(cur[0]), error: null };
        if (cvars.error) return res.status(400).json({ success: false, message: cvars.error });
        cvKeys = cvars.list.map(v => v.key);
        if (pctRaw === undefined && cur[0]) pctRaw = cur[0].pct_formula;
        curRow = cur[0] || {};
    }
    const formula = parseFormulaInput(result_formula, cvKeys);
    if (formula.error) return res.status(400).json({ success: false, message: formula.error });
    const pctF = parseFormulaInput(pctRaw, cvKeys, ['result'], 'สูตรร้อยละ');
    if (pctF.error) return res.status(400).json({ success: false, message: pctF.error });
    // รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569) — ไม่ส่ง value_format = ใช้ค่าเดิม (ยังตรวจร่วมกับช่องที่ส่งมา)
    const vfc = checkValueFormatInput({ ...req.body, result_formula: formula.value, is_cumulative: req.body.is_cumulative ? 1 : 0 }, curRow, 'indicator');
    if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
    if (req.body.khd_fiscal_year !== undefined && invalidFiscalYears(req.body.khd_fiscal_year).length) {
        return res.status(400).json({ success: false, message: 'ปีงบประมาณไม่ถูกต้อง: ' + invalidFiscalYears(req.body.khd_fiscal_year).join(', ') + ' (ใช้ปี พ.ศ. 4 หลัก)' });
    }
    // ปีงบ (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ): ส่ง fiscal_year = ค่ารายปี (สถานะ เกณฑ์ เงื่อนไข เป้าหมายตั้งต้น ประเภท ยุทธศาสตร์ หมวดหมู่หลัก น้ำหนัก)
    //   เขียนลงแถวของปีงบนั้น — ตารางหลักคงค่าเดิมของช่องเหล่านี้ | ไม่ส่ง = เขียนตารางหลักแบบเดิม
    const fy = normYear(req.body.fiscal_year);
    if (req.body.fiscal_year !== undefined && req.body.fiscal_year !== null && req.body.fiscal_year !== '' && !fy) {
        return res.status(400).json({ success: false, message: 'ปีงบประมาณไม่ถูกต้อง' });
    }
    try {
        // ดึง old row เพื่อหาว่าฟิลด์ไหนเปลี่ยน (diff สั้นๆ)
        let diff = '';
        let calcChanged = false; // สูตร/สะสม เปลี่ยน → ต้องคำนวณ kpi_summary ใหม่
        try {
            const [oldRow] = fy
                ? await db.query('SELECT kpi_indicators_name, is_active, table_process, target_percentage, criterion, is_cumulative, result_formula, result_manual, pct_manual, target_monthly, quarter_mode, unit, value_format FROM kpi_indicators_fy WHERE id = ? AND fiscal_year = ?', [req.params.id, fy])
                : await db.query('SELECT kpi_indicators_name, is_active, table_process, target_percentage, criterion, is_cumulative, result_formula, result_manual, pct_manual, target_monthly, quarter_mode, unit, value_format FROM kpi_indicators WHERE id = ?', [req.params.id]);
            if (oldRow[0]) {
                const o = oldRow[0];
                const changes = [];
                if (o.kpi_indicators_name !== kpi_indicators_name) changes.push('ชื่อ');
                if (Number(o.is_active) !== (is_active ? 1 : 0)) changes.push(`สถานะ→${is_active ? 'เปิด' : 'ปิด'}`);
                if ((o.table_process || '') !== (table_process || '')) changes.push('table_process');
                if (String(o.target_percentage || '') !== String(target_percentage || '')) changes.push('เป้าหมาย');
                if (String(o.criterion || '') !== String(criterion || '')) changes.push('เกณฑ์');
                if ((o.result_formula || '') !== (formula.value || '')) {
                    changes.push(formula.value ? `สูตรคำนวณผลงาน→${formula.value}` : 'ยกเลิกสูตรคำนวณผลงาน');
                    calcChanged = true;
                }
                if (Number(o.is_cumulative || 0) !== (is_cumulative ? 1 : 0)) calcChanged = true;
                // เปลี่ยนวิธีได้ผลงานล่าสุด/ร้อยละ (คำนวณ ↔ กรอกเอง) → คำนวณตารางสรุปใหม่ (29 ต.ค. 2569)
                for (const [k, label] of [['result_manual', 'ผลงานล่าสุด'], ['pct_manual', 'ร้อยละ']]) {
                    if (req.body[k] === undefined) continue;
                    const nv = req.body[k] === true || Number(req.body[k]) === 1 ? 1 : 0;
                    if (Number(o[k] || 0) !== nv) { changes.push(`${label}→${nv ? 'กรอกเอง' : 'คำนวณ'}`); calcChanged = true; }
                }
                // เปลี่ยนเป้าหมายรายเดือน (เป้าหมายรวม = ล่าสุด/สะสม) → คำนวณเป้าหมายในตารางสรุปใหม่ (29 ต.ค. 2569)
                if (req.body.target_monthly !== undefined && normalizeTargetMonthly(o.target_monthly) !== normalizeTargetMonthly(req.body.target_monthly)) {
                    const nv = normalizeTargetMonthly(req.body.target_monthly);
                    changes.push(`เป้าหมาย→${nv === 'latest' ? 'รายเดือน (ล่าสุด)' : nv === 'cumulative' ? 'รายเดือน (สะสม)' : 'ค่าเดียวทั้งปี'}`);
                    calcChanged = true;
                }
                if (req.body.quarter_mode !== undefined && normalizeQuarterMode(o.quarter_mode) !== normalizeQuarterMode(req.body.quarter_mode)) {
                    const QL = { quarter: 'รายไตรมาส (บันทึกรายไตรมาส)', month_sum: 'รายไตรมาส (รวม 3 เดือน)', month_last: 'รายไตรมาส (เดือนสุดท้าย)', month_avg: 'รายไตรมาส (เฉลี่ย 3 เดือน)' };
                    changes.push(`รอบการวัดผล→${QL[normalizeQuarterMode(req.body.quarter_mode)] || 'รายเดือน'}`);
                }
                // รูปแบบการกรอกของผลงาน/วิธีตัดสินเปลี่ยน → คำนวณผ่าน/ไม่ผ่านในตารางสรุปใหม่ (17 ธ.ค. 2569)
                if (vfc.value !== undefined && (o.value_format || null) !== vfc.value) {
                    changes.push('รูปแบบการกรอก');
                    const rk = (v) => { const x = parseValueFormat(v); return JSON.stringify(x ? [x.result || null, x.decide || null] : null); };
                    if (rk(o.value_format) !== rk(vfc.value)) calcChanged = true;
                }
                if (req.body.unit !== undefined && (o.unit || null) !== normalizeUnit(req.body.unit)) changes.push(`หน่วย→${normalizeUnit(req.body.unit) || 'ไม่ระบุ'}`);
                if (changes.length > 0) diff = `\n📝 เปลี่ยน: ${changes.join(', ')}`;
            }
        } catch (_) {}

        // ค่ารายปี (ตามลำดับคอลัมน์ใน UPDATE): fy = ใช้ค่าเดิมของตารางหลัก แล้วเขียนค่าที่ส่งมาลงแถวของปีงบ
        // ไม่ส่ง other / ceo_policy / inspection_kpi = คงค่าเดิม (3 ธ.ค. 2569 — หน้าจอเลิกใช้ "อื่น ๆ" แล้ว: ไม่ส่งมา ห้ามล้างข้อมูลเดิมเป็น 0)
        const [[curFlags]] = await db.query('SELECT other, ceo_policy, inspection_kpi FROM kpi_indicators WHERE id = ?', [req.params.id]);
        const keepFlag = (v, k) => (v === undefined ? (Number(curFlags?.[k]) ? 1 : 0) : (v ? 1 : 0));
        const yearVals = {
            main_indicator_id: main_indicator_id || null, target_percentage: target_percentage || null, target_condition: normTargetCondition(target_condition),
            criterion: criterion || null, weight: weight || null, is_active: is_active ? 1 : 0,
            r9: r9 ? 1 : 0, moph: moph ? 1 : 0, ssj: ssj ? 1 : 0, rmw: rmw ? 1 : 0, other: keepFlag(other, 'other'),
            ceo_policy: keepFlag(ceo_policy, 'ceo_policy'), inspection_kpi: keepFlag(inspection_kpi, 'inspection_kpi'),
        };
        let baseVals = yearVals;
        if (fy) {
            const [[b]] = await db.query(`SELECT ${Object.keys(yearVals).join(', ')} FROM kpi_indicators WHERE id = ?`, [req.params.id]);
            if (b) baseVals = b;
        }
        await db.query(
            `UPDATE kpi_indicators SET kpi_indicators_name=?, kpi_indicators_id=?, main_indicator_id=?, dept_id=?, target_percentage=?, target_condition=?, criterion=?, weight=?, kpi_indicators_code=?, is_active=?, table_process=?, description=?, r9=?, moph=?, ssj=?, rmw=?, other=?, ceo_policy=?, inspection_kpi=?, evaluation_mode=?, required_off_types=?, is_cumulative=?, use_sub_indicator_export=?, result_formula=? WHERE id=?`,
            [kpi_indicators_name, kpi_indicators_id || null, baseVals.main_indicator_id, dept_id || null, baseVals.target_percentage, baseVals.target_condition, baseVals.criterion, baseVals.weight, kpi_indicators_code || null, baseVals.is_active, table_process || null, description || null, baseVals.r9, baseVals.moph, baseVals.ssj, baseVals.rmw, baseVals.other, baseVals.ceo_policy, baseVals.inspection_kpi, normalizeEvalMode(evaluation_mode), normalizeOffTypes(required_off_types), is_cumulative ? 1 : 0, use_sub_indicator_export ? 1 : 0, formula.value, req.params.id]
        );
        if (fy) {
            const extra = {};
            for (const k of ['yut', 'main_yut']) if (req.body[k] !== undefined) extra[k] = req.body[k];
            // ค่าที่ไม่ได้ส่งมา (other/ceo_policy/inspection_kpi) = ไม่เปลี่ยนแถวของปีงบ (ไม่ใช้ค่าของตารางหลักทับค่ารายปี)
            const yv = { ...yearVals };
            for (const [k, v] of [['other', other], ['ceo_policy', ceo_policy], ['inspection_kpi', inspection_kpi]]) if (v === undefined) delete yv[k];
            await upsertIndicatorYear(db, Number(req.params.id), fy, { ...yv, ...extra }, req.user.userId);
            const { main_yut, ...rest } = req.body;   // ยุทธศาสตร์ของปีงบอยู่ในแถวรายปีแล้ว — ไม่ทับตารางหลัก
            await saveHierarchyFields(db, 'kpi_indicators', req.params.id, rest);
        } else {
            await saveHierarchyFields(db, 'kpi_indicators', req.params.id, req.body);
        }

        // วิธีคำนวณผลงานเปลี่ยน → คำนวณ kpi_summary ของตัวชี้วัดนี้ใหม่ทุกปีงบทันที ให้กราฟ/รายงานตรงกับหน้าบันทึกผลงาน
        // (ไม่ต้องรอผู้ดูแลกด "อัปเดต Summary") — ทำนอก transaction หลัก ล้มเหลวไม่กระทบการบันทึกตัวชี้วัด
        if (calcChanged) {
            try {
                // ปีงบจาก kpi_results (รวมปีที่ยังไม่มีแถวในตารางสรุป เช่น มีแต่ค่าที่กรอกเอง — 29 ต.ค. 2569)
                const [years] = await db.query('SELECT DISTINCT year_bh FROM kpi_results WHERE indicator_id = ? UNION SELECT DISTINCT year_bh FROM kpi_summary WHERE indicator_id = ?', [req.params.id, req.params.id]);
                if (years.length > 0) {
                    await scheduleSummaryRefresh(years.map(y => ({ indicator_id: Number(req.params.id), year_bh: y.year_bh }))); // ผ่านคิวเดียวกับการบันทึกผลงาน (ไม่รันซ้อนคู่เดียวกัน)
                }
            } catch (e) { console.error('[indicators PUT] refresh kpi_summary failed:', e.message); }
        }
        // LINE notify: updated
        try {
            const actor = await _actorLabel(req.user.userId);
            notifyLineAction('indicator_change',
                `✏️ แก้ไขตัวชี้วัด\n` +
                `👤 ${actor}\n` +
                `🆔 ID: ${req.params.id}\n` +
                `📌 ${kpi_indicators_name}` +
                diff
            );
        } catch (_) {}
        res.json({ success: true, message: 'Updated successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

apiRouter.delete('/indicators/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const id = req.params.id;
        // เช็คผลงานที่บันทึกแล้วก่อนลบ — กันข้อมูลสูญหาย (mirror pattern เดียวกับ DELETE /hospitals/:hoscode)
        const [results] = await db.query(
            "SELECT COUNT(*) AS cnt FROM kpi_results WHERE indicator_id = ? AND actual_value IS NOT NULL AND actual_value != ''",
            [id]
        );
        const [subResults] = await db.query(
            `SELECT COUNT(*) AS cnt FROM kpi_sub_results sr
             JOIN kpi_sub_indicators si ON sr.sub_indicator_id = si.id
             WHERE si.indicator_id = ? AND sr.actual_value IS NOT NULL AND sr.actual_value != ''`,
            [id]
        );
        const [actResults] = await db.query(
            `SELECT COUNT(*) AS cnt FROM kpi_activity_results ar
             JOIN kpi_sub_activities a ON ar.activity_id = a.id
             JOIN kpi_sub_indicators si ON a.sub_indicator_id = si.id
             WHERE si.indicator_id = ? AND ar.actual_value IS NOT NULL AND ar.actual_value != ''`,
            [id]
        );
        const totalResults = results[0].cnt + subResults[0].cnt + actResults[0].cnt;
        if (totalResults > 0) {
            return res.status(400).json({ success: false, message: `ไม่สามารถลบได้: มีผลงานบันทึกแล้ว ${totalResults} รายการ กรุณา "ปิดใช้งาน" แทนการลบ` });
        }
        // ดึงชื่อก่อนลบ
        let oldName = '';
        try {
            const [r] = await db.query('SELECT kpi_indicators_name FROM kpi_indicators WHERE id = ?', [id]);
            if (r[0]) oldName = r[0].kpi_indicators_name;
        } catch (_) {}
        await db.query('DELETE FROM kpi_indicators WHERE id = ?', [id]);
        // LINE notify: deleted
        try {
            const actor = await _actorLabel(req.user.userId);
            notifyLineAction('indicator_change',
                `🗑️ ลบตัวชี้วัด\n` +
                `👤 ${actor}\n` +
                `🆔 ID: ${req.params.id}` +
                (oldName ? `\n📌 ${oldName}` : '')
            );
        } catch (_) {}
        res.json({ success: true, message: 'Deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error deleting indicator' });
    }
});

// GET /indicators/:id/result-summary — รายชื่อหน่วยบริการ+ปีที่มีผลงานบันทึกแล้ว (เรียกเมื่อคลิก badge เท่านั้น)
apiRouter.get('/indicators/:id/result-summary', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const [rows] = await db.query(`
            SELECT r.hospcode, h.hosname, r.year_bh, COUNT(*) AS month_count
            FROM kpi_results r
            LEFT JOIN chospital h ON h.hoscode = r.hospcode
            WHERE r.indicator_id = ? AND r.actual_value IS NOT NULL AND r.actual_value != ''
            GROUP BY r.hospcode, r.year_bh
            ORDER BY r.year_bh DESC, h.hosname
        `, [req.params.id]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// ========== KPI Sub-Indicators CRUD ==========
apiRouter.get('/sub-indicators', authenticateToken, async (req, res) => {
    try {
        const { indicator_id } = req.query;
        let sql = `SELECT si.*, i.kpi_indicators_name,
                   (SELECT COUNT(*) FROM kpi_sub_activities a WHERE a.sub_indicator_id = si.id AND a.is_active = 1) AS activity_count,
                   (SELECT COUNT(*) FROM kpi_sub_indicators c WHERE c.parent_sub_id = si.id AND c.is_active = 1) AS child_count
                   FROM kpi_sub_indicators si
                   LEFT JOIN kpi_indicators i ON si.indicator_id = i.id`;
        const params = [];
        if (indicator_id) { sql += ' WHERE si.indicator_id = ?'; params.push(indicator_id); }
        sql += ' ORDER BY si.indicator_id, si.sort_order, si.id';
        const [rows] = await db.query(sql, params);
        const byInd = new Map();
        for (const r of rows) { if (!byInd.has(r.indicator_id)) byInd.set(r.indicator_id, []); byInd.get(r.indicator_id).push(r); }
        for (const r of rows) r.level = subLevelIn(byInd.get(r.indicator_id), r.id);
        res.json({ success: true, data: rows, max_levels: await getHierarchyMaxLevels() });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.post('/sub-indicators', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    try {
        let { indicator_id, sub_indicator_name, sub_indicator_code, target_percentage, weight, description, sort_order, parent_sub_id } = req.body;
        let parentId = null;
        if (parent_sub_id !== undefined && parent_sub_id !== null && parent_sub_id !== '') {
            parentId = Number(parent_sub_id);
            const [[parent]] = await db.query('SELECT id, indicator_id FROM kpi_sub_indicators WHERE id = ?', [parentId]);
            if (!parent) return res.status(404).json({ success: false, message: 'ไม่พบตัวชี้วัดย่อยที่เป็นข้อแม่' });
            if (indicator_id && Number(indicator_id) !== Number(parent.indicator_id)) {
                return res.status(400).json({ success: false, message: 'ข้อแม่ต้องอยู่ในตัวชี้วัดหลักเดียวกัน' });
            }
            indicator_id = parent.indicator_id;
            const [siblings] = await db.query('SELECT id, parent_sub_id FROM kpi_sub_indicators WHERE indicator_id = ?', [indicator_id]);
            const maxLevels = await getHierarchyMaxLevels();
            // ข้อย่อยใหม่ต้องเหลือที่ให้กิจกรรมอีก 1 ระดับ → ระดับของข้อใหม่ ≤ จำนวนระดับสูงสุด − 1
            if (subLevelIn(siblings, parentId) + 1 > maxLevels - 1) {
                return res.status(400).json({ success: false, message: `เพิ่มข้อย่อยได้ไม่เกิน ${maxLevels - 1} ระดับ (รวมตัวชี้วัดหลัก) — ระดับสุดท้ายสงวนไว้สำหรับกิจกรรม` });
            }
        }
        if (!indicator_id || !sub_indicator_name) return res.status(400).json({ success: false, message: 'indicator_id + sub_indicator_name required' });
        const vfc = checkValueFormatInput(req.body, {}, 'sub');   // รูปแบบการกรอก (17 ธ.ค. 2569)
        if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
        const [r] = await db.query(
            `INSERT INTO kpi_sub_indicators (indicator_id, parent_sub_id, sub_indicator_name, sub_indicator_code, target_percentage, weight, description, sort_order) VALUES (?,?,?,?,?,?,?,?)`,
            [indicator_id, parentId, sub_indicator_name, sub_indicator_code || null, target_percentage || null, weight || 1, description || null, sort_order || 0]
        );
        await saveHierarchyFields(db, 'kpi_sub_indicators', r.insertId, req.body);
        res.json({ success: true, id: r.insertId, message: 'เพิ่มตัวชี้วัดย่อยสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST /sub-indicators/bulk-import — นำเข้าตัวชี้วัดย่อยหลายรายการจาก Excel (scoped ต่อ indicator_id เดียว)
apiRouter.post('/sub-indicators/bulk-import', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    const { indicator_id, rows } = req.body;
    if (!indicator_id) return res.status(400).json({ success: false, message: 'ไม่พบ indicator_id' });
    if (!Array.isArray(rows) || rows.length === 0)
        return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลสำหรับนำเข้า' });
    const [indRows] = await db.query('SELECT id FROM kpi_indicators WHERE id = ?', [indicator_id]);
    if (indRows.length === 0) return res.status(404).json({ success: false, message: 'ไม่พบตัวชี้วัดหลัก' });

    const results = [];
    for (const row of rows) {
        const { sub_indicator_name, sub_indicator_code, target_percentage, weight, description, sort_order } = row;
        try {
            const [r] = await db.query(
                `INSERT INTO kpi_sub_indicators (indicator_id, sub_indicator_name, sub_indicator_code, target_percentage, weight, description, sort_order) VALUES (?,?,?,?,?,?,?)`,
                [indicator_id, sub_indicator_name, sub_indicator_code || null, target_percentage || null, weight || 1, description || null, sort_order || 0]
            );
            results.push({ name: sub_indicator_name, status: 'success', id: r.insertId });
        } catch (e) {
            results.push({ name: sub_indicator_name, status: 'error', message: e.message });
        }
    }
    const inserted = results.filter(r => r.status === 'success').length;
    const errors = results.filter(r => r.status === 'error');
    res.json({ success: true, inserted, errors, results });
});

apiRouter.put('/sub-indicators/:id', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        const { sub_indicator_name, sub_indicator_code, target_percentage, weight, description, sort_order, is_active } = req.body;
        const [[curSub]] = await db.query('SELECT indicator_id, value_format FROM kpi_sub_indicators WHERE id = ?', [req.params.id]);
        const vfc = checkValueFormatInput(req.body, curSub || {}, 'sub');   // รูปแบบการกรอก (17 ธ.ค. 2569)
        if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
        await db.query(
            `UPDATE kpi_sub_indicators SET sub_indicator_name=?, sub_indicator_code=?, target_percentage=?, weight=?, description=?, sort_order=?, is_active=? WHERE id=?`,
            [sub_indicator_name, sub_indicator_code || null, target_percentage || null, weight || 1, description || null, sort_order || 0, is_active ? 1 : 0, req.params.id]
        );
        await saveHierarchyFields(db, 'kpi_sub_indicators', req.params.id, req.body);
        if (curSub && vfc.value !== undefined && (curSub.value_format || null) !== vfc.value) await refreshIndicatorAllYears(curSub.indicator_id);   // ผลงานข้อย่อยคิดใหม่
        res.json({ success: true, message: 'แก้ไขสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.delete('/sub-indicators/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        // ลบข้อย่อย = ลบข้อลูก กิจกรรม และผลงานทั้งสาย (FK CASCADE) — ต้องไม่มีผลงานบันทึกอยู่ (เดิมไม่ตรวจ ลบผลงานเงียบๆ)
        const [[me]] = await db.query('SELECT id, indicator_id FROM kpi_sub_indicators WHERE id = ?', [req.params.id]);
        if (!me) return res.status(404).json({ success: false, message: 'ไม่พบตัวชี้วัดย่อย' });
        const [all] = await db.query('SELECT id, parent_sub_id FROM kpi_sub_indicators WHERE indicator_id = ?', [me.indicator_id]);
        const ids = new Set([Number(me.id)]);
        for (let grew = true; grew;) {
            grew = false;
            for (const s of all) if (s.parent_sub_id != null && ids.has(Number(s.parent_sub_id)) && !ids.has(Number(s.id))) { ids.add(Number(s.id)); grew = true; }
        }
        const idList = [...ids];
        const [[c]] = await db.query(
            `SELECT (SELECT COUNT(*) FROM kpi_sub_results WHERE sub_indicator_id IN (?) AND actual_value IS NOT NULL AND actual_value <> '')
                  + (SELECT COUNT(*) FROM kpi_activity_results ar JOIN kpi_sub_activities a ON a.id = ar.activity_id
                     WHERE a.sub_indicator_id IN (?) AND ar.actual_value IS NOT NULL AND ar.actual_value <> '') AS cnt`, [idList, idList]);
        if (Number(c.cnt) > 0) {
            return res.status(400).json({ success: false, message: `ไม่สามารถลบได้: ข้อนี้หรือระดับล่างมีผลงานบันทึกแล้ว ${c.cnt} รายการ กรุณา "ปิดใช้งาน" แทนการลบ` });
        }
        await db.query('DELETE FROM kpi_sub_indicators WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'ลบสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.put('/sub-indicators/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        const [upd] = await db.query('UPDATE kpi_sub_indicators SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, message: is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// ========== ตัวชี้วัด 3 ระดับ (18 ต.ค. 2569): หลัก 1 → ย่อย 1.1 → กิจกรรม 1.1.1 ==========
// item_no = เลขข้อที่แสดง (ว่าง = หน้าจอสร้างจากลำดับ), sub_rollup_mode (ตัวชี้วัดหลัก) / rollup_mode (ข้อย่อย) = 'auto' | 'manual'
// อัปเดตเฉพาะฟิลด์ที่ส่งมา — ผู้เรียกเดิม (KHD sync, คัดลอก, นำเข้า) ที่ไม่ส่งฟิลด์เหล่านี้ไม่ถูกเปลี่ยนค่า
/** หน่วยนับผลงาน: ตัดช่องว่างซ้ำ ≤ 50 ตัวอักษร ว่าง = NULL */
function normalizeUnit(v) {
    const t = String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 50);
    return t || null;
}

// คำนวณตารางสรุปของตัวชี้วัดใหม่ทุกปีงบ (ผ่านคิวเดียวกับการบันทึกผลงาน) — ล้มเหลวไม่กระทบการบันทึก
async function refreshIndicatorAllYears(indicatorId) {
    try {
        const [years] = await db.query('SELECT DISTINCT year_bh FROM kpi_results WHERE indicator_id = ? UNION SELECT DISTINCT year_bh FROM kpi_summary WHERE indicator_id = ?', [indicatorId, indicatorId]);
        if (years.length) await scheduleSummaryRefresh(years.map(y => ({ indicator_id: Number(indicatorId), year_bh: y.year_bh })));
    } catch (e) { console.error('[value_format] refresh kpi_summary failed:', e.message); }
}

async function saveHierarchyFields(conn, table, id, body) {
    const sets = [], params = [];
    if (body && body.item_no !== undefined) {
        sets.push('item_no = ?');
        params.push(String(body.item_no || '').trim().slice(0, 20) || null);
    }
    const modeKey = table === 'kpi_indicators' ? 'sub_rollup_mode' : 'rollup_mode';
    if (body && body[modeKey] !== undefined) {
        sets.push(`${modeKey} = ?`);
        params.push(body[modeKey] === 'auto' ? 'auto' : 'manual');
    }
    if (table === 'kpi_indicators' && body && body.export_items !== undefined) {
        sets.push('export_items = ?');
        params.push(body.export_items === true || Number(body.export_items) === 1 ? 1 : 0);
    }
    if (table === 'kpi_indicators' && body && body.custom_vars !== undefined) {
        const list = normalizeCustomVars(body.custom_vars).list;
        sets.push('custom_vars = ?');
        params.push(list.length ? JSON.stringify(list) : null);
    }
    // ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569)
    for (const k of ['result_manual', 'pct_manual']) {
        if (table === 'kpi_indicators' && body && body[k] !== undefined) {
            sets.push(`${k} = ?`);
            params.push(body[k] === true || Number(body[k]) === 1 ? 1 : 0);
        }
    }
    // เป้าหมายรายเดือน (29 ต.ค. 2569): 'latest' | 'cumulative' | ว่าง = เป้าหมายเดียวทั้งปี
    if (table === 'kpi_indicators' && body && body.target_monthly !== undefined) {
        sets.push('target_monthly = ?');
        params.push(normalizeTargetMonthly(body.target_monthly) || null);
    }
    // วัดผลรายไตรมาส (10 พ.ย. 2569): 'quarter' | 'month_sum' | 'month_last' | 'month_avg' | ว่าง = รายเดือน (เดิม)
    if (table === 'kpi_indicators' && body && body.quarter_mode !== undefined) {
        sets.push('quarter_mode = ?');
        params.push(normalizeQuarterMode(body.quarter_mode) || null);
    }
    // หน่วยนับผลงาน (13 พ.ย. 2569 — ไม่บังคับ, ไม่ส่ง = ไม่เปลี่ยน, ว่าง = ไม่ระบุ)
    if (table === 'kpi_indicators' && body && body.unit !== undefined) {
        sets.push('unit = ?');
        params.push(normalizeUnit(body.unit));
    }
    if (table === 'kpi_indicators' && body && body.pct_formula !== undefined) {
        sets.push('pct_formula = ?');
        params.push(String(body.pct_formula || '').trim().slice(0, 500) || null);
    }
    // ปีงบประมาณของตัวชี้วัด (khd_fiscal_year comma-list — ตั้งเองได้ 9 พ.ย. 2569): array หรือ "2569,2570", ว่าง = ไม่ระบุ
    if (table === 'kpi_indicators' && body && body.khd_fiscal_year !== undefined) {
        sets.push('khd_fiscal_year = ?');
        params.push(normalizeFiscalYears(body.khd_fiscal_year));
    }
    // ยุทธศาสตร์ของตัวชี้วัดโดยตรง (ใช้แสดงเมื่อไม่มีหมวดหมู่หลัก — 19 ต.ค. 2569)
    if (table === 'kpi_indicators' && body && body.main_yut !== undefined) {
        const y = Number(body.main_yut);
        sets.push('main_yut = ?');
        params.push(Number.isInteger(y) && y > 0 ? y : null);
    }
    // รูปแบบการกรอก (17 ธ.ค. 2569 — ผู้เรียกตรวจด้วย checkValueFormatInput ก่อนแล้ว) — ไม่ส่ง = ไม่เปลี่ยน
    if ((table === 'kpi_indicators' || table === 'kpi_sub_indicators') && body && body.value_format !== undefined) {
        const vf = normalizeValueFormat(body.value_format).value;
        sets.push('value_format = ?');
        params.push(vf ? JSON.stringify(vf) : null);
        if (table === 'kpi_indicators') { sets.push('result_choice = ?'); params.push(vf && vf.result ? 1 : 0); }
    }
    if (sets.length) await conn.query(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`, [...params, id]);
    // ตัวชี้วัดรายปีงบ (30 พ.ย. 2569): ตัวที่แยกปีแล้ว — ช่อง "ปีงบประมาณ" = ปีงบที่ตัวชี้วัดอยู่ (เพิ่ม/เอาออกแถวรายปี, ปีที่มีผลงานแล้วเอาออกไม่ได้)
    if (table === 'kpi_indicators' && body && body.khd_fiscal_year !== undefined) {
        const [[ind]] = await conn.query('SELECT fy_scoped FROM kpi_indicators WHERE id = ?', [id]);
        const ys = String(normalizeFiscalYears(body.khd_fiscal_year) || '').split(',').filter(Boolean);
        if (ind && Number(ind.fy_scoped) === 1 && ys.length) await syncIndicatorYears(conn, Number(id), ys, 'replace');
    }
}

// --- CRUD กิจกรรม (สิทธิ์เดียวกับตัวชี้วัดย่อย: เพิ่ม/แก้ไขตาม requireAction, ลบ = super_admin เท่านั้น) ---
const normalizeActivityType = (t) => (t === 'check' ? 'check' : 'number');

apiRouter.get('/sub-activities', authenticateToken, async (req, res) => {
    try {
        const { sub_indicator_id, indicator_id } = req.query;
        const conds = [], params = [];
        if (sub_indicator_id) { conds.push('a.sub_indicator_id = ?'); params.push(sub_indicator_id); }
        if (indicator_id) { conds.push('si.indicator_id = ?'); params.push(indicator_id); }
        const [rows] = await db.query(
            `SELECT a.*, si.indicator_id, si.sub_indicator_name FROM kpi_sub_activities a
             JOIN kpi_sub_indicators si ON a.sub_indicator_id = si.id
             ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}
             ORDER BY a.sub_indicator_id, a.sort_order, a.id`, params);
        res.json({ success: true, data: rows });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.post('/sub-activities', authenticateToken, requireAction('kpi-manage', 'add'), async (req, res) => {
    try {
        const { sub_indicator_id, activity_name, activity_code, item_no, value_type, target_percentage, sort_order } = req.body;
        if (!sub_indicator_id || !activity_name || !String(activity_name).trim()) {
            return res.status(400).json({ success: false, message: 'กรุณาระบุตัวชี้วัดย่อยและชื่อกิจกรรม' });
        }
        const [si] = await db.query('SELECT id, indicator_id FROM kpi_sub_indicators WHERE id = ?', [sub_indicator_id]);
        if (si.length === 0) return res.status(404).json({ success: false, message: 'ไม่พบตัวชี้วัดย่อย' });
        const vfc = checkValueFormatInput(req.body, {}, 'activity');   // รูปแบบการกรอก (17 ธ.ค. 2569)
        if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
        const [tree] = await db.query('SELECT id, parent_sub_id FROM kpi_sub_indicators WHERE indicator_id = ?', [si[0].indicator_id]);
        const maxLevels = await getHierarchyMaxLevels();
        if (subLevelIn(tree, sub_indicator_id) + 1 > maxLevels) {
            return res.status(400).json({ success: false, message: `กิจกรรมต้องอยู่ไม่เกินระดับที่ ${maxLevels}` });
        }
        const [r] = await db.query(
            `INSERT INTO kpi_sub_activities (sub_indicator_id, activity_name, activity_code, item_no, value_type, target_percentage, sort_order, value_format)
             VALUES (?,?,?,?,?,?,?,?)`,
            [sub_indicator_id, String(activity_name).trim(), activity_code || null, String(item_no || '').trim().slice(0, 20) || null,
             normalizeActivityType(value_type), target_percentage || null, Number(sort_order) || 0, vfc.value || null]);
        res.json({ success: true, id: r.insertId, message: 'เพิ่มกิจกรรมสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.put('/sub-activities/:id', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        const { activity_name, activity_code, item_no, value_type, target_percentage, sort_order, is_active } = req.body;
        if (!activity_name || !String(activity_name).trim()) return res.status(400).json({ success: false, message: 'กรุณาระบุชื่อกิจกรรม' });
        const [[curAct]] = await db.query('SELECT a.value_format, a.value_type, si.indicator_id FROM kpi_sub_activities a JOIN kpi_sub_indicators si ON si.id = a.sub_indicator_id WHERE a.id = ?', [req.params.id]);
        const vfc = checkValueFormatInput(req.body, curAct || {}, 'activity');   // รูปแบบการกรอก (17 ธ.ค. 2569)
        if (vfc.error) return res.status(400).json({ success: false, code: 'INVALID_VALUE_FORMAT', message: vfc.error });
        await db.query(
            `UPDATE kpi_sub_activities SET activity_name=?, activity_code=?, item_no=?, value_type=?, target_percentage=?, sort_order=?, is_active=? WHERE id=?`,
            [String(activity_name).trim(), activity_code || null, String(item_no || '').trim().slice(0, 20) || null,
             normalizeActivityType(value_type), target_percentage || null, Number(sort_order) || 0, is_active === undefined || is_active ? 1 : 0, req.params.id]);
        if (vfc.value !== undefined) {
            await db.query('UPDATE kpi_sub_activities SET value_format = ? WHERE id = ?', [vfc.value, req.params.id]);
            if (curAct && (curAct.value_format || null) !== vfc.value) await refreshIndicatorAllYears(curAct.indicator_id);
        }
        res.json({ success: true, message: 'แก้ไขสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.put('/sub-activities/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        const [upd] = await db.query('UPDATE kpi_sub_activities SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, message: is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.delete('/sub-activities/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const [[cnt]] = await db.query("SELECT COUNT(*) AS cnt FROM kpi_activity_results WHERE activity_id = ? AND actual_value IS NOT NULL AND actual_value != ''", [req.params.id]);
        if (cnt.cnt > 0) {
            return res.status(400).json({ success: false, message: `ไม่สามารถลบได้: มีผลงานบันทึกแล้ว ${cnt.cnt} รายการ กรุณา "ปิดใช้งาน" แทนการลบ` });
        }
        await db.query('DELETE FROM kpi_sub_activities WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'ลบสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// canAccessHospcode → core/access.js, getDataEntryLockState → services/data-entry-lock.js (ย้าย 22 พ.ย. 2569 — ใช้ร่วมกับ /update-kpi)

// GET /hierarchy-results?indicator_id=&year_bh=&hospcode= — โครงสร้างข้อย่อย + กิจกรรม + ผลงานรายเดือนของ 1 แถวในหน้าบันทึกผลงาน
// (โหลดเมื่อผู้ใช้กดขยายแถว) — หน้าจอคำนวณค่าระดับบนเองด้วย shared/kpi-rollup.ts (กติกาเดียวกับ backend)
apiRouter.get('/hierarchy-results', authenticateToken, async (req, res) => {
    try {
        const { indicator_id, year_bh, hospcode } = req.query;
        if (!indicator_id || !year_bh || !hospcode) return res.status(400).json({ success: false, message: 'ต้องระบุ indicator_id, year_bh, hospcode' });
        if (!(await canAccessHospcode(req.user, hospcode))) return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์ดูข้อมูลหน่วยบริการนี้' });
        const [[ind]] = await db.query('SELECT id, item_no, sub_rollup_mode, quarter_mode, value_format FROM kpi_indicators WHERE id = ?', [indicator_id]);
        if (!ind) return res.status(404).json({ success: false, message: 'ไม่พบตัวชี้วัด' });
        const [allSubs] = await db.query(
            `SELECT id, parent_sub_id, is_active, sub_indicator_name, sub_indicator_code, item_no, rollup_mode, target_percentage, sort_order, value_format
             FROM kpi_sub_indicators WHERE indicator_id = ? ORDER BY sort_order, id`, [indicator_id]);
        // เฉพาะข้อที่เปิดใช้งานและข้อแม่ทุกชั้นเปิดใช้งาน (ตัวชี้วัดหลายระดับ — 19 ต.ค. 2569)
        const subs = activeSubTree(allSubs).map(({ is_active, ...rest }) => rest);
        const subIds = subs.map(x => x.id);
        let acts = [], subRes = [], actRes = [];
        if (subIds.length > 0) {
            [acts] = await db.query(
                `SELECT id, sub_indicator_id, activity_name, activity_code, item_no, value_type, target_percentage, sort_order, value_format
                 FROM kpi_sub_activities WHERE sub_indicator_id IN (?) AND is_active = 1 ORDER BY sort_order, id`, [subIds]);
            [subRes] = await db.query(
                'SELECT sub_indicator_id, month_bh, target_value, actual_value, is_locked FROM kpi_sub_results WHERE sub_indicator_id IN (?) AND year_bh = ? AND hospcode = ?',
                [subIds, year_bh, hospcode]);
            if (acts.length > 0) {
                [actRes] = await db.query(
                    'SELECT activity_id, month_bh, target_value, actual_value, is_locked FROM kpi_activity_results WHERE activity_id IN (?) AND year_bh = ? AND hospcode = ?',
                    [acts.map(a => a.id), year_bh, hospcode]);
            }
        }
        // อนุมัติรายเดือน (22 พ.ย. 2569): locked_months = เดือนที่ล็อค (ของข้อนั้น ∪ ตัวชี้วัดหลัก) — หน้าจอปิดเฉพาะช่องเดือนนั้น
        // locked = ทุก 12 เดือนล็อค (เดิม: มีเดือนใดล็อค = ล็อคทั้งแถว → อนุมัติรายเดือนแล้วบันทึกเดือนถัดไปไม่ได้)
        const [mainLocked] = await db.query(
            'SELECT DISTINCT month_bh FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND is_locked = 1',
            [indicator_id, year_bh, hospcode]);
        const mainLockedMonths = mainLocked.map(r => Number(r.month_bh));
        const pack = (rows, idKey) => {
            const m = new Map();
            for (const r of rows) {
                if (!m.has(r[idKey])) m.set(r[idKey], { months: {}, target: null, lockedSet: new Set(mainLockedMonths) });
                const e = m.get(r[idKey]);
                e.months[Number(r.month_bh)] = r.actual_value != null ? String(r.actual_value) : '';
                if (Number(r.month_bh) === 10 && r.target_value != null && r.target_value !== '') e.target = String(r.target_value);
                if (Number(r.is_locked) === 1) e.lockedSet.add(Number(r.month_bh));
            }
            for (const e of m.values()) {
                e.locked_months = [...e.lockedSet].sort((a, b) => a - b);
                e.locked = e.locked_months.length >= 12;
                delete e.lockedSet;
            }
            return m;
        };
        const subMap = pack(subRes, 'sub_indicator_id'), actMap = pack(actRes, 'activity_id');
        const empty = { months: {}, target: null, locked: mainLockedMonths.length >= 12, locked_months: mainLockedMonths };
        res.json({
            success: true,
            data: {
                indicator_id: ind.id, item_no: ind.item_no, sub_rollup_mode: ind.sub_rollup_mode || 'auto', max_levels: await getHierarchyMaxLevels(),
                quarter_mode: normalizeQuarterMode(ind.quarter_mode) || null,
                value_format: parseValueFormat(ind.value_format),
                subs: subs.map(x => ({ ...x, value_format: parseValueFormat(x.value_format), rollup_mode: x.rollup_mode || 'manual', ...(subMap.get(x.id) || empty) })),
                activities: acts.map(a => ({ ...a, value_format: parseValueFormat(a.value_format), ...(actMap.get(a.id) || empty) })),
            }
        });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// POST /hierarchy-results/save — บันทึกผลงานข้อย่อย + กิจกรรม ของ 1 หน่วยบริการ × 1 ปีงบ ในคราวเดียว (transaction)
// body: { year_bh, hospcode, sub: [{ sub_indicator_id, month_bh, actual_value, target_value? }], activity: [{ activity_id, month_bh, actual_value, target_value? }] }
// ตรวจ: ขอบเขตหน่วยบริการ, ล็อคการคีย์ของระบบ (user ทั่วไป), ล็อคจากการอนุมัติ (super_admin ข้ามได้), สิทธิ์แก้ผลงาน/เป้าหมายรายบุคคล,
//       ห้ามกรอกข้อย่อยที่ "คำนวณจากกิจกรรม" (มีกิจกรรมเปิดใช้งานอยู่) — ค่า 0 เก็บเป็น '0', ค่าว่าง = ลบค่าเดิม (NULL)
apiRouter.post('/hierarchy-results/save', authenticateToken, async (req, res) => {
    const user = req.user;
    const { year_bh, hospcode } = req.body || {};
    const subItems = Array.isArray(req.body?.sub) ? req.body.sub : [];
    const actItems = Array.isArray(req.body?.activity) ? req.body.activity : [];
    if (!year_bh || !hospcode) return res.status(400).json({ success: false, message: 'ต้องระบุ year_bh และ hospcode' });
    if (subItems.length + actItems.length === 0) return res.status(400).json({ success: false, message: 'ไม่มีข้อมูลที่ต้องบันทึก' });
    const validMonth = (m) => Number.isInteger(Number(m)) && Number(m) >= 1 && Number(m) <= 12;
    const norm = (v) => (v === 0 || (v !== null && v !== undefined && String(v).trim() !== '')) ? String(v).trim() : null;
    for (const it of [...subItems, ...actItems]) {
        if (!validMonth(it.month_bh)) return res.status(400).json({ success: false, message: 'เดือนไม่ถูกต้อง' });
        for (const k of ['actual_value', 'target_value']) {
            const v = norm(it[k]);
            if (v !== null && v.length > 100) return res.status(400).json({ success: false, message: 'ค่าที่บันทึกยาวเกิน 100 ตัวอักษร' });
        }
    }
    try {
        if (foreignWriteHospcodes(user, [hospcode]).length > 0) return res.status(403).json({ success: false, code: 'FOREIGN_HOSPCODE', message: 'บันทึกได้เฉพาะหน่วยบริการของตัวเอง' });
        if (!(await canAccessHospcode(user, hospcode))) return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์บันทึกข้อมูลหน่วยบริการนี้' });
        const closedHier = await closedHospcodes([hospcode]);
        if (closedHier.length > 0) return res.status(403).json({ success: false, code: HOSPITAL_CLOSED_CODE, message: hospitalClosedMessage(closedHier) });
        if (!ROLE_ADMIN_ALL.includes(user.role) && await getDataEntryLockState()) {
            return res.status(403).json({ success: false, message: 'ระบบปิดการคีย์ข้อมูลชั่วคราว' });
        }
    } catch (e) { return res.status(500).json({ success: false, message: e.message }); }

    const conn = await db.getConnection();
    try {
        await conn.beginTransaction();
        // ข้อมูลข้อย่อย/กิจกรรมที่อ้างถึง → ตัวชี้วัดหลักที่เกี่ยวข้อง
        const subIds = [...new Set(subItems.map(x => Number(x.sub_indicator_id)))];
        const actIds = [...new Set(actItems.map(x => Number(x.activity_id)))];
        const [subRows] = subIds.length ? await conn.query('SELECT id, indicator_id, rollup_mode FROM kpi_sub_indicators WHERE id IN (?)', [subIds]) : [[]];
        const [actRows] = actIds.length ? await conn.query(
            `SELECT a.id, a.value_type, si.indicator_id, si.id AS sub_indicator_id FROM kpi_sub_activities a
             JOIN kpi_sub_indicators si ON a.sub_indicator_id = si.id WHERE a.id IN (?)`, [actIds]) : [[]];
        if (subRows.length !== subIds.length || actRows.length !== actIds.length) throw Object.assign(new Error('ไม่พบตัวชี้วัดย่อยหรือกิจกรรมที่ระบุ'), { status: 404 });
        const subById = new Map(subRows.map(r => [r.id, r]));
        const actById = new Map(actRows.map(r => [r.id, r]));

        // ข้อย่อยที่คำนวณจากระดับล่าง (auto + มีข้อลูก/กิจกรรมเปิดใช้งาน) กรอกเองไม่ได้
        if ((await rolledSubIds(conn, subIds)).size > 0) throw Object.assign(new Error(ROLLED_SUB_MESSAGE), { status: 400 });

        const indicatorIds = [...new Set([...subRows.map(r => r.indicator_id), ...actRows.map(r => r.indicator_id)])];
        // user ทั่วไปบันทึกได้เฉพาะตัวชี้วัดของกลุ่มงานตัวเอง (เหมือน /update-kpi)
        if (!ROLE_ADMIN_ALL.includes(user.role)) {
            const [allowed] = await conn.query('SELECT id FROM kpi_indicators WHERE id IN (?) AND dept_id IN (?)', [indicatorIds, deptIdsOf(user).length ? deptIdsOf(user) : [-1]]);
            if (allowed.length !== indicatorIds.length) throw Object.assign(new Error('ไม่มีสิทธิ์แก้ไขข้อมูลกลุ่มงานอื่น'), { status: 403 });
        }
        // ล็อคจากการอนุมัติ "รายเดือน" (22 พ.ย. 2569) — เดือนที่ตัวชี้วัดหลัก/ข้อย่อย/กิจกรรมอนุมัติแล้ว แก้ไม่ได้ เดือนอื่นบันทึกได้ (super_admin ข้ามได้)
        // (เดิม: มีเดือนใดล็อค = แก้ไม่ได้ทั้งปี)
        if (user.role !== 'super_admin') {
            const reqMonths = [...new Set([...subItems, ...actItems].map(x => Number(x.month_bh)))];
            const [locked] = await conn.query(
                'SELECT DISTINCT indicator_id, month_bh FROM kpi_results WHERE indicator_id IN (?) AND year_bh = ? AND hospcode = ? AND is_locked = 1 AND month_bh IN (?)',
                [indicatorIds, year_bh, hospcode, reqMonths]);
            const [subLocked] = subIds.length ? await conn.query(
                'SELECT DISTINCT sub_indicator_id AS id, month_bh FROM kpi_sub_results WHERE sub_indicator_id IN (?) AND year_bh = ? AND hospcode = ? AND is_locked = 1 AND month_bh IN (?)',
                [subIds, year_bh, hospcode, reqMonths]) : [[]];
            const [actLocked] = actIds.length ? await conn.query(
                'SELECT DISTINCT activity_id AS id, month_bh FROM kpi_activity_results WHERE activity_id IN (?) AND year_bh = ? AND hospcode = ? AND is_locked = 1 AND month_bh IN (?)',
                [actIds, year_bh, hospcode, reqMonths]) : [[]];
            const mainSet = new Set(locked.map(r => `${r.indicator_id}|${Number(r.month_bh)}`));
            const subSet = new Set(subLocked.map(r => `${r.id}|${Number(r.month_bh)}`));
            const actSet = new Set(actLocked.map(r => `${r.id}|${Number(r.month_bh)}`));
            const hit = subItems.some(x => mainSet.has(`${subById.get(Number(x.sub_indicator_id)).indicator_id}|${Number(x.month_bh)}`) || subSet.has(`${Number(x.sub_indicator_id)}|${Number(x.month_bh)}`))
                || actItems.some(x => mainSet.has(`${actById.get(Number(x.activity_id)).indicator_id}|${Number(x.month_bh)}`) || actSet.has(`${Number(x.activity_id)}|${Number(x.month_bh)}`));
            if (hit) {
                throw Object.assign(new Error('ไม่สามารถแก้ไขได้ เดือนนี้ได้รับการอนุมัติแล้ว (ล็อค) — บันทึกได้เฉพาะเดือนที่ยังไม่อนุมัติ'), { status: 403, code: 'MONTH_LOCKED' });
            }
        }
        const perms = await getPermsForUser(user.userId, user.role);
        // ตัวชี้วัดหลักบันทึกรายไตรมาส (quarter_mode = 'quarter') → ข้อย่อย/กิจกรรมบันทึกได้เฉพาะเดือนสุดท้ายของไตรมาส (11 พ.ย. 2569)
        const [qInd] = await conn.query("SELECT id FROM kpi_indicators WHERE id IN (?) AND quarter_mode = 'quarter'", [indicatorIds]);
        const quarterIndIds = new Set(qInd.map(r => Number(r.id)));
        const subFmt = await loadValueFormats(conn, subIds, 'kpi_sub_indicators');
        const actFmt = await loadValueFormats(conn, actIds, 'kpi_sub_activities');
        const saveNow = await dbNow(conn);   // เวลาบันทึก (เปลี่ยนเฉพาะช่องที่ผลงานเปลี่ยน — services/result-stamps.js)

        const upsert = async (table, idCol, id, it, valueType, indicatorId) => {
            let actual = norm(it.actual_value);
            if (valueType === 'check' && actual !== null) actual = kpiRollup.activityValue('check', actual) === 100 ? '1' : '0';
            const hasTarget = it.target_value !== undefined;
            const target = norm(it.target_value);
            const [ex] = await conn.query(`SELECT target_value, actual_value FROM ${table} WHERE ${idCol} = ? AND year_bh = ? AND hospcode = ? AND month_bh = ?`,
                [id, year_bh, hospcode, Number(it.month_bh)]);
            const old = ex[0] || {};
            // รูปแบบการกรอก (17 ธ.ค. 2569): ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก
            const vf = (table === 'kpi_sub_results' ? subFmt : actFmt).get(Number(id));
            if (vf) {
                const e1 = actual !== null && actual !== String(old.actual_value ?? '').trim() ? valueFormatError(vf, 'result', actual) : null;
                const e2 = hasTarget && target !== null && target !== String(old.target_value ?? '').trim() ? valueFormatError(vf, 'target', target) : null;
                if (e1 || e2) throw Object.assign(new Error(e1 || e2), { status: 400, code: 'VALUE_NOT_IN_OPTIONS' });
            }
            // ค่าใหม่ในเดือนกลางไตรมาส = ปฏิเสธทั้งคำขอ (ค่าเดิมก่อนเปลี่ยนโหมด ส่งกลับ/ล้างได้ — กติกาเดียวกับ /update-kpi)
            if (quarterIndIds.has(Number(indicatorId)) && !isQuarterEntryMonth('quarter', Number(it.month_bh)) && actual !== null
                && actual !== String(old.actual_value ?? '').trim()) {
                throw Object.assign(new Error(QUARTER_ENTRY_MESSAGE), { status: 400, code: 'QUARTER_ENTRY_ONLY' });
            }
            // ไม่มีสิทธิ์แก้ผลงาน/เป้าหมาย → คงค่าเดิม (เหมือน /update-kpi)
            const finalActual = perms.can_edit_actual ? actual : (old.actual_value ?? null);
            const finalTarget = (hasTarget && perms.can_edit_target) ? target : (old.target_value ?? null);
            await conn.query(
                `INSERT INTO ${table} (${idCol}, year_bh, hospcode, month_bh, target_value, actual_value, status, user_id, recorded_at, recorded_by)
                 VALUES (?,?,?,?,?,?, 'Pending', ?, ?, ?)
                 ON DUPLICATE KEY UPDATE ${UPSERT_RECORDED_SQL}, target_value = VALUES(target_value), actual_value = VALUES(actual_value), user_id = VALUES(user_id)`,
                [id, year_bh, hospcode, Number(it.month_bh), finalTarget, finalActual, user.userId, ...recordedPair(finalActual, user.userId, saveNow)]);
        };
        for (const it of subItems) await upsert('kpi_sub_results', 'sub_indicator_id', Number(it.sub_indicator_id), it, 'number', subById.get(Number(it.sub_indicator_id)).indicator_id);
        for (const it of actItems) {
            const a = actById.get(Number(it.activity_id));
            await upsert('kpi_activity_results', 'activity_id', Number(it.activity_id), it, a.value_type, a.indicator_id);
        }
        await conn.commit();

        (async () => {
            try {
                const userInfo = await getUserAuditInfo(user.userId);
                for (const indId of indicatorIds) {
                    const nSub = subItems.filter(x => subById.get(Number(x.sub_indicator_id)).indicator_id === indId).length;
                    const nAct = actItems.filter(x => actById.get(Number(x.activity_id)).indicator_id === indId).length;
                    await logKpiSaveAudit({
                        ...(userInfo || { user_id: user.userId, username: user.username }),
                        hospcode, action_type: 'hierarchy_results', indicator_id: indId, year_bh,
                        row_count: nSub + nAct, summary: `ข้อย่อย ${nSub} ช่อง, กิจกรรม ${nAct} ช่อง`,
                        ip_address: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64)
                    });
                }
            } catch (e) { console.warn('[KPI Audit] hierarchy log error:', e.message); }
        })();
        refreshSummaryAfterSubSave(indicatorIds.map(id => ({ indicator_id: id, year_bh })));
        res.json({ success: true, message: 'บันทึกสำเร็จ', saved: subItems.length + actItems.length });
    } catch (e) {
        await conn.rollback();
        res.status(e.status || 500).json({ success: false, message: e.message, ...(e.code ? { code: e.code } : {}) });
    } finally {
        conn.release();
    }
});

const QUARTER_ENTRY_MESSAGE = 'ตัวชี้วัดนี้บันทึกผลงานรายไตรมาส — ข้อย่อย/กิจกรรมบันทึกได้เฉพาะเดือน ธ.ค. มี.ค. มิ.ย. และ ก.ย.';

// ========== KPI Sub-Results (บันทึกผลงานย่อย) ==========
apiRouter.get('/sub-results', authenticateToken, async (req, res) => {
    try {
        const { sub_indicator_id, year_bh, hospcode, indicator_id } = req.query;
        const conditions = []; const params = [];
        if (sub_indicator_id) { conditions.push('sr.sub_indicator_id = ?'); params.push(sub_indicator_id); }
        if (indicator_id) { conditions.push('si.indicator_id = ?'); params.push(indicator_id); }
        if (year_bh) { conditions.push('sr.year_bh = ?'); params.push(year_bh); }
        if (hospcode) { conditions.push('sr.hospcode = ?'); params.push(hospcode); }
        const where = conditions.length > 0 ? 'WHERE ' + conditions.join(' AND ') : '';
        const [rows] = await db.query(
            `SELECT sr.*, si.sub_indicator_name, si.indicator_id FROM kpi_sub_results sr
             JOIN kpi_sub_indicators si ON sr.sub_indicator_id = si.id
             ${where} ORDER BY sr.sub_indicator_id, sr.hospcode, sr.month_bh`,
            params
        );
        res.json({ success: true, data: rows });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// GET /sub-results/summary — aggregate ต่อ indicator + hospcode (รวม monthly breakdown) — ดู loadSubAggregates()
apiRouter.get('/sub-results/summary', authenticateToken, async (req, res) => {
    try {
        const { year_bh, hospcode } = req.query;
        const rows = await loadSubAggregates(db, { yearBh: year_bh, hospcode });
        res.json({ success: true, data: rows });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.post('/sub-results/upsert', authenticateToken, async (req, res) => {
    try {
        const { sub_indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, status } = req.body;
        if (!sub_indicator_id || !year_bh || !hospcode || !month_bh) {
            return res.status(400).json({ success: false, message: 'sub_indicator_id, year_bh, hospcode, month_bh required' });
        }
        if (foreignWriteHospcodes(req.user, [hospcode]).length > 0) {
            return res.status(403).json({ success: false, code: 'FOREIGN_HOSPCODE', message: 'บันทึกได้เฉพาะหน่วยบริการของตัวเอง' });
        }
        // ผู้ดูแลระดับพื้นที่บันทึกได้เฉพาะขอบเขตตัวเอง + ปิดการคีย์ของระบบ (22 พ.ย. 2569 — เดิมไม่ตรวจที่เส้นทางนี้)
        if ((await hospcodesOutOfWriteScope(req.user, [hospcode])).length > 0) {
            return res.status(403).json({ success: false, code: 'OUT_OF_SCOPE_HOSPCODE', message: 'ไม่มีสิทธิ์บันทึกข้อมูลหน่วยบริการนี้' });
        }
        const closedSub = await closedHospcodes([hospcode]);
        if (closedSub.length > 0) return res.status(403).json({ success: false, code: HOSPITAL_CLOSED_CODE, message: hospitalClosedMessage(closedSub) });
        if (!ROLE_ADMIN_ALL.includes(req.user.role) && await getDataEntryLockState()) {
            return res.status(403).json({ success: false, code: 'DATA_ENTRY_LOCKED', message: DATA_ENTRY_LOCKED_MESSAGE });
        }
        // ข้อย่อยที่คำนวณจากระดับล่าง (ข้อลูก/กิจกรรม) กรอกเองไม่ได้ — บันทึกที่ระดับล่างแทน
        if ((await rolledSubIds(db, [sub_indicator_id])).size > 0) return res.status(400).json({ success: false, message: ROLLED_SUB_MESSAGE });
        // ตัวชี้วัดหลักบันทึกรายไตรมาส → ค่าใหม่ในเดือนกลางไตรมาสบันทึกไม่ได้ (11 พ.ย. 2569)
        if (!isQuarterEntryMonth('quarter', Number(month_bh)) && (actual_value === 0 || (actual_value != null && String(actual_value).trim() !== ''))) {
            const [[q]] = await db.query(
                `SELECT sr.actual_value FROM kpi_sub_indicators si JOIN kpi_indicators i ON i.id = si.indicator_id AND i.quarter_mode = 'quarter'
                 LEFT JOIN kpi_sub_results sr ON sr.sub_indicator_id = si.id AND sr.year_bh = ? AND sr.hospcode = ? AND sr.month_bh = ?
                 WHERE si.id = ?`, [year_bh, hospcode, month_bh, sub_indicator_id]);
            if (q && String(q.actual_value ?? '').trim() !== String(actual_value).trim()) {
                return res.status(400).json({ success: false, code: 'QUARTER_ENTRY_ONLY', message: QUARTER_ENTRY_MESSAGE });
            }
        }
        // รูปแบบการกรอก (17 ธ.ค. 2569): ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก (ค่าเดิมก่อนตั้งรูปแบบ ส่งกลับได้)
        {
            const vf = (await loadValueFormats(db, [sub_indicator_id], 'kpi_sub_indicators')).get(Number(sub_indicator_id));
            if (vf) {
                const [[ex]] = await db.query('SELECT target_value, actual_value FROM kpi_sub_results WHERE sub_indicator_id = ? AND year_bh = ? AND hospcode = ? AND month_bh = ?',
                    [sub_indicator_id, year_bh, hospcode, month_bh]);
                const changed = (v, o) => String(v ?? '').trim() !== '' && String(v).trim() !== String(o ?? '').trim();
                const err = (changed(actual_value, ex?.actual_value) && valueFormatError(vf, 'result', actual_value))
                    || (changed(target_value, ex?.target_value) && valueFormatError(vf, 'target', target_value));
                if (err) return res.status(400).json({ success: false, code: 'VALUE_NOT_IN_OPTIONS', message: err });
            }
        }
        // ตรวจสอบล็อค (super_admin ข้ามได้) — mirror /update-kpi (ล็อคจะถูก cascade มาจากตัวชี้วัดหลักตอนอนุมัติ)
        // อนุมัติรายเดือน (22 พ.ย. 2569): ตรวจเฉพาะเดือนที่บันทึก — ข้อย่อยเดือนนั้นล็อค หรือตัวชี้วัดหลักเดือนนั้นอนุมัติแล้ว = แก้ไม่ได้ (เดิม: เดือนใดล็อค = ทั้งปี)
        if (req.user.role !== 'super_admin') {
            const [[lk]] = await db.query(
                `SELECT (SELECT COUNT(*) FROM kpi_sub_results WHERE sub_indicator_id = ? AND year_bh = ? AND hospcode = ? AND month_bh = ? AND is_locked = 1)
                      + (SELECT COUNT(*) FROM kpi_results r JOIN kpi_sub_indicators si ON si.indicator_id = r.indicator_id
                         WHERE si.id = ? AND r.year_bh = ? AND r.hospcode = ? AND r.month_bh = ? AND r.is_locked = 1) AS cnt`,
                [sub_indicator_id, year_bh, hospcode, month_bh, sub_indicator_id, year_bh, hospcode, month_bh]
            );
            if (Number(lk.cnt) > 0) {
                return res.status(403).json({ success: false, code: 'MONTH_LOCKED', message: 'ไม่สามารถแก้ไขได้ เดือนนี้ได้รับการอนุมัติแล้ว (ล็อค) — บันทึกได้เฉพาะเดือนที่ยังไม่อนุมัติ' });
            }
        }
        await db.query(
            `INSERT INTO kpi_sub_results (sub_indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, status, user_id, recorded_at, recorded_by)
             VALUES (?,?,?,?,?,?,?,?,?,?)
             ON DUPLICATE KEY UPDATE ${UPSERT_RECORDED_SQL}, target_value=VALUES(target_value), actual_value=VALUES(actual_value), status=VALUES(status), user_id=VALUES(user_id)`,
            [sub_indicator_id, year_bh, hospcode, month_bh, target_value || null, (actual_value === 0 || actual_value) ? actual_value : null, status || 'Pending', req.user.userId,
             ...recordedPair((actual_value === 0 || actual_value) ? actual_value : null, req.user.userId, await dbNow(db))]
        );

        // === KPI Save Audit (fire-and-forget) ===
        (async () => {
            try {
                const userInfo = await getUserAuditInfo(req.user.userId);
                // ดึง parent indicator
                const [siRows] = await db.query(`
                    SELECT si.indicator_id, si.sub_indicator_name, i.kpi_indicators_name
                    FROM kpi_sub_indicators si
                    LEFT JOIN kpi_indicators i ON si.indicator_id = i.id
                    WHERE si.id = ?
                `, [sub_indicator_id]);
                const parentIndName = siRows[0]?.kpi_indicators_name || null;
                const subName = siRows[0]?.sub_indicator_name || null;
                await logKpiSaveAudit({
                    ...(userInfo || { user_id: req.user.userId, username: req.user.username }),
                    hospcode,
                    action_type: 'sub_results',
                    indicator_id: siRows[0]?.indicator_id || null,
                    indicator_name: parentIndName ? `${parentIndName} / ${subName}` : subName,
                    year_bh, month_bh,
                    row_count: 1,
                    summary: `sub: ${subName || sub_indicator_id}`,
                    ip_address: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64)
                });
            } catch (e) { console.warn('[KPI Audit] sub-results log error:', e.message); }
        })();
        db.query('SELECT indicator_id FROM kpi_sub_indicators WHERE id = ?', [sub_indicator_id])
            .then(([r]) => r[0] && refreshSummaryAfterSubSave([{ indicator_id: r[0].indicator_id, year_bh }]))
            .catch(e => console.error('[sub-results] refresh kpi_summary failed:', e.message));

        res.json({ success: true, message: 'บันทึกสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

apiRouter.delete('/sub-results/:id', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        await db.query('DELETE FROM kpi_sub_results WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'ลบสำเร็จ' });
    } catch (e) { res.status(500).json({ success: false, message: e.message }); }
});

// --- Toggle is_active สำหรับ Master Data ทั้ง 4 ตาราง ---
apiRouter.put('/indicators/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        // ปีงบ (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ): ส่ง fiscal_year = เปิด/ปิดเฉพาะปีงบนั้น (ยังไม่อยู่ในปีงบ = เพิ่มเข้าปีงบแล้วตั้งสถานะ)
        //   ไม่ส่ง = ตารางหลัก (ความหมายเดิม: ค่าตั้งต้น/ตัวชี้วัดที่ยังไม่แยกปี)
        const fy = normYear((req.body || {}).fiscal_year);
        if ((req.body || {}).fiscal_year !== undefined && !fy) return res.status(400).json({ success: false, message: 'ปีงบประมาณไม่ถูกต้อง' });
        const [[exists]] = await db.query('SELECT id FROM kpi_indicators WHERE id = ?', [req.params.id]);
        if (!exists) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        if (fy) await upsertIndicatorYear(db, Number(req.params.id), fy, { is_active }, req.user.userId);
        else await db.query('UPDATE kpi_indicators SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        res.json({ success: true, fiscal_year: fy, message: (is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว') + (fy ? ` (ปีงบ ${fy})` : '') });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error toggling indicator' });
    }
});

// === ตัวชี้วัดรายปีงบ (30 พ.ย. 2569) — path /indicator-years/* ไม่อยู่ใต้ /indicators/:id และไม่อยู่ใน PAGE_ACCESS_RULES ===
// POST /indicator-years/copy { from, to } — คัดลอกตัวชี้วัดทั้งปีงบ (ค่าของปีต้นทาง) ไปปีปลายทาง (ตัวที่มีแถวในปีปลายทางแล้ว = ไม่ทับ)
apiRouter.post('/indicator-years/copy', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        const from = normYear(req.body?.from), to = normYear(req.body?.to);
        if (!from || !to || from === to) return res.status(400).json({ success: false, message: 'กรุณาระบุปีงบต้นทางและปลายทางที่ต่างกัน (ปี พ.ศ. 4 หลัก)' });
        const added = await copyYear(db, from, to, req.user.userId);
        await db.query('UPDATE kpi_indicators SET fy_scoped = 1 WHERE fy_scoped = 0 AND id IN (SELECT indicator_id FROM kpi_indicator_fiscal_year WHERE fiscal_year = ?)', [to]);
        await db.query('INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
            [req.user.userId, 'COPY_INDICATOR_YEAR', 'kpi_indicator_fiscal_year', JSON.stringify({ from, to, added }), req.ip]).catch(() => {});
        res.json({ success: true, added, message: `คัดลอกตัวชี้วัดจากปีงบ ${from} ไปปีงบ ${to} แล้ว ${added} ตัวชี้วัด` });
    } catch (e) {
        res.status(e.status || 500).json({ success: false, message: e.message });
    }
});

// POST /indicator-years/:year/members { ids, in_year } — เพิ่ม (in_year = true) / เอาออก (false) ตัวชี้วัดจากปีงบ
//   เอาออกได้เฉพาะตัวที่ปีงบนั้นยังไม่มีผลงาน (มีผลงาน = blocked) — ROLE_SCOPE_OWN_DEPT แตะได้เฉพาะตัวชี้วัดของกลุ่มงานตัวเอง
apiRouter.post('/indicator-years/:year/members', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        const y = normYear(req.params.year);
        if (!y) return res.status(400).json({ success: false, message: 'ปีงบประมาณไม่ถูกต้อง' });
        let ids = [...new Set((Array.isArray(req.body?.ids) ? req.body.ids : []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
        if (!ids.length) return res.status(400).json({ success: false, message: 'กรุณาเลือกตัวชี้วัด' });
        if (typeof req.body?.in_year !== 'boolean') return res.status(400).json({ success: false, message: 'กรุณาระบุ in_year (true = เพิ่มเข้าปีงบ, false = เอาออก)' });
        if (ROLE_SCOPE_OWN_DEPT.includes(req.user.role) && req.user.deptId != null) {
            const [own] = await db.query('SELECT id FROM kpi_indicators WHERE id IN (?) AND dept_id IN (?)', [ids, deptIdsOf(req.user)]);
            if (own.length !== ids.length) return res.status(403).json({ success: false, message: 'แก้ได้เฉพาะตัวชี้วัดของกลุ่มงานตัวเอง' });
        }
        const conn = await db.getConnection();
        let result;
        try {
            await conn.beginTransaction();
            result = req.body.in_year
                ? { added: await ensureIndicatorInYear(conn, ids, y, req.user.userId), removed: 0, blocked: [] }
                : { added: 0, ...(await removeIndicatorsFromYear(conn, ids, y)) };
            await conn.commit();
        } catch (e) { await conn.rollback(); throw e; } finally { conn.release(); }
        await db.query('INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
            [req.user.userId, req.body.in_year ? 'ADD_INDICATOR_YEAR' : 'REMOVE_INDICATOR_YEAR', 'kpi_indicator_fiscal_year', JSON.stringify({ year: y, ids, ...result }), req.ip]).catch(() => {});
        const msg = req.body.in_year ? `เพิ่มเข้าปีงบ ${y} แล้ว ${result.added} ตัวชี้วัด`
            : `เอาออกจากปีงบ ${y} แล้ว ${result.removed} ตัวชี้วัด` + (result.blocked.length ? ` (มีผลงานแล้ว เอาออกไม่ได้ ${result.blocked.length} ตัว)` : '');
        res.json({ success: true, year: y, ...result, message: msg });
    } catch (e) {
        res.status(e.status || 500).json({ success: false, message: e.message });
    }
});

apiRouter.put('/main-indicators/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        const [upd] = await db.query('UPDATE kpi_main_indicators SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, message: is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error toggling main indicator' });
    }
});

apiRouter.put('/main-yut/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        const [upd] = await db.query('UPDATE main_yut SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, message: is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error toggling strategy' });
    }
});

apiRouter.put('/departments/:id/toggle-active', authenticateToken, requireAction('kpi-manage', 'edit'), async (req, res) => {
    try {
        // ต้องระบุ is_active ชัดเจน — เดิมไม่ส่งค่า = ปิดใช้งาน, id ที่ไม่มี = "สำเร็จ" (25 ต.ค. 2569)
        const is_active = parseActiveFlag((req.body || {}).is_active);
        if (is_active === null) return res.status(400).json({ success: false, message: ACTIVE_FLAG_REQUIRED });
        const [upd] = await db.query('UPDATE departments SET is_active = ? WHERE id = ?', [is_active, req.params.id]);
        if (!upd.affectedRows) return res.status(404).json({ success: false, message: 'ไม่พบข้อมูล' });
        res.json({ success: true, message: is_active ? 'เปิดใช้งานแล้ว' : 'ปิดใช้งานแล้ว' });
    } catch (error) {
        res.status(500).json({ success: false, message: 'Error toggling department' });
    }
});

module.exports = { suggestIndicatorCodes, saveHierarchyFields, normalizeActivityType, canAccessHospcode, getDataEntryLockState };
