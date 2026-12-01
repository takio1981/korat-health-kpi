// ขอบเขตการมองเห็นแจ้งเตือนในระบบ (local) — แยกตามสิทธิ์ กลุ่มงาน และหน่วยบริการ (1 ธ.ค. 2569 — ผู้ใช้สั่ง)
//
// ผู้ใช้เลือก: (1) หน่วยงาน = กลุ่มงาน (departments) (2) แจ้งเตือนระดับหน่วยบริการ (อนุมัติ/ส่งคืน/ผลอุทธรณ์) ถึงผู้ใช้ของหน่วยบริการนั้น
//   ที่กลุ่มงาน (หลัก + เพิ่มเติม) ตรงกับตัวชี้วัด — ผู้ดูแลระดับพื้นที่ (admin_hos/admin_sso/admin_cup) เห็นทุกกลุ่มงานของหน่วยบริการตัวเอง
//   (3) อ่านแล้วแยกรายคน (4) ใช้กติกาใหม่เฉพาะแจ้งเตือนใหม่
//
// notifications.scope_v: 0 = แจ้งเตือนเดิม (ก่อน 1 ธ.ค. 2569 — มองเห็น/อ่านแบบเดิม: ทุกคนในหน่วยบริการเดียวกัน, อ่านแล้วใช้ร่วมกัน)
//                        1 = กติกาใหม่ (ค่าตั้งต้นของคอลัมน์ — แถวที่ INSERT ใหม่ทุกจุดได้ค่านี้เอง)
//   - user_id มีค่า = เฉพาะผู้ใช้คนนั้น (เดิมแจ้งเตือนถึงผู้ดูแลที่มี hospcode ด้วย ผู้ใช้ทุกคนในหน่วยบริการนั้นเห็น)
//   - user_id ว่าง + hospcode = ผู้ใช้ของหน่วยบริการนั้น (ไม่รวม super_admin) + ตรงกลุ่มงาน notifications.dept_id สำหรับ role ใน ROLE_SCOPE_OWN_DEPT
//   - user_id ว่าง + hospcode ว่าง = ทุกคน
//   - อ่านแล้วของแถวระดับหน่วยบริการ/ทุกคน = notification_reads (รายคน) | แถวรายบุคคล = notifications.is_read

const { ROLE_SCOPE_OWN_DEPT, deptIdsOf } = require('../core/access');

// เงื่อนไข SQL ของแถว v1 ระดับหน่วยบริการที่ผู้ใช้เห็น (alias n)
function sharedV1Clause(user) {
    if (!user || user.role === 'super_admin' || !user.hospcode) return { sql: '0', params: [] };
    const depts = ROLE_SCOPE_OWN_DEPT.includes(user.role) ? deptIdsOf(user) : [];
    if (depts.length) {
        return { sql: '(n.hospcode = ? AND (n.dept_id IS NULL OR n.dept_id IN (?)))', params: [user.hospcode, depts] };
    }
    return { sql: 'n.hospcode = ?', params: [user.hospcode] };
}

/**
 * เงื่อนไขการมองเห็น (alias n) — { sql, params }
 */
function notificationVisibility(user) {
    const uid = user ? user.userId : null;
    const hos = user ? (user.hospcode || null) : null;
    const shared = sharedV1Clause(user);
    return {
        sql: `((n.scope_v = 0 AND (n.user_id = ? OR n.hospcode = ? OR (n.user_id IS NULL AND n.hospcode IS NULL)))
               OR (n.scope_v = 1 AND (n.user_id = ?
                    OR (n.user_id IS NULL AND (n.hospcode IS NULL OR ${shared.sql})))))`,
        params: [uid, hos, uid, ...shared.params],
    };
}

/**
 * นิพจน์ "อ่านแล้ว" ของผู้ใช้ (alias n) — แถวที่ใช้ร่วมของกติกาใหม่อ่านจาก notification_reads
 */
function notificationReadExpr(user) {
    return {
        sql: `(CASE WHEN n.scope_v = 1 AND n.user_id IS NULL
                    THEN EXISTS (SELECT 1 FROM notification_reads nr WHERE nr.notification_id = n.id AND nr.user_id = ?)
                    ELSE n.is_read = 1 END)`,
        params: [user ? user.userId : null],
    };
}

/**
 * ทำเครื่องหมายอ่านแล้ว — ids = null คือทั้งหมดที่ผู้ใช้เห็น
 * คืนรายการแจ้งเตือนส่งคืนแก้ไข (reject) ที่เพิ่งถูกอ่าน — ใช้เปลี่ยนสถานะ Rejected → Resubmit
 * (เฉพาะแถวที่ผู้ใช้มองเห็นจริง — เดิมส่ง id ของแจ้งเตือนใดก็ได้มาเปลี่ยนสถานะผลงานของหน่วยบริการอื่นได้)
 */
async function markNotificationsRead(conn, user, ids) {
    const vis = notificationVisibility(user);
    const rd = notificationReadExpr(user);
    const idSql = ids ? ' AND n.id IN (?)' : '';
    const idParams = ids ? [ids] : [];
    const [rows] = await conn.query(
        `SELECT n.id, n.type, n.user_id, n.scope_v, n.indicator_id, n.year_bh, n.hospcode
           FROM notifications n
          WHERE ${vis.sql} AND NOT ${rd.sql}${idSql}`,
        [...vis.params, ...rd.params, ...idParams]
    );
    if (!rows.length) return { marked: 0, rejects: [] };
    const sharedIds = rows.filter(r => r.scope_v === 1 && r.user_id == null).map(r => r.id);
    const ownIds = rows.filter(r => !(r.scope_v === 1 && r.user_id == null)).map(r => r.id);
    if (ownIds.length) await conn.query('UPDATE notifications SET is_read = 1 WHERE id IN (?)', [ownIds]);
    if (sharedIds.length) {
        await conn.query('INSERT IGNORE INTO notification_reads (notification_id, user_id) VALUES ?',
            [sharedIds.map(id => [id, user.userId])]);
    }
    const rejects = rows.filter(r => r.type === 'reject' && r.indicator_id && r.year_bh && r.hospcode)
        .map(r => ({ indicator_id: r.indicator_id, year_bh: r.year_bh, hospcode: r.hospcode }));
    return { marked: rows.length, rejects };
}

module.exports = { notificationVisibility, notificationReadExpr, markNotificationsRead, sharedV1Clause };
