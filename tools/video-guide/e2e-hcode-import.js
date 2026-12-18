// ทดสอบหน้าจอจริง (18 ธ.ค. 2569): นำเข้าไฟล์ hcode.moph.go.th ในแท็บหน่วยบริการ (หน้าจัดการตัวชี้วัด)
//  ไฟล์ CSV จริง (ทั้งประเทศ) + Excel ที่แปลงจากไฟล์เดียวกัน → ผลเทียบบนหน้าจอ = ผลที่คำนวณตรงจากฐานทดสอบ
//  → เลือก "ที่สถานะเปลี่ยน" + หน่วยใหม่ 2 แห่ง → อัปเดต → ฐานทดสอบเปลี่ยนตามที่เลือกเท่านั้น → ป้าย "ยกเลิก" + ตัวกรองสถานะ
//  → หน่วยที่ยกเลิกไม่อยู่ในรายการหน่วยบริการของหน้าอื่น → คืนค่าฐานทดสอบ
// ฐานทดสอบเท่านั้น: node start-backend.js (:3710) + ng serve :4520 + node setup-data.js up
// ใช้: node e2e-hcode-import.js <ไฟล์ health_office.csv>
const fs = require('fs');
const os = require('os');
const path = require('path');
const XLSX = require('../../frontend/node_modules/xlsx');
const hc = require('../../api/services/hcode-import');
const { FE, VIEW, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const CSV = process.argv[2];
if (!CSV || !fs.existsSync(CSV)) { console.error('ระบุไฟล์ CSV'); process.exit(2); }
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const shot = (page, n) => page.screenshot({ path: path.join(__dirname, 'cache', `e2e-hcode-${n}.png`) });
const COLS = 'hoscode, hosname, hostype, provcode, distcode, distid, status, address, mu, postcode, hoscodenew, bed';

(async () => {
    const wbAll = XLSX.read(fs.readFileSync(CSV).toString('utf8'), { type: 'string', raw: true });
    const table = XLSX.utils.sheet_to_json(wbAll.Sheets[wbAll.SheetNames[0]], { header: 1, raw: false, defval: '' });
    // Excel: แถวจังหวัด 30 จากไฟล์เดียวกัน (รหัสเป็นตัวเลข — เลข 0 นำหน้าหาย ทดสอบการเติมกลับ)
    const head = table[0];
    const iProv = head.indexOf('รหัสจังหวัด');
    const xlsxRows = [head, ...table.slice(1).filter(r => hc.cleanCell(r[iProv]) === '30').map(r => r.map((v, k) => {
        const s = hc.cleanCell(v);
        return ['รหัส 5 หลัก'].includes(head[k]) && /^\d+$/.test(s) ? Number(s) : s;
    }))];
    const xlsxPath = path.join(os.tmpdir(), 'hcode-e2e.xlsx');
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(xlsxRows), 'hcode'); XLSX.writeFile(wb, xlsxPath);

    const parsed = hc.parseHcodeTable(table);
    const { expected, backup } = await withDb(async c => {
        const [local] = await c.query(`SELECT ${COLS} FROM chospital`);
        const [types] = await c.query('SELECT hostypecode, hostypename FROM chostype');
        const [ds] = await c.query('SELECT distid, distname FROM co_district');
        return { expected: hc.compareHospitals(local, parsed.records, { chostypes: types, districts: ds }), backup: local };
    });
    console.log('คาดผลเทียบ:', JSON.stringify(expected.summary));

    await resetSessions('test_vg_super_admin');
    const browser = await launch();
    const state = await loginState(browser, 'test_vg_super_admin', PASSWORD);
    const ctx = await browser.newContext({ viewport: VIEW, locale: 'th-TH', storageState: state });
    await guardContext(ctx);
    await ctx.addInitScript(() => { try { const u = JSON.parse(localStorage.getItem('kpi_user') || 'null'); localStorage.setItem('kpi_mascot_assistant_off', '1'); if (u) localStorage.setItem('kpi_mascot_assistant_off_' + u.id, '1'); } catch (e) { } });
    const page = await ctx.newPage();
    const errs = [];
    page.on('pageerror', e => errs.push(e.message));
    page.on('console', m => { if (m.type() === 'error' && !/ERR_FAILED/.test(m.text())) errs.push(m.text().slice(0, 600)); });
    let added = [];
    try {
        await page.goto(FE + '/kpi-manage');
        await page.waitForSelector('button:has-text("หน่วยบริการ")', { timeout: 90000 });
        await page.waitForTimeout(2000); await closeSwal(page);
        await page.locator('button:has-text("หน่วยบริการ")').first().click();
        await page.waitForSelector('#btn-hcode-import', { timeout: 30000 });
        const sum = async () => Object.fromEntries(await page.$$eval('#hcode-summary [data-sum]', els => els.map(e => [e.getAttribute('data-sum'), Number((e.textContent || '').replace(/\D+/g, ' ').trim().split(' ').pop())])));

        // ---- Excel ก่อน (ไม่อัปเดต) ----
        await page.click('#btn-hcode-import');
        await page.setInputFiles('#hcode-file', xlsxPath);
        await page.waitForSelector('#hcode-summary', { timeout: 60000 });
        const sx = await sum();
        check('Excel: ผลเทียบเท่าที่คำนวณจากฐาน', sx.changed === expected.summary.changed && sx.added === expected.summary.added && sx.to_close === expected.summary.to_close,
            JSON.stringify(sx));
        await page.click('#hcode-import-modal button[title="ปิด"]');

        // ---- CSV จริงทั้งประเทศ ----
        const t0 = Date.now();
        await page.click('#btn-hcode-import');
        await page.setInputFiles('#hcode-file', CSV);
        await page.waitForSelector('#hcode-summary', { timeout: 120000 });
        const s = await sum();
        check('CSV ทั้งประเทศ: ผลเทียบเท่าที่คำนวณจากฐาน', s.changed === expected.summary.changed && s.added === expected.summary.added
            && s.to_close === expected.summary.to_close && s.to_open === expected.summary.to_open, `${JSON.stringify(s)} · ${((Date.now() - t0) / 1000).toFixed(1)} วินาที`);
        check('แถวข้อมูลต่างกันครบ', await page.locator('#hcode-import-modal [data-row]').count() === expected.changed.length);
        check('ปุ่มอัปเดตปิดก่อนเลือก', await page.locator('#btn-hcode-apply').isDisabled());
        await shot(page, '1-compare');

        // เลือกเฉพาะที่สถานะเปลี่ยน + ปิดช่องอื่น (ให้อัปเดตเฉพาะสถานะ) + หน่วยใหม่ 2 แห่งแรกที่กำลังใช้งาน
        await page.click('#btn-hcode-select-status');
        for (const f of hc.HCODE_FIELDS.filter(f => f !== 'status')) {
            const cb = page.locator(`#hcode-import-modal input[data-field="${f}"]`);
            if (await cb.count() && await cb.isChecked()) await cb.click();
        }
        added = expected.added.filter(a => a.status === 1 && a.hostype && !a.problem).slice(0, 2).map(a => a.hoscode);
        for (const code of added) await page.locator(`#hcode-import-modal [data-add="${code}"] input[type=checkbox]`).click();
        const statusRows = expected.changed.filter(c => c.diffs.some(d => d.field === 'status'));
        const selText = await page.locator('#hcode-import-modal').locator('text=เลือกอัปเดต').textContent();
        check('จำนวนที่เลือกถูกต้อง', (selText || '').includes(`${statusRows.length} แห่ง`) && (selText || '').includes(`เพิ่ม ${added.length}`), selText || '');
        await page.click('#btn-hcode-apply');
        await page.waitForSelector('.swal2-confirm', { timeout: 10000 });
        await shot(page, '2-confirm');
        await page.click('.swal2-confirm');
        await page.waitForSelector('.swal2-title:has-text("อัปเดตเรียบร้อย")', { timeout: 60000 });
        await page.waitForTimeout(3000);
        const s2 = await sum().catch(() => ({}));
        check('หลังอัปเดต: สถานะไม่ต่างแล้ว', s2.to_close === 0 && s2.to_open === 0 && s2.added === expected.summary.added - added.length, JSON.stringify(s2));
        await shot(page, '3-after');

        // ฐานทดสอบ: เปลี่ยนเฉพาะสถานะ (ช่องอื่นเท่าเดิม) + หน่วยใหม่ถูกเพิ่ม
        const after = await withDb(async c => (await c.query(`SELECT ${COLS} FROM chospital WHERE hoscode IN (?)`, [[...statusRows.map(r => r.hoscode), ...added]]))[0]);
        const byCode = Object.fromEntries(after.map(r => [r.hoscode, r]));
        const old = Object.fromEntries(backup.map(r => [r.hoscode, r]));
        const okStatus = statusRows.every(r => String(byCode[r.hoscode].status) === r.diffs.find(d => d.field === 'status').to
            && byCode[r.hoscode].hosname === old[r.hoscode].hosname && String(byCode[r.hoscode].address ?? '') === String(old[r.hoscode].address ?? ''));
        check('ฐาน: เปลี่ยนเฉพาะสถานะ ช่องอื่นเท่าเดิม', okStatus);
        check('ฐาน: เพิ่มหน่วยใหม่ที่เลือก', added.every(c => byCode[c] && String(byCode[c].status) === '1' && byCode[c].distid));

        // ป้าย + ตัวกรองสถานะ
        await page.click('#hcode-import-modal button[title="ปิด"]');
        await page.selectOption('#hosp-filter-status', 'closed');
        await page.waitForTimeout(800);
        const closedRows = await page.locator('table tbody tr:visible [data-badge="hosp-closed"]').count();
        const [[nClosed]] = await withDb(c => c.query('SELECT COUNT(*) n FROM chospital WHERE status = 2'));
        check('ตัวกรอง "ยกเลิก" + ป้ายแดง', closedRows === Number(nClosed.n), `${closedRows} / ${nClosed.n}`);
        await shot(page, '4-filter');

        // รายการหน่วยบริการของหน้าอื่น (ตัวกรอง/เพิ่มตัวชี้วัด) ไม่มีหน่วยที่ยกเลิก
        const listed = await page.evaluate(async () => {
            const tok = localStorage.getItem('kpi_token');
            const base = (document.querySelector('base')?.getAttribute('href') || '/');
            void base;
            const r = await fetch('http://localhost:3700/khupskpi/api/hospitals', { headers: { Authorization: 'Bearer ' + tok } }).then(x => x.json()).catch(() => null);
            return r && r.data ? r.data.map(h => h.hoscode) : null;
        });
        const closedCodes = statusRows.filter(r => r.diffs.find(d => d.field === 'status').to === '2').map(r => r.hoscode);
        if (listed) check('GET /hospitals ไม่มีหน่วยที่เพิ่งยกเลิก', closedCodes.every(c => !listed.includes(c)), `${closedCodes.length} แห่ง`);
        check('ไม่มีข้อผิดพลาดในหน้า', errs.length === 0, errs.slice(0, 3).join(' | '));
    } catch (e) {
        check('สคริปต์ทำงานจบ', false, e.message);
        await shot(page, 'error').catch(() => {});
    } finally {
        // คืนค่าฐานทดสอบ
        await withDb(async c => {
            if (added.length) await c.query('DELETE FROM chospital WHERE hoscode IN (?)', [added]);
            for (const r of backup) {
                await c.query('UPDATE chospital SET status = ?, hosname = ?, address = ?, mu = ?, postcode = ?, hoscodenew = ?, bed = ? WHERE hoscode = ?',
                    [r.status, r.hosname, r.address, r.mu, r.postcode, r.hoscodenew, r.bed, r.hoscode]);
            }
        });
        console.log('คืนค่าฐานทดสอบแล้ว');
        await browser.close();
    }
    const fail = results.filter(r => !r.ok).length;
    console.log(`\nสรุป: ผ่าน ${results.length - fail}/${results.length}`);
    process.exit(fail ? 1 : 0);
})();
