/**
 * แจ้งเตือนเข้าสู่ระบบในระบบ (1 ธ.ค. 2569)
 *   - เดิม type 'login'/'login_sso' ไม่อยู่ใน ENUM ของ notifications → INSERT ล้มเงียบ ไม่เคยถูกบันทึก
 *   - บันทึกเป็นอ่านแล้ว (ไม่เพิ่มตัวนับ) และเก็บ 10 รายการล่าสุดต่อผู้ใช้
 * ผู้ใช้ทดสอบไม่มีอีเมล/LINE และ role ไม่ใช่ผู้ดูแล → ไม่มีการส่งออกนอกเครื่อง
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

const api = (p) => '/khupskpi/api' + p;
let app, db, user, tok;

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    await migrationsReady;
    db = require('../db');
    await cleanupTestUsers(db, 'test\\_ln\\_');
    user = await ensureTestUser(db, { username: 'test_ln_user', role: 'user_hos' });
    await db.query('UPDATE users SET email = NULL WHERE id = ?', [user.id]);
    tok = makeToken({ userId: user.id, username: user.username, role: 'user_hos', hospcode: user.hospcode });
});

afterAll(async () => {
    await db.query('DELETE FROM notifications WHERE user_id = ?', [user.id]);
    await cleanupTestUsers(db, 'test\\_ln\\_');
});

test('บันทึกแจ้งเตือนเข้าสู่ระบบได้ (ทั้งรหัสผ่านและ SSO) เป็นอ่านแล้ว + เก็บ 10 รายการล่าสุด', async () => {
    const { sendLoginNotifications } = require('../core/notify');
    const u = { id: user.id, username: user.username, role: 'user_hos', email: null };
    for (let i = 0; i < 11; i++) await sendLoginNotifications(u, `10.0.0.${i}`, 'jest', 'password');
    await sendLoginNotifications(u, '10.0.0.99', 'jest', 'thaid');

    const [rows] = await db.query("SELECT type, title, message, is_read FROM notifications WHERE user_id = ? AND type IN ('login','login_sso') ORDER BY id", [user.id]);
    expect(rows.length).toBe(10);
    expect(rows.every(r => r.is_read === 1)).toBe(true);
    expect(rows[rows.length - 1]).toMatchObject({ type: 'login_sso', title: 'เข้าสู่ระบบผ่าน ThaID' });
    expect(rows.some(r => r.message.includes('10.0.0.0'))).toBe(false);   // รายการเก่าสุดถูกลบ

    const list = await request(app).get(api('/notifications')).set('Authorization', `Bearer ${tok}`);
    expect(list.body.data.filter(n => n.type === 'login' || n.type === 'login_sso').length).toBe(10);
    const cnt = await request(app).get(api('/notifications/unread-count')).set('Authorization', `Bearer ${tok}`);
    expect(cnt.body.count).toBe(0);
});
