// ทดสอบหน้าจอจริง: ตัวชี้วัดรายปีงบ + ดึงค่าจาก KHD (30 พ.ย. 2569) — ฐานทดสอบเท่านั้น
//   VG_KHD_MOCK_DB=khups_khd_mock_test node start-backend.js + ng serve :4520
//   node e2e-indicator-fy.js → cache/e2e-indicator-fy/*.png | ล้างค่ารายปี/รหัสอ้างอิงที่ตั้งทดสอบคืนเมื่อจบ
const path = require('path');
const fs = require('fs');
const { FE, launch, guardContext, closeSwal, loginState } = require('./lib/browser');
const { withDb, resetSessions } = require('./lib/db');
const { PASSWORD } = require('./setup-data');

const OUT = path.join(__dirname, 'cache', 'e2e-indicator-fy');
const MOCK = 'khups_khd_mock_test';
const results = [];
const check = (name, ok, detail = '') => { results.push({ name, ok: !!ok, detail }); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };

const resetFy = (c) => c.query('DELETE FROM kpi_indicator_fiscal_year').then(() => c.query('UPDATE kpi_indicators SET fy_scoped = 0'));

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    const setup = await withDb(async c => {
        await resetFy(c);
        const [[a]] = await c.query(`SELECT i.id, i.kpi_indicators_name name, i.kpi_indicators_id ref, i.criterion FROM kpi_indicators i
            JOIN kpi_results r ON r.indicator_id = i.id AND r.year_bh = '2570' WHERE i.is_active = 1 AND i.table_process <> '' GROUP BY i.id ORDER BY i.id LIMIT 1`);
        const [[b]] = await c.query(`SELECT i.id, i.kpi_indicators_name name, i.kpi_indicators_id ref FROM kpi_indicators i
            WHERE i.is_active = 1 AND i.table_process <> '' AND i.dept_id IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM kpi_results r WHERE r.indicator_id = i.id)
              AND (SELECT COUNT(*) FROM kpi_indicators x WHERE x.kpi_indicators_name = i.kpi_indicators_name) = 1
            ORDER BY i.id LIMIT 1`);
        if (!a || !b) throw new Error('ไม่พบตัวชี้วัดตัวอย่าง — รัน node setup-data.js up');
        await c.query('UPDATE kpi_indicators SET kpi_indicators_id = ? WHERE id = ?', ['990001', a.id]);
        // KHD จำลอง (ฐานทดสอบเท่านั้น)
        const db = '`' + MOCK + '`';
        await c.query(`CREATE DATABASE IF NOT EXISTS ${db}`).catch(() => {});
        for (const t of ['reports', 'report_fiscal_year_config', 'main_yut']) await c.query(`DROP TABLE IF EXISTS ${db}.${t}`);
        await c.query(`CREATE TABLE ${db}.main_yut (id INT PRIMARY KEY, yut_name VARCHAR(500))`);
        await c.query(`CREATE TABLE ${db}.reports (report_id INT PRIMARY KEY, report_name TEXT, report_code VARCHAR(50), table_process VARCHAR(255), data_source VARCHAR(10),
            upload_excel TINYINT, dept VARCHAR(100), main_yut VARCHAR(500), main_indicator VARCHAR(500), target_percentage DECIMAL(5,2), target_condition VARCHAR(5), is_active TINYINT,
            evaluation_mode VARCHAR(20), required_off_types VARCHAR(255), r9 INT, moph INT, ssj INT, rmw INT, other VARCHAR(50), weight DECIMAL(5,2))`);
        await c.query(`CREATE TABLE ${db}.report_fiscal_year_config (id INT AUTO_INCREMENT PRIMARY KEY, report_id INT, fiscal_year INT, target_percentage DECIMAL(5,2), target_condition VARCHAR(5),
            is_active TINYINT, r9 INT, moph INT, ssj INT, rmw INT, ceo_policy INT, inspection_kpi INT, yut INT, main_indicator VARCHAR(1000), main_yut_id INT, weight DECIMAL(6,2))`);
        await c.query(`INSERT INTO ${db}.reports (report_id, report_name, report_code, table_process, data_source, upload_excel, target_percentage, target_condition, is_active, weight)
            SELECT 990001, kpi_indicators_name, 'E2EFY', table_process, 'excel', 1, 50, 'GTE', 1, 1 FROM kpi_indicators WHERE id = ?`, [a.id]);
        await c.query(`INSERT INTO ${db}.report_fiscal_year_config (report_id, fiscal_year, target_percentage, target_condition, is_active, r9, moph, ssj, rmw, ceo_policy, inspection_kpi, yut, weight)
            VALUES (990001, 2570, 66, 'LTE', 1, 1, 0, 1, 0, 1, 0, 0, 4)`);
        return { a, b };
    });
    const { a, b } = setup;
    console.log('ตัวชี้วัด A (มีผลงาน 2570):', a.id, a.name, '\nตัวชี้วัด B (ไม่มีผลงาน):', b.id, b.name);
    const fyRow = (id, y) => withDb(async c => (await c.query('SELECT * FROM kpi_indicator_fiscal_year WHERE indicator_id = ? AND fiscal_year = ?', [id, y]))[0][0]);
    const base = (id) => withDb(async c => (await c.query('SELECT criterion, target_condition, weight, fy_scoped FROM kpi_indicators WHERE id = ?', [id]))[0][0]);

    let browser;
    try {
        await resetSessions('test_vg_super_admin');
        browser = await launch();
        const state = await loginState(browser, 'test_vg_super_admin', PASSWORD);
        const ctx = await browser.newContext({ viewport: { width: 1500, height: 900 }, locale: 'th-TH', storageState: state });
        await guardContext(ctx);
        await ctx.addInitScript(() => { try { const u = JSON.parse(localStorage.getItem('kpi_user') || 'null'); localStorage.setItem('kpi_mascot_assistant_off', '1'); if (u) localStorage.setItem('kpi_mascot_assistant_off_' + u.id, '1'); } catch (e) { } });
        const page = await ctx.newPage();
        const errs = [];
        page.on('pageerror', e => errs.push(e.message));
        page.on('console', m => { if (m.type() === 'error' && /GlobalErrorHandler|NG0/.test(m.text())) errs.push(m.text().slice(0, 200)); });
        const settle = async (ms = 1500) => { await page.waitForTimeout(ms); };
        const confirm = async () => { await page.locator('.swal2-confirm:visible').first().click(); await settle(2500); };
        const swalText = async () => ((await page.locator('.swal2-popup:visible').first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
        const search = async (text) => { const s = page.locator('input[placeholder*="ชื่อ / รหัส"]').first(); await s.fill(text); await s.dispatchEvent('input'); await s.dispatchEvent('keyup'); await settle(800); };
        const row = (name) => page.locator('table tbody tr:visible', { hasText: name }).first();

        await page.goto(FE + '/kpi-manage');
        await page.waitForSelector('#indicator-year', { timeout: 30000 }); await settle(4000); await closeSwal(page);
        check('ไม่มี error overlay', (await page.locator('vite-error-overlay').count()) === 0);
        await page.selectOption('#indicator-year', '2570'); await settle();
        const chips = async () => ((await page.locator('#filter-in-year').textContent()) || '').replace(/\s+/g, ' ');
        check('ปีงบ 2570: ยังไม่มีการตั้งค่า = ทุกตัวอยู่ในปีงบ', /ยังไม่อยู่ในปีงบ \(0\)/.test(await chips()), await chips());

        // เอา B ออกจากปีงบ 2570
        await search(b.name);
        await row(b.name).locator('button[title="เอาออกจากปีงบ 2570"]').click(); await settle(800);
        await confirm(); await closeSwal(page);
        await search('');
        check('เอาออกจากปีงบ: ฐานข้อมูลไม่มีแถวปี 2570 ของ B', !(await fyRow(b.id, '2570')) && Number((await base(b.id)).fy_scoped) === 1);
        check('ชิปนับตัวที่ยังไม่อยู่ในปีงบ = 1', /ยังไม่อยู่ในปีงบ \(1\)/.test(await chips()), await chips());
        await page.locator('#filter-in-year [data-in-year="out"]').click(); await settle();
        check('กรอง "ยังไม่อยู่ในปีงบ" เห็น B พร้อมป้าย', (await row(b.name).locator('[data-badge="not-in-year"]').count()) === 1);
        await page.screenshot({ path: path.join(OUT, '1-not-in-year.png') });
        await page.locator('#filter-in-year [data-in-year="in"]').click(); await settle();

        // แก้เกณฑ์ของ A เฉพาะปีงบ 2570
        const before = await base(a.id);
        await search(a.name);
        await row(a.name).locator('button:has(i.fa-edit)').first().click(); await settle(1200);
        await page.locator('#indicator-criterion').fill('77'); await settle(300);
        await page.getByRole('button', { name: 'บันทึก', exact: true }).last().click(); await settle(1500);
        if (await page.locator('.swal2-confirm:visible').count()) await confirm();
        await closeSwal(page); await settle();
        const ya = await fyRow(a.id, '2570'), after = await base(a.id);
        check('บันทึกเกณฑ์ลงปีงบ 2570 ตารางหลักไม่เปลี่ยน', ya && String(ya.criterion) === '77' && String(after.criterion) === String(before.criterion), `ปี=${ya?.criterion} หลัก=${after.criterion}`);

        // คัดลอกปีงบ 2570 → 2571
        await search('');
        await page.selectOption('#indicator-year', '2571'); await settle(2500);
        await page.locator('#btn-copy-indicator-year').click(); await settle(800);
        await confirm(); await closeSwal(page); await settle();
        const copied = await withDb(async c => (await c.query("SELECT SUM(fiscal_year = '2570') y70, SUM(fiscal_year = '2571') y71 FROM kpi_indicator_fiscal_year"))[0][0]);
        check('คัดลอกจากปีงบ 2570 → 2571 ครบจำนวน', Number(copied.y70) > 0 && Number(copied.y71) === Number(copied.y70), JSON.stringify(copied));

        // เทียบ KHD ปีงบ 2570 + ดึงค่าทั้งปี
        await page.selectOption('#indicator-year', '2570'); await settle(2500);
        await page.getByRole('button', { name: /เทียบกับ KHD/ }).first().click();
        await page.waitForSelector('#khd-year-values-summary', { timeout: 30000 }); await settle(1500); await closeSwal(page);
        const sum = ((await page.locator('#khd-year-values-summary').textContent()) || '').replace(/\s+/g, ' ');
        check('แถบผลเทียบมีค่ารายปีงบ (น้ำหนัก / ประเภทเพิ่มเติม / upload_excel)', /น้ำหนักต่าง 1/.test(sum) && /ประเภทเพิ่มเติมต่าง 1/.test(sum) && /ปิดส่งออก\) 1/.test(sum), sum);
        await page.locator('#btn-khd-diff').click(); await settle(1500);
        const kinds = await page.locator('#khd-diff-modal [data-kind]').evaluateAll(els => els.map(e => e.getAttribute('data-kind')));
        check('หน้าต่างรายละเอียดมีหัวข้อน้ำหนัก/ประเภทเพิ่มเติม/KHD อัปโหลดเอง', ['weight', 'extra_types', 'upload', 'criteria'].every(k => kinds.includes(k)), kinds.join(','));
        await page.screenshot({ path: path.join(OUT, '2-khd-diff.png') });
        await page.locator('#khd-diff-modal button:has(i.fa-times)').first().click().catch(() => {}); await settle(800);
        await page.locator('#btn-apply-khd-year').click(); await settle(800);
        await confirm(); await settle(2000);
        const msg = await swalText();
        await page.screenshot({ path: path.join(OUT, '3-apply-year.png') });
        await closeSwal(page); await settle(2000);
        const k = await fyRow(a.id, '2570'), k71 = await fyRow(a.id, '2571');
        check('ดึงค่าทั้งปีงบ: A ปี 2570 = ค่าของ KHD (เกณฑ์ 66 ≤ น้ำหนัก 4)', k && k.criterion === '66' && k.target_condition === 'LTE' && k.weight === '4' && Number(k.ceo_policy) === 1, msg.slice(0, 120));
        check('ปีงบ 2571 ไม่เปลี่ยนตาม', k71 && String(k71.criterion) === '77', `2571=${k71?.criterion}`);

        // KPI ปีงบใหม่: ป้ายยังไม่อยู่ในปีงบ
        await page.goto(FE + '/kpi-setup'); await settle(4000); await closeSwal(page);
        await page.locator('select').first().selectOption('2570').catch(() => {}); await settle(3000); await closeSwal(page);
        const setupBadge = await page.locator('tr', { hasText: b.name }).locator('[data-badge="not-in-year"]').count();
        check('หน้า KPI ปีงบใหม่ 2570: B แสดงป้าย "ยังไม่อยู่ในปีงบ"', setupBadge >= 1, 'badge=' + setupBadge);
        await page.screenshot({ path: path.join(OUT, '4-kpi-setup.png') });

        // จัดการข้อมูล KPI (ส่งออก): B ไม่อยู่ในรายการของปีงบ 2570
        await page.goto(FE + '/kpi-manager'); await settle(6000); await closeSwal(page);
        const bodyText = (await page.locator('body').textContent()) || '';
        check('หน้าจัดการข้อมูล KPI ปีงบ 2570 ไม่แสดง B แต่แสดง A', !bodyText.includes(b.name) && bodyText.includes(a.name));
        check('ไม่มี error ในหน้าจอ', errs.length === 0, errs.slice(0, 3).join(' | '));
    } finally {
        if (browser) await browser.close();
        await withDb(async c => {
            await resetFy(c);
            await c.query('UPDATE kpi_indicators SET kpi_indicators_id = ?, criterion = ? WHERE id = ?', [a.ref, a.criterion, a.id]);
        });
    }
    const bad = results.filter(r => !r.ok).length;
    console.log(`\nผล: ผ่าน ${results.length - bad}/${results.length}`);
    process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
