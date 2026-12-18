/**
 * นำเข้าข้อมูลหน่วยบริการจากไฟล์ hcode.moph.go.th + หน่วยบริการยกเลิก (18 ธ.ค. 2569 — ผู้ใช้สั่ง)
 *   - ฟังก์ชันล้วน: อ่านตาราง (="..." / เลข 0 หาย), ทำความสะอาดที่อยู่, เทียบ (ค่าว่างไม่ทับ)
 *   - POST /hospitals/hcode-compare|apply = super_admin เท่านั้น, apply เขียนเฉพาะช่องที่เลือกและต่างจริง
 *   - status 2 = ไม่อยู่ใน GET /hospitals (ยกเว้น include_closed) / /public/hospitals และบันทึกผลงานใหม่ไม่ได้ (403 HOSPITAL_CLOSED)
 */
require('./setup');
const request = require('supertest');
const hc = require('../services/hcode-import');
const { ensureTestUser, makeToken, cleanupTestUsers } = require('./helpers');
jest.setTimeout(60000);

const HEAD = ['ชื่อ', 'รหัส 9 หลักใหม่', 'รหัส 9 หลัก', 'รหัส 5 หลัก', 'ประเภทหน่วยบริการสุขภาพ', 'เตียงที่ใช้จริง', 'สถานะการใช้งาน', 'ที่อยู่',
    'รหัสจังหวัด', 'จังหวัด', 'รหัสอำเภอ', 'อำเภอ/เขต', 'รหัสตำบล', 'หมู่', 'รหัสไปรษณีย์', 'วันที่ปิดบริการ'];
const row = (o) => HEAD.map(h => o[h] ?? '');

describe('services/hcode-import (ฟังก์ชันล้วน)', () => {
    test('อ่านตาราง: ตัด =\"…\", เติมเลข 0, ข้ามแถวไม่มีรหัส, รหัสซ้ำใช้แถวท้าย', () => {
        const t = [HEAD,
            row({ 'ชื่อ': 'ก', 'รหัส 5 หลัก': '="02552"', 'สถานะการใช้งาน': 'ยกเลิก', 'รหัสจังหวัด': '30' }),
            row({ 'ชื่อ': 'ข', 'รหัส 5 หลัก': '2690', 'สถานะการใช้งาน': 'กำลังใช้งาน', 'รหัสจังหวัด': 30, 'รหัสอำเภอ': '3001' }),
            row({ 'ชื่อ': 'ไม่มีรหัส', 'รหัส 5 หลัก': '', 'สถานะการใช้งาน': 'กำลังใช้งาน' }),
            row({ 'ชื่อ': 'ก ใหม่', 'รหัส 5 หลัก': '="02552"', 'สถานะการใช้งาน': 'กำลังใช้งาน' }),
        ];
        const p = hc.parseHcodeTable(t);
        expect(p.missing).toEqual([]);
        expect(p.skipped).toBe(1);
        const byCode = Object.fromEntries(p.records.map(r => [r.code5, r]));
        expect(byCode['02552'].name).toBe('ก ใหม่');
        expect(byCode['02552'].status).toBe(1);
        expect(byCode['02690'].provcode).toBe('30');
    });
    test('ไม่ใช่ไฟล์ hcode = แจ้งคอลัมน์ที่ขาด', () => {
        expect(hc.parseHcodeTable([['a', 'b'], ['1', '2']]).missing).toEqual(['name', 'code5', 'statusText']);
    });
    test('ที่อยู่: ตัดป้ายที่มีแต่ขีด', () => {
        expect(hc.cleanAddress('21/10 ชั้น - ห้อง - หมู่บ้าน - ซอย - ถนน -')).toBe('21/10');
        expect(hc.cleanAddress('204/660 ชั้น - ห้อง - ถนน เมืองใหม่บางพลี 2')).toBe('204/660 ถนน เมืองใหม่บางพลี 2');
        expect(hc.cleanAddress('138 ถ.พิมาย - ตลาดแค')).toBe('138 ถ.พิมาย - ตลาดแค');
    });
    test('ประเภท: ชื่อตรง + ชื่อที่เขียนต่าง, ไม่รู้จัก = null', () => {
        const types = [{ hostypecode: '08', hostypename: 'ศูนย์สุขภาพชุมชน ของ รพ.' }, { hostypecode: '13', hostypename: 'ศูนย์บริการสาธารณสุข' }, { hostypecode: '16', hostypename: 'คลินิกเอกชน' }];
        expect(hc.mapHostype('คลินิกเอกชน', types)).toBe('16');
        expect(hc.mapHostype('ศูนย์สุขภาพชุมชน ของ รพ. / เมือง (ศสม.)', types)).toBe('08');
        expect(hc.mapHostype('หน่วยบริการปฐมภูมิ (PCU/NPCU)', types)).toBeNull();
    });
    test('เทียบ: ค่าว่างไม่ทับ, หมู่เติม 0, ช่องว่างซ้ำไม่นับต่าง, รหัส 9 หลักเทียบคอลัมน์เดิม', () => {
        const local = [{ hoscode: '11111', hosname: 'รพ.สต.ก', provcode: '30', status: 1, address: 'ถ.สุขาภิบาล  14', mu: '03', postcode: '30000', hoscodenew: '001111100', bed: '' }];
        const recs = hc.parseHcodeTable([HEAD,
            row({ 'ชื่อ': 'รพ.สต.ก', 'รหัส 5 หลัก': '11111', 'สถานะการใช้งาน': 'ยกเลิก', 'ที่อยู่': 'ถ.สุขาภิบาล 14', 'หมู่': '3', 'รหัสไปรษณีย์': '',
                'รหัส 9 หลัก': '="001111100"', 'รหัส 9 หลักใหม่': '="AA0011111"', 'รหัสจังหวัด': '30' }),
            row({ 'ชื่อ': 'คลินิกใหม่', 'รหัส 5 หลัก': '22222', 'สถานะการใช้งาน': 'กำลังใช้งาน', 'รหัสจังหวัด': '30', 'รหัสอำเภอ': '3001', 'ประเภทหน่วยบริการสุขภาพ': 'คลินิกเอกชน' }),
            row({ 'ชื่อ': 'จังหวัดอื่น', 'รหัส 5 หลัก': '33333', 'สถานะการใช้งาน': 'กำลังใช้งาน', 'รหัสจังหวัด': '10' }),
        ]).records;
        const r = hc.compareHospitals(local, recs, { chostypes: [{ hostypecode: '16', hostypename: 'คลินิกเอกชน' }], districts: [{ distid: '3001' }] });
        expect(r.changed).toHaveLength(1);
        expect(r.changed[0].diffs).toEqual([{ field: 'status', from: '1', to: '2' }]);
        expect(r.added.map(a => [a.hoscode, a.hostype, a.distid])).toEqual([['22222', '16', '3001']]);
        expect(r.other_province).toBe(1);
        expect(r.summary.to_close).toBe(1);
    });
});

describe('เส้นทาง hcode + หน่วยบริการยกเลิก (ฐานทดสอบ)', () => {
    const api = (p) => '/khupskpi/api' + p;
    const as = (r, t) => r.set('Authorization', `Bearer ${t}`);
    const C = { open: '98761', close: '98762', add: '98763' };
    let app, db, sa, ssj, distid, indId, saUserId;

    const table = () => [HEAD,
        row({ 'ชื่อ': 'test_hc เปิด ชื่อใหม่', 'รหัส 5 หลัก': `="${C.open}"`, 'สถานะการใช้งาน': 'กำลังใช้งาน', 'รหัสจังหวัด': '30', 'เตียงที่ใช้จริง': '30' }),
        row({ 'ชื่อ': 'test_hc ปิด', 'รหัส 5 หลัก': `="${C.close}"`, 'สถานะการใช้งาน': 'ยกเลิก', 'รหัสจังหวัด': '30', 'วันที่ปิดบริการ': '01/01/2026' }),
        row({ 'ชื่อ': 'test_hc ใหม่', 'รหัส 5 หลัก': `="${C.add}"`, 'สถานะการใช้งาน': 'กำลังใช้งาน', 'รหัสจังหวัด': '30', 'รหัสอำเภอ': distid,
            'ประเภทหน่วยบริการสุขภาพ': 'คลินิกเอกชน', 'ที่อยู่': '9 ชั้น - ห้อง - ถนน -', 'หมู่': '4', 'รหัสไปรษณีย์': '30000' }),
    ];
    const cleanup = async () => {
        await db.query('DELETE FROM kpi_results WHERE hospcode IN (?)', [Object.values(C)]);
        await db.query('DELETE FROM chospital WHERE hoscode IN (?)', [Object.values(C)]);
    };

    beforeAll(async () => {
        let migrationsReady;
        ({ app, migrationsReady } = require('../server'));
        await migrationsReady;
        db = require('../db');
        const [[d]] = await db.query("SELECT distid FROM co_district WHERE distid LIKE '30%' ORDER BY distid LIMIT 1");
        distid = String(d.distid);
        await cleanup();
        await db.query('INSERT INTO chospital (hoscode, hosname, hostype, provcode, distcode, distid, status) VALUES (?, ?, ?, ?, ?, ?, 1), (?, ?, ?, ?, ?, ?, 1)',
            [C.open, 'test_hc เปิด', '16', '30', distid.slice(2), distid, C.close, 'test_hc ปิด', '16', '30', distid.slice(2), distid]);
        await cleanupTestUsers(db, 'test\\_hc\\_');
        const u = await ensureTestUser(db, { username: 'test_hc_sa', role: 'super_admin', hospcode: C.open });
        saUserId = u.id;
        sa = makeToken({ userId: u.id, username: 'test_hc_sa', role: 'super_admin', hospcode: C.open });
        const v = await ensureTestUser(db, { username: 'test_hc_ssj', role: 'admin_ssj' });
        ssj = makeToken({ userId: v.id, username: 'test_hc_ssj', role: 'admin_ssj' });
        const [[ind]] = await db.query('SELECT id FROM kpi_indicators ORDER BY id LIMIT 1');
        indId = ind.id;
    });
    afterAll(async () => {
        await db.query('DELETE FROM kpi_results WHERE hospcode IN (?)', [Object.values(C)]);
        await cleanupTestUsers(db, 'test\\_hc\\_');
        await cleanup();
    });

    test('ผู้ดูแลอื่นที่ไม่ใช่ super_admin ใช้ไม่ได้', async () => {
        const r = await as(request(app).post(api('/hospitals/hcode-compare')), ssj).send({ table: table() });
        expect(r.status).toBe(403);
        const a = await as(request(app).post(api('/hospitals/hcode-apply')), ssj).send({ table: table(), updates: [{ hoscode: C.close }] });
        expect(a.status).toBe(403);
    });

    test('ไฟล์ผิดรูปแบบ = 400', async () => {
        const r = await as(request(app).post(api('/hospitals/hcode-compare')), sa).send({ table: [['x'], ['1']] });
        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/รหัส 5 หลัก/);
    });

    test('เทียบ: สถานะ/ชื่อ/เตียงต่าง + หน่วยใหม่ — ยังไม่เขียนฐาน', async () => {
        const r = await as(request(app).post(api('/hospitals/hcode-compare')), sa).send({ table: table() });
        expect(r.status).toBe(200);
        const ch = Object.fromEntries(r.body.changed.map(c => [c.hoscode, c.diffs.map(d => d.field).sort()]));
        expect(ch[C.open]).toEqual(['bed', 'hosname']);
        expect(ch[C.close]).toEqual(['status']);
        const add = r.body.added.find(a => a.hoscode === C.add);
        expect(add).toMatchObject({ hostype: '16', distid, status: 1 });
        const [[h]] = await db.query('SELECT status FROM chospital WHERE hoscode = ?', [C.close]);
        expect(Number(h.status)).toBe(1);
    });

    test('อัปเดตเฉพาะช่องที่เลือก + เพิ่มหน่วยใหม่', async () => {
        const r = await as(request(app).post(api('/hospitals/hcode-apply')), sa).send({
            table: table(),
            updates: [{ hoscode: C.open, fields: ['bed'] }, { hoscode: C.close, fields: ['status'] }, { hoscode: '00000', fields: ['status'] }],
            adds: [{ hoscode: C.add, hostype: '16' }],
        });
        expect(r.status).toBe(200);
        expect(r.body).toMatchObject({ updated: 2, added: 1, closed: 1 });
        expect(r.body.skipped.map(s => s.hoscode)).toEqual(['00000']);
        const [rows] = await db.query('SELECT hoscode, hosname, status, bed, address, mu, postcode, distid, hostype FROM chospital WHERE hoscode IN (?) ORDER BY hoscode', [Object.values(C)]);
        const by = Object.fromEntries(rows.map(x => [x.hoscode, x]));
        expect(by[C.open].hosname).toBe('test_hc เปิด'); // ไม่ได้เลือกช่องชื่อ
        expect(String(by[C.open].bed).trim()).toBe('30');
        expect(Number(by[C.close].status)).toBe(2);
        expect(by[C.add]).toMatchObject({ hosname: 'test_hc ใหม่', address: '9', mu: '04', postcode: '30000', distid, hostype: '16' });
        const [[log]] = await db.query("SELECT COUNT(*) n FROM system_logs WHERE action_type = 'HOSPITAL_HCODE_IMPORT' AND user_id = ?", [saUserId]);
        expect(log.n).toBeGreaterThan(0);
    });

    test('หน่วยบริการยกเลิกไม่อยู่ในรายการตัวเลือก (ยกเว้น include_closed)', async () => {
        const list = await as(request(app).get(api('/hospitals')), sa);
        expect(list.body.data.some(h => h.hoscode === C.close)).toBe(false);
        expect(list.body.data.some(h => h.hoscode === C.open)).toBe(true);
        const all = await as(request(app).get(api('/hospitals?include_closed=1')), sa);
        expect(all.body.data.find(h => h.hoscode === C.close)).toMatchObject({ status: '2' });
        const pub = await request(app).get(api('/public/hospitals'));
        expect(pub.body.data.some(h => h.hoscode === C.close)).toBe(false);
    });

    test('บันทึกผลงานใหม่ของหน่วยบริการยกเลิกไม่ได้ — หน่วยที่ใช้งานบันทึกได้', async () => {
        const body = (hos) => ({ targetHospcode: hos, updates: [{ indicator_id: indId, year_bh: '2501', hospcode: hos, target_value: '10', oct: '1' }] });
        const r = await as(request(app).post(api('/update-kpi')), sa).send(body(C.close));
        expect(r.status).toBe(403);
        expect(r.body.code).toBe('HOSPITAL_CLOSED');
        const ok = await as(request(app).post(api('/update-kpi')), sa).send(body(C.open));
        expect(ok.status).toBe(200);
        const sub = await as(request(app).post(api('/sub-results/upsert')), sa).send({ sub_indicator_id: 1, year_bh: '2501', hospcode: C.close, month_bh: 10, actual_value: '1' });
        expect(sub.status).toBe(403);
        expect(sub.body.code).toBe('HOSPITAL_CLOSED');
    });
});
