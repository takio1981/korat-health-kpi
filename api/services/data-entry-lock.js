/**
 * สถานะ "ปิดการคีย์ข้อมูล" ของระบบ (ตั้งค่าที่หน้าตั้งค่าระบบ) — ย้ายจาก routes/indicators.js (22 พ.ย. 2569)
 * ใช้ร่วม: บันทึกผลงานหลัก (/update-kpi), ข้อย่อย/กิจกรรม, แบบฟอร์มรายเดือน — ผู้ดูแล (ROLE_ADMIN_ALL) ไม่ถูกปิด
 * เทียบวันที่ตามเวลาไทย (เดิมใช้ UTC — ช่วง 00:00–07:00 น. นับเป็นวันก่อนหน้า)
 *
 * 20 ธ.ค. 2569: GET /data-entry-lock (หน้าจอใช้ซ่อนปุ่ม "เพิ่ม"/"แก้ไข") ใช้ computeDataEntryLock() ตัวเดียวกับด่านบันทึก
 * — เดิม route คำนวณเองด้วยวันที่ UTC → ช่วง 00:00–07:00 น. หน้าจอกับด่านบันทึกตัดสินคนละวัน
 */
const db = require('../db');
const { thaiDateKey } = require('../core/fiscal-year');

const LOCK_KEYS = ['data_entry_locked', 'data_entry_lock_start', 'data_entry_lock_end', 'data_entry_lock_days', 'target_edit_locked'];

/** วันที่ 'YYYY-MM-DD' + n วัน (คำนวณแบบ UTC ล้วน — ไม่ขึ้นกับ timezone ของเครื่อง) */
function addDaysKey(dateKey, n) {
    const d = new Date(dateKey + 'T00:00:00Z');
    if (isNaN(d.getTime())) return '';
    d.setUTCDate(d.getUTCDate() + n);
    return d.toISOString().slice(0, 10);
}

/** ฟังก์ชันล้วน: settings = { setting_key: setting_value } → สถานะปิดการคีย์ ณ เวลา now (วันที่ตามเวลาไทย) */
function computeDataEntryLock(settings, now = new Date()) {
    const st = settings || {};
    const manualLock = st.data_entry_locked === 'true';
    const startDate = st.data_entry_lock_start || '';
    const endDate = st.data_entry_lock_end || '';
    const lockDays = parseInt(st.data_entry_lock_days) || 0;
    // คำนวณวันสิ้นสุดจากจำนวนวัน (ถ้ามี startDate + lockDays > 0)
    const effectiveEnd = (startDate && lockDays > 0) ? addDaysKey(startDate, lockDays) : endDate;
    const today = thaiDateKey(now);
    // !! บังคับเป็น boolean — เดิมถ้าไม่ได้ตั้ง startDate ได้ '' แทน false → หน้าบันทึกผลงานเกิด NG0100
    const inDateRange = !!(startDate && effectiveEnd && today >= startDate && today <= effectiveEnd);
    let lockReason = '';
    if (manualLock) lockReason = 'ล็อคโดย Admin';
    else if (inDateRange) lockReason = `ล็อคตามช่วงวันที่ ${startDate} - ${effectiveEnd}`;
    return {
        data_entry_locked: manualLock,
        data_entry_lock_start: startDate,
        data_entry_lock_end: endDate,
        data_entry_lock_days: lockDays,
        effective_end: effectiveEnd,
        is_locked: manualLock || inDateRange,
        lock_reason: lockReason,
        target_edit_locked: st.target_edit_locked === 'true',
    };
}

async function loadDataEntryLock(now = new Date()) {
    const [rows] = await db.query('SELECT setting_key, setting_value FROM system_settings WHERE setting_key IN (?)', [LOCK_KEYS]);
    const st = {};
    for (const r of rows) st[r.setting_key] = r.setting_value;
    return computeDataEntryLock(st, now);
}

async function getDataEntryLockState(now = new Date()) {
    return (await loadDataEntryLock(now)).is_locked;
}

const DATA_ENTRY_LOCKED_MESSAGE = 'ระบบปิดการบันทึกข้อมูลชั่วคราว กรุณาติดต่อผู้ดูแลระบบ';

module.exports = { getDataEntryLockState, loadDataEntryLock, computeDataEntryLock, DATA_ENTRY_LOCKED_MESSAGE };
