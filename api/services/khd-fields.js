// เทียบ/ปรับ 3 หัวข้อของตัวชี้วัดกับรายงาน KHD (16 ธ.ค. 2569 — ผู้ใช้สั่ง "เปรียบเทียบให้ตรงกับ KHD ทุกข้อ") — ฟังก์ชันล้วน
//   source = ประเภทแหล่งข้อมูล HDC / key_in (reports.data_source 'hdc' | 'excel' ↔ kpi_indicators.data_source)
//   active = สถานะเปิดใช้งานของปีงบ (report_fiscal_year_config.is_active → reports.is_active ↔ kpi_indicators_fy.is_active)
//   code   = รหัสตัวชี้วัด (reports.report_code ↔ kpi_indicators.kpi_indicators_code)
// KHD ไม่มีค่า = null (เทียบไม่ได้ ไม่นับต่าง ไม่มีค่าให้ใช้) | active: ตัวชี้วัดที่ไม่อยู่ในปีงบของระบบ = null (หัวข้อ "อยู่ในปีงบ" ดูแลแล้ว)

const KHD_FIELD_PARTS = ['source', 'active', 'code'];
const normSource = (v) => { const s = String(v ?? '').trim().toLowerCase(); return s === 'hdc' || s === 'excel' ? s : (s || null); };
const flagOf = (v) => (v === null || v === undefined || v === '' ? null : (Number(v) ? 1 : 0));
const codeOf = (v) => { const s = String(v ?? '').trim(); return s || null; };

/** ค่าเทียบของคู่ (khd = แถว reports, effectiveIsActive = ค่าของปีงบ, local = แถว kpi_indicators_fy) */
function compareKhdFields(khd, effectiveIsActive, local) {
    const khdSource = normSource(khd?.data_source), localSource = normSource(local?.data_source);
    const khdActive = flagOf(effectiveIsActive), localActive = flagOf(local?.is_active);
    const inYear = local?.in_year === undefined || Number(local.in_year) === 1;
    const khdCode = codeOf(khd?.report_code), localCode = codeOf(local?.kpi_indicators_code);
    return {
        khd_source: khdSource, local_source: localSource,
        source_match: khdSource === null ? null : khdSource === localSource,
        khd_active: khdActive, local_active: localActive,
        active_match: khdActive === null || !inYear ? null : khdActive === (localActive ?? 0),
        khd_report_code: khdCode, local_kpi_indicators_code: localCode,
        code_match: khdCode === null ? null : khdCode === localCode,
    };
}

/** ค่าที่ต้องเขียนเพื่อให้เท่ากับ KHD ของหัวข้อที่เลือก (เฉพาะที่ต่างจริง) → { set: {คอลัมน์: ค่า}, skipped: [ข้อความ] } */
function khdFieldsUpdate(khd, effectiveIsActive, local, parts) {
    const cmp = compareKhdFields(khd, effectiveIsActive, local), set = {}, skipped = [];
    if (parts.includes('source')) {
        if (cmp.source_match === false) set.data_source = cmp.khd_source; else if (cmp.source_match === null) skipped.push('KHD ไม่ได้ระบุประเภท HDC/key_in');
    }
    if (parts.includes('active')) {
        if (cmp.active_match === false) set.is_active = cmp.khd_active;
        else if (cmp.active_match === null) skipped.push(Number(local?.in_year) === 1 || local?.in_year === undefined ? 'KHD ไม่ได้ระบุสถานะเปิดใช้งาน' : 'ตัวชี้วัดไม่อยู่ในปีงบนี้ของระบบ');
    }
    if (parts.includes('code')) {
        if (cmp.code_match === false) set.kpi_indicators_code = cmp.khd_report_code; else if (cmp.code_match === null) skipped.push('KHD ไม่มีรหัสตัวชี้วัด');
    }
    return { set, skipped, cmp };
}

module.exports = { KHD_FIELD_PARTS, normSource, compareKhdFields, khdFieldsUpdate };
