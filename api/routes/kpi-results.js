// เส้นทาง: ผลงานตัวชี้วัด (kpi-results), เพิ่ม KPI จำนวนมาก, บันทึกผลงาน (update-kpi)
// ย้ายจาก server.js (ระยะ 4 ของการแยกโมดูล — 25 ต.ค. 2569) แบบคำต่อคำ: ห้ามแก้ตรรกะในการย้าย
// ลงทะเบียนเส้นทางกับ apiRouter ตอนถูก require — server.js require ไฟล์นี้ที่ตำแหน่งเดิมของเส้นทางชุดนี้ (ลำดับเส้นทางสำคัญ)

const db = require('../db');
const { pendingReviewSumSql, rowStatusSql } = require('../core/sql');
const kpiFormula = require('../kpi-formula');
const { TARGET_MONTHLY_MODES, normalizeTargetMonthly, aggregateMonthlyTarget } = require('../kpi-target');
const { ROLE_ADMIN_ALL, ROLE_SCOPE_DISTRICT, ROLE_SCOPE_HOSPCODE, ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT, foreignWriteHospcodes, getDistrictId, getPermsForUser, hospcodesOutOfWriteScope, deptIdsOf, closedHospcodes, HOSPITAL_CLOSED_CODE, hospitalClosedMessage, hospitalOpenSql } = require('../core/access');
const { getDataEntryLockState, DATA_ENTRY_LOCKED_MESSAGE } = require('../services/data-entry-lock');
const { FISCAL_ORD_SQL } = require('../services/review-status');
const { apiRouter } = require('../core/router');
const { authenticateToken, isAdmin, isSuperAdmin } = require('../core/auth');
const { baseKey, loadBaseValues, loadPrevYearData, refreshKpiSummaryForIndicatorYears, scheduleSummaryRefresh, withSummaryLock } = require('../services/summary');
const { ensureIndicatorInYear } = require('../services/indicator-fy');
const { formulaOk, needsCustomValues, varKeysOf } = require('../services/formula-vars');
const { isManualResult, isManualPct, manualKey, loadManualValues, normalizeManualPct, MANUAL_RESULT_KEY, MANUAL_PCT_KEY } = require('../services/manual-result');
const { getUserAuditInfo, logKpiSaveAudit } = require('../services/kpi-audit');
const { indicatorAllowsHostype, indicatorTypeSetting, resolveIndicatorHostypes } = require('../services/indicator-scope');
const { scanDataQuality } = require('../services/data-quality');
const { loadValueFormats, valueFormatError } = require('../services/value-format');
const { stampSelectSql, carryStamps, recordedPair, dbNow } = require('../services/result-stamps');

apiRouter.get('/kpi-results', authenticateToken, async (req, res) => {
    try {
        const user = req.user;

        let whereClause = '';
        let params = [];

        // === Role-based KPI visibility ===
        if (user.role === 'super_admin') {
            // เห็นทั้งหมด
        } else if (ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT.includes(user.role)) {
            // admin_ssj / user_ssj: เห็นทุก hospcode แต่เฉพาะกลุ่มงานตัวเอง
            if (user.deptId != null) { whereClause = 'WHERE i.dept_id IN (?)'; params.push(deptIdsOf(user)); }
        } else if (ROLE_SCOPE_DISTRICT.includes(user.role)) {
            // admin_cup / user_cup: ทุกตัวชี้วัด ทุก hospcode ในอำเภอ
            const distid = await getDistrictId(user.hospcode);
            if (distid) {
                whereClause = 'WHERE h.distid = ?';
                params.push(distid);
                // user_cup เห็นเฉพาะ dept ตัวเอง, admin_cup เห็นทุก dept
                if (user.role === 'user_cup' && user.deptId != null) {
                    whereClause += ' AND i.dept_id IN (?)'; params.push(deptIdsOf(user));
                }
            } else {
                whereClause = 'WHERE r.hospcode = ?'; params.push(user.hospcode);
            }
        } else if (['admin_hos', 'admin_sso'].includes(user.role)) {
            // admin_hos / admin_sso: ทุก dept แต่เฉพาะ hospcode ตัวเอง
            if (user.hospcode) { whereClause = 'WHERE r.hospcode = ?'; params.push(user.hospcode); }
        } else {
            // user_hos / user_sso: hospcode + dept ตัวเอง
            const conditions = [];
            if (user.hospcode) { conditions.push('r.hospcode = ?'); params.push(user.hospcode); }
            if (user.deptId != null) { conditions.push('i.dept_id IN (?)'); params.push(deptIdsOf(user)); }
            if (conditions.length > 0) whereClause = 'WHERE ' + conditions.join(' AND ');
        }

        // === กรอง year + ตัวกรองเพิ่มเติมจาก query params ===
        // รองรับ comma-separated (multi) ใช้ IN (...)
        const extraConditions = [];
        const addMultiFilter = (column, value) => {
            if (!value) return;
            const list = String(value).split(',').map(v => v.trim()).filter(Boolean);
            if (list.length === 0) return;
            if (list.length === 1) { extraConditions.push(`${column} = ?`); params.push(list[0]); }
            else { extraConditions.push(`${column} IN (${list.map(() => '?').join(',')})`); params.push(...list); }
        };
        extraConditions.push('i.is_active = 1'); // แสดงเฉพาะตัวชี้วัดที่เปิดใช้งาน
        if (req.query.year) { extraConditions.push('r.year_bh = ?'); params.push(req.query.year); }
        addMultiFilter('r.hospcode', req.query.hospcode);
        addMultiFilter('d.dept_name', req.query.dept);
        addMultiFilter('dist.distname', req.query.district);
        if (req.query.indicator) { extraConditions.push('i.kpi_indicators_name = ?'); params.push(req.query.indicator); }
        if (req.query.main) { extraConditions.push('mi.main_indicator_name = ?'); params.push(req.query.main); }
        // คำค้นจากช่องค้นหา (13 พ.ย. 2569 — ค้นได้โดยไม่ต้องเลือกตัวกรอง): ชื่อตัวชี้วัด/หมวดหมู่หลัก/กลุ่มงาน/หน่วยบริการ/อำเภอ/รหัสหน่วยบริการ
        // ขอบเขตตามสิทธิ์ (whereClause ด้านบน) ยังใช้เสมอ — คำค้นแค่จำกัดเพิ่ม | ≥ 2 ตัวอักษร, ทุกคำ (เว้นวรรค) ต้องพบ, % _ \ ในคำค้น = ตัวอักษรธรรมดา (escape)
        const qWords = String(req.query.q || '').trim().split(/\s+/).filter(Boolean).slice(0, 5);
        if (qWords.join('').length >= 2) {
            for (const w of qWords) {
                extraConditions.push('(i.kpi_indicators_name LIKE ? OR mi.main_indicator_name LIKE ? OR d.dept_name LIKE ? OR h.hosname LIKE ? OR dist.distname LIKE ? OR r.hospcode = ?)');
                const like = `%${w.replace(/[\\%_]/g, c => '\\' + c)}%`;
                params.push(like, like, like, like, like, w);
            }
        }
        // Hostype filter: filter h.hostype โดยตรง (LEFT JOIN chospital จาก main query)
        addMultiFilter('h.hostype', req.query.hostype);
        addMultiFilter('h.zone', req.query.zone); // โซนของหน่วยบริการ (chospital.zone)
        // Indicator off-type filter: กรองตัวชี้วัดตาม required_off_types (JSON array)
        // all_required = ใช้ทุกประเภท จึงแสดงเสมอ
        if (req.query.indicator_off_type) {
            const list = String(req.query.indicator_off_type).split(',').map(v => v.trim()).filter(Boolean);
            if (list.length > 0) {
                const likeConds = list.map(() => 'i.required_off_types LIKE ?').join(' OR ');
                extraConditions.push(`(i.evaluation_mode = 'all_required' OR ${likeConds})`);
                for (const code of list) params.push(`%"${code}"%`);
            }
        }
        let extraWhere = '';
        if (extraConditions.length > 0) {
            extraWhere = (whereClause ? ' AND ' : 'WHERE ') + extraConditions.join(' AND ');
        }

        // === Pre-load form schemas + appeal counts เป็น batch (ลด N+1 subquery) ===
        const [formSchemas] = await db.query('SELECT indicator_id FROM kpi_form_schemas WHERE is_active = 1');
        const formSchemaSet = new Set(formSchemas.map((f) => f.indicator_id));

        // ใช้ MIN()/MAX() wrap คอลัมน์ที่ functionally dependent เพื่อให้ GROUP BY มีแค่ 3 cols
        // (i.id, r.year_bh, r.hospcode) — เร็วกว่า GROUP BY 18 cols เดิมมาก
        const sql = `
            SELECT
                IFNULL(MIN(mi.main_indicator_name), 'ยังไม่กำหนด') AS main_indicator_name,
                MIN(i.kpi_indicators_name) AS kpi_indicators_name,
                r.year_bh,
                i.id AS indicator_id,
                MIN(d.dept_name) AS dept_name,
                MAX(r.target_value) AS target_value,
                -- เป้าหมายรายเดือน (target_monthly — 29 ต.ค. 2569) ใช้เฉพาะตัวชี้วัดที่ตั้งไว้ แถวอื่นลบทิ้งก่อนส่ง
                MAX(CASE WHEN r.month_bh = 10 THEN r.target_value END) AS t_oct,
                MAX(CASE WHEN r.month_bh = 11 THEN r.target_value END) AS t_nov,
                MAX(CASE WHEN r.month_bh = 12 THEN r.target_value END) AS t_dece,
                MAX(CASE WHEN r.month_bh = 1  THEN r.target_value END) AS t_jan,
                MAX(CASE WHEN r.month_bh = 2  THEN r.target_value END) AS t_feb,
                MAX(CASE WHEN r.month_bh = 3  THEN r.target_value END) AS t_mar,
                MAX(CASE WHEN r.month_bh = 4  THEN r.target_value END) AS t_apr,
                MAX(CASE WHEN r.month_bh = 5  THEN r.target_value END) AS t_may,
                MAX(CASE WHEN r.month_bh = 6  THEN r.target_value END) AS t_jun,
                MAX(CASE WHEN r.month_bh = 7  THEN r.target_value END) AS t_jul,
                MAX(CASE WHEN r.month_bh = 8  THEN r.target_value END) AS t_aug,
                MAX(CASE WHEN r.month_bh = 9  THEN r.target_value END) AS t_sep,
                MAX(CASE WHEN r.month_bh = 10 THEN r.actual_value END) AS oct,
                MAX(CASE WHEN r.month_bh = 11 THEN r.actual_value END) AS nov,
                MAX(CASE WHEN r.month_bh = 12 THEN r.actual_value END) AS dece,
                MAX(CASE WHEN r.month_bh = 1  THEN r.actual_value END) AS jan,
                MAX(CASE WHEN r.month_bh = 2  THEN r.actual_value END) AS feb,
                MAX(CASE WHEN r.month_bh = 3  THEN r.actual_value END) AS mar,
                MAX(CASE WHEN r.month_bh = 4  THEN r.actual_value END) AS apr,
                MAX(CASE WHEN r.month_bh = 5  THEN r.actual_value END) AS may,
                MAX(CASE WHEN r.month_bh = 6  THEN r.actual_value END) AS jun,
                MAX(CASE WHEN r.month_bh = 7  THEN r.actual_value END) AS jul,
                MAX(CASE WHEN r.month_bh = 8  THEN r.actual_value END) AS aug,
                MAX(CASE WHEN r.month_bh = 9  THEN r.actual_value END) AS sep,
                ${pendingReviewSumSql('r')} AS pending_count, -- เดือนที่รอตรวจ (มีผลงาน) — อนุมัติรายเดือน 22 พ.ย. 2569
                ${rowStatusSql('r')} AS indicator_status,
                MAX(CASE WHEN r.is_locked = 1 THEN ${FISCAL_ORD_SQL('r.month_bh')} END) AS approved_through, -- ลำดับปีงบของเดือนล่าสุดที่อนุมัติ/ล็อค (1 = ต.ค.)
                GROUP_CONCAT(DISTINCT CASE WHEN r.is_locked = 1 THEN r.month_bh END) AS locked_months,
                -- ล็อคทั้งแถว = ทุกเดือนล็อค (คู่ที่อนุมัติทั้งปีแบบเดิม) — อนุมัติบางเดือนดู locked_months (หน้าจอล็อครายช่อง) — 22 พ.ย. 2569
                MIN(CASE WHEN r.is_locked = 1 THEN 1 ELSE 0 END) AS is_locked,
                MIN(i.table_process) AS table_process,
                MIN(i.criterion) AS criterion,
                MIN(i.target_condition) AS target_condition, -- เงื่อนไขเป้าหมาย ≥ > ≤ < = (ร้อยละ/ผ่านเกณฑ์ในหน้าบันทึกผลงาน) — เดิมไม่ได้ส่งมา 22 ต.ค. 2569
                MIN(i.data_source) AS data_source,
                MIN(i.khd_report_id) AS khd_report_id,
                MIN(i.item_no) AS item_no,
                MIN(i.sub_rollup_mode) AS sub_rollup_mode,
                MAX(i.r9) AS r9, MAX(i.moph) AS moph, MAX(i.ssj) AS ssj, MAX(i.rmw) AS rmw, MAX(i.other) AS other, MAX(i.ceo_policy) AS ceo_policy, MAX(i.inspection_kpi) AS inspection_kpi,
                MIN(i.evaluation_mode) AS evaluation_mode,
                MIN(i.required_off_types) AS required_off_types,
                MAX(i.is_cumulative) AS is_cumulative,
                MIN(i.result_formula) AS result_formula,
                MIN(i.custom_vars) AS custom_vars, -- ค่าเพิ่มเติมที่ตั้งชื่อเอง [{key,label}] (25 ต.ค. 2569)
                MIN(i.pct_formula) AS pct_formula, -- สูตรร้อยละ (ว่าง = ตามเงื่อนไขเป้าหมาย)
                MIN(i.result_manual) AS result_manual, MIN(i.pct_manual) AS pct_manual, -- ผลงานล่าสุด/ร้อยละ แบบกรอกเอง (29 ต.ค. 2569)
                MIN(i.quarter_mode) AS quarter_mode,
                MIN(i.unit) AS unit, MIN(i.value_format) AS value_format, -- หน่วยนับผลงาน (13 พ.ย. 2569 — แสดงประกอบ) -- วัดผลรายไตรมาส: 'quarter' | 'month_sum' | 'month_last' | 'month_avg' | NULL = รายเดือน (10 พ.ย. 2569)
                MIN(i.target_monthly) AS target_monthly, -- เป้าหมายรายเดือน: 'latest' | 'cumulative' | NULL (เป้าหมายเดียวทั้งปี)
                r.hospcode,
                MIN(h.hosname) AS hosname,
                MIN(h.hostype) AS hostype,
                MIN(h.status) AS hos_status, -- 2 = หน่วยบริการยกเลิก/ปิดบริการ (บันทึกผลงานใหม่ไม่ได้ — 18 ธ.ค. 2569)
                MIN(ht.hostypename) AS hostypename,
                MIN(dist.distname) AS distname
            FROM kpi_results r
            JOIN kpi_indicators_fy i ON r.indicator_id = i.id AND i.fiscal_year = r.year_bh
            LEFT JOIN kpi_main_indicators mi ON i.main_indicator_id = mi.id
            LEFT JOIN departments d ON d.id = i.dept_id
            LEFT JOIN chospital h ON r.hospcode = h.hoscode
            LEFT JOIN chostype ht ON h.hostype = ht.hostypecode
            LEFT JOIN co_district dist ON dist.distid = h.distid
            ${whereClause}${extraWhere}
            GROUP BY i.id, r.year_bh, r.hospcode
            ORDER BY r.year_bh DESC, MIN(mi.main_indicator_name), MIN(i.kpi_indicators_name), r.hospcode
            LIMIT 500
        `;
        const [rows] = await db.query(sql, params);

        // === ข้อมูลปีงบที่แล้ว เฉพาะแถวที่สูตรอ้าง prev_* (โหลดเป็นชุดต่อปีงบ ไม่ใช่ทีละแถว) ===
        const prevRowsByYear = new Map();
        for (const row of rows) {
            const f = kpiFormula.activeFormula(row);
            if (!f || !formulaOk(row, f) || !kpiFormula.usesPrevYear(f)) continue;
            if (!prevRowsByYear.has(row.year_bh)) prevRowsByYear.set(row.year_bh, []);
            prevRowsByYear.get(row.year_bh).push(row);
        }
        const prevByYear = new Map();
        for (const [yb, list] of prevRowsByYear) {
            prevByYear.set(yb, await loadPrevYearData(db, list.map(r => r.indicator_id), yb, list.map(r => r.hospcode)));
        }
        // === ค่าฐาน/ค่าเพิ่มเติม เฉพาะตัวชี้วัดที่ใช้ — แนบ row.cv_<key> (+ base_value) ให้หน้าบันทึกผลงานแสดง/แก้ไข/คำนวณร้อยละ ===
        const baseRows = rows.filter(needsCustomValues);
        const baseMap = baseRows.length ? await loadBaseValues(db, baseRows.map(r => r.indicator_id), baseRows.map(r => r.year_bh)) : new Map();
        // === ผลงานล่าสุด/ร้อยละ ที่กรอกเอง — แนบ row.manual_result / row.manual_pct (29 ต.ค. 2569) ===
        const manualRows = rows.filter(r => isManualResult(r) || isManualPct(r));
        const manualMap = manualRows.length ? await loadManualValues(db, manualRows.map(r => r.indicator_id), manualRows.map(r => r.year_bh)) : new Map();

        // === คำนวณ last_actual + appeal + has_form ฝั่ง JS (เร็วกว่า subquery) ===
        const monthOrder = [10,11,12,1,2,3,4,5,6,7,8,9];
        const monthKeys = ['oct','nov','dece','jan','feb','mar','apr','may','jun','jul','aug','sep'];
        for (const row of rows) {
            // เป้าหมายรายเดือน: เป้าหมายรวม = เป้าเดือนของผลงานล่าสุด / ผลรวมเป้าถึงเดือนนั้น (ก่อนคำนวณสูตร — สูตรอ้าง target)
            if (normalizeTargetMonthly(row.target_monthly)) {
                row.target_value = aggregateMonthlyTarget(row.target_monthly, monthKeys.map(k => row[k]), monthKeys.map(k => row['t_' + k]));
            } else {
                for (const k of monthKeys) delete row['t_' + k];
            }
            const isCumulative = Number(row.is_cumulative) === 1;
            const formula = kpiFormula.activeFormula(row);
            let lastVal = null;
            // ค่าเพิ่มเติมของคู่นี้ (base + ที่ประกาศไว้ + ที่สูตรอ้าง) — แนบทุกแถวของตัวชี้วัดที่ใช้ เพื่อให้กรอกได้แม้ยังไม่มีค่า
            let cvals;
            if (needsCustomValues(row)) {
                cvals = baseMap.get(baseKey(row.indicator_id, row.year_bh, row.hospcode)) || {};
                const keys = new Set(['base', ...varKeysOf(row), ...(formula ? kpiFormula.formulaVarNames(formula) : [])]);
                for (const k of keys) row['cv_' + k] = cvals[k] ?? null;
                row.base_value = cvals.base ?? null;
            }
            if (formula && formulaOk(row, formula)) {
                // ตัวชี้วัดที่ตั้งสูตรคำนวณผลงาน — ใช้สูตรแทน is_cumulative / ค่าเดือนล่าสุด
                // สูตรอ้างปีที่แล้ว → แนบ prev_year ให้ frontend คำนวณซ้ำได้ตรงกันตอนแก้ไขค่า (โหมดแก้ไข)
                const pm = prevByYear.get(row.year_bh);
                const prev = pm ? (pm.get(`${row.indicator_id}|${String(row.hospcode).trim()}`) || { year_bh: String(parseInt(row.year_bh, 10) - 1), months: null, target: null, result: null }) : undefined;
                if (prev) row.prev_year = prev;
                lastVal = kpiFormula.evaluateFormula(formula, row, row.target_value, prev, cvals);
            } else if (isCumulative) {
                // ตัวชี้วัดสะสม: รวมค่าตัวเลขทุกเดือนที่มีข้อมูล (ไม่ sum ถ้าไม่มีเดือนไหนมีค่าเลย → คง null)
                const numericVals = monthKeys.map(k => row[k]).filter(v => v != null && String(v).trim() !== '' && !isNaN(parseFloat(v)));
                lastVal = numericVals.length > 0 ? String(numericVals.reduce((s, v) => s + parseFloat(v), 0)) : null;
            } else {
                // last_actual: หาเดือนล่าสุดที่มีค่า
                for (let m = monthKeys.length - 1; m >= 0; m--) {
                    const v = row[monthKeys[m]];
                    if (v != null && String(v).trim() !== '' && String(v).trim() !== '0') { lastVal = v; break; }
                }
            }
            // ผลงานล่าสุดแบบกรอกเอง: ใช้ค่าที่กรอกเท่านั้น (ยังไม่กรอก = ว่าง ไม่ใช้ค่าที่คำนวณ — ผู้ใช้เลือก)
            if (isManualResult(row) || isManualPct(row)) {
                const mv = manualMap.get(manualKey(row.indicator_id, row.year_bh, row.hospcode)) || {};
                if (isManualResult(row)) { row.manual_result = mv.result ?? null; lastVal = mv.result ?? null; }
                if (isManualPct(row)) row.manual_pct = mv.pct ?? null;
            }
            row.last_actual = lastVal;
            row.has_form_schema = formSchemaSet.has(row.indicator_id) ? 1 : 0;
            row.appeal_approved = 0; // จะ load แยกถ้าจำเป็น
        }

        res.json({ success: true, data: rows });
    } catch (error) {
        console.error(error);
        res.status(500).json({ success: false, message: 'ไม่สามารถดึงข้อมูล KPI ได้' });
    }
});

// GET /bulk-add-kpi/preview — ตรวจสอบก่อนเพิ่ม KPI ทั้งหมด
apiRouter.get('/bulk-add-kpi/preview', authenticateToken, isAdmin, async (req, res) => {
    const year_bh = req.query.year;
    const dept_id = req.query.dept_id;
    if (!year_bh) return res.status(400).json({ success: false, message: 'กรุณาเลือกปีงบประมาณ' });
    try {
        // ตัวชี้วัดของปีงบนั้น (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ: สถานะ/เป้าหมายตั้งต้นของปีนั้น, ไม่อยู่ในปีงบ = ไม่เพิ่ม)
        let indWhere = 'WHERE fiscal_year = ? AND is_active = 1';
        const indParams = [String(year_bh)];
        const filterDeptId = req.user.role === 'admin_ssj' ? req.user.deptId : (dept_id || null);
        if (filterDeptId) { indWhere += ' AND dept_id = ?'; indParams.push(filterDeptId); }
        const [indicators] = await db.query(`SELECT id, evaluation_mode, required_off_types FROM kpi_indicators_fy ${indWhere}`, indParams);
        const [hospitals] = await db.query(`SELECT hoscode, hostype FROM chospital WHERE hostype IN ('05','06','07','18') AND ${hospitalOpenSql()}`);
        const [existing] = await db.query('SELECT indicator_id, hospcode FROM kpi_results WHERE year_bh = ? GROUP BY indicator_id, hospcode', [year_bh]);
        const existSet = new Set(existing.map(r => `${r.indicator_id}_${r.hospcode}`));

        // นับ totalPossible/toAdd จริงต่อตัวชี้วัด (กรองตาม hostype ที่ใช้ได้ของแต่ละตัว) ให้ตรงกับที่จะ insert จริง
        // ตัวชี้วัดที่ยังไม่ตั้งประเภทหน่วยบริการ = ข้าม (22 พ.ย. 2569 — กฎเดียวกับหน้าเพิ่มตัวชี้วัดให้หน่วยบริการ; เดิม = 4 ประเภทหลัก)
        let totalPossible = 0, toAdd = 0, unsetCount = 0;
        for (const ind of indicators) {
            if (indicatorTypeSetting(ind) === 'unset') { unsetCount++; continue; }
            const allowedTypes = resolveIndicatorHostypes(ind);
            for (const hos of hospitals) {
                if (!allowedTypes.has(String(hos.hostype))) continue;
                totalPossible++;
                if (!existSet.has(`${ind.id}_${hos.hoscode}`)) toAdd++;
            }
        }
        res.json({
            success: true,
            indicatorCount: indicators.length,
            hospitalCount: hospitals.length,
            existingCount: existing.length,
            totalPossible,
            toAdd,
            skipped_unset: unsetCount,
            year_bh
        });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// POST /bulk-add-kpi — super_admin/admin_ssj เพิ่ม KPI ทุกหน่วยบริการทีเดียว
apiRouter.post('/bulk-add-kpi', authenticateToken, isAdmin, async (req, res) => {
    const { year_bh, dept_id } = req.body;
    if (!year_bh) return res.status(400).json({ success: false, message: 'กรุณาเลือกปีงบประมาณ' });
    try {
        // admin_ssj → กรองเฉพาะ dept ตัวเอง, super_admin → ทั้งหมดหรือตาม dept_id
        // ตัวชี้วัดของปีงบนั้น (30 พ.ย. 2569 — ตัวชี้วัดรายปีงบ: สถานะ/เป้าหมายตั้งต้นของปีนั้น, ไม่อยู่ในปีงบ = ไม่เพิ่ม)
        let indWhere = 'WHERE fiscal_year = ? AND is_active = 1';
        const indParams = [String(year_bh)];
        const filterDeptId = req.user.role === 'admin_ssj' ? req.user.deptId : (dept_id || null);
        if (filterDeptId) { indWhere += ' AND dept_id = ?'; indParams.push(filterDeptId); }
        const [indicators] = await db.query(`SELECT id, target_percentage, evaluation_mode, required_off_types FROM kpi_indicators_fy ${indWhere}`, indParams);
        // ดึงเฉพาะ รพ., สสอ., รพ.สต. (hostype 05,06,07,18) — กรองแคบลงต่อตัวชี้วัดด้วย resolveIndicatorHostypes() ด้านล่าง
        const [hospitals] = await db.query(`SELECT hoscode, hostype FROM chospital WHERE hostype IN ('05','06','07','18') AND ${hospitalOpenSql()}`);
        if (indicators.length === 0) return res.json({ success: true, message: 'ไม่มีตัวชี้วัดที่ active', inserted: 0, skipped: 0 });
        if (hospitals.length === 0) return res.json({ success: true, message: 'ไม่มีหน่วยบริการในระบบ', inserted: 0, skipped: 0 });

        // ดึง kpi_results ที่มีอยู่แล้วสำหรับปีนี้ → สร้าง Set เพื่อเช็คซ้ำเร็ว
        const [existing] = await db.query('SELECT indicator_id, hospcode FROM kpi_results WHERE year_bh = ? GROUP BY indicator_id, hospcode', [year_bh]);
        const existSet = new Set(existing.map(r => `${r.indicator_id}_${r.hospcode}`));

        let inserted = 0, skipped = 0, skippedUnset = 0;
        const connection = await db.getConnection();
        try {
            await connection.beginTransaction();
            for (const ind of indicators) {
                // ยังไม่ตั้งประเภทหน่วยบริการ = ข้าม (กฎเดียวกับหน้าเพิ่มตัวชี้วัดให้หน่วยบริการ — ตั้งค่าที่หน้าจัดการตัวชี้วัดก่อน)
                if (indicatorTypeSetting(ind) === 'unset') { skippedUnset++; continue; }
                const allowedTypes = resolveIndicatorHostypes(ind);
                const hospsForThisIndicator = hospitals.filter(h => allowedTypes.has(String(h.hostype)));
                for (const hos of hospsForThisIndicator) {
                    const key = `${ind.id}_${hos.hoscode}`;
                    if (existSet.has(key)) { skipped++; continue; }
                    // สร้าง 12 records (เดือน 10-9)
                    const months = [10,11,12,1,2,3,4,5,6,7,8,9];
                    const targetVal = ind.target_percentage != null ? String(ind.target_percentage) : null;
                    for (const month of months) {
                        await connection.query(
                            'INSERT INTO kpi_results (indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, status, user_id) VALUES (?,?,?,?,?,NULL,?,?)',
                            [ind.id, year_bh, hos.hoscode, month, targetVal, 'Pending', req.user.userId]
                        );
                    }
                    inserted++;
                }
            }
            await connection.query(
                'INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?,?,?,?,?)',
                [req.user.userId, 'BULK_ADD_KPI', 'kpi_results', JSON.stringify({ year_bh, indicators: indicators.length, hospitals: hospitals.length, inserted, skipped, skipped_unset: skippedUnset }), req.ip]
            );
            await connection.commit();
        } catch (e) { await connection.rollback(); throw e; }
        finally { connection.release(); }

        res.json({
            success: true,
            message: `เพิ่ม KPI สำเร็จ`,
            inserted, skipped, skipped_unset: skippedUnset,
            totalRecords: inserted * 12,
            indicatorCount: indicators.length,
            hospitalCount: hospitals.length,
            year_bh
        });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// POST /kpi-results/bulk-delete — ลบ kpi_results + kpi_sub_results ตาม triplet
// body: { items: [{ indicator_id, year_bh, hospcode }, ...] }
apiRouter.post('/kpi-results/bulk-delete', authenticateToken, isSuperAdmin, async (req, res) => withSummaryLock(async () => { // ไม่รันพร้อมงานอัปเดต kpi_summary อื่น
    const { items } = req.body;
    if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, message: 'ไม่มีรายการที่จะลบ' });
    }
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        let deletedKpi = 0, deletedSub = 0;
        for (const it of items) {
            const { indicator_id, year_bh, hospcode } = it;
            if (!indicator_id || !year_bh || !hospcode) continue;
            // ลบ kpi_sub_results ที่ sub_indicator อยู่ใน kpi_indicators นี้
            const [subRes] = await connection.query(
                `DELETE sr FROM kpi_sub_results sr
                 JOIN kpi_sub_indicators si ON sr.sub_indicator_id = si.id
                 WHERE si.indicator_id = ? AND sr.year_bh = ? AND sr.hospcode = ?`,
                [indicator_id, year_bh, hospcode]
            );
            deletedSub += subRes.affectedRows || 0;
            const [actRes] = await connection.query(
                `DELETE ar FROM kpi_activity_results ar
                 JOIN kpi_sub_activities a ON ar.activity_id = a.id
                 JOIN kpi_sub_indicators si ON a.sub_indicator_id = si.id
                 WHERE si.indicator_id = ? AND ar.year_bh = ? AND ar.hospcode = ?`,
                [indicator_id, year_bh, hospcode]
            );
            deletedSub += actRes.affectedRows || 0;
            // ลบ kpi_results
            const [kpiRes] = await connection.query(
                'DELETE FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?',
                [indicator_id, year_bh, hospcode]
            );
            deletedKpi += kpiRes.affectedRows || 0;
            // ลบ kpi_summary ด้วย (ถ้ามี)
            try {
                await connection.query(
                    'DELETE FROM kpi_summary WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?',
                    [indicator_id, year_bh, hospcode]
                );
            } catch (_) {}
        }
        await connection.commit();
        // log
        await db.query(
            'INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
            [req.user.userId, 'BULK_DELETE_KPI', 'kpi_results,kpi_sub_results', JSON.stringify({ count: items.length, deletedKpi, deletedSub }), req.ip]
        ).catch(() => {});
        res.json({ success: true, message: `ลบสำเร็จ — kpi_results ${deletedKpi}, kpi_sub_results ${deletedSub}`, deletedKpi, deletedSub });
    } catch (e) {
        await connection.rollback();
        res.status(500).json({ success: false, message: e.message });
    } finally { connection.release(); }
}));

// ========== จัดการข้อมูลผลงานตัวชี้วัด (super_admin) — View + Bulk Delete รายระเบียน ==========
// คนละ endpoint กับ /kpi-results/bulk-delete เดิม (ซึ่งลบทั้งปีของ indicator+hospcode เดียว) — หน้านี้
// ต้องการลบละเอียดถึงระดับ "รายการเดียว" (1 แถว = 1 เดือนจริง) จึงลบด้วย kpi_results.id ตรงๆ

// month_bh encoding ที่ระบบใช้จริงทั้งระบบ: 10,11,12,1,2,...,9 (เลขเดือนปฏิทินจริง, ปีงบเริ่ม ต.ค.=10)
// แปลงเป็นลำดับปีงบ (ต.ค.=1 ... ก.ย.=12) เพื่อใช้เทียบช่วงเดือนที่ผู้ใช้เลือกแบบข้ามปีปฏิทินได้ถูกต้อง
function fiscalMonthOrdinal(monthBh) {
    const m = Number(monthBh);
    return m >= 10 ? m - 9 : m + 3;
}

// คืนรายการ month_bh ทั้งหมดที่อยู่ในช่วงปีงบ [monthFrom, monthTo] (รับค่าเป็น month_bh ปฏิทินทั้งคู่)
function monthBhRangeList(monthFrom, monthTo) {
    const allMonths = [10, 11, 12, 1, 2, 3, 4, 5, 6, 7, 8, 9];
    const fromOrd = fiscalMonthOrdinal(monthFrom);
    const toOrd = fiscalMonthOrdinal(monthTo);
    return allMonths.filter(m => {
        const ord = fiscalMonthOrdinal(m);
        return ord >= fromOrd && ord <= toOrd;
    });
}

// GET /kpi-results/manage — list + filter (date_from/date_to บน created_at, year_bh+month_from/month_to บนปีงบ)
// หมายเหตุ perf (สำคัญ): kpi_results มีจริง ~494,066 แถว — คิวรีนี้ "ห้าม JOIN chospital ตรงๆ" เพราะ
// kpi_results.hospcode (varchar utf8mb4_unicode_ci) กับ chospital.hoscode (char utf8mb3_general_ci) ชนิด/
// charset/collation ไม่ตรงกันทั้ง 3 อย่าง (บั๊ก schema เดิมที่มีอยู่ก่อนงานนี้ ไม่ได้เกิดจากโค้ดใหม่) ทำให้ MySQL
// ใช้ index ของ chospital ไม่ได้เลย (แม้ hoscode เป็น PRIMARY KEY) กลายเป็น full scan วัดจริงช้ากว่า 30s —
// แก้โดย query ชื่อหน่วยบริการแยกเฉพาะ hoscode ที่อยู่ในหน้านั้นๆ (≤ limit ต่อหน้า) มา merge ใน JS แทน
// เงื่อนไขค้นหาร่วมของ GET /kpi-results/manage และ /kpi-results/manage/ids (ชุดเดียวกัน — "เลือกทั้งหมดที่ค้นหาได้" ต้องได้แถวเดียวกับที่แสดง)
// บังคับต้องมีอย่างน้อย 1 filter เสมอ — กัน query ทั้งตาราง 494K แถวโดยไม่มีเงื่อนไข (ORDER BY + LIMIT
// ไม่มี WHERE ทำให้ MySQL optimizer เลือก full scan เองไม่ว่าจะเพิ่ม index อะไรก็ตาม — เป็นข้อจำกัดโดย
// ธรรมชาติของ query แบบนี้ ไม่ใช่แค่เรื่อง index)
function manageWhere(q) {
    const { date_from, date_to, year_bh, month_from, month_to, indicator_id, hospcode, dept_id } = q;
    if (!date_from && !date_to && !year_bh) return { error: 'กรุณาเลือกช่วงวันที่หรือปีงบก่อนค้นหา' };
    // แยก WHERE 2 ชุด — ชุดที่ join กับ kpi_indicators (ต้องใช้เมื่อกรอง dept_id) กับชุดที่ไม่ต้อง join
    // (กรอง r.* ล้วนๆ) กัน COUNT(*) ช้าโดยไม่จำเป็นเมื่อไม่ได้กรอง dept_id
    const where = [];
    const params = [];
    if (date_from) { where.push('r.created_at >= ?'); params.push(date_from + ' 00:00:00'); }
    if (date_to) { where.push('r.created_at <= ?'); params.push(date_to + ' 23:59:59'); }
    if (year_bh) { where.push('r.year_bh = ?'); params.push(String(year_bh)); }
    if (month_from && month_to) {
        const months = monthBhRangeList(month_from, month_to);
        where.push(`r.month_bh IN (${months.map(() => '?').join(',')})`);
        params.push(...months);
    }
    if (indicator_id) { where.push('r.indicator_id = ?'); params.push(Number(indicator_id)); }
    if (hospcode) { where.push('r.hospcode = ?'); params.push(String(hospcode)); }
    const needsIndicatorJoin = !!dept_id;
    if (dept_id) { where.push('i.dept_id = ?'); params.push(Number(dept_id)); }
    return { whereSql: where.length ? 'WHERE ' + where.join(' AND ') : '', params, needsIndicatorJoin };
}
// จำนวนสูงสุดที่ "เลือกทั้งหมดที่ค้นหาได้" คืนให้ในครั้งเดียว (มากกว่านี้ = ให้กรองให้แคบลง)
const MANAGE_SELECT_ALL_MAX = 20000;
const MANAGE_DELETE_BATCH_MAX = 2000;

// GET /kpi-results/manage/ids — รหัสทุกแถวที่ตรงเงื่อนไขค้นหา (ทุกหน้า) สำหรับ checkbox "เลือกทั้งหมดที่ค้นหาได้" (12 พ.ย. 2569)
// อ่านอย่างเดียว — ลบจริงยังผ่าน POST /kpi-results/manage/bulk-delete (หน้าจอส่งเป็นชุด)
apiRouter.get('/kpi-results/manage/ids', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const w = manageWhere(req.query);
        if (w.error) return res.status(400).json({ success: false, message: w.error });
        const [rows] = await db.query(`
            SELECT r.id FROM kpi_results r
            ${w.needsIndicatorJoin ? 'JOIN kpi_indicators i ON r.indicator_id = i.id' : ''}
            ${w.whereSql}
            ORDER BY r.created_at DESC
            LIMIT ?
        `, [...w.params, MANAGE_SELECT_ALL_MAX + 1]);
        const truncated = rows.length > MANAGE_SELECT_ALL_MAX;
        res.json({ success: true, ids: rows.slice(0, MANAGE_SELECT_ALL_MAX).map(r => r.id), truncated, max: MANAGE_SELECT_ALL_MAX });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

apiRouter.get('/kpi-results/manage', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 50));
        const offset = (page - 1) * limit;
        const w = manageWhere(req.query);
        if (w.error) return res.status(400).json({ success: false, message: w.error });
        const { whereSql, params, needsIndicatorJoin } = w;

        const [countRows] = await db.query(`
            SELECT COUNT(*) AS total
            FROM kpi_results r
            ${needsIndicatorJoin ? 'JOIN kpi_indicators i ON r.indicator_id = i.id' : ''}
            ${whereSql}
        `, params);

        const [rows] = await db.query(`
            SELECT r.id, r.indicator_id, r.year_bh, r.month_bh, r.hospcode, r.target_value, r.actual_value,
                   r.status, r.is_locked, r.created_at,
                   i.kpi_indicators_name, i.result_formula, i.dept_id, d.dept_name
            FROM kpi_results r
            JOIN kpi_indicators i ON r.indicator_id = i.id
            LEFT JOIN departments d ON d.id = i.dept_id
            ${whereSql}
            ORDER BY r.created_at DESC
            LIMIT ? OFFSET ?
        `, [...params, limit, offset]);

        // เติมชื่อหน่วยบริการแยกต่างหาก (ดู comment ด้านบน) — เฉพาะ hoscode ที่ปรากฏในหน้านี้เท่านั้น
        const hoscodes = [...new Set(rows.map(r => r.hospcode).filter(Boolean))];
        let hosMap = new Map();
        if (hoscodes.length > 0) {
            const [hosRows] = await db.query(
                `SELECT hoscode, hosname FROM chospital WHERE hoscode IN (${hoscodes.map(() => '?').join(',')})`,
                hoscodes
            );
            hosMap = new Map(hosRows.map(h => [String(h.hoscode).trim(), h.hosname]));
        }
        const data = rows.map(r => ({ ...r, hosname: hosMap.get(String(r.hospcode).trim()) || null }));

        res.json({ success: true, data, total: countRows[0].total, page, limit });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});

// GET /kpi-results/manage/data-quality?year_bh= — ตรวจคุณภาพข้อมูลผลงานทั้งปีงบแบบกฎ (ผู้ช่วย AI ระยะที่ 5 — 8 พ.ย. 2569)
// อ่านอย่างเดียว ไม่แก้ข้อมูล — กฎอยู่ใน services/data-quality.js (คำเตือนรายเดือนใช้ kpi-anomaly.js สำเนาเดียวกับหน้าบันทึกผลงาน)
apiRouter.get('/kpi-results/manage/data-quality', authenticateToken, isSuperAdmin, async (req, res) => {
    try {
        const { _indicators, ...scan } = await scanDataQuality(req.query.year_bh);
        res.json({ success: true, ...scan });
    } catch (e) {
        res.status(e.status || 500).json({ success: false, message: e.message });
    }
});

// POST /kpi-results/manage/bulk-delete — ลบตาม kpi_results.id ตรงๆ (ละเอียดระดับ 1 เดือน/1 แถว)
// hardcode isSuperAdmin ตรงๆ เสมอ (ไม่เข้า PAGE_ACCESS_RULES) ตามกฎ DELETE ทุกตัวของระบบ
apiRouter.post('/kpi-results/manage/bulk-delete', authenticateToken, isSuperAdmin, async (req, res) => withSummaryLock(async () => { // ไม่รันพร้อมงานอัปเดต kpi_summary อื่น
    const { ids } = req.body;
    if (!Array.isArray(ids) || ids.length === 0) {
        return res.status(400).json({ success: false, message: 'ไม่มีรายการที่จะลบ' });
    }
    // หน้าจอส่งเป็นชุด (เลือกทั้งหมดที่ค้นหาได้ — 12 พ.ย. 2569) — กันคำขอเดียวที่ใหญ่เกิน (placeholder/transaction ยาว)
    if (ids.length > MANAGE_DELETE_BATCH_MAX) {
        return res.status(400).json({ success: false, message: `ลบได้ครั้งละไม่เกิน ${MANAGE_DELETE_BATCH_MAX} รายการ` });
    }
    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();
        const idPlaceholders = ids.map(() => '?').join(',');
        // ดึงข้อมูลแถวที่จะลบไว้ก่อน — ต้องใช้ (indicator_id, year_bh, hospcode, month_bh) ไปลบ kpi_sub_results
        // ที่ตรงกันเป๊ะ และ (indicator_id, year_bh) ไปสั่ง refresh kpi_summary หลังลบเสร็จ
        const [targetRows] = await connection.query(
            `SELECT id, indicator_id, year_bh, hospcode, month_bh FROM kpi_results WHERE id IN (${idPlaceholders})`,
            ids
        );
        if (targetRows.length === 0) {
            await connection.rollback();
            return res.status(404).json({ success: false, message: 'ไม่พบรายการที่ระบุ' });
        }

        let deletedSub = 0;
        const seenCell = new Set();
        for (const t of targetRows) {
            const cellKey = `${t.indicator_id}|${t.year_bh}|${t.hospcode}|${t.month_bh}`;
            if (seenCell.has(cellKey)) continue;   // แถวซ้ำช่องเดียวกัน — ลบข้อย่อย/กิจกรรมครั้งเดียวพอ
            seenCell.add(cellKey);
            const [subRes] = await connection.query(
                `DELETE sr FROM kpi_sub_results sr
                 JOIN kpi_sub_indicators si ON sr.sub_indicator_id = si.id
                 WHERE si.indicator_id = ? AND sr.year_bh = ? AND sr.hospcode = ? AND sr.month_bh = ?`,
                [t.indicator_id, t.year_bh, t.hospcode, t.month_bh]
            );
            deletedSub += subRes.affectedRows || 0;
            const [actRes] = await connection.query(
                `DELETE ar FROM kpi_activity_results ar
                 JOIN kpi_sub_activities a ON ar.activity_id = a.id
                 JOIN kpi_sub_indicators si ON a.sub_indicator_id = si.id
                 WHERE si.indicator_id = ? AND ar.year_bh = ? AND ar.hospcode = ? AND ar.month_bh = ?`,
                [t.indicator_id, t.year_bh, t.hospcode, t.month_bh]
            );
            deletedSub += actRes.affectedRows || 0;
        }

        const [kpiRes] = await connection.query(
            `DELETE FROM kpi_results WHERE id IN (${idPlaceholders})`,
            ids
        );

        // recompute kpi_summary เฉพาะ (indicator_id, year_bh) ที่ได้รับผลกระทบ (unique pairs)
        const pairSet = new Map();
        for (const t of targetRows) pairSet.set(`${t.indicator_id}_${t.year_bh}`, { indicator_id: t.indicator_id, year_bh: t.year_bh });
        await refreshKpiSummaryForIndicatorYears(connection, [...pairSet.values()]);

        await connection.commit();
        await db.query(
            'INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
            [req.user.userId, 'BULK_DELETE_KPI_MANAGE', 'kpi_results,kpi_sub_results', JSON.stringify({ count: ids.length, deletedKpi: kpiRes.affectedRows || 0, deletedSub }), req.ip]
        ).catch(() => {});
        res.json({ success: true, message: `ลบสำเร็จ — kpi_results ${kpiRes.affectedRows || 0}, kpi_sub_results ${deletedSub}`, deletedKpi: kpiRes.affectedRows || 0, deletedSub });
    } catch (e) {
        await connection.rollback();
        res.status(500).json({ success: false, message: e.message });
    } finally {
        connection.release();
    }
}));

const MONTH_TH = { 10: 'ต.ค.', 11: 'พ.ย.', 12: 'ธ.ค.', 1: 'ม.ค.', 2: 'ก.พ.', 3: 'มี.ค.', 4: 'เม.ย.', 5: 'พ.ค.', 6: 'มิ.ย.', 7: 'ก.ค.', 8: 'ส.ค.', 9: 'ก.ย.' };

/**
 * แถวผลงานเดิมของคู่ (ตัวชี้วัด_ปีงบ_หน่วยบริการ) ทั้งหมดในคำขอ → Map(key → แถว[]) (22 พ.ย. 2569)
 * IN แยกคอลัมน์ (ใช้ดัชนี indicator_id, year_bh, hospcode ได้ — row constructor IN ใช้ดัชนีไม่ได้ในบางรุ่น) แล้วกรองคู่ใน JS — ชุดละ 300 คู่
 */
async function loadExistingResultRows(conn, keys) {
    const out = new Map();
    const want = new Set(keys);
    for (let i = 0; i < keys.length; i += 300) {
        const chunk = keys.slice(i, i + 300).map(k => { const [ind, y, ...h] = k.split('_'); return { ind: Number(ind), y, h: h.join('_') }; });
        const [rows] = await conn.query(
            'SELECT indicator_id, year_bh, hospcode, month_bh, actual_value, target_value, status, is_locked, ' + stampSelectSql() + ' FROM kpi_results WHERE indicator_id IN (?) AND year_bh IN (?) AND hospcode IN (?)',
            [[...new Set(chunk.map(c => c.ind))], [...new Set(chunk.map(c => c.y))], [...new Set(chunk.map(c => c.h))]]
        );
        for (const r of rows) {
            const k = `${r.indicator_id}_${r.year_bh}_${r.hospcode}`;
            if (!want.has(k)) continue;
            if (!out.has(k)) out.set(k, []);
            out.get(k).push(r);
        }
    }
    return out;
}

/**
 * ค่าระดับปีของคู่ (ค่าฐาน/ค่าเพิ่มเติมของสูตร, ผลงาน/ร้อยละที่กรอกเอง) — คู่ที่มีเดือนอนุมัติ/ล็อคแล้ว เปลี่ยนไม่ได้ (super_admin ข้ามได้)
 * ค่าที่ส่งมาเท่าเดิม = ผ่าน (หน้าจอส่งค่าเดิมกลับมาได้) — อนุมัติรายเดือน 22 พ.ย. 2569 (เดิมคู่ที่ล็อคบันทึกไม่ได้ทั้งคำขอ)
 */
async function assertPairValuesUnlocked(conn, user, existingRows, row, hospcode, entries) {
    if (user.role === 'super_admin' || !entries.length) return;
    if (!(existingRows || []).some(r => Number(r.is_locked) === 1)) return;
    const [stored] = await conn.query('SELECT var_key, base_value FROM kpi_base_values WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?',
        [row.indicator_id, row.year_bh, hospcode]);
    const cur = new Map(stored.map(s => [s.var_key, String(s.base_value ?? '').trim()]));
    for (const [key, raw] of entries) {
        if (String(raw ?? '').trim() !== (cur.get(key) || '')) {
            throw Object.assign(new Error(`ตัวชี้วัด ID ${row.indicator_id} มีเดือนที่อนุมัติแล้ว — ค่าที่ใช้คำนวณผลงานทั้งปี (ค่าฐาน/ค่าเพิ่มเติม/ผลงานที่กรอกเอง) แก้ไขไม่ได้`), { status: 403, code: 'PAIR_LOCKED' });
        }
    }
}

// authenticateToken: เดิม route นี้ verify JWT เองอย่างเดียว ข้ามการตรวจ single session — ผู้ใช้ที่ถูกบังคับ logout
// หรือ login ซ้อนจากเครื่องอื่นแล้ว ยังบันทึกผลงานด้วย token เก่าได้จนหมดอายุ (8 ชม.) — ต้องผ่าน middleware กลางเสมอ
apiRouter.post('/update-kpi', authenticateToken, async (req, res) => {
    let updates = req.body;
    if (req.body && req.body.updates && Array.isArray(req.body.updates)) {
        updates = req.body.updates;
    }
    const targetHospcode = req.body.targetHospcode;
    // mode: 'setup_overwrite' = KPI-Setup เพิ่มทั้งหมด (เขียนทับ, บันทึก 0 ได้)
    //        'setup_insert_new' = KPI-Setup เพิ่มเฉพาะที่ยังไม่มี (บันทึก 0 ได้)
    //        undefined/default = Dashboard ปกติ (ข้าม row ที่ค่า 0 ทั้งหมด)
    const saveMode = req.body.mode || 'default';

    const user = req.user; // ผ่าน authenticateToken แล้ว (JWT + single session)

    const hospcodeToSave = (ROLE_ADMIN_ALL.includes(user.role) && targetHospcode) ? targetHospcode : user.hospcode;

    if (!Array.isArray(updates) || updates.length === 0) {
        return res.status(400).json({ success: false, message: 'ไม่มีข้อมูล' });
    }

    // ผู้ดูแลที่ระบุหน่วยบริการรายแถวครบทุกแถว (เพิ่มตัวชี้วัดให้หลายหน่วยบริการในคำขอเดียว) ไม่ต้องมี targetHospcode
    const everyRowHasHospcode = ROLE_ADMIN_ALL.includes(user.role) && updates.every(r => r && r.hospcode);
    if (!hospcodeToSave && !everyRowHasHospcode) {
        return res.status(400).json({ success: false, message: 'ไม่พบรหัสหน่วยบริการ กรุณาเลือกหน่วยบริการ' });
    }

    // ผู้ใช้ที่ไม่ใช่ผู้ดูแลบันทึกได้เฉพาะหน่วยบริการตัวเอง — แถวของหน่วยบริการอื่น = 403 (เดิมเขียนลงหน่วยบริการตัวเองเงียบๆ)
    const foreignHc = foreignWriteHospcodes(user, updates.map(r => r && r.hospcode));
    if (foreignHc.length > 0) {
        return res.status(403).json({ success: false, code: 'FOREIGN_HOSPCODE', message: `บันทึกได้เฉพาะหน่วยบริการของตัวเอง (พบ: ${foreignHc.slice(0, 5).join(', ')})` });
    }
    // ผู้ดูแลระดับพื้นที่ (admin_hos/admin_sso = หน่วยบริการตัวเอง, admin_cup = อำเภอตัวเอง) — ทุกโหมด (22 พ.ย. 2569)
    // เดิมตรวจเฉพาะโหมด setup_insert_new: admin_hos ส่ง targetHospcode/hospcode ของหน่วยบริการอื่นแล้วเขียนผลงานได้
    if (ROLE_ADMIN_ALL.includes(user.role)) {
        const outHc = await hospcodesOutOfWriteScope(user, [...updates.map(r => r && r.hospcode), targetHospcode]);
        if (outHc.length > 0) {
            return res.status(403).json({ success: false, code: 'OUT_OF_SCOPE_HOSPCODE', message: `ไม่มีสิทธิ์บันทึกผลงานของหน่วยบริการนอกขอบเขตของท่าน (พบ: ${outHc.slice(0, 5).join(', ')})` });
        }
    }
    // หน่วยบริการที่ยกเลิก/ปิดบริการ (chospital.status = 2) ห้ามบันทึกผลงานใหม่ทุกโหมด ทุกสิทธิ์ (18 ธ.ค. 2569)
    const closedHc = await closedHospcodes(updates.map(r => (r && r.hospcode) || hospcodeToSave));
    if (closedHc.length > 0) {
        return res.status(403).json({ success: false, code: HOSPITAL_CLOSED_CODE, message: hospitalClosedMessage(closedHc) });
    }
    // ปิดการคีย์ข้อมูลของระบบ (22 พ.ย. 2569) — เดิมตรวจเฉพาะหน้าจอและข้อย่อย/กิจกรรม: เรียก API ตรงแล้วบันทึกได้แม้ปิดการคีย์
    if (!ROLE_ADMIN_ALL.includes(user.role) && await getDataEntryLockState()) {
        return res.status(403).json({ success: false, code: 'DATA_ENTRY_LOCKED', message: DATA_ENTRY_LOCKED_MESSAGE });
    }

    const connection = await db.getConnection();
    try {
        await connection.beginTransaction();

        // Admin ทุกระดับเพิ่มตัวชี้วัดทุก dept ได้, User ต้องเป็น dept ตัวเอง
        if (!ROLE_ADMIN_ALL.includes(user.role)) {
            const indicatorIds = [...new Set(updates.map(u => u.indicator_id))];
            if (indicatorIds.length > 0) {
                const [allowed] = await connection.query(
                    'SELECT id FROM kpi_indicators WHERE id IN (?) AND dept_id IN (?)',
                    [indicatorIds, deptIdsOf(user).length ? deptIdsOf(user) : [-1]] // กลุ่มงานหลัก + เพิ่มเติม (22 พ.ย. 2569)
                );
                const allowedIds = allowed.map(a => a.id);
                const unauthorizedIds = indicatorIds.filter(id => !allowedIds.includes(id));
                if (unauthorizedIds.length > 0) throw new Error('ไม่มีสิทธิ์แก้ไขข้อมูลกลุ่มงานอื่น');
            }
        }

        const months = [
            { col: 'oct', val: 10 }, { col: 'nov', val: 11 }, { col: 'dece', val: 12 },
            { col: 'jan', val: 1 }, { col: 'feb', val: 2 }, { col: 'mar', val: 3 },
            { col: 'apr', val: 4 }, { col: 'may', val: 5 }, { col: 'jun', val: 6 },
            { col: 'jul', val: 7 }, { col: 'aug', val: 8 }, { col: 'sep', val: 9 }
        ];

        // เป้าหมายรายเดือน (29 ต.ค. 2569): ตัวชี้วัดที่ตั้ง target_monthly รับเป้าหมายต่อเดือนจากฟิลด์ t_<เดือน>
        // (แถวที่ไม่ส่ง t_* = ใช้ target_value ทุกเดือนแบบเดิม เช่น ตั้งค่าปีงบใหม่/เพิ่มตัวชี้วัดให้หน่วยบริการ)
        const mtIds = [...new Set(updates.map(u => Number(u && u.indicator_id)).filter(Boolean))];
        const [mtRows] = mtIds.length ? await connection.query('SELECT id FROM kpi_indicators WHERE id IN (?) AND target_monthly IN (?)', [mtIds, TARGET_MONTHLY_MODES]) : [[]];
        const monthlyTargetIds = new Set(mtRows.map(r => Number(r.id)));
        const usesMonthlyTargets = (row) => monthlyTargetIds.has(Number(row.indicator_id)) && months.some(m => Object.prototype.hasOwnProperty.call(row, 't_' + m.col));

        // สร้าง uniqueKeys สำหรับใช้ทั้ง lock check + insert/update
        const uniqueKeys = [...new Set(updates.map(row => {
            const hc = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;
            return `${row.indicator_id}_${row.year_bh}_${hc}`;
        }))];

        // โหมด setup_* (kpi-setup / เพิ่มตัวชี้วัดให้หน่วยบริการ): ตัวชี้วัดบันทึกรายไตรมาส → เดือนกลางไตรมาสเป็นค่าว่างเสมอ
        // (kpi-setup ส่ง 0 ทุกเดือน — ถ้าเก็บ 0 ไว้ ผลงานล่าสุดจะเป็น 0 ของ ก.ย. และช่องที่ปิดไว้มีค่า — 11 พ.ย. 2569)
        if (saveMode === 'setup_insert_new' || saveMode === 'setup_overwrite') {
            const setupIds = [...new Set(updates.map(r => Number(r.indicator_id)).filter(Boolean))];
            const [qs] = setupIds.length ? await connection.query("SELECT id FROM kpi_indicators WHERE id IN (?) AND quarter_mode = 'quarter'", [setupIds]) : [[]];
            const qSet = new Set(qs.map(r => Number(r.id)));
            for (const row of updates) {
                if (!qSet.has(Number(row.indicator_id))) continue;
                for (const m of months) if (!kpiFormula.isQuarterEntryMonth('quarter', m.val)) row[m.col] = '';
            }
            // รูปแบบการกรอก (17 ธ.ค. 2569): ผลงานแบบตัวเลือก → ช่องเดือนว่าง (kpi-setup ส่ง 0 ทุกเดือน — 0 ไม่ใช่ตัวเลือก)
            // เป้าหมายแบบตัวเลือก → ต้องเป็นค่าในตัวเลือก (ว่างได้)
            const vfMap = await loadValueFormats(connection, setupIds);
            for (const row of updates) {
                const vf = vfMap.get(Number(row.indicator_id));
                if (!vf) continue;
                if (vf.result) for (const m of months) row[m.col] = '';
                const err = valueFormatError(vf, 'target', row.target_value);
                if (err) throw Object.assign(new Error(err + ' (ตัวชี้วัด ID ' + row.indicator_id + ')'), { status: 400, code: 'VALUE_NOT_IN_OPTIONS' });
            }
            // ตัวชี้วัดรายปีงบ (30 พ.ย. 2569): เพิ่มตัวชี้วัดให้หน่วยบริการในปีงบที่ตัวชี้วัดยังไม่อยู่ = เพิ่มตัวชี้วัดเข้าปีงบนั้นด้วย
            // (ค่าของปี = คัดลอกจากปีก่อนหน้า → ตารางหลัก) — เฉพาะตัวที่แยกปีแล้ว (fy_scoped) ตัวแบบเดิมใช้ค่าหลักทุกปีอยู่แล้ว
            const byYear = new Map();
            for (const row of updates) {
                const y = String(row.year_bh || '');
                if (!byYear.has(y)) byYear.set(y, new Set());
                byYear.get(y).add(Number(row.indicator_id));
            }
            for (const [y, ids] of byYear) {
                const [scoped] = ids.size ? await connection.query('SELECT id FROM kpi_indicators WHERE fy_scoped = 1 AND id IN (?)', [[...ids]]) : [[]];
                if (scoped.length) await ensureIndicatorInYear(connection, scoped.map(r => r.id), y, user.userId);
            }
        }

        // --- Mode: setup_insert_new → เพิ่มเฉพาะคู่ (ตัวชี้วัด × หน่วยบริการ × ปีงบ) ที่ยังไม่มี ---
        // ทำก่อนลูปตรวจล็อค/คงค่าเดิมรายคู่ด้านล่าง: โหมดนี้ไม่แตะแถวที่มีอยู่ (รวมแถวที่ล็อค = ข้ามเฉยๆ ไม่ทำให้ทั้งคำขอล้ม)
        // และรองรับหลายหน่วยบริการในคำขอเดียว (หน้าต่างเพิ่มตัวชี้วัดหาปลายทางอัตโนมัติจากประเภทหน่วยบริการ — 19 ต.ค. 2569)
        if (saveMode === 'setup_insert_new') {
            const rowHc = (row) => String((ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave).trim();
            const hcs = [...new Set(updates.map(rowHc).filter(Boolean))];
            const indIds = [...new Set(updates.map(r => Number(r.indicator_id)).filter(Boolean))];
            const years = [...new Set(updates.map(r => String(r.year_bh || '')).filter(Boolean))];
            if (indIds.length === 0 || years.length === 0) throw new Error('ข้อมูลไม่ครบ');
            const [hosRows] = hcs.length ? await connection.query('SELECT hoscode, hostype, distid FROM chospital WHERE hoscode IN (?)', [hcs]) : [[]];
            const hosMap = new Map(hosRows.map(h => [String(h.hoscode).trim(), h]));

            // ขอบเขตหน่วยบริการปลายทางตามบทบาท (เดิมไม่ตรวจ — admin_cup ส่งรหัสหน่วยบริการอำเภออื่นได้)
            let outOfScope = [];
            if (ROLE_SCOPE_HOSPCODE.includes(user.role)) {
                outOfScope = hcs.filter(hc => hc !== String(user.hospcode || '').trim());
            } else if (ROLE_SCOPE_DISTRICT.includes(user.role)) {
                const myDist = await getDistrictId(user.hospcode);
                outOfScope = hcs.filter(hc => !myDist || String(hosMap.get(hc)?.distid || '') !== String(myDist));
            }
            if (outOfScope.length > 0) {
                await connection.rollback();
                return res.status(403).json({ success: false, message: 'ไม่มีสิทธิ์เพิ่มตัวชี้วัดให้หน่วยบริการนอกขอบเขตของท่าน: ' + outOfScope.slice(0, 5).join(', ') });
            }

            // คู่ที่มีอยู่แล้ว — query เดียว (เดิม 1 query ต่อคู่)
            const [existRows] = await connection.query(
                'SELECT DISTINCT indicator_id, year_bh, hospcode FROM kpi_results WHERE indicator_id IN (?) AND year_bh IN (?) AND hospcode IN (?)',
                [indIds, years, hcs.length ? hcs : ['']]
            );
            const existingKeys = new Set(existRows.map(r => r.indicator_id + '_' + r.year_bh + '_' + String(r.hospcode).trim()));
            const [indRows] = await connection.query('SELECT id, evaluation_mode, required_off_types FROM kpi_indicators WHERE id IN (?)', [indIds]);
            const indMap = new Map(indRows.map(i => [Number(i.id), i]));

            const seen = new Set();
            const newUpdates = [];
            let skipped = 0, skippedType = 0, skippedUnset = 0;
            for (const row of updates) {
                const hc = rowHc(row);
                const key = Number(row.indicator_id) + '_' + row.year_bh + '_' + hc;
                if (existingKeys.has(key) || seen.has(key)) { skipped++; continue; }
                const ind = indMap.get(Number(row.indicator_id));
                // ยังไม่ได้ตั้งประเภทหน่วยบริการ → เพิ่มไม่ได้ ต้องตั้งค่าที่หน้าจัดการตัวชี้วัดก่อน
                if (indicatorTypeSetting(ind) === 'unset') { skippedUnset++; continue; }
                const ht = hosMap.get(hc)?.hostype;
                if (ht && !indicatorAllowsHostype(ind, ht)) { skippedType++; continue; }
                seen.add(key);
                newUpdates.push({ ...row, _hc: hc });
            }

            if (newUpdates.length === 0) {
                await connection.commit();
                const why = [skipped ? 'มีอยู่แล้ว ' + skipped : '', skippedType ? 'ไม่ตรงประเภทหน่วยบริการ ' + skippedType : '', skippedUnset ? 'ตัวชี้วัดยังไม่ได้ตั้งประเภทหน่วยบริการ ' + skippedUnset : ''].filter(Boolean).join(', ');
                return res.json({ success: true, message: 'ไม่มีตัวชี้วัดใหม่ที่ต้องเพิ่ม' + (why ? ' (' + why + ')' : ''), inserted: 0, skipped, skipped_type: skippedType, skipped_unset: skippedUnset });
            }

            // INSERT เฉพาะคู่ใหม่ ครบ 12 เดือน (บันทึก 0 ได้) — แบ่งชุดกันคำสั่งยาวเกิน
            const insertRows = [];
            const insNow = await dbNow(connection);
            for (const row of newUpdates) {
                const rawTarget = row.target_value;
                const targetValue = (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') ? String(rawTarget).trim() : '';
                for (const m of months) {
                    const rawActual = row[m.col];
                    const actualValue = (rawActual !== undefined && rawActual !== null && rawActual !== '') ? String(rawActual).trim() : '';
                    insertRows.push([row.indicator_id, row.year_bh, m.val, actualValue, targetValue, user.userId, 'Pending', row._hc, 0, ...recordedPair(actualValue, user.userId, insNow)]);
                }
            }
            for (let i = 0; i < insertRows.length; i += 2400) {
                await connection.query(
                    'INSERT INTO kpi_results (indicator_id, year_bh, month_bh, actual_value, target_value, user_id, status, hospcode, is_locked, recorded_at, recorded_by) VALUES ?',
                    [insertRows.slice(i, i + 2400)]
                );
            }

            await connection.query(
                'INSERT INTO system_logs (user_id, dept_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
                [user.userId, user.deptId || 0, 'INSERT', 'kpi_results',
                 JSON.stringify({ message: 'เพิ่มตัวชี้วัดให้หน่วยบริการ ' + newUpdates.length + ' คู่ (' + hcs.length + ' หน่วยบริการ) ข้ามที่มีอยู่แล้ว ' + skipped + ' ไม่ตรงประเภท ' + skippedType + ' ยังไม่ตั้งประเภท ' + skippedUnset }),
                 req.ip]
            );

            await connection.commit();
            scheduleSummaryRefresh(updates); // อัปเดต kpi_summary ของคู่ (ตัวชี้วัด × ปีงบ) ที่บันทึก ทันที (fire-and-forget)
            return res.json({
                success: true,
                message: 'เพิ่มตัวชี้วัดใหม่ ' + newUpdates.length + ' รายการ (ข้าม ' + (skipped + skippedType + skippedUnset) + ' รายการ)',
                inserted: newUpdates.length,
                skipped,
                skipped_type: skippedType,
                skipped_unset: skippedUnset
            });
        }

        // โหลดแถวเดิมของทุกคู่ในคำขอครั้งเดียว (22 พ.ย. 2569 — เดิม query ทีละคู่ 2–4 รอบ ช้าเมื่อนำเข้า Excel หลายร้อยแถว)
        const rowKeyOf = (row) => `${row.indicator_id}_${row.year_bh}_${(ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave}`;
        // เวลา + ผู้ทำรายการรายช่อง (22 ธ.ค. 2569 — services/result-stamps.js): การบันทึกลบ-เขียนใหม่ทุกเดือนของคู่
        // → ส่งต่อเวลาบันทึก (เฉพาะเดือนที่ผลงานเท่าเดิม) และเวลาอนุมัติ/ส่งกลับ/ปลดล็อคจากแถวเดิมเสมอ
        let nowStamp = null;
        const stampsOf = (key, monthVal, actualValue) => carryStamps(
            (existingByKey.get(key) || []).find(o => Number(o.month_bh) === Number(monthVal)) || null, actualValue, user.userId, nowStamp);
        const existingByKey = await loadExistingResultRows(connection, uniqueKeys);
        nowStamp = await dbNow(connection);
        const isLockedRow = (r) => Number(r.is_locked) === 1;

        // setup_overwrite (เขียนทับทั้งคู่): มีเดือนที่ล็อค = แก้ไม่ได้ทั้งคู่ (super_admin ข้ามได้)
        // โหมดปกติตรวจ "รายเดือน" ก่อนลบ-เพิ่มด้านล่าง (อนุมัติรายเดือน — 22 พ.ย. 2569)
        if (saveMode === 'setup_overwrite' && user.role !== 'super_admin') {
            for (const key of uniqueKeys) {
                if ((existingByKey.get(key) || []).some(isLockedRow)) {
                    throw Object.assign(new Error(`ไม่สามารถแก้ไขได้ ข้อมูลตัวชี้วัด ID ${key.split('_')[0]} มีเดือนที่อนุมัติ/ล็อคแล้ว`), { status: 403, code: 'LOCKED' });
                }
            }
        }

        // === Permission Enforcement (super_admin ข้าม) ===
        // ถ้า user แก้เป้าหมาย/ผลงานไม่ได้ → preserve ค่าเดิมจาก DB (ไม่ให้ค่าที่ส่งมา override)
        if (user.role !== 'super_admin') {
            const perms = await getPermsForUser(user.userId, user.role);
            if (!perms.can_edit_target || !perms.can_edit_actual) {
                // โหลดค่าเดิมจาก DB ทำ preserveMap: key → { target, months: {monthVal: actual} }
                const preserveMap = {};
                for (const key of uniqueKeys) {
                    const existing = existingByKey.get(key) || [];
                    const entry = { target: null, months: {}, targets: {} };
                    for (const r of existing) {
                        if (entry.target === null && r.target_value != null && r.target_value !== '') entry.target = r.target_value;
                        entry.months[r.month_bh] = r.actual_value;
                        entry.targets[r.month_bh] = r.target_value;
                    }
                    preserveMap[key] = entry;
                }
                // apply preserve ลงใน updates แต่ละ row
                for (const row of updates) {
                    const hc = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;
                    const key = `${row.indicator_id}_${row.year_bh}_${hc}`;
                    const saved = preserveMap[key];
                    if (!saved) continue;
                    // ถ้าแก้เป้าหมายไม่ได้ → คืนค่า target เดิม
                    if (!perms.can_edit_target) {
                        row.target_value = saved.target != null ? saved.target : (row.target_value || '');
                        // เป้าหมายรายเดือน → คืนค่าเดิมรายเดือน
                        if (usesMonthlyTargets(row)) for (const m of months) row['t_' + m.col] = saved.targets[m.val] ?? '';
                    }
                    // ถ้าแก้ผลงานไม่ได้ → คืนค่า actual เดิมรายเดือน
                    if (!perms.can_edit_actual) {
                        for (const m of months) {
                            const old = saved.months[m.val];
                            row[m.col] = (old != null) ? old : (row[m.col] ?? '');
                        }
                    }
                }
            }
        }

        // --- Mode: setup_overwrite → เพิ่มทั้งหมด เขียนทับ (บันทึก 0 ได้) ---
        if (saveMode === 'setup_overwrite') {
            // DELETE ข้อมูลเก่าทั้งหมด
            for (const key of uniqueKeys) {
                const [indId, ybh, hc] = key.split('_');
                await connection.query(
                    'DELETE FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?',
                    [indId, ybh, hc]
                );
            }

            // INSERT ทั้งหมด (รวม 0 ด้วย)
            const insertValues = [];
            const insertParams = [];
            for (const row of updates) {
                const { indicator_id, year_bh } = row;
                const rowHospcode = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;

                for (const m of months) {
                    const rawActual = row[m.col];
                    const actualValue = (rawActual !== undefined && rawActual !== null && rawActual !== '') ? String(rawActual).trim() : '';
                    const rawTarget = row.target_value;
                    const targetValue = (rawTarget !== undefined && rawTarget !== null && rawTarget !== '') ? String(rawTarget).trim() : '';
                    insertValues.push('(?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)');
                    insertParams.push(indicator_id, year_bh, m.val, actualValue, targetValue, user.userId, 'Pending', rowHospcode,
                        ...stampsOf(`${indicator_id}_${year_bh}_${rowHospcode}`, m.val, actualValue));
                }
            }

            if (insertValues.length > 0) {
                await connection.query(
                    `INSERT INTO kpi_results (indicator_id, year_bh, month_bh, actual_value, target_value, user_id, status, hospcode, is_locked,
                     recorded_at, recorded_by, approved_at, approved_by, rejected_at, rejected_by, unlocked_at, unlocked_by)
                     VALUES ${insertValues.join(', ')}`,
                    insertParams
                );
            }

            await connection.query(
                'INSERT INTO system_logs (user_id, dept_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
                [user.userId, user.deptId || 0, 'INSERT', 'kpi_results',
                 JSON.stringify({ message: `KPI-Setup: เขียนทับทั้งหมด ${updates.length} ตัวชี้วัด` }),
                 req.ip]
            );

            await connection.commit();
            scheduleSummaryRefresh(updates); // อัปเดต kpi_summary ของคู่ (ตัวชี้วัด × ปีงบ) ที่บันทึก ทันที (fire-and-forget)
            return res.json({
                success: true,
                message: `บันทึกตัวชี้วัดทั้งหมด ${updates.length} รายการเรียบร้อยแล้ว (เขียนทับ)`,
                inserted: updates.length
            });
        }

        // ตัวชี้วัดรายไตรมาสที่บันทึกรายไตรมาส (quarter_mode = 'quarter' — 10 พ.ย. 2569): บันทึกผลงานได้เฉพาะเดือนสุดท้ายของไตรมาส (ธ.ค./มี.ค./มิ.ย./ก.ย.)
        // เดือนอื่นต้องว่างหรือเท่าค่าเดิมในฐานข้อมูล (ข้อมูลเดิมก่อนเปลี่ยนโหมดคงไว้/ล้างได้) — ไม่งั้น 400 ทั้งคำขอ
        const [qRows] = mtIds.length ? await connection.query("SELECT id FROM kpi_indicators WHERE id IN (?) AND quarter_mode = 'quarter'", [mtIds]) : [[]];
        if (qRows.length) {
            const qIds = new Set(qRows.map(r => Number(r.id)));
            for (const row of updates) {
                if (!qIds.has(Number(row.indicator_id))) continue;
                const old = existingByKey.get(rowKeyOf(row)) || [];
                for (const m of months) {
                    if (kpiFormula.isQuarterEntryMonth('quarter', m.val)) continue;
                    const nv = String(row[m.col] ?? '').trim();
                    const ov = String((old.find(o => Number(o.month_bh) === m.val) || {}).actual_value ?? '').trim();
                    if (nv !== '' && nv !== ov) {
                        throw Object.assign(new Error('ตัวชี้วัดนี้บันทึกผลงานรายไตรมาส — บันทึกได้เฉพาะเดือน ธ.ค. มี.ค. มิ.ย. และ ก.ย. (ตัวชี้วัด ID ' + row.indicator_id + ')'), { status: 400, code: 'QUARTER_ENTRY_ONLY' });
                    }
                }
            }
        }

        // รูปแบบการกรอก (17 ธ.ค. 2569): ผลงาน/เป้าหมายแบบตัวเลือก — ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก (ค่าเดิมก่อนตั้งรูปแบบ ส่งกลับ/ล้างได้)
        {
            const vfMap = await loadValueFormats(connection, mtIds);
            for (const row of updates) {
                const vf = vfMap.get(Number(row.indicator_id));
                if (!vf) continue;
                const old = existingByKey.get(rowKeyOf(row)) || [];
                const oldOf = (m, f) => String((old.find(o => Number(o.month_bh) === m.val) || {})[f] ?? '').trim();
                for (const m of months) {
                    const nv = String(row[m.col] ?? '').trim();
                    if (nv && nv !== oldOf(m, 'actual_value')) {
                        const err = valueFormatError(vf, 'result', nv);
                        if (err) throw Object.assign(new Error(err + ' (ตัวชี้วัด ID ' + row.indicator_id + ')'), { status: 400, code: 'VALUE_NOT_IN_OPTIONS' });
                    }
                    const tv = String((usesMonthlyTargets(row) ? row['t_' + m.col] : row.target_value) ?? '').trim();
                    if (tv && tv !== oldOf(m, 'target_value')) {
                        const err = valueFormatError(vf, 'target', tv);
                        if (err) throw Object.assign(new Error(err + ' (ตัวชี้วัด ID ' + row.indicator_id + ')'), { status: 400, code: 'VALUE_NOT_IN_OPTIONS' });
                    }
                }
            }
        }

        // ตัวชี้วัดเป้าหมายรายเดือนที่แถวไม่ได้ส่ง t_* (เช่น แก้เป้าหมายรายข้อ/บันทึกจากหน้าจออื่น) → คงเป้าหมายรายเดือนเดิมจากฐานข้อมูล
        // ไม่ให้ target_value (เป้าหมายรวม) ถูกเขียนทับทุกเดือน — เป้าหมายรายเดือนเปลี่ยนได้ผ่าน t_* เท่านั้น
        for (const row of updates) {
            if (!monthlyTargetIds.has(Number(row.indicator_id)) || usesMonthlyTargets(row)) continue;
            const old = existingByKey.get(rowKeyOf(row)) || [];
            if (!old.length) continue;   // คู่ใหม่ = ใช้ target_value ทุกเดือนแบบเดิม
            for (const m of months) row['t_' + m.col] = (old.find(o => Number(o.month_bh) === m.val) || {}).target_value ?? '';
        }

        // สถานะ "ส่งกลับแก้ไขแล้ว" (Resubmit) รับได้เฉพาะคู่ที่ถูกส่งกลับแก้ไขอยู่จริง (22 พ.ย. 2569)
        // เดิมใช้ row.preserve_status ตรงๆ — ส่ง 'Approved' มาเองก็ได้สถานะอนุมัติ (ข้ามการตรวจของผู้ดูแล)
        const resubmitOk = new Set();
        for (const key of new Set(updates.filter(r => r && r.preserve_status === 'Resubmit').map(rowKeyOf))) {
            if ((existingByKey.get(key) || []).some(r => r.status === 'Rejected' || r.status === 'Resubmit')) resubmitOk.add(key);
        }

        // ===== อนุมัติรายเดือน (22 พ.ย. 2569): เดือนที่อนุมัติ/ล็อคแล้วคงไว้ทั้งแถว — บันทึกเดือนอื่นต่อได้ =====
        // ผลงานของเดือนที่ล็อคต้องเท่าเดิม (ผู้ใช้/ผู้ดูแลทั่วไป: ต่าง = 403 ระบุเดือน | super_admin: ต่าง = เดือนนั้นกลับเป็นรอตรวจสอบ)
        // เป้าหมายแก้ได้ทุกเดือน (การอนุมัติล็อค "ผลงาน") — เดือนที่ล็อคปรับเป้าหมายในแถวเดิม
        const normV = (v) => String(v ?? '').trim();
        const rowTargetOf = (row, m) => {
            const raw = usesMonthlyTargets(row) ? row['t_' + m.col] : row.target_value;
            return (raw !== undefined && raw !== null && raw !== '') ? String(raw).trim() : '';
        };
        const keepLocked = new Map();          // key → Map(month_bh → แถวเดิมที่ล็อค)
        const lockedTargetUpdates = [];        // [target, indicator_id, year_bh, hospcode, month_bh]
        for (const row of updates) {
            const key = rowKeyOf(row);
            const locked = (existingByKey.get(key) || []).filter(isLockedRow);
            if (!locked.length) continue;
            const keep = keepLocked.get(key) || new Map();
            for (const r of locked) {
                const m = months.find(x => x.val === Number(r.month_bh));
                if (!m) continue;
                const sent = row[m.col];
                const changed = sent !== undefined && normV(sent) !== normV(r.actual_value);
                if (!changed) {
                    keep.set(Number(r.month_bh), r);
                    const tv = rowTargetOf(row, m);
                    if (tv !== normV(r.target_value) && (tv !== '' || Object.prototype.hasOwnProperty.call(row, 'target_value'))) {
                        lockedTargetUpdates.push([tv, r.indicator_id, r.year_bh, r.hospcode, r.month_bh]);
                    }
                } else if (user.role !== 'super_admin') {
                    throw Object.assign(new Error(`เดือน ${MONTH_TH[m.val]} ของตัวชี้วัด ID ${row.indicator_id} อนุมัติแล้ว แก้ไขผลงานไม่ได้ — ติดต่อผู้ดูแลเพื่อส่งคืนแก้ไข`), { status: 403, code: 'MONTH_LOCKED' });
                }
            }
            keepLocked.set(key, keep);
        }

        // --- Mode: default → Dashboard ปกติ (DELETE + INSERT เฉพาะ row ที่มีค่า) ---
        // Batch DELETE: ลบข้อมูลเก่าทั้งหมดของแต่ละ indicator/year/hospcode
        for (const key of uniqueKeys) {
            const [indId, ybh, ...hcParts] = key.split('_');
            const hc = hcParts.join('_');
            const keepMonths = [...(keepLocked.get(key) || new Map()).keys()];
            if (keepMonths.length) {
                await connection.query(
                    'DELETE FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND NOT (is_locked = 1 AND month_bh IN (?))',
                    [indId, ybh, hc, keepMonths]
                );
            } else {
                await connection.query(
                    'DELETE FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?',
                    [indId, ybh, hc]
                );
            }
        }
        for (const p of lockedTargetUpdates) {
            await connection.query('UPDATE kpi_results SET target_value = ? WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND month_bh = ? AND is_locked = 1', p);
        }

        // Batch INSERT: รวมข้อมูลทั้งหมดแล้ว INSERT ทีเดียว (ข้าม row ที่ค่า 0 ทั้งหมด)
        const insertValues = [];
        const insertParams = [];
        for (const row of updates) {
            const { indicator_id, year_bh } = row;
            const rowHospcode = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;
            const rowStatus = (row.preserve_status === 'Resubmit' && resubmitOk.has(rowKeyOf(row))) ? 'Resubmit' : 'Pending';

            const rawTarget3 = row.target_value;
            // เป้าหมายของแต่ละเดือน: ตัวชี้วัดเป้าหมายรายเดือน = t_<เดือน>, อื่นๆ = target_value ค่าเดียวทุกเดือน (วิธีเดิม)
            const monthlyT = usesMonthlyTargets(row);
            const targetOf = (m) => {
                const raw = monthlyT ? row['t_' + m.col] : rawTarget3;
                return (raw !== undefined && raw !== null && raw !== '') ? String(raw).trim() : '';
            };
            // มีเป้าหมาย (≠ 0) อย่างน้อย 1 เดือน = บันทึกครบ 12 เดือน (เหมือนเป้าหมายเดียวแบบเดิม) ไม่งั้นเฉพาะเดือนที่มีผลงาน
            const anyTarget = months.some(m => { const t = targetOf(m); return t && t !== '0'; });
            const keep = keepLocked.get(rowKeyOf(row));
            for (const m of months) {
                if (keep && keep.has(m.val)) continue; // เดือนที่อนุมัติ/ล็อคแล้ว — คงแถวเดิม
                const rawActual = row[m.col];
                const actualValue = (rawActual !== undefined && rawActual !== null && rawActual !== '') ? String(rawActual).trim() : null;
                const tv = targetOf(m);
                if (tv.length > 100) throw Object.assign(new Error('เป้าหมายยาวเกิน 100 ตัวอักษร'), { status: 400 });

                if ((actualValue && actualValue !== '0') || anyTarget) {
                    insertValues.push('(?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?)');
                    insertParams.push(indicator_id, year_bh, m.val, actualValue, tv, user.userId, rowStatus, rowHospcode, ...stampsOf(rowKeyOf(row), m.val, actualValue));
                }
            }
        }

        if (insertValues.length > 0) {
            await connection.query(
                `INSERT INTO kpi_results (indicator_id, year_bh, month_bh, actual_value, target_value, user_id, status, hospcode, is_locked,
                     recorded_at, recorded_by, approved_at, approved_by, rejected_at, rejected_by, unlocked_at, unlocked_by)
                 VALUES ${insertValues.join(', ')}`,
                insertParams
            );
        }

        await connection.query(
            'INSERT INTO system_logs (user_id, dept_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?, ?)',
            [user.userId, user.deptId || 0, 'UPDATE', 'kpi_results', JSON.stringify({ message: `บันทึก KPI ${updates.length} รายการ` }), req.ip]
        );

        // ค่าฐาน + ค่าเพิ่มเติมที่ตั้งชื่อเอง (kpi_base_values.var_key) เฉพาะแถวที่ส่งมา: base_value (= base) และ cv_<key> (24–25 ต.ค. 2569)
        // รับเฉพาะชื่อที่ตัวชี้วัดประกาศไว้ (custom_vars) + base | ล็อคตรวจด้านบนแล้ว | สิทธิ์เดียวกับเป้าหมาย (can_edit_target) — ไม่มีสิทธิ์ = ไม่เปลี่ยนค่าเดิม | ว่าง = ลบ
        const varRowsToSave = updates.filter(r => r && Object.keys(r).some(k => k === 'base_value' || /^cv_[a-z][a-z0-9_]{0,19}$/.test(k)));
        if (varRowsToSave.length) {
            const canEditVars = user.role === 'super_admin' || !!(await getPermsForUser(user.userId, user.role)).can_edit_target;
            if (canEditVars) {
                const indIds = [...new Set(varRowsToSave.map(r => Number(r.indicator_id)).filter(Boolean))];
                const [indRows] = indIds.length ? await connection.query('SELECT id, custom_vars FROM kpi_indicators WHERE id IN (?)', [indIds]) : [[]];
                const allowedByInd = new Map(indRows.map(i => [Number(i.id), new Set(['base', ...varKeysOf(i)])]));
                for (const row of varRowsToSave) {
                    const hc = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;
                    const allowed = allowedByInd.get(Number(row.indicator_id)) || new Set(['base']);
                    const entries = [];
                    if (Object.prototype.hasOwnProperty.call(row, 'base_value')) entries.push(['base', row.base_value]);
                    for (const k of Object.keys(row)) {
                        const m = /^cv_([a-z][a-z0-9_]{0,19})$/.exec(k);
                        if (m && !(m[1] === 'base' && Object.prototype.hasOwnProperty.call(row, 'base_value'))) entries.push([m[1], row[k]]);
                    }
                    // ค่าฐาน/ค่าเพิ่มเติมเป็นตัวแปรของสูตรผลงาน (ระดับปี) — คู่ที่มีเดือนอนุมัติแล้ว แก้ไม่ได้ (ผลงานที่อนุมัติจะเปลี่ยน) super_admin ข้ามได้
                    await assertPairValuesUnlocked(connection, user, existingByKey.get(rowKeyOf(row)), row, hc,
                        entries.filter(([k]) => allowed.has(k)));
                    for (const [key, raw] of entries) {
                        if (!allowed.has(key)) continue;   // ชื่อที่ตัวชี้วัดไม่ได้ประกาศ — ข้าม
                        const v = String(raw ?? '').trim();
                        if (v.length > 100) throw new Error(`ค่า "${key}" ยาวเกิน 100 ตัวอักษร`);
                        if (!v) {
                            await connection.query('DELETE FROM kpi_base_values WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND var_key = ?', [row.indicator_id, row.year_bh, hc, key]);
                        } else {
                            await connection.query(
                                `INSERT INTO kpi_base_values (indicator_id, year_bh, hospcode, var_key, base_value, updated_by) VALUES (?, ?, ?, ?, ?, ?)
                                 ON DUPLICATE KEY UPDATE base_value = VALUES(base_value), updated_by = VALUES(updated_by)`,
                                [row.indicator_id, row.year_bh, hc, key, v, user.userId]);
                        }
                    }
                }
            }
        }

        // ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569): ฟิลด์ manual_result / manual_pct ของแถวที่ส่งมา — รับเฉพาะตัวชี้วัดที่ตั้ง "กรอกเอง" ไว้
        // ล็อคตรวจด้านบนแล้ว | สิทธิ์เดียวกับผลงาน (can_edit_actual — ไม่มีสิทธิ์ = 403 ทั้งคำขอ ไม่บันทึกบางส่วน) | ว่าง = ลบ | ร้อยละต้องเป็นตัวเลข ≥ 0
        const manualRowsToSave = updates.filter(r => r && (Object.prototype.hasOwnProperty.call(r, 'manual_result') || Object.prototype.hasOwnProperty.call(r, 'manual_pct')));
        if (manualRowsToSave.length) {
            const canEditManual = user.role === 'super_admin' || !!(await getPermsForUser(user.userId, user.role)).can_edit_actual;
            if (!canEditManual) throw Object.assign(new Error('ไม่มีสิทธิ์แก้ไขผลงาน'), { status: 403 });
            const mIds = [...new Set(manualRowsToSave.map(r => Number(r.indicator_id)).filter(Boolean))];
            const [mInds] = mIds.length ? await connection.query('SELECT id, result_manual, pct_manual FROM kpi_indicators WHERE id IN (?)', [mIds]) : [[]];
            const mIndMap = new Map(mInds.map(i => [Number(i.id), i]));
            for (const row of manualRowsToSave) {
                const ind = mIndMap.get(Number(row.indicator_id));
                if (!ind) continue;
                const hc = (ROLE_ADMIN_ALL.includes(user.role) && row.hospcode) ? row.hospcode : hospcodeToSave;
                const entries = [];
                if (isManualResult(ind) && Object.prototype.hasOwnProperty.call(row, 'manual_result')) {
                    const v = String(row.manual_result ?? '').trim();
                    if (v.length > 100) throw Object.assign(new Error('ผลงานล่าสุดยาวเกิน 100 ตัวอักษร'), { status: 400 });
                    entries.push([MANUAL_RESULT_KEY, v]);
                }
                if (isManualPct(ind) && Object.prototype.hasOwnProperty.call(row, 'manual_pct')) {
                    const v = normalizeManualPct(row.manual_pct);
                    if (v === null) throw Object.assign(new Error(`ร้อยละต้องเป็นตัวเลข (ได้รับ "${String(row.manual_pct).slice(0, 20)}")`), { status: 400 });
                    entries.push([MANUAL_PCT_KEY, v]);
                }
                // ผลงาน/ร้อยละที่กรอกเองของคู่ที่มีเดือนอนุมัติแล้ว แก้ไม่ได้ (อนุมัติรายเดือน — 22 พ.ย. 2569)
                await assertPairValuesUnlocked(connection, user, existingByKey.get(rowKeyOf(row)), row, hc, entries);
                for (const [key, v] of entries) {
                    if (!v) {
                        await connection.query('DELETE FROM kpi_base_values WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND var_key = ?', [row.indicator_id, row.year_bh, hc, key]);
                    } else {
                        await connection.query(
                            `INSERT INTO kpi_base_values (indicator_id, year_bh, hospcode, var_key, base_value, updated_by) VALUES (?, ?, ?, ?, ?, ?)
                             ON DUPLICATE KEY UPDATE base_value = VALUES(base_value), updated_by = VALUES(updated_by)`,
                            [row.indicator_id, row.year_bh, hc, key, v, user.userId]);
                    }
                }
            }
        }

        await connection.commit();
        scheduleSummaryRefresh(updates); // อัปเดต kpi_summary ของคู่ (ตัวชี้วัด × ปีงบ) ที่บันทึก ทันที (fire-and-forget)

        // === KPI Save Audit (fire-and-forget) ===
        (async () => {
            try {
                const userInfo = await getUserAuditInfo(user.userId);
                // Group by indicator_id เพื่อเก็บ row_count ต่อ indicator
                const byInd = new Map();
                for (const u of updates) {
                    const k = u.indicator_id;
                    if (!byInd.has(k)) byInd.set(k, { count: 0, year_bh: u.year_bh, months: new Set() });
                    byInd.get(k).count++;
                    if (u.month_bh) byInd.get(k).months.add(u.month_bh);
                }
                // ดึง indicator names ทีเดียว
                const indIds = [...byInd.keys()].filter(Boolean);
                let indNames = {};
                if (indIds.length > 0) {
                    const [rs] = await db.query(`SELECT id, kpi_indicators_name FROM kpi_indicators WHERE id IN (${indIds.map(() => '?').join(',')})`, indIds);
                    indNames = Object.fromEntries(rs.map(r => [r.id, r.kpi_indicators_name]));
                }
                for (const [indId, info] of byInd) {
                    await logKpiSaveAudit({
                        ...(userInfo || { user_id: user.userId, username: user.username }),
                        hospcode: hospcodeToSave || userInfo?.hospcode,
                        action_type: 'kpi_results',
                        indicator_id: indId,
                        indicator_name: indNames[indId] || null,
                        year_bh: info.year_bh,
                        month_bh: info.months.size ? Array.from(info.months).join(',') : null,
                        row_count: info.count,
                        summary: `${info.count} เดือน`,
                        ip_address: (req.headers['x-forwarded-for'] || req.ip || '').toString().split(',')[0].trim().slice(0, 64)
                    });
                }
            } catch (e) { console.warn('[KPI Audit] update-kpi log error:', e.message); }
        })();

        res.json({ success: true, message: 'บันทึกข้อมูลเรียบร้อยแล้ว' });
    } catch (error) {
        await connection.rollback();
        console.error('Update Error:', error);
        // ข้อผิดพลาดที่ระบุสถานะเอง (ข้อมูลผิด/ไม่มีสิทธิ์ — ผลงาน/ร้อยละที่กรอกเอง) ตอบตามนั้น ไม่ใช่ 500
        res.status(error.status === 400 || error.status === 403 ? error.status : 500).json({ success: false, code: error.code, message: error.message || 'เกิดข้อผิดพลาดในการบันทึก' });
    } finally {
        connection.release();
    }
});

module.exports = { fiscalMonthOrdinal, monthBhRangeList };
