/**
 * เทียบ/ดึงค่าตัวชี้วัดรายปีงบจาก KHD report_fiscal_year_config (30 พ.ย. 2569 — ผู้ใช้สั่ง) — KHD จำลอง (ห้ามเชื่อม KHD จริง)
 *   - services/khd-year-fields.js: น้ำหนัก, ประเภทตัวชี้วัดครบ 6 (ceo_policy/inspection_kpi รวมอยู่ในประเภทแล้ว — 3 ธ.ค. 2569; yut ไม่ใช่ประเภท), ยุทธศาสตร์ (main_yut_id ของ KHD → ชื่อ → ตัวจับคู่), upload_excel = 1 → แนะนำปิดส่งออก
 *   - GET /report-compare: ฝั่งระบบใช้ค่าของปีงบที่เทียบ + หัวข้อใหม่ + ตัวชี้วัดของปีอื่นไม่นับเป็น "ไม่อยู่ในปีงบ KHD"
 *   - POST /indicators/apply-khd-year: เขียนแถวรายปีครบทุกช่อง, ตารางหลักไม่เปลี่ยน, not_in_khd, log
 *   - ปุ่มปรับค่าเดิม (apply-khd-criteria) ของตัวที่แยกปีแล้ว = เขียนแถวของปีงบ ไม่ใช่ตารางหลัก
 */
const YUT_NAME = 'test_khdyear ยุทธศาสตร์ทดสอบ';
const MAIN_NAME = 'test_khdyear หมวดหมู่ทดสอบ';
const mockReports = [
    { report_id: 960001, report_name: 'test_khdyear A', report_code: 'TEST_KHDYEAR_A', table_process: 'test_khdyear_a', data_source: 'excel', is_active: 1, upload_excel: 1, target_percentage: '50.00', target_condition: 'GTE' },
    { report_id: 960002, report_name: 'test_khdyear B', report_code: 'TEST_KHDYEAR_B', table_process: 'test_khdyear_b', data_source: 'excel', is_active: 1, upload_excel: 0 },
];
const mockFy = [
    { report_id: 960001, fiscal_year: 2570, target_percentage: '85.50', target_condition: 'LTE', is_active: 1, r9: 1, moph: 0, ssj: 0, rmw: 0,
      ceo_policy: 1, inspection_kpi: 0, yut: 0, main_indicator: MAIN_NAME, main_yut_id: 77, weight: '2.50' },
    { report_id: 960002, fiscal_year: 2570, target_percentage: '10.00', target_condition: 'GTE', is_active: 0 },
];
const mockYuts = [{ id: 77, yut_name: YUT_NAME }];
jest.mock('../db-remote', () => ({
    getRemotePool: () => ({
        query: async (sql, params = []) => {
            const s = sql.replace(/\s+/g, ' ');
            const mockY = require('./lib/khd-year-mock').khdYearQuery(s, params, mockReports, mockFy, mockYuts);
            if (mockY) return mockY;
            throw new Error('KHD จำลองไม่รองรับคำสั่ง: ' + s.slice(0, 120));
        }
    })
}));

require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const { compareKhdYearFields, khdYearUpdate, khdWithYear } = require('../services/khd-year-fields');

describe('services/khd-year-fields.js (ฟังก์ชันล้วน)', () => {
    const resolver = { resolve: (kind, v) => (kind === 'yut' && v === YUT_NAME ? { status: 'auto', local_id: 5 } : kind === 'main' && v === MAIN_NAME ? { status: 'mapped', local_id: 9 } : { status: 'unmatched', local_id: null }) };
    const yutNames = new Map([[77, YUT_NAME]]);
    test('ค่าปีงบมาก่อน reports, main_yut_id → ชื่อ, upload_excel = 1 + ยังส่งออก = แนะนำปิดส่งออก', () => {
        expect(khdWithYear(mockReports[0], mockFy[0], yutNames)).toMatchObject({ main_indicator: MAIN_NAME, main_yut: YUT_NAME, weight: '2.50' });
        const c = compareKhdYearFields(mockReports[0], mockFy[0],
            { in_year: 1, weight: '2.5', ceo_policy: 0, inspection_kpi: 0, yut: 0, yut_id: 5, upload_excel: 0 }, { resolver, yutNames });
        expect(c).toMatchObject({ in_year_match: true, weight_match: true, yut_match: true, khd_yut_local_id: 5, suggest_disable_by_upload: true });
        const n = compareKhdYearFields(mockReports[1], mockFy[1], { in_year: 0, weight: null, upload_excel: 0 }, { resolver, yutNames });
        expect(n).toMatchObject({ in_year_match: false, weight_match: null, yut_match: null, suggest_disable_by_upload: false });
    });
    test('khdYearUpdate: ค่ารายปีครบ, จับคู่ไม่ได้ = ไม่ส่งช่องนั้น', () => {
        const fmt = (v) => String(Number(v));
        expect(khdYearUpdate(mockReports[0], mockFy[0], { resolver, yutNames, criterionOf: fmt })).toEqual({
            is_active: 1, criterion: '85.5', target_condition: 'LTE', r9: 1, moph: 0, ssj: 0, rmw: 0,
            ceo_policy: 1, inspection_kpi: 0, weight: '2.5', main_yut: 5, main_indicator_id: 9 });   // ไม่มี yut (ไม่ใช่ประเภท)
        const u = khdYearUpdate(mockReports[1], mockFy[1], { resolver: { resolve: () => ({ status: 'unmatched' }) }, criterionOf: fmt });
        expect(u).toEqual({ is_active: 0, criterion: '10', target_condition: 'GTE' });
    });
});

let app, db, saToken, ids = {}, yutId, mainId;
const api = (p) => '/khupskpi/api' + p;
const fyRow = async (id, y) => (await db.query('SELECT * FROM kpi_indicator_fiscal_year WHERE indicator_id = ? AND fiscal_year = ?', [id, y]))[0][0];
const add = async (name, tp, ref) => (await db.query(
    `INSERT INTO kpi_indicators (kpi_indicators_name, table_process, kpi_indicators_id, is_active, criterion, target_condition, r9, moph, ssj, rmw, other, upload_excel, weight)
     VALUES (?, ?, ?, 1, '80', 'GTE', 0, 0, 1, 0, 0, 0, '1')`, [name, tp, ref]))[0].insertId;

describe('GET /report-compare + POST /indicators/apply-khd-year', () => {
    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        db = require('../db');
        await migrationsReady;
        await cleanupTestUsers(db);
        await db.query("DELETE FROM kpi_indicators WHERE table_process LIKE 'test\\_khdyear\\_%'");
        await db.query('DELETE FROM main_yut WHERE yut_name = ?', [YUT_NAME]);
        await db.query('DELETE FROM kpi_main_indicators WHERE main_indicator_name = ?', [MAIN_NAME]);
        yutId = (await db.query('INSERT INTO main_yut (yut_name) VALUES (?)', [YUT_NAME]))[0].insertId;
        mainId = (await db.query('INSERT INTO kpi_main_indicators (main_indicator_name) VALUES (?)', [MAIN_NAME]))[0].insertId;
        const sa = await ensureTestUser(db, { username: 'test_khdyear_sa', role: 'super_admin' });
        saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null });
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        ids.a = await add('test_khdyear A', 'test_khdyear_a', '960001');
        ids.b = await add('test_khdyear B', 'test_khdyear_b', '960002');
        ids.c = await add('test_khdyear C', 'test_khdyear_c', null);   // ไม่มีใน KHD
        ids.d = await add('test_khdyear D', 'test_khdyear_d', null);   // ตัวชี้วัดของปีอื่น
        await upsertIndicatorYear(db, ids.a, '2570', {});
        await upsertIndicatorYear(db, ids.b, '2569', {});              // KHD มีในปีงบ 2570 แต่ระบบยังไม่ได้เพิ่มเข้าปีงบ
        await upsertIndicatorYear(db, ids.c, '2570', {});
        await upsertIndicatorYear(db, ids.d, '2569', {});
    }, 60000);
    afterAll(async () => {
        await db.query("DELETE FROM kpi_indicators WHERE table_process LIKE 'test\\_khdyear\\_%'");
        await db.query('DELETE FROM main_yut WHERE id = ?', [yutId]);
        await db.query('DELETE FROM kpi_main_indicators WHERE id = ?', [mainId]);
        await cleanupTestUsers(db);
    });

    test('ผลเทียบ: ค่าของปีงบ + หัวข้อใหม่ | ตัวชี้วัดของปีอื่นไม่นับ "ไม่อยู่ในปีงบ KHD"', async () => {
        const res = await request(app).get(api('/report-compare?year_bh=2570')).set('Authorization', `Bearer ${saToken}`);
        expect(res.status).toBe(200);
        const a = res.body.items.find(i => i.local_id === ids.a);
        expect(a).toMatchObject({ local_in_year: 1, in_year_match: true, khd_weight: '2.5', local_weight: '1', weight_match: false,
            khd_yut_local_id: yutId, yut_match: false, khd_upload_excel: 1, suggest_disable_by_upload: true, criteria_match: false });
        const b = res.body.items.find(i => i.local_id === ids.b);
        expect(b).toMatchObject({ local_in_year: 0, in_year_match: false });
        expect(res.body.items.find(i => i.local_id === ids.c)).toMatchObject({ status: 'missing_remote' });
        expect(res.body.items.find(i => i.local_id === ids.d)).toBeUndefined();
        expect(res.body.summary).toMatchObject({ local_not_in_year: 1, upload_suggest: 1 });
        expect(res.body.summary.weight_different).toBeGreaterThanOrEqual(1);
        expect(res.body.summary.local_other_years).toBeGreaterThanOrEqual(1);
    });

    test('ดึงค่าทั้งปีงบ: เขียนแถวรายปีครบ (เพิ่มเข้าปีงบด้วย), ตารางหลักไม่เปลี่ยน, not_in_khd, log', async () => {
        const res = await request(app).post(api('/indicators/apply-khd-year')).set('Authorization', `Bearer ${saToken}`)
            .send({ ids: [ids.a, ids.b, ids.c, ids.d], year_bh: '2570' });
        expect(res.status).toBe(200);
        expect(await fyRow(ids.a, '2570')).toMatchObject({ criterion: '85.5', target_condition: 'LTE', is_active: 1, r9: 1, ssj: 0,
            ceo_policy: 1, weight: '2.5', main_yut: yutId, main_indicator_id: mainId });
        expect((await fyRow(ids.a, '2570')).khd_synced_at).toBeTruthy();
        expect(await fyRow(ids.b, '2570')).toMatchObject({ is_active: 0, criterion: '10' });   // เพิ่มเข้าปีงบ (KHD ปิดใช้งาน)
        expect(res.body.updated.find(u => u.id === ids.b).added_to_year).toBe(true);
        expect(res.body.not_in_khd.map(x => x.id)).toEqual([ids.c]);
        const [[base]] = await db.query('SELECT criterion, target_condition, r9, weight FROM kpi_indicators WHERE id = ?', [ids.a]);
        expect(base).toEqual({ criterion: '80', target_condition: 'GTE', r9: 0, weight: '1' });
        const [[log]] = await db.query("SELECT COUNT(*) AS n FROM system_logs WHERE action_type = 'APPLY_KHD_YEAR' AND new_value LIKE ?", [`%${ids.a}%`]);
        expect(log.n).toBeGreaterThan(0);
        // ซ้ำ = ตรงกันอยู่แล้ว
        const again = await request(app).post(api('/indicators/apply-khd-year')).set('Authorization', `Bearer ${saToken}`).send({ ids: [ids.a], year_bh: '2570' });
        expect(again.body.updated).toEqual([]);
    });

    test('ใช้เกณฑ์ KHD ของตัวที่แยกปีแล้ว = เขียนแถวของปีงบ ไม่ใช่ตารางหลัก', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        await upsertIndicatorYear(db, ids.a, '2570', { criterion: '1', target_condition: 'GTE' });
        const res = await request(app).post(api('/indicators/apply-khd-criteria')).set('Authorization', `Bearer ${saToken}`).send({ ids: [ids.a], year_bh: '2570' });
        expect(res.status).toBe(200);
        expect(await fyRow(ids.a, '2570')).toMatchObject({ criterion: '85.5', target_condition: 'LTE' });
        const [[base]] = await db.query('SELECT criterion, target_condition FROM kpi_indicators WHERE id = ?', [ids.a]);
        expect(base).toEqual({ criterion: '80', target_condition: 'GTE' });
    });
});
