/**
 * ลงทะเบียน: ชื่อผู้ใช้งานบังคับเฉพาะขั้นต่ำ 6 ตัวอักษร ไม่จำกัดชนิดอักขระ (3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ)
 *   เดิม POST /register จำกัดชื่อผู้ใช้เป็น a-z A-Z 0-9 และอักขระพิเศษ (ไม่รองรับภาษาไทย/ช่องว่าง)
 *   ⚠️ รหัสผ่านไม่เปลี่ยน — ยังต้องมีพิมพ์เล็ก + พิมพ์ใหญ่ + ตัวเลข + อักขระพิเศษ ครบทุกชนิด (ผู้ใช้สั่งเฉพาะชื่อผู้ใช้) — ล็อกไว้ในไฟล์นี้ด้วย
 *
 * ทุกคำขอตั้งเบอร์โทรไม่ครบ 10 หลักโดยตั้งใจ → ผ่านด่านชื่อผู้ใช้/รหัสผ่านแล้วหยุดที่ "เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก"
 *   (ไม่สร้างผู้ใช้จริง และไม่ส่งแจ้งเตือนออกนอกเครื่อง — ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
 */
require('./setup');
const crypto = require('crypto');
const request = require('supertest');
const { cleanupTestUsers } = require('./helpers');

const PHONE_MSG = 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 10 หลัก';
const USER_SHORT_MSG = 'ชื่อผู้ใช้งานต้องมีอย่างน้อย 6 ตัวอักษร';
const GOOD_PASSWORD = 'Abcdef1!';

let app, db, cid, seq = 0;

// เลขบัตรประชาชนที่ผ่าน Check Digit (Modulus 11) — สุ่มทุกรอบ และตรวจว่าไม่มีผู้ใช้ใช้เลขนี้อยู่ (ถ้ามี ด่านตรวจเลขซ้ำจะตอบก่อนถึงด่านอื่น)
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
    await cleanupTestUsers(db, 'test\\_ru\\_');
    for (let i = 0; i < 10; i++) {
        const c = makeCid();
        const hash = crypto.createHash('sha256').update(c).digest('hex');
        const [rows] = await db.query('SELECT id FROM users WHERE cid = ?', [hash]);
        if (!rows.length) { cid = c; break; }
    }
    if (!cid) throw new Error('สุ่มเลขบัตรที่ไม่ซ้ำกับผู้ใช้เดิมไม่ได้');
});

afterAll(async () => {
    await cleanupTestUsers(db, 'test\\_ru\\_');
});

// ชื่อผู้ใช้ไม่ซ้ำทุกคำขอ — ตัวจำกัดการเข้าสู่ระบบนับความล้มเหลวแยกตาม IP + ชื่อผู้ใช้
async function register(over = {}) {
    seq += 1;
    return request(app).post('/khupskpi/api/register').send({
        username: `test_ru_${seq}`,
        password: GOOD_PASSWORD,
        firstname: 'ทดสอบ',
        lastname: 'ลงทะเบียน',
        hospcode: '00000',
        dept_id: 1,
        phone: '123',
        cid,
        ...over,
    });
}

describe('POST /register — ชื่อผู้ใช้งานขั้นต่ำ 6 ตัว ไม่จำกัดชนิดอักขระ', () => {
    test.each([
        ['พิมพ์เล็กล้วน', 'abcdef'],
        ['ตัวเลขล้วน', '123456'],
        ['ภาษาไทย', 'สมชาย123'],
        ['มีช่องว่างกลาง', 'ab cdef'],
        ['มีอักขระที่ไม่อยู่ในชุดเดิม', 'ab~€ñ_x'],
    ])('✅ %s ผ่านด่านชื่อผู้ใช้ (หยุดที่ด่านเบอร์โทร)', async (_label, username) => {
        const res = await register({ username });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PHONE_MSG);
    });

    test.each([
        ['5 ตัว', 'abcde'],
        ['1 ตัว', 'a'],
    ])('❌ สั้นกว่า 6 ตัว (%s) → 400', async (_label, username) => {
        const res = await register({ username });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(USER_SHORT_MSG);
    });

    test.each([
        ['ตัวเลข', 1234567],
        ['อาร์เรย์', ['abcdef', 'x']],
        ['ออบเจ็กต์', { a: 'abcdefg' }],
    ])('❌ ค่าที่ไม่ใช่ข้อความ (%s) → 400 ไม่ใช่ 500', async (_label, username) => {
        const res = await register({ username });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(USER_SHORT_MSG);
    });
});

// รหัสผ่านต้องเป็นไปตามกฎเดิมทุกข้อ (ไม่เปลี่ยน) — ใช้ชื่อผู้ใช้ที่ผ่านเสมอ
describe('POST /register — รหัสผ่านยังบังคับตามกฎเดิม (ไม่เปลี่ยน)', () => {
    test.each([
        ['สั้นกว่า 6 ตัว', 'Aa1!x', 'รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร'],
        ['ไม่มีพิมพ์เล็ก', 'ABCDE1!', 'รหัสผ่านต้องมีตัวอักษรพิมพ์เล็ก (a-z) อย่างน้อย 1 ตัว'],
        ['ไม่มีพิมพ์ใหญ่', 'abcde1!', 'รหัสผ่านต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว'],
        ['ไม่มีตัวเลข', 'Abcdef!', 'รหัสผ่านต้องมีตัวเลข (0-9) อย่างน้อย 1 ตัว'],
        ['ไม่มีอักขระพิเศษ', 'Abcdef1', 'รหัสผ่านต้องมีอักขระพิเศษอย่างน้อย 1 ตัว'],
        ['พิมพ์เล็กล้วน 6 ตัว', 'abcdef', 'รหัสผ่านต้องมีตัวอักษรพิมพ์ใหญ่ (A-Z) อย่างน้อย 1 ตัว'],
        ['มีภาษาไทยปน', 'Abcdef1!ก', 'รหัสผ่านมีอักขระที่ไม่อนุญาต'],
    ])('❌ %s → 400 ข้อความเดิม', async (_label, password, message) => {
        const res = await register({ password });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(message);
    });

    test('✅ ครบทุกชนิด ผ่านด่านรหัสผ่าน (หยุดที่ด่านเบอร์โทร)', async () => {
        const res = await register({ password: GOOD_PASSWORD });
        expect(res.status).toBe(400);
        expect(res.body.message).toBe(PHONE_MSG);
    });
});

test('ชุดทดสอบนี้ไม่สร้างผู้ใช้จริง (ทุกคำขอหยุดก่อนบันทึก)', async () => {
    const [[row]] = await db.query("SELECT COUNT(*) AS n FROM users WHERE username LIKE 'test\\_ru\\_%'");
    expect(row.n).toBe(0);
});
