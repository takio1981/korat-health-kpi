// ค่าตัวชี้วัดรายปีงบจาก KHD report_fiscal_year_config (30 พ.ย. 2569 — ผู้ใช้สั่ง)
// KHD: report_fiscal_year_config = ค่าของปีงบ (target_percentage/target_condition/is_active/moph/ceo_policy/inspection_kpi/ssj/rmw/r9/yut/main_indicator/main_yut_id/weight)
//      reports = ข้อมูลหลัก (report_name/table_process/report_code/data_source/upload_excel) + กลุ่มงาน/ประเภทหน่วยบริการ (ผู้ใช้เลือกคงการเทียบไว้)
// ฟังก์ชันล้วน (ยกเว้น loadKhdYutNames) — ใช้ใน GET /report-compare และ POST /indicators/apply-khd-year

const FLAG_EXTRA = ['ceo_policy', 'inspection_kpi', 'yut'];
const flag = (v) => (v === null || v === undefined || v === '' || v === '0' || Number(v) === 0 ? 0 : 1);
const numOrNull = (v) => (v === null || v === undefined || String(v).trim() === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const isMatched = (r) => !!r && (r.status === 'mapped' || r.status === 'auto') && r.local_id != null;
const trimNum = (v) => { const n = numOrNull(v); return n === null ? null : String(Number(n.toFixed(4))); };

/** ชื่อยุทธศาสตร์ใน KHD (main_yut.id → yut_name) — main_yut_id ของ KHD ไม่ตรงกับ id ในระบบ ต้องแปลงผ่านชื่อ */
async function loadKhdYutNames(remote) {
    try {
        const [rows] = await remote.query('SELECT id, yut_name FROM main_yut');
        return new Map(rows.map(r => [Number(r.id), String(r.yut_name || '').trim()]));
    } catch (_) { return new Map(); }
}

/** แถว KHD ที่ใช้ค่าของปีงบ (main_indicator / main_yut จาก report_fiscal_year_config ก่อน) — ใช้กับ compareKhdOrg / resolver เดิม */
function khdWithYear(khd, fy, yutNames) {
    const out = { ...khd };
    if (fy) {
        if (fy.main_indicator !== null && fy.main_indicator !== undefined && String(fy.main_indicator).trim() !== '') out.main_indicator = fy.main_indicator;
        if (fy.main_yut_id !== null && fy.main_yut_id !== undefined && yutNames && yutNames.get(Number(fy.main_yut_id))) out.main_yut = yutNames.get(Number(fy.main_yut_id));
        if (fy.weight !== null && fy.weight !== undefined) out.weight = fy.weight;
    }
    return out;
}

/**
 * เทียบค่ารายปีที่ไม่มีในตัวเทียบเดิม: อยู่ในปีงบ, น้ำหนัก, ประเภทเพิ่มเติม, ยุทธศาสตร์, upload_excel
 * local = แถวของ VIEW kpi_indicators_fy ของปีงบที่เทียบ (in_year, weight, ceo_policy, inspection_kpi, yut, main_yut, yut_id, upload_excel)
 * resolver = loadKhdResolver() (แปลงชื่อยุทธศาสตร์ KHD → id ของระบบ)
 */
function compareKhdYearFields(khd, fy, local, { resolver, yutNames } = {}) {
    const k = khdWithYear(khd, fy, yutNames);
    const khdWeight = trimNum(fy && fy.weight != null ? fy.weight : khd.weight);
    const locWeight = trimNum(local.weight);
    const khdExtra = Object.fromEntries(FLAG_EXTRA.map(f => [f, flag(fy ? fy[f] : khd[f])]));
    const locExtra = Object.fromEntries(FLAG_EXTRA.map(f => [f, flag(local[f])]));
    let yutRes = null;
    if (resolver && k.main_yut) yutRes = resolver.resolve('yut', k.main_yut);
    const khdYutId = isMatched(yutRes) ? Number(yutRes.local_id) : null;
    const locYutId = local.yut_id != null ? Number(local.yut_id) : (local.main_yut != null ? Number(local.main_yut) : null);
    const khdUpload = flag(khd.upload_excel);
    return {
        local_in_year: Number(local.in_year) === 1 ? 1 : 0,
        in_year_match: Number(local.in_year) === 1,
        khd_weight: khdWeight, local_weight: locWeight,
        weight_match: khdWeight === null ? null : khdWeight === locWeight,
        khd_extra_types: khdExtra, local_extra_types: locExtra,
        extra_types_match: FLAG_EXTRA.every(f => khdExtra[f] === locExtra[f]),
        khd_main_yut_id: fy ? (fy.main_yut_id ?? null) : null,
        khd_yut_value: k.main_yut || null, khd_yut_status: yutRes ? yutRes.status : (k.main_yut ? 'unmatched' : 'none'),
        khd_yut_local_id: khdYutId, local_yut_id: locYutId,
        // เทียบไม่ได้ (KHD ไม่ระบุ/ยังจับคู่ไม่ได้) = null ไม่นับว่าต่าง
        yut_match: khdYutId === null ? null : khdYutId === locYutId,
        khd_upload_excel: khdUpload,
        // KHD = ผู้ดูแลอัปโหลด Excel ขึ้น KHD เอง แต่ระบบยังส่งออกเข้า KHD อยู่ → แนะนำปิดส่งออก (ไม่ปิดเอง — ผู้ใช้เลือก)
        suggest_disable_by_upload: khdUpload === 1 && !Number(local.upload_excel),
    };
}

/** ค่ารายปีจาก KHD สำหรับเขียนลงแถวรายปีของระบบ (apply-khd-year) — ช่องที่ KHD ไม่ระบุ/แปลงไม่ได้ = ไม่ส่ง (คงค่าเดิม) */
function khdYearUpdate(khd, fy, { resolver, yutNames, criterionOf } = {}) {
    const k = khdWithYear(khd, fy, yutNames);
    const out = {};
    const active = fy && fy.is_active != null ? fy.is_active : khd.is_active;
    if (active !== null && active !== undefined) out.is_active = flag(active);
    const pct = fy && fy.target_percentage != null ? fy.target_percentage : khd.target_percentage;
    if (pct !== null && pct !== undefined && criterionOf) out.criterion = criterionOf(pct);
    const cond = fy && fy.target_condition ? fy.target_condition : khd.target_condition;
    if (cond) out.target_condition = String(cond).toUpperCase();
    for (const t of ['r9', 'moph', 'ssj', 'rmw']) {
        const v = fy && fy[t] != null ? fy[t] : khd[t];
        if (v !== null && v !== undefined) out[t] = flag(v);
    }
    for (const t of FLAG_EXTRA) {
        const v = fy && fy[t] != null ? fy[t] : khd[t];
        if (v !== null && v !== undefined) out[t] = flag(v);
    }
    const w = trimNum(fy && fy.weight != null ? fy.weight : khd.weight);
    if (w !== null) out.weight = w;
    if (resolver) {
        if (k.main_yut) { const r = resolver.resolve('yut', k.main_yut); if (isMatched(r)) out.main_yut = Number(r.local_id); }
        if (k.main_indicator) { const r = resolver.resolve('main', k.main_indicator); if (isMatched(r)) out.main_indicator_id = Number(r.local_id); }
    }
    return out;
}

module.exports = { FLAG_EXTRA, loadKhdYutNames, khdWithYear, compareKhdYearFields, khdYearUpdate };
