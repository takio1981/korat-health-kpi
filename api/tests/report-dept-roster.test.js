/**
 * หน้ารายงานสถิติ: ทุกหัวข้อที่มีรายชื่อกลุ่มงานแสดงครบทุกกลุ่มงาน (29 พ.ย. 2569 — ผู้ใช้สั่ง)
 * ทั้งที่มีและไม่มีตัวชี้วัด/เป้าหมาย/ผลงาน + จำนวนตัวชี้วัดที่เปิดการบันทึก (is_active = 1) / ปิดการบันทึก (= 0) ของแต่ละกลุ่มงาน
 * เส้นทาง: /report/recording-stats (แถบกราฟและสถิติ), /report/by-dept-kpi, /report/by-dept-summary
 * ⚠️ เดิม: แสดงเฉพาะกลุ่มงานที่มีคู่ที่ต้องกรอก (recording-stats, by-dept-kpi) / มีตัวชี้วัดเปิดใช้งาน (by-dept-summary)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const { summarizeDeptKpi } = require('../services/report-dept-kpi');
const { mergeDeptRoster, computeRecordingStats } = require('../services/recording-stats');
const { buildTabInput } = require('../services/ai-report-tabs');

describe('ฟังก์ชันล้วน', () => {
    test('summarizeDeptKpi + roster: เติมกลุ่มงานที่ไม่มีตัวชี้วัด ต่อท้าย + จำนวนเปิด/ปิด', () => {
        const out = summarizeDeptKpi(
            [{ indicator_id: 1, dept_id: 7, dept_name: 'ก', hospital_count: 2, recorded_hospitals: 1, target_value: 0 }],
            [{ dept_id: 7, dept_name: 'ก', ind_active: 3, ind_inactive: 1 }, { dept_id: 9, dept_name: 'ข', ind_active: 0, ind_inactive: 0 }, { dept_id: 8, dept_name: 'ค', ind_active: 0, ind_inactive: 2 }],
        );
        expect(out.data.map(g => g.dept_id)).toEqual([7, 9, 8]);   // มีข้อมูลก่อน แล้วเรียงชื่อ (ข < ค)
        expect(out.data[0]).toMatchObject({ ind_active: 3, ind_inactive: 1, no_pairs: false, recording_pct: 50 });
        expect(out.data[1]).toMatchObject({ total_indicators: 0, total_pairs: 0, no_pairs: true, ind_active: 0, ind_inactive: 0 });
        expect(out.summary).toMatchObject({ total_depts: 3, depts_with_pairs: 1, depts_no_pairs: 2, ind_active: 3, ind_inactive: 3, depts_lt_50: 0 });
        // AI: ไม่ส่งกลุ่มงานที่ไม่มีข้อมูลเป็นรายการ (กัน AI ตีความว่าบันทึก 0%)
        const ai = buildTabInput('by-dept-kpi', out, { year_bh: '2501', filters: {} });
        expect(ai.departments.map(d => d.name)).toEqual(['ก']);
        expect(ai.overall.departments_without_pairs).toBe(2);
    });
    test('mergeDeptRoster: by_dept ครบทุกกลุ่มงาน (แถวว่าง no_pairs, ร้อยละ = null) + heatmap + สรุป', () => {
        const stats = computeRecordingStats([{ indicator_id: 1, hospcode: 'h1', dept_id: 7, dept_name: 'ก', itypes: [], cells: [{ m: 0, f: true }], months: null, last: '1' }], { through: 0, dueTs: [] });
        const out = mergeDeptRoster(stats, [{ dept_id: 7, dept_name: 'ก', ind_active: 1, ind_inactive: 2 }, { dept_id: 9, dept_name: 'ข', ind_active: 0, ind_inactive: 0 }]);
        expect(out.by_dept.map(r => r.gkey)).toEqual(['7', '9']);
        expect(out.by_dept[0]).toMatchObject({ pairs: 1, ind_active: 1, ind_inactive: 2, no_pairs: false });
        expect(out.by_dept[1]).toMatchObject({ pairs: 0, no_pairs: true, recording_pct: null });
        expect(out.heatmap_dept.map(r => r.gkey).sort()).toEqual(['7', '9']);
        expect(out.dept_roster).toMatchObject({ total: 2, with_pairs: 1, without_pairs: 1, ind_active: 1, ind_inactive: 2 });
    });
});

const Y = '2493';
let app, db, saToken, ssjToken, deptHas, deptEmpty, deptOff, indOn, indOff, indOff2, hos;

async function cleanup() {
    const [inds] = await db.query("SELECT id FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_rdr\\_%'");
    const ids = inds.map(r => r.id);
    if (ids.length) {
        await db.query('DELETE FROM kpi_summary WHERE indicator_id IN (?)', [ids]);
        await db.query('DELETE FROM kpi_results WHERE indicator_id IN (?)', [ids]);
        await db.query('DELETE FROM kpi_indicators WHERE id IN (?)', [ids]);
    }
    await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_rdr\\_%'");
}

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    db = require('../db');
    await migrationsReady;
    await cleanupTestUsers(db, 'test\\_rdr\\_');
    await cleanup();
    const mk = async (code, name) => (await db.query('INSERT INTO departments (dept_code, dept_name, is_active) VALUES (?, ?, 1)', [code, name]))[0].insertId;
    deptHas = await mk('trh', 'test_rdr_มีข้อมูล');
    deptEmpty = await mk('tre', 'test_rdr_ไม่มีตัวชี้วัด');
    deptOff = await mk('tro', 'test_rdr_ปิดทั้งหมด');
    const ind = async (name, dept, active, r9 = 0) => (await db.query("INSERT INTO kpi_indicators (kpi_indicators_name, dept_id, is_active, table_process, target_condition, r9) VALUES (?, ?, ?, '', 'GTE', ?)", [name, dept, active, r9]))[0].insertId;
    indOn = await ind('test_rdr_on', deptHas, 1, 1);
    indOff = await ind('test_rdr_off', deptHas, 0);
    indOff2 = await ind('test_rdr_off2', deptOff, 0);
    [[hos]] = await db.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 1');
    const sa = await ensureTestUser(db, { username: 'test_rdr_sa', role: 'super_admin', session_id: 's-rdr' });
    saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null, sessionId: 's-rdr' });
    const u = await ensureTestUser(db, { username: 'test_rdr_ssj', role: 'admin_ssj', dept_id: deptEmpty, hospcode: hos.hoscode, session_id: 's-rdr2' });
    ssjToken = makeToken({ userId: u.id, username: u.username, role: 'admin_ssj', deptId: deptEmpty, hospcode: hos.hoscode, sessionId: 's-rdr2' });
    await db.query("INSERT INTO kpi_results (indicator_id, year_bh, month_bh, user_id, status, hospcode, target_value, actual_value) VALUES (?, ?, '10', ?, 'Pending', ?, '10', '5')", [indOn, Y, sa.id, hos.hoscode]);
    await db.query("INSERT INTO kpi_summary (indicator_id, year_bh, hospcode, kpi_indicators_name, dept_id, target_value, last_actual, oct) VALUES (?, ?, ?, 'test_rdr_on', ?, '10', '5', '5')", [indOn, Y, hos.hoscode, deptHas]);
}, 90000);

afterAll(async () => {
    await cleanup();
    await cleanupTestUsers(db, 'test\\_rdr\\_');
});

const get = (path, q, t = saToken) => request(app).get('/khupskpi/api' + path).set('Authorization', `Bearer ${t}`).query(q);
const byId = (rows, key) => Object.fromEntries((rows || []).map(r => [String(r[key]), r]));

test('แถบกราฟและสถิติ (recording-stats): ทุกกลุ่มงาน + จำนวนเปิด/ปิด + ตัวเลือกกลุ่มงานครบ', async () => {
    const r = await get('/report/recording-stats', { year_bh: Y });
    expect(r.status).toBe(200);
    const m = byId(r.body.by_dept, 'gkey');
    expect(m[deptHas]).toMatchObject({ pairs: 1, ind_active: 1, ind_inactive: 1, no_pairs: false });
    expect(m[deptEmpty]).toMatchObject({ pairs: 0, ind_active: 0, ind_inactive: 0, no_pairs: true });
    expect(m[deptOff]).toMatchObject({ pairs: 0, ind_active: 0, ind_inactive: 1, no_pairs: true });
    const opts = r.body.options.depts.map(o => o.id);
    expect(opts).toEqual(expect.arrayContaining([String(deptHas), String(deptEmpty), String(deptOff)]));
    expect(r.body.dept_roster.total).toBe(r.body.by_dept.length);
    // ตัวกรองประเภทตัวชี้วัด = ซ่อนกลุ่มงานที่ไม่มีตัวชี้วัดประเภทนั้น
    const it = await get('/report/recording-stats', { year_bh: Y, itype: 'r9' });
    const mi = byId(it.body.by_dept, 'gkey');
    expect(mi[deptHas]).toBeTruthy();
    expect(mi[deptEmpty]).toBeUndefined();
    expect(mi[deptOff]).toBeUndefined();
    // ตัวกรองกลุ่มงาน = กลุ่มงานเดียว แม้ไม่มีข้อมูล
    const one = await get('/report/recording-stats', { year_bh: Y, dept_id: deptEmpty });
    expect(one.body.by_dept.map(x => x.gkey)).toEqual([String(deptEmpty)]);
});

test('สรุปตัวชี้วัดของกลุ่มงาน (by-dept-kpi): ทุกกลุ่มงาน + จำนวนเปิด/ปิด', async () => {
    const r = await get('/report/by-dept-kpi', { year_bh: Y });
    expect(r.status).toBe(200);
    const m = byId(r.body.data, 'dept_id');
    expect(m[deptHas]).toMatchObject({ total_indicators: 1, total_pairs: 1, ind_active: 1, ind_inactive: 1, no_pairs: false });
    expect(m[deptEmpty]).toMatchObject({ total_indicators: 0, ind_active: 0, ind_inactive: 0, no_pairs: true });
    expect(m[deptOff]).toMatchObject({ ind_inactive: 1, no_pairs: true });
    expect(r.body.summary.total_depts).toBe(r.body.data.length);
    expect(r.body.summary.depts_no_pairs).toBeGreaterThanOrEqual(2);
});

test('สรุปรายกลุ่มงาน (by-dept-summary): ทุกกลุ่มงาน + จำนวนเปิด/ปิด + ตัวเลขสรุปไม่นับกลุ่มงานที่ไม่มีตัวชี้วัด', async () => {
    const r = await get('/report/by-dept-summary', { year_bh: Y });
    expect(r.status).toBe(200);
    const m = byId(r.body.data, 'dept_id');
    expect(m[deptHas]).toMatchObject({ ind_active: 1, ind_inactive: 1, no_indicators: false });
    expect(Number(m[deptHas].total_indicators)).toBe(1);
    expect(Number(m[deptHas].entered_indicators)).toBe(1);
    expect(m[deptEmpty]).toMatchObject({ total_indicators: 0, no_indicators: true });
    expect(m[deptOff]).toMatchObject({ total_indicators: 0, ind_inactive: 1, no_indicators: true });
    const s = r.body.summary;
    expect(s.total_depts).toBe(r.body.data.length);
    expect(s.depts_with_indicators + s.depts_no_indicators).toBe(s.total_depts);
    expect(s.not_entered).toBe(r.body.data.filter(d => !d.no_indicators && Number(d.entered_indicators) === 0).length);
});

test('ผู้ดูแลกลุ่มงาน (admin_ssj) เห็นเฉพาะกลุ่มงานตัวเอง — แม้กลุ่มงานไม่มีตัวชี้วัด', async () => {
    for (const path of ['/report/recording-stats', '/report/by-dept-kpi', '/report/by-dept-summary']) {
        const r = await get(path, { year_bh: Y }, ssjToken);
        expect([path, r.status]).toEqual([path, 200]);
        const rows = path === '/report/recording-stats' ? r.body.by_dept.map(x => x.gkey) : r.body.data.map(x => String(x.dept_id));
        expect([path, rows]).toEqual([path, [String(deptEmpty)]]);
    }
});
