/**
 * แถบ "กลุ่มงานและสถานะการบันทึก" (29 พ.ย. 2569 — ผู้ใช้สั่ง: รวมแถบสรุปตัวชี้วัดของกลุ่มงาน + สรุปรายกลุ่มงาน + สถานะการบันทึก เป็นแถบเดียว ไม่ซ้ำซ้อน)
 * ทุกมุมมองใช้ "คู่ที่ต้องกรอก" + "บันทึกแล้ว" ชุดเดียวกัน (reportPairsSql / RECORDED — รวมผลงานข้อย่อย/กรอกเอง):
 *   รายกลุ่มงาน + รายตัวชี้วัด = /report/by-dept-kpi, รายหน่วยบริการ = /report/by-hospital,
 *   รายชื่อหน่วยบริการของตัวชี้วัด = /report/by-dept-summary/hospitals, ตัวชี้วัดที่ค้างของหน่วยบริการ = /report/recording-missing/by-hospital/:hospcode
 * ⚠️ เดิม: แถบสถานะการบันทึกนับ "บันทึกแล้ว" จาก kpi_results ตรง (ไม่รวมผลงานข้อย่อย) → จำนวนไม่ตรงกับแถบสรุปตัวชี้วัดของกลุ่มงาน
 *         และรายชื่อหน่วยบริการ/ตัวชี้วัดที่ค้างไม่จำกัดขอบเขตหน่วยบริการของ admin_cup/admin_hos/user (เปิดให้ทุกสิทธิ์แล้ว)
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');

const Y = '2492';
let app, db, saToken, hosToken, dept, ind, h1, h2;

async function cleanup() {
    const [inds] = await db.query("SELECT id FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_rdc\\_%'");
    const ids = inds.map(r => r.id);
    if (ids.length) {
        await db.query('DELETE FROM kpi_summary WHERE indicator_id IN (?)', [ids]);
        await db.query('DELETE FROM kpi_results WHERE indicator_id IN (?)', [ids]);
        await db.query('DELETE FROM kpi_indicators WHERE id IN (?)', [ids]);
    }
    await db.query("DELETE FROM departments WHERE dept_name LIKE 'test\\_rdc\\_%'");
}

beforeAll(async () => {
    let migrationsReady;
    ({ app, migrationsReady } = require('../server'));
    db = require('../db');
    await migrationsReady;
    await cleanupTestUsers(db, 'test\\_rdc\\_');
    await cleanup();
    dept = (await db.query("INSERT INTO departments (dept_code, dept_name, is_active) VALUES ('trc', 'test_rdc_กลุ่มงาน', 1)"))[0].insertId;
    ind = (await db.query("INSERT INTO kpi_indicators (kpi_indicators_name, dept_id, is_active, table_process, target_condition) VALUES ('test_rdc_ind', ?, 1, '', 'GTE')", [dept]))[0].insertId;
    // 2 หน่วยบริการต่างอำเภอ: h1 มีผลงานเฉพาะในตารางสรุป (เช่น จากข้อย่อย — แถวหลักใน kpi_results ไม่มีผลงาน), h2 ยังไม่บันทึก
    const [hs] = await db.query("SELECT hoscode, distid FROM chospital WHERE distid IS NOT NULL ORDER BY distid, hoscode");
    h1 = hs[0]; h2 = hs.find(h => h.distid !== h1.distid);
    const sa = await ensureTestUser(db, { username: 'test_rdc_sa', role: 'super_admin', session_id: 's-rdc' });
    saToken = makeToken({ userId: sa.id, username: sa.username, role: 'super_admin', deptId: null, hospcode: null, sessionId: 's-rdc' });
    const u = await ensureTestUser(db, { username: 'test_rdc_hos', role: 'admin_hos', hospcode: h1.hoscode, session_id: 's-rdc2' });
    hosToken = makeToken({ userId: u.id, username: u.username, role: 'admin_hos', deptId: null, hospcode: h1.hoscode, sessionId: 's-rdc2' });
    for (const h of [h1, h2]) {
        await db.query("INSERT INTO kpi_results (indicator_id, year_bh, month_bh, user_id, status, hospcode, target_value, actual_value) VALUES (?, ?, '10', ?, 'Pending', ?, '10', NULL)", [ind, Y, sa.id, h.hoscode]);
    }
    await db.query("INSERT INTO kpi_summary (indicator_id, year_bh, hospcode, kpi_indicators_name, dept_id, distid, target_value, last_actual, oct) VALUES (?, ?, ?, 'test_rdc_ind', ?, ?, '10', '7', '7')", [ind, Y, h1.hoscode, dept, h1.distid]);
}, 90000);

afterAll(async () => {
    await cleanup();
    await cleanupTestUsers(db, 'test\\_rdc\\_');
});

const get = (path, q, t = saToken) => request(app).get('/khupskpi/api' + path).set('Authorization', `Bearer ${t}`).query(q);

test('ทุกมุมมองนับ "บันทึกแล้ว" ชุดเดียวกัน (รวมผลงานในตารางสรุป เช่น จากข้อย่อย)', async () => {
    const dk = await get('/report/by-dept-kpi', { year_bh: Y, dept_id: dept });
    const row = dk.body.data[0].indicators.find(r => r.indicator_id === ind);
    expect(row).toMatchObject({ hospital_count: 2, recorded_hospitals: 1 });

    const rec = await get('/report/by-dept-summary/hospitals', { year_bh: Y, indicator_id: ind, filter: 'recorded' });
    const miss = await get('/report/by-dept-summary/hospitals', { year_bh: Y, indicator_id: ind, filter: 'missing' });
    expect(rec.body.data.map(r => r.hospcode)).toEqual([h1.hoscode]);   // เดิม (kpi_results ตรง) = ไม่มีใครบันทึก
    expect(miss.body.data.map(r => r.hospcode)).toEqual([h2.hoscode]);
    expect(rec.body.data.length + miss.body.data.length).toBe(row.hospital_count);

    const hos = await get('/report/by-hospital', { year_bh: Y, dept_id: dept });
    const m = Object.fromEntries(hos.body.data.map(r => [r.hospcode, r]));
    expect(Number(m[h1.hoscode].recorded_indicators)).toBe(1);
    expect(Number(m[h2.hoscode].recorded_indicators)).toBe(0);
    expect(m[h1.hoscode]).toHaveProperty('hostypename');

    const ms1 = await get(`/report/recording-missing/by-hospital/${h1.hoscode}`, { year_bh: Y, dept_id: dept });
    const ms2 = await get(`/report/recording-missing/by-hospital/${h2.hoscode}`, { year_bh: Y, dept_id: dept });
    expect(ms1.body.data.map(r => r.indicator_id)).toEqual([]);
    expect(ms2.body.data.map(r => r.indicator_id)).toEqual([ind]);
});

test('ขอบเขตหน่วยบริการ: admin_hos เห็นรายชื่อ/ตัวชี้วัดที่ค้างเฉพาะหน่วยบริการตัวเอง', async () => {
    const all = await get('/report/by-dept-summary/hospitals', { year_bh: Y, indicator_id: ind }, hosToken);
    expect(all.status).toBe(200);
    expect(all.body.data.map(r => r.hospcode)).toEqual([h1.hoscode]);   // เดิมได้ทั้ง 2 แห่ง
    const other = await get(`/report/recording-missing/by-hospital/${h2.hoscode}`, { year_bh: Y }, hosToken);
    expect(other.body.data || []).toEqual([]);
    const hos = await get('/report/by-hospital', { year_bh: Y }, hosToken);
    expect(hos.body.data.map(r => r.hospcode)).toEqual([h1.hoscode]);
});

test('ตัวกรองอำเภอใช้กับรายชื่อหน่วยบริการ', async () => {
    const r = await get('/report/by-dept-summary/hospitals', { year_bh: Y, indicator_id: ind, distid: h2.distid });
    expect(r.body.data.map(x => x.hospcode)).toEqual([h2.hoscode]);
});
