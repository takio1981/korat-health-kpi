/**
 * ผู้ใช้งานออนไลน์แสดงเฉพาะผู้ใช้ในขอบเขตของผู้เรียก (1 ธ.ค. 2569)
 *   เดิม GET /online-users คืนผู้ใช้ทั้งจังหวัด (ชื่อ หน่วยบริการ IP) ให้ทุก role ที่เปิดหน้านี้ (ฐานจริงเปิดให้ admin_hos/admin_sso/admin_cup)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

const api = (p) => '/khupskpi/api' + p;
const ROLES = ['admin_hos', 'admin_cup', 'admin_ssj'];
let app, db, loadRolePageAccessCache;
let H1, H2, H3, D1, D2;           // H1,H2 = อำเภอเดียวกัน, H3 = อีกอำเภอ
const prevAccess = [];
const U = {};

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    await migrationsReady;
    db = require('../db');
    ({ loadRolePageAccessCache } = require('../core/access'));
    await cleanupTestUsers(db, 'test\\_ou\\_');
    const [dists] = await db.query(
        `SELECT distid FROM chospital WHERE distid IS NOT NULL GROUP BY distid HAVING COUNT(*) >= 2 ORDER BY COUNT(*) DESC, distid LIMIT 2`);
    const pick = async (distid, n) => (await db.query('SELECT hoscode FROM chospital WHERE distid = ? ORDER BY hoscode LIMIT ?', [distid, n]))[0].map(r => r.hoscode);
    [H1, H2] = await pick(dists[0].distid, 2);
    [H3] = await pick(dists[1].distid, 1);
    const [deps] = await db.query('SELECT id FROM departments ORDER BY id LIMIT 2');
    [D1, D2] = deps.map(d => d.id);
    for (const r of ROLES) {
        const [[p]] = await db.query("SELECT is_enabled FROM role_page_access WHERE role = ? AND page_key = 'online-users'", [r]);
        prevAccess.push([r, p ? p.is_enabled : null]);
        await db.query("INSERT INTO role_page_access (role, page_key, is_enabled) VALUES (?, 'online-users', 1) ON DUPLICATE KEY UPDATE is_enabled = 1", [r]);
    }
    await loadRolePageAccessCache();
    // ผู้ใช้ที่ออนไลน์: same = หน่วยบริการ H1 กลุ่มงาน D1, sameDept2 = H1 กลุ่มงาน D2, dist = H2 (อำเภอเดียวกัน), other = H3 (อีกอำเภอ)
    const mk = async (k, role, hospcode, dept_id) => {
        U[k] = await ensureTestUser(db, { username: 'test_ou_' + k, role, hospcode, dept_id });
        await db.query("UPDATE users SET last_seen_at = NOW(), last_seen_ip = '10.9.9.9' WHERE id = ?", [U[k].id]);
    };
    await mk('same', 'user_hos', H1, D1);
    await mk('samedept2', 'user_hos', H1, D2);
    await mk('dist', 'user_hos', H2, D1);
    await mk('other', 'user_hos', H3, D1);
    // ผู้เรียก (บัญชีต้องมีอยู่จริง — authenticateToken ตรวจบัญชี) ไม่ตั้ง last_seen_at จึงไม่อยู่ในรายการ
    for (const r of [...ROLES, 'super_admin']) U['c_' + r] = await ensureTestUser(db, { username: 'test_ou_c_' + r, role: r, hospcode: H1, dept_id: D1 });
});

afterAll(async () => {
    for (const [r, v] of prevAccess) {
        if (v === null) await db.query("DELETE FROM role_page_access WHERE role = ? AND page_key = 'online-users'", [r]);
        else await db.query("UPDATE role_page_access SET is_enabled = ? WHERE role = ? AND page_key = 'online-users'", [v, r]);
    }
    await loadRolePageAccessCache();
    await cleanupTestUsers(db, 'test\\_ou\\_');
});

async function seen(role, hospcode, deptId) {
    const c = U['c_' + role];
    const tok = makeToken({ userId: c.id, username: c.username, role, hospcode, deptId });
    const res = await request(app).get(api('/online-users?window=60')).set('Authorization', `Bearer ${tok}`);
    expect(res.status).toBe(200);
    const names = new Set(res.body.data.map(u => u.username));
    return { has: (k) => names.has('test_ou_' + k), scope: res.body.stats.scope };
}

test('admin_hos เห็นเฉพาะผู้ใช้ของหน่วยบริการตนเอง (ทุกกลุ่มงาน)', async () => {
    const r = await seen('admin_hos', H1, D1);
    expect([r.has('same'), r.has('samedept2'), r.has('dist'), r.has('other')]).toEqual([true, true, false, false]);
    expect(r.scope).toBe('หน่วยบริการของท่าน');
});

test('admin_cup เห็นผู้ใช้ทุกหน่วยบริการในอำเภอตนเอง ไม่เห็นอำเภออื่น', async () => {
    const r = await seen('admin_cup', H1, D1);
    expect([r.has('same'), r.has('samedept2'), r.has('dist'), r.has('other')]).toEqual([true, true, true, false]);
});

test('admin_ssj เห็นผู้ใช้ทุกหน่วยบริการ เฉพาะกลุ่มงานตนเอง', async () => {
    const r = await seen('admin_ssj', H1, D1);
    expect([r.has('same'), r.has('samedept2'), r.has('dist'), r.has('other')]).toEqual([true, false, true, true]);
});

test('super_admin เห็นทั้งหมด', async () => {
    const r = await seen('super_admin', null, null);
    expect([r.has('same'), r.has('samedept2'), r.has('dist'), r.has('other')]).toEqual([true, true, true, true]);
    expect(r.scope).toBe('ทั้งหมด');
});

test('บัญชีที่ไม่มีหน่วยบริการ ไม่เห็นใคร (ไม่ขยายสิทธิ์)', async () => {
    const r = await seen('admin_hos', null, D1);
    expect([r.has('same'), r.has('dist'), r.has('other')]).toEqual([false, false, false]);
});
