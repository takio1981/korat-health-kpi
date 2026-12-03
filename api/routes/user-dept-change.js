// เส้นทาง: คำขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลัก) (3 ธ.ค. 2569)
// ผู้ใช้/ผู้ดูแลทุกระดับ (ยกเว้น super_admin): ดู/ขอ/ยกเลิก (/my-dept-change, /dept-change-requests/:id/cancel)
// super_admin เท่านั้น: ดูคำขอ + อนุมัติ/ไม่อนุมัติ (/dept-change-requests...) — requireSuperAdminStrict (ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า) + ตรวจซ้ำใน service
// ไม่อยู่ใน PAGE_ACCESS_RULES (path ไม่ตรงกฎใด) | อนุมัติแล้วล้าง session ของผู้ใช้ (กลุ่มงานอยู่ใน token) → ต้องเข้าสู่ระบบใหม่

const db = require('../db');
const { apiRouter } = require('../core/router');
const { authenticateToken, requireSuperAdminStrict, _sessionCache } = require('../core/auth');
const dc = require('../services/user-dept-change');

function sendErr(res, e) {
    if (e && e.status) return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    return res.status(500).json({ success: false, message: e && e.message });
}
const log = (req, action, value) => db.query('INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
    [req.user.userId, action, 'user_dept_change_requests', JSON.stringify(value), req.ip]).catch(() => {});

// ---------- ผู้ใช้ / ผู้ดูแล (ขอเปลี่ยนกลุ่มงานของตนเอง) ----------
apiRouter.get('/my-dept-change', authenticateToken, async (req, res) => {
    try { res.json({ success: true, data: await dc.myRequests(req.user) }); } catch (e) { sendErr(res, e); }
});
apiRouter.post('/my-dept-change', authenticateToken, async (req, res) => {
    try {
        const b = req.body || {};
        const out = await dc.createRequest(req.user, { toDeptId: b.to_dept_id, reasons: b.reasons, note: b.note });
        log(req, 'DEPT_CHANGE_REQUEST', out);
        res.json({ success: true, data: out, message: 'ส่งคำขอเปลี่ยนกลุ่มงานแล้ว รอผู้ดูแลระบบสูงสุด (Super Admin) อนุมัติ' });
    } catch (e) { sendErr(res, e); }
});
apiRouter.post('/dept-change-requests/:id/cancel', authenticateToken, async (req, res) => {
    try {
        const out = await dc.cancelRequest(req.user, req.params.id);
        log(req, 'DEPT_CHANGE_CANCEL', { request_id: Number(req.params.id) });
        res.json({ success: true, data: out, message: 'ยกเลิกคำขอแล้ว' });
    } catch (e) { sendErr(res, e); }
});

// ---------- super_admin ----------
apiRouter.get('/dept-change-requests', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    try { res.json({ success: true, data: { requests: await dc.pendingList(req.user) } }); } catch (e) { sendErr(res, e); }
});
const decide = (approve) => async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, message: 'รหัสคำขอไม่ถูกต้อง' });
    try {
        const out = await dc.decideRequest(req.user, id, approve, (req.body || {}).note);
        if (approve) _sessionCache.delete(out.user_id);
        log(req, approve ? 'DEPT_CHANGE_APPROVE' : 'DEPT_CHANGE_REJECT', { request_id: id, ...out });
        res.json({ success: true, data: out, message: approve ? `อนุมัติแล้ว — กลุ่มงานเปลี่ยนเป็น "${out.to_dept_name}" (ผู้ใช้ต้องเข้าสู่ระบบใหม่)` : 'ไม่อนุมัติแล้ว' });
    } catch (e) { sendErr(res, e); }
};
apiRouter.post('/dept-change-requests/:id/approve', authenticateToken, requireSuperAdminStrict, decide(true));
apiRouter.post('/dept-change-requests/:id/reject', authenticateToken, requireSuperAdminStrict, decide(false));
