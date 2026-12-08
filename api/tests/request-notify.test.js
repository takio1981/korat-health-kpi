/**
 * แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram) ของคำขอเปลี่ยนกลุ่มงาน + คำขอเพิ่มกลุ่มงาน (8 ธ.ค. 2569 — ผู้ใช้สั่ง)
 *   - ยื่นคำขอ  → notifyAdmins() ช่องทางกลาง (ตามสวิตช์ notif_*_enabled) + ผู้ดูแล สสจ. ของกลุ่มงานที่ขอเพิ่มแบบส่วนตัว (LINE + อีเมล)
 *   - ตัดสินแล้ว → ผู้ขอได้ LINE ส่วนตัว + อีเมลของตนเอง
 *   - ข้อความจากผู้ใช้ผ่านการกรอง (ข้อความล้วนไม่มี < > & / HTML อีเมล escape) และความล้มเหลวของช่องทางภายนอกไม่ทำให้คำขอล้ม
 * ไม่ส่งจริง — ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง (CLAUDE.md) จึง mock core/notify แล้วตรวจการเรียก/เนื้อหา
 */
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLineToUser: jest.fn(async () => true), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() };
});
require('./setup');
const db = require('../db');
const notify = require('../core/notify');
const rn = require('../services/request-notify');

const KEYS = ['notif_telegram_enabled', 'notif_email_enabled', 'notif_line_enabled'];
let saved = [], hos, savedAppUrl;

beforeAll(async () => {
    savedAppUrl = process.env.APP_URL;
    // สวิตช์ในฐานทดสอบอาจถูกตั้งไว้ — เก็บค่าเดิมแล้วล้างให้ทดสอบค่าตั้งต้น (เปิดทั้งหมด) และคืนค่าท้ายไฟล์
    const [rows] = await db.query('SELECT setting_key, setting_value, description FROM system_settings WHERE setting_key IN (?)', [KEYS]);
    saved = rows;
    await db.query('DELETE FROM system_settings WHERE setting_key IN (?)', [KEYS]);
    [[hos]] = await db.query('SELECT hoscode, hosname FROM chospital ORDER BY hoscode LIMIT 1');
});
afterAll(async () => {
    if (savedAppUrl === undefined) delete process.env.APP_URL; else process.env.APP_URL = savedAppUrl;
    await db.query('DELETE FROM system_settings WHERE setting_key IN (?)', [KEYS]);
    for (const r of saved) await db.query('INSERT INTO system_settings (setting_key, setting_value, description) VALUES (?, ?, ?)', [r.setting_key, r.setting_value, r.description]);
});
beforeEach(async () => {
    jest.clearAllMocks();
    delete process.env.APP_URL;
    await db.query('DELETE FROM system_settings WHERE setting_key IN (?)', [KEYS]);
});

const requester = () => ({ id: 501, username: 'u<b>1', firstname: '<script>alert(1)</script>', lastname: 'A&B', role: 'user_hos', hospcode: hos.hoscode, email: 'self@test.local' });

describe('ยื่นคำขอ → ผู้อนุมัติ', () => {
    test('ขอเปลี่ยนกลุ่มงาน: ช่องทางกลาง 1 ครั้ง ข้อความล้วนไม่มี < > & และ HTML อีเมล escape', async () => {
        const out = await rn.notifyRequestSubmitted({ kind: 'dept_change', requester: requester(), fromDept: 'กลุ่มงาน ก', toDept: 'กลุ่มงาน ข', reasons: 'ย้ายสังกัด, อื่น ๆ', note: 'ตามคำสั่ง <b>1</b> & 2' });
        expect(out).toEqual({ central: true, personal: 0 });
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [subject, html, text, opts] = notify.notifyAdmins.mock.calls[0];
        expect(subject).toContain('คำขอเปลี่ยนกลุ่มงานรอการอนุมัติ');
        expect(opts).toEqual({ telegram: true, email: true, line: true });
        // ข้อความล้วน (Telegram ใช้ parse_mode HTML, LINE ตัด tag): ห้ามมี < > & จากข้อมูลผู้ใช้
        expect(text).not.toMatch(/[<>&]/);
        expect(text).toContain('‹script›alert(1)‹/script›');
        expect(text).toContain('＆');
        expect(text).toContain('กลุ่มงาน ก → กลุ่มงาน ข');
        expect(text).toContain('ย้ายสังกัด, อื่น ๆ');
        expect(text).toContain('ตามคำสั่ง ‹b›1‹/b› ＆ 2');
        expect(text).toContain(rn.plain(hos.hosname));
        expect(text).toContain('User รพ.');
        expect(text).toContain('ผู้ดูแลระบบสูงสุด (Super Admin) เท่านั้น');
        expect(text).toContain('https://apikorat.moph.go.th/khupskpi/users');
        // HTML อีเมล: escape ครบ ไม่มี tag จากข้อมูลผู้ใช้
        expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
        expect(html).not.toContain('<script>');
        expect(html).toContain('A&amp;B');
        expect(html).toContain('กลุ่มงานใหม่');
    });

    test('สวิตช์ช่องทางกลางในหน้าตั้งค่า (notif_*_enabled = false) มีผลกับ notifyAdmins', async () => {
        await db.query("INSERT INTO system_settings (setting_key, setting_value) VALUES ('notif_line_enabled', 'false'), ('notif_telegram_enabled', 'false')");
        await rn.notifyRequestSubmitted({ kind: 'dept_change', requester: requester(), fromDept: 'ก', toDept: 'ข', reasons: 'ย้ายสังกัด' });
        expect(notify.notifyAdmins.mock.calls[0][3]).toEqual({ telegram: false, email: true, line: false });
    });

    test('ขอเพิ่มกลุ่มงาน: ผู้ดูแล สสจ. ของกลุ่มงานได้ LINE + อีเมลส่วนตัว — ข้าม super_admin (ได้ทางช่องทางกลาง) และตัวผู้ขอเอง', async () => {
        const approvers = [
            { id: 11, role: 'admin_ssj', email: 'ssj@test.local' },
            { id: 12, role: 'super_admin', email: 'sa@test.local' },
            { id: 501, role: 'admin_ssj', email: 'self@test.local' },   // ผู้ขอเอง
            { id: 13, role: 'admin_ssj', email: null },                   // ไม่มีอีเมล → LINE อย่างเดียว
        ];
        const out = await rn.notifyRequestSubmitted({ kind: 'dept_add', requester: requester(), fromDept: 'กลุ่มงาน ก', toDept: 'กลุ่มงาน ข', reasons: 'รับผิดชอบตัวชี้วัดของกลุ่มงานนี้ร่วมด้วย', note: '', personalApprovers: approvers });
        expect(out).toEqual({ central: true, personal: 2 });
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [subject, , text] = notify.notifyAdmins.mock.calls[0];
        expect(subject).toContain('คำขอเพิ่มกลุ่มงานรอการอนุมัติ');
        expect(text).toContain('ขอเพิ่ม: กลุ่มงาน ข (กลุ่มงานหลัก: กลุ่มงาน ก)');
        expect(text).toContain('ผู้ดูแลระบบสูงสุด หรือผู้ดูแล สสจ. ของกลุ่มงานนั้น');
        expect(text).not.toContain('รายละเอียด');   // ไม่มี note = ไม่แสดงบรรทัด
        expect(notify.sendLineToUser.mock.calls.map(c => c[0])).toEqual([11, 13]);
        expect(notify.sendLineToUser.mock.calls[0][1]).toBe(text);
        expect(notify.sendMail).toHaveBeenCalledTimes(1);
        expect(notify.sendMail).toHaveBeenCalledWith('ssj@test.local', subject, expect.stringContaining('กลุ่มงาน ข'));
    });

    test('ช่องทางภายนอกล้มเหลว = ไม่โยนข้อผิดพลาด (คำขอไม่ล้ม) และส่งส่วนตัวต่อได้', async () => {
        const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
        notify.notifyAdmins.mockRejectedValueOnce(new Error('smtp down'));
        const out = await rn.notifyRequestSubmitted({ kind: 'dept_add', requester: requester(), fromDept: 'ก', toDept: 'ข', reasons: 'x', personalApprovers: [{ id: 11, role: 'admin_ssj', email: 'ssj@test.local' }] });
        expect(out).toEqual({ central: false, personal: 1 });
        expect(notify.sendLineToUser).toHaveBeenCalledWith(11, expect.any(String));
        notify.sendLineToUser.mockRejectedValueOnce(new Error('line down'));
        await expect(rn.notifyRequestSubmitted({ kind: 'dept_change', requester: requester(), fromDept: 'ก', toDept: 'ข', reasons: 'x', personalApprovers: [{ id: 11, role: 'admin_ssj' }] })).resolves.toEqual({ central: true, personal: 0 });
        spy.mockRestore();
    });

    test('ชนิดคำขอที่ไม่รู้จัก/ข้อมูลไม่ครบ = ไม่ส่งและไม่โยนข้อผิดพลาด', async () => {
        await expect(rn.notifyRequestSubmitted({ kind: 'bogus', requester: requester() })).resolves.toEqual({ central: false, personal: 0 });
        await expect(rn.notifyRequestDecided({ kind: 'bogus', requester: requester(), approved: true })).resolves.toEqual({ line: false, email: false });
        await expect(rn.notifyRequestDecided({ kind: 'dept_add', requester: null })).resolves.toEqual({ line: false, email: false });
        expect(notify.notifyAdmins).not.toHaveBeenCalled();
        expect(notify.sendLineToUser).not.toHaveBeenCalled();
    });
});

describe('คำขอเปลี่ยนสิทธิ์ (Role)', () => {
    const target = () => ({ id: 501, username: 'u1', firstname: 'สมชาย', lastname: 'ใจดี', role: 'user_hos', hospcode: hos.hoscode, email: 'self@test.local' });
    const filer = { id: 601, username: 'ahos1', firstname: 'สมหญิง', lastname: 'ดูแล', email: 'ahos@test.local' };

    test('ขอเอง: ช่องทางกลาง + ส่วนตัวถึงผู้ดูแลที่ตัดสินได้ (ข้าม super_admin / ผู้ขอเอง) — ไม่มีแจ้งผู้ถูกยื่นแทน และข้อความล้วนกรองอักขระ', async () => {
        const approvers = [
            { id: 11, role: 'admin_ssj', email: 'ssj@test.local' },
            { id: 12, role: 'super_admin', email: 'sa@test.local' },
            { id: 13, role: 'admin_cup', email: null },            // ไม่มีอีเมล → LINE อย่างเดียว
            { id: 501, role: 'admin_hos', email: 'self@test.local' },   // ตัวผู้ขอเอง
        ];
        const out = await rn.notifyRequestSubmitted({
            kind: 'role_change', requester: target(), fromDept: 'กลุ่มงาน ก', reasons: 'ได้รับมอบหมายเป็นผู้ดูแล <รพ.> & อื่น ๆ',
            role: { from: 'user_hos', to: 'admin_hos' }, personalApprovers: approvers,
        });
        expect(out).toEqual({ central: true, personal: 2 });
        expect(notify.notifyAdmins).toHaveBeenCalledTimes(1);
        const [subject, html, text, opts] = notify.notifyAdmins.mock.calls[0];
        expect(subject).toContain('คำขอเปลี่ยนสิทธิ์การใช้งานรอการอนุมัติ');
        expect(opts).toEqual({ telegram: true, email: true, line: true });
        expect(text).toContain('🔑 ขอเปลี่ยนสิทธิ์: User รพ. → Admin รพ.');
        expect(text).toContain('🏢 กลุ่มงาน: กลุ่มงาน ก');
        expect(text).toContain('📝 เหตุผล: ได้รับมอบหมายเป็นผู้ดูแล ‹รพ.› ＆ อื่น ๆ');
        expect(text).toContain(rn.plain(hos.hosname));
        expect(text).toContain('ผู้ดูแลที่มีระดับสูงกว่าตามขอบเขต หรือผู้ดูแลระบบสูงสุด');
        expect(text).toContain('https://apikorat.moph.go.th/khupskpi/users');
        expect(text).not.toMatch(/[<>&]/);
        expect(text).not.toContain('📋 สิทธิ์:');        // สิทธิ์ปัจจุบันอยู่ในบรรทัดเปลี่ยนสิทธิ์แล้ว ไม่แสดงซ้ำ
        expect(text).not.toContain('ยื่นโดยผู้ดูแล');
        expect(html).toContain('สิทธิ์ที่ขอ');
        expect(html).toContain('Admin รพ.');
        expect(html).toContain('&lt;รพ.&gt; &amp; อื่น ๆ');
        expect(html).not.toContain('<รพ.>');
        expect(notify.sendLineToUser.mock.calls.map(c => c[0])).toEqual([11, 13]);
        expect(notify.sendLineToUser.mock.calls[0][1]).toBe(text);
        expect(notify.sendMail).toHaveBeenCalledTimes(1);
        expect(notify.sendMail).toHaveBeenCalledWith('ssj@test.local', subject, html);
        expect(out.target).toBeUndefined();
    });

    test('ผู้ดูแลยื่นแทน: ข้อความมีผู้ยื่นแทน + ผู้ถูกยื่นแทนได้ LINE + อีเมล + ผู้ยื่นแทนไม่อยู่ในผู้อนุมัติส่วนตัว', async () => {
        const out = await rn.notifyRequestSubmitted({
            kind: 'role_change', requester: target(), fromDept: null, reasons: 'ย้ายไปปฏิบัติงานที่ สสจ.',
            role: { from: 'user_hos', to: 'user_ssj' }, filedBy: filer,
            personalApprovers: [{ id: 11, role: 'admin_ssj', email: 'ssj@test.local' }, { id: 601, role: 'admin_hos', email: 'ahos@test.local' }],
        });
        expect(out.central).toBe(true);
        expect(out.personal).toBe(1);
        expect(out.target).toEqual({ line: true, email: true });
        const [, , text] = notify.notifyAdmins.mock.calls[0];
        expect(text).toContain('🙋 ยื่นโดยผู้ดูแล: สมหญิง ดูแล (ahos1)');
        expect(text).toContain('🔑 ขอเปลี่ยนสิทธิ์: User รพ. → User SSJ');
        expect(text).toContain('🏢 กลุ่มงาน: ไม่ระบุ');
        // LINE: ผู้อนุมัติ 11 ก่อน แล้วผู้ถูกยื่นแทน 501 — ผู้ยื่นแทน 601 ไม่ได้รับ
        expect(notify.sendLineToUser.mock.calls.map(c => c[0])).toEqual([11, 501]);
        const targetText = notify.sendLineToUser.mock.calls[1][1];
        expect(targetText).toContain('มีการยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน');
        expect(targetText).toContain('สมหญิง ดูแล (ahos1)');
        expect(targetText).toContain('User รพ. → User SSJ');
        expect(targetText).toContain('รอผู้ดูแลระดับสูงกว่าอนุมัติ');
        expect(notify.sendMail).toHaveBeenCalledWith('ssj@test.local', expect.any(String), expect.any(String));
        expect(notify.sendMail).toHaveBeenCalledWith('self@test.local', expect.stringContaining('ยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน'), expect.stringContaining('สมหญิง ดูแล (ahos1)'));
        expect(notify.sendMail).not.toHaveBeenCalledWith('ahos@test.local', expect.anything(), expect.anything());
    });

    test('ตัดสินแล้ว (ยื่นแทน): ผู้ขอ + ผู้ยื่นแทนได้ LINE + อีเมล — อนุมัติบอกให้เข้าสู่ระบบใหม่', async () => {
        const req = { id: 501, email: 'self@test.local', username: 'u1', firstname: 'สมชาย', lastname: 'ใจดี' };
        const out = await rn.notifyRequestDecided({ kind: 'role_change', requester: req, approved: true, role: { from: 'user_hos', to: 'admin_hos' }, filer });
        expect(out).toEqual({ line: true, email: true, filer: { line: true, email: true } });
        const calls = notify.sendLineToUser.mock.calls;
        expect(calls.map(c => c[0])).toEqual([501, 601]);
        expect(calls[0][1]).toContain('✅ คำขอเปลี่ยนสิทธิ์การใช้งานอนุมัติแล้ว');
        expect(calls[0][1]).toContain('🔑 สิทธิ์: User รพ. → Admin รพ.');
        expect(calls[0][1]).toContain('เข้าสู่ระบบใหม่');
        expect(calls[1][1]).toContain('✅ คำขอเปลี่ยนสิทธิ์การใช้งานที่ท่านยื่นแทนอนุมัติแล้ว');
        expect(calls[1][1]).toContain('สมชาย ใจดี (u1)');
        expect(notify.sendMail).toHaveBeenCalledWith('self@test.local', expect.stringContaining('อนุมัติแล้ว'), expect.stringContaining('Admin รพ.'));
        expect(notify.sendMail).toHaveBeenCalledWith('ahos@test.local', expect.stringContaining('ที่ท่านยื่นแทนอนุมัติแล้ว'), expect.stringContaining('สมชาย ใจดี'));
    });

    test('ไม่อนุมัติ (ขอเอง): ผู้ขอเท่านั้น ไม่มี key filer — เหตุผลกรอง < > ใน LINE และ escape ในอีเมล', async () => {
        const req = { id: 501, email: 'self@test.local', username: 'u1', firstname: 'สมชาย', lastname: 'ใจดี' };
        const out = await rn.notifyRequestDecided({ kind: 'role_change', requester: req, approved: false, role: { from: 'user_hos', to: 'admin_hos' }, note: 'ยังไม่ได้รับมอบหมาย <งาน>' });
        expect(out).toEqual({ line: true, email: true });
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);
        const text = notify.sendLineToUser.mock.calls[0][1];
        expect(text).toContain('❌ คำขอเปลี่ยนสิทธิ์การใช้งานไม่อนุมัติ');
        expect(text).toContain('เหตุผล: ยังไม่ได้รับมอบหมาย ‹งาน›');
        expect(text).not.toMatch(/[<>]/);
        const [, subject, html] = notify.sendMail.mock.calls[0];
        expect(subject).toContain('ไม่อนุมัติ');
        expect(html).toContain('ยังไม่ได้รับมอบหมาย &lt;งาน&gt;');
    });

    test('ผู้ยื่นแทนเป็นคนเดียวกับผู้ขอ = ไม่ส่งซ้ำ | ผู้ขอไม่ได้ผูก LINE = line:false แต่ยังส่งอีเมล', async () => {
        const req = { id: 501, email: 'self@test.local', username: 'u1', firstname: 'สมชาย', lastname: 'ใจดี' };
        notify.sendLineToUser.mockResolvedValueOnce(false);
        const out = await rn.notifyRequestDecided({ kind: 'role_change', requester: req, approved: true, role: { from: 'user', to: 'user_hos' }, filer: { ...filer, id: 501 } });
        expect(out).toEqual({ line: false, email: true });
        expect(notify.sendLineToUser).toHaveBeenCalledTimes(1);
        expect(notify.sendMail).toHaveBeenCalledTimes(1);
    });
});

describe('ตัดสินคำขอ → ผู้ขอ', () => {
    const req = () => ({ id: 501, email: 'u1@test.local', username: 'u1', firstname: 'สมชาย', lastname: 'ใจดี' });

    test('อนุมัติเปลี่ยนกลุ่มงาน: LINE ส่วนตัว + อีเมล บอกให้เข้าสู่ระบบใหม่', async () => {
        const out = await rn.notifyRequestDecided({ kind: 'dept_change', requester: req(), approved: true, toDept: 'กลุ่มงาน ข', note: null });
        expect(out).toEqual({ line: true, email: true });
        const [uid, text] = notify.sendLineToUser.mock.calls[0];
        expect(uid).toBe(501);
        expect(text).toContain('✅ คำขอเปลี่ยนกลุ่มงานอนุมัติแล้ว');
        expect(text).toContain('เข้าสู่ระบบใหม่');
        expect(text).toContain('กลุ่มงาน ข');
        const [to, subject, html] = notify.sendMail.mock.calls[0];
        expect(to).toBe('u1@test.local');
        expect(subject).toContain('อนุมัติแล้ว');
        expect(html).toContain('กลุ่มงาน ข');
        expect(html).toContain('สมชาย ใจดี');
    });

    test('อนุมัติเพิ่มกลุ่มงาน: ข้อความเฉพาะการเพิ่ม (ไม่บอกให้เข้าสู่ระบบใหม่)', async () => {
        await rn.notifyRequestDecided({ kind: 'dept_add', requester: req(), approved: true, toDept: 'กลุ่มงาน ข' });
        const text = notify.sendLineToUser.mock.calls[0][1];
        expect(text).toContain('คำขอเพิ่มกลุ่มงานอนุมัติแล้ว');
        expect(text).toContain('บันทึกผลงานตัวชี้วัดของกลุ่มงานนี้ได้แล้ว');
        expect(text).not.toContain('เข้าสู่ระบบใหม่');
    });

    test('ไม่อนุมัติ: แสดงเหตุผล (กรอง < >) — ไม่มีอีเมล = LINE อย่างเดียว, ผู้ใช้ไม่ได้ผูก LINE = line:false', async () => {
        notify.sendLineToUser.mockResolvedValueOnce(false);
        const out = await rn.notifyRequestDecided({ kind: 'dept_change', requester: { ...req(), email: null }, approved: false, toDept: 'กลุ่มงาน ข', note: 'ยังไม่มี<คำสั่ง>ย้าย' });
        expect(out).toEqual({ line: false, email: false });
        expect(notify.sendMail).not.toHaveBeenCalled();
        const text = notify.sendLineToUser.mock.calls[0][1];
        expect(text).toContain('❌ คำขอเปลี่ยนกลุ่มงานไม่อนุมัติ');
        expect(text).toContain('เหตุผล: ยังไม่มี‹คำสั่ง›ย้าย');
        expect(text).not.toMatch(/[<>]/);
    });

    test('ไม่อนุมัติ + มีอีเมล: เหตุผลอยู่ในอีเมลแบบ escape', async () => {
        await rn.notifyRequestDecided({ kind: 'dept_add', requester: req(), approved: false, toDept: 'กลุ่มงาน ข', note: 'ไม่ตรง <b>เงื่อนไข</b>' });
        const [, subject, html] = notify.sendMail.mock.calls[0];
        expect(subject).toContain('ไม่อนุมัติ');
        expect(html).toContain('ไม่ตรง &lt;b&gt;เงื่อนไข&lt;/b&gt;');
        expect(html).not.toContain('<b>เงื่อนไข</b>');
    });
});

describe('ตัวช่วย', () => {
    test('appUrl: ไม่ตั้ง APP_URL = โดเมนระบบจริง | รองรับ APP_URL ทั้งแบบมี/ไม่มี /khupskpi และ / ท้าย', () => {
        expect(rn.appUrl('/users')).toBe('https://apikorat.moph.go.th/khupskpi/users');
        process.env.APP_URL = 'https://x.example/';
        expect(rn.appUrl('/users')).toBe('https://x.example/khupskpi/users');
        process.env.APP_URL = 'https://x.example/khupskpi';
        expect(rn.appUrl('/users')).toBe('https://x.example/khupskpi/users');
        process.env.APP_URL = 'http://localhost:8881/khupskpi/';
        expect(rn.appUrl('/login')).toBe('http://localhost:8881/khupskpi/login');
    });

    test('plain: รวมบรรทัด และแทน < > & ด้วยอักขระที่ปลอดภัย', () => {
        expect(rn.plain('a\r\nb\nc')).toBe('a b c');
        expect(rn.plain('<i>x</i> & y')).toBe('‹i›x‹/i› ＆ y');
        expect(rn.plain(null)).toBe('');
    });

    test('channelToggles: ไม่ตั้ง = เปิดทั้งหมด, ตั้ง false รายช่องทาง', async () => {
        expect(await rn.channelToggles()).toEqual({ telegram: true, email: true, line: true });
        await db.query("INSERT INTO system_settings (setting_key, setting_value) VALUES ('notif_email_enabled', 'false')");
        expect(await rn.channelToggles()).toEqual({ telegram: true, email: false, line: true });
    });
});
