/**
 * Integration tests: POST /login (critical auth path)
 *
 * Run: npm test -- tests/login.test.js
 */
// ⚠️ ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง — login สำเร็จเรียก sendLoginNotifications (อีเมล/LINE/Telegram)
// (13 ธ.ค. 2569: ตรวจพบชุดนี้ส่งอีเมลแจ้งเข้าสู่ระบบออกทาง SMTP จริงทุกการรัน) → mock ช่องทางส่งทั้งหมด ต้องอยู่ก่อน require server
// sendLoginNotifications เรียก sendMail ภายในโมดูลเดียวกัน (mock ค่าที่ export อย่างเดียวไม่พอ) จึง mock ทั้งฟังก์ชัน
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendLoginNotifications: jest.fn(async () => {}), sendMail: jest.fn(), sendTelegramDirect: jest.fn(async () => true),
        sendLineDirect: jest.fn(async () => ({ ok: true })), sendLineMulticast: jest.fn(async () => ({ ok: true })),
        sendLineToUser: jest.fn(async () => true), notifyAdmins: jest.fn(async () => {}), notifyLineAction: jest.fn(async () => {}) };
});
require('./setup');
const request = require('supertest');
const notify = require('../core/notify');
const { ensureTestUser, cleanupTestUsers } = require('./helpers');

let app, db;

beforeAll(async () => {
    ({ app } = require('../server'));
    db = require('../db');
    await cleanupTestUsers(db);
}, 60000);   // require server ครั้งแรก (migration) อาจเกิน 5 วินาที

afterAll(async () => {
    await cleanupTestUsers(db);
});

describe('POST /khupskpi/api/login', () => {
    let testUser;
    beforeAll(async () => {
        testUser = await ensureTestUser(db, {
            username: 'test_user_login',
            password: 'CorrectPass123!',
            role: 'user_hos'
        });
    });

    test('✅ login สำเร็จด้วย credentials ที่ถูกต้อง', async () => {
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'test_user_login', password: 'CorrectPass123!' });
        expect(res.status).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.token).toBeDefined();
        expect(typeof res.body.token).toBe('string');
        expect(notify.sendLoginNotifications).toHaveBeenCalled();   // ถูกดักโดย mock — ไม่ส่งออกจริง
    });

    test('❌ login ล้มเหลวเมื่อ password ผิด', async () => {
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'test_user_login', password: 'WrongPass!' });
        expect([401, 403]).toContain(res.status);
        expect(res.body.success).toBe(false);
    });

    test('❌ login ล้มเหลวเมื่อ username ไม่มีในระบบ', async () => {
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'nonexistent_user_xyz', password: 'Anything!' });
        expect([401, 403, 404]).toContain(res.status);
        expect(res.body.success).toBe(false);
    });

    test('❌ login ล้มเหลวเมื่อบัญชียังไม่ approved', async () => {
        const u = await ensureTestUser(db, {
            username: 'test_user_pending',
            password: 'PendingPass123!',
            is_approved: 0
        });
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'test_user_pending', password: 'PendingPass123!' });
        expect(res.status).toBe(403);
        expect(res.body.message).toMatch(/รออนุมัติ|รอการอนุมัติ/);
    });

    test('❌ login ล้มเหลวเมื่อบัญชี is_active=0', async () => {
        await ensureTestUser(db, {
            username: 'test_user_inactive',
            password: 'InactivePass123!',
            is_active: 0
        });
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'test_user_inactive', password: 'InactivePass123!' });
        expect(res.status).toBe(403);
        expect(res.body.message).toMatch(/ปิดใช้งาน/);
    });
});

// Regression (25 ต.ค. 2569 — พบจาก ESLint baseline): สาขา ThaiD OTP ใน POST /login อ้าง `_thaidOtpMap` ที่ไม่เคยถูกประกาศ
// → ส่ง thaid_otp มา = ReferenceError → 500 แทนที่จะปฏิเสธด้วย 401 (และไม่มีจุดใดสร้างรหัส OTP — รหัสทุกตัวจึงต้องถูกปฏิเสธ)
describe('POST /login — thaid_otp ที่ไม่ถูกต้อง', () => {
    test('❌ รหัส ThaiD ที่ไม่มีในระบบ → 401 (ไม่ใช่ 500)', async () => {
        const res = await request(app)
            .post('/khupskpi/api/login')
            .send({ username: 'test_user_login', thaid_otp: 'not-a-real-otp' });
        expect(res.status).toBe(401);
        expect(res.body.success).toBe(false);
        expect(res.body.message).toMatch(/ThaiD/);
    });
});
