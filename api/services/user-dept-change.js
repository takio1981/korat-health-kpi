/**
 * คำขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลักของผู้ใช้ = users.dept_id) (3 ธ.ค. 2569)
 * ผู้ใช้สั่ง: ผู้ดูแลและผู้ใช้ทุกระดับ (ยกเว้น super_admin) ขอเปลี่ยนกลุ่มงานได้ — เลือกเหตุผลด้วย checkbox — super_admin เท่านั้นที่อนุมัติ
 *
 * ต่างจาก "กลุ่มงานเพิ่มเติม" (services/user-departments.js — ได้กลุ่มงานเพิ่มโดยคงกลุ่มงานหลัก): ที่นี่ = เปลี่ยนกลุ่มงานหลัก
 * อนุมัติแล้ว: users.dept_id เปลี่ยน + ล้าง active_session_id (กลุ่มงานอยู่ใน token → SESSION_ENDED ต้องเข้าสู่ระบบใหม่)
 *   + ลบแถวกลุ่มงานเพิ่มเติมของกลุ่มงานใหม่ (กลุ่มงานหลักไม่อยู่ในตารางนั้น)
 * ขอได้ครั้งละ 1 คำขอ (รออนุมัติ) | ผู้ตัดสิน = role === 'super_admin' เท่านั้น (ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า)
 */
const db = require('../db');
const { notifyRequestSubmitted, notifyRequestDecided } = require('./request-notify');   // E-mail / LINE / Telegram (8 ธ.ค. 2569)

/** เหตุผลที่เลือกได้ (checkbox) — frontend ใช้รายการเดียวกันจาก GET /my-dept-change (ไม่ hardcode ซ้ำ) */
const DEPT_CHANGE_REASONS = [
    { code: 'transfer', label: 'ย้ายสังกัด / โอนย้ายไปกลุ่มงานใหม่' },
    { code: 'reassigned', label: 'ได้รับมอบหมายงานใหม่ในกลุ่มงานอื่น' },
    { code: 'indicator_owner', label: 'เป็นผู้รับผิดชอบตัวชี้วัดของกลุ่มงานใหม่' },
    { code: 'restructure', label: 'โครงสร้างองค์กร / ชื่อกลุ่มงานเปลี่ยน' },
    { code: 'wrong_dept', label: 'เลือกกลุ่มงานผิดตอนลงทะเบียน' },
    { code: 'other', label: 'อื่น ๆ (ระบุรายละเอียด)' },
];
const REASON_CODES = DEPT_CHANGE_REASONS.map(r => r.code);
const reasonLabel = (code) => (DEPT_CHANGE_REASONS.find(r => r.code === code) || { label: code }).label;
const reasonsText = (csv) => String(csv || '').split(',').filter(Boolean).map(reasonLabel).join(', ');

const httpError = (status, code, message) => Object.assign(new Error(message), { status, code });
const fullName = (u) => u ? (`${u.firstname || ''} ${u.lastname || ''}`.trim() || u.username) + ` (${u.username})` : '';

async function loadUser(conn, id) {
    const [[u]] = await conn.query(
        `SELECT u.id, u.username, u.firstname, u.lastname, u.email, u.role, u.dept_id, u.hospcode, u.is_active, d.dept_name
         FROM users u LEFT JOIN departments d ON d.id = u.dept_id WHERE u.id = ?`, [id]);
    return u || null;
}
async function deptName(conn, id) {
    if (id == null) return null;
    const [[d]] = await conn.query('SELECT dept_name FROM departments WHERE id = ?', [id]);
    return d ? d.dept_name : null;
}
async function notify(userId, title, message, actorId) {
    await db.query("INSERT INTO notifications (user_id, type, title, message, created_by) VALUES (?, 'info', ?, ?, ?)",
        [userId, title, message, actorId || null]).catch(() => {});
}

/** ตรวจเหตุผลที่เลือก → { codes: string[], note } (ผิด = โยนข้อผิดพลาด 400) */
function normalizeReasons(reasons, note) {
    const list = [...new Set((Array.isArray(reasons) ? reasons : []).map(x => String(x || '').trim()).filter(Boolean))];
    if (!list.length) throw httpError(400, 'REASON_REQUIRED', 'กรุณาเลือกเหตุผลที่ขอเปลี่ยนกลุ่มงานอย่างน้อย 1 ข้อ');
    const bad = list.filter(c => !REASON_CODES.includes(c));
    if (bad.length) throw httpError(400, 'BAD_REASON', 'เหตุผลที่เลือกไม่ถูกต้อง');
    const n = String(note || '').trim().slice(0, 500);
    if (list.includes('other') && !n) throw httpError(400, 'NOTE_REQUIRED', 'กรุณาระบุรายละเอียดของเหตุผล "อื่น ๆ"');
    return { codes: list, note: n || null };
}

/** ข้อมูลหน้าจอ "ขอเปลี่ยนกลุ่มงาน" ของผู้ใช้ */
async function myRequests(user) {
    const me = await loadUser(db, user.userId);
    const role = me ? me.role : user.role;
    const eligible = !!me && role !== 'super_admin';
    let available = [];
    if (eligible) {
        const [all] = await db.query('SELECT id, dept_name FROM departments WHERE COALESCE(is_active, 1) = 1 ORDER BY dept_name');
        available = all.filter(d => me.dept_id == null || Number(d.id) !== Number(me.dept_id)).map(d => ({ id: Number(d.id), dept_name: d.dept_name }));
    }
    const [rows] = await db.query(
        `SELECT r.id, r.from_dept_id, r.to_dept_id, fd.dept_name AS from_dept_name, td.dept_name AS to_dept_name,
                r.reasons, r.request_note, r.status, r.decision_note, r.requested_at, r.decided_at
         FROM user_dept_change_requests r
         LEFT JOIN departments fd ON fd.id = r.from_dept_id LEFT JOIN departments td ON td.id = r.to_dept_id
         WHERE r.user_id = ? ORDER BY r.id DESC LIMIT 10`, [user.userId]);
    const mapped = rows.map(r => ({ ...r, reason_labels: String(r.reasons || '').split(',').filter(Boolean).map(reasonLabel) }));
    return {
        role, eligible,
        current: me && me.dept_id != null ? { dept_id: Number(me.dept_id), dept_name: me.dept_name } : null,
        available, reasons: DEPT_CHANGE_REASONS,
        pending: mapped.find(r => r.status === 'pending') || null,
        requests: mapped,
    };
}

/** ยื่นคำขอ (ขอเอง) → { id, from_dept_id, to_dept_id, approvers } */
async function createRequest(actor, { toDeptId, reasons, note }) {
    const me = await loadUser(db, actor.userId);
    if (!me) throw httpError(404, 'NOT_FOUND', 'ไม่พบผู้ใช้');
    if (me.role === 'super_admin') throw httpError(403, 'FORBIDDEN', 'บัญชีผู้ดูแลระบบสูงสุดไม่ใช้การขอเปลี่ยนกลุ่มงาน');
    const to = Number(toDeptId);
    if (!Number.isInteger(to) || to <= 0) throw httpError(400, 'BAD_DEPT', 'กรุณาเลือกกลุ่มงานที่ต้องการเปลี่ยนไป');
    const [[dept]] = await db.query('SELECT id, dept_name, COALESCE(is_active, 1) AS is_active FROM departments WHERE id = ?', [to]);
    if (!dept || !Number(dept.is_active)) throw httpError(400, 'BAD_DEPT', 'ไม่พบกลุ่มงานที่เลือก หรือกลุ่มงานถูกปิดใช้งาน');
    if (me.dept_id != null && Number(me.dept_id) === to) throw httpError(400, 'SAME_DEPT', 'ท่านอยู่ในกลุ่มงานนี้อยู่แล้ว');
    const { codes, note: n } = normalizeReasons(reasons, note);
    const [[pend]] = await db.query("SELECT id FROM user_dept_change_requests WHERE user_id = ? AND status = 'pending' LIMIT 1", [me.id]);
    if (pend) throw httpError(409, 'ALREADY_PENDING', 'มีคำขอเปลี่ยนกลุ่มงานที่รออนุมัติอยู่แล้ว — ยกเลิกคำขอเดิมก่อน');
    const [ins] = await db.query(
        'INSERT INTO user_dept_change_requests (user_id, from_dept_id, to_dept_id, reasons, request_note, status) VALUES (?, ?, ?, ?, ?, ?)',
        [me.id, me.dept_id, to, codes.join(','), n, 'pending']);
    const [admins] = await db.query("SELECT id FROM users WHERE role = 'super_admin' AND is_active = 1 AND id <> ?", [me.id]);
    for (const a of admins) {
        await notify(a.id, 'คำขอเปลี่ยนกลุ่มงาน',
            `${fullName(me)} ขอเปลี่ยนกลุ่มงานจาก "${me.dept_name || 'ไม่ระบุ'}" เป็น "${dept.dept_name}" — เหตุผล: ${reasonsText(codes.join(','))}${n ? ` (${n})` : ''} (พิจารณาที่หน้าจัดการผู้ใช้งาน)`, me.id);
    }
    // ช่องทางภายนอก (E-mail / LINE / Telegram) — ผู้อนุมัติ = super_admin → ช่องทางกลางของผู้ดูแล (ล้มเหลว = บันทึก log ไม่ทำให้การยื่นคำขอล้ม)
    await notifyRequestSubmitted({ kind: 'dept_change', requester: me, fromDept: me.dept_name, toDept: dept.dept_name, reasons: reasonsText(codes.join(',')), note: n });
    return { id: ins.insertId, user_id: me.id, from_dept_id: me.dept_id, to_dept_id: to, to_dept_name: dept.dept_name, approvers: admins.length };
}

/** ยกเลิกคำขอที่รออนุมัติ — เจ้าของคำขอเท่านั้น */
async function cancelRequest(actor, id) {
    const [r] = await db.query(
        "UPDATE user_dept_change_requests SET status = 'cancelled', decided_by = ?, decided_at = NOW() WHERE id = ? AND status = 'pending' AND user_id = ?",
        [actor.userId, Number(id), actor.userId]);
    if (!r.affectedRows) throw httpError(404, 'NOT_FOUND', 'ไม่พบคำขอที่ยกเลิกได้');
    return { cancelled: true };
}

/** คำขอรออนุมัติทั้งหมด — เฉพาะ super_admin (อื่น = ว่าง) */
async function pendingList(actor) {
    if (!actor || actor.role !== 'super_admin') return [];
    const [rows] = await db.query(
        `SELECT r.id, r.user_id, r.from_dept_id, r.to_dept_id, fd.dept_name AS from_dept_name, td.dept_name AS to_dept_name,
                r.reasons, r.request_note, r.requested_at, u.username, u.firstname, u.lastname, u.role, u.hospcode, u.dept_id AS current_dept_id
         FROM user_dept_change_requests r JOIN users u ON u.id = r.user_id
         LEFT JOIN departments fd ON fd.id = r.from_dept_id LEFT JOIN departments td ON td.id = r.to_dept_id
         WHERE r.status = 'pending' ORDER BY r.requested_at LIMIT 500`);
    return rows.map(r => ({ ...r, reason_labels: String(r.reasons || '').split(',').filter(Boolean).map(reasonLabel) }));
}

/** อนุมัติ/ไม่อนุมัติ — เฉพาะ super_admin → { user_id, from_dept_id, to_dept_id, to_dept_name, status } */
async function decideRequest(actor, id, approve, note) {
    if (!actor || actor.role !== 'super_admin') throw httpError(403, 'SUPER_ADMIN_ONLY', 'อนุมัติคำขอเปลี่ยนกลุ่มงานได้เฉพาะผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น');
    const n = String(note || '').trim().slice(0, 500) || null;
    if (!approve && !n) throw httpError(400, 'NOTE_REQUIRED', 'กรุณาระบุเหตุผลที่ไม่อนุมัติ');
    const conn = await db.getConnection();
    let r, target, toName;
    try {
        await conn.beginTransaction();
        [[r]] = await conn.query('SELECT * FROM user_dept_change_requests WHERE id = ? FOR UPDATE', [Number(id)]);
        if (!r) throw httpError(404, 'NOT_FOUND', 'ไม่พบคำขอ');
        if (r.status !== 'pending') throw httpError(409, 'NOT_PENDING', 'คำขอนี้ได้รับการพิจารณาแล้ว');
        if (Number(r.user_id) === Number(actor.userId)) throw httpError(403, 'CANNOT_DECIDE', 'พิจารณาคำขอที่ตนเองยื่นไม่ได้');
        target = await loadUser(conn, r.user_id);
        if (!target) throw httpError(404, 'NOT_FOUND', 'ไม่พบผู้ใช้');
        toName = await deptName(conn, r.to_dept_id);
        if (approve) {
            if (toName == null) throw httpError(409, 'DEPT_MISSING', 'กลุ่มงานปลายทางถูกลบไปแล้ว — ให้ผู้ใช้ยื่นคำขอใหม่');
            if (String(target.dept_id ?? '') !== String(r.from_dept_id ?? '')) {
                throw httpError(409, 'DEPT_CHANGED', 'กลุ่มงานของผู้ใช้ถูกเปลี่ยนไปแล้วหลังยื่นคำขอ — ให้ผู้ใช้ยื่นคำขอใหม่');
            }
        }
        await conn.query('UPDATE user_dept_change_requests SET status = ?, decided_by = ?, decided_at = NOW(), decision_note = ? WHERE id = ?',
            [approve ? 'approved' : 'rejected', actor.userId, n, r.id]);
        if (approve) {
            await conn.query('UPDATE users SET dept_id = ?, active_session_id = NULL WHERE id = ?', [r.to_dept_id, r.user_id]);
            // กลุ่มงานหลักไม่อยู่ในตารางกลุ่มงานเพิ่มเติม — ลบแถวของกลุ่มงานใหม่กันซ้ำซ้อน
            await conn.query('DELETE FROM user_departments WHERE user_id = ? AND dept_id = ?', [r.user_id, r.to_dept_id]).catch(() => {});
        }
        await conn.commit();
    } catch (e) {
        await conn.rollback().catch(() => {});
        throw e;
    } finally { conn.release(); }
    await notify(r.user_id, approve ? 'อนุมัติการเปลี่ยนกลุ่มงานแล้ว' : 'ไม่อนุมัติการเปลี่ยนกลุ่มงาน',
        approve ? `กลุ่มงานของท่านเปลี่ยนเป็น "${toName}" แล้ว — กรุณาเข้าสู่ระบบใหม่เพื่อใช้งานตามกลุ่มงานใหม่`
            : `คำขอเปลี่ยนกลุ่มงานเป็น "${toName || '-'}" ไม่ได้รับอนุมัติ — เหตุผล: ${n}`, actor.userId);
    await notifyRequestDecided({ kind: 'dept_change', requester: target, approved: !!approve, toDept: toName, note: n });   // LINE ส่วนตัว + อีเมลของผู้ขอ
    return { user_id: Number(r.user_id), from_dept_id: r.from_dept_id, to_dept_id: Number(r.to_dept_id), to_dept_name: toName, status: approve ? 'approved' : 'rejected' };
}

module.exports = { DEPT_CHANGE_REASONS, REASON_CODES, reasonLabel, reasonsText, normalizeReasons, myRequests, createRequest, cancelRequest, pendingList, decideRequest };
