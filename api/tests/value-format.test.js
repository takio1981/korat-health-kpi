/**
 * Integration tests: รูปแบบการกรอก เกณฑ์/เป้าหมาย/ผลงาน (17 ธ.ค. 2569) — database ทดสอบ
 *   ผู้ใช้เลือก: ตั้งแยกแต่ละช่อง (ตัวเลข / มี-ไม่มี / ผ่าน-ไม่ผ่าน / ใช่-ไม่ใช่ / ตัวเลือกกำหนดเอง), ผู้ดูแลกำหนดค่าที่นับว่าผ่าน,
 *   วิธีตัดสินต่อตัวชี้วัด (ล่าสุด / มีเดือนใดผ่าน), ร้อยละ 100/0, รายงานนับหน่วยบริการ (ยังไม่กรอก = ไม่ผ่าน),
 *   ข้อย่อย/กิจกรรมแบบตัวเลือก ผ่าน = 100 / ไม่ผ่าน = 0, ค่าที่เก็บ = ข้อความตามที่เลือก
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

const YEAR = '2512';
const TP = 'kpi_tvfmt_001';
let app, db, summaryRefreshIdle, saToken, saId, deptId, hosps, indId, numId, subId, sub2Id, actId;
const api = (p) => '/khupskpi/api' + p;
const as = (t) => (r) => r.set('Authorization', `Bearer ${t}`);
const MONTHS = ['10', '11', '12', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
const RESULT_YN = { result: { type: 'yes_no' }, target: { type: 'yes_no' }, criterion: { type: 'yes_no' } };

async function seedPair(indicatorId, hc, target = '') {
    for (const m of MONTHS) {
        await db.query(`INSERT INTO kpi_results (indicator_id, year_bh, month_bh, actual_value, target_value, user_id, status, hospcode, is_locked)
                        VALUES (?,?,?,'', ?, ?, 'Pending', ?, 0)`, [indicatorId, YEAR, m, target, saId, hc]);
    }
}
const summaryRow = async (id, hc) => (await db.query('SELECT last_actual, manual_pct FROM kpi_summary WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?', [id, YEAR, hc]))[0][0];
const reportRow = async (id) => ((await as(saToken)(request(app).get(api(`/report/by-indicator?year_bh=${YEAR}`)))).body.data || [])
    .find(r => Number(r.indicator_id) === id);
const save = (updates) => as(saToken)(request(app).post(api('/update-kpi'))).send({ updates });

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady, summaryRefreshIdle } = require('../server'));
    await migrationsReady;
    db = require('../db');
    for (let i = 0; i < 90; i++) {
        const [c] = await db.query("SHOW COLUMNS FROM kpi_indicators_fy LIKE 'result_choice'");
        const [a] = await db.query("SHOW COLUMNS FROM kpi_sub_activities LIKE 'value_format'");
        if (c.length && a.length) break;
        await new Promise(r => setTimeout(r, 1000));
    }
    await cleanupTestUsers(db);
    await db.query('DELETE FROM kpi_indicators WHERE table_process = ? OR kpi_indicators_name LIKE ?', [TP, 'test_tvfmt_%']);
    const [[d]] = await db.query('SELECT id FROM departments ORDER BY id LIMIT 1');
    const [hs] = await db.query("SELECT hoscode FROM chospital WHERE hostype = '07' ORDER BY hoscode LIMIT 3");
    deptId = d.id; hosps = hs.map(h => h.hoscode);
    const sa = await ensureTestUser(db, { username: 'test_tvfmt_sa', role: 'super_admin', session_id: 'sess-vf-sa' });
    saId = sa.id;
    saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null, sessionId: 'sess-vf-sa' });
}, 120000);

afterAll(async () => {
    await summaryRefreshIdle();
    for (const id of [indId, numId].filter(Boolean)) {
        await db.query('DELETE FROM kpi_summary WHERE indicator_id = ?', [id]);
        await db.query('DELETE ar FROM kpi_activity_results ar JOIN kpi_sub_activities a ON a.id = ar.activity_id JOIN kpi_sub_indicators si ON si.id = a.sub_indicator_id WHERE si.indicator_id = ?', [id]);
        await db.query('DELETE sr FROM kpi_sub_results sr JOIN kpi_sub_indicators si ON si.id = sr.sub_indicator_id WHERE si.indicator_id = ?', [id]);
        await db.query('DELETE FROM kpi_results WHERE indicator_id = ?', [id]);
        await db.query('DELETE FROM kpi_indicators WHERE id = ?', [id]);
    }
    await db.query(`DROP TABLE IF EXISTS \`${TP}\``);
    await cleanupTestUsers(db);
});

describe('ตั้งค่ารูปแบบการกรอกของตัวชี้วัด', () => {
    test('สร้างตัวชี้วัด ผลงาน/เป้าหมาย/เกณฑ์ = มี/ไม่มี → เก็บ value_format + result_choice', async () => {
        const res = await as(saToken)(request(app).post(api('/indicators'))).send({
            kpi_indicators_name: 'test_tvfmt_yn', dept_id: deptId, is_active: 1, table_process: TP,
            target_percentage: 'มี', criterion: 'มี', target_condition: 'EQ', evaluation_mode: 'any_one', required_off_types: ['07'],
            value_format: RESULT_YN,
        });
        expect(res.status).toBe(200);
        indId = res.body.id;
        const [[row]] = await db.query('SELECT value_format, result_choice FROM kpi_indicators WHERE id = ?', [indId]);
        expect(Number(row.result_choice)).toBe(1);
        expect(JSON.parse(row.value_format).result).toEqual({ type: 'yes_no', options: ['มี', 'ไม่มี'], pass: ['มี'] });
        const n = await as(saToken)(request(app).post(api('/indicators'))).send({ kpi_indicators_name: 'test_tvfmt_num', dept_id: deptId, is_active: 1, target_percentage: '80' });
        numId = n.body.id;
        const [[nr]] = await db.query('SELECT value_format, result_choice FROM kpi_indicators WHERE id = ?', [numId]);
        expect([nr.value_format, Number(nr.result_choice)]).toEqual([null, 0]);
    });

    test.each([
        ['ตัวเลือกกำหนดเองไม่ครบ 2 ค่า', { value_format: { target: { type: 'choice', options: ['A'] } } }, 'อย่างน้อย 2'],
        ['ไม่เลือกค่าที่นับว่าผ่าน', { value_format: { result: { type: 'choice', options: ['ดี', 'ไม่ดี'] } } }, 'ผ่าน'],
        ['ผลงานตัวเลือก + สูตร', { value_format: { result: { type: 'yes_no' } }, result_formula: 'SUM(ALL)' }, 'สูตร'],
        ['ผลงานตัวเลือก + สะสม', { value_format: { result: { type: 'yes_no' } }, is_cumulative: 1 }, 'สะสม'],
        ['ผลงานตัวเลือก + กรอกเอง', { value_format: { result: { type: 'yes_no' } }, result_manual: 1 }, 'กรอกเอง'],
        ['เป้าหมายไม่อยู่ในตัวเลือก', { value_format: { target: { type: 'pass_fail' } }, target_percentage: '80' }, 'ไม่อยู่ในตัวเลือก'],
        ['เป้าหมายตัวเลือก + เป้าหมายรายเดือนสะสม', { value_format: { target: { type: 'pass_fail' } }, target_monthly: 'cumulative' }, 'สะสม'],
    ])('400: %s', async (_n, extra, msg) => {
        const res = await as(saToken)(request(app).post(api('/indicators'))).send({ kpi_indicators_name: 'test_tvfmt_bad', dept_id: deptId, ...extra });
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('INVALID_VALUE_FORMAT');
        expect(res.body.message).toContain(msg);
    });

    test('PUT ไม่ส่ง value_format = คงเดิม แต่ตรวจร่วมกับช่องที่ส่ง (ตั้งสูตรให้ตัวชี้วัดผลงานตัวเลือก = 400)', async () => {
        const base = { kpi_indicators_name: 'test_tvfmt_yn', dept_id: deptId, is_active: 1, table_process: TP, target_percentage: 'มี', criterion: 'มี', target_condition: 'EQ', evaluation_mode: 'any_one', required_off_types: ['07'] };
        const bad = await as(saToken)(request(app).put(api(`/indicators/${indId}`))).send({ ...base, result_formula: 'SUM(ALL)' });
        expect(bad.status).toBe(400);
        const ok = await as(saToken)(request(app).put(api(`/indicators/${indId}`))).send(base);
        expect(ok.status).toBe(200);
        const [[row]] = await db.query('SELECT result_choice FROM kpi_indicators WHERE id = ?', [indId]);
        expect(Number(row.result_choice)).toBe(1);
    });
});

describe('บันทึกผลงาน + ร้อยละ/ผ่าน + รายงาน', () => {
    beforeAll(async () => {
        for (const hc of hosps) await seedPair(indId, hc, 'มี');
    });

    test('ค่านอกตัวเลือก = 400 VALUE_NOT_IN_OPTIONS (ผลงานและเป้าหมาย)', async () => {
        let r = await save([{ indicator_id: indId, year_bh: YEAR, hospcode: hosps[0], target_value: 'มี', oct: '1' }]);
        expect(r.status).toBe(400);
        expect(r.body.code).toBe('VALUE_NOT_IN_OPTIONS');
        r = await save([{ indicator_id: indId, year_bh: YEAR, hospcode: hosps[0], target_value: '80', oct: 'มี' }]);
        expect(r.status).toBe(400);
        expect(r.body.code).toBe('VALUE_NOT_IN_OPTIONS');
    });

    test('บันทึกข้อความตามที่เลือก → ผ่าน = ค่าล่าสุดเป็น "มี" (ร้อยละ 100/0) + รายงานนับหน่วยบริการ ยังไม่กรอก = ไม่ผ่าน', async () => {
        let r = await save([
            { indicator_id: indId, year_bh: YEAR, hospcode: hosps[0], target_value: 'มี', oct: 'ไม่มี', nov: 'มี' },
            { indicator_id: indId, year_bh: YEAR, hospcode: hosps[1], target_value: 'มี', oct: 'มี', nov: 'ไม่มี' },
        ]);
        expect(r.status).toBe(200);
        await summaryRefreshIdle();
        const [[raw]] = await db.query("SELECT actual_value FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND month_bh = '11'", [indId, YEAR, hosps[0]]);
        expect(raw.actual_value).toBe('มี');   // เก็บข้อความตามที่เลือก
        expect(await summaryRow(indId, hosps[0])).toEqual({ last_actual: 'มี', manual_pct: '100' });
        expect(await summaryRow(indId, hosps[1])).toEqual({ last_actual: 'ไม่มี', manual_pct: '0' });
        const rep = await reportRow(indId);
        expect(rep.target_mode).toBe('units');
        expect(Number(rep.target_value)).toBe(3);      // 3 หน่วยบริการที่ต้องกรอก (แห่งที่ 3 ยังไม่กรอก = ไม่ผ่าน)
        expect(Number(rep.total_actual)).toBe(1);
        expect(Number(rep.achievement_pct)).toBeCloseTo(33.33, 2);
        const res = await as(saToken)(request(app).get(api(`/kpi-results?year_bh=${YEAR}&q=test_tvfmt_yn`)));
        const row = (res.body.data || []).find(x => Number(x.indicator_id || x.id) === indId);
        expect(row && JSON.parse(row.value_format).result.type).toBe('yes_no');
    });

    test('เปลี่ยนวิธีตัดสินเป็น "มีเดือนใดผ่าน" → แห่งที่ 2 (ต.ค. มี) ผ่านด้วย', async () => {
        const r = await as(saToken)(request(app).put(api(`/indicators/${indId}`))).send({
            kpi_indicators_name: 'test_tvfmt_yn', dept_id: deptId, is_active: 1, table_process: TP, target_percentage: 'มี', criterion: 'มี', target_condition: 'EQ', evaluation_mode: 'any_one', required_off_types: ['07'],
            value_format: { ...RESULT_YN, decide: 'any' },
        });
        expect(r.status).toBe(200);
        await summaryRefreshIdle();
        expect((await summaryRow(indId, hosps[1])).manual_pct).toBe('100');
        expect(Number((await reportRow(indId)).total_actual)).toBe(2);
    });

    test('ค่าเดิมก่อนตั้งรูปแบบ (นอกตัวเลือก) ส่งกลับเท่าเดิมได้ ไม่ถูกปฏิเสธ', async () => {
        await db.query("UPDATE kpi_results SET actual_value = '5' WHERE indicator_id = ? AND year_bh = ? AND hospcode = ? AND month_bh = '12'", [indId, YEAR, hosps[0]]);
        const r = await save([{ indicator_id: indId, year_bh: YEAR, hospcode: hosps[0], target_value: 'มี', oct: 'ไม่มี', nov: 'มี', dece: '5' }]);
        expect(r.status).toBe(200);
    });

    test('ตัวชี้วัดตัวเลขแบบเดิมไม่ถูกกระทบ (manual_pct = NULL)', async () => {
        await seedPair(numId, hosps[0], '80');
        const r = await save([{ indicator_id: numId, year_bh: YEAR, hospcode: hosps[0], target_value: '80', oct: '90' }]);
        expect(r.status).toBe(200);
        await summaryRefreshIdle();
        expect(await summaryRow(numId, hosps[0])).toEqual({ last_actual: '90', manual_pct: null });
    });
});

describe('ข้อย่อย/กิจกรรมแบบตัวเลือก → ผ่าน 100 / ไม่ผ่าน 0', () => {
    test('ข้อย่อยแบบผ่าน/ไม่ผ่าน + กิจกรรมแบบมี/ไม่มี เฉลี่ยขึ้นตัวชี้วัดหลักแบบตัวเลข', async () => {
        let r = await as(saToken)(request(app).post(api('/sub-indicators'))).send({ indicator_id: numId, sub_indicator_name: 'test_tvfmt_sub1', value_format: { result: { type: 'pass_fail' } } });
        expect(r.status).toBe(200);
        subId = r.body.id;
        r = await as(saToken)(request(app).post(api('/sub-indicators'))).send({ indicator_id: numId, sub_indicator_name: 'test_tvfmt_sub2', rollup_mode: 'auto' });
        sub2Id = r.body.id;
        const badAct = await as(saToken)(request(app).post(api('/sub-activities'))).send({ sub_indicator_id: sub2Id, activity_name: 'x', value_type: 'check', value_format: { result: { type: 'yes_no' } } });
        expect(badAct.status).toBe(400);
        r = await as(saToken)(request(app).post(api('/sub-activities'))).send({ sub_indicator_id: sub2Id, activity_name: 'test_tvfmt_act', value_format: { result: { type: 'yes_no' } } });
        expect(r.status).toBe(200);
        actId = r.body.id;

        const bad = await as(saToken)(request(app).post(api('/hierarchy-results/save'))).send({ year_bh: YEAR, hospcode: hosps[0], sub: [{ sub_indicator_id: subId, month_bh: 10, actual_value: 'มี' }] });
        expect(bad.status).toBe(400);
        expect(bad.body.code).toBe('VALUE_NOT_IN_OPTIONS');
        const badUp = await as(saToken)(request(app).post(api('/sub-results/upsert'))).send({ sub_indicator_id: subId, year_bh: YEAR, hospcode: hosps[0], month_bh: 10, actual_value: '50' });
        expect(badUp.status).toBe(400);

        r = await as(saToken)(request(app).post(api('/hierarchy-results/save'))).send({ year_bh: YEAR, hospcode: hosps[0],
            sub: [{ sub_indicator_id: subId, month_bh: 10, actual_value: 'ผ่าน' }],
            activity: [{ activity_id: actId, month_bh: 10, actual_value: 'ไม่มี' }, { activity_id: actId, month_bh: 11, actual_value: 'มี' }] });
        expect(r.status).toBe(200);
        const sum = await as(saToken)(request(app).get(api(`/sub-results/summary?indicator_id=${numId}&year_bh=${YEAR}&hospcode=${hosps[0]}`)));
        const row = (sum.body.data || [])[0] || sum.body.data;
        // ต.ค.: (ผ่าน 100 + ไม่มี 0) ÷ 2 = 50 | พ.ย.: (100 ยกยอด + มี 100) ÷ 2 = 100
        expect(Number(row.m10)).toBe(50);
        expect(Number(row.m11)).toBe(100);
        const h = await as(saToken)(request(app).get(api(`/hierarchy-results?indicator_id=${numId}&year_bh=${YEAR}&hospcode=${hosps[0]}`)));
        expect(h.body.data.subs.find(s => s.id === subId).value_format.result.type).toBe('pass_fail');
        expect(h.body.data.activities[0].value_format.result.pass).toEqual(['มี']);
    });
});

describe('ตั้งค่าปีงบใหม่ (setup_*)', () => {
    test('ผลงานตัวเลือก: ช่องเดือนที่ส่ง 0 มา = ว่าง | เป้าหมายนอกตัวเลือก = 400', async () => {
        await db.query('DELETE FROM kpi_results WHERE indicator_id = ? AND hospcode = ?', [indId, hosps[2]]);
        const zero = {}; for (const k of ['oct', 'nov', 'dece', 'jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep']) zero[k] = 0;
        const bad = await as(saToken)(request(app).post(api('/update-kpi'))).send({ mode: 'setup_insert_new', updates: [{ indicator_id: indId, year_bh: YEAR, hospcode: hosps[2], target_value: '80', ...zero }] });
        expect([bad.status, bad.body.message]).toEqual([400, expect.stringContaining('ไม่อยู่ในตัวเลือก')]);
        const ok = await as(saToken)(request(app).post(api('/update-kpi'))).send({ mode: 'setup_insert_new', updates: [{ indicator_id: indId, year_bh: YEAR, hospcode: hosps[2], target_value: 'มี', ...zero }] });
        expect(ok.status).toBe(200);
        const [rows] = await db.query('SELECT actual_value, target_value FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?', [indId, YEAR, hosps[2]]);
        expect(rows.length).toBe(12);
        expect(rows.every(x => (x.actual_value ?? '') === '' && x.target_value === 'มี')).toBe(true);
    });
});
