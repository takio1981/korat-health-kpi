/**
 * ขอบเขตแจ้งเตือนในระบบตามสิทธิ์ / กลุ่มงาน / หน่วยบริการ + อ่านแล้วรายคน (1 ธ.ค. 2569 — services/notification-scope.js)
 *   - แจ้งเตือนรายบุคคล (user_id) = เฉพาะคนนั้น (เดิมผู้ใช้ทุกคนในหน่วยบริการเดียวกันเห็นแจ้งเตือนถึงผู้ดูแลด้วย)
 *   - แจ้งเตือนระดับหน่วยบริการ = ผู้ใช้ของหน่วยบริการนั้นที่กลุ่มงาน (หลัก + เพิ่มเติม) ตรงกับตัวชี้วัด, ผู้ดูแลระดับพื้นที่เห็นทุกกลุ่มงาน, ไม่รวม super_admin
 *   - อ่านแล้วแยกรายคน | แจ้งเตือนเดิม (scope_v = 0) ใช้กติกาเดิม (ผู้ใช้เลือก)
 *   - mark-read เฉพาะแจ้งเตือนที่มองเห็น (เดิมส่ง id ใดก็ได้ → เปลี่ยนสถานะผลงานเป็น Resubmit ได้)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

const YEAR = '2506';
const api = (p) => '/khupskpi/api' + p;
const as = (r, t) => r.set('Authorization', `Bearer ${t}`);
let app, db, deptA, deptB, indA, hos, hos2;
const tok = {}, uid = {};
const n = {};

const visibleIds = async (who) => {
    const res = await as(request(app).get(api('/notifications')), tok[who]);
    expect(res.status).toBe(200);
    return res.body.data.map(r => r.id);
};
const unread = async (who) => (await as(request(app).get(api('/notifications/unread-count')), tok[who])).body.count;
const readFlag = async (who, id) => {
    const res = await as(request(app).get(api('/notifications')), tok[who]);
    return res.body.data.find(r => r.id === id)?.is_read;
};
const statusOf = async () => (await db.query('SELECT status FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?', [indA, YEAR, hos]))[0][0].status;

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    await migrationsReady;
    db = require('../db');
    await cleanupTestUsers(db, 'test\\_ns\\_');
    await db.query("DELETE FROM notifications WHERE title LIKE 'test\\_ns %'");
    await db.query("DELETE FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_ns %'");
    await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_ns %'");
    const mkDept = async (x) => (await db.query('INSERT INTO departments (dept_name, dept_code) VALUES (?, ?)', [`test_ns ${x}`, `tns${x}`]))[0].insertId;
    deptA = await mkDept('A'); deptB = await mkDept('B');
    const [hs] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 2');
    hos = String(hs[0].hoscode); hos2 = String(hs[1].hoscode);
    const mk = async (name, role, dept, hc = hos) => {
        const u = await ensureTestUser(db, { username: `test_ns_${name}`, role, dept_id: dept, hospcode: hc });
        uid[name] = u.id;
        tok[name] = makeToken({ userId: u.id, username: u.username, role, deptId: dept, hospcode: hc });
    };
    await mk('uA', 'user_hos', deptA);
    await mk('uB', 'user_hos', deptB);
    await mk('uBx', 'user_hos', deptB);   // + กลุ่มงานเพิ่มเติม A
    await mk('ahos', 'admin_hos', deptB);
    await mk('ssjA', 'admin_ssj', deptA);
    await mk('sa', 'super_admin', null);
    await mk('other', 'user_hos', deptA, hos2);
    await db.query("INSERT INTO user_departments (user_id, dept_id, status, decided_at) VALUES (?, ?, 'approved', NOW())", [uid.uBx, deptA]);

    indA = (await db.query("INSERT INTO kpi_indicators (kpi_indicators_name, dept_id, is_active, evaluation_mode) VALUES ('test_ns ตัวชี้วัด A', ?, 1, 'all_required')", [deptA]))[0].insertId;
    await db.query("INSERT INTO kpi_results (indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, user_id, status) VALUES (?, ?, ?, 10, '80', '90', ?, 'Rejected')",
        [indA, YEAR, hos, uid.uA]);

    const ins = async (cols) => {
        const keys = Object.keys(cols);
        return (await db.query(`INSERT INTO notifications (${keys.join(', ')}) VALUES (${keys.map(() => '?').join(', ')})`, keys.map(k => cols[k])))[0].insertId;
    };
    n.hosA = await ins({ hospcode: hos, dept_id: deptA, type: 'approve', title: 'test_ns hosA', message: '-', indicator_id: indA, year_bh: YEAR });
    n.toSsj = await ins({ user_id: uid.ssjA, hospcode: hos, type: 'appeal', title: 'test_ns ถึงผู้ดูแล', message: '-', indicator_id: indA, year_bh: YEAR });
    n.legacy = await ins({ hospcode: hos, type: 'info', title: 'test_ns แจ้งเตือนเดิม', message: '-', scope_v: 0 });
    n.reject = await ins({ hospcode: hos, dept_id: deptA, type: 'reject', title: 'test_ns ส่งคืน', message: '-', indicator_id: indA, year_bh: YEAR });
});

afterAll(async () => {
    await require('../server').summaryRefreshIdle();
    await db.query("DELETE FROM notifications WHERE title LIKE 'test\\_ns %' OR indicator_id = ?", [indA]);
    await db.query('DELETE FROM kpi_summary WHERE indicator_id = ?', [indA]);
    await db.query('DELETE FROM kpi_results WHERE indicator_id = ?', [indA]);
    await db.query('DELETE FROM kpi_indicators WHERE id = ?', [indA]);
    await cleanupTestUsers(db, 'test\\_ns\\_');
    await db.query('DELETE FROM departments WHERE id IN (?)', [[deptA, deptB]]);
});

test('แถวใหม่ได้ scope_v = 1 เป็นค่าตั้งต้น (ทุกจุดที่ INSERT ใช้กติกาใหม่เอง)', async () => {
    const [[r]] = await db.query('SELECT scope_v FROM notifications WHERE id = ?', [n.hosA]);
    expect(r.scope_v).toBe(1);
});

test('แจ้งเตือนรายบุคคลถึงผู้ดูแล — ผู้ใช้อื่นในหน่วยบริการเดียวกันไม่เห็น', async () => {
    expect(await visibleIds('ssjA')).toContain(n.toSsj);
    for (const w of ['uA', 'uB', 'ahos', 'sa']) expect(await visibleIds(w)).not.toContain(n.toSsj);
});

test('แจ้งเตือนระดับหน่วยบริการ — แยกตามกลุ่มงานของตัวชี้วัด / สิทธิ์ / หน่วยบริการ', async () => {
    expect(await visibleIds('uA')).toEqual(expect.arrayContaining([n.hosA, n.reject]));
    expect(await visibleIds('uBx')).toContain(n.hosA);           // กลุ่มงานเพิ่มเติม
    expect(await visibleIds('ahos')).toContain(n.hosA);          // ผู้ดูแลระดับพื้นที่ = ทุกกลุ่มงานของหน่วยบริการตัวเอง
    expect(await visibleIds('ssjA')).toContain(n.hosA);
    expect(await visibleIds('uB')).not.toContain(n.hosA);        // กลุ่มงานอื่น
    expect(await visibleIds('sa')).not.toContain(n.hosA);        // super_admin ไม่รับแจ้งเตือนระดับหน่วยบริการ
    expect(await visibleIds('other')).not.toContain(n.hosA);     // หน่วยบริการอื่น
});

test('แจ้งเตือนเดิม (scope_v = 0) — มองเห็นแบบเดิม', async () => {
    for (const w of ['uA', 'uB', 'ahos', 'sa']) expect(await visibleIds(w)).toContain(n.legacy);
    expect(await visibleIds('other')).not.toContain(n.legacy);
});

test('อ่านแล้วแยกรายคน — คนหนึ่งอ่านไม่ทำให้อีกคนอ่านแล้ว', async () => {
    const before = await unread('ahos');
    const res = await as(request(app).post(api('/notifications/mark-read')).send({ ids: [n.hosA] }), tok.uA);
    expect(res.status).toBe(200);
    expect(await readFlag('uA', n.hosA)).toBe(1);
    expect(await readFlag('ahos', n.hosA)).toBe(0);
    expect(await unread('ahos')).toBe(before);
    const [[row]] = await db.query('SELECT is_read FROM notifications WHERE id = ?', [n.hosA]);
    expect(row.is_read).toBe(0);
});

test('mark-read แจ้งเตือนที่มองไม่เห็น — ไม่เปลี่ยนสถานะผลงาน / อ่านจริงแล้วเป็น Resubmit', async () => {
    await as(request(app).post(api('/notifications/mark-read')).send({ ids: [n.reject] }), tok.other);
    await as(request(app).post(api('/notifications/mark-read')).send({ ids: [n.reject] }), tok.uB);
    expect(await statusOf()).toBe('Rejected');
    await as(request(app).post(api('/notifications/mark-read')).send({ all: true }), tok.uA);
    expect(await statusOf()).toBe('Resubmit');
    expect(await unread('uA')).toBe(0);
});

test('อนุมัติผลงานผ่าน API — แจ้งเตือนเก็บกลุ่มงานของตัวชี้วัด', async () => {
    await db.query("UPDATE kpi_results SET status = 'Pending' WHERE indicator_id = ? AND year_bh = ?", [indA, YEAR]);
    const res = await as(request(app).post(api('/approve-kpi')).send([{ indicator_id: indA, year_bh: YEAR, hospcode: hos }]), tok.sa);
    expect(res.status).toBe(200);
    const [rows] = await db.query("SELECT id, dept_id, scope_v FROM notifications WHERE indicator_id = ? AND type = 'approve' AND title NOT LIKE 'test\\_ns %'", [indA]);
    expect(rows.length).toBe(1);
    expect(rows[0]).toMatchObject({ dept_id: deptA, scope_v: 1 });
    expect(await visibleIds('uA')).toContain(rows[0].id);
    expect(await visibleIds('uB')).not.toContain(rows[0].id);
});
