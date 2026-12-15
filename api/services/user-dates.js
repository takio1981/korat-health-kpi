/**
 * วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569 — ผู้ใช้สั่ง)
 *   - เก็บใน users.registered_at / users.approved_at (DATETIME เวลาไทย — ผู้ใช้เลือกเพิ่มคอลัมน์ใน users จึงถูกส่งขึ้น KHD ตอน Sync ด้วย)
 *   - ผู้ใช้เดิมที่ไม่มีหลักฐาน = NULL ("ไม่มีข้อมูล") — ห้ามเดาวันที่ (ผู้ใช้เลือก)
 *   - backfillUserDates() เติมจากหลักฐานจริงเท่านั้น: user_registrations, system_logs (ชื่อผู้ใช้ใน log ต้องตรง — กันรหัสผู้ใช้ที่ถูกใช้ซ้ำ)
 *   - ตัวกรองช่วงวันที่ (สถิติผู้ใช้งาน): parseUserDateFilter() + userDateClause() — ความหมายเดียวกับ frontend shared/user-dates.ts inUserDateRange()
 */

const DATE_COLS = { registered: 'u.registered_at', approved: 'u.approved_at' };
const YMD = /^\d{4}-\d{2}-\d{2}$/;

function validYmd(s) {
    if (!YMD.test(s)) return false;
    const [y, m, d] = s.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    return y >= 2000 && y <= 2200 && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/**
 * อ่านตัวกรองจาก query: date_field = registered | approved, date_from / date_to = YYYY-MM-DD (ค.ศ., รวมวันปลายทั้ง 2 ข้าง)
 * คืน null = ไม่กรอง | { error } = ค่าผิด | { field, from, to }
 */
function parseUserDateFilter(q = {}) {
    const field = String(q.date_field || '').trim();
    const from = String(q.date_from || '').trim();
    const to = String(q.date_to || '').trim();
    if (!field && !from && !to) return null;
    if (!Object.prototype.hasOwnProperty.call(DATE_COLS, field)) return { error: 'ชนิดวันที่ต้องเป็น registered หรือ approved' };
    if (!from && !to) return null;
    if (from && !validYmd(from)) return { error: 'วันที่เริ่มต้นไม่ถูกต้อง (YYYY-MM-DD)' };
    if (to && !validYmd(to)) return { error: 'วันที่สิ้นสุดไม่ถูกต้อง (YYYY-MM-DD)' };
    if (from && to && from > to) return { error: 'วันที่เริ่มต้นต้องไม่หลังวันที่สิ้นสุด' };
    return { field, from: from || null, to: to || null };
}

/** เงื่อนไข SQL (ต่อด้วย AND) — ผู้ใช้ที่ไม่มีวันที่ของชนิดนั้นไม่ผ่านตัวกรอง */
function userDateClause(f) {
    if (!f) return { sql: '', params: [] };
    const col = DATE_COLS[f.field];
    let sql = ` AND ${col} IS NOT NULL`;
    const params = [];
    if (f.from) { sql += ` AND ${col} >= ?`; params.push(`${f.from} 00:00:00`); }
    if (f.to) { sql += ` AND ${col} < DATE_ADD(?, INTERVAL 1 DAY)`; params.push(`${f.to} 00:00:00`); }
    return { sql, params };
}

/** สถิติระยะเวลารออนุมัติ (นาที) — ฟังก์ชันล้วน | rows = [{ minutes, instant }] instant = สร้างพร้อมอนุมัติ (ไม่นับในค่าเฉลี่ย) */
function waitStats(rows, pendingRows = []) {
    const mins = [];
    let instant = 0;
    for (const r of rows || []) {
        const m = Number(r.minutes);
        if (!Number.isFinite(m) || m < 0) continue;
        if (Number(r.instant) === 1) { instant++; continue; }
        mins.push(m);
    }
    mins.sort((a, b) => a - b);
    const n = mins.length;
    const median = n === 0 ? null : (n % 2 ? mins[(n - 1) / 2] : Math.round((mins[n / 2 - 1] + mins[n / 2]) / 2));
    const pend = (pendingRows || []).map(r => Number(r.minutes)).filter(m => Number.isFinite(m) && m >= 0);
    return {
        count: n,
        avg_min: n ? Math.round(mins.reduce((s, m) => s + m, 0) / n) : null,
        median_min: median,
        max_min: n ? mins[n - 1] : null,
        min_min: n ? mins[0] : null,
        instant,
        pending_count: pend.length,
        pending_oldest_min: pend.length ? Math.max(...pend) : null,
    };
}

/**
 * เติมวันที่จากหลักฐานจริง (เฉพาะช่องที่ยังว่าง — รันซ้ำได้ทุกครั้งที่เริ่มระบบ ผลเท่าเดิม)
 *   ลงทะเบียน: user_registrations.registered_at → system_logs INSERT ตาราง users (ชื่อผู้ใช้ใน new_value ตรง)
 *   อนุมัติ:   user_registrations.auto_approved_at → system_logs APPROVE_USER/AUTO_APPROVE_USER
 *              → ผู้ใช้ที่ super_admin สร้างแบบอนุมัติทันที (log INSERT โดย actor = approved_by และไม่มี log อนุมัติ)
 */
async function backfillUserDates(db) {
    const out = { registered: 0, approved: 0 };
    const logUser = "JSON_UNQUOTE(JSON_EXTRACT(s.new_value, '$.username'))";
    const run = async (sql, key) => {
        const [r] = await db.query(sql);
        out[key] += r.affectedRows || 0;
    };
    await run(`UPDATE users u JOIN user_registrations r ON r.user_id = u.id
               SET u.registered_at = r.registered_at WHERE u.registered_at IS NULL`, 'registered');
    await run(`UPDATE users u JOIN (
                   SELECT s.record_id, ${logUser} AS un, MIN(s.created_at) AS t FROM system_logs s
                    WHERE s.table_name = 'users' AND s.action_type = 'INSERT' AND s.record_id IS NOT NULL AND JSON_VALID(s.new_value)
                    GROUP BY s.record_id, un
               ) x ON x.record_id = u.id AND BINARY x.un = BINARY u.username
               SET u.registered_at = x.t WHERE u.registered_at IS NULL`, 'registered');
    await run(`UPDATE users u JOIN user_registrations r ON r.user_id = u.id
               SET u.approved_at = r.auto_approved_at
               WHERE u.approved_at IS NULL AND u.is_approved = 1 AND r.auto_approved_at IS NOT NULL`, 'approved');
    await run(`UPDATE users u JOIN (
                   SELECT s.record_id, ${logUser} AS un, MIN(s.created_at) AS t FROM system_logs s
                    WHERE s.table_name = 'users' AND s.action_type IN ('APPROVE_USER', 'AUTO_APPROVE_USER') AND s.record_id IS NOT NULL AND JSON_VALID(s.new_value)
                    GROUP BY s.record_id, un
               ) x ON x.record_id = u.id AND BINARY x.un = BINARY u.username
               SET u.approved_at = x.t WHERE u.approved_at IS NULL AND u.is_approved = 1`, 'approved');
    await run(`UPDATE users u JOIN (
                   SELECT s.record_id, s.user_id AS actor, ${logUser} AS un, MIN(s.created_at) AS t FROM system_logs s
                    WHERE s.table_name = 'users' AND s.action_type = 'INSERT' AND s.record_id IS NOT NULL AND s.user_id IS NOT NULL AND JSON_VALID(s.new_value)
                    GROUP BY s.record_id, actor, un
               ) x ON x.record_id = u.id AND BINARY x.un = BINARY u.username AND x.actor = u.approved_by AND x.actor <> u.id
               SET u.approved_at = x.t
               WHERE u.approved_at IS NULL AND u.is_approved = 1
                 AND NOT EXISTS (SELECT 1 FROM system_logs s2 WHERE s2.table_name = 'users' AND s2.record_id = u.id
                                  AND s2.action_type IN ('APPROVE_USER', 'AUTO_APPROVE_USER'))`, 'approved');
    return out;
}

module.exports = { DATE_COLS, parseUserDateFilter, userDateClause, waitStats, backfillUserDates, validYmd };
