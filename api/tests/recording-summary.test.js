/**
 * รายงานสรุปการบันทึกผลงาน + เวลา/ผู้ทำรายการรายช่องผลงาน (22 ธ.ค. 2569 — ผู้ใช้สั่ง)
 * - การบันทึก (ลบ-เขียนใหม่ทั้งคู่) คง recorded_at เดิมของเดือนที่ผลงานไม่เปลี่ยน
 * - อนุมัติ/ส่งกลับ/ปลดล็อค ตั้ง approved_at/rejected_at/unlocked_at โดยไม่แตะเวลาบันทึก
 * - GET /report/recording-summary: ทั้งปีงบ / เดือนผลงาน / เดือนปฏิทินที่บันทึก / ช่วงวันที่บันทึก, ข้อย่อยนับรวม, ขอบเขตผู้เรียก
 */
require('./setup');
const request = require('supertest');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
const rs = require('../services/recording-summary');
const { carryStamps } = require('../services/result-stamps');

const api = (p) => `/khupskpi/api${p}`;
const YEAR = '2531';
let app, db, dept, hosA, hosB, ind, sub, T = {}, U = {};

describe('ฟังก์ชันล้วน', () => {
    test('parsePeriod: ค่าผิด = error / ค่าถูก = ช่วงวันที่', () => {
        expect(rs.parsePeriod({ period: 'x' }).error).toBeTruthy();
        expect(rs.parsePeriod({ period: 'perf_month', month_bh: '13' }).error).toBeTruthy();
        expect(rs.parsePeriod({ period: 'rec_month', rec_month: '2026-13' }).error).toBeTruthy();
        expect(rs.parsePeriod({ period: 'rec_date', date_from: '2026-02-30', date_to: '2026-03-01' }).error).toBeTruthy();
        expect(rs.parsePeriod({ period: 'rec_date', date_from: '2026-03-02', date_to: '2026-03-01' }).error).toBeTruthy();
        expect(rs.parsePeriod({})).toMatchObject({ period: 'year' });
        expect(rs.parsePeriod({ period: 'rec_month', rec_month: '2026-02' })).toMatchObject({ from: 20260201, to: 20260228 });
        expect(rs.parsePeriod({ period: 'rec_date', date_from: '2026-12-01', date_to: '2026-12-01' })).toMatchObject({ from: 20261201, to: 20261201 });
    });

    test('carryStamps: ค่าเท่าเดิม = คงเวลาเดิม / ค่าเปลี่ยน = เวลาใหม่ / ว่าง = ไม่มีเวลาบันทึก / เหตุการณ์ส่งต่อเสมอ', () => {
        const old = { actual_value: '10', recorded_at: '2026-01-05 10:00:00', recorded_by: 7, approved_at: '2026-01-06 09:00:00', approved_by: 3 };
        expect(carryStamps(old, ' 10 ', 9, 'NOW')).toEqual(['2026-01-05 10:00:00', 7, '2026-01-06 09:00:00', 3, null, null, null, null]);
        expect(carryStamps(old, '11', 9, 'NOW').slice(0, 4)).toEqual(['NOW', 9, '2026-01-06 09:00:00', 3]);
        expect(carryStamps(old, '', 9, 'NOW').slice(0, 2)).toEqual([null, null]);
        expect(carryStamps(null, '5', 9, 'NOW').slice(0, 2)).toEqual(['NOW', 9]);
    });

    test('pairSummary แต่ละช่วง + เหตุการณ์นับเฉพาะช่องที่มีผลงาน', () => {
        const p = { cells: [
            { m: 10, f: true, st: 'Approved', lk: true, rec: '20251105090000', recBy: '1', apr: '20251201100000', rej: '', unl: '' },
            { m: 11, f: true, st: 'Pending', lk: false, rec: '20251203080000', recBy: '2', apr: '', rej: '', unl: '' },
            { m: 12, f: false, st: 'Approved', lk: true, rec: '', recBy: '', apr: '20251201100000', rej: '', unl: '' },
        ] };
        expect(rs.pairSummary(p, rs.parsePeriod({}))).toMatchObject({ cells: 2, approved: 1, pending: 1, ev_approved: 0 });
        expect(rs.pairSummary(p, rs.parsePeriod({ period: 'perf_month', month_bh: 11 }))).toMatchObject({ cells: 1, pending: 1 });
        const dec = rs.pairSummary(p, rs.parsePeriod({ period: 'rec_month', rec_month: '2025-12' }));
        expect(dec).toMatchObject({ cells: 1, ev_approved: 1 });   // เดือน ธ.ค. (ช่องว่าง) ไม่นับเหตุการณ์
        expect([...dec.recorders.keys()]).toEqual(['2']);
        expect(rs.pairSummary(p, rs.parsePeriod({ period: 'rec_date', date_from: '2025-11-05', date_to: '2025-11-05' })).cells).toBe(1);
    });

    test('mergeSubCells: ผลงานข้อย่อยนับเป็นช่องของตัวชี้วัดหลัก ใช้เวลาล่าสุด', () => {
        const cells = new Map([[10, { m: 10, f: false, st: 'Pending', lk: false, rec: '', recBy: '', apr: '', rej: '', unl: '', main: true }]]);
        const pm = new Map([['5|00001', { _cells: cells }]]);
        rs.mergeSubCells(pm, [
            { indicator_id: 5, hospcode: '00001', month_bh: 10, f: 1, st: 'Pending', lk: 0, rec: '20251110080000', rec_by: '4', apr: '', rej: '', unl: '' },
            { indicator_id: 5, hospcode: '00001', month_bh: 11, f: 1, st: 'Pending', lk: 0, rec: '20251211080000', rec_by: '6', apr: '', rej: '', unl: '' },
            { indicator_id: 9, hospcode: '00001', month_bh: 10, f: 1, st: '', lk: 0, rec: '20251110080000', rec_by: '4', apr: '', rej: '', unl: '' },
        ], (i, h) => i + '|' + h);
        expect(cells.get(10)).toMatchObject({ f: true, rec: '20251110080000', recBy: '4' });
        expect(cells.get(11)).toMatchObject({ f: true, recBy: '6', main: false });
        expect(pm.size).toBe(1);
    });

    test('computeRecordingSummary: perf_month ข้ามเดือนกลางไตรมาสของตัวชี้วัดรายไตรมาส', () => {
        const mk = (ind, hc, quarter, f) => ({ indicator_id: ind, hospcode: hc, ind_name: 'I' + ind, dept_id: 1, dept_name: 'D', quarter,
            cells: f ? [{ m: 11, f: true, st: 'Pending', rec: '20251201000000', recBy: '1', apr: '', rej: '', unl: '' }] : [] });
        const out = rs.computeRecordingSummary([mk(1, 'a', false, true), mk(1, 'b', false, false), mk(2, 'a', true, false)],
            rs.parsePeriod({ period: 'perf_month', month_bh: 11 }), new Map([['1', { firstname: 'สมชาย', lastname: 'ใจดี' }]]));
        expect(out.overall).toMatchObject({ pairs: 2, recorded_pairs: 1, not_recorded_pairs: 1, recorded_cells: 1, recorder_count: 1 });
        expect(out.overall.recorders[0]).toMatchObject({ name: 'สมชาย ใจดี', cells: 1 });
        expect(out.by_indicator.map(r => r.indicator_id)).toEqual([1]);
    });
});

describe('การบันทึก + รายงาน (ฐานทดสอบ)', () => {
    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        db = require('../db');
        await migrationsReady;
        await cleanupTestUsers(db, 'test\\_recsum\\_');
        await db.query("DELETE FROM kpi_indicators WHERE kpi_indicators_name LIKE 'test\\_recsum\\_%'");
        const [[d]] = await db.query('SELECT id FROM departments ORDER BY id LIMIT 1');
        dept = d.id;
        const [hs] = await db.query("SELECT hoscode FROM chospital WHERE COALESCE(status, 1) <> 2 ORDER BY hoscode LIMIT 2");
        hosA = hs[0].hoscode; hosB = hs[1].hoscode;
        ind = (await db.query("INSERT INTO kpi_indicators (kpi_indicators_name, dept_id, is_active) VALUES ('test_recsum_ind', ?, 1)", [dept]))[0].insertId;
        sub = (await db.query("INSERT INTO kpi_sub_indicators (indicator_id, sub_indicator_name, is_active) VALUES (?, 'test_recsum_sub', 1)", [ind]))[0].insertId;
        const mk = async (key, role, hospcode) => {
            const u = await ensureTestUser(db, { username: 'test_recsum_' + key, role, dept_id: dept, hospcode, session_id: 's-recsum-' + key });
            U[key] = u.id;
            T[key] = makeToken({ userId: u.id, username: u.username, role, deptId: dept, hospcode, sessionId: 's-recsum-' + key });
        };
        await mk('userA', 'user_hos', hosA);
        await mk('userB', 'user_hos', hosB);
        await mk('ssj', 'admin_ssj', hosA);
        await mk('sa', 'super_admin', null);
    }, 60000);

    afterAll(async () => {
        if (ind) {
            await db.query('DELETE FROM kpi_sub_results WHERE sub_indicator_id = ?', [sub]).catch(() => {});
            await db.query('DELETE FROM kpi_sub_indicators WHERE id = ?', [sub]).catch(() => {});
            await db.query('DELETE FROM kpi_summary WHERE indicator_id = ?', [ind]).catch(() => {});
            await db.query('DELETE FROM notifications WHERE indicator_id = ?', [ind]).catch(() => {});
            await db.query('DELETE FROM kpi_rejection_comments WHERE indicator_id = ?', [ind]).catch(() => {});
            await db.query('DELETE FROM kpi_results WHERE indicator_id = ?', [ind]);
            await db.query('DELETE FROM kpi_indicators WHERE id = ?', [ind]);
        }
        await cleanupTestUsers(db, 'test\\_recsum\\_');
    });

    const post = (t, p, body) => request(app).post(api(p)).set('Authorization', `Bearer ${t}`).send(body);
    const get = (t, p, q) => request(app).get(api(p)).query(q).set('Authorization', `Bearer ${t}`);
    const save = (t, hos, vals) => post(t, '/update-kpi', { updates: [{ indicator_id: ind, year_bh: YEAR, hospcode: hos, target_value: '100', ...vals }], targetHospcode: hos });
    async function stamps(hos) {
        const [rows] = await db.query(
            `SELECT month_bh, actual_value, recorded_by, approved_by, rejected_by, unlocked_by,
                    DATE_FORMAT(recorded_at, '%Y-%m-%d %H:%i:%s') AS rec, DATE_FORMAT(approved_at, '%Y-%m-%d %H:%i:%s') AS apr,
                    DATE_FORMAT(rejected_at, '%Y-%m-%d %H:%i:%s') AS rej, DATE_FORMAT(unlocked_at, '%Y-%m-%d %H:%i:%s') AS unl
             FROM kpi_results WHERE indicator_id = ? AND year_bh = ? AND hospcode = ?`, [ind, YEAR, hos]);
        return Object.fromEntries(rows.map(r => [Number(r.month_bh), r]));
    }

    test('บันทึกครั้งแรก: เดือนที่มีผลงานได้เวลา + ผู้บันทึก / เดือนว่างไม่มี', async () => {
        expect((await save(T.userA, hosA, { oct: '10', nov: '20' })).status).toBe(200);
        const s = await stamps(hosA);
        expect(s[10]).toMatchObject({ recorded_by: U.userA });
        expect(s[10].rec).toBeTruthy();
        expect(s[12].rec).toBeNull();
    });

    test('🛡️ บันทึกซ้ำ: เดือนที่ผลงานเท่าเดิมคงเวลาบันทึกเดิม เฉพาะเดือนที่เปลี่ยนได้เวลาใหม่', async () => {
        await db.query("UPDATE kpi_results SET recorded_at = '2025-11-05 09:00:00' WHERE indicator_id = ? AND hospcode = ? AND month_bh IN (10, 11)", [ind, hosA]);
        expect((await save(T.userA, hosA, { oct: '10', nov: '25', dece: '30' })).status).toBe(200);
        const s = await stamps(hosA);
        expect(s[10].rec).toBe('2025-11-05 09:00:00');
        expect(s[11].rec).not.toBe('2025-11-05 09:00:00');
        expect(s[12].rec).toBeTruthy();
    });

    test('อนุมัติ/ส่งกลับ/ปลดล็อค ตั้งเวลาเหตุการณ์ โดยเวลาบันทึกไม่เปลี่ยน', async () => {
        await db.query("UPDATE kpi_results SET recorded_at = '2025-12-03 08:00:00' WHERE indicator_id = ? AND hospcode = ? AND month_bh IN (11, 12)", [ind, hosA]);
        expect((await post(T.ssj, '/approve-kpi', [{ indicator_id: ind, year_bh: YEAR, hospcode: hosA, through_month: 'nov' }])).status).toBe(200);
        let s = await stamps(hosA);
        expect(s[10]).toMatchObject({ approved_by: U.ssj, rec: '2025-11-05 09:00:00' });
        expect(s[10].apr).toBeTruthy();
        expect(s[12].apr).toBeNull();

        expect((await post(T.ssj, '/reject-kpi', [{ indicator_id: ind, year_bh: YEAR, hospcode: hosA, comment: 'ทดสอบ' }])).status).toBe(200);
        s = await stamps(hosA);
        expect(s[12]).toMatchObject({ rejected_by: U.ssj, rec: '2025-12-03 08:00:00' });
        expect(s[10].rej).toBeNull();

        expect((await post(T.sa, '/unlock-kpi', { indicator_id: ind, year_bh: YEAR, hospcode: hosA, from_month: 'nov' })).status).toBe(200);
        s = await stamps(hosA);
        expect(s[11]).toMatchObject({ unlocked_by: U.sa, rec: '2025-12-03 08:00:00' });
        expect(s[11].apr).toBeTruthy();            // ประวัติอนุมัติยังอยู่
        expect(s[12].unl).toBeNull();               // เดือนที่ไม่ได้ล็อค ไม่ถือว่า "ปลดล็อค"
        expect(s[10].unl).toBeNull();               // ก่อนเดือนที่เลือก

        // บันทึกเดือนที่ปลดล็อคแล้วด้วยค่าเดิม → ประวัติเหตุการณ์และเวลาบันทึกยังอยู่
        expect((await save(T.userA, hosA, { oct: '10', nov: '25', dece: '30' })).status).toBe(200);
        s = await stamps(hosA);
        expect(s[11]).toMatchObject({ rec: '2025-12-03 08:00:00', unlocked_by: U.sa, approved_by: U.ssj });
        expect(s[12]).toMatchObject({ rejected_by: U.ssj });
    });

    test('ข้อย่อย: เวลาบันทึกเปลี่ยนเฉพาะเมื่อผลงานเปลี่ยน', async () => {
        const up = (v) => post(T.userB, '/sub-results/upsert', { sub_indicator_id: sub, year_bh: YEAR, hospcode: hosB, month_bh: 1, actual_value: v, target_value: '10' });
        const rec = async () => (await db.query("SELECT DATE_FORMAT(recorded_at, '%Y-%m-%d %H:%i:%s') AS r, recorded_by FROM kpi_sub_results WHERE sub_indicator_id = ? AND hospcode = ? AND month_bh = 1", [sub, hosB]))[0][0];
        expect((await up('5')).status).toBe(200);
        expect((await rec()).recorded_by).toBe(U.userB);
        await db.query("UPDATE kpi_sub_results SET recorded_at = '2026-01-10 10:00:00' WHERE sub_indicator_id = ? AND hospcode = ?", [sub, hosB]);
        expect((await up('5')).status).toBe(200);
        expect((await rec()).r).toBe('2026-01-10 10:00:00');
        expect((await up('6')).status).toBe(200);
        expect((await rec()).r).not.toBe('2026-01-10 10:00:00');
        await db.query("UPDATE kpi_sub_results SET recorded_at = '2026-02-14 10:00:00' WHERE sub_indicator_id = ? AND hospcode = ?", [sub, hosB]);
    });

    describe('GET /report/recording-summary', () => {
        beforeAll(async () => {
            // หน่วยบริการ B ต้องกรอก (มีแถวหลักของปีงบ) — ผลงานมาจากข้อย่อยเดือน ม.ค. (บันทึก 14 ก.พ. 2569)
            await save(T.userB, hosB, { target_value: '100' });
        });
        const q = (extra) => ({ year_bh: YEAR, indicator_id: ind, ...extra });
        const indRow = (body) => body.by_indicator.find(r => r.indicator_id === ind);

        test('ทั้งปีงบ: นับคู่/รายการ/ผู้บันทึก + ข้อย่อยนับรวม', async () => {
            const r = await get(T.sa, '/report/recording-summary', q());
            expect(r.status).toBe(200);
            const row = indRow(r.body);
            expect(row).toMatchObject({ pairs: 2, recorded_pairs: 2, hospital_count: 2, recorded_hospitals: 2, recorded_cells: 4 });
            expect(row.recorders.map(x => x.user_id).sort()).toEqual([U.userA, U.userB].sort());
            expect(r.body.by_dept.some(d => d.gkey === String(dept) && d.pairs === 2)).toBe(true);
        });

        test('เดือนของผลงาน: ม.ค. มีเฉพาะหน่วยบริการ B (ข้อย่อย)', async () => {
            const row = indRow((await get(T.sa, '/report/recording-summary', q({ period: 'perf_month', month_bh: 1 }))).body);
            expect(row).toMatchObject({ pairs: 2, recorded_pairs: 1, not_recorded_pairs: 1, recorded_cells: 1 });
        });

        test('เดือนปฏิทินที่บันทึก: ธ.ค. 2025 = 2 รายการของ A (พ.ย.+ธ.ค. ผลงาน) + เหตุการณ์ในช่วงนั้นไม่มี', async () => {
            const r = await get(T.sa, '/report/recording-summary', q({ period: 'rec_month', rec_month: '2025-12' }));
            expect(r.body.date_mode).toBe(true);
            expect(indRow(r.body)).toMatchObject({ recorded_pairs: 1, recorded_cells: 2, recorded_hospitals: 1, not_recorded_hospitals: 1, approved_events: 0 });
        });

        test('ช่วงวันที่บันทึก: วันเดียว + เหตุการณ์ที่เกิดวันนี้', async () => {
            const one = indRow((await get(T.sa, '/report/recording-summary', q({ period: 'rec_date', date_from: '2026-02-14', date_to: '2026-02-14' }))).body);
            expect(one).toMatchObject({ recorded_pairs: 1, recorded_cells: 1 });
            expect(one.recorders[0].user_id).toBe(U.userB);
            const [[{ today }]] = await db.query("SELECT DATE_FORMAT(NOW(), '%Y-%m-%d') AS today");
            const t = indRow((await get(T.sa, '/report/recording-summary', q({ period: 'rec_date', date_from: today, date_to: today }))).body);
            expect(t).toMatchObject({ approved_events: 2, rejected_events: 1, unlocked_events: 1 });
        });

        test('รายหน่วยบริการของตัวชี้วัด: ยังไม่บันทึกขึ้นก่อน + เดือน/ผู้บันทึก', async () => {
            const r = await get(T.sa, '/report/recording-summary/hospitals', q({ period: 'perf_month', month_bh: 1 }));
            expect(r.status).toBe(200);
            expect(r.body.rows.map(x => [x.hospcode, x.recorded])).toEqual([[hosA, false], [hosB, true]]);
            expect(r.body.rows[1]).toMatchObject({ months: ['ม.ค.'], recorded_cells: 1 });
        });

        test('🛡️ ขอบเขต: user_hos เห็นเฉพาะหน่วยบริการตัวเอง', async () => {
            const row = indRow((await get(T.userB, '/report/recording-summary', q())).body);
            expect(row).toMatchObject({ pairs: 1, hospital_count: 1 });
            const h = await get(T.userB, '/report/recording-summary/hospitals', q());
            expect(h.body.rows.map(x => x.hospcode)).toEqual([hosB]);
        });

        test('🛡️ ตัวกรองช่วงผิด = 400 / ไม่ระบุตัวชี้วัดในรายหน่วยบริการ = 400', async () => {
            expect((await get(T.sa, '/report/recording-summary', q({ period: 'rec_date', date_from: '2026-01-02', date_to: '2026-01-01' }))).status).toBe(400);
            expect((await get(T.sa, '/report/recording-summary', q({ period: 'perf_month' }))).status).toBe(400);
            expect((await get(T.sa, '/report/recording-summary/hospitals', { year_bh: YEAR })).status).toBe(400);
        });
    });
});
