/**
 * ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออกโดยตรง (13 ธ.ค. 2569 — ผู้ใช้เลือก)
 * - ตั้งค่าต่อตัวชี้วัด super_admin เท่านั้น | JSON 2 รูปแบบ (monthly / wide) + data path | ค่าว่างไม่ทับ ไม่ลบแถว
 * - การส่งออกปกติ (checkKpiChanges / performKpiExport) ข้ามตัวชี้วัดที่เปิดใช้ | http เฉพาะเครือข่ายภายใน
 * ⚠️ ห้ามเรียกเครือข่ายจริง: stub global.fetch ทุกกรณี + mock core/notify (ฐานทดสอบมีโทเคนจริง)
 */
jest.mock('../core/notify', () => {
    const actual = jest.requireActual('../core/notify');
    return { ...actual, sendMail: jest.fn(), sendTelegramDirect: jest.fn(async () => true), sendLineDirect: jest.fn(async () => ({ ok: true })),
        sendLineMulticast: jest.fn(async () => ({ ok: true })), sendLineToUser: jest.fn(async () => true), notifyAdmins: jest.fn(async () => {}) };
});
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const src = require('../services/kpi-api-source');
const { isDue } = require('../jobs/kpi-api-source');

const YEAR = '2501';
const TP = 'test_kas_tbl';
let app, db, ind, hs, saToken, adminToken;
const realFetch = global.fetch;
let fetchCalls = [];

function stubFetch(body, { status = 200 } = {}) {
    fetchCalls = [];
    global.fetch = jest.fn(async (url, init) => {
        fetchCalls.push({ url, init });
        return { ok: status >= 200 && status < 300, status, headers: { get: () => null }, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) };
    });
}

// ---------- ฟังก์ชันล้วน ----------
describe('ฟังก์ชันล้วน', () => {
    test('เดือน/ปีงบ/รหัสหน่วยบริการ/ค่าในช่อง', () => {
        expect(src.monthKeyOf(10)).toBe('m10');
        expect(src.monthKeyOf('1')).toBe('m01');
        expect(src.monthKeyOf('m09')).toBe('m09');
        expect(src.monthKeyOf('Oct')).toBe('m10');
        expect(src.monthKeyOf('ต.ค.')).toBe('m10');
        expect(src.monthKeyOf(13)).toBeNull();
        expect(src.fiscalYearOf('2570')).toBe('2570');
        expect(src.fiscalYearOf('2027')).toBeNull();          // ค.ศ. ไม่เดาแปลง
        expect(src.hospcodeOf(2345)).toBe('02345');
        expect(src.hospcodeOf('abc')).toBeNull();
        expect(src.cellOf('')).toBeNull();
        expect(src.cellOf(0)).toBe('0');
        expect(src.cellOf({})).toBeUndefined();
    });

    test('data path + ตรวจการจับคู่ฟิลด์', () => {
        expect(src.pickPath({ data: { items: [1] } }, 'data.items')).toEqual([1]);
        expect(src.pickPath({ data: {} }, 'data.items')).toBeUndefined();
        expect(src.pickPath({ ['__proto__']: 1 }, 'constructor')).toBeUndefined();
        expect(() => src.normalizeFieldMap('monthly', { hospcode: '', month: 'm', value: 'v' })).toThrow(/hospcode/);
        expect(() => src.normalizeFieldMap('monthly', { hospcode: 'h;drop', month: 'm', value: 'v' })).toThrow(/ไม่ถูกต้อง/);
        expect(src.normalizeFieldMap('wide', {}).m10).toBe('m10');
    });

    test('แปลงแถว monthly + wide, ข้ามแถวผิด และนับเหตุผล', () => {
        const cfg = { json_format: 'monthly', field_map: src.normalizeFieldMap('monthly', { hospcode: 'hcode', year: 'y', month: 'mon', value: 'val', target: 't' }) };
        const known = new Set(['11111', '22222']);
        const { entries, skipped } = src.parseApiRows([
            { hcode: '11111', y: 2570, mon: 10, val: 5, t: 20 },
            { hcode: '11111', y: 2570, mon: 11, val: '7' },
            { hcode: '11111', y: 2570, mon: 12, val: '' },           // ว่าง = ไม่เปลี่ยน
            { hcode: '22222', mon: 1, val: 3 },                       // ไม่มีปี = ปีที่ดึง
            { hcode: '99999', y: 2570, mon: 10, val: 1 },             // ไม่มีใน chospital
            { hcode: '11111', y: 2027, mon: 10, val: 1 },             // ปี ค.ศ.
            { hcode: '11111', y: 2570, mon: 'x', val: 1 },            // เดือนผิด
            'ไม่ใช่ object',
        ], cfg, '2571', known);
        expect(entries.get('11111|2570')).toEqual({ hospcode: '11111', byear: '2570', m10: '5', m11: '7', target: '20' });
        expect(entries.get('22222|2571')).toEqual({ hospcode: '22222', byear: '2571', m01: '3' });
        expect(skipped).toMatchObject({ unknown_hospcode: 1, bad_year: 1, bad_month: 1, not_object: 1 });

        const wide = { json_format: 'wide', field_map: src.normalizeFieldMap('wide', { year: '' }) };
        const w = src.parseApiRows([{ hospcode: '11111', target: 10, m10: 1, m11: 2, result: 9 }], wide, '2570', known);
        expect(w.entries.get('11111|2570')).toMatchObject({ target: '10', m10: '1', m11: '2', result: '9' });
    });

    test('ผลงานเมื่อ API ไม่ส่ง: ล่าสุด / สะสม / สูตร', () => {
        const e = { m10: '5', m11: '7', target: '10' };
        expect(src.computeResult(e, { is_cumulative: 0 })).toBe('7');
        expect(src.computeResult(e, { is_cumulative: 1 })).toBe('12');
        expect(src.computeResult(e, { result_formula: 'SUM(ALL) * 2' })).toBe('24');
    });

    test('ค่าว่างไม่ทับ — เขียนเฉพาะช่องที่ต่าง (ตัวเลขเทียบตามค่า)', () => {
        const entries = new Map([['11111|2570', { hospcode: '11111', byear: '2570', m10: '5.0', m11: '8' }], ['22222|2570', { hospcode: '22222', byear: '2570', m10: '1' }], ['33333|2570', { hospcode: '33333', byear: '2570', m10: '2' }]]);
        const existing = new Map([['11111|2570', { m10: '5', m11: '7', m12: '9' }], ['22222|2570', { m10: '1' }]]);
        const d = src.diffEntries(entries, existing);
        expect(d.inserts.map(e => e.hospcode)).toEqual(['33333']);
        expect(d.updates).toEqual([{ entry: entries.get('11111|2570'), cols: ['m11'] }]);   // m12 เดิมไม่ถูกล้าง
        expect(d.unchanged).toBe(1);
    });

    test('http เฉพาะเครือข่ายภายใน, https ทุกที่', async () => {
        expect(src.isPrivateIp('10.1.2.3')).toBe(true);
        expect(src.isPrivateIp('192.168.0.5')).toBe(true);
        expect(src.isPrivateIp('8.8.8.8')).toBe(false);
        await expect(src.assertHostAllowed(new URL('http://8.8.8.8/x'))).rejects.toMatchObject({ code: 'HTTP_NOT_INTERNAL' });
        await expect(src.assertHostAllowed(new URL('http://api.example.test/x'), async () => [{ address: '203.0.113.5' }])).rejects.toMatchObject({ code: 'HTTP_NOT_INTERNAL' });
        await expect(src.assertHostAllowed(new URL('http://intra.local/x'), async () => [{ address: '10.0.0.9' }])).resolves.toBeUndefined();
        await expect(src.assertHostAllowed(new URL('https://api.example.test/x'))).resolves.toBeUndefined();
    });

    test('ตารางเวลา: วัน + เวลาไทย ช่วง 2 นาที', () => {
        const row = { is_enabled: 1, schedule_enabled: 1, days_of_week: '1,3', time_of_day: '02:00' };
        const mon0200 = new Date('2026-12-13T19:00:30Z');        // จ. 14 ธ.ค. 02:00 เวลาไทย
        expect(isDue(row, mon0200)).toBe(true);
        expect(isDue(row, new Date('2026-12-13T19:01:30Z'))).toBe(true);   // นาทีถัดไป ยังอยู่ในช่วง
        expect(isDue(row, new Date('2026-12-13T19:03:00Z'))).toBe(false);
        expect(isDue({ ...row, days_of_week: '2' }, mon0200)).toBe(false);
        expect(isDue({ ...row, schedule_enabled: 0 }, mon0200)).toBe(false);
    });
});

// ---------- ผ่าน API ----------
describe('เส้นทาง /kpi-api-sources', () => {
    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        db = require('../db');
        await migrationsReady;
        await cleanupTestUsers(db, 'test\\_kas\\_');
        await db.query(`DROP TABLE IF EXISTS \`${TP}\``);
        await db.query("DELETE FROM kpi_indicators WHERE kpi_indicators_name = 'test_kas_ind'");
        ind = (await db.query("INSERT INTO kpi_indicators (kpi_indicators_name, dept_id, is_active, table_process) VALUES ('test_kas_ind', (SELECT id FROM departments ORDER BY id LIMIT 1), 1, ?)", [TP]))[0].insertId;
        [hs] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 2');
        const sa = await ensureTestUser(db, { username: 'test_kas_sa', role: 'super_admin', session_id: 's-kas' });
        saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null, sessionId: 's-kas' });
        const ad = await ensureTestUser(db, { username: 'test_kas_ssj', role: 'admin_ssj', session_id: 's-kas2' });
        adminToken = makeToken({ userId: ad.id, username: ad.username, role: 'admin_ssj', deptId: null, hospcode: null, sessionId: 's-kas2' });
    }, 60000);

    afterAll(async () => {
        global.fetch = realFetch;
        await db.query(`DROP TABLE IF EXISTS \`${TP}\``);
        if (ind) {
            await db.query('DELETE FROM kpi_api_source_logs WHERE indicator_id = ?', [ind]);
            await db.query('DELETE FROM kpi_indicators WHERE id = ?', [ind]);
        }
        await cleanupTestUsers(db, 'test\\_kas\\_');
    });

    afterEach(() => { global.fetch = realFetch; });

    const base = () => ({
        is_enabled: true, url: 'https://api.example.test/kpi?year={year}', auth_type: 'header', auth_name: 'x-api-key', auth_secret: 'S3CRET',
        json_format: 'monthly', data_path: 'data.items', field_map: { hospcode: 'hcode', year: 'byear', month: 'month', value: 'val', target: 'tgt' },
        schedule_enabled: true, days_of_week: [1, 3, 5], time_of_day: '02:00',
    });
    const put = (token, body) => request(app).put(`/khupskpi/api/kpi-api-sources/${ind}`).set('Authorization', `Bearer ${token}`).send(body);

    test('ไม่ใช่ super_admin = 403', async () => {
        const r = await put(adminToken, base());
        expect(r.status).toBe(403);
    });

    test('บันทึก: ค่าลับเข้ารหัส ไม่ส่งกลับ, ค่าผิด = 400', async () => {
        expect((await put(saToken, { ...base(), url: 'ftp://x' })).status).toBe(400);
        expect((await put(saToken, { ...base(), auth_secret: '' })).body.code).toBe('BAD_AUTH');    // ยังไม่เคยบันทึก
        const r = await put(saToken, base());
        expect(r.status).toBe(200);
        expect(r.body.data.has_secret).toBe(true);
        expect(JSON.stringify(r.body)).not.toContain('S3CRET');
        const [[row]] = await db.query('SELECT auth_secret_enc, days_of_week FROM kpi_api_sources WHERE indicator_id = ?', [ind]);
        expect(row.auth_secret_enc).not.toContain('S3CRET');
        expect(row.days_of_week).toBe('1,3,5');
        // ไม่ส่งค่าลับ + โดเมนเดิม = ใช้ค่าเดิม | เปลี่ยนโดเมน = ต้องกรอกใหม่
        expect((await put(saToken, { ...base(), auth_secret: '' })).status).toBe(200);
        expect((await put(saToken, { ...base(), url: 'https://other.example.test/x', auth_secret: '' })).body.code).toBe('BAD_AUTH');
    });

    test('ทดสอบ (preview) ไม่เขียนตาราง + ส่งค่าลับใน header + แทน {year}', async () => {
        stubFetch({ data: { items: [{ hcode: hs[0].hoscode, byear: YEAR, month: 10, val: 5, tgt: 20 }] } });
        const r = await request(app).post(`/khupskpi/api/kpi-api-sources/${ind}/preview`).set('Authorization', `Bearer ${saToken}`).send({ year: YEAR });
        expect(r.status).toBe(200);
        expect(r.body.data).toMatchObject({ entries: 1, inserted: 1, updated: 0 });
        expect(fetchCalls[0].url).toBe(`https://api.example.test/kpi?year=${YEAR}`);
        expect(fetchCalls[0].init.headers['x-api-key']).toBe('S3CRET');
        expect(fetchCalls[0].init.redirect).toBe('manual');
        const [t] = await db.query("SHOW TABLES LIKE ?", [TP]);
        expect(t.length).toBe(0);
    });

    test('ดึงจริง: สร้างตาราง เขียนค่า แล้วรอบถัดไปค่าว่างไม่ทับ แถวที่หายไม่ลบ', async () => {
        stubFetch({ data: { items: [
            { hcode: hs[0].hoscode, byear: YEAR, month: 10, val: 5, tgt: 20 },
            { hcode: hs[0].hoscode, byear: YEAR, month: 11, val: 7 },
            { hcode: hs[1].hoscode, byear: YEAR, month: 10, val: 1 },
        ] } });
        let r = await request(app).post(`/khupskpi/api/kpi-api-sources/${ind}/run`).set('Authorization', `Bearer ${saToken}`).send({ year: YEAR });
        expect(r.status).toBe(200);
        expect(r.body.data).toMatchObject({ inserted: 2, updated: 0 });
        let [rows] = await db.query(`SELECT * FROM \`${TP}\` WHERE byear = ? ORDER BY hospcode`, [YEAR]);
        expect(rows[0]).toMatchObject({ hospcode: hs[0].hoscode, target: '20', m10: '5', m11: '7', result: '7' });

        // รอบ 2: หน่วยบริการแรกส่ง ต.ค. ว่าง + พ.ย. ใหม่, หน่วยบริการที่ 2 ไม่ส่งมา
        stubFetch({ data: { items: [{ hcode: hs[0].hoscode, byear: YEAR, month: 10, val: '' }, { hcode: hs[0].hoscode, byear: YEAR, month: 11, val: 9 }] } });
        r = await request(app).post(`/khupskpi/api/kpi-api-sources/${ind}/run`).set('Authorization', `Bearer ${saToken}`).send({ year: YEAR });
        expect(r.body.data).toMatchObject({ inserted: 0, updated: 1 });
        [rows] = await db.query(`SELECT * FROM \`${TP}\` WHERE byear = ? ORDER BY hospcode`, [YEAR]);
        expect(rows).toHaveLength(2);
        expect(rows[0]).toMatchObject({ m10: '5', m11: '9', result: '9', target: '20' });
        const logs = await request(app).get(`/khupskpi/api/kpi-api-sources/${ind}/logs`).set('Authorization', `Bearer ${saToken}`);
        expect(logs.body.data.length).toBeGreaterThanOrEqual(2);
        expect(logs.body.data[0]).toMatchObject({ status: 'success', trigger_type: 'manual' });
    });

    test('API ตอบผิด = 502 (ไม่ใช่ 401) และบันทึกสถานะล้มเหลว', async () => {
        stubFetch('nope', { status: 401 });
        const r = await request(app).post(`/khupskpi/api/kpi-api-sources/${ind}/run`).set('Authorization', `Bearer ${saToken}`).send({ year: YEAR });
        expect(r.status).toBe(502);
        expect(r.body.code).toBe('API_HTTP');
        const [[row]] = await db.query('SELECT last_status FROM kpi_api_sources WHERE indicator_id = ?', [ind]);
        expect(row.last_status).toBe('error');
        stubFetch('<html>');
        const r2 = await request(app).post(`/khupskpi/api/kpi-api-sources/${ind}/run`).set('Authorization', `Bearer ${saToken}`).send({ year: YEAR });
        expect(r2.body.code).toBe('API_NOT_JSON');
    });

    test('การส่งออกปกติข้ามตัวชี้วัดที่ดึงจาก API (ไม่เขียนทับ)', async () => {
        const { checkKpiChanges, performKpiExport } = require('../services/export');
        const chk = await checkKpiChanges(YEAR, [ind]);
        expect(chk.success).toBe(true);
        expect(chk.details.find(d => d.id === ind)).toMatchObject({ status: 'api_source' });
        const ex = await performKpiExport(YEAR, [ind], null);
        expect(ex.success).toBe(true);
        expect((ex.skipped || []).find(s => s.id === ind)).toMatchObject({ api_source: true });
        const [rows] = await db.query(`SELECT m11 FROM \`${TP}\` WHERE hospcode = ? AND byear = ?`, [hs[0].hoscode, YEAR]);
        expect(rows[0].m11).toBe('9');
    });

    test('ลบการตั้งค่า (super_admin) → การส่งออกกลับมาตรวจตามปกติ', async () => {
        const r = await request(app).delete(`/khupskpi/api/kpi-api-sources/${ind}`).set('Authorization', `Bearer ${saToken}`);
        expect(r.body.deleted).toBe(true);
        const { checkKpiChanges } = require('../services/export');
        const chk = await checkKpiChanges(YEAR, [ind]);
        expect((chk.details.find(d => d.id === ind) || {}).status).not.toBe('api_source');
    });
});
