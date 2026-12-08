/**
 * คำขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลัก users.dept_id) (3 ธ.ค. 2569 — ผู้ใช้สั่ง)
 *   - ผู้ใช้และผู้ดูแลทุกระดับ (ยกเว้น super_admin) ขอเองได้ — เลือกเหตุผลด้วย checkbox (ต้องเลือกอย่างน้อย 1 ข้อ, "อื่น ๆ" ต้องระบุรายละเอียด)
 *   - เฉพาะ super_admin ที่ดู/อนุมัติ/ไม่อนุมัติได้ (ผู้ดูแลระดับอื่น = 403 แม้เป็น admin_ssj ของกลุ่มงานนั้น)
 *   - อนุมัติแล้ว: users.dept_id เปลี่ยน + ล้าง session + ลบแถวกลุ่มงานเพิ่มเติมที่ซ้ำกลุ่มงานใหม่
 * แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram — 8 ธ.ค. 2569): mock ที่ core/notify แล้วตรวจการเรียก — ไม่ส่งจริง
 * (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง) | เนื้อหาข้อความละเอียดอยู่ใน request-notify.test.js
 */
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLineToUser: jest.fn(async () => true), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() };
});
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const dc = require('../services/user-dept-change');
const notify = require('../core/notify');
jest.setTimeout(60000);

const api = (p) => '/khupskpi/api' + p;
const as = (r, t) => r.set('Authorization', `Bearer ${t}`);
let app, db, deptA, deptB, deptC, U = {}, tok = {};

describe('services/user-dept-change (ฟังก์ชันล้วน)', () => {
    test('เหตุผล: ต้องเลือกอย่างน้อย 1 ข้อ, รหัสต้องอยู่ในรายการ, "อื่น ๆ" ต้องมีรายละเอียด, ตัดซ้ำ', () => {
        expect(() => dc.normalizeReasons([], '')).toThrow(/อย่างน้อย 1 ข้อ/);
        expect(() => dc.normalizeReasons(undefined, '')).toThrow(/อย่างน้อย 1 ข้อ/);
        expect(() => dc.normalizeReasons(['hack'], '')).toThrow(/ไม่ถูกต้อง/);
        expect(() => dc.normalizeReasons(['other'], '  ')).toThrow(/อื่น ๆ/);
        expect(dc.normalizeReasons(['other'], 'ย้ายตามคำสั่ง')).toEqual({ codes: ['other'], note: 'ย้ายตามคำสั่ง' });
        expect(dc.normalizeReasons(['transfer', 'transfer', 'wrong_dept'], '')).toEqual({ codes: ['transfer', 'wrong_dept'], note: null });
        expect(dc.reasonsText('transfer,wrong_dept')).toContain('เลือกกลุ่มงานผิด');
    });
});

describe('API คำขอเปลี่ยนกลุ่มงาน', () => {
    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        await migrationsReady;
        db = require('../db');
        await cleanupTestUsers(db, 'test\\_dc\\_');
        await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_dc %'");
        const mkDept = async (n) => (await db.query('INSERT INTO departments (dept_name, dept_code) VALUES (?, ?)', [`test_dc ${n}`, `tdc${n}`]))[0].insertId;
        deptA = await mkDept('A'); deptB = await mkDept('B'); deptC = await mkDept('C');
        const [[h]] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 1');
        const hos = String(h.hoscode);
        const mk = async (name, role, dept) => {
            const u = await ensureTestUser(db, { username: `test_dc_${name}`, role, dept_id: dept, hospcode: hos });
            await db.query('UPDATE users SET role = ?, dept_id = ?, hospcode = ?, is_active = 1, active_session_id = ? WHERE id = ?', [role, dept, hos, 'sess-' + name, u.id]);
            U[name] = u.id;
            tok[name] = makeToken({ userId: u.id, username: `test_dc_${name}`, role, deptId: dept, hospcode: hos });
        };
        await mk('user', 'user_hos', deptA);
        await mk('admin', 'admin_ssj', deptA);     // ผู้ดูแลขอเองได้ แต่อนุมัติไม่ได้
        await mk('nodept', 'admin_cup', null);     // ไม่มีกลุ่มงานเดิม
        await mk('sa', 'super_admin', null);
    });

    afterAll(async () => {
        const ids = Object.values(U);
        await db.query('DELETE FROM user_dept_change_requests WHERE user_id IN (?)', [ids]);
        await db.query("DELETE FROM system_logs WHERE action_type LIKE 'DEPT\\_CHANGE%' AND user_id IN (?)", [ids]);
        await db.query('DELETE FROM notifications WHERE user_id IN (?)', [ids]);
        await db.query('DELETE FROM user_departments WHERE user_id IN (?)', [ids]);
        await cleanupTestUsers(db, 'test\\_dc\\_');
        await db.query('DELETE FROM departments WHERE id IN (?)', [[deptA, deptB, deptC]]);
    });

    beforeEach(() => jest.clearAllMocks());

    const notes = async (name, title) => Number((await db.query('SELECT COUNT(*) AS c FROM notifications WHERE user_id = ? AND title = ?', [U[name], title]))[0][0].c);
    const userRow = async (name) => (await db.query('SELECT dept_id, active_session_id FROM users WHERE id = ?', [U[name]]))[0][0];
    let reqId;

    test('GET /my-dept-change: คืนกลุ่มงานปัจจุบัน + รายการกลุ่มงานที่ขอได้ (ไม่รวมกลุ่มงานเดิม) + รายการเหตุผล', async () => {
        const r = await as(request(app).get(api('/my-dept-change')), tok.user);
        expect(r.status).toBe(200);
        expect(r.body.data.eligible).toBe(true);
        expect(r.body.data.current.dept_id).toBe(deptA);
        const ids = r.body.data.available.map(d => d.id);
        expect(ids).toContain(deptB);
        expect(ids).not.toContain(deptA);
        expect(r.body.data.reasons.map(x => x.code)).toEqual(dc.REASON_CODES);
        // super_admin ไม่ใช้การขอ
        const sa = await as(request(app).get(api('/my-dept-change')), tok.sa);
        expect(sa.body.data.eligible).toBe(false);
        expect(sa.body.data.available).toEqual([]);
    });

    test('ผู้ใช้ขอเอง: ต้องเลือกเหตุผล/กลุ่มงานที่ถูกต้อง, super_admin ขอไม่ได้, ขอซ้ำ = 409, แจ้ง super_admin', async () => {
        const post = (t, body) => as(request(app).post(api('/my-dept-change')), t).send(body);
        expect((await post(tok.user, { to_dept_id: deptB, reasons: [] })).body.code).toBe('REASON_REQUIRED');
        expect((await post(tok.user, { to_dept_id: deptB, reasons: ['nope'] })).body.code).toBe('BAD_REASON');
        expect((await post(tok.user, { to_dept_id: deptB, reasons: ['other'] })).body.code).toBe('NOTE_REQUIRED');
        expect((await post(tok.user, { reasons: ['transfer'] })).body.code).toBe('BAD_DEPT');
        expect((await post(tok.user, { to_dept_id: 99999999, reasons: ['transfer'] })).body.code).toBe('BAD_DEPT');
        expect((await post(tok.user, { to_dept_id: deptA, reasons: ['transfer'] })).body.code).toBe('SAME_DEPT');
        expect((await post(tok.sa, { to_dept_id: deptB, reasons: ['transfer'] })).status).toBe(403);
        // คำขอที่ไม่ผ่านการตรวจ = ไม่แจ้งช่องทางภายนอกเลย
        expect(notify.notifyAdmins).not.toHaveBeenCalled();
        const ok = await post(tok.user, { to_dept_id: deptB, reasons: ['transfer', 'indicator_owner'], note: 'ย้ายตามคำสั่งที่ 1/2569' });
        expect(ok.status).toBe(200);
        reqId = ok.body.data.id;
        // ยื่นสำเร็จ = แจ้งช่องทางกลาง (Telegram/LINE กลุ่ม/อีเมลผู้ดูแล) 1 ครั้ง — super_admin ได้ทางช่องทางกลาง ไม่ส่งส่วนตัวซ้ำ
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [subject, , text, opts] = notify.notifyAdmins.mock.calls[0];
        expect(subject).toContain('คำขอเปลี่ยนกลุ่มงานรอการอนุมัติ');
        expect(opts).toEqual(expect.objectContaining({ telegram: expect.any(Boolean), email: expect.any(Boolean), line: expect.any(Boolean) }));
        expect(text).toContain('test_dc A → test_dc B');
        expect(text).toContain(dc.reasonsText('transfer,indicator_owner'));
        expect(text).toContain('ย้ายตามคำสั่งที่ 1/2569');
        expect(text).toContain('test_dc_user');
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
        expect((await post(tok.user, { to_dept_id: deptC, reasons: ['transfer'] })).status).toBe(409);
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);   // ขอซ้ำ (409) ไม่แจ้งซ้ำ
        expect(await notes('sa', 'คำขอเปลี่ยนกลุ่มงาน')).toBe(1);
        const mine = await as(request(app).get(api('/my-dept-change')), tok.user);
        expect(mine.body.data.pending).toEqual(expect.objectContaining({ id: reqId, to_dept_id: deptB, status: 'pending' }));
        expect(mine.body.data.pending.reason_labels.length).toBe(2);
        // ยังไม่อนุมัติ = กลุ่มงานไม่เปลี่ยน
        expect((await userRow('user')).dept_id).toBe(deptA);
    });

    test('ผู้ดูแล (admin_ssj) ขอเองได้ แต่ดูรายการ/อนุมัติไม่ได้ — เฉพาะ super_admin', async () => {
        const mine = await as(request(app).post(api('/my-dept-change')), tok.admin).send({ to_dept_id: deptC, reasons: ['reassigned'] });
        expect(mine.status).toBe(200);
        const adminReq = mine.body.data.id;
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);   // ผู้ดูแลที่ขอเอง = แจ้งช่องทางกลางเช่นกัน
        for (const n of ['admin', 'user', 'nodept']) {
            expect((await as(request(app).get(api('/dept-change-requests')), tok[n])).status).toBe(403);
            expect((await as(request(app).post(api(`/dept-change-requests/${reqId}/approve`)), tok[n])).status).toBe(403);
            expect((await as(request(app).post(api(`/dept-change-requests/${reqId}/reject`)), tok[n]).send({ note: 'x' })).status).toBe(403);
        }
        // ผู้ที่ไม่ใช่ super_admin พิจารณาไม่ได้ = ไม่มีข้อความแจ้งผลถึงผู้ขอ
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
        expect(notify.sendMail).not.toHaveBeenCalled();
        // คำขอยังรออนุมัติอยู่
        const [[st]] = await db.query('SELECT status FROM user_dept_change_requests WHERE id = ?', [reqId]);
        expect(st.status).toBe('pending');
        const list = await as(request(app).get(api('/dept-change-requests')), tok.sa);
        expect(list.status).toBe(200);
        const ids = list.body.data.requests.map(r => r.id);
        expect(ids).toEqual(expect.arrayContaining([reqId, adminReq]));
        const row = list.body.data.requests.find(r => r.id === reqId);
        expect(row.to_dept_name).toBe('test_dc B');
        expect(row.reason_labels.length).toBe(2);
        // ผู้ขอยกเลิกของตนเองได้ คนอื่นยกเลิกไม่ได้
        expect((await as(request(app).post(api(`/dept-change-requests/${adminReq}/cancel`)), tok.user)).status).toBe(404);
        expect((await as(request(app).post(api(`/dept-change-requests/${adminReq}/cancel`)), tok.admin)).status).toBe(200);
    });

    test('ไม่อนุมัติต้องมีเหตุผล — กลุ่มงานไม่เปลี่ยน แจ้งผู้ขอ แล้วขอใหม่ได้', async () => {
        const noNote = await as(request(app).post(api(`/dept-change-requests/${reqId}/reject`)), tok.sa).send({});
        expect(noNote.status).toBe(400);
        expect(notify.sendLineToUser).not.toHaveBeenCalled();   // ไม่อนุมัติโดยไม่มีเหตุผล = ไม่แจ้งผู้ขอ
        const rej = await as(request(app).post(api(`/dept-change-requests/${reqId}/reject`)), tok.sa).send({ note: 'ยังไม่มีคำสั่งย้าย' });
        expect(rej.status).toBe(200);
        expect((await userRow('user')).dept_id).toBe(deptA);
        expect(await notes('user', 'ไม่อนุมัติการเปลี่ยนกลุ่มงาน')).toBe(1);
        // ผู้ขอได้ LINE ส่วนตัว + อีเมลของตนเอง (เหตุผลที่ไม่อนุมัติอยู่ในข้อความ)
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);
        const [lineTo, lineText] = notify.sendLineToUser.mock.calls[0];
        expect(lineTo).toBe(U.user);
        expect(lineText).toContain('❌ คำขอเปลี่ยนกลุ่มงานไม่อนุมัติ');
        expect(lineText).toContain('ยังไม่มีคำสั่งย้าย');
        expect(notify.sendMail).toHaveBeenCalledTimes(1);
        expect(notify.sendMail).toHaveBeenCalledWith('test_dc_user@test.local', expect.stringContaining('ไม่อนุมัติ'), expect.stringContaining('ยังไม่มีคำสั่งย้าย'));
        expect((await as(request(app).post(api(`/dept-change-requests/${reqId}/approve`)), tok.sa)).status).toBe(409);   // พิจารณาแล้ว
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);   // พิจารณาซ้ำ (409) ไม่แจ้งซ้ำ
        const again = await as(request(app).post(api('/my-dept-change')), tok.user).send({ to_dept_id: deptB, reasons: ['wrong_dept'] });
        expect(again.status).toBe(200);
        reqId = again.body.data.id;
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);   // ยื่นคำขอใหม่หลังถูกปฏิเสธ = แจ้งผู้อนุมัติอีกครั้ง
    });

    test('อนุมัติ: dept_id เปลี่ยน + ล้าง session + ลบกลุ่มงานเพิ่มเติมที่ซ้ำ + แจ้งผู้ขอ', async () => {
        await db.query("INSERT INTO user_departments (user_id, dept_id, status) VALUES (?, ?, 'approved')", [U.user, deptB]);
        const ok = await as(request(app).post(api(`/dept-change-requests/${reqId}/approve`)), tok.sa).send({});
        expect(ok.status).toBe(200);
        expect(ok.body.data).toEqual(expect.objectContaining({ status: 'approved', to_dept_id: deptB, to_dept_name: 'test_dc B' }));
        const u = await userRow('user');
        expect(u.dept_id).toBe(deptB);
        expect(u.active_session_id).toBeNull();
        const [extra] = await db.query('SELECT 1 FROM user_departments WHERE user_id = ? AND dept_id = ?', [U.user, deptB]);
        expect(extra.length).toBe(0);
        expect(await notes('user', 'อนุมัติการเปลี่ยนกลุ่มงานแล้ว')).toBe(1);
        // ผู้ขอได้ LINE + อีเมล แจ้งว่าอนุมัติแล้วและต้องเข้าสู่ระบบใหม่ (กลุ่มงานอยู่ใน token)
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);
        const [lineTo, lineText] = notify.sendLineToUser.mock.calls[0];
        expect(lineTo).toBe(U.user);
        expect(lineText).toContain('✅ คำขอเปลี่ยนกลุ่มงานอนุมัติแล้ว');
        expect(lineText).toContain('test_dc B');
        expect(lineText).toContain('เข้าสู่ระบบใหม่');
        expect(notify.sendMail).toHaveBeenCalledWith('test_dc_user@test.local', expect.stringContaining('อนุมัติแล้ว'), expect.stringContaining('test_dc B'));
        const [[lg]] = await db.query("SELECT COUNT(*) AS c FROM system_logs WHERE action_type = 'DEPT_CHANGE_APPROVE' AND user_id = ?", [U.sa]);
        expect(Number(lg.c)).toBe(1);
        const hist = await as(request(app).get(api('/my-dept-change')), tok.user);
        expect(hist.body.data.current.dept_id).toBe(deptB);
        expect(hist.body.data.requests.find(r => r.id === reqId).status).toBe('approved');
    });

    test('กลุ่มงานของผู้ใช้เปลี่ยนไปแล้วหลังยื่นคำขอ → อนุมัติไม่ได้ (409 DEPT_CHANGED)', async () => {
        const r = await as(request(app).post(api('/my-dept-change')), tok.user).send({ to_dept_id: deptC, reasons: ['transfer'] });
        expect(r.status).toBe(200);
        await db.query('UPDATE users SET dept_id = ? WHERE id = ?', [deptA, U.user]);   // ผู้ดูแลแก้ตรงไปก่อน
        const ok = await as(request(app).post(api(`/dept-change-requests/${r.body.data.id}/approve`)), tok.sa).send({});
        expect(ok.status).toBe(409);
        expect(ok.body.code).toBe('DEPT_CHANGED');
        expect((await userRow('user')).dept_id).toBe(deptA);
        expect(notify.sendLineToUser).not.toHaveBeenCalled();   // อนุมัติไม่สำเร็จ = ไม่แจ้งผู้ขอว่าอนุมัติ
        expect(notify.sendMail).not.toHaveBeenCalled();
        await as(request(app).post(api(`/dept-change-requests/${r.body.data.id}/cancel`)), tok.user);
    });

    test('ผู้ใช้ที่ยังไม่มีกลุ่มงานขอได้ (from_dept_id = NULL) และอนุมัติได้', async () => {
        const r = await as(request(app).post(api('/my-dept-change')), tok.nodept).send({ to_dept_id: deptC, reasons: ['wrong_dept', 'other'], note: 'ลงทะเบียนโดยไม่ได้เลือกกลุ่มงาน' });
        expect(r.status).toBe(200);
        // ไม่มีกลุ่มงานเดิม = ข้อความแสดง "ไม่ระบุ" แทนชื่อกลุ่มงานเดิม + ไม่มี HTML จากข้อความของผู้ใช้
        const [, , submitText] = notify.notifyAdmins.mock.calls[0];
        expect(submitText).toContain('ไม่ระบุ → test_dc C');
        expect(submitText).toContain('ลงทะเบียนโดยไม่ได้เลือกกลุ่มงาน');
        const ok = await as(request(app).post(api(`/dept-change-requests/${r.body.data.id}/approve`)), tok.sa).send({});
        expect(ok.status).toBe(200);
        expect((await userRow('nodept')).dept_id).toBe(deptC);
        expect(notify.sendLineToUser).toHaveBeenCalledWith(U.nodept, expect.stringContaining('อนุมัติแล้ว'));
        expect(notify.sendMail).toHaveBeenCalledWith('test_dc_nodept@test.local', expect.stringContaining('อนุมัติแล้ว'), expect.any(String));
    });
});
