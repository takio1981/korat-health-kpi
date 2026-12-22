/**
 * เวลา + ผู้ทำรายการของแต่ละช่องผลงาน (22 ธ.ค. 2569 — ผู้ใช้สั่ง: รายงานสรุปการบันทึกผลงานกรองตามวันที่บันทึก)
 * คอลัมน์ในตารางผลงานหลัก/ข้อย่อย/กิจกรรม (kpi_results, kpi_sub_results, kpi_activity_results):
 *   recorded_at/by  = บันทึกผลงานครั้งล่าสุดที่ "ค่าผลงานเปลี่ยน" (ค่าเท่าเดิม = คงเวลาเดิม; ผลงานว่าง = NULL)
 *   approved_at/by  = อนุมัติครั้งล่าสุด | rejected_at/by = ส่งกลับแก้ไขครั้งล่าสุด | unlocked_at/by = ปลดล็อคครั้งล่าสุด
 * ⚠️ created_at ของ 3 ตารางนี้เป็น ON UPDATE CURRENT_TIMESTAMP (เปลี่ยนเองทุกครั้งที่แถวถูกแก้ รวมตอนอนุมัติ) — ห้ามใช้เป็นเวลาบันทึก
 * เส้นทางที่ลบ-เขียนแถวใหม่ (/update-kpi, POST /dynamic-data) ต้องส่งต่อค่าเหล่านี้จากแถวเดิมด้วย carryStamps()
 */

const STAMP_COLS = ['recorded_at', 'recorded_by', 'approved_at', 'approved_by', 'rejected_at', 'rejected_by', 'unlocked_at', 'unlocked_by'];
const EVENT_KINDS = new Set(['approved', 'rejected', 'unlocked']);

/** คอลัมน์ที่ต้องอ่านจากแถวเดิม (DATETIME เป็นข้อความ — ไม่ให้ timezone ของ Node เลื่อนค่า) */
function stampSelectSql(alias) {
    const p = alias ? alias + '.' : '';
    return STAMP_COLS.map(c => c.endsWith('_at')
        ? `DATE_FORMAT(${p}${c}, '%Y-%m-%d %H:%i:%s') AS ${c}`
        : `${p}${c} AS ${c}`).join(', ');
}

const blank = (v) => v === undefined || v === null || String(v).trim() === '';
const same = (a, b) => String(a ?? '').trim() === String(b ?? '').trim();

/**
 * ค่าของ STAMP_COLS (เรียงตาม STAMP_COLS) สำหรับแถวที่เขียนใหม่ — ฟังก์ชันล้วน
 * old = แถวเดิมของเดือนนั้น (หรือ null), newActual = ผลงานที่จะบันทึก, userId = ผู้บันทึก, now = 'YYYY-MM-DD HH:mm:ss' (เวลาฐานข้อมูล)
 */
function carryStamps(old, newActual, userId, now) {
    const o = old || {};
    let recAt = null, recBy = null;
    if (!blank(newActual)) {
        if (old && same(o.actual_value, newActual) && o.recorded_at) { recAt = o.recorded_at; recBy = o.recorded_by ?? null; }
        else { recAt = now; recBy = userId ?? null; }
    }
    return [recAt, recBy, o.approved_at || null, o.approved_by ?? null, o.rejected_at || null, o.rejected_by ?? null, o.unlocked_at || null, o.unlocked_by ?? null];
}

/**
 * ส่วน SET ของเหตุการณ์ (อนุมัติ/ส่งกลับ/ปลดล็อค) — ใส่ userId เป็นพารามิเตอร์ 1 ตัวตรงตำแหน่งนี้
 * onlyLocked = ตั้งเฉพาะแถวที่ล็อคอยู่ (ปลดล็อคที่ WHERE ไม่กรอง is_locked) — ⚠️ ต้องวาง "ก่อน" is_locked = 0 ใน SET (ประเมินซ้ายไปขวา)
 */
function eventSetSql(kind, alias, onlyLocked = false) {
    if (!EVENT_KINDS.has(kind)) throw new Error('unknown stamp kind: ' + kind);
    const p = alias ? alias + '.' : '';
    if (onlyLocked) return `${p}${kind}_by = IF(${p}is_locked = 1, ?, ${p}${kind}_by), ${p}${kind}_at = IF(${p}is_locked = 1, NOW(), ${p}${kind}_at)`;
    return `${p}${kind}_at = NOW(), ${p}${kind}_by = ?`;
}

/** เวลาปัจจุบันของฐานข้อมูล (ใช้ร่วมทุกแถวในคำขอเดียว) */
async function dbNow(conn) {
    const [[r]] = await conn.query("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d %H:%i:%s') AS now");
    return r.now;
}

/**
 * ส่วน ON DUPLICATE KEY UPDATE ของข้อย่อย/กิจกรรม: เวลา/ผู้บันทึกเปลี่ยนเฉพาะเมื่อผลงานเปลี่ยน
 * ต้องอยู่ "ก่อน" actual_value = VALUES(actual_value) (MariaDB/MySQL ประเมิน SET จากซ้ายไปขวา)
 */
const UPSERT_RECORDED_SQL =
    "recorded_at = IF(IFNULL(TRIM(actual_value), '') = IFNULL(TRIM(VALUES(actual_value)), ''), recorded_at, VALUES(recorded_at)), " +
    "recorded_by = IF(IFNULL(TRIM(actual_value), '') = IFNULL(TRIM(VALUES(actual_value)), ''), recorded_by, VALUES(recorded_by))";

/** [recorded_at, recorded_by] ของแถวใหม่ (ข้อย่อย/กิจกรรม) */
function recordedPair(actual, userId, now) {
    return blank(actual) ? [null, null] : [now, userId ?? null];
}

/**
 * ตั้งเวลาบันทึกของผลงานเดิม (ครั้งเดียวตอน deploy — เฉพาะช่องที่มีผลงานและยังไม่มี recorded_at)
 * ข้อมูลจริง 22 ธ.ค. 2569 ยังไม่เคยอนุมัติ/ส่งกลับ → created_at = เวลาบันทึกครั้งล่าสุดของคู่ (ผู้ใช้เลือก: คัดลอกจาก created_at + user_id)
 */
async function backfillRecordStamps(db) {
    const out = {};
    for (const t of ['kpi_results', 'kpi_sub_results', 'kpi_activity_results']) {
        const [r] = await db.query(
            `UPDATE ${t} SET recorded_at = created_at, recorded_by = user_id, created_at = created_at
             WHERE recorded_at IS NULL AND NULLIF(TRIM(actual_value), '') IS NOT NULL`);
        out[t] = r.affectedRows;
    }
    return out;
}

module.exports = { STAMP_COLS, stampSelectSql, carryStamps, eventSetSql, dbNow, UPSERT_RECORDED_SQL, recordedPair, backfillRecordStamps };
