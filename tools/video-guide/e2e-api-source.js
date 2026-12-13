// ทดสอบหน้าจอจริง (13 ธ.ค. 2569): ตั้งค่าดึงผลงานจาก API (JSON) ในหน้าจัดการตัวชี้วัด + ปุ่มดึงจาก API ในหน้าจัดการข้อมูล KPI
// ฐานทดสอบเท่านั้น: node start-backend.js (:3710) + ng serve :4520 — API จำลอง = เซิร์ฟเวอร์ http บน 127.0.0.1 (เครือข่ายภายใน)
const http = require('http');
const { FE, VIEW, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

(async () => {
    const ind = await withDb(async c => {
        const [rows] = await c.query("SELECT id, kpi_indicators_name, REPLACE(TRIM(table_process), '-', '_') tp FROM kpi_indicators_fy WHERE fiscal_year = '2570' AND in_year = 1 AND is_active = 1 AND table_process <> '' AND IFNULL(upload_excel, 0) = 0 ORDER BY id LIMIT 1");
        await c.query('DELETE FROM kpi_api_sources WHERE indicator_id = ?', [rows[0].id]);
        const [hs] = await c.query('SELECT hoscode FROM chospital ORDER BY hoscode LIMIT 2');
        rows[0].hs = hs.map(h => h.hoscode);
        return rows[0];
    });
    console.log('ตัวชี้วัดทดสอบ:', ind.id, ind.tp);
    const srv = http.createServer((req, res) => {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ data: [{ hospcode: ind.hs[0], byear: '2570', month: 10, result: 12 }, { hospcode: ind.hs[1], byear: '2570', month: 11, result: 3 }] }));
    }).listen(0, '127.0.0.1');
    await new Promise(r => srv.on('listening', r));
    const apiUrl = `http://127.0.0.1:${srv.address().port}/kpi?year={year}`;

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

    // ===== 1) หน้าจัดการตัวชี้วัด =====
    await page.goto(FE + '/kpi-manage');
    await page.locator('[data-act="api-source"]:visible').first().waitFor({ timeout: 60000 });
    await page.waitForTimeout(1500); await closeSwal(page);
    await page.locator('input[placeholder*="ชื่อ / รหัส"]:visible').first().fill(ind.kpi_indicators_name);
    await page.waitForTimeout(1500);
    const row = page.locator('tr:visible', { has: page.locator('td:first-child', { hasText: new RegExp('^\\s*' + ind.id + '\\s*$') }) });
    console.log('แถวที่พบ', await row.count());
    await row.locator('[data-act="api-source"]').first().click({ timeout: 10000 });
    await page.waitForSelector('#api-src-url', { timeout: 15000 }).catch(async (e) => { await page.screenshot({ path: require('path').join(__dirname, 'cache', 'e2e-api-source-fail.png') }); console.log('ERRS', errs.join(' || ').slice(0, 3000)); throw e; });
    check('เปิดหน้าต่างตั้งค่าได้', true);
    const t0 = Date.now();
    await page.fill('#api-src-url', apiUrl);
    check('พิมพ์ URL ได้ ไม่ค้าง', Date.now() - t0 < 5000, `${Date.now() - t0} ms`);
    await page.fill('#api-src-path', 'data');
    await page.fill('[data-field="hospcode"]', 'hospcode');
    await page.click('#btn-api-src-preview');
    await page.waitForSelector('#api-src-preview, .swal2-popup', { timeout: 20000 }).catch(() => {});
    if (await page.locator('.swal2-popup').count()) { console.log('SWAL', ((await page.locator('.swal2-popup').textContent()) || '').replace(/\s+/g, ' ')); await closeSwal(page); }
    check('ทดสอบแสดงตัวอย่าง', await page.locator('#api-src-preview').count() > 0, ((await page.locator('#api-src-preview').textContent().catch(() => '')) || '').replace(/\s+/g, ' ').slice(0, 120));
    await page.click('#btn-api-src-save');
    await page.waitForTimeout(2500); await closeSwal(page);
    const saved = await withDb(async c => (await c.query('SELECT url, is_enabled FROM kpi_api_sources WHERE indicator_id = ?', [ind.id]))[0][0]);
    check('บันทึกการตั้งค่าลงฐาน', saved && saved.url === apiUrl);

    // ===== 2) หน้าจัดการข้อมูล KPI: ปุ่มดึงจาก API =====
    await page.goto(FE + '/kpi-manager');
    await page.waitForSelector('#kpi-export-table tr[data-ind]', { timeout: 60000 });
    await page.waitForTimeout(1500); await closeSwal(page);
    const btn = page.locator(`tr[data-ind="${ind.id}"] [data-act="api-pull"]`);
    check('มีปุ่มดึงจาก API ในแถว', await btn.count() > 0);
    if (await btn.count()) {
        await btn.first().click();
        await page.waitForSelector('.swal2-confirm', { timeout: 10000 });
        await page.click('.swal2-confirm');
        await page.waitForSelector('.swal2-popup:has-text("ดึงข้อมูลแล้ว")', { timeout: 30000 }).catch(() => {});
        const txt = ((await page.locator('.swal2-popup').textContent().catch(() => '')) || '').replace(/\s+/g, ' ');
        check('ดึงข้อมูลสำเร็จ', /ดึงข้อมูลแล้ว/.test(txt), txt.slice(0, 120));
        await closeSwal(page);
        const rows = await withDb(async c => (await c.query(`SELECT hospcode, m10, m11 FROM \`${ind.tp}\` WHERE byear = '2570' AND hospcode IN (?)`, [ind.hs]))[0]);
        check('ค่าลงตารางส่งออก', rows.some(r => r.m10 === '12') && rows.some(r => r.m11 === '3'), JSON.stringify(rows));
    }
    check('ไม่มี error ในหน้า', errs.length === 0, errs.slice(0, 3).join(' | '));
    await page.screenshot({ path: require('path').join(__dirname, 'cache', 'e2e-api-source.png') });
    await browser.close(); srv.close();
    await withDb(async c => c.query('DELETE FROM kpi_api_sources WHERE indicator_id = ?', [ind.id]));
    const bad = results.filter(r => !r.ok).length;
    console.log(bad ? `ไม่ผ่าน ${bad}/${results.length}` : `ผ่านทั้งหมด ${results.length}`);
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
