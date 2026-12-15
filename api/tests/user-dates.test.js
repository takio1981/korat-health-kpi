/**
 * วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569)
 *   - บันทึกเมื่อสร้างผู้ใช้ (POST /users) / อนุมัติ (PUT /users/:id/approve)
 *   - GET /users คืนวันที่รูปแบบ YYYY-MM-DD HH:mm:ss (เวลาไทยของฐาน)
 *   - GET /users/stats ตัวกรองช่วงวันที่ + รายเดือน + ระยะเวลารออนุมัติ + ความครบของวันที่
 *   - backfillUserDates เติมจากหลักฐานจริงเท่านั้น (ชื่อผู้ใช้ใน log ต้องตรง)
 * ไม่ส่ง LINE/อีเมลจริง และไม่เชื่อม KHD (ฐานทดสอบมีโทเคนจริง)
 */
jest.mock('../services/users-khd-sync', () => ({ getUsersSyncConfig: jest.fn(async () => ({ exclude: new Set(), mapping: {} })), syncUsersToKhd: jest.fn(async () => ({ status: 200, body: { success: true } })) }));
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLineToUser: jest.fn(), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() };
});
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const { parseUserDateFilter, userDateClause, waitStats, backfillUserDates } = require('../services/user-dates');

let app, db, sa, saToken, ssjToken;
const api = (p) => '/khupskpi/api' + p;
const as = (t) => ({ Authorization: `Bearer ${t}` });
const datesOf = async (id) => (await db.query("SELECT DATE_FORMAT(registered_at, '%Y-%m-%d %H:%i:%s') r, DATE_FORMAT(approved_at, '%Y-%m-%d %H:%i:%s') a FROM users WHERE id = ?", [id]))[0][0];
const setDates = (id, r, a) => db.query('UPDATE users SET registered_at = ?, approved_at = ? WHERE id = ?', [r, a, id]);

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    db = require('../db');
    await migrationsReady;
    await cleanupTestUsers(db, 'test\\_udt\\_');
    sa = await ensureTestUser(db, { username: 'test_udt_sa', role: 'super_admin' });
    saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null });
    const ssj = await ensureTestUser(db, { username: 'test_udt_ssj', role: 'admin_ssj', dept_id: 1 });
    ssjToken = makeToken({ userId: ssj.id, username: ssj.username, role: 'admin_ssj', deptId: 1, hospcode: null });
}, 60000);
afterAll(async () => {
    await db.query("DELETE s FROM system_logs s WHERE s.table_name = 'users' AND s.new_value LIKE '%test\\_udt\\_%'");
    await cleanupTestUsers(db, 'test\\_udt\\_');
});

describe('ฟังก์ชันล้วน', () => {
    test('parseUserDateFilter', () => {
        expect(parseUserDateFilter({})).toBeNull();
        expect(parseUserDateFilter({ date_field: 'registered' })).toBeNull();
        expect(parseUserDateFilter({ date_field: 'approved', date_from: '2026-01-01', date_to: '2026-01-31' })).toEqual({ field: 'approved', from: '2026-01-01', to: '2026-01-31' });
        expect(parseUserDateFilter({ date_field: 'x', date_from: '2026-01-01' }).error).toBeTruthy();
        expect(parseUserDateFilter({ date_field: 'registered', date_from: '2026-02-30' }).error).toBeTruthy();
        expect(parseUserDateFilter({ date_field: 'registered', date_from: '2026-03-01', date_to: '2026-02-01' }).error).toBeTruthy();
        expect(parseUserDateFilter({ date_field: '__proto__', date_from: '2026-01-01' }).error).toBeTruthy();
    });
    test('userDateClause รวมวันปลายทั้ง 2 ข้าง', () => {
        const c = userDateClause({ field: 'registered', from: '2026-01-01', to: '2026-01-31' });
        expect(c.sql).toContain('u.registered_at IS NOT NULL');
        expect(c.params).toEqual(['2026-01-01 00:00:00', '2026-01-31 00:00:00']);
        expect(c.sql).toContain('DATE_ADD(?, INTERVAL 1 DAY)');
    });
    test('waitStats ไม่นับ instant/ค่าติดลบ', () => {
        const w = waitStats([{ minutes: 10, instant: 0 }, { minutes: 30, instant: 0 }, { minutes: 0, instant: 1 }, { minutes: -5, instant: 0 }, { minutes: 20, instant: 0 }], [{ minutes: 100 }, { minutes: 40 }]);
        expect(w).toMatchObject({ count: 3, avg_min: 20, median_min: 20, max_min: 30, min_min: 10, instant: 1, pending_count: 2, pending_oldest_min: 100 });
        expect(waitStats([], [])).toMatchObject({ count: 0, avg_min: null, median_min: null, pending_count: 0 });
    });
});

describe('บันทึกวันที่เมื่อสร้าง/อนุมัติ', () => {
    test('super_admin สร้าง = ลงทะเบียน + อนุมัติพร้อมกัน', async () => {
        const r = await request(app).post(api('/users')).set(as(saToken)).send({ username: 'test_udt_new1', password: 'Abcdef1!', role: 'user_hos', dept_id: 1, hospcode: '11000', firstname: 'ก', lastname: 'ข' });
        expect(r.status).toBe(200);
        const [[u]] = await db.query('SELECT id FROM users WHERE username = ?', ['test_udt_new1']);
        const d = await datesOf(u.id);
        expect(d.r).toBeTruthy();
        expect(d.a).toBe(d.r);
    });
    test('ผู้ใช้รออนุมัติ (ไม่มีวันอนุมัติ) → อนุมัติแล้วมีวันอนุมัติ ไม่แตะวันลงทะเบียน', async () => {
        const u = await ensureTestUser(db, { username: 'test_udt_new2', is_approved: 0 });
        await setDates(u.id, '2001-01-01 08:00:00', null);
        const ap = await request(app).put(api(`/users/${u.id}/approve`)).set(as(saToken));
        expect(ap.status).toBe(200);
        const d = await datesOf(u.id);
        expect(d.r).toBe('2001-01-01 08:00:00');
        expect(d.a).toBeTruthy();
        expect(d.a > d.r).toBe(true);
    });
    test('GET /users คืนวันที่รูปแบบ YYYY-MM-DD HH:mm:ss', async () => {
        const r = await request(app).get(api('/users')).set(as(saToken));
        const row = r.body.data.find(x => x.username === 'test_udt_new1');
        expect(row.registered_at).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
        expect(row.approved_at).toBe(row.registered_at);
    });
});

describe('GET /users/stats ตัวกรองวันที่ + รายเดือน + ระยะเวลารออนุมัติ', () => {
    beforeAll(async () => {
        const a = await ensureTestUser(db, { username: 'test_udt_s1' });
        const b = await ensureTestUser(db, { username: 'test_udt_s2' });
        const c = await ensureTestUser(db, { username: 'test_udt_s3', is_approved: 0 });
        const d = await ensureTestUser(db, { username: 'test_udt_s4' });
        await setDates(a.id, '2001-03-05 08:00:00', '2001-03-05 10:00:00');   // รอ 120 นาที
        await setDates(b.id, '2001-03-31 23:30:00', '2001-04-01 00:30:00');   // ลงทะเบียน มี.ค. อนุมัติ เม.ย. รอ 60 นาที
        await setDates(c.id, '2001-04-02 09:00:00', null);                    // รออนุมัติ
        await setDates(d.id, '2001-05-01 09:00:00', '2001-05-01 09:00:00');   // สร้างพร้อมอนุมัติ
    });
    test('กรองวันที่ลงทะเบียน มี.ค.–เม.ย. 2001', async () => {
        const r = await request(app).get(api('/users/stats')).query({ date_field: 'registered', date_from: '2001-03-01', date_to: '2001-04-30' }).set(as(saToken));
        expect(r.status).toBe(200);
        expect(Number(r.body.summary.total)).toBe(3);
        expect(Number(r.body.summary.pending)).toBe(1);
        expect(r.body.monthly).toEqual([{ ym: '2001-03', registered: 2, approved: 1 }, { ym: '2001-04', registered: 1, approved: 1 }]);
        expect(r.body.wait).toMatchObject({ count: 2, avg_min: 90, max_min: 120, instant: 0, pending_count: 1 });
        expect(r.body.dateFilter).toEqual({ field: 'registered', from: '2001-03-01', to: '2001-04-30' });
    });
    test('วันปลาย (date_to) รวมทั้งวัน', async () => {
        const r = await request(app).get(api('/users/stats')).query({ date_field: 'registered', date_from: '2001-03-31', date_to: '2001-03-31' }).set(as(saToken));
        expect(Number(r.body.summary.total)).toBe(1);
    });
    test('กรองวันที่อนุมัติ เม.ย.–พ.ค. 2001 — นับ instant แยก', async () => {
        const r = await request(app).get(api('/users/stats')).query({ date_field: 'approved', date_from: '2001-04-01', date_to: '2001-05-31' }).set(as(saToken));
        expect(Number(r.body.summary.total)).toBe(2);
        expect(r.body.wait).toMatchObject({ count: 1, avg_min: 60, instant: 1, pending_count: 0 });
    });
    test('ไม่มีตัวกรอง = มี dateCoverage และ monthly', async () => {
        const r = await request(app).get(api('/users/stats')).set(as(saToken));
        expect(r.status).toBe(200);
        expect(r.body.dateCoverage.total).toBeGreaterThanOrEqual(4);
        expect(r.body.monthly.some(m => m.ym === '2001-05')).toBe(true);
        expect(r.body.dateFilter).toBeNull();
    });
    test('ค่าผิด = 400', async () => {
        const r = await request(app).get(api('/users/stats')).query({ date_field: 'registered', date_from: '2001-13-01' }).set(as(saToken));
        expect(r.status).toBe(400);
    });
});

describe('backfillUserDates — หลักฐานจริงเท่านั้น', () => {
    test('เติมจาก system_logs เมื่อชื่อผู้ใช้ตรง ไม่เติมเมื่อชื่อไม่ตรง', async () => {
        const ok = await ensureTestUser(db, { username: 'test_udt_bf1' });
        const bad = await ensureTestUser(db, { username: 'test_udt_bf2' });
        const none = await ensureTestUser(db, { username: 'test_udt_bf3' });
        await setDates(ok.id, null, null); await setDates(bad.id, null, null); await setDates(none.id, null, null);
        await db.query("UPDATE users SET approved_by = ? WHERE id IN (?)", [sa.id, [ok.id, bad.id]]);
        const ins = (id, actor, uname, act, t) => db.query('INSERT INTO system_logs (user_id, action_type, table_name, record_id, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)', [actor, act, 'users', id, JSON.stringify({ username: uname }), t]);
        await ins(ok.id, ok.id, 'test_udt_bf1', 'INSERT', '2002-01-10 09:00:00');
        await ins(ok.id, sa.id, 'test_udt_bf1', 'APPROVE_USER', '2002-01-11 10:00:00');
        await ins(bad.id, sa.id, 'test_udt_other', 'INSERT', '2002-01-10 09:00:00');   // ชื่อผู้ใช้ไม่ตรง (รหัสถูกใช้ซ้ำ)
        await backfillUserDates(db);
        expect(await datesOf(ok.id)).toEqual({ r: '2002-01-10 09:00:00', a: '2002-01-11 10:00:00' });
        expect(await datesOf(bad.id)).toEqual({ r: null, a: null });
        expect(await datesOf(none.id)).toEqual({ r: null, a: null });
    });
    test('super_admin สร้างแบบอนุมัติทันที (ไม่มี log อนุมัติ) = วันอนุมัติเท่าวันสร้าง', async () => {
        const u = await ensureTestUser(db, { username: 'test_udt_bf4' });
        await setDates(u.id, null, null);
        await db.query('UPDATE users SET approved_by = ? WHERE id = ?', [sa.id, u.id]);
        await db.query('INSERT INTO system_logs (user_id, action_type, table_name, record_id, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)', [sa.id, 'INSERT', 'users', u.id, JSON.stringify({ username: 'test_udt_bf4', role: 'user_hos' }), '2002-02-01 08:00:00']);
        await backfillUserDates(db);
        expect(await datesOf(u.id)).toEqual({ r: '2002-02-01 08:00:00', a: '2002-02-01 08:00:00' });
    });
    test('ไม่ทับค่าที่มีอยู่แล้ว', async () => {
        const u = await ensureTestUser(db, { username: 'test_udt_bf5' });
        await setDates(u.id, '2003-01-01 00:00:00', '2003-01-02 00:00:00');
        await db.query('INSERT INTO system_logs (user_id, action_type, table_name, record_id, new_value, created_at) VALUES (?, ?, ?, ?, ?, ?)', [u.id, 'INSERT', 'users', u.id, JSON.stringify({ username: 'test_udt_bf5' }), '2002-05-01 08:00:00']);
        await backfillUserDates(db);
        expect(await datesOf(u.id)).toEqual({ r: '2003-01-01 00:00:00', a: '2003-01-02 00:00:00' });
    });
});
