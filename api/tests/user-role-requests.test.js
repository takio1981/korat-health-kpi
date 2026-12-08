/**
 * คำขอเปลี่ยนสิทธิ์การใช้งาน (Role) (23 พ.ย. 2569)
 *   - ผู้ใช้ขอเอง (ต้องมีเหตุผล, ขอ super_admin ไม่ได้, รออนุมัติได้ครั้งละ 1 คำขอ)
 *   - ผู้อนุมัติ: ผู้ดูแลทุกระดับตามขอบเขต และสิทธิ์ที่ขอ + สิทธิ์ปัจจุบันต้องต่ำกว่าระดับของผู้อนุมัติ
 *   - ผู้ดูแลระดับพื้นที่ยื่นแทนผู้ใช้ในขอบเขต — อนุมัติคำขอที่ตนยื่นไม่ได้
 *   - อนุมัติแล้ว: role เปลี่ยน + ล้าง session (ต้องเข้าสู่ระบบใหม่)
 *   - แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram — 8 ธ.ค. 2569): mock ที่ core/notify แล้วตรวจการเรียก — ไม่ส่งจริง
 *     (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง) | เนื้อหาข้อความละเอียดอยู่ใน request-notify.test.js
 */
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLineToUser: jest.fn(async () => true), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() };
});
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const rr = require('../services/user-role-requests');
const notify = require('../core/notify');
jest.setTimeout(60000);

const api = (p) => '/khupskpi/api' + p;
const as = (r, t) => r.set('Authorization', `Bearer ${t}`);
let app, db, deptA, deptB, hosX, hosY, hosZ, U = {}, tok = {};

describe('services/user-role-requests (ฟังก์ชันล้วน)', () => {
    const t = { id: 9, role: 'user_hos', dept_id: 1, hospcode: '1', distid: 'D1' };
    test('ระดับ + ขอบเขต + ห้ามพิจารณาของตนเอง', () => {
        expect(rr.canDecideSync({ userId: 1, role: 'super_admin' }, t, 'admin_ssj')).toBe(true);
        expect(rr.canDecideSync({ userId: 9, role: 'super_admin' }, t, 'admin_ssj')).toBe(false);
        expect(rr.canDecideSync({ userId: 1, role: 'super_admin' }, t, 'admin_ssj', {}, 1)).toBe(false);
        expect(rr.canDecideSync({ userId: 2, role: 'admin_ssj', deptId: 1 }, t, 'admin_cup')).toBe(true);
        expect(rr.canDecideSync({ userId: 2, role: 'admin_ssj', deptId: 1 }, t, 'admin_ssj')).toBe(false);
        expect(rr.canDecideSync({ userId: 2, role: 'admin_ssj', deptId: 2 }, t, 'user_ssj')).toBe(false);
        expect(rr.canDecideSync({ userId: 3, role: 'admin_cup', hospcode: 'x' }, t, 'admin_hos', { distid: 'D1' })).toBe(true);
        expect(rr.canDecideSync({ userId: 3, role: 'admin_cup', hospcode: 'x' }, t, 'admin_hos', { distid: 'D2' })).toBe(false);
        expect(rr.canDecideSync({ userId: 4, role: 'admin_hos', hospcode: '1' }, t, 'user_ssj')).toBe(true);
        expect(rr.canDecideSync({ userId: 4, role: 'admin_hos', hospcode: '1' }, t, 'admin_sso')).toBe(false);
        expect(rr.canDecideSync({ userId: 4, role: 'admin_hos', hospcode: '1' }, { ...t, role: 'admin_sso' }, 'user_hos')).toBe(false);
        expect(rr.canDecideSync({ userId: 5, role: 'user_ssj' }, t, 'user_cup')).toBe(false);
        expect(rr.REQUESTABLE_ROLES).not.toContain('super_admin');
    });
});

describe('API คำขอเปลี่ยนสิทธิ์', () => {
    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        await migrationsReady;
        db = require('../db');
        await cleanupTestUsers(db, 'test\\_rr\\_');
        await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_rr %'");
        const mkDept = async (n) => (await db.query('INSERT INTO departments (dept_name, dept_code) VALUES (?, ?)', [`test_rr ${n}`, `trr${n}`]))[0].insertId;
        deptA = await mkDept('A'); deptB = await mkDept('B');
        const [[d]] = await db.query(`SELECT distid FROM chospital WHERE distid IS NOT NULL GROUP BY distid HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC, distid LIMIT 1`);
        const [two] = await db.query('SELECT hoscode FROM chospital WHERE distid = ? ORDER BY hoscode LIMIT 2', [d.distid]);
        [hosX, hosY] = two.map(r => String(r.hoscode));
        const [[z]] = await db.query('SELECT hoscode FROM chospital WHERE distid IS NOT NULL AND distid <> ? ORDER BY hoscode LIMIT 1', [d.distid]);
        hosZ = String(z.hoscode);
        const mk = async (name, role, dept, hos) => {
            const u = await ensureTestUser(db, { username: `test_rr_${name}`, role, dept_id: dept, hospcode: hos });
            await db.query('UPDATE users SET role = ?, dept_id = ?, hospcode = ?, is_active = 1, active_session_id = ? WHERE id = ?', [role, dept, hos, 'sess-' + name, u.id]);
            U[name] = u.id;
            tok[name] = makeToken({ userId: u.id, username: `test_rr_${name}`, role, deptId: dept, hospcode: hos });
        };
        await mk('user', 'user_hos', deptA, hosX);
        await mk('user2', 'user_hos', deptA, hosX);
        await mk('ahos', 'admin_hos', deptA, hosX);
        await mk('ahosZ', 'admin_hos', deptA, hosZ);
        await mk('cup', 'admin_cup', deptA, hosY);
        await mk('ssjA', 'admin_ssj', deptA, hosZ);
        await mk('ssjB', 'admin_ssj', deptB, hosZ);
        await mk('sa', 'super_admin', null, hosZ);
    });

    afterAll(async () => {
        const ids = Object.values(U);
        await db.query('DELETE FROM user_role_requests WHERE user_id IN (?)', [ids]);
        await db.query("DELETE FROM system_logs WHERE action_type LIKE 'ROLE\\_REQUEST%' AND user_id IN (?)", [ids]);
        await db.query('DELETE FROM notifications WHERE user_id IN (?)', [ids]);
        await cleanupTestUsers(db, 'test\\_rr\\_');
        await db.query('DELETE FROM departments WHERE id IN (?)', [[deptA, deptB]]);
    });

    beforeEach(() => jest.clearAllMocks());

    const notes = async (name, title) => Number((await db.query('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND title = ?', [U[name], title]))[0][0].c);
    const roleOf = async (name) => (await db.query('SELECT role, active_session_id FROM users WHERE id = ?', [U[name]]))[0][0];
    let reqId;

    test('ผู้ใช้ขอเอง: ต้องมีเหตุผล, ขอ super_admin/สิทธิ์เดิมไม่ได้, ขอซ้ำ = 409 + แจ้งเฉพาะผู้อนุมัติที่มีสิทธิ์', async () => {
        const noNote = await as(request(app).post(api('/my-role-request')), tok.user).send({ role: 'admin_hos' });
        expect(noNote.status).toBe(400);
        const sa = await as(request(app).post(api('/my-role-request')), tok.user).send({ role: 'super_admin', note: 'x' });
        expect(sa.body.code).toBe('BAD_ROLE');
        const same = await as(request(app).post(api('/my-role-request')), tok.user).send({ role: 'user_hos', note: 'x' });
        expect(same.body.code).toBe('SAME_ROLE');
        expect(notify.notifyAdmins).not.toHaveBeenCalled();   // คำขอที่ไม่ผ่านการตรวจ = ไม่แจ้งช่องทางภายนอก
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
        const ok = await as(request(app).post(api('/my-role-request')), tok.user).send({ role: 'admin_hos', note: 'ได้รับมอบหมายเป็นผู้ดูแล รพ.' });
        expect(ok.status).toBe(200);
        reqId = ok.body.data.id;
        // ช่องทางกลาง (Telegram/LINE กลุ่ม/อีเมลผู้ดูแล) 1 ครั้ง + ส่วนตัว (LINE + อีเมล) ถึงผู้ดูแลที่ตัดสินได้ (cup, ssjA)
        // — super_admin ได้ทางช่องทางกลาง / ahos (ระดับเท่ากับสิทธิ์ที่ขอ) และ ssjB (คนละกลุ่มงาน) ตัดสินไม่ได้ = ไม่ได้รับ
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [subject, , text] = notify.notifyAdmins.mock.calls[0];
        expect(subject).toContain('คำขอเปลี่ยนสิทธิ์การใช้งานรอการอนุมัติ');
        expect(text).toContain('🔑 ขอเปลี่ยนสิทธิ์: User รพ. → Admin รพ.');
        expect(text).toContain('ได้รับมอบหมายเป็นผู้ดูแล รพ.');
        expect(text).toContain('test_rr_user');
        expect(text).toContain('🏢 กลุ่มงาน: test_rr A');
        expect(text).not.toContain('ยื่นโดยผู้ดูแล');
        const lineTo = notify.sendLineToUser.mock.calls.map(c => c[0]);
        expect(lineTo).toEqual(expect.arrayContaining([U.cup, U.ssjA]));
        for (const n of ['sa', 'ahos', 'ssjB', 'user']) expect(lineTo).not.toContain(U[n]);
        const mailTo = notify.sendMail.mock.calls.map(c => c[0]);
        expect(mailTo).toEqual(expect.arrayContaining(['test_rr_cup@test.local', 'test_rr_ssjA@test.local']));
        for (const n of ['sa', 'ahos', 'ssjB', 'user']) expect(mailTo).not.toContain(`test_rr_${n}@test.local`);
        const dup = await as(request(app).post(api('/my-role-request')), tok.user).send({ role: 'admin_cup', note: 'x' });
        expect(dup.status).toBe(409);
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);   // ขอซ้ำ (409) ไม่แจ้งซ้ำ
        const t = 'คำขอเปลี่ยนสิทธิ์การใช้งาน';
        expect(await notes('cup', t)).toBe(1);
        expect(await notes('ssjA', t)).toBe(1);
        expect(await notes('sa', t)).toBe(1);
        expect(await notes('ahos', t)).toBe(0);  // ระดับเท่ากับสิทธิ์ที่ขอ
        expect(await notes('ssjB', t)).toBe(0);  // คนละกลุ่มงาน
        const mine = await as(request(app).get(api('/my-role-request')), tok.user);
        expect(mine.body.data.pending).toEqual(expect.objectContaining({ to_role: 'admin_hos', status: 'pending' }));
        expect(mine.body.data.requestable).not.toContain('user_hos');
    });

    test('ผู้อนุมัติ: เห็น/อนุมัติได้เฉพาะในขอบเขตและระดับสูงกว่า, ไม่อนุมัติต้องมีเหตุผล', async () => {
        const list = async (n) => (await as(request(app).get(api('/role-requests')), tok[n])).body.data.requests.map(r => r.id);
        expect(await list('ahos')).not.toContain(reqId);
        expect(await list('ssjB')).not.toContain(reqId);
        expect(await list('cup')).toContain(reqId);
        expect((await as(request(app).post(api(`/role-requests/${reqId}/approve`)), tok.ahos)).status).toBe(403);
        expect((await as(request(app).post(api(`/role-requests/${reqId}/approve`)), tok.ssjB)).status).toBe(403);
        expect((await as(request(app).get(api('/role-requests')), tok.user)).status).toBe(403);
        expect((await as(request(app).post(api(`/role-requests/${reqId}/reject`)), tok.cup).send({})).status).toBe(400);
        // พิจารณาไม่ได้ (403) / ไม่อนุมัติโดยไม่มีเหตุผล (400) = ไม่แจ้งผู้ขอ
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
        expect(notify.sendMail).not.toHaveBeenCalled();
        const ap = await as(request(app).post(api(`/role-requests/${reqId}/approve`)), tok.cup);
        expect(ap.status).toBe(200);
        expect(await roleOf('user')).toEqual({ role: 'admin_hos', active_session_id: null });
        expect(await notes('user', 'อนุมัติการเปลี่ยนสิทธิ์แล้ว')).toBe(1);
        // ผู้ขอ (ขอเอง = ไม่มีผู้ยื่นแทน) ได้ LINE ส่วนตัว + อีเมลของตนเอง แจ้งว่าอนุมัติแล้วและต้องเข้าสู่ระบบใหม่
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);
        const [lineTo, lineText] = notify.sendLineToUser.mock.calls[0];
        expect(lineTo).toBe(U.user);
        expect(lineText).toContain('✅ คำขอเปลี่ยนสิทธิ์การใช้งานอนุมัติแล้ว');
        expect(lineText).toContain('User รพ. → Admin รพ.');
        expect(lineText).toContain('เข้าสู่ระบบใหม่');
        expect(notify.sendMail).toHaveBeenCalledTimes(1);
        expect(notify.sendMail).toHaveBeenCalledWith('test_rr_user@test.local', expect.stringContaining('อนุมัติแล้ว'), expect.stringContaining('Admin รพ.'));
        expect((await as(request(app).post(api(`/role-requests/${reqId}/approve`)), tok.cup)).status).toBe(409);
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);   // พิจารณาซ้ำ (409) ไม่แจ้งซ้ำ
    });

    test('ผู้ดูแลระดับพื้นที่ยื่นแทน: ในขอบเขตเท่านั้น, ผู้ยื่นอนุมัติเองไม่ได้, ผู้ใช้ยกเลิกได้', async () => {
        const notAdmin = await as(request(app).post(api('/role-requests')), tok.user2).send({ user_id: U.user, role: 'user_ssj', note: 'x' });
        expect(notAdmin.status).toBe(403);
        const out = await as(request(app).post(api('/role-requests')), tok.ahosZ).send({ user_id: U.user2, role: 'user_ssj', note: 'x' });
        expect(out.body.code).toBe('OUT_OF_SCOPE');
        expect(notify.notifyAdmins).not.toHaveBeenCalled();   // ยื่นแทนไม่ได้ (403) = ไม่แจ้งช่องทางภายนอก
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
        const ok = await as(request(app).post(api('/role-requests')), tok.ahos).send({ user_id: U.user2, role: 'user_ssj', note: 'ย้ายไปปฏิบัติงานที่ สสจ.' });
        expect(ok.status).toBe(200);
        const id = ok.body.data.id;
        expect(await notes('user2', 'มีการยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน')).toBe(1);
        // ยื่นแทน: ช่องทางกลางระบุผู้ยื่นแทน + ผู้ถูกยื่นแทน (user2) ได้ LINE + อีเมล | ผู้ยื่นแทน (ahos) ตัดสินเองไม่ได้ = ไม่ได้รับแจ้งขอพิจารณา
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [, , text] = notify.notifyAdmins.mock.calls[0];
        expect(text).toContain('🙋 ยื่นโดยผู้ดูแล:');
        expect(text).toContain('test_rr_ahos');
        expect(text).toContain('🔑 ขอเปลี่ยนสิทธิ์: User รพ. → User SSJ');
        expect(text).toContain('ย้ายไปปฏิบัติงานที่ สสจ.');
        const lineTo = notify.sendLineToUser.mock.calls.map(c => c[0]);
        expect(lineTo).toContain(U.user2);
        expect(lineTo).not.toContain(U.ahos);
        expect(notify.sendLineToUser.mock.calls.find(c => c[0] === U.user2)[1]).toContain('มีการยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน');
        expect(notify.sendMail).toHaveBeenCalledWith('test_rr_user2@test.local', expect.stringContaining('ยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน'), expect.stringContaining('test_rr_ahos'));
        expect(notify.sendMail.mock.calls.map(c => c[0])).not.toContain('test_rr_ahos@test.local');
        expect(await notes('ahos', 'คำขอเปลี่ยนสิทธิ์การใช้งาน')).toBe(0);
        const filed = await as(request(app).get(api('/role-requests')), tok.ahos);
        expect(filed.body.data.filed.map(r => r.id)).toContain(id);
        expect(filed.body.data.requests.map(r => r.id)).not.toContain(id);
        expect((await as(request(app).post(api(`/role-requests/${id}/approve`)), tok.ahos)).status).toBe(403);
        const c = await as(request(app).post(api(`/role-requests/${id}/cancel`)), tok.user2);
        expect(c.status).toBe(200);
        expect((await as(request(app).post(api(`/role-requests/${id}/cancel`)), tok.user2)).status).toBe(404);
        expect((await roleOf('user2')).role).toBe('user_hos');
    });

    test('สิทธิ์เปลี่ยนหลังยื่นคำขอ = อนุมัติไม่ได้ (409) / ไม่อนุมัติพร้อมเหตุผล', async () => {
        const ok = await as(request(app).post(api('/my-role-request')), tok.user2).send({ role: 'user_cup', note: 'ดูแลทั้งอำเภอ' });
        const id = ok.body.data.id;
        await db.query("UPDATE users SET role = 'user_sso' WHERE id = ?", [U.user2]);
        const ap = await as(request(app).post(api(`/role-requests/${id}/approve`)), tok.sa);
        expect(ap.body.code).toBe('ROLE_CHANGED');
        expect(notify.sendLineToUser).not.toHaveBeenCalledWith(U.user2, expect.stringContaining('อนุมัติแล้ว'));   // อนุมัติไม่สำเร็จ (409) = ไม่แจ้งว่าอนุมัติ
        const rj = await as(request(app).post(api(`/role-requests/${id}/reject`)), tok.sa).send({ note: 'ยังไม่ได้รับมอบหมาย' });
        expect(rj.status).toBe(200);
        expect(await notes('user2', 'ไม่อนุมัติการเปลี่ยนสิทธิ์')).toBe(1);
        expect((await roleOf('user2')).role).toBe('user_sso');
        // ไม่อนุมัติ: ผู้ขอได้ LINE + อีเมล พร้อมเหตุผล (ขอเอง = ไม่มีผู้ยื่นแทน)
        const decided = notify.sendLineToUser.mock.calls.filter(c => c[0] === U.user2);
        expect(decided.length).toBe(1);
        expect(decided[0][1]).toContain('❌ คำขอเปลี่ยนสิทธิ์การใช้งานไม่อนุมัติ');
        expect(decided[0][1]).toContain('ยังไม่ได้รับมอบหมาย');
        expect(notify.sendMail).toHaveBeenCalledWith('test_rr_user2@test.local', expect.stringContaining('ไม่อนุมัติ'), expect.stringContaining('ยังไม่ได้รับมอบหมาย'));
    });

    test('ยื่นแทนแล้วอนุมัติ: ผู้ถูกยื่นแทนและผู้ยื่นแทนได้รับแจ้งผลทั้งคู่ (LINE + อีเมล)', async () => {
        // ต่อจากข้อก่อน: user2 เป็น user_sso (ถูกแก้ตรงในข้อก่อน) และไม่มีคำขอค้าง
        const filed = await as(request(app).post(api('/role-requests')), tok.ahos).send({ user_id: U.user2, role: 'user_cup', note: 'ดูแลทั้งอำเภอ (ยื่นแทน)' });
        expect(filed.status).toBe(200);
        jest.clearAllMocks();
        const ap = await as(request(app).post(api(`/role-requests/${filed.body.data.id}/approve`)), tok.sa);
        expect(ap.status).toBe(200);
        expect((await roleOf('user2')).role).toBe('user_cup');
        const calls = notify.sendLineToUser.mock.calls;
        expect(calls.map(c => c[0])).toEqual([U.user2, U.ahos]);
        expect(calls[0][1]).toContain('✅ คำขอเปลี่ยนสิทธิ์การใช้งานอนุมัติแล้ว');
        expect(calls[0][1]).toContain('User รพ.สต. → User CUP');
        expect(calls[1][1]).toContain('✅ คำขอเปลี่ยนสิทธิ์การใช้งานที่ท่านยื่นแทนอนุมัติแล้ว');
        expect(calls[1][1]).toContain('test_rr_user2');
        expect(notify.sendMail).toHaveBeenCalledWith('test_rr_user2@test.local', expect.stringContaining('อนุมัติแล้ว'), expect.any(String));
        expect(notify.sendMail).toHaveBeenCalledWith('test_rr_ahos@test.local', expect.stringContaining('ที่ท่านยื่นแทนอนุมัติแล้ว'), expect.stringContaining('User CUP'));
    });
});
