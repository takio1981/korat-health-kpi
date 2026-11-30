/**
 * ตัวชี้วัดรายปีงบ (30 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตัวชี้วัดตามปีงบเหมือน KHD report_fiscal_year_config)
 *   - kpi_indicator_fiscal_year = ค่ารายปี (NULL = ตารางหลัก) | VIEW kpi_indicators_fy = ค่าที่มีผลต่อ ตัวชี้วัด × ปีงบ
 *   - ตัวที่แยกปีแล้ว (fy_scoped = 1) ไม่มีแถวของปีนั้น = ไม่อยู่ในปีงบ (is_active = 0) | ตัวที่ยังไม่แยกปี = ค่าหลักทุกปี (แบบเดิม)
 *   - ทุกจุดที่มีปีงบอ่านค่าของปีนั้น: หน้าบันทึกผลงาน, รายงาน (เกณฑ์/เงื่อนไขของปี), แม่แบบเพิ่มตัวชี้วัด, GET /indicators?year_bh
 *   - เขียน: PUT /indicators/:id + toggle-active (fiscal_year), คัดลอกปีงบ, เพิ่ม/เอาออกจากปีงบ, ตั้งต้นจากข้อมูลเดิม
 * ใช้ปีงบทดสอบ 2588/2589 (ไม่ชนข้อมูลชุดทดสอบอื่น)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

let app, db, sa, saToken, hos;
const Y1 = '2588', Y2 = '2589';
const api = (p) => '/khupskpi/api' + p;
const TP = 'test_indfy_';
const get = (p) => request(app).get(api(p)).set('Authorization', `Bearer ${saToken}`);
const post = (p, b) => request(app).post(api(p)).set('Authorization', `Bearer ${saToken}`).send(b);
const put = (p, b) => request(app).put(api(p)).set('Authorization', `Bearer ${saToken}`).send(b);
const fyRow = async (id, y) => (await db.query('SELECT * FROM kpi_indicator_fiscal_year WHERE indicator_id = ? AND fiscal_year = ?', [id, y]))[0][0];
const eff = async (id, y) => (await db.query('SELECT is_active, in_year, criterion, target_condition, r9, weight, ceo_policy FROM kpi_indicators_fy WHERE id = ? AND fiscal_year = ?', [id, y]))[0][0];
const addInd = async (name, extra = {}) => (await db.query(
    `INSERT INTO kpi_indicators (kpi_indicators_name, table_process, is_active, criterion, target_condition, target_percentage, r9, moph, ssj, rmw, other, evaluation_mode, khd_fiscal_year)
     VALUES (?, ?, 1, ?, 'GTE', '80', 0, 0, 1, 0, 0, 'all_required', ?)`,
    [name, TP + name.replace(/\W/g, '').toLowerCase(), extra.criterion ?? '80', extra.khd_fiscal_year ?? null]))[0].insertId;
const summary = (id, y, last, target) => db.query(
    `INSERT INTO kpi_summary (indicator_id, year_bh, hospcode, kpi_indicators_name, target_value, oct, last_actual, indicator_status)
     VALUES (?, ?, ?, 'test', ?, ?, ?, 'Pending')`, [id, y, hos, target, last, last]);
const result = (id, y, actual) => db.query(
    `INSERT INTO kpi_results (indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, status, user_id) VALUES (?, ?, ?, 10, '80', ?, 'Pending', ?)`,
    [id, y, hos, actual, sa.id]);

async function cleanup() {
    const [ids] = await db.query(`SELECT id FROM kpi_indicators WHERE table_process LIKE '${TP}%'`);
    if (ids.length) {
        const list = ids.map(r => r.id);
        await db.query('DELETE FROM kpi_summary WHERE indicator_id IN (?)', [list]);
        await db.query('DELETE FROM kpi_results WHERE indicator_id IN (?)', [list]);
        await db.query('DELETE FROM kpi_indicators WHERE id IN (?)', [list]);
    }
}

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    db = require('../db');
    await migrationsReady;
    await cleanup();
    await cleanupTestUsers(db);
    sa = await ensureTestUser(db, { username: 'test_indfy_sa', role: 'super_admin' });
    saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null });
    [[{ hoscode: hos }]] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 1');
}, 60000);
afterAll(async () => {
    await cleanup();
    await cleanupTestUsers(db);
});

describe('VIEW kpi_indicators_fy', () => {
    test('ยังไม่แยกปี = ค่าหลักทุกปี | แยกปีแล้ว = ค่าของปี, ไม่มีแถวของปี = ไม่อยู่ในปีงบ', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('View A');
        expect(await eff(id, Y1)).toMatchObject({ is_active: 1, in_year: 1, criterion: '80' });
        expect(await eff(id, Y2)).toMatchObject({ is_active: 1, in_year: 1 });
        await upsertIndicatorYear(db, id, Y1, { criterion: '90', target_condition: 'LTE', r9: 1, weight: '2', ceo_policy: 1 });
        expect(await eff(id, Y1)).toMatchObject({ is_active: 1, in_year: 1, criterion: '90', target_condition: 'LTE', r9: 1, weight: '2', ceo_policy: 1 });
        // ปีอื่นที่ไม่มีแถว = ไม่อยู่ในปีงบ (ค่าอื่นยังเป็นค่าหลัก)
        expect(await eff(id, Y2)).toMatchObject({ is_active: 0, in_year: 0, criterion: '80', ceo_policy: 0 });
        // ตารางหลักไม่เปลี่ยน
        const [[b]] = await db.query('SELECT criterion, target_condition, r9, fy_scoped FROM kpi_indicators WHERE id = ?', [id]);
        expect(b).toEqual({ criterion: '80', target_condition: 'GTE', r9: 0, fy_scoped: 1 });
    });
});

describe('ตั้งต้นจากข้อมูลเดิม (seedIndicatorFiscalYears)', () => {
    test('ปีงบ = khd_fiscal_year ∪ ปีที่มีผลงาน, ไม่มีเลย = ปีงบปัจจุบัน, ค่า = ค่าหลัก, ไม่ตั้งต้นซ้ำ', async () => {
        const { seedIndicatorFiscalYears } = require('../services/indicator-fy');
        const a = await addInd('Seed A', { khd_fiscal_year: Y1, criterion: '75' });
        await result(a, Y2, '5');
        const b = await addInd('Seed B');
        const r = await seedIndicatorFiscalYears({ ids: [a, b], currentYear: '2590' });
        expect(r).toEqual({ indicators: 2, rows: 3 });
        expect((await fyRow(a, Y1)).criterion).toBe('75');
        expect(await fyRow(a, Y2)).toBeTruthy();
        expect(await fyRow(b, '2590')).toBeTruthy();
        expect(await eff(b, Y1)).toMatchObject({ is_active: 0, in_year: 0 });
        expect(await seedIndicatorFiscalYears({ ids: [a, b] })).toEqual({ indicators: 0, rows: 0 });
    });
});

describe('ตั้งต้นตอน deploy (seedIndicatorYearsOnce)', () => {
    const fake = (flag) => {
        const sqls = [];
        return { sqls, query: async (sql) => {
            sqls.push(sql);
            if (/FROM system_settings/.test(sql)) return [flag ? [{ setting_value: '{}' }] : []];
            if (/FROM kpi_indicators WHERE fy_scoped = 0/.test(sql)) return [[]];
            return [{ affectedRows: 0 }];
        } };
    };
    test('dev / ชุดทดสอบ = ไม่แตะฐานข้อมูลเลย | production ตั้งต้นครั้งเดียว (มีค่าจำแล้ว = ข้าม)', async () => {
        const { seedIndicatorYearsOnce } = require('../services/indicator-fy');
        for (const env of ['development', 'test', undefined, '']) {
            const c = fake(false);
            expect(await seedIndicatorYearsOnce({ env: env === undefined ? 'unset' : env, conn: c })).toBeNull();
            expect(c.sqls).toEqual([]);
        }
        const done = fake(true);
        expect(await seedIndicatorYearsOnce({ env: 'production', conn: done })).toBeNull();
        expect(done.sqls.length).toBe(1);
        const first = fake(false);
        expect(await seedIndicatorYearsOnce({ env: 'production', conn: first })).toEqual({ indicators: 0, rows: 0 });
        expect(first.sqls.some(q => q.includes("'indicator_fy_seeded'") && q.startsWith('INSERT'))).toBe(true);
    });
});

describe('อ่านค่าของปีงบทั้งระบบ', () => {
    test('หน้าบันทึกผลงาน: ตัวชี้วัดที่ไม่อยู่ในปีงบไม่แสดงในปีนั้น', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('Dash A');
        await result(id, Y2, '60');
        const before = await get(`/kpi-results?year=${Y2}&indicator=Dash A`);
        expect(before.body.data.length).toBe(1);   // ยังไม่แยกปี = แสดงทุกปี
        // ตัวที่แยกปีแล้วเฉพาะ Y1: ปี Y2 ไม่แสดง แม้มีแถวผลงาน
        const id2 = await addInd('Dash B');
        await upsertIndicatorYear(db, id2, Y1, {});
        await result(id2, Y1, '50');
        await result(id2, Y2, '60');
        expect((await get(`/kpi-results?year=${Y1}&indicator=Dash B`)).body.data.length).toBe(1);
        expect((await get(`/kpi-results?year=${Y2}&indicator=Dash B`)).body.data.length).toBe(0);
        await upsertIndicatorYear(db, id, Y1, {});
        expect(await fyRow(id, Y2)).toBeTruthy();   // ปีที่มีผลงานเดิมถูกตั้งต้นให้ ไม่หายจากปีนั้น
        expect((await get(`/kpi-results?year=${Y2}&indicator=Dash A`)).body.data.length).toBe(1);
    });

    test('รายงาน: ผ่านเกณฑ์ตามเงื่อนไขของปีงบนั้น (≥ ปีหนึ่ง, ≤ อีกปี)', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('Rep A');
        await upsertIndicatorYear(db, id, Y1, { target_condition: 'GTE' });
        await upsertIndicatorYear(db, id, Y2, { target_condition: 'LTE' });
        await summary(id, Y1, '70', '80');
        await summary(id, Y2, '70', '80');
        const pick = (res) => res.body.data.find(r => Number(r.indicator_id) === id);
        const r1 = pick(await get(`/report/by-indicator?year_bh=${Y1}`));
        const r2 = pick(await get(`/report/by-indicator?year_bh=${Y2}`));
        expect(Number(r1.hospitals_passed)).toBe(0);   // 70 ≥ 80 ไม่ผ่าน
        expect(Number(r2.hospitals_passed)).toBe(1);   // 70 ≤ 80 ผ่าน
        // ปิดใช้งานเฉพาะปีงบ Y2 → รายงานปี Y2 ไม่มีตัวชี้วัดนี้ ปี Y1 ยังมี
        const t = await put(`/indicators/${id}/toggle-active`, { is_active: false, fiscal_year: Y2 });
        expect(t.status).toBe(200);
        expect(pick(await get(`/report/by-indicator?year_bh=${Y2}`))).toBeUndefined();
        expect(pick(await get(`/report/by-indicator?year_bh=${Y1}`))).toBeTruthy();
    });

    test('GET /indicators?year_bh = ค่าของปี + in_year | แม่แบบเพิ่มตัวชี้วัดเฉพาะตัวในปีงบ (+ include_not_in_year)', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('Tpl A');
        await upsertIndicatorYear(db, id, Y1, { criterion: '95' });
        const list = await get(`/indicators?include_inactive=1&year_bh=${Y2}`);
        expect(list.body.data.find(r => r.id === id)).toMatchObject({ in_year: 0, is_active: 0 });
        const l1 = await get(`/indicators?year_bh=${Y1}`);
        expect(l1.body.data.find(r => r.id === id)).toMatchObject({ in_year: 1, criterion: '95', fy_years: [Y1], khd_fiscal_year: Y1 });
        const t1 = await get(`/kpi-template?year_bh=${Y1}`);
        const t2 = await get(`/kpi-template?year_bh=${Y2}`);
        const t2all = await get(`/kpi-template?year_bh=${Y2}&include_not_in_year=1`);
        expect(t1.body.data.find(r => r.indicator_id === id)).toMatchObject({ in_year: 1, criterion: '95' });
        expect(t2.body.data.find(r => r.indicator_id === id)).toBeUndefined();
        expect(t2all.body.data.find(r => r.indicator_id === id)).toMatchObject({ in_year: 0 });
    });
});

describe('ส่งออก / ส่งเข้า KHD ตามปีงบ', () => {
    test('รายการส่งออกและตารางที่ส่ง KHD ได้ = เฉพาะตัวชี้วัดในปีงบนั้น', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const { khdExportableTables } = require('../services/khd');
        const id = await addInd('Exp A');
        await upsertIndicatorYear(db, id, Y1, {});
        const tp = TP + 'expa';
        const ids = async (y) => (await get("/exportable-indicators?year_bh=" + y)).body.data.map(r => r.id);
        expect(await ids(Y1)).toContain(id);
        expect(await ids(Y2)).not.toContain(id);
        expect([...(await khdExportableTables([tp], Y1))]).toEqual([tp]);
        expect([...(await khdExportableTables([tp], Y2))]).toEqual([]);
        expect([...(await khdExportableTables([tp]))]).toEqual([tp]);
    });
});

describe('เขียนค่ารายปีงบ', () => {
    test('PUT /indicators/:id + fiscal_year: ค่ารายปีลงแถวของปีนั้น ตารางหลักและปีอื่นไม่เปลี่ยน', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('Put A');
        await upsertIndicatorYear(db, id, Y1, {});
        await upsertIndicatorYear(db, id, Y2, {});
        const res = await put(`/indicators/${id}`, {
            kpi_indicators_name: 'Put A', table_process: TP + 'puta', fiscal_year: Y2,
            criterion: '60', target_condition: 'LT', target_percentage: '50', is_active: true, r9: 1, moph: 0, ssj: 0, rmw: 1, other: 0,
            weight: '3', ceo_policy: 1, inspection_kpi: 1, evaluation_mode: 'all_required',
        });
        expect(res.status).toBe(200);
        expect(await fyRow(id, Y2)).toMatchObject({ criterion: '60', target_condition: 'LT', target_percentage: '50', r9: 1, rmw: 1, ssj: 0, weight: '3', ceo_policy: 1, inspection_kpi: 1 });
        expect(await fyRow(id, Y1)).toMatchObject({ criterion: '80', target_condition: 'GTE', r9: 0, ssj: 1 });
        const [[b]] = await db.query('SELECT criterion, target_condition, target_percentage, r9, ssj FROM kpi_indicators WHERE id = ?', [id]);
        expect(b).toEqual({ criterion: '80', target_condition: 'GTE', target_percentage: '80', r9: 0, ssj: 1 });
        expect((await put(`/indicators/${id}`, { kpi_indicators_name: 'Put A', fiscal_year: '25X0' })).status).toBe(400);
    });

    test('คัดลอกปีงบ + เพิ่ม/เอาออกจากปีงบ (มีผลงานแล้วเอาออกไม่ได้)', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const a = await addInd('Copy A'), b = await addInd('Copy B');
        await upsertIndicatorYear(db, a, Y1, { criterion: '70' });
        await upsertIndicatorYear(db, b, Y1, {});
        const c = await post('/indicator-years/copy', { from: Y1, to: Y2 });
        expect(c.status).toBe(200);
        expect(c.body.added).toBeGreaterThanOrEqual(2);
        expect((await fyRow(a, Y2)).criterion).toBe('70');
        expect((await post('/indicator-years/copy', { from: Y1, to: Y1 })).status).toBe(400);

        await result(a, Y2, '1');
        const rm = await post(`/indicator-years/${Y2}/members`, { ids: [a, b], in_year: false });
        expect(rm.status).toBe(200);
        expect(rm.body).toMatchObject({ removed: 1, blocked: [a] });
        expect(await fyRow(b, Y2)).toBeUndefined();
        expect(await eff(b, Y2)).toMatchObject({ in_year: 0, is_active: 0 });
        const add = await post(`/indicator-years/${Y2}/members`, { ids: [b], in_year: true });
        expect(add.body.added).toBe(1);
        expect(await eff(b, Y2)).toMatchObject({ in_year: 1, is_active: 1 });
        expect((await post(`/indicator-years/${Y2}/members`, { ids: [b] })).status).toBe(400);
    });

    test('ช่องปีงบประมาณ (khd_fiscal_year) ของตัวที่แยกปีแล้ว = เพิ่ม/เอาออกแถวรายปี', async () => {
        const { upsertIndicatorYear } = require('../services/indicator-fy');
        const id = await addInd('Sync A');
        await upsertIndicatorYear(db, id, Y1, {});
        const res = await post('/indicators/set-fiscal-year', { ids: [id], years: [Y2], mode: 'replace' });
        expect(res.status).toBe(200);
        expect(await fyRow(id, Y1)).toBeUndefined();
        expect(await fyRow(id, Y2)).toBeTruthy();
    });

    test('🛡️ เส้นทางใหม่ต้องมีสิทธิ์แก้ไขตัวชี้วัด', async () => {
        const u = await ensureTestUser(db, { username: 'test_indfy_user', role: 'user_hos', hospcode: hos });
        const tok = makeToken({ userId: u.id, username: u.username, role: 'user_hos', deptId: 1, hospcode: hos });
        const r1 = await request(app).post(api('/indicator-years/copy')).set('Authorization', `Bearer ${tok}`).send({ from: Y1, to: Y2 });
        const r2 = await request(app).post(api(`/indicator-years/${Y1}/members`)).set('Authorization', `Bearer ${tok}`).send({ ids: [1], in_year: true });
        expect([r1.status, r2.status]).toEqual([403, 403]);
    });
});
