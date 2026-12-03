// ตัวชี้วัดรายปีงบ (30 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตัวชี้วัดตามปีงบเหมือน KHD report_fiscal_year_config)
// - kpi_indicators = ข้อมูลหลัก (ชื่อ, table_process, สูตร ฯลฯ) + ค่าตั้งต้น
// - kpi_indicator_fiscal_year = ค่าที่ต่างกันตามปีงบ (สถานะใช้งาน, เกณฑ์, เงื่อนไข, เป้าหมายตั้งต้น, ประเภท, ยุทธศาสตร์, หมวดหมู่หลัก, น้ำหนัก)
//   ช่องที่เป็น NULL = ใช้ค่าในตารางหลัก | ไม่มีแถวของปีนั้น = "ไม่อยู่ในปีงบนั้น" (is_active = 0)
//   ยกเว้นตัวชี้วัดที่ยังไม่เคยตั้งปีงบเลยสักปี (kpi_indicators.fy_scoped = 0) = ใช้ค่าในตารางหลักทุกปี (ตัวชี้วัดที่สร้างแบบเดิม/ชุดทดสอบ)
// - VIEW kpi_indicators_fy = ค่าที่มีผลของตัวชี้วัด × ปีงบ (ชื่อคอลัมน์เดิมทุกตัว + fiscal_year + in_year)
//   ใช้แทน kpi_indicators ใน JOIN ของทุกจุดที่มีปีงบ: JOIN kpi_indicators_fy i ON i.id = x.indicator_id AND i.fiscal_year = x.year_bh
//   ⚠️ VIEW สร้างใหม่ทุกครั้งที่เริ่มระบบ (หลัง migration อื่นที่เพิ่มคอลัมน์ kpi_indicators) — คอลัมน์ใหม่จึงเข้า VIEW เอง
const db = require('../db');

/** ค่าที่แยกตามปีงบ (ชื่อเดียวกับคอลัมน์ใน kpi_indicators) */
const FY_BASE_FIELDS = ['is_active', 'criterion', 'target_condition', 'target_percentage', 'r9', 'moph', 'ssj', 'rmw', 'other',
    'ceo_policy', 'inspection_kpi', 'main_yut', 'main_indicator_id', 'weight'];   // ceo_policy/inspection_kpi มีในตารางหลักแล้ว (3 ธ.ค. 2569)
/** ค่าที่มีเฉพาะรายปี (KHD report_fiscal_year_config มี แต่ kpi_indicators ไม่มี) — ไม่ตั้ง = 0 */
const FY_EXTRA_FIELDS = ['yut'];
const FY_FIELDS = [...FY_BASE_FIELDS, ...FY_EXTRA_FIELDS];
const FY_FLAG_FIELDS = new Set(['is_active', 'r9', 'moph', 'ssj', 'rmw', 'other', 'ceo_policy', 'inspection_kpi', 'yut']);
const FY_INT_FIELDS = new Set(['main_yut', 'main_indicator_id']);
const YEAR_MIN = 2400, YEAR_MAX = 3100;   // ทะเบียนปีงบกว้างพอสำหรับข้อมูลจริง (25xx) และปีทดสอบ (2471–2998) — ปีนอกช่วงจะไม่มีแถวใน VIEW

const isYear = (y) => /^\d{4}$/.test(String(y ?? '').trim()) && Number(y) >= YEAR_MIN && Number(y) <= YEAR_MAX;
const normYear = (y) => (isYear(y) ? String(Number(String(y).trim())) : null);

/** แปลงค่าที่รับจากผู้ใช้/KHD เป็นค่าที่เก็บ (undefined = ไม่ส่ง → ไม่เปลี่ยน) */
function normFyValue(field, v) {
    if (v === undefined) return undefined;
    if (FY_FLAG_FIELDS.has(field)) return v === null || v === '' ? null : (Number(v) ? 1 : 0);
    if (FY_INT_FIELDS.has(field)) return v === null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v);
    if (v === null) return null;
    const s = String(v).trim();
    return s === '' ? null : s.slice(0, 50);
}

async function ensureIndicatorFyTables(conn = db) {
    await conn.query(`CREATE TABLE IF NOT EXISTS kpi_indicator_fiscal_year (
        id INT AUTO_INCREMENT PRIMARY KEY,
        indicator_id INT NOT NULL,
        fiscal_year VARCHAR(10) NOT NULL,
        is_active TINYINT(1) NULL,
        criterion VARCHAR(50) NULL,
        target_condition VARCHAR(50) NULL,
        target_percentage VARCHAR(50) NULL,
        r9 TINYINT(1) NULL, moph TINYINT(1) NULL, ssj TINYINT(1) NULL, rmw TINYINT(1) NULL, other TINYINT(1) NULL,
        ceo_policy TINYINT(1) NULL, inspection_kpi TINYINT(1) NULL, yut TINYINT(1) NULL,
        main_yut INT NULL,
        main_indicator_id INT NULL,
        weight VARCHAR(50) NULL,
        khd_synced_at DATETIME NULL COMMENT 'ดึงค่าจาก KHD report_fiscal_year_config ล่าสุด',
        updated_by INT NULL,
        updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
        UNIQUE KEY uk_kpi_ind_fy (indicator_id, fiscal_year),
        KEY idx_kpi_ind_fy_year (fiscal_year),
        CONSTRAINT fk_kpi_ind_fy_indicator FOREIGN KEY (indicator_id) REFERENCES kpi_indicators (id) ON DELETE CASCADE
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT 'ค่าของตัวชี้วัดรายปีงบ (เหมือน KHD report_fiscal_year_config) — NULL = ใช้ค่าใน kpi_indicators'`);
    await conn.query(`CREATE TABLE IF NOT EXISTS kpi_fiscal_years (
        fiscal_year VARCHAR(10) NOT NULL PRIMARY KEY
    ) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_unicode_ci COMMENT 'ทะเบียนปีงบ ${YEAR_MIN}-${YEAR_MAX} (ให้ VIEW kpi_indicators_fy มีทุกปี)'`);
    const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM kpi_fiscal_years');
    if (Number(n) < YEAR_MAX - YEAR_MIN + 1) {
        const ys = [];
        for (let y = YEAR_MIN; y <= YEAR_MAX; y++) ys.push([String(y)]);
        await conn.query('INSERT IGNORE INTO kpi_fiscal_years (fiscal_year) VALUES ?', [ys]);
    }
    try { await conn.query(`ALTER TABLE kpi_indicators ADD COLUMN IF NOT EXISTS fy_scoped TINYINT(1) NOT NULL DEFAULT 0 COMMENT '1 = แยกตามปีงบแล้ว (ปีที่ไม่มีแถวใน kpi_indicator_fiscal_year = ไม่อยู่ในปีงบนั้น)'`); } catch (e) {}
    await rebuildIndicatorFyView(conn);
}

/** สร้าง VIEW ใหม่จากคอลัมน์ปัจจุบันของ kpi_indicators */
async function rebuildIndicatorFyView(conn = db, { force = false } = {}) {
    const [cols] = await conn.query('SHOW COLUMNS FROM kpi_indicators');
    // สร้างใหม่เฉพาะเมื่อคอลัมน์ของ kpi_indicators เปลี่ยน — CREATE OR REPLACE VIEW ต้องรอล็อคโครงสร้าง (MDL) ของ VIEW
    // ถ้ามีการเชื่อมต่อค้างธุรกรรมที่อ่าน VIEW อยู่ จะรอนาน (พบในชุดทดสอบ: ทุกไฟล์เริ่มระบบใหม่แล้วค้างรอ)
    if (!force) {
        try {
            const [vcols] = await conn.query('SHOW COLUMNS FROM kpi_indicators_fy');
            const have = new Set(vcols.map(c => c.Field));
            const want = [...cols.map(c => c.Field), ...FY_EXTRA_FIELDS, 'fiscal_year', 'in_year', 'has_fy_row', 'fy_khd_synced_at'];
            // ชื่อคอลัมน์ตรงกันยังไม่พอ: ค่ารายปีที่ย้ายจาก "เฉพาะรายปี" ไปมีในตารางหลัก (ceo_policy/inspection_kpi — 3 ธ.ค. 2569)
            // ต้องเปลี่ยนเป็น COALESCE(f.x, k.x) — ตรวจว่านิยาม VIEW อ้างคอลัมน์ของตารางหลักครบทุกค่ารายปี
            let defOk = true;
            try {
                const [[v]] = await conn.query('SELECT VIEW_DEFINITION AS d FROM information_schema.VIEWS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?', ['kpi_indicators_fy']);
                const d = String(v?.d || '').toLowerCase();
                const colSet = new Set(cols.map(c => c.Field));
                defOk = !!d && FY_BASE_FIELDS.filter(c => colSet.has(c)).every(c => d.includes('`k`.`' + c.toLowerCase() + '`'));
            } catch (_) { /* อ่านนิยามไม่ได้ = ใช้การตรวจชื่อคอลัมน์อย่างเดียว */ }
            if (defOk && want.length === have.size && want.every(c => have.has(c))) return false;
        } catch (_) { /* ยังไม่มี VIEW */ }
    }
    const over = new Set(FY_BASE_FIELDS);
    const parts = cols.map(({ Field: c }) => {
        if (c === 'is_active') {
            return 'CASE WHEN f.id IS NOT NULL THEN COALESCE(f.is_active, k.is_active) WHEN k.fy_scoped = 1 THEN 0 ELSE k.is_active END AS is_active';
        }
        return over.has(c) ? `COALESCE(f.\`${c}\`, k.\`${c}\`) AS \`${c}\`` : `k.\`${c}\``;
    });
    for (const c of FY_EXTRA_FIELDS) parts.push(`COALESCE(f.\`${c}\`, 0) AS \`${c}\``);
    parts.push('y.fiscal_year AS fiscal_year', 'CASE WHEN f.id IS NOT NULL OR k.fy_scoped = 0 THEN 1 ELSE 0 END AS in_year',
        'CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END AS has_fy_row', 'f.khd_synced_at AS fy_khd_synced_at');
    await conn.query(`CREATE OR REPLACE ALGORITHM = MERGE VIEW kpi_indicators_fy AS
        SELECT ${parts.join(', ')}
        FROM kpi_indicators k
        JOIN kpi_fiscal_years y
        LEFT JOIN kpi_indicator_fiscal_year f ON f.indicator_id = k.id AND f.fiscal_year = y.fiscal_year`);
    return true;
}

/**
 * ตั้งต้นครั้งเดียว (ค่าปัจจุบันของระบบ — ไม่เปลี่ยนพฤติกรรม): ปีงบของตัวชี้วัด = khd_fiscal_year ∪ ปีที่มีใน kpi_results/kpi_summary
 * ไม่มีเลย = ปีงบปัจจุบัน | เฉพาะตัวชี้วัดที่ยังไม่แยกปี (fy_scoped = 0) → คืน { indicators, rows }
 */
async function seedIndicatorFiscalYears({ currentYear, conn = db, ids = null, fallbackCurrent = true } = {}) {
    const cur = normYear(currentYear || require('../core/fiscal-year').currentFiscalYear());
    const [inds] = ids && ids.length
        ? await conn.query('SELECT id, khd_fiscal_year FROM kpi_indicators WHERE fy_scoped = 0 AND id IN (?)', [ids])
        : await conn.query('SELECT id, khd_fiscal_year FROM kpi_indicators WHERE fy_scoped = 0');
    if (!inds.length) return { indicators: 0, rows: 0 };
    const yearsOf = new Map(inds.map(i => [i.id, new Set(String(i.khd_fiscal_year || '').split(',').map(normYear).filter(Boolean))]));
    const idFilter = ids && ids.length ? ' WHERE indicator_id IN (?)' : '';
    for (const t of ['kpi_results', 'kpi_summary']) {
        const [rows] = await conn.query(`SELECT DISTINCT indicator_id, year_bh FROM ${t}${idFilter}`, idFilter ? [inds.map(i => i.id)] : []);
        for (const r of rows) {
            const y = normYear(r.year_bh);
            if (y && yearsOf.has(r.indicator_id)) yearsOf.get(r.indicator_id).add(y);
        }
    }
    let rows = 0;
    for (const [id, ys] of yearsOf) {
        if (!ys.size && cur && fallbackCurrent) ys.add(cur);
        for (const y of ys) {
            const [r] = await conn.query(`INSERT IGNORE INTO kpi_indicator_fiscal_year (indicator_id, fiscal_year, ${FY_BASE_FIELDS.join(', ')})
                SELECT id, ?, ${FY_BASE_FIELDS.join(', ')} FROM kpi_indicators WHERE id = ?`, [y, id]);
            rows += r.affectedRows;
        }
    }
    await conn.query(`UPDATE kpi_indicators SET fy_scoped = 1 WHERE fy_scoped = 0 AND id IN (?)
        AND id IN (SELECT indicator_id FROM kpi_indicator_fiscal_year)`, [[...yearsOf.keys()]]);
    return { indicators: yearsOf.size, rows };
}

/**
 * ตั้งต้นครั้งเดียวตอน deploy — **เฉพาะระบบจริง (NODE_ENV = production)** แล้วจำไว้ใน system_settings `indicator_fy_seeded`
 * dev server ใช้ฐานข้อมูลเดียวกับระบบจริง (CLAUDE.md 9.4) และ nodemon รีสตาร์ตเองเมื่อแก้โค้ด — ถ้าตั้งต้นตอน dev ค่ารายปีจะถูกคัดลอก
 * ก่อน deploy แล้วการแก้ตัวชี้วัดในระบบจริงหลังจากนั้นไม่มีผล (เกิดจริง 30 พ.ย. 2569) → คืน null = ไม่ได้ตั้งต้น
 */
async function seedIndicatorYearsOnce({ env = process.env.NODE_ENV, conn = db } = {}) {
    if (env !== 'production') return null;
    const [[flag]] = await conn.query("SELECT setting_value FROM system_settings WHERE setting_key = 'indicator_fy_seeded'");
    if (flag) return null;
    const r = await seedIndicatorFiscalYears({ conn });
    await conn.query("INSERT INTO system_settings (setting_key, setting_value) VALUES ('indicator_fy_seeded', ?) ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)",
        [JSON.stringify({ at: new Date().toISOString(), ...r })]);
    await conn.query("INSERT INTO system_logs (user_id, action_type, table_name, new_value) VALUES (NULL, 'SEED_INDICATOR_FY', 'kpi_indicator_fiscal_year', ?)",
        [JSON.stringify(r)]).catch(() => {});
    return r;
}

/** สร้าง/แก้ค่าปีงบของตัวชี้วัด (ช่องที่ไม่ส่ง = คงเดิม; แถวใหม่ = คัดลอกจากปีก่อนหน้าที่ใกล้ที่สุด → ตารางหลัก) */
async function upsertIndicatorYear(conn, indicatorId, year, fields = {}, userId = null) {
    const y = normYear(year);
    if (!y) throw Object.assign(new Error('ปีงบไม่ถูกต้อง'), { status: 400, code: 'BAD_YEAR' });
    await ensureIndicatorInYear(conn, [indicatorId], y, userId);
    const sets = [], vals = [];
    for (const f of FY_FIELDS) {
        const v = normFyValue(f, fields[f]);
        if (v !== undefined) { sets.push(`\`${f}\` = ?`); vals.push(v); }
    }
    if (fields.khd_synced_at) { sets.push('khd_synced_at = NOW()'); }
    if (sets.length) {
        sets.push('updated_by = ?');
        await conn.query(`UPDATE kpi_indicator_fiscal_year SET ${sets.join(', ')} WHERE indicator_id = ? AND fiscal_year = ?`,
            [...vals, userId, indicatorId, y]);
    }
    return y;
}

/** ให้ตัวชี้วัดอยู่ในปีงบ (มีแถวแล้ว = ไม่เปลี่ยน) → จำนวนแถวที่เพิ่ม */
async function ensureIndicatorInYear(conn, ids, year, userId = null) {
    const y = normYear(year);
    const list = [...new Set((ids || []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
    if (!y || !list.length) return 0;
    // ตัวที่ยังไม่แยกปี: ตั้งต้นปีงบเดิมของตัวนั้นก่อน (ปีที่มีข้อมูล/ปีงบปัจจุบัน) — ไม่งั้นเพิ่มปีเดียวแล้วหายจากปีอื่น
    const [uns] = await conn.query('SELECT id FROM kpi_indicators WHERE fy_scoped = 0 AND id IN (?)', [list]);
    // ไม่เติมปีงบปัจจุบันให้ (สร้าง/เพิ่มเข้าปีงบเดียว = อยู่เฉพาะปีนั้น) — ปีที่มีข้อมูลเดิมยังคงอยู่
    if (uns.length) await seedIndicatorFiscalYears({ conn, ids: uns.map(r => r.id), fallbackCurrent: false });
    const [have] = await conn.query('SELECT indicator_id FROM kpi_indicator_fiscal_year WHERE fiscal_year = ? AND indicator_id IN (?)', [y, list]);
    const has = new Set(have.map(r => r.indicator_id));
    let added = 0;
    for (const id of list.filter(i => !has.has(i))) {
        const [[prev]] = await conn.query(`SELECT ${FY_FIELDS.join(', ')} FROM kpi_indicator_fiscal_year
            WHERE indicator_id = ? AND CAST(fiscal_year AS UNSIGNED) < ? ORDER BY CAST(fiscal_year AS UNSIGNED) DESC LIMIT 1`, [id, Number(y)]);
        if (prev) {
            const [r] = await conn.query(`INSERT IGNORE INTO kpi_indicator_fiscal_year (indicator_id, fiscal_year, ${FY_FIELDS.join(', ')}, updated_by)
                VALUES (?, ?, ${FY_FIELDS.map(() => '?').join(', ')}, ?)`, [id, y, ...FY_FIELDS.map(f => prev[f]), userId]);
            added += r.affectedRows;
        } else {
            const [r] = await conn.query(`INSERT IGNORE INTO kpi_indicator_fiscal_year (indicator_id, fiscal_year, ${FY_BASE_FIELDS.join(', ')}, updated_by)
                SELECT id, ?, ${FY_BASE_FIELDS.join(', ')}, ? FROM kpi_indicators WHERE id = ?`, [y, userId, id]);
            added += r.affectedRows;
        }
    }
    await conn.query('UPDATE kpi_indicators SET fy_scoped = 1 WHERE fy_scoped = 0 AND id IN (?)', [list]);
    return added;
}

/** เอาตัวชี้วัดออกจากปีงบ (เฉพาะตัวที่ปีนั้นยังไม่มีผลงาน) → { removed, blocked: [id] } */
async function removeIndicatorsFromYear(conn, ids, year) {
    const y = normYear(year);
    const list = [...new Set((ids || []).map(Number).filter(n => Number.isInteger(n) && n > 0))];
    if (!y || !list.length) return { removed: 0, blocked: [] };
    const [used] = await conn.query(`SELECT DISTINCT indicator_id FROM kpi_results WHERE year_bh = ? AND indicator_id IN (?)
        AND actual_value IS NOT NULL AND TRIM(actual_value) <> ''`, [y, list]);
    const blocked = used.map(r => r.indicator_id);
    const ok = list.filter(i => !blocked.includes(i));
    let removed = 0;
    if (ok.length) {
        // ตัวชี้วัดที่ยังไม่เคยแยกปี: ตั้งต้นปีงบของตัวนั้นก่อน (ปีที่มีข้อมูล/ปีงบปัจจุบัน) แล้วจึงเอาปีนี้ออก
        await seedIndicatorFiscalYears({ conn, ids: ok });
        await ensureIndicatorInYear(conn, ok, y);
        const [r] = await conn.query('DELETE FROM kpi_indicator_fiscal_year WHERE fiscal_year = ? AND indicator_id IN (?)', [y, ok]);
        removed = r.affectedRows;
    }
    return { removed, blocked };
}

/** คัดลอกตัวชี้วัดทั้งปี (ปีปลายทางที่มีแถวแล้ว = ไม่ทับ) → จำนวนแถวที่เพิ่ม */
async function copyYear(conn, from, to, userId = null) {
    const f = normYear(from), t = normYear(to);
    if (!f || !t || f === t) throw Object.assign(new Error('ปีงบไม่ถูกต้อง'), { status: 400, code: 'BAD_YEAR' });
    const [r] = await conn.query(`INSERT IGNORE INTO kpi_indicator_fiscal_year (indicator_id, fiscal_year, ${FY_FIELDS.join(', ')}, updated_by)
        SELECT indicator_id, ?, ${FY_FIELDS.join(', ')}, ? FROM kpi_indicator_fiscal_year WHERE fiscal_year = ?`, [t, userId, f]);
    return r.affectedRows;
}

/**
 * ตั้งปีงบของตัวชี้วัดให้ตรงกับรายการ (ช่อง "ปีงบประมาณ" / ใช้ปีงบตาม KHD) → { added, removed, blocked: [ปี] }
 * mode 'replace' = ปีที่ไม่อยู่ในรายการถูกเอาออก (ยกเว้นปีที่มีผลงานแล้ว = blocked) | 'add' = เพิ่มอย่างเดียว
 */
async function syncIndicatorYears(conn, indicatorId, years, mode = 'replace', userId = null) {
    const want = [...new Set((years || []).map(normYear).filter(Boolean))];
    let added = 0, removed = 0;
    const blocked = [];
    for (const y of want) added += await ensureIndicatorInYear(conn, [indicatorId], y, userId);
    if (mode === 'replace') {
        const [have] = await conn.query('SELECT fiscal_year FROM kpi_indicator_fiscal_year WHERE indicator_id = ?', [indicatorId]);
        for (const { fiscal_year: y } of have) {
            if (want.includes(String(y))) continue;
            const r = await removeIndicatorsFromYear(conn, [indicatorId], y);
            removed += r.removed;
            if (r.blocked.length) blocked.push(String(y));
        }
    }
    if (want.length) await conn.query('UPDATE kpi_indicators SET fy_scoped = 1 WHERE id = ?', [indicatorId]);
    return { added, removed, blocked };
}

/** ปีงบของตัวชี้วัด (จากแถวรายปี) → Map(id → ['2569','2570']) */
async function yearsOfIndicators(conn = db, ids = null) {
    const [rows] = ids && ids.length
        ? await conn.query('SELECT indicator_id, fiscal_year, is_active FROM kpi_indicator_fiscal_year WHERE indicator_id IN (?) ORDER BY fiscal_year', [ids])
        : await conn.query('SELECT indicator_id, fiscal_year, is_active FROM kpi_indicator_fiscal_year ORDER BY fiscal_year');
    const m = new Map();
    for (const r of rows) {
        if (!m.has(r.indicator_id)) m.set(r.indicator_id, []);
        m.get(r.indicator_id).push({ year: r.fiscal_year, is_active: r.is_active });
    }
    return m;
}

module.exports = {
    FY_FIELDS, FY_BASE_FIELDS, FY_EXTRA_FIELDS, normYear, isYear, normFyValue,
    ensureIndicatorFyTables, rebuildIndicatorFyView, seedIndicatorFiscalYears, seedIndicatorYearsOnce,
    upsertIndicatorYear, ensureIndicatorInYear, removeIndicatorsFromYear, copyYear, yearsOfIndicators, syncIndicatorYears,
};
