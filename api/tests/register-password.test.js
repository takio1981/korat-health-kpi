/**
 * ลงทะเบียน: รหัสผ่านบังคับเฉพาะขั้นต่ำ 6 ตัวอักษร (3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ)
 *   เดิม POST /register บังคับให้รหัสผ่านมีพิมพ์เล็ก + พิมพ์ใหญ่ + ตัวเลข + อักขระพิเศษ ครบทุกชนิด
 *   ชื่อผู้ใช้งานไม่เคยบังคับให้ผสมชนิดอักขระ (ตรวจแค่ ≥ 6 ตัว + ชนิดอักขระที่ใช้ได้) — ล็อกพฤติกรรมไว้ด้วย
 *
 * ทุกคำขอตั้งเบอร์โทรไม่ครบ 10 หลักโดยตั้งใจ → ผ่านด่านชื่อผู้ใช้/รหัสผ่านแล้วหยุดที่ "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก"
 *   (ไม่สร้างผู้ใช้จริง และไม่ส่งแจ้งเตือนออกนอกเครื่อง — ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
 */
require('./setup');
const crypto = require('crypto');
const request = require('supertest');
const { cleanupTestUsers } = require('./helpers');

const PHONE_MSG = 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก';
const PW_SHORT_MSG = 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร';
const USER_SHORT_MSG = 'ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร';

let app, db, cid, seq = 0;

// เลขบัตรประชาชนที่ผ่าน Check Digit (Modulus 11) — สุ่มทุกรอบ และตรวจว่าไม่มีผู้ใช้ใช้เลขนี้อยู่ (ถ้ามี ด่านตรวจเลขซ้ำจะตอบก่อนถึงด่านรหัสผ่าน)
function makeCid() {
    let prefix = '8';
    for (let i = 0; i < 11; i++) prefix += Math.floor(Math.random() * 10);
    const d = prefix.split('').map(Number);
    let sum = 0;
    for (let i = 0; i < 12; i++) sum += d[i] * (13 - i);
    return prefix + String((11 - (sum % 11)) % 10);
}

beforeAll(async () => {
    ({ app } = require('../server'));
    db = require('../db');
    await cleanupTestUsers(db, 'test\\_rp\\_');
    for (let i = 0; i < 10; i++) {
        const c = makeCid();
        const hash = crypto.createHash('sha256').update(c).digest('hex');
        const [rows] = await db.query('SELECT id FROM users WHERE cid = ?', [hash]);
        if (!rows.length) { cid = c; break; }
    }
    if (!cid) throw new Error('สุ่มเลขบัตรที่ไม่ซ้ำกับผู้ใช้เดิมไม่ได้');
});

afterAll(async () => {
    await cleanupTestUsers(db, 'test\\_rp\\_');
});

// ชื่อผู้ใช้ไม่ซ้ำทุกคำขอ — ตัวจำกัดการเข้าสู่ระบบนับความล้มเหลวแยกตาม IP + ชื่อผู้ใช้
async function register(over = {}) {
    seq += 1;
    return request(app).post('/khupskpi/api/register').send({
        username: `test_rp_${seq}`,
        password: 'abcdef',
        firstname: 'ทดสอบ',
        lastname: 'ลงทะเบียน',
        hospcode: '00000',
        dept_id: 1,
        phone: '123',
        cid,
        ...over,
    });
}

describe('POST /register — รหัสผ่านขั้นต่ำ 6 ตัว ไม่บังคับชนิดอักขระ', () => {
    test.each([
        ['พิมพ์เล็กล้วน', 'abcdef'],
        ['พิมพ์ใหญ่ล้วน', 'ABCDEF'],
        ['ตัวเลขล้วน', '123456'],
        ['อักขระพิเศษล้วน', '!@#$%^'],
        ['พิมพ์เล็ก + ตัวเลข (ไม่มีพิมพ์ใหญ่/อักขระพิเศษ)', 'abcdef1'],
    ])('✅ %s ผ่านด่านรหัสผ่าน (หยุดที่ด่านเบอร์โทร)', async (_label, password) => {
        const res = await register({ password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PHONE_MSG);
    });

    test.each([
        ['4 ตัว', 'abcd'],
        ['5 ตัวแม้ครบทุกชนิด', 'Aa1!x'],
    ])('❌ สั้นกว่า 6 ตัว (%s) → 400', async (_label, password) => {
        const res = await register({ password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PW_SHORT_MSG);
    });

    test.each([
        ['ภาษาไทย', 'รหัสผ่านไทย'],
        ['มีช่องว่าง', 'abc def'],
    ])('❌ %s → 400 แจ้งชนิดอักขระที่ใช้ได้', async (_label, password) => {
        const res = await register({ password });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('a-z, A-Z, 0-9');
    });

    test.each([
        ['ตัวเลข', 1234567],
        ['อาร์เรย์', ['abcdef', 'x']],
        ['ออบเจ็กต์', { a: 'abcdefg' }],
    ])('❌ ค่าที่ไม่ใช่ข้อความ (%s) → 400 ไม่ใช่ 500', async (_label, password) => {
        const res = await register({ password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PW_SHORT_MSG);
    });
});

// รหัสผ่านในกลุ่มนี้ครบทุกชนิดเสมอ — ทดสอบเฉพาะชื่อผู้ใช้ ไม่ขึ้นกับนโยบายรหัสผ่าน (ต้องผ่านทั้งก่อนและหลังแก้)
describe('POST /register — ชื่อผู้ใช้งานขั้นต่ำ 6 ตัว ไม่บังคับให้ผสมชนิดอักขระ (พฤติกรรมเดิม ไม่เปลี่ยน)', () => {
    const password = 'Abcdef1!';

    test.each([
        ['พิมพ์เล็กล้วน', 'abcdef'],
        ['ตัวเลขล้วน', '123456'],
        ['พิมพ์ใหญ่ล้วน', 'ABCDEF'],
    ])('✅ %s ผ่านด่านชื่อผู้ใช้', async (_label, username) => {
        const res = await register({ username, password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PHONE_MSG);
    });

    test('❌ สั้นกว่า 6 ตัว → 400', async () => {
        const res = await register({ username: 'abcde', password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(USER_SHORT_MSG);
    });

    test('❌ ภาษาไทย → 400 (ยังจำกัดชนิดอักขระที่ใช้ได้)', async () => {
        const res = await register({ username: 'สมชาย123', password });
        expect(res.status).toBe(400);
        expect(res.body.message).toContain('a-z, A-Z, 0-9');
    });
});

test('ชุดทดสอบนี้ไม่สร้างผู้ใช้จริง (ทุกคำขอหยุดก่อนบันทึก)', async () => {
    const [[row]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE username LIKE 'test\\_rp\\_%'");
    expect(row.n).toBe(0);
});
