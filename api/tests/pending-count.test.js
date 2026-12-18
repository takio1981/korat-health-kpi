/**
 * ป้ายตัวเลขเมนู "จัดการผู้ใช้งาน" (18 ธ.ค. 2569 — ผู้ใช้เลือก: รวมเป็นตัวเลขเดียว)
 *   GET /users/pending-count คืน count (ผู้ใช้ใหม่ — เดิม) + requests { dept_add, role_change, dept_change } + total
 *   จำนวนคำขอต้องเท่ากับรายการในหน้าต่างคำขอของผู้เรียกคนเดียวกัน (ปุ่มในหน้าจัดการผู้ใช้งานกับเมนูข้างตรงกัน)
 * แจ้งเตือนช่องทางภายนอกของการยื่นคำขอ: mock core/notify (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
 */
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLineToUser: jest.fn(async () => true), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() };
});
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
jest.setTimeout(60000);

const api = (p) => '/khupskpi/api' + p;
const as = (r, t) => r.set('Authorization', `Bearer ${t}`);
let app, db, deptA, deptB, U = {}, tok = {}, hos;

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    await migrationsReady;
    db = require('../db');
    await cleanupTestUsers(db, 'test\\_pc\\_');
    await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_pc %'");
    const mkDept = async (n) => (await db.query('INSERT INTO departments (dept_name, dept_code) VALUES (?, ?)', [`test_pc ${n}`, `tpc${n}`]))[0].insertId;
    deptA = await mkDept('A'); deptB = await mkDept('B');
    const [[h]] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 1');
    hos = String(h.hoscode);
    const mk = async (name, role, dept) => {
        const u = await ensureTestUser(db, { username: `test_pc_${name}`, role, dept_id: dept, hospcode: hos });
        await db.query('UPDATE users SET role = ?, dept_id = ?, hospcode = ?, is_active = 1, is_approved = 1 WHERE id = ?', [role, dept, hos, u.id]);
        U[name] = u.id;
        tok[name] = makeToken({ userId: u.id, username: `test_pc_${name}`, role, deptId: dept, hospcode: hos });
    };
    await mk('u1', 'user_hos', deptA);
    await mk('u2', 'user_hos', deptB);
    await mk('ssjA', 'admin_ssj', deptA);
    await mk('hosadm', 'admin_hos', deptA);
    await mk('sa', 'super_admin', null);
});

afterAll(async () => {
    const ids = Object.values(U);
    await db.query('DELETE FROM user_dept_change_requests WHERE user_id IN (?)', [ids]);
    await db.query('DELETE FROM user_role_requests WHERE user_id IN (?)', [ids]);
    await db.query('DELETE FROM user_departments WHERE user_id IN (?)', [ids]);
    await db.query('DELETE FROM notifications WHERE user_id IN (?)', [ids]);
    await db.query('DELETE FROM system_logs WHERE user_id IN (?)', [ids]);
    await cleanupTestUsers(db, 'test\\_pc\\_');
    await db.query('DELETE FROM departments WHERE id IN (?)', [[deptA, deptB]]);
});

const counts = async (t) => {
    const r = await as(request(app).get(api('/users/pending-count')), t);
    expect(r.status).toBe(200);
    return r.body;
};
const listLen = async (t, path, pick) => {
    const r = await as(request(app).get(api(path)), t);
    return r.status === 200 ? pick(r.body.data).length : 0;
};

test('ยื่นคำขอ 3 ชนิด → pending-count นับเพิ่มตามผู้ที่พิจารณาได้ และเท่ากับรายการในหน้าต่างคำขอ', async () => {
    const before = await counts(tok.sa);
    // u1 (กลุ่มงาน A) ขอเพิ่มกลุ่มงาน B, u2 (กลุ่มงาน B) ขอเพิ่มกลุ่มงาน A
    expect((await as(request(app).post(api('/my-departments/request')), tok.u1).send({ dept_id: deptB, reasons: ['data_entry'] })).status).toBe(200);
    expect((await as(request(app).post(api('/my-departments/request')), tok.u2).send({ dept_id: deptA, reasons: ['data_entry'] })).status).toBe(200);
    // u1 ขอเปลี่ยนสิทธิ์เป็น admin_hos
    expect((await as(request(app).post(api('/my-role-request')), tok.u1).send({ role: 'admin_hos', note: 'ดูแลหน่วยบริการ' })).status).toBe(200);
    // u2 ขอเปลี่ยนกลุ่มงานหลักเป็น A
    expect((await as(request(app).post(api('/my-dept-change')), tok.u2).send({ to_dept_id: deptA, reasons: ['transfer'] })).status).toBe(200);

    const sa = await counts(tok.sa);
    expect(sa.requests.dept_add - before.requests.dept_add).toBe(2);
    expect(sa.requests.role_change - before.requests.role_change).toBe(1);
    expect(sa.requests.dept_change - before.requests.dept_change).toBe(1);
    expect(sa.total).toBe(sa.count + sa.requests.dept_add + sa.requests.role_change + sa.requests.dept_change);

    // ตรงกับรายการในหน้าต่างคำขอของผู้เรียกคนเดียวกัน
    for (const who of ['sa', 'ssjA', 'hosadm']) {
        const c = await counts(tok[who]);
        expect(c.requests.dept_add).toBe(await listLen(tok[who], '/user-dept-requests', d => d.requests));
        expect(c.requests.role_change).toBe(await listLen(tok[who], '/role-requests', d => d.requests));
        expect(c.requests.dept_change).toBe(await listLen(tok[who], '/dept-change-requests', d => d.requests));
    }

    // admin_ssj กลุ่มงาน A: เห็นเฉพาะคำขอเพิ่มกลุ่มงาน A, คำขอเปลี่ยนกลุ่มงานเป็นของ super_admin เท่านั้น
    const ssj = await counts(tok.ssjA);
    const [[pendA]] = await db.query("SELECT COUNT(*) AS c FROM user_departments WHERE status = 'pending' AND dept_id = ?", [deptA]);
    expect(ssj.requests.dept_add).toBe(Number(pendA.c));
    expect(ssj.requests.dept_change).toBe(0);
    // admin_hos: ไม่มีสิทธิ์กลุ่มงานเพิ่มเติม/เปลี่ยนกลุ่มงาน, คำขอเปลี่ยนสิทธิ์เป็น admin_hos (ระดับเท่าตน) พิจารณาไม่ได้
    const ha = await counts(tok.hosadm);
    expect(ha.requests).toEqual({ dept_add: 0, role_change: 0, dept_change: 0 });
});

test('ผู้ใช้ทั่วไปเรียกไม่ได้ (403)', async () => {
    const r = await as(request(app).get(api('/users/pending-count')), tok.u1);
    expect(r.status).toBe(403);
});
