// รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569) — ส่วนที่ใช้ร่วมของ backend
//   - checkValueFormatInput(): ตรวจค่าที่ส่งมาตอนบันทึกตัวชี้วัด/ข้อย่อย/กิจกรรม (รูปแบบ + การตั้งค่าที่ใช้ร่วมกันไม่ได้)
//   - valueFormatError(): ตรวจค่าผลงาน/เป้าหมายที่กรอกว่าอยู่ในตัวเลือก (ใช้ใน /update-kpi, /sub-results/upsert, /hierarchy-results/save)
//   - applyChoiceToSummary(): ร้อยละ/ผ่านของตัวชี้วัดที่ผลงานเป็นตัวเลือก → kpi_summary.manual_pct ('100' ผ่าน / '0' ไม่ผ่าน)
//     → targetHasSql/targetPassSql (core/sql.js) นับผ่านด้วย manual_pct ทุกจุดที่อ่าน kpi_summary โดยไม่ต้องแก้ SQL
const vfm = require('../kpi-value-format');

const MONTHS = ['oct', 'nov', 'dece', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep'];

// value = ค่าที่จะเก็บ (JSON string | null) — undefined = ไม่ได้ส่งมา (ไม่เปลี่ยน)
// cur = ค่าปัจจุบันของแถว (ใช้ตรวจร่วมกับช่องที่ไม่ได้ส่งมา) | kind = 'indicator' | 'sub' | 'activity'
function checkValueFormatInput(body, cur, kind = 'indicator') {
    const b = body || {}, c = cur || {};
    const has = (k) => b[k] !== undefined;
    let vf;
    if (has('value_format')) {
        const r = vfm.normalizeValueFormat(b.value_format);
        if (r.error) return { error: 'รูปแบบการกรอก: ' + r.error };
        vf = r.value;
    } else {
        vf = vfm.parseValueFormat(c.value_format);
    }
    const eff = (k) => (has(k) ? b[k] : c[k]);
    const on = (v) => v === true || Number(v) === 1;
    if (vf && vf.result) {
        if (kind === 'indicator') {
            if (String(eff('result_formula') || '').trim()) return { error: 'ผลงานแบบตัวเลือกใช้ร่วมกับสูตรคำนวณผลงานไม่ได้' };
            if (on(eff('is_cumulative'))) return { error: 'ผลงานแบบตัวเลือกใช้ร่วมกับตัวชี้วัดสะสมไม่ได้' };
            if (on(eff('result_manual')) || on(eff('pct_manual'))) return { error: 'ผลงานแบบตัวเลือกใช้ร่วมกับผลงาน/ร้อยละแบบกรอกเองไม่ได้' };
            if (['month_sum', 'month_avg'].includes(String(eff('quarter_mode') || ''))) return { error: 'ผลงานแบบตัวเลือกใช้ค่าไตรมาสแบบรวม/เฉลี่ยไม่ได้' };
        }
        if (kind === 'activity' && String(eff('value_type') || 'number') === 'check') return { error: 'กิจกรรมแบบทำแล้ว/ยังไม่ทำ ไม่ต้องตั้งผลงานแบบตัวเลือก' };
    }
    if (vf && vf.target && kind === 'indicator' && String(eff('target_monthly') || '') === 'cumulative') {
        return { error: 'เป้าหมายแบบตัวเลือกใช้เป้าหมายรายเดือนแบบสะสมไม่ได้' };
    }
    // ค่าตั้งต้นของเป้าหมาย/เกณฑ์ต้องอยู่ในตัวเลือก
    if (vf && vf.target && !vfm.isValidFieldValue(vf, 'target', eff('target_percentage'))) return { error: `เป้าหมาย "${eff('target_percentage')}" ไม่อยู่ในตัวเลือก (${vf.target.options.join(' / ')})` };
    if (vf && vf.criterion && kind === 'indicator' && !vfm.isValidFieldValue(vf, 'criterion', eff('criterion'))) return { error: `เกณฑ์ "${eff('criterion')}" ไม่อยู่ในตัวเลือก (${vf.criterion.options.join(' / ')})` };
    return { error: null, value: has('value_format') ? (vf ? JSON.stringify(vf) : null) : undefined, format: vf };
}

// ค่าที่กรอกไม่อยู่ในตัวเลือก → ข้อความผิดพลาด | ถูกต้อง = null
function valueFormatError(vf, field, v, label) {
    if (vfm.isValidFieldValue(vf, field, v)) return null;
    const opts = vfm.fieldOptions(vf, field) || [];
    return `${label || (field === 'target' ? 'เป้าหมาย' : 'ผลงาน')} "${String(v).trim()}" ไม่อยู่ในตัวเลือก (${opts.join(' / ')})`;
}

// Map indicator_id → รูปแบบการกรอก (เฉพาะตัวที่ตั้งไว้) — table = kpi_indicators | kpi_sub_indicators | kpi_sub_activities
async function loadValueFormats(conn, ids, table = 'kpi_indicators') {
    const map = new Map();
    const list = [...new Set((ids || []).map(Number).filter(Boolean))];
    if (!list.length || !['kpi_indicators', 'kpi_sub_indicators', 'kpi_sub_activities'].includes(table)) return map;
    const [rows] = await conn.query(`SELECT id, value_format FROM ${table} WHERE id IN (?) AND value_format IS NOT NULL`, [list]);
    for (const r of rows) {
        const vf = vfm.parseValueFormat(r.value_format);
        if (vf) map.set(Number(r.id), vf);
    }
    return map;
}

// เขียนร้อยละ/ผ่านของตัวชี้วัดที่ผลงานเป็นตัวเลือกลงตารางสรุป — เรียกหลัง applyManualToSummary เสมอ
// (ขั้นนั้นล้าง manual_pct ของตัวชี้วัดที่ไม่ได้กรอกร้อยละเองเป็น NULL)
async function applyChoiceToSummary(conn, opts = {}) {
    const where = ['result_choice = 1'];
    const params = [];
    if (opts.indicatorId) { where.push('id = ?'); params.push(opts.indicatorId); }
    const [inds] = await conn.query(`SELECT id, value_format FROM kpi_indicators WHERE ${where.join(' AND ')}`, params);
    let updated = 0;
    for (const ind of inds) {
        const vf = vfm.parseValueFormat(ind.value_format);
        if (!vf || !vf.result) continue;
        const sp = [ind.id];
        let yw = '';
        if (opts.yearBh) { yw = 'AND year_bh = ?'; sp.push(opts.yearBh); }
        const [rows] = await conn.query(`SELECT id, ${MONTHS.join(', ')} FROM kpi_summary WHERE indicator_id = ? ${yw}`, sp);
        for (const r of rows) {
            const ev = vfm.evaluateChoiceResult(vf, MONTHS.map(m => r[m]));
            // ยังไม่กรอกผลงาน = ไม่ผ่าน (ผู้ใช้เลือก — หน่วยบริการที่ต้องกรอกทุกแห่งอยู่ในตัวหาร)
            await conn.query('UPDATE kpi_summary SET manual_pct = ? WHERE id = ?', [ev.pass ? '100' : '0', r.id]);
            updated++;
        }
    }
    return updated;
}

module.exports = { checkValueFormatInput, valueFormatError, loadValueFormats, applyChoiceToSummary };
