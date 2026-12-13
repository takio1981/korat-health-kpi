// เส้นทาง: ตั้งค่า/ทดสอบ/ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออก (13 ธ.ค. 2569) — super_admin เท่านั้น (requireSuperAdminStrict)
// ไม่อยู่ใน PAGE_ACCESS_RULES | ข้อผิดพลาดจากปลายทาง = 502/422 (ห้าม 401 — interceptor หน้าจอจะออกจากระบบ)

const db = require('../db');
const { apiRouter } = require('../core/router');
const { authenticateToken, requireSuperAdminStrict } = require('../core/auth');
const src = require('../services/kpi-api-source');

function sendErr(res, e) {
    if (e && e.status) return res.status(e.status).json({ success: false, code: e.code, message: e.message });
    return res.status(500).json({ success: false, message: e && e.message });
}
const idOf = (req) => { const n = Number(req.params.id); return Number.isInteger(n) && n > 0 ? n : null; };
const log = (req, action, value) => db.query('INSERT INTO system_logs (user_id, action_type, table_name, new_value, ip_address) VALUES (?, ?, ?, ?, ?)',
    [req.user.userId, action, 'kpi_api_sources', JSON.stringify(value), req.ip]).catch(() => {});

apiRouter.get('/kpi-api-sources', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    try { res.json({ success: true, data: await src.listConfigs() }); } catch (e) { sendErr(res, e); }
});

apiRouter.get('/kpi-api-sources/:id', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try { res.json({ success: true, data: await src.getConfig(id), defaults: src.DEFAULT_MAP }); } catch (e) { sendErr(res, e); }
});

apiRouter.put('/kpi-api-sources/:id', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try {
        const data = await src.saveConfig(id, req.body || {}, req.user.userId);
        log(req, 'KPI_API_SOURCE_SAVE', { indicator_id: id, is_enabled: data.is_enabled, url: data.url, json_format: data.json_format, schedule: data.schedule_enabled ? `${data.days_of_week} ${data.time_of_day}` : null });
        res.json({ success: true, data, message: 'บันทึกการตั้งค่าแล้ว' });
    } catch (e) { sendErr(res, e); }
});

apiRouter.delete('/kpi-api-sources/:id', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try {
        const ok = await src.deleteConfig(id);
        if (ok) log(req, 'KPI_API_SOURCE_DELETE', { indicator_id: id });
        res.json({ success: true, deleted: ok, message: ok ? 'ลบการตั้งค่าแล้ว — ตัวชี้วัดนี้กลับไปส่งออกจากผลงานในระบบ' : 'ไม่มีการตั้งค่า' });
    } catch (e) { sendErr(res, e); }
});

// ทดสอบ: ดึงและแสดงตัวอย่าง ไม่เขียนตาราง — body.config = ค่าที่ยังไม่บันทึก (ไม่ส่ง = ค่าที่บันทึกไว้)
apiRouter.post('/kpi-api-sources/:id/preview', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try {
        const b = req.body || {};
        res.json({ success: true, data: await src.runApiSource(id, { year: b.year, config: b.config || null, dryRun: true, trigger: 'preview', userId: req.user.userId }) });
    } catch (e) { sendErr(res, e); }
});

// ดึงและเขียนตารางส่งออก (ใช้ค่าที่บันทึกไว้เท่านั้น — ต้องเปิดใช้งานแล้ว)
apiRouter.post('/kpi-api-sources/:id/run', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try {
        const cfg = await src.getConfig(id);
        if (!cfg) return res.status(404).json({ success: false, code: 'NOT_CONFIGURED', message: 'ยังไม่ได้ตั้งค่าการดึงผลงานจาก API' });
        if (!cfg.is_enabled) return res.status(400).json({ success: false, code: 'NOT_ENABLED', message: 'เปิดใช้งานการดึงจาก API ก่อน (การส่งออกปกติจะได้ไม่เขียนทับ)' });
        const out = await src.runApiSource(id, { year: (req.body || {}).year, trigger: 'manual', userId: req.user.userId });
        log(req, 'KPI_API_SOURCE_RUN', { indicator_id: id, table: out.table, years: out.years, inserted: out.inserted, updated: out.updated, unchanged: out.unchanged });
        res.json({ success: true, data: out });
    } catch (e) { sendErr(res, e); }
});

apiRouter.get('/kpi-api-sources/:id/logs', authenticateToken, requireSuperAdminStrict, async (req, res) => {
    const id = idOf(req); if (!id) return res.status(400).json({ success: false, message: 'รหัสตัวชี้วัดไม่ถูกต้อง' });
    try { res.json({ success: true, data: await src.listLogs(id, req.query.limit) }); } catch (e) { sendErr(res, e); }
});
