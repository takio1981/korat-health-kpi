/**
 * ประเภทตัวชี้วัดตาม KHD report_fiscal_year_config (3 ธ.ค. 2569 — ผู้ใช้สั่ง)
 *   moph=กระทรวง, ceo_policy=ผู้ว่าฯ, inspection_kpi=ตรวจราชการ, rmw=รมว., r9=เขตฯ, ssj=สสจ. — ตัด "อื่น ๆ" ออก (ข้อมูลเดิมไม่ลบ)
 *   - ceo_policy / inspection_kpi มีในตารางหลัก kpi_indicators แล้ว (เดิมเฉพาะตารางรายปีงบ) และ VIEW ใช้ COALESCE(รายปี, ตารางหลัก)
 *   - PUT /indicators ไม่ส่ง other / ceo_policy / inspection_kpi = คงค่าเดิม (หน้าจอไม่มี "อื่น ๆ" แล้ว — ห้ามล้างข้อมูลเดิม)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
jest.setTimeout(60000);

const api = (p) => '/khupskpi/api' + p;
let app, db, sa, tok, id, deptId;

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    await migrationsReady;
    db = require('../db');
    await cleanupTestUsers(db, 'test\\_itk\\_');
    await db.query("DELETE FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_itk %'");
    const [[d]] = await db.query('SELECT id FROM departments ORDER BY id LIMIT 1');
    deptId = d.id;
    sa = await ensureTestUser(db, { username: 'test_itk_sa', role: 'super_admin', dept_id: null });
    tok = makeToken({ userId: sa.id, username: 'test_itk_sa', role: 'super_admin', deptId: null });
});

afterAll(async () => {
    await db.query("DELETE FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_itk %'");
    await db.query("DELETE FROM system_logs WHERE user_id = ?", [sa.id]);
    await cleanupTestUsers(db, 'test\\_itk\\_');
});

const flags = async () => (await db.query('SELECT moph, ceo_policy, inspection_kpi, rmw, r9, ssj, other FROM kpi_indicators WHERE id = ?', [id]))[0][0];
const body = (over = {}) => ({ kpi_indicators_name: 'test_itk ตัวชี้วัด', dept_id: deptId, table_process: 'test_itk_tp', is_active: 1,
    evaluation_mode: 'all_required', ...over });

test('migration: kpi_indicators มีคอลัมน์ ceo_policy / inspection_kpi และ VIEW อ่านค่าจากตารางหลัก', async () => {
    const [cols] = await db.query("SHOW COLUMNS FROM kpi_indicators WHERE Field IN ('ceo_policy', 'inspection_kpi')");
    expect(cols.map(c => c.Field).sort()).toEqual(['ceo_policy', 'inspection_kpi']);
    const [[v]] = await db.query("SELECT VIEW_DEFINITION AS d FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'kpi_indicators_fy'");
    expect(String(v.d).toLowerCase()).toContain('`k`.`ceo_policy`');
    expect(String(v.d).toLowerCase()).toContain('`k`.`inspection_kpi`');
});

test('POST /indicators บันทึกผู้ว่าฯ/ตรวจราชการ ลงตารางหลัก', async () => {
    const r = await request(app).post(api('/indicators')).set('Authorization', `Bearer ${tok}`)
        .send(body({ moph: 1, ceo_policy: 1, inspection_kpi: 1 }));
    expect(r.status).toBe(200);
    id = r.body.id;
    expect(await flags()).toMatchObject({ moph: 1, ceo_policy: 1, inspection_kpi: 1, rmw: 0, r9: 0, ssj: 0 });
    // VIEW (ตัวชี้วัดยังไม่แยกปีงบ) = ค่าของตารางหลักทุกปี
    const [[fy]] = await db.query("SELECT ceo_policy, inspection_kpi FROM kpi_indicators_fy WHERE id = ? AND fiscal_year = '2570'", [id]);
    expect(fy).toEqual({ ceo_policy: 1, inspection_kpi: 1 });
});

test('PUT /indicators: ส่งค่า = เปลี่ยน, ไม่ส่ง other/ceo_policy/inspection_kpi = คงค่าเดิม (ไม่ล้าง "อื่น ๆ" เดิม)', async () => {
    await db.query('UPDATE kpi_indicators SET other = 1 WHERE id = ?', [id]);   // ข้อมูลเดิมที่เคยติ๊ก "อื่น ๆ"
    const put = (b) => request(app).put(api(`/indicators/${id}`)).set('Authorization', `Bearer ${tok}`).send(body(b));
    expect((await put({ moph: 1, ceo_policy: 0, inspection_kpi: 1 })).status).toBe(200);
    expect(await flags()).toMatchObject({ ceo_policy: 0, inspection_kpi: 1, other: 1 });
    expect((await put({ moph: 0, r9: 1 })).status).toBe(200);   // ไม่ส่ง 3 ค่า
    expect(await flags()).toMatchObject({ moph: 0, r9: 1, ceo_policy: 0, inspection_kpi: 1, other: 1 });
});

test('GET /indicators + /kpi-template คืนผู้ว่าฯ/ตรวจราชการ', async () => {
    const r = await request(app).get(api('/indicators?include_inactive=1')).set('Authorization', `Bearer ${tok}`);
    const row = r.body.data.find(x => Number(x.id) === id);
    expect(row).toMatchObject({ ceo_policy: 0, inspection_kpi: 1 });
    const t = await request(app).get(api('/kpi-template')).set('Authorization', `Bearer ${tok}`);
    const trow = (t.body.data || []).find(x => Number(x.id) === id);
    if (trow) expect(trow).toMatchObject({ inspection_kpi: 1 });
});
