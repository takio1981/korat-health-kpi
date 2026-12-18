# KHUPS KPI — Coding Guidelines for Claude

## 0. ⚠️ กฎการทำงานร่วมกับผู้ใช้: มีข้อสงสัย = ถามก่อนทุกครั้ง ห้ามตีความเอง (3 ธ.ค. 2569 — ผู้ใช้สั่ง)

- **ผู้ใช้เป็นผู้ตัดสินใจเสมอ** — เมื่อคำสั่งกำกวม ตีความได้มากกว่า 1 แบบ ไม่ตรงกับโค้ดที่มีอยู่ หรือกระทบสิ่งที่ผู้ใช้ไม่ได้พูดถึง (สิทธิ์ผู้ใช้ ขอบเขตข้อมูล กฎการตรวจสอบ ฟีเจอร์เดิม) **ต้องถามผู้ใช้ก่อนลงมือทุกครั้ง** (ใช้ AskUserQuestion พร้อมตัวเลือกที่ชัดเจน)
- ❌ ห้ามเลือกความหมายที่ "น่าจะใช่" แล้วทำไปเลย แม้โค้ดเดิมจะมีกลไกที่ดูเทียบเคียงได้ — เหตุการณ์จริง: 3 ธ.ค. 2569 ผู้ใช้สั่งลดเงื่อนไข "username" แต่ตีความเองไปลดเงื่อนไข "รหัสผ่าน" (ต้องย้อนกลับ); คำสั่ง "ขอเปลี่ยนกลุ่มงาน" ถูกตีความเองเป็นการเปลี่ยนกลุ่มงานหลักโดยไม่ได้ถามว่าหมายถึงเปลี่ยนหรือเพิ่ม
- ✅ ทำได้เลยเมื่อคำสั่งชัดเจนและเกี่ยวกับสิ่งที่สั่งโดยตรงเท่านั้น — ส่วนที่ผู้ใช้ไม่ได้สั่ง ห้ามเปลี่ยน (เช่น สั่งช่อง A ห้ามแตะช่อง B) ถ้าเห็นว่าควรเปลี่ยนด้วย ให้เสนอและรอผู้ใช้ยืนยัน
- รวมถึงรายละเอียดของฟีเจอร์ใหม่ที่ผู้ใช้ไม่ได้ระบุ (ใครขอได้/ใครอนุมัติ/ขอบเขต/ข้อความ) — ถามก่อน ไม่ตั้งค่าเริ่มต้นเอง

## 1. Project Overview

- **ชื่อ:** ระบบบันทึกผลงาน KPI ด้านสุขภาพ — สสจ.นครราชสีมา (Korat Health KPI)
- **Stack:** Angular 21 (Standalone) + Express.js 5 + MySQL/MariaDB
- **Backend:** `api/server.js` (จุดประกอบระบบ ~130 บรรทัด) + `api/core|migrations|services|routes|jobs/` (แยกโมดูล 25 ต.ค. 2569), Port 8830 (prod), 3700 (dev)
- **Frontend:** `frontend/src/app/`, Port 8881 (prod via nginx), 4500 (dev)
- **API Base Path:** `/khupskpi/api`
- **ปีงบประมาณ:** ต.ค. (เดือน 10) ถึง ก.ย. (เดือน 9) — นับชื่อปีงบตามปี พ.ศ. ที่ปีงบสิ้นสุด (ก.ย.) เช่น
  1 ต.ค. 2569 - 30 ก.ย. 2570 = ปีงบประมาณ 2570 — คำนวณ "ปีงบปัจจุบัน"/"ปีงบถัดไป" ฝั่ง frontend ต้องใช้
  `getCurrentFiscalYear()`/`getNextFiscalYear()` จาก `frontend/src/app/shared/fiscal-year.util.ts` เสมอ
  **ห้ามคำนวณเองแยกจุดหรือ hardcode ปีตรงๆ** — เคยเป็นบั๊กมาก่อนจริง (หลายหน้าคำนวณไม่ตรงกัน: บางหน้า hardcode
  `'2569'` ตรงๆ ทำให้ค้างปีเดิมตลอดไป, บางหน้าคำนวณแบบไม่คำนึงเดือนเลยผิดช่วง ต.ค.-ธ.ค. ของทุกปี, kpi-setup เดิม
  ใช้สูตร "ปีปัจจุบัน+1" ตรงๆ ไม่ผ่าน `getCurrentFiscalYear()` ก่อน ทำให้ช่วง ต.ค.-ธ.ค. ได้ปีงบปัจจุบันแทนที่จะเป็น
  ปีงบถัดไปที่ควรตั้งค่าใหม่) — **ฝั่ง backend ใช้ `currentFiscalYear()` จาก `api/core/fiscal-year.js` (เวลาไทย) เสมอ** (22 พ.ย. 2569: แก้ /dashboard-stats + ตารางเวลา Export ที่ใช้ "ปีปฏิทิน + 543")

## 2. Architecture

```
api/
  server.js          — จุดประกอบระบบ (~130 บรรทัด): app + middleware → require routes ตามลำดับ → mount → error handler → listen + jobs (ดู "การแยก server.js เป็นโมดูล")
  core/              — ส่วนแกนกลาง (แยกจาก server.js 25 ต.ค. 2569 ระยะ 1): env (ต้อง require แรก), notify, errors, security,
                       access (role constants + สิทธิ์หน้า/เพิ่ม-แก้ไข + แคช), sql (activeIndicatorSql/targetPassSql), auth (authenticateToken, isAdmin…, saveLog)
  migrations/index.js — migration ตอนเริ่มระบบ (ตารางหลัก + seed role_page_access/role_action_access + SSO audit) — export migrationsReady (ระยะ 2)
  services/          — ตรรกะที่ใช้ร่วมหลายเส้นทาง (ระยะ 3): formula-vars, hierarchy, summary, indicator-scope, export, khd, backup, kpi-audit,
                       indicator-fields, sso, users
  routes/            — เส้นทาง API 21 ไฟล์ แบ่งตามช่วงต่อเนื่องของไฟล์เดิม (ระยะ 4) — ลงทะเบียนกับ apiRouter (core/router.js) ตอนถูก require
  jobs/              — งานเบื้องหลังตามเวลา (ระยะ 5): export-scheduler, kpi-audit, session-cleanup (ตารางสำรองข้อมูลอยู่ใน services/backup) — process เดียวกัน
  scripts/build.js   — build backend → dist/ (ไฟล์ราก ROOT_FILES + โฟลเดอร์โมดูลทั้งโฟลเดอร์ DIRS)
  eslint.config.js   — ตรวจชื่อที่ไม่ได้ประกาศ (no-undef ฯลฯ) — `npm run lint`
  db.js              — MySQL pool (promise-based)
  db-remote.js       — Remote KHD DB pool
  .env.dev           — Dev config (gitignored)

frontend/src/app/
  services/auth.ts   — AuthService (API calls, JWT, shared state)
  guards/            — Route guards (auth, admin, superAdmin, anyAdmin)
  layout/            — Main layout (sidebar, header, notification dropdown)
  dashboard/         — หน้าบันทึกผลงานตัวชี้วัด
  chart/             — กราฟและสถิติ
  report/            — รายงานสรุปผล
  kpi-manage/        — จัดการตัวชี้วัด
  kpi-setup/         — สร้าง KPI ปีงบใหม่
  kpi-manager/       — จัดการข้อมูล KPI (DB Compare, Form Builder, Export, Report Compare)
  user-management/   — จัดการผู้ใช้งาน
  settings/          — ตั้งค่าระบบ
  feedback/          — กระดานข้อเสนอแนะ
  changelog/         — ประวัติการอัปเดต
  help/              — คู่มือการใช้งาน
  
  NOTE: chart + report รวมเป็นหน้าเดียว (2 tabs ใน chart component)
  NOTE: feedback, help, changelog เข้าถึงผ่าน Profile Dropdown (ไม่อยู่ใน sidebar)
```

## 3. Backend Rules

### การแยก server.js เป็นโมดูล (เริ่ม 25 ต.ค. 2569 — ผู้ใช้เลือก: แยกโมดูล แต่รัน process เดิม)
- เป้าหมาย: `core/` (ระยะ 1 ✅) → `migrations/` (ระยะ 2 ✅ — ไฟล์คำนวณ kpi-formula/kpi-rollup/kpi-target/khd-mapping คงไว้ที่ราก `api/`:
  เป็นโมดูลแยกอยู่แล้ว และมีสำเนาคู่ฝั่ง frontend + test อ้างอิงตำแหน่งเดิมหลายจุด) → `services/` (ระยะ 3 ✅ — formula-vars, hierarchy, summary, indicator-scope, export, khd, backup) → `routes/` (ระยะ 4 ✅ — 21 ไฟล์) → `jobs/` (ระยะ 5 ✅ — scheduler ทั้ง 4 ยังรัน process เดียวกัน: คิว summary/แคชในหน่วยความจำต้องอยู่ process เดียว)
  — ทางเลือกภายหลัง (ยังไม่ทำ): แยก worker process สำหรับงานหนัก ต้องเปลี่ยน `withSummaryLock()`/แคชเป็นกลไกของฐานข้อมูล (GET_LOCK) ก่อน
- **ตำแหน่งฟังก์ชันหลังแยก (หัวข้ออื่นใน CLAUDE.md ที่เขียนว่า "(server.js)" ให้ดูที่นี่):**
  | โมดูล | ฟังก์ชันหลัก |
  |---|---|
  | `core/access.js` | ROLE_* constants, PAGE_ACCESS_RULES/resolvePageKeyFromPath, hasPageAccess, requireAction, getPermsForUser, getDistrictId |
  | `core/auth.js` | authenticateToken (+ `_sessionCache`), isAdmin/isAnyAdmin/isSuperAdmin, saveLog |
  | `core/sql.js` | activeIndicatorSql, targetHasSql/targetPassSql/targetCondOf, isValidIdentifier |
  | `core/notify.js` / `core/errors.js` / `core/security.js` | sendMail/LINE/Telegram/notifyAdmins/getNotifSettings / captureError / SECRET_KEY + ตัวจำกัด + updateSystemSettings |
  | `services/formula-vars.js` | parseFormulaInput, normalizeCustomVars/customVarsOf/varKeysOf, formulaOk, needsCustomValues |
  | `services/hierarchy.js` | getHierarchyMaxLevels, activeSubTree, rolledSubIds, loadEffectiveSubMonthly, loadSubAggregates, loadSubExportMonthMap |
  | `services/summary.js` | scheduleSummaryRefresh/refreshSummaryAfterSubSave, summaryRefreshIdle, withSummaryLock, refreshKpiSummaryForIndicatorYears, mergeSubIntoSummary, applyFormulaToSummary, loadPrevYearData, loadBaseValues/baseKey |
  | `services/indicator-scope.js` | indicatorTypeSetting, indicatorAllowsHostype, resolveIndicatorHostypes, ALL_BULK_HOSTYPES (คู่กับ frontend `shared/indicator-scope.ts`) |
  | `services/export.js` | performKpiExport, checkKpiChanges, buildItemExportRows/ensureItemsTable/writeItemsTable (`_items`) |
  | `services/khd.js` | performSyncToKhd, getKhdEffectiveCriteriaFor, loadKhdResolver, insertIndicatorFromKhd, diffTableColumns, listKhdMappings (รายการของ GET /khd-mappings) |
  | `services/backup.js` | runBackupJob/runRestoreJob, startBackupScheduler, การเชื่อมต่อ (bkEncrypt/bkDecrypt), Google Drive (resetDriveClientCache), migration ตารางสำรองข้อมูล |
  | `services/report-scope.js` / `services/work-center.js` | chartScopeClauses, resultScopeFor / findMissingPairs, missingReport, reviewQueue, isReminderDue, getReminderSettings |
  | `services/khd-policy.js` / `services/khd-sync.js` | getKhdSyncSettings/getKhdSendPolicy (กติกาการส่ง KHD) / runKhdSync, withKhdSyncLock, rollbackRun, quickSend, listRuns/getRun |
  | `services/kpi-audit.js` | logKpiSaveAudit, getUserAuditInfo, getAuditSettings/invalidateAuditSettingsCache |
  | `services/indicator-fields.js` | normTargetCondition, normalizeOffTypes, normalizeEvalMode, _actorLabel |
  | `services/manual-result.js` | ผลงานล่าสุด/ร้อยละ กรอกเอง: loadManualValues, applyManualToSummary, normalizeManualPct |
  | `services/monthly-target.js` | เป้าหมายรายเดือน: applyMonthlyTargetToSummary (กฎ aggregateMonthlyTarget อยู่ใน kpi-target.js) |
  | `services/sso.js` / `services/users.js` | getThaidSettings/getProviderIdSettings + THAID_* / countUserKpiResults, userHasResultsMessage |
  | `core/router.js` / `core/env.js` | apiRouter (ตัวเดียวทั้งระบบ) / port |
  | `services/user-approval.js` / `services/users-khd-sync.js` | approveUser (ย้ายจาก PUT /users/:id/approve), recordRegistration, runAutoApprove, runScheduledKhdSync, syncAfterApprove / syncUsersToKhd + getUsersSyncConfig (ย้ายจาก POST /users/sync-to-khd) |
  | `jobs/*.js` | startExportScheduler + runScheduledExport, startKpiAuditScheduler + runKpiAuditDigest, startSessionCleanupJob, startUserApprovalScheduler |
- **เส้นทาง (routes/) — ลำดับ require ใน server.js = ลำดับเส้นทางเดิม:** auth (ก่อน `apiRouter.use(apiLimiter)` — login/SSO/ลงทะเบียน/public มีตัวจำกัดของตัวเอง;
  `app.get('/authen/*/callback')` อยู่ใน server.js) → kpi-results (update-kpi) → forms → dashboard → monitoring → lookups → users → settings-access → indicators
  → approval → announcements → export → reports → (migrations) → review → khd → feedback → db-sync → integrations → backup → kpi-audit
  — บางไฟล์มีเส้นทางของโดเมนอื่นปนเพราะไฟล์เดิมเรียงไม่ต่อเนื่อง (เช่น POST/DELETE `/departments` อยู่ใน approval/announcements, `/sso` + `/system` อยู่ใน users)
  ย้ายข้ามไฟล์ได้เฉพาะเมื่อ path ไม่ชนกับเส้นทางอื่น และต้อง `--write` route inventory พร้อมตรวจ diff ว่าเปลี่ยนแค่ลำดับที่ตั้งใจ
- **เพิ่มเส้นทางใหม่:** เพิ่มในไฟล์ routes/ ของโดเมนนั้น (ใช้ `apiRouter` จาก `../core/router`, middleware จาก `../core/auth`/`../core/access`)
  — ไฟล์ routes ห้าม require ไฟล์ routes อื่น (จะลงทะเบียนเส้นทางของไฟล์นั้นก่อนตำแหน่งเดิม — เกิดจริงตอนแยก: route inventory จับได้) helper ที่ใช้ร่วมให้อยู่ใน services/
  — path ที่เจาะจงต้องอยู่ก่อน path ที่มี `:param` ในไฟล์เดียวกัน (เช่น `/users/sync-mapping` ก่อน `/users/:id`) — แล้ว `node tests/lib/route-inventory.js --write`
- ทิศทาง require: server.js → routes → services → core → db/lib (core/services/jobs/migrations ห้าม require routes หรือ server.js) — ย้ายเพิ่มด้วยสคริปต์ที่ใช้
  ตัวแยกวิเคราะห์ (espree): ชื่อที่โค้ดอ้างแต่ยังเป็น declaration ในไฟล์ต้นทาง = ต้องย้ายตาม/ย้ายก่อน (ไม่ใช่ส่งผ่านพารามิเตอร์)
- **ย้ายโค้ดแบบคำต่อคำเท่านั้น** (ไม่แก้ตรรกะในการย้าย) — server.js destructure ชื่อเดิมจากโมดูล โค้ดที่เหลือไม่ต้องแก้; ตัวแปร `let` ที่ถูกกำหนดค่าใหม่
  ห้าม export ตรงๆ (ค่าจะค้าง) — เก็บไว้ในโมดูลเดียวกับผู้ใช้ หรือเปลี่ยนเป็น object; Map/Set แชร์ได้ (object เดียวกัน)
- `core/env.js` ต้องเป็น require แรกของ server.js
  (ตัวดัก unhandledRejection/uncaughtException เรียก `captureError` แบบ lazy จาก core/errors)
- **ตาข่ายกันพัง (ต้องผ่านทุกครั้ง):** `tests/route-inventory.test.js` (348 เส้นทาง — app 9 + api 339: method + path + ชื่อ middleware + ลำดับ เทียบ fixture —
  ตั้งใจเพิ่ม/แก้ route → `node tests/lib/route-inventory.js --write` แล้วตรวจ diff), `tests/lint.test.js` (ESLint no-undef ฯลฯ — จับชื่อที่ลืม require),
  `tests/build.test.js` (ไล่ require ทุกชั้นต้องอยู่ในชุดที่ build คัดลอก + build ลงโฟลเดอร์ชั่วคราว), `tests/startup.test.js` (เริ่มระบบ + โหลดผลลัพธ์ build ใน process แยก)
  — middleware ที่สร้างจาก factory/ไลบรารีต้องมีชื่อ (`requireAction(page,action)`, loginIpLimiter/loginLimiter/apiLimiter) ให้ snapshot แยกได้
- ⚠️ ชุดทดสอบที่เลือกข้อมูลอ้างอิงด้วย `ORDER BY COUNT(*)` ต้องมีตัวเรียงลำดับรอง (เช่น `, hostype, distid`) และเลือกเฉพาะข้อมูลที่เงื่อนไขถัดไปหาเจอแน่
  — `add-kpi-auto-target.test.js` เคยเลือกประเภทหน่วยบริการแบบสุ่มเมื่อจำนวนเท่ากัน บนฐาน CI (116 แห่ง) บางครั้งได้ประเภทที่มีอำเภอเดียว → CI ล้มเป็นระยะ (แก้ 25 ต.ค. 2569)
  — ตรวจบนฐานว่างแบบ CI ได้ด้วย container ชั่วคราว (หัวข้อ 9.5) ก่อน push ทุกครั้งที่แก้ migration
- ESLint baseline พบบั๊กจริง: `POST /login` สาขา `thaid_otp` อ้าง `_thaidOtpMap` ที่ไม่เคยประกาศ (ส่งมา = 500) — แก้แล้ว (ว่างเสมอ = 401)

### Express Router Pattern
```javascript
// routes/<โดเมน>.js — apiRouter ตัวเดียวทั้งระบบ (core/router.js), server.js mount ที่ /khupskpi/api
const db = require('../db');
const { apiRouter } = require('../core/router');
const { authenticateToken } = require('../core/auth');

// ทุก endpoint ใช้ apiRouter ไม่ใช่ app
apiRouter.get('/endpoint', authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT ...', [params]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});
```

### Middleware ที่ต้องใช้
- `authenticateToken` — ทุก endpoint (ยกเว้น public)
- `isAdmin` — admin_ssj + super_admin
- `isAnyAdmin` — admin ทุกระดับ
- `isSuperAdmin` — super_admin เท่านั้น

### Role Constants (ห้ามสร้างใหม่)
```javascript
const ROLE_ADMIN_ALL = ['admin_hos','admin_sso','admin_cup','admin_ssj','super_admin'];
const ROLE_ADMIN_CENTRAL = ['admin_ssj','super_admin'];
const ROLE_ADMIN_LOCAL = ['admin_hos','admin_sso','admin_cup'];
const ROLE_SCOPE_DISTRICT = ['user_cup','admin_cup'];
```

### API Response Format
```javascript
// สำเร็จ
res.json({ success: true, data: rows });
res.json({ success: true, message: 'สำเร็จ', inserted: 5 });

// ผิดพลาด
res.status(400).json({ success: false, message: 'ข้อมูลไม่ครบ' });
res.status(500).json({ success: false, message: e.message });
```

### Dept Filtering (สำคัญมาก)
ทุก endpoint ที่ดึงข้อมูลตัวชี้วัดต้องกรอง dept_id ตาม role — **เช็ค role ผ่าน `ROLE_SCOPE_OWN_DEPT` ก่อนเสมอ**
(admin_cup/admin_hos/admin_sso เห็นทุก dept แม้บัญชีมี dept_id ติดอยู่ — ดู "Role-based Scoping" ในหัวข้อ 6):
```javascript
if (ROLE_SCOPE_OWN_DEPT.includes(user.role) && user.deptId != null) {
    whereClause = 'WHERE i.dept_id IN (?)';
    params.push(deptIdsOf(user)); // กลุ่มงานหลัก + กลุ่มงานเพิ่มเติม (22 พ.ย. 2569) — ห้าม push(user.deptId)
}
```
❌ ห้ามใช้ `if (user.role !== 'super_admin' && user.deptId != null)` — ตัวอย่างนี้เคยอยู่ในไฟล์นี้และเป็นต้นเหตุบั๊กสิทธิ์จริง
(`/indicators`, `/kpi-template` จำกัด admin ระดับพื้นที่ผิดๆ — แก้แล้ว 6 ต.ค. 2569)

### แสดงเฉพาะตัวชี้วัดที่เปิดใช้งาน (is_active = 1) — สำคัญ
ทุก endpoint ที่แสดงตัวชี้วัด/ผลงานให้ผู้ใช้ (dashboard, dropdown, กราฟ, รายงาน 4 แถบ + สถานะการบันทึก, dashboard-stats,
notifications/pending-kpi, kpi-setup-check, exportable-indicators/checkKpiChanges/performKpiExport) **ต้องกรองเฉพาะตัวชี้วัด
ที่เปิดใช้งาน** — ใช้ `i.is_active = 1` เมื่อ JOIN `kpi_indicators i` อยู่แล้ว หรือ helper `activeIndicatorSql('s.indicator_id')`
(subquery) กับ `kpi_summary`/`kpi_results` ที่ไม่ได้ JOIN — **กรองตอนอ่าน ห้ามลบ/ไม่สร้างแถวใน kpi_summary** (เปิดกลับต้อง
เห็นข้อมูลเดิมทันทีโดยไม่ต้อง refresh)
- `GET /indicators` ค่าเริ่มต้น active เท่านั้น — `?include_inactive=1` คืนทุกตัว (เฉพาะ role ที่มีสิทธิ์หน้า `kpi-manage`)
  ใช้ใน `kpi-manage` ผ่าน `authService.getIndicators(true)` เท่านั้น
- ข้อยกเว้น (แสดงทุกตัวโดยตั้งใจ — ผู้ใช้ยืนยันแล้ว): หน้าจัดการตัวชี้วัด, `/kpi-results/manage`, `/db-compare`,
  `/report-compare*`, `/admin/export-debug`, และประวัติ (`/kpi-replies`, notifications, audit logs, kpi-audit digest)
- Test: `api/tests/active-indicators.test.js`

### Auto-Migration Pattern
เพิ่ม migration ในบล็อกหลักของ `api/migrations/index.js` (ย้ายจาก section `✅ Auto-create tables` ของ server.js เมื่อ 25 ต.ค. 2569 — ระยะ 2;
migration ของตารางสำรองข้อมูลยังอยู่ใน server.js ใกล้ส่วนสำรองข้อมูล) — `require('./migrations')` เริ่มทำงานทันที, `migrationsReady` = promise ของบล็อกหลัก:
```javascript
try { await db.query('ALTER TABLE x ADD COLUMN y ...'); } catch (e) {}
```

## 4. Frontend Rules

### Component Pattern (Standalone)
```typescript
import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-example',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './example.html'
})
export class ExampleComponent implements OnInit {
  private authService = inject(AuthService);  // ใช้ inject() ไม่ใช่ constructor
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.loadData();
  }
}
```

### Template Directives
- ใช้ `*ngIf` / `*ngFor` (ยังไม่เปลี่ยนเป็น @if/@for)
- ใช้ `[(ngModel)]` สำหรับ two-way binding
- ใช้ `[ngClass]` สำหรับ conditional classes

### API Call Pattern
```typescript
this.authService.getKpiResults(filters).subscribe({
  next: (res) => {
    if (res.success) { /* ... */ }
    this.cdr.detectChanges();
  },
  error: (err) => {
    Swal.fire('ผิดพลาด', err.error?.message || 'เกิดข้อผิดพลาด', 'error');
  }
});
```

### SweetAlert2 Patterns
```typescript
// Loading
Swal.fire({ title: 'กำลังโหลด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

// Success (auto-close)
Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกเรียบร้อย', timer: 2000, showConfirmButton: false });

// Confirm
Swal.fire({
  title: 'ยืนยัน', icon: 'question',
  showCancelButton: true, confirmButtonColor: '#10b981',
  confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก'
}).then(r => { if (r.isConfirmed) { /* ... */ } });
```

### เพิ่ม Route ใหม่
1. สร้าง component ใน `frontend/src/app/[name]/`
2. เพิ่ม import + route ใน `app.routes.ts`
3. เพิ่มเมนูใน `layout.html` (ทั้ง mobile + desktop sidebar)
- ⚠️ initial bundle ติดงบ error 5 MB (`angular.json`) — หน้าที่ใหญ่และใช้ไม่บ่อยให้ใช้ `loadComponent: () => import(...)` (lazy) แทน import ตรง
  (help, help-public, changelog, sop เป็น lazy ตั้งแต่ 7 พ.ย. 2569 — เดิม 5.00 MB build ล้ม หลังแยก 3.43 MB)

## 5. Database Rules

### Table Relationships
```
kpi_indicators.dept_id → departments.id (FK, INT, ON DELETE SET NULL)
kpi_indicators.main_indicator_id → kpi_main_indicators.id (FK, INT, ON DELETE SET NULL)
kpi_main_indicators.yut_id → main_yut.id (FK, ON DELETE SET NULL)
kpi_results.indicator_id → kpi_indicators.id (FK)
kpi_results.user_id → users.id (FK, ON DELETE RESTRICT — ลบผู้ใช้ที่มีผลงานไม่ได้; เดิม CASCADE ดูหัวข้อ 9.4)
users.dept_id → departments.id (FK)
```

### Column Type Rules
- FK columns ต้องเป็น `INT` (ไม่ใช่ VARCHAR)
- hospcode = `VARCHAR(20)`
- year_bh = `VARCHAR(10)` (ปี พ.ศ. เช่น "2569")
- actual_value, target_value = `VARCHAR(100)` (รองรับทั้งตัวเลขและข้อความ)
- is_active = `TINYINT(1)` (0 หรือ 1)

### chospital Table
- ใช้ `h.distid` (pre-computed) แทน `CONCAT(h.provcode, h.distcode)` เสมอ
- hostype: '05'=รพ.ศูนย์, '06'=รพ.ทั่วไป, '07'=รพ.ชุมชน, '18'=รพ.สต. (ดูทั้งหมดในตาราง `chostype`)
- ตาราง `chostype` (hostypecode, hostypename) — ประเภทสถานบริการ, auto-migrate + seed data

### Performance
- ตาราง `kpi_summary` เป็น Materialized View สำหรับ Chart + Report (ทั้ง 4 แถบ)
- อัปเดตด้วย `POST /refresh-summary` — **batch by indicator_id** (ทีละ 50 indicators ป้องกัน timeout)
- **อัปเดตอัตโนมัติทันที (23 ต.ค. 2569):** `scheduleSummaryRefresh(pairs)` (server.js) = คิวต่อคู่ `indicator_id|year_bh` แบบ fire-and-forget
  (คู่เดียวกันไม่รันซ้อน มีการบันทึกระหว่างรัน → รันซ้ำอีกรอบ) เรียกหลัง commit ของ `/update-kpi` ทุกโหมด, approve/reject/unlock/unlock-all/
  appeal-*/reply-kpi/notifications mark-read (สถานะ Resubmit), `/dynamic-data` sync, ข้อย่อย/กิจกรรม (`refreshSummaryAfterSubSave` = ชื่อเดิมของคิวเดียวกัน),
  PUT `/indicators` ที่วิธีคำนวณเปลี่ยน (await) — **endpoint ใหม่ที่แก้ `kpi_results` ต้องเรียกด้วยเสมอ**
  - refresh รันบน connection แยกระดับ READ COMMITTED (`refreshSummaryPairIsolated` — INSERT…SELECT ไม่ถือ shared lock แถวผลงาน ไม่บล็อกการบันทึก) + ลองใหม่เมื่อ deadlock/ชนคีย์
  - `withSummaryLock()` = ล็อคระดับแอป ให้งานลบ-สร้าง summary ทำทีละงาน: คิวอัตโนมัติ, `/refresh-summary/prepare|batch|finalize`, `/kpi-results/bulk-delete`,
    `/kpi-results/manage/bulk-delete` — `/refresh-summary/batch` ลบแถวของตัวชี้วัดชุดนั้นก่อน INSERT เสมอ (เดิมพึ่ง prepare — การอัปเดตอัตโนมัติระหว่างนั้นทำให้ชน `uk_ind_year_hos`)
  - `summaryRefreshIdle()` (export) รอคิวว่าง — ใช้ในชุดทดสอบ | ไม่ครอบคลุม: `/bulk-add-kpi` (เพิ่มเฉพาะเป้าหมาย ไม่มีผลกับ summary), `/clear-kpi-data` | Test: `api/tests/summary-auto-refresh.test.js`
- เก็บเฉพาะข้อมูลที่มีผลงานจริง (HAVING actual_value ไม่ว่าง — **ค่า 0 นับเป็นผลงาน** ตั้งแต่ 24 ต.ค. 2569 เช่น ไม่มีผู้เสียชีวิต = 0 ราย; เดิมตัดคู่ที่มีแต่ 0 ออกทำให้หายจากรายงาน)
- ใช้ composite index: `(indicator_id, year_bh, hospcode)`
- มี `dept_id` + `distid` สำหรับ role-based filtering โดยไม่ต้อง JOIN ตารางอื่น
- Report endpoints ทั้ง 4 (`/report/by-indicator`, `/report/by-hospital`, `/report/by-district`, `/report/by-year`) ดึงจาก `kpi_summary` ไม่ใช่ `kpi_results`
  — by-indicator `target_value` = **SUM เป้าหมายตัวเลขของทุกหน่วยบริการ** (27 พ.ย. 2569 — เดิม MAX, ค่าเดิมอยู่ใน `target_max`)
    **ยกเว้นตัวชี้วัดร้อยละ** (9 ธ.ค. 2569 — ผู้ใช้สั่ง: ชื่อขึ้นต้น "ร้อยละ" หรือ unit % / ร้อยละ = `PCT_IND` ใน routes/reports.js) `target_mode = 'units'`: เป้าหมายรวม = หน่วยบริการที่มีเป้าหมาย, ผลงานรวม = หน่วยบริการที่ผ่านเกณฑ์, ร้อยละ = ผ่าน ÷ มีเป้าหมาย (เดิม 34 แห่ง × 100 = 3400) — หน้าจอป้าย `data-unit="units"` "แห่ง", Excel คอลัมน์ "วิธีนับเป้าหมาย/ผลงาน" | แถบรายหน่วยบริการ/อำเภอ/ปีงบยังรวมยอดแบบเดิม ลำดับคอลัมน์ เป้าหมาย → ผลงานรวม → %สำเร็จ → รพ. → เดือน (= ลำดับ Excel) | Test: `report-by-indicator-target.test.js`

### Shared State (AuthService BehaviorSubjects)
Layout + Dashboard สื่อสารผ่าน `AuthService` BehaviorSubjects:
- `unreadCount$` — นับแจ้งเตือนที่ยังไม่อ่าน
- `pendingStats$` — นับ KPI ที่รอตรวจสอบ (deptCount, hosCount, indicatorCount)
- `focusMode$` — โหมดเต็มพื้นที่ (true = ซ่อน sidebar อัตโนมัติ)
  - Setter: `authService.setFocusMode(true|false)`
  - Dashboard call ตอนเข้า `toggleEditMode()` / `toggleDeleteMode()` + reset ใน `ngOnDestroy`
  - **ออกจากโหมดลบต้องผ่าน `exitDeleteMode()` เสมอ** (ลบสำเร็จ / สลับไปโหมดตรวจสอบ) — คืน `setFocusMode(isEditing)` ด้วย
    ⚠️ เดิมตั้ง `isDeleteMode = false` ตรงๆ หลังลบสำเร็จ → focus mode ค้าง เมนูข้างเปิดไม่ได้จนกว่าจะรีเฟรช (แก้ 30 ต.ค. 2569 — มี spec)
  - Layout subscribe → ปิด **desktop** sidebar (`isSidebarOpen`/`isSidebarCollapsed`) + จำค่าเดิมใน
    `_prevSidebarOpen`/`_prevSidebarCollapsed` → คืนเมื่อออก focus mode — **ไม่แตะ `isMobileMenuOpen`
    (เมนู slide มือถือ) เด็ดขาด** ตัวแปรแยกกันโดยตั้งใจ กันเมนู slide เปิดเอง/ปิดค้างไม่ตรงกับที่ผู้ใช้กดปุ่ม
    แฮมเบอร์เกอร์จริงตอน exit focus mode บนจอมือถือ

### Dashboard Table Frozen Columns
4 คอลัมน์ซ้ายติด sticky (frozen) — ไม่มีคอลัมน์ "หน่วยงาน" และ "อำเภอ" แยก (รวมเข้า cells อื่น):
- `.col-1` — หมวดหมู่หลัก (180px, left:0)
- `.col-2` — ชื่อตัวชี้วัด (280px, left:180) content:
  - [สถานะ][ปีงบฯ][type badges R9/MOPH/SSJ/RMW][ตัวชี้วัดของ]
  - [ชื่อ KPI][🏢 หน่วยงาน badge slate][📈 ดูแนวโน้ม inline]
- `.col-3` — จัดการ (64px, left:460) — action icons แนวตั้ง (approve/reject/unlock/form/sub-indicator)
- `.col-4` — หน่วยบริการ (220px, left:524) content:
  - บรรทัด 1: [ชื่อ รพ.][ตัวย่อประเภท cyan เช่น รพช./รพ.สต./สสอ.]
  - บรรทัด 2: [📍 อำเภอ สีเทา text-[10px]]
  - มี shadow separator ขอบขวา
CSS: `dashboard.css` — ใช้ `position: sticky; z-index: 20;` สำหรับ td frozen, `z-index: 40` สำหรับ th frozen

### Evaluation Mode & Required Off Types (ขอบเขตหน่วยบริการของตัวชี้วัด)
- 2 คอลัมน์ใน `kpi_indicators`:
  - `evaluation_mode` VARCHAR(20) — `'any_one'` (เฉพาะบางประเภท) | `'all_required'` (ทุกประเภทบังคับ)
  - `required_off_types` TEXT — JSON array ของ hostypecode เช่น `["05","06","07"]`
- CRUD `/indicators` POST/PUT รับ 2 ฟิวล์ + helper `normalizeOffTypes()` / `normalizeEvalMode()` sanitize
- UI: `kpi-manage` modal section "เกณฑ์การประเมิน" — radio โหมด + multi-select hostype
- Dashboard filter `indicator_off_type`: SQL `(i.evaluation_mode='all_required' OR i.required_off_types LIKE '%"CODE"%')`
- Dashboard badge: `evaluation_mode='all_required'` → "ทุกประเภท" (purple) | `'any_one'` + codes → ชื่อประเภท (cyan)

### ตัวชี้วัดรายปีงบ (30 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตัวชี้วัดตามปีงบเหมือน KHD report_fiscal_year_config)
- ผู้ใช้เลือก: ตารางค่ารายปีคู่ตารางเดิม, แยกครบตาม KHD, มีผลทั้งระบบ, ตั้งต้นจากค่าปัจจุบัน + ปุ่มดึงจาก KHD, ไม่มีแถวของปี = ไม่อยู่ในปีงบ, upload_excel ของ KHD = เทียบ + แนะนำปิดส่งออก
- `kpi_indicators` = ข้อมูลหลัก (ชื่อ, table_process, สูตร, กลุ่มงาน, ประเภทหน่วยบริการ) + ค่าตั้งต้น + `fy_scoped` | `kpi_indicator_fiscal_year` (indicator_id, fiscal_year UNIQUE) = is_active, criterion, target_condition, target_percentage, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, yut, main_yut, main_indicator_id, weight, khd_synced_at (NULL = ค่าหลัก)
  + `kpi_fiscal_years` (ทะเบียน 2400–3100) + **VIEW `kpi_indicators_fy`** (ALGORITHM=MERGE; คอลัมน์เดิมทุกตัว + fiscal_year, in_year, has_fy_row, ค่าเฉพาะรายปี) — สร้างใหม่เฉพาะเมื่อคอลัมน์ของ kpi_indicators เปลี่ยน (`rebuildIndicatorFyView` ท้ายบล็อก migration)
- กฎ is_active: มีแถวของปี = ค่าแถว | fy_scoped = 1 ไม่มีแถว = 0 (ไม่อยู่ในปีงบ) | fy_scoped = 0 (ยังไม่แยกปี) = ค่าหลักทุกปี
- **ทุกคิวรีที่มีปีงบต้องใช้ `JOIN kpi_indicators_fy i ON i.id = x.indicator_id AND i.fiscal_year = x.year_bh`** (หรือ `i.fiscal_year = ?`), `activeIndicatorSql(col, yearExpr)` / `targetCondOf(alias)` / `addItypeFilter(…, yearExpr)` — ห้าม JOIN kpi_indicators ตรงเมื่อมีปี (จะอ่านค่าผิดปี)
- `services/indicator-fy.js`: upsertIndicatorYear / ensureIndicatorInYear (ตัวที่ยังไม่แยกปี = ตั้งต้นปีที่มีข้อมูลก่อน) / removeIndicatorsFromYear (มีผลงาน = blocked) / copyYear / syncIndicatorYears / seedIndicatorFiscalYears (khd_fiscal_year ∪ ปีใน kpi_results/summary ไม่มี = ปีงบปัจจุบัน) ผ่าน **`seedIndicatorYearsOnce()` = เฉพาะ NODE_ENV=production** (ครั้งเดียวตอน deploy, system_settings `indicator_fy_seeded`)
  — ⚠️ dev server (nodemon :3700) ใช้ฐานจริงและรีสตาร์ตเองเมื่อแก้โค้ด: เดิมตั้งต้นทุก NODE_ENV ที่ไม่ใช่ test → ตั้งต้นบนฐานจริงก่อน deploy (30 พ.ย. 2569 — ล้างแล้วด้วยความเห็นชอบผู้ใช้ สำรองที่ backups/indicator-fy-reset-2569-11-30.json) **migration ใหม่ที่เขียนข้อมูลครั้งเดียวต้องจำกัดที่ production แบบเดียวกัน**
- เส้นทาง: GET /indicators?year_bh (+in_year, fy_years), GET /kpi-template?year_bh&include_not_in_year, GET /exportable-indicators?year_bh, PUT /indicators/:id + toggle-active รับ `fiscal_year` (ค่ารายปีลงแถวปี ตารางหลักคงเดิม), POST /indicator-years/copy, /indicator-years/:year/members, /indicators/apply-khd-year
  — setup_* ของ /update-kpi ทำให้ตัวชี้วัดเข้าปีงบ (bulk-add-kpi เฉพาะตัวในปีงบ) | ช่อง khd_fiscal_year ของตัวที่แยกปีแล้ว = เพิ่ม/เอาออกแถวรายปี
- KHD: `services/khd-year-fields.js` (compareKhdYearFields/khdYearUpdate — main_yut_id ของ KHD แปลงผ่านชื่อใน main_yut ของ KHD แล้วตัวจับคู่ yut) — GET /report-compare ใช้ค่าของปีที่เทียบ, หัวข้อ in_year/weight/extra_types/yut/upload; ตัวที่ in_year = 0 และ KHD ไม่มี = ไม่นับ (local_other_years); apply-khd-criteria/types/org เขียนแถวของปีงบ (ตัวที่แยกปีแล้ว); ส่ง KHD (`khdExportableTables(names, yearBh)`) ใช้สถานะของปีที่ส่ง
- หน้าจอ: kpi-manage เลือก `#indicator-year` (= ปีที่เทียบ KHD) ชิป `#filter-in-year` ปุ่ม `#btn-copy-indicator-year` / `#btn-apply-khd-year`; `IndicatorMetaService.setYear()`; dashboard/kpi-setup ป้าย `data-badge="not-in-year"`
- ⚠️ แก้โค้ดผ่าน shell ระวังเครื่องหมาย `\` และ backtick หาย (เคยทำ regex ปีงบเพี้ยน)
- Test: `api/tests/indicator-fiscal-year.test.js`, `khd-year-fields.test.js`, `kpi-manage.spec.ts`, `khd-diff.spec.ts`

### เป้าหมาย (target_percentage) vs เกณฑ์ (criterion) — คนละความหมาย, ห้ามสลับกันใช้
- 2 คอลัมน์ใน `kpi_indicators` ที่ดูคล้ายกันแต่ใช้งานคนละจุด:
  - `target_percentage` VARCHAR(50) — **"เป้าหมาย"** ค่าเริ่มต้นที่ copy เข้า `kpi_results.target_value`
    (per หน่วยบริการ/เดือน/ปีงบ) ตอนตั้งค่าปีงบใหม่ (kpi-setup) หรือเพิ่ม KPI ให้หน่วยบริการ (Dashboard "Add KPI") —
    copy-then-diverge ครั้งเดียว ไม่มีความเชื่อมโยงกลับมาอีก
  - `criterion` VARCHAR(50) — **"เกณฑ์"** จับคู่กับ `target_condition` (GTE/LTE/EQ) ใช้เทียบ "เกณฑ์ต่างกัน" กับ KHD
    (`GET /report-compare`) และแสดงผลผ่าน `criteriaText` pipe ทั่วทั้งระบบ (dashboard, report, form-builder,
    export-kpi, kpi-setup)
- **หน่วยนับผลงาน `unit` VARCHAR(50) (13 พ.ย. 2569 — ไม่บังคับ):** ช่อง `#indicator-unit` ในกล่องเป้าหมาย (datalist `UNIT_OPTIONS` + พิมพ์เอง) บันทึกผ่าน `saveHierarchyFields()` (`normalizeUnit()` ≤ 50, ว่าง = NULL, ไม่ส่ง = ไม่เปลี่ยน)
  — `GET /kpi-results` คืน `MIN(i.unit)`, ป้าย "หน่วย" ใน dashboard col-2 + kpi-manage (ป้ายเป้าหมายแสดงหน่วยแทน %) — **ไม่ใช้คำนวณ** | Test: `api/tests/indicator-unit.test.js`, `kpi-manage.spec.ts`
- Modal เพิ่ม/แก้ไขตัวชี้วัดมี 2 กล่องแยกกันชัดเจน: "เป้าหมาย (ค่าเริ่มต้น)" (emerald, ผูก `target_percentage`)
  กับ "เกณฑ์" (amber, ผูก `criterion` + `target_condition`)
- Migrate มาจาก conflation เดิม (ก่อนหน้านี้ทั้งสองใช้ `target_percentage` ตัวเดียวปนกัน) — มี backfill one-time
  ตอน deploy (`UPDATE kpi_indicators SET criterion = target_percentage WHERE criterion IS NULL`) กัน KHD-compare
  ของตัวชี้วัดเดิมพังตอน deploy ครั้งแรก
- CRUD `/indicators` POST/PUT/`bulk-import` รับทั้ง 2 ฟิลด์อิสระต่อกัน — audit-log diff message แยก "เป้าหมาย"
  กับ "เกณฑ์" คนละบรรทัด

### รูปแบบการกรอก เกณฑ์ / เป้าหมาย / ผลงาน (value_format — 17 ธ.ค. 2569 ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: ตั้งแยกทีละช่อง, ชนิด ตัวเลข (เดิม) / มี-ไม่มี / ผ่าน-ไม่ผ่าน / ใช่-ไม่ใช่ / ตัวเลือกกำหนดเอง, ผู้ดูแลกำหนดค่าที่นับว่าผ่าน (ไม่ขึ้นกับเป้าหมาย), ตัดสินจากเดือนล่าสุดหรือมีเดือนใดผ่าน (ต่อตัวชี้วัด),
  ร้อยละ 100/0, รายงานนับจำนวนหน่วยบริการ (ยังไม่กรอก = ไม่ผ่าน), เก็บ/ส่งออกเป็นข้อความที่เลือก, ครอบคลุมตัวชี้วัดหลัก + kpi-setup + ข้อย่อย/กิจกรรม (ข้อย่อยตัวเลือกขึ้นระดับบน = ผ่าน 100 / ไม่ผ่าน 0)
- เก็บ `value_format` TEXT JSON `{criterion?,target?,result?:{type,options,pass},decide}` ใน kpi_indicators / kpi_sub_indicators / kpi_sub_activities (NULL = ตัวเลขทุกช่อง) + `kpi_indicators.result_choice` (สร้างตอนบันทึก — ใช้ใน SQL รายงาน)
- **กฎกลาง 2 สำเนา:** `api/kpi-value-format.js` = `frontend/src/app/shared/kpi-value-format.ts` + fixture `api/tests/fixtures/value-format-cases.json` = `shared/kpi-value-format.cases.json` (jest บังคับตรงกัน) — normalizeValueFormat/evaluateChoiceResult/choiceScore
- backend `services/value-format.js`: `checkValueFormatInput()` (POST/PUT indicators, sub-indicators, sub-activities → 400 `INVALID_VALUE_FORMAT`; ไม่ส่ง = คงเดิม) ปฏิเสธผลงานตัวเลือกร่วมกับ result_formula / is_cumulative / result_manual / pct_manual / quarter month_sum|avg, เป้าหมายตัวเลือก + target_monthly cumulative, ค่าเป้าหมาย/เกณฑ์ตั้งต้นนอกตัวเลือก
  | บันทึกค่า (`/update-kpi` ทุกโหมด, `/hierarchy-results/save`, `/sub-results/upsert`) ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก → 400 `VALUE_NOT_IN_OPTIONS` (ค่าเดิมส่งกลับได้) | setup_* ล้างเดือนของผลงานตัวเลือกเป็นค่าว่าง
  | `applyChoiceToSummary()` เขียน `kpi_summary.manual_pct` = '100'/'0' หลัง applyManualToSummary (refreshSummaryPairs + finalize) → targetHasSql/targetPassSql นับผ่านเองโดยไม่แก้ SQL | `reportPairsSql` คู่ที่ยังไม่บันทึก = '0' | `PCT_IND` รวม result_choice (units mode)
  | `kpi-rollup` `leafValue()` (node.passValues) | `loadSubAggregates` ถือว่าหลักที่ผลงานเป็นตัวเลือก = 'manual'
- frontend: `shared/value-format-editor.ts` (kpi-manage `#indicator-value-format` / `#sub-value-format` / `#act-value-format`), dashboard `vfOf()/choiceOpts()/choiceResultOf()` แคชที่แถว (`_vf/_vfo`, ข้อย่อย `_vfc`) select class `choice-select`,
  Excel `EditPerms.valueInvalid` (`isChoiceValueInvalid`) + `planSubImport` นับ `invalid`, kpi-setup `_targetOpts` / `isChoiceResult()`, criteria-text pipe เกณฑ์ข้อความไม่มี %
- Test: `api/tests/kpi-value-format.test.js`, `value-format.test.js`, `kpi-rollup.test.js` (tree), `shared/kpi-value-format.spec.ts`, `shared/value-format-ui.spec.ts`

### เงื่อนไขเป้าหมาย (target_condition ≥ > ≤ < =) — ร้อยละและผ่านเกณฑ์ (เพิ่ม 22 ต.ค. 2569)
- `kpi_indicators.target_condition` (GTE/GT/LTE/LT/EQ — ว่าง = GTE) ใช้เทียบ**ผลงานกับเป้าหมายของแต่ละหน่วยบริการ** (และเทียบเกณฑ์กับ KHD เหมือนเดิม)
  — ก่อนหน้านี้ไม่เคยถูกใช้คำนวณเลย (ร้อยละ = ผลงาน ÷ เป้าหมาย, ผ่าน = ผลงาน ≥ เป้าหมาย เสมอ) และ `GET /kpi-results` ไม่ได้ส่งฟิลด์นี้มา
- กฎกลาง 2 สำเนาต้องตรงกัน: `api/kpi-target.js` = `frontend/src/app/shared/kpi-target.ts` + fixture ร่วม `api/tests/fixtures/target-cases.json` = `shared/kpi-target.cases.json`
  (jest บังคับตรงกัน) — `evaluateTarget(actual, target, cond)` → `{ pct, pass }`: GTE/GT = ผลงาน ÷ เป้าหมาย × 100 | LTE/LT = **ไม่เกินเป้าหมาย (ผลงาน ≤ เป้าหมาย) = 100**, เกินเป้าหมาย = เป้าหมาย ÷ ผลงาน × 100
  (30 ต.ค. 2569 ผู้ใช้สั่ง — เดิมไม่มีเพดาน ผลงาน 4 เป้าหมาย 8 = 200%; ใช้ทั้ง ≤ และ < — < ผลงานเท่าเป้าพอดี = 100% แต่ไม่ผ่าน) | EQ = ค่าน้อย ÷ ค่ามาก × 100 — `hasTarget()`: GTE/GT ต้อง > 0 (เดิม), LTE/LT/EQ ≥ 0 — ข้อความตรงกัน = 100/ผ่าน (เดิม) — ผู้ใช้เลือกสูตรร้อยละเอง
- ฝั่ง SQL (kpi_summary): `targetHasSql(tCol, condExpr)` / `targetPassSql(aCol, tCol, condExpr)` (server.js ถัดจาก `activeIndicatorSql`) ใช้ทุกจุดที่นับผ่าน —
  `/dashboard-stats` (การ์ด + อันดับ), `/report/by-indicator|by-hospital|by-district|by-year`, `/report/chart-stats` (`CHART_METRICS_SQL`/`CHART_MONTHLY_SQL`)
  — condExpr = `i.target_condition` เมื่อ JOIN แล้ว ไม่งั้น `targetCondOf('s')` (subquery) → แก้เงื่อนไขแล้วมีผลทันทีไม่ต้อง refresh summary
  — **ห้ามเขียน `last_actual >= target_value` ใหม่อีก** และผลงานที่เป็นข้อความต้องไม่ผ่าน ≤ (CAST ข้อความ = 0 — ตรวจ REGEXP ใน helper แล้ว)
- Frontend: dashboard `calcPercent()`/`isTargetMet()`/`hierPct(row, cond)` (แถวลูกใช้เงื่อนไขของหลัก)/ค่าเฉลี่ยข้อย่อย, สัญลักษณ์หน้าเป้าหมาย `conditionSymbol()`,
  `criteriaText` pipe ใช้ `CONDITION_SYMBOL` — kpi-manage: dropdown 5 ค่า + `conditionHelp`, **"วิธีคิดผลงาน"** (`resultMethodOf()`/`applyResultMethod()` —
  ทางลัดของ `is_cumulative` + `result_formula` เดิม: ล่าสุด/สะสม/AVG(ALL)/MAX(ALL)/MIN(ALL)/สูตรเอง ไม่มีคอลัมน์ใหม่) — `/indicators` POST/PUT/bulk-import ผ่าน `normTargetCondition()`
- Test: `api/tests/kpi-target.test.js`, `api/tests/target-condition.test.js`, `shared/kpi-target.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### รหัสของตัวชี้วัดสร้างอัตโนมัติ (เพิ่ม 11 ต.ค. 2569)
- ผู้ใช้ไม่ต้องคิดรหัสเองตอนเพิ่มตัวชี้วัด — `suggestIndicatorCodes(conn, deptId)` (server.js) คืน
  `table_process = kpi_<key>_<ลำดับ 3 หลัก>` โดย `<key>` = `departments.dept_code` ตัวพิมพ์เล็กถ้าเข้า `/^[a-z][a-z0-9]{0,9}$/` (ncd, ems, dh)
  ไม่งั้น `d<id 2 หลัก>` (dept_code ส่วนใหญ่เป็นภาษาไทย), ไม่เลือกหน่วยงาน = `gen` — ลำดับ = ค่าสูงสุดของ prefix เดียวกัน + 1
  และ `kpi_indicators_code` = table_process แบบขีดกลาง (ตามรูปแบบข้อมูลเดิม)
- `GET /indicators/suggest-code?dept_id=` (requireAction kpi-manage/add) ใช้แสดงตัวอย่างใน modal เท่านั้น — **รหัสจริงสร้างที่
  `POST /indicators`** เมื่อ `table_process` ว่าง (frontend ส่งค่าว่างเมื่ออยู่โหมดอัตโนมัติ `codeAuto` กันลำดับชนกันระหว่างผู้ใช้ 2 คน)
  response คืน `table_process` + `kpi_indicators_code` ที่ใช้จริง — กรอกเองมา = ใช้ค่าที่กรอก ไม่ทับ
- `kpi_indicators_id` ("รหัสอ้างอิง") **ไม่สร้างให้** — ข้อมูลจริงคือเลขรายงานของ KHD (ตรงกับ `khd_report_id` 134/174 ตัว) ใช้เฉพาะตัวที่มาจาก KHD
- PUT `/indicators/:id` ตรวจรูปแบบ table_process **เฉพาะเมื่อเปลี่ยนค่า** (12 พ.ย. 2569 — ข้อมูลเดิมบางตัวมีขีดกลาง เช่น `kpi-main-2568-1901` เดิมแก้ไขตัวชี้วัดนั้นไม่ได้เลย = 400 บน production) — Test: `api/tests/indicator-legacy-tp.test.js`
- ชื่อตารางซ้ำ = **เตือนเฉยๆ ไม่บล็อก** (`tableProcessDuplicateName` ใน kpi-manage.ts) — มีข้อมูลเดิมที่ใช้ตารางร่วมกันโดยตั้งใจ (คัดลอกข้ามปี)
  และปุ่ม "คัดลอก" คงรหัสของตัวต้นทางไว้ (ไม่เข้าโหมดอัตโนมัติ)
- Test: `api/tests/indicator-codes-scope.test.js`, `kpi-manage.spec.ts`

### เพิ่มตัวชี้วัดให้หน่วยบริการ — ปลายทางอัตโนมัติจากประเภทหน่วยบริการที่ตั้งไว้ (11 ต.ค. 2569, ปรับ 19 ต.ค. 2569)
- กฎเดียว 2 สำเนาที่ต้องตรงกัน: `indicatorTypeSetting()` / `indicatorAllowsHostype()` ใน `api/server.js` กับ
  `frontend/src/app/shared/indicator-scope.ts` — `'types'` = any_one + มีรายการ → เฉพาะประเภทนั้น | `'all'` = all_required → ทุกประเภท |
  **`'unset'`** (evaluation_mode ว่าง / any_one ไม่มีรายการ / JSON เสีย) → **เพิ่มให้หน่วยบริการไม่ได้** (เดิม = ทุกประเภท; ผู้ใช้สั่งให้บังคับตั้งค่าก่อน)
- **ไม่มีการเลือกหน่วยบริการใน modal แล้ว** (ผู้ใช้สั่ง 19 ต.ค. 2569): `resolveAddKpiTargets(ind, hospitals, { districts, singleUnit })` หาปลายทางต่อตัวชี้วัด
  จาก `GET /hospitals` (ขอบเขตตามบทบาท) ∩ อำเภอที่เลือก (ไม่บังคับ) — หลายแห่ง: `autoTargetHostypes()` (all_required = `AUTO_ALL_HOSTYPES`
  05/06/07/18 ชุดเดียวกับ `ALL_BULK_HOSTYPES` — ผู้ใช้เลือกแบบนี้) | หน่วยเดียวของผู้ใช้เอง (ผู้ใช้ทั่วไป/admin_hos/admin_sso, `addKpiSingleUnit`):
  `indicatorAllowsHostype` (all_required ได้ทุกประเภท — สสอ./สสจ. ยังเพิ่มให้หน่วยตัวเองได้)
- **ตัวกรองของหน้าต่าง (11 พ.ย. 2569 — ผู้ใช้สั่ง):** เปิดหน้าต่างแล้ว `applyDashboardFiltersToAddKpi()` นำตัวกรองหน้าบันทึกผลงานมาใช้ (ชื่อตัวชี้วัด, หมวดหมู่, ประเภทหน่วยบริการ, ตัวชี้วัดของ, ประเภทตัวชี้วัด;
  หน่วยงานแปลงชื่อ → id ใน `syncAddKpiDeptsFromDashboard()` หลังโหลดรายการหน่วยงาน) + ตัวกรองเพิ่ม `#add-kpi-extra-filters`: สถานะ (`addKpiStatus` ค่าตั้งต้น เปิดใช้งาน),
  ประเภทหน่วยบริการ (`addKpiSelHosTypes` **จำกัดหน่วยบริการปลายทาง** — เฉพาะเพิ่มให้หลายแห่ง), ชื่อตัวชี้วัด, ตัวชี้วัดของ (`indicatorOfTypes()` ความหมายเดียวกับตัวกรองตารางหลัก: all_required = ทุกประเภท),
  ประเภทตัวชี้วัด (ITYPE_KEYS 6 ประเภท), ปุ่มล้างตัวกรอง — `GET /kpi-template` คืนธงประเภท + is_active และ `?include_inactive=1` เฉพาะ role ที่เข้าหน้า kpi-manage ได้ (kpi-setup ไม่ส่ง = เปิดใช้งานเท่านั้น)
  — Test: `api/tests/kpi-template-filters.test.js`, `dashboard.spec.ts`
- **หน่วยบริการที่เพิ่มแล้ว + ป้ายสรุปกดกรอง (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `GET /kpi-template/added?year_bh=` (routes/dashboard.js) คืน `{ [indicator_id]: hospcode[] }` = คู่ที่มีแถวใน kpi_results (ความหมายเดียวกับ "มีอยู่แล้ว" ของ setup_insert_new)
  ขอบเขตเดียวกับ GET /hospitals + ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน — `loadAddKpiList()` โหลดคู่กับแม่แบบ (โหลดใหม่เมื่อเปลี่ยนปีงบ, ล้มเหลว = ใช้ kpiData) → `buildAddKpiList()` แถวมี `_added`/`_addedTitle` (tooltip แยกประเภท)/`_state`
  ('existing' | 'new' | 'unset' | 'notarget') และ **`_targets` = ปลายทางที่ยังไม่มีเท่านั้น** (เพิ่มครบแล้ว = existing เลือกไม่ได้) — `newKpiList` รวมตัวที่มีอยู่แล้วด้วย (เดิมหน่วยเดียวซ่อนไป) กรองด้วย `addKpiListFilter` (ค่าตั้งต้น 'missing')
  ผ่านป้าย `#add-kpi-state-chips` | **กล่องไม่พบข้อมูลของการค้นหา:** `finishSearchStatusSwal()` นับถอยหลังแล้วเรียก `showNoDataAlert()` (ไม่ปิดเอง) ปุ่ม "ปิด" + "เพิ่มข้อมูลตัวชี้วัดนี้…" (`canAddFromNoData` = มีตัวกรองชื่อตัวชี้วัด/คำค้น + เปิดหน้าต่างเพิ่มได้)
  → `openAddModalFromSearch()` เลือกรายการที่แสดงให้ (`_addKpiSelectFiltered`) — ตัวนับถอยหลังตรวจ `isSearchStatusSwalOpen()` (popup มี `data-kpi-search-status`) ก่อนเขียน/ปิดทุกครั้ง
  (⚠️ เดิมกล่องไม่พบข้อมูลเปิดทับแล้วถูกตัวนับถอยหลังเขียนเนื้อหาทับ/ปิดใน 5 วินาที) — Test: `api/tests/kpi-template-added.test.js`, `dashboard.spec.ts`
- Dashboard (`dashboard.ts`): แถวมี `_setting`/`_autoTypes`/`_targets`, ติ๊กได้เมื่อ `isAddKpiSelectable()` (ตั้งค่าแล้ว + มีปลายทาง), unset มีปุ่ม
  "ไปตั้งค่า" (`canSetupIndicatorType` = page kpi-manage + action edit) → `/kpi-manage?editIndicator=<id>` → `openPendingIndicatorEdit()` เปิด modal
  แก้ไข + เลื่อนไป `#indicator-eval-mode` | บันทึก `buildAddKpiBatches()` ชุดละ ≤ 30 หน่วยบริการ (แถวระบุ `hospcode`) — โหลดตารางใหม่**หลัง**ปิดสรุปผล
  (เดิมกล่อง "ไม่พบข้อมูล" ของ `loadKpiData()` ทับสรุปผล)
- Backend เป็นด่านจริง: `/update-kpi` โหมด `setup_insert_new` เป็นสาขาแยก**ก่อน**ลูปล็อค/คงค่าเดิมรายคู่ — ตรวจขอบเขตปลายทาง (ROLE_SCOPE_HOSPCODE/
  DISTRICT → 403, เดิมไม่ตรวจ), ตรวจ "มีอยู่แล้ว" query เดียว (คู่ที่ล็อค = ข้าม ไม่ล้มทั้งคำขอ), นับ `skipped` / `skipped_type` / `skipped_unset`,
  INSERT bulk — ผู้ดูแลที่ทุกแถวมี hospcode ไม่ต้องส่ง `targetHospcode` | `GET /kpi-template` = active + หมวดหมู่หลัก/หน่วยงานไม่ถูกปิด + `hostype_setting`
  (ROLE_SCOPE_HOSPCODE ซ่อน any_one ที่ไม่ตรงประเภท แต่**คงแถว unset** ให้เห็นว่าต้องตั้งค่า) — kpi-setup ใช้โหมดเดียวกัน (ข้าม unset ด้วย)
- ⚠️ โหมดอื่นของ `/update-kpi` ไม่ได้ใช้กฎนี้ | `/bulk-add-kpi` (+ preview) **ข้ามตัวชี้วัด unset ตั้งแต่ 22 พ.ย. 2569** (`skipped_unset` — เดิม unset = 4 ประเภทหลัก) ตัวที่ตั้งแล้วใช้ `resolveIndicatorHostypes()` เดิม
- **ความพร้อมของตัวชี้วัด (22 พ.ย. 2569 — ระยะ 5 lean งานผู้ดูแล):** `services/indicator-readiness.js` `evaluateReadiness(ind, { year_bh, assigned })` ฟังก์ชันล้วน → `{ level: ok|info|warn|block, issues: [{ code, level, text, field }] }`
  (field = id ช่องในหน้าต่างแก้ไขตัวชี้วัด: indicator-name / -eval-mode / -table-process / -formula / -target / -criterion / -dept / -main / -fiscal-year) — `GET /indicators/readiness?year_bh=` (สิทธิ์หน้า kpi-manage, ROLE_SCOPE_OWN_DEPT)
  | kpi-manage `loadReadiness()` (หลังโหลดตัวชี้วัด) `readinessOf()`/`fixReadiness()`/`matchReadiness()` ตัวกรอง `#filter-readiness` | Test: `api/tests/indicator-readiness.test.js`, `kpi-manage.spec.ts`
  — **สถานะรายงานใน KHD (warn `khd_inactive` / `khd_report_missing`):** อ่านจากสำเนา `khd_reports_snapshot` (services/khd-snapshot.js — reports + report_fiscal_year_config, is_active ของปีงบมาก่อน) **ไม่อ่าน KHD ทุกคำขอ**
    `jobs/khd-snapshot.js` ทุก 1 ชม. อ่านเมื่อสำเนาเก่าเกิน 24 ชม. (`isSnapshotDue`, ล้มเหลวพัก 6 ชม.) + `POST /khd-snapshot/refresh` (requireSuperAdminStrict + khdLimiter, ปุ่ม `#btn-khd-snapshot`) — ยังไม่มีสำเนา = ไม่ตรวจข้อนี้ | readiness คืน `khd_snapshot` | Test: `lean-extras.test.js`
- Test: `api/tests/add-kpi-auto-target.test.js`, `indicator-codes-scope.test.js`, `shared/indicator-scope.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### ป้ายสูตรในทุกหน้าที่มีรายชื่อตัวชี้วัด
- `<app-formula-badge [formula]="x.result_formula">` (`frontend/src/app/shared/formula-badge.ts`) — ไอคอน `fa-calculator` + ตัวสูตร
  (fuchsia, ตัดด้วย truncate + title = สูตรเต็ม), ไม่มีสูตร = ไม่แสดง — ใช้ใน dashboard (modal เพิ่มตัวชี้วัด), kpi-manage, chart,
  report ทุกแถบ, export-kpi, form-builder, kpi-setup, kpi-results-manage | ตารางหลักของ dashboard ใช้ badge "สูตร" เดิม
  (`getCumulativeBadge()` คืน `formula` เพิ่ม → แสดง "สูตร: <ตัวสูตร>")
- **endpoint ใหม่ที่คืนรายชื่อตัวชี้วัดต้อง SELECT `result_formula` มาด้วยเสมอ** (ใน GROUP BY ใช้ `MAX(i.result_formula)`) และหน้าใหม่ที่แสดง
  ชื่อตัวชี้วัดต้องใส่ `<app-formula-badge>` ต่อท้ายชื่อ

### นำเข้า/วางผลงานจาก Excel (dashboard โหมดแก้ไข — เพิ่ม 11 ต.ค. 2569)
- ปุ่ม "แบบฟอร์ม Excel" (`downloadExcelTemplate()`) / "นำเข้า Excel" (`onExcelFileSelected()` → `importAoa()`) / วางหลายช่อง (`onCellPaste()`
  บน input เป้าหมาย + เดือนของตาราง desktop) — ตรรกะทั้งหมดเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-excel.ts`
  (`buildTemplateAoa`, `parseImportAoa`, `planImport`, `parseClipboardGrid`, `planPaste`, `applyCellChanges`)
- **หลักการ: เติมค่าลง `filteredData` เท่านั้น ไม่เรียก API บันทึกเอง** — ผู้ใช้ตรวจ (ช่องสีส้ม) แล้วกด "บันทึก" ผ่าน `saveKpiData()` เดิม
  สิทธิ์/การล็อค/หน้ายืนยัน/การตอบกลับ จึงเป็นเส้นทางเดียวกับการพิมพ์เองทุกประการ — **ห้ามเพิ่ม endpoint นำเข้าที่บันทึกตรง** (จะข้ามการตรวจของ `/update-kpi`)
- กติกา: จับคู่แถวด้วย `indicator_id | hospcode | ปีงบประมาณ` (`itemKey()`) | ช่องว่าง = ไม่เปลี่ยนค่าเดิม | ค่าเท่าเดิมไม่นับ (เช็คก่อนเหตุผลอื่น
  ไม่งั้นแถวล็อคที่ไม่ได้แก้ในไฟล์จะถูกนับว่า "ข้าม") | ข้าม: `is_locked`, ไม่มีสิทธิ์ (`canEditActual`/`canEditTarget`), ยาวเกิน 100 ตัวอักษร
  | รหัสหน่วยบริการที่ Excel ตัดเลข 0 นำหน้า → เติมกลับ 5 หลัก | คอลัมน์ที่วางได้ = เป้าหมาย → เดือนที่แสดงอยู่ (ข้ามคอลัมน์ผลงานล่าสุด/ร้อยละ)
- วางช่องเดียว หรือไม่ได้อยู่โหมดแก้ไข (`isEditing`) → ไม่ `preventDefault` ปล่อยให้เบราว์เซอร์วางตามปกติ
- ชื่อไฟล์แบบฟอร์ม = `templateFileName(items, selectedYear)` (30 ต.ค. 2569): `KPI_บันทึกผลงาน_<ชื่อตัวชี้วัด>_ปีงบ<ปีจากแถว>_<หน่วยบริการ>.xlsx`
  (หลายตัวชี้วัด = ชื่อตัวแรก + "_และอีกNตัวชี้วัด", ตัดอักขระต้องห้ามในชื่อไฟล์, ชื่อยาวย่อที่ 60 ตัวอักษร)
- Test: `shared/kpi-excel.spec.ts` (เขียน-อ่านไฟล์ .xlsx จริง), `dashboard.spec.ts` — ⚠️ spec ห้ามเรียกเส้นทางที่เปิด `Swal.fire` แบบมี icon
  (jsdom ไม่มี `window.matchMedia`) จึงแยก `buildImportPreviewHtml()`/`applyChangePlan()` ออกมาให้ทดสอบได้

### เตือนค่าที่อาจผิดปกติตอนบันทึกผลงาน (เพิ่ม 11 ต.ค. 2569)
- `frontend/src/app/shared/anomaly.ts` `detectAnomaly(value, { others, prevSame, prevAll, target })` — สถิติอย่างง่าย ไม่ใช้ AI, **เตือนเท่านั้น ไม่ห้ามบันทึก**
  - ลำดับอ้างอิง (ใช้ชุดแรกที่มี): เดือนอื่นของแถวเดียวกัน → ปีงบที่แล้ว (เดือนเดียวกัน → ค่ากลางทั้งปี) → เป้าหมาย (เกิน 10 เท่า)
  - เทียบเดือนอื่น: เตือนเมื่อค่านั้นต่างจากเดือนอื่น **เกินครึ่ง** ≥ 5 เท่า (`ANOMALY_RATIO`) — ⚠️ **ห้ามเปลี่ยนกลับไปเทียบค่ากลางของเดือนอื่นตรงๆ**:
    แถวที่มีค่าน้อย (85, 88, 850) ค่ากลางของ "เดือนอื่น" ของค่าปกติถูกค่าผิดดึงไป → 85/88 ถูกเตือนไปด้วย (พบจริงตอนทดสอบหน้าจอ)
  - ไม่เตือน: ค่าว่าง/ข้อความ ("รอดำเนินการ"), ค่า 0, ค่าเล็กทั้งคู่ (< 10) | ค่าติดลบเตือนเสมอ | เกณฑ์ตั้งสูงโดยเจตนา (เตือนบ่อย = ผู้ใช้เลิกสนใจ)
- Dashboard: `refreshAnomalies(item)` เรียกท้าย `onValueChange()` — ตรวจ**เฉพาะช่องที่ต่างจาก `_original`** (ไม่เตือนค่าเดิมย้อนหลัง) เก็บใน
  `item._anomaly[month]` (ล้างใน `toggleEditMode`/`resetData`/แก้ไขรายข้อ), `anomalyCount`/`anomalyList` ใช้กับแถบเครื่องมือและกล่องสีแดง
  ในหน้ายืนยันของ `saveKpiData()`
- ข้อมูลปีงบที่แล้ว: `GET /kpi-summary/prev-year-months?year_bh=&hospcodes=` (อ่านอย่างเดียว, ขอบเขต `chartScopeClauses()` เดียวกับรายงาน, จาก
  `kpi_summary` ปี `year_bh - 1`) โหลดใน `loadPrevYearMonths()` ตอนเข้าโหมดแก้ไข → `prevYearMonths` (Map key = `itemKey`) — ข้อมูลมาถึงทีหลัง
  จะตรวจแถวที่แก้ไปแล้วซ้ำให้เอง
- Test: `shared/anomaly.spec.ts`, `dashboard.spec.ts`, `api/tests/prev-year-months.test.js`

### ตัวชี้วัดสะสม (is_cumulative)
- `is_cumulative` TINYINT(1) DEFAULT 0 ใน `kpi_indicators` — 1 = `last_actual` คำนวณจาก **SUM ทุกเดือนที่มีค่า
  ในปีงบ** แทน "ค่าเดือนล่าสุดที่คีย์" ปกติ — ใช้กับตัวชี้วัดนับสะสม (เช่น จำนวนราย/ครั้งสะสม)
- Toggle: checkbox ในกล่อง "เกณฑ์" ของ modal kpi-manage
- คำนวณฝั่ง client: `dashboard.ts` `onValueChange()` | ฝั่ง backend: `kpi_summary` refresh
  (`GET /public/kpi-results` ที่เคยคำนวณซ้ำถูกลบแล้ว — ไม่มี endpoint ข้อมูลผลงานแบบไม่ต้อง login อีก)
- Dashboard badge "สะสม" (violet, `fa-layer-group`) ใน col-2 ชื่อตัวชี้วัด — `getCumulativeBadge()` ใน
  `dashboard.ts` — แทนที่ข้อความแจ้งเตือน static เดิมที่เหมารวมทุกแถวโดยไม่ตรงกับความจริงเสมอไป

### สูตรคำนวณผลงานเฉพาะตัวชี้วัด (result_formula)
- `kpi_indicators.result_formula` VARCHAR(500) NULL — มีค่า = "ผลงาน" (last_actual / export `result`) คำนวณตามสูตร
  **มีลำดับเหนือ `is_cumulative`** | NULL/ว่าง = วิธีเดิมทุกอย่าง (ไม่กระทบตัวชี้วัดเดิม) — ร้อยละ/ผ่านเกณฑ์ยังคิด
  `ผลงาน ÷ เป้าหมาย` เหมือนเดิม (สูตรคำนวณ "ผลงาน" เท่านั้น ไม่ใช่ร้อยละ — ผู้ใช้เลือกแบบนี้)
- **ค่าฐาน `base` (24 ต.ค. 2569):** ค่าต่อคู่ ตัวชี้วัด × หน่วยบริการ × ปีงบ ในตาราง `kpi_base_values` (UNIQUE, FK ตัวชี้วัด CASCADE) — `evaluateFormula(formula, months, target, prev, base)`
  (อาร์กิวเมนต์ที่ 5; ไม่ส่ง = ไม่มีค่า สูตรเดิมไม่กระทบ) + `usesBase()` ทั้ง 2 สำเนา — backend โหลดด้วย `loadBaseValues()`/`baseKey()` เฉพาะสูตรที่ใช้ base ทุกจุดที่คำนวณสูตร
  (`GET /kpi-results` แนบ `row.base_value`, `applyFormulaToSummary()`, `performKpiExport` + `checkKpiChanges`) — บันทึกผ่าน `/update-kpi` โหมดปกติเท่านั้น: แถวที่มีฟิลด์ `base_value`
  → UPSERT ใน transaction เดียวกัน (ล็อคตรวจแล้ว, สิทธิ์ `can_edit_target`, ว่าง = ลบ, ไม่ส่งฟิลด์ = ไม่เปลี่ยน) — dashboard: ช่อง "ฐาน" ใต้เป้าหมาย (`usesBaseItem`/`isBaseChanged`),
  Excel คอลัมน์ "ค่าฐาน" (`buildTemplateAoa(items, { withBase })`, นำเข้าเฉพาะแถวที่ backend แนบ `base_value`) — ตัวอย่างจริง: ตัวชี้วัดการจมน้ำ `(base - SUM(ALL)) / base * 100`
  เป้าหมาย 30 ≥ (ทดสอบ 33 หน่วยบริการตรงตารางผู้ใช้ทุกตัวเลข) — Test: `api/tests/base-value.test.js`, fixture สูตร (เคส base), `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569 — ผู้ใช้เลือก: ตั้งแยก 2 ตัวเลือก, ผ่านเกณฑ์ = ร้อยละที่กรอก ≥ 100, รายเดือนยังกรอกได้แต่ไม่นำมาคำนวณ, ยังไม่กรอก = ว่าง):**
  `kpi_indicators.result_manual` / `pct_manual` TINYINT (kpi-manage: "วิธีคิดผลงาน" = `'manual'` ใน `resultMethodOf()`/`applyResultMethod()` + checkbox `#indicator-pct-manual`
  — กรอกร้อยละเองแล้วส่ง `pct_formula = null`) — ค่าที่กรอกต่อคู่เก็บ `kpi_base_values` var_key `'__result'` / `'__pct'` (ขึ้นต้น "_" ไม่ชนชื่อที่ผู้ใช้ตั้ง) — `services/manual-result.js`
  | `/update-kpi` รับ `manual_result`/`manual_pct` (เฉพาะตัวชี้วัดที่ตั้งกรอกเอง, สิทธิ์ `can_edit_actual` ไม่มี = 403, ร้อยละไม่ใช่ตัวเลข = 400, ว่าง = ลบ)
  | `GET /kpi-results` แนบ `manual_result`/`manual_pct` + `last_actual` = ผลงานที่กรอก | `kpi_summary.manual_pct` (NULL = คำนวณร้อยละเอง, '' = กรอกเองแต่ยังไม่กรอก) เขียนโดย
  `applyManualToSummary()` **หลัง** `applyFormulaToSummary()` ทุกจุด (refreshSummaryPairs + finalize) และสร้างแถวให้คู่ที่มีแต่ค่าที่กรอกเอง
  | **SQL นับผ่าน: `targetHasSql(t, cond, 's.manual_pct')` / `targetPassSql(a, t, cond, 's.manual_pct')` ทุกจุดที่อ่าน kpi_summary** (endpoint ใหม่ต้องส่งคอลัมน์นี้ด้วย),
  กราฟรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดกรอกเอง | Export (`performKpiExport`/`checkKpiChanges` ตรงกัน) result = ผลงานที่กรอก | dashboard: ช่องกรอกในคอลัมน์ col-7/col-8
  (`canEditManual()`, มือถือด้วย), `calcPercent`/`isTargetMet`/`pctText`, หน้ายืนยัน + `manualPayload()`, ป้าย "กรอกเอง", Excel คอลัมน์ "ผลงานล่าสุด/ร้อยละ (กรอกเอง)"
  — Test: `api/tests/manual-result.test.js`, `shared/manual-result.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- **เป้าหมายรายเดือน (29 ต.ค. 2569 — ผู้ใช้เลือก: "ล่าสุด" = เป้าเดือนเดียวกับผลงานล่าสุด, "สะสม" = รวมเป้าถึงเดือนของผลงานล่าสุด, 2 ช่องในแต่ละเดือน):**
  `kpi_indicators.target_monthly` VARCHAR(20) = `'latest'` | `'cumulative'` | NULL (เป้าหมายเดียวทั้งปี — วิธีเดิม) — เป้าแต่ละเดือน = `kpi_results.target_value` ของเดือนนั้น (โครงสร้างเดิมเก็บรายเดือนอยู่แล้ว
  แต่ทุกจุดเขียนค่าเดียวกันทุกเดือนและอ่านด้วย MAX) | **กฎกลาง `aggregateMonthlyTarget(mode, actuals, targets)` ใน `api/kpi-target.js` = `shared/kpi-target.ts`** (+ fixture `monthly` ใน target-cases ทั้ง 2 ไฟล์)
  — "เดือนของผลงานล่าสุด" = เดือนสุดท้ายที่ผลงานไม่ว่าง (0 นับ) ยังไม่มีผลงาน = เดือนสุดท้ายที่มีเป้า | latest: เดือนนั้นว่าง = เดือนก่อนหน้าที่มีเป้า | cumulative: ข้ามค่าที่ไม่ใช่ตัวเลข ปัด 2 ตำแหน่ง
  | `GET /kpi-results` แนบ `t_<เดือน>` (เฉพาะตัวชี้วัดที่ตั้ง) + `target_value` = เป้าหมายรวม (ก่อนคำนวณสูตร) | `/update-kpi` โหมดปกติรับ `t_<เดือน>` เฉพาะตัวชี้วัดที่ตั้ง —
  **แถวที่ไม่ส่ง t_* = คงเป้ารายเดือนเดิมจากฐานข้อมูล** (กันแก้เป้าหมายรายข้อ/หน้าจออื่นเขียนเป้าหมายรวมทับทุกเดือน — มี test), ไม่มีสิทธิ์เป้าหมาย = คงค่าเดิม, มีเป้า (≠ 0) เดือนใดก็ได้ = บันทึกครบ 12 เดือน
  | `services/monthly-target.js` `applyMonthlyTargetToSummary()` เขียน `kpi_summary.target_value` = เป้าหมายรวม **ก่อน** applyFormulaToSummary และอีกครั้งหลัง applyManualToSummary (refreshSummaryPairs + finalize)
  | Export (`exportTargetOf()` ใน performKpiExport/checkKpiChanges) target = เป้าหมายรวม | กราฟร้อยละรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดนี้ | PUT ที่เปลี่ยนโหมด → คำนวณตารางสรุปใหม่
  | dashboard: `isMonthlyTarget()`, ช่อง "เป้า" ในช่องเดือน (`canShowMonthTargetInput()` = เงื่อนไขเดียวกับช่องเป้าหมาย), คอลัมน์เป้าหมายแก้ตรงไม่ได้, `onValueChange()` คำนวณเป้าหมายรวมใหม่,
  `monthTargetPayload()` ส่งครบ 12 เดือน (บันทึกรวม/รายข้อ/แก้เป้าหมาย) | kpi-manage: `#indicator-target-monthly` | Excel: คอลัมน์ `monthTargetHeader()` "เป้าหมาย ต.ค." … (แถวรายเดือนไม่นำเข้า "เป้าหมาย")
  — ไม่ครอบคลุม: โหมด `use_sub_indicator_export`, `prev_target` ในสูตร (ยังเป็น MAX ของปีที่แล้ว) — Test: `api/tests/monthly-target.test.js`, `kpi-target.test.js`, `shared/kpi-target.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **วัดผลรายไตรมาส (10 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลตั้งต่อตัวชี้วัด, บันทึกรายไตรมาสเก็บที่เดือนสุดท้ายของไตรมาส, บันทึกรายเดือนให้เลือกค่าไตรมาส รวม/เดือนสุดท้าย/เฉลี่ย, ส่งออกคง m10–m09):**
  `kpi_indicators.quarter_mode` VARCHAR(20) = `'quarter'` (บันทึกรายไตรมาส ธ.ค./มี.ค./มิ.ย./ก.ย.) | `'month_sum'`/`'month_last'`/`'month_avg'` (บันทึกรายเดือน) | NULL = รายเดือน (เดิม) — ไม่มีตารางใหม่ ข้อมูลยังเป็น kpi_results รายเดือน
  | กฎกลางใน `kpi-formula` 2 สำเนา: `normalizeQuarterMode`, `quarterValues(mode, months)` (ค่า 4 ไตรมาส), `isQuarterEntryMonth(mode, month)`, `quarterResultFormula(mode)` + **ฟังก์ชันสูตร `LASTQ(SUM|AVG|LAST)`** = ค่าไตรมาสล่าสุดที่มีข้อมูล (fixture formula-cases ทั้ง 2 ไฟล์)
  — **ผลงานของตัวชี้วัดรายไตรมาสที่บันทึกรายเดือน = result_formula `LASTQ(SUM|AVG)`** (kpi-manage `setQuarterMode()` ตั้งให้เมื่อวิธีคิดผลงานเป็น "ค่าเดือนล่าสุด"/"ค่าไตรมาสล่าสุด" — วิธีอื่นคงไว้) จึงใช้เส้นทางสูตรเดิมทุกจุด (kpi-results, summary, export, forecast) ไม่ต้องแก้แยก;
  'quarter'/'month_last' ใช้ผลงานล่าสุดแบบเดิม | `/update-kpi` โหมดปกติ: 'quarter' + ค่าใหม่ (ไม่ว่าง ≠ ค่าเดิม) ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY` ทั้งคำขอ (ค่าเดิมก่อนเปลี่ยนโหมด ส่งกลับ/ล้างได้)
  | POST/PUT `/indicators` ผ่าน `saveHierarchyFields()` (ไม่ส่ง = ไม่เปลี่ยน) | forecast: 'quarter' = ไม่ตรวจขาดการรายงาน | dashboard: `isQuarterOffMonth()` ปิดช่องเดือนกลางไตรมาส (ตาราง + มือถือ + Excel ผ่าน `EditPerms.cellLocked` นับ noPerm),
  `quarterCellText()` "ไตรมาส N[: ค่า]" ใต้เดือนสุดท้ายของไตรมาส, ป้าย `quarterBadgeText()` | kpi-manage: กล่อง `#indicator-quarter-mode` (period/entry/agg ↔ `quarterModeParts()`/`quarterModeFrom()`), วิธีคิดผลงาน 'quarter' (`RESULT_METHODS_QUARTER`)
  | **ข้อย่อย/กิจกรรม (11 พ.ย. 2569 — ใช้รอบการวัดผลของตัวชี้วัดหลัก ไม่มีคอลัมน์แยก):** 'quarter' → `/hierarchy-results/save` และ `/sub-results/upsert` ค่าใหม่ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY`
  (save = ทั้งคำขอ), `GET /hierarchy-results` แนบ `quarter_mode` | dashboard: แถวลูก `canEditHierCell()` / `hierQuarterText()` / `hierLastValue(row, item)` (month_sum/avg = ค่าไตรมาสล่าสุด), หน้าต่างบันทึกผลงานย่อย `isSubQuarterOff()` / `subQuarterText()` /
  `subLastRaw()` (`subResultContext.quarter_mode`), Excel ข้อย่อย `planSubImport` นับ `offQuarter` | **kpi-setup:** `GET /kpi-template` คืน `quarter_mode`, `isQuarterOff()` ช่องเดือนกลางไตรมาส = ค่าว่าง (ไม่ใช่ 0) + `quarterText()`
  — **`/update-kpi` โหมด setup_* ล้างเดือนกลางไตรมาสของตัวชี้วัด 'quarter' เป็นค่าว่างเสมอ** (kpi-setup เดิมส่ง 0 ทุกเดือน → ผลงานล่าสุด = 0 ของ ก.ย.)
  | **kpi-setup เลือกหลายหน่วยบริการ (22 พ.ย. 2569):** `selectedHospitals` (Set, คงไว้เมื่อเปลี่ยนโซน/อำเภอ) + หน้าต่างเลือก `#setup-hos-panel` (`refreshPicker()` คำนวณ `pickerList` ไม่ใช่ getter) — 1 แห่ง = เดิม (เขียนทับ/เพิ่มเฉพาะที่ยังไม่มี),
    หลายแห่ง = setup_insert_new เท่านั้น `buildSetupBatches()` ชุดละ `SETUP_UNITS_PER_REQUEST` 30 แห่ง แถวระบุ hospcode | Test: `kpi-setup.spec.ts`
  | **กราฟร้อยละรายเดือน (11 พ.ย. 2569):** `routes/reports.js` `_cNormal` ไม่รวมตัวชี้วัดที่ตั้ง quarter_mode, `_cQuarter` (ไม่มีสูตร หรือสูตร LASTQ(SUM|AVG|LAST) เท่านั้น — สูตรอื่นยังไม่นับ)
  นับเฉพาะเดือนสุดท้ายของไตรมาส ด้วย `chartQuarterValueSql()` (กติกาเดียวกับ `quarterValues()`: quarter = ค่าเดือนสุดท้าย, sum, avg ของเดือนที่มีค่า, last = ค่าล่าสุดในไตรมาส) — อ่าน i.quarter_mode ตอนคิวรี ไม่ต้อง refresh summary
  | **ตาราง `_items`:** `itemResult(vals, isCum, quarterMode)` month_sum/month_avg = ค่าไตรมาสล่าสุด (กิจกรรมแบบ check ไม่ใช้, สะสมมาก่อน) — performKpiExport/checkKpiChanges SELECT quarter_mode
  — Test: `api/tests/quarter-mode.test.js`, `kpi-formula.test.js`, `shared/kpi-formula.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`, `kpi-sub-excel.spec.ts`, `kpi-setup.spec.ts`
- **ค่าเพิ่มเติมที่ตั้งชื่อเอง + สูตรร้อยละ (25 ต.ค. 2569):** `kpi_indicators.custom_vars` TEXT = JSON `[{key,label}]` (≤ 10, `isValidVarKey()`: a-z ตามด้วย a-z0-9_ ≤ 20 ตัว ห้ามชนชื่อในตัว/`result`/`prev_*`/`m\d+`/ชื่อของ Object.prototype)
  ค่าต่อคู่เก็บ `kpi_base_values` คอลัมน์ `var_key` (UNIQUE indicator+year+hospcode+var_key; base = var_key 'base') — `evaluateFormula(…, prev, vars)` อาร์กิวเมนต์ที่ 5 เป็น object `{base, pop, …}` (ค่าเดี่ยว = base แบบเดิม)
  ตัวแปรอ่านแบบ own-property เท่านั้น — **`validateFormula(f, customKeys, extra)` ต้องส่งชื่อที่ประกาศเสมอ** (ไม่ส่ง = ใช้ได้แค่ base) ทั้ง backend (`formulaOk(ind, f)`, `varKeysOf()`) และ dashboard
  (เคยพลาด: dashboard ไม่ส่งชื่อ → สูตรที่ใช้ pop ถูกมองว่าผิดแล้วไม่คำนวณ — จับได้ใน spec) | แถว `GET /kpi-results` มี `cv_<key>` (+ `base_value`), `custom_vars`, `pct_formula` — `/update-kpi` รับ `cv_<key>`/`base_value`
  เฉพาะชื่อที่ประกาศ + base | `pct_formula` VARCHAR(500) = สูตรร้อยละ (ตัวแปรเพิ่ม `result`) — **ใช้เฉพาะตัวเลขคอลัมน์ร้อยละฝั่ง frontend** (`shared/custom-vars.ts` `evaluatePct()`),
  ผ่าน/ไม่ผ่านไม่เปลี่ยน (ผู้ใช้เลือก) — ทดลองสูตรร้อยละใน kpi-manage: สูตรอ้างค่ารายเดือน/ปีงบที่แล้ว (`pctUsesMonths`/`pctUsesPrev`) และไม่มีสูตรผลงาน = แสดงช่องรายเดือน `#pct-test-months` (13 พ.ย. 2569 — เดิมได้ "ว่าง" เสมอ) — POST/PUT `/indicators` ตรวจ custom_vars/สูตร/สูตรร้อยละ → 400 (PUT ไม่ส่ง = ใช้ค่าเดิม) — Excel คอลัมน์ `"label [key]"` (`customVarHeader()`)
  — Test: `api/tests/custom-vars.test.js`, fixture สูตร (vars/allowed/allowExtra), `shared/custom-vars.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- ภาษาสูตร: ตัวแปร `m10…m09` (`m1`–`m9` ย่อได้) + `target` + `base` + ค่าเพิ่มเติม (+ `result` เฉพาะสูตรร้อยละ), ฟังก์ชัน `SUM AVG MAX MIN COUNT LAST` (อาร์กิวเมนต์ = รายการเดือน
  หรือ `ALL`) + `LASTQ(SUM|AVG|LAST)` (ค่าไตรมาสล่าสุด), `+ - * /` วงเล็บ ตัวเลข — ค่าว่าง/ข้อความ = ไม่มีค่า (ฟังก์ชันข้าม, อ้างตรงในนิพจน์ → null), หารศูนย์ → null,
  ผลปัด 2 ตำแหน่งเป็น string
- **ข้อมูลปีงบที่แล้ว (เพิ่ม 8 ต.ค. 2569):** `prev_m10…prev_m09`, `prev_target`, `prev_result`, `PREV_ALL` (ในฟังก์ชัน, ผสมเดือนปีนี้ได้
  เช่น `SUM(m10, prev_m10)`) — `evaluateFormula(formula, months, target, prev)` โดย prev = `{ months, target, result }` ของคู่
  ตัวชี้วัด×หน่วยบริการเดียวกันปี `year_bh - 1` โหลดด้วย `loadPrevYearData()` (server.js) **เฉพาะสูตรที่ `usesPrevYear()` เป็นจริง**
  - `prev_result` = ผลงานปีที่แล้ว **แบบพื้นฐาน** (ค่าเดือนล่าสุดที่บันทึก หรือผลรวมถ้า is_cumulative) คำนวณจาก `kpi_results` ตรงๆ
    — ⚠️ **ห้ามเปลี่ยนไปใช้ `kpi_summary.last_actual` ของปีที่แล้ว**: สูตรที่อ้างปีที่แล้วเอง (เช่น อัตราเพิ่มขึ้น) จะต้องย้อนปีก่อนหน้า
    เป็นทอดๆ → ปีแรกว่างแล้วลามว่างทุกปี + หน้าบันทึกผลงานกับ summary ไม่ตรงกัน (ลองแล้วพังจริงตอนพัฒนา)
  - `GET /kpi-results` แนบ `row.prev_year` ให้ frontend (dashboard ส่งต่อเข้า `evaluateFormula` ตอนแก้ไขค่า + แสดงใน tooltip badge "สูตร")
  - `refreshKpiSummaryForIndicatorYears()` คำนวณสูตรของปี Y+1 ใหม่ด้วยเสมอเมื่อปี Y ถูก refresh (ตัวชี้วัดที่สูตรอ้างปีที่แล้ว)
  - Test: `api/tests/prev-year-formula.test.js` + fixture ร่วม (เคส `prev`)
- **Evaluator 2 สำเนาที่ต้องตรงกันทุกบรรทัด:** `api/kpi-formula.js` (CommonJS) + `frontend/src/app/shared/kpi-formula.ts` —
  parser เขียนเอง **ห้ามใช้ `eval`/`new Function` เด็ดขาด** (สูตรมาจากผู้ใช้) — fixture ร่วม
  `api/tests/fixtures/formula-cases.json` = `frontend/src/app/shared/kpi-formula.cases.json` (jest บังคับให้ไฟล์ตรงกันทุกตัวอักษร)
  แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสใน fixture ทั้ง 2 ไฟล์
- จุดที่ใช้สูตร (ทุกจุดที่เคยมี branch `is_cumulative`): `GET /kpi-results`, `performKpiExport` + `checkKpiChanges` (ต้องตรงกัน),
  kpi_summary ผ่าน `applyFormulaToSummary()` (เรียกท้าย `/refresh-summary/finalize` และ `refreshKpiSummaryForIndicatorYears()`
  หลัง UPDATE SQL เดิม — สูตรคำนวณใน SQL ไม่ได้), dashboard `onValueChange()` + `applySubSummaryToKpiData()`
- POST/PUT `/indicators` ชื่อตัวชี้วัดว่าง = 400 `NAME_REQUIRED` (22 พ.ย. 2569 — PUT เขียนชื่อทุกครั้ง: ไม่ส่งชื่อ = ชื่อหาย)
- `/indicators` POST/PUT/bulk-import ตรวจสูตรด้วย `parseFormulaInput()` → **400 ถ้าผิด** (ห้ามบันทึกสูตรที่คำนวณไม่ได้) —
  PUT ที่สูตร/สะสมเปลี่ยน → `refreshKpiSummaryForIndicatorYears()` ของตัวชี้วัดนั้นทุกปีที่มีใน kpi_summary ทันที
- ไม่ใช้กับ: คอลัมน์ข้อย่อยในโหมด `use_sub_indicator_export`, kpi-setup (แสดงผลรวม 12 เดือนตามออกแบบเดิม)
- UI: กล่องสีม่วงในกล่อง "เกณฑ์" ของ modal kpi-manage (ปุ่มแทรก, ตรวจสูตรทันที, ทดลองคำนวณ, มีสูตร → checkbox สะสม disabled)
  — dashboard badge "สูตร" (fuchsia, `fa-calculator`, tooltip = สูตร) ผ่าน `getCumulativeBadge()` (คืน `icon` แล้ว)
- Tests: `api/tests/kpi-formula.test.js` (unit), `api/tests/result-formula.test.js` (integration — รอ migration ด้วย
  `waitForColumn` เพราะ ALTER อยู่ท้าย chain startup), `frontend/src/app/shared/kpi-formula.spec.ts`, `dashboard.spec.ts`

### โซนของหน่วยบริการ (chospital.zone — เพิ่ม 30 ต.ค. 2569)
- `chospital.zone` VARCHAR(10) รหัส 1–99 (`isZoneCode()` ใน core/zones.js — เดิม VARCHAR(1) '1'–'6') กำหนดตามอำเภอ (ทุกหน่วยบริการในอำเภอเดียวกันอยู่โซนเดียวกัน)
  — `DISTRICT_ZONES` ใน `api/core/zones.js` = **ค่า seed ครั้งแรกเท่านั้น** (backfill chospital.zone ที่ว่าง + seed ตาราง zones/district_zones) ห้ามแก้เพื่อย้ายโซน
- **หน้าจัดการโซน (9 พ.ย. 2569 — ผู้ใช้สั่ง: ตั้งชื่อโซน + เพิ่มโซนเกิน 6):** ตาราง `zones` (code, name, sort_order) + `district_zones` (distid → zone_code) — `services/zones.js`
  `loadZoneData()` (แคช 1 นาที, `invalidateZoneCache()`), `zoneOfDistrictDb()` = ค่าตั้งต้นโซนของ POST/PUT `/hospitals` (ส่งโซนที่ไม่มีในตาราง zones = 400), `districtZoneMap()` ใช้ใน services/forecast.js + chart-stats
  | `GET /zones` (ทุก role — ชื่อ/จำนวน), `GET|PUT /zones/districts` + `POST /zones` + `PUT /zones/:code` (requireAction kpi-manage add/edit), `DELETE /zones/:code` (isSuperAdmin เฉพาะโซนว่าง)
  — **ย้ายอำเภอ = UPSERT district_zones + UPDATE chospital.zone ทุกแห่งในอำเภอใน transaction** (log ZONE_DISTRICT_UPDATE) | `GET /districts` zone = district_zones ก่อน MAX(chospital.zone)
  | Frontend: แท็บที่ 6 "โซน" ในหน้าจัดการตัวชี้วัด (`shared/zone-manager.ts`), `zoneLabel()` = "โซน N · ชื่อ" จาก `setZoneNames()` ที่ `HospitalZoneService` โหลดตอนเข้าระบบ (layout) — **ตัวเลือก/ป้ายโซนเดี่ยวใช้ `zoneLabel()` เสมอ** (สรุปหลายโซนแบบย่อ "โซน 1, 3" ใน dashboard เรียงแบบตัวเลข)
  — Test: `api/tests/zone-manage.test.js`, `shared/zone-manager.spec.ts`, `shared/zone.spec.ts`
- `GET /hospitals` คืน `zone`, `GET /districts` คืน `zone` ของอำเภอ, `/report/chart-stats` คืน `options.zones` + `zone` ในแต่ละอำเภอ
- พารามิเตอร์ `zone` (คั่นด้วยจุลภาคได้) ผ่าน `addZoneFilter(clauses, params, col, req.query.zone, kind)` — subquery กับ chospital (ไม่ JOIN ตรง: คนละ collation)
  ค่าผิดทั้งหมด = ไม่มีข้อมูล (`1 = 0`) — ใช้ใน `/kpi-results` (`h.zone`), `/report/by-indicator|by-hospital|by-district|by-year|chart-stats` (s.distid),
  `/report/recording-status*` + `/report/by-dept-summary*` (r.hospcode) — **endpoint ใหม่ที่รับ hostype/distid ต้องรับ zone ด้วย**
- Frontend: `shared/zone.ts` (`zoneOptions`/`zoneLabel`/`inZone`) — ตัวกรองโซนอยู่ก่อนอำเภอและกรองรายการอำเภอ/หน่วยบริการ (cascade) ใน dashboard (+ หน้าต่างเพิ่มตัวชี้วัด:
  เลือกแค่โซน = ปลายทางทุกอำเภอในโซน `addKpiTargetDistricts()`), chart, report, kpi-setup, kpi-manage แท็บหน่วยบริการ (คอลัมน์ + ช่องแก้ไขโซนใน modal), user-management
- **ป้ายโซนต่อท้ายชื่อหน่วยบริการ:** `<app-zone-badge [hospcode]="x.hospcode">` (`shared/zone-badge.ts`) — `HospitalZoneService` โหลด `GET /hospital-zones` (รหัส → โซน ทุกแห่ง)
  ครั้งเดียวต่อการเข้าใช้แล้วแชร์ทุกป้าย (ระบุ `[zone]` ตรงได้) — ใช้แล้วใน dashboard, report, user-management, online-users, notifications, kpi-results-manage,
  kpi-manage (ตารางเทียบ KHD), layout (โปรไฟล์) — `<option>` ใส่ข้อความ `· โซน N` จาก `h.zone` ของ /hospitals (และ /public/hospitals ในหน้าลงทะเบียน)
  — **หน้าใหม่ที่แสดงชื่อหน่วยบริการต้องใส่ป้ายนี้ต่อท้ายเสมอ**
- Test: `api/tests/zone-filter.test.js`, `shared/zone.spec.ts`, `shared/zone-badge.spec.ts`, `dashboard.spec.ts`

### วิดีโอคู่มือแยกตามสิทธิ์ (18 พ.ย. 2569 — ผู้ใช้สั่ง: ทุกหน้า ภาษาไทย เก็บแยกโฟลเดอร์ ลิงก์ในคู่มือแต่ละหัวข้อ)
- เครื่องมือ `tools/video-guide/` (README.md): Playwright ถ่ายหน้าจอจริงบน**ฐานทดสอบ** (backend :3710 `start-backend.js` + ng serve :4520, บัญชี `test_vg_<สิทธิ์>` + ผลงานสังเคราะห์จาก `setup-data.js up`) + เสียงบรรยาย Edge Neural (`msedge-tts`) + คำบรรยาย/เคอร์เซอร์/กรอบเน้นที่ฉีดเข้าหน้า (`lib/overlay.js` — เบลอช่องกรอกที่ดูเหมือนรหัสลับ/อีเมล) → ffmpeg-static รวมเป็น MP4
  — ผลลัพธ์ `videos/<สิทธิ์>/<id หัวข้อ>.mp4` (+ `public/` = overview/register/login ใช้ร่วม) + `videos/manifest.json` — **โฟลเดอร์ videos/ ไม่อยู่ใน git** (gitignore) nginx เสิร์ฟ `/khupskpi/videos/` จาก volume `./videos:/usr/share/nginx/videos:ro` (docker-compose frontend)
  — **ตอนพัฒนา:** `ng serve` (:4500) เสิร์ฟ `../videos` ผ่าน build configuration `devVideos` ใน angular.json (`kpi-web:build:development,devVideos` — แก้แล้วต้องเริ่ม ng serve ใหม่; ไม่มีโฟลเดอร์ = ไม่แสดงปุ่ม ไม่ error; production build/`ng test` ไม่รวมวิดีโอ)
  — สคริปต์รายหัวข้อ `scripts/*.js` (id = id ใน help.ts sections) | ผู้นำเสนอ "น้องคิดดี" ภาพเคลื่อนไหว (19 พ.ย. 2569 — `build-mascot.js` ตัดจาก korat-d.png + `lib/overlay.js` ปากขยับตามเสียง) | เสียง: `th-TH-NiwatNeural` ไม่แปลง (ผู้ใช้ฟังเสียงเด็กที่แปลงแล้วไม่ใช้; เสียงหญิงไทยของบริการใช้ไม่ได้)
  — **ซ่อนผู้ช่วยน้องคิดดีของระบบระหว่างถ่าย** (lib/engine.js init script ตั้ง localStorage `kpi_mascot_assistant_off[_<id>]` — เดิมผู้ช่วยทักทายเมื่อเข้าหน้า กล่องคำพูดบังตาราง มีตัวละคร 2 ตัว) | `setup-data.js` มีคู่ที่อนุมัติทั้งปีแบบเดิม 1 คู่ (ตัวชี้วัดแรก × 23839) ใช้แสดงปลดล็อคเดือน
  — **เสียงตรงภาพ (27 พ.ย. 2569):** engine สลับสีจุดสัญญาณ 4×4 px มุมซ้ายบนก่อนทุกคำบรรยาย แล้ววางเสียงตามเฟรมที่ตรวจพบในวิดีโอดิบ (`detectMarkFlips()`) — **ห้ามกลับไปวางเสียงตามเวลานาฬิกา** (ภาพ Playwright ยืดเมื่อหน้าหนัก — charts เลื่อน ~6 วินาที) | ความคืบหน้า `node progress.js <log> --watch`
  — **กรอบเน้นต้องไม่อยู่หลังภาพที่ค้าง:** `reveal()` ใน lib/engine.js ตรวจ elementFromPoint ก่อนวาดทุกครั้ง (ปิดกล่องข้อความ/หน้าต่างที่บัง, เลื่อนพ้นคอลัมน์/แถบที่ตรึง) ไม่สำเร็จ = `⚠ ถูกบัง` ต้องถ่ายใหม่
  — ⚠️ **block-net.js เดิมรั่ว** (`net.connect()` ส่ง array) — SMTP ของ .env.test ส่งอีเมลแจ้งเข้าสู่ระบบของ test_vg_* ถึง @example.test ได้ (19 พ.ย. 2569) แก้แล้ว + start-backend ตั้ง SMTP/KHD เป็นค่าปลอม
  — ⚠️ **ห้ามแก้ไฟล์ใน frontend/src ระหว่างถ่าย** (ng serve คอมไพล์ใหม่ — คอมไพล์ไม่ผ่าน = error overlay ทับวิดีโอ; engine ตรวจ overlay แล้วโยน error) | อย่ารัน `npm test` ของ api ระหว่างถ่าย (ลบผู้ใช้ test_*)
- หน้าคู่มือ: `shared/help-video.ts` (`HelpVideoService` อ่าน manifest อิง base href — ไม่มีไฟล์/404 = ไม่แสดงปุ่ม, `findHelpVideo()` ของสิทธิ์ก่อนแล้ว public, `safeVideoFile()` รับเฉพาะ `<สิทธิ์>/<หัวข้อ>.mp4`)
  — `<app-help-video section="<id>" [role]="videoRole">` ใต้ `<section id="section-<id>">` 24 หัวข้อ (24. ศูนย์งานผู้ดูแล = `scripts/work-center.js` ผู้ดูแล 5 สิทธิ์ — 22 พ.ย. 2569) + `<app-help-video-list>` ด้านบน (super_admin เลือกดูของสิทธิ์อื่น) — **หัวข้อคู่มือใหม่ที่มีวิดีโอต้องใส่ app-help-video** | Test: `shared/help-video.spec.ts`

### ผู้ช่วย AI (เริ่ม 7 พ.ย. 2569 — ผู้ใช้สั่ง: ทำตามลำดับ สรุปรายงาน → ช่วยเขียนสูตร → เสนอจับคู่ KHD → ผู้ช่วยคู่มือ → คุณภาพข้อมูล ทีละฟีเจอร์)
- **หลักการ (ห้ามเปลี่ยน):** AI สรุป/เสนอแนะเท่านั้น — ห้ามให้ AI บันทึก `kpi_results`, อนุมัติ, ส่ง KHD หรือปรับเกณฑ์เอง ผลลัพธ์ต้องผ่านด่านเดิม (validateFormula/saveKhdMap/saveKpiData)
  | ส่งเฉพาะตัวเลขรวม/ชื่อตัวชี้วัด/ข้อความคู่มือตามขอบเขต role ของผู้เรียก — **ห้ามส่ง users/cid/login/รหัสหน่วยบริการรายแถวเข้า prompt** | แสดงผลเป็นข้อความล้วน (ห้าม innerHTML) + ป้าย "ข้อความจาก AI — โปรดตรวจสอบ"
- `services/ai.js` `callLlm({ feature, userId, system, prompt, maxTokens, test })` — ผู้ให้บริการ (ผู้ใช้เลือกให้รองรับทั้งหมด): `anthropic` = **`@anthropic-ai/sdk`** (`client.beta.messages.create`,
  ค่าตั้งต้น `claude-opus-5-5`, effort low, `fallbacks: 'default'` เฉพาะรุ่นที่รองรับ, ไม่ส่ง temperature, `stop_reason: refusal` = 422) | `openai` = OpenAI-compatible `/chat/completions` ด้วย fetch
  (preset 10 ราย + Ollama + กำหนดเอง ใน `shared/ai-settings-card.ts` `AI_PRESETS` — 13 พ.ย. 2569: Claude, OpenAI, Gemini, xAI, DeepSeek, Mistral, Groq, OpenRouter, Together, Cerebras;
  `free` 'all' = โควตาฟรีทุกรุ่น | 'some' = บางรุ่นฟรี (ราคา 0 จาก /models) | 'none' — ตัวกรอง "เฉพาะที่ใช้ฟรีได้" `setFreeOnly()` กรองทั้งผู้ให้บริการ (`visiblePresets`) และรุ่น (`filteredModels` คำนวณใน `refreshModelView()` ไม่ใช่ getter);
  backend `fetchOpenAiModels()` รุ่นฟรี = `:free`/`-Free`/pricing.prompt+completion หรือ input+output = 0, รองรับ /models ที่คืน array ตรง (Together)) — SDK ต้องใช้ **Node 20+** (`api/Dockerfile` = node:22-alpine ตั้งแต่ 7 พ.ย. 2569)
- ตั้งค่าใน `system_settings` (`ai_enabled/ai_provider/ai_base_url/ai_model/ai_daily_limit/ai_api_key_enc`) ผ่าน `GET|PUT /ai/settings` + `POST /ai/test` (isSuperAdmin, pageKey settings) เท่านั้น —
  key เข้ารหัส `bkEncrypt`, GET คืนแค่ `has_api_key`, **`GET /settings` ตัด `ai_api_key_enc` ออก** (endpoint นั้นคืนทุกแถวให้ทุก role) | `GET /ai/status` ทุก role (frontend `authService.getAiStatus()` แคช — ซ่อนปุ่ม AI เมื่อปิด)
- **ลองใหม่เมื่อผู้ให้บริการขัดข้องชั่วคราว (17 พ.ย. 2569 — production ได้ 502 / HTTP 0 ที่ /report/ai-tab-summary):** `callLlm` ลองใหม่เมื่อ `isTransientAiError()` (5xx จากผู้ให้บริการ = `upstreamError()` เก็บ `upstreamStatus`/`detail`, AI_CONNECT, AI_EMPTY)
  สูงสุด `AI_MAX_ATTEMPTS` 3 ครั้ง ภายใน `AI_TOTAL_BUDGET_MS` 50 วินาที (timeout แต่ละครั้ง = เวลาที่เหลือ — **ต้องน้อยกว่าเวลารอของ gateway หน้าระบบ** ไม่งั้นหน้าจอได้ HTTP 0/502 ของ gateway), SDK ของ Claude `maxRetries: 0` (ลองใหม่ที่ callLlm ที่เดียว)
  — 4xx/429/test ไม่ลองใหม่ | `ai_usage_logs.error_msg` = ข้อความ + "[N ครั้ง: CODE สถานะ: ข้อความจริงของผู้ให้บริการ]" (สำเร็จหลังลองใหม่ก็บันทึก) | frontend `aiErrorText(err, fallback)` (shared/ai-feature.ts) ใช้ในทุกแผง AI — Test: `ai-core.test.js` (ลองใหม่)
- **เปิด-ปิด AI รายหน้า (17 พ.ย. 2569 — ผู้ใช้สั่ง):** `AI_AREAS` ใน services/ai.js = 8 ส่วน (chart_summary, report_tab, forecast, anomaly, formula, khd_mapping, help, data_quality) แต่ละส่วนผูกชื่อ feature ของ `callLlm`
  — `system_settings.ai_features` JSON `{ ส่วน: false }` (ไม่มี key = เปิด — ค่าตั้งต้นเหมือนเดิม) → `getAiSettings().features` | ส่วนที่ปิด = 503 `AI_FEATURE_DISABLED` ที่ `callLlm` (ยกเว้น test) และก่อนอ่านแคช
  (`ensureAiArea()` ใน /report/ai-summary, /report/ai-tab-summary — ตรวจเฉพาะรายส่วน; ai-forecast/ai-quality/ai-help ตรวจปิดรวม + `assertAreaOn()` ด้วย getAiSettings ที่ชุดทดสอบ mock ได้) | `GET /ai/status` คืน `features` (ปิดรวม = ทุกส่วน false),
  `GET /ai/settings` คืน `features` + `areas` (label), `PUT /ai/settings` รับ `features` (ไม่ส่ง = คงเดิม, บางส่วน = รวมกับเดิม, key ไม่รู้จัก/ไม่ใช่ boolean = 400) | **ฟีเจอร์ AI ใหม่ต้องเพิ่มส่วนใน AI_AREAS + AiFeatureKey**
  — frontend: `shared/ai-feature.ts` `aiFeatureOn(res, key)` ใช้แทน `!!res?.enabled` ทุกจุดที่ซ่อนปุ่ม AI, กล่อง `#ai-features-box` ในการ์ดตั้งค่า | Test: `api/tests/ai-features.test.js`, `shared/ai-settings-card.spec.ts`, `shared/ai-help-box.spec.ts`
- **รายชื่อรุ่นโมเดล (ผู้ใช้ขอ 7 พ.ย. 2569: ครบทุกรุ่น + อัปเดตได้เมื่อผู้ให้บริการออกรุ่นใหม่) — ห้ามเขียนรายชื่อรุ่นตายตัว:** `POST /ai/models { provider, base_url, api_key?, refresh }`
  (isSuperAdmin, pageKey settings) → `listModels()`: Claude = SDK `client.models.list()` (ใหม่ → เก่า, `deprecated`), OpenAI-compatible = `GET {base}/models` (ตัด `models/` ของ Gemini,
  `free` จาก `:free`/ราคา 0 ของ OpenRouter, ซ่อนรุ่นที่ไม่ใช่โมเดลสนทนาด้วย `NON_CHAT_MODEL` แจ้งจำนวน `hidden`) — เก็บผลใน `system_settings.ai_models_cache` (JSON แยกตาม provider + Base URL,
  ไม่ส่งรวมใน `GET /settings`) ไม่ส่ง refresh = ผลที่เก็บไว้ | api_key ว่าง = ใช้ key ที่บันทึกไว้**เฉพาะผู้ให้บริการ/Base URL เดียวกัน** (กันส่ง key ไปผิดที่)
  | UI: ปุ่ม "อัปเดตรายชื่อรุ่นจากผู้ให้บริการ" + ค้นหา + เลือก/พิมพ์เอง (เตือนเมื่อรุ่นที่ตั้งไม่อยู่ในรายชื่อล่าสุด)
- ตาราง `ai_usage_logs` (ไม่เก็บ prompt/คำตอบ) + โควตารายวันทั้งระบบ (`ai_daily_limit`, การทดสอบไม่นับ) → 429 `AI_QUOTA`, ปิดอยู่ → 503, `aiLimiter` 10 ครั้ง/นาที/ผู้ใช้ (core/security.js)
  — **ข้อผิดพลาดจากผู้ให้บริการห้ามส่งกลับเป็น 401** (interceptor หน้าจอ) ใช้ `sendAiError()` (502/504/422/429) | `extractJson()` อ่าน JSON จากคำตอบ | `createAiCache()` แคชในหน่วยความจำ
- **ฟีเจอร์ 1 สรุปรายงาน:** `POST /report/ai-summary` (routes/reports.js, สิทธิ์หน้า charts) ใช้ `computeChartStats(user, q)` ตัวเดียวกับ `GET /report/chart-stats` → `services/ai-report.js`
  `buildSummaryInput()` (ภาพรวม/รายเดือน/อันดับบน-ล่าง 5 ของยุทธศาสตร์ หน่วยงาน อำเภอ ประเภท ตัวชี้วัด ≥ 3 คู่) แคช 1 ชม. ต่อชุดข้อมูล (`refresh` = สร้างใหม่) | UI `shared/ai-summary-panel.ts`
  ใต้การ์ดภาพรวมใน chart.html (`aiParams` เปลี่ยน = ล้างสรุป)
- **ฟีเจอร์ 1.1 วิเคราะห์และสรุปรายงานสรุปผลรายแถบ (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `POST /report/ai-tab-summary { tab, view, year_bh, dept_id, distid, hostype, zone, refresh }` (aiLimiter, prefix /report/ → charts)
  — ตัวคำนวณของ 7 เส้นทางใน routes/reports.js แยกเป็นฟังก์ชัน (`reportByIndicatorRows`/`reportByHospitalRows`/`reportByDistrictRows`/`reportByYearRows`/`recordingStatusByIndicator`/`recordingStatusByHospital`/`deptSummaryReport` —
  เนื้อหาเดิม เส้นทางเรียกฟังก์ชัน ผลรูปแบบเดิม; by-hospital เพิ่ม `hostype`) **server คำนวณใหม่ตามขอบเขตผู้เรียก ไม่รับตัวเลขจาก client** และตัดตัวกรองที่แถบไม่ใช้ (รายอำเภอ: distid, รายปี: year_bh, รายหน่วยงาน: dept_id/distid)
  → `services/ai-report-tabs.js` (ฟังก์ชันล้วน: `tabKey` own-property, `buildTabInput`, `tabSystemPrompt` ต่อแถบ) — **แถบรายหน่วยบริการ/สถานะการบันทึกรายหน่วยบริการไม่ส่งรหัส/ชื่อหน่วยบริการ** (สรุปตามการกระจาย/ประเภท/อำเภอ)
  | ⚠️ ทดลอง Gemini จริง: ปัด 40016 เป็น 40,000, เรียก `pending_count` (ช่องผลงานรายเดือนที่รอตรวจสอบ) ว่า "คู่", คัดลอก "(2–3 ข้อ)" เป็นหัวข้อ, ใช้ "เปอร์เซ็นต์" ตามป้าย % → prompt บังคับตัวเลขทุกหลัก/"ร้อยละ",
  ฟิลด์ `pending_review_months`, ป้ายช่วงไม่มี % (หลังแก้ 3 แถบ: ตัวเลขทุกตัวพบในข้อมูล ไม่มีชื่อหน่วยบริการ — มี test คุม) | UI: `<app-ai-summary-panel mode="report-tab">` ใน report.html (`aiTabParams` สร้างใหม่ใน loadReport,
  `seq` ทิ้งคำตอบที่มาหลังสลับแถบ) — Test: `api/tests/ai-report-tabs.test.js`, `shared/ai-summary-panel.spec.ts`
- **ฟีเจอร์ 2 ช่วยเขียนสูตร (7 พ.ย. 2569):** `POST /ai/formula-suggest { description, kind: 'result'|'pct', custom_vars, target_condition, indicator_name }`
  (`requireAnyAction('kpi-manage', ['add','edit'])` ใน core/access.js + aiLimiter) → `services/ai-formula.js` `suggestFormula()`: prompt สเปกภาษาสูตร + ค่าเพิ่มเติมที่ประกาศ
  → **คืนเฉพาะสูตรที่ผ่าน `parseFormulaInput()`** (ผิด = ส่งข้อผิดพลาดให้ AI แก้ 1 รอบ, ยังผิด/ว่าง = 422) | UI `shared/ai-formula-helper.ts` ในกล่องสูตรผลงานและสูตรร้อยละของ kpi-manage
  — "ใช้สูตรนี้" แค่ใส่ลงช่อง ผู้ใช้ทดลองคำนวณและบันทึกเอง | **สูตรร้อยละจากข้อมูลตัวชี้วัด (13 พ.ย. 2569):** `[indicator]="currentItem"` (เฉพาะกล่องสูตรร้อยละ) → body `indicator`
  (เป้าหมาย/เกณฑ์/เงื่อนไข/สูตรผลงาน/สะสม/กรอกเอง/quarter_mode/target_monthly) → `indicatorContextLines()` ใน prompt — มี indicator = คำอธิบายว่างได้, AI ตอบ `need_more` + `question` = 200 (ไม่ใช่ 422) หน้าจอเปิดช่องอธิบายเพิ่ม | ⚠️ prompt ต้องบอก "ค่ารายเดือน = จำนวนของเดือนนั้น (รวมทั้งปี = SUM(ALL))" และ "สูตรร้อยละใช้ result"
  — ทดลองกับ Gemini จริง: ก่อนเพิ่ม 2 บรรทัดนี้ ความหมายถูก 3/5 (ตอบ LAST(ALL) แทน SUM(ALL), สูตรร้อยละคำนวณผลงานใหม่) หลังเพิ่ม 5/5 — มี test คุมข้อความ
- **ฟีเจอร์ 3 แนะนำการจับคู่ KHD (7 พ.ย. 2569):** `POST /ai/khd-mapping-suggest { kind, khd_values? }` (isSuperAdmin เหมือน /khd-mappings + aiLimiter) → `services/ai-khd.js`
  `suggestKhdMappings()`: รายการจาก `listKhdMappings(kind)` (services/khd.js — ย้ายคำต่อคำจาก GET /khd-mappings ใช้ร่วมกัน) ไม่ส่ง khd_values = เฉพาะสถานะ unmatched,
  ทีละ 40 ค่า สูงสุด 120 ต่อคำขอ, ส่งเลขลำดับ + ค่าใน KHD (+ ชื่อใน KHD) + รายการของระบบ `id: ชื่อ (รหัส)` → `parseSuggestions()` **ตัด id ที่ไม่อยู่ในตัวเลือก** (AI สร้างรายการเองไม่ได้), confidence 0–100
  — prompt ต้องมีกติกา "ชื่อตรงทุกตัวอักษรมาก่อน" (ทดลอง Gemini กับค่าที่ผู้ดูแลจับคู่แล้ว 11 ค่า: ไม่มีกติกา 10/11 — เลือก "(37)" แทน "(PP&P Excellence)", มี 11/11 — มี test คุม)
  — **ไม่บันทึกเอง** | UI ในหน้าต่างจับคู่ (kpi-manage): ปุ่ม "AI แนะนำการจับคู่" → ป้าย `item._ai` + ปุ่ม "ใช้" (`useKhdAi()` แค่ตั้ง `_pick`) → ผู้ดูแลกด "จับคู่" (saveKhdMap เดิม)
  — Test: `api/tests/ai-khd-mapping.test.js` (KHD จำลอง + callLlm mock), `kpi-manage.spec.ts`
- **ฟีเจอร์ 4 ผู้ช่วยคู่มือ (8 พ.ย. 2569):** `POST /ai/help-ask { question }` (authenticateToken + aiLimiter, PAGE_ACCESS_RULES exact → pageKey help) → `services/ai-help.js` `askHelp()`
  — ฐานความรู้ `api/data/help-kb.json` สร้างจาก help.html + สิทธิ์ใน help.ts (`sections[].roles`) ด้วย `node api/scripts/build-help-kb.js` (ไม่มี dependency — CI ของ api ไม่มีแพ็กเกจ frontend)
  แบ่งชิ้นตาม h2/h3/h4 + `*ngIf` แต่ละชิ้นมี audience = role ที่เห็นในหน้าคู่มือ (+ public) — **แก้ help.html/help.ts แล้วต้องรันสคริปต์ใหม่** (`tests/ai-help.test.js` ตรวจว่าไฟล์ตรงกับคู่มือ)
  เงื่อนไข `*ngIf` ในเนื้อหาคู่มือรองรับเฉพาะ `canSeeSection('x')` (||/&&) และ `isPublicView` — แบบอื่นสคริปต์ล้มโดยเจตนา (กันเนื้อหาจำกัดสิทธิ์หลุด) | `<section>` ระดับบนต้องมี `id="section-…"` (จุดอ้างอิงคำตอบ)
  — ค้น: Intl.Segmenter('th') + คู่คำติดกัน + BM25 เฉพาะชิ้นที่ role เห็น, ไม่ผ่านเกณฑ์ (คะแนน < 4 และคำตรงไม่เกินครึ่ง) = ตอบ `NOT_FOUND` **โดยไม่เรียก AI** | ปิด AI = 503 ก่อนค้นเสมอ (รวมกรณีไม่พบ/แคช)
  — prompt: บทบาท (ไม่มีชื่อผู้ใช้/หน่วยบริการ) + ชิ้นคู่มือ [n] (ตัดเลขข้อหัวข้อ — มีเลขแล้ว AI เรียก "เมนู 5. …") + คำถามที่ปิดเลขยาว/อีเมล (`maskQuestion`) → JSON {found, answer, sources}
  เลขอ้างอิงนอกช่วงถูกตัด, found=false = ไม่คืนแหล่งอ้างอิง (Gemini ส่งมาจริง), ไม่ตอบ JSON = ใช้ข้อความตรง — คืน `related` (หัวข้อที่ค้นได้) เสมอ | แคช 1 ชม. ต่อ role + คำถาม
  — UI `shared/ai-help-box.ts` บนหน้าคู่มือ (ไม่แสดงใน /help-public) ปุ่มหัวข้อ → `HelpComponent.onAiPick()` ขยายหัวข้อแล้วเลื่อนไป | ทดลอง Gemini 10 คำถาม (8 มีคำตอบ/1 นอกคู่มือ/1 เกินสิทธิ์) ผ่าน 10/10
  — Test: `api/tests/ai-help.test.js` (ใช้บัญชีแยกเมื่อเกิน aiLimiter 10 ครั้ง/นาที), `shared/ai-help-box.spec.ts`
- **ฟีเจอร์ 5 คุณภาพข้อมูล + อธิบายค่าผิดปกติ (8 พ.ย. 2569):** ตัวตรวจคำเตือนรายเดือน 2 สำเนาต้องตรงกัน: `api/kpi-anomaly.js` = `frontend/src/app/shared/anomaly.ts`
  (fixture ร่วม `api/tests/fixtures/anomaly-cases.json` = `shared/anomaly.cases.json` — jest บังคับไฟล์ตรงกัน; แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสทั้ง 2 ไฟล์)
  — (ก) `GET /kpi-results/manage/data-quality?year_bh=` (isSuperAdmin, pageKey kpi-results-manage) → `services/data-quality.js` `scanDataQuality()` **ตรวจแบบกฎ ไม่ใช้ AI** อ่านอย่างเดียว:
  ติดลบ / สูง-ต่ำ (detectAnomaly: เดือนอื่น → ปีงบที่แล้วจาก kpi_summary → เป้าหมาย) / ข้อความในตัวชี้วัดที่ผลงาน ≥ 80% เป็นตัวเลข (≥ 5 ช่อง) / ชื่อ "ร้อยละ" + เป้า ≤ 100 แต่ผลงาน > 100
  เฉพาะ is_active = 1, ชื่อหน่วยบริการดึงแยก (ไม่ JOIN chospital), คืน ≤ 1000 รายการ (counts ครบ) | `POST /ai/data-quality-explain { year_bh }` (isSuperAdmin + aiLimiter) server ตรวจใหม่เอง ไม่พบ = ไม่เรียก AI
  — (ข) `POST /ai/anomaly-explain { items }` (aiLimiter, pageKey dashboard) ≤ 20 ช่อง: client ส่ง indicator_id + ค่า 12 เดือน (รวมค่าที่ยังไม่บันทึก) + เป้าหมาย + ปีงบที่แล้ว —
  **server คำนวณคำเตือนใหม่ด้วย detectAnomaly (ไม่ใช้ข้อความจาก client), อ่านชื่อตัวชี้วัดจากฐาน (ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน), ค่าที่ไม่ใช่ตัวเลขส่งเป็น "ข้อความ"** ช่องที่ไม่เข้าเกณฑ์ = ตัด (ทั้งหมด = 422)
  — **ข้อสังเกตที่ระบบคำนวณ** `anomalyHints()`/`withBasisHint()`/`textHint()` (เท่ากับผลรวมเดือนก่อนหน้า = ยอดสะสม, ×/÷ 10/100/1000 ใกล้ค่ากลาง = เกิน/ตกหลัก, ร้อยละเกิน 100, เทียบปีที่แล้ว)
  ส่งเข้า prompt + แสดงบนหน้าจอ และ `KIND_CAUSES` = สาเหตุที่ AI เลือกได้ต่อประเภท — ⚠️ ทดลอง Gemini จริง: ไม่มีข้อสังเกต AI ตีความ 55 (= ผลรวม 5 เดือน) ว่า "ตั้งใจพิมพ์ 5" (3/5 → 5/5 หลังเพิ่ม)
  และสรุปทั้งปีคัดลอกรายการสาเหตุทั้งหมด (หลังให้เลือกตามประเภท = เลือกเฉพาะที่สอดคล้อง) — มี test คุม | ไม่ส่งรหัส/ชื่อหน่วยบริการและข้อความที่บันทึกจริงเข้า prompt
  — UI: `shared/data-quality-panel.ts` (หน้า kpi-results-manage) + `shared/ai-anomaly-explain.ts` (ปุ่ม `#btn-ai-anomaly` ข้างตัวนับค่าผิดปกติใน dashboard, `openAiAnomalyExplain()`) — AI ไม่แก้ค่า ไม่ห้ามบันทึก
  — Test: `api/tests/ai-quality.test.js`, `shared/anomaly.spec.ts` (fixture), `shared/ai-anomaly-explain.spec.ts`, `shared/data-quality-panel.spec.ts`, `dashboard.spec.ts`
- ⚠️ **ฐานทดสอบมีโทเคน LINE/Telegram จริง และชุดทดสอบไม่ได้บล็อกการส่งออกนอกเครื่อง** — server.js ล้มตอน require (เช่น ลืม import) = ตัวดัก uncaughtException ส่งแจ้งเตือนจริง
  (เกิดจริง 7 พ.ย. 2569 ขณะรัน route-inventory --write) — รันสคริปต์ที่ require server.js ด้วย preload ที่บล็อก net/fetch ออกนอก localhost เมื่อไม่แน่ใจ
- ชุดทดสอบห้ามเรียกผู้ให้บริการจริง: `jest.mock('@anthropic-ai/sdk')` / stub `global.fetch` / `jest.mock('../services/ai')` — Test: `api/tests/ai-core.test.js`, `ai-report-summary.test.js`,
  `shared/ai-summary-panel.spec.ts`, `shared/ai-settings-card.spec.ts`

### ระบบเตือนล่วงหน้า — คาดการณ์ผลงาน ณ สิ้นปีงบ (เริ่ม 8 พ.ย. 2569 ตามข้อเสนอแนวคิดการพัฒนา — ผู้ใช้สั่ง ทำทีละระยะ)
- ระยะ: 1) แบบจำลองคาดการณ์ + ระดับความเสี่ยง + ทดสอบย้อนหลัง ✅ → 2) หน้า "ตัวชี้วัดเสี่ยง" ตามขอบเขตสิทธิ์ ✅ → 3) สรุปรายสัปดาห์ผ่านช่องทางแจ้งเตือนเดิม ✅ → 4) AI อธิบายรายการเสี่ยง ✅
- `api/kpi-forecast.js` (ฟังก์ชันล้วน **ไม่ใช้ AI**) `forecastPair(pair, { through, method, watchPct, minPoints, missingRun })`:
  สะสม = run-rate เติมเดือนที่เหลือแล้วรวม | ค่าล่าสุด = ค่า ก.ย. จากแนวโน้มเชิงเส้น (ไม่ติดลบ) | สูตร = เติมเดือนแล้ว `evaluateFormula()` (สูตรอ้างปีที่แล้ว/ค่าเพิ่มเติมโดยไม่ส่งค่า = unsupported)
  — เดือนที่ผ่านแล้วแต่ว่างไม่เติม (ไม่เดาย้อนหลัง) | ระดับ: `evaluateTarget()` ตัวเดียวกับทั้งระบบ (คำนึงถึง ≤) ผ่าน = normal, ต่ำกว่าเป้า ≤ watchPct (10) = watch, เกิน = high
  | no_report = เดือนล่าสุดที่ควรรายงานว่างติดต่อกัน ≥ 2 (ตรวจก่อนคาดการณ์) | insufficient = < 3 เดือน | no_target | unsupported (ผลงานกรอกเอง)
  — `throughIndex(ปีงบ, วันที่)` = เดือนล่าสุดที่ควรรายงานแล้ว (ช้ากว่าเดือนปัจจุบัน 1 เดือน) | ความเชื่อมั่น low/medium/high ตามจำนวนเดือนที่มีข้อมูลและเดือนที่เหลือ
- **ทดสอบย้อนหลัง** `node api/scripts/forecast-backtest.js [ปีงบ] [เดือนตัด 0–11] [--json]` (อ่านอย่างเดียวจาก kpi_summary) — นับเฉพาะคู่ที่**มีข้อมูลหลังเดือนตัด**
  (ไม่งั้นผลจริง = ข้อมูลชุดเดียวกับที่ใช้คาดการณ์: ข้อมูลจริงปีงบ 2569 ส่วนใหญ่สิ้นสุด เม.ย.) — ผล 8 พ.ย. 2569 ตัดที่ มี.ค.: 340 คู่ linear ถูก 97.35%
  (เตือนครบ 100% เตือนแม่น 87.5%) > last 96.76% > blend 94.12% > ma3 93.82% → ค่าตั้งต้น `method: 'linear'` — ข้อมูลส่วนใหญ่คงที่ระหว่างเดือน วิธีพื้นฐาน (last) จึงแม่นใกล้เคียง
- **ระยะที่ 2 (8 พ.ย. 2569):** `services/forecast.js` `computeForecasts(scope, { year, through, watchPct })` — scope = `{ c, p }` จากผู้เรียก (route ใช้ `chartScopeClauses()` ของรายงาน — ไฟล์ routes ห้ามถูก require จาก services จึงรับเงื่อนไขเป็นพารามิเตอร์)
  อ่าน kpi_summary + คุณสมบัติตัวชี้วัด, เป้าหมายรายเดือนจาก kpi_results, ค่าเพิ่มเติมของสูตรจาก `loadBaseValues()` — คืน counts ทุกระดับ + items เฉพาะ high/watch/no_report (≤ 3000)
  — `through` (ดู ณ เดือน) ไม่เกิน `throughIndex()` | **ปีงบที่ปิดแล้วไม่ตรวจขาดการรายงาน** | **ตัวชี้วัดรายงานเป็นรอบ** (ปีงบที่แล้วหน่วยบริการที่รายงานมากที่สุด < 6 เดือน) ไม่ตรวจขาดการรายงาน
  — ⚠️ ข้อมูลจริง: ปีงบ 2569 มี 468 คู่ที่รายงานเดือนเดียว (เช่น RDU ประเมินปีละครั้ง) ถ้าไม่ยกเว้นจะเตือน "ขาดการรายงาน" ผิดหลายร้อยคู่ | ค่าตั้งค่าใน system_settings `forecast_*` (`getForecastSettings()` แคช 1 นาที)
  — `GET /report/forecast?year_bh=&through=` (routes/reports.js, pageKey charts จาก prefix /report/) + `by_indicator`/`by_district`
  — UI: แท็บที่ 3 "ตัวชี้วัดเสี่ยง" ในหน้ารายงานสถิติ `chart/risk-view.ts` (สร้างเมื่อเปิดแท็บครั้งแรก `openRisk()`) ตัวกรองยุทธศาสตร์/หน่วยงาน/โซน/อำเภอทำที่หน้าจอ (`filterRiskItems()`)
  ⚠️ ตัวเลือก `<option>` ห้ามมาจาก getter ที่สร้าง array ใหม่ทุกรอบ (NG0103 — พบใน spec) ให้คำนวณตอนโหลด
- **ระยะที่ 3 (8 พ.ย. 2569):** `jobs/forecast-digest.js` `runForecastDigest({ manual, preview, now, aiSummarize })` + `startForecastDigestScheduler()` (เริ่มใน server.js เฉพาะ require.main)
  — `isDue(cfg, now, lastDateKey)` วัน + เวลาไทยช่วง 2 นาที ไม่ส่งซ้ำวันเดียวกัน | คำนวณทั้งจังหวัด ไม่มีเสี่ยงสูง/ขาดการรายงาน = ไม่ส่ง (`reason: 'no_risk'`)
  | แจ้งเตือนในระบบ (notifications type info): super_admin = ภาพรวม, admin_ssj = เฉพาะหน่วยงานที่มีคู่เสี่ยงสูง (`buildDeptNotices()`) | อีเมล/Telegram = ภาพรวม (getNotifSettings, escape HTML)
  | ผลครั้งล่าสุด system_settings `forecast_digest_last_run` — `routes/forecast.js`: GET/PUT `/forecast/settings`, POST `/forecast/digest/run { preview }` (isSuperAdmin, PAGE_ACCESS_RULES prefix `/forecast/` → settings)
  — UI `shared/forecast-settings-card.ts` ในหน้าตั้งค่าระบบ | `AuthService.apiPut()` เพิ่มคู่กับ apiGet/apiPost | ⚠️ ชุดทดสอบ mock sendMail/sendTelegramDirect/getNotifSettings (ฐานทดสอบมีโทเคนจริง)
- **ระยะที่ 4 (8 พ.ย. 2569):** `services/ai-forecast.js` `explainForecast(fc, { userId, filters, refresh })` — `POST /report/forecast/ai-explain` (aiLimiter, prefix /report/ → charts)
  server คำนวณใหม่ตามขอบเขตผู้เรียกเสมอ + `applyRiskFilters()` (ความหมายเดียวกับ filterRiskItems ฝั่งหน้าจอ) ส่งจำนวน/ชื่อตัวชี้วัด/อำเภอ/ร้อยละที่คาด **ไม่มีรหัส/ชื่อหน่วยบริการ**
  ไม่มีรายการเสี่ยง = ไม่เรียก AI | `forecastAiSummarizer(userId)` ส่งให้สรุปรายสัปดาห์ (ตั้งค่า `forecast_digest_ai`, ล้มเหลว = ส่งต่อพร้อม `ai_error`)
  — ⚠️ ทดลอง Gemini จริง (ปีงบ 2569 ณ มี.ค.): ตัวเลข/ชื่อถูกทุกค่า แต่เขียน "หน่วยงาน 411 รายการ" แทน 411 คู่ → prompt บังคับใช้คำว่า "คู่" (มี test คุม)
  — UI `shared/ai-forecast-panel.ts` ในแท็บตัวชี้วัดเสี่ยง (`aiParams` คืน object เดิมเมื่อค่าไม่เปลี่ยน กัน NG0100)
- Test: `api/tests/kpi-forecast.test.js`, `api/tests/forecast-route.test.js`, `api/tests/forecast-digest.test.js`, `api/tests/ai-forecast.test.js`, `shared/ai-forecast-panel.spec.ts`, `chart/risk-view.spec.ts`, `shared/forecast-settings-card.spec.ts`

### ศูนย์งานผู้ดูแล + แจ้งเตือนหน่วยบริการที่ยังไม่ส่งผลงาน (22 พ.ย. 2569 — ระยะ 4 ของแผน lean งานผู้ดูแล; ผู้ใช้เลือก: หน้าใหม่ในเมนูข้าง เปิดผู้ดูแลทุกระดับ, เตือนในระบบ + LINE/อีเมล, กำหนดส่ง = วันที่ N ของเดือนถัดไป)
- pageKey `work-center` (`PAGE_ACCESS_DEFAULT_ENABLED` = ROLES_ANY_ADMIN, rule prefix `/work-center/`) — หน้า `frontend/src/app/work-center/` (lazy), เมนูข้างทั้ง 2 แบบ, `PAGE_GUIDES['work-center']`
- `services/report-scope.js`: **`chartScopeClauses()` ย้ายจาก routes/reports.js** (ใช้ร่วม) + `resultScopeFor(user)` ขอบเขตเดียวกันบน `kpi_results r` / `kpi_indicators i` (user = null = ทั้งจังหวัด; รายชื่อหน่วยบริการของอำเภอดึงแยก ไม่ JOIN chospital)
- `services/work-center.js`: วันที่ (เวลาไทย) `defaultTargetMonth()` = เดือนก่อนหน้า, `dueDateOf(ปีงบ, เดือน, N)`, `isReminderDue(cfg, now)` = กำหนดส่ง − k วัน ณ เวลาที่ตั้ง (ช่วง 2 นาที) |
  `findMissingPairs(user, ปีงบ, เดือน)` = คู่ที่มีแถวใน kpi_results ปีงบนั้นแต่เดือนนั้นผลงานว่าง — **0 = ส่งแล้ว**, ผลงานข้อย่อย/กิจกรรมเดือนนั้น = ส่งแล้ว, ไม่นับ `result_manual`, `quarter_mode = 'quarter'` เดือนกลางไตรมาส, ตัวชี้วัดรายงานเป็นรอบ (`PERIODIC_MAX_MONTHS` ของ forecast)
  — ⚠️ คอลัมน์ ธ.ค. ของ kpi_summary ชื่อ **`dece`** (ไม่ใช่ `dec` — คำสงวน SQL)
- `routes/work-center.js`: `GET /work-center/summary|review-queue|missing` (ตามขอบเขตผู้เรียก) | `GET /work-center/data-quality` + `PUT /work-center/reminder-settings` + `POST /work-center/reminders/preview|send-now` + `GET /work-center/reminders/status` = **requireSuperAdminStrict**
  — **send-now = งานเบื้องหลัง** (`startReminderJob()` คืน 202, ครั้งละงาน = 409 `REMINDER_BUSY`, หน้าจอดู status ทุก 2 วินาที — เดิม await ทั้งรอบ production ได้ 504) ส่ง LINE/อีเมลพร้อมกัน 5 ข้อความ
  — การอนุมัติ/ส่งกลับไม่มีเส้นทางใหม่: ติ๊กเลือกในแท็บรอตรวจสอบ (`approveSelected()`/`rejectSelected()` → `buildApprovePayload`/`buildRejectPayload` ชุดละ `REVIEW_BATCH` 100 ผ่าน /approve-kpi, /reject-kpi เดิม; คิวแนบ `pending_months`)
    หรือปุ่ม "ตรวจ" เปิด `/dashboard?q=<รหัสหน่วยบริการ ชื่อตัวชี้วัด>&year=` (`applyDeepLinkParams()` ใน dashboard — ค้นหาด้วย q เดิม) | เมนูข้างแสดง pendingKpiCount (`#wc-menu-badge`)
  — **ปลดล็อคเดือนที่ยังไม่มีผลงาน** (ข้อมูลที่อนุมัติทั้งปีก่อนมีอนุมัติรายเดือน): `services/unlock-future.js` `findLockedFutureMonths()` = เดือนล็อค + ผลงานว่าง + หลังเดือนล่าสุดที่มีผลงาน (รวมข้อย่อย/กิจกรรม) ข้ามคู่ผลงาน/ร้อยละกรอกเอง และ Appeal
    | `GET /work-center/locked-future` (ตัวอย่าง) + `POST /work-center/unlock-future-months { year_bh, confirm: ปีงบ }` (requireSuperAdminStrict) คำนวณใหม่ในธุรกรรม ไม่รับรายการจาก client, log `UNLOCK_FUTURE_MONTHS` — ไม่แก้อัตโนมัติ | Test: `api/tests/lean-extras.test.js`
- **ผู้รับ + เนื้อหา (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ส่งเฉพาะ**ปีงบปัจจุบัน** (`fy.currentFiscalYear()` — preview/send-now ปีอื่น = 400 `NOT_CURRENT_FY`, งานตามเวลาเดือน ก.ย. ที่เตือนใน ต.ค. = `reason: not_current_fy` ไม่ส่ง) | `assignPairs(pairs, recipients, deptOf)` (ฟังก์ชันล้วน) ผู้รับแต่ละคน = คู่ของ hospcode ตนเอง เท่านั้น; role ใน ROLE_SCOPE_OWN_DEPT เฉพาะตัวชี้วัดที่ dept_id อยู่ในกลุ่มงานหลัก + กลุ่มงานเพิ่มเติมที่อนุมัติ (ไม่มีกลุ่มงาน = ไม่ได้รับ `no_dept_users`), admin_hos/sso/cup = ทุกกลุ่มงานของหน่วยบริการตนเอง (admin_cup ไม่ได้รับของทั้งอำเภอ) — ในระบบ = notifications **รายผู้ใช้** (เดิมระดับ hospcode → ผู้ใช้กลุ่มงานอื่นเห็น), ข้อความมีชื่อตัวชี้วัด ≤ 10, ผู้รับ `RECIPIENT_ROLES` รวม user_ssj/admin_ssj, ผลรวม `recipients`/`unassigned_pairs`, ความคืบหน้า `recipients_done/total` — ชุดทดสอบ spy `currentFiscalYear` (ข้อมูลอยู่ปีงบ 2501)
- `jobs/result-reminder.js` (เริ่มใน server.js เฉพาะ require.main): ค่าตั้งค่า `reminder_enabled` (ค่าตั้งต้น false) / `_due_day` 10 (1–28) / `_days_before` [3,1] / `_time` 09:00 / `_channels` {inapp,line,email} / `_max_messages` 500 + `reminder_last_run`
  — ในระบบ = 1 แจ้งเตือนต่อผู้รับ (notifications ระดับ user_id, type info), LINE `sendLineToUser` (เคารพสวิตช์ผู้ใช้), อีเมล — ผู้รับ = ผู้ใช้ที่ hospcode ตรง + role ใน `RECIPIENT_ROLES` | **กันส่งซ้ำด้วย `kpi_reminder_log` (INSERT IGNORE ก่อนส่ง)** stage `d<k>` / `m<วันที่>` (สั่งเอง)
- Test: `api/tests/work-center.test.js` (mock core/notify — ฐานทดสอบมีโทเคนจริง), `work-center/work-center.spec.ts`, `dashboard.spec.ts`

### kpi-manage Hospitals tab
- 5 tabs: ตัวชี้วัด / หมวดหมู่หลัก / ยุทธศาสตร์ / หน่วยงาน / **หน่วยบริการ**
- CRUD endpoints `/hospitals` (super_admin): GET/POST/PUT/DELETE
- DELETE ตรวจ users + kpi_results อ้างอิงก่อน — block ถ้ามี
- Modal fields: hoscode (PK, disabled เมื่อ edit) / hosname / hostype (จาก chostype) / distid (จาก co_district, auto-fill provcode+distcode) / zone (ว่าง = ตามอำเภอ)
- Filter row: อำเภอ + ประเภท (เพิ่มเติมจาก search + count badge)
- chospital ไม่มี is_active → ซ่อน toggle column สำหรับแท็บนี้

### น้องคิดดี 3 มิติ + กล่องคำพูดมังงะ (19 พ.ย. 2569 — ผู้ใช้สั่ง 3 ระยะ: 1) ตัวละคร 3D + คุยในหน้า login ✅ 2) ผู้ช่วยทุกหน้าหลัง login ✅ 3) ตัวแทน AI ทั่วระบบ ✅)
- ผู้ใช้เลือก: **ปั้นโมเดล 3D ด้วยโค้ด** (three.js `0.187.0` — ไม่มีไฟล์โมเดล; ต้นแบบหลายมุม `public/mascot/korat-d-3.jpg`/`korat-d-2.gif` ไม่อยู่ใน git) | บทพูดหน้า login **เตรียมไว้ ไม่เรียก AI** (ไม่เปิดช่อง AI ให้ผู้ที่ยังไม่เข้าสู่ระบบ)
- `frontend/src/app/shared/mascot/`: `mascot-model.ts` (`buildMascot()` ปั้นหัวจอ/หูฟัง/หัวใจ/ลำตัว/ตรา/แขน-ขามีข้อต่อ/ผ้าคลุม, `loadThree()` = dynamic import แยก chunk — **ห้าม import three แบบปกติ** ไม่งั้นเข้า initial bundle)
  | `mascot-pose.ts` (ท่าทางฟังก์ชันล้วน: idle/wave/point/aimLeft/aimRight/fly/hover/sit/talk/think/shy/cheer/walk + `blendJoints` เปลี่ยนท่าต่อเนื่อง) | `mascot-face.ts` (ใบหน้าวาดลง canvas → texture ของจอ: กะพริบตา ขยับปาก อารมณ์)
  | `mascot-dialog.ts` (บทสนทนา `DialogScript`/`resolveNode`, `LOGIN_SCRIPT`, `graphemes()` พิมพ์ทีละตัวไม่แยกสระ/วรรณยุกต์ไทย, `bubblePath()` speech/shout/think) | `mascot-motion.ts` (`stepFly`/`poseOf`)
  | `mascot-stage.ts` `<app-mascot-stage>` (render นอก Angular zone, ข้อความเขียน DOM ตรง, CD เฉพาะเปิด/ปิด/ตัวเลือก; ไม่มี WebGL = ภาพนิ่ง `korat-d-fly.webp`) | `mascot.service.ts` `MascotService.say({ node | text })` ให้หน้าอื่นสั่งพูด
- บทสนทนา: `pointAt` = บินไปยืนนอกกล่อง `avoid` แล้วชี้ element นั้น (ต้องมี id บนหน้า เช่น `#username`, `#btn-register-link`, `#btn-forgot-password`, `#btn-thaid`), `nav:/path` = เปลี่ยนหน้า, ทักทายครั้งเดียวต่อ session (`greetKey`)
- **ระยะที่ 2 ผู้ช่วยทุกหน้า:** `mascot-assistant.ts` `<app-mascot-assistant>` ใน layout.html (stage `[dock]="true"` จอดมุมขวาล่าง, ท่าเล่นเป็นระยะ, `(action)` รับคำสั่งจากตัวเลือก)
  — **แนะนำครบทุกปุ่มทุกเมนูตามผังการทำงาน (26 พ.ย. 2569 — ผู้ใช้สั่ง):** `GuideStep.flow` = ชื่อขั้นตอนงาน (แสดงในกล่อง ไม่อ่าน), `soft` = ขั้นของหน้าต่าง/โหมดที่เปิดหลังกดปุ่มก่อนหน้า (เห็นเป้าหมาย = ชี้, ไม่เห็น = พูดอย่างเดียว ไม่ถูกตัด)
    ตัวช่วย `B()` ปุ่มตามข้อความ / `T()` ตาม title / `C()` CSS / `soft()` — ชื่อปุ่มตรวจกับหน้าจอจริงด้วย `tools/video-guide/probe-all.js` (ฐานทดสอบ) | สคริปต์วิดีโอขยายตามเดียวกัน (ปุ่มเสี่ยง = ชี้อย่างเดียว ไม่กด)
  — คำแนะนำรายหน้า `mascot-guides.ts` `PAGE_GUIDES` (key = pageKey ใน app.routes; ไม่มี pageKey = ส่วนท้ายของ path) เป้าหมาย = CSS และ/หรือข้อความบนปุ่ม (`findTarget()` เฉพาะที่มองเห็น)
  ขั้นที่หาเป้าหมายไม่เจอตอนเริ่มถูกตัด | ชี้ = ใส่ `data-mascot-target` + เลื่อนให้เห็น + วงไฮไลต์ (`.ms-ring` ตามการเลื่อนทุกเฟรม)
  — **หน้าใหม่ที่มี pageKey ต้องเพิ่มใน PAGE_GUIDES** (spec ตรวจทุก pageKey ใน app.routes) | วิดีโอคู่มือ = `HelpVideoService` ตามสิทธิ์ (`video` = id หัวข้อ)
  — เปิด-ปิด: `system_settings.mascot_assistant_enabled` (ใน `/system/maintenance-status`, สวิตช์ `#mascot-assistant-enabled`) + ผู้ใช้ซ่อนเองที่เมนูโปรไฟล์ (`#btn-toggle-mascot`)
  + "ไม่ต้องทักเมื่อเข้าหน้าใหม่" — `MascotService` เก็บ localStorage แยกตามบัญชี (`bindUser`) | Test: `shared/mascot/mascot-assistant.spec.ts`, `api/tests/login-mascot.test.js`
- **ระยะที่ 3 ตัวแทน AI:** แผง AI ทั้ง 6 (ai-summary-panel, ai-forecast-panel, ai-anomaly-explain, ai-formula-helper, ai-help-box, data-quality-panel) ใช้ `<app-mascot-avatar>` ในหัวแผง
  + `MascotService.aiThinking()` ตอนเริ่ม / `aiDone(ข้อความ, hostEl)` เมื่อสำเร็จ (ชี้เฉพาะเมื่อแผงอยู่ในจอ `inViewport`) / `aiFailed()` — **แผง AI ใหม่ต้องทำแบบเดียวกัน** (ข้อความจาก AI จริงยังแสดงในแผง ไม่ใช่ในกล่องคำพูด)
  — คำสั่งพูดจากแผงไม่ขัดจังหวะขณะผู้ใช้กำลังเลือกตัวเลือก/พิมพ์คำถาม | "ถามน้องคิดดี (AI)" ในเมนูผู้ช่วย (เฉพาะ `aiFeatureOn(status,'help')`) → ช่องพิมพ์ในกล่องคำพูด (`DialogNode.input` → action `ask:<ข้อความ>`)
  → `askAiHelp()` เส้นทางเดิม → `answerNode()`: ข้อความล้วน (textContent) ≤ 420 ตัว + `note` "ข้อความจาก AI — โปรดตรวจสอบ" + ปุ่มหัวข้อ (anchor `[a-z0-9-]` เท่านั้น) → `/help?section=<id>` (help.ts ขยายแล้วเลื่อนไป)
- **เสียง Google Gemini TTS (26 พ.ย. 2569 — ผู้ใช้เลือก: Gemini TTS ทั้งไฟล์เสียงน้องคิดดี เสียงบรรยายวิดีโอคู่มือ และอ่านคำตอบ AI แบบสด, น้ำเสียงชายวัยหนุ่ม สดใส เป็นกันเอง):**
  `api/lib/gemini-tts.js` (ไม่มี dependency — ใช้ร่วม backend + tools) `synthesize({ apiKey, text, model, voice, style })` → WAV + ms + ซองความดัง (0–9 ราย 1/25 วินาที) — Interactions API `POST /v1beta/interactions`
  (รุ่น `*-preview-tts` = generateContent) ค่าตั้งต้น `gemini-3.8-flash-tts` / เสียง `Achird` (ผู้ใช้ฟังตัวอย่าง Puck/Achird/Sadachbia/Zubenelgenubi แล้วเลือก — `tools/video-guide/voice-samples.js`) / `DEFAULT_STYLE` (คำกำกับน้ำเสียง ไม่ถูกอ่าน) คีย์ส่งใน header `x-goog-api-key` เท่านั้น | ตัดความเงียบหัว-ท้าย
  — **เสียงแบบสด:** `services/tts.js` system_settings `tts_enabled` (ไม่มีค่า = เปิด) / `tts_api_key_enc` (ไม่มี = คีย์ผู้ช่วย AI เมื่อ ai_base_url เป็น generativelanguage.googleapis.com) / `tts_model` / `tts_voice` / `tts_style` / `tts_daily_limit` (500)
  `GET /tts/status` + `POST /tts/speak { text ≤ 600 }` (authenticateToken + `ttsLimiter` 40/นาที) แคชในหน่วยความจำ 200 ประโยค, โควตานับ ai_usage_logs feature `tts` (ไม่เก็บข้อความ) | `GET|PUT /tts/settings` + `POST /tts/test` (isSuperAdmin, PAGE_ACCESS_RULES → settings)
  — **`GET /settings` ตัด `tts_api_key_enc`** | ข้อผิดพลาดสิทธิ์จากผู้ให้บริการ = 502 (ห้าม 401) | หน้าจอ: การ์ด `shared/tts-settings-card.ts` (`#set-tts` อยู่ในส่วน `#set-login-page` น้องคิดดี — ผู้ใช้สั่ง 26 พ.ย. 2569, ช่องคีย์ `#tts-api-key` บนสุด), ผู้ช่วยตั้ง `MascotService.setLiveTts()` เมื่อ /tts/status เปิด
  → `VoicePlayer.live` ขอเสียงของประโยคที่ไม่มีไฟล์พร้อมกันทุกประโยค (ส่ง `speakable()`) ล้มเหลว = speechSynthesis | หน้าเข้าสู่ระบบไม่มีเสียงแบบสด — Test: `api/tests/tts.test.js`, `mascot-voice.spec.ts`, `tts-settings-card.spec.ts`
  — **ไฟล์เสียงล่วงหน้า/วิดีโอ:** `tools/video-guide/lib/tts.js` ใช้ Gemini เมื่อมี `GEMINI_API_KEY` (ตัวแปร หรือ `tools/video-guide/.env` — gitignore) ไม่มี = Edge th-TH-NiwatNeural (เตือน) | `VG_TTS=edge|gemini`, `VG_TTS_VOICE/MODEL/STYLE/RPM`
  ค่าเสียงอยู่ในคีย์แคช | `build-mascot-voice.js` เก็บ `s` (ไฟล์ต้นฉบับในแคช) ใน index.json → เปลี่ยนเสียง = แปลงไฟล์ใหม่ทับชื่อเดิม | ⚠️ ชุดทดสอบห้ามเรียก Google จริง (stub fetch)
- **เสียงพูด (20 พ.ย. 2569 — ผู้ใช้เลือก: ไฟล์เสียงสร้างล่วงหน้า + เสียงเบราว์เซอร์สำรอง, เปิดเป็นค่าตั้งต้นมีปุ่มปิด):** `mascot-voice.ts` `VoicePlayer` เล่น `public/mascot/voice/<voiceKey>.mp3`
  (เสียง th-TH-NiwatNeural ตัวเดียวกับวิดีโอคู่มือ) ตาม `ResolvedNode.voice` (ช่วงประโยค — ไม่ระบุ = ข้อความในกล่อง) ปากขยับตามซองความดังใน index.json, ความเร็วพิมพ์ปรับให้จบพร้อมเสียง, ปิดเองรอพูดจบ
  — ไม่มีไฟล์ (คำตอบ AI/ข้อความผิดพลาด) = `speechSynthesis` ทันที (`clipFor()`: ดัชนีโหลดแล้วแต่ไม่มีคีย์ = ไม่ขอไฟล์ — เดิม 404 ใน console) เสียงไทยของเบราว์เซอร์ (ไม่มีเสียงไทย = ไม่อ่าน) | เบราว์เซอร์บล็อกเสียงก่อนคลิกแรก → เก็บไว้เล่นเมื่อผู้ใช้คลิก/กดแป้น
  — **แก้/เพิ่มข้อความในบทพูด (LOGIN_SCRIPT, PAGE_GUIDES, assistantScript, AI_SAY) ต้องรัน `node tools/video-guide/build-mascot-voice.js` แล้ว commit ไฟล์ใน public/mascot/voice/** (spec ล้มถ้าประโยคใดไม่มีไฟล์เสียง)
  ประโยคที่ประกอบจากหลายส่วนให้ระบุ `voice: [...]` เป็นช่วงที่ใช้ซ้ำได้ (เช่น คำแนะนำหน้า + "มีอะไรให้ผมช่วยไหมครับ?") | `speakable()` ขยายคำย่อ (ต.ค., ThaID, KHD) ก่อนสังเคราะห์
  — เปิด-ปิด: `system_settings.mascot_voice_enabled` (maintenance-status, สวิตช์ `#mascot-voice-enabled`) + ปุ่มลำโพง `.ms-mute` ในกล่อง (`MascotService.voiceMuted$`, localStorage `kpi_mascot_voice_off`) | Test: `shared/mascot/mascot-voice.spec.ts`
- **กิจกรรม + ไอพ่น + ลาก (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-activity.ts` (`Activity` air/hover/land/stand/walk/sit/sleep, `planRest()`, `groundYOf()` = เท้าแตะขอบล่างจอ, `loadHome/saveHome` localStorage `kpi_mascot_home`)
  — stage `updateActivity()`/`nextAct()`: หน้า login บินแล้วลงจอดเป็นระยะ (เดิน → นั่ง/นอน → บินขึ้น), ผู้ช่วยยืนที่จุดจอด (บางรอบเดินออกแล้วกลับ/นั่ง/นอน) — มีบทพูด/คลิก/ลาก = `wake()`
  | ไอพ่น `updateJets()` (กรวยเรืองแสง 3 ชั้นใต้รองเท้า แรงตามความเร็ว ดับเมื่อไม่ได้ลอย) — **กล้องเว้นที่ใต้เท้า** (`cam (0,0.9,4.85)` + canvas ใหญ่ขึ้น) ถ้าปรับกล้องต้องแก้ `groundYOf` ตาม
  | ท่า `sleep` (นอนตะแคงหันหน้า + `rootX`) / `drag` + หน้า `sleep` + Zzz (`.ms-zzz`) | ลาก: pointer events บน `.ms-fly` (ขยับ > 6px = ลาก, `suppressClick`), วางใกล้ขอบล่าง = ยืน, กลางจอ = ลอย (ผู้ช่วยจำตำแหน่ง + เมนู `home:reset` "กลับไปมุมขวาล่าง")
  — Test: `shared/mascot/mascot-activity.spec.ts`
- **ขนาด 3 ขนาด + สเกลตามจอ (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-size.ts` `mascotPx(size, dock, w, h)` = `SIZE_BASE` (dock 112/146/186, roam 150/200/250 — "กลาง" = ขนาดเดิม) × `viewportScale()` (กว้าง ≤ 375 = 0.68 → ≥ 1280 = 1 เส้นตรง, จำกัดด้วยสูง × 1.8) ≤ 45% ของด้านสั้น
  — ขนาดที่ใช้ = `MascotService.size$` (ผู้ใช้เลือก, localStorage `kpi_mascot_size`, ไม่แยกบัญชี) ก่อน แล้ว `system_settings.mascot_size` (maintenance-status, ค่าผิด/ไม่มี = medium, ปุ่ม `#mascot-size` ในหน้าตั้งค่าระบบ) → stage `[sizeDefault]`
  | stage คำนวณขนาดทุกเฟรมและ `renderer.setSize()` เมื่อเปลี่ยน (หมุนจอ/ปรับหน้าต่าง/เลือกขนาด) | เมนู "ปรับขนาดน้องคิดดี" = `sizeNodes()` ใน mascot-dialog (ใส่ทั้ง LOGIN_SCRIPT และ assistantScript) คำสั่ง `size:*` จัดการใน stage — Test: `shared/mascot/mascot-size.spec.ts`, `api/tests/login-mascot.test.js`
- **ชุดเทศกาล (21 พ.ย. 2569 — ผู้ใช้สั่ง: เปลี่ยนชุด/เครื่องประดับตามเทศกาลไทยและสากลให้ครบ):** `mascot-festival.ts` `FESTIVALS` 19 เทศกาล (ลำดับ = ความสำคัญเมื่อช่วงซ้อน — ย่าโมมาก่อนอีสเตอร์) แต่ละเทศกาลมี before/after (ช่วงวัน), `greet` (พูดออกเสียง — เพิ่ม/แก้ต้องรัน build-mascot-voice), `outfit` (cape/shell/hat/neck/sash/flag/prop)
  — วันที่: fixed / rule (`childrenDay()`, `easterDate()`) / lunar = `LUNAR_DATES` (ตรวจกับประกาศ 21 พ.ย. 2569: พุทธ+ลอยกระทง+ไหว้พระจันทร์+กินเจ ถึง ค.ศ. 2027, ตรุษจีนถึง 2030) **ทับด้วย `system_settings.mascot_festival_dates`** ที่ผู้ดูแลกรอก (JSON {ปี ค.ศ.: {id: YYYY-MM-DD}}) — ปีที่ไม่มีวันที่ = ไม่เปลี่ยนชุดในวันนั้น **ห้ามเดาวันที่จันทรคติใส่ตาราง** (ราชการประกาศล่วงหน้า 1–2 ปี — ตรวจกับประกาศก่อนเพิ่ม)
  | `thaiDateKey()` = วันที่ UTC+7 | `system_settings.mascot_outfit` = auto (ค่าตั้งต้น) | none | id เทศกาล — maintenance-status ส่งทั้ง 2 ค่า (ตรวจรูปแบบใน routes/users.js, frontend ตรวจซ้ำ `sanitizeFestivalDates()`) → `MascotService.setOutfitConfig()` (login + assistant) / `outfitPreview$` (ลองชุดในหน้าตั้งค่า ไม่บันทึก)
  | `mascot-outfit.ts` `dressMascot(L, rig, spec)` → { update(t), dispose() } — rig มี `head`/`hands`/`capeMat`/`capeColor` | **หมวกต้องอยู่ใน `sideHat()`** (มุมหัวขวา + เลื่อนมาด้านหน้า: กล้องเห็นเหนือหัวได้ราว 0.3 หน่วย สูงเกิน = ถูกตัดขอบ, วางกลางความลึก = หัวบัง — พบจากภาพทดสอบ) ของถืออยู่มือซ้าย (มือขวาใช้ชี้/โบก) ขยาย 1.35 เท่า
  | stage `refreshOutfit()` เมื่อค่าเปลี่ยน + ทุก 60 วินาที (ข้ามเที่ยงคืน), `festivalGreet()` วันละครั้งต่อเครื่อง (`kpi_mascot_fest_greeted`) ไม่ขัดบทที่กำลังพูด | หน้าตั้งค่า: `shared/mascot-festival-card.ts` (`festivalRows()`)
  — Test: `shared/mascot/mascot-festival.spec.ts` (ปฏิทินทุกเทศกาล + สร้างทุกชุดบนโมเดลจริง), `api/tests/login-mascot.test.js`
- **ลายน้ำพื้นหลังตามเทศกาล (24 พ.ย. 2569 — ผู้ใช้สั่ง):** `shared/festival-backdrop.ts` `<app-festival-backdrop>` ชั้นพื้นหลังใน layout.html + login.html (absolute inset-0, pointer-events none, ซ่อนตอนพิมพ์) — **เทศกาลเดียวกับชุดเสมอ** (`activeFestival()` จาก `MascotService.outfit$` + `outfitPreview$`, ตรวจทุก 1 นาที)
  | `festival-backdrop-theme.ts` (ฟังก์ชันล้วน) `FESTIVAL_BACKDROPS` ลวดลาย/สี ต่อ id — **เพิ่มเทศกาลใน FESTIVALS ต้องเพิ่มลายด้วย** (spec ตรวจครบ) ลวดลาย SVG วาดในโค้ด (`motifSvg`, ห้ามอีโมจิ/ข้อความ) ความทึบ .14 / โหมดมืด .16 + brightness(2.2) (ตรวจด้วยภาพทั้ง 2 โหมด)
  | `system_settings.festival_backdrop_enabled` (ไม่มีค่า = เปิด) ใน maintenance-status → `MascotService.setBackdropEnabled()` (login + ผู้ช่วย), สวิตช์ `#festival-backdrop-enabled` หน้าตั้งค่า (เห็นผลทันที) — Test: `shared/festival-backdrop.spec.ts`, `api/tests/login-mascot.test.js`
- **ปรับวันที่เปลี่ยนชุดอัตโนมัติเมื่อขึ้นปีใหม่ (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `system_settings.mascot_festival_auto` (ไม่มีค่า = เปิด) — `jobs/mascot-festival.js` ทุก 1 ชม. → `services/mascot-festival.js` `refreshFestivalDates()` เมื่อ `isRefreshDue()` (ไม่เคยดึง / ปีของเวลาไทยเปลี่ยน / ครบ 7 วัน; ล้มเหลวพัก 6 ชม.)
  ดึงไฟล์ iCalendar `mascot_festival_ics_url` (ว่าง = Google "วันหยุดในไทย" `DEFAULT_ICS_URL`; https เท่านั้น) → `parseHolidayIcs()` (ข้ามวันหยุดชดเชย/ตรุษจีนวันที่ 2–3, ชื่อไทย+อังกฤษ) → `mascot_festival_dates_auto` = { dates, fetched_at, last_try, error, count } — ล้มเหลว = คงวันที่เดิม
  — ⚠️ ปฏิทินนี้มีแค่ มาฆะ/วิสาขะ/อาสาฬหะ/ตรุษจีน (ไม่มีออกพรรษา ลอยกระทง ไหว้พระจันทร์ กินเจ) และวันพุทธของปีที่ยังไม่ประกาศจะยังไม่มี → frontend `mascot-lunar.ts` คำนวณต่อ: `datesFromAsalha()` (+1/+89/+118 วัน — ตรวจวันจริง 2563–2570), `chineseFestivalDates()` (Meeus: เดือนจีน = เดือนดับเวลาปักกิ่ง, เดือน 1/8/9 = เดือนที่มีจงชี่ 330°/180°/210°)
  — ⚠️ **ปัญหาปฏิทินจีนปี 2033**: สูตรได้ตรุษจีน 2034 ผิด → ตาราง `LUNAR_DATES['2034']` แก้ไว้ (ตารางมาก่อนคำนวณ) | ลำดับแหล่ง `festivalMainDate(f, y, dates, ext)`: admin → auto → table → derived/astro (`ext.compute` = เปิดอัตโนมัติ)
  | maintenance-status คืน `mascot_festival_auto` + `mascot_festival_dates_auto` (อ่านใน query เดียวกัน — ถูกเรียกทุก 3 วินาทีจากหน้า login) | `GET /mascot/festival-dates/status` + `POST /mascot/festival-dates/refresh` (isSuperAdmin, ไม่อยู่ใน PAGE_ACCESS_RULES)
  — Test: `api/tests/mascot-festival-dates.test.js` (fetchImpl/global.fetch stub — **ห้ามดึงปฏิทินจริงในชุดทดสอบ**), `shared/mascot/mascot-lunar.spec.ts`
- **แจ้งข่าว (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-news.ts` (ฟังก์ชันล้วน) `newsQueue()` = ประกาศ `is_active` + `mascot_announce` (คีย์ `a:id:updated_at` — แก้ประกาศ = แจ้งใหม่) → รุ่นล่าสุดของ `CHANGELOG` (`changelog/changelog-data.ts`) ภายใน `UPDATE_NEWS_DAYS` 30 วัน
  — ผู้ช่วยตรวจหลังเข้าระบบ 2.5 วินาที + `NEWS_POLL_MS` 10 นาที (GET /announcement/active), กำลังพูดอยู่ = ลองใหม่ 20 วินาที, รอผลรอบแรก = ไม่ทักหน้าใหม่ | "รับทราบ" = `MascotService.markNewsSeen()` (localStorage `kpi_mascot_news_seen_<id>`; ข่าวอัปเดตบันทึกทุกรุ่น), "ไว้ทีหลัง" = ไม่แจ้งซ้ำรอบนี้ | เมนู `news:open` แสดงเสมอ
  — ⚠️ ผู้ช่วยโหลด CHANGELOG ด้วย dynamic import (นำเข้าตรง = initial bundle +470 KB เพราะผู้ช่วยอยู่ใน layout) | พูดเฉพาะ `NEWS_SAY` (มีไฟล์เสียง) เนื้อหาในกล่อง | `system_announcements.mascot_announce/mascot_text` (≤ 300 ข้อความล้วน — `mascotFields()` routes/announcements.js), `system_settings.mascot_news_enabled` (ปิดเฉพาะข่าวอัปเดต) | Test: `mascot-news.spec.ts`, `api/tests/mascot-news.test.js`
- **ห้ามใช้อีโมจิในบทพูด** (บางเครื่องแสดงเป็นกล่อง) | Test: `shared/mascot/mascot.spec.ts` (ทุกตัวเลือกชี้บทที่มีจริง, ทุกท่าค่าครบ), `login.spec.ts`, `login-mascot.spec.ts`

### น้องคิดดีบินในหน้าเข้าสู่ระบบ (19 พ.ย. 2569 — ผู้ใช้เลือก: 3 มิติด้วย CSS, เปิด-ปิด 2 ชั้น — ระยะที่ 1 ด้านบนแทนการแสดงผลแล้ว คงสวิตช์เปิด-ปิดเดิม)
- `shared/login-mascot.ts` `<app-login-mascot>`: ภาพ `public/mascot/korat-d-fly.webp` (สร้างด้วย `node tools/video-guide/build-mascot.js --full <ไฟล์> 260` — ไม่แก้ด้วยมือ) ซ้อนหลายชั้นตามแกน Z = ความหนา
  + หมุนตามความเร็ว (`poseOf()`) + ย่อ/ขยายตามความลึก + เงาพื้น + ไอพ่น — การเคลื่อนที่ `stepFly()` (ฟังก์ชันล้วน) รันนอก Angular zone ด้วย requestAnimationFrame แก้ style ตรง (ห้ามผูกกับ change detection)
  — ทับ `[data-login-card]` = z-index 5 (หลังเนื้อหา z-10) + pointer-events none (**ห้ามบังช่องกรอก/ปุ่มเข้าสู่ระบบ**) | prefers-reduced-motion = ลอยนิ่ง
- เปิด-ปิด: `system_settings.login_mascot_enabled` (ไม่มีค่า = เปิด) ส่งใน `GET /system/maintenance-status` (public) — สวิตช์ในหน้าตั้งค่าระบบ (`#login-mascot-enabled`)
  + ผู้เข้าชมซ่อนเองด้วยปุ่ม `#btn-login-mascot` (localStorage `kpi_login_mascot` = off) — Test: `api/tests/login-mascot.test.js`, `shared/login-mascot.spec.ts`, `login.spec.ts`

### SSO Login (ProviderID MOPH + ThaID DGA)
- Settings (super_admin): toggle เปิด/ปิด + กรอก OAuth config (client_id, secret, auth_url, token_url, userinfo_url, redirect_uri, scope)
- เก็บใน `system_settings` keys: `<provider>_{enabled,client_id,client_secret,auth_url,token_url,userinfo_url,redirect_uri,scope}`
- Backend endpoints (public, GET): `/auth/{providerid|thaid}/{start|callback}` — OAuth 2.0 Authorization Code flow
  - state CSRF stored in in-memory Map (`_ssoStateMap`, 10 min TTL, cleanup every 60s)
  - `start`: redirect → MOPH/DGA auth URL with state
  - `callback`: exchange code → access_token → userinfo → extract `cid|citizen_id|national_id|pid|sub` → SHA-256 hash → match `users.cid`
  - **ปฏิเสธ user ใหม่**: ถ้าไม่พบ cid hash → redirect กลับ `/login?sso_error=...` ให้ลงทะเบียนก่อน
  - สำเร็จ → issue JWT + active_session_id + log `login_logs` (status: `success_sso_<provider>`) → redirect `/login?sso_token=<jwt>&sso_user=<base64>&sso_provider=<p>`
- Frontend login.ts:
  - `loginWithProviderID()` / `loginWithThaID()` → `window.location.href = ${apiUrl}/auth/<p>/start`
  - `ngOnInit` → `handleSsoCallback()` อ่าน query → save token+user → redirect dashboard | แสดง error
- Frontend Settings: OAuth config form (input type=password สำหรับ client_secret พร้อมปุ่ม show/hide)
- maintenance-status endpoint (public) คืน `thaid_enabled` + `providerid_enabled` — login/register poll ทุก 3s

### เข้าสู่ระบบอัตโนมัติจาก KHD (9 พ.ย. 2569 — ผู้ใช้เลือก: JWT รหัสลับร่วม ไม่มีรหัสผ่าน, บัญชีใช้อยู่ที่อื่น = ถามก่อน, URL ตั้งได้จากหน้าตั้งค่า)
- KHD เปิด `<khd_sso_login_url>?khd_token=<JWT>` (`?token=` เป็นของ ThaID/ProviderID — ห้ามใช้ร่วม) — สเปกสำหรับทีม KHD: `docs/khd-sso-spec.md`
- `POST /auth/khd/login { token, force_login }` (public, **เฉพาะ loginIpLimiter** — loginLimiter แยกตาม username ใน body ซึ่งไม่มี = NAT เดียวโดนบล็อกทั้งหน่วยงาน):
  `jwt.verify` HS256 เท่านั้น + iss/aud + clockTolerance 30s, ต้องมี iat/exp (exp − iat ≤ 300) + jti, ชื่อผู้ใช้จาก `username` หรือ `sub` — jti จำใน Map **เมื่อสำเร็จเท่านั้น**
  (409 แล้วกด "เข้าใช้ที่นี่" ส่ง token เดิม + force_login ได้) — process เดียว | ผิด = 401 `KHD_TOKEN_INVALID` (เหตุผลจริงอยู่ใน login_logs), ไม่พบผู้ใช้ 401 `KHD_USER_NOT_FOUND`, ปิดใช้งาน 403 `KHD_SSO_DISABLED`
- **`completeLogin(req, res, user, opts)` (routes/auth.js)** = ส่วนหลังรหัสผ่านถูกของ `POST /login` (แยกคำต่อคำ) ใช้ร่วมทั้ง 2 เส้นทาง — สถานะบัญชี, 409 CONCURRENT_LOGIN, session, JWT 8 ชม., แจ้งเตือน (`method: 'khd'` → "KHD")
  — ช่องทางเข้าสู่ระบบใหม่ที่ยืนยันตัวตนแล้วให้เรียก helper นี้ ห้ามเขียนการออก session ซ้ำ | KHD ไม่บังคับเปลี่ยนรหัสผ่าน (`noForceChange`)
- ตั้งค่า `system_settings`: `khd_sso_enabled`, `khd_sso_url` (ค่าตั้งต้น https://khd.moph.go.th/ — iss ที่ยอมรับ = ชื่อโฮสต์ ถ้าไม่ตั้ง `khd_sso_issuer`), `khd_sso_login_url`, `khd_sso_audience` (khupskpi),
  `khd_sso_secret_enc` (bkEncrypt — **`GET /settings` ตัดคีย์นี้ออก**) — `getKhdSsoSettings()` ใน services/sso.js แคช 1 นาที | `GET|PUT /auth/khd/settings` (isSuperAdmin, PAGE_ACCESS_RULES exact → settings):
  URL ผ่าน `normalizeSsoUrl()` (https เท่านั้น / http เฉพาะ localhost), `generate_secret` คืนรหัสลับครั้งเดียว, `secret` ≥ 32 ตัวอักษร, เปิดโดยไม่มีรหัสลับ = 400 — **ห้าม hardcode URL ของ KHD ในโค้ดใหม่**
- Frontend: `login.ts` `handleKhdTokenParam()` (ก่อน ThaID — ล้าง token จาก URL ทันที คงพารามิเตอร์อื่น) → `loginWithKhdToken()` ใช้ `showConcurrentLoginDialog()`/`showAnnouncementThenDashboard()` ร่วมกับ login ปกติ
  | การ์ด `shared/khd-sso-settings-card.ts` ในหน้าตั้งค่าระบบ — Test: `api/tests/khd-sso.test.js`, `login.spec.ts`, `shared/khd-sso-settings-card.spec.ts`

### Form Builder Field Types
- 7 ประเภท: text / number / textarea / select / score_option / date / checkbox
- **score_option** (ตัวเลือกพร้อม %) — กำหนดป้าย + ค่า% per option:
  - Editor format: `ป้าย = % per บรรทัด` (เช่น `ดีมาก = 100\nดี = 80\nพอใช้ = 60`)
  - Storage: `field_options` JSON `[{label: "ดีมาก", percentage: 100}, ...]`
  - Backend `saveFormSchema`: สร้าง column `<field>_pct DECIMAL(10,2)` เพิ่ม + ALTER TABLE เมื่อแก้ schema
  - Backend `POST /dynamic-data`: อ่าน schema → match selected label → auto-set `<field>_pct` ก่อน INSERT/UPDATE
  - **Sync เข้า kpi_results.actual_value:** ถ้า `actual_value_field` เป็น score_option → sync **%** (จาก `<field>_pct`) ไม่ใช่ label
    - JOIN `kpi_form_fields` ใน sync query เพื่อรู้ field_type
    - dashboard/chart/report ทั้งระบบใช้ตัวเลข % คำนวณได้ตรง
- **select** (legacy) — string array, ไม่มี % column

### Dashboard Dynamic Form Modal (Grid 6×2 — 12 เดือน)
- Modal เปิดจากปุ่ม `fa-clipboard-list` ใน dashboard row → **Grid 6 คอลัมน์ × 2 แถว** เดือนละ 1 card (responsive: lg=6 / md=4 / sm=3 / mobile=2)
- Card header: ชื่อเดือน + check icon (สถานะมีข้อมูล) + fields ภายในใช้ space-y-2
- โหมดดูอย่างเดียว ↔ แก้ไข (ปุ่ม "แก้ไขข้อมูลรายเดือน")
- Batch save: ส่ง POST /dynamic-data เฉพาะเดือนที่เปลี่ยน (snapshot vs current) + แสดง progress N/12
- score_option cell: dropdown แสดง "label (X%)" + badge สีม่วงด้านขวาแสดง `= X%`
- card สีเขียวอ่อน = มีข้อมูล / สีเหลือง+shadow = edit แล้วเปลี่ยน / hover = ขอบม่วง
- modal max-w-5xl (รองรับ 6 cols ใน lg) — ทุกเดือนเห็นพร้อมกันโดยไม่ต้อง scroll
- `parseFieldOptions()` ใช้ `_parsedOptionsCache Map<string, any[]>` กัน NG0103 infinite CD
- Tab "ข้อมูลที่บันทึก" (list view) ยังอยู่เป็น history fallback
- `kpi_form_fields.field_type` ENUM ต้องรวม `'score_option'` (auto ALTER MODIFY COLUMN ใน server startup)

### Sub-Indicators (ตัวชี้วัดย่อย)
- `kpi_sub_indicators` — metadata ของตัวชี้วัดย่อย (FK → kpi_indicators.id, CASCADE delete)
- `kpi_sub_results` — ผลงานย่อย per hospcode×month (UNIQUE: sub+year+hospcode+month)
- CRUD endpoints: `/sub-indicators` (GET/POST/PUT/DELETE/toggle-active)
- Result: `GET /sub-results` / `POST /sub-results/upsert` / `DELETE`
- **Aggregate**: `loadSubAggregates(conn, {indicatorId, yearBh, hospcode})` (server.js) — ใช้ร่วมทุกจุด: `GET /sub-results/summary`,
  `performKpiExport`, `checkKpiChanges` (ทั้งโหมดปกติและ `use_sub_indicator_export`) — **ห้ามเขียน SQL AVG แยกเองอีก**
  - ค่ารายเดือน (m10–m09) = **ผลรวมผลงานข้อย่อย ÷ จำนวนตัวชี้วัดย่อยที่เปิดใช้งานทั้งหมด** (แก้ 11 ต.ค. 2569 ตามที่ผู้ใช้ขอ: ข้อที่ไม่ได้
    บันทึก = 0 โดยไม่ต้องบันทึก 0 เอง — เดิมใช้ SQL AVG หารเฉพาะข้อที่มีการบันทึก ผลงานสูงเกินจริงเมื่อบันทึกไม่ครบ)
  - **ยกยอดผลงานล่าสุดของแต่ละข้อ (12 ต.ค. 2569 ตามที่ผู้ใช้ขอ):** ข้อที่ไม่ได้บันทึกในเดือนนั้นใช้ผลงานล่าสุดของข้อนั้นจากเดือนก่อนหน้าใน
    ปีงบเดียวกัน (ไล่ ต.ค. → ก.ย., ยังไม่เคยบันทึกเลย = 0) → ข้อที่ผ่านแล้วไม่ต้องบันทึกซ้ำ บันทึกเฉพาะข้อที่ยังไม่ผ่าน/ค่าเปลี่ยน —
    ต้องการให้ข้อใดเป็น 0 ต้องบันทึก 0 (`POST /sub-results/upsert` เก็บเลข 0 ไว้ ไม่แปลงเป็นค่าว่าง) — ไม่ยกยอดข้ามปีงบ และไม่ยกยอดย้อนหลัง
  - เดือนที่ไม่มีข้อใดบันทึกเลย = null (ห้ามเป็น 0 และห้ามยกยอดทั้งเดือน — ไม่งั้นเดือนในอนาคตมีค่าทั้งหมดและ "เดือนล่าสุด" ผิด) / นับเฉพาะข้อย่อย is_active = 1
    / ค่าที่ไม่ใช่ตัวเลขไม่นับเป็นผลงาน
  - avg_target = เฉลี่ยเป้าหมายของข้อย่อยที่มีเป้าหมาย (เป้าหมายที่บันทึกเดือน ต.ค. → ไม่มีใช้ `kpi_sub_indicators.target_percentage`
    เหมือนที่ modal แสดง) — sub_count = จำนวนข้อย่อยที่เปิดใช้งาน
  - Frontend `getSubMonthlyAggregates()` (แถว "ผลงานรวมรายเดือน" ท้ายตาราง + การ์ดสรุป `getSubModalAverage()` ใน modal) ใช้ตรรกะเดียวกัน — Test: `api/tests/sub-average.test.js`, `dashboard.spec.ts`
- Dashboard main row: merge sub summary → override target_value + monthly + last_actual
  - `_mainOriginal` เก็บ raw values ก่อน override
  - `_fromSubSummary` flag = true เมื่อถูก override
  - **Edit mode ต้องคืน raw values** ก่อน snapshot `_original` — ไม่งั้น save จะเจอ "no changes"
    เพราะ `applySubSummaryToKpiData` override ค่า user's edit กลับเป็น AVG
  - `applySubSummaryToKpiData()` early-return ถ้า `isEditing === true`
  - ออกจากโหมด edit + save success → call `applySubSummaryToKpiData()` ใหม่เพื่อแสดง AVG
- Modal บันทึกผลย่อย: ตาราง 12 เดือน (ไม่ใช้ dropdown) + คอลัมน์ ผลงาน + %
- **นำเข้า Excel ใน modal บันทึกผลย่อย (12 ต.ค. 2569):** ปุ่ม "แบบฟอร์ม Excel" (`downloadSubExcelTemplate()`) / "นำเข้า Excel" เฉพาะ `subEditMode`
  (`onSubExcelFileSelected()` → `importSubAoa()`) — ตรรกะเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-sub-excel.ts` (`buildSubTemplateAoa`,
  `parseSubImportAoa`, `planSubImport`, `applySubChanges`) — หลักการเดียวกับการนำเข้าของตารางหลัก: **เติมค่าลง `subResultList` เท่านั้น ไม่เรียก API เอง**
  ผู้ใช้กด "บันทึกทั้งหมด" ผ่าน `saveSubResults()` เดิม (การล็อคตรวจที่ `/sub-results/upsert`) — จับคู่แถวด้วย `sub_indicator_id`, แถวที่ hospcode/ปีงบ
  ไม่ตรงกับ modal = ไม่นำเข้า (กันไฟล์ของหน่วยบริการอื่นทับ), ช่องว่าง = ไม่เปลี่ยนค่าเดิม, ค่า 0 นำเข้าได้ — Test: `shared/kpi-sub-excel.spec.ts`, `dashboard.spec.ts`
  — ชื่อไฟล์ = `subTemplateFileName(ctx)` (6 พ.ย. 2569): `KPI_ผลงานตัวชี้วัดย่อย_ข้อ<item_no>_<ชื่อตัวชี้วัดหลัก>_ปีงบ<ปี>_<หน่วยบริการ>.xlsx` (ไม่มีเลขข้อ = ไม่ใส่ส่วน "ข้อ")
- `formatNum()` helper: จำนวนเต็มไม่มีทศนิยม (70), มีเศษ 2 ตำแหน่ง (70.50)

### ตัวชี้วัด 3 ระดับ: หลัก 1 → ย่อย 1.1 → กิจกรรม 1.1.1 (เพิ่ม 18 ต.ค. 2569)
- ต่อจากของเดิม: หลัก = `kpi_indicators`, ย่อย = `kpi_sub_indicators`, **กิจกรรม** = ตารางใหม่ `kpi_sub_activities` (FK → ข้อย่อย CASCADE,
  `value_type` ENUM('number','check'), `item_no`) + ผลงาน `kpi_activity_results` (โครงเดียวกับ `kpi_sub_results`, UNIQUE activity+year+hospcode+month,
  แบบ check เก็บ `'1'`/`'0'`) — สร้างด้วย `CREATE TABLE IF NOT EXISTS` ใน server.js (ไม่ต้องเพิ่มใน `schema.sql`)
- โหมดคำนวณ **ค่าตั้งต้น = พฤติกรรมเดิมทุกประการ**: `kpi_indicators.sub_rollup_mode` ('auto' = หลักคำนวณจากข้อย่อย / 'manual' = กรอกเอง ข้อย่อยแสดงประกอบ),
  `kpi_sub_indicators.rollup_mode` ('manual' = กรอกเอง / 'auto' = คำนวณจากกิจกรรม — auto ที่ยังไม่มีกิจกรรมเปิดใช้งาน = ใช้ค่าที่กรอกเอง), `item_no` VARCHAR(20)
  ทั้ง 3 ระดับ (ว่าง = `itemNumber()` สร้างจากเลขแม่ + ลำดับ) — `/indicators` และ `/sub-indicators` POST/PUT ผ่าน `saveHierarchyFields()` **อัปเดตเฉพาะเมื่อส่งฟิลด์มา**
  (ผู้เรียกเดิม เช่น KHD sync/นำเข้า ไม่เปลี่ยนค่า)
- การคำนวณ: `api/kpi-rollup.js` = `frontend/src/app/shared/kpi-rollup.ts` (**2 สำเนาต้องตรงกัน** + fixture ร่วม `api/tests/fixtures/rollup-cases.json` =
  `shared/kpi-rollup.cases.json` jest บังคับตรงกัน) — `rollupMonthly()` กติกาเดียวกับข้อย่อย→หลัก (ยกยอด, ÷ จำนวนทั้งหมด, เดือนว่าง = null), `activityValue()` check = 100/0
  - Backend: `loadEffectiveSubMonthly()` (ค่ารายเดือนที่มีผลของแต่ละข้อย่อย) ใช้ร่วม `loadSubAggregates()` และคอลัมน์รายข้อของ Export (`loadSubExportMonthMap()`
    ใน `performKpiExport`/`checkKpiChanges` — ข้อกรอกเองส่งข้อความเดิมทุกตัวอักษร กันตาราง export เห็นว่า "เปลี่ยน") — **ห้ามอ่าน `kpi_sub_results` ตรงเพื่อคำนวณผลงานหลักอีก**
  - `loadSubAggregates()` คืน `sub_rollup_mode` — Export merge และ `applySubSummaryToKpiData()` **ข้ามตัวชี้วัดหลักแบบ 'manual'**
- Endpoints: `/sub-activities` CRUD (`requireAction('kpi-manage', add|edit)`, DELETE = `isSuperAdmin` + บล็อคถ้ามีผลงาน), `GET /hierarchy-results`
  (โครงสร้าง+ผลงาน 1 แถว, ตรวจขอบเขตหน่วยบริการ `canAccessHospcode()`), `POST /hierarchy-results/save` (transaction: ขอบเขตหน่วยบริการ, ปิดการคีย์ของระบบ
  `getDataEntryLockState()` สำหรับ role ที่ไม่ใช่ admin, dept ตัวเองสำหรับ user, ล็อคจากการอนุมัติ, สิทธิ์ `can_edit_actual/target`, **ห้ามกรอกข้อย่อยที่คำนวณจากกิจกรรม**
  — `/sub-results/upsert` เดิมก็ปฏิเสธข้อนั้นด้วย) — cascade อนุมัติ/ส่งกลับ/ปลดล็อค/อุทธรณ์/ปลดล็อคทั้งปี, bulk delete 2 จุด และ delete guard ของ `/indicators/:id` ครอบคลุมกิจกรรมแล้ว
- Frontend: kpi-manage (เลขข้อ + โหมดหลักใน modal ตัวชี้วัด, โหมด/เลขข้อในฟอร์มข้อย่อย, modal กิจกรรม `openActModal()`) — dashboard ตาราง desktop: ปุ่ม ▶ ใน col-3
  (`toggleHier()` โหลดแบบ lazy ต่อ indicator|hospcode|ปีงบ) แถวลูกเรียงใต้แถวหลัก (`hierRows()`), **rowspan ของหมวดหมู่หลักต้องรวมแถวลูก** (`hierRowSpan(all, i)`),
  แก้ไขเฉพาะระดับกรอกเอง (`canEditHierRow()`), บันทึกด้วยปุ่ม "บันทึก" เดิม (`saveKpiData()` รวม `collectHierChanges()` ในหน้ายืนยัน → `saveHierChanges()` ก่อนแถวหลัก)
  — ตรรกะแถวลูกเป็นฟังก์ชันล้วน `buildHierRows()`/`recomputeHierRows()` (export จาก dashboard.ts) — หน้าต่างบันทึกผลงานย่อยเดิม: ข้อ auto อ่านอย่างเดียว ค่ามาจากกิจกรรม
- **กราฟ/รายงาน (`kpi_summary`) อ่านผลงานจากข้อย่อย/กิจกรรมด้วย** (18 ต.ค. 2569): `mergeSubIntoSummary()` นำค่ารายเดือน/เป้าหมายจาก `loadSubAggregates()`
  ทับช่องที่ข้อย่อยมีค่า (ช่องที่ไม่มีคงค่าจาก `kpi_results` — กติกาเดียวกับ `applySubSummaryToKpiData()` หน้าบันทึกผลงาน) และสร้างแถวให้คู่ที่ไม่มีใน `kpi_results`
  (สถานะ/ล็อคจากผลงานย่อย/กิจกรรม) เฉพาะหลักแบบ auto — เรียกใน `refreshSummaryPairs()` (ก่อน `recomputeSummaryLastActual()`) และ `/refresh-summary/batch`
  (`/refresh-summary/prepare` รวมตัวชี้วัดที่มีผลงานเฉพาะข้อย่อย/กิจกรรม) — บันทึกผลงานข้อย่อย/กิจกรรม (`/hierarchy-results/save`, `/sub-results/upsert`)
  เรียก `refreshSummaryAfterSubSave()` (refresh เฉพาะตัวชี้วัด×ปีงบ แบบ fire-and-forget) — `/dashboard-stats` นับกลุ่มงานที่บันทึก + คู่รอตรวจสอบจากข้อย่อย/กิจกรรมด้วย
  (เดิมคำนวณ `recordedCount` รวมข้อย่อยแล้วแต่ส่งค่าจาก kpi_results — แก้แล้ว)
- **ต้นไม้หลายระดับ (20 ต.ค. 2569 — หลัก 1 → ย่อย 1.1 → ย่อยระดับ 2 1.1.1 → กิจกรรม 1.1.1.1):** `kpi_sub_indicators.parent_sub_id` (FK ตัวเอง CASCADE)
  — **ทุกข้อย่อยทุกระดับเก็บ `indicator_id` ของตัวชี้วัดหลัก** (การอนุมัติ/ล็อค/ลบ/สถิติที่ JOIN `si.indicator_id` จึงครอบคลุมทุกระดับ — ห้ามเปลี่ยน)
  ระดับ: หลัก = 1, ย่อยบนสุด = 2, ลูก = พ่อ + 1, กิจกรรม = ระดับข้อแม่ + 1 — สูงสุด `system_settings.kpi_hierarchy_max_levels` (ค่าตั้งต้น 4, 3–6, หน้าตั้งค่าระบบ)
  ข้อย่อยใหม่ ≤ max − 1, กิจกรรม ≤ max (`POST /sub-indicators` ตรวจข้อแม่ต่างตัวชี้วัด/เกินระดับ → 400; PUT ไม่เปลี่ยนข้อแม่)
  - คำนวณ: `rollupTree(nodes, values)` + `isRolledNode()` ใน `kpi-rollup` (2 สำเนา + fixture `tree`) — "คำนวณจากระดับล่าง" = auto และมีลูกที่เปิดใช้งาน (ข้อย่อยลูก + กิจกรรม
    รวมกัน, กันวนลูป) ใช้ทุกจุดแทนกฎ "มีกิจกรรม" เดิม: `rolledSubIds()` (save guard + `/sub-results/upsert`), `loadEffectiveSubMonthly()`, export calc_mode
    — ข้อที่ข้อแม่ปิดใช้งาน = ซ่อนทั้งกิ่ง (`activeSubTree()`) — **ตัวชี้วัดหลัก/`avg_target`/`sub_count`/คอลัมน์รายข้อ `use_sub_indicator_export` ใช้เฉพาะข้อย่อยระดับบนสุด**
  - เลขข้อ: ลูกที่เป็นข้อย่อยได้ลำดับ 1..n ก่อน แล้วกิจกรรมต่อลำดับ (n+1…) — `shared/sub-tree.ts` `orderSubTree()` (kpi-manage + หน้าต่างบันทึกผลงานย่อย), `buildHierRows()` (dashboard)
  - `DELETE /sub-indicators/:id` ปฏิเสธถ้าข้อนี้/ข้อลูก/กิจกรรมใต้ลงไปมีผลงาน (เดิม CASCADE ลบผลงานเงียบๆ)
  - `_items`: PK (hospcode, byear, **item_kind**, item_id), `item_level` = ระดับจริง — `ensureItemsTable()` ย้ายตารางเดิม (backfill item_kind จาก item_level 3 = activity)
  - Test: `api/tests/hierarchy-tree.test.js`, `kpi-rollup.test.js` (tree), `shared/sub-tree.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- นอกขอบเขต: `weight` ยังไม่ใช้คำนวณ, มุมมองการ์ดมือถือ (ใช้หน้าต่างบันทึกผลงานย่อยเดิม)
- ทดสอบหน้าจอ (18 ต.ค. 2569): backend ชุดที่ 2 พอร์ต 3710 ชี้ `khups_kpi_test_db` + บล็อกการเชื่อมต่อออกนอกเครื่อง (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
  + Playwright เปลี่ยนคำขอ :3700 → :3710 — ⚠️ อย่ารัน `npm test` ระหว่างทดสอบหน้าจอ: `cleanupTestUsers()` ลบผู้ใช้ `test_*` ทุกคนในฐานทดสอบ (รวมบัญชี `test_e2e_*`)
- Test: `api/tests/hierarchy.test.js`, `api/tests/kpi-rollup.test.js`, `shared/kpi-rollup.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### อนุมัติผู้สมัครใหม่อัตโนมัติ + ส่งผู้ใช้ใหม่ขึ้น KHD (13 พ.ย. 2569 — ผู้ใช้เลือก: ทุกบทบาท + แจ้ง super_admin, เวลา = หลังลงทะเบียน, ส่ง KHD ทั้งทันทีและตามรอบ)
- ตาราง `user_registrations` (user_id PK, registered_at, source, auto_approved_at) + `user_khd_sync` (user_id PK, synced_at, last_error, attempts) — **ไม่เพิ่มคอลัมน์ใน users**
  (Users Data Sync จะ ALTER ADD COLUMN ตาราง users ของ KHD ตาม) | บันทึกเวลาลงทะเบียน: `/register` (self_register) และ POST /users ที่รออนุมัติ (admin_created)
  — **ผู้ที่รออนุมัติอยู่ก่อนไม่มีแถว = ไม่ถูกอนุมัติอัตโนมัติ** (ผู้ใช้: "เช็คเวลาเฉพาะเมื่อมีการลงทะเบียนมาใหม่")
- ตั้งค่า system_settings `user_auto_approve_enabled/_delay_min` (1–10080 นาที), `user_khd_sync_on_approve`, `user_khd_sync_schedule_enabled/_time` — `GET|PUT /user-approval/settings`,
  `POST /user-approval/run { task: approve|sync }` (isSuperAdmin, path ไม่อยู่ใต้ /users) | UI `shared/user-approval-settings-card.ts` ในหน้าตั้งค่าระบบ
- `jobs/user-approval.js` ตรวจทุก 30 วินาที: อนุมัติ (approved_by NULL, log `AUTO_APPROVE_USER`, LINE/อีเมลถึงผู้สมัครเหมือนกดเอง, notifications + notifyAdmins ถึง super_admin)
  แล้วส่งขึ้น KHD ทันทีถ้าเปิด | **ช่องทางแจ้ง super_admin (14 พ.ย. 2569):** `user_approval_notify` / `user_khd_sync_notify` (JSON inapp/email/telegram/line [+ failedOnly]) — `notifyChannels()`:
  inapp = notifications ทุก super_admin, ช่องอื่น = `notifyAdmins(…, { email, telegram, line })` | ค่าตั้งต้น อนุมัติ = ทุกช่อง, ส่ง KHD = ในระบบเฉพาะเมื่อไม่สำเร็จ | PUT ส่งบางช่อง = รวมกับค่าเดิม | ส่งรายวัน (`isSyncDue` ช่วง 2 นาที) = ผู้ใช้ใหม่ที่อนุมัติแล้วและยังส่งไม่สำเร็จ (attempts < 20) | PUT /users/:id/approve + POST /users (อนุมัติแล้ว) → `syncAfterApprove()`
- Test: `api/tests/user-auto-approve.test.js` (mock syncUsersToKhd + core/notify — ฐานทดสอบมีโทเคนจริง), `shared/user-approval-settings-card.spec.ts`

### วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569 — ผู้ใช้เลือก: เพิ่มคอลัมน์ใน users, ไม่มีหลักฐาน = "ไม่มีข้อมูล", Sync กรองช่วงวันที่ + เลือกตามผลกรอง, กราฟรายเดือน + ระยะเวลารออนุมัติ + คอลัมน์ในรายชื่อเจาะลึก)
- `users.registered_at` / `users.approved_at` DATETIME NULL (เวลาไทย) — เขียนที่ POST /register (registered_at), POST /users (registered_at + approved_at เมื่อ super_admin สร้างแบบอนุมัติทันที), `approveUser()` (approved_at — กดอนุมัติ/อนุมัติอัตโนมัติ) — **ช่องทางใหม่ที่สร้าง/อนุมัติผู้ใช้ต้องเขียน 2 คอลัมน์นี้ด้วย**
- ผู้ใช้เดิม: `services/user-dates.js` `backfillUserDates()` ใน migration (เฉพาะช่องว่าง รันซ้ำได้) จากหลักฐานจริงเท่านั้น — user_registrations, system_logs (INSERT / APPROVE_USER / AUTO_APPROVE_USER ที่ชื่อผู้ใช้ใน new_value ตรง — กันรหัสผู้ใช้ถูกใช้ซ้ำ), สร้างพร้อมอนุมัติ (actor = approved_by ไม่มี log อนุมัติ) — **ห้ามเดาวันที่** (ฐานจริง 15 ธ.ค. 2569: 52 คน มีหลักฐานแค่ 1–2 คน)
- GET /users คืน `DATE_FORMAT(…'%Y-%m-%d %H:%i:%s')` | GET /users/stats `?date_field=registered|approved&date_from&date_to` (`parseUserDateFilter`/`userDateClause` รวมวันปลาย ไม่มีวันที่ = ไม่ผ่าน) มีผลกับ summary/byX + `monthly` (ในกลุ่มที่กรอง) + `wait` (`waitStats` — สร้างพร้อมอนุมัติ = instant ไม่นับค่าเฉลี่ย) + `dateCoverage` (ไม่ขึ้นกับตัวกรอง)
- หน้าจอ: `shared/user-dates.ts` (`inUserDateRange` ความหมายเดียวกับ backend — รายชื่อเจาะลึก `drillUsers` กรองด้วย `appliedStatsDate` ให้ตรงกับการ์ด, ค่า ISO จาก sync-compare แปลงเป็นเวลาไทย) | แท็บสถิติ `#stats-date-filter` `#stats-monthly` (`monthlyBars` คำนวณตอนโหลด) `#stats-wait` | Data Synchronization `#sync-date-filter` → `reselectSyncByDate()` เลือกเฉพาะ different/local_only ในช่วง
- ⚠️ 2 คอลัมน์ใหม่ถูก ALTER ADD ใน users ของ KHD ตอน Sync (ผู้ใช้รับทราบ — ไม่ต้องการให้ตั้ง "ไม่ต้อง sync" ในแท็บ Mapping) และผู้ใช้ที่มีวันที่จะขึ้น "ต่างกัน" จนกว่าจะ Sync | Test: `api/tests/user-dates.test.js`, `shared/user-dates.spec.ts`, `user-management.spec.ts`

### Users Data Sync (Local ↔ KHD)
- `GET /users/sync-compare` — เทียบ 4 สถานะ (matched/different/local_only/khd_only) — แต่ละ user ใน `different[]`
  แนบ `_diff: [{field, khd_field?, local_value, khd_value}]` (เก็บทุก field ที่ต่างกันจริง ไม่ break ที่ตัวแรก)
  พร้อม `sync_config: {exclude, mapping}` บอก context ว่ากำลังใช้ config ไหนอยู่
- `POST /users/sync-to-khd` — UPSERT batch 100 rows (สร้างตารางใน KHD อัตโนมัติถ้ายังไม่มี — เฉพาะทิศทาง
  Local→KHD คอลัมน์ที่ Local มีแต่ KHD ไม่มี ยังคง auto-ALTER ADD COLUMN เหมือนเดิม) — เขียนลงคอลัมน์ปลายทางตาม
  mapping ที่ตั้งไว้ (ถ้ามี) แทนชื่อคอลัมน์เดิม
- `GET /users/structure-compare` (super_admin) — `SHOW COLUMNS FROM users` เทียบ local vs KHD เฉพาะตาราง
  `users` (ใช้ helper `diffTableColumns()` ร่วมกับ `/db-compare`) — **รายงานอย่างเดียว ไม่แก้โครงสร้าง KHD
  อัตโนมัติ** เพราะ KHD.users ถูกใช้ร่วมกับระบบอื่นจริง (พบว่ามี user มากกว่า Local หลายเท่า)
- `GET /users/sync-mapping` + `PUT /users/sync-mapping` (super_admin) — ตั้งค่า column mapping (local field ↔
  KHD field ที่ชื่อไม่ตรงกัน) + exclude list (คอลัมน์ที่ไม่ต้อง sync/เทียบเลย) เก็บใน `system_settings` keys
  `users_sync_field_mapping` (JSON object) + `users_sync_exclude_columns` (JSON array) — default exclude
  seed คอลัมน์ session/tracking ที่เปลี่ยนตลอดเวลา (`last_seen_at`, `active_session_id`, `session_started_at`,
  `last_seen_ip`, `last_seen_ua`, `kicked_by_ip`, `kicked_by_ua`, `kicked_at`, `temp_password`,
  `temp_password_expiry`, `must_change_password`) กันขึ้น "ต่างกัน" ปลอมๆ บัง diff จริงของ role/cid — mapping
  default ว่าง (ไม่ pre-seed `cid→cid_hash` แม้จะรู้ว่าน่าจะถูก ให้ super_admin ยืนยันเองหลังดูรายงานโครงสร้าง)
  - **⚠️ ต้องประกาศ route ตรงตัว (`/users/sync-mapping`) ก่อน `/users/:id` เสมอ** — Express จับ path ตามลำดับ
    ประกาศ ถ้าวางหลัง wildcard route จะโดน `/users/:id` ดักจับ "sync-mapping" เป็นค่า `:id` ไปเงียบๆ (เจอบั๊กนี้
    จริงตอนพัฒนา แก้โดยย้าย `PUT /users/sync-mapping` มาก่อน `PUT /users/:id`)
  - `system_settings.setting_value` widen จาก `VARCHAR(255)` → `TEXT` แล้ว (migration auto-run) เพราะ JSON ของ
    exclude list เกือบเต็ม 255 ตัวอักษรตั้งแต่ default
- Log: `USERS_SYNC_TO_KHD`, `USERS_SYNC_MAPPING_UPDATE` ใน system_logs
- UI: ปุ่ม "Data Synchronization" ใน user-management (เฉพาะ super_admin) → modal 3 แท็บ (ใช้ `[hidden]` ไม่ใช่
  `*ngIf` กันโหลดซ้ำ): **เปรียบเทียบข้อมูล** (ตารางเดิม + แถวขยายดู field diff รายคนได้), **ตรวจสอบโครงสร้าง
  ตาราง** (ปุ่มเทียบ SHOW COLUMNS + diff chip list สไตล์เดียวกับ `db-compare.html`), **ตั้งค่า Mapping** (ตาราง
  input ชื่อคอลัมน์ปลายทาง + checkbox exclude ต่อคอลัมน์)

### Export KPI Tables
- Endpoint: `POST /export-kpi-tables` — สร้าง/อัปเดตตาราง MySQL แยกรายตัวชี้วัด
- **Export 3 ระดับ — ตาราง `<table_process>_items` (18 ต.ค. 2569):** เปิดรายตัวชี้วัดด้วย `kpi_indicators.export_items` (ค่าตั้งต้น 0, checkbox ใน modal
  kpi-manage ผ่าน `saveHierarchyFields()`) — 1 แถว = หน่วยบริการ × ปีงบ × ข้อย่อย (item_level 2) หรือกิจกรรม (3), PK (hospcode, byear, item_level, item_id)
  คอลัมน์ item_no/parent_no/item_name/value_type ('sub'|'number'|'check')/calc_mode/target/result/m10…m09 — `buildItemExportRows()` ใช้
  `loadSubExportMonthMap()` (ข้อ auto = จากกิจกรรม) กิจกรรมทำแล้ว/ยังไม่ทำ = 100/0, เลขข้อ `kpiRollup.itemNumber()` (สำเนาเดียวกับ frontend + fixture ร่วม)
  — `writeItemsTable()` เทียบเนื้อหา (`diffItemsTable()`) UPSERT เฉพาะที่เปลี่ยน + **ลบแถวของรายการที่ปิด/ลบแล้ว (เฉพาะปีงบที่ส่งออก)** —
  สร้างตารางด้วย `ensureItemsTable()` **ก่อน** `beginTransaction` (DDL commit เอง) — `checkKpiChanges` นับการเปลี่ยนแปลงของตารางนี้ด้วย (status has_changes)
  — **ตารางหลักไม่เปลี่ยนคอลัมน์ และ `_items` ไม่เข้า Sync to KHD** (preview/sync ใช้เฉพาะชื่อ table_process — ผู้ใช้เลือกเก็บในระบบเท่านั้น)
  — table_process ยาวเกิน 58 ตัวอักษร = ข้าม (แจ้งเหตุผลใน `items.skipped`) — Test: `api/tests/export-items.test.js`, `export-kpi.spec.ts`
- Core function: `performKpiExport(year_bh, indicator_ids, userId)` — ใช้ร่วมกับ scheduler
- **Prefilter (3 sources):** สร้างเฉพาะ indicator ที่มีข้อมูลใน source ใดsource หนึ่ง:
  1. `kpi_results` (target_value หรือ actual_value)
  2. `kpi_sub_results` (ผ่าน `kpi_sub_indicators.indicator_id` JOIN)
  3. `form_<table_process>` (year_bh ตรง + indicator_id ตรง OR NULL)
- Content-based diff: เปรียบเทียบค่าเดิมในตาราง export ทีละคอลัมน์ (ไม่ใช้ timestamp)
- `result` = **ค่าเดือนล่าสุดที่คีย์** (ไม่ใช่ SUM) — เหมือน `kpi_summary.last_actual`
- ตารางมีคอลัมน์เดือน (m10-m09) เสมอ + form fields ถ้ามี (ไม่แยก hasForm)
- `emptyToNull()` แปลง `''` → `null` ก่อน INSERT (ป้องกัน DECIMAL error)
- **Build dataMap จาก kpi_results — แปลง '' → null ทันที** กัน block merge sub_results (string `''` ไม่ใช่ null/undefined)
- **Merge sub_results AVG เข้า dataMap** — เฉพาะ slot ที่ kpi_results ยังไม่มีค่า (รวมกรณี `''`):
  ```js
  if ((cur === undefined || cur === null || cur === '') && subRow[m] !== null) entry[m] = fmtNum(subRow[m]);
  ```
- **Form schema lookup** — `ORDER BY is_active DESC, id DESC LIMIT 1` (รับ inactive schema ด้วย)
- **Fallback infer fields:** ถ้าไม่มี schema เลย แต่ตาราง form_* มีอยู่ → SHOW COLUMNS แล้ว infer fields (ตัด standard columns)
- **Dynamic data fetch:** `WHERE year_bh = ? AND (indicator_id = ? OR indicator_id IS NULL)` + `ORDER BY hospcode, month_bh ASC` (latest wins)
- Hospcode normalize: `String(hc).trim()` ทุกจุด (กัน whitespace/type mismatch)
- Card counters นับตาม unique `table_process` (dedupe)
- **`hasActualData`**: hospcode ต้องมีเดือนใด ๆ ที่ `actual_value` ไม่ว่าง (รวม `'0'` ถือว่าใช่) หรือมี dynamic form data — target อย่างเดียวไม่พอ
- **`checkKpiChanges` ใช้ logic ตรงกับ `performKpiExport`** — `sameValue()` numeric-aware + result=last actual + hasActualResult filter
  - แก้แล้ว: รวม sub_results AVG, รับ '' → null, รับ '0' valid

### Export Diagnostics
- `GET /admin/export-debug?year_bh=&indicator_id=&hospcode=` (super_admin) — ดู source ทั้งหมด:
  - indicator info, sub_indicators list, orphan_sub_indicators (indicator_id IS NULL)
  - kpi_sub_results_summary group by sub_indicator_id (เห็น belongs_to_table — ตัวชี้วัดที่ sub link)
  - kpi_results rows, kpi_sub_results rows, form_table rows + columns, schemas + active_fields, export_table existing rows
- รับ `?table_process=` แทน indicator_id ได้ (ค้นหา id จาก table_process)

### Online Users Tracking (Realtime)
- ตาราง `users` เพิ่ม 3 คอลัมน์: `last_seen_at` DATETIME + `last_seen_ip` VARCHAR(64) + `last_seen_ua` VARCHAR(255) + index `idx_last_seen_at`
- `authenticateToken` middleware: อัปเดต `last_seen_at = NOW()` + ip + ua ทุก request
  - **Throttle 1 ครั้ง/นาที/user** ผ่าน `_lastSeenCache` Map (กัน DB overload)
- Endpoint `GET /online-users?window=N` (isSuperAdmin + สิทธิ์หน้า online-users — ฐานจริงเปิดให้ admin_hos/admin_sso/admin_cup) — filter `last_seen_at >= NOW() - INTERVAL N MINUTE` (1-1440 นาที)
  — **ขอบเขตตามผู้เรียก (1 ธ.ค. 2569)** `services/online-users.js` `onlineUsersScope(user)`: ROLE_SCOPE_HOSPCODE = หน่วยบริการตน, ROLE_SCOPE_DISTRICT = อำเภอตน (h.distid), ROLE_SCOPE_OWN_DEPT = `u.dept_id IN deptIdsOf()` (รวมกันได้), super_admin = ทั้งหมด, ข้อมูลขอบเขตไม่ครบ = `1 = 0` — คืน `stats.scope` (ข้อความ `#online-scope` ในหน้า) ⚠️ เดิมคืนผู้ใช้ทั้งจังหวัด + IP | Test: `api/tests/online-users-scope.test.js`
- UI `/online-users` — auto-refresh 5-60s, filter role + time window, สถานะ dot สีตาม idle_seconds (<60/<300/<900/>900)
- Parse user-agent ฝั่ง frontend (Windows/Android/iOS/macOS/Linux × Edge/Chrome/Firefox/Safari)

### Role × Page Access (Dynamic — Super Admin ตั้งค่าได้)
- หน้า `/role-page-access` (sidebar: "สิทธิ์การเข้าถึงหน้า", super_admin เท่านั้น เสมอ ไม่ผ่านระบบนี้เอง กันปิดสิทธิ์ตัวเอง) —
  Super Admin เปิด/ปิดการเข้าถึงแต่ละหน้าของระบบ แยกตาม role ได้ทั้ง 8 role (ไม่รวม super_admin ซึ่งเข้าได้ทุกหน้าเสมอ)
- ตาราง `role_page_access` (role, page_key, is_enabled) UNIQUE(role, page_key) — auto-seed ตอน startup ให้ตรงกับ
  พฤติกรรม route guard/middleware **เดิม** เป๊ะ (ไม่เปลี่ยนพฤติกรรมจนกว่า super_admin จะแก้เอง)
- `pageKey` ต้องตรงกับ `route.data['pageKey']` ใน `app.routes.ts` เสมอ (21 หน้า: dashboard, charts, notifications, sop,
  feedback, help, changelog, users, kpi-manage, kpi-setup, audit-logs, kpi-manager, settings, announcements,
  online-users, backup-manager, kpi-audit-digest, error-logs, sso-logs, kpi-results-manage, work-center)
- **Backend enforcement** (`api/server.js`):
  - `PAGE_ACCESS_RULES` (exact/regex/prefix ผสมกัน) + `resolvePageKeyFromPath(method, path)` → เช็คใน
    `authenticateToken` กลาง (ก่อน session check) + OR เพิ่มใน `isAdmin`/`isAnyAdmin`/`isSuperAdmin` (ให้ role ที่ถูก
    เปิดสิทธิ์เพิ่มผ่านหน้านี้ ผ่าน middleware เดิมได้จริง ไม่ใช่แค่ผ่าน authenticateToken แล้วโดน middleware เดิมเตะออก)
  - **ห้าม map ด้วย prefix กว้างๆ กับ endpoint ที่มี authorization หลายระดับปนกันใต้ path เดียวกัน** (over-grant risk) —
    เช่น `/users` มีทั้ง isAnyAdmin (จัดการทั่วไป) + isAdmin (approve/reject) + isSuperAdmin (permissions/sync-to-khd)
    ปนกัน, `/indicators`+`/departments`+`/hospitals`+... มีทั้ง GET เปิดให้ทุก role (dropdown ใช้ร่วมทั้งระบบ) และ
    POST/PUT/DELETE ที่ isSuperAdmin — ต้องใช้ exact/regex เฉพาะจุด ดู comment เหนือ `PAGE_ACCESS_RULES` ในโค้ดก่อนเพิ่ม
    endpoint ใหม่เข้ากลุ่มเดิมเสมอ
  - **ข้อจำกัดที่ตั้งใจ (ไม่ครอบคลุมทั้งหน้า):** pageKey `kpi-manage` ผ่าน `PAGE_ACCESS_RULES` ครอบคลุมเฉพาะ
    `/bulk-add-kpi*` (isAdmin เดิม) — endpoint แก้ไข/ลบตัวชี้วัด/หมวดหมู่/หน่วยงาน/หน่วยบริการ **ไม่ได้ map ใน
    `PAGE_ACCESS_RULES` เลย** (`resolvePageKeyFromPath` คืน `null`) แต่ POST/PUT (add/edit) ของกลุ่มนี้ถูกคุมแยกโดย
    `requireAction('kpi-manage', 'add'|'edit')` แทนที่ `isSuperAdmin` เดิมตรงๆ (ดูระบบ Role × Action Access ด้านล่าง
    — เป็นเช็คอิสระ ไม่ผูกกับ hasPageAccess) DELETE ทุกตัวยังคง hardcode `isSuperAdmin` เสมอ, Form Builder
    (`/form-schemas` POST/DELETE, GET all-indicators) ก็ยังคง hardcode `isSuperAdmin` เสมอเช่นกัน (ตรงกับที่
    `kpi-manage.html` ซ่อนปุ่มนี้จาก admin_ssj ด้วย `*ngIf="isSuperAdmin"` อยู่แล้ว) — pageKey `users` ผ่าน
    `PAGE_ACCESS_RULES` ครอบคลุม endpoint GET (list/stats/pending-count) **และ** POST/PUT (add/edit ผู้ใช้ทั่วไป,
    เพราะ prefix rule `/users` กว้างครอบคลุมทุก method) — แต่ POST/PUT เหล่านั้นเปลี่ยนมาใช้
    `requireAction('users','add'|'edit')` แทน `isAnyAdmin` เดิมแล้ว ทำให้ต้องผ่าน **สองชั้น**: มี page access
    `users` (จาก authenticateToken กลาง) **และ** มี action access `add`/`edit` (จาก middleware บน endpoint เอง) —
    approve/reject/toggle-active/basic (isAdmin เดิม) และ bulk-toggle-active/permissions/sync-compare/sync-to-khd
    (isSuperAdmin เดิม) ไม่รวมอยู่ในระบบ action ใหม่เลย (ยัง hardcode ตามเดิมเสมอ — เป็น action คนละระดับ ไม่ใช่แค่
    "เพิ่ม/แก้ไขข้อมูลทั่วไป") แต่ยังคงต้องมี page access `users` อยู่ดี (ผ่าน prefix rule เดิม)
  - Endpoint ที่เปิดให้ทุก role ใช้ร่วมกันข้ามหน้า (เช่น `/users/change-password`, `/notifications/unread-count`,
    `/notifications/pending-kpi`) ถูก exclude ออกจากระบบนี้โดยเจตนา (`pageKey: null` ใน rule หรือไม่มี rule เลย)
  - `_rolePageAccessCache` (Map, role → Set<pageKey>) โหลดตอน startup + reload ทุกครั้งที่ `PUT /role-page-access`
- **Frontend enforcement**: `guards/page-access-guard.ts` เช็ค `route.data['pageKey']` กับ
  `authService.canAccessPage()` — ใช้แทน `adminGuard`/`anyAdminGuard`/`superAdminGuard` เดิมในทุก route ที่ toggle ได้
  (ไฟล์ guard เดิม 2 ไฟล์นี้ถูกลบแล้ว — เหลือแค่ `auth-guard.ts` + `super-admin-guard.ts` ที่ยัง hardcode จริงๆ
  เช่น `/role-page-access` เอง)
  - `AuthService.canAccessPage(pageKey)` อ่านจาก `localStorage['kpi_page_access']` (cache ที่ set โดย
    `saveUser()` ทุกครั้งหลัง login ผ่าน `GET /my-page-access`) — **fail-open** (คืน `true`) ถ้ายังไม่มี cache/pageKey
    ไม่อยู่ใน map เพราะ backend เป็นด่านตัดสินจริงเสมอ ฝั่งนี้แค่กัน navigate แบบ proactive/ซ่อนเมนู
  - Layout sidebar (ทั้ง desktop expanded/collapsed + mobile + profile dropdown) ใช้ `canAccess('pageKey')`
    (wrapper ใน `layout.ts` เรียก `authService.canAccessPage()`) แทนเช็ค role ตรงๆ ทุกจุด
- API: `GET /my-page-access` (ทุก role, คืน `{pageKey: boolean}` ของ role ตัวเอง), `GET /role-page-access` +
  `PUT /role-page-access` (super_admin เท่านั้น, จัดการทั้งเมทริกซ์)
- **⚠️ ห้าม hardcode เช็ค role ตรงๆ ใน `ngOnInit()` ของ component หน้าใหม่เด็ดขาด** (เช่น
  `if (role !== 'super_admin') { ...; router.navigate(['/dashboard']); }`) — ให้ใช้
  `if (!this.authService.canAccessPage('pageKey')) { ... }` แทนเสมอ ต่อให้ route มี `pageAccessGuard` อยู่แล้วก็ตาม
  (เพราะ sub-component ที่ embed อยู่ในหน้าอื่น เช่น `export-kpi`/`env-config` ไม่ได้ผ่าน route guard ของตัวเอง
  ต้องเช็คเองด้วย `canAccessPage()` ของ pageKey หน้าแม่) — **พบบั๊กนี้จริงจาก 9 component** (`announcements`,
  `settings`, `online-users`, `kpi-manager`, `kpi-setup`, `audit-log`, `kpi-manage`, `export-kpi`, `env-config`)
  ที่เขียนไว้ตั้งแต่ก่อนมีระบบนี้ — ทำให้ต่อให้ Super Admin เปิดสิทธิ์หน้าให้ role อื่นผ่าน `/role-page-access` แล้ว
  ก็ยังโดนเตะออกอยู่ดีเพราะ component เช็ค hardcode ซ้ำอีกชั้น (แก้ไขและทดสอบยืนยันแล้วว่าใช้งานได้จริงทุกจุด)
- เช่นเดียวกัน **ห้าม hardcode ปุ่ม "เพิ่ม"/"แก้ไข" ไว้เป็นปุ่มที่ไม่มี `*ngIf` ใดๆ เลย** ในหน้าที่ผ่าน route guard
  แบบ all-or-nothing มาก่อน (เช่น `announcements.html` เดิมไม่มี `*ngIf` บนปุ่มเพิ่ม/แก้ไข/ลบเลยสักปุ่ม เพราะพึ่งพา
  การบล็อกทั้งหน้าที่ `ngOnInit` อย่างเดียว) — เมื่อเปิดหน้าให้ role อื่นเข้าถึงได้ ต้องเพิ่ม `*ngIf` ที่ระดับปุ่มด้วย
  เสมอ ไม่ใช่แค่ที่ระดับหน้า (ปุ่ม "ลบ" ต้องเป็น `*ngIf="isSuperAdmin"` เสมอ ไม่มีข้อยกเว้น)

### Role × Action Access (Dynamic — สิทธิ์ "เพิ่ม"/"แก้ไข" ข้อมูล แยกจากสิทธิ์เข้าหน้า)
- ส่วนขยายของ Role × Page Access ด้านบน — คนละมิติ คนละตารางฐานข้อมูล ตั้งใจให้เป็น**เช็คอิสระ ไม่ผูกกับ
  hasPageAccess** เพราะ endpoint เดิมหลายจุด bundle อ่าน+เขียนไว้ใต้ pageKey เดียว (เช่น `/users`) การผูกซ้อนกัน
  จะยุ่งยากเกินจำเป็น — ระบบนี้แค่เพิ่มเงื่อนไข "เขียนได้ไหม" อีกชั้นบน endpoint ที่เป็น POST (add) / PUT (edit)
  เท่านั้น — **DELETE ยังคง hardcode `isSuperAdmin` เสมอทุกจุดตามกติกาเดิมของทั้งระบบ ไม่มีข้อยกเว้น**
  (ปุ่มลบ = super_admin เท่านั้นเสมอ)
- ครอบคลุมแค่ 3 หน้าที่มี CRUD จริงและปลอดภัยพอจะแยกระดับ: `kpi-manage` (indicators/main-indicators/main-yut/
  sub-indicators/departments/hospitals/form-schemas — ไม่รวม Form Builder), `users` (add user + PUT
  แก้ไขข้อมูลผู้ใช้ทั่วไป/reset-password — ไม่รวม approve/reject/permissions/sync), `announcements`
  (add/edit/activate — ไม่รวม send-email)
- **ไม่รวม `dashboard`/`kpi-setup`** — endpoint หลัก (`/update-kpi`) ผ่านแค่ `authenticateToken` (JWT + single
  session + page access) ไม่มี `isXxx`/`requireAction` ต่อท้าย และ dashboard มี per-user permission
  (`can_edit_actual`/`can_edit_target` ในตาราง `users`, เช็คผ่าน `getPermsForUser()`) อยู่แล้วซึ่งเป็นกลไกคนละชั้น
  — ⚠️ เดิม (ก่อน 6 ต.ค. 2569) route นี้ verify JWT เองโดยไม่ผ่าน `authenticateToken` เลย ทำให้ข้ามการตรวจ single
  session (ผู้ใช้ที่ถูกบังคับ logout ยังบันทึกผลงานได้) — แก้แล้ว + มี test `api/tests/session.test.js` คุมไว้
  **ห้าม verify JWT เองใน route ใดอีก ใช้ `authenticateToken` เสมอ**
- ตาราง `role_action_access` (role, page_key, action ENUM('add','edit'), is_enabled) UNIQUE(role, page_key, action)
  — auto-seed ให้ตรงกับ middleware เดิมของแต่ละ endpoint เป๊ะ (ดู `ACTION_ACCESS_DEFAULT_ENABLED` ในโค้ด)
- Backend: `requireAction(pageKey, action)` factory (`role==='super_admin' || hasActionAccess(...)`) ใช้แทนที่
  `isAdmin`/`isAnyAdmin`/`isSuperAdmin` เดิม**ตรงๆ** บน endpoint ที่เลือกไว้ (ไม่ใช่ OR เพิ่มแบบ page access — คือ
  การแทนที่ทั้งหมด) — `_roleActionAccessCache` (Map, role → Map<pageKey, Set<action>>) โหลดตอน startup + reload
  ทุกครั้งที่ `PUT /role-action-access`
- Frontend: `AuthService.canPerformAction(pageKey, action)` อ่านจาก `localStorage['kpi_action_access']` (set โดย
  `saveUser()` ผ่าน `GET /my-action-access`, fail-open เหมือน `canAccessPage()`) — หน้า `kpi-manage`/`users`/
  `announcements` มี `canAddData`/`canEditData` เป็น component property เรียก `canPerformAction()` ใน `ngOnInit`
  ใช้ gate ปุ่ม "เพิ่ม"/"แก้ไข" แทน `isSuperAdmin` เดิม (ปุ่ม "ลบ" ไม่แตะ ยังคง `isSuperAdmin` เสมอ)
- UI จัดการ: ตารางที่ 2 ในหน้า `/role-page-access` เดียวกัน (ไม่แยกหน้า) — แถว = "หน้า — เพิ่ม/แก้ไข" (6 แถว: 3 หน้า
  × 2 action), คอลัมน์ = role — component/service เดียวกัน แค่เพิ่ม method `loadActions()`/`saveActions()` แยกจาก
  `load()`/`save()` เดิม เพราะเป็นคนละ API/ตาราง
- API: `GET /my-action-access` (ทุก role), `GET /role-action-access` + `PUT /role-action-access` (super_admin
  เท่านั้น)

### ขอบเขตแจ้งเตือนในระบบ (local) ตามสิทธิ์ / กลุ่มงาน / หน่วยบริการ (1 ธ.ค. 2569 — ผู้ใช้เลือก: หน่วยงาน = กลุ่มงาน, ตามสิทธิ์ + กลุ่มงาน, อ่านแล้วรายคน, เฉพาะแจ้งเตือนใหม่)
- `services/notification-scope.js` `notificationVisibility(user)` / `notificationReadExpr(user)` / `markNotificationsRead(conn, user, ids)` — ใช้ใน GET `/notifications`, `/notifications/unread-count`, POST `/notifications/mark-read` (routes/review.js)
- `notifications.scope_v` (migration เพิ่มด้วยค่า 0 = แถวเดิมใช้กติกาเดิม แล้วตั้ง DEFAULT 1 → **ทุก INSERT ใหม่ได้กติกาใหม่เอง ไม่ต้องระบุ**) + `notifications.dept_id` + ตาราง `notification_reads` (notification_id, user_id PK, FK CASCADE)
  — user_id มีค่า = เฉพาะคนนั้น (⚠️ เดิม `user_id = ? OR hospcode = ?` → แจ้งเตือนถึงผู้ดูแลที่ใส่ hospcode ไว้ ผู้ใช้ทุกคนในหน่วยบริการนั้นเห็น — ข้อมูลจริง 30 แถว/101 ผู้ใช้)
  — user_id ว่าง + hospcode = ผู้ใช้ของหน่วยบริการนั้น ไม่รวม super_admin, role ใน ROLE_SCOPE_OWN_DEPT ต้อง `dept_id IN deptIdsOf(user)` (dept_id ว่าง = ทุกกลุ่มงาน), ผู้ดูแลระดับพื้นที่ = ทุกกลุ่มงาน | ทั้งคู่ว่าง = ทุกคน
  — **แจ้งเตือนระดับหน่วยบริการใหม่ต้องใส่ `dept_id` = กลุ่มงานของตัวชี้วัด** (approve-kpi, reject-kpi, appeal-approve/reject ทำแล้ว)
  — mark-read เฉพาะแถวที่มองเห็น และ Rejected → Resubmit เฉพาะแถวที่อ่านจริง (เดิมส่ง id ใดก็ได้) | Test: `api/tests/notification-scope.test.js`
- **ประเภทแจ้งเตือน = `NOTIFICATION_TYPES` ใน migrations/index.js** (คำสั่ง MODIFY ENUM ทุกจุดใช้ค่านี้ — เพิ่มประเภทใหม่ต้องเพิ่มที่นี่ + ci schema.sql; ประเภทที่ไม่อยู่ใน ENUM = INSERT ล้มเงียบ)
  — แจ้งเตือนเข้าสู่ระบบ login/login_sso (เดิมไม่เคยถูกบันทึกเพราะไม่อยู่ใน ENUM) บันทึกเป็นอ่านแล้ว เก็บ 10 รายการล่าสุดต่อผู้ใช้ (`LOGIN_NOTIF_KEEP` core/notify.js) | Test: `login-notification.test.js`

### Single Session Enforcement (กัน login ซ้อน)
- ตาราง `users` เพิ่ม 2 คอลัมน์: `active_session_id` VARCHAR(64) + `session_started_at` DATETIME + index `idx_active_session`
- หลักการ: 1 user = 1 active session — login ใหม่ขณะมี session ที่อื่นอยู่จะถูก block (ถ้า last_seen ≤ 5 นาที)
- `POST /login`: ถ้า `active_session_id` + `last_seen_at > NOW() - 5 MIN` → **409 CONCURRENT_LOGIN** + `last_seen_ip` กลับไปแจ้งผู้ใช้
  - ถ้าผ่าน — สร้าง `sessionId = crypto.randomBytes(24).toString('hex')` → บันทึก DB + ใส่ใน JWT payload
- `authenticateToken` (core/auth.js): อ่าน `active_session_id, is_active` ของผู้ใช้ (แคช 2 นาทีใน `_sessionCache`)
  - ไม่พบบัญชี / `is_active = 0` → **401 ACCOUNT_DISABLED** (ทุก token)
  - token มี sessionId แต่ในฐานว่าง (logout / บังคับ logout / session cleanup) → **401 SESSION_ENDED** — ⚠️ แก้ 25 ต.ค. 2569: เดิมปล่อยผ่าน
    ทำให้ token เดิมใช้ได้ต่อจนหมดอายุ 8 ชม. หลัง logout/บังคับ logout และบัญชีที่ถูกปิดใช้งานยังเรียก API ได้ (พบจากการทดสอบทั้งระบบ)
  - ไม่ตรง → **401 SESSION_INVALIDATED** → frontend interceptor force logout + redirect /login
  - JWT เก่าที่ไม่มี sessionId (backward compat) → ข้ามการตรวจ session (แต่ยังตรวจบัญชี) | DB error → ปล่อยผ่าน (กันระบบล่ม)
  - เส้นทางที่เปลี่ยนสถานะบัญชีต้องล้างแคช: toggle-active/ลบผู้ใช้ `_sessionCache.delete(uid)`, bulk-toggle-active `_sessionCache.clear()`
  - ชุดทดสอบ: `makeToken()` ไม่ใส่ sessionId เป็นค่าตั้งต้นแล้ว — ต้องการทดสอบ session ให้ส่ง sessionId คู่กับ `ensureTestUser({ session_id })` (`tests/session-revoke.test.js`)
- `POST /logout`: clear `active_session_id` + delete `_sessionCache.delete(uid)` + log
- `POST /admin/force-logout-user/:userId` (super_admin): บังคับ logout user ใดก็ได้ (กรณีฉุกเฉิน)
- Frontend interceptor: `frontend/src/app/interceptors/session-invalidated.interceptor.ts` — ดักจับ 401 + code SESSION_INVALIDATED → ล้าง localStorage + Swal + redirect
  — SESSION_ENDED / ACCOUNT_DISABLED: ล้าง token เสมอ, แจ้งเตือนเฉพาะเมื่อยังมี token ในเครื่อง (ไม่แจ้งหลังผู้ใช้กดออกเอง) — Test: `session-invalidated.interceptor.spec.ts`
- UI ปุ่ม "บังคับ logout" ใน user-management:
  - `GET /users` SELECT รวม `active_session_id, session_started_at, last_seen_at, last_seen_ip` (ใช้ตัดสินว่าใคร online อยู่)
  - ปุ่ม fa-sign-out-alt สีม่วง (mobile + desktop) — `*ngIf="isSuperAdmin && user.active_session_id"`
  - กดแล้ว confirm dialog แสดง IP + เวลา + เตือน "logout ทันทีเมื่อเรียกใช้งานครั้งถัดไป"
  - log: `admin_force_logout` ใน system_logs

### Report Compare — เทียบตัวชี้วัดกับ KHD (`GET /report-compare`)
- **⚠️ 16 ธ.ค. 2569 (ผู้ใช้สั่ง "เปรียบเทียบให้ตรงกับ KHD ทุกข้อ") — แทนกฎ "เฉพาะ excel" ด้านล่าง:** `YEAR_REPORTS_SQL` ดึง**ทุกรายงานของปีงบทั้ง excel (key_in) และ hdc** (ตัวชี้วัด hdc ของระบบที่ไม่ได้คู่ = missing_remote ตามปกติ, `local_hdc_skipped` = 0, `by_source` นับตามประเภท), apply-khd-table-process ไม่กรอง excel
  — หัวข้อใหม่ `services/khd-fields.js` (ฟังก์ชันล้วน) `compareKhdFields(khd, effectiveIsActive, local)`: `source_match` (reports.data_source ↔ kpi_indicators.data_source), `active_match` (is_active ของปีงบ fy → reports ↔ kpi_indicators_fy.is_active; ตัวที่ไม่อยู่ในปีงบ = null), `code_match` (report_code ↔ kpi_indicators_code) — KHD ไม่มีค่า = null ไม่นับต่าง + summary `source_different/active_different/code_different`
  — `POST /indicators/apply-khd-fields { ids, year_bh, parts: ['source'|'active'|'code'] }` (requireAction kpi-manage edit, findKhdForLocals, active เขียนผ่าน writeIndicatorYearValues, log `APPLY_KHD_FIELDS`) — **กดเองเท่านั้น ไม่ sync อัตโนมัติ**
  — รหัสที่แนะนำเพิ่ม `by: 'table_process'` (ลำดับที่ 3 หลังลิงก์/ชื่อ — table_process ตรงกันรายการเดียวทั้ง 2 ฝั่งในรายการที่ยังว่าง; **แนะนำเท่านั้น ไม่ใช่คีย์จับคู่**)
  — frontend `shared/khd-diff.ts` kind `source`/`active`/`code` (`KHD_FIELD_KINDS`, `khdSourceMatch`/`khdCodeMatch` เทียบค่าปัจจุบัน), ชิป `#btn-khd-filter-source|active|code`, `applyKhdFieldsRow()`, active ติ๊กไว้ใน "ใช้ค่า KHD ทุกหัวข้อ" เหมือนหัวข้ออื่น (ผู้ใช้สั่ง) | Test: `api/tests/khd-match.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **คีย์จับคู่ = report_id ↔ `kpi_indicators_id` อย่างเดียว (26 พ.ย. 2569 — ผู้ใช้สั่ง: report_id ไม่ซ้ำ แต่ table_process ซ้ำได้ เพราะใช้ตารางส่งออกเดียวกัน):** `matchLocalsToKhd()` ไม่ใช้ khd_report_id/table_process/ชื่อจับคู่แล้ว
  — ตัวที่ยังไม่จับคู่: `suggestions` (khd_report_id → ชื่อตรงกันรายการเดียวทั้ง 2 ฝั่ง) → แถว missing_remote `ref_suggest` + KHD `suggested_for`, รหัสซ้ำ = `refTaken` → `ref_taken_by` | `findRefTargets()` ใช้ใน apply-khd-ref (คู่ = แก้ลิงก์, แนะนำ = ตั้งรหัส)
  — **ห้ามใช้ table_process เป็นคีย์หาตัวชี้วัดของรายงาน KHD**: `/report-compare/sync` (ใช้ชื่อ KHD), add-from-khd/bulk (มีแล้ว = รหัสซ้ำ), sync-khd-link ค้นด้วยรหัสอ้างอิง | apply-khd-table-process: `REF_MISMATCH` (เดิม NAME_MISMATCH), เลิก TP_IN_USE/KHD_TP_SHARED, OLD_TABLES_EXIST เฉพาะเมื่อไม่มีตัวชี้วัดอื่นใช้ tp เดิม
  — frontend `khdRefTarget()`, `KhdTpKind = 'apply'` (tp_ambiguous/linked_other ไม่มีแล้ว) | ข้อมูลจริง 26 พ.ย. 2569: มีรหัส 270/279 ไม่ซ้ำ, ปีงบ 2570 key_in จับคู่ได้ 137/141, table_process ใช้ร่วม ระบบ 4 / KHD 12
- **ตารางหลักเปลี่ยน (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ตั้งต้นจาก KHD `report_fiscal_year_config` ของปีงบที่เทียบ (ค่าตั้งต้น `currentFiscalYear()`) JOIN `reports` ด้วย `report_id` **เฉพาะ `reports.data_source = 'excel'`** (= key_in ของระบบ — ผู้ใช้สั่งรอบสอง 24 พ.ย. 2569; เลิกใช้ heuristic LENGTH)
  — รายงาน hdc ไม่แสดง/ไม่จับคู่, ตัวชี้วัดของระบบ `data_source = 'hdc'` ที่ไม่ได้คู่ = ไม่แสดงในผลเทียบ (summary `local_hdc_skipped`), apply-khd-table-process ก็กรอง excel
  — `services/khd-match.js`: `loadKhdYearReports()` (alias `fy_*` แยกคอลัมน์ชื่อซ้ำ → `fyConfigMap`), `matchLocalsToKhd()` ฟังก์ชันล้วน: **รหัสอ้างอิง `kpi_indicators_id` = report_id → `khd_report_id` → table_process** (ร่วมกันหลายรายงาน = ชื่อตรง → report_code ตรง → ท้ายสุด) แล้ว `pairByNameDifferentTp()` ด้วยชื่อ — ตัวชี้วัด 1 ตัว = รายงาน 1 รายการ (id น้อยได้ก่อน)
  — **ทุกปุ่มปรับค่า (apply-khd-criteria/types/org/fiscal-year/ref) ใช้ `findKhdForLocals(remote, db, ids, yearBh)` ตัวเดียวกัน** (จับคู่กับตัวชี้วัดทั้งระบบ — ผลเดียวกับหน้าจอ; นอกปีงบ = ข้าม `notInYearReason`) — **ห้ามจับคู่ด้วย table_process แยกเองในเส้นทางใหม่** | apply-khd-org/fiscal-year รับ `year_bh` แล้ว
  — แถวคู่: `match_by`, `ref_match`/`link_match`/`ref_conflict`, `local_kpi_indicators_id`; จับด้วยรหัสแต่ table_process ต่าง = `tp_different` (+ `name_match`) | `missing_remote` = **ไม่อยู่ในปีงบ KHD** + `khd_other_year` | summary `khd_year_total/khd_year_active/by_source/ref_different/ref_conflict/match_by`
  — `POST /indicators/apply-khd-ref { ids, year_bh }` (requireAction edit) ตั้ง `kpi_indicators_id` + `khd_report_id` + `data_source` = รายงานที่จับคู่ได้ (รหัสที่ตัวอื่นใช้แล้ว = ข้าม) log `APPLY_KHD_REF` | `insertIndicatorFromKhd()` ตั้งรหัสอ้างอิง = report_id ด้วย
  — frontend `khdCompareMap` คีย์ `L<local_id>` / `K<report_id>` (เดิม table_process — ตัวชี้วัด tp เดียวกันทับกัน), `khdRefState()`, ชิป `filterKhdStatus = 'ref'`, KhdDiffKind `'ref'` | ⚠️ ข้อมูลจริง 24 พ.ย. 2569 ปีงบ 2570: 211 รายงาน, จับคู่ด้วยรหัส/ลิงก์/tp 143 คู่ รหัสอ้างอิงไม่ตรง 109
  — Test: `api/tests/khd-match.test.js`, KHD จำลองร่วม `tests/lib/khd-year-mock.js` (ชุด khd-* ทุกชุด), `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **แหล่งข้อมูลบน remote KHD**: ตาราง `reports` (พหูพจน์ — ไม่ใช่ `report` เอกพจน์) เป็นตารางหลักเก็บรายละเอียด
  ตัวชี้วัดทั้งหมด มีคอลัมน์ `report_id, report_name, report_code, dept, main_yut, table_process, data_source
  ENUM('hdc','excel'), target_percentage, target_condition, is_active` — query เฉพาะ `data_source = 'excel'`
  (ตัวชี้วัดที่ใช้งานจริงในระบบนี้) `AND LENGTH(report_code) = LENGTH(table_process)` (heuristic กันแถวผิดปกติ)
- **ตาราง `report_fiscal_year_config`** (คอลัมน์: `report_id, fiscal_year INT, target_percentage,
  target_condition, is_active`) เป็น**ตาราง override ต่อปีงบ** join กับ `reports` ผ่าน `report_id` (join ใน
  โค้ด ผ่าน `Map`, ไม่ใช่ SQL JOIN) — ใช้ค่าจากตารางนี้ก่อนเสมอถ้ามีแถวของปีงบที่กำลังเทียบ (`fyConfig`) ไม่งั้น
  fallback ไปที่ค่า default ใน `reports` (ฟังก์ชัน `getEffectiveKhdCriteria()`)
- **⚠️ `reports.is_active` กับ `report_fiscal_year_config.is_active` เป็นคนละค่ากัน** (ยืนยันจริงจาก remote DB
  ว่ามีบางตัวชี้วัดที่ 2 ค่านี้ต่างกันจริงระหว่างปีงบ) — ต้องใช้ `effectiveIsActive = fyConfig?.is_active ??
  khd.is_active` (ของปีงบที่กำลังเทียบก่อนเสมอ) ในการคำนวณ badge "HDC inactive"/`suggest_disable_upload` **ห้าม
  ใช้ `khd.is_active` (ค่า base จาก `reports`) ตรงๆ เด็ดขาด** — เคยเป็นบั๊กมาก่อน (แก้แล้ว)
- **เลือกปีงบที่จะเทียบได้** — `year_bh` query param (default = ปีงบปัจจุบันตามวันที่ถ้าไม่ส่งมา) — Frontend
  (`kpi-manage.ts` dropdown `khdCompareYear`, options = ปีปัจจุบัน±1) ส่ง param นี้ตอนกด "เทียบกับ KHD"/"เทียบ
  KHD อีกครั้ง" — badge เกณฑ์แสดง `(ปีงบ N)` กำกับเมื่อค่ามาจาก `report_fiscal_year_config` ของปีนั้นจริง
  (`khd_fiscal_year` field ใน response, ผ่าน `getKhdCriteriaText()`)
- **ปรับเกณฑ์ให้เท่ากับ KHD (19 ต.ค. 2569):** `POST /indicators/apply-khd-criteria { ids, year_bh }` (`requireAction('kpi-manage','edit')`) —
  **server อ่านเกณฑ์จาก KHD ใหม่เสมอ ไม่รับค่าเกณฑ์จาก client** ด้วยการจับคู่เดียวกับ `/report-compare` + `getKhdEffectiveCriteriaFor()` (ปีงบที่เลือก)
  อัปเดตเฉพาะ `criterion` + `target_condition` (**ไม่แตะ `target_percentage`/เป้าหมาย**) ตัวเลขเก็บแบบตัดศูนย์ท้าย ("85.50" → "85.5"), KHD ไม่มีเกณฑ์/ไม่พบ = ข้าม
  (ไม่ล้างค่าเดิม), log `APPLY_KHD_CRITERIA` (ค่าเดิม/ค่าใหม่) — UI: ปุ่ม "ใช้เกณฑ์ KHD" ในแถว + banner สีส้ม + ชิป "เกณฑ์ต่างกัน" (`filterKhdStatus = 'criteria'`)
  — Test: `api/tests/khd-criteria.test.js` (KHD จำลอง), `kpi-manage.spec.ts`
- **เทียบ/ปรับหน่วยงาน + หมวดหมู่หลักกับ KHD (11 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-org.js` (ฟังก์ชันล้วน) แปลง `reports.dept` / `reports.main_indicator` เป็น id ด้วย `loadKhdResolver()`
  (ตัวจับคู่เดียวกับเพิ่มตัวชี้วัดจาก KHD: khd_value_mappings → อัตโนมัติ) — `dept_match`/`main_match` true/false/**null = เทียบไม่ได้ (ไม่ระบุ / ignored / unmatched — ไม่นับต่าง)**
  | `GET /report-compare` แนบ `khd_dept_value/status/id/name`, `khd_main_*` + summary `dept_different`/`main_different`/`org_unmatched` | `POST /indicators/apply-khd-org { ids, parts: ['dept'|'main'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ เทียบไม่ได้ = ข้าม (ไม่ล้างค่าเดิม) + `scheduleSummaryRefresh` ทุกปีงบใน kpi_summary (เก็บ dept_id/ชื่อหมวดหมู่) + log `APPLY_KHD_ORG`
  | frontend เทียบจาก**ค่าปัจจุบัน** `khdOrgMatch()` (shared/khd-diff.ts) — ปรับแล้วเห็นผลทันที `applyOrgUpdates()`, ชิป `filterKhdStatus = 'dept'|'main'`, แถบสีม่วง `#khd-org-banner` (+ จำนวนที่ยังจับคู่ไม่ได้/ปุ่มไปจับคู่),
  แถว kind `dept`/`main` ในหน้าต่างรายละเอียด (`#btn-khd-diff-dept`/`#btn-khd-diff-main`) — ข้อมูลจริง 11 พ.ย. 2569: 152 คู่ หน่วยงานต่าง 16 (ระบบยังไม่ระบุหน่วยงาน) หมวดหมู่หลักต่าง 2, KHD ไม่ระบุหมวดหมู่ 72
  — Test: `api/tests/khd-org.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **เทียบ/ปรับประเภทตัวชี้วัด + ประเภทหน่วยบริการกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-types.js` (ฟังก์ชันล้วน) — ประเภทตัวชี้วัด = ITYPE_KEYS 6 ประเภท (3 ธ.ค. 2569 — เดิม r9/moph/ssj/rmw/other)
  (KHD `reports` + **ค่าปีงบใน `report_fiscal_year_config` (r9/moph/ssj/rmw) ก่อน** — ปีงบ 2570 KHD ตั้งครบทุกตัว), null/'0' = 0 | ประเภทหน่วยบริการ = `hostypeSetting(evaluation_mode, required_off_types)`
  key 'all' (all_required ไม่สนรายการ) / 'any:05,07' (เรียง ไม่ซ้ำ) / 'unset' — KHD unset = `hostype_match: null` (ไม่นับต่าง ไม่มีค่าให้ใช้)
  | `GET /report-compare` แนบ `types_match`/`hostype_match` + ค่าทั้ง 2 ฝั่ง + summary `types_different`/`hostype_different` | `POST /indicators/apply-khd-types { ids, year_bh, parts: ['types'|'hostype'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ ปรับเฉพาะส่วนที่เลือกที่ต่างจริง, KHD ไม่ตั้ง = ข้าม, log `APPLY_KHD_TYPES` | **เพิ่มตัวชี้วัดจาก KHD คัดลอกทั้ง 2 อย่างด้วย** (`insertIndicatorFromKhd`)
  — UI: ชิป "ประเภทตัวชี้วัดต่างกัน"/"ประเภทหน่วยบริการต่างกัน" (`filterKhdStatus = 'types'|'hostype'`), banner สีฟ้า + ปุ่มในแถว (`applyKhdTypes()`, ข้อความ `shared/khd-types.ts`)
  — **หน้าต่าง "รายละเอียดความแตกต่าง"** (ปุ่มในแถบผลเทียบ + "ดูรายละเอียด" ในแถว): `shared/khd-diff.ts` `buildKhdDiffRows()` 1 แถว = 1 หัวข้อที่ต่าง (ชื่อ/เกณฑ์/ประเภทตัวชี้วัด/
    ประเภทหน่วยบริการ/สถานะใน KHD) ระบบ ↔ KHD + รายละเอียดทีละจุด ("R9: มี → ไม่มี", "เพิ่ม: … · เอาออก: …"), กรองหัวข้อ/ค้นหา, ดาวน์โหลด Excel, "ใช้ค่า KHD" ใช้เส้นทางเดิม
    — คำนวณใน `refreshKhdDiff()` (ไม่ใช่ getter) และคำนวณใหม่หลัง `runKhdCompare()` เมื่อหน้าต่างเปิดอยู่
    — **ใช้ค่า KHD ทั้งหมด (16 พ.ย. 2569):** `khdApplyCounts` (ตามการค้นหา + สิทธิ์ `canApplyKhdKind()`: ชื่อ = super_admin, สถานะ = add, อื่น = edit), `applyKhdDiffKind()` (ชิปหัวข้อ) / `applyKhdDiffAllKinds()` (ชิปทั้งหมด — ติ๊กหัวข้อ, table_process/สถานะไม่ติ๊กให้)
      → `runKhdApplyKinds()` เรียกเส้นทางเดิมของแต่ละหัวข้อตามลำดับ (table_process ทีละตัว ข้ามตัวที่ server ปฏิเสธพร้อมเหตุผล, สถานะ = bulk-upload-excel ปิดส่งออก) แล้ว loadAllData + runKhdCompare ครั้งเดียว
      | `khdApplicableRows()` (shared/khd-diff.ts) ตัด applicable = false — แถวสถานะที่ปิดส่งออกแล้ว = applicable false
  — **table_process (9 พ.ย. 2569 — ผู้ใช้สั่ง):** (1) table_process เดียวกันแต่ชื่อต่าง = status 'different' เดิม — ปุ่ม "ใช้ชื่อ KHD" ในหน้าต่าง/ทั้งหมด ใช้ `POST /report-compare/sync` เดิม
    (2) **ชื่อเดียวกันแต่ table_process ต่าง:** `pairByNameDifferentTp()` (routes/khd.js) จับคู่ missing_remote ↔ missing_local ด้วยชื่อ (`normName`: ตัดช่องว่างซ้ำ ไม่สนตัวพิมพ์)
    **เฉพาะชื่อที่มีคู่เดียวทั้ง 2 ฝั่ง** → แถว Local status 'tp_different' + `khd_table_process`, แถว KHD ถูกตัดจาก "ยังไม่มีใน Local" (กันเพิ่มซ้ำ), summary `tp_different`
    | `POST /indicators/apply-khd-table-process { id, khd_report_id }` (requireAction edit) server ตรวจ: ชื่อตรง (NAME_MISMATCH), `isValidIdentifier`, ไม่ซ้ำตัวอื่น (409 TP_IN_USE),
    **ไม่มีตาราง `<tp เดิม>` / `<tp>_items` / `form_<tp>`** (409 OLD_TABLES_EXIST + รายชื่อตาราง — ข้อมูลในตารางเดิมจะไม่ถูกใช้ต่อ) แล้วตั้ง table_process + รหัส + khd_report_id + data_source
    — ข้อมูลจริง: ชื่อเดียวกัน tp ต่าง 1 คู่ (จมน้ำ kpi_ems_001 ↔ excellence_indicator_1_51), tp เดียวกันชื่อต่าง 23 — Test: `api/tests/khd-table-process.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
    — **ขยาย 11 พ.ย. 2569 (ผู้ใช้สั่ง):** ⚠️ **KHD หลายรายงานใช้ table_process เดียวกันได้** (ข้อมูลจริง: excellence_indicator_2_38_4 = 6 รายงาน, 2_40_1 = 5, moph_kpi_816/817/846 = 2 — เดิมทุกรายงานถูกเทียบกับตัวชี้วัดเดียว → "ชื่อต่างกัน" ปลอม)
    → `primaryOf` เลือกรายงานหลักต่อ table_process (khd_report_id ของตัวชี้วัด → ชื่อตรง → ท้ายสุด) ที่เหลือเป็น missing_local (`khd_tp_shared`, `khd_tp_used_by`) | `pairByNameDifferentTp(items, pairFields)`: ชื่อตรงหลายรายการ → เลือกรายการที่
    `report_code` (ขีดกลาง → ขีดล่าง) = table_process ของระบบ, ตัวชี้วัดหลายตัวแย่งรายการเดียว/ยังเลือกไม่ได้ = `tp_ambiguous` + `tp_candidates`, ชื่อตรงเฉพาะรายงานที่เชื่อมกับตัวชี้วัดอื่นแล้ว = `tp_note: 'linked_other'`
    | คู่ที่จับได้ใช้ `pairFields()` ตัวเดียวกับคู่ table_process เดียวกัน (เกณฑ์/ประเภท/ปีงบ/หน่วยงาน/หมวดหมู่หลัก) | apply: KHD ใช้ table_process ร่วมหลายรายงาน + ระบบใช้แล้ว = 409 `KHD_TP_SHARED`
    | frontend `khdTpKind()` apply/khd_fix/ambiguous/linked_other (`shared/khd-diff.ts`), แถบ `#khd-tp-banner` + `openKhdTpDiff()`, แถวในหน้าต่างที่ปรับไม่ได้ = `applicable: false` + หมายเหตุ
    — ข้อมูลจริง 11 พ.ย. 2569: ตัวชี้วัดชื่อตรงกับ KHD แต่ tp ต่าง 7 ตัว (ทั้งหมดเป็นรายงาน KHD ที่ใช้ tp ซ้ำ; เดิมระบบหาไม่เจอเลย)
  — ข้อมูลจริง 9 พ.ย. 2569 (ปีงบ 2570, 149 คู่): ประเภทตัวชี้วัดต่าง 18 / ประเภทหน่วยบริการต่าง 67 (ฝั่งเรายังไม่ตั้ง 33) — Test: `api/tests/khd-types.test.js`, `khd-add-mapping.test.js`, `shared/khd-types.spec.ts`, `kpi-manage.spec.ts`
- Join กับ local ผ่าน `table_process` (key เดียวกันทั้ง 2 ทาง) — คืน field `khd_*` (`khd_report_id, khd_name,
  khd_dept, khd_main_yut, khd_is_active, khd_data_source, khd_target_percentage, khd_target_condition,
  khd_criteria_source, khd_fiscal_year`) คู่กับ `local_*` ต่อ item
- Endpoint ย่อยอื่นที่เกี่ยวข้อง (ทั้งหมด query `reports` ตรงๆ กรอง `data_source='excel'`): `POST
  /report-compare/sync` (sync ชื่อ/table_process/code/data_source เข้า local — **ไม่แตะ**
  target_percentage/target_condition/criterion), `POST /report-compare/add-from-khd` +
  `POST /report-compare/bulk-add-from-khd` (เพิ่มตัวชี้วัดใหม่จาก KHD ทีละตัว/หลายตัวพร้อมกัน — ดูหัวข้อ
  "เพิ่มตัวชี้วัดจาก KHD" ด้านล่าง), `GET /report-compare/strategies|departments|main-indicators|hospitals`
  (เทียบ main_yut/dept/table_process แบบ text match + `chospital` แยกจาก reports)

### เพิ่มตัวชี้วัดจาก KHD (ทีละตัว + หลายตัวพร้อมกัน) — ตาราง "KHD มีแต่ยังไม่มีใน Local"
- `POST /report-compare/add-from-khd` (ทีละตัว, ปุ่ม "เพิ่มเข้าระบบ" ต่อแถว) และ `POST
  /report-compare/bulk-add-from-khd` (หลายตัวพร้อมกัน, checkbox + ปุ่ม "เพิ่มที่เลือก") — ทั้งคู่รับ `year_bh`
  เพิ่มเติม (optional) เพื่อดึง `target_percentage`/`target_condition` จาก KHD `report_fiscal_year_config` ของปี
  นั้นมาตั้งเป็น `criterion`/`target_condition`/`khd_fiscal_year` ทันทีตอนสร้าง (เดิมไม่เคยตั้งเลย ต้องมาแก้เอง
  ทีหลังเสมอ) — ใช้ helper ร่วม `getKhdEffectiveCriteriaFor()` (ตรรกะเดียวกับ `getEffectiveKhdCriteria()` ใน
  `GET /report-compare` แต่ดึงทีละ/หลาย report_id แทนที่จะดึงทั้งหมดมา build map) — ถ้าไม่พบ config ของปีนั้น
  fallback ไปใช้ค่า default จาก `reports` เอง (`khd_fiscal_year` จะเป็น `null` ในกรณีนี้ ไม่ใช่ปีที่เลือก)
- Bulk endpoint: `dept_id`/`main_indicator_id`/`year_bh` ใช้ค่าเดียวกันกับทุกตัวที่เลือก (แก้แยกทีละตัวได้ภายหลัง
  ในตารางปกติ) — ข้ามรายการที่ไม่มี `table_process` หรือมี `table_process` ซ้ำกับที่มีอยู่แล้ว (นับเป็น `skipped`
  พร้อมเหตุผล ไม่ error ทั้ง batch)
- **หน่วยงาน/หมวดหมู่หลัก/ยุทธศาสตร์จาก KHD (19 ต.ค. 2569):** ทั้ง 2 endpoint ใช้ `insertIndicatorFromKhd()` → `loadKhdResolver()` + `api/khd-mapping.js`
  (`buildKhdResolver().resolveIndicator()`) แปลง `reports.dept` / `main_indicator` / `main_yut` (ข้อความ) เป็น `dept_id` / `main_indicator_id` /
  `kpi_indicators.main_yut` — **ค่าจาก KHD มาก่อน** `dept_id`/`main_indicator_id` ใน body (ใช้เฉพาะช่องที่ KHD ไม่มีค่า/ยังจับคู่ไม่ได้ — ผู้ใช้เลือกแบบนี้)
  - ลำดับจับคู่: ตาราง `khd_value_mappings` (kind dept|main|yut, `khd_key` = sha256 ของค่าที่ normalize, `local_id` NULL = "ไม่ต้องจับคู่") →
    อัตโนมัติ: หน่วยงานเทียบ `dept_code` ก่อน (**KHD เก็บรหัสหน่วยงาน เช่น ยสต., NCD ไม่ใช่ชื่อ**) แล้วชื่อ, ยุทธศาสตร์เทียบชื่อแล้วจึงตัด "(n)" ท้ายชื่อ,
    ต้องได้ผลเดียว (ไม่เดา) — ข้อความยุทธศาสตร์ใน KHD มีหลายรูปแบบมาก (มีจำนวนท้ายชื่อ/แท็บ/ชื่อชุดปีต่างกัน) จึงต้องมีหน้าจับคู่
  - `GET /khd-mappings?kind=` (ค่าใน KHD + จำนวนตัวชี้วัด/ที่ยังไม่มีในระบบ + ผลจับคู่ + ตัวเลือก) / `PUT /khd-mappings` (จับคู่ / `ignore` / ไม่ส่ง = ลบ) —
    super_admin — UI = หน้าต่างใน kpi-manage (`openKhdMapping()`, ปุ่ม "จับคู่ข้อมูล KHD") ไม่ใช่เมนูแยก (ผู้ใช้เลือก)
  - `GET /report-compare` แนบ `khd_main_indicator` + `khd_resolved` ให้แถว missing_local | แท็บเทียบหน่วยงาน/ยุทธศาสตร์ใช้ resolver เดียวกัน (เดิมเทียบชื่อหน่วยงาน = ไม่ตรงเลย)
  - **ยุทธศาสตร์ของตัวชี้วัด = `COALESCE(mi.yut_id, i.main_yut)`** (หมวดหมู่หลักมาก่อน) ใน `GET /indicators` และ `CHART_FROM_SQL` — modal ตัวชี้วัดส่ง
    `main_yut` = ยุทธศาสตร์ที่เลือก (`saveHierarchyFields()` อัปเดตเมื่อส่งมา) — ⚠️ ก่อนหน้านี้ 64 ตัวชี้วัด active ที่มี main_yut แต่ไม่มีหมวดหมู่ แสดง "ไม่ระบุยุทธศาสตร์"
  - Test: `api/tests/khd-mapping.test.js` (unit), `khd-add-mapping.test.js` (KHD จำลองด้วย `jest.mock('../db-remote')` — ห้ามเชื่อม KHD จริงใน test), `kpi-manage.spec.ts`
- Frontend (`kpi-manage.ts`): `khdMissingLocalSelected: Set<number>` (key = `khd_report_id`) — checkbox ต่อแถว +
  "เลือกทั้งหมด" (แสดง indeterminate state เมื่อเลือกบางส่วน, pattern เดียวกับ `export-kpi.ts`
  `isAllSyncSelected`/`isPartialSyncSelected`) — clear selection อัตโนมัติทุกครั้งที่ `runKhdCompare()` reload
  รายการใหม่ (กัน selection ค้างอ้างอิงรายการที่ถูกเพิ่มไปแล้ว/หายไป)

### KHD Link ถาวร + Badge แหล่งที่มาข้อมูล (key_in / hdc / local-only)
- `kpi_indicators.khd_report_id` INT NULL — link **ถาวร** ไปยัง KHD `reports.report_id` (แยกจาก
  `kpi_indicators_id` เดิมซึ่งเป็น "รหัสอ้างอิง" ที่ admin กรอกเองอิสระ ไม่เกี่ยวกับ KHD — **ห้ามใช้ column นั้น
  เก็บ report_id เด็ดขาด** เคยพิจารณาแล้วพบว่ามีข้อมูลจริง 166/172 แถวอยู่ก่อนแล้ว การใช้ซ้ำจะทับข้อมูลเดิม)
- `POST /report-compare/sync-khd-link` (super_admin) — backfill/re-sync `khd_report_id` + `data_source`
  ให้ตรงกับ KHD reports ปัจจุบันของ**ทุกตัวชี้วัด** (ไม่กรอง data_source เหมือน `/report-compare` หลัก เพราะ
  ต้องการค่าจริงทั้ง `hdc` และ `excel`) — matching ผ่าน `table_process` heuristic เดียวกับ `/report-compare`
  (`LENGTH(report_code)=LENGTH(table_process)`, เรียง `report_id ASC` แล้วให้ตัวหลังทับตัวก่อนในกรณีชนกัน)
  ตัวที่ไม่พบเทียบเคียงจะถูก reset เป็น `khd_report_id=NULL, data_source=NULL` (local-only) กันค่าเก่าค้าง —
  ปุ่ม "เชื่อมโยง KHD Link" ในหน้าจัดการตัวชี้วัด tab ตัวชี้วัด (super_admin)
- `POST /report-compare/sync` และ `POST /report-compare/add-from-khd` เขียน `khd_report_id` ควบคู่กับ
  `data_source` ไปด้วยเสมอ (ไม่ใช่แค่ backfill endpoint) กัน link หลุดตามหลังเมื่อ sync ทีละตัวผ่าน workflow ปกติ
- **Badge 3 สถานะ** — คำนวณฝั่ง frontend ล้วนๆ จาก `khd_report_id` + `data_source` (ไม่มี endpoint แยก):
  `getSourceBadge(item)` ใน `dashboard.ts` และ `kpi-manage.ts` (โค้ดเหมือนกัน คนละไฟล์) —
  `khd_report_id` มีค่า + `data_source='excel'` → **key_in** (sky, `fa-keyboard`) |
  `khd_report_id` มีค่า + `data_source='hdc'` → **hdc** (indigo, `fa-server`) |
  ไม่มี `khd_report_id` → **local-only** (gray, `fa-desktop`) — แสดงไม่มีเงื่อนไข (`*ngIf`) ให้ครบทุกตัวชี้วัดเสมอ
  ตามที่ผู้ใช้ต้องการ ("ทุกตัว") ใน dashboard col-2 (ถัดจาก badge "สะสม") และ kpi-manage แท็บตัวชี้วัด
- Dashboard SQL (`GET /kpi-results`) เพิ่ม `MIN(i.data_source) AS data_source, MIN(i.khd_report_id) AS
  khd_report_id` เข้า GROUP BY query หลัก — ต้องคงรูปแบบ `MIN(i.xxx)` เดียวกับคอลัมน์อื่นของ `kpi_indicators`
  ใน query นี้ (functionally dependent on `i.id` อยู่แล้วจาก GROUP BY)
- **สวิตช์คอลัมน์ "ส่งออก KHD" (30 ต.ค. 2569 — เดิมหัวคอลัมน์ชื่อ "key_in"):** หน้าจัดการตัวชี้วัดแท็บตัวชี้วัด = `upload_excel` (0 = ส่งออกเข้า KHD อัตโนมัติ
  = สวิตช์เปิดสีเขียวปุ่มขวา, 1 = ไม่ส่งออก = ปิดสีแดงปุ่มซ้าย) พร้อม tooltip อธิบายทั้ง 2 สถานะ — banner/ป้าย "KHD inactive" ใช้คำว่า "ปิดส่งออก KHD"
  (ป้าย key_in สีฟ้าใต้ชื่อตัวชี้วัด = แหล่งที่มา data_source เป็นคนละกลไก ยังใช้คำเดิม)
- คำว่า "upload_excel"/"Excel" ที่เป็น**ข้อความแสดงผล** (label, banner, tooltip) เปลี่ยนเป็น "key_in" ทั่วระบบแล้ว
  (kpi-manage, kpi-manager, help) — **column `upload_excel` ในฐานข้อมูล, API field name, route path
  (`/indicators/:id/upload-excel`) ไม่เปลี่ยน** (ตั้งใจ — ผู้ใช้ยืนยันแล้วว่าต้องการแค่เปลี่ยนข้อความที่แสดงผล
  ไม่ใช่โครงสร้างข้อมูล/API) — อย่าสับสนกับ badge แหล่งที่มาข้อมูลด้านบนซึ่งเป็นคนละกลไกกัน (`upload_excel` คุม
  auto-export pipeline, badge แค่แสดงผล data_source อย่างเดียว)

### Filter + Badge ปีงบประมาณ (khd_fiscal_year) — หน้าจัดการตัวชี้วัด
- `kpi_indicators.khd_fiscal_year` VARCHAR(50) (ขยายจาก VARCHAR(10) เดิม) — เก็บเป็น **comma-list** ของทุกปีงบที่
  พบใน KHD `report_fiscal_year_config` ของ `report_id` นั้น เช่น `"2569,2570"` (ไม่ใช่ปีเดียวแบบเดิมที่ column นี้
  ถูกออกแบบไว้ตอนแรก — เดิมมีไว้เป็น "audit only" บอกว่าเกณฑ์ปัจจุบันอ้างอิงปีไหนตอนเทียบ KHD ครั้งล่าสุด แต่ไม่เคย
  มีโค้ดจุดไหน UPDATE ค่านี้จริงเลยจนถึงตอนนี้ — ต้องรองรับทั้ง 2 การใช้งาน (audit เดิม + filter/badge ใหม่) จึง
  เก็บเป็น list ไม่ใช่ปีเดียว เพราะ 1 report_id มักมีมากกว่า 1 แถวใน `report_fiscal_year_config` จริง (พบปี 2569
  และ 2570 พร้อมกัน)
- **ตั้งเองได้ + เทียบกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/fiscal-years.js` (`fiscalYearsOf`/`normalizeFiscalYears` ปี พ.ศ. 2500–2699 เรียง ไม่ซ้ำ, `compareFiscalYears`, `buildKhdFiscalYearMap`)
  = `shared/khd-diff.ts` (`fiscalYearList`/`fiscalYearMatch`/`fiscalYearChoices`) | `GET /report-compare` แนบ `khd_fiscal_years`/`local_fiscal_years`/`fiscal_year_match` (KHD ไม่มีปีงบ = null ไม่นับต่าง) + summary `fiscal_year_different`
  | `POST /indicators/apply-khd-fiscal-year { ids }` (server อ่าน KHD เอง, log `APPLY_KHD_FISCAL_YEAR`) | `POST /indicators/set-fiscal-year { ids, years, mode: replace|add }` (ปีผิด = 400, log `SET_FISCAL_YEAR`)
  | POST/PUT `/indicators` รับ `khd_fiscal_year` (array/ข้อความ, ไม่ส่ง = ไม่เปลี่ยน) ผ่าน `saveHierarchyFields()` | **`sync-khd-link` ไม่ล้างปีงบแล้ว** (ตัวที่ไม่มีใน KHD/KHD ไม่มีปีงบ = คงค่าเดิม)
  | เพิ่มจาก KHD = ทุกปีงบที่ KHD ตั้งไว้ | UI: ป้ายปีงบกดตั้งได้ (`openSetFiscalYear()`), ตัวกรอง `__none` = ไม่ระบุปีงบ + ปุ่ม `#btn-set-fiscal-year`, ชิป "ปีงบต่างกัน" (`filterKhdStatus = 'fiscal_year'`,
  เทียบจากค่าปัจจุบัน `khdFiscalYearMatch()` — ปรับแล้วเห็นผลทันที `applyFiscalYearUpdates()`), แถว `fiscal_year` ในหน้าต่างรายละเอียด + `#btn-khd-diff-fy`, ช่อง `#indicator-fiscal-year` ในหน้าต่างตัวชี้วัด
  — ข้อมูลจริง 9 พ.ย. 2569: 175 ตัว ไม่ระบุปีงบ 26 (ไม่มีใน KHD 25) ปีงบต่างจาก KHD 1 — Test: `api/tests/khd-fiscal-year.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **Backfill/populate**: `POST /report-compare/sync-khd-link` (ปุ่ม "เชื่อมโยง KHD Link") ดึง `report_id,
  fiscal_year` จาก `report_fiscal_year_config` ทั้งหมด (ไม่กรอง `is_active` — ค่านี้แค่บอกว่า KHD เคย/กำลังมี
  config ปีงบนี้ให้ตัวชี้วัดนี้ ไม่ใช่สถานะ active ซึ่งมี badge "HDC inactive" แยกต่างหากอยู่แล้วใน `/report-compare`
  หลัก) group เป็น comma-list ต่อ `report_id` แล้วเขียนคู่กับ `khd_report_id`/`data_source` ในการ backfill รอบ
  เดียวกัน — ตัวที่ไม่พบเทียบเคียง (local-only) ถูก reset เป็น `khd_fiscal_year=NULL` ด้วยเช่นกัน
- **Frontend** (`kpi-manage.ts`): `getFiscalYears(item)` แปลง comma-list → array, `fiscalYearOptions` getter
  สร้าง dropdown options จากปีที่พบจริงในข้อมูลที่โหลดมา (ไม่ hardcode ปี), `getFiscalYearBadge(item)` คืน badge
  เสมอทุกแถว (ไม่มีข้อมูล → "ไม่ระบุปีงบ" สีเทา) — `filterFiscalYear` เช็คด้วย `includes()` บน array ที่ split แล้ว
  (ไม่ใช่ string equality ตรงๆ เพราะ 1 ตัวชี้วัดอาจอยู่ได้หลายปีพร้อมกัน)
- Filter dropdown "ปีงบประมาณ" อยู่แถวเดียวกับ หมวดหมู่หลัก/หน่วยงาน ในแท็บตัวชี้วัด, badge อยู่ในกลุ่มเดียวกับ
  badge แหล่งที่มาข้อมูล (key_in/hdc/local-only) ทั้ง mobile + desktop view

### จัดการข้อมูลผลงานตัวชี้วัด (`/kpi-results-manage`, super_admin เท่านั้น)
- หน้า View + Bulk Delete ข้อมูล `kpi_results` ที่บันทึกแล้ว — คนละหน้ากับ Dashboard's Delete Mode (ซึ่งเปิดให้
  `isAdmin` และลบทั้งปีของ indicator+hospcode เดียว) — หน้านี้ลบละเอียดระดับ**รายระเบียนจริง** (`kpi_results.id`
  ตรงๆ, 1 แถว = 1 ตัวชี้วัด×1 หน่วยบริการ×1 เดือน)
- Filter 2 กลุ่มอิสระต่อกัน (เลือกอย่างน้อย 1 กลุ่มเสมอ — **บังคับ ไม่งั้น backend ปฏิเสธด้วย 400** กัน query
  ทั้งตาราง): `date_from`/`date_to` (กรอง `created_at`) และ `year_bh`+`month_from`/`month_to` (ช่วงเดือนตามปีงบ
  ต.ค.-ก.ย. — แปลงเป็นลำดับปีงบผ่าน `fiscalMonthOrdinal()` ก่อนสร้าง `month_bh IN (...)` list เพื่อรองรับช่วงที่
  ข้ามปีปฏิทิน เช่น พ.ย.-ก.พ.)
- **⚠️ ห้าม JOIN `chospital` ตรงๆ ในคิวรีนี้** — พบบั๊ก schema เดิม (มีมาก่อนงานนี้ ไม่เกี่ยวกับโค้ดใหม่):
  `kpi_results.hospcode` เป็น `varchar(5) utf8mb4_unicode_ci` แต่ `chospital.hoscode` เป็น `char(5)
  utf8mb3_general_ci` — ชนิด/charset/collation ไม่ตรงกันทั้ง 3 อย่าง ทำให้ MySQL ใช้ index ของ chospital ไม่ได้เลย
  (แม้ hoscode เป็น PRIMARY KEY) กลายเป็น full scan บนตาราง `kpi_results` ที่มีจริง ~5 แสนแถว (วัดจริงช้ากว่า
  30 วินาที) — แก้โดย query ชื่อหน่วยบริการแยกต่างหาก เฉพาะ hoscode ที่อยู่ในหน้านั้นๆ (≤ limit ต่อหน้า) แล้ว
  merge ใน JS แทน
- Index ที่ต้องมี (auto-migration): `idx_kpi_results_created_at (created_at)`,
  `idx_kpi_results_year_created (year_bh, created_at)` — จำเป็นมาก ไม่งั้น `ORDER BY created_at` filesort ทั้งตาราง
- `POST /kpi-results/manage/bulk-delete` (body `{ ids: number[] }`, **hardcode `isSuperAdmin` เสมอ ไม่เข้า
  `PAGE_ACCESS_RULES` เด็ดขาด** ตามกฎ DELETE ทั้งระบบ) — ลบ `kpi_results` ตาม id, ลบ `kpi_sub_results` ที่ตรง
  `(indicator_id, year_bh, hospcode, month_bh)` เป๊ะของแต่ละแถว แล้วเรียก `refreshKpiSummaryForIndicatorYears()`
  (DELETE + INSERT ใหม่จาก `kpi_results` ที่เหลือจริง + finalize last_actual ซ้ำ ใช้ SQL เดียวกับ
  `/refresh-summary/batch`+`/finalize` แต่ scope เฉพาะ indicator_id+year_bh ที่กระทบ) — **ไม่ลบ dynamic `form_*`
  tables ตามไปด้วย** (known gap เดิมของระบบ ไม่ใช่ regression ใหม่)
- **เลือกทั้งหมดที่ค้นหาได้ทุกหน้า (12 พ.ย. 2569):** `GET /kpi-results/manage/ids` (isSuperAdmin, อ่านอย่างเดียว) คืนรหัสทุกแถวที่ตรงเงื่อนไข ≤ `MANAGE_SELECT_ALL_MAX` 20,000 (`truncated`)
  — เงื่อนไขค้นหาร่วม `manageWhere()` กับ GET /kpi-results/manage (ต้องได้ชุดเดียวกัน) | bulk-delete รับครั้งละ ≤ `MANAGE_DELETE_BATCH_MAX` 2,000 (เกิน = 400) หน้าจอส่งชุดละ 1,000 (`deleteInBatches()`)
  | หน้าจอคงรายการที่เลือกเมื่อเปลี่ยนหน้า ล้างเมื่อค้นหาใหม่/ลบเสร็จ — Test: `api/tests/kpi-results-manage-select-all.test.js`, `kpi-results-manage.spec.ts`
- Log: `BULK_DELETE_KPI_MANAGE` ใน system_logs

### กู้คืนจากไฟล์บน Google Drive (16 พ.ย. 2569 — ผู้ใช้สั่ง)
- `services/backup.js` `listDriveBackupFiles()` (เฉพาะ .sql/.sql.gz ในโฟลเดอร์ gdrive_folder_id ≤ 1000) / `downloadDriveBackupFile(fileId)` (รหัส `[A-Za-z0-9_-]{10,200}`, **ตรวจ parents มีโฟลเดอร์ที่ตั้งไว้ + ชื่อไฟล์ backup ก่อนดาวน์โหลด** — นอกโฟลเดอร์ 404 / ไม่ใช่ไฟล์ backup 400,
  เขียน `.part` แล้วเปลี่ยนชื่อ, ชื่อซ้ำต่อท้าย `_drive<เวลา>`) / `guessConnectionId()` (ชื่อไฟล์ `<db_name>_<ชื่อการเชื่อมต่อ>_` ตรงเพียงรายการเดียว)
- `GET /backup/cloud/files` + `POST /backup/cloud/files/:fileId/fetch { connection_id }` (isSuperAdmin) — มีแถว backup_files ที่ cloud_file_id ตรง + ไฟล์อยู่ในเครื่อง = ใช้ไฟล์เดิม,
  ไฟล์หาย = ดาวน์โหลดใหม่ลงแถวเดิม, ไม่มีแถว = ต้องมีการเชื่อมต่อ (ไม่ส่ง = 400 `CONNECTION_REQUIRED`) แล้ว INSERT `trigger_type = 'cloud_download'` (ENUM เพิ่มใน migration ของ services/backup.js + ci schema.sql) — **ไม่กู้คืนเอง**: หน้าจอเปิดแท็บ Restore ด้วยไฟล์นั้นแล้วใช้ POST /backup/restore เดิม
  | log `BACKUP_CLOUD_DOWNLOAD` | `backupTablesReady` (export) = promise ของ migration ตาราง backup | UI: `#drive-restore-modal` ใน backup-manager — Test: `api/tests/backup-cloud-restore.test.js` (jest.mock googleapis + BACKUP_DIR ชั่วคราว), `backup-manager.spec.ts`
- **ล้างไฟล์ backup เก่า (16 พ.ย. 2569 — ผู้ใช้สั่ง):** `backup_schedules.keep_last` (เก็บ N ไฟล์ล่าสุด 0–1000, 0 = ไม่จำกัด) + `cleanup_cloud` (ลบสำเนาบน Drive ด้วย, ค่าตั้งต้นไม่ลบ) คู่กับ `retention_days` (0 = ไม่ลบตามอายุ — เดิม 0/ว่างกลายเป็น 30; ไม่ส่ง = 30)
  → `cleanupOldBackups(connId, days, { keepLast, deleteCloud, preview })` ลบเมื่อตรงข้อใดข้อหนึ่ง **เฉพาะ trigger_type scheduled ของการเชื่อมต่อนั้น** (manual/auto_before_restore/cloud_download ไม่ลบ) | `POST /backup/schedules/:id/cleanup { preview }` (isSuperAdmin) log `BACKUP_CLEANUP`
  | UI: ช่อง `#schedule-keep-last` / `#schedule-cleanup-cloud`, ปุ่มไม้กวาด `cleanupScheduleNow()` แสดงรายการก่อนลบ — Test: `api/tests/backup-keep-last.test.js`, `backup-manager.spec.ts`
- ⚠️ การกด Backup เอง (POST /backup/run) **ไม่ส่งขึ้น Drive** — ส่งได้ทางปุ่มอัพโหลดรายไฟล์ หรือตารางเวลาที่ติ๊ก auto_upload_cloud | Connect ต้องใช้บัญชีเจ้าของโฟลเดอร์ (scope drive.file)

### Sync to KHD
- Core function: `performSyncToKhd(tables, userId)` (`services/khd.js`) — ใช้ร่วม: `/sync-to-khd/execute`, ตารางเวลา auto_sync_khd, `/db-compare/sync-to-khd`
- HTTP: `POST /sync-to-khd/preview` (แนบ `plan` รายตาราง / สถานะ `blocked` + `reason`) + `/sync-to-khd/execute`
- **กติกากันเขียนทับ (6 พ.ย. 2569 — ผู้ใช้เลือก; เดิม UPSERT ทุกคอลัมน์โดยอาศัยคีย์ใดก็ได้ของ KHD จึงล้างผลงานใน KHD เป็นค่าว่างได้ — ตรวจพบจริง 99 แถว):**
  `planKhdTableSync()` (อ่านอย่างเดียว ใช้ทั้ง preview และตอนส่ง) → `applyKhdTableSync()`
  - ตาราง KHD ต้องมีคีย์ unique ชุดเดียว = PRIMARY (hospcode, byear) (`hasHospYearKeyOnly()` จาก SHOW KEYS) ไม่งั้นข้ามทั้งตาราง — พบจริง: `i_kpi_30`/`i_kpi_301` คีย์ province_id
  - แถวใหม่ = INSERT (`ON DUPLICATE KEY UPDATE hospcode = hospcode` กันชนระหว่างทาง) | แถวที่มีแล้ว = เทียบ local `update_date` กับเวลาฝั่ง KHD
    (`update_date` / `update_datetime` / `updated_at` — KHD ใช้ชื่อต่างกัน 41+4 / 32 / 123 ตาราง) ใหม่กว่าชนะ, เท่ากัน = คงค่า KHD,
    ฝั่งใดไม่มีคอลัมน์เวลาหรือแถว local ไม่มีเวลา = ไม่ทับ (`no_time`)
  - local ใหม่กว่า: UPDATE เฉพาะช่องที่ local มีค่าและต่างกัน (**ค่าว่างไม่ทับ** — `kept_blank`) + ตั้งเวลา KHD = เวลา local, WHERE ตรวจเวลาซ้ำ
  - ส่งได้เฉพาะตารางของตัวชี้วัดที่ `upload_excel = 0` อย่างน้อย 1 ตัว (`khdExportableTables()`) — preview ก็กรองแล้ว
  - `sync_columns` จากผู้เรียก: ตัดชื่อที่ไม่ใช่ identifier/ไม่มีทั้ง 2 ฝั่ง และเติม hospcode/byear เสมอ — คอลัมน์เวลาไม่อยู่ในชุดข้อมูล (ส่งเป็นเวลาของ KHD)
  - ผลรายตาราง: inserted, updated, unchanged, khd_newer, kept_blank, no_time, bad_key — Test: `api/tests/khd-sync-guard.test.js` (KHD จำลอง = ตาราง `<ชื่อ>__khd`), `export-kpi.spec.ts`
- Log: `SYNC_TO_KHD` ใน system_logs
- **ด่าน super_admin แบบเข้ม (22 พ.ย. 2569):** `requireSuperAdminStrict` (core/auth.js — role === 'super_admin' เท่านั้น **ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า**) ใช้กับทุกเส้นทางที่เขียน KHD/สร้างตารางใน KHD/ทับข้อมูลระบบด้วย KHD:
  `/sync-to-khd/execute`, `/db-compare/sync-data|create-remote|sync-to-khd`, `/users/sync-to-khd`, POST/PUT `/export-schedules` + `run-now` — เดิม `isSuperAdmin` ปล่อย role ที่เปิดหน้า kpi-manager ผ่าน → ส่งข้อมูลเข้า KHD ได้
  — **เส้นทางใหม่ที่เขียนข้อมูลลง KHD ต้องใช้ด่านนี้เสมอ** | Test: `api/tests/safety-fixes.test.js`
- `khdExportableTables()` กรอง `is_active = 1` ด้วย (เดิมหน้าตัวอย่างกรองแต่ตอนส่งจริงไม่กรอง)
- **กติกาการส่ง (22 พ.ย. 2569 — ผู้ใช้เลือก: ตั้งค่าได้; ค่าตั้งต้นเปลี่ยนเป็น `all` 27 พ.ย. 2569 — ทั้งระบบยังไม่มีผลงานที่อนุมัติ ตารางส่งออกจึงว่างทั้งหมด):** `services/khd-policy.js` `system_settings.khd_send_policy` = `all` (ไม่มีค่า = ค่านี้) | `approved_only`
  + `khd_sync_batch_size/pause_ms/max_rows/max_seconds`, `khd_query_timeout_ms`, `khd_sync_audit_keep_days` (แคช 60 วินาที, `GET|PUT /khd-sync/settings` requireSuperAdminStrict)
  — approved_only: `checkKpiChanges` + `performKpiExport` (ตรงกัน) เก็บเฉพาะเดือน `is_locked = 1` เดือนอื่น null, หน่วยบริการที่ไม่มีเดือนอนุมัติ = ล้างเป้าหมาย/ฟอร์ม/ผลงานกรอกเอง → ค่าว่างไม่ทับ KHD
  — **ชุดทดสอบที่ตรวจการคำนวณส่งออกด้วยข้อมูลที่ยังไม่อนุมัติต้องครอบ `withKhdPolicy(db, 'all', fn)`** (tests/helpers.js)
- **ส่งปลอดภัย + ประวัติ/ย้อนกลับ (`services/khd-sync.js` — `performSyncToKhd(tables, userId, { trigger, yearBh })` เรียก `runKhdSync()`):**
  `withKhdSyncLock()` ครั้งละงานเดียว (ตัวแปรใน process + `GET_LOCK('khupskpi_khd_sync')`) ชน = `code: 'KHD_SYNC_BUSY'` (route = 409) | เขียนเป็นชุด + พัก + เพดานแถว/เวลาต่อรอบ (เกิน = `partial`, ตารางที่เหลือ `deferred`)
  + timeout ต่อคำสั่ง (`timedRemote` — Promise.race, mock KHD ในชุดทดสอบรองรับแค่ `query(string, params)`) | ตาราง `khd_sync_runs` / `khd_sync_audit` (ค่าก่อน-หลังรายช่อง **บันทึกก่อนเขียนจริง**, แถวที่เพิ่ม = op insert JSON) / `khd_table_sync_status` (watermark = update_date สูงสุดต่อปีงบที่ส่งครบ)
  — `planKhdTableSync(remote, tp, cols, { byear })` คืน `before` (แถว KHD) + `watermark` | ย้อนกลับ `POST /khd-sync/runs/:id/rollback { confirm: '<เลขรอบ>' }`: เฉพาะรอบล่าสุดของทุกตารางที่แตะ (409 `NOT_LATEST`),
  คืนเฉพาะแถวที่ค่า**และ**เวลาใน KHD ยังเป็นของเรา (`WHERE ts = ค่าที่อ่าน`) ไม่งั้น `skipped_changed`, **แถวที่เพิ่มไม่ลบ** (`kept_insert`) | `GET /khd-sync/runs|runs/:id|tables`
  — ส่งขั้นเดียว `POST /khd-sync/quick { year_bh, dry_run, plan_token }` (requireSuperAdminStrict + `khdLimiter` 6/นาที): checkKpiChanges → performKpiExport เฉพาะ has_changes → `tablesNeedingSync()` → วางแผนปีงบนั้น → dry_run คืน `plan_token` (10 นาที, ผูกผู้ใช้+ปี)
  → ส่งจริงต้องแนบ token + ลายเซ็นแผนต้องตรง (ต่าง = 409 `PLAN_CHANGED` + preview ใหม่) — UI `shared/khd-quick-send.ts` ในหน้า export-kpi (super_admin) | Test: `api/tests/khd-sync-audit.test.js`, `khd-send-policy.test.js`, `shared/khd-quick-send.spec.ts`
  — **เส้นทาง/งานใหม่ที่เขียน KHD ต้องผ่าน `performSyncToKhd()`/`runKhdSync()` เสมอ** (ห้ามเขียน remote ตรง — จะไม่มีล็อค/บันทึก/ย้อนกลับ)
  — **รายงานค่าใน KHD ที่ยังไม่อนุมัติ** `POST /khd-sync/unapproved-report { year_bh, refresh }` (requireSuperAdminStrict + khdLimiter): `services/khd-unapproved.js` อ่าน KHD `SELECT * WHERE byear` ทีละตาราง (timedRemote + พัก + เพดานเวลา, แคช 10 นาที) เทียบ m10–m09 ที่ KHD มีค่ากับเดือนที่ยังไม่ล็อคใน kpi_results
    (`compareTable()` แยก pending/rejected/empty + same_as_local) — **อ่านอย่างเดียว ไม่ล้างค่าใน KHD** | ปุ่ม `#btn-khd-unapproved` ในกล่องส่งขั้นเดียว (`unapprovedReportHtml()`)
  — **DB Compare ปุ่มเสี่ยงต้องพิมพ์ยืนยัน:** `/db-compare/sync-data|create-remote|sync-to-khd` ต้องส่ง `confirm_text` = `typedConfirmText(tables)` (core/validate.js: 1 ตาราง = ชื่อตาราง, หลายตาราง = "N ตาราง") ไม่ตรง = 400 `CONFIRM_REQUIRED` — หน้าจอ `typedConfirmSwal()` (db-compare.ts)

### ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออก (13 ธ.ค. 2569 — ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: **เขียนลงตารางส่งออก `<table_process>` โดยตรง** (ไม่ผ่าน kpi_results — ไม่แสดงในหน้าบันทึกผลงาน/รายงาน), ตั้งค่าต่อตัวชี้วัด **super_admin เท่านั้น** (`requireSuperAdminStrict`), กดเอง + ตามเวลา (วันในสัปดาห์ + เวลา ต่อตัวชี้วัด), JSON 2 รูปแบบ, ยืนยันตัวตน none/bearer/header/query,
  **การส่งออกปกติข้ามตัวชี้วัดที่เปิดใช้**, **ค่าว่างไม่ทับ ไม่ลบแถว**, ปีงบตามที่ API ส่งมา (ไม่มีฟิลด์ = ปีที่สั่งดึง), ดึงตามเวลาไม่ส่ง KHD ต่อ, URL https ทุกที่ + http เฉพาะเครือข่ายภายใน
- `services/kpi-api-source.js`: ตาราง `kpi_api_sources` (indicator_id PK FK CASCADE, url, auth_type/auth_name/auth_secret_enc (bkEncrypt), json_format monthly|wide, data_path, field_map JSON, schedule_enabled/days_of_week/time_of_day, last_*) + `kpi_api_source_logs` (migrations — try แยก)
  — `parseApiRows()` (ฟังก์ชันล้วน: เดือน 1–12/mNN/oct/ต.ค., ปี พ.ศ. 2500–2699 เท่านั้น ไม่เดาแปลง ค.ศ., รหัสหน่วยบริการเติม 0 ครบ 5 หลัก + ต้องมีใน chospital, ค่า > 100 ตัวอักษร/ไม่ใช่ตัวเลข-ข้อความ = ข้ามพร้อมนับ) → `computeResult()` เมื่อไม่ได้จับคู่ฟิลด์ผลงาน (สูตรที่ไม่อ้างปีที่แล้ว/ค่าเพิ่มเติม → สะสม = รวม → ค่าเดือนล่าสุด)
  → `diffEntries()` อ่านแถวเดิมแล้ว INSERT แถวใหม่ / UPDATE เฉพาะช่องที่มีค่าและต่าง (ตัวเลขเทียบตามค่า) ในธุรกรรม — ตารางยังไม่มี = สร้างด้วยโครงเดียวกับ performKpiExport (DDL ก่อนธุรกรรม)
  — `fetchApiJson()` timeout 30 วินาที, `redirect: manual` (3xx = 502), ≤ 20 MB, ≤ 50,000 แถว, http ต้อง resolve ได้ IP ภายในทุกตัว (`assertHostAllowed`) | ข้อผิดพลาดปลายทาง = 502/422 **ห้าม 401** | ค่าลับไม่ส่งกลับ (`has_secret`) — ไม่ส่งค่าลับตอนบันทึก/ทดสอบ = ใช้ค่าเดิม**เฉพาะ origin เดียวกับ URL เดิม** | รันซ้อนตัวเดียวกัน = 409 `API_SOURCE_BUSY`
- `services/export.js` `apiSourcedIds()`: `checkKpiChanges` คืน status `api_source` (summary.api_source, ข้ามตาราง _items) และ `performKpiExport` ใส่ใน skipped (`api_source: true`) — **อย่าให้การส่งออกเขียนตารางของตัวชี้วัดนี้** | ส่ง KHD = เส้นทางเดิม (upload_excel ยังเป็น 0)
- เส้นทาง `routes/kpi-api-sources.js` (ไม่อยู่ใน PAGE_ACCESS_RULES): GET `/kpi-api-sources` (+ `/:id`), PUT `/:id`, DELETE `/:id`, POST `/:id/preview` { year, config } (ไม่เขียน), POST `/:id/run` { year } (ต้อง is_enabled), GET `/:id/logs` | log KPI_API_SOURCE_SAVE/RUN/DELETE
- `jobs/kpi-api-source.js` ทุก 30 วินาที ช่วง 2 นาที (`isDue()`), ล็อคด้วย `last_scheduled_at`, ปีงบ = `currentFiscalYear()`
- หน้าจอ: `shared/api-source-editor.ts` (`<app-api-source-editor>` ใน kpi-manage, ปุ่ม `data-act="api-source"` รูปเมฆ สีฟ้า = เปิดใช้) | export-kpi card `data-card="api_source"` + สถานะแถว "ดึงจาก API" (check-summary หมวด `api_source`)
  + ปุ่ม `data-act="api-pull"` "ดึงจาก API" ในคอลัมน์จัดการ (ตัวที่เปิดใช้, `loadApiSources()`/`pullFromApi()` → POST /run ปีงบที่เลือก)
  — ⚠️ ช่องจับคู่ฟิลด์ `slots` ต้องเป็น property ที่คำนวณตอนโหลด/เปลี่ยนรูปแบบ (+ trackBy) **ห้ามเป็น getter** — เดิม getter สร้าง object ใหม่ทุกรอบ → *ngFor สร้างช่องกรอกใหม่ + ngModel สั่งตรวจซ้ำไม่จบ หน้าค้างทั้งแท็บ (พบจริง 13 ธ.ค. 2569 — spec ไม่จับได้ ต้องทดสอบหน้าจอจริง `tools/video-guide/e2e-api-source.js`)
- Test: `api/tests/kpi-api-source.test.js` (stub global.fetch — **ห้ามเรียก API จริง**), `shared/api-source-editor.spec.ts`, `export-kpi/check-summary.spec.ts`
### Export Scheduler (ตารางเวลา Export อัตโนมัติ)
- ตาราง `export_schedules` — metadata schedule (name, days_of_week, time_of_day, indicator_scope, auto_sync_khd, notify_email/telegram)
- ตาราง `export_schedule_logs` — บันทึกการรันแต่ละครั้ง (status, inserted, updated_count, unchanged, duration_ms, error_msg)
- `startExportScheduler()` — ยิง `check()` immediate ตอน startup + `setInterval(30000)` ทุก 30 วินาที
  - **Match 2-minute window** — `time_of_day IN (hhmm_now, hhmm_prev_minute)` กัน drift จาก timing ของ setInterval
  - Dedup: `last_run_at + 120s` + UPDATE `last_run_at` ทันทีก่อน execute (atomic lock กัน overlapping ticks)
  - Log ชัด: `🚀 Running` / `Skip (day mismatch)` / `check() failed` + timezone offset ตอน start
- `indicator_scope` (3 โหมด):
  - `'changes_only'` (default/แนะนำ — ค่าตั้งต้นของ API + ตารางเวลาตั้งแต่ 22 พ.ย. 2569 เดิม API ตั้ง 'all') — เรียก `checkKpiChanges()` ก่อน → export เฉพาะ `status === 'has_changes'`
  - `'all'` — export ทุกตัวชี้วัด
  - `'selected'` — ใช้ `indicator_ids` ที่เก็บไว้ (JSON array)
- `auto_sync_khd` — ถ้า `=1` → หลัง export สำเร็จเรียก `performSyncToKhd(…, { trigger: 'schedule', yearBh })` ต่อทันที (เฉพาะปีงบที่ส่งออก) → รวมผลใน notification + `export_schedule_logs.sync_run_id`
- Notification recipients: ดึงจาก `system_settings` (keys: `admin_emails`, `telegram_chat_id`, `telegram_bot_token`) ผ่าน `getNotifSettings()` helper
- CRUD: `GET/POST/PUT/DELETE /export-schedules` + `/run-now` + `/logs` (super_admin — เขียน/รัน = `requireSuperAdminStrict`)
- ปีที่ไม่ระบุ = `currentFiscalYear()` (core/fiscal-year.js — เดิม "ปีปฏิทิน + 543" ผิดช่วง ต.ค.–ธ.ค.) | log การส่งออก = `system_logs.action_type = 'EXPORT_KPI_TABLES'` (เดิมเขียนคอลัมน์ที่ไม่มี — ไม่เคยบันทึก)
- UI: ปุ่ม gradient ม่วง-คราม "ตารางเวลา Export อัตโนมัติ" ใน export-kpi → modal รายการ + modal เพิ่ม/แก้

## 6. Role System (9 Roles)

| Role | ขอบเขต | เห็นปุ่มลบ | เมนูพิเศษ |
|------|--------|-----------|-----------|
| super_admin | ทั้งหมด | ✅ | ทุกเมนู |
| admin_ssj | dept ตัวเอง, ทุก hospcode (ล็อค dept dropdown) | ❌ | จัดการตัวชี้วัด (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_cup | อำเภอตัวเอง, ทุก dept | ❌ | - (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_hos | hospcode ตัวเอง, ทุก dept | ❌ | - |
| admin_sso | hospcode ตัวเอง, ทุก dept | ❌ | - |
| user_cup | อำเภอตัวเอง, dept ตัวเอง | ❌ | - |
| user_hos | hospcode + dept ตัวเอง | ❌ | - |
| user_sso | hospcode + dept ตัวเอง | ❌ | - |
| user_ssj | ทุก hospcode ทุกอำเภอ, dept ตัวเอง (บันทึกได้เฉพาะ hospcode ตัวเอง — 6 พ.ย. 2569) | ❌ | - |

### ขอบเขตเมื่อผู้ดูแลเพิ่ม/แก้ไขผู้ใช้ + อนุมัติผลงาน (backend เป็นด่านจริง — แก้ 25 ต.ค. 2569 จากการทดสอบทั้งระบบ)
- `services/users.js`: `ASSIGNABLE_ROLES` (8 role ในหน้าจอ ไม่มี super_admin) — ผู้ดูแลที่ไม่ใช่ super_admin กำหนด role นอกรายการ = 403
  (เดิม admin_ssj ตั้งผู้ใช้เป็น super_admin ผ่าน PUT /users/:id ได้ทันที), `hospcodeInAdminScope(user, hospcode)`: admin_hos/admin_sso = หน่วยบริการตัวเอง,
  admin_cup = อำเภอตัวเอง (เดิมตรวจเฉพาะ hospcode เดิมของผู้ใช้ → ย้ายผู้ใช้ไปหน่วยบริการอื่นได้) — admin_ssj: หน่วยงานของผู้ใช้ = หน่วยงานของ admin_ssj เสมอ
  — บัญชี super_admin แก้ไข/ลบ/รีเซ็ตรหัสผ่านได้เฉพาะ super_admin | ผู้ใช้ที่ไม่มีอยู่ → 404 | ข้อมูลไม่ครบ → 400 — Test: `api/tests/user-admin-scope.test.js`
- `core/access.js` `indicatorsOutsideOwnDept(user, ids)`: approve-kpi / reject-kpi / appeal-approve / appeal-reject ของ role ใน ROLE_SCOPE_OWN_DEPT (admin_ssj)
  ทำได้เฉพาะตัวชี้วัดของหน่วยงานตัวเอง (403) — Test: `api/tests/approval-scope.test.js`
- `core/validate.js` `parseActiveFlag()`: เส้นทาง toggle-active ทุกตัว + bulk-toggle-active + maintenance-mode **ต้องระบุค่าชัดเจน** (ไม่ส่ง = 400)
  — เดิม `is_active ? 1 : 0` ทำให้คำขอที่ข้อมูลว่างปิดใช้งาน (bulk-toggle-active ข้อมูลว่าง = ปิดผู้ใช้ทุกคนยกเว้น super_admin) — endpoint ใหม่ที่รับค่าเปิด/ปิดต้องใช้ helper นี้

### UI Rules ตาม Role
- **ปุ่มลบ**: `*ngIf="isSuperAdmin"` ทุก component
- **admin_ssj สร้าง user**: ต้องรอ super_admin อนุมัติ
- **super_admin**: ข้ามการตรวจสอบ lock ได้
- **admin_ssj / user_ssj**: ล็อค dropdown หน่วยงาน เห็นเฉพาะ dept ตัวเอง
- **admin_ssj / super_admin**: ไม่โหลดข้อมูล dashboard อัตโนมัติ ต้องกด "ค้นหา"
- **ช่องค้นหาหน้าบันทึกผลงาน (13 พ.ย. 2569):** คำค้น ≥ 2 ตัวอักษร + Enter = ค้นได้โดยไม่เลือกตัวกรอง (`hasSearchQuery` ใน `doSearch()`) → `GET /kpi-results?q=`
  กรองที่ server (ทุกคำต้องพบใน ชื่อตัวชี้วัด/หมวดหมู่หลัก/หน่วยงาน/หน่วยบริการ/อำเภอ หรือ = รหัสหน่วยบริการ, % _ escape) **ต่อท้ายขอบเขตสิทธิ์ของ role เสมอ ไม่ขยายสิทธิ์**
  — `applyFilters()` กรองซ้ำฝั่งหน้าจอด้วย `matchesSearchTerm()` กติกาเดียวกัน (ทุกคำ + รหัสหน่วยบริการ) ⚠️ เดิมเทียบทั้งวลี → ลิงก์จากศูนย์งานผู้ดูแล (`q=<รหัส> <ชื่อ>`) server พบแต่ตาราง 0 แถว (แก้ 24 พ.ย. 2569) — Test: `api/tests/kpi-results-search.test.js`, `dashboard.spec.ts`

### กลุ่มงานเพิ่มเติมของผู้ใช้ (22 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลกำหนด + ผู้ใช้ขอแล้วผู้ดูแลอนุมัติ, ผู้ใช้ทั่วไปทุกระดับ, มีผลทุกหน้า)
- ตาราง `user_departments` (user_id, dept_id UNIQUE, status approved|pending|rejected, FK users CASCADE) — users.dept_id = กลุ่มงานหลัก (ไม่อยู่ในตาราง), สูงสุด 10
- `ROLE_MULTI_DEPT` = **ทุกสิทธิ์ยกเว้น super_admin** (3 ธ.ค. 2569 ผู้ใช้สั่ง — เดิมผู้ใช้ทั่วไป 5 สิทธิ์ ไม่รวมผู้ดูแล; ผล: admin_ssj ได้ขอบเขตกลุ่มงานเพิ่มตามที่อนุมัติ, admin_cup/hos/sso เห็นทุกกลุ่มงานอยู่แล้ว กลุ่มงานเพิ่มเติมไม่เปลี่ยนสิ่งที่เห็น) | `authenticateToken` โหลดกลุ่มงานที่อนุมัติพร้อมแคช session → `req.user.deptIds`
  — **ทุกจุดที่กรองกลุ่มงานของผู้ใช้ต้องใช้ `dept_id IN (?)` + `deptIdsOf(user)` (core/access.js) ห้าม `= user.deptId`** (กลุ่มงานเพิ่มเติมจะหาย) รวมด่านบันทึก /update-kpi, /hierarchy-results/save, `indicatorsOutsideOwnDept`
  — เปลี่ยนกลุ่มงานเพิ่มเติมแล้วต้อง `_sessionCache.delete(uid)` (routes/user-departments.js ทำแล้ว)
- `services/user-departments.js`: `grantableDepts(actor)` super_admin = ทุกกลุ่มงาน (null), admin_ssj = [กลุ่มงานตัวเอง] | `setApprovedDepts` (admin_ssj แตะเฉพาะกลุ่มงานตัวเอง ที่เหลือคงเดิม → DEPT_OUT_OF_SCOPE), `requestDept`, `decideRequest` (ไม่อนุมัติต้องมีเหตุผล)
- เส้นทาง: `GET /my-departments` (+ available), `POST /my-departments/request|cancel`, `GET|PUT /users/:id/departments`, `GET /user-dept-requests` ({ requests, members }), `POST /user-dept-requests/:id/approve|reject` (isAdmin + ตรวจขอบเขตใน service)
  — admin_ssj ไม่เห็นผู้ใช้กลุ่มงานอื่นในรายชื่อผู้ใช้ (เดิม — แก้ไขผู้ใช้ของ admin_ssj บังคับย้ายกลุ่มงานหลัก) จึงจัดการผ่านคำขอ + แถบ "ได้รับกลุ่มงานแล้ว"
- หน้าจอ: `shared/my-departments.ts` (เมนูโปรไฟล์ `#btn-my-departments`), `shared/user-dept-admin.ts` (`#btn-dept-requests` + ปุ่มในแถว), GET /users คืน extra_dept_names/pending_dept_requests
- Test: `api/tests/user-departments.test.js`, `shared/user-dept-admin.spec.ts`

### ตัวเลขรอพิจารณาที่เมนูจัดการผู้ใช้งาน (18 ธ.ค. 2569 — ผู้ใช้เลือก: รวมเป็นตัวเลขเดียว + อัปเดตเองเป็นระยะ)
- `GET /users/pending-count` คืน `count` (ผู้ใช้ใหม่ — เดิม) + `requests { dept_add, role_change, dept_change }` + `total` — นับด้วย `pendingRequests()` / `pendingFor()` / `pendingList()` ตัวเดียวกับรายการในหน้าต่างคำขอ (ตัวเลขตรงกับปุ่มในหน้าจัดการผู้ใช้งานเสมอ)
- frontend `shared/pending-users.ts` + `AuthService.pendingUsersBreakdown# KHUPS KPI — Coding Guidelines for Claude

## 0. ⚠️ กฎการทำงานร่วมกับผู้ใช้: มีข้อสงสัย = ถามก่อนทุกครั้ง ห้ามตีความเอง (3 ธ.ค. 2569 — ผู้ใช้สั่ง)

- **ผู้ใช้เป็นผู้ตัดสินใจเสมอ** — เมื่อคำสั่งกำกวม ตีความได้มากกว่า 1 แบบ ไม่ตรงกับโค้ดที่มีอยู่ หรือกระทบสิ่งที่ผู้ใช้ไม่ได้พูดถึง (สิทธิ์ผู้ใช้ ขอบเขตข้อมูล กฎการตรวจสอบ ฟีเจอร์เดิม) **ต้องถามผู้ใช้ก่อนลงมือทุกครั้ง** (ใช้ AskUserQuestion พร้อมตัวเลือกที่ชัดเจน)
- ❌ ห้ามเลือกความหมายที่ "น่าจะใช่" แล้วทำไปเลย แม้โค้ดเดิมจะมีกลไกที่ดูเทียบเคียงได้ — เหตุการณ์จริง: 3 ธ.ค. 2569 ผู้ใช้สั่งลดเงื่อนไข "username" แต่ตีความเองไปลดเงื่อนไข "รหัสผ่าน" (ต้องย้อนกลับ); คำสั่ง "ขอเปลี่ยนกลุ่มงาน" ถูกตีความเองเป็นการเปลี่ยนกลุ่มงานหลักโดยไม่ได้ถามว่าหมายถึงเปลี่ยนหรือเพิ่ม
- ✅ ทำได้เลยเมื่อคำสั่งชัดเจนและเกี่ยวกับสิ่งที่สั่งโดยตรงเท่านั้น — ส่วนที่ผู้ใช้ไม่ได้สั่ง ห้ามเปลี่ยน (เช่น สั่งช่อง A ห้ามแตะช่อง B) ถ้าเห็นว่าควรเปลี่ยนด้วย ให้เสนอและรอผู้ใช้ยืนยัน
- รวมถึงรายละเอียดของฟีเจอร์ใหม่ที่ผู้ใช้ไม่ได้ระบุ (ใครขอได้/ใครอนุมัติ/ขอบเขต/ข้อความ) — ถามก่อน ไม่ตั้งค่าเริ่มต้นเอง

## 1. Project Overview

- **ชื่อ:** ระบบบันทึกผลงาน KPI ด้านสุขภาพ — สสจ.นครราชสีมา (Korat Health KPI)
- **Stack:** Angular 21 (Standalone) + Express.js 5 + MySQL/MariaDB
- **Backend:** `api/server.js` (จุดประกอบระบบ ~130 บรรทัด) + `api/core|migrations|services|routes|jobs/` (แยกโมดูล 25 ต.ค. 2569), Port 8830 (prod), 3700 (dev)
- **Frontend:** `frontend/src/app/`, Port 8881 (prod via nginx), 4500 (dev)
- **API Base Path:** `/khupskpi/api`
- **ปีงบประมาณ:** ต.ค. (เดือน 10) ถึง ก.ย. (เดือน 9) — นับชื่อปีงบตามปี พ.ศ. ที่ปีงบสิ้นสุด (ก.ย.) เช่น
  1 ต.ค. 2569 - 30 ก.ย. 2570 = ปีงบประมาณ 2570 — คำนวณ "ปีงบปัจจุบัน"/"ปีงบถัดไป" ฝั่ง frontend ต้องใช้
  `getCurrentFiscalYear()`/`getNextFiscalYear()` จาก `frontend/src/app/shared/fiscal-year.util.ts` เสมอ
  **ห้ามคำนวณเองแยกจุดหรือ hardcode ปีตรงๆ** — เคยเป็นบั๊กมาก่อนจริง (หลายหน้าคำนวณไม่ตรงกัน: บางหน้า hardcode
  `'2569'` ตรงๆ ทำให้ค้างปีเดิมตลอดไป, บางหน้าคำนวณแบบไม่คำนึงเดือนเลยผิดช่วง ต.ค.-ธ.ค. ของทุกปี, kpi-setup เดิม
  ใช้สูตร "ปีปัจจุบัน+1" ตรงๆ ไม่ผ่าน `getCurrentFiscalYear()` ก่อน ทำให้ช่วง ต.ค.-ธ.ค. ได้ปีงบปัจจุบันแทนที่จะเป็น
  ปีงบถัดไปที่ควรตั้งค่าใหม่) — **ฝั่ง backend ใช้ `currentFiscalYear()` จาก `api/core/fiscal-year.js` (เวลาไทย) เสมอ** (22 พ.ย. 2569: แก้ /dashboard-stats + ตารางเวลา Export ที่ใช้ "ปีปฏิทิน + 543")

## 2. Architecture

```
api/
  server.js          — จุดประกอบระบบ (~130 บรรทัด): app + middleware → require routes ตามลำดับ → mount → error handler → listen + jobs (ดู "การแยก server.js เป็นโมดูล")
  core/              — ส่วนแกนกลาง (แยกจาก server.js 25 ต.ค. 2569 ระยะ 1): env (ต้อง require แรก), notify, errors, security,
                       access (role constants + สิทธิ์หน้า/เพิ่ม-แก้ไข + แคช), sql (activeIndicatorSql/targetPassSql), auth (authenticateToken, isAdmin…, saveLog)
  migrations/index.js — migration ตอนเริ่มระบบ (ตารางหลัก + seed role_page_access/role_action_access + SSO audit) — export migrationsReady (ระยะ 2)
  services/          — ตรรกะที่ใช้ร่วมหลายเส้นทาง (ระยะ 3): formula-vars, hierarchy, summary, indicator-scope, export, khd, backup, kpi-audit,
                       indicator-fields, sso, users
  routes/            — เส้นทาง API 21 ไฟล์ แบ่งตามช่วงต่อเนื่องของไฟล์เดิม (ระยะ 4) — ลงทะเบียนกับ apiRouter (core/router.js) ตอนถูก require
  jobs/              — งานเบื้องหลังตามเวลา (ระยะ 5): export-scheduler, kpi-audit, session-cleanup (ตารางสำรองข้อมูลอยู่ใน services/backup) — process เดียวกัน
  scripts/build.js   — build backend → dist/ (ไฟล์ราก ROOT_FILES + โฟลเดอร์โมดูลทั้งโฟลเดอร์ DIRS)
  eslint.config.js   — ตรวจชื่อที่ไม่ได้ประกาศ (no-undef ฯลฯ) — `npm run lint`
  db.js              — MySQL pool (promise-based)
  db-remote.js       — Remote KHD DB pool
  .env.dev           — Dev config (gitignored)

frontend/src/app/
  services/auth.ts   — AuthService (API calls, JWT, shared state)
  guards/            — Route guards (auth, admin, superAdmin, anyAdmin)
  layout/            — Main layout (sidebar, header, notification dropdown)
  dashboard/         — หน้าบันทึกผลงานตัวชี้วัด
  chart/             — กราฟและสถิติ
  report/            — รายงานสรุปผล
  kpi-manage/        — จัดการตัวชี้วัด
  kpi-setup/         — สร้าง KPI ปีงบใหม่
  kpi-manager/       — จัดการข้อมูล KPI (DB Compare, Form Builder, Export, Report Compare)
  user-management/   — จัดการผู้ใช้งาน
  settings/          — ตั้งค่าระบบ
  feedback/          — กระดานข้อเสนอแนะ
  changelog/         — ประวัติการอัปเดต
  help/              — คู่มือการใช้งาน
  
  NOTE: chart + report รวมเป็นหน้าเดียว (2 tabs ใน chart component)
  NOTE: feedback, help, changelog เข้าถึงผ่าน Profile Dropdown (ไม่อยู่ใน sidebar)
```

## 3. Backend Rules

### การแยก server.js เป็นโมดูล (เริ่ม 25 ต.ค. 2569 — ผู้ใช้เลือก: แยกโมดูล แต่รัน process เดิม)
- เป้าหมาย: `core/` (ระยะ 1 ✅) → `migrations/` (ระยะ 2 ✅ — ไฟล์คำนวณ kpi-formula/kpi-rollup/kpi-target/khd-mapping คงไว้ที่ราก `api/`:
  เป็นโมดูลแยกอยู่แล้ว และมีสำเนาคู่ฝั่ง frontend + test อ้างอิงตำแหน่งเดิมหลายจุด) → `services/` (ระยะ 3 ✅ — formula-vars, hierarchy, summary, indicator-scope, export, khd, backup) → `routes/` (ระยะ 4 ✅ — 21 ไฟล์) → `jobs/` (ระยะ 5 ✅ — scheduler ทั้ง 4 ยังรัน process เดียวกัน: คิว summary/แคชในหน่วยความจำต้องอยู่ process เดียว)
  — ทางเลือกภายหลัง (ยังไม่ทำ): แยก worker process สำหรับงานหนัก ต้องเปลี่ยน `withSummaryLock()`/แคชเป็นกลไกของฐานข้อมูล (GET_LOCK) ก่อน
- **ตำแหน่งฟังก์ชันหลังแยก (หัวข้ออื่นใน CLAUDE.md ที่เขียนว่า "(server.js)" ให้ดูที่นี่):**
  | โมดูล | ฟังก์ชันหลัก |
  |---|---|
  | `core/access.js` | ROLE_* constants, PAGE_ACCESS_RULES/resolvePageKeyFromPath, hasPageAccess, requireAction, getPermsForUser, getDistrictId |
  | `core/auth.js` | authenticateToken (+ `_sessionCache`), isAdmin/isAnyAdmin/isSuperAdmin, saveLog |
  | `core/sql.js` | activeIndicatorSql, targetHasSql/targetPassSql/targetCondOf, isValidIdentifier |
  | `core/notify.js` / `core/errors.js` / `core/security.js` | sendMail/LINE/Telegram/notifyAdmins/getNotifSettings / captureError / SECRET_KEY + ตัวจำกัด + updateSystemSettings |
  | `services/formula-vars.js` | parseFormulaInput, normalizeCustomVars/customVarsOf/varKeysOf, formulaOk, needsCustomValues |
  | `services/hierarchy.js` | getHierarchyMaxLevels, activeSubTree, rolledSubIds, loadEffectiveSubMonthly, loadSubAggregates, loadSubExportMonthMap |
  | `services/summary.js` | scheduleSummaryRefresh/refreshSummaryAfterSubSave, summaryRefreshIdle, withSummaryLock, refreshKpiSummaryForIndicatorYears, mergeSubIntoSummary, applyFormulaToSummary, loadPrevYearData, loadBaseValues/baseKey |
  | `services/indicator-scope.js` | indicatorTypeSetting, indicatorAllowsHostype, resolveIndicatorHostypes, ALL_BULK_HOSTYPES (คู่กับ frontend `shared/indicator-scope.ts`) |
  | `services/export.js` | performKpiExport, checkKpiChanges, buildItemExportRows/ensureItemsTable/writeItemsTable (`_items`) |
  | `services/khd.js` | performSyncToKhd, getKhdEffectiveCriteriaFor, loadKhdResolver, insertIndicatorFromKhd, diffTableColumns, listKhdMappings (รายการของ GET /khd-mappings) |
  | `services/backup.js` | runBackupJob/runRestoreJob, startBackupScheduler, การเชื่อมต่อ (bkEncrypt/bkDecrypt), Google Drive (resetDriveClientCache), migration ตารางสำรองข้อมูล |
  | `services/report-scope.js` / `services/work-center.js` | chartScopeClauses, resultScopeFor / findMissingPairs, missingReport, reviewQueue, isReminderDue, getReminderSettings |
  | `services/khd-policy.js` / `services/khd-sync.js` | getKhdSyncSettings/getKhdSendPolicy (กติกาการส่ง KHD) / runKhdSync, withKhdSyncLock, rollbackRun, quickSend, listRuns/getRun |
  | `services/kpi-audit.js` | logKpiSaveAudit, getUserAuditInfo, getAuditSettings/invalidateAuditSettingsCache |
  | `services/indicator-fields.js` | normTargetCondition, normalizeOffTypes, normalizeEvalMode, _actorLabel |
  | `services/manual-result.js` | ผลงานล่าสุด/ร้อยละ กรอกเอง: loadManualValues, applyManualToSummary, normalizeManualPct |
  | `services/monthly-target.js` | เป้าหมายรายเดือน: applyMonthlyTargetToSummary (กฎ aggregateMonthlyTarget อยู่ใน kpi-target.js) |
  | `services/sso.js` / `services/users.js` | getThaidSettings/getProviderIdSettings + THAID_* / countUserKpiResults, userHasResultsMessage |
  | `core/router.js` / `core/env.js` | apiRouter (ตัวเดียวทั้งระบบ) / port |
  | `services/user-approval.js` / `services/users-khd-sync.js` | approveUser (ย้ายจาก PUT /users/:id/approve), recordRegistration, runAutoApprove, runScheduledKhdSync, syncAfterApprove / syncUsersToKhd + getUsersSyncConfig (ย้ายจาก POST /users/sync-to-khd) |
  | `jobs/*.js` | startExportScheduler + runScheduledExport, startKpiAuditScheduler + runKpiAuditDigest, startSessionCleanupJob, startUserApprovalScheduler |
- **เส้นทาง (routes/) — ลำดับ require ใน server.js = ลำดับเส้นทางเดิม:** auth (ก่อน `apiRouter.use(apiLimiter)` — login/SSO/ลงทะเบียน/public มีตัวจำกัดของตัวเอง;
  `app.get('/authen/*/callback')` อยู่ใน server.js) → kpi-results (update-kpi) → forms → dashboard → monitoring → lookups → users → settings-access → indicators
  → approval → announcements → export → reports → (migrations) → review → khd → feedback → db-sync → integrations → backup → kpi-audit
  — บางไฟล์มีเส้นทางของโดเมนอื่นปนเพราะไฟล์เดิมเรียงไม่ต่อเนื่อง (เช่น POST/DELETE `/departments` อยู่ใน approval/announcements, `/sso` + `/system` อยู่ใน users)
  ย้ายข้ามไฟล์ได้เฉพาะเมื่อ path ไม่ชนกับเส้นทางอื่น และต้อง `--write` route inventory พร้อมตรวจ diff ว่าเปลี่ยนแค่ลำดับที่ตั้งใจ
- **เพิ่มเส้นทางใหม่:** เพิ่มในไฟล์ routes/ ของโดเมนนั้น (ใช้ `apiRouter` จาก `../core/router`, middleware จาก `../core/auth`/`../core/access`)
  — ไฟล์ routes ห้าม require ไฟล์ routes อื่น (จะลงทะเบียนเส้นทางของไฟล์นั้นก่อนตำแหน่งเดิม — เกิดจริงตอนแยก: route inventory จับได้) helper ที่ใช้ร่วมให้อยู่ใน services/
  — path ที่เจาะจงต้องอยู่ก่อน path ที่มี `:param` ในไฟล์เดียวกัน (เช่น `/users/sync-mapping` ก่อน `/users/:id`) — แล้ว `node tests/lib/route-inventory.js --write`
- ทิศทาง require: server.js → routes → services → core → db/lib (core/services/jobs/migrations ห้าม require routes หรือ server.js) — ย้ายเพิ่มด้วยสคริปต์ที่ใช้
  ตัวแยกวิเคราะห์ (espree): ชื่อที่โค้ดอ้างแต่ยังเป็น declaration ในไฟล์ต้นทาง = ต้องย้ายตาม/ย้ายก่อน (ไม่ใช่ส่งผ่านพารามิเตอร์)
- **ย้ายโค้ดแบบคำต่อคำเท่านั้น** (ไม่แก้ตรรกะในการย้าย) — server.js destructure ชื่อเดิมจากโมดูล โค้ดที่เหลือไม่ต้องแก้; ตัวแปร `let` ที่ถูกกำหนดค่าใหม่
  ห้าม export ตรงๆ (ค่าจะค้าง) — เก็บไว้ในโมดูลเดียวกับผู้ใช้ หรือเปลี่ยนเป็น object; Map/Set แชร์ได้ (object เดียวกัน)
- `core/env.js` ต้องเป็น require แรกของ server.js
  (ตัวดัก unhandledRejection/uncaughtException เรียก `captureError` แบบ lazy จาก core/errors)
- **ตาข่ายกันพัง (ต้องผ่านทุกครั้ง):** `tests/route-inventory.test.js` (348 เส้นทาง — app 9 + api 339: method + path + ชื่อ middleware + ลำดับ เทียบ fixture —
  ตั้งใจเพิ่ม/แก้ route → `node tests/lib/route-inventory.js --write` แล้วตรวจ diff), `tests/lint.test.js` (ESLint no-undef ฯลฯ — จับชื่อที่ลืม require),
  `tests/build.test.js` (ไล่ require ทุกชั้นต้องอยู่ในชุดที่ build คัดลอก + build ลงโฟลเดอร์ชั่วคราว), `tests/startup.test.js` (เริ่มระบบ + โหลดผลลัพธ์ build ใน process แยก)
  — middleware ที่สร้างจาก factory/ไลบรารีต้องมีชื่อ (`requireAction(page,action)`, loginIpLimiter/loginLimiter/apiLimiter) ให้ snapshot แยกได้
- ⚠️ ชุดทดสอบที่เลือกข้อมูลอ้างอิงด้วย `ORDER BY COUNT(*)` ต้องมีตัวเรียงลำดับรอง (เช่น `, hostype, distid`) และเลือกเฉพาะข้อมูลที่เงื่อนไขถัดไปหาเจอแน่
  — `add-kpi-auto-target.test.js` เคยเลือกประเภทหน่วยบริการแบบสุ่มเมื่อจำนวนเท่ากัน บนฐาน CI (116 แห่ง) บางครั้งได้ประเภทที่มีอำเภอเดียว → CI ล้มเป็นระยะ (แก้ 25 ต.ค. 2569)
  — ตรวจบนฐานว่างแบบ CI ได้ด้วย container ชั่วคราว (หัวข้อ 9.5) ก่อน push ทุกครั้งที่แก้ migration
- ESLint baseline พบบั๊กจริง: `POST /login` สาขา `thaid_otp` อ้าง `_thaidOtpMap` ที่ไม่เคยประกาศ (ส่งมา = 500) — แก้แล้ว (ว่างเสมอ = 401)

### Express Router Pattern
```javascript
// routes/<โดเมน>.js — apiRouter ตัวเดียวทั้งระบบ (core/router.js), server.js mount ที่ /khupskpi/api
const db = require('../db');
const { apiRouter } = require('../core/router');
const { authenticateToken } = require('../core/auth');

// ทุก endpoint ใช้ apiRouter ไม่ใช่ app
apiRouter.get('/endpoint', authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT ...', [params]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});
```

### Middleware ที่ต้องใช้
- `authenticateToken` — ทุก endpoint (ยกเว้น public)
- `isAdmin` — admin_ssj + super_admin
- `isAnyAdmin` — admin ทุกระดับ
- `isSuperAdmin` — super_admin เท่านั้น

### Role Constants (ห้ามสร้างใหม่)
```javascript
const ROLE_ADMIN_ALL = ['admin_hos','admin_sso','admin_cup','admin_ssj','super_admin'];
const ROLE_ADMIN_CENTRAL = ['admin_ssj','super_admin'];
const ROLE_ADMIN_LOCAL = ['admin_hos','admin_sso','admin_cup'];
const ROLE_SCOPE_DISTRICT = ['user_cup','admin_cup'];
```

### API Response Format
```javascript
// สำเร็จ
res.json({ success: true, data: rows });
res.json({ success: true, message: 'สำเร็จ', inserted: 5 });

// ผิดพลาด
res.status(400).json({ success: false, message: 'ข้อมูลไม่ครบ' });
res.status(500).json({ success: false, message: e.message });
```

### Dept Filtering (สำคัญมาก)
ทุก endpoint ที่ดึงข้อมูลตัวชี้วัดต้องกรอง dept_id ตาม role — **เช็ค role ผ่าน `ROLE_SCOPE_OWN_DEPT` ก่อนเสมอ**
(admin_cup/admin_hos/admin_sso เห็นทุก dept แม้บัญชีมี dept_id ติดอยู่ — ดู "Role-based Scoping" ในหัวข้อ 6):
```javascript
if (ROLE_SCOPE_OWN_DEPT.includes(user.role) && user.deptId != null) {
    whereClause = 'WHERE i.dept_id IN (?)';
    params.push(deptIdsOf(user)); // กลุ่มงานหลัก + กลุ่มงานเพิ่มเติม (22 พ.ย. 2569) — ห้าม push(user.deptId)
}
```
❌ ห้ามใช้ `if (user.role !== 'super_admin' && user.deptId != null)` — ตัวอย่างนี้เคยอยู่ในไฟล์นี้และเป็นต้นเหตุบั๊กสิทธิ์จริง
(`/indicators`, `/kpi-template` จำกัด admin ระดับพื้นที่ผิดๆ — แก้แล้ว 6 ต.ค. 2569)

### แสดงเฉพาะตัวชี้วัดที่เปิดใช้งาน (is_active = 1) — สำคัญ
ทุก endpoint ที่แสดงตัวชี้วัด/ผลงานให้ผู้ใช้ (dashboard, dropdown, กราฟ, รายงาน 4 แถบ + สถานะการบันทึก, dashboard-stats,
notifications/pending-kpi, kpi-setup-check, exportable-indicators/checkKpiChanges/performKpiExport) **ต้องกรองเฉพาะตัวชี้วัด
ที่เปิดใช้งาน** — ใช้ `i.is_active = 1` เมื่อ JOIN `kpi_indicators i` อยู่แล้ว หรือ helper `activeIndicatorSql('s.indicator_id')`
(subquery) กับ `kpi_summary`/`kpi_results` ที่ไม่ได้ JOIN — **กรองตอนอ่าน ห้ามลบ/ไม่สร้างแถวใน kpi_summary** (เปิดกลับต้อง
เห็นข้อมูลเดิมทันทีโดยไม่ต้อง refresh)
- `GET /indicators` ค่าเริ่มต้น active เท่านั้น — `?include_inactive=1` คืนทุกตัว (เฉพาะ role ที่มีสิทธิ์หน้า `kpi-manage`)
  ใช้ใน `kpi-manage` ผ่าน `authService.getIndicators(true)` เท่านั้น
- ข้อยกเว้น (แสดงทุกตัวโดยตั้งใจ — ผู้ใช้ยืนยันแล้ว): หน้าจัดการตัวชี้วัด, `/kpi-results/manage`, `/db-compare`,
  `/report-compare*`, `/admin/export-debug`, และประวัติ (`/kpi-replies`, notifications, audit logs, kpi-audit digest)
- Test: `api/tests/active-indicators.test.js`

### Auto-Migration Pattern
เพิ่ม migration ในบล็อกหลักของ `api/migrations/index.js` (ย้ายจาก section `✅ Auto-create tables` ของ server.js เมื่อ 25 ต.ค. 2569 — ระยะ 2;
migration ของตารางสำรองข้อมูลยังอยู่ใน server.js ใกล้ส่วนสำรองข้อมูล) — `require('./migrations')` เริ่มทำงานทันที, `migrationsReady` = promise ของบล็อกหลัก:
```javascript
try { await db.query('ALTER TABLE x ADD COLUMN y ...'); } catch (e) {}
```

## 4. Frontend Rules

### Component Pattern (Standalone)
```typescript
import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-example',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './example.html'
})
export class ExampleComponent implements OnInit {
  private authService = inject(AuthService);  // ใช้ inject() ไม่ใช่ constructor
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.loadData();
  }
}
```

### Template Directives
- ใช้ `*ngIf` / `*ngFor` (ยังไม่เปลี่ยนเป็น @if/@for)
- ใช้ `[(ngModel)]` สำหรับ two-way binding
- ใช้ `[ngClass]` สำหรับ conditional classes

### API Call Pattern
```typescript
this.authService.getKpiResults(filters).subscribe({
  next: (res) => {
    if (res.success) { /* ... */ }
    this.cdr.detectChanges();
  },
  error: (err) => {
    Swal.fire('ผิดพลาด', err.error?.message || 'เกิดข้อผิดพลาด', 'error');
  }
});
```

### SweetAlert2 Patterns
```typescript
// Loading
Swal.fire({ title: 'กำลังโหลด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

// Success (auto-close)
Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกเรียบร้อย', timer: 2000, showConfirmButton: false });

// Confirm
Swal.fire({
  title: 'ยืนยัน', icon: 'question',
  showCancelButton: true, confirmButtonColor: '#10b981',
  confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก'
}).then(r => { if (r.isConfirmed) { /* ... */ } });
```

### เพิ่ม Route ใหม่
1. สร้าง component ใน `frontend/src/app/[name]/`
2. เพิ่ม import + route ใน `app.routes.ts`
3. เพิ่มเมนูใน `layout.html` (ทั้ง mobile + desktop sidebar)
- ⚠️ initial bundle ติดงบ error 5 MB (`angular.json`) — หน้าที่ใหญ่และใช้ไม่บ่อยให้ใช้ `loadComponent: () => import(...)` (lazy) แทน import ตรง
  (help, help-public, changelog, sop เป็น lazy ตั้งแต่ 7 พ.ย. 2569 — เดิม 5.00 MB build ล้ม หลังแยก 3.43 MB)

## 5. Database Rules

### Table Relationships
```
kpi_indicators.dept_id → departments.id (FK, INT, ON DELETE SET NULL)
kpi_indicators.main_indicator_id → kpi_main_indicators.id (FK, INT, ON DELETE SET NULL)
kpi_main_indicators.yut_id → main_yut.id (FK, ON DELETE SET NULL)
kpi_results.indicator_id → kpi_indicators.id (FK)
kpi_results.user_id → users.id (FK, ON DELETE RESTRICT — ลบผู้ใช้ที่มีผลงานไม่ได้; เดิม CASCADE ดูหัวข้อ 9.4)
users.dept_id → departments.id (FK)
```

### Column Type Rules
- FK columns ต้องเป็น `INT` (ไม่ใช่ VARCHAR)
- hospcode = `VARCHAR(20)`
- year_bh = `VARCHAR(10)` (ปี พ.ศ. เช่น "2569")
- actual_value, target_value = `VARCHAR(100)` (รองรับทั้งตัวเลขและข้อความ)
- is_active = `TINYINT(1)` (0 หรือ 1)

### chospital Table
- ใช้ `h.distid` (pre-computed) แทน `CONCAT(h.provcode, h.distcode)` เสมอ
- hostype: '05'=รพ.ศูนย์, '06'=รพ.ทั่วไป, '07'=รพ.ชุมชน, '18'=รพ.สต. (ดูทั้งหมดในตาราง `chostype`)
- ตาราง `chostype` (hostypecode, hostypename) — ประเภทสถานบริการ, auto-migrate + seed data

### Performance
- ตาราง `kpi_summary` เป็น Materialized View สำหรับ Chart + Report (ทั้ง 4 แถบ)
- อัปเดตด้วย `POST /refresh-summary` — **batch by indicator_id** (ทีละ 50 indicators ป้องกัน timeout)
- **อัปเดตอัตโนมัติทันที (23 ต.ค. 2569):** `scheduleSummaryRefresh(pairs)` (server.js) = คิวต่อคู่ `indicator_id|year_bh` แบบ fire-and-forget
  (คู่เดียวกันไม่รันซ้อน มีการบันทึกระหว่างรัน → รันซ้ำอีกรอบ) เรียกหลัง commit ของ `/update-kpi` ทุกโหมด, approve/reject/unlock/unlock-all/
  appeal-*/reply-kpi/notifications mark-read (สถานะ Resubmit), `/dynamic-data` sync, ข้อย่อย/กิจกรรม (`refreshSummaryAfterSubSave` = ชื่อเดิมของคิวเดียวกัน),
  PUT `/indicators` ที่วิธีคำนวณเปลี่ยน (await) — **endpoint ใหม่ที่แก้ `kpi_results` ต้องเรียกด้วยเสมอ**
  - refresh รันบน connection แยกระดับ READ COMMITTED (`refreshSummaryPairIsolated` — INSERT…SELECT ไม่ถือ shared lock แถวผลงาน ไม่บล็อกการบันทึก) + ลองใหม่เมื่อ deadlock/ชนคีย์
  - `withSummaryLock()` = ล็อคระดับแอป ให้งานลบ-สร้าง summary ทำทีละงาน: คิวอัตโนมัติ, `/refresh-summary/prepare|batch|finalize`, `/kpi-results/bulk-delete`,
    `/kpi-results/manage/bulk-delete` — `/refresh-summary/batch` ลบแถวของตัวชี้วัดชุดนั้นก่อน INSERT เสมอ (เดิมพึ่ง prepare — การอัปเดตอัตโนมัติระหว่างนั้นทำให้ชน `uk_ind_year_hos`)
  - `summaryRefreshIdle()` (export) รอคิวว่าง — ใช้ในชุดทดสอบ | ไม่ครอบคลุม: `/bulk-add-kpi` (เพิ่มเฉพาะเป้าหมาย ไม่มีผลกับ summary), `/clear-kpi-data` | Test: `api/tests/summary-auto-refresh.test.js`
- เก็บเฉพาะข้อมูลที่มีผลงานจริง (HAVING actual_value ไม่ว่าง — **ค่า 0 นับเป็นผลงาน** ตั้งแต่ 24 ต.ค. 2569 เช่น ไม่มีผู้เสียชีวิต = 0 ราย; เดิมตัดคู่ที่มีแต่ 0 ออกทำให้หายจากรายงาน)
- ใช้ composite index: `(indicator_id, year_bh, hospcode)`
- มี `dept_id` + `distid` สำหรับ role-based filtering โดยไม่ต้อง JOIN ตารางอื่น
- Report endpoints ทั้ง 4 (`/report/by-indicator`, `/report/by-hospital`, `/report/by-district`, `/report/by-year`) ดึงจาก `kpi_summary` ไม่ใช่ `kpi_results`
  — by-indicator `target_value` = **SUM เป้าหมายตัวเลขของทุกหน่วยบริการ** (27 พ.ย. 2569 — เดิม MAX, ค่าเดิมอยู่ใน `target_max`)
    **ยกเว้นตัวชี้วัดร้อยละ** (9 ธ.ค. 2569 — ผู้ใช้สั่ง: ชื่อขึ้นต้น "ร้อยละ" หรือ unit % / ร้อยละ = `PCT_IND` ใน routes/reports.js) `target_mode = 'units'`: เป้าหมายรวม = หน่วยบริการที่มีเป้าหมาย, ผลงานรวม = หน่วยบริการที่ผ่านเกณฑ์, ร้อยละ = ผ่าน ÷ มีเป้าหมาย (เดิม 34 แห่ง × 100 = 3400) — หน้าจอป้าย `data-unit="units"` "แห่ง", Excel คอลัมน์ "วิธีนับเป้าหมาย/ผลงาน" | แถบรายหน่วยบริการ/อำเภอ/ปีงบยังรวมยอดแบบเดิม ลำดับคอลัมน์ เป้าหมาย → ผลงานรวม → %สำเร็จ → รพ. → เดือน (= ลำดับ Excel) | Test: `report-by-indicator-target.test.js`

### Shared State (AuthService BehaviorSubjects)
Layout + Dashboard สื่อสารผ่าน `AuthService` BehaviorSubjects:
- `unreadCount$` — นับแจ้งเตือนที่ยังไม่อ่าน
- `pendingStats$` — นับ KPI ที่รอตรวจสอบ (deptCount, hosCount, indicatorCount)
- `focusMode$` — โหมดเต็มพื้นที่ (true = ซ่อน sidebar อัตโนมัติ)
  - Setter: `authService.setFocusMode(true|false)`
  - Dashboard call ตอนเข้า `toggleEditMode()` / `toggleDeleteMode()` + reset ใน `ngOnDestroy`
  - **ออกจากโหมดลบต้องผ่าน `exitDeleteMode()` เสมอ** (ลบสำเร็จ / สลับไปโหมดตรวจสอบ) — คืน `setFocusMode(isEditing)` ด้วย
    ⚠️ เดิมตั้ง `isDeleteMode = false` ตรงๆ หลังลบสำเร็จ → focus mode ค้าง เมนูข้างเปิดไม่ได้จนกว่าจะรีเฟรช (แก้ 30 ต.ค. 2569 — มี spec)
  - Layout subscribe → ปิด **desktop** sidebar (`isSidebarOpen`/`isSidebarCollapsed`) + จำค่าเดิมใน
    `_prevSidebarOpen`/`_prevSidebarCollapsed` → คืนเมื่อออก focus mode — **ไม่แตะ `isMobileMenuOpen`
    (เมนู slide มือถือ) เด็ดขาด** ตัวแปรแยกกันโดยตั้งใจ กันเมนู slide เปิดเอง/ปิดค้างไม่ตรงกับที่ผู้ใช้กดปุ่ม
    แฮมเบอร์เกอร์จริงตอน exit focus mode บนจอมือถือ

### Dashboard Table Frozen Columns
4 คอลัมน์ซ้ายติด sticky (frozen) — ไม่มีคอลัมน์ "หน่วยงาน" และ "อำเภอ" แยก (รวมเข้า cells อื่น):
- `.col-1` — หมวดหมู่หลัก (180px, left:0)
- `.col-2` — ชื่อตัวชี้วัด (280px, left:180) content:
  - [สถานะ][ปีงบฯ][type badges R9/MOPH/SSJ/RMW][ตัวชี้วัดของ]
  - [ชื่อ KPI][🏢 หน่วยงาน badge slate][📈 ดูแนวโน้ม inline]
- `.col-3` — จัดการ (64px, left:460) — action icons แนวตั้ง (approve/reject/unlock/form/sub-indicator)
- `.col-4` — หน่วยบริการ (220px, left:524) content:
  - บรรทัด 1: [ชื่อ รพ.][ตัวย่อประเภท cyan เช่น รพช./รพ.สต./สสอ.]
  - บรรทัด 2: [📍 อำเภอ สีเทา text-[10px]]
  - มี shadow separator ขอบขวา
CSS: `dashboard.css` — ใช้ `position: sticky; z-index: 20;` สำหรับ td frozen, `z-index: 40` สำหรับ th frozen

### Evaluation Mode & Required Off Types (ขอบเขตหน่วยบริการของตัวชี้วัด)
- 2 คอลัมน์ใน `kpi_indicators`:
  - `evaluation_mode` VARCHAR(20) — `'any_one'` (เฉพาะบางประเภท) | `'all_required'` (ทุกประเภทบังคับ)
  - `required_off_types` TEXT — JSON array ของ hostypecode เช่น `["05","06","07"]`
- CRUD `/indicators` POST/PUT รับ 2 ฟิวล์ + helper `normalizeOffTypes()` / `normalizeEvalMode()` sanitize
- UI: `kpi-manage` modal section "เกณฑ์การประเมิน" — radio โหมด + multi-select hostype
- Dashboard filter `indicator_off_type`: SQL `(i.evaluation_mode='all_required' OR i.required_off_types LIKE '%"CODE"%')`
- Dashboard badge: `evaluation_mode='all_required'` → "ทุกประเภท" (purple) | `'any_one'` + codes → ชื่อประเภท (cyan)

### ตัวชี้วัดรายปีงบ (30 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตัวชี้วัดตามปีงบเหมือน KHD report_fiscal_year_config)
- ผู้ใช้เลือก: ตารางค่ารายปีคู่ตารางเดิม, แยกครบตาม KHD, มีผลทั้งระบบ, ตั้งต้นจากค่าปัจจุบัน + ปุ่มดึงจาก KHD, ไม่มีแถวของปี = ไม่อยู่ในปีงบ, upload_excel ของ KHD = เทียบ + แนะนำปิดส่งออก
- `kpi_indicators` = ข้อมูลหลัก (ชื่อ, table_process, สูตร, กลุ่มงาน, ประเภทหน่วยบริการ) + ค่าตั้งต้น + `fy_scoped` | `kpi_indicator_fiscal_year` (indicator_id, fiscal_year UNIQUE) = is_active, criterion, target_condition, target_percentage, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, yut, main_yut, main_indicator_id, weight, khd_synced_at (NULL = ค่าหลัก)
  + `kpi_fiscal_years` (ทะเบียน 2400–3100) + **VIEW `kpi_indicators_fy`** (ALGORITHM=MERGE; คอลัมน์เดิมทุกตัว + fiscal_year, in_year, has_fy_row, ค่าเฉพาะรายปี) — สร้างใหม่เฉพาะเมื่อคอลัมน์ของ kpi_indicators เปลี่ยน (`rebuildIndicatorFyView` ท้ายบล็อก migration)
- กฎ is_active: มีแถวของปี = ค่าแถว | fy_scoped = 1 ไม่มีแถว = 0 (ไม่อยู่ในปีงบ) | fy_scoped = 0 (ยังไม่แยกปี) = ค่าหลักทุกปี
- **ทุกคิวรีที่มีปีงบต้องใช้ `JOIN kpi_indicators_fy i ON i.id = x.indicator_id AND i.fiscal_year = x.year_bh`** (หรือ `i.fiscal_year = ?`), `activeIndicatorSql(col, yearExpr)` / `targetCondOf(alias)` / `addItypeFilter(…, yearExpr)` — ห้าม JOIN kpi_indicators ตรงเมื่อมีปี (จะอ่านค่าผิดปี)
- `services/indicator-fy.js`: upsertIndicatorYear / ensureIndicatorInYear (ตัวที่ยังไม่แยกปี = ตั้งต้นปีที่มีข้อมูลก่อน) / removeIndicatorsFromYear (มีผลงาน = blocked) / copyYear / syncIndicatorYears / seedIndicatorFiscalYears (khd_fiscal_year ∪ ปีใน kpi_results/summary ไม่มี = ปีงบปัจจุบัน) ผ่าน **`seedIndicatorYearsOnce()` = เฉพาะ NODE_ENV=production** (ครั้งเดียวตอน deploy, system_settings `indicator_fy_seeded`)
  — ⚠️ dev server (nodemon :3700) ใช้ฐานจริงและรีสตาร์ตเองเมื่อแก้โค้ด: เดิมตั้งต้นทุก NODE_ENV ที่ไม่ใช่ test → ตั้งต้นบนฐานจริงก่อน deploy (30 พ.ย. 2569 — ล้างแล้วด้วยความเห็นชอบผู้ใช้ สำรองที่ backups/indicator-fy-reset-2569-11-30.json) **migration ใหม่ที่เขียนข้อมูลครั้งเดียวต้องจำกัดที่ production แบบเดียวกัน**
- เส้นทาง: GET /indicators?year_bh (+in_year, fy_years), GET /kpi-template?year_bh&include_not_in_year, GET /exportable-indicators?year_bh, PUT /indicators/:id + toggle-active รับ `fiscal_year` (ค่ารายปีลงแถวปี ตารางหลักคงเดิม), POST /indicator-years/copy, /indicator-years/:year/members, /indicators/apply-khd-year
  — setup_* ของ /update-kpi ทำให้ตัวชี้วัดเข้าปีงบ (bulk-add-kpi เฉพาะตัวในปีงบ) | ช่อง khd_fiscal_year ของตัวที่แยกปีแล้ว = เพิ่ม/เอาออกแถวรายปี
- KHD: `services/khd-year-fields.js` (compareKhdYearFields/khdYearUpdate — main_yut_id ของ KHD แปลงผ่านชื่อใน main_yut ของ KHD แล้วตัวจับคู่ yut) — GET /report-compare ใช้ค่าของปีที่เทียบ, หัวข้อ in_year/weight/extra_types/yut/upload; ตัวที่ in_year = 0 และ KHD ไม่มี = ไม่นับ (local_other_years); apply-khd-criteria/types/org เขียนแถวของปีงบ (ตัวที่แยกปีแล้ว); ส่ง KHD (`khdExportableTables(names, yearBh)`) ใช้สถานะของปีที่ส่ง
- หน้าจอ: kpi-manage เลือก `#indicator-year` (= ปีที่เทียบ KHD) ชิป `#filter-in-year` ปุ่ม `#btn-copy-indicator-year` / `#btn-apply-khd-year`; `IndicatorMetaService.setYear()`; dashboard/kpi-setup ป้าย `data-badge="not-in-year"`
- ⚠️ แก้โค้ดผ่าน shell ระวังเครื่องหมาย `\` และ backtick หาย (เคยทำ regex ปีงบเพี้ยน)
- Test: `api/tests/indicator-fiscal-year.test.js`, `khd-year-fields.test.js`, `kpi-manage.spec.ts`, `khd-diff.spec.ts`

### เป้าหมาย (target_percentage) vs เกณฑ์ (criterion) — คนละความหมาย, ห้ามสลับกันใช้
- 2 คอลัมน์ใน `kpi_indicators` ที่ดูคล้ายกันแต่ใช้งานคนละจุด:
  - `target_percentage` VARCHAR(50) — **"เป้าหมาย"** ค่าเริ่มต้นที่ copy เข้า `kpi_results.target_value`
    (per หน่วยบริการ/เดือน/ปีงบ) ตอนตั้งค่าปีงบใหม่ (kpi-setup) หรือเพิ่ม KPI ให้หน่วยบริการ (Dashboard "Add KPI") —
    copy-then-diverge ครั้งเดียว ไม่มีความเชื่อมโยงกลับมาอีก
  - `criterion` VARCHAR(50) — **"เกณฑ์"** จับคู่กับ `target_condition` (GTE/LTE/EQ) ใช้เทียบ "เกณฑ์ต่างกัน" กับ KHD
    (`GET /report-compare`) และแสดงผลผ่าน `criteriaText` pipe ทั่วทั้งระบบ (dashboard, report, form-builder,
    export-kpi, kpi-setup)
- **หน่วยนับผลงาน `unit` VARCHAR(50) (13 พ.ย. 2569 — ไม่บังคับ):** ช่อง `#indicator-unit` ในกล่องเป้าหมาย (datalist `UNIT_OPTIONS` + พิมพ์เอง) บันทึกผ่าน `saveHierarchyFields()` (`normalizeUnit()` ≤ 50, ว่าง = NULL, ไม่ส่ง = ไม่เปลี่ยน)
  — `GET /kpi-results` คืน `MIN(i.unit)`, ป้าย "หน่วย" ใน dashboard col-2 + kpi-manage (ป้ายเป้าหมายแสดงหน่วยแทน %) — **ไม่ใช้คำนวณ** | Test: `api/tests/indicator-unit.test.js`, `kpi-manage.spec.ts`
- Modal เพิ่ม/แก้ไขตัวชี้วัดมี 2 กล่องแยกกันชัดเจน: "เป้าหมาย (ค่าเริ่มต้น)" (emerald, ผูก `target_percentage`)
  กับ "เกณฑ์" (amber, ผูก `criterion` + `target_condition`)
- Migrate มาจาก conflation เดิม (ก่อนหน้านี้ทั้งสองใช้ `target_percentage` ตัวเดียวปนกัน) — มี backfill one-time
  ตอน deploy (`UPDATE kpi_indicators SET criterion = target_percentage WHERE criterion IS NULL`) กัน KHD-compare
  ของตัวชี้วัดเดิมพังตอน deploy ครั้งแรก
- CRUD `/indicators` POST/PUT/`bulk-import` รับทั้ง 2 ฟิลด์อิสระต่อกัน — audit-log diff message แยก "เป้าหมาย"
  กับ "เกณฑ์" คนละบรรทัด

### รูปแบบการกรอก เกณฑ์ / เป้าหมาย / ผลงาน (value_format — 17 ธ.ค. 2569 ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: ตั้งแยกทีละช่อง, ชนิด ตัวเลข (เดิม) / มี-ไม่มี / ผ่าน-ไม่ผ่าน / ใช่-ไม่ใช่ / ตัวเลือกกำหนดเอง, ผู้ดูแลกำหนดค่าที่นับว่าผ่าน (ไม่ขึ้นกับเป้าหมาย), ตัดสินจากเดือนล่าสุดหรือมีเดือนใดผ่าน (ต่อตัวชี้วัด),
  ร้อยละ 100/0, รายงานนับจำนวนหน่วยบริการ (ยังไม่กรอก = ไม่ผ่าน), เก็บ/ส่งออกเป็นข้อความที่เลือก, ครอบคลุมตัวชี้วัดหลัก + kpi-setup + ข้อย่อย/กิจกรรม (ข้อย่อยตัวเลือกขึ้นระดับบน = ผ่าน 100 / ไม่ผ่าน 0)
- เก็บ `value_format` TEXT JSON `{criterion?,target?,result?:{type,options,pass},decide}` ใน kpi_indicators / kpi_sub_indicators / kpi_sub_activities (NULL = ตัวเลขทุกช่อง) + `kpi_indicators.result_choice` (สร้างตอนบันทึก — ใช้ใน SQL รายงาน)
- **กฎกลาง 2 สำเนา:** `api/kpi-value-format.js` = `frontend/src/app/shared/kpi-value-format.ts` + fixture `api/tests/fixtures/value-format-cases.json` = `shared/kpi-value-format.cases.json` (jest บังคับตรงกัน) — normalizeValueFormat/evaluateChoiceResult/choiceScore
- backend `services/value-format.js`: `checkValueFormatInput()` (POST/PUT indicators, sub-indicators, sub-activities → 400 `INVALID_VALUE_FORMAT`; ไม่ส่ง = คงเดิม) ปฏิเสธผลงานตัวเลือกร่วมกับ result_formula / is_cumulative / result_manual / pct_manual / quarter month_sum|avg, เป้าหมายตัวเลือก + target_monthly cumulative, ค่าเป้าหมาย/เกณฑ์ตั้งต้นนอกตัวเลือก
  | บันทึกค่า (`/update-kpi` ทุกโหมด, `/hierarchy-results/save`, `/sub-results/upsert`) ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก → 400 `VALUE_NOT_IN_OPTIONS` (ค่าเดิมส่งกลับได้) | setup_* ล้างเดือนของผลงานตัวเลือกเป็นค่าว่าง
  | `applyChoiceToSummary()` เขียน `kpi_summary.manual_pct` = '100'/'0' หลัง applyManualToSummary (refreshSummaryPairs + finalize) → targetHasSql/targetPassSql นับผ่านเองโดยไม่แก้ SQL | `reportPairsSql` คู่ที่ยังไม่บันทึก = '0' | `PCT_IND` รวม result_choice (units mode)
  | `kpi-rollup` `leafValue()` (node.passValues) | `loadSubAggregates` ถือว่าหลักที่ผลงานเป็นตัวเลือก = 'manual'
- frontend: `shared/value-format-editor.ts` (kpi-manage `#indicator-value-format` / `#sub-value-format` / `#act-value-format`), dashboard `vfOf()/choiceOpts()/choiceResultOf()` แคชที่แถว (`_vf/_vfo`, ข้อย่อย `_vfc`) select class `choice-select`,
  Excel `EditPerms.valueInvalid` (`isChoiceValueInvalid`) + `planSubImport` นับ `invalid`, kpi-setup `_targetOpts` / `isChoiceResult()`, criteria-text pipe เกณฑ์ข้อความไม่มี %
- Test: `api/tests/kpi-value-format.test.js`, `value-format.test.js`, `kpi-rollup.test.js` (tree), `shared/kpi-value-format.spec.ts`, `shared/value-format-ui.spec.ts`

### เงื่อนไขเป้าหมาย (target_condition ≥ > ≤ < =) — ร้อยละและผ่านเกณฑ์ (เพิ่ม 22 ต.ค. 2569)
- `kpi_indicators.target_condition` (GTE/GT/LTE/LT/EQ — ว่าง = GTE) ใช้เทียบ**ผลงานกับเป้าหมายของแต่ละหน่วยบริการ** (และเทียบเกณฑ์กับ KHD เหมือนเดิม)
  — ก่อนหน้านี้ไม่เคยถูกใช้คำนวณเลย (ร้อยละ = ผลงาน ÷ เป้าหมาย, ผ่าน = ผลงาน ≥ เป้าหมาย เสมอ) และ `GET /kpi-results` ไม่ได้ส่งฟิลด์นี้มา
- กฎกลาง 2 สำเนาต้องตรงกัน: `api/kpi-target.js` = `frontend/src/app/shared/kpi-target.ts` + fixture ร่วม `api/tests/fixtures/target-cases.json` = `shared/kpi-target.cases.json`
  (jest บังคับตรงกัน) — `evaluateTarget(actual, target, cond)` → `{ pct, pass }`: GTE/GT = ผลงาน ÷ เป้าหมาย × 100 | LTE/LT = **ไม่เกินเป้าหมาย (ผลงาน ≤ เป้าหมาย) = 100**, เกินเป้าหมาย = เป้าหมาย ÷ ผลงาน × 100
  (30 ต.ค. 2569 ผู้ใช้สั่ง — เดิมไม่มีเพดาน ผลงาน 4 เป้าหมาย 8 = 200%; ใช้ทั้ง ≤ และ < — < ผลงานเท่าเป้าพอดี = 100% แต่ไม่ผ่าน) | EQ = ค่าน้อย ÷ ค่ามาก × 100 — `hasTarget()`: GTE/GT ต้อง > 0 (เดิม), LTE/LT/EQ ≥ 0 — ข้อความตรงกัน = 100/ผ่าน (เดิม) — ผู้ใช้เลือกสูตรร้อยละเอง
- ฝั่ง SQL (kpi_summary): `targetHasSql(tCol, condExpr)` / `targetPassSql(aCol, tCol, condExpr)` (server.js ถัดจาก `activeIndicatorSql`) ใช้ทุกจุดที่นับผ่าน —
  `/dashboard-stats` (การ์ด + อันดับ), `/report/by-indicator|by-hospital|by-district|by-year`, `/report/chart-stats` (`CHART_METRICS_SQL`/`CHART_MONTHLY_SQL`)
  — condExpr = `i.target_condition` เมื่อ JOIN แล้ว ไม่งั้น `targetCondOf('s')` (subquery) → แก้เงื่อนไขแล้วมีผลทันทีไม่ต้อง refresh summary
  — **ห้ามเขียน `last_actual >= target_value` ใหม่อีก** และผลงานที่เป็นข้อความต้องไม่ผ่าน ≤ (CAST ข้อความ = 0 — ตรวจ REGEXP ใน helper แล้ว)
- Frontend: dashboard `calcPercent()`/`isTargetMet()`/`hierPct(row, cond)` (แถวลูกใช้เงื่อนไขของหลัก)/ค่าเฉลี่ยข้อย่อย, สัญลักษณ์หน้าเป้าหมาย `conditionSymbol()`,
  `criteriaText` pipe ใช้ `CONDITION_SYMBOL` — kpi-manage: dropdown 5 ค่า + `conditionHelp`, **"วิธีคิดผลงาน"** (`resultMethodOf()`/`applyResultMethod()` —
  ทางลัดของ `is_cumulative` + `result_formula` เดิม: ล่าสุด/สะสม/AVG(ALL)/MAX(ALL)/MIN(ALL)/สูตรเอง ไม่มีคอลัมน์ใหม่) — `/indicators` POST/PUT/bulk-import ผ่าน `normTargetCondition()`
- Test: `api/tests/kpi-target.test.js`, `api/tests/target-condition.test.js`, `shared/kpi-target.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### รหัสของตัวชี้วัดสร้างอัตโนมัติ (เพิ่ม 11 ต.ค. 2569)
- ผู้ใช้ไม่ต้องคิดรหัสเองตอนเพิ่มตัวชี้วัด — `suggestIndicatorCodes(conn, deptId)` (server.js) คืน
  `table_process = kpi_<key>_<ลำดับ 3 หลัก>` โดย `<key>` = `departments.dept_code` ตัวพิมพ์เล็กถ้าเข้า `/^[a-z][a-z0-9]{0,9}$/` (ncd, ems, dh)
  ไม่งั้น `d<id 2 หลัก>` (dept_code ส่วนใหญ่เป็นภาษาไทย), ไม่เลือกหน่วยงาน = `gen` — ลำดับ = ค่าสูงสุดของ prefix เดียวกัน + 1
  และ `kpi_indicators_code` = table_process แบบขีดกลาง (ตามรูปแบบข้อมูลเดิม)
- `GET /indicators/suggest-code?dept_id=` (requireAction kpi-manage/add) ใช้แสดงตัวอย่างใน modal เท่านั้น — **รหัสจริงสร้างที่
  `POST /indicators`** เมื่อ `table_process` ว่าง (frontend ส่งค่าว่างเมื่ออยู่โหมดอัตโนมัติ `codeAuto` กันลำดับชนกันระหว่างผู้ใช้ 2 คน)
  response คืน `table_process` + `kpi_indicators_code` ที่ใช้จริง — กรอกเองมา = ใช้ค่าที่กรอก ไม่ทับ
- `kpi_indicators_id` ("รหัสอ้างอิง") **ไม่สร้างให้** — ข้อมูลจริงคือเลขรายงานของ KHD (ตรงกับ `khd_report_id` 134/174 ตัว) ใช้เฉพาะตัวที่มาจาก KHD
- PUT `/indicators/:id` ตรวจรูปแบบ table_process **เฉพาะเมื่อเปลี่ยนค่า** (12 พ.ย. 2569 — ข้อมูลเดิมบางตัวมีขีดกลาง เช่น `kpi-main-2568-1901` เดิมแก้ไขตัวชี้วัดนั้นไม่ได้เลย = 400 บน production) — Test: `api/tests/indicator-legacy-tp.test.js`
- ชื่อตารางซ้ำ = **เตือนเฉยๆ ไม่บล็อก** (`tableProcessDuplicateName` ใน kpi-manage.ts) — มีข้อมูลเดิมที่ใช้ตารางร่วมกันโดยตั้งใจ (คัดลอกข้ามปี)
  และปุ่ม "คัดลอก" คงรหัสของตัวต้นทางไว้ (ไม่เข้าโหมดอัตโนมัติ)
- Test: `api/tests/indicator-codes-scope.test.js`, `kpi-manage.spec.ts`

### เพิ่มตัวชี้วัดให้หน่วยบริการ — ปลายทางอัตโนมัติจากประเภทหน่วยบริการที่ตั้งไว้ (11 ต.ค. 2569, ปรับ 19 ต.ค. 2569)
- กฎเดียว 2 สำเนาที่ต้องตรงกัน: `indicatorTypeSetting()` / `indicatorAllowsHostype()` ใน `api/server.js` กับ
  `frontend/src/app/shared/indicator-scope.ts` — `'types'` = any_one + มีรายการ → เฉพาะประเภทนั้น | `'all'` = all_required → ทุกประเภท |
  **`'unset'`** (evaluation_mode ว่าง / any_one ไม่มีรายการ / JSON เสีย) → **เพิ่มให้หน่วยบริการไม่ได้** (เดิม = ทุกประเภท; ผู้ใช้สั่งให้บังคับตั้งค่าก่อน)
- **ไม่มีการเลือกหน่วยบริการใน modal แล้ว** (ผู้ใช้สั่ง 19 ต.ค. 2569): `resolveAddKpiTargets(ind, hospitals, { districts, singleUnit })` หาปลายทางต่อตัวชี้วัด
  จาก `GET /hospitals` (ขอบเขตตามบทบาท) ∩ อำเภอที่เลือก (ไม่บังคับ) — หลายแห่ง: `autoTargetHostypes()` (all_required = `AUTO_ALL_HOSTYPES`
  05/06/07/18 ชุดเดียวกับ `ALL_BULK_HOSTYPES` — ผู้ใช้เลือกแบบนี้) | หน่วยเดียวของผู้ใช้เอง (ผู้ใช้ทั่วไป/admin_hos/admin_sso, `addKpiSingleUnit`):
  `indicatorAllowsHostype` (all_required ได้ทุกประเภท — สสอ./สสจ. ยังเพิ่มให้หน่วยตัวเองได้)
- **ตัวกรองของหน้าต่าง (11 พ.ย. 2569 — ผู้ใช้สั่ง):** เปิดหน้าต่างแล้ว `applyDashboardFiltersToAddKpi()` นำตัวกรองหน้าบันทึกผลงานมาใช้ (ชื่อตัวชี้วัด, หมวดหมู่, ประเภทหน่วยบริการ, ตัวชี้วัดของ, ประเภทตัวชี้วัด;
  หน่วยงานแปลงชื่อ → id ใน `syncAddKpiDeptsFromDashboard()` หลังโหลดรายการหน่วยงาน) + ตัวกรองเพิ่ม `#add-kpi-extra-filters`: สถานะ (`addKpiStatus` ค่าตั้งต้น เปิดใช้งาน),
  ประเภทหน่วยบริการ (`addKpiSelHosTypes` **จำกัดหน่วยบริการปลายทาง** — เฉพาะเพิ่มให้หลายแห่ง), ชื่อตัวชี้วัด, ตัวชี้วัดของ (`indicatorOfTypes()` ความหมายเดียวกับตัวกรองตารางหลัก: all_required = ทุกประเภท),
  ประเภทตัวชี้วัด (ITYPE_KEYS 6 ประเภท), ปุ่มล้างตัวกรอง — `GET /kpi-template` คืนธงประเภท + is_active และ `?include_inactive=1` เฉพาะ role ที่เข้าหน้า kpi-manage ได้ (kpi-setup ไม่ส่ง = เปิดใช้งานเท่านั้น)
  — Test: `api/tests/kpi-template-filters.test.js`, `dashboard.spec.ts`
- **หน่วยบริการที่เพิ่มแล้ว + ป้ายสรุปกดกรอง (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `GET /kpi-template/added?year_bh=` (routes/dashboard.js) คืน `{ [indicator_id]: hospcode[] }` = คู่ที่มีแถวใน kpi_results (ความหมายเดียวกับ "มีอยู่แล้ว" ของ setup_insert_new)
  ขอบเขตเดียวกับ GET /hospitals + ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน — `loadAddKpiList()` โหลดคู่กับแม่แบบ (โหลดใหม่เมื่อเปลี่ยนปีงบ, ล้มเหลว = ใช้ kpiData) → `buildAddKpiList()` แถวมี `_added`/`_addedTitle` (tooltip แยกประเภท)/`_state`
  ('existing' | 'new' | 'unset' | 'notarget') และ **`_targets` = ปลายทางที่ยังไม่มีเท่านั้น** (เพิ่มครบแล้ว = existing เลือกไม่ได้) — `newKpiList` รวมตัวที่มีอยู่แล้วด้วย (เดิมหน่วยเดียวซ่อนไป) กรองด้วย `addKpiListFilter` (ค่าตั้งต้น 'missing')
  ผ่านป้าย `#add-kpi-state-chips` | **กล่องไม่พบข้อมูลของการค้นหา:** `finishSearchStatusSwal()` นับถอยหลังแล้วเรียก `showNoDataAlert()` (ไม่ปิดเอง) ปุ่ม "ปิด" + "เพิ่มข้อมูลตัวชี้วัดนี้…" (`canAddFromNoData` = มีตัวกรองชื่อตัวชี้วัด/คำค้น + เปิดหน้าต่างเพิ่มได้)
  → `openAddModalFromSearch()` เลือกรายการที่แสดงให้ (`_addKpiSelectFiltered`) — ตัวนับถอยหลังตรวจ `isSearchStatusSwalOpen()` (popup มี `data-kpi-search-status`) ก่อนเขียน/ปิดทุกครั้ง
  (⚠️ เดิมกล่องไม่พบข้อมูลเปิดทับแล้วถูกตัวนับถอยหลังเขียนเนื้อหาทับ/ปิดใน 5 วินาที) — Test: `api/tests/kpi-template-added.test.js`, `dashboard.spec.ts`
- Dashboard (`dashboard.ts`): แถวมี `_setting`/`_autoTypes`/`_targets`, ติ๊กได้เมื่อ `isAddKpiSelectable()` (ตั้งค่าแล้ว + มีปลายทาง), unset มีปุ่ม
  "ไปตั้งค่า" (`canSetupIndicatorType` = page kpi-manage + action edit) → `/kpi-manage?editIndicator=<id>` → `openPendingIndicatorEdit()` เปิด modal
  แก้ไข + เลื่อนไป `#indicator-eval-mode` | บันทึก `buildAddKpiBatches()` ชุดละ ≤ 30 หน่วยบริการ (แถวระบุ `hospcode`) — โหลดตารางใหม่**หลัง**ปิดสรุปผล
  (เดิมกล่อง "ไม่พบข้อมูล" ของ `loadKpiData()` ทับสรุปผล)
- Backend เป็นด่านจริง: `/update-kpi` โหมด `setup_insert_new` เป็นสาขาแยก**ก่อน**ลูปล็อค/คงค่าเดิมรายคู่ — ตรวจขอบเขตปลายทาง (ROLE_SCOPE_HOSPCODE/
  DISTRICT → 403, เดิมไม่ตรวจ), ตรวจ "มีอยู่แล้ว" query เดียว (คู่ที่ล็อค = ข้าม ไม่ล้มทั้งคำขอ), นับ `skipped` / `skipped_type` / `skipped_unset`,
  INSERT bulk — ผู้ดูแลที่ทุกแถวมี hospcode ไม่ต้องส่ง `targetHospcode` | `GET /kpi-template` = active + หมวดหมู่หลัก/หน่วยงานไม่ถูกปิด + `hostype_setting`
  (ROLE_SCOPE_HOSPCODE ซ่อน any_one ที่ไม่ตรงประเภท แต่**คงแถว unset** ให้เห็นว่าต้องตั้งค่า) — kpi-setup ใช้โหมดเดียวกัน (ข้าม unset ด้วย)
- ⚠️ โหมดอื่นของ `/update-kpi` ไม่ได้ใช้กฎนี้ | `/bulk-add-kpi` (+ preview) **ข้ามตัวชี้วัด unset ตั้งแต่ 22 พ.ย. 2569** (`skipped_unset` — เดิม unset = 4 ประเภทหลัก) ตัวที่ตั้งแล้วใช้ `resolveIndicatorHostypes()` เดิม
- **ความพร้อมของตัวชี้วัด (22 พ.ย. 2569 — ระยะ 5 lean งานผู้ดูแล):** `services/indicator-readiness.js` `evaluateReadiness(ind, { year_bh, assigned })` ฟังก์ชันล้วน → `{ level: ok|info|warn|block, issues: [{ code, level, text, field }] }`
  (field = id ช่องในหน้าต่างแก้ไขตัวชี้วัด: indicator-name / -eval-mode / -table-process / -formula / -target / -criterion / -dept / -main / -fiscal-year) — `GET /indicators/readiness?year_bh=` (สิทธิ์หน้า kpi-manage, ROLE_SCOPE_OWN_DEPT)
  | kpi-manage `loadReadiness()` (หลังโหลดตัวชี้วัด) `readinessOf()`/`fixReadiness()`/`matchReadiness()` ตัวกรอง `#filter-readiness` | Test: `api/tests/indicator-readiness.test.js`, `kpi-manage.spec.ts`
  — **สถานะรายงานใน KHD (warn `khd_inactive` / `khd_report_missing`):** อ่านจากสำเนา `khd_reports_snapshot` (services/khd-snapshot.js — reports + report_fiscal_year_config, is_active ของปีงบมาก่อน) **ไม่อ่าน KHD ทุกคำขอ**
    `jobs/khd-snapshot.js` ทุก 1 ชม. อ่านเมื่อสำเนาเก่าเกิน 24 ชม. (`isSnapshotDue`, ล้มเหลวพัก 6 ชม.) + `POST /khd-snapshot/refresh` (requireSuperAdminStrict + khdLimiter, ปุ่ม `#btn-khd-snapshot`) — ยังไม่มีสำเนา = ไม่ตรวจข้อนี้ | readiness คืน `khd_snapshot` | Test: `lean-extras.test.js`
- Test: `api/tests/add-kpi-auto-target.test.js`, `indicator-codes-scope.test.js`, `shared/indicator-scope.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### ป้ายสูตรในทุกหน้าที่มีรายชื่อตัวชี้วัด
- `<app-formula-badge [formula]="x.result_formula">` (`frontend/src/app/shared/formula-badge.ts`) — ไอคอน `fa-calculator` + ตัวสูตร
  (fuchsia, ตัดด้วย truncate + title = สูตรเต็ม), ไม่มีสูตร = ไม่แสดง — ใช้ใน dashboard (modal เพิ่มตัวชี้วัด), kpi-manage, chart,
  report ทุกแถบ, export-kpi, form-builder, kpi-setup, kpi-results-manage | ตารางหลักของ dashboard ใช้ badge "สูตร" เดิม
  (`getCumulativeBadge()` คืน `formula` เพิ่ม → แสดง "สูตร: <ตัวสูตร>")
- **endpoint ใหม่ที่คืนรายชื่อตัวชี้วัดต้อง SELECT `result_formula` มาด้วยเสมอ** (ใน GROUP BY ใช้ `MAX(i.result_formula)`) และหน้าใหม่ที่แสดง
  ชื่อตัวชี้วัดต้องใส่ `<app-formula-badge>` ต่อท้ายชื่อ

### นำเข้า/วางผลงานจาก Excel (dashboard โหมดแก้ไข — เพิ่ม 11 ต.ค. 2569)
- ปุ่ม "แบบฟอร์ม Excel" (`downloadExcelTemplate()`) / "นำเข้า Excel" (`onExcelFileSelected()` → `importAoa()`) / วางหลายช่อง (`onCellPaste()`
  บน input เป้าหมาย + เดือนของตาราง desktop) — ตรรกะทั้งหมดเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-excel.ts`
  (`buildTemplateAoa`, `parseImportAoa`, `planImport`, `parseClipboardGrid`, `planPaste`, `applyCellChanges`)
- **หลักการ: เติมค่าลง `filteredData` เท่านั้น ไม่เรียก API บันทึกเอง** — ผู้ใช้ตรวจ (ช่องสีส้ม) แล้วกด "บันทึก" ผ่าน `saveKpiData()` เดิม
  สิทธิ์/การล็อค/หน้ายืนยัน/การตอบกลับ จึงเป็นเส้นทางเดียวกับการพิมพ์เองทุกประการ — **ห้ามเพิ่ม endpoint นำเข้าที่บันทึกตรง** (จะข้ามการตรวจของ `/update-kpi`)
- กติกา: จับคู่แถวด้วย `indicator_id | hospcode | ปีงบประมาณ` (`itemKey()`) | ช่องว่าง = ไม่เปลี่ยนค่าเดิม | ค่าเท่าเดิมไม่นับ (เช็คก่อนเหตุผลอื่น
  ไม่งั้นแถวล็อคที่ไม่ได้แก้ในไฟล์จะถูกนับว่า "ข้าม") | ข้าม: `is_locked`, ไม่มีสิทธิ์ (`canEditActual`/`canEditTarget`), ยาวเกิน 100 ตัวอักษร
  | รหัสหน่วยบริการที่ Excel ตัดเลข 0 นำหน้า → เติมกลับ 5 หลัก | คอลัมน์ที่วางได้ = เป้าหมาย → เดือนที่แสดงอยู่ (ข้ามคอลัมน์ผลงานล่าสุด/ร้อยละ)
- วางช่องเดียว หรือไม่ได้อยู่โหมดแก้ไข (`isEditing`) → ไม่ `preventDefault` ปล่อยให้เบราว์เซอร์วางตามปกติ
- ชื่อไฟล์แบบฟอร์ม = `templateFileName(items, selectedYear)` (30 ต.ค. 2569): `KPI_บันทึกผลงาน_<ชื่อตัวชี้วัด>_ปีงบ<ปีจากแถว>_<หน่วยบริการ>.xlsx`
  (หลายตัวชี้วัด = ชื่อตัวแรก + "_และอีกNตัวชี้วัด", ตัดอักขระต้องห้ามในชื่อไฟล์, ชื่อยาวย่อที่ 60 ตัวอักษร)
- Test: `shared/kpi-excel.spec.ts` (เขียน-อ่านไฟล์ .xlsx จริง), `dashboard.spec.ts` — ⚠️ spec ห้ามเรียกเส้นทางที่เปิด `Swal.fire` แบบมี icon
  (jsdom ไม่มี `window.matchMedia`) จึงแยก `buildImportPreviewHtml()`/`applyChangePlan()` ออกมาให้ทดสอบได้

### เตือนค่าที่อาจผิดปกติตอนบันทึกผลงาน (เพิ่ม 11 ต.ค. 2569)
- `frontend/src/app/shared/anomaly.ts` `detectAnomaly(value, { others, prevSame, prevAll, target })` — สถิติอย่างง่าย ไม่ใช้ AI, **เตือนเท่านั้น ไม่ห้ามบันทึก**
  - ลำดับอ้างอิง (ใช้ชุดแรกที่มี): เดือนอื่นของแถวเดียวกัน → ปีงบที่แล้ว (เดือนเดียวกัน → ค่ากลางทั้งปี) → เป้าหมาย (เกิน 10 เท่า)
  - เทียบเดือนอื่น: เตือนเมื่อค่านั้นต่างจากเดือนอื่น **เกินครึ่ง** ≥ 5 เท่า (`ANOMALY_RATIO`) — ⚠️ **ห้ามเปลี่ยนกลับไปเทียบค่ากลางของเดือนอื่นตรงๆ**:
    แถวที่มีค่าน้อย (85, 88, 850) ค่ากลางของ "เดือนอื่น" ของค่าปกติถูกค่าผิดดึงไป → 85/88 ถูกเตือนไปด้วย (พบจริงตอนทดสอบหน้าจอ)
  - ไม่เตือน: ค่าว่าง/ข้อความ ("รอดำเนินการ"), ค่า 0, ค่าเล็กทั้งคู่ (< 10) | ค่าติดลบเตือนเสมอ | เกณฑ์ตั้งสูงโดยเจตนา (เตือนบ่อย = ผู้ใช้เลิกสนใจ)
- Dashboard: `refreshAnomalies(item)` เรียกท้าย `onValueChange()` — ตรวจ**เฉพาะช่องที่ต่างจาก `_original`** (ไม่เตือนค่าเดิมย้อนหลัง) เก็บใน
  `item._anomaly[month]` (ล้างใน `toggleEditMode`/`resetData`/แก้ไขรายข้อ), `anomalyCount`/`anomalyList` ใช้กับแถบเครื่องมือและกล่องสีแดง
  ในหน้ายืนยันของ `saveKpiData()`
- ข้อมูลปีงบที่แล้ว: `GET /kpi-summary/prev-year-months?year_bh=&hospcodes=` (อ่านอย่างเดียว, ขอบเขต `chartScopeClauses()` เดียวกับรายงาน, จาก
  `kpi_summary` ปี `year_bh - 1`) โหลดใน `loadPrevYearMonths()` ตอนเข้าโหมดแก้ไข → `prevYearMonths` (Map key = `itemKey`) — ข้อมูลมาถึงทีหลัง
  จะตรวจแถวที่แก้ไปแล้วซ้ำให้เอง
- Test: `shared/anomaly.spec.ts`, `dashboard.spec.ts`, `api/tests/prev-year-months.test.js`

### ตัวชี้วัดสะสม (is_cumulative)
- `is_cumulative` TINYINT(1) DEFAULT 0 ใน `kpi_indicators` — 1 = `last_actual` คำนวณจาก **SUM ทุกเดือนที่มีค่า
  ในปีงบ** แทน "ค่าเดือนล่าสุดที่คีย์" ปกติ — ใช้กับตัวชี้วัดนับสะสม (เช่น จำนวนราย/ครั้งสะสม)
- Toggle: checkbox ในกล่อง "เกณฑ์" ของ modal kpi-manage
- คำนวณฝั่ง client: `dashboard.ts` `onValueChange()` | ฝั่ง backend: `kpi_summary` refresh
  (`GET /public/kpi-results` ที่เคยคำนวณซ้ำถูกลบแล้ว — ไม่มี endpoint ข้อมูลผลงานแบบไม่ต้อง login อีก)
- Dashboard badge "สะสม" (violet, `fa-layer-group`) ใน col-2 ชื่อตัวชี้วัด — `getCumulativeBadge()` ใน
  `dashboard.ts` — แทนที่ข้อความแจ้งเตือน static เดิมที่เหมารวมทุกแถวโดยไม่ตรงกับความจริงเสมอไป

### สูตรคำนวณผลงานเฉพาะตัวชี้วัด (result_formula)
- `kpi_indicators.result_formula` VARCHAR(500) NULL — มีค่า = "ผลงาน" (last_actual / export `result`) คำนวณตามสูตร
  **มีลำดับเหนือ `is_cumulative`** | NULL/ว่าง = วิธีเดิมทุกอย่าง (ไม่กระทบตัวชี้วัดเดิม) — ร้อยละ/ผ่านเกณฑ์ยังคิด
  `ผลงาน ÷ เป้าหมาย` เหมือนเดิม (สูตรคำนวณ "ผลงาน" เท่านั้น ไม่ใช่ร้อยละ — ผู้ใช้เลือกแบบนี้)
- **ค่าฐาน `base` (24 ต.ค. 2569):** ค่าต่อคู่ ตัวชี้วัด × หน่วยบริการ × ปีงบ ในตาราง `kpi_base_values` (UNIQUE, FK ตัวชี้วัด CASCADE) — `evaluateFormula(formula, months, target, prev, base)`
  (อาร์กิวเมนต์ที่ 5; ไม่ส่ง = ไม่มีค่า สูตรเดิมไม่กระทบ) + `usesBase()` ทั้ง 2 สำเนา — backend โหลดด้วย `loadBaseValues()`/`baseKey()` เฉพาะสูตรที่ใช้ base ทุกจุดที่คำนวณสูตร
  (`GET /kpi-results` แนบ `row.base_value`, `applyFormulaToSummary()`, `performKpiExport` + `checkKpiChanges`) — บันทึกผ่าน `/update-kpi` โหมดปกติเท่านั้น: แถวที่มีฟิลด์ `base_value`
  → UPSERT ใน transaction เดียวกัน (ล็อคตรวจแล้ว, สิทธิ์ `can_edit_target`, ว่าง = ลบ, ไม่ส่งฟิลด์ = ไม่เปลี่ยน) — dashboard: ช่อง "ฐาน" ใต้เป้าหมาย (`usesBaseItem`/`isBaseChanged`),
  Excel คอลัมน์ "ค่าฐาน" (`buildTemplateAoa(items, { withBase })`, นำเข้าเฉพาะแถวที่ backend แนบ `base_value`) — ตัวอย่างจริง: ตัวชี้วัดการจมน้ำ `(base - SUM(ALL)) / base * 100`
  เป้าหมาย 30 ≥ (ทดสอบ 33 หน่วยบริการตรงตารางผู้ใช้ทุกตัวเลข) — Test: `api/tests/base-value.test.js`, fixture สูตร (เคส base), `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569 — ผู้ใช้เลือก: ตั้งแยก 2 ตัวเลือก, ผ่านเกณฑ์ = ร้อยละที่กรอก ≥ 100, รายเดือนยังกรอกได้แต่ไม่นำมาคำนวณ, ยังไม่กรอก = ว่าง):**
  `kpi_indicators.result_manual` / `pct_manual` TINYINT (kpi-manage: "วิธีคิดผลงาน" = `'manual'` ใน `resultMethodOf()`/`applyResultMethod()` + checkbox `#indicator-pct-manual`
  — กรอกร้อยละเองแล้วส่ง `pct_formula = null`) — ค่าที่กรอกต่อคู่เก็บ `kpi_base_values` var_key `'__result'` / `'__pct'` (ขึ้นต้น "_" ไม่ชนชื่อที่ผู้ใช้ตั้ง) — `services/manual-result.js`
  | `/update-kpi` รับ `manual_result`/`manual_pct` (เฉพาะตัวชี้วัดที่ตั้งกรอกเอง, สิทธิ์ `can_edit_actual` ไม่มี = 403, ร้อยละไม่ใช่ตัวเลข = 400, ว่าง = ลบ)
  | `GET /kpi-results` แนบ `manual_result`/`manual_pct` + `last_actual` = ผลงานที่กรอก | `kpi_summary.manual_pct` (NULL = คำนวณร้อยละเอง, '' = กรอกเองแต่ยังไม่กรอก) เขียนโดย
  `applyManualToSummary()` **หลัง** `applyFormulaToSummary()` ทุกจุด (refreshSummaryPairs + finalize) และสร้างแถวให้คู่ที่มีแต่ค่าที่กรอกเอง
  | **SQL นับผ่าน: `targetHasSql(t, cond, 's.manual_pct')` / `targetPassSql(a, t, cond, 's.manual_pct')` ทุกจุดที่อ่าน kpi_summary** (endpoint ใหม่ต้องส่งคอลัมน์นี้ด้วย),
  กราฟรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดกรอกเอง | Export (`performKpiExport`/`checkKpiChanges` ตรงกัน) result = ผลงานที่กรอก | dashboard: ช่องกรอกในคอลัมน์ col-7/col-8
  (`canEditManual()`, มือถือด้วย), `calcPercent`/`isTargetMet`/`pctText`, หน้ายืนยัน + `manualPayload()`, ป้าย "กรอกเอง", Excel คอลัมน์ "ผลงานล่าสุด/ร้อยละ (กรอกเอง)"
  — Test: `api/tests/manual-result.test.js`, `shared/manual-result.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- **เป้าหมายรายเดือน (29 ต.ค. 2569 — ผู้ใช้เลือก: "ล่าสุด" = เป้าเดือนเดียวกับผลงานล่าสุด, "สะสม" = รวมเป้าถึงเดือนของผลงานล่าสุด, 2 ช่องในแต่ละเดือน):**
  `kpi_indicators.target_monthly` VARCHAR(20) = `'latest'` | `'cumulative'` | NULL (เป้าหมายเดียวทั้งปี — วิธีเดิม) — เป้าแต่ละเดือน = `kpi_results.target_value` ของเดือนนั้น (โครงสร้างเดิมเก็บรายเดือนอยู่แล้ว
  แต่ทุกจุดเขียนค่าเดียวกันทุกเดือนและอ่านด้วย MAX) | **กฎกลาง `aggregateMonthlyTarget(mode, actuals, targets)` ใน `api/kpi-target.js` = `shared/kpi-target.ts`** (+ fixture `monthly` ใน target-cases ทั้ง 2 ไฟล์)
  — "เดือนของผลงานล่าสุด" = เดือนสุดท้ายที่ผลงานไม่ว่าง (0 นับ) ยังไม่มีผลงาน = เดือนสุดท้ายที่มีเป้า | latest: เดือนนั้นว่าง = เดือนก่อนหน้าที่มีเป้า | cumulative: ข้ามค่าที่ไม่ใช่ตัวเลข ปัด 2 ตำแหน่ง
  | `GET /kpi-results` แนบ `t_<เดือน>` (เฉพาะตัวชี้วัดที่ตั้ง) + `target_value` = เป้าหมายรวม (ก่อนคำนวณสูตร) | `/update-kpi` โหมดปกติรับ `t_<เดือน>` เฉพาะตัวชี้วัดที่ตั้ง —
  **แถวที่ไม่ส่ง t_* = คงเป้ารายเดือนเดิมจากฐานข้อมูล** (กันแก้เป้าหมายรายข้อ/หน้าจออื่นเขียนเป้าหมายรวมทับทุกเดือน — มี test), ไม่มีสิทธิ์เป้าหมาย = คงค่าเดิม, มีเป้า (≠ 0) เดือนใดก็ได้ = บันทึกครบ 12 เดือน
  | `services/monthly-target.js` `applyMonthlyTargetToSummary()` เขียน `kpi_summary.target_value` = เป้าหมายรวม **ก่อน** applyFormulaToSummary และอีกครั้งหลัง applyManualToSummary (refreshSummaryPairs + finalize)
  | Export (`exportTargetOf()` ใน performKpiExport/checkKpiChanges) target = เป้าหมายรวม | กราฟร้อยละรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดนี้ | PUT ที่เปลี่ยนโหมด → คำนวณตารางสรุปใหม่
  | dashboard: `isMonthlyTarget()`, ช่อง "เป้า" ในช่องเดือน (`canShowMonthTargetInput()` = เงื่อนไขเดียวกับช่องเป้าหมาย), คอลัมน์เป้าหมายแก้ตรงไม่ได้, `onValueChange()` คำนวณเป้าหมายรวมใหม่,
  `monthTargetPayload()` ส่งครบ 12 เดือน (บันทึกรวม/รายข้อ/แก้เป้าหมาย) | kpi-manage: `#indicator-target-monthly` | Excel: คอลัมน์ `monthTargetHeader()` "เป้าหมาย ต.ค." … (แถวรายเดือนไม่นำเข้า "เป้าหมาย")
  — ไม่ครอบคลุม: โหมด `use_sub_indicator_export`, `prev_target` ในสูตร (ยังเป็น MAX ของปีที่แล้ว) — Test: `api/tests/monthly-target.test.js`, `kpi-target.test.js`, `shared/kpi-target.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **วัดผลรายไตรมาส (10 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลตั้งต่อตัวชี้วัด, บันทึกรายไตรมาสเก็บที่เดือนสุดท้ายของไตรมาส, บันทึกรายเดือนให้เลือกค่าไตรมาส รวม/เดือนสุดท้าย/เฉลี่ย, ส่งออกคง m10–m09):**
  `kpi_indicators.quarter_mode` VARCHAR(20) = `'quarter'` (บันทึกรายไตรมาส ธ.ค./มี.ค./มิ.ย./ก.ย.) | `'month_sum'`/`'month_last'`/`'month_avg'` (บันทึกรายเดือน) | NULL = รายเดือน (เดิม) — ไม่มีตารางใหม่ ข้อมูลยังเป็น kpi_results รายเดือน
  | กฎกลางใน `kpi-formula` 2 สำเนา: `normalizeQuarterMode`, `quarterValues(mode, months)` (ค่า 4 ไตรมาส), `isQuarterEntryMonth(mode, month)`, `quarterResultFormula(mode)` + **ฟังก์ชันสูตร `LASTQ(SUM|AVG|LAST)`** = ค่าไตรมาสล่าสุดที่มีข้อมูล (fixture formula-cases ทั้ง 2 ไฟล์)
  — **ผลงานของตัวชี้วัดรายไตรมาสที่บันทึกรายเดือน = result_formula `LASTQ(SUM|AVG)`** (kpi-manage `setQuarterMode()` ตั้งให้เมื่อวิธีคิดผลงานเป็น "ค่าเดือนล่าสุด"/"ค่าไตรมาสล่าสุด" — วิธีอื่นคงไว้) จึงใช้เส้นทางสูตรเดิมทุกจุด (kpi-results, summary, export, forecast) ไม่ต้องแก้แยก;
  'quarter'/'month_last' ใช้ผลงานล่าสุดแบบเดิม | `/update-kpi` โหมดปกติ: 'quarter' + ค่าใหม่ (ไม่ว่าง ≠ ค่าเดิม) ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY` ทั้งคำขอ (ค่าเดิมก่อนเปลี่ยนโหมด ส่งกลับ/ล้างได้)
  | POST/PUT `/indicators` ผ่าน `saveHierarchyFields()` (ไม่ส่ง = ไม่เปลี่ยน) | forecast: 'quarter' = ไม่ตรวจขาดการรายงาน | dashboard: `isQuarterOffMonth()` ปิดช่องเดือนกลางไตรมาส (ตาราง + มือถือ + Excel ผ่าน `EditPerms.cellLocked` นับ noPerm),
  `quarterCellText()` "ไตรมาส N[: ค่า]" ใต้เดือนสุดท้ายของไตรมาส, ป้าย `quarterBadgeText()` | kpi-manage: กล่อง `#indicator-quarter-mode` (period/entry/agg ↔ `quarterModeParts()`/`quarterModeFrom()`), วิธีคิดผลงาน 'quarter' (`RESULT_METHODS_QUARTER`)
  | **ข้อย่อย/กิจกรรม (11 พ.ย. 2569 — ใช้รอบการวัดผลของตัวชี้วัดหลัก ไม่มีคอลัมน์แยก):** 'quarter' → `/hierarchy-results/save` และ `/sub-results/upsert` ค่าใหม่ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY`
  (save = ทั้งคำขอ), `GET /hierarchy-results` แนบ `quarter_mode` | dashboard: แถวลูก `canEditHierCell()` / `hierQuarterText()` / `hierLastValue(row, item)` (month_sum/avg = ค่าไตรมาสล่าสุด), หน้าต่างบันทึกผลงานย่อย `isSubQuarterOff()` / `subQuarterText()` /
  `subLastRaw()` (`subResultContext.quarter_mode`), Excel ข้อย่อย `planSubImport` นับ `offQuarter` | **kpi-setup:** `GET /kpi-template` คืน `quarter_mode`, `isQuarterOff()` ช่องเดือนกลางไตรมาส = ค่าว่าง (ไม่ใช่ 0) + `quarterText()`
  — **`/update-kpi` โหมด setup_* ล้างเดือนกลางไตรมาสของตัวชี้วัด 'quarter' เป็นค่าว่างเสมอ** (kpi-setup เดิมส่ง 0 ทุกเดือน → ผลงานล่าสุด = 0 ของ ก.ย.)
  | **kpi-setup เลือกหลายหน่วยบริการ (22 พ.ย. 2569):** `selectedHospitals` (Set, คงไว้เมื่อเปลี่ยนโซน/อำเภอ) + หน้าต่างเลือก `#setup-hos-panel` (`refreshPicker()` คำนวณ `pickerList` ไม่ใช่ getter) — 1 แห่ง = เดิม (เขียนทับ/เพิ่มเฉพาะที่ยังไม่มี),
    หลายแห่ง = setup_insert_new เท่านั้น `buildSetupBatches()` ชุดละ `SETUP_UNITS_PER_REQUEST` 30 แห่ง แถวระบุ hospcode | Test: `kpi-setup.spec.ts`
  | **กราฟร้อยละรายเดือน (11 พ.ย. 2569):** `routes/reports.js` `_cNormal` ไม่รวมตัวชี้วัดที่ตั้ง quarter_mode, `_cQuarter` (ไม่มีสูตร หรือสูตร LASTQ(SUM|AVG|LAST) เท่านั้น — สูตรอื่นยังไม่นับ)
  นับเฉพาะเดือนสุดท้ายของไตรมาส ด้วย `chartQuarterValueSql()` (กติกาเดียวกับ `quarterValues()`: quarter = ค่าเดือนสุดท้าย, sum, avg ของเดือนที่มีค่า, last = ค่าล่าสุดในไตรมาส) — อ่าน i.quarter_mode ตอนคิวรี ไม่ต้อง refresh summary
  | **ตาราง `_items`:** `itemResult(vals, isCum, quarterMode)` month_sum/month_avg = ค่าไตรมาสล่าสุด (กิจกรรมแบบ check ไม่ใช้, สะสมมาก่อน) — performKpiExport/checkKpiChanges SELECT quarter_mode
  — Test: `api/tests/quarter-mode.test.js`, `kpi-formula.test.js`, `shared/kpi-formula.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`, `kpi-sub-excel.spec.ts`, `kpi-setup.spec.ts`
- **ค่าเพิ่มเติมที่ตั้งชื่อเอง + สูตรร้อยละ (25 ต.ค. 2569):** `kpi_indicators.custom_vars` TEXT = JSON `[{key,label}]` (≤ 10, `isValidVarKey()`: a-z ตามด้วย a-z0-9_ ≤ 20 ตัว ห้ามชนชื่อในตัว/`result`/`prev_*`/`m\d+`/ชื่อของ Object.prototype)
  ค่าต่อคู่เก็บ `kpi_base_values` คอลัมน์ `var_key` (UNIQUE indicator+year+hospcode+var_key; base = var_key 'base') — `evaluateFormula(…, prev, vars)` อาร์กิวเมนต์ที่ 5 เป็น object `{base, pop, …}` (ค่าเดี่ยว = base แบบเดิม)
  ตัวแปรอ่านแบบ own-property เท่านั้น — **`validateFormula(f, customKeys, extra)` ต้องส่งชื่อที่ประกาศเสมอ** (ไม่ส่ง = ใช้ได้แค่ base) ทั้ง backend (`formulaOk(ind, f)`, `varKeysOf()`) และ dashboard
  (เคยพลาด: dashboard ไม่ส่งชื่อ → สูตรที่ใช้ pop ถูกมองว่าผิดแล้วไม่คำนวณ — จับได้ใน spec) | แถว `GET /kpi-results` มี `cv_<key>` (+ `base_value`), `custom_vars`, `pct_formula` — `/update-kpi` รับ `cv_<key>`/`base_value`
  เฉพาะชื่อที่ประกาศ + base | `pct_formula` VARCHAR(500) = สูตรร้อยละ (ตัวแปรเพิ่ม `result`) — **ใช้เฉพาะตัวเลขคอลัมน์ร้อยละฝั่ง frontend** (`shared/custom-vars.ts` `evaluatePct()`),
  ผ่าน/ไม่ผ่านไม่เปลี่ยน (ผู้ใช้เลือก) — ทดลองสูตรร้อยละใน kpi-manage: สูตรอ้างค่ารายเดือน/ปีงบที่แล้ว (`pctUsesMonths`/`pctUsesPrev`) และไม่มีสูตรผลงาน = แสดงช่องรายเดือน `#pct-test-months` (13 พ.ย. 2569 — เดิมได้ "ว่าง" เสมอ) — POST/PUT `/indicators` ตรวจ custom_vars/สูตร/สูตรร้อยละ → 400 (PUT ไม่ส่ง = ใช้ค่าเดิม) — Excel คอลัมน์ `"label [key]"` (`customVarHeader()`)
  — Test: `api/tests/custom-vars.test.js`, fixture สูตร (vars/allowed/allowExtra), `shared/custom-vars.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- ภาษาสูตร: ตัวแปร `m10…m09` (`m1`–`m9` ย่อได้) + `target` + `base` + ค่าเพิ่มเติม (+ `result` เฉพาะสูตรร้อยละ), ฟังก์ชัน `SUM AVG MAX MIN COUNT LAST` (อาร์กิวเมนต์ = รายการเดือน
  หรือ `ALL`) + `LASTQ(SUM|AVG|LAST)` (ค่าไตรมาสล่าสุด), `+ - * /` วงเล็บ ตัวเลข — ค่าว่าง/ข้อความ = ไม่มีค่า (ฟังก์ชันข้าม, อ้างตรงในนิพจน์ → null), หารศูนย์ → null,
  ผลปัด 2 ตำแหน่งเป็น string
- **ข้อมูลปีงบที่แล้ว (เพิ่ม 8 ต.ค. 2569):** `prev_m10…prev_m09`, `prev_target`, `prev_result`, `PREV_ALL` (ในฟังก์ชัน, ผสมเดือนปีนี้ได้
  เช่น `SUM(m10, prev_m10)`) — `evaluateFormula(formula, months, target, prev)` โดย prev = `{ months, target, result }` ของคู่
  ตัวชี้วัด×หน่วยบริการเดียวกันปี `year_bh - 1` โหลดด้วย `loadPrevYearData()` (server.js) **เฉพาะสูตรที่ `usesPrevYear()` เป็นจริง**
  - `prev_result` = ผลงานปีที่แล้ว **แบบพื้นฐาน** (ค่าเดือนล่าสุดที่บันทึก หรือผลรวมถ้า is_cumulative) คำนวณจาก `kpi_results` ตรงๆ
    — ⚠️ **ห้ามเปลี่ยนไปใช้ `kpi_summary.last_actual` ของปีที่แล้ว**: สูตรที่อ้างปีที่แล้วเอง (เช่น อัตราเพิ่มขึ้น) จะต้องย้อนปีก่อนหน้า
    เป็นทอดๆ → ปีแรกว่างแล้วลามว่างทุกปี + หน้าบันทึกผลงานกับ summary ไม่ตรงกัน (ลองแล้วพังจริงตอนพัฒนา)
  - `GET /kpi-results` แนบ `row.prev_year` ให้ frontend (dashboard ส่งต่อเข้า `evaluateFormula` ตอนแก้ไขค่า + แสดงใน tooltip badge "สูตร")
  - `refreshKpiSummaryForIndicatorYears()` คำนวณสูตรของปี Y+1 ใหม่ด้วยเสมอเมื่อปี Y ถูก refresh (ตัวชี้วัดที่สูตรอ้างปีที่แล้ว)
  - Test: `api/tests/prev-year-formula.test.js` + fixture ร่วม (เคส `prev`)
- **Evaluator 2 สำเนาที่ต้องตรงกันทุกบรรทัด:** `api/kpi-formula.js` (CommonJS) + `frontend/src/app/shared/kpi-formula.ts` —
  parser เขียนเอง **ห้ามใช้ `eval`/`new Function` เด็ดขาด** (สูตรมาจากผู้ใช้) — fixture ร่วม
  `api/tests/fixtures/formula-cases.json` = `frontend/src/app/shared/kpi-formula.cases.json` (jest บังคับให้ไฟล์ตรงกันทุกตัวอักษร)
  แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสใน fixture ทั้ง 2 ไฟล์
- จุดที่ใช้สูตร (ทุกจุดที่เคยมี branch `is_cumulative`): `GET /kpi-results`, `performKpiExport` + `checkKpiChanges` (ต้องตรงกัน),
  kpi_summary ผ่าน `applyFormulaToSummary()` (เรียกท้าย `/refresh-summary/finalize` และ `refreshKpiSummaryForIndicatorYears()`
  หลัง UPDATE SQL เดิม — สูตรคำนวณใน SQL ไม่ได้), dashboard `onValueChange()` + `applySubSummaryToKpiData()`
- POST/PUT `/indicators` ชื่อตัวชี้วัดว่าง = 400 `NAME_REQUIRED` (22 พ.ย. 2569 — PUT เขียนชื่อทุกครั้ง: ไม่ส่งชื่อ = ชื่อหาย)
- `/indicators` POST/PUT/bulk-import ตรวจสูตรด้วย `parseFormulaInput()` → **400 ถ้าผิด** (ห้ามบันทึกสูตรที่คำนวณไม่ได้) —
  PUT ที่สูตร/สะสมเปลี่ยน → `refreshKpiSummaryForIndicatorYears()` ของตัวชี้วัดนั้นทุกปีที่มีใน kpi_summary ทันที
- ไม่ใช้กับ: คอลัมน์ข้อย่อยในโหมด `use_sub_indicator_export`, kpi-setup (แสดงผลรวม 12 เดือนตามออกแบบเดิม)
- UI: กล่องสีม่วงในกล่อง "เกณฑ์" ของ modal kpi-manage (ปุ่มแทรก, ตรวจสูตรทันที, ทดลองคำนวณ, มีสูตร → checkbox สะสม disabled)
  — dashboard badge "สูตร" (fuchsia, `fa-calculator`, tooltip = สูตร) ผ่าน `getCumulativeBadge()` (คืน `icon` แล้ว)
- Tests: `api/tests/kpi-formula.test.js` (unit), `api/tests/result-formula.test.js` (integration — รอ migration ด้วย
  `waitForColumn` เพราะ ALTER อยู่ท้าย chain startup), `frontend/src/app/shared/kpi-formula.spec.ts`, `dashboard.spec.ts`

### โซนของหน่วยบริการ (chospital.zone — เพิ่ม 30 ต.ค. 2569)
- `chospital.zone` VARCHAR(10) รหัส 1–99 (`isZoneCode()` ใน core/zones.js — เดิม VARCHAR(1) '1'–'6') กำหนดตามอำเภอ (ทุกหน่วยบริการในอำเภอเดียวกันอยู่โซนเดียวกัน)
  — `DISTRICT_ZONES` ใน `api/core/zones.js` = **ค่า seed ครั้งแรกเท่านั้น** (backfill chospital.zone ที่ว่าง + seed ตาราง zones/district_zones) ห้ามแก้เพื่อย้ายโซน
- **หน้าจัดการโซน (9 พ.ย. 2569 — ผู้ใช้สั่ง: ตั้งชื่อโซน + เพิ่มโซนเกิน 6):** ตาราง `zones` (code, name, sort_order) + `district_zones` (distid → zone_code) — `services/zones.js`
  `loadZoneData()` (แคช 1 นาที, `invalidateZoneCache()`), `zoneOfDistrictDb()` = ค่าตั้งต้นโซนของ POST/PUT `/hospitals` (ส่งโซนที่ไม่มีในตาราง zones = 400), `districtZoneMap()` ใช้ใน services/forecast.js + chart-stats
  | `GET /zones` (ทุก role — ชื่อ/จำนวน), `GET|PUT /zones/districts` + `POST /zones` + `PUT /zones/:code` (requireAction kpi-manage add/edit), `DELETE /zones/:code` (isSuperAdmin เฉพาะโซนว่าง)
  — **ย้ายอำเภอ = UPSERT district_zones + UPDATE chospital.zone ทุกแห่งในอำเภอใน transaction** (log ZONE_DISTRICT_UPDATE) | `GET /districts` zone = district_zones ก่อน MAX(chospital.zone)
  | Frontend: แท็บที่ 6 "โซน" ในหน้าจัดการตัวชี้วัด (`shared/zone-manager.ts`), `zoneLabel()` = "โซน N · ชื่อ" จาก `setZoneNames()` ที่ `HospitalZoneService` โหลดตอนเข้าระบบ (layout) — **ตัวเลือก/ป้ายโซนเดี่ยวใช้ `zoneLabel()` เสมอ** (สรุปหลายโซนแบบย่อ "โซน 1, 3" ใน dashboard เรียงแบบตัวเลข)
  — Test: `api/tests/zone-manage.test.js`, `shared/zone-manager.spec.ts`, `shared/zone.spec.ts`
- `GET /hospitals` คืน `zone`, `GET /districts` คืน `zone` ของอำเภอ, `/report/chart-stats` คืน `options.zones` + `zone` ในแต่ละอำเภอ
- พารามิเตอร์ `zone` (คั่นด้วยจุลภาคได้) ผ่าน `addZoneFilter(clauses, params, col, req.query.zone, kind)` — subquery กับ chospital (ไม่ JOIN ตรง: คนละ collation)
  ค่าผิดทั้งหมด = ไม่มีข้อมูล (`1 = 0`) — ใช้ใน `/kpi-results` (`h.zone`), `/report/by-indicator|by-hospital|by-district|by-year|chart-stats` (s.distid),
  `/report/recording-status*` + `/report/by-dept-summary*` (r.hospcode) — **endpoint ใหม่ที่รับ hostype/distid ต้องรับ zone ด้วย**
- Frontend: `shared/zone.ts` (`zoneOptions`/`zoneLabel`/`inZone`) — ตัวกรองโซนอยู่ก่อนอำเภอและกรองรายการอำเภอ/หน่วยบริการ (cascade) ใน dashboard (+ หน้าต่างเพิ่มตัวชี้วัด:
  เลือกแค่โซน = ปลายทางทุกอำเภอในโซน `addKpiTargetDistricts()`), chart, report, kpi-setup, kpi-manage แท็บหน่วยบริการ (คอลัมน์ + ช่องแก้ไขโซนใน modal), user-management
- **ป้ายโซนต่อท้ายชื่อหน่วยบริการ:** `<app-zone-badge [hospcode]="x.hospcode">` (`shared/zone-badge.ts`) — `HospitalZoneService` โหลด `GET /hospital-zones` (รหัส → โซน ทุกแห่ง)
  ครั้งเดียวต่อการเข้าใช้แล้วแชร์ทุกป้าย (ระบุ `[zone]` ตรงได้) — ใช้แล้วใน dashboard, report, user-management, online-users, notifications, kpi-results-manage,
  kpi-manage (ตารางเทียบ KHD), layout (โปรไฟล์) — `<option>` ใส่ข้อความ `· โซน N` จาก `h.zone` ของ /hospitals (และ /public/hospitals ในหน้าลงทะเบียน)
  — **หน้าใหม่ที่แสดงชื่อหน่วยบริการต้องใส่ป้ายนี้ต่อท้ายเสมอ**
- Test: `api/tests/zone-filter.test.js`, `shared/zone.spec.ts`, `shared/zone-badge.spec.ts`, `dashboard.spec.ts`

### วิดีโอคู่มือแยกตามสิทธิ์ (18 พ.ย. 2569 — ผู้ใช้สั่ง: ทุกหน้า ภาษาไทย เก็บแยกโฟลเดอร์ ลิงก์ในคู่มือแต่ละหัวข้อ)
- เครื่องมือ `tools/video-guide/` (README.md): Playwright ถ่ายหน้าจอจริงบน**ฐานทดสอบ** (backend :3710 `start-backend.js` + ng serve :4520, บัญชี `test_vg_<สิทธิ์>` + ผลงานสังเคราะห์จาก `setup-data.js up`) + เสียงบรรยาย Edge Neural (`msedge-tts`) + คำบรรยาย/เคอร์เซอร์/กรอบเน้นที่ฉีดเข้าหน้า (`lib/overlay.js` — เบลอช่องกรอกที่ดูเหมือนรหัสลับ/อีเมล) → ffmpeg-static รวมเป็น MP4
  — ผลลัพธ์ `videos/<สิทธิ์>/<id หัวข้อ>.mp4` (+ `public/` = overview/register/login ใช้ร่วม) + `videos/manifest.json` — **โฟลเดอร์ videos/ ไม่อยู่ใน git** (gitignore) nginx เสิร์ฟ `/khupskpi/videos/` จาก volume `./videos:/usr/share/nginx/videos:ro` (docker-compose frontend)
  — **ตอนพัฒนา:** `ng serve` (:4500) เสิร์ฟ `../videos` ผ่าน build configuration `devVideos` ใน angular.json (`kpi-web:build:development,devVideos` — แก้แล้วต้องเริ่ม ng serve ใหม่; ไม่มีโฟลเดอร์ = ไม่แสดงปุ่ม ไม่ error; production build/`ng test` ไม่รวมวิดีโอ)
  — สคริปต์รายหัวข้อ `scripts/*.js` (id = id ใน help.ts sections) | ผู้นำเสนอ "น้องคิดดี" ภาพเคลื่อนไหว (19 พ.ย. 2569 — `build-mascot.js` ตัดจาก korat-d.png + `lib/overlay.js` ปากขยับตามเสียง) | เสียง: `th-TH-NiwatNeural` ไม่แปลง (ผู้ใช้ฟังเสียงเด็กที่แปลงแล้วไม่ใช้; เสียงหญิงไทยของบริการใช้ไม่ได้)
  — **ซ่อนผู้ช่วยน้องคิดดีของระบบระหว่างถ่าย** (lib/engine.js init script ตั้ง localStorage `kpi_mascot_assistant_off[_<id>]` — เดิมผู้ช่วยทักทายเมื่อเข้าหน้า กล่องคำพูดบังตาราง มีตัวละคร 2 ตัว) | `setup-data.js` มีคู่ที่อนุมัติทั้งปีแบบเดิม 1 คู่ (ตัวชี้วัดแรก × 23839) ใช้แสดงปลดล็อคเดือน
  — **เสียงตรงภาพ (27 พ.ย. 2569):** engine สลับสีจุดสัญญาณ 4×4 px มุมซ้ายบนก่อนทุกคำบรรยาย แล้ววางเสียงตามเฟรมที่ตรวจพบในวิดีโอดิบ (`detectMarkFlips()`) — **ห้ามกลับไปวางเสียงตามเวลานาฬิกา** (ภาพ Playwright ยืดเมื่อหน้าหนัก — charts เลื่อน ~6 วินาที) | ความคืบหน้า `node progress.js <log> --watch`
  — **กรอบเน้นต้องไม่อยู่หลังภาพที่ค้าง:** `reveal()` ใน lib/engine.js ตรวจ elementFromPoint ก่อนวาดทุกครั้ง (ปิดกล่องข้อความ/หน้าต่างที่บัง, เลื่อนพ้นคอลัมน์/แถบที่ตรึง) ไม่สำเร็จ = `⚠ ถูกบัง` ต้องถ่ายใหม่
  — ⚠️ **block-net.js เดิมรั่ว** (`net.connect()` ส่ง array) — SMTP ของ .env.test ส่งอีเมลแจ้งเข้าสู่ระบบของ test_vg_* ถึง @example.test ได้ (19 พ.ย. 2569) แก้แล้ว + start-backend ตั้ง SMTP/KHD เป็นค่าปลอม
  — ⚠️ **ห้ามแก้ไฟล์ใน frontend/src ระหว่างถ่าย** (ng serve คอมไพล์ใหม่ — คอมไพล์ไม่ผ่าน = error overlay ทับวิดีโอ; engine ตรวจ overlay แล้วโยน error) | อย่ารัน `npm test` ของ api ระหว่างถ่าย (ลบผู้ใช้ test_*)
- หน้าคู่มือ: `shared/help-video.ts` (`HelpVideoService` อ่าน manifest อิง base href — ไม่มีไฟล์/404 = ไม่แสดงปุ่ม, `findHelpVideo()` ของสิทธิ์ก่อนแล้ว public, `safeVideoFile()` รับเฉพาะ `<สิทธิ์>/<หัวข้อ>.mp4`)
  — `<app-help-video section="<id>" [role]="videoRole">` ใต้ `<section id="section-<id>">` 24 หัวข้อ (24. ศูนย์งานผู้ดูแล = `scripts/work-center.js` ผู้ดูแล 5 สิทธิ์ — 22 พ.ย. 2569) + `<app-help-video-list>` ด้านบน (super_admin เลือกดูของสิทธิ์อื่น) — **หัวข้อคู่มือใหม่ที่มีวิดีโอต้องใส่ app-help-video** | Test: `shared/help-video.spec.ts`

### ผู้ช่วย AI (เริ่ม 7 พ.ย. 2569 — ผู้ใช้สั่ง: ทำตามลำดับ สรุปรายงาน → ช่วยเขียนสูตร → เสนอจับคู่ KHD → ผู้ช่วยคู่มือ → คุณภาพข้อมูล ทีละฟีเจอร์)
- **หลักการ (ห้ามเปลี่ยน):** AI สรุป/เสนอแนะเท่านั้น — ห้ามให้ AI บันทึก `kpi_results`, อนุมัติ, ส่ง KHD หรือปรับเกณฑ์เอง ผลลัพธ์ต้องผ่านด่านเดิม (validateFormula/saveKhdMap/saveKpiData)
  | ส่งเฉพาะตัวเลขรวม/ชื่อตัวชี้วัด/ข้อความคู่มือตามขอบเขต role ของผู้เรียก — **ห้ามส่ง users/cid/login/รหัสหน่วยบริการรายแถวเข้า prompt** | แสดงผลเป็นข้อความล้วน (ห้าม innerHTML) + ป้าย "ข้อความจาก AI — โปรดตรวจสอบ"
- `services/ai.js` `callLlm({ feature, userId, system, prompt, maxTokens, test })` — ผู้ให้บริการ (ผู้ใช้เลือกให้รองรับทั้งหมด): `anthropic` = **`@anthropic-ai/sdk`** (`client.beta.messages.create`,
  ค่าตั้งต้น `claude-opus-5-5`, effort low, `fallbacks: 'default'` เฉพาะรุ่นที่รองรับ, ไม่ส่ง temperature, `stop_reason: refusal` = 422) | `openai` = OpenAI-compatible `/chat/completions` ด้วย fetch
  (preset 10 ราย + Ollama + กำหนดเอง ใน `shared/ai-settings-card.ts` `AI_PRESETS` — 13 พ.ย. 2569: Claude, OpenAI, Gemini, xAI, DeepSeek, Mistral, Groq, OpenRouter, Together, Cerebras;
  `free` 'all' = โควตาฟรีทุกรุ่น | 'some' = บางรุ่นฟรี (ราคา 0 จาก /models) | 'none' — ตัวกรอง "เฉพาะที่ใช้ฟรีได้" `setFreeOnly()` กรองทั้งผู้ให้บริการ (`visiblePresets`) และรุ่น (`filteredModels` คำนวณใน `refreshModelView()` ไม่ใช่ getter);
  backend `fetchOpenAiModels()` รุ่นฟรี = `:free`/`-Free`/pricing.prompt+completion หรือ input+output = 0, รองรับ /models ที่คืน array ตรง (Together)) — SDK ต้องใช้ **Node 20+** (`api/Dockerfile` = node:22-alpine ตั้งแต่ 7 พ.ย. 2569)
- ตั้งค่าใน `system_settings` (`ai_enabled/ai_provider/ai_base_url/ai_model/ai_daily_limit/ai_api_key_enc`) ผ่าน `GET|PUT /ai/settings` + `POST /ai/test` (isSuperAdmin, pageKey settings) เท่านั้น —
  key เข้ารหัส `bkEncrypt`, GET คืนแค่ `has_api_key`, **`GET /settings` ตัด `ai_api_key_enc` ออก** (endpoint นั้นคืนทุกแถวให้ทุก role) | `GET /ai/status` ทุก role (frontend `authService.getAiStatus()` แคช — ซ่อนปุ่ม AI เมื่อปิด)
- **ลองใหม่เมื่อผู้ให้บริการขัดข้องชั่วคราว (17 พ.ย. 2569 — production ได้ 502 / HTTP 0 ที่ /report/ai-tab-summary):** `callLlm` ลองใหม่เมื่อ `isTransientAiError()` (5xx จากผู้ให้บริการ = `upstreamError()` เก็บ `upstreamStatus`/`detail`, AI_CONNECT, AI_EMPTY)
  สูงสุด `AI_MAX_ATTEMPTS` 3 ครั้ง ภายใน `AI_TOTAL_BUDGET_MS` 50 วินาที (timeout แต่ละครั้ง = เวลาที่เหลือ — **ต้องน้อยกว่าเวลารอของ gateway หน้าระบบ** ไม่งั้นหน้าจอได้ HTTP 0/502 ของ gateway), SDK ของ Claude `maxRetries: 0` (ลองใหม่ที่ callLlm ที่เดียว)
  — 4xx/429/test ไม่ลองใหม่ | `ai_usage_logs.error_msg` = ข้อความ + "[N ครั้ง: CODE สถานะ: ข้อความจริงของผู้ให้บริการ]" (สำเร็จหลังลองใหม่ก็บันทึก) | frontend `aiErrorText(err, fallback)` (shared/ai-feature.ts) ใช้ในทุกแผง AI — Test: `ai-core.test.js` (ลองใหม่)
- **เปิด-ปิด AI รายหน้า (17 พ.ย. 2569 — ผู้ใช้สั่ง):** `AI_AREAS` ใน services/ai.js = 8 ส่วน (chart_summary, report_tab, forecast, anomaly, formula, khd_mapping, help, data_quality) แต่ละส่วนผูกชื่อ feature ของ `callLlm`
  — `system_settings.ai_features` JSON `{ ส่วน: false }` (ไม่มี key = เปิด — ค่าตั้งต้นเหมือนเดิม) → `getAiSettings().features` | ส่วนที่ปิด = 503 `AI_FEATURE_DISABLED` ที่ `callLlm` (ยกเว้น test) และก่อนอ่านแคช
  (`ensureAiArea()` ใน /report/ai-summary, /report/ai-tab-summary — ตรวจเฉพาะรายส่วน; ai-forecast/ai-quality/ai-help ตรวจปิดรวม + `assertAreaOn()` ด้วย getAiSettings ที่ชุดทดสอบ mock ได้) | `GET /ai/status` คืน `features` (ปิดรวม = ทุกส่วน false),
  `GET /ai/settings` คืน `features` + `areas` (label), `PUT /ai/settings` รับ `features` (ไม่ส่ง = คงเดิม, บางส่วน = รวมกับเดิม, key ไม่รู้จัก/ไม่ใช่ boolean = 400) | **ฟีเจอร์ AI ใหม่ต้องเพิ่มส่วนใน AI_AREAS + AiFeatureKey**
  — frontend: `shared/ai-feature.ts` `aiFeatureOn(res, key)` ใช้แทน `!!res?.enabled` ทุกจุดที่ซ่อนปุ่ม AI, กล่อง `#ai-features-box` ในการ์ดตั้งค่า | Test: `api/tests/ai-features.test.js`, `shared/ai-settings-card.spec.ts`, `shared/ai-help-box.spec.ts`
- **รายชื่อรุ่นโมเดล (ผู้ใช้ขอ 7 พ.ย. 2569: ครบทุกรุ่น + อัปเดตได้เมื่อผู้ให้บริการออกรุ่นใหม่) — ห้ามเขียนรายชื่อรุ่นตายตัว:** `POST /ai/models { provider, base_url, api_key?, refresh }`
  (isSuperAdmin, pageKey settings) → `listModels()`: Claude = SDK `client.models.list()` (ใหม่ → เก่า, `deprecated`), OpenAI-compatible = `GET {base}/models` (ตัด `models/` ของ Gemini,
  `free` จาก `:free`/ราคา 0 ของ OpenRouter, ซ่อนรุ่นที่ไม่ใช่โมเดลสนทนาด้วย `NON_CHAT_MODEL` แจ้งจำนวน `hidden`) — เก็บผลใน `system_settings.ai_models_cache` (JSON แยกตาม provider + Base URL,
  ไม่ส่งรวมใน `GET /settings`) ไม่ส่ง refresh = ผลที่เก็บไว้ | api_key ว่าง = ใช้ key ที่บันทึกไว้**เฉพาะผู้ให้บริการ/Base URL เดียวกัน** (กันส่ง key ไปผิดที่)
  | UI: ปุ่ม "อัปเดตรายชื่อรุ่นจากผู้ให้บริการ" + ค้นหา + เลือก/พิมพ์เอง (เตือนเมื่อรุ่นที่ตั้งไม่อยู่ในรายชื่อล่าสุด)
- ตาราง `ai_usage_logs` (ไม่เก็บ prompt/คำตอบ) + โควตารายวันทั้งระบบ (`ai_daily_limit`, การทดสอบไม่นับ) → 429 `AI_QUOTA`, ปิดอยู่ → 503, `aiLimiter` 10 ครั้ง/นาที/ผู้ใช้ (core/security.js)
  — **ข้อผิดพลาดจากผู้ให้บริการห้ามส่งกลับเป็น 401** (interceptor หน้าจอ) ใช้ `sendAiError()` (502/504/422/429) | `extractJson()` อ่าน JSON จากคำตอบ | `createAiCache()` แคชในหน่วยความจำ
- **ฟีเจอร์ 1 สรุปรายงาน:** `POST /report/ai-summary` (routes/reports.js, สิทธิ์หน้า charts) ใช้ `computeChartStats(user, q)` ตัวเดียวกับ `GET /report/chart-stats` → `services/ai-report.js`
  `buildSummaryInput()` (ภาพรวม/รายเดือน/อันดับบน-ล่าง 5 ของยุทธศาสตร์ หน่วยงาน อำเภอ ประเภท ตัวชี้วัด ≥ 3 คู่) แคช 1 ชม. ต่อชุดข้อมูล (`refresh` = สร้างใหม่) | UI `shared/ai-summary-panel.ts`
  ใต้การ์ดภาพรวมใน chart.html (`aiParams` เปลี่ยน = ล้างสรุป)
- **ฟีเจอร์ 1.1 วิเคราะห์และสรุปรายงานสรุปผลรายแถบ (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `POST /report/ai-tab-summary { tab, view, year_bh, dept_id, distid, hostype, zone, refresh }` (aiLimiter, prefix /report/ → charts)
  — ตัวคำนวณของ 7 เส้นทางใน routes/reports.js แยกเป็นฟังก์ชัน (`reportByIndicatorRows`/`reportByHospitalRows`/`reportByDistrictRows`/`reportByYearRows`/`recordingStatusByIndicator`/`recordingStatusByHospital`/`deptSummaryReport` —
  เนื้อหาเดิม เส้นทางเรียกฟังก์ชัน ผลรูปแบบเดิม; by-hospital เพิ่ม `hostype`) **server คำนวณใหม่ตามขอบเขตผู้เรียก ไม่รับตัวเลขจาก client** และตัดตัวกรองที่แถบไม่ใช้ (รายอำเภอ: distid, รายปี: year_bh, รายหน่วยงาน: dept_id/distid)
  → `services/ai-report-tabs.js` (ฟังก์ชันล้วน: `tabKey` own-property, `buildTabInput`, `tabSystemPrompt` ต่อแถบ) — **แถบรายหน่วยบริการ/สถานะการบันทึกรายหน่วยบริการไม่ส่งรหัส/ชื่อหน่วยบริการ** (สรุปตามการกระจาย/ประเภท/อำเภอ)
  | ⚠️ ทดลอง Gemini จริง: ปัด 40016 เป็น 40,000, เรียก `pending_count` (ช่องผลงานรายเดือนที่รอตรวจสอบ) ว่า "คู่", คัดลอก "(2–3 ข้อ)" เป็นหัวข้อ, ใช้ "เปอร์เซ็นต์" ตามป้าย % → prompt บังคับตัวเลขทุกหลัก/"ร้อยละ",
  ฟิลด์ `pending_review_months`, ป้ายช่วงไม่มี % (หลังแก้ 3 แถบ: ตัวเลขทุกตัวพบในข้อมูล ไม่มีชื่อหน่วยบริการ — มี test คุม) | UI: `<app-ai-summary-panel mode="report-tab">` ใน report.html (`aiTabParams` สร้างใหม่ใน loadReport,
  `seq` ทิ้งคำตอบที่มาหลังสลับแถบ) — Test: `api/tests/ai-report-tabs.test.js`, `shared/ai-summary-panel.spec.ts`
- **ฟีเจอร์ 2 ช่วยเขียนสูตร (7 พ.ย. 2569):** `POST /ai/formula-suggest { description, kind: 'result'|'pct', custom_vars, target_condition, indicator_name }`
  (`requireAnyAction('kpi-manage', ['add','edit'])` ใน core/access.js + aiLimiter) → `services/ai-formula.js` `suggestFormula()`: prompt สเปกภาษาสูตร + ค่าเพิ่มเติมที่ประกาศ
  → **คืนเฉพาะสูตรที่ผ่าน `parseFormulaInput()`** (ผิด = ส่งข้อผิดพลาดให้ AI แก้ 1 รอบ, ยังผิด/ว่าง = 422) | UI `shared/ai-formula-helper.ts` ในกล่องสูตรผลงานและสูตรร้อยละของ kpi-manage
  — "ใช้สูตรนี้" แค่ใส่ลงช่อง ผู้ใช้ทดลองคำนวณและบันทึกเอง | **สูตรร้อยละจากข้อมูลตัวชี้วัด (13 พ.ย. 2569):** `[indicator]="currentItem"` (เฉพาะกล่องสูตรร้อยละ) → body `indicator`
  (เป้าหมาย/เกณฑ์/เงื่อนไข/สูตรผลงาน/สะสม/กรอกเอง/quarter_mode/target_monthly) → `indicatorContextLines()` ใน prompt — มี indicator = คำอธิบายว่างได้, AI ตอบ `need_more` + `question` = 200 (ไม่ใช่ 422) หน้าจอเปิดช่องอธิบายเพิ่ม | ⚠️ prompt ต้องบอก "ค่ารายเดือน = จำนวนของเดือนนั้น (รวมทั้งปี = SUM(ALL))" และ "สูตรร้อยละใช้ result"
  — ทดลองกับ Gemini จริง: ก่อนเพิ่ม 2 บรรทัดนี้ ความหมายถูก 3/5 (ตอบ LAST(ALL) แทน SUM(ALL), สูตรร้อยละคำนวณผลงานใหม่) หลังเพิ่ม 5/5 — มี test คุมข้อความ
- **ฟีเจอร์ 3 แนะนำการจับคู่ KHD (7 พ.ย. 2569):** `POST /ai/khd-mapping-suggest { kind, khd_values? }` (isSuperAdmin เหมือน /khd-mappings + aiLimiter) → `services/ai-khd.js`
  `suggestKhdMappings()`: รายการจาก `listKhdMappings(kind)` (services/khd.js — ย้ายคำต่อคำจาก GET /khd-mappings ใช้ร่วมกัน) ไม่ส่ง khd_values = เฉพาะสถานะ unmatched,
  ทีละ 40 ค่า สูงสุด 120 ต่อคำขอ, ส่งเลขลำดับ + ค่าใน KHD (+ ชื่อใน KHD) + รายการของระบบ `id: ชื่อ (รหัส)` → `parseSuggestions()` **ตัด id ที่ไม่อยู่ในตัวเลือก** (AI สร้างรายการเองไม่ได้), confidence 0–100
  — prompt ต้องมีกติกา "ชื่อตรงทุกตัวอักษรมาก่อน" (ทดลอง Gemini กับค่าที่ผู้ดูแลจับคู่แล้ว 11 ค่า: ไม่มีกติกา 10/11 — เลือก "(37)" แทน "(PP&P Excellence)", มี 11/11 — มี test คุม)
  — **ไม่บันทึกเอง** | UI ในหน้าต่างจับคู่ (kpi-manage): ปุ่ม "AI แนะนำการจับคู่" → ป้าย `item._ai` + ปุ่ม "ใช้" (`useKhdAi()` แค่ตั้ง `_pick`) → ผู้ดูแลกด "จับคู่" (saveKhdMap เดิม)
  — Test: `api/tests/ai-khd-mapping.test.js` (KHD จำลอง + callLlm mock), `kpi-manage.spec.ts`
- **ฟีเจอร์ 4 ผู้ช่วยคู่มือ (8 พ.ย. 2569):** `POST /ai/help-ask { question }` (authenticateToken + aiLimiter, PAGE_ACCESS_RULES exact → pageKey help) → `services/ai-help.js` `askHelp()`
  — ฐานความรู้ `api/data/help-kb.json` สร้างจาก help.html + สิทธิ์ใน help.ts (`sections[].roles`) ด้วย `node api/scripts/build-help-kb.js` (ไม่มี dependency — CI ของ api ไม่มีแพ็กเกจ frontend)
  แบ่งชิ้นตาม h2/h3/h4 + `*ngIf` แต่ละชิ้นมี audience = role ที่เห็นในหน้าคู่มือ (+ public) — **แก้ help.html/help.ts แล้วต้องรันสคริปต์ใหม่** (`tests/ai-help.test.js` ตรวจว่าไฟล์ตรงกับคู่มือ)
  เงื่อนไข `*ngIf` ในเนื้อหาคู่มือรองรับเฉพาะ `canSeeSection('x')` (||/&&) และ `isPublicView` — แบบอื่นสคริปต์ล้มโดยเจตนา (กันเนื้อหาจำกัดสิทธิ์หลุด) | `<section>` ระดับบนต้องมี `id="section-…"` (จุดอ้างอิงคำตอบ)
  — ค้น: Intl.Segmenter('th') + คู่คำติดกัน + BM25 เฉพาะชิ้นที่ role เห็น, ไม่ผ่านเกณฑ์ (คะแนน < 4 และคำตรงไม่เกินครึ่ง) = ตอบ `NOT_FOUND` **โดยไม่เรียก AI** | ปิด AI = 503 ก่อนค้นเสมอ (รวมกรณีไม่พบ/แคช)
  — prompt: บทบาท (ไม่มีชื่อผู้ใช้/หน่วยบริการ) + ชิ้นคู่มือ [n] (ตัดเลขข้อหัวข้อ — มีเลขแล้ว AI เรียก "เมนู 5. …") + คำถามที่ปิดเลขยาว/อีเมล (`maskQuestion`) → JSON {found, answer, sources}
  เลขอ้างอิงนอกช่วงถูกตัด, found=false = ไม่คืนแหล่งอ้างอิง (Gemini ส่งมาจริง), ไม่ตอบ JSON = ใช้ข้อความตรง — คืน `related` (หัวข้อที่ค้นได้) เสมอ | แคช 1 ชม. ต่อ role + คำถาม
  — UI `shared/ai-help-box.ts` บนหน้าคู่มือ (ไม่แสดงใน /help-public) ปุ่มหัวข้อ → `HelpComponent.onAiPick()` ขยายหัวข้อแล้วเลื่อนไป | ทดลอง Gemini 10 คำถาม (8 มีคำตอบ/1 นอกคู่มือ/1 เกินสิทธิ์) ผ่าน 10/10
  — Test: `api/tests/ai-help.test.js` (ใช้บัญชีแยกเมื่อเกิน aiLimiter 10 ครั้ง/นาที), `shared/ai-help-box.spec.ts`
- **ฟีเจอร์ 5 คุณภาพข้อมูล + อธิบายค่าผิดปกติ (8 พ.ย. 2569):** ตัวตรวจคำเตือนรายเดือน 2 สำเนาต้องตรงกัน: `api/kpi-anomaly.js` = `frontend/src/app/shared/anomaly.ts`
  (fixture ร่วม `api/tests/fixtures/anomaly-cases.json` = `shared/anomaly.cases.json` — jest บังคับไฟล์ตรงกัน; แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสทั้ง 2 ไฟล์)
  — (ก) `GET /kpi-results/manage/data-quality?year_bh=` (isSuperAdmin, pageKey kpi-results-manage) → `services/data-quality.js` `scanDataQuality()` **ตรวจแบบกฎ ไม่ใช้ AI** อ่านอย่างเดียว:
  ติดลบ / สูง-ต่ำ (detectAnomaly: เดือนอื่น → ปีงบที่แล้วจาก kpi_summary → เป้าหมาย) / ข้อความในตัวชี้วัดที่ผลงาน ≥ 80% เป็นตัวเลข (≥ 5 ช่อง) / ชื่อ "ร้อยละ" + เป้า ≤ 100 แต่ผลงาน > 100
  เฉพาะ is_active = 1, ชื่อหน่วยบริการดึงแยก (ไม่ JOIN chospital), คืน ≤ 1000 รายการ (counts ครบ) | `POST /ai/data-quality-explain { year_bh }` (isSuperAdmin + aiLimiter) server ตรวจใหม่เอง ไม่พบ = ไม่เรียก AI
  — (ข) `POST /ai/anomaly-explain { items }` (aiLimiter, pageKey dashboard) ≤ 20 ช่อง: client ส่ง indicator_id + ค่า 12 เดือน (รวมค่าที่ยังไม่บันทึก) + เป้าหมาย + ปีงบที่แล้ว —
  **server คำนวณคำเตือนใหม่ด้วย detectAnomaly (ไม่ใช้ข้อความจาก client), อ่านชื่อตัวชี้วัดจากฐาน (ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน), ค่าที่ไม่ใช่ตัวเลขส่งเป็น "ข้อความ"** ช่องที่ไม่เข้าเกณฑ์ = ตัด (ทั้งหมด = 422)
  — **ข้อสังเกตที่ระบบคำนวณ** `anomalyHints()`/`withBasisHint()`/`textHint()` (เท่ากับผลรวมเดือนก่อนหน้า = ยอดสะสม, ×/÷ 10/100/1000 ใกล้ค่ากลาง = เกิน/ตกหลัก, ร้อยละเกิน 100, เทียบปีที่แล้ว)
  ส่งเข้า prompt + แสดงบนหน้าจอ และ `KIND_CAUSES` = สาเหตุที่ AI เลือกได้ต่อประเภท — ⚠️ ทดลอง Gemini จริง: ไม่มีข้อสังเกต AI ตีความ 55 (= ผลรวม 5 เดือน) ว่า "ตั้งใจพิมพ์ 5" (3/5 → 5/5 หลังเพิ่ม)
  และสรุปทั้งปีคัดลอกรายการสาเหตุทั้งหมด (หลังให้เลือกตามประเภท = เลือกเฉพาะที่สอดคล้อง) — มี test คุม | ไม่ส่งรหัส/ชื่อหน่วยบริการและข้อความที่บันทึกจริงเข้า prompt
  — UI: `shared/data-quality-panel.ts` (หน้า kpi-results-manage) + `shared/ai-anomaly-explain.ts` (ปุ่ม `#btn-ai-anomaly` ข้างตัวนับค่าผิดปกติใน dashboard, `openAiAnomalyExplain()`) — AI ไม่แก้ค่า ไม่ห้ามบันทึก
  — Test: `api/tests/ai-quality.test.js`, `shared/anomaly.spec.ts` (fixture), `shared/ai-anomaly-explain.spec.ts`, `shared/data-quality-panel.spec.ts`, `dashboard.spec.ts`
- ⚠️ **ฐานทดสอบมีโทเคน LINE/Telegram จริง และชุดทดสอบไม่ได้บล็อกการส่งออกนอกเครื่อง** — server.js ล้มตอน require (เช่น ลืม import) = ตัวดัก uncaughtException ส่งแจ้งเตือนจริง
  (เกิดจริง 7 พ.ย. 2569 ขณะรัน route-inventory --write) — รันสคริปต์ที่ require server.js ด้วย preload ที่บล็อก net/fetch ออกนอก localhost เมื่อไม่แน่ใจ
- ชุดทดสอบห้ามเรียกผู้ให้บริการจริง: `jest.mock('@anthropic-ai/sdk')` / stub `global.fetch` / `jest.mock('../services/ai')` — Test: `api/tests/ai-core.test.js`, `ai-report-summary.test.js`,
  `shared/ai-summary-panel.spec.ts`, `shared/ai-settings-card.spec.ts`

### ระบบเตือนล่วงหน้า — คาดการณ์ผลงาน ณ สิ้นปีงบ (เริ่ม 8 พ.ย. 2569 ตามข้อเสนอแนวคิดการพัฒนา — ผู้ใช้สั่ง ทำทีละระยะ)
- ระยะ: 1) แบบจำลองคาดการณ์ + ระดับความเสี่ยง + ทดสอบย้อนหลัง ✅ → 2) หน้า "ตัวชี้วัดเสี่ยง" ตามขอบเขตสิทธิ์ ✅ → 3) สรุปรายสัปดาห์ผ่านช่องทางแจ้งเตือนเดิม ✅ → 4) AI อธิบายรายการเสี่ยง ✅
- `api/kpi-forecast.js` (ฟังก์ชันล้วน **ไม่ใช้ AI**) `forecastPair(pair, { through, method, watchPct, minPoints, missingRun })`:
  สะสม = run-rate เติมเดือนที่เหลือแล้วรวม | ค่าล่าสุด = ค่า ก.ย. จากแนวโน้มเชิงเส้น (ไม่ติดลบ) | สูตร = เติมเดือนแล้ว `evaluateFormula()` (สูตรอ้างปีที่แล้ว/ค่าเพิ่มเติมโดยไม่ส่งค่า = unsupported)
  — เดือนที่ผ่านแล้วแต่ว่างไม่เติม (ไม่เดาย้อนหลัง) | ระดับ: `evaluateTarget()` ตัวเดียวกับทั้งระบบ (คำนึงถึง ≤) ผ่าน = normal, ต่ำกว่าเป้า ≤ watchPct (10) = watch, เกิน = high
  | no_report = เดือนล่าสุดที่ควรรายงานว่างติดต่อกัน ≥ 2 (ตรวจก่อนคาดการณ์) | insufficient = < 3 เดือน | no_target | unsupported (ผลงานกรอกเอง)
  — `throughIndex(ปีงบ, วันที่)` = เดือนล่าสุดที่ควรรายงานแล้ว (ช้ากว่าเดือนปัจจุบัน 1 เดือน) | ความเชื่อมั่น low/medium/high ตามจำนวนเดือนที่มีข้อมูลและเดือนที่เหลือ
- **ทดสอบย้อนหลัง** `node api/scripts/forecast-backtest.js [ปีงบ] [เดือนตัด 0–11] [--json]` (อ่านอย่างเดียวจาก kpi_summary) — นับเฉพาะคู่ที่**มีข้อมูลหลังเดือนตัด**
  (ไม่งั้นผลจริง = ข้อมูลชุดเดียวกับที่ใช้คาดการณ์: ข้อมูลจริงปีงบ 2569 ส่วนใหญ่สิ้นสุด เม.ย.) — ผล 8 พ.ย. 2569 ตัดที่ มี.ค.: 340 คู่ linear ถูก 97.35%
  (เตือนครบ 100% เตือนแม่น 87.5%) > last 96.76% > blend 94.12% > ma3 93.82% → ค่าตั้งต้น `method: 'linear'` — ข้อมูลส่วนใหญ่คงที่ระหว่างเดือน วิธีพื้นฐาน (last) จึงแม่นใกล้เคียง
- **ระยะที่ 2 (8 พ.ย. 2569):** `services/forecast.js` `computeForecasts(scope, { year, through, watchPct })` — scope = `{ c, p }` จากผู้เรียก (route ใช้ `chartScopeClauses()` ของรายงาน — ไฟล์ routes ห้ามถูก require จาก services จึงรับเงื่อนไขเป็นพารามิเตอร์)
  อ่าน kpi_summary + คุณสมบัติตัวชี้วัด, เป้าหมายรายเดือนจาก kpi_results, ค่าเพิ่มเติมของสูตรจาก `loadBaseValues()` — คืน counts ทุกระดับ + items เฉพาะ high/watch/no_report (≤ 3000)
  — `through` (ดู ณ เดือน) ไม่เกิน `throughIndex()` | **ปีงบที่ปิดแล้วไม่ตรวจขาดการรายงาน** | **ตัวชี้วัดรายงานเป็นรอบ** (ปีงบที่แล้วหน่วยบริการที่รายงานมากที่สุด < 6 เดือน) ไม่ตรวจขาดการรายงาน
  — ⚠️ ข้อมูลจริง: ปีงบ 2569 มี 468 คู่ที่รายงานเดือนเดียว (เช่น RDU ประเมินปีละครั้ง) ถ้าไม่ยกเว้นจะเตือน "ขาดการรายงาน" ผิดหลายร้อยคู่ | ค่าตั้งค่าใน system_settings `forecast_*` (`getForecastSettings()` แคช 1 นาที)
  — `GET /report/forecast?year_bh=&through=` (routes/reports.js, pageKey charts จาก prefix /report/) + `by_indicator`/`by_district`
  — UI: แท็บที่ 3 "ตัวชี้วัดเสี่ยง" ในหน้ารายงานสถิติ `chart/risk-view.ts` (สร้างเมื่อเปิดแท็บครั้งแรก `openRisk()`) ตัวกรองยุทธศาสตร์/หน่วยงาน/โซน/อำเภอทำที่หน้าจอ (`filterRiskItems()`)
  ⚠️ ตัวเลือก `<option>` ห้ามมาจาก getter ที่สร้าง array ใหม่ทุกรอบ (NG0103 — พบใน spec) ให้คำนวณตอนโหลด
- **ระยะที่ 3 (8 พ.ย. 2569):** `jobs/forecast-digest.js` `runForecastDigest({ manual, preview, now, aiSummarize })` + `startForecastDigestScheduler()` (เริ่มใน server.js เฉพาะ require.main)
  — `isDue(cfg, now, lastDateKey)` วัน + เวลาไทยช่วง 2 นาที ไม่ส่งซ้ำวันเดียวกัน | คำนวณทั้งจังหวัด ไม่มีเสี่ยงสูง/ขาดการรายงาน = ไม่ส่ง (`reason: 'no_risk'`)
  | แจ้งเตือนในระบบ (notifications type info): super_admin = ภาพรวม, admin_ssj = เฉพาะหน่วยงานที่มีคู่เสี่ยงสูง (`buildDeptNotices()`) | อีเมล/Telegram = ภาพรวม (getNotifSettings, escape HTML)
  | ผลครั้งล่าสุด system_settings `forecast_digest_last_run` — `routes/forecast.js`: GET/PUT `/forecast/settings`, POST `/forecast/digest/run { preview }` (isSuperAdmin, PAGE_ACCESS_RULES prefix `/forecast/` → settings)
  — UI `shared/forecast-settings-card.ts` ในหน้าตั้งค่าระบบ | `AuthService.apiPut()` เพิ่มคู่กับ apiGet/apiPost | ⚠️ ชุดทดสอบ mock sendMail/sendTelegramDirect/getNotifSettings (ฐานทดสอบมีโทเคนจริง)
- **ระยะที่ 4 (8 พ.ย. 2569):** `services/ai-forecast.js` `explainForecast(fc, { userId, filters, refresh })` — `POST /report/forecast/ai-explain` (aiLimiter, prefix /report/ → charts)
  server คำนวณใหม่ตามขอบเขตผู้เรียกเสมอ + `applyRiskFilters()` (ความหมายเดียวกับ filterRiskItems ฝั่งหน้าจอ) ส่งจำนวน/ชื่อตัวชี้วัด/อำเภอ/ร้อยละที่คาด **ไม่มีรหัส/ชื่อหน่วยบริการ**
  ไม่มีรายการเสี่ยง = ไม่เรียก AI | `forecastAiSummarizer(userId)` ส่งให้สรุปรายสัปดาห์ (ตั้งค่า `forecast_digest_ai`, ล้มเหลว = ส่งต่อพร้อม `ai_error`)
  — ⚠️ ทดลอง Gemini จริง (ปีงบ 2569 ณ มี.ค.): ตัวเลข/ชื่อถูกทุกค่า แต่เขียน "หน่วยงาน 411 รายการ" แทน 411 คู่ → prompt บังคับใช้คำว่า "คู่" (มี test คุม)
  — UI `shared/ai-forecast-panel.ts` ในแท็บตัวชี้วัดเสี่ยง (`aiParams` คืน object เดิมเมื่อค่าไม่เปลี่ยน กัน NG0100)
- Test: `api/tests/kpi-forecast.test.js`, `api/tests/forecast-route.test.js`, `api/tests/forecast-digest.test.js`, `api/tests/ai-forecast.test.js`, `shared/ai-forecast-panel.spec.ts`, `chart/risk-view.spec.ts`, `shared/forecast-settings-card.spec.ts`

### ศูนย์งานผู้ดูแล + แจ้งเตือนหน่วยบริการที่ยังไม่ส่งผลงาน (22 พ.ย. 2569 — ระยะ 4 ของแผน lean งานผู้ดูแล; ผู้ใช้เลือก: หน้าใหม่ในเมนูข้าง เปิดผู้ดูแลทุกระดับ, เตือนในระบบ + LINE/อีเมล, กำหนดส่ง = วันที่ N ของเดือนถัดไป)
- pageKey `work-center` (`PAGE_ACCESS_DEFAULT_ENABLED` = ROLES_ANY_ADMIN, rule prefix `/work-center/`) — หน้า `frontend/src/app/work-center/` (lazy), เมนูข้างทั้ง 2 แบบ, `PAGE_GUIDES['work-center']`
- `services/report-scope.js`: **`chartScopeClauses()` ย้ายจาก routes/reports.js** (ใช้ร่วม) + `resultScopeFor(user)` ขอบเขตเดียวกันบน `kpi_results r` / `kpi_indicators i` (user = null = ทั้งจังหวัด; รายชื่อหน่วยบริการของอำเภอดึงแยก ไม่ JOIN chospital)
- `services/work-center.js`: วันที่ (เวลาไทย) `defaultTargetMonth()` = เดือนก่อนหน้า, `dueDateOf(ปีงบ, เดือน, N)`, `isReminderDue(cfg, now)` = กำหนดส่ง − k วัน ณ เวลาที่ตั้ง (ช่วง 2 นาที) |
  `findMissingPairs(user, ปีงบ, เดือน)` = คู่ที่มีแถวใน kpi_results ปีงบนั้นแต่เดือนนั้นผลงานว่าง — **0 = ส่งแล้ว**, ผลงานข้อย่อย/กิจกรรมเดือนนั้น = ส่งแล้ว, ไม่นับ `result_manual`, `quarter_mode = 'quarter'` เดือนกลางไตรมาส, ตัวชี้วัดรายงานเป็นรอบ (`PERIODIC_MAX_MONTHS` ของ forecast)
  — ⚠️ คอลัมน์ ธ.ค. ของ kpi_summary ชื่อ **`dece`** (ไม่ใช่ `dec` — คำสงวน SQL)
- `routes/work-center.js`: `GET /work-center/summary|review-queue|missing` (ตามขอบเขตผู้เรียก) | `GET /work-center/data-quality` + `PUT /work-center/reminder-settings` + `POST /work-center/reminders/preview|send-now` + `GET /work-center/reminders/status` = **requireSuperAdminStrict**
  — **send-now = งานเบื้องหลัง** (`startReminderJob()` คืน 202, ครั้งละงาน = 409 `REMINDER_BUSY`, หน้าจอดู status ทุก 2 วินาที — เดิม await ทั้งรอบ production ได้ 504) ส่ง LINE/อีเมลพร้อมกัน 5 ข้อความ
  — การอนุมัติ/ส่งกลับไม่มีเส้นทางใหม่: ติ๊กเลือกในแท็บรอตรวจสอบ (`approveSelected()`/`rejectSelected()` → `buildApprovePayload`/`buildRejectPayload` ชุดละ `REVIEW_BATCH` 100 ผ่าน /approve-kpi, /reject-kpi เดิม; คิวแนบ `pending_months`)
    หรือปุ่ม "ตรวจ" เปิด `/dashboard?q=<รหัสหน่วยบริการ ชื่อตัวชี้วัด>&year=` (`applyDeepLinkParams()` ใน dashboard — ค้นหาด้วย q เดิม) | เมนูข้างแสดง pendingKpiCount (`#wc-menu-badge`)
  — **ปลดล็อคเดือนที่ยังไม่มีผลงาน** (ข้อมูลที่อนุมัติทั้งปีก่อนมีอนุมัติรายเดือน): `services/unlock-future.js` `findLockedFutureMonths()` = เดือนล็อค + ผลงานว่าง + หลังเดือนล่าสุดที่มีผลงาน (รวมข้อย่อย/กิจกรรม) ข้ามคู่ผลงาน/ร้อยละกรอกเอง และ Appeal
    | `GET /work-center/locked-future` (ตัวอย่าง) + `POST /work-center/unlock-future-months { year_bh, confirm: ปีงบ }` (requireSuperAdminStrict) คำนวณใหม่ในธุรกรรม ไม่รับรายการจาก client, log `UNLOCK_FUTURE_MONTHS` — ไม่แก้อัตโนมัติ | Test: `api/tests/lean-extras.test.js`
- **ผู้รับ + เนื้อหา (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ส่งเฉพาะ**ปีงบปัจจุบัน** (`fy.currentFiscalYear()` — preview/send-now ปีอื่น = 400 `NOT_CURRENT_FY`, งานตามเวลาเดือน ก.ย. ที่เตือนใน ต.ค. = `reason: not_current_fy` ไม่ส่ง) | `assignPairs(pairs, recipients, deptOf)` (ฟังก์ชันล้วน) ผู้รับแต่ละคน = คู่ของ hospcode ตนเอง เท่านั้น; role ใน ROLE_SCOPE_OWN_DEPT เฉพาะตัวชี้วัดที่ dept_id อยู่ในกลุ่มงานหลัก + กลุ่มงานเพิ่มเติมที่อนุมัติ (ไม่มีกลุ่มงาน = ไม่ได้รับ `no_dept_users`), admin_hos/sso/cup = ทุกกลุ่มงานของหน่วยบริการตนเอง (admin_cup ไม่ได้รับของทั้งอำเภอ) — ในระบบ = notifications **รายผู้ใช้** (เดิมระดับ hospcode → ผู้ใช้กลุ่มงานอื่นเห็น), ข้อความมีชื่อตัวชี้วัด ≤ 10, ผู้รับ `RECIPIENT_ROLES` รวม user_ssj/admin_ssj, ผลรวม `recipients`/`unassigned_pairs`, ความคืบหน้า `recipients_done/total` — ชุดทดสอบ spy `currentFiscalYear` (ข้อมูลอยู่ปีงบ 2501)
- `jobs/result-reminder.js` (เริ่มใน server.js เฉพาะ require.main): ค่าตั้งค่า `reminder_enabled` (ค่าตั้งต้น false) / `_due_day` 10 (1–28) / `_days_before` [3,1] / `_time` 09:00 / `_channels` {inapp,line,email} / `_max_messages` 500 + `reminder_last_run`
  — ในระบบ = 1 แจ้งเตือนต่อผู้รับ (notifications ระดับ user_id, type info), LINE `sendLineToUser` (เคารพสวิตช์ผู้ใช้), อีเมล — ผู้รับ = ผู้ใช้ที่ hospcode ตรง + role ใน `RECIPIENT_ROLES` | **กันส่งซ้ำด้วย `kpi_reminder_log` (INSERT IGNORE ก่อนส่ง)** stage `d<k>` / `m<วันที่>` (สั่งเอง)
- Test: `api/tests/work-center.test.js` (mock core/notify — ฐานทดสอบมีโทเคนจริง), `work-center/work-center.spec.ts`, `dashboard.spec.ts`

### kpi-manage Hospitals tab
- 5 tabs: ตัวชี้วัด / หมวดหมู่หลัก / ยุทธศาสตร์ / หน่วยงาน / **หน่วยบริการ**
- CRUD endpoints `/hospitals` (super_admin): GET/POST/PUT/DELETE
- DELETE ตรวจ users + kpi_results อ้างอิงก่อน — block ถ้ามี
- Modal fields: hoscode (PK, disabled เมื่อ edit) / hosname / hostype (จาก chostype) / distid (จาก co_district, auto-fill provcode+distcode) / zone (ว่าง = ตามอำเภอ)
- Filter row: อำเภอ + ประเภท (เพิ่มเติมจาก search + count badge)
- chospital ไม่มี is_active → ซ่อน toggle column สำหรับแท็บนี้

### น้องคิดดี 3 มิติ + กล่องคำพูดมังงะ (19 พ.ย. 2569 — ผู้ใช้สั่ง 3 ระยะ: 1) ตัวละคร 3D + คุยในหน้า login ✅ 2) ผู้ช่วยทุกหน้าหลัง login ✅ 3) ตัวแทน AI ทั่วระบบ ✅)
- ผู้ใช้เลือก: **ปั้นโมเดล 3D ด้วยโค้ด** (three.js `0.187.0` — ไม่มีไฟล์โมเดล; ต้นแบบหลายมุม `public/mascot/korat-d-3.jpg`/`korat-d-2.gif` ไม่อยู่ใน git) | บทพูดหน้า login **เตรียมไว้ ไม่เรียก AI** (ไม่เปิดช่อง AI ให้ผู้ที่ยังไม่เข้าสู่ระบบ)
- `frontend/src/app/shared/mascot/`: `mascot-model.ts` (`buildMascot()` ปั้นหัวจอ/หูฟัง/หัวใจ/ลำตัว/ตรา/แขน-ขามีข้อต่อ/ผ้าคลุม, `loadThree()` = dynamic import แยก chunk — **ห้าม import three แบบปกติ** ไม่งั้นเข้า initial bundle)
  | `mascot-pose.ts` (ท่าทางฟังก์ชันล้วน: idle/wave/point/aimLeft/aimRight/fly/hover/sit/talk/think/shy/cheer/walk + `blendJoints` เปลี่ยนท่าต่อเนื่อง) | `mascot-face.ts` (ใบหน้าวาดลง canvas → texture ของจอ: กะพริบตา ขยับปาก อารมณ์)
  | `mascot-dialog.ts` (บทสนทนา `DialogScript`/`resolveNode`, `LOGIN_SCRIPT`, `graphemes()` พิมพ์ทีละตัวไม่แยกสระ/วรรณยุกต์ไทย, `bubblePath()` speech/shout/think) | `mascot-motion.ts` (`stepFly`/`poseOf`)
  | `mascot-stage.ts` `<app-mascot-stage>` (render นอก Angular zone, ข้อความเขียน DOM ตรง, CD เฉพาะเปิด/ปิด/ตัวเลือก; ไม่มี WebGL = ภาพนิ่ง `korat-d-fly.webp`) | `mascot.service.ts` `MascotService.say({ node | text })` ให้หน้าอื่นสั่งพูด
- บทสนทนา: `pointAt` = บินไปยืนนอกกล่อง `avoid` แล้วชี้ element นั้น (ต้องมี id บนหน้า เช่น `#username`, `#btn-register-link`, `#btn-forgot-password`, `#btn-thaid`), `nav:/path` = เปลี่ยนหน้า, ทักทายครั้งเดียวต่อ session (`greetKey`)
- **ระยะที่ 2 ผู้ช่วยทุกหน้า:** `mascot-assistant.ts` `<app-mascot-assistant>` ใน layout.html (stage `[dock]="true"` จอดมุมขวาล่าง, ท่าเล่นเป็นระยะ, `(action)` รับคำสั่งจากตัวเลือก)
  — **แนะนำครบทุกปุ่มทุกเมนูตามผังการทำงาน (26 พ.ย. 2569 — ผู้ใช้สั่ง):** `GuideStep.flow` = ชื่อขั้นตอนงาน (แสดงในกล่อง ไม่อ่าน), `soft` = ขั้นของหน้าต่าง/โหมดที่เปิดหลังกดปุ่มก่อนหน้า (เห็นเป้าหมาย = ชี้, ไม่เห็น = พูดอย่างเดียว ไม่ถูกตัด)
    ตัวช่วย `B()` ปุ่มตามข้อความ / `T()` ตาม title / `C()` CSS / `soft()` — ชื่อปุ่มตรวจกับหน้าจอจริงด้วย `tools/video-guide/probe-all.js` (ฐานทดสอบ) | สคริปต์วิดีโอขยายตามเดียวกัน (ปุ่มเสี่ยง = ชี้อย่างเดียว ไม่กด)
  — คำแนะนำรายหน้า `mascot-guides.ts` `PAGE_GUIDES` (key = pageKey ใน app.routes; ไม่มี pageKey = ส่วนท้ายของ path) เป้าหมาย = CSS และ/หรือข้อความบนปุ่ม (`findTarget()` เฉพาะที่มองเห็น)
  ขั้นที่หาเป้าหมายไม่เจอตอนเริ่มถูกตัด | ชี้ = ใส่ `data-mascot-target` + เลื่อนให้เห็น + วงไฮไลต์ (`.ms-ring` ตามการเลื่อนทุกเฟรม)
  — **หน้าใหม่ที่มี pageKey ต้องเพิ่มใน PAGE_GUIDES** (spec ตรวจทุก pageKey ใน app.routes) | วิดีโอคู่มือ = `HelpVideoService` ตามสิทธิ์ (`video` = id หัวข้อ)
  — เปิด-ปิด: `system_settings.mascot_assistant_enabled` (ใน `/system/maintenance-status`, สวิตช์ `#mascot-assistant-enabled`) + ผู้ใช้ซ่อนเองที่เมนูโปรไฟล์ (`#btn-toggle-mascot`)
  + "ไม่ต้องทักเมื่อเข้าหน้าใหม่" — `MascotService` เก็บ localStorage แยกตามบัญชี (`bindUser`) | Test: `shared/mascot/mascot-assistant.spec.ts`, `api/tests/login-mascot.test.js`
- **ระยะที่ 3 ตัวแทน AI:** แผง AI ทั้ง 6 (ai-summary-panel, ai-forecast-panel, ai-anomaly-explain, ai-formula-helper, ai-help-box, data-quality-panel) ใช้ `<app-mascot-avatar>` ในหัวแผง
  + `MascotService.aiThinking()` ตอนเริ่ม / `aiDone(ข้อความ, hostEl)` เมื่อสำเร็จ (ชี้เฉพาะเมื่อแผงอยู่ในจอ `inViewport`) / `aiFailed()` — **แผง AI ใหม่ต้องทำแบบเดียวกัน** (ข้อความจาก AI จริงยังแสดงในแผง ไม่ใช่ในกล่องคำพูด)
  — คำสั่งพูดจากแผงไม่ขัดจังหวะขณะผู้ใช้กำลังเลือกตัวเลือก/พิมพ์คำถาม | "ถามน้องคิดดี (AI)" ในเมนูผู้ช่วย (เฉพาะ `aiFeatureOn(status,'help')`) → ช่องพิมพ์ในกล่องคำพูด (`DialogNode.input` → action `ask:<ข้อความ>`)
  → `askAiHelp()` เส้นทางเดิม → `answerNode()`: ข้อความล้วน (textContent) ≤ 420 ตัว + `note` "ข้อความจาก AI — โปรดตรวจสอบ" + ปุ่มหัวข้อ (anchor `[a-z0-9-]` เท่านั้น) → `/help?section=<id>` (help.ts ขยายแล้วเลื่อนไป)
- **เสียง Google Gemini TTS (26 พ.ย. 2569 — ผู้ใช้เลือก: Gemini TTS ทั้งไฟล์เสียงน้องคิดดี เสียงบรรยายวิดีโอคู่มือ และอ่านคำตอบ AI แบบสด, น้ำเสียงชายวัยหนุ่ม สดใส เป็นกันเอง):**
  `api/lib/gemini-tts.js` (ไม่มี dependency — ใช้ร่วม backend + tools) `synthesize({ apiKey, text, model, voice, style })` → WAV + ms + ซองความดัง (0–9 ราย 1/25 วินาที) — Interactions API `POST /v1beta/interactions`
  (รุ่น `*-preview-tts` = generateContent) ค่าตั้งต้น `gemini-3.8-flash-tts` / เสียง `Achird` (ผู้ใช้ฟังตัวอย่าง Puck/Achird/Sadachbia/Zubenelgenubi แล้วเลือก — `tools/video-guide/voice-samples.js`) / `DEFAULT_STYLE` (คำกำกับน้ำเสียง ไม่ถูกอ่าน) คีย์ส่งใน header `x-goog-api-key` เท่านั้น | ตัดความเงียบหัว-ท้าย
  — **เสียงแบบสด:** `services/tts.js` system_settings `tts_enabled` (ไม่มีค่า = เปิด) / `tts_api_key_enc` (ไม่มี = คีย์ผู้ช่วย AI เมื่อ ai_base_url เป็น generativelanguage.googleapis.com) / `tts_model` / `tts_voice` / `tts_style` / `tts_daily_limit` (500)
  `GET /tts/status` + `POST /tts/speak { text ≤ 600 }` (authenticateToken + `ttsLimiter` 40/นาที) แคชในหน่วยความจำ 200 ประโยค, โควตานับ ai_usage_logs feature `tts` (ไม่เก็บข้อความ) | `GET|PUT /tts/settings` + `POST /tts/test` (isSuperAdmin, PAGE_ACCESS_RULES → settings)
  — **`GET /settings` ตัด `tts_api_key_enc`** | ข้อผิดพลาดสิทธิ์จากผู้ให้บริการ = 502 (ห้าม 401) | หน้าจอ: การ์ด `shared/tts-settings-card.ts` (`#set-tts` อยู่ในส่วน `#set-login-page` น้องคิดดี — ผู้ใช้สั่ง 26 พ.ย. 2569, ช่องคีย์ `#tts-api-key` บนสุด), ผู้ช่วยตั้ง `MascotService.setLiveTts()` เมื่อ /tts/status เปิด
  → `VoicePlayer.live` ขอเสียงของประโยคที่ไม่มีไฟล์พร้อมกันทุกประโยค (ส่ง `speakable()`) ล้มเหลว = speechSynthesis | หน้าเข้าสู่ระบบไม่มีเสียงแบบสด — Test: `api/tests/tts.test.js`, `mascot-voice.spec.ts`, `tts-settings-card.spec.ts`
  — **ไฟล์เสียงล่วงหน้า/วิดีโอ:** `tools/video-guide/lib/tts.js` ใช้ Gemini เมื่อมี `GEMINI_API_KEY` (ตัวแปร หรือ `tools/video-guide/.env` — gitignore) ไม่มี = Edge th-TH-NiwatNeural (เตือน) | `VG_TTS=edge|gemini`, `VG_TTS_VOICE/MODEL/STYLE/RPM`
  ค่าเสียงอยู่ในคีย์แคช | `build-mascot-voice.js` เก็บ `s` (ไฟล์ต้นฉบับในแคช) ใน index.json → เปลี่ยนเสียง = แปลงไฟล์ใหม่ทับชื่อเดิม | ⚠️ ชุดทดสอบห้ามเรียก Google จริง (stub fetch)
- **เสียงพูด (20 พ.ย. 2569 — ผู้ใช้เลือก: ไฟล์เสียงสร้างล่วงหน้า + เสียงเบราว์เซอร์สำรอง, เปิดเป็นค่าตั้งต้นมีปุ่มปิด):** `mascot-voice.ts` `VoicePlayer` เล่น `public/mascot/voice/<voiceKey>.mp3`
  (เสียง th-TH-NiwatNeural ตัวเดียวกับวิดีโอคู่มือ) ตาม `ResolvedNode.voice` (ช่วงประโยค — ไม่ระบุ = ข้อความในกล่อง) ปากขยับตามซองความดังใน index.json, ความเร็วพิมพ์ปรับให้จบพร้อมเสียง, ปิดเองรอพูดจบ
  — ไม่มีไฟล์ (คำตอบ AI/ข้อความผิดพลาด) = `speechSynthesis` ทันที (`clipFor()`: ดัชนีโหลดแล้วแต่ไม่มีคีย์ = ไม่ขอไฟล์ — เดิม 404 ใน console) เสียงไทยของเบราว์เซอร์ (ไม่มีเสียงไทย = ไม่อ่าน) | เบราว์เซอร์บล็อกเสียงก่อนคลิกแรก → เก็บไว้เล่นเมื่อผู้ใช้คลิก/กดแป้น
  — **แก้/เพิ่มข้อความในบทพูด (LOGIN_SCRIPT, PAGE_GUIDES, assistantScript, AI_SAY) ต้องรัน `node tools/video-guide/build-mascot-voice.js` แล้ว commit ไฟล์ใน public/mascot/voice/** (spec ล้มถ้าประโยคใดไม่มีไฟล์เสียง)
  ประโยคที่ประกอบจากหลายส่วนให้ระบุ `voice: [...]` เป็นช่วงที่ใช้ซ้ำได้ (เช่น คำแนะนำหน้า + "มีอะไรให้ผมช่วยไหมครับ?") | `speakable()` ขยายคำย่อ (ต.ค., ThaID, KHD) ก่อนสังเคราะห์
  — เปิด-ปิด: `system_settings.mascot_voice_enabled` (maintenance-status, สวิตช์ `#mascot-voice-enabled`) + ปุ่มลำโพง `.ms-mute` ในกล่อง (`MascotService.voiceMuted$`, localStorage `kpi_mascot_voice_off`) | Test: `shared/mascot/mascot-voice.spec.ts`
- **กิจกรรม + ไอพ่น + ลาก (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-activity.ts` (`Activity` air/hover/land/stand/walk/sit/sleep, `planRest()`, `groundYOf()` = เท้าแตะขอบล่างจอ, `loadHome/saveHome` localStorage `kpi_mascot_home`)
  — stage `updateActivity()`/`nextAct()`: หน้า login บินแล้วลงจอดเป็นระยะ (เดิน → นั่ง/นอน → บินขึ้น), ผู้ช่วยยืนที่จุดจอด (บางรอบเดินออกแล้วกลับ/นั่ง/นอน) — มีบทพูด/คลิก/ลาก = `wake()`
  | ไอพ่น `updateJets()` (กรวยเรืองแสง 3 ชั้นใต้รองเท้า แรงตามความเร็ว ดับเมื่อไม่ได้ลอย) — **กล้องเว้นที่ใต้เท้า** (`cam (0,0.9,4.85)` + canvas ใหญ่ขึ้น) ถ้าปรับกล้องต้องแก้ `groundYOf` ตาม
  | ท่า `sleep` (นอนตะแคงหันหน้า + `rootX`) / `drag` + หน้า `sleep` + Zzz (`.ms-zzz`) | ลาก: pointer events บน `.ms-fly` (ขยับ > 6px = ลาก, `suppressClick`), วางใกล้ขอบล่าง = ยืน, กลางจอ = ลอย (ผู้ช่วยจำตำแหน่ง + เมนู `home:reset` "กลับไปมุมขวาล่าง")
  — Test: `shared/mascot/mascot-activity.spec.ts`
- **ขนาด 3 ขนาด + สเกลตามจอ (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-size.ts` `mascotPx(size, dock, w, h)` = `SIZE_BASE` (dock 112/146/186, roam 150/200/250 — "กลาง" = ขนาดเดิม) × `viewportScale()` (กว้าง ≤ 375 = 0.68 → ≥ 1280 = 1 เส้นตรง, จำกัดด้วยสูง × 1.8) ≤ 45% ของด้านสั้น
  — ขนาดที่ใช้ = `MascotService.size$` (ผู้ใช้เลือก, localStorage `kpi_mascot_size`, ไม่แยกบัญชี) ก่อน แล้ว `system_settings.mascot_size` (maintenance-status, ค่าผิด/ไม่มี = medium, ปุ่ม `#mascot-size` ในหน้าตั้งค่าระบบ) → stage `[sizeDefault]`
  | stage คำนวณขนาดทุกเฟรมและ `renderer.setSize()` เมื่อเปลี่ยน (หมุนจอ/ปรับหน้าต่าง/เลือกขนาด) | เมนู "ปรับขนาดน้องคิดดี" = `sizeNodes()` ใน mascot-dialog (ใส่ทั้ง LOGIN_SCRIPT และ assistantScript) คำสั่ง `size:*` จัดการใน stage — Test: `shared/mascot/mascot-size.spec.ts`, `api/tests/login-mascot.test.js`
- **ชุดเทศกาล (21 พ.ย. 2569 — ผู้ใช้สั่ง: เปลี่ยนชุด/เครื่องประดับตามเทศกาลไทยและสากลให้ครบ):** `mascot-festival.ts` `FESTIVALS` 19 เทศกาล (ลำดับ = ความสำคัญเมื่อช่วงซ้อน — ย่าโมมาก่อนอีสเตอร์) แต่ละเทศกาลมี before/after (ช่วงวัน), `greet` (พูดออกเสียง — เพิ่ม/แก้ต้องรัน build-mascot-voice), `outfit` (cape/shell/hat/neck/sash/flag/prop)
  — วันที่: fixed / rule (`childrenDay()`, `easterDate()`) / lunar = `LUNAR_DATES` (ตรวจกับประกาศ 21 พ.ย. 2569: พุทธ+ลอยกระทง+ไหว้พระจันทร์+กินเจ ถึง ค.ศ. 2027, ตรุษจีนถึง 2030) **ทับด้วย `system_settings.mascot_festival_dates`** ที่ผู้ดูแลกรอก (JSON {ปี ค.ศ.: {id: YYYY-MM-DD}}) — ปีที่ไม่มีวันที่ = ไม่เปลี่ยนชุดในวันนั้น **ห้ามเดาวันที่จันทรคติใส่ตาราง** (ราชการประกาศล่วงหน้า 1–2 ปี — ตรวจกับประกาศก่อนเพิ่ม)
  | `thaiDateKey()` = วันที่ UTC+7 | `system_settings.mascot_outfit` = auto (ค่าตั้งต้น) | none | id เทศกาล — maintenance-status ส่งทั้ง 2 ค่า (ตรวจรูปแบบใน routes/users.js, frontend ตรวจซ้ำ `sanitizeFestivalDates()`) → `MascotService.setOutfitConfig()` (login + assistant) / `outfitPreview$` (ลองชุดในหน้าตั้งค่า ไม่บันทึก)
  | `mascot-outfit.ts` `dressMascot(L, rig, spec)` → { update(t), dispose() } — rig มี `head`/`hands`/`capeMat`/`capeColor` | **หมวกต้องอยู่ใน `sideHat()`** (มุมหัวขวา + เลื่อนมาด้านหน้า: กล้องเห็นเหนือหัวได้ราว 0.3 หน่วย สูงเกิน = ถูกตัดขอบ, วางกลางความลึก = หัวบัง — พบจากภาพทดสอบ) ของถืออยู่มือซ้าย (มือขวาใช้ชี้/โบก) ขยาย 1.35 เท่า
  | stage `refreshOutfit()` เมื่อค่าเปลี่ยน + ทุก 60 วินาที (ข้ามเที่ยงคืน), `festivalGreet()` วันละครั้งต่อเครื่อง (`kpi_mascot_fest_greeted`) ไม่ขัดบทที่กำลังพูด | หน้าตั้งค่า: `shared/mascot-festival-card.ts` (`festivalRows()`)
  — Test: `shared/mascot/mascot-festival.spec.ts` (ปฏิทินทุกเทศกาล + สร้างทุกชุดบนโมเดลจริง), `api/tests/login-mascot.test.js`
- **ลายน้ำพื้นหลังตามเทศกาล (24 พ.ย. 2569 — ผู้ใช้สั่ง):** `shared/festival-backdrop.ts` `<app-festival-backdrop>` ชั้นพื้นหลังใน layout.html + login.html (absolute inset-0, pointer-events none, ซ่อนตอนพิมพ์) — **เทศกาลเดียวกับชุดเสมอ** (`activeFestival()` จาก `MascotService.outfit$` + `outfitPreview$`, ตรวจทุก 1 นาที)
  | `festival-backdrop-theme.ts` (ฟังก์ชันล้วน) `FESTIVAL_BACKDROPS` ลวดลาย/สี ต่อ id — **เพิ่มเทศกาลใน FESTIVALS ต้องเพิ่มลายด้วย** (spec ตรวจครบ) ลวดลาย SVG วาดในโค้ด (`motifSvg`, ห้ามอีโมจิ/ข้อความ) ความทึบ .14 / โหมดมืด .16 + brightness(2.2) (ตรวจด้วยภาพทั้ง 2 โหมด)
  | `system_settings.festival_backdrop_enabled` (ไม่มีค่า = เปิด) ใน maintenance-status → `MascotService.setBackdropEnabled()` (login + ผู้ช่วย), สวิตช์ `#festival-backdrop-enabled` หน้าตั้งค่า (เห็นผลทันที) — Test: `shared/festival-backdrop.spec.ts`, `api/tests/login-mascot.test.js`
- **ปรับวันที่เปลี่ยนชุดอัตโนมัติเมื่อขึ้นปีใหม่ (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `system_settings.mascot_festival_auto` (ไม่มีค่า = เปิด) — `jobs/mascot-festival.js` ทุก 1 ชม. → `services/mascot-festival.js` `refreshFestivalDates()` เมื่อ `isRefreshDue()` (ไม่เคยดึง / ปีของเวลาไทยเปลี่ยน / ครบ 7 วัน; ล้มเหลวพัก 6 ชม.)
  ดึงไฟล์ iCalendar `mascot_festival_ics_url` (ว่าง = Google "วันหยุดในไทย" `DEFAULT_ICS_URL`; https เท่านั้น) → `parseHolidayIcs()` (ข้ามวันหยุดชดเชย/ตรุษจีนวันที่ 2–3, ชื่อไทย+อังกฤษ) → `mascot_festival_dates_auto` = { dates, fetched_at, last_try, error, count } — ล้มเหลว = คงวันที่เดิม
  — ⚠️ ปฏิทินนี้มีแค่ มาฆะ/วิสาขะ/อาสาฬหะ/ตรุษจีน (ไม่มีออกพรรษา ลอยกระทง ไหว้พระจันทร์ กินเจ) และวันพุทธของปีที่ยังไม่ประกาศจะยังไม่มี → frontend `mascot-lunar.ts` คำนวณต่อ: `datesFromAsalha()` (+1/+89/+118 วัน — ตรวจวันจริง 2563–2570), `chineseFestivalDates()` (Meeus: เดือนจีน = เดือนดับเวลาปักกิ่ง, เดือน 1/8/9 = เดือนที่มีจงชี่ 330°/180°/210°)
  — ⚠️ **ปัญหาปฏิทินจีนปี 2033**: สูตรได้ตรุษจีน 2034 ผิด → ตาราง `LUNAR_DATES['2034']` แก้ไว้ (ตารางมาก่อนคำนวณ) | ลำดับแหล่ง `festivalMainDate(f, y, dates, ext)`: admin → auto → table → derived/astro (`ext.compute` = เปิดอัตโนมัติ)
  | maintenance-status คืน `mascot_festival_auto` + `mascot_festival_dates_auto` (อ่านใน query เดียวกัน — ถูกเรียกทุก 3 วินาทีจากหน้า login) | `GET /mascot/festival-dates/status` + `POST /mascot/festival-dates/refresh` (isSuperAdmin, ไม่อยู่ใน PAGE_ACCESS_RULES)
  — Test: `api/tests/mascot-festival-dates.test.js` (fetchImpl/global.fetch stub — **ห้ามดึงปฏิทินจริงในชุดทดสอบ**), `shared/mascot/mascot-lunar.spec.ts`
- **แจ้งข่าว (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-news.ts` (ฟังก์ชันล้วน) `newsQueue()` = ประกาศ `is_active` + `mascot_announce` (คีย์ `a:id:updated_at` — แก้ประกาศ = แจ้งใหม่) → รุ่นล่าสุดของ `CHANGELOG` (`changelog/changelog-data.ts`) ภายใน `UPDATE_NEWS_DAYS` 30 วัน
  — ผู้ช่วยตรวจหลังเข้าระบบ 2.5 วินาที + `NEWS_POLL_MS` 10 นาที (GET /announcement/active), กำลังพูดอยู่ = ลองใหม่ 20 วินาที, รอผลรอบแรก = ไม่ทักหน้าใหม่ | "รับทราบ" = `MascotService.markNewsSeen()` (localStorage `kpi_mascot_news_seen_<id>`; ข่าวอัปเดตบันทึกทุกรุ่น), "ไว้ทีหลัง" = ไม่แจ้งซ้ำรอบนี้ | เมนู `news:open` แสดงเสมอ
  — ⚠️ ผู้ช่วยโหลด CHANGELOG ด้วย dynamic import (นำเข้าตรง = initial bundle +470 KB เพราะผู้ช่วยอยู่ใน layout) | พูดเฉพาะ `NEWS_SAY` (มีไฟล์เสียง) เนื้อหาในกล่อง | `system_announcements.mascot_announce/mascot_text` (≤ 300 ข้อความล้วน — `mascotFields()` routes/announcements.js), `system_settings.mascot_news_enabled` (ปิดเฉพาะข่าวอัปเดต) | Test: `mascot-news.spec.ts`, `api/tests/mascot-news.test.js`
- **ห้ามใช้อีโมจิในบทพูด** (บางเครื่องแสดงเป็นกล่อง) | Test: `shared/mascot/mascot.spec.ts` (ทุกตัวเลือกชี้บทที่มีจริง, ทุกท่าค่าครบ), `login.spec.ts`, `login-mascot.spec.ts`

### น้องคิดดีบินในหน้าเข้าสู่ระบบ (19 พ.ย. 2569 — ผู้ใช้เลือก: 3 มิติด้วย CSS, เปิด-ปิด 2 ชั้น — ระยะที่ 1 ด้านบนแทนการแสดงผลแล้ว คงสวิตช์เปิด-ปิดเดิม)
- `shared/login-mascot.ts` `<app-login-mascot>`: ภาพ `public/mascot/korat-d-fly.webp` (สร้างด้วย `node tools/video-guide/build-mascot.js --full <ไฟล์> 260` — ไม่แก้ด้วยมือ) ซ้อนหลายชั้นตามแกน Z = ความหนา
  + หมุนตามความเร็ว (`poseOf()`) + ย่อ/ขยายตามความลึก + เงาพื้น + ไอพ่น — การเคลื่อนที่ `stepFly()` (ฟังก์ชันล้วน) รันนอก Angular zone ด้วย requestAnimationFrame แก้ style ตรง (ห้ามผูกกับ change detection)
  — ทับ `[data-login-card]` = z-index 5 (หลังเนื้อหา z-10) + pointer-events none (**ห้ามบังช่องกรอก/ปุ่มเข้าสู่ระบบ**) | prefers-reduced-motion = ลอยนิ่ง
- เปิด-ปิด: `system_settings.login_mascot_enabled` (ไม่มีค่า = เปิด) ส่งใน `GET /system/maintenance-status` (public) — สวิตช์ในหน้าตั้งค่าระบบ (`#login-mascot-enabled`)
  + ผู้เข้าชมซ่อนเองด้วยปุ่ม `#btn-login-mascot` (localStorage `kpi_login_mascot` = off) — Test: `api/tests/login-mascot.test.js`, `shared/login-mascot.spec.ts`, `login.spec.ts`

### SSO Login (ProviderID MOPH + ThaID DGA)
- Settings (super_admin): toggle เปิด/ปิด + กรอก OAuth config (client_id, secret, auth_url, token_url, userinfo_url, redirect_uri, scope)
- เก็บใน `system_settings` keys: `<provider>_{enabled,client_id,client_secret,auth_url,token_url,userinfo_url,redirect_uri,scope}`
- Backend endpoints (public, GET): `/auth/{providerid|thaid}/{start|callback}` — OAuth 2.0 Authorization Code flow
  - state CSRF stored in in-memory Map (`_ssoStateMap`, 10 min TTL, cleanup every 60s)
  - `start`: redirect → MOPH/DGA auth URL with state
  - `callback`: exchange code → access_token → userinfo → extract `cid|citizen_id|national_id|pid|sub` → SHA-256 hash → match `users.cid`
  - **ปฏิเสธ user ใหม่**: ถ้าไม่พบ cid hash → redirect กลับ `/login?sso_error=...` ให้ลงทะเบียนก่อน
  - สำเร็จ → issue JWT + active_session_id + log `login_logs` (status: `success_sso_<provider>`) → redirect `/login?sso_token=<jwt>&sso_user=<base64>&sso_provider=<p>`
- Frontend login.ts:
  - `loginWithProviderID()` / `loginWithThaID()` → `window.location.href = ${apiUrl}/auth/<p>/start`
  - `ngOnInit` → `handleSsoCallback()` อ่าน query → save token+user → redirect dashboard | แสดง error
- Frontend Settings: OAuth config form (input type=password สำหรับ client_secret พร้อมปุ่ม show/hide)
- maintenance-status endpoint (public) คืน `thaid_enabled` + `providerid_enabled` — login/register poll ทุก 3s

### เข้าสู่ระบบอัตโนมัติจาก KHD (9 พ.ย. 2569 — ผู้ใช้เลือก: JWT รหัสลับร่วม ไม่มีรหัสผ่าน, บัญชีใช้อยู่ที่อื่น = ถามก่อน, URL ตั้งได้จากหน้าตั้งค่า)
- KHD เปิด `<khd_sso_login_url>?khd_token=<JWT>` (`?token=` เป็นของ ThaID/ProviderID — ห้ามใช้ร่วม) — สเปกสำหรับทีม KHD: `docs/khd-sso-spec.md`
- `POST /auth/khd/login { token, force_login }` (public, **เฉพาะ loginIpLimiter** — loginLimiter แยกตาม username ใน body ซึ่งไม่มี = NAT เดียวโดนบล็อกทั้งหน่วยงาน):
  `jwt.verify` HS256 เท่านั้น + iss/aud + clockTolerance 30s, ต้องมี iat/exp (exp − iat ≤ 300) + jti, ชื่อผู้ใช้จาก `username` หรือ `sub` — jti จำใน Map **เมื่อสำเร็จเท่านั้น**
  (409 แล้วกด "เข้าใช้ที่นี่" ส่ง token เดิม + force_login ได้) — process เดียว | ผิด = 401 `KHD_TOKEN_INVALID` (เหตุผลจริงอยู่ใน login_logs), ไม่พบผู้ใช้ 401 `KHD_USER_NOT_FOUND`, ปิดใช้งาน 403 `KHD_SSO_DISABLED`
- **`completeLogin(req, res, user, opts)` (routes/auth.js)** = ส่วนหลังรหัสผ่านถูกของ `POST /login` (แยกคำต่อคำ) ใช้ร่วมทั้ง 2 เส้นทาง — สถานะบัญชี, 409 CONCURRENT_LOGIN, session, JWT 8 ชม., แจ้งเตือน (`method: 'khd'` → "KHD")
  — ช่องทางเข้าสู่ระบบใหม่ที่ยืนยันตัวตนแล้วให้เรียก helper นี้ ห้ามเขียนการออก session ซ้ำ | KHD ไม่บังคับเปลี่ยนรหัสผ่าน (`noForceChange`)
- ตั้งค่า `system_settings`: `khd_sso_enabled`, `khd_sso_url` (ค่าตั้งต้น https://khd.moph.go.th/ — iss ที่ยอมรับ = ชื่อโฮสต์ ถ้าไม่ตั้ง `khd_sso_issuer`), `khd_sso_login_url`, `khd_sso_audience` (khupskpi),
  `khd_sso_secret_enc` (bkEncrypt — **`GET /settings` ตัดคีย์นี้ออก**) — `getKhdSsoSettings()` ใน services/sso.js แคช 1 นาที | `GET|PUT /auth/khd/settings` (isSuperAdmin, PAGE_ACCESS_RULES exact → settings):
  URL ผ่าน `normalizeSsoUrl()` (https เท่านั้น / http เฉพาะ localhost), `generate_secret` คืนรหัสลับครั้งเดียว, `secret` ≥ 32 ตัวอักษร, เปิดโดยไม่มีรหัสลับ = 400 — **ห้าม hardcode URL ของ KHD ในโค้ดใหม่**
- Frontend: `login.ts` `handleKhdTokenParam()` (ก่อน ThaID — ล้าง token จาก URL ทันที คงพารามิเตอร์อื่น) → `loginWithKhdToken()` ใช้ `showConcurrentLoginDialog()`/`showAnnouncementThenDashboard()` ร่วมกับ login ปกติ
  | การ์ด `shared/khd-sso-settings-card.ts` ในหน้าตั้งค่าระบบ — Test: `api/tests/khd-sso.test.js`, `login.spec.ts`, `shared/khd-sso-settings-card.spec.ts`

### Form Builder Field Types
- 7 ประเภท: text / number / textarea / select / score_option / date / checkbox
- **score_option** (ตัวเลือกพร้อม %) — กำหนดป้าย + ค่า% per option:
  - Editor format: `ป้าย = % per บรรทัด` (เช่น `ดีมาก = 100\nดี = 80\nพอใช้ = 60`)
  - Storage: `field_options` JSON `[{label: "ดีมาก", percentage: 100}, ...]`
  - Backend `saveFormSchema`: สร้าง column `<field>_pct DECIMAL(10,2)` เพิ่ม + ALTER TABLE เมื่อแก้ schema
  - Backend `POST /dynamic-data`: อ่าน schema → match selected label → auto-set `<field>_pct` ก่อน INSERT/UPDATE
  - **Sync เข้า kpi_results.actual_value:** ถ้า `actual_value_field` เป็น score_option → sync **%** (จาก `<field>_pct`) ไม่ใช่ label
    - JOIN `kpi_form_fields` ใน sync query เพื่อรู้ field_type
    - dashboard/chart/report ทั้งระบบใช้ตัวเลข % คำนวณได้ตรง
- **select** (legacy) — string array, ไม่มี % column

### Dashboard Dynamic Form Modal (Grid 6×2 — 12 เดือน)
- Modal เปิดจากปุ่ม `fa-clipboard-list` ใน dashboard row → **Grid 6 คอลัมน์ × 2 แถว** เดือนละ 1 card (responsive: lg=6 / md=4 / sm=3 / mobile=2)
- Card header: ชื่อเดือน + check icon (สถานะมีข้อมูล) + fields ภายในใช้ space-y-2
- โหมดดูอย่างเดียว ↔ แก้ไข (ปุ่ม "แก้ไขข้อมูลรายเดือน")
- Batch save: ส่ง POST /dynamic-data เฉพาะเดือนที่เปลี่ยน (snapshot vs current) + แสดง progress N/12
- score_option cell: dropdown แสดง "label (X%)" + badge สีม่วงด้านขวาแสดง `= X%`
- card สีเขียวอ่อน = มีข้อมูล / สีเหลือง+shadow = edit แล้วเปลี่ยน / hover = ขอบม่วง
- modal max-w-5xl (รองรับ 6 cols ใน lg) — ทุกเดือนเห็นพร้อมกันโดยไม่ต้อง scroll
- `parseFieldOptions()` ใช้ `_parsedOptionsCache Map<string, any[]>` กัน NG0103 infinite CD
- Tab "ข้อมูลที่บันทึก" (list view) ยังอยู่เป็น history fallback
- `kpi_form_fields.field_type` ENUM ต้องรวม `'score_option'` (auto ALTER MODIFY COLUMN ใน server startup)

### Sub-Indicators (ตัวชี้วัดย่อย)
- `kpi_sub_indicators` — metadata ของตัวชี้วัดย่อย (FK → kpi_indicators.id, CASCADE delete)
- `kpi_sub_results` — ผลงานย่อย per hospcode×month (UNIQUE: sub+year+hospcode+month)
- CRUD endpoints: `/sub-indicators` (GET/POST/PUT/DELETE/toggle-active)
- Result: `GET /sub-results` / `POST /sub-results/upsert` / `DELETE`
- **Aggregate**: `loadSubAggregates(conn, {indicatorId, yearBh, hospcode})` (server.js) — ใช้ร่วมทุกจุด: `GET /sub-results/summary`,
  `performKpiExport`, `checkKpiChanges` (ทั้งโหมดปกติและ `use_sub_indicator_export`) — **ห้ามเขียน SQL AVG แยกเองอีก**
  - ค่ารายเดือน (m10–m09) = **ผลรวมผลงานข้อย่อย ÷ จำนวนตัวชี้วัดย่อยที่เปิดใช้งานทั้งหมด** (แก้ 11 ต.ค. 2569 ตามที่ผู้ใช้ขอ: ข้อที่ไม่ได้
    บันทึก = 0 โดยไม่ต้องบันทึก 0 เอง — เดิมใช้ SQL AVG หารเฉพาะข้อที่มีการบันทึก ผลงานสูงเกินจริงเมื่อบันทึกไม่ครบ)
  - **ยกยอดผลงานล่าสุดของแต่ละข้อ (12 ต.ค. 2569 ตามที่ผู้ใช้ขอ):** ข้อที่ไม่ได้บันทึกในเดือนนั้นใช้ผลงานล่าสุดของข้อนั้นจากเดือนก่อนหน้าใน
    ปีงบเดียวกัน (ไล่ ต.ค. → ก.ย., ยังไม่เคยบันทึกเลย = 0) → ข้อที่ผ่านแล้วไม่ต้องบันทึกซ้ำ บันทึกเฉพาะข้อที่ยังไม่ผ่าน/ค่าเปลี่ยน —
    ต้องการให้ข้อใดเป็น 0 ต้องบันทึก 0 (`POST /sub-results/upsert` เก็บเลข 0 ไว้ ไม่แปลงเป็นค่าว่าง) — ไม่ยกยอดข้ามปีงบ และไม่ยกยอดย้อนหลัง
  - เดือนที่ไม่มีข้อใดบันทึกเลย = null (ห้ามเป็น 0 และห้ามยกยอดทั้งเดือน — ไม่งั้นเดือนในอนาคตมีค่าทั้งหมดและ "เดือนล่าสุด" ผิด) / นับเฉพาะข้อย่อย is_active = 1
    / ค่าที่ไม่ใช่ตัวเลขไม่นับเป็นผลงาน
  - avg_target = เฉลี่ยเป้าหมายของข้อย่อยที่มีเป้าหมาย (เป้าหมายที่บันทึกเดือน ต.ค. → ไม่มีใช้ `kpi_sub_indicators.target_percentage`
    เหมือนที่ modal แสดง) — sub_count = จำนวนข้อย่อยที่เปิดใช้งาน
  - Frontend `getSubMonthlyAggregates()` (แถว "ผลงานรวมรายเดือน" ท้ายตาราง + การ์ดสรุป `getSubModalAverage()` ใน modal) ใช้ตรรกะเดียวกัน — Test: `api/tests/sub-average.test.js`, `dashboard.spec.ts`
- Dashboard main row: merge sub summary → override target_value + monthly + last_actual
  - `_mainOriginal` เก็บ raw values ก่อน override
  - `_fromSubSummary` flag = true เมื่อถูก override
  - **Edit mode ต้องคืน raw values** ก่อน snapshot `_original` — ไม่งั้น save จะเจอ "no changes"
    เพราะ `applySubSummaryToKpiData` override ค่า user's edit กลับเป็น AVG
  - `applySubSummaryToKpiData()` early-return ถ้า `isEditing === true`
  - ออกจากโหมด edit + save success → call `applySubSummaryToKpiData()` ใหม่เพื่อแสดง AVG
- Modal บันทึกผลย่อย: ตาราง 12 เดือน (ไม่ใช้ dropdown) + คอลัมน์ ผลงาน + %
- **นำเข้า Excel ใน modal บันทึกผลย่อย (12 ต.ค. 2569):** ปุ่ม "แบบฟอร์ม Excel" (`downloadSubExcelTemplate()`) / "นำเข้า Excel" เฉพาะ `subEditMode`
  (`onSubExcelFileSelected()` → `importSubAoa()`) — ตรรกะเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-sub-excel.ts` (`buildSubTemplateAoa`,
  `parseSubImportAoa`, `planSubImport`, `applySubChanges`) — หลักการเดียวกับการนำเข้าของตารางหลัก: **เติมค่าลง `subResultList` เท่านั้น ไม่เรียก API เอง**
  ผู้ใช้กด "บันทึกทั้งหมด" ผ่าน `saveSubResults()` เดิม (การล็อคตรวจที่ `/sub-results/upsert`) — จับคู่แถวด้วย `sub_indicator_id`, แถวที่ hospcode/ปีงบ
  ไม่ตรงกับ modal = ไม่นำเข้า (กันไฟล์ของหน่วยบริการอื่นทับ), ช่องว่าง = ไม่เปลี่ยนค่าเดิม, ค่า 0 นำเข้าได้ — Test: `shared/kpi-sub-excel.spec.ts`, `dashboard.spec.ts`
  — ชื่อไฟล์ = `subTemplateFileName(ctx)` (6 พ.ย. 2569): `KPI_ผลงานตัวชี้วัดย่อย_ข้อ<item_no>_<ชื่อตัวชี้วัดหลัก>_ปีงบ<ปี>_<หน่วยบริการ>.xlsx` (ไม่มีเลขข้อ = ไม่ใส่ส่วน "ข้อ")
- `formatNum()` helper: จำนวนเต็มไม่มีทศนิยม (70), มีเศษ 2 ตำแหน่ง (70.50)

### ตัวชี้วัด 3 ระดับ: หลัก 1 → ย่อย 1.1 → กิจกรรม 1.1.1 (เพิ่ม 18 ต.ค. 2569)
- ต่อจากของเดิม: หลัก = `kpi_indicators`, ย่อย = `kpi_sub_indicators`, **กิจกรรม** = ตารางใหม่ `kpi_sub_activities` (FK → ข้อย่อย CASCADE,
  `value_type` ENUM('number','check'), `item_no`) + ผลงาน `kpi_activity_results` (โครงเดียวกับ `kpi_sub_results`, UNIQUE activity+year+hospcode+month,
  แบบ check เก็บ `'1'`/`'0'`) — สร้างด้วย `CREATE TABLE IF NOT EXISTS` ใน server.js (ไม่ต้องเพิ่มใน `schema.sql`)
- โหมดคำนวณ **ค่าตั้งต้น = พฤติกรรมเดิมทุกประการ**: `kpi_indicators.sub_rollup_mode` ('auto' = หลักคำนวณจากข้อย่อย / 'manual' = กรอกเอง ข้อย่อยแสดงประกอบ),
  `kpi_sub_indicators.rollup_mode` ('manual' = กรอกเอง / 'auto' = คำนวณจากกิจกรรม — auto ที่ยังไม่มีกิจกรรมเปิดใช้งาน = ใช้ค่าที่กรอกเอง), `item_no` VARCHAR(20)
  ทั้ง 3 ระดับ (ว่าง = `itemNumber()` สร้างจากเลขแม่ + ลำดับ) — `/indicators` และ `/sub-indicators` POST/PUT ผ่าน `saveHierarchyFields()` **อัปเดตเฉพาะเมื่อส่งฟิลด์มา**
  (ผู้เรียกเดิม เช่น KHD sync/นำเข้า ไม่เปลี่ยนค่า)
- การคำนวณ: `api/kpi-rollup.js` = `frontend/src/app/shared/kpi-rollup.ts` (**2 สำเนาต้องตรงกัน** + fixture ร่วม `api/tests/fixtures/rollup-cases.json` =
  `shared/kpi-rollup.cases.json` jest บังคับตรงกัน) — `rollupMonthly()` กติกาเดียวกับข้อย่อย→หลัก (ยกยอด, ÷ จำนวนทั้งหมด, เดือนว่าง = null), `activityValue()` check = 100/0
  - Backend: `loadEffectiveSubMonthly()` (ค่ารายเดือนที่มีผลของแต่ละข้อย่อย) ใช้ร่วม `loadSubAggregates()` และคอลัมน์รายข้อของ Export (`loadSubExportMonthMap()`
    ใน `performKpiExport`/`checkKpiChanges` — ข้อกรอกเองส่งข้อความเดิมทุกตัวอักษร กันตาราง export เห็นว่า "เปลี่ยน") — **ห้ามอ่าน `kpi_sub_results` ตรงเพื่อคำนวณผลงานหลักอีก**
  - `loadSubAggregates()` คืน `sub_rollup_mode` — Export merge และ `applySubSummaryToKpiData()` **ข้ามตัวชี้วัดหลักแบบ 'manual'**
- Endpoints: `/sub-activities` CRUD (`requireAction('kpi-manage', add|edit)`, DELETE = `isSuperAdmin` + บล็อคถ้ามีผลงาน), `GET /hierarchy-results`
  (โครงสร้าง+ผลงาน 1 แถว, ตรวจขอบเขตหน่วยบริการ `canAccessHospcode()`), `POST /hierarchy-results/save` (transaction: ขอบเขตหน่วยบริการ, ปิดการคีย์ของระบบ
  `getDataEntryLockState()` สำหรับ role ที่ไม่ใช่ admin, dept ตัวเองสำหรับ user, ล็อคจากการอนุมัติ, สิทธิ์ `can_edit_actual/target`, **ห้ามกรอกข้อย่อยที่คำนวณจากกิจกรรม**
  — `/sub-results/upsert` เดิมก็ปฏิเสธข้อนั้นด้วย) — cascade อนุมัติ/ส่งกลับ/ปลดล็อค/อุทธรณ์/ปลดล็อคทั้งปี, bulk delete 2 จุด และ delete guard ของ `/indicators/:id` ครอบคลุมกิจกรรมแล้ว
- Frontend: kpi-manage (เลขข้อ + โหมดหลักใน modal ตัวชี้วัด, โหมด/เลขข้อในฟอร์มข้อย่อย, modal กิจกรรม `openActModal()`) — dashboard ตาราง desktop: ปุ่ม ▶ ใน col-3
  (`toggleHier()` โหลดแบบ lazy ต่อ indicator|hospcode|ปีงบ) แถวลูกเรียงใต้แถวหลัก (`hierRows()`), **rowspan ของหมวดหมู่หลักต้องรวมแถวลูก** (`hierRowSpan(all, i)`),
  แก้ไขเฉพาะระดับกรอกเอง (`canEditHierRow()`), บันทึกด้วยปุ่ม "บันทึก" เดิม (`saveKpiData()` รวม `collectHierChanges()` ในหน้ายืนยัน → `saveHierChanges()` ก่อนแถวหลัก)
  — ตรรกะแถวลูกเป็นฟังก์ชันล้วน `buildHierRows()`/`recomputeHierRows()` (export จาก dashboard.ts) — หน้าต่างบันทึกผลงานย่อยเดิม: ข้อ auto อ่านอย่างเดียว ค่ามาจากกิจกรรม
- **กราฟ/รายงาน (`kpi_summary`) อ่านผลงานจากข้อย่อย/กิจกรรมด้วย** (18 ต.ค. 2569): `mergeSubIntoSummary()` นำค่ารายเดือน/เป้าหมายจาก `loadSubAggregates()`
  ทับช่องที่ข้อย่อยมีค่า (ช่องที่ไม่มีคงค่าจาก `kpi_results` — กติกาเดียวกับ `applySubSummaryToKpiData()` หน้าบันทึกผลงาน) และสร้างแถวให้คู่ที่ไม่มีใน `kpi_results`
  (สถานะ/ล็อคจากผลงานย่อย/กิจกรรม) เฉพาะหลักแบบ auto — เรียกใน `refreshSummaryPairs()` (ก่อน `recomputeSummaryLastActual()`) และ `/refresh-summary/batch`
  (`/refresh-summary/prepare` รวมตัวชี้วัดที่มีผลงานเฉพาะข้อย่อย/กิจกรรม) — บันทึกผลงานข้อย่อย/กิจกรรม (`/hierarchy-results/save`, `/sub-results/upsert`)
  เรียก `refreshSummaryAfterSubSave()` (refresh เฉพาะตัวชี้วัด×ปีงบ แบบ fire-and-forget) — `/dashboard-stats` นับกลุ่มงานที่บันทึก + คู่รอตรวจสอบจากข้อย่อย/กิจกรรมด้วย
  (เดิมคำนวณ `recordedCount` รวมข้อย่อยแล้วแต่ส่งค่าจาก kpi_results — แก้แล้ว)
- **ต้นไม้หลายระดับ (20 ต.ค. 2569 — หลัก 1 → ย่อย 1.1 → ย่อยระดับ 2 1.1.1 → กิจกรรม 1.1.1.1):** `kpi_sub_indicators.parent_sub_id` (FK ตัวเอง CASCADE)
  — **ทุกข้อย่อยทุกระดับเก็บ `indicator_id` ของตัวชี้วัดหลัก** (การอนุมัติ/ล็อค/ลบ/สถิติที่ JOIN `si.indicator_id` จึงครอบคลุมทุกระดับ — ห้ามเปลี่ยน)
  ระดับ: หลัก = 1, ย่อยบนสุด = 2, ลูก = พ่อ + 1, กิจกรรม = ระดับข้อแม่ + 1 — สูงสุด `system_settings.kpi_hierarchy_max_levels` (ค่าตั้งต้น 4, 3–6, หน้าตั้งค่าระบบ)
  ข้อย่อยใหม่ ≤ max − 1, กิจกรรม ≤ max (`POST /sub-indicators` ตรวจข้อแม่ต่างตัวชี้วัด/เกินระดับ → 400; PUT ไม่เปลี่ยนข้อแม่)
  - คำนวณ: `rollupTree(nodes, values)` + `isRolledNode()` ใน `kpi-rollup` (2 สำเนา + fixture `tree`) — "คำนวณจากระดับล่าง" = auto และมีลูกที่เปิดใช้งาน (ข้อย่อยลูก + กิจกรรม
    รวมกัน, กันวนลูป) ใช้ทุกจุดแทนกฎ "มีกิจกรรม" เดิม: `rolledSubIds()` (save guard + `/sub-results/upsert`), `loadEffectiveSubMonthly()`, export calc_mode
    — ข้อที่ข้อแม่ปิดใช้งาน = ซ่อนทั้งกิ่ง (`activeSubTree()`) — **ตัวชี้วัดหลัก/`avg_target`/`sub_count`/คอลัมน์รายข้อ `use_sub_indicator_export` ใช้เฉพาะข้อย่อยระดับบนสุด**
  - เลขข้อ: ลูกที่เป็นข้อย่อยได้ลำดับ 1..n ก่อน แล้วกิจกรรมต่อลำดับ (n+1…) — `shared/sub-tree.ts` `orderSubTree()` (kpi-manage + หน้าต่างบันทึกผลงานย่อย), `buildHierRows()` (dashboard)
  - `DELETE /sub-indicators/:id` ปฏิเสธถ้าข้อนี้/ข้อลูก/กิจกรรมใต้ลงไปมีผลงาน (เดิม CASCADE ลบผลงานเงียบๆ)
  - `_items`: PK (hospcode, byear, **item_kind**, item_id), `item_level` = ระดับจริง — `ensureItemsTable()` ย้ายตารางเดิม (backfill item_kind จาก item_level 3 = activity)
  - Test: `api/tests/hierarchy-tree.test.js`, `kpi-rollup.test.js` (tree), `shared/sub-tree.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- นอกขอบเขต: `weight` ยังไม่ใช้คำนวณ, มุมมองการ์ดมือถือ (ใช้หน้าต่างบันทึกผลงานย่อยเดิม)
- ทดสอบหน้าจอ (18 ต.ค. 2569): backend ชุดที่ 2 พอร์ต 3710 ชี้ `khups_kpi_test_db` + บล็อกการเชื่อมต่อออกนอกเครื่อง (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
  + Playwright เปลี่ยนคำขอ :3700 → :3710 — ⚠️ อย่ารัน `npm test` ระหว่างทดสอบหน้าจอ: `cleanupTestUsers()` ลบผู้ใช้ `test_*` ทุกคนในฐานทดสอบ (รวมบัญชี `test_e2e_*`)
- Test: `api/tests/hierarchy.test.js`, `api/tests/kpi-rollup.test.js`, `shared/kpi-rollup.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### อนุมัติผู้สมัครใหม่อัตโนมัติ + ส่งผู้ใช้ใหม่ขึ้น KHD (13 พ.ย. 2569 — ผู้ใช้เลือก: ทุกบทบาท + แจ้ง super_admin, เวลา = หลังลงทะเบียน, ส่ง KHD ทั้งทันทีและตามรอบ)
- ตาราง `user_registrations` (user_id PK, registered_at, source, auto_approved_at) + `user_khd_sync` (user_id PK, synced_at, last_error, attempts) — **ไม่เพิ่มคอลัมน์ใน users**
  (Users Data Sync จะ ALTER ADD COLUMN ตาราง users ของ KHD ตาม) | บันทึกเวลาลงทะเบียน: `/register` (self_register) และ POST /users ที่รออนุมัติ (admin_created)
  — **ผู้ที่รออนุมัติอยู่ก่อนไม่มีแถว = ไม่ถูกอนุมัติอัตโนมัติ** (ผู้ใช้: "เช็คเวลาเฉพาะเมื่อมีการลงทะเบียนมาใหม่")
- ตั้งค่า system_settings `user_auto_approve_enabled/_delay_min` (1–10080 นาที), `user_khd_sync_on_approve`, `user_khd_sync_schedule_enabled/_time` — `GET|PUT /user-approval/settings`,
  `POST /user-approval/run { task: approve|sync }` (isSuperAdmin, path ไม่อยู่ใต้ /users) | UI `shared/user-approval-settings-card.ts` ในหน้าตั้งค่าระบบ
- `jobs/user-approval.js` ตรวจทุก 30 วินาที: อนุมัติ (approved_by NULL, log `AUTO_APPROVE_USER`, LINE/อีเมลถึงผู้สมัครเหมือนกดเอง, notifications + notifyAdmins ถึง super_admin)
  แล้วส่งขึ้น KHD ทันทีถ้าเปิด | **ช่องทางแจ้ง super_admin (14 พ.ย. 2569):** `user_approval_notify` / `user_khd_sync_notify` (JSON inapp/email/telegram/line [+ failedOnly]) — `notifyChannels()`:
  inapp = notifications ทุก super_admin, ช่องอื่น = `notifyAdmins(…, { email, telegram, line })` | ค่าตั้งต้น อนุมัติ = ทุกช่อง, ส่ง KHD = ในระบบเฉพาะเมื่อไม่สำเร็จ | PUT ส่งบางช่อง = รวมกับค่าเดิม | ส่งรายวัน (`isSyncDue` ช่วง 2 นาที) = ผู้ใช้ใหม่ที่อนุมัติแล้วและยังส่งไม่สำเร็จ (attempts < 20) | PUT /users/:id/approve + POST /users (อนุมัติแล้ว) → `syncAfterApprove()`
- Test: `api/tests/user-auto-approve.test.js` (mock syncUsersToKhd + core/notify — ฐานทดสอบมีโทเคนจริง), `shared/user-approval-settings-card.spec.ts`

### วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569 — ผู้ใช้เลือก: เพิ่มคอลัมน์ใน users, ไม่มีหลักฐาน = "ไม่มีข้อมูล", Sync กรองช่วงวันที่ + เลือกตามผลกรอง, กราฟรายเดือน + ระยะเวลารออนุมัติ + คอลัมน์ในรายชื่อเจาะลึก)
- `users.registered_at` / `users.approved_at` DATETIME NULL (เวลาไทย) — เขียนที่ POST /register (registered_at), POST /users (registered_at + approved_at เมื่อ super_admin สร้างแบบอนุมัติทันที), `approveUser()` (approved_at — กดอนุมัติ/อนุมัติอัตโนมัติ) — **ช่องทางใหม่ที่สร้าง/อนุมัติผู้ใช้ต้องเขียน 2 คอลัมน์นี้ด้วย**
- ผู้ใช้เดิม: `services/user-dates.js` `backfillUserDates()` ใน migration (เฉพาะช่องว่าง รันซ้ำได้) จากหลักฐานจริงเท่านั้น — user_registrations, system_logs (INSERT / APPROVE_USER / AUTO_APPROVE_USER ที่ชื่อผู้ใช้ใน new_value ตรง — กันรหัสผู้ใช้ถูกใช้ซ้ำ), สร้างพร้อมอนุมัติ (actor = approved_by ไม่มี log อนุมัติ) — **ห้ามเดาวันที่** (ฐานจริง 15 ธ.ค. 2569: 52 คน มีหลักฐานแค่ 1–2 คน)
- GET /users คืน `DATE_FORMAT(…'%Y-%m-%d %H:%i:%s')` | GET /users/stats `?date_field=registered|approved&date_from&date_to` (`parseUserDateFilter`/`userDateClause` รวมวันปลาย ไม่มีวันที่ = ไม่ผ่าน) มีผลกับ summary/byX + `monthly` (ในกลุ่มที่กรอง) + `wait` (`waitStats` — สร้างพร้อมอนุมัติ = instant ไม่นับค่าเฉลี่ย) + `dateCoverage` (ไม่ขึ้นกับตัวกรอง)
- หน้าจอ: `shared/user-dates.ts` (`inUserDateRange` ความหมายเดียวกับ backend — รายชื่อเจาะลึก `drillUsers` กรองด้วย `appliedStatsDate` ให้ตรงกับการ์ด, ค่า ISO จาก sync-compare แปลงเป็นเวลาไทย) | แท็บสถิติ `#stats-date-filter` `#stats-monthly` (`monthlyBars` คำนวณตอนโหลด) `#stats-wait` | Data Synchronization `#sync-date-filter` → `reselectSyncByDate()` เลือกเฉพาะ different/local_only ในช่วง
- ⚠️ 2 คอลัมน์ใหม่ถูก ALTER ADD ใน users ของ KHD ตอน Sync (ผู้ใช้รับทราบ — ไม่ต้องการให้ตั้ง "ไม่ต้อง sync" ในแท็บ Mapping) และผู้ใช้ที่มีวันที่จะขึ้น "ต่างกัน" จนกว่าจะ Sync | Test: `api/tests/user-dates.test.js`, `shared/user-dates.spec.ts`, `user-management.spec.ts`

### Users Data Sync (Local ↔ KHD)
- `GET /users/sync-compare` — เทียบ 4 สถานะ (matched/different/local_only/khd_only) — แต่ละ user ใน `different[]`
  แนบ `_diff: [{field, khd_field?, local_value, khd_value}]` (เก็บทุก field ที่ต่างกันจริง ไม่ break ที่ตัวแรก)
  พร้อม `sync_config: {exclude, mapping}` บอก context ว่ากำลังใช้ config ไหนอยู่
- `POST /users/sync-to-khd` — UPSERT batch 100 rows (สร้างตารางใน KHD อัตโนมัติถ้ายังไม่มี — เฉพาะทิศทาง
  Local→KHD คอลัมน์ที่ Local มีแต่ KHD ไม่มี ยังคง auto-ALTER ADD COLUMN เหมือนเดิม) — เขียนลงคอลัมน์ปลายทางตาม
  mapping ที่ตั้งไว้ (ถ้ามี) แทนชื่อคอลัมน์เดิม
- `GET /users/structure-compare` (super_admin) — `SHOW COLUMNS FROM users` เทียบ local vs KHD เฉพาะตาราง
  `users` (ใช้ helper `diffTableColumns()` ร่วมกับ `/db-compare`) — **รายงานอย่างเดียว ไม่แก้โครงสร้าง KHD
  อัตโนมัติ** เพราะ KHD.users ถูกใช้ร่วมกับระบบอื่นจริง (พบว่ามี user มากกว่า Local หลายเท่า)
- `GET /users/sync-mapping` + `PUT /users/sync-mapping` (super_admin) — ตั้งค่า column mapping (local field ↔
  KHD field ที่ชื่อไม่ตรงกัน) + exclude list (คอลัมน์ที่ไม่ต้อง sync/เทียบเลย) เก็บใน `system_settings` keys
  `users_sync_field_mapping` (JSON object) + `users_sync_exclude_columns` (JSON array) — default exclude
  seed คอลัมน์ session/tracking ที่เปลี่ยนตลอดเวลา (`last_seen_at`, `active_session_id`, `session_started_at`,
  `last_seen_ip`, `last_seen_ua`, `kicked_by_ip`, `kicked_by_ua`, `kicked_at`, `temp_password`,
  `temp_password_expiry`, `must_change_password`) กันขึ้น "ต่างกัน" ปลอมๆ บัง diff จริงของ role/cid — mapping
  default ว่าง (ไม่ pre-seed `cid→cid_hash` แม้จะรู้ว่าน่าจะถูก ให้ super_admin ยืนยันเองหลังดูรายงานโครงสร้าง)
  - **⚠️ ต้องประกาศ route ตรงตัว (`/users/sync-mapping`) ก่อน `/users/:id` เสมอ** — Express จับ path ตามลำดับ
    ประกาศ ถ้าวางหลัง wildcard route จะโดน `/users/:id` ดักจับ "sync-mapping" เป็นค่า `:id` ไปเงียบๆ (เจอบั๊กนี้
    จริงตอนพัฒนา แก้โดยย้าย `PUT /users/sync-mapping` มาก่อน `PUT /users/:id`)
  - `system_settings.setting_value` widen จาก `VARCHAR(255)` → `TEXT` แล้ว (migration auto-run) เพราะ JSON ของ
    exclude list เกือบเต็ม 255 ตัวอักษรตั้งแต่ default
- Log: `USERS_SYNC_TO_KHD`, `USERS_SYNC_MAPPING_UPDATE` ใน system_logs
- UI: ปุ่ม "Data Synchronization" ใน user-management (เฉพาะ super_admin) → modal 3 แท็บ (ใช้ `[hidden]` ไม่ใช่
  `*ngIf` กันโหลดซ้ำ): **เปรียบเทียบข้อมูล** (ตารางเดิม + แถวขยายดู field diff รายคนได้), **ตรวจสอบโครงสร้าง
  ตาราง** (ปุ่มเทียบ SHOW COLUMNS + diff chip list สไตล์เดียวกับ `db-compare.html`), **ตั้งค่า Mapping** (ตาราง
  input ชื่อคอลัมน์ปลายทาง + checkbox exclude ต่อคอลัมน์)

### Export KPI Tables
- Endpoint: `POST /export-kpi-tables` — สร้าง/อัปเดตตาราง MySQL แยกรายตัวชี้วัด
- **Export 3 ระดับ — ตาราง `<table_process>_items` (18 ต.ค. 2569):** เปิดรายตัวชี้วัดด้วย `kpi_indicators.export_items` (ค่าตั้งต้น 0, checkbox ใน modal
  kpi-manage ผ่าน `saveHierarchyFields()`) — 1 แถว = หน่วยบริการ × ปีงบ × ข้อย่อย (item_level 2) หรือกิจกรรม (3), PK (hospcode, byear, item_level, item_id)
  คอลัมน์ item_no/parent_no/item_name/value_type ('sub'|'number'|'check')/calc_mode/target/result/m10…m09 — `buildItemExportRows()` ใช้
  `loadSubExportMonthMap()` (ข้อ auto = จากกิจกรรม) กิจกรรมทำแล้ว/ยังไม่ทำ = 100/0, เลขข้อ `kpiRollup.itemNumber()` (สำเนาเดียวกับ frontend + fixture ร่วม)
  — `writeItemsTable()` เทียบเนื้อหา (`diffItemsTable()`) UPSERT เฉพาะที่เปลี่ยน + **ลบแถวของรายการที่ปิด/ลบแล้ว (เฉพาะปีงบที่ส่งออก)** —
  สร้างตารางด้วย `ensureItemsTable()` **ก่อน** `beginTransaction` (DDL commit เอง) — `checkKpiChanges` นับการเปลี่ยนแปลงของตารางนี้ด้วย (status has_changes)
  — **ตารางหลักไม่เปลี่ยนคอลัมน์ และ `_items` ไม่เข้า Sync to KHD** (preview/sync ใช้เฉพาะชื่อ table_process — ผู้ใช้เลือกเก็บในระบบเท่านั้น)
  — table_process ยาวเกิน 58 ตัวอักษร = ข้าม (แจ้งเหตุผลใน `items.skipped`) — Test: `api/tests/export-items.test.js`, `export-kpi.spec.ts`
- Core function: `performKpiExport(year_bh, indicator_ids, userId)` — ใช้ร่วมกับ scheduler
- **Prefilter (3 sources):** สร้างเฉพาะ indicator ที่มีข้อมูลใน source ใดsource หนึ่ง:
  1. `kpi_results` (target_value หรือ actual_value)
  2. `kpi_sub_results` (ผ่าน `kpi_sub_indicators.indicator_id` JOIN)
  3. `form_<table_process>` (year_bh ตรง + indicator_id ตรง OR NULL)
- Content-based diff: เปรียบเทียบค่าเดิมในตาราง export ทีละคอลัมน์ (ไม่ใช้ timestamp)
- `result` = **ค่าเดือนล่าสุดที่คีย์** (ไม่ใช่ SUM) — เหมือน `kpi_summary.last_actual`
- ตารางมีคอลัมน์เดือน (m10-m09) เสมอ + form fields ถ้ามี (ไม่แยก hasForm)
- `emptyToNull()` แปลง `''` → `null` ก่อน INSERT (ป้องกัน DECIMAL error)
- **Build dataMap จาก kpi_results — แปลง '' → null ทันที** กัน block merge sub_results (string `''` ไม่ใช่ null/undefined)
- **Merge sub_results AVG เข้า dataMap** — เฉพาะ slot ที่ kpi_results ยังไม่มีค่า (รวมกรณี `''`):
  ```js
  if ((cur === undefined || cur === null || cur === '') && subRow[m] !== null) entry[m] = fmtNum(subRow[m]);
  ```
- **Form schema lookup** — `ORDER BY is_active DESC, id DESC LIMIT 1` (รับ inactive schema ด้วย)
- **Fallback infer fields:** ถ้าไม่มี schema เลย แต่ตาราง form_* มีอยู่ → SHOW COLUMNS แล้ว infer fields (ตัด standard columns)
- **Dynamic data fetch:** `WHERE year_bh = ? AND (indicator_id = ? OR indicator_id IS NULL)` + `ORDER BY hospcode, month_bh ASC` (latest wins)
- Hospcode normalize: `String(hc).trim()` ทุกจุด (กัน whitespace/type mismatch)
- Card counters นับตาม unique `table_process` (dedupe)
- **`hasActualData`**: hospcode ต้องมีเดือนใด ๆ ที่ `actual_value` ไม่ว่าง (รวม `'0'` ถือว่าใช่) หรือมี dynamic form data — target อย่างเดียวไม่พอ
- **`checkKpiChanges` ใช้ logic ตรงกับ `performKpiExport`** — `sameValue()` numeric-aware + result=last actual + hasActualResult filter
  - แก้แล้ว: รวม sub_results AVG, รับ '' → null, รับ '0' valid

### Export Diagnostics
- `GET /admin/export-debug?year_bh=&indicator_id=&hospcode=` (super_admin) — ดู source ทั้งหมด:
  - indicator info, sub_indicators list, orphan_sub_indicators (indicator_id IS NULL)
  - kpi_sub_results_summary group by sub_indicator_id (เห็น belongs_to_table — ตัวชี้วัดที่ sub link)
  - kpi_results rows, kpi_sub_results rows, form_table rows + columns, schemas + active_fields, export_table existing rows
- รับ `?table_process=` แทน indicator_id ได้ (ค้นหา id จาก table_process)

### Online Users Tracking (Realtime)
- ตาราง `users` เพิ่ม 3 คอลัมน์: `last_seen_at` DATETIME + `last_seen_ip` VARCHAR(64) + `last_seen_ua` VARCHAR(255) + index `idx_last_seen_at`
- `authenticateToken` middleware: อัปเดต `last_seen_at = NOW()` + ip + ua ทุก request
  - **Throttle 1 ครั้ง/นาที/user** ผ่าน `_lastSeenCache` Map (กัน DB overload)
- Endpoint `GET /online-users?window=N` (isSuperAdmin + สิทธิ์หน้า online-users — ฐานจริงเปิดให้ admin_hos/admin_sso/admin_cup) — filter `last_seen_at >= NOW() - INTERVAL N MINUTE` (1-1440 นาที)
  — **ขอบเขตตามผู้เรียก (1 ธ.ค. 2569)** `services/online-users.js` `onlineUsersScope(user)`: ROLE_SCOPE_HOSPCODE = หน่วยบริการตน, ROLE_SCOPE_DISTRICT = อำเภอตน (h.distid), ROLE_SCOPE_OWN_DEPT = `u.dept_id IN deptIdsOf()` (รวมกันได้), super_admin = ทั้งหมด, ข้อมูลขอบเขตไม่ครบ = `1 = 0` — คืน `stats.scope` (ข้อความ `#online-scope` ในหน้า) ⚠️ เดิมคืนผู้ใช้ทั้งจังหวัด + IP | Test: `api/tests/online-users-scope.test.js`
- UI `/online-users` — auto-refresh 5-60s, filter role + time window, สถานะ dot สีตาม idle_seconds (<60/<300/<900/>900)
- Parse user-agent ฝั่ง frontend (Windows/Android/iOS/macOS/Linux × Edge/Chrome/Firefox/Safari)

### Role × Page Access (Dynamic — Super Admin ตั้งค่าได้)
- หน้า `/role-page-access` (sidebar: "สิทธิ์การเข้าถึงหน้า", super_admin เท่านั้น เสมอ ไม่ผ่านระบบนี้เอง กันปิดสิทธิ์ตัวเอง) —
  Super Admin เปิด/ปิดการเข้าถึงแต่ละหน้าของระบบ แยกตาม role ได้ทั้ง 8 role (ไม่รวม super_admin ซึ่งเข้าได้ทุกหน้าเสมอ)
- ตาราง `role_page_access` (role, page_key, is_enabled) UNIQUE(role, page_key) — auto-seed ตอน startup ให้ตรงกับ
  พฤติกรรม route guard/middleware **เดิม** เป๊ะ (ไม่เปลี่ยนพฤติกรรมจนกว่า super_admin จะแก้เอง)
- `pageKey` ต้องตรงกับ `route.data['pageKey']` ใน `app.routes.ts` เสมอ (21 หน้า: dashboard, charts, notifications, sop,
  feedback, help, changelog, users, kpi-manage, kpi-setup, audit-logs, kpi-manager, settings, announcements,
  online-users, backup-manager, kpi-audit-digest, error-logs, sso-logs, kpi-results-manage, work-center)
- **Backend enforcement** (`api/server.js`):
  - `PAGE_ACCESS_RULES` (exact/regex/prefix ผสมกัน) + `resolvePageKeyFromPath(method, path)` → เช็คใน
    `authenticateToken` กลาง (ก่อน session check) + OR เพิ่มใน `isAdmin`/`isAnyAdmin`/`isSuperAdmin` (ให้ role ที่ถูก
    เปิดสิทธิ์เพิ่มผ่านหน้านี้ ผ่าน middleware เดิมได้จริง ไม่ใช่แค่ผ่าน authenticateToken แล้วโดน middleware เดิมเตะออก)
  - **ห้าม map ด้วย prefix กว้างๆ กับ endpoint ที่มี authorization หลายระดับปนกันใต้ path เดียวกัน** (over-grant risk) —
    เช่น `/users` มีทั้ง isAnyAdmin (จัดการทั่วไป) + isAdmin (approve/reject) + isSuperAdmin (permissions/sync-to-khd)
    ปนกัน, `/indicators`+`/departments`+`/hospitals`+... มีทั้ง GET เปิดให้ทุก role (dropdown ใช้ร่วมทั้งระบบ) และ
    POST/PUT/DELETE ที่ isSuperAdmin — ต้องใช้ exact/regex เฉพาะจุด ดู comment เหนือ `PAGE_ACCESS_RULES` ในโค้ดก่อนเพิ่ม
    endpoint ใหม่เข้ากลุ่มเดิมเสมอ
  - **ข้อจำกัดที่ตั้งใจ (ไม่ครอบคลุมทั้งหน้า):** pageKey `kpi-manage` ผ่าน `PAGE_ACCESS_RULES` ครอบคลุมเฉพาะ
    `/bulk-add-kpi*` (isAdmin เดิม) — endpoint แก้ไข/ลบตัวชี้วัด/หมวดหมู่/หน่วยงาน/หน่วยบริการ **ไม่ได้ map ใน
    `PAGE_ACCESS_RULES` เลย** (`resolvePageKeyFromPath` คืน `null`) แต่ POST/PUT (add/edit) ของกลุ่มนี้ถูกคุมแยกโดย
    `requireAction('kpi-manage', 'add'|'edit')` แทนที่ `isSuperAdmin` เดิมตรงๆ (ดูระบบ Role × Action Access ด้านล่าง
    — เป็นเช็คอิสระ ไม่ผูกกับ hasPageAccess) DELETE ทุกตัวยังคง hardcode `isSuperAdmin` เสมอ, Form Builder
    (`/form-schemas` POST/DELETE, GET all-indicators) ก็ยังคง hardcode `isSuperAdmin` เสมอเช่นกัน (ตรงกับที่
    `kpi-manage.html` ซ่อนปุ่มนี้จาก admin_ssj ด้วย `*ngIf="isSuperAdmin"` อยู่แล้ว) — pageKey `users` ผ่าน
    `PAGE_ACCESS_RULES` ครอบคลุม endpoint GET (list/stats/pending-count) **และ** POST/PUT (add/edit ผู้ใช้ทั่วไป,
    เพราะ prefix rule `/users` กว้างครอบคลุมทุก method) — แต่ POST/PUT เหล่านั้นเปลี่ยนมาใช้
    `requireAction('users','add'|'edit')` แทน `isAnyAdmin` เดิมแล้ว ทำให้ต้องผ่าน **สองชั้น**: มี page access
    `users` (จาก authenticateToken กลาง) **และ** มี action access `add`/`edit` (จาก middleware บน endpoint เอง) —
    approve/reject/toggle-active/basic (isAdmin เดิม) และ bulk-toggle-active/permissions/sync-compare/sync-to-khd
    (isSuperAdmin เดิม) ไม่รวมอยู่ในระบบ action ใหม่เลย (ยัง hardcode ตามเดิมเสมอ — เป็น action คนละระดับ ไม่ใช่แค่
    "เพิ่ม/แก้ไขข้อมูลทั่วไป") แต่ยังคงต้องมี page access `users` อยู่ดี (ผ่าน prefix rule เดิม)
  - Endpoint ที่เปิดให้ทุก role ใช้ร่วมกันข้ามหน้า (เช่น `/users/change-password`, `/notifications/unread-count`,
    `/notifications/pending-kpi`) ถูก exclude ออกจากระบบนี้โดยเจตนา (`pageKey: null` ใน rule หรือไม่มี rule เลย)
  - `_rolePageAccessCache` (Map, role → Set<pageKey>) โหลดตอน startup + reload ทุกครั้งที่ `PUT /role-page-access`
- **Frontend enforcement**: `guards/page-access-guard.ts` เช็ค `route.data['pageKey']` กับ
  `authService.canAccessPage()` — ใช้แทน `adminGuard`/`anyAdminGuard`/`superAdminGuard` เดิมในทุก route ที่ toggle ได้
  (ไฟล์ guard เดิม 2 ไฟล์นี้ถูกลบแล้ว — เหลือแค่ `auth-guard.ts` + `super-admin-guard.ts` ที่ยัง hardcode จริงๆ
  เช่น `/role-page-access` เอง)
  - `AuthService.canAccessPage(pageKey)` อ่านจาก `localStorage['kpi_page_access']` (cache ที่ set โดย
    `saveUser()` ทุกครั้งหลัง login ผ่าน `GET /my-page-access`) — **fail-open** (คืน `true`) ถ้ายังไม่มี cache/pageKey
    ไม่อยู่ใน map เพราะ backend เป็นด่านตัดสินจริงเสมอ ฝั่งนี้แค่กัน navigate แบบ proactive/ซ่อนเมนู
  - Layout sidebar (ทั้ง desktop expanded/collapsed + mobile + profile dropdown) ใช้ `canAccess('pageKey')`
    (wrapper ใน `layout.ts` เรียก `authService.canAccessPage()`) แทนเช็ค role ตรงๆ ทุกจุด
- API: `GET /my-page-access` (ทุก role, คืน `{pageKey: boolean}` ของ role ตัวเอง), `GET /role-page-access` +
  `PUT /role-page-access` (super_admin เท่านั้น, จัดการทั้งเมทริกซ์)
- **⚠️ ห้าม hardcode เช็ค role ตรงๆ ใน `ngOnInit()` ของ component หน้าใหม่เด็ดขาด** (เช่น
  `if (role !== 'super_admin') { ...; router.navigate(['/dashboard']); }`) — ให้ใช้
  `if (!this.authService.canAccessPage('pageKey')) { ... }` แทนเสมอ ต่อให้ route มี `pageAccessGuard` อยู่แล้วก็ตาม
  (เพราะ sub-component ที่ embed อยู่ในหน้าอื่น เช่น `export-kpi`/`env-config` ไม่ได้ผ่าน route guard ของตัวเอง
  ต้องเช็คเองด้วย `canAccessPage()` ของ pageKey หน้าแม่) — **พบบั๊กนี้จริงจาก 9 component** (`announcements`,
  `settings`, `online-users`, `kpi-manager`, `kpi-setup`, `audit-log`, `kpi-manage`, `export-kpi`, `env-config`)
  ที่เขียนไว้ตั้งแต่ก่อนมีระบบนี้ — ทำให้ต่อให้ Super Admin เปิดสิทธิ์หน้าให้ role อื่นผ่าน `/role-page-access` แล้ว
  ก็ยังโดนเตะออกอยู่ดีเพราะ component เช็ค hardcode ซ้ำอีกชั้น (แก้ไขและทดสอบยืนยันแล้วว่าใช้งานได้จริงทุกจุด)
- เช่นเดียวกัน **ห้าม hardcode ปุ่ม "เพิ่ม"/"แก้ไข" ไว้เป็นปุ่มที่ไม่มี `*ngIf` ใดๆ เลย** ในหน้าที่ผ่าน route guard
  แบบ all-or-nothing มาก่อน (เช่น `announcements.html` เดิมไม่มี `*ngIf` บนปุ่มเพิ่ม/แก้ไข/ลบเลยสักปุ่ม เพราะพึ่งพา
  การบล็อกทั้งหน้าที่ `ngOnInit` อย่างเดียว) — เมื่อเปิดหน้าให้ role อื่นเข้าถึงได้ ต้องเพิ่ม `*ngIf` ที่ระดับปุ่มด้วย
  เสมอ ไม่ใช่แค่ที่ระดับหน้า (ปุ่ม "ลบ" ต้องเป็น `*ngIf="isSuperAdmin"` เสมอ ไม่มีข้อยกเว้น)

### Role × Action Access (Dynamic — สิทธิ์ "เพิ่ม"/"แก้ไข" ข้อมูล แยกจากสิทธิ์เข้าหน้า)
- ส่วนขยายของ Role × Page Access ด้านบน — คนละมิติ คนละตารางฐานข้อมูล ตั้งใจให้เป็น**เช็คอิสระ ไม่ผูกกับ
  hasPageAccess** เพราะ endpoint เดิมหลายจุด bundle อ่าน+เขียนไว้ใต้ pageKey เดียว (เช่น `/users`) การผูกซ้อนกัน
  จะยุ่งยากเกินจำเป็น — ระบบนี้แค่เพิ่มเงื่อนไข "เขียนได้ไหม" อีกชั้นบน endpoint ที่เป็น POST (add) / PUT (edit)
  เท่านั้น — **DELETE ยังคง hardcode `isSuperAdmin` เสมอทุกจุดตามกติกาเดิมของทั้งระบบ ไม่มีข้อยกเว้น**
  (ปุ่มลบ = super_admin เท่านั้นเสมอ)
- ครอบคลุมแค่ 3 หน้าที่มี CRUD จริงและปลอดภัยพอจะแยกระดับ: `kpi-manage` (indicators/main-indicators/main-yut/
  sub-indicators/departments/hospitals/form-schemas — ไม่รวม Form Builder), `users` (add user + PUT
  แก้ไขข้อมูลผู้ใช้ทั่วไป/reset-password — ไม่รวม approve/reject/permissions/sync), `announcements`
  (add/edit/activate — ไม่รวม send-email)
- **ไม่รวม `dashboard`/`kpi-setup`** — endpoint หลัก (`/update-kpi`) ผ่านแค่ `authenticateToken` (JWT + single
  session + page access) ไม่มี `isXxx`/`requireAction` ต่อท้าย และ dashboard มี per-user permission
  (`can_edit_actual`/`can_edit_target` ในตาราง `users`, เช็คผ่าน `getPermsForUser()`) อยู่แล้วซึ่งเป็นกลไกคนละชั้น
  — ⚠️ เดิม (ก่อน 6 ต.ค. 2569) route นี้ verify JWT เองโดยไม่ผ่าน `authenticateToken` เลย ทำให้ข้ามการตรวจ single
  session (ผู้ใช้ที่ถูกบังคับ logout ยังบันทึกผลงานได้) — แก้แล้ว + มี test `api/tests/session.test.js` คุมไว้
  **ห้าม verify JWT เองใน route ใดอีก ใช้ `authenticateToken` เสมอ**
- ตาราง `role_action_access` (role, page_key, action ENUM('add','edit'), is_enabled) UNIQUE(role, page_key, action)
  — auto-seed ให้ตรงกับ middleware เดิมของแต่ละ endpoint เป๊ะ (ดู `ACTION_ACCESS_DEFAULT_ENABLED` ในโค้ด)
- Backend: `requireAction(pageKey, action)` factory (`role==='super_admin' || hasActionAccess(...)`) ใช้แทนที่
  `isAdmin`/`isAnyAdmin`/`isSuperAdmin` เดิม**ตรงๆ** บน endpoint ที่เลือกไว้ (ไม่ใช่ OR เพิ่มแบบ page access — คือ
  การแทนที่ทั้งหมด) — `_roleActionAccessCache` (Map, role → Map<pageKey, Set<action>>) โหลดตอน startup + reload
  ทุกครั้งที่ `PUT /role-action-access`
- Frontend: `AuthService.canPerformAction(pageKey, action)` อ่านจาก `localStorage['kpi_action_access']` (set โดย
  `saveUser()` ผ่าน `GET /my-action-access`, fail-open เหมือน `canAccessPage()`) — หน้า `kpi-manage`/`users`/
  `announcements` มี `canAddData`/`canEditData` เป็น component property เรียก `canPerformAction()` ใน `ngOnInit`
  ใช้ gate ปุ่ม "เพิ่ม"/"แก้ไข" แทน `isSuperAdmin` เดิม (ปุ่ม "ลบ" ไม่แตะ ยังคง `isSuperAdmin` เสมอ)
- UI จัดการ: ตารางที่ 2 ในหน้า `/role-page-access` เดียวกัน (ไม่แยกหน้า) — แถว = "หน้า — เพิ่ม/แก้ไข" (6 แถว: 3 หน้า
  × 2 action), คอลัมน์ = role — component/service เดียวกัน แค่เพิ่ม method `loadActions()`/`saveActions()` แยกจาก
  `load()`/`save()` เดิม เพราะเป็นคนละ API/ตาราง
- API: `GET /my-action-access` (ทุก role), `GET /role-action-access` + `PUT /role-action-access` (super_admin
  เท่านั้น)

### ขอบเขตแจ้งเตือนในระบบ (local) ตามสิทธิ์ / กลุ่มงาน / หน่วยบริการ (1 ธ.ค. 2569 — ผู้ใช้เลือก: หน่วยงาน = กลุ่มงาน, ตามสิทธิ์ + กลุ่มงาน, อ่านแล้วรายคน, เฉพาะแจ้งเตือนใหม่)
- `services/notification-scope.js` `notificationVisibility(user)` / `notificationReadExpr(user)` / `markNotificationsRead(conn, user, ids)` — ใช้ใน GET `/notifications`, `/notifications/unread-count`, POST `/notifications/mark-read` (routes/review.js)
- `notifications.scope_v` (migration เพิ่มด้วยค่า 0 = แถวเดิมใช้กติกาเดิม แล้วตั้ง DEFAULT 1 → **ทุก INSERT ใหม่ได้กติกาใหม่เอง ไม่ต้องระบุ**) + `notifications.dept_id` + ตาราง `notification_reads` (notification_id, user_id PK, FK CASCADE)
  — user_id มีค่า = เฉพาะคนนั้น (⚠️ เดิม `user_id = ? OR hospcode = ?` → แจ้งเตือนถึงผู้ดูแลที่ใส่ hospcode ไว้ ผู้ใช้ทุกคนในหน่วยบริการนั้นเห็น — ข้อมูลจริง 30 แถว/101 ผู้ใช้)
  — user_id ว่าง + hospcode = ผู้ใช้ของหน่วยบริการนั้น ไม่รวม super_admin, role ใน ROLE_SCOPE_OWN_DEPT ต้อง `dept_id IN deptIdsOf(user)` (dept_id ว่าง = ทุกกลุ่มงาน), ผู้ดูแลระดับพื้นที่ = ทุกกลุ่มงาน | ทั้งคู่ว่าง = ทุกคน
  — **แจ้งเตือนระดับหน่วยบริการใหม่ต้องใส่ `dept_id` = กลุ่มงานของตัวชี้วัด** (approve-kpi, reject-kpi, appeal-approve/reject ทำแล้ว)
  — mark-read เฉพาะแถวที่มองเห็น และ Rejected → Resubmit เฉพาะแถวที่อ่านจริง (เดิมส่ง id ใดก็ได้) | Test: `api/tests/notification-scope.test.js`
- **ประเภทแจ้งเตือน = `NOTIFICATION_TYPES` ใน migrations/index.js** (คำสั่ง MODIFY ENUM ทุกจุดใช้ค่านี้ — เพิ่มประเภทใหม่ต้องเพิ่มที่นี่ + ci schema.sql; ประเภทที่ไม่อยู่ใน ENUM = INSERT ล้มเงียบ)
  — แจ้งเตือนเข้าสู่ระบบ login/login_sso (เดิมไม่เคยถูกบันทึกเพราะไม่อยู่ใน ENUM) บันทึกเป็นอ่านแล้ว เก็บ 10 รายการล่าสุดต่อผู้ใช้ (`LOGIN_NOTIF_KEEP` core/notify.js) | Test: `login-notification.test.js`

### Single Session Enforcement (กัน login ซ้อน)
- ตาราง `users` เพิ่ม 2 คอลัมน์: `active_session_id` VARCHAR(64) + `session_started_at` DATETIME + index `idx_active_session`
- หลักการ: 1 user = 1 active session — login ใหม่ขณะมี session ที่อื่นอยู่จะถูก block (ถ้า last_seen ≤ 5 นาที)
- `POST /login`: ถ้า `active_session_id` + `last_seen_at > NOW() - 5 MIN` → **409 CONCURRENT_LOGIN** + `last_seen_ip` กลับไปแจ้งผู้ใช้
  - ถ้าผ่าน — สร้าง `sessionId = crypto.randomBytes(24).toString('hex')` → บันทึก DB + ใส่ใน JWT payload
- `authenticateToken` (core/auth.js): อ่าน `active_session_id, is_active` ของผู้ใช้ (แคช 2 นาทีใน `_sessionCache`)
  - ไม่พบบัญชี / `is_active = 0` → **401 ACCOUNT_DISABLED** (ทุก token)
  - token มี sessionId แต่ในฐานว่าง (logout / บังคับ logout / session cleanup) → **401 SESSION_ENDED** — ⚠️ แก้ 25 ต.ค. 2569: เดิมปล่อยผ่าน
    ทำให้ token เดิมใช้ได้ต่อจนหมดอายุ 8 ชม. หลัง logout/บังคับ logout และบัญชีที่ถูกปิดใช้งานยังเรียก API ได้ (พบจากการทดสอบทั้งระบบ)
  - ไม่ตรง → **401 SESSION_INVALIDATED** → frontend interceptor force logout + redirect /login
  - JWT เก่าที่ไม่มี sessionId (backward compat) → ข้ามการตรวจ session (แต่ยังตรวจบัญชี) | DB error → ปล่อยผ่าน (กันระบบล่ม)
  - เส้นทางที่เปลี่ยนสถานะบัญชีต้องล้างแคช: toggle-active/ลบผู้ใช้ `_sessionCache.delete(uid)`, bulk-toggle-active `_sessionCache.clear()`
  - ชุดทดสอบ: `makeToken()` ไม่ใส่ sessionId เป็นค่าตั้งต้นแล้ว — ต้องการทดสอบ session ให้ส่ง sessionId คู่กับ `ensureTestUser({ session_id })` (`tests/session-revoke.test.js`)
- `POST /logout`: clear `active_session_id` + delete `_sessionCache.delete(uid)` + log
- `POST /admin/force-logout-user/:userId` (super_admin): บังคับ logout user ใดก็ได้ (กรณีฉุกเฉิน)
- Frontend interceptor: `frontend/src/app/interceptors/session-invalidated.interceptor.ts` — ดักจับ 401 + code SESSION_INVALIDATED → ล้าง localStorage + Swal + redirect
  — SESSION_ENDED / ACCOUNT_DISABLED: ล้าง token เสมอ, แจ้งเตือนเฉพาะเมื่อยังมี token ในเครื่อง (ไม่แจ้งหลังผู้ใช้กดออกเอง) — Test: `session-invalidated.interceptor.spec.ts`
- UI ปุ่ม "บังคับ logout" ใน user-management:
  - `GET /users` SELECT รวม `active_session_id, session_started_at, last_seen_at, last_seen_ip` (ใช้ตัดสินว่าใคร online อยู่)
  - ปุ่ม fa-sign-out-alt สีม่วง (mobile + desktop) — `*ngIf="isSuperAdmin && user.active_session_id"`
  - กดแล้ว confirm dialog แสดง IP + เวลา + เตือน "logout ทันทีเมื่อเรียกใช้งานครั้งถัดไป"
  - log: `admin_force_logout` ใน system_logs

### Report Compare — เทียบตัวชี้วัดกับ KHD (`GET /report-compare`)
- **⚠️ 16 ธ.ค. 2569 (ผู้ใช้สั่ง "เปรียบเทียบให้ตรงกับ KHD ทุกข้อ") — แทนกฎ "เฉพาะ excel" ด้านล่าง:** `YEAR_REPORTS_SQL` ดึง**ทุกรายงานของปีงบทั้ง excel (key_in) และ hdc** (ตัวชี้วัด hdc ของระบบที่ไม่ได้คู่ = missing_remote ตามปกติ, `local_hdc_skipped` = 0, `by_source` นับตามประเภท), apply-khd-table-process ไม่กรอง excel
  — หัวข้อใหม่ `services/khd-fields.js` (ฟังก์ชันล้วน) `compareKhdFields(khd, effectiveIsActive, local)`: `source_match` (reports.data_source ↔ kpi_indicators.data_source), `active_match` (is_active ของปีงบ fy → reports ↔ kpi_indicators_fy.is_active; ตัวที่ไม่อยู่ในปีงบ = null), `code_match` (report_code ↔ kpi_indicators_code) — KHD ไม่มีค่า = null ไม่นับต่าง + summary `source_different/active_different/code_different`
  — `POST /indicators/apply-khd-fields { ids, year_bh, parts: ['source'|'active'|'code'] }` (requireAction kpi-manage edit, findKhdForLocals, active เขียนผ่าน writeIndicatorYearValues, log `APPLY_KHD_FIELDS`) — **กดเองเท่านั้น ไม่ sync อัตโนมัติ**
  — รหัสที่แนะนำเพิ่ม `by: 'table_process'` (ลำดับที่ 3 หลังลิงก์/ชื่อ — table_process ตรงกันรายการเดียวทั้ง 2 ฝั่งในรายการที่ยังว่าง; **แนะนำเท่านั้น ไม่ใช่คีย์จับคู่**)
  — frontend `shared/khd-diff.ts` kind `source`/`active`/`code` (`KHD_FIELD_KINDS`, `khdSourceMatch`/`khdCodeMatch` เทียบค่าปัจจุบัน), ชิป `#btn-khd-filter-source|active|code`, `applyKhdFieldsRow()`, active ติ๊กไว้ใน "ใช้ค่า KHD ทุกหัวข้อ" เหมือนหัวข้ออื่น (ผู้ใช้สั่ง) | Test: `api/tests/khd-match.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **คีย์จับคู่ = report_id ↔ `kpi_indicators_id` อย่างเดียว (26 พ.ย. 2569 — ผู้ใช้สั่ง: report_id ไม่ซ้ำ แต่ table_process ซ้ำได้ เพราะใช้ตารางส่งออกเดียวกัน):** `matchLocalsToKhd()` ไม่ใช้ khd_report_id/table_process/ชื่อจับคู่แล้ว
  — ตัวที่ยังไม่จับคู่: `suggestions` (khd_report_id → ชื่อตรงกันรายการเดียวทั้ง 2 ฝั่ง) → แถว missing_remote `ref_suggest` + KHD `suggested_for`, รหัสซ้ำ = `refTaken` → `ref_taken_by` | `findRefTargets()` ใช้ใน apply-khd-ref (คู่ = แก้ลิงก์, แนะนำ = ตั้งรหัส)
  — **ห้ามใช้ table_process เป็นคีย์หาตัวชี้วัดของรายงาน KHD**: `/report-compare/sync` (ใช้ชื่อ KHD), add-from-khd/bulk (มีแล้ว = รหัสซ้ำ), sync-khd-link ค้นด้วยรหัสอ้างอิง | apply-khd-table-process: `REF_MISMATCH` (เดิม NAME_MISMATCH), เลิก TP_IN_USE/KHD_TP_SHARED, OLD_TABLES_EXIST เฉพาะเมื่อไม่มีตัวชี้วัดอื่นใช้ tp เดิม
  — frontend `khdRefTarget()`, `KhdTpKind = 'apply'` (tp_ambiguous/linked_other ไม่มีแล้ว) | ข้อมูลจริง 26 พ.ย. 2569: มีรหัส 270/279 ไม่ซ้ำ, ปีงบ 2570 key_in จับคู่ได้ 137/141, table_process ใช้ร่วม ระบบ 4 / KHD 12
- **ตารางหลักเปลี่ยน (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ตั้งต้นจาก KHD `report_fiscal_year_config` ของปีงบที่เทียบ (ค่าตั้งต้น `currentFiscalYear()`) JOIN `reports` ด้วย `report_id` **เฉพาะ `reports.data_source = 'excel'`** (= key_in ของระบบ — ผู้ใช้สั่งรอบสอง 24 พ.ย. 2569; เลิกใช้ heuristic LENGTH)
  — รายงาน hdc ไม่แสดง/ไม่จับคู่, ตัวชี้วัดของระบบ `data_source = 'hdc'` ที่ไม่ได้คู่ = ไม่แสดงในผลเทียบ (summary `local_hdc_skipped`), apply-khd-table-process ก็กรอง excel
  — `services/khd-match.js`: `loadKhdYearReports()` (alias `fy_*` แยกคอลัมน์ชื่อซ้ำ → `fyConfigMap`), `matchLocalsToKhd()` ฟังก์ชันล้วน: **รหัสอ้างอิง `kpi_indicators_id` = report_id → `khd_report_id` → table_process** (ร่วมกันหลายรายงาน = ชื่อตรง → report_code ตรง → ท้ายสุด) แล้ว `pairByNameDifferentTp()` ด้วยชื่อ — ตัวชี้วัด 1 ตัว = รายงาน 1 รายการ (id น้อยได้ก่อน)
  — **ทุกปุ่มปรับค่า (apply-khd-criteria/types/org/fiscal-year/ref) ใช้ `findKhdForLocals(remote, db, ids, yearBh)` ตัวเดียวกัน** (จับคู่กับตัวชี้วัดทั้งระบบ — ผลเดียวกับหน้าจอ; นอกปีงบ = ข้าม `notInYearReason`) — **ห้ามจับคู่ด้วย table_process แยกเองในเส้นทางใหม่** | apply-khd-org/fiscal-year รับ `year_bh` แล้ว
  — แถวคู่: `match_by`, `ref_match`/`link_match`/`ref_conflict`, `local_kpi_indicators_id`; จับด้วยรหัสแต่ table_process ต่าง = `tp_different` (+ `name_match`) | `missing_remote` = **ไม่อยู่ในปีงบ KHD** + `khd_other_year` | summary `khd_year_total/khd_year_active/by_source/ref_different/ref_conflict/match_by`
  — `POST /indicators/apply-khd-ref { ids, year_bh }` (requireAction edit) ตั้ง `kpi_indicators_id` + `khd_report_id` + `data_source` = รายงานที่จับคู่ได้ (รหัสที่ตัวอื่นใช้แล้ว = ข้าม) log `APPLY_KHD_REF` | `insertIndicatorFromKhd()` ตั้งรหัสอ้างอิง = report_id ด้วย
  — frontend `khdCompareMap` คีย์ `L<local_id>` / `K<report_id>` (เดิม table_process — ตัวชี้วัด tp เดียวกันทับกัน), `khdRefState()`, ชิป `filterKhdStatus = 'ref'`, KhdDiffKind `'ref'` | ⚠️ ข้อมูลจริง 24 พ.ย. 2569 ปีงบ 2570: 211 รายงาน, จับคู่ด้วยรหัส/ลิงก์/tp 143 คู่ รหัสอ้างอิงไม่ตรง 109
  — Test: `api/tests/khd-match.test.js`, KHD จำลองร่วม `tests/lib/khd-year-mock.js` (ชุด khd-* ทุกชุด), `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **แหล่งข้อมูลบน remote KHD**: ตาราง `reports` (พหูพจน์ — ไม่ใช่ `report` เอกพจน์) เป็นตารางหลักเก็บรายละเอียด
  ตัวชี้วัดทั้งหมด มีคอลัมน์ `report_id, report_name, report_code, dept, main_yut, table_process, data_source
  ENUM('hdc','excel'), target_percentage, target_condition, is_active` — query เฉพาะ `data_source = 'excel'`
  (ตัวชี้วัดที่ใช้งานจริงในระบบนี้) `AND LENGTH(report_code) = LENGTH(table_process)` (heuristic กันแถวผิดปกติ)
- **ตาราง `report_fiscal_year_config`** (คอลัมน์: `report_id, fiscal_year INT, target_percentage,
  target_condition, is_active`) เป็น**ตาราง override ต่อปีงบ** join กับ `reports` ผ่าน `report_id` (join ใน
  โค้ด ผ่าน `Map`, ไม่ใช่ SQL JOIN) — ใช้ค่าจากตารางนี้ก่อนเสมอถ้ามีแถวของปีงบที่กำลังเทียบ (`fyConfig`) ไม่งั้น
  fallback ไปที่ค่า default ใน `reports` (ฟังก์ชัน `getEffectiveKhdCriteria()`)
- **⚠️ `reports.is_active` กับ `report_fiscal_year_config.is_active` เป็นคนละค่ากัน** (ยืนยันจริงจาก remote DB
  ว่ามีบางตัวชี้วัดที่ 2 ค่านี้ต่างกันจริงระหว่างปีงบ) — ต้องใช้ `effectiveIsActive = fyConfig?.is_active ??
  khd.is_active` (ของปีงบที่กำลังเทียบก่อนเสมอ) ในการคำนวณ badge "HDC inactive"/`suggest_disable_upload` **ห้าม
  ใช้ `khd.is_active` (ค่า base จาก `reports`) ตรงๆ เด็ดขาด** — เคยเป็นบั๊กมาก่อน (แก้แล้ว)
- **เลือกปีงบที่จะเทียบได้** — `year_bh` query param (default = ปีงบปัจจุบันตามวันที่ถ้าไม่ส่งมา) — Frontend
  (`kpi-manage.ts` dropdown `khdCompareYear`, options = ปีปัจจุบัน±1) ส่ง param นี้ตอนกด "เทียบกับ KHD"/"เทียบ
  KHD อีกครั้ง" — badge เกณฑ์แสดง `(ปีงบ N)` กำกับเมื่อค่ามาจาก `report_fiscal_year_config` ของปีนั้นจริง
  (`khd_fiscal_year` field ใน response, ผ่าน `getKhdCriteriaText()`)
- **ปรับเกณฑ์ให้เท่ากับ KHD (19 ต.ค. 2569):** `POST /indicators/apply-khd-criteria { ids, year_bh }` (`requireAction('kpi-manage','edit')`) —
  **server อ่านเกณฑ์จาก KHD ใหม่เสมอ ไม่รับค่าเกณฑ์จาก client** ด้วยการจับคู่เดียวกับ `/report-compare` + `getKhdEffectiveCriteriaFor()` (ปีงบที่เลือก)
  อัปเดตเฉพาะ `criterion` + `target_condition` (**ไม่แตะ `target_percentage`/เป้าหมาย**) ตัวเลขเก็บแบบตัดศูนย์ท้าย ("85.50" → "85.5"), KHD ไม่มีเกณฑ์/ไม่พบ = ข้าม
  (ไม่ล้างค่าเดิม), log `APPLY_KHD_CRITERIA` (ค่าเดิม/ค่าใหม่) — UI: ปุ่ม "ใช้เกณฑ์ KHD" ในแถว + banner สีส้ม + ชิป "เกณฑ์ต่างกัน" (`filterKhdStatus = 'criteria'`)
  — Test: `api/tests/khd-criteria.test.js` (KHD จำลอง), `kpi-manage.spec.ts`
- **เทียบ/ปรับหน่วยงาน + หมวดหมู่หลักกับ KHD (11 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-org.js` (ฟังก์ชันล้วน) แปลง `reports.dept` / `reports.main_indicator` เป็น id ด้วย `loadKhdResolver()`
  (ตัวจับคู่เดียวกับเพิ่มตัวชี้วัดจาก KHD: khd_value_mappings → อัตโนมัติ) — `dept_match`/`main_match` true/false/**null = เทียบไม่ได้ (ไม่ระบุ / ignored / unmatched — ไม่นับต่าง)**
  | `GET /report-compare` แนบ `khd_dept_value/status/id/name`, `khd_main_*` + summary `dept_different`/`main_different`/`org_unmatched` | `POST /indicators/apply-khd-org { ids, parts: ['dept'|'main'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ เทียบไม่ได้ = ข้าม (ไม่ล้างค่าเดิม) + `scheduleSummaryRefresh` ทุกปีงบใน kpi_summary (เก็บ dept_id/ชื่อหมวดหมู่) + log `APPLY_KHD_ORG`
  | frontend เทียบจาก**ค่าปัจจุบัน** `khdOrgMatch()` (shared/khd-diff.ts) — ปรับแล้วเห็นผลทันที `applyOrgUpdates()`, ชิป `filterKhdStatus = 'dept'|'main'`, แถบสีม่วง `#khd-org-banner` (+ จำนวนที่ยังจับคู่ไม่ได้/ปุ่มไปจับคู่),
  แถว kind `dept`/`main` ในหน้าต่างรายละเอียด (`#btn-khd-diff-dept`/`#btn-khd-diff-main`) — ข้อมูลจริง 11 พ.ย. 2569: 152 คู่ หน่วยงานต่าง 16 (ระบบยังไม่ระบุหน่วยงาน) หมวดหมู่หลักต่าง 2, KHD ไม่ระบุหมวดหมู่ 72
  — Test: `api/tests/khd-org.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **เทียบ/ปรับประเภทตัวชี้วัด + ประเภทหน่วยบริการกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-types.js` (ฟังก์ชันล้วน) — ประเภทตัวชี้วัด = ITYPE_KEYS 6 ประเภท (3 ธ.ค. 2569 — เดิม r9/moph/ssj/rmw/other)
  (KHD `reports` + **ค่าปีงบใน `report_fiscal_year_config` (r9/moph/ssj/rmw) ก่อน** — ปีงบ 2570 KHD ตั้งครบทุกตัว), null/'0' = 0 | ประเภทหน่วยบริการ = `hostypeSetting(evaluation_mode, required_off_types)`
  key 'all' (all_required ไม่สนรายการ) / 'any:05,07' (เรียง ไม่ซ้ำ) / 'unset' — KHD unset = `hostype_match: null` (ไม่นับต่าง ไม่มีค่าให้ใช้)
  | `GET /report-compare` แนบ `types_match`/`hostype_match` + ค่าทั้ง 2 ฝั่ง + summary `types_different`/`hostype_different` | `POST /indicators/apply-khd-types { ids, year_bh, parts: ['types'|'hostype'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ ปรับเฉพาะส่วนที่เลือกที่ต่างจริง, KHD ไม่ตั้ง = ข้าม, log `APPLY_KHD_TYPES` | **เพิ่มตัวชี้วัดจาก KHD คัดลอกทั้ง 2 อย่างด้วย** (`insertIndicatorFromKhd`)
  — UI: ชิป "ประเภทตัวชี้วัดต่างกัน"/"ประเภทหน่วยบริการต่างกัน" (`filterKhdStatus = 'types'|'hostype'`), banner สีฟ้า + ปุ่มในแถว (`applyKhdTypes()`, ข้อความ `shared/khd-types.ts`)
  — **หน้าต่าง "รายละเอียดความแตกต่าง"** (ปุ่มในแถบผลเทียบ + "ดูรายละเอียด" ในแถว): `shared/khd-diff.ts` `buildKhdDiffRows()` 1 แถว = 1 หัวข้อที่ต่าง (ชื่อ/เกณฑ์/ประเภทตัวชี้วัด/
    ประเภทหน่วยบริการ/สถานะใน KHD) ระบบ ↔ KHD + รายละเอียดทีละจุด ("R9: มี → ไม่มี", "เพิ่ม: … · เอาออก: …"), กรองหัวข้อ/ค้นหา, ดาวน์โหลด Excel, "ใช้ค่า KHD" ใช้เส้นทางเดิม
    — คำนวณใน `refreshKhdDiff()` (ไม่ใช่ getter) และคำนวณใหม่หลัง `runKhdCompare()` เมื่อหน้าต่างเปิดอยู่
    — **ใช้ค่า KHD ทั้งหมด (16 พ.ย. 2569):** `khdApplyCounts` (ตามการค้นหา + สิทธิ์ `canApplyKhdKind()`: ชื่อ = super_admin, สถานะ = add, อื่น = edit), `applyKhdDiffKind()` (ชิปหัวข้อ) / `applyKhdDiffAllKinds()` (ชิปทั้งหมด — ติ๊กหัวข้อ, table_process/สถานะไม่ติ๊กให้)
      → `runKhdApplyKinds()` เรียกเส้นทางเดิมของแต่ละหัวข้อตามลำดับ (table_process ทีละตัว ข้ามตัวที่ server ปฏิเสธพร้อมเหตุผล, สถานะ = bulk-upload-excel ปิดส่งออก) แล้ว loadAllData + runKhdCompare ครั้งเดียว
      | `khdApplicableRows()` (shared/khd-diff.ts) ตัด applicable = false — แถวสถานะที่ปิดส่งออกแล้ว = applicable false
  — **table_process (9 พ.ย. 2569 — ผู้ใช้สั่ง):** (1) table_process เดียวกันแต่ชื่อต่าง = status 'different' เดิม — ปุ่ม "ใช้ชื่อ KHD" ในหน้าต่าง/ทั้งหมด ใช้ `POST /report-compare/sync` เดิม
    (2) **ชื่อเดียวกันแต่ table_process ต่าง:** `pairByNameDifferentTp()` (routes/khd.js) จับคู่ missing_remote ↔ missing_local ด้วยชื่อ (`normName`: ตัดช่องว่างซ้ำ ไม่สนตัวพิมพ์)
    **เฉพาะชื่อที่มีคู่เดียวทั้ง 2 ฝั่ง** → แถว Local status 'tp_different' + `khd_table_process`, แถว KHD ถูกตัดจาก "ยังไม่มีใน Local" (กันเพิ่มซ้ำ), summary `tp_different`
    | `POST /indicators/apply-khd-table-process { id, khd_report_id }` (requireAction edit) server ตรวจ: ชื่อตรง (NAME_MISMATCH), `isValidIdentifier`, ไม่ซ้ำตัวอื่น (409 TP_IN_USE),
    **ไม่มีตาราง `<tp เดิม>` / `<tp>_items` / `form_<tp>`** (409 OLD_TABLES_EXIST + รายชื่อตาราง — ข้อมูลในตารางเดิมจะไม่ถูกใช้ต่อ) แล้วตั้ง table_process + รหัส + khd_report_id + data_source
    — ข้อมูลจริง: ชื่อเดียวกัน tp ต่าง 1 คู่ (จมน้ำ kpi_ems_001 ↔ excellence_indicator_1_51), tp เดียวกันชื่อต่าง 23 — Test: `api/tests/khd-table-process.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
    — **ขยาย 11 พ.ย. 2569 (ผู้ใช้สั่ง):** ⚠️ **KHD หลายรายงานใช้ table_process เดียวกันได้** (ข้อมูลจริง: excellence_indicator_2_38_4 = 6 รายงาน, 2_40_1 = 5, moph_kpi_816/817/846 = 2 — เดิมทุกรายงานถูกเทียบกับตัวชี้วัดเดียว → "ชื่อต่างกัน" ปลอม)
    → `primaryOf` เลือกรายงานหลักต่อ table_process (khd_report_id ของตัวชี้วัด → ชื่อตรง → ท้ายสุด) ที่เหลือเป็น missing_local (`khd_tp_shared`, `khd_tp_used_by`) | `pairByNameDifferentTp(items, pairFields)`: ชื่อตรงหลายรายการ → เลือกรายการที่
    `report_code` (ขีดกลาง → ขีดล่าง) = table_process ของระบบ, ตัวชี้วัดหลายตัวแย่งรายการเดียว/ยังเลือกไม่ได้ = `tp_ambiguous` + `tp_candidates`, ชื่อตรงเฉพาะรายงานที่เชื่อมกับตัวชี้วัดอื่นแล้ว = `tp_note: 'linked_other'`
    | คู่ที่จับได้ใช้ `pairFields()` ตัวเดียวกับคู่ table_process เดียวกัน (เกณฑ์/ประเภท/ปีงบ/หน่วยงาน/หมวดหมู่หลัก) | apply: KHD ใช้ table_process ร่วมหลายรายงาน + ระบบใช้แล้ว = 409 `KHD_TP_SHARED`
    | frontend `khdTpKind()` apply/khd_fix/ambiguous/linked_other (`shared/khd-diff.ts`), แถบ `#khd-tp-banner` + `openKhdTpDiff()`, แถวในหน้าต่างที่ปรับไม่ได้ = `applicable: false` + หมายเหตุ
    — ข้อมูลจริง 11 พ.ย. 2569: ตัวชี้วัดชื่อตรงกับ KHD แต่ tp ต่าง 7 ตัว (ทั้งหมดเป็นรายงาน KHD ที่ใช้ tp ซ้ำ; เดิมระบบหาไม่เจอเลย)
  — ข้อมูลจริง 9 พ.ย. 2569 (ปีงบ 2570, 149 คู่): ประเภทตัวชี้วัดต่าง 18 / ประเภทหน่วยบริการต่าง 67 (ฝั่งเรายังไม่ตั้ง 33) — Test: `api/tests/khd-types.test.js`, `khd-add-mapping.test.js`, `shared/khd-types.spec.ts`, `kpi-manage.spec.ts`
- Join กับ local ผ่าน `table_process` (key เดียวกันทั้ง 2 ทาง) — คืน field `khd_*` (`khd_report_id, khd_name,
  khd_dept, khd_main_yut, khd_is_active, khd_data_source, khd_target_percentage, khd_target_condition,
  khd_criteria_source, khd_fiscal_year`) คู่กับ `local_*` ต่อ item
- Endpoint ย่อยอื่นที่เกี่ยวข้อง (ทั้งหมด query `reports` ตรงๆ กรอง `data_source='excel'`): `POST
  /report-compare/sync` (sync ชื่อ/table_process/code/data_source เข้า local — **ไม่แตะ**
  target_percentage/target_condition/criterion), `POST /report-compare/add-from-khd` +
  `POST /report-compare/bulk-add-from-khd` (เพิ่มตัวชี้วัดใหม่จาก KHD ทีละตัว/หลายตัวพร้อมกัน — ดูหัวข้อ
  "เพิ่มตัวชี้วัดจาก KHD" ด้านล่าง), `GET /report-compare/strategies|departments|main-indicators|hospitals`
  (เทียบ main_yut/dept/table_process แบบ text match + `chospital` แยกจาก reports)

### เพิ่มตัวชี้วัดจาก KHD (ทีละตัว + หลายตัวพร้อมกัน) — ตาราง "KHD มีแต่ยังไม่มีใน Local"
- `POST /report-compare/add-from-khd` (ทีละตัว, ปุ่ม "เพิ่มเข้าระบบ" ต่อแถว) และ `POST
  /report-compare/bulk-add-from-khd` (หลายตัวพร้อมกัน, checkbox + ปุ่ม "เพิ่มที่เลือก") — ทั้งคู่รับ `year_bh`
  เพิ่มเติม (optional) เพื่อดึง `target_percentage`/`target_condition` จาก KHD `report_fiscal_year_config` ของปี
  นั้นมาตั้งเป็น `criterion`/`target_condition`/`khd_fiscal_year` ทันทีตอนสร้าง (เดิมไม่เคยตั้งเลย ต้องมาแก้เอง
  ทีหลังเสมอ) — ใช้ helper ร่วม `getKhdEffectiveCriteriaFor()` (ตรรกะเดียวกับ `getEffectiveKhdCriteria()` ใน
  `GET /report-compare` แต่ดึงทีละ/หลาย report_id แทนที่จะดึงทั้งหมดมา build map) — ถ้าไม่พบ config ของปีนั้น
  fallback ไปใช้ค่า default จาก `reports` เอง (`khd_fiscal_year` จะเป็น `null` ในกรณีนี้ ไม่ใช่ปีที่เลือก)
- Bulk endpoint: `dept_id`/`main_indicator_id`/`year_bh` ใช้ค่าเดียวกันกับทุกตัวที่เลือก (แก้แยกทีละตัวได้ภายหลัง
  ในตารางปกติ) — ข้ามรายการที่ไม่มี `table_process` หรือมี `table_process` ซ้ำกับที่มีอยู่แล้ว (นับเป็น `skipped`
  พร้อมเหตุผล ไม่ error ทั้ง batch)
- **หน่วยงาน/หมวดหมู่หลัก/ยุทธศาสตร์จาก KHD (19 ต.ค. 2569):** ทั้ง 2 endpoint ใช้ `insertIndicatorFromKhd()` → `loadKhdResolver()` + `api/khd-mapping.js`
  (`buildKhdResolver().resolveIndicator()`) แปลง `reports.dept` / `main_indicator` / `main_yut` (ข้อความ) เป็น `dept_id` / `main_indicator_id` /
  `kpi_indicators.main_yut` — **ค่าจาก KHD มาก่อน** `dept_id`/`main_indicator_id` ใน body (ใช้เฉพาะช่องที่ KHD ไม่มีค่า/ยังจับคู่ไม่ได้ — ผู้ใช้เลือกแบบนี้)
  - ลำดับจับคู่: ตาราง `khd_value_mappings` (kind dept|main|yut, `khd_key` = sha256 ของค่าที่ normalize, `local_id` NULL = "ไม่ต้องจับคู่") →
    อัตโนมัติ: หน่วยงานเทียบ `dept_code` ก่อน (**KHD เก็บรหัสหน่วยงาน เช่น ยสต., NCD ไม่ใช่ชื่อ**) แล้วชื่อ, ยุทธศาสตร์เทียบชื่อแล้วจึงตัด "(n)" ท้ายชื่อ,
    ต้องได้ผลเดียว (ไม่เดา) — ข้อความยุทธศาสตร์ใน KHD มีหลายรูปแบบมาก (มีจำนวนท้ายชื่อ/แท็บ/ชื่อชุดปีต่างกัน) จึงต้องมีหน้าจับคู่
  - `GET /khd-mappings?kind=` (ค่าใน KHD + จำนวนตัวชี้วัด/ที่ยังไม่มีในระบบ + ผลจับคู่ + ตัวเลือก) / `PUT /khd-mappings` (จับคู่ / `ignore` / ไม่ส่ง = ลบ) —
    super_admin — UI = หน้าต่างใน kpi-manage (`openKhdMapping()`, ปุ่ม "จับคู่ข้อมูล KHD") ไม่ใช่เมนูแยก (ผู้ใช้เลือก)
  - `GET /report-compare` แนบ `khd_main_indicator` + `khd_resolved` ให้แถว missing_local | แท็บเทียบหน่วยงาน/ยุทธศาสตร์ใช้ resolver เดียวกัน (เดิมเทียบชื่อหน่วยงาน = ไม่ตรงเลย)
  - **ยุทธศาสตร์ของตัวชี้วัด = `COALESCE(mi.yut_id, i.main_yut)`** (หมวดหมู่หลักมาก่อน) ใน `GET /indicators` และ `CHART_FROM_SQL` — modal ตัวชี้วัดส่ง
    `main_yut` = ยุทธศาสตร์ที่เลือก (`saveHierarchyFields()` อัปเดตเมื่อส่งมา) — ⚠️ ก่อนหน้านี้ 64 ตัวชี้วัด active ที่มี main_yut แต่ไม่มีหมวดหมู่ แสดง "ไม่ระบุยุทธศาสตร์"
  - Test: `api/tests/khd-mapping.test.js` (unit), `khd-add-mapping.test.js` (KHD จำลองด้วย `jest.mock('../db-remote')` — ห้ามเชื่อม KHD จริงใน test), `kpi-manage.spec.ts`
- Frontend (`kpi-manage.ts`): `khdMissingLocalSelected: Set<number>` (key = `khd_report_id`) — checkbox ต่อแถว +
  "เลือกทั้งหมด" (แสดง indeterminate state เมื่อเลือกบางส่วน, pattern เดียวกับ `export-kpi.ts`
  `isAllSyncSelected`/`isPartialSyncSelected`) — clear selection อัตโนมัติทุกครั้งที่ `runKhdCompare()` reload
  รายการใหม่ (กัน selection ค้างอ้างอิงรายการที่ถูกเพิ่มไปแล้ว/หายไป)

### KHD Link ถาวร + Badge แหล่งที่มาข้อมูล (key_in / hdc / local-only)
- `kpi_indicators.khd_report_id` INT NULL — link **ถาวร** ไปยัง KHD `reports.report_id` (แยกจาก
  `kpi_indicators_id` เดิมซึ่งเป็น "รหัสอ้างอิง" ที่ admin กรอกเองอิสระ ไม่เกี่ยวกับ KHD — **ห้ามใช้ column นั้น
  เก็บ report_id เด็ดขาด** เคยพิจารณาแล้วพบว่ามีข้อมูลจริง 166/172 แถวอยู่ก่อนแล้ว การใช้ซ้ำจะทับข้อมูลเดิม)
- `POST /report-compare/sync-khd-link` (super_admin) — backfill/re-sync `khd_report_id` + `data_source`
  ให้ตรงกับ KHD reports ปัจจุบันของ**ทุกตัวชี้วัด** (ไม่กรอง data_source เหมือน `/report-compare` หลัก เพราะ
  ต้องการค่าจริงทั้ง `hdc` และ `excel`) — matching ผ่าน `table_process` heuristic เดียวกับ `/report-compare`
  (`LENGTH(report_code)=LENGTH(table_process)`, เรียง `report_id ASC` แล้วให้ตัวหลังทับตัวก่อนในกรณีชนกัน)
  ตัวที่ไม่พบเทียบเคียงจะถูก reset เป็น `khd_report_id=NULL, data_source=NULL` (local-only) กันค่าเก่าค้าง —
  ปุ่ม "เชื่อมโยง KHD Link" ในหน้าจัดการตัวชี้วัด tab ตัวชี้วัด (super_admin)
- `POST /report-compare/sync` และ `POST /report-compare/add-from-khd` เขียน `khd_report_id` ควบคู่กับ
  `data_source` ไปด้วยเสมอ (ไม่ใช่แค่ backfill endpoint) กัน link หลุดตามหลังเมื่อ sync ทีละตัวผ่าน workflow ปกติ
- **Badge 3 สถานะ** — คำนวณฝั่ง frontend ล้วนๆ จาก `khd_report_id` + `data_source` (ไม่มี endpoint แยก):
  `getSourceBadge(item)` ใน `dashboard.ts` และ `kpi-manage.ts` (โค้ดเหมือนกัน คนละไฟล์) —
  `khd_report_id` มีค่า + `data_source='excel'` → **key_in** (sky, `fa-keyboard`) |
  `khd_report_id` มีค่า + `data_source='hdc'` → **hdc** (indigo, `fa-server`) |
  ไม่มี `khd_report_id` → **local-only** (gray, `fa-desktop`) — แสดงไม่มีเงื่อนไข (`*ngIf`) ให้ครบทุกตัวชี้วัดเสมอ
  ตามที่ผู้ใช้ต้องการ ("ทุกตัว") ใน dashboard col-2 (ถัดจาก badge "สะสม") และ kpi-manage แท็บตัวชี้วัด
- Dashboard SQL (`GET /kpi-results`) เพิ่ม `MIN(i.data_source) AS data_source, MIN(i.khd_report_id) AS
  khd_report_id` เข้า GROUP BY query หลัก — ต้องคงรูปแบบ `MIN(i.xxx)` เดียวกับคอลัมน์อื่นของ `kpi_indicators`
  ใน query นี้ (functionally dependent on `i.id` อยู่แล้วจาก GROUP BY)
- **สวิตช์คอลัมน์ "ส่งออก KHD" (30 ต.ค. 2569 — เดิมหัวคอลัมน์ชื่อ "key_in"):** หน้าจัดการตัวชี้วัดแท็บตัวชี้วัด = `upload_excel` (0 = ส่งออกเข้า KHD อัตโนมัติ
  = สวิตช์เปิดสีเขียวปุ่มขวา, 1 = ไม่ส่งออก = ปิดสีแดงปุ่มซ้าย) พร้อม tooltip อธิบายทั้ง 2 สถานะ — banner/ป้าย "KHD inactive" ใช้คำว่า "ปิดส่งออก KHD"
  (ป้าย key_in สีฟ้าใต้ชื่อตัวชี้วัด = แหล่งที่มา data_source เป็นคนละกลไก ยังใช้คำเดิม)
- คำว่า "upload_excel"/"Excel" ที่เป็น**ข้อความแสดงผล** (label, banner, tooltip) เปลี่ยนเป็น "key_in" ทั่วระบบแล้ว
  (kpi-manage, kpi-manager, help) — **column `upload_excel` ในฐานข้อมูล, API field name, route path
  (`/indicators/:id/upload-excel`) ไม่เปลี่ยน** (ตั้งใจ — ผู้ใช้ยืนยันแล้วว่าต้องการแค่เปลี่ยนข้อความที่แสดงผล
  ไม่ใช่โครงสร้างข้อมูล/API) — อย่าสับสนกับ badge แหล่งที่มาข้อมูลด้านบนซึ่งเป็นคนละกลไกกัน (`upload_excel` คุม
  auto-export pipeline, badge แค่แสดงผล data_source อย่างเดียว)

### Filter + Badge ปีงบประมาณ (khd_fiscal_year) — หน้าจัดการตัวชี้วัด
- `kpi_indicators.khd_fiscal_year` VARCHAR(50) (ขยายจาก VARCHAR(10) เดิม) — เก็บเป็น **comma-list** ของทุกปีงบที่
  พบใน KHD `report_fiscal_year_config` ของ `report_id` นั้น เช่น `"2569,2570"` (ไม่ใช่ปีเดียวแบบเดิมที่ column นี้
  ถูกออกแบบไว้ตอนแรก — เดิมมีไว้เป็น "audit only" บอกว่าเกณฑ์ปัจจุบันอ้างอิงปีไหนตอนเทียบ KHD ครั้งล่าสุด แต่ไม่เคย
  มีโค้ดจุดไหน UPDATE ค่านี้จริงเลยจนถึงตอนนี้ — ต้องรองรับทั้ง 2 การใช้งาน (audit เดิม + filter/badge ใหม่) จึง
  เก็บเป็น list ไม่ใช่ปีเดียว เพราะ 1 report_id มักมีมากกว่า 1 แถวใน `report_fiscal_year_config` จริง (พบปี 2569
  และ 2570 พร้อมกัน)
- **ตั้งเองได้ + เทียบกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/fiscal-years.js` (`fiscalYearsOf`/`normalizeFiscalYears` ปี พ.ศ. 2500–2699 เรียง ไม่ซ้ำ, `compareFiscalYears`, `buildKhdFiscalYearMap`)
  = `shared/khd-diff.ts` (`fiscalYearList`/`fiscalYearMatch`/`fiscalYearChoices`) | `GET /report-compare` แนบ `khd_fiscal_years`/`local_fiscal_years`/`fiscal_year_match` (KHD ไม่มีปีงบ = null ไม่นับต่าง) + summary `fiscal_year_different`
  | `POST /indicators/apply-khd-fiscal-year { ids }` (server อ่าน KHD เอง, log `APPLY_KHD_FISCAL_YEAR`) | `POST /indicators/set-fiscal-year { ids, years, mode: replace|add }` (ปีผิด = 400, log `SET_FISCAL_YEAR`)
  | POST/PUT `/indicators` รับ `khd_fiscal_year` (array/ข้อความ, ไม่ส่ง = ไม่เปลี่ยน) ผ่าน `saveHierarchyFields()` | **`sync-khd-link` ไม่ล้างปีงบแล้ว** (ตัวที่ไม่มีใน KHD/KHD ไม่มีปีงบ = คงค่าเดิม)
  | เพิ่มจาก KHD = ทุกปีงบที่ KHD ตั้งไว้ | UI: ป้ายปีงบกดตั้งได้ (`openSetFiscalYear()`), ตัวกรอง `__none` = ไม่ระบุปีงบ + ปุ่ม `#btn-set-fiscal-year`, ชิป "ปีงบต่างกัน" (`filterKhdStatus = 'fiscal_year'`,
  เทียบจากค่าปัจจุบัน `khdFiscalYearMatch()` — ปรับแล้วเห็นผลทันที `applyFiscalYearUpdates()`), แถว `fiscal_year` ในหน้าต่างรายละเอียด + `#btn-khd-diff-fy`, ช่อง `#indicator-fiscal-year` ในหน้าต่างตัวชี้วัด
  — ข้อมูลจริง 9 พ.ย. 2569: 175 ตัว ไม่ระบุปีงบ 26 (ไม่มีใน KHD 25) ปีงบต่างจาก KHD 1 — Test: `api/tests/khd-fiscal-year.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **Backfill/populate**: `POST /report-compare/sync-khd-link` (ปุ่ม "เชื่อมโยง KHD Link") ดึง `report_id,
  fiscal_year` จาก `report_fiscal_year_config` ทั้งหมด (ไม่กรอง `is_active` — ค่านี้แค่บอกว่า KHD เคย/กำลังมี
  config ปีงบนี้ให้ตัวชี้วัดนี้ ไม่ใช่สถานะ active ซึ่งมี badge "HDC inactive" แยกต่างหากอยู่แล้วใน `/report-compare`
  หลัก) group เป็น comma-list ต่อ `report_id` แล้วเขียนคู่กับ `khd_report_id`/`data_source` ในการ backfill รอบ
  เดียวกัน — ตัวที่ไม่พบเทียบเคียง (local-only) ถูก reset เป็น `khd_fiscal_year=NULL` ด้วยเช่นกัน
- **Frontend** (`kpi-manage.ts`): `getFiscalYears(item)` แปลง comma-list → array, `fiscalYearOptions` getter
  สร้าง dropdown options จากปีที่พบจริงในข้อมูลที่โหลดมา (ไม่ hardcode ปี), `getFiscalYearBadge(item)` คืน badge
  เสมอทุกแถว (ไม่มีข้อมูล → "ไม่ระบุปีงบ" สีเทา) — `filterFiscalYear` เช็คด้วย `includes()` บน array ที่ split แล้ว
  (ไม่ใช่ string equality ตรงๆ เพราะ 1 ตัวชี้วัดอาจอยู่ได้หลายปีพร้อมกัน)
- Filter dropdown "ปีงบประมาณ" อยู่แถวเดียวกับ หมวดหมู่หลัก/หน่วยงาน ในแท็บตัวชี้วัด, badge อยู่ในกลุ่มเดียวกับ
  badge แหล่งที่มาข้อมูล (key_in/hdc/local-only) ทั้ง mobile + desktop view

### จัดการข้อมูลผลงานตัวชี้วัด (`/kpi-results-manage`, super_admin เท่านั้น)
- หน้า View + Bulk Delete ข้อมูล `kpi_results` ที่บันทึกแล้ว — คนละหน้ากับ Dashboard's Delete Mode (ซึ่งเปิดให้
  `isAdmin` และลบทั้งปีของ indicator+hospcode เดียว) — หน้านี้ลบละเอียดระดับ**รายระเบียนจริง** (`kpi_results.id`
  ตรงๆ, 1 แถว = 1 ตัวชี้วัด×1 หน่วยบริการ×1 เดือน)
- Filter 2 กลุ่มอิสระต่อกัน (เลือกอย่างน้อย 1 กลุ่มเสมอ — **บังคับ ไม่งั้น backend ปฏิเสธด้วย 400** กัน query
  ทั้งตาราง): `date_from`/`date_to` (กรอง `created_at`) และ `year_bh`+`month_from`/`month_to` (ช่วงเดือนตามปีงบ
  ต.ค.-ก.ย. — แปลงเป็นลำดับปีงบผ่าน `fiscalMonthOrdinal()` ก่อนสร้าง `month_bh IN (...)` list เพื่อรองรับช่วงที่
  ข้ามปีปฏิทิน เช่น พ.ย.-ก.พ.)
- **⚠️ ห้าม JOIN `chospital` ตรงๆ ในคิวรีนี้** — พบบั๊ก schema เดิม (มีมาก่อนงานนี้ ไม่เกี่ยวกับโค้ดใหม่):
  `kpi_results.hospcode` เป็น `varchar(5) utf8mb4_unicode_ci` แต่ `chospital.hoscode` เป็น `char(5)
  utf8mb3_general_ci` — ชนิด/charset/collation ไม่ตรงกันทั้ง 3 อย่าง ทำให้ MySQL ใช้ index ของ chospital ไม่ได้เลย
  (แม้ hoscode เป็น PRIMARY KEY) กลายเป็น full scan บนตาราง `kpi_results` ที่มีจริง ~5 แสนแถว (วัดจริงช้ากว่า
  30 วินาที) — แก้โดย query ชื่อหน่วยบริการแยกต่างหาก เฉพาะ hoscode ที่อยู่ในหน้านั้นๆ (≤ limit ต่อหน้า) แล้ว
  merge ใน JS แทน
- Index ที่ต้องมี (auto-migration): `idx_kpi_results_created_at (created_at)`,
  `idx_kpi_results_year_created (year_bh, created_at)` — จำเป็นมาก ไม่งั้น `ORDER BY created_at` filesort ทั้งตาราง
- `POST /kpi-results/manage/bulk-delete` (body `{ ids: number[] }`, **hardcode `isSuperAdmin` เสมอ ไม่เข้า
  `PAGE_ACCESS_RULES` เด็ดขาด** ตามกฎ DELETE ทั้งระบบ) — ลบ `kpi_results` ตาม id, ลบ `kpi_sub_results` ที่ตรง
  `(indicator_id, year_bh, hospcode, month_bh)` เป๊ะของแต่ละแถว แล้วเรียก `refreshKpiSummaryForIndicatorYears()`
  (DELETE + INSERT ใหม่จาก `kpi_results` ที่เหลือจริง + finalize last_actual ซ้ำ ใช้ SQL เดียวกับ
  `/refresh-summary/batch`+`/finalize` แต่ scope เฉพาะ indicator_id+year_bh ที่กระทบ) — **ไม่ลบ dynamic `form_*`
  tables ตามไปด้วย** (known gap เดิมของระบบ ไม่ใช่ regression ใหม่)
- **เลือกทั้งหมดที่ค้นหาได้ทุกหน้า (12 พ.ย. 2569):** `GET /kpi-results/manage/ids` (isSuperAdmin, อ่านอย่างเดียว) คืนรหัสทุกแถวที่ตรงเงื่อนไข ≤ `MANAGE_SELECT_ALL_MAX` 20,000 (`truncated`)
  — เงื่อนไขค้นหาร่วม `manageWhere()` กับ GET /kpi-results/manage (ต้องได้ชุดเดียวกัน) | bulk-delete รับครั้งละ ≤ `MANAGE_DELETE_BATCH_MAX` 2,000 (เกิน = 400) หน้าจอส่งชุดละ 1,000 (`deleteInBatches()`)
  | หน้าจอคงรายการที่เลือกเมื่อเปลี่ยนหน้า ล้างเมื่อค้นหาใหม่/ลบเสร็จ — Test: `api/tests/kpi-results-manage-select-all.test.js`, `kpi-results-manage.spec.ts`
- Log: `BULK_DELETE_KPI_MANAGE` ใน system_logs

### กู้คืนจากไฟล์บน Google Drive (16 พ.ย. 2569 — ผู้ใช้สั่ง)
- `services/backup.js` `listDriveBackupFiles()` (เฉพาะ .sql/.sql.gz ในโฟลเดอร์ gdrive_folder_id ≤ 1000) / `downloadDriveBackupFile(fileId)` (รหัส `[A-Za-z0-9_-]{10,200}`, **ตรวจ parents มีโฟลเดอร์ที่ตั้งไว้ + ชื่อไฟล์ backup ก่อนดาวน์โหลด** — นอกโฟลเดอร์ 404 / ไม่ใช่ไฟล์ backup 400,
  เขียน `.part` แล้วเปลี่ยนชื่อ, ชื่อซ้ำต่อท้าย `_drive<เวลา>`) / `guessConnectionId()` (ชื่อไฟล์ `<db_name>_<ชื่อการเชื่อมต่อ>_` ตรงเพียงรายการเดียว)
- `GET /backup/cloud/files` + `POST /backup/cloud/files/:fileId/fetch { connection_id }` (isSuperAdmin) — มีแถว backup_files ที่ cloud_file_id ตรง + ไฟล์อยู่ในเครื่อง = ใช้ไฟล์เดิม,
  ไฟล์หาย = ดาวน์โหลดใหม่ลงแถวเดิม, ไม่มีแถว = ต้องมีการเชื่อมต่อ (ไม่ส่ง = 400 `CONNECTION_REQUIRED`) แล้ว INSERT `trigger_type = 'cloud_download'` (ENUM เพิ่มใน migration ของ services/backup.js + ci schema.sql) — **ไม่กู้คืนเอง**: หน้าจอเปิดแท็บ Restore ด้วยไฟล์นั้นแล้วใช้ POST /backup/restore เดิม
  | log `BACKUP_CLOUD_DOWNLOAD` | `backupTablesReady` (export) = promise ของ migration ตาราง backup | UI: `#drive-restore-modal` ใน backup-manager — Test: `api/tests/backup-cloud-restore.test.js` (jest.mock googleapis + BACKUP_DIR ชั่วคราว), `backup-manager.spec.ts`
- **ล้างไฟล์ backup เก่า (16 พ.ย. 2569 — ผู้ใช้สั่ง):** `backup_schedules.keep_last` (เก็บ N ไฟล์ล่าสุด 0–1000, 0 = ไม่จำกัด) + `cleanup_cloud` (ลบสำเนาบน Drive ด้วย, ค่าตั้งต้นไม่ลบ) คู่กับ `retention_days` (0 = ไม่ลบตามอายุ — เดิม 0/ว่างกลายเป็น 30; ไม่ส่ง = 30)
  → `cleanupOldBackups(connId, days, { keepLast, deleteCloud, preview })` ลบเมื่อตรงข้อใดข้อหนึ่ง **เฉพาะ trigger_type scheduled ของการเชื่อมต่อนั้น** (manual/auto_before_restore/cloud_download ไม่ลบ) | `POST /backup/schedules/:id/cleanup { preview }` (isSuperAdmin) log `BACKUP_CLEANUP`
  | UI: ช่อง `#schedule-keep-last` / `#schedule-cleanup-cloud`, ปุ่มไม้กวาด `cleanupScheduleNow()` แสดงรายการก่อนลบ — Test: `api/tests/backup-keep-last.test.js`, `backup-manager.spec.ts`
- ⚠️ การกด Backup เอง (POST /backup/run) **ไม่ส่งขึ้น Drive** — ส่งได้ทางปุ่มอัพโหลดรายไฟล์ หรือตารางเวลาที่ติ๊ก auto_upload_cloud | Connect ต้องใช้บัญชีเจ้าของโฟลเดอร์ (scope drive.file)

### Sync to KHD
- Core function: `performSyncToKhd(tables, userId)` (`services/khd.js`) — ใช้ร่วม: `/sync-to-khd/execute`, ตารางเวลา auto_sync_khd, `/db-compare/sync-to-khd`
- HTTP: `POST /sync-to-khd/preview` (แนบ `plan` รายตาราง / สถานะ `blocked` + `reason`) + `/sync-to-khd/execute`
- **กติกากันเขียนทับ (6 พ.ย. 2569 — ผู้ใช้เลือก; เดิม UPSERT ทุกคอลัมน์โดยอาศัยคีย์ใดก็ได้ของ KHD จึงล้างผลงานใน KHD เป็นค่าว่างได้ — ตรวจพบจริง 99 แถว):**
  `planKhdTableSync()` (อ่านอย่างเดียว ใช้ทั้ง preview และตอนส่ง) → `applyKhdTableSync()`
  - ตาราง KHD ต้องมีคีย์ unique ชุดเดียว = PRIMARY (hospcode, byear) (`hasHospYearKeyOnly()` จาก SHOW KEYS) ไม่งั้นข้ามทั้งตาราง — พบจริง: `i_kpi_30`/`i_kpi_301` คีย์ province_id
  - แถวใหม่ = INSERT (`ON DUPLICATE KEY UPDATE hospcode = hospcode` กันชนระหว่างทาง) | แถวที่มีแล้ว = เทียบ local `update_date` กับเวลาฝั่ง KHD
    (`update_date` / `update_datetime` / `updated_at` — KHD ใช้ชื่อต่างกัน 41+4 / 32 / 123 ตาราง) ใหม่กว่าชนะ, เท่ากัน = คงค่า KHD,
    ฝั่งใดไม่มีคอลัมน์เวลาหรือแถว local ไม่มีเวลา = ไม่ทับ (`no_time`)
  - local ใหม่กว่า: UPDATE เฉพาะช่องที่ local มีค่าและต่างกัน (**ค่าว่างไม่ทับ** — `kept_blank`) + ตั้งเวลา KHD = เวลา local, WHERE ตรวจเวลาซ้ำ
  - ส่งได้เฉพาะตารางของตัวชี้วัดที่ `upload_excel = 0` อย่างน้อย 1 ตัว (`khdExportableTables()`) — preview ก็กรองแล้ว
  - `sync_columns` จากผู้เรียก: ตัดชื่อที่ไม่ใช่ identifier/ไม่มีทั้ง 2 ฝั่ง และเติม hospcode/byear เสมอ — คอลัมน์เวลาไม่อยู่ในชุดข้อมูล (ส่งเป็นเวลาของ KHD)
  - ผลรายตาราง: inserted, updated, unchanged, khd_newer, kept_blank, no_time, bad_key — Test: `api/tests/khd-sync-guard.test.js` (KHD จำลอง = ตาราง `<ชื่อ>__khd`), `export-kpi.spec.ts`
- Log: `SYNC_TO_KHD` ใน system_logs
- **ด่าน super_admin แบบเข้ม (22 พ.ย. 2569):** `requireSuperAdminStrict` (core/auth.js — role === 'super_admin' เท่านั้น **ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า**) ใช้กับทุกเส้นทางที่เขียน KHD/สร้างตารางใน KHD/ทับข้อมูลระบบด้วย KHD:
  `/sync-to-khd/execute`, `/db-compare/sync-data|create-remote|sync-to-khd`, `/users/sync-to-khd`, POST/PUT `/export-schedules` + `run-now` — เดิม `isSuperAdmin` ปล่อย role ที่เปิดหน้า kpi-manager ผ่าน → ส่งข้อมูลเข้า KHD ได้
  — **เส้นทางใหม่ที่เขียนข้อมูลลง KHD ต้องใช้ด่านนี้เสมอ** | Test: `api/tests/safety-fixes.test.js`
- `khdExportableTables()` กรอง `is_active = 1` ด้วย (เดิมหน้าตัวอย่างกรองแต่ตอนส่งจริงไม่กรอง)
- **กติกาการส่ง (22 พ.ย. 2569 — ผู้ใช้เลือก: ตั้งค่าได้; ค่าตั้งต้นเปลี่ยนเป็น `all` 27 พ.ย. 2569 — ทั้งระบบยังไม่มีผลงานที่อนุมัติ ตารางส่งออกจึงว่างทั้งหมด):** `services/khd-policy.js` `system_settings.khd_send_policy` = `all` (ไม่มีค่า = ค่านี้) | `approved_only`
  + `khd_sync_batch_size/pause_ms/max_rows/max_seconds`, `khd_query_timeout_ms`, `khd_sync_audit_keep_days` (แคช 60 วินาที, `GET|PUT /khd-sync/settings` requireSuperAdminStrict)
  — approved_only: `checkKpiChanges` + `performKpiExport` (ตรงกัน) เก็บเฉพาะเดือน `is_locked = 1` เดือนอื่น null, หน่วยบริการที่ไม่มีเดือนอนุมัติ = ล้างเป้าหมาย/ฟอร์ม/ผลงานกรอกเอง → ค่าว่างไม่ทับ KHD
  — **ชุดทดสอบที่ตรวจการคำนวณส่งออกด้วยข้อมูลที่ยังไม่อนุมัติต้องครอบ `withKhdPolicy(db, 'all', fn)`** (tests/helpers.js)
- **ส่งปลอดภัย + ประวัติ/ย้อนกลับ (`services/khd-sync.js` — `performSyncToKhd(tables, userId, { trigger, yearBh })` เรียก `runKhdSync()`):**
  `withKhdSyncLock()` ครั้งละงานเดียว (ตัวแปรใน process + `GET_LOCK('khupskpi_khd_sync')`) ชน = `code: 'KHD_SYNC_BUSY'` (route = 409) | เขียนเป็นชุด + พัก + เพดานแถว/เวลาต่อรอบ (เกิน = `partial`, ตารางที่เหลือ `deferred`)
  + timeout ต่อคำสั่ง (`timedRemote` — Promise.race, mock KHD ในชุดทดสอบรองรับแค่ `query(string, params)`) | ตาราง `khd_sync_runs` / `khd_sync_audit` (ค่าก่อน-หลังรายช่อง **บันทึกก่อนเขียนจริง**, แถวที่เพิ่ม = op insert JSON) / `khd_table_sync_status` (watermark = update_date สูงสุดต่อปีงบที่ส่งครบ)
  — `planKhdTableSync(remote, tp, cols, { byear })` คืน `before` (แถว KHD) + `watermark` | ย้อนกลับ `POST /khd-sync/runs/:id/rollback { confirm: '<เลขรอบ>' }`: เฉพาะรอบล่าสุดของทุกตารางที่แตะ (409 `NOT_LATEST`),
  คืนเฉพาะแถวที่ค่า**และ**เวลาใน KHD ยังเป็นของเรา (`WHERE ts = ค่าที่อ่าน`) ไม่งั้น `skipped_changed`, **แถวที่เพิ่มไม่ลบ** (`kept_insert`) | `GET /khd-sync/runs|runs/:id|tables`
  — ส่งขั้นเดียว `POST /khd-sync/quick { year_bh, dry_run, plan_token }` (requireSuperAdminStrict + `khdLimiter` 6/นาที): checkKpiChanges → performKpiExport เฉพาะ has_changes → `tablesNeedingSync()` → วางแผนปีงบนั้น → dry_run คืน `plan_token` (10 นาที, ผูกผู้ใช้+ปี)
  → ส่งจริงต้องแนบ token + ลายเซ็นแผนต้องตรง (ต่าง = 409 `PLAN_CHANGED` + preview ใหม่) — UI `shared/khd-quick-send.ts` ในหน้า export-kpi (super_admin) | Test: `api/tests/khd-sync-audit.test.js`, `khd-send-policy.test.js`, `shared/khd-quick-send.spec.ts`
  — **เส้นทาง/งานใหม่ที่เขียน KHD ต้องผ่าน `performSyncToKhd()`/`runKhdSync()` เสมอ** (ห้ามเขียน remote ตรง — จะไม่มีล็อค/บันทึก/ย้อนกลับ)
  — **รายงานค่าใน KHD ที่ยังไม่อนุมัติ** `POST /khd-sync/unapproved-report { year_bh, refresh }` (requireSuperAdminStrict + khdLimiter): `services/khd-unapproved.js` อ่าน KHD `SELECT * WHERE byear` ทีละตาราง (timedRemote + พัก + เพดานเวลา, แคช 10 นาที) เทียบ m10–m09 ที่ KHD มีค่ากับเดือนที่ยังไม่ล็อคใน kpi_results
    (`compareTable()` แยก pending/rejected/empty + same_as_local) — **อ่านอย่างเดียว ไม่ล้างค่าใน KHD** | ปุ่ม `#btn-khd-unapproved` ในกล่องส่งขั้นเดียว (`unapprovedReportHtml()`)
  — **DB Compare ปุ่มเสี่ยงต้องพิมพ์ยืนยัน:** `/db-compare/sync-data|create-remote|sync-to-khd` ต้องส่ง `confirm_text` = `typedConfirmText(tables)` (core/validate.js: 1 ตาราง = ชื่อตาราง, หลายตาราง = "N ตาราง") ไม่ตรง = 400 `CONFIRM_REQUIRED` — หน้าจอ `typedConfirmSwal()` (db-compare.ts)

### ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออก (13 ธ.ค. 2569 — ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: **เขียนลงตารางส่งออก `<table_process>` โดยตรง** (ไม่ผ่าน kpi_results — ไม่แสดงในหน้าบันทึกผลงาน/รายงาน), ตั้งค่าต่อตัวชี้วัด **super_admin เท่านั้น** (`requireSuperAdminStrict`), กดเอง + ตามเวลา (วันในสัปดาห์ + เวลา ต่อตัวชี้วัด), JSON 2 รูปแบบ, ยืนยันตัวตน none/bearer/header/query,
  **การส่งออกปกติข้ามตัวชี้วัดที่เปิดใช้**, **ค่าว่างไม่ทับ ไม่ลบแถว**, ปีงบตามที่ API ส่งมา (ไม่มีฟิลด์ = ปีที่สั่งดึง), ดึงตามเวลาไม่ส่ง KHD ต่อ, URL https ทุกที่ + http เฉพาะเครือข่ายภายใน
- `services/kpi-api-source.js`: ตาราง `kpi_api_sources` (indicator_id PK FK CASCADE, url, auth_type/auth_name/auth_secret_enc (bkEncrypt), json_format monthly|wide, data_path, field_map JSON, schedule_enabled/days_of_week/time_of_day, last_*) + `kpi_api_source_logs` (migrations — try แยก)
  — `parseApiRows()` (ฟังก์ชันล้วน: เดือน 1–12/mNN/oct/ต.ค., ปี พ.ศ. 2500–2699 เท่านั้น ไม่เดาแปลง ค.ศ., รหัสหน่วยบริการเติม 0 ครบ 5 หลัก + ต้องมีใน chospital, ค่า > 100 ตัวอักษร/ไม่ใช่ตัวเลข-ข้อความ = ข้ามพร้อมนับ) → `computeResult()` เมื่อไม่ได้จับคู่ฟิลด์ผลงาน (สูตรที่ไม่อ้างปีที่แล้ว/ค่าเพิ่มเติม → สะสม = รวม → ค่าเดือนล่าสุด)
  → `diffEntries()` อ่านแถวเดิมแล้ว INSERT แถวใหม่ / UPDATE เฉพาะช่องที่มีค่าและต่าง (ตัวเลขเทียบตามค่า) ในธุรกรรม — ตารางยังไม่มี = สร้างด้วยโครงเดียวกับ performKpiExport (DDL ก่อนธุรกรรม)
  — `fetchApiJson()` timeout 30 วินาที, `redirect: manual` (3xx = 502), ≤ 20 MB, ≤ 50,000 แถว, http ต้อง resolve ได้ IP ภายในทุกตัว (`assertHostAllowed`) | ข้อผิดพลาดปลายทาง = 502/422 **ห้าม 401** | ค่าลับไม่ส่งกลับ (`has_secret`) — ไม่ส่งค่าลับตอนบันทึก/ทดสอบ = ใช้ค่าเดิม**เฉพาะ origin เดียวกับ URL เดิม** | รันซ้อนตัวเดียวกัน = 409 `API_SOURCE_BUSY`
- `services/export.js` `apiSourcedIds()`: `checkKpiChanges` คืน status `api_source` (summary.api_source, ข้ามตาราง _items) และ `performKpiExport` ใส่ใน skipped (`api_source: true`) — **อย่าให้การส่งออกเขียนตารางของตัวชี้วัดนี้** | ส่ง KHD = เส้นทางเดิม (upload_excel ยังเป็น 0)
- เส้นทาง `routes/kpi-api-sources.js` (ไม่อยู่ใน PAGE_ACCESS_RULES): GET `/kpi-api-sources` (+ `/:id`), PUT `/:id`, DELETE `/:id`, POST `/:id/preview` { year, config } (ไม่เขียน), POST `/:id/run` { year } (ต้อง is_enabled), GET `/:id/logs` | log KPI_API_SOURCE_SAVE/RUN/DELETE
- `jobs/kpi-api-source.js` ทุก 30 วินาที ช่วง 2 นาที (`isDue()`), ล็อคด้วย `last_scheduled_at`, ปีงบ = `currentFiscalYear()`
- หน้าจอ: `shared/api-source-editor.ts` (`<app-api-source-editor>` ใน kpi-manage, ปุ่ม `data-act="api-source"` รูปเมฆ สีฟ้า = เปิดใช้) | export-kpi card `data-card="api_source"` + สถานะแถว "ดึงจาก API" (check-summary หมวด `api_source`)
  + ปุ่ม `data-act="api-pull"` "ดึงจาก API" ในคอลัมน์จัดการ (ตัวที่เปิดใช้, `loadApiSources()`/`pullFromApi()` → POST /run ปีงบที่เลือก)
  — ⚠️ ช่องจับคู่ฟิลด์ `slots` ต้องเป็น property ที่คำนวณตอนโหลด/เปลี่ยนรูปแบบ (+ trackBy) **ห้ามเป็น getter** — เดิม getter สร้าง object ใหม่ทุกรอบ → *ngFor สร้างช่องกรอกใหม่ + ngModel สั่งตรวจซ้ำไม่จบ หน้าค้างทั้งแท็บ (พบจริง 13 ธ.ค. 2569 — spec ไม่จับได้ ต้องทดสอบหน้าจอจริง `tools/video-guide/e2e-api-source.js`)
- Test: `api/tests/kpi-api-source.test.js` (stub global.fetch — **ห้ามเรียก API จริง**), `shared/api-source-editor.spec.ts`, `export-kpi/check-summary.spec.ts`
### Export Scheduler (ตารางเวลา Export อัตโนมัติ)
- ตาราง `export_schedules` — metadata schedule (name, days_of_week, time_of_day, indicator_scope, auto_sync_khd, notify_email/telegram)
- ตาราง `export_schedule_logs` — บันทึกการรันแต่ละครั้ง (status, inserted, updated_count, unchanged, duration_ms, error_msg)
- `startExportScheduler()` — ยิง `check()` immediate ตอน startup + `setInterval(30000)` ทุก 30 วินาที
  - **Match 2-minute window** — `time_of_day IN (hhmm_now, hhmm_prev_minute)` กัน drift จาก timing ของ setInterval
  - Dedup: `last_run_at + 120s` + UPDATE `last_run_at` ทันทีก่อน execute (atomic lock กัน overlapping ticks)
  - Log ชัด: `🚀 Running` / `Skip (day mismatch)` / `check() failed` + timezone offset ตอน start
- `indicator_scope` (3 โหมด):
  - `'changes_only'` (default/แนะนำ — ค่าตั้งต้นของ API + ตารางเวลาตั้งแต่ 22 พ.ย. 2569 เดิม API ตั้ง 'all') — เรียก `checkKpiChanges()` ก่อน → export เฉพาะ `status === 'has_changes'`
  - `'all'` — export ทุกตัวชี้วัด
  - `'selected'` — ใช้ `indicator_ids` ที่เก็บไว้ (JSON array)
- `auto_sync_khd` — ถ้า `=1` → หลัง export สำเร็จเรียก `performSyncToKhd(…, { trigger: 'schedule', yearBh })` ต่อทันที (เฉพาะปีงบที่ส่งออก) → รวมผลใน notification + `export_schedule_logs.sync_run_id`
- Notification recipients: ดึงจาก `system_settings` (keys: `admin_emails`, `telegram_chat_id`, `telegram_bot_token`) ผ่าน `getNotifSettings()` helper
- CRUD: `GET/POST/PUT/DELETE /export-schedules` + `/run-now` + `/logs` (super_admin — เขียน/รัน = `requireSuperAdminStrict`)
- ปีที่ไม่ระบุ = `currentFiscalYear()` (core/fiscal-year.js — เดิม "ปีปฏิทิน + 543" ผิดช่วง ต.ค.–ธ.ค.) | log การส่งออก = `system_logs.action_type = 'EXPORT_KPI_TABLES'` (เดิมเขียนคอลัมน์ที่ไม่มี — ไม่เคยบันทึก)
- UI: ปุ่ม gradient ม่วง-คราม "ตารางเวลา Export อัตโนมัติ" ใน export-kpi → modal รายการ + modal เพิ่ม/แก้

## 6. Role System (9 Roles)

| Role | ขอบเขต | เห็นปุ่มลบ | เมนูพิเศษ |
|------|--------|-----------|-----------|
| super_admin | ทั้งหมด | ✅ | ทุกเมนู |
| admin_ssj | dept ตัวเอง, ทุก hospcode (ล็อค dept dropdown) | ❌ | จัดการตัวชี้วัด (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_cup | อำเภอตัวเอง, ทุก dept | ❌ | - (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_hos | hospcode ตัวเอง, ทุก dept | ❌ | - |
| admin_sso | hospcode ตัวเอง, ทุก dept | ❌ | - |
| user_cup | อำเภอตัวเอง, dept ตัวเอง | ❌ | - |
| user_hos | hospcode + dept ตัวเอง | ❌ | - |
| user_sso | hospcode + dept ตัวเอง | ❌ | - |
| user_ssj | ทุก hospcode ทุกอำเภอ, dept ตัวเอง (บันทึกได้เฉพาะ hospcode ตัวเอง — 6 พ.ย. 2569) | ❌ | - |

### ขอบเขตเมื่อผู้ดูแลเพิ่ม/แก้ไขผู้ใช้ + อนุมัติผลงาน (backend เป็นด่านจริง — แก้ 25 ต.ค. 2569 จากการทดสอบทั้งระบบ)
- `services/users.js`: `ASSIGNABLE_ROLES` (8 role ในหน้าจอ ไม่มี super_admin) — ผู้ดูแลที่ไม่ใช่ super_admin กำหนด role นอกรายการ = 403
  (เดิม admin_ssj ตั้งผู้ใช้เป็น super_admin ผ่าน PUT /users/:id ได้ทันที), `hospcodeInAdminScope(user, hospcode)`: admin_hos/admin_sso = หน่วยบริการตัวเอง,
  admin_cup = อำเภอตัวเอง (เดิมตรวจเฉพาะ hospcode เดิมของผู้ใช้ → ย้ายผู้ใช้ไปหน่วยบริการอื่นได้) — admin_ssj: หน่วยงานของผู้ใช้ = หน่วยงานของ admin_ssj เสมอ
  — บัญชี super_admin แก้ไข/ลบ/รีเซ็ตรหัสผ่านได้เฉพาะ super_admin | ผู้ใช้ที่ไม่มีอยู่ → 404 | ข้อมูลไม่ครบ → 400 — Test: `api/tests/user-admin-scope.test.js`
- `core/access.js` `indicatorsOutsideOwnDept(user, ids)`: approve-kpi / reject-kpi / appeal-approve / appeal-reject ของ role ใน ROLE_SCOPE_OWN_DEPT (admin_ssj)
  ทำได้เฉพาะตัวชี้วัดของหน่วยงานตัวเอง (403) — Test: `api/tests/approval-scope.test.js`
- `core/validate.js` `parseActiveFlag()`: เส้นทาง toggle-active ทุกตัว + bulk-toggle-active + maintenance-mode **ต้องระบุค่าชัดเจน** (ไม่ส่ง = 400)
  — เดิม `is_active ? 1 : 0` ทำให้คำขอที่ข้อมูลว่างปิดใช้งาน (bulk-toggle-active ข้อมูลว่าง = ปิดผู้ใช้ทุกคนยกเว้น super_admin) — endpoint ใหม่ที่รับค่าเปิด/ปิดต้องใช้ helper นี้

### UI Rules ตาม Role
- **ปุ่มลบ**: `*ngIf="isSuperAdmin"` ทุก component
- **admin_ssj สร้าง user**: ต้องรอ super_admin อนุมัติ
- **super_admin**: ข้ามการตรวจสอบ lock ได้
- **admin_ssj / user_ssj**: ล็อค dropdown หน่วยงาน เห็นเฉพาะ dept ตัวเอง
- **admin_ssj / super_admin**: ไม่โหลดข้อมูล dashboard อัตโนมัติ ต้องกด "ค้นหา"
- **ช่องค้นหาหน้าบันทึกผลงาน (13 พ.ย. 2569):** คำค้น ≥ 2 ตัวอักษร + Enter = ค้นได้โดยไม่เลือกตัวกรอง (`hasSearchQuery` ใน `doSearch()`) → `GET /kpi-results?q=`
  กรองที่ server (ทุกคำต้องพบใน ชื่อตัวชี้วัด/หมวดหมู่หลัก/หน่วยงาน/หน่วยบริการ/อำเภอ หรือ = รหัสหน่วยบริการ, % _ escape) **ต่อท้ายขอบเขตสิทธิ์ของ role เสมอ ไม่ขยายสิทธิ์**
  — `applyFilters()` กรองซ้ำฝั่งหน้าจอด้วย `matchesSearchTerm()` กติกาเดียวกัน (ทุกคำ + รหัสหน่วยบริการ) ⚠️ เดิมเทียบทั้งวลี → ลิงก์จากศูนย์งานผู้ดูแล (`q=<รหัส> <ชื่อ>`) server พบแต่ตาราง 0 แถว (แก้ 24 พ.ย. 2569) — Test: `api/tests/kpi-results-search.test.js`, `dashboard.spec.ts`

### กลุ่มงานเพิ่มเติมของผู้ใช้ (22 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลกำหนด + ผู้ใช้ขอแล้วผู้ดูแลอนุมัติ, ผู้ใช้ทั่วไปทุกระดับ, มีผลทุกหน้า)
- ตาราง `user_departments` (user_id, dept_id UNIQUE, status approved|pending|rejected, FK users CASCADE) — users.dept_id = กลุ่มงานหลัก (ไม่อยู่ในตาราง), สูงสุด 10
- `ROLE_MULTI_DEPT` = **ทุกสิทธิ์ยกเว้น super_admin** (3 ธ.ค. 2569 ผู้ใช้สั่ง — เดิมผู้ใช้ทั่วไป 5 สิทธิ์ ไม่รวมผู้ดูแล; ผล: admin_ssj ได้ขอบเขตกลุ่มงานเพิ่มตามที่อนุมัติ, admin_cup/hos/sso เห็นทุกกลุ่มงานอยู่แล้ว กลุ่มงานเพิ่มเติมไม่เปลี่ยนสิ่งที่เห็น) | `authenticateToken` โหลดกลุ่มงานที่อนุมัติพร้อมแคช session → `req.user.deptIds`
  — **ทุกจุดที่กรองกลุ่มงานของผู้ใช้ต้องใช้ `dept_id IN (?)` + `deptIdsOf(user)` (core/access.js) ห้าม `= user.deptId`** (กลุ่มงานเพิ่มเติมจะหาย) รวมด่านบันทึก /update-kpi, /hierarchy-results/save, `indicatorsOutsideOwnDept`
  — เปลี่ยนกลุ่มงานเพิ่มเติมแล้วต้อง `_sessionCache.delete(uid)` (routes/user-departments.js ทำแล้ว)
- `services/user-departments.js`: `grantableDepts(actor)` super_admin = ทุกกลุ่มงาน (null), admin_ssj = [กลุ่มงานตัวเอง] | `setApprovedDepts` (admin_ssj แตะเฉพาะกลุ่มงานตัวเอง ที่เหลือคงเดิม → DEPT_OUT_OF_SCOPE), `requestDept`, `decideRequest` (ไม่อนุมัติต้องมีเหตุผล)
- เส้นทาง: `GET /my-departments` (+ available), `POST /my-departments/request|cancel`, `GET|PUT /users/:id/departments`, `GET /user-dept-requests` ({ requests, members }), `POST /user-dept-requests/:id/approve|reject` (isAdmin + ตรวจขอบเขตใน service)
  — admin_ssj ไม่เห็นผู้ใช้กลุ่มงานอื่นในรายชื่อผู้ใช้ (เดิม — แก้ไขผู้ใช้ของ admin_ssj บังคับย้ายกลุ่มงานหลัก) จึงจัดการผ่านคำขอ + แถบ "ได้รับกลุ่มงานแล้ว"
- หน้าจอ: `shared/my-departments.ts` (เมนูโปรไฟล์ `#btn-my-departments`), `shared/user-dept-admin.ts` (`#btn-dept-requests` + ปุ่มในแถว), GET /users คืน extra_dept_names/pending_dept_requests
- Test: `api/tests/user-departments.test.js`, `shared/user-dept-admin.spec.ts`

 (`pendingUsers# KHUPS KPI — Coding Guidelines for Claude

## 0. ⚠️ กฎการทำงานร่วมกับผู้ใช้: มีข้อสงสัย = ถามก่อนทุกครั้ง ห้ามตีความเอง (3 ธ.ค. 2569 — ผู้ใช้สั่ง)

- **ผู้ใช้เป็นผู้ตัดสินใจเสมอ** — เมื่อคำสั่งกำกวม ตีความได้มากกว่า 1 แบบ ไม่ตรงกับโค้ดที่มีอยู่ หรือกระทบสิ่งที่ผู้ใช้ไม่ได้พูดถึง (สิทธิ์ผู้ใช้ ขอบเขตข้อมูล กฎการตรวจสอบ ฟีเจอร์เดิม) **ต้องถามผู้ใช้ก่อนลงมือทุกครั้ง** (ใช้ AskUserQuestion พร้อมตัวเลือกที่ชัดเจน)
- ❌ ห้ามเลือกความหมายที่ "น่าจะใช่" แล้วทำไปเลย แม้โค้ดเดิมจะมีกลไกที่ดูเทียบเคียงได้ — เหตุการณ์จริง: 3 ธ.ค. 2569 ผู้ใช้สั่งลดเงื่อนไข "username" แต่ตีความเองไปลดเงื่อนไข "รหัสผ่าน" (ต้องย้อนกลับ); คำสั่ง "ขอเปลี่ยนกลุ่มงาน" ถูกตีความเองเป็นการเปลี่ยนกลุ่มงานหลักโดยไม่ได้ถามว่าหมายถึงเปลี่ยนหรือเพิ่ม
- ✅ ทำได้เลยเมื่อคำสั่งชัดเจนและเกี่ยวกับสิ่งที่สั่งโดยตรงเท่านั้น — ส่วนที่ผู้ใช้ไม่ได้สั่ง ห้ามเปลี่ยน (เช่น สั่งช่อง A ห้ามแตะช่อง B) ถ้าเห็นว่าควรเปลี่ยนด้วย ให้เสนอและรอผู้ใช้ยืนยัน
- รวมถึงรายละเอียดของฟีเจอร์ใหม่ที่ผู้ใช้ไม่ได้ระบุ (ใครขอได้/ใครอนุมัติ/ขอบเขต/ข้อความ) — ถามก่อน ไม่ตั้งค่าเริ่มต้นเอง

## 1. Project Overview

- **ชื่อ:** ระบบบันทึกผลงาน KPI ด้านสุขภาพ — สสจ.นครราชสีมา (Korat Health KPI)
- **Stack:** Angular 21 (Standalone) + Express.js 5 + MySQL/MariaDB
- **Backend:** `api/server.js` (จุดประกอบระบบ ~130 บรรทัด) + `api/core|migrations|services|routes|jobs/` (แยกโมดูล 25 ต.ค. 2569), Port 8830 (prod), 3700 (dev)
- **Frontend:** `frontend/src/app/`, Port 8881 (prod via nginx), 4500 (dev)
- **API Base Path:** `/khupskpi/api`
- **ปีงบประมาณ:** ต.ค. (เดือน 10) ถึง ก.ย. (เดือน 9) — นับชื่อปีงบตามปี พ.ศ. ที่ปีงบสิ้นสุด (ก.ย.) เช่น
  1 ต.ค. 2569 - 30 ก.ย. 2570 = ปีงบประมาณ 2570 — คำนวณ "ปีงบปัจจุบัน"/"ปีงบถัดไป" ฝั่ง frontend ต้องใช้
  `getCurrentFiscalYear()`/`getNextFiscalYear()` จาก `frontend/src/app/shared/fiscal-year.util.ts` เสมอ
  **ห้ามคำนวณเองแยกจุดหรือ hardcode ปีตรงๆ** — เคยเป็นบั๊กมาก่อนจริง (หลายหน้าคำนวณไม่ตรงกัน: บางหน้า hardcode
  `'2569'` ตรงๆ ทำให้ค้างปีเดิมตลอดไป, บางหน้าคำนวณแบบไม่คำนึงเดือนเลยผิดช่วง ต.ค.-ธ.ค. ของทุกปี, kpi-setup เดิม
  ใช้สูตร "ปีปัจจุบัน+1" ตรงๆ ไม่ผ่าน `getCurrentFiscalYear()` ก่อน ทำให้ช่วง ต.ค.-ธ.ค. ได้ปีงบปัจจุบันแทนที่จะเป็น
  ปีงบถัดไปที่ควรตั้งค่าใหม่) — **ฝั่ง backend ใช้ `currentFiscalYear()` จาก `api/core/fiscal-year.js` (เวลาไทย) เสมอ** (22 พ.ย. 2569: แก้ /dashboard-stats + ตารางเวลา Export ที่ใช้ "ปีปฏิทิน + 543")

## 2. Architecture

```
api/
  server.js          — จุดประกอบระบบ (~130 บรรทัด): app + middleware → require routes ตามลำดับ → mount → error handler → listen + jobs (ดู "การแยก server.js เป็นโมดูล")
  core/              — ส่วนแกนกลาง (แยกจาก server.js 25 ต.ค. 2569 ระยะ 1): env (ต้อง require แรก), notify, errors, security,
                       access (role constants + สิทธิ์หน้า/เพิ่ม-แก้ไข + แคช), sql (activeIndicatorSql/targetPassSql), auth (authenticateToken, isAdmin…, saveLog)
  migrations/index.js — migration ตอนเริ่มระบบ (ตารางหลัก + seed role_page_access/role_action_access + SSO audit) — export migrationsReady (ระยะ 2)
  services/          — ตรรกะที่ใช้ร่วมหลายเส้นทาง (ระยะ 3): formula-vars, hierarchy, summary, indicator-scope, export, khd, backup, kpi-audit,
                       indicator-fields, sso, users
  routes/            — เส้นทาง API 21 ไฟล์ แบ่งตามช่วงต่อเนื่องของไฟล์เดิม (ระยะ 4) — ลงทะเบียนกับ apiRouter (core/router.js) ตอนถูก require
  jobs/              — งานเบื้องหลังตามเวลา (ระยะ 5): export-scheduler, kpi-audit, session-cleanup (ตารางสำรองข้อมูลอยู่ใน services/backup) — process เดียวกัน
  scripts/build.js   — build backend → dist/ (ไฟล์ราก ROOT_FILES + โฟลเดอร์โมดูลทั้งโฟลเดอร์ DIRS)
  eslint.config.js   — ตรวจชื่อที่ไม่ได้ประกาศ (no-undef ฯลฯ) — `npm run lint`
  db.js              — MySQL pool (promise-based)
  db-remote.js       — Remote KHD DB pool
  .env.dev           — Dev config (gitignored)

frontend/src/app/
  services/auth.ts   — AuthService (API calls, JWT, shared state)
  guards/            — Route guards (auth, admin, superAdmin, anyAdmin)
  layout/            — Main layout (sidebar, header, notification dropdown)
  dashboard/         — หน้าบันทึกผลงานตัวชี้วัด
  chart/             — กราฟและสถิติ
  report/            — รายงานสรุปผล
  kpi-manage/        — จัดการตัวชี้วัด
  kpi-setup/         — สร้าง KPI ปีงบใหม่
  kpi-manager/       — จัดการข้อมูล KPI (DB Compare, Form Builder, Export, Report Compare)
  user-management/   — จัดการผู้ใช้งาน
  settings/          — ตั้งค่าระบบ
  feedback/          — กระดานข้อเสนอแนะ
  changelog/         — ประวัติการอัปเดต
  help/              — คู่มือการใช้งาน
  
  NOTE: chart + report รวมเป็นหน้าเดียว (2 tabs ใน chart component)
  NOTE: feedback, help, changelog เข้าถึงผ่าน Profile Dropdown (ไม่อยู่ใน sidebar)
```

## 3. Backend Rules

### การแยก server.js เป็นโมดูล (เริ่ม 25 ต.ค. 2569 — ผู้ใช้เลือก: แยกโมดูล แต่รัน process เดิม)
- เป้าหมาย: `core/` (ระยะ 1 ✅) → `migrations/` (ระยะ 2 ✅ — ไฟล์คำนวณ kpi-formula/kpi-rollup/kpi-target/khd-mapping คงไว้ที่ราก `api/`:
  เป็นโมดูลแยกอยู่แล้ว และมีสำเนาคู่ฝั่ง frontend + test อ้างอิงตำแหน่งเดิมหลายจุด) → `services/` (ระยะ 3 ✅ — formula-vars, hierarchy, summary, indicator-scope, export, khd, backup) → `routes/` (ระยะ 4 ✅ — 21 ไฟล์) → `jobs/` (ระยะ 5 ✅ — scheduler ทั้ง 4 ยังรัน process เดียวกัน: คิว summary/แคชในหน่วยความจำต้องอยู่ process เดียว)
  — ทางเลือกภายหลัง (ยังไม่ทำ): แยก worker process สำหรับงานหนัก ต้องเปลี่ยน `withSummaryLock()`/แคชเป็นกลไกของฐานข้อมูล (GET_LOCK) ก่อน
- **ตำแหน่งฟังก์ชันหลังแยก (หัวข้ออื่นใน CLAUDE.md ที่เขียนว่า "(server.js)" ให้ดูที่นี่):**
  | โมดูล | ฟังก์ชันหลัก |
  |---|---|
  | `core/access.js` | ROLE_* constants, PAGE_ACCESS_RULES/resolvePageKeyFromPath, hasPageAccess, requireAction, getPermsForUser, getDistrictId |
  | `core/auth.js` | authenticateToken (+ `_sessionCache`), isAdmin/isAnyAdmin/isSuperAdmin, saveLog |
  | `core/sql.js` | activeIndicatorSql, targetHasSql/targetPassSql/targetCondOf, isValidIdentifier |
  | `core/notify.js` / `core/errors.js` / `core/security.js` | sendMail/LINE/Telegram/notifyAdmins/getNotifSettings / captureError / SECRET_KEY + ตัวจำกัด + updateSystemSettings |
  | `services/formula-vars.js` | parseFormulaInput, normalizeCustomVars/customVarsOf/varKeysOf, formulaOk, needsCustomValues |
  | `services/hierarchy.js` | getHierarchyMaxLevels, activeSubTree, rolledSubIds, loadEffectiveSubMonthly, loadSubAggregates, loadSubExportMonthMap |
  | `services/summary.js` | scheduleSummaryRefresh/refreshSummaryAfterSubSave, summaryRefreshIdle, withSummaryLock, refreshKpiSummaryForIndicatorYears, mergeSubIntoSummary, applyFormulaToSummary, loadPrevYearData, loadBaseValues/baseKey |
  | `services/indicator-scope.js` | indicatorTypeSetting, indicatorAllowsHostype, resolveIndicatorHostypes, ALL_BULK_HOSTYPES (คู่กับ frontend `shared/indicator-scope.ts`) |
  | `services/export.js` | performKpiExport, checkKpiChanges, buildItemExportRows/ensureItemsTable/writeItemsTable (`_items`) |
  | `services/khd.js` | performSyncToKhd, getKhdEffectiveCriteriaFor, loadKhdResolver, insertIndicatorFromKhd, diffTableColumns, listKhdMappings (รายการของ GET /khd-mappings) |
  | `services/backup.js` | runBackupJob/runRestoreJob, startBackupScheduler, การเชื่อมต่อ (bkEncrypt/bkDecrypt), Google Drive (resetDriveClientCache), migration ตารางสำรองข้อมูล |
  | `services/report-scope.js` / `services/work-center.js` | chartScopeClauses, resultScopeFor / findMissingPairs, missingReport, reviewQueue, isReminderDue, getReminderSettings |
  | `services/khd-policy.js` / `services/khd-sync.js` | getKhdSyncSettings/getKhdSendPolicy (กติกาการส่ง KHD) / runKhdSync, withKhdSyncLock, rollbackRun, quickSend, listRuns/getRun |
  | `services/kpi-audit.js` | logKpiSaveAudit, getUserAuditInfo, getAuditSettings/invalidateAuditSettingsCache |
  | `services/indicator-fields.js` | normTargetCondition, normalizeOffTypes, normalizeEvalMode, _actorLabel |
  | `services/manual-result.js` | ผลงานล่าสุด/ร้อยละ กรอกเอง: loadManualValues, applyManualToSummary, normalizeManualPct |
  | `services/monthly-target.js` | เป้าหมายรายเดือน: applyMonthlyTargetToSummary (กฎ aggregateMonthlyTarget อยู่ใน kpi-target.js) |
  | `services/sso.js` / `services/users.js` | getThaidSettings/getProviderIdSettings + THAID_* / countUserKpiResults, userHasResultsMessage |
  | `core/router.js` / `core/env.js` | apiRouter (ตัวเดียวทั้งระบบ) / port |
  | `services/user-approval.js` / `services/users-khd-sync.js` | approveUser (ย้ายจาก PUT /users/:id/approve), recordRegistration, runAutoApprove, runScheduledKhdSync, syncAfterApprove / syncUsersToKhd + getUsersSyncConfig (ย้ายจาก POST /users/sync-to-khd) |
  | `jobs/*.js` | startExportScheduler + runScheduledExport, startKpiAuditScheduler + runKpiAuditDigest, startSessionCleanupJob, startUserApprovalScheduler |
- **เส้นทาง (routes/) — ลำดับ require ใน server.js = ลำดับเส้นทางเดิม:** auth (ก่อน `apiRouter.use(apiLimiter)` — login/SSO/ลงทะเบียน/public มีตัวจำกัดของตัวเอง;
  `app.get('/authen/*/callback')` อยู่ใน server.js) → kpi-results (update-kpi) → forms → dashboard → monitoring → lookups → users → settings-access → indicators
  → approval → announcements → export → reports → (migrations) → review → khd → feedback → db-sync → integrations → backup → kpi-audit
  — บางไฟล์มีเส้นทางของโดเมนอื่นปนเพราะไฟล์เดิมเรียงไม่ต่อเนื่อง (เช่น POST/DELETE `/departments` อยู่ใน approval/announcements, `/sso` + `/system` อยู่ใน users)
  ย้ายข้ามไฟล์ได้เฉพาะเมื่อ path ไม่ชนกับเส้นทางอื่น และต้อง `--write` route inventory พร้อมตรวจ diff ว่าเปลี่ยนแค่ลำดับที่ตั้งใจ
- **เพิ่มเส้นทางใหม่:** เพิ่มในไฟล์ routes/ ของโดเมนนั้น (ใช้ `apiRouter` จาก `../core/router`, middleware จาก `../core/auth`/`../core/access`)
  — ไฟล์ routes ห้าม require ไฟล์ routes อื่น (จะลงทะเบียนเส้นทางของไฟล์นั้นก่อนตำแหน่งเดิม — เกิดจริงตอนแยก: route inventory จับได้) helper ที่ใช้ร่วมให้อยู่ใน services/
  — path ที่เจาะจงต้องอยู่ก่อน path ที่มี `:param` ในไฟล์เดียวกัน (เช่น `/users/sync-mapping` ก่อน `/users/:id`) — แล้ว `node tests/lib/route-inventory.js --write`
- ทิศทาง require: server.js → routes → services → core → db/lib (core/services/jobs/migrations ห้าม require routes หรือ server.js) — ย้ายเพิ่มด้วยสคริปต์ที่ใช้
  ตัวแยกวิเคราะห์ (espree): ชื่อที่โค้ดอ้างแต่ยังเป็น declaration ในไฟล์ต้นทาง = ต้องย้ายตาม/ย้ายก่อน (ไม่ใช่ส่งผ่านพารามิเตอร์)
- **ย้ายโค้ดแบบคำต่อคำเท่านั้น** (ไม่แก้ตรรกะในการย้าย) — server.js destructure ชื่อเดิมจากโมดูล โค้ดที่เหลือไม่ต้องแก้; ตัวแปร `let` ที่ถูกกำหนดค่าใหม่
  ห้าม export ตรงๆ (ค่าจะค้าง) — เก็บไว้ในโมดูลเดียวกับผู้ใช้ หรือเปลี่ยนเป็น object; Map/Set แชร์ได้ (object เดียวกัน)
- `core/env.js` ต้องเป็น require แรกของ server.js
  (ตัวดัก unhandledRejection/uncaughtException เรียก `captureError` แบบ lazy จาก core/errors)
- **ตาข่ายกันพัง (ต้องผ่านทุกครั้ง):** `tests/route-inventory.test.js` (348 เส้นทาง — app 9 + api 339: method + path + ชื่อ middleware + ลำดับ เทียบ fixture —
  ตั้งใจเพิ่ม/แก้ route → `node tests/lib/route-inventory.js --write` แล้วตรวจ diff), `tests/lint.test.js` (ESLint no-undef ฯลฯ — จับชื่อที่ลืม require),
  `tests/build.test.js` (ไล่ require ทุกชั้นต้องอยู่ในชุดที่ build คัดลอก + build ลงโฟลเดอร์ชั่วคราว), `tests/startup.test.js` (เริ่มระบบ + โหลดผลลัพธ์ build ใน process แยก)
  — middleware ที่สร้างจาก factory/ไลบรารีต้องมีชื่อ (`requireAction(page,action)`, loginIpLimiter/loginLimiter/apiLimiter) ให้ snapshot แยกได้
- ⚠️ ชุดทดสอบที่เลือกข้อมูลอ้างอิงด้วย `ORDER BY COUNT(*)` ต้องมีตัวเรียงลำดับรอง (เช่น `, hostype, distid`) และเลือกเฉพาะข้อมูลที่เงื่อนไขถัดไปหาเจอแน่
  — `add-kpi-auto-target.test.js` เคยเลือกประเภทหน่วยบริการแบบสุ่มเมื่อจำนวนเท่ากัน บนฐาน CI (116 แห่ง) บางครั้งได้ประเภทที่มีอำเภอเดียว → CI ล้มเป็นระยะ (แก้ 25 ต.ค. 2569)
  — ตรวจบนฐานว่างแบบ CI ได้ด้วย container ชั่วคราว (หัวข้อ 9.5) ก่อน push ทุกครั้งที่แก้ migration
- ESLint baseline พบบั๊กจริง: `POST /login` สาขา `thaid_otp` อ้าง `_thaidOtpMap` ที่ไม่เคยประกาศ (ส่งมา = 500) — แก้แล้ว (ว่างเสมอ = 401)

### Express Router Pattern
```javascript
// routes/<โดเมน>.js — apiRouter ตัวเดียวทั้งระบบ (core/router.js), server.js mount ที่ /khupskpi/api
const db = require('../db');
const { apiRouter } = require('../core/router');
const { authenticateToken } = require('../core/auth');

// ทุก endpoint ใช้ apiRouter ไม่ใช่ app
apiRouter.get('/endpoint', authenticateToken, async (req, res) => {
    try {
        const [rows] = await db.query('SELECT ...', [params]);
        res.json({ success: true, data: rows });
    } catch (e) {
        res.status(500).json({ success: false, message: e.message });
    }
});
```

### Middleware ที่ต้องใช้
- `authenticateToken` — ทุก endpoint (ยกเว้น public)
- `isAdmin` — admin_ssj + super_admin
- `isAnyAdmin` — admin ทุกระดับ
- `isSuperAdmin` — super_admin เท่านั้น

### Role Constants (ห้ามสร้างใหม่)
```javascript
const ROLE_ADMIN_ALL = ['admin_hos','admin_sso','admin_cup','admin_ssj','super_admin'];
const ROLE_ADMIN_CENTRAL = ['admin_ssj','super_admin'];
const ROLE_ADMIN_LOCAL = ['admin_hos','admin_sso','admin_cup'];
const ROLE_SCOPE_DISTRICT = ['user_cup','admin_cup'];
```

### API Response Format
```javascript
// สำเร็จ
res.json({ success: true, data: rows });
res.json({ success: true, message: 'สำเร็จ', inserted: 5 });

// ผิดพลาด
res.status(400).json({ success: false, message: 'ข้อมูลไม่ครบ' });
res.status(500).json({ success: false, message: e.message });
```

### Dept Filtering (สำคัญมาก)
ทุก endpoint ที่ดึงข้อมูลตัวชี้วัดต้องกรอง dept_id ตาม role — **เช็ค role ผ่าน `ROLE_SCOPE_OWN_DEPT` ก่อนเสมอ**
(admin_cup/admin_hos/admin_sso เห็นทุก dept แม้บัญชีมี dept_id ติดอยู่ — ดู "Role-based Scoping" ในหัวข้อ 6):
```javascript
if (ROLE_SCOPE_OWN_DEPT.includes(user.role) && user.deptId != null) {
    whereClause = 'WHERE i.dept_id IN (?)';
    params.push(deptIdsOf(user)); // กลุ่มงานหลัก + กลุ่มงานเพิ่มเติม (22 พ.ย. 2569) — ห้าม push(user.deptId)
}
```
❌ ห้ามใช้ `if (user.role !== 'super_admin' && user.deptId != null)` — ตัวอย่างนี้เคยอยู่ในไฟล์นี้และเป็นต้นเหตุบั๊กสิทธิ์จริง
(`/indicators`, `/kpi-template` จำกัด admin ระดับพื้นที่ผิดๆ — แก้แล้ว 6 ต.ค. 2569)

### แสดงเฉพาะตัวชี้วัดที่เปิดใช้งาน (is_active = 1) — สำคัญ
ทุก endpoint ที่แสดงตัวชี้วัด/ผลงานให้ผู้ใช้ (dashboard, dropdown, กราฟ, รายงาน 4 แถบ + สถานะการบันทึก, dashboard-stats,
notifications/pending-kpi, kpi-setup-check, exportable-indicators/checkKpiChanges/performKpiExport) **ต้องกรองเฉพาะตัวชี้วัด
ที่เปิดใช้งาน** — ใช้ `i.is_active = 1` เมื่อ JOIN `kpi_indicators i` อยู่แล้ว หรือ helper `activeIndicatorSql('s.indicator_id')`
(subquery) กับ `kpi_summary`/`kpi_results` ที่ไม่ได้ JOIN — **กรองตอนอ่าน ห้ามลบ/ไม่สร้างแถวใน kpi_summary** (เปิดกลับต้อง
เห็นข้อมูลเดิมทันทีโดยไม่ต้อง refresh)
- `GET /indicators` ค่าเริ่มต้น active เท่านั้น — `?include_inactive=1` คืนทุกตัว (เฉพาะ role ที่มีสิทธิ์หน้า `kpi-manage`)
  ใช้ใน `kpi-manage` ผ่าน `authService.getIndicators(true)` เท่านั้น
- ข้อยกเว้น (แสดงทุกตัวโดยตั้งใจ — ผู้ใช้ยืนยันแล้ว): หน้าจัดการตัวชี้วัด, `/kpi-results/manage`, `/db-compare`,
  `/report-compare*`, `/admin/export-debug`, และประวัติ (`/kpi-replies`, notifications, audit logs, kpi-audit digest)
- Test: `api/tests/active-indicators.test.js`

### Auto-Migration Pattern
เพิ่ม migration ในบล็อกหลักของ `api/migrations/index.js` (ย้ายจาก section `✅ Auto-create tables` ของ server.js เมื่อ 25 ต.ค. 2569 — ระยะ 2;
migration ของตารางสำรองข้อมูลยังอยู่ใน server.js ใกล้ส่วนสำรองข้อมูล) — `require('./migrations')` เริ่มทำงานทันที, `migrationsReady` = promise ของบล็อกหลัก:
```javascript
try { await db.query('ALTER TABLE x ADD COLUMN y ...'); } catch (e) {}
```

## 4. Frontend Rules

### Component Pattern (Standalone)
```typescript
import { Component, inject, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../services/auth';
import Swal from 'sweetalert2';

@Component({
  selector: 'app-example',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './example.html'
})
export class ExampleComponent implements OnInit {
  private authService = inject(AuthService);  // ใช้ inject() ไม่ใช่ constructor
  private cdr = inject(ChangeDetectorRef);

  ngOnInit() {
    this.loadData();
  }
}
```

### Template Directives
- ใช้ `*ngIf` / `*ngFor` (ยังไม่เปลี่ยนเป็น @if/@for)
- ใช้ `[(ngModel)]` สำหรับ two-way binding
- ใช้ `[ngClass]` สำหรับ conditional classes

### API Call Pattern
```typescript
this.authService.getKpiResults(filters).subscribe({
  next: (res) => {
    if (res.success) { /* ... */ }
    this.cdr.detectChanges();
  },
  error: (err) => {
    Swal.fire('ผิดพลาด', err.error?.message || 'เกิดข้อผิดพลาด', 'error');
  }
});
```

### SweetAlert2 Patterns
```typescript
// Loading
Swal.fire({ title: 'กำลังโหลด...', allowOutsideClick: false, didOpen: () => Swal.showLoading() });

// Success (auto-close)
Swal.fire({ icon: 'success', title: 'สำเร็จ', text: 'บันทึกเรียบร้อย', timer: 2000, showConfirmButton: false });

// Confirm
Swal.fire({
  title: 'ยืนยัน', icon: 'question',
  showCancelButton: true, confirmButtonColor: '#10b981',
  confirmButtonText: 'ยืนยัน', cancelButtonText: 'ยกเลิก'
}).then(r => { if (r.isConfirmed) { /* ... */ } });
```

### เพิ่ม Route ใหม่
1. สร้าง component ใน `frontend/src/app/[name]/`
2. เพิ่ม import + route ใน `app.routes.ts`
3. เพิ่มเมนูใน `layout.html` (ทั้ง mobile + desktop sidebar)
- ⚠️ initial bundle ติดงบ error 5 MB (`angular.json`) — หน้าที่ใหญ่และใช้ไม่บ่อยให้ใช้ `loadComponent: () => import(...)` (lazy) แทน import ตรง
  (help, help-public, changelog, sop เป็น lazy ตั้งแต่ 7 พ.ย. 2569 — เดิม 5.00 MB build ล้ม หลังแยก 3.43 MB)

## 5. Database Rules

### Table Relationships
```
kpi_indicators.dept_id → departments.id (FK, INT, ON DELETE SET NULL)
kpi_indicators.main_indicator_id → kpi_main_indicators.id (FK, INT, ON DELETE SET NULL)
kpi_main_indicators.yut_id → main_yut.id (FK, ON DELETE SET NULL)
kpi_results.indicator_id → kpi_indicators.id (FK)
kpi_results.user_id → users.id (FK, ON DELETE RESTRICT — ลบผู้ใช้ที่มีผลงานไม่ได้; เดิม CASCADE ดูหัวข้อ 9.4)
users.dept_id → departments.id (FK)
```

### Column Type Rules
- FK columns ต้องเป็น `INT` (ไม่ใช่ VARCHAR)
- hospcode = `VARCHAR(20)`
- year_bh = `VARCHAR(10)` (ปี พ.ศ. เช่น "2569")
- actual_value, target_value = `VARCHAR(100)` (รองรับทั้งตัวเลขและข้อความ)
- is_active = `TINYINT(1)` (0 หรือ 1)

### chospital Table
- ใช้ `h.distid` (pre-computed) แทน `CONCAT(h.provcode, h.distcode)` เสมอ
- hostype: '05'=รพ.ศูนย์, '06'=รพ.ทั่วไป, '07'=รพ.ชุมชน, '18'=รพ.สต. (ดูทั้งหมดในตาราง `chostype`)
- ตาราง `chostype` (hostypecode, hostypename) — ประเภทสถานบริการ, auto-migrate + seed data

### Performance
- ตาราง `kpi_summary` เป็น Materialized View สำหรับ Chart + Report (ทั้ง 4 แถบ)
- อัปเดตด้วย `POST /refresh-summary` — **batch by indicator_id** (ทีละ 50 indicators ป้องกัน timeout)
- **อัปเดตอัตโนมัติทันที (23 ต.ค. 2569):** `scheduleSummaryRefresh(pairs)` (server.js) = คิวต่อคู่ `indicator_id|year_bh` แบบ fire-and-forget
  (คู่เดียวกันไม่รันซ้อน มีการบันทึกระหว่างรัน → รันซ้ำอีกรอบ) เรียกหลัง commit ของ `/update-kpi` ทุกโหมด, approve/reject/unlock/unlock-all/
  appeal-*/reply-kpi/notifications mark-read (สถานะ Resubmit), `/dynamic-data` sync, ข้อย่อย/กิจกรรม (`refreshSummaryAfterSubSave` = ชื่อเดิมของคิวเดียวกัน),
  PUT `/indicators` ที่วิธีคำนวณเปลี่ยน (await) — **endpoint ใหม่ที่แก้ `kpi_results` ต้องเรียกด้วยเสมอ**
  - refresh รันบน connection แยกระดับ READ COMMITTED (`refreshSummaryPairIsolated` — INSERT…SELECT ไม่ถือ shared lock แถวผลงาน ไม่บล็อกการบันทึก) + ลองใหม่เมื่อ deadlock/ชนคีย์
  - `withSummaryLock()` = ล็อคระดับแอป ให้งานลบ-สร้าง summary ทำทีละงาน: คิวอัตโนมัติ, `/refresh-summary/prepare|batch|finalize`, `/kpi-results/bulk-delete`,
    `/kpi-results/manage/bulk-delete` — `/refresh-summary/batch` ลบแถวของตัวชี้วัดชุดนั้นก่อน INSERT เสมอ (เดิมพึ่ง prepare — การอัปเดตอัตโนมัติระหว่างนั้นทำให้ชน `uk_ind_year_hos`)
  - `summaryRefreshIdle()` (export) รอคิวว่าง — ใช้ในชุดทดสอบ | ไม่ครอบคลุม: `/bulk-add-kpi` (เพิ่มเฉพาะเป้าหมาย ไม่มีผลกับ summary), `/clear-kpi-data` | Test: `api/tests/summary-auto-refresh.test.js`
- เก็บเฉพาะข้อมูลที่มีผลงานจริง (HAVING actual_value ไม่ว่าง — **ค่า 0 นับเป็นผลงาน** ตั้งแต่ 24 ต.ค. 2569 เช่น ไม่มีผู้เสียชีวิต = 0 ราย; เดิมตัดคู่ที่มีแต่ 0 ออกทำให้หายจากรายงาน)
- ใช้ composite index: `(indicator_id, year_bh, hospcode)`
- มี `dept_id` + `distid` สำหรับ role-based filtering โดยไม่ต้อง JOIN ตารางอื่น
- Report endpoints ทั้ง 4 (`/report/by-indicator`, `/report/by-hospital`, `/report/by-district`, `/report/by-year`) ดึงจาก `kpi_summary` ไม่ใช่ `kpi_results`
  — by-indicator `target_value` = **SUM เป้าหมายตัวเลขของทุกหน่วยบริการ** (27 พ.ย. 2569 — เดิม MAX, ค่าเดิมอยู่ใน `target_max`)
    **ยกเว้นตัวชี้วัดร้อยละ** (9 ธ.ค. 2569 — ผู้ใช้สั่ง: ชื่อขึ้นต้น "ร้อยละ" หรือ unit % / ร้อยละ = `PCT_IND` ใน routes/reports.js) `target_mode = 'units'`: เป้าหมายรวม = หน่วยบริการที่มีเป้าหมาย, ผลงานรวม = หน่วยบริการที่ผ่านเกณฑ์, ร้อยละ = ผ่าน ÷ มีเป้าหมาย (เดิม 34 แห่ง × 100 = 3400) — หน้าจอป้าย `data-unit="units"` "แห่ง", Excel คอลัมน์ "วิธีนับเป้าหมาย/ผลงาน" | แถบรายหน่วยบริการ/อำเภอ/ปีงบยังรวมยอดแบบเดิม ลำดับคอลัมน์ เป้าหมาย → ผลงานรวม → %สำเร็จ → รพ. → เดือน (= ลำดับ Excel) | Test: `report-by-indicator-target.test.js`

### Shared State (AuthService BehaviorSubjects)
Layout + Dashboard สื่อสารผ่าน `AuthService` BehaviorSubjects:
- `unreadCount$` — นับแจ้งเตือนที่ยังไม่อ่าน
- `pendingStats$` — นับ KPI ที่รอตรวจสอบ (deptCount, hosCount, indicatorCount)
- `focusMode$` — โหมดเต็มพื้นที่ (true = ซ่อน sidebar อัตโนมัติ)
  - Setter: `authService.setFocusMode(true|false)`
  - Dashboard call ตอนเข้า `toggleEditMode()` / `toggleDeleteMode()` + reset ใน `ngOnDestroy`
  - **ออกจากโหมดลบต้องผ่าน `exitDeleteMode()` เสมอ** (ลบสำเร็จ / สลับไปโหมดตรวจสอบ) — คืน `setFocusMode(isEditing)` ด้วย
    ⚠️ เดิมตั้ง `isDeleteMode = false` ตรงๆ หลังลบสำเร็จ → focus mode ค้าง เมนูข้างเปิดไม่ได้จนกว่าจะรีเฟรช (แก้ 30 ต.ค. 2569 — มี spec)
  - Layout subscribe → ปิด **desktop** sidebar (`isSidebarOpen`/`isSidebarCollapsed`) + จำค่าเดิมใน
    `_prevSidebarOpen`/`_prevSidebarCollapsed` → คืนเมื่อออก focus mode — **ไม่แตะ `isMobileMenuOpen`
    (เมนู slide มือถือ) เด็ดขาด** ตัวแปรแยกกันโดยตั้งใจ กันเมนู slide เปิดเอง/ปิดค้างไม่ตรงกับที่ผู้ใช้กดปุ่ม
    แฮมเบอร์เกอร์จริงตอน exit focus mode บนจอมือถือ

### Dashboard Table Frozen Columns
4 คอลัมน์ซ้ายติด sticky (frozen) — ไม่มีคอลัมน์ "หน่วยงาน" และ "อำเภอ" แยก (รวมเข้า cells อื่น):
- `.col-1` — หมวดหมู่หลัก (180px, left:0)
- `.col-2` — ชื่อตัวชี้วัด (280px, left:180) content:
  - [สถานะ][ปีงบฯ][type badges R9/MOPH/SSJ/RMW][ตัวชี้วัดของ]
  - [ชื่อ KPI][🏢 หน่วยงาน badge slate][📈 ดูแนวโน้ม inline]
- `.col-3` — จัดการ (64px, left:460) — action icons แนวตั้ง (approve/reject/unlock/form/sub-indicator)
- `.col-4` — หน่วยบริการ (220px, left:524) content:
  - บรรทัด 1: [ชื่อ รพ.][ตัวย่อประเภท cyan เช่น รพช./รพ.สต./สสอ.]
  - บรรทัด 2: [📍 อำเภอ สีเทา text-[10px]]
  - มี shadow separator ขอบขวา
CSS: `dashboard.css` — ใช้ `position: sticky; z-index: 20;` สำหรับ td frozen, `z-index: 40` สำหรับ th frozen

### Evaluation Mode & Required Off Types (ขอบเขตหน่วยบริการของตัวชี้วัด)
- 2 คอลัมน์ใน `kpi_indicators`:
  - `evaluation_mode` VARCHAR(20) — `'any_one'` (เฉพาะบางประเภท) | `'all_required'` (ทุกประเภทบังคับ)
  - `required_off_types` TEXT — JSON array ของ hostypecode เช่น `["05","06","07"]`
- CRUD `/indicators` POST/PUT รับ 2 ฟิวล์ + helper `normalizeOffTypes()` / `normalizeEvalMode()` sanitize
- UI: `kpi-manage` modal section "เกณฑ์การประเมิน" — radio โหมด + multi-select hostype
- Dashboard filter `indicator_off_type`: SQL `(i.evaluation_mode='all_required' OR i.required_off_types LIKE '%"CODE"%')`
- Dashboard badge: `evaluation_mode='all_required'` → "ทุกประเภท" (purple) | `'any_one'` + codes → ชื่อประเภท (cyan)

### ตัวชี้วัดรายปีงบ (30 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตัวชี้วัดตามปีงบเหมือน KHD report_fiscal_year_config)
- ผู้ใช้เลือก: ตารางค่ารายปีคู่ตารางเดิม, แยกครบตาม KHD, มีผลทั้งระบบ, ตั้งต้นจากค่าปัจจุบัน + ปุ่มดึงจาก KHD, ไม่มีแถวของปี = ไม่อยู่ในปีงบ, upload_excel ของ KHD = เทียบ + แนะนำปิดส่งออก
- `kpi_indicators` = ข้อมูลหลัก (ชื่อ, table_process, สูตร, กลุ่มงาน, ประเภทหน่วยบริการ) + ค่าตั้งต้น + `fy_scoped` | `kpi_indicator_fiscal_year` (indicator_id, fiscal_year UNIQUE) = is_active, criterion, target_condition, target_percentage, r9, moph, ssj, rmw, other, ceo_policy, inspection_kpi, yut, main_yut, main_indicator_id, weight, khd_synced_at (NULL = ค่าหลัก)
  + `kpi_fiscal_years` (ทะเบียน 2400–3100) + **VIEW `kpi_indicators_fy`** (ALGORITHM=MERGE; คอลัมน์เดิมทุกตัว + fiscal_year, in_year, has_fy_row, ค่าเฉพาะรายปี) — สร้างใหม่เฉพาะเมื่อคอลัมน์ของ kpi_indicators เปลี่ยน (`rebuildIndicatorFyView` ท้ายบล็อก migration)
- กฎ is_active: มีแถวของปี = ค่าแถว | fy_scoped = 1 ไม่มีแถว = 0 (ไม่อยู่ในปีงบ) | fy_scoped = 0 (ยังไม่แยกปี) = ค่าหลักทุกปี
- **ทุกคิวรีที่มีปีงบต้องใช้ `JOIN kpi_indicators_fy i ON i.id = x.indicator_id AND i.fiscal_year = x.year_bh`** (หรือ `i.fiscal_year = ?`), `activeIndicatorSql(col, yearExpr)` / `targetCondOf(alias)` / `addItypeFilter(…, yearExpr)` — ห้าม JOIN kpi_indicators ตรงเมื่อมีปี (จะอ่านค่าผิดปี)
- `services/indicator-fy.js`: upsertIndicatorYear / ensureIndicatorInYear (ตัวที่ยังไม่แยกปี = ตั้งต้นปีที่มีข้อมูลก่อน) / removeIndicatorsFromYear (มีผลงาน = blocked) / copyYear / syncIndicatorYears / seedIndicatorFiscalYears (khd_fiscal_year ∪ ปีใน kpi_results/summary ไม่มี = ปีงบปัจจุบัน) ผ่าน **`seedIndicatorYearsOnce()` = เฉพาะ NODE_ENV=production** (ครั้งเดียวตอน deploy, system_settings `indicator_fy_seeded`)
  — ⚠️ dev server (nodemon :3700) ใช้ฐานจริงและรีสตาร์ตเองเมื่อแก้โค้ด: เดิมตั้งต้นทุก NODE_ENV ที่ไม่ใช่ test → ตั้งต้นบนฐานจริงก่อน deploy (30 พ.ย. 2569 — ล้างแล้วด้วยความเห็นชอบผู้ใช้ สำรองที่ backups/indicator-fy-reset-2569-11-30.json) **migration ใหม่ที่เขียนข้อมูลครั้งเดียวต้องจำกัดที่ production แบบเดียวกัน**
- เส้นทาง: GET /indicators?year_bh (+in_year, fy_years), GET /kpi-template?year_bh&include_not_in_year, GET /exportable-indicators?year_bh, PUT /indicators/:id + toggle-active รับ `fiscal_year` (ค่ารายปีลงแถวปี ตารางหลักคงเดิม), POST /indicator-years/copy, /indicator-years/:year/members, /indicators/apply-khd-year
  — setup_* ของ /update-kpi ทำให้ตัวชี้วัดเข้าปีงบ (bulk-add-kpi เฉพาะตัวในปีงบ) | ช่อง khd_fiscal_year ของตัวที่แยกปีแล้ว = เพิ่ม/เอาออกแถวรายปี
- KHD: `services/khd-year-fields.js` (compareKhdYearFields/khdYearUpdate — main_yut_id ของ KHD แปลงผ่านชื่อใน main_yut ของ KHD แล้วตัวจับคู่ yut) — GET /report-compare ใช้ค่าของปีที่เทียบ, หัวข้อ in_year/weight/extra_types/yut/upload; ตัวที่ in_year = 0 และ KHD ไม่มี = ไม่นับ (local_other_years); apply-khd-criteria/types/org เขียนแถวของปีงบ (ตัวที่แยกปีแล้ว); ส่ง KHD (`khdExportableTables(names, yearBh)`) ใช้สถานะของปีที่ส่ง
- หน้าจอ: kpi-manage เลือก `#indicator-year` (= ปีที่เทียบ KHD) ชิป `#filter-in-year` ปุ่ม `#btn-copy-indicator-year` / `#btn-apply-khd-year`; `IndicatorMetaService.setYear()`; dashboard/kpi-setup ป้าย `data-badge="not-in-year"`
- ⚠️ แก้โค้ดผ่าน shell ระวังเครื่องหมาย `\` และ backtick หาย (เคยทำ regex ปีงบเพี้ยน)
- Test: `api/tests/indicator-fiscal-year.test.js`, `khd-year-fields.test.js`, `kpi-manage.spec.ts`, `khd-diff.spec.ts`

### เป้าหมาย (target_percentage) vs เกณฑ์ (criterion) — คนละความหมาย, ห้ามสลับกันใช้
- 2 คอลัมน์ใน `kpi_indicators` ที่ดูคล้ายกันแต่ใช้งานคนละจุด:
  - `target_percentage` VARCHAR(50) — **"เป้าหมาย"** ค่าเริ่มต้นที่ copy เข้า `kpi_results.target_value`
    (per หน่วยบริการ/เดือน/ปีงบ) ตอนตั้งค่าปีงบใหม่ (kpi-setup) หรือเพิ่ม KPI ให้หน่วยบริการ (Dashboard "Add KPI") —
    copy-then-diverge ครั้งเดียว ไม่มีความเชื่อมโยงกลับมาอีก
  - `criterion` VARCHAR(50) — **"เกณฑ์"** จับคู่กับ `target_condition` (GTE/LTE/EQ) ใช้เทียบ "เกณฑ์ต่างกัน" กับ KHD
    (`GET /report-compare`) และแสดงผลผ่าน `criteriaText` pipe ทั่วทั้งระบบ (dashboard, report, form-builder,
    export-kpi, kpi-setup)
- **หน่วยนับผลงาน `unit` VARCHAR(50) (13 พ.ย. 2569 — ไม่บังคับ):** ช่อง `#indicator-unit` ในกล่องเป้าหมาย (datalist `UNIT_OPTIONS` + พิมพ์เอง) บันทึกผ่าน `saveHierarchyFields()` (`normalizeUnit()` ≤ 50, ว่าง = NULL, ไม่ส่ง = ไม่เปลี่ยน)
  — `GET /kpi-results` คืน `MIN(i.unit)`, ป้าย "หน่วย" ใน dashboard col-2 + kpi-manage (ป้ายเป้าหมายแสดงหน่วยแทน %) — **ไม่ใช้คำนวณ** | Test: `api/tests/indicator-unit.test.js`, `kpi-manage.spec.ts`
- Modal เพิ่ม/แก้ไขตัวชี้วัดมี 2 กล่องแยกกันชัดเจน: "เป้าหมาย (ค่าเริ่มต้น)" (emerald, ผูก `target_percentage`)
  กับ "เกณฑ์" (amber, ผูก `criterion` + `target_condition`)
- Migrate มาจาก conflation เดิม (ก่อนหน้านี้ทั้งสองใช้ `target_percentage` ตัวเดียวปนกัน) — มี backfill one-time
  ตอน deploy (`UPDATE kpi_indicators SET criterion = target_percentage WHERE criterion IS NULL`) กัน KHD-compare
  ของตัวชี้วัดเดิมพังตอน deploy ครั้งแรก
- CRUD `/indicators` POST/PUT/`bulk-import` รับทั้ง 2 ฟิลด์อิสระต่อกัน — audit-log diff message แยก "เป้าหมาย"
  กับ "เกณฑ์" คนละบรรทัด

### รูปแบบการกรอก เกณฑ์ / เป้าหมาย / ผลงาน (value_format — 17 ธ.ค. 2569 ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: ตั้งแยกทีละช่อง, ชนิด ตัวเลข (เดิม) / มี-ไม่มี / ผ่าน-ไม่ผ่าน / ใช่-ไม่ใช่ / ตัวเลือกกำหนดเอง, ผู้ดูแลกำหนดค่าที่นับว่าผ่าน (ไม่ขึ้นกับเป้าหมาย), ตัดสินจากเดือนล่าสุดหรือมีเดือนใดผ่าน (ต่อตัวชี้วัด),
  ร้อยละ 100/0, รายงานนับจำนวนหน่วยบริการ (ยังไม่กรอก = ไม่ผ่าน), เก็บ/ส่งออกเป็นข้อความที่เลือก, ครอบคลุมตัวชี้วัดหลัก + kpi-setup + ข้อย่อย/กิจกรรม (ข้อย่อยตัวเลือกขึ้นระดับบน = ผ่าน 100 / ไม่ผ่าน 0)
- เก็บ `value_format` TEXT JSON `{criterion?,target?,result?:{type,options,pass},decide}` ใน kpi_indicators / kpi_sub_indicators / kpi_sub_activities (NULL = ตัวเลขทุกช่อง) + `kpi_indicators.result_choice` (สร้างตอนบันทึก — ใช้ใน SQL รายงาน)
- **กฎกลาง 2 สำเนา:** `api/kpi-value-format.js` = `frontend/src/app/shared/kpi-value-format.ts` + fixture `api/tests/fixtures/value-format-cases.json` = `shared/kpi-value-format.cases.json` (jest บังคับตรงกัน) — normalizeValueFormat/evaluateChoiceResult/choiceScore
- backend `services/value-format.js`: `checkValueFormatInput()` (POST/PUT indicators, sub-indicators, sub-activities → 400 `INVALID_VALUE_FORMAT`; ไม่ส่ง = คงเดิม) ปฏิเสธผลงานตัวเลือกร่วมกับ result_formula / is_cumulative / result_manual / pct_manual / quarter month_sum|avg, เป้าหมายตัวเลือก + target_monthly cumulative, ค่าเป้าหมาย/เกณฑ์ตั้งต้นนอกตัวเลือก
  | บันทึกค่า (`/update-kpi` ทุกโหมด, `/hierarchy-results/save`, `/sub-results/upsert`) ค่าที่เปลี่ยนต้องอยู่ในตัวเลือก → 400 `VALUE_NOT_IN_OPTIONS` (ค่าเดิมส่งกลับได้) | setup_* ล้างเดือนของผลงานตัวเลือกเป็นค่าว่าง
  | `applyChoiceToSummary()` เขียน `kpi_summary.manual_pct` = '100'/'0' หลัง applyManualToSummary (refreshSummaryPairs + finalize) → targetHasSql/targetPassSql นับผ่านเองโดยไม่แก้ SQL | `reportPairsSql` คู่ที่ยังไม่บันทึก = '0' | `PCT_IND` รวม result_choice (units mode)
  | `kpi-rollup` `leafValue()` (node.passValues) | `loadSubAggregates` ถือว่าหลักที่ผลงานเป็นตัวเลือก = 'manual'
- frontend: `shared/value-format-editor.ts` (kpi-manage `#indicator-value-format` / `#sub-value-format` / `#act-value-format`), dashboard `vfOf()/choiceOpts()/choiceResultOf()` แคชที่แถว (`_vf/_vfo`, ข้อย่อย `_vfc`) select class `choice-select`,
  Excel `EditPerms.valueInvalid` (`isChoiceValueInvalid`) + `planSubImport` นับ `invalid`, kpi-setup `_targetOpts` / `isChoiceResult()`, criteria-text pipe เกณฑ์ข้อความไม่มี %
- Test: `api/tests/kpi-value-format.test.js`, `value-format.test.js`, `kpi-rollup.test.js` (tree), `shared/kpi-value-format.spec.ts`, `shared/value-format-ui.spec.ts`

### เงื่อนไขเป้าหมาย (target_condition ≥ > ≤ < =) — ร้อยละและผ่านเกณฑ์ (เพิ่ม 22 ต.ค. 2569)
- `kpi_indicators.target_condition` (GTE/GT/LTE/LT/EQ — ว่าง = GTE) ใช้เทียบ**ผลงานกับเป้าหมายของแต่ละหน่วยบริการ** (และเทียบเกณฑ์กับ KHD เหมือนเดิม)
  — ก่อนหน้านี้ไม่เคยถูกใช้คำนวณเลย (ร้อยละ = ผลงาน ÷ เป้าหมาย, ผ่าน = ผลงาน ≥ เป้าหมาย เสมอ) และ `GET /kpi-results` ไม่ได้ส่งฟิลด์นี้มา
- กฎกลาง 2 สำเนาต้องตรงกัน: `api/kpi-target.js` = `frontend/src/app/shared/kpi-target.ts` + fixture ร่วม `api/tests/fixtures/target-cases.json` = `shared/kpi-target.cases.json`
  (jest บังคับตรงกัน) — `evaluateTarget(actual, target, cond)` → `{ pct, pass }`: GTE/GT = ผลงาน ÷ เป้าหมาย × 100 | LTE/LT = **ไม่เกินเป้าหมาย (ผลงาน ≤ เป้าหมาย) = 100**, เกินเป้าหมาย = เป้าหมาย ÷ ผลงาน × 100
  (30 ต.ค. 2569 ผู้ใช้สั่ง — เดิมไม่มีเพดาน ผลงาน 4 เป้าหมาย 8 = 200%; ใช้ทั้ง ≤ และ < — < ผลงานเท่าเป้าพอดี = 100% แต่ไม่ผ่าน) | EQ = ค่าน้อย ÷ ค่ามาก × 100 — `hasTarget()`: GTE/GT ต้อง > 0 (เดิม), LTE/LT/EQ ≥ 0 — ข้อความตรงกัน = 100/ผ่าน (เดิม) — ผู้ใช้เลือกสูตรร้อยละเอง
- ฝั่ง SQL (kpi_summary): `targetHasSql(tCol, condExpr)` / `targetPassSql(aCol, tCol, condExpr)` (server.js ถัดจาก `activeIndicatorSql`) ใช้ทุกจุดที่นับผ่าน —
  `/dashboard-stats` (การ์ด + อันดับ), `/report/by-indicator|by-hospital|by-district|by-year`, `/report/chart-stats` (`CHART_METRICS_SQL`/`CHART_MONTHLY_SQL`)
  — condExpr = `i.target_condition` เมื่อ JOIN แล้ว ไม่งั้น `targetCondOf('s')` (subquery) → แก้เงื่อนไขแล้วมีผลทันทีไม่ต้อง refresh summary
  — **ห้ามเขียน `last_actual >= target_value` ใหม่อีก** และผลงานที่เป็นข้อความต้องไม่ผ่าน ≤ (CAST ข้อความ = 0 — ตรวจ REGEXP ใน helper แล้ว)
- Frontend: dashboard `calcPercent()`/`isTargetMet()`/`hierPct(row, cond)` (แถวลูกใช้เงื่อนไขของหลัก)/ค่าเฉลี่ยข้อย่อย, สัญลักษณ์หน้าเป้าหมาย `conditionSymbol()`,
  `criteriaText` pipe ใช้ `CONDITION_SYMBOL` — kpi-manage: dropdown 5 ค่า + `conditionHelp`, **"วิธีคิดผลงาน"** (`resultMethodOf()`/`applyResultMethod()` —
  ทางลัดของ `is_cumulative` + `result_formula` เดิม: ล่าสุด/สะสม/AVG(ALL)/MAX(ALL)/MIN(ALL)/สูตรเอง ไม่มีคอลัมน์ใหม่) — `/indicators` POST/PUT/bulk-import ผ่าน `normTargetCondition()`
- Test: `api/tests/kpi-target.test.js`, `api/tests/target-condition.test.js`, `shared/kpi-target.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### รหัสของตัวชี้วัดสร้างอัตโนมัติ (เพิ่ม 11 ต.ค. 2569)
- ผู้ใช้ไม่ต้องคิดรหัสเองตอนเพิ่มตัวชี้วัด — `suggestIndicatorCodes(conn, deptId)` (server.js) คืน
  `table_process = kpi_<key>_<ลำดับ 3 หลัก>` โดย `<key>` = `departments.dept_code` ตัวพิมพ์เล็กถ้าเข้า `/^[a-z][a-z0-9]{0,9}$/` (ncd, ems, dh)
  ไม่งั้น `d<id 2 หลัก>` (dept_code ส่วนใหญ่เป็นภาษาไทย), ไม่เลือกหน่วยงาน = `gen` — ลำดับ = ค่าสูงสุดของ prefix เดียวกัน + 1
  และ `kpi_indicators_code` = table_process แบบขีดกลาง (ตามรูปแบบข้อมูลเดิม)
- `GET /indicators/suggest-code?dept_id=` (requireAction kpi-manage/add) ใช้แสดงตัวอย่างใน modal เท่านั้น — **รหัสจริงสร้างที่
  `POST /indicators`** เมื่อ `table_process` ว่าง (frontend ส่งค่าว่างเมื่ออยู่โหมดอัตโนมัติ `codeAuto` กันลำดับชนกันระหว่างผู้ใช้ 2 คน)
  response คืน `table_process` + `kpi_indicators_code` ที่ใช้จริง — กรอกเองมา = ใช้ค่าที่กรอก ไม่ทับ
- `kpi_indicators_id` ("รหัสอ้างอิง") **ไม่สร้างให้** — ข้อมูลจริงคือเลขรายงานของ KHD (ตรงกับ `khd_report_id` 134/174 ตัว) ใช้เฉพาะตัวที่มาจาก KHD
- PUT `/indicators/:id` ตรวจรูปแบบ table_process **เฉพาะเมื่อเปลี่ยนค่า** (12 พ.ย. 2569 — ข้อมูลเดิมบางตัวมีขีดกลาง เช่น `kpi-main-2568-1901` เดิมแก้ไขตัวชี้วัดนั้นไม่ได้เลย = 400 บน production) — Test: `api/tests/indicator-legacy-tp.test.js`
- ชื่อตารางซ้ำ = **เตือนเฉยๆ ไม่บล็อก** (`tableProcessDuplicateName` ใน kpi-manage.ts) — มีข้อมูลเดิมที่ใช้ตารางร่วมกันโดยตั้งใจ (คัดลอกข้ามปี)
  และปุ่ม "คัดลอก" คงรหัสของตัวต้นทางไว้ (ไม่เข้าโหมดอัตโนมัติ)
- Test: `api/tests/indicator-codes-scope.test.js`, `kpi-manage.spec.ts`

### เพิ่มตัวชี้วัดให้หน่วยบริการ — ปลายทางอัตโนมัติจากประเภทหน่วยบริการที่ตั้งไว้ (11 ต.ค. 2569, ปรับ 19 ต.ค. 2569)
- กฎเดียว 2 สำเนาที่ต้องตรงกัน: `indicatorTypeSetting()` / `indicatorAllowsHostype()` ใน `api/server.js` กับ
  `frontend/src/app/shared/indicator-scope.ts` — `'types'` = any_one + มีรายการ → เฉพาะประเภทนั้น | `'all'` = all_required → ทุกประเภท |
  **`'unset'`** (evaluation_mode ว่าง / any_one ไม่มีรายการ / JSON เสีย) → **เพิ่มให้หน่วยบริการไม่ได้** (เดิม = ทุกประเภท; ผู้ใช้สั่งให้บังคับตั้งค่าก่อน)
- **ไม่มีการเลือกหน่วยบริการใน modal แล้ว** (ผู้ใช้สั่ง 19 ต.ค. 2569): `resolveAddKpiTargets(ind, hospitals, { districts, singleUnit })` หาปลายทางต่อตัวชี้วัด
  จาก `GET /hospitals` (ขอบเขตตามบทบาท) ∩ อำเภอที่เลือก (ไม่บังคับ) — หลายแห่ง: `autoTargetHostypes()` (all_required = `AUTO_ALL_HOSTYPES`
  05/06/07/18 ชุดเดียวกับ `ALL_BULK_HOSTYPES` — ผู้ใช้เลือกแบบนี้) | หน่วยเดียวของผู้ใช้เอง (ผู้ใช้ทั่วไป/admin_hos/admin_sso, `addKpiSingleUnit`):
  `indicatorAllowsHostype` (all_required ได้ทุกประเภท — สสอ./สสจ. ยังเพิ่มให้หน่วยตัวเองได้)
- **ตัวกรองของหน้าต่าง (11 พ.ย. 2569 — ผู้ใช้สั่ง):** เปิดหน้าต่างแล้ว `applyDashboardFiltersToAddKpi()` นำตัวกรองหน้าบันทึกผลงานมาใช้ (ชื่อตัวชี้วัด, หมวดหมู่, ประเภทหน่วยบริการ, ตัวชี้วัดของ, ประเภทตัวชี้วัด;
  หน่วยงานแปลงชื่อ → id ใน `syncAddKpiDeptsFromDashboard()` หลังโหลดรายการหน่วยงาน) + ตัวกรองเพิ่ม `#add-kpi-extra-filters`: สถานะ (`addKpiStatus` ค่าตั้งต้น เปิดใช้งาน),
  ประเภทหน่วยบริการ (`addKpiSelHosTypes` **จำกัดหน่วยบริการปลายทาง** — เฉพาะเพิ่มให้หลายแห่ง), ชื่อตัวชี้วัด, ตัวชี้วัดของ (`indicatorOfTypes()` ความหมายเดียวกับตัวกรองตารางหลัก: all_required = ทุกประเภท),
  ประเภทตัวชี้วัด (ITYPE_KEYS 6 ประเภท), ปุ่มล้างตัวกรอง — `GET /kpi-template` คืนธงประเภท + is_active และ `?include_inactive=1` เฉพาะ role ที่เข้าหน้า kpi-manage ได้ (kpi-setup ไม่ส่ง = เปิดใช้งานเท่านั้น)
  — Test: `api/tests/kpi-template-filters.test.js`, `dashboard.spec.ts`
- **หน่วยบริการที่เพิ่มแล้ว + ป้ายสรุปกดกรอง (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `GET /kpi-template/added?year_bh=` (routes/dashboard.js) คืน `{ [indicator_id]: hospcode[] }` = คู่ที่มีแถวใน kpi_results (ความหมายเดียวกับ "มีอยู่แล้ว" ของ setup_insert_new)
  ขอบเขตเดียวกับ GET /hospitals + ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน — `loadAddKpiList()` โหลดคู่กับแม่แบบ (โหลดใหม่เมื่อเปลี่ยนปีงบ, ล้มเหลว = ใช้ kpiData) → `buildAddKpiList()` แถวมี `_added`/`_addedTitle` (tooltip แยกประเภท)/`_state`
  ('existing' | 'new' | 'unset' | 'notarget') และ **`_targets` = ปลายทางที่ยังไม่มีเท่านั้น** (เพิ่มครบแล้ว = existing เลือกไม่ได้) — `newKpiList` รวมตัวที่มีอยู่แล้วด้วย (เดิมหน่วยเดียวซ่อนไป) กรองด้วย `addKpiListFilter` (ค่าตั้งต้น 'missing')
  ผ่านป้าย `#add-kpi-state-chips` | **กล่องไม่พบข้อมูลของการค้นหา:** `finishSearchStatusSwal()` นับถอยหลังแล้วเรียก `showNoDataAlert()` (ไม่ปิดเอง) ปุ่ม "ปิด" + "เพิ่มข้อมูลตัวชี้วัดนี้…" (`canAddFromNoData` = มีตัวกรองชื่อตัวชี้วัด/คำค้น + เปิดหน้าต่างเพิ่มได้)
  → `openAddModalFromSearch()` เลือกรายการที่แสดงให้ (`_addKpiSelectFiltered`) — ตัวนับถอยหลังตรวจ `isSearchStatusSwalOpen()` (popup มี `data-kpi-search-status`) ก่อนเขียน/ปิดทุกครั้ง
  (⚠️ เดิมกล่องไม่พบข้อมูลเปิดทับแล้วถูกตัวนับถอยหลังเขียนเนื้อหาทับ/ปิดใน 5 วินาที) — Test: `api/tests/kpi-template-added.test.js`, `dashboard.spec.ts`
- Dashboard (`dashboard.ts`): แถวมี `_setting`/`_autoTypes`/`_targets`, ติ๊กได้เมื่อ `isAddKpiSelectable()` (ตั้งค่าแล้ว + มีปลายทาง), unset มีปุ่ม
  "ไปตั้งค่า" (`canSetupIndicatorType` = page kpi-manage + action edit) → `/kpi-manage?editIndicator=<id>` → `openPendingIndicatorEdit()` เปิด modal
  แก้ไข + เลื่อนไป `#indicator-eval-mode` | บันทึก `buildAddKpiBatches()` ชุดละ ≤ 30 หน่วยบริการ (แถวระบุ `hospcode`) — โหลดตารางใหม่**หลัง**ปิดสรุปผล
  (เดิมกล่อง "ไม่พบข้อมูล" ของ `loadKpiData()` ทับสรุปผล)
- Backend เป็นด่านจริง: `/update-kpi` โหมด `setup_insert_new` เป็นสาขาแยก**ก่อน**ลูปล็อค/คงค่าเดิมรายคู่ — ตรวจขอบเขตปลายทาง (ROLE_SCOPE_HOSPCODE/
  DISTRICT → 403, เดิมไม่ตรวจ), ตรวจ "มีอยู่แล้ว" query เดียว (คู่ที่ล็อค = ข้าม ไม่ล้มทั้งคำขอ), นับ `skipped` / `skipped_type` / `skipped_unset`,
  INSERT bulk — ผู้ดูแลที่ทุกแถวมี hospcode ไม่ต้องส่ง `targetHospcode` | `GET /kpi-template` = active + หมวดหมู่หลัก/หน่วยงานไม่ถูกปิด + `hostype_setting`
  (ROLE_SCOPE_HOSPCODE ซ่อน any_one ที่ไม่ตรงประเภท แต่**คงแถว unset** ให้เห็นว่าต้องตั้งค่า) — kpi-setup ใช้โหมดเดียวกัน (ข้าม unset ด้วย)
- ⚠️ โหมดอื่นของ `/update-kpi` ไม่ได้ใช้กฎนี้ | `/bulk-add-kpi` (+ preview) **ข้ามตัวชี้วัด unset ตั้งแต่ 22 พ.ย. 2569** (`skipped_unset` — เดิม unset = 4 ประเภทหลัก) ตัวที่ตั้งแล้วใช้ `resolveIndicatorHostypes()` เดิม
- **ความพร้อมของตัวชี้วัด (22 พ.ย. 2569 — ระยะ 5 lean งานผู้ดูแล):** `services/indicator-readiness.js` `evaluateReadiness(ind, { year_bh, assigned })` ฟังก์ชันล้วน → `{ level: ok|info|warn|block, issues: [{ code, level, text, field }] }`
  (field = id ช่องในหน้าต่างแก้ไขตัวชี้วัด: indicator-name / -eval-mode / -table-process / -formula / -target / -criterion / -dept / -main / -fiscal-year) — `GET /indicators/readiness?year_bh=` (สิทธิ์หน้า kpi-manage, ROLE_SCOPE_OWN_DEPT)
  | kpi-manage `loadReadiness()` (หลังโหลดตัวชี้วัด) `readinessOf()`/`fixReadiness()`/`matchReadiness()` ตัวกรอง `#filter-readiness` | Test: `api/tests/indicator-readiness.test.js`, `kpi-manage.spec.ts`
  — **สถานะรายงานใน KHD (warn `khd_inactive` / `khd_report_missing`):** อ่านจากสำเนา `khd_reports_snapshot` (services/khd-snapshot.js — reports + report_fiscal_year_config, is_active ของปีงบมาก่อน) **ไม่อ่าน KHD ทุกคำขอ**
    `jobs/khd-snapshot.js` ทุก 1 ชม. อ่านเมื่อสำเนาเก่าเกิน 24 ชม. (`isSnapshotDue`, ล้มเหลวพัก 6 ชม.) + `POST /khd-snapshot/refresh` (requireSuperAdminStrict + khdLimiter, ปุ่ม `#btn-khd-snapshot`) — ยังไม่มีสำเนา = ไม่ตรวจข้อนี้ | readiness คืน `khd_snapshot` | Test: `lean-extras.test.js`
- Test: `api/tests/add-kpi-auto-target.test.js`, `indicator-codes-scope.test.js`, `shared/indicator-scope.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### ป้ายสูตรในทุกหน้าที่มีรายชื่อตัวชี้วัด
- `<app-formula-badge [formula]="x.result_formula">` (`frontend/src/app/shared/formula-badge.ts`) — ไอคอน `fa-calculator` + ตัวสูตร
  (fuchsia, ตัดด้วย truncate + title = สูตรเต็ม), ไม่มีสูตร = ไม่แสดง — ใช้ใน dashboard (modal เพิ่มตัวชี้วัด), kpi-manage, chart,
  report ทุกแถบ, export-kpi, form-builder, kpi-setup, kpi-results-manage | ตารางหลักของ dashboard ใช้ badge "สูตร" เดิม
  (`getCumulativeBadge()` คืน `formula` เพิ่ม → แสดง "สูตร: <ตัวสูตร>")
- **endpoint ใหม่ที่คืนรายชื่อตัวชี้วัดต้อง SELECT `result_formula` มาด้วยเสมอ** (ใน GROUP BY ใช้ `MAX(i.result_formula)`) และหน้าใหม่ที่แสดง
  ชื่อตัวชี้วัดต้องใส่ `<app-formula-badge>` ต่อท้ายชื่อ

### นำเข้า/วางผลงานจาก Excel (dashboard โหมดแก้ไข — เพิ่ม 11 ต.ค. 2569)
- ปุ่ม "แบบฟอร์ม Excel" (`downloadExcelTemplate()`) / "นำเข้า Excel" (`onExcelFileSelected()` → `importAoa()`) / วางหลายช่อง (`onCellPaste()`
  บน input เป้าหมาย + เดือนของตาราง desktop) — ตรรกะทั้งหมดเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-excel.ts`
  (`buildTemplateAoa`, `parseImportAoa`, `planImport`, `parseClipboardGrid`, `planPaste`, `applyCellChanges`)
- **หลักการ: เติมค่าลง `filteredData` เท่านั้น ไม่เรียก API บันทึกเอง** — ผู้ใช้ตรวจ (ช่องสีส้ม) แล้วกด "บันทึก" ผ่าน `saveKpiData()` เดิม
  สิทธิ์/การล็อค/หน้ายืนยัน/การตอบกลับ จึงเป็นเส้นทางเดียวกับการพิมพ์เองทุกประการ — **ห้ามเพิ่ม endpoint นำเข้าที่บันทึกตรง** (จะข้ามการตรวจของ `/update-kpi`)
- กติกา: จับคู่แถวด้วย `indicator_id | hospcode | ปีงบประมาณ` (`itemKey()`) | ช่องว่าง = ไม่เปลี่ยนค่าเดิม | ค่าเท่าเดิมไม่นับ (เช็คก่อนเหตุผลอื่น
  ไม่งั้นแถวล็อคที่ไม่ได้แก้ในไฟล์จะถูกนับว่า "ข้าม") | ข้าม: `is_locked`, ไม่มีสิทธิ์ (`canEditActual`/`canEditTarget`), ยาวเกิน 100 ตัวอักษร
  | รหัสหน่วยบริการที่ Excel ตัดเลข 0 นำหน้า → เติมกลับ 5 หลัก | คอลัมน์ที่วางได้ = เป้าหมาย → เดือนที่แสดงอยู่ (ข้ามคอลัมน์ผลงานล่าสุด/ร้อยละ)
- วางช่องเดียว หรือไม่ได้อยู่โหมดแก้ไข (`isEditing`) → ไม่ `preventDefault` ปล่อยให้เบราว์เซอร์วางตามปกติ
- ชื่อไฟล์แบบฟอร์ม = `templateFileName(items, selectedYear)` (30 ต.ค. 2569): `KPI_บันทึกผลงาน_<ชื่อตัวชี้วัด>_ปีงบ<ปีจากแถว>_<หน่วยบริการ>.xlsx`
  (หลายตัวชี้วัด = ชื่อตัวแรก + "_และอีกNตัวชี้วัด", ตัดอักขระต้องห้ามในชื่อไฟล์, ชื่อยาวย่อที่ 60 ตัวอักษร)
- Test: `shared/kpi-excel.spec.ts` (เขียน-อ่านไฟล์ .xlsx จริง), `dashboard.spec.ts` — ⚠️ spec ห้ามเรียกเส้นทางที่เปิด `Swal.fire` แบบมี icon
  (jsdom ไม่มี `window.matchMedia`) จึงแยก `buildImportPreviewHtml()`/`applyChangePlan()` ออกมาให้ทดสอบได้

### เตือนค่าที่อาจผิดปกติตอนบันทึกผลงาน (เพิ่ม 11 ต.ค. 2569)
- `frontend/src/app/shared/anomaly.ts` `detectAnomaly(value, { others, prevSame, prevAll, target })` — สถิติอย่างง่าย ไม่ใช้ AI, **เตือนเท่านั้น ไม่ห้ามบันทึก**
  - ลำดับอ้างอิง (ใช้ชุดแรกที่มี): เดือนอื่นของแถวเดียวกัน → ปีงบที่แล้ว (เดือนเดียวกัน → ค่ากลางทั้งปี) → เป้าหมาย (เกิน 10 เท่า)
  - เทียบเดือนอื่น: เตือนเมื่อค่านั้นต่างจากเดือนอื่น **เกินครึ่ง** ≥ 5 เท่า (`ANOMALY_RATIO`) — ⚠️ **ห้ามเปลี่ยนกลับไปเทียบค่ากลางของเดือนอื่นตรงๆ**:
    แถวที่มีค่าน้อย (85, 88, 850) ค่ากลางของ "เดือนอื่น" ของค่าปกติถูกค่าผิดดึงไป → 85/88 ถูกเตือนไปด้วย (พบจริงตอนทดสอบหน้าจอ)
  - ไม่เตือน: ค่าว่าง/ข้อความ ("รอดำเนินการ"), ค่า 0, ค่าเล็กทั้งคู่ (< 10) | ค่าติดลบเตือนเสมอ | เกณฑ์ตั้งสูงโดยเจตนา (เตือนบ่อย = ผู้ใช้เลิกสนใจ)
- Dashboard: `refreshAnomalies(item)` เรียกท้าย `onValueChange()` — ตรวจ**เฉพาะช่องที่ต่างจาก `_original`** (ไม่เตือนค่าเดิมย้อนหลัง) เก็บใน
  `item._anomaly[month]` (ล้างใน `toggleEditMode`/`resetData`/แก้ไขรายข้อ), `anomalyCount`/`anomalyList` ใช้กับแถบเครื่องมือและกล่องสีแดง
  ในหน้ายืนยันของ `saveKpiData()`
- ข้อมูลปีงบที่แล้ว: `GET /kpi-summary/prev-year-months?year_bh=&hospcodes=` (อ่านอย่างเดียว, ขอบเขต `chartScopeClauses()` เดียวกับรายงาน, จาก
  `kpi_summary` ปี `year_bh - 1`) โหลดใน `loadPrevYearMonths()` ตอนเข้าโหมดแก้ไข → `prevYearMonths` (Map key = `itemKey`) — ข้อมูลมาถึงทีหลัง
  จะตรวจแถวที่แก้ไปแล้วซ้ำให้เอง
- Test: `shared/anomaly.spec.ts`, `dashboard.spec.ts`, `api/tests/prev-year-months.test.js`

### ตัวชี้วัดสะสม (is_cumulative)
- `is_cumulative` TINYINT(1) DEFAULT 0 ใน `kpi_indicators` — 1 = `last_actual` คำนวณจาก **SUM ทุกเดือนที่มีค่า
  ในปีงบ** แทน "ค่าเดือนล่าสุดที่คีย์" ปกติ — ใช้กับตัวชี้วัดนับสะสม (เช่น จำนวนราย/ครั้งสะสม)
- Toggle: checkbox ในกล่อง "เกณฑ์" ของ modal kpi-manage
- คำนวณฝั่ง client: `dashboard.ts` `onValueChange()` | ฝั่ง backend: `kpi_summary` refresh
  (`GET /public/kpi-results` ที่เคยคำนวณซ้ำถูกลบแล้ว — ไม่มี endpoint ข้อมูลผลงานแบบไม่ต้อง login อีก)
- Dashboard badge "สะสม" (violet, `fa-layer-group`) ใน col-2 ชื่อตัวชี้วัด — `getCumulativeBadge()` ใน
  `dashboard.ts` — แทนที่ข้อความแจ้งเตือน static เดิมที่เหมารวมทุกแถวโดยไม่ตรงกับความจริงเสมอไป

### สูตรคำนวณผลงานเฉพาะตัวชี้วัด (result_formula)
- `kpi_indicators.result_formula` VARCHAR(500) NULL — มีค่า = "ผลงาน" (last_actual / export `result`) คำนวณตามสูตร
  **มีลำดับเหนือ `is_cumulative`** | NULL/ว่าง = วิธีเดิมทุกอย่าง (ไม่กระทบตัวชี้วัดเดิม) — ร้อยละ/ผ่านเกณฑ์ยังคิด
  `ผลงาน ÷ เป้าหมาย` เหมือนเดิม (สูตรคำนวณ "ผลงาน" เท่านั้น ไม่ใช่ร้อยละ — ผู้ใช้เลือกแบบนี้)
- **ค่าฐาน `base` (24 ต.ค. 2569):** ค่าต่อคู่ ตัวชี้วัด × หน่วยบริการ × ปีงบ ในตาราง `kpi_base_values` (UNIQUE, FK ตัวชี้วัด CASCADE) — `evaluateFormula(formula, months, target, prev, base)`
  (อาร์กิวเมนต์ที่ 5; ไม่ส่ง = ไม่มีค่า สูตรเดิมไม่กระทบ) + `usesBase()` ทั้ง 2 สำเนา — backend โหลดด้วย `loadBaseValues()`/`baseKey()` เฉพาะสูตรที่ใช้ base ทุกจุดที่คำนวณสูตร
  (`GET /kpi-results` แนบ `row.base_value`, `applyFormulaToSummary()`, `performKpiExport` + `checkKpiChanges`) — บันทึกผ่าน `/update-kpi` โหมดปกติเท่านั้น: แถวที่มีฟิลด์ `base_value`
  → UPSERT ใน transaction เดียวกัน (ล็อคตรวจแล้ว, สิทธิ์ `can_edit_target`, ว่าง = ลบ, ไม่ส่งฟิลด์ = ไม่เปลี่ยน) — dashboard: ช่อง "ฐาน" ใต้เป้าหมาย (`usesBaseItem`/`isBaseChanged`),
  Excel คอลัมน์ "ค่าฐาน" (`buildTemplateAoa(items, { withBase })`, นำเข้าเฉพาะแถวที่ backend แนบ `base_value`) — ตัวอย่างจริง: ตัวชี้วัดการจมน้ำ `(base - SUM(ALL)) / base * 100`
  เป้าหมาย 30 ≥ (ทดสอบ 33 หน่วยบริการตรงตารางผู้ใช้ทุกตัวเลข) — Test: `api/tests/base-value.test.js`, fixture สูตร (เคส base), `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **ผลงานล่าสุด / ร้อยละ แบบกรอกเอง (29 ต.ค. 2569 — ผู้ใช้เลือก: ตั้งแยก 2 ตัวเลือก, ผ่านเกณฑ์ = ร้อยละที่กรอก ≥ 100, รายเดือนยังกรอกได้แต่ไม่นำมาคำนวณ, ยังไม่กรอก = ว่าง):**
  `kpi_indicators.result_manual` / `pct_manual` TINYINT (kpi-manage: "วิธีคิดผลงาน" = `'manual'` ใน `resultMethodOf()`/`applyResultMethod()` + checkbox `#indicator-pct-manual`
  — กรอกร้อยละเองแล้วส่ง `pct_formula = null`) — ค่าที่กรอกต่อคู่เก็บ `kpi_base_values` var_key `'__result'` / `'__pct'` (ขึ้นต้น "_" ไม่ชนชื่อที่ผู้ใช้ตั้ง) — `services/manual-result.js`
  | `/update-kpi` รับ `manual_result`/`manual_pct` (เฉพาะตัวชี้วัดที่ตั้งกรอกเอง, สิทธิ์ `can_edit_actual` ไม่มี = 403, ร้อยละไม่ใช่ตัวเลข = 400, ว่าง = ลบ)
  | `GET /kpi-results` แนบ `manual_result`/`manual_pct` + `last_actual` = ผลงานที่กรอก | `kpi_summary.manual_pct` (NULL = คำนวณร้อยละเอง, '' = กรอกเองแต่ยังไม่กรอก) เขียนโดย
  `applyManualToSummary()` **หลัง** `applyFormulaToSummary()` ทุกจุด (refreshSummaryPairs + finalize) และสร้างแถวให้คู่ที่มีแต่ค่าที่กรอกเอง
  | **SQL นับผ่าน: `targetHasSql(t, cond, 's.manual_pct')` / `targetPassSql(a, t, cond, 's.manual_pct')` ทุกจุดที่อ่าน kpi_summary** (endpoint ใหม่ต้องส่งคอลัมน์นี้ด้วย),
  กราฟรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดกรอกเอง | Export (`performKpiExport`/`checkKpiChanges` ตรงกัน) result = ผลงานที่กรอก | dashboard: ช่องกรอกในคอลัมน์ col-7/col-8
  (`canEditManual()`, มือถือด้วย), `calcPercent`/`isTargetMet`/`pctText`, หน้ายืนยัน + `manualPayload()`, ป้าย "กรอกเอง", Excel คอลัมน์ "ผลงานล่าสุด/ร้อยละ (กรอกเอง)"
  — Test: `api/tests/manual-result.test.js`, `shared/manual-result.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- **เป้าหมายรายเดือน (29 ต.ค. 2569 — ผู้ใช้เลือก: "ล่าสุด" = เป้าเดือนเดียวกับผลงานล่าสุด, "สะสม" = รวมเป้าถึงเดือนของผลงานล่าสุด, 2 ช่องในแต่ละเดือน):**
  `kpi_indicators.target_monthly` VARCHAR(20) = `'latest'` | `'cumulative'` | NULL (เป้าหมายเดียวทั้งปี — วิธีเดิม) — เป้าแต่ละเดือน = `kpi_results.target_value` ของเดือนนั้น (โครงสร้างเดิมเก็บรายเดือนอยู่แล้ว
  แต่ทุกจุดเขียนค่าเดียวกันทุกเดือนและอ่านด้วย MAX) | **กฎกลาง `aggregateMonthlyTarget(mode, actuals, targets)` ใน `api/kpi-target.js` = `shared/kpi-target.ts`** (+ fixture `monthly` ใน target-cases ทั้ง 2 ไฟล์)
  — "เดือนของผลงานล่าสุด" = เดือนสุดท้ายที่ผลงานไม่ว่าง (0 นับ) ยังไม่มีผลงาน = เดือนสุดท้ายที่มีเป้า | latest: เดือนนั้นว่าง = เดือนก่อนหน้าที่มีเป้า | cumulative: ข้ามค่าที่ไม่ใช่ตัวเลข ปัด 2 ตำแหน่ง
  | `GET /kpi-results` แนบ `t_<เดือน>` (เฉพาะตัวชี้วัดที่ตั้ง) + `target_value` = เป้าหมายรวม (ก่อนคำนวณสูตร) | `/update-kpi` โหมดปกติรับ `t_<เดือน>` เฉพาะตัวชี้วัดที่ตั้ง —
  **แถวที่ไม่ส่ง t_* = คงเป้ารายเดือนเดิมจากฐานข้อมูล** (กันแก้เป้าหมายรายข้อ/หน้าจออื่นเขียนเป้าหมายรวมทับทุกเดือน — มี test), ไม่มีสิทธิ์เป้าหมาย = คงค่าเดิม, มีเป้า (≠ 0) เดือนใดก็ได้ = บันทึกครบ 12 เดือน
  | `services/monthly-target.js` `applyMonthlyTargetToSummary()` เขียน `kpi_summary.target_value` = เป้าหมายรวม **ก่อน** applyFormulaToSummary และอีกครั้งหลัง applyManualToSummary (refreshSummaryPairs + finalize)
  | Export (`exportTargetOf()` ใน performKpiExport/checkKpiChanges) target = เป้าหมายรวม | กราฟร้อยละรายเดือน (`_cNormal`) ไม่รวมตัวชี้วัดนี้ | PUT ที่เปลี่ยนโหมด → คำนวณตารางสรุปใหม่
  | dashboard: `isMonthlyTarget()`, ช่อง "เป้า" ในช่องเดือน (`canShowMonthTargetInput()` = เงื่อนไขเดียวกับช่องเป้าหมาย), คอลัมน์เป้าหมายแก้ตรงไม่ได้, `onValueChange()` คำนวณเป้าหมายรวมใหม่,
  `monthTargetPayload()` ส่งครบ 12 เดือน (บันทึกรวม/รายข้อ/แก้เป้าหมาย) | kpi-manage: `#indicator-target-monthly` | Excel: คอลัมน์ `monthTargetHeader()` "เป้าหมาย ต.ค." … (แถวรายเดือนไม่นำเข้า "เป้าหมาย")
  — ไม่ครอบคลุม: โหมด `use_sub_indicator_export`, `prev_target` ในสูตร (ยังเป็น MAX ของปีที่แล้ว) — Test: `api/tests/monthly-target.test.js`, `kpi-target.test.js`, `shared/kpi-target.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`
- **วัดผลรายไตรมาส (10 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลตั้งต่อตัวชี้วัด, บันทึกรายไตรมาสเก็บที่เดือนสุดท้ายของไตรมาส, บันทึกรายเดือนให้เลือกค่าไตรมาส รวม/เดือนสุดท้าย/เฉลี่ย, ส่งออกคง m10–m09):**
  `kpi_indicators.quarter_mode` VARCHAR(20) = `'quarter'` (บันทึกรายไตรมาส ธ.ค./มี.ค./มิ.ย./ก.ย.) | `'month_sum'`/`'month_last'`/`'month_avg'` (บันทึกรายเดือน) | NULL = รายเดือน (เดิม) — ไม่มีตารางใหม่ ข้อมูลยังเป็น kpi_results รายเดือน
  | กฎกลางใน `kpi-formula` 2 สำเนา: `normalizeQuarterMode`, `quarterValues(mode, months)` (ค่า 4 ไตรมาส), `isQuarterEntryMonth(mode, month)`, `quarterResultFormula(mode)` + **ฟังก์ชันสูตร `LASTQ(SUM|AVG|LAST)`** = ค่าไตรมาสล่าสุดที่มีข้อมูล (fixture formula-cases ทั้ง 2 ไฟล์)
  — **ผลงานของตัวชี้วัดรายไตรมาสที่บันทึกรายเดือน = result_formula `LASTQ(SUM|AVG)`** (kpi-manage `setQuarterMode()` ตั้งให้เมื่อวิธีคิดผลงานเป็น "ค่าเดือนล่าสุด"/"ค่าไตรมาสล่าสุด" — วิธีอื่นคงไว้) จึงใช้เส้นทางสูตรเดิมทุกจุด (kpi-results, summary, export, forecast) ไม่ต้องแก้แยก;
  'quarter'/'month_last' ใช้ผลงานล่าสุดแบบเดิม | `/update-kpi` โหมดปกติ: 'quarter' + ค่าใหม่ (ไม่ว่าง ≠ ค่าเดิม) ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY` ทั้งคำขอ (ค่าเดิมก่อนเปลี่ยนโหมด ส่งกลับ/ล้างได้)
  | POST/PUT `/indicators` ผ่าน `saveHierarchyFields()` (ไม่ส่ง = ไม่เปลี่ยน) | forecast: 'quarter' = ไม่ตรวจขาดการรายงาน | dashboard: `isQuarterOffMonth()` ปิดช่องเดือนกลางไตรมาส (ตาราง + มือถือ + Excel ผ่าน `EditPerms.cellLocked` นับ noPerm),
  `quarterCellText()` "ไตรมาส N[: ค่า]" ใต้เดือนสุดท้ายของไตรมาส, ป้าย `quarterBadgeText()` | kpi-manage: กล่อง `#indicator-quarter-mode` (period/entry/agg ↔ `quarterModeParts()`/`quarterModeFrom()`), วิธีคิดผลงาน 'quarter' (`RESULT_METHODS_QUARTER`)
  | **ข้อย่อย/กิจกรรม (11 พ.ย. 2569 — ใช้รอบการวัดผลของตัวชี้วัดหลัก ไม่มีคอลัมน์แยก):** 'quarter' → `/hierarchy-results/save` และ `/sub-results/upsert` ค่าใหม่ในเดือนกลางไตรมาส = 400 `QUARTER_ENTRY_ONLY`
  (save = ทั้งคำขอ), `GET /hierarchy-results` แนบ `quarter_mode` | dashboard: แถวลูก `canEditHierCell()` / `hierQuarterText()` / `hierLastValue(row, item)` (month_sum/avg = ค่าไตรมาสล่าสุด), หน้าต่างบันทึกผลงานย่อย `isSubQuarterOff()` / `subQuarterText()` /
  `subLastRaw()` (`subResultContext.quarter_mode`), Excel ข้อย่อย `planSubImport` นับ `offQuarter` | **kpi-setup:** `GET /kpi-template` คืน `quarter_mode`, `isQuarterOff()` ช่องเดือนกลางไตรมาส = ค่าว่าง (ไม่ใช่ 0) + `quarterText()`
  — **`/update-kpi` โหมด setup_* ล้างเดือนกลางไตรมาสของตัวชี้วัด 'quarter' เป็นค่าว่างเสมอ** (kpi-setup เดิมส่ง 0 ทุกเดือน → ผลงานล่าสุด = 0 ของ ก.ย.)
  | **kpi-setup เลือกหลายหน่วยบริการ (22 พ.ย. 2569):** `selectedHospitals` (Set, คงไว้เมื่อเปลี่ยนโซน/อำเภอ) + หน้าต่างเลือก `#setup-hos-panel` (`refreshPicker()` คำนวณ `pickerList` ไม่ใช่ getter) — 1 แห่ง = เดิม (เขียนทับ/เพิ่มเฉพาะที่ยังไม่มี),
    หลายแห่ง = setup_insert_new เท่านั้น `buildSetupBatches()` ชุดละ `SETUP_UNITS_PER_REQUEST` 30 แห่ง แถวระบุ hospcode | Test: `kpi-setup.spec.ts`
  | **กราฟร้อยละรายเดือน (11 พ.ย. 2569):** `routes/reports.js` `_cNormal` ไม่รวมตัวชี้วัดที่ตั้ง quarter_mode, `_cQuarter` (ไม่มีสูตร หรือสูตร LASTQ(SUM|AVG|LAST) เท่านั้น — สูตรอื่นยังไม่นับ)
  นับเฉพาะเดือนสุดท้ายของไตรมาส ด้วย `chartQuarterValueSql()` (กติกาเดียวกับ `quarterValues()`: quarter = ค่าเดือนสุดท้าย, sum, avg ของเดือนที่มีค่า, last = ค่าล่าสุดในไตรมาส) — อ่าน i.quarter_mode ตอนคิวรี ไม่ต้อง refresh summary
  | **ตาราง `_items`:** `itemResult(vals, isCum, quarterMode)` month_sum/month_avg = ค่าไตรมาสล่าสุด (กิจกรรมแบบ check ไม่ใช้, สะสมมาก่อน) — performKpiExport/checkKpiChanges SELECT quarter_mode
  — Test: `api/tests/quarter-mode.test.js`, `kpi-formula.test.js`, `shared/kpi-formula.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`, `kpi-sub-excel.spec.ts`, `kpi-setup.spec.ts`
- **ค่าเพิ่มเติมที่ตั้งชื่อเอง + สูตรร้อยละ (25 ต.ค. 2569):** `kpi_indicators.custom_vars` TEXT = JSON `[{key,label}]` (≤ 10, `isValidVarKey()`: a-z ตามด้วย a-z0-9_ ≤ 20 ตัว ห้ามชนชื่อในตัว/`result`/`prev_*`/`m\d+`/ชื่อของ Object.prototype)
  ค่าต่อคู่เก็บ `kpi_base_values` คอลัมน์ `var_key` (UNIQUE indicator+year+hospcode+var_key; base = var_key 'base') — `evaluateFormula(…, prev, vars)` อาร์กิวเมนต์ที่ 5 เป็น object `{base, pop, …}` (ค่าเดี่ยว = base แบบเดิม)
  ตัวแปรอ่านแบบ own-property เท่านั้น — **`validateFormula(f, customKeys, extra)` ต้องส่งชื่อที่ประกาศเสมอ** (ไม่ส่ง = ใช้ได้แค่ base) ทั้ง backend (`formulaOk(ind, f)`, `varKeysOf()`) และ dashboard
  (เคยพลาด: dashboard ไม่ส่งชื่อ → สูตรที่ใช้ pop ถูกมองว่าผิดแล้วไม่คำนวณ — จับได้ใน spec) | แถว `GET /kpi-results` มี `cv_<key>` (+ `base_value`), `custom_vars`, `pct_formula` — `/update-kpi` รับ `cv_<key>`/`base_value`
  เฉพาะชื่อที่ประกาศ + base | `pct_formula` VARCHAR(500) = สูตรร้อยละ (ตัวแปรเพิ่ม `result`) — **ใช้เฉพาะตัวเลขคอลัมน์ร้อยละฝั่ง frontend** (`shared/custom-vars.ts` `evaluatePct()`),
  ผ่าน/ไม่ผ่านไม่เปลี่ยน (ผู้ใช้เลือก) — ทดลองสูตรร้อยละใน kpi-manage: สูตรอ้างค่ารายเดือน/ปีงบที่แล้ว (`pctUsesMonths`/`pctUsesPrev`) และไม่มีสูตรผลงาน = แสดงช่องรายเดือน `#pct-test-months` (13 พ.ย. 2569 — เดิมได้ "ว่าง" เสมอ) — POST/PUT `/indicators` ตรวจ custom_vars/สูตร/สูตรร้อยละ → 400 (PUT ไม่ส่ง = ใช้ค่าเดิม) — Excel คอลัมน์ `"label [key]"` (`customVarHeader()`)
  — Test: `api/tests/custom-vars.test.js`, fixture สูตร (vars/allowed/allowExtra), `shared/custom-vars.spec.ts`, `kpi-excel.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- ภาษาสูตร: ตัวแปร `m10…m09` (`m1`–`m9` ย่อได้) + `target` + `base` + ค่าเพิ่มเติม (+ `result` เฉพาะสูตรร้อยละ), ฟังก์ชัน `SUM AVG MAX MIN COUNT LAST` (อาร์กิวเมนต์ = รายการเดือน
  หรือ `ALL`) + `LASTQ(SUM|AVG|LAST)` (ค่าไตรมาสล่าสุด), `+ - * /` วงเล็บ ตัวเลข — ค่าว่าง/ข้อความ = ไม่มีค่า (ฟังก์ชันข้าม, อ้างตรงในนิพจน์ → null), หารศูนย์ → null,
  ผลปัด 2 ตำแหน่งเป็น string
- **ข้อมูลปีงบที่แล้ว (เพิ่ม 8 ต.ค. 2569):** `prev_m10…prev_m09`, `prev_target`, `prev_result`, `PREV_ALL` (ในฟังก์ชัน, ผสมเดือนปีนี้ได้
  เช่น `SUM(m10, prev_m10)`) — `evaluateFormula(formula, months, target, prev)` โดย prev = `{ months, target, result }` ของคู่
  ตัวชี้วัด×หน่วยบริการเดียวกันปี `year_bh - 1` โหลดด้วย `loadPrevYearData()` (server.js) **เฉพาะสูตรที่ `usesPrevYear()` เป็นจริง**
  - `prev_result` = ผลงานปีที่แล้ว **แบบพื้นฐาน** (ค่าเดือนล่าสุดที่บันทึก หรือผลรวมถ้า is_cumulative) คำนวณจาก `kpi_results` ตรงๆ
    — ⚠️ **ห้ามเปลี่ยนไปใช้ `kpi_summary.last_actual` ของปีที่แล้ว**: สูตรที่อ้างปีที่แล้วเอง (เช่น อัตราเพิ่มขึ้น) จะต้องย้อนปีก่อนหน้า
    เป็นทอดๆ → ปีแรกว่างแล้วลามว่างทุกปี + หน้าบันทึกผลงานกับ summary ไม่ตรงกัน (ลองแล้วพังจริงตอนพัฒนา)
  - `GET /kpi-results` แนบ `row.prev_year` ให้ frontend (dashboard ส่งต่อเข้า `evaluateFormula` ตอนแก้ไขค่า + แสดงใน tooltip badge "สูตร")
  - `refreshKpiSummaryForIndicatorYears()` คำนวณสูตรของปี Y+1 ใหม่ด้วยเสมอเมื่อปี Y ถูก refresh (ตัวชี้วัดที่สูตรอ้างปีที่แล้ว)
  - Test: `api/tests/prev-year-formula.test.js` + fixture ร่วม (เคส `prev`)
- **Evaluator 2 สำเนาที่ต้องตรงกันทุกบรรทัด:** `api/kpi-formula.js` (CommonJS) + `frontend/src/app/shared/kpi-formula.ts` —
  parser เขียนเอง **ห้ามใช้ `eval`/`new Function` เด็ดขาด** (สูตรมาจากผู้ใช้) — fixture ร่วม
  `api/tests/fixtures/formula-cases.json` = `frontend/src/app/shared/kpi-formula.cases.json` (jest บังคับให้ไฟล์ตรงกันทุกตัวอักษร)
  แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสใน fixture ทั้ง 2 ไฟล์
- จุดที่ใช้สูตร (ทุกจุดที่เคยมี branch `is_cumulative`): `GET /kpi-results`, `performKpiExport` + `checkKpiChanges` (ต้องตรงกัน),
  kpi_summary ผ่าน `applyFormulaToSummary()` (เรียกท้าย `/refresh-summary/finalize` และ `refreshKpiSummaryForIndicatorYears()`
  หลัง UPDATE SQL เดิม — สูตรคำนวณใน SQL ไม่ได้), dashboard `onValueChange()` + `applySubSummaryToKpiData()`
- POST/PUT `/indicators` ชื่อตัวชี้วัดว่าง = 400 `NAME_REQUIRED` (22 พ.ย. 2569 — PUT เขียนชื่อทุกครั้ง: ไม่ส่งชื่อ = ชื่อหาย)
- `/indicators` POST/PUT/bulk-import ตรวจสูตรด้วย `parseFormulaInput()` → **400 ถ้าผิด** (ห้ามบันทึกสูตรที่คำนวณไม่ได้) —
  PUT ที่สูตร/สะสมเปลี่ยน → `refreshKpiSummaryForIndicatorYears()` ของตัวชี้วัดนั้นทุกปีที่มีใน kpi_summary ทันที
- ไม่ใช้กับ: คอลัมน์ข้อย่อยในโหมด `use_sub_indicator_export`, kpi-setup (แสดงผลรวม 12 เดือนตามออกแบบเดิม)
- UI: กล่องสีม่วงในกล่อง "เกณฑ์" ของ modal kpi-manage (ปุ่มแทรก, ตรวจสูตรทันที, ทดลองคำนวณ, มีสูตร → checkbox สะสม disabled)
  — dashboard badge "สูตร" (fuchsia, `fa-calculator`, tooltip = สูตร) ผ่าน `getCumulativeBadge()` (คืน `icon` แล้ว)
- Tests: `api/tests/kpi-formula.test.js` (unit), `api/tests/result-formula.test.js` (integration — รอ migration ด้วย
  `waitForColumn` เพราะ ALTER อยู่ท้าย chain startup), `frontend/src/app/shared/kpi-formula.spec.ts`, `dashboard.spec.ts`

### โซนของหน่วยบริการ (chospital.zone — เพิ่ม 30 ต.ค. 2569)
- `chospital.zone` VARCHAR(10) รหัส 1–99 (`isZoneCode()` ใน core/zones.js — เดิม VARCHAR(1) '1'–'6') กำหนดตามอำเภอ (ทุกหน่วยบริการในอำเภอเดียวกันอยู่โซนเดียวกัน)
  — `DISTRICT_ZONES` ใน `api/core/zones.js` = **ค่า seed ครั้งแรกเท่านั้น** (backfill chospital.zone ที่ว่าง + seed ตาราง zones/district_zones) ห้ามแก้เพื่อย้ายโซน
- **หน้าจัดการโซน (9 พ.ย. 2569 — ผู้ใช้สั่ง: ตั้งชื่อโซน + เพิ่มโซนเกิน 6):** ตาราง `zones` (code, name, sort_order) + `district_zones` (distid → zone_code) — `services/zones.js`
  `loadZoneData()` (แคช 1 นาที, `invalidateZoneCache()`), `zoneOfDistrictDb()` = ค่าตั้งต้นโซนของ POST/PUT `/hospitals` (ส่งโซนที่ไม่มีในตาราง zones = 400), `districtZoneMap()` ใช้ใน services/forecast.js + chart-stats
  | `GET /zones` (ทุก role — ชื่อ/จำนวน), `GET|PUT /zones/districts` + `POST /zones` + `PUT /zones/:code` (requireAction kpi-manage add/edit), `DELETE /zones/:code` (isSuperAdmin เฉพาะโซนว่าง)
  — **ย้ายอำเภอ = UPSERT district_zones + UPDATE chospital.zone ทุกแห่งในอำเภอใน transaction** (log ZONE_DISTRICT_UPDATE) | `GET /districts` zone = district_zones ก่อน MAX(chospital.zone)
  | Frontend: แท็บที่ 6 "โซน" ในหน้าจัดการตัวชี้วัด (`shared/zone-manager.ts`), `zoneLabel()` = "โซน N · ชื่อ" จาก `setZoneNames()` ที่ `HospitalZoneService` โหลดตอนเข้าระบบ (layout) — **ตัวเลือก/ป้ายโซนเดี่ยวใช้ `zoneLabel()` เสมอ** (สรุปหลายโซนแบบย่อ "โซน 1, 3" ใน dashboard เรียงแบบตัวเลข)
  — Test: `api/tests/zone-manage.test.js`, `shared/zone-manager.spec.ts`, `shared/zone.spec.ts`
- `GET /hospitals` คืน `zone`, `GET /districts` คืน `zone` ของอำเภอ, `/report/chart-stats` คืน `options.zones` + `zone` ในแต่ละอำเภอ
- พารามิเตอร์ `zone` (คั่นด้วยจุลภาคได้) ผ่าน `addZoneFilter(clauses, params, col, req.query.zone, kind)` — subquery กับ chospital (ไม่ JOIN ตรง: คนละ collation)
  ค่าผิดทั้งหมด = ไม่มีข้อมูล (`1 = 0`) — ใช้ใน `/kpi-results` (`h.zone`), `/report/by-indicator|by-hospital|by-district|by-year|chart-stats` (s.distid),
  `/report/recording-status*` + `/report/by-dept-summary*` (r.hospcode) — **endpoint ใหม่ที่รับ hostype/distid ต้องรับ zone ด้วย**
- Frontend: `shared/zone.ts` (`zoneOptions`/`zoneLabel`/`inZone`) — ตัวกรองโซนอยู่ก่อนอำเภอและกรองรายการอำเภอ/หน่วยบริการ (cascade) ใน dashboard (+ หน้าต่างเพิ่มตัวชี้วัด:
  เลือกแค่โซน = ปลายทางทุกอำเภอในโซน `addKpiTargetDistricts()`), chart, report, kpi-setup, kpi-manage แท็บหน่วยบริการ (คอลัมน์ + ช่องแก้ไขโซนใน modal), user-management
- **ป้ายโซนต่อท้ายชื่อหน่วยบริการ:** `<app-zone-badge [hospcode]="x.hospcode">` (`shared/zone-badge.ts`) — `HospitalZoneService` โหลด `GET /hospital-zones` (รหัส → โซน ทุกแห่ง)
  ครั้งเดียวต่อการเข้าใช้แล้วแชร์ทุกป้าย (ระบุ `[zone]` ตรงได้) — ใช้แล้วใน dashboard, report, user-management, online-users, notifications, kpi-results-manage,
  kpi-manage (ตารางเทียบ KHD), layout (โปรไฟล์) — `<option>` ใส่ข้อความ `· โซน N` จาก `h.zone` ของ /hospitals (และ /public/hospitals ในหน้าลงทะเบียน)
  — **หน้าใหม่ที่แสดงชื่อหน่วยบริการต้องใส่ป้ายนี้ต่อท้ายเสมอ**
- Test: `api/tests/zone-filter.test.js`, `shared/zone.spec.ts`, `shared/zone-badge.spec.ts`, `dashboard.spec.ts`

### วิดีโอคู่มือแยกตามสิทธิ์ (18 พ.ย. 2569 — ผู้ใช้สั่ง: ทุกหน้า ภาษาไทย เก็บแยกโฟลเดอร์ ลิงก์ในคู่มือแต่ละหัวข้อ)
- เครื่องมือ `tools/video-guide/` (README.md): Playwright ถ่ายหน้าจอจริงบน**ฐานทดสอบ** (backend :3710 `start-backend.js` + ng serve :4520, บัญชี `test_vg_<สิทธิ์>` + ผลงานสังเคราะห์จาก `setup-data.js up`) + เสียงบรรยาย Edge Neural (`msedge-tts`) + คำบรรยาย/เคอร์เซอร์/กรอบเน้นที่ฉีดเข้าหน้า (`lib/overlay.js` — เบลอช่องกรอกที่ดูเหมือนรหัสลับ/อีเมล) → ffmpeg-static รวมเป็น MP4
  — ผลลัพธ์ `videos/<สิทธิ์>/<id หัวข้อ>.mp4` (+ `public/` = overview/register/login ใช้ร่วม) + `videos/manifest.json` — **โฟลเดอร์ videos/ ไม่อยู่ใน git** (gitignore) nginx เสิร์ฟ `/khupskpi/videos/` จาก volume `./videos:/usr/share/nginx/videos:ro` (docker-compose frontend)
  — **ตอนพัฒนา:** `ng serve` (:4500) เสิร์ฟ `../videos` ผ่าน build configuration `devVideos` ใน angular.json (`kpi-web:build:development,devVideos` — แก้แล้วต้องเริ่ม ng serve ใหม่; ไม่มีโฟลเดอร์ = ไม่แสดงปุ่ม ไม่ error; production build/`ng test` ไม่รวมวิดีโอ)
  — สคริปต์รายหัวข้อ `scripts/*.js` (id = id ใน help.ts sections) | ผู้นำเสนอ "น้องคิดดี" ภาพเคลื่อนไหว (19 พ.ย. 2569 — `build-mascot.js` ตัดจาก korat-d.png + `lib/overlay.js` ปากขยับตามเสียง) | เสียง: `th-TH-NiwatNeural` ไม่แปลง (ผู้ใช้ฟังเสียงเด็กที่แปลงแล้วไม่ใช้; เสียงหญิงไทยของบริการใช้ไม่ได้)
  — **ซ่อนผู้ช่วยน้องคิดดีของระบบระหว่างถ่าย** (lib/engine.js init script ตั้ง localStorage `kpi_mascot_assistant_off[_<id>]` — เดิมผู้ช่วยทักทายเมื่อเข้าหน้า กล่องคำพูดบังตาราง มีตัวละคร 2 ตัว) | `setup-data.js` มีคู่ที่อนุมัติทั้งปีแบบเดิม 1 คู่ (ตัวชี้วัดแรก × 23839) ใช้แสดงปลดล็อคเดือน
  — **เสียงตรงภาพ (27 พ.ย. 2569):** engine สลับสีจุดสัญญาณ 4×4 px มุมซ้ายบนก่อนทุกคำบรรยาย แล้ววางเสียงตามเฟรมที่ตรวจพบในวิดีโอดิบ (`detectMarkFlips()`) — **ห้ามกลับไปวางเสียงตามเวลานาฬิกา** (ภาพ Playwright ยืดเมื่อหน้าหนัก — charts เลื่อน ~6 วินาที) | ความคืบหน้า `node progress.js <log> --watch`
  — **กรอบเน้นต้องไม่อยู่หลังภาพที่ค้าง:** `reveal()` ใน lib/engine.js ตรวจ elementFromPoint ก่อนวาดทุกครั้ง (ปิดกล่องข้อความ/หน้าต่างที่บัง, เลื่อนพ้นคอลัมน์/แถบที่ตรึง) ไม่สำเร็จ = `⚠ ถูกบัง` ต้องถ่ายใหม่
  — ⚠️ **block-net.js เดิมรั่ว** (`net.connect()` ส่ง array) — SMTP ของ .env.test ส่งอีเมลแจ้งเข้าสู่ระบบของ test_vg_* ถึง @example.test ได้ (19 พ.ย. 2569) แก้แล้ว + start-backend ตั้ง SMTP/KHD เป็นค่าปลอม
  — ⚠️ **ห้ามแก้ไฟล์ใน frontend/src ระหว่างถ่าย** (ng serve คอมไพล์ใหม่ — คอมไพล์ไม่ผ่าน = error overlay ทับวิดีโอ; engine ตรวจ overlay แล้วโยน error) | อย่ารัน `npm test` ของ api ระหว่างถ่าย (ลบผู้ใช้ test_*)
- หน้าคู่มือ: `shared/help-video.ts` (`HelpVideoService` อ่าน manifest อิง base href — ไม่มีไฟล์/404 = ไม่แสดงปุ่ม, `findHelpVideo()` ของสิทธิ์ก่อนแล้ว public, `safeVideoFile()` รับเฉพาะ `<สิทธิ์>/<หัวข้อ>.mp4`)
  — `<app-help-video section="<id>" [role]="videoRole">` ใต้ `<section id="section-<id>">` 24 หัวข้อ (24. ศูนย์งานผู้ดูแล = `scripts/work-center.js` ผู้ดูแล 5 สิทธิ์ — 22 พ.ย. 2569) + `<app-help-video-list>` ด้านบน (super_admin เลือกดูของสิทธิ์อื่น) — **หัวข้อคู่มือใหม่ที่มีวิดีโอต้องใส่ app-help-video** | Test: `shared/help-video.spec.ts`

### ผู้ช่วย AI (เริ่ม 7 พ.ย. 2569 — ผู้ใช้สั่ง: ทำตามลำดับ สรุปรายงาน → ช่วยเขียนสูตร → เสนอจับคู่ KHD → ผู้ช่วยคู่มือ → คุณภาพข้อมูล ทีละฟีเจอร์)
- **หลักการ (ห้ามเปลี่ยน):** AI สรุป/เสนอแนะเท่านั้น — ห้ามให้ AI บันทึก `kpi_results`, อนุมัติ, ส่ง KHD หรือปรับเกณฑ์เอง ผลลัพธ์ต้องผ่านด่านเดิม (validateFormula/saveKhdMap/saveKpiData)
  | ส่งเฉพาะตัวเลขรวม/ชื่อตัวชี้วัด/ข้อความคู่มือตามขอบเขต role ของผู้เรียก — **ห้ามส่ง users/cid/login/รหัสหน่วยบริการรายแถวเข้า prompt** | แสดงผลเป็นข้อความล้วน (ห้าม innerHTML) + ป้าย "ข้อความจาก AI — โปรดตรวจสอบ"
- `services/ai.js` `callLlm({ feature, userId, system, prompt, maxTokens, test })` — ผู้ให้บริการ (ผู้ใช้เลือกให้รองรับทั้งหมด): `anthropic` = **`@anthropic-ai/sdk`** (`client.beta.messages.create`,
  ค่าตั้งต้น `claude-opus-5-5`, effort low, `fallbacks: 'default'` เฉพาะรุ่นที่รองรับ, ไม่ส่ง temperature, `stop_reason: refusal` = 422) | `openai` = OpenAI-compatible `/chat/completions` ด้วย fetch
  (preset 10 ราย + Ollama + กำหนดเอง ใน `shared/ai-settings-card.ts` `AI_PRESETS` — 13 พ.ย. 2569: Claude, OpenAI, Gemini, xAI, DeepSeek, Mistral, Groq, OpenRouter, Together, Cerebras;
  `free` 'all' = โควตาฟรีทุกรุ่น | 'some' = บางรุ่นฟรี (ราคา 0 จาก /models) | 'none' — ตัวกรอง "เฉพาะที่ใช้ฟรีได้" `setFreeOnly()` กรองทั้งผู้ให้บริการ (`visiblePresets`) และรุ่น (`filteredModels` คำนวณใน `refreshModelView()` ไม่ใช่ getter);
  backend `fetchOpenAiModels()` รุ่นฟรี = `:free`/`-Free`/pricing.prompt+completion หรือ input+output = 0, รองรับ /models ที่คืน array ตรง (Together)) — SDK ต้องใช้ **Node 20+** (`api/Dockerfile` = node:22-alpine ตั้งแต่ 7 พ.ย. 2569)
- ตั้งค่าใน `system_settings` (`ai_enabled/ai_provider/ai_base_url/ai_model/ai_daily_limit/ai_api_key_enc`) ผ่าน `GET|PUT /ai/settings` + `POST /ai/test` (isSuperAdmin, pageKey settings) เท่านั้น —
  key เข้ารหัส `bkEncrypt`, GET คืนแค่ `has_api_key`, **`GET /settings` ตัด `ai_api_key_enc` ออก** (endpoint นั้นคืนทุกแถวให้ทุก role) | `GET /ai/status` ทุก role (frontend `authService.getAiStatus()` แคช — ซ่อนปุ่ม AI เมื่อปิด)
- **ลองใหม่เมื่อผู้ให้บริการขัดข้องชั่วคราว (17 พ.ย. 2569 — production ได้ 502 / HTTP 0 ที่ /report/ai-tab-summary):** `callLlm` ลองใหม่เมื่อ `isTransientAiError()` (5xx จากผู้ให้บริการ = `upstreamError()` เก็บ `upstreamStatus`/`detail`, AI_CONNECT, AI_EMPTY)
  สูงสุด `AI_MAX_ATTEMPTS` 3 ครั้ง ภายใน `AI_TOTAL_BUDGET_MS` 50 วินาที (timeout แต่ละครั้ง = เวลาที่เหลือ — **ต้องน้อยกว่าเวลารอของ gateway หน้าระบบ** ไม่งั้นหน้าจอได้ HTTP 0/502 ของ gateway), SDK ของ Claude `maxRetries: 0` (ลองใหม่ที่ callLlm ที่เดียว)
  — 4xx/429/test ไม่ลองใหม่ | `ai_usage_logs.error_msg` = ข้อความ + "[N ครั้ง: CODE สถานะ: ข้อความจริงของผู้ให้บริการ]" (สำเร็จหลังลองใหม่ก็บันทึก) | frontend `aiErrorText(err, fallback)` (shared/ai-feature.ts) ใช้ในทุกแผง AI — Test: `ai-core.test.js` (ลองใหม่)
- **เปิด-ปิด AI รายหน้า (17 พ.ย. 2569 — ผู้ใช้สั่ง):** `AI_AREAS` ใน services/ai.js = 8 ส่วน (chart_summary, report_tab, forecast, anomaly, formula, khd_mapping, help, data_quality) แต่ละส่วนผูกชื่อ feature ของ `callLlm`
  — `system_settings.ai_features` JSON `{ ส่วน: false }` (ไม่มี key = เปิด — ค่าตั้งต้นเหมือนเดิม) → `getAiSettings().features` | ส่วนที่ปิด = 503 `AI_FEATURE_DISABLED` ที่ `callLlm` (ยกเว้น test) และก่อนอ่านแคช
  (`ensureAiArea()` ใน /report/ai-summary, /report/ai-tab-summary — ตรวจเฉพาะรายส่วน; ai-forecast/ai-quality/ai-help ตรวจปิดรวม + `assertAreaOn()` ด้วย getAiSettings ที่ชุดทดสอบ mock ได้) | `GET /ai/status` คืน `features` (ปิดรวม = ทุกส่วน false),
  `GET /ai/settings` คืน `features` + `areas` (label), `PUT /ai/settings` รับ `features` (ไม่ส่ง = คงเดิม, บางส่วน = รวมกับเดิม, key ไม่รู้จัก/ไม่ใช่ boolean = 400) | **ฟีเจอร์ AI ใหม่ต้องเพิ่มส่วนใน AI_AREAS + AiFeatureKey**
  — frontend: `shared/ai-feature.ts` `aiFeatureOn(res, key)` ใช้แทน `!!res?.enabled` ทุกจุดที่ซ่อนปุ่ม AI, กล่อง `#ai-features-box` ในการ์ดตั้งค่า | Test: `api/tests/ai-features.test.js`, `shared/ai-settings-card.spec.ts`, `shared/ai-help-box.spec.ts`
- **รายชื่อรุ่นโมเดล (ผู้ใช้ขอ 7 พ.ย. 2569: ครบทุกรุ่น + อัปเดตได้เมื่อผู้ให้บริการออกรุ่นใหม่) — ห้ามเขียนรายชื่อรุ่นตายตัว:** `POST /ai/models { provider, base_url, api_key?, refresh }`
  (isSuperAdmin, pageKey settings) → `listModels()`: Claude = SDK `client.models.list()` (ใหม่ → เก่า, `deprecated`), OpenAI-compatible = `GET {base}/models` (ตัด `models/` ของ Gemini,
  `free` จาก `:free`/ราคา 0 ของ OpenRouter, ซ่อนรุ่นที่ไม่ใช่โมเดลสนทนาด้วย `NON_CHAT_MODEL` แจ้งจำนวน `hidden`) — เก็บผลใน `system_settings.ai_models_cache` (JSON แยกตาม provider + Base URL,
  ไม่ส่งรวมใน `GET /settings`) ไม่ส่ง refresh = ผลที่เก็บไว้ | api_key ว่าง = ใช้ key ที่บันทึกไว้**เฉพาะผู้ให้บริการ/Base URL เดียวกัน** (กันส่ง key ไปผิดที่)
  | UI: ปุ่ม "อัปเดตรายชื่อรุ่นจากผู้ให้บริการ" + ค้นหา + เลือก/พิมพ์เอง (เตือนเมื่อรุ่นที่ตั้งไม่อยู่ในรายชื่อล่าสุด)
- ตาราง `ai_usage_logs` (ไม่เก็บ prompt/คำตอบ) + โควตารายวันทั้งระบบ (`ai_daily_limit`, การทดสอบไม่นับ) → 429 `AI_QUOTA`, ปิดอยู่ → 503, `aiLimiter` 10 ครั้ง/นาที/ผู้ใช้ (core/security.js)
  — **ข้อผิดพลาดจากผู้ให้บริการห้ามส่งกลับเป็น 401** (interceptor หน้าจอ) ใช้ `sendAiError()` (502/504/422/429) | `extractJson()` อ่าน JSON จากคำตอบ | `createAiCache()` แคชในหน่วยความจำ
- **ฟีเจอร์ 1 สรุปรายงาน:** `POST /report/ai-summary` (routes/reports.js, สิทธิ์หน้า charts) ใช้ `computeChartStats(user, q)` ตัวเดียวกับ `GET /report/chart-stats` → `services/ai-report.js`
  `buildSummaryInput()` (ภาพรวม/รายเดือน/อันดับบน-ล่าง 5 ของยุทธศาสตร์ หน่วยงาน อำเภอ ประเภท ตัวชี้วัด ≥ 3 คู่) แคช 1 ชม. ต่อชุดข้อมูล (`refresh` = สร้างใหม่) | UI `shared/ai-summary-panel.ts`
  ใต้การ์ดภาพรวมใน chart.html (`aiParams` เปลี่ยน = ล้างสรุป)
- **ฟีเจอร์ 1.1 วิเคราะห์และสรุปรายงานสรุปผลรายแถบ (15 พ.ย. 2569 — ผู้ใช้สั่ง):** `POST /report/ai-tab-summary { tab, view, year_bh, dept_id, distid, hostype, zone, refresh }` (aiLimiter, prefix /report/ → charts)
  — ตัวคำนวณของ 7 เส้นทางใน routes/reports.js แยกเป็นฟังก์ชัน (`reportByIndicatorRows`/`reportByHospitalRows`/`reportByDistrictRows`/`reportByYearRows`/`recordingStatusByIndicator`/`recordingStatusByHospital`/`deptSummaryReport` —
  เนื้อหาเดิม เส้นทางเรียกฟังก์ชัน ผลรูปแบบเดิม; by-hospital เพิ่ม `hostype`) **server คำนวณใหม่ตามขอบเขตผู้เรียก ไม่รับตัวเลขจาก client** และตัดตัวกรองที่แถบไม่ใช้ (รายอำเภอ: distid, รายปี: year_bh, รายหน่วยงาน: dept_id/distid)
  → `services/ai-report-tabs.js` (ฟังก์ชันล้วน: `tabKey` own-property, `buildTabInput`, `tabSystemPrompt` ต่อแถบ) — **แถบรายหน่วยบริการ/สถานะการบันทึกรายหน่วยบริการไม่ส่งรหัส/ชื่อหน่วยบริการ** (สรุปตามการกระจาย/ประเภท/อำเภอ)
  | ⚠️ ทดลอง Gemini จริง: ปัด 40016 เป็น 40,000, เรียก `pending_count` (ช่องผลงานรายเดือนที่รอตรวจสอบ) ว่า "คู่", คัดลอก "(2–3 ข้อ)" เป็นหัวข้อ, ใช้ "เปอร์เซ็นต์" ตามป้าย % → prompt บังคับตัวเลขทุกหลัก/"ร้อยละ",
  ฟิลด์ `pending_review_months`, ป้ายช่วงไม่มี % (หลังแก้ 3 แถบ: ตัวเลขทุกตัวพบในข้อมูล ไม่มีชื่อหน่วยบริการ — มี test คุม) | UI: `<app-ai-summary-panel mode="report-tab">` ใน report.html (`aiTabParams` สร้างใหม่ใน loadReport,
  `seq` ทิ้งคำตอบที่มาหลังสลับแถบ) — Test: `api/tests/ai-report-tabs.test.js`, `shared/ai-summary-panel.spec.ts`
- **ฟีเจอร์ 2 ช่วยเขียนสูตร (7 พ.ย. 2569):** `POST /ai/formula-suggest { description, kind: 'result'|'pct', custom_vars, target_condition, indicator_name }`
  (`requireAnyAction('kpi-manage', ['add','edit'])` ใน core/access.js + aiLimiter) → `services/ai-formula.js` `suggestFormula()`: prompt สเปกภาษาสูตร + ค่าเพิ่มเติมที่ประกาศ
  → **คืนเฉพาะสูตรที่ผ่าน `parseFormulaInput()`** (ผิด = ส่งข้อผิดพลาดให้ AI แก้ 1 รอบ, ยังผิด/ว่าง = 422) | UI `shared/ai-formula-helper.ts` ในกล่องสูตรผลงานและสูตรร้อยละของ kpi-manage
  — "ใช้สูตรนี้" แค่ใส่ลงช่อง ผู้ใช้ทดลองคำนวณและบันทึกเอง | **สูตรร้อยละจากข้อมูลตัวชี้วัด (13 พ.ย. 2569):** `[indicator]="currentItem"` (เฉพาะกล่องสูตรร้อยละ) → body `indicator`
  (เป้าหมาย/เกณฑ์/เงื่อนไข/สูตรผลงาน/สะสม/กรอกเอง/quarter_mode/target_monthly) → `indicatorContextLines()` ใน prompt — มี indicator = คำอธิบายว่างได้, AI ตอบ `need_more` + `question` = 200 (ไม่ใช่ 422) หน้าจอเปิดช่องอธิบายเพิ่ม | ⚠️ prompt ต้องบอก "ค่ารายเดือน = จำนวนของเดือนนั้น (รวมทั้งปี = SUM(ALL))" และ "สูตรร้อยละใช้ result"
  — ทดลองกับ Gemini จริง: ก่อนเพิ่ม 2 บรรทัดนี้ ความหมายถูก 3/5 (ตอบ LAST(ALL) แทน SUM(ALL), สูตรร้อยละคำนวณผลงานใหม่) หลังเพิ่ม 5/5 — มี test คุมข้อความ
- **ฟีเจอร์ 3 แนะนำการจับคู่ KHD (7 พ.ย. 2569):** `POST /ai/khd-mapping-suggest { kind, khd_values? }` (isSuperAdmin เหมือน /khd-mappings + aiLimiter) → `services/ai-khd.js`
  `suggestKhdMappings()`: รายการจาก `listKhdMappings(kind)` (services/khd.js — ย้ายคำต่อคำจาก GET /khd-mappings ใช้ร่วมกัน) ไม่ส่ง khd_values = เฉพาะสถานะ unmatched,
  ทีละ 40 ค่า สูงสุด 120 ต่อคำขอ, ส่งเลขลำดับ + ค่าใน KHD (+ ชื่อใน KHD) + รายการของระบบ `id: ชื่อ (รหัส)` → `parseSuggestions()` **ตัด id ที่ไม่อยู่ในตัวเลือก** (AI สร้างรายการเองไม่ได้), confidence 0–100
  — prompt ต้องมีกติกา "ชื่อตรงทุกตัวอักษรมาก่อน" (ทดลอง Gemini กับค่าที่ผู้ดูแลจับคู่แล้ว 11 ค่า: ไม่มีกติกา 10/11 — เลือก "(37)" แทน "(PP&P Excellence)", มี 11/11 — มี test คุม)
  — **ไม่บันทึกเอง** | UI ในหน้าต่างจับคู่ (kpi-manage): ปุ่ม "AI แนะนำการจับคู่" → ป้าย `item._ai` + ปุ่ม "ใช้" (`useKhdAi()` แค่ตั้ง `_pick`) → ผู้ดูแลกด "จับคู่" (saveKhdMap เดิม)
  — Test: `api/tests/ai-khd-mapping.test.js` (KHD จำลอง + callLlm mock), `kpi-manage.spec.ts`
- **ฟีเจอร์ 4 ผู้ช่วยคู่มือ (8 พ.ย. 2569):** `POST /ai/help-ask { question }` (authenticateToken + aiLimiter, PAGE_ACCESS_RULES exact → pageKey help) → `services/ai-help.js` `askHelp()`
  — ฐานความรู้ `api/data/help-kb.json` สร้างจาก help.html + สิทธิ์ใน help.ts (`sections[].roles`) ด้วย `node api/scripts/build-help-kb.js` (ไม่มี dependency — CI ของ api ไม่มีแพ็กเกจ frontend)
  แบ่งชิ้นตาม h2/h3/h4 + `*ngIf` แต่ละชิ้นมี audience = role ที่เห็นในหน้าคู่มือ (+ public) — **แก้ help.html/help.ts แล้วต้องรันสคริปต์ใหม่** (`tests/ai-help.test.js` ตรวจว่าไฟล์ตรงกับคู่มือ)
  เงื่อนไข `*ngIf` ในเนื้อหาคู่มือรองรับเฉพาะ `canSeeSection('x')` (||/&&) และ `isPublicView` — แบบอื่นสคริปต์ล้มโดยเจตนา (กันเนื้อหาจำกัดสิทธิ์หลุด) | `<section>` ระดับบนต้องมี `id="section-…"` (จุดอ้างอิงคำตอบ)
  — ค้น: Intl.Segmenter('th') + คู่คำติดกัน + BM25 เฉพาะชิ้นที่ role เห็น, ไม่ผ่านเกณฑ์ (คะแนน < 4 และคำตรงไม่เกินครึ่ง) = ตอบ `NOT_FOUND` **โดยไม่เรียก AI** | ปิด AI = 503 ก่อนค้นเสมอ (รวมกรณีไม่พบ/แคช)
  — prompt: บทบาท (ไม่มีชื่อผู้ใช้/หน่วยบริการ) + ชิ้นคู่มือ [n] (ตัดเลขข้อหัวข้อ — มีเลขแล้ว AI เรียก "เมนู 5. …") + คำถามที่ปิดเลขยาว/อีเมล (`maskQuestion`) → JSON {found, answer, sources}
  เลขอ้างอิงนอกช่วงถูกตัด, found=false = ไม่คืนแหล่งอ้างอิง (Gemini ส่งมาจริง), ไม่ตอบ JSON = ใช้ข้อความตรง — คืน `related` (หัวข้อที่ค้นได้) เสมอ | แคช 1 ชม. ต่อ role + คำถาม
  — UI `shared/ai-help-box.ts` บนหน้าคู่มือ (ไม่แสดงใน /help-public) ปุ่มหัวข้อ → `HelpComponent.onAiPick()` ขยายหัวข้อแล้วเลื่อนไป | ทดลอง Gemini 10 คำถาม (8 มีคำตอบ/1 นอกคู่มือ/1 เกินสิทธิ์) ผ่าน 10/10
  — Test: `api/tests/ai-help.test.js` (ใช้บัญชีแยกเมื่อเกิน aiLimiter 10 ครั้ง/นาที), `shared/ai-help-box.spec.ts`
- **ฟีเจอร์ 5 คุณภาพข้อมูล + อธิบายค่าผิดปกติ (8 พ.ย. 2569):** ตัวตรวจคำเตือนรายเดือน 2 สำเนาต้องตรงกัน: `api/kpi-anomaly.js` = `frontend/src/app/shared/anomaly.ts`
  (fixture ร่วม `api/tests/fixtures/anomaly-cases.json` = `shared/anomaly.cases.json` — jest บังคับไฟล์ตรงกัน; แก้ตรรกะ → แก้ทั้ง 2 สำเนา + เพิ่มเคสทั้ง 2 ไฟล์)
  — (ก) `GET /kpi-results/manage/data-quality?year_bh=` (isSuperAdmin, pageKey kpi-results-manage) → `services/data-quality.js` `scanDataQuality()` **ตรวจแบบกฎ ไม่ใช้ AI** อ่านอย่างเดียว:
  ติดลบ / สูง-ต่ำ (detectAnomaly: เดือนอื่น → ปีงบที่แล้วจาก kpi_summary → เป้าหมาย) / ข้อความในตัวชี้วัดที่ผลงาน ≥ 80% เป็นตัวเลข (≥ 5 ช่อง) / ชื่อ "ร้อยละ" + เป้า ≤ 100 แต่ผลงาน > 100
  เฉพาะ is_active = 1, ชื่อหน่วยบริการดึงแยก (ไม่ JOIN chospital), คืน ≤ 1000 รายการ (counts ครบ) | `POST /ai/data-quality-explain { year_bh }` (isSuperAdmin + aiLimiter) server ตรวจใหม่เอง ไม่พบ = ไม่เรียก AI
  — (ข) `POST /ai/anomaly-explain { items }` (aiLimiter, pageKey dashboard) ≤ 20 ช่อง: client ส่ง indicator_id + ค่า 12 เดือน (รวมค่าที่ยังไม่บันทึก) + เป้าหมาย + ปีงบที่แล้ว —
  **server คำนวณคำเตือนใหม่ด้วย detectAnomaly (ไม่ใช้ข้อความจาก client), อ่านชื่อตัวชี้วัดจากฐาน (ROLE_SCOPE_OWN_DEPT กรองหน่วยงาน), ค่าที่ไม่ใช่ตัวเลขส่งเป็น "ข้อความ"** ช่องที่ไม่เข้าเกณฑ์ = ตัด (ทั้งหมด = 422)
  — **ข้อสังเกตที่ระบบคำนวณ** `anomalyHints()`/`withBasisHint()`/`textHint()` (เท่ากับผลรวมเดือนก่อนหน้า = ยอดสะสม, ×/÷ 10/100/1000 ใกล้ค่ากลาง = เกิน/ตกหลัก, ร้อยละเกิน 100, เทียบปีที่แล้ว)
  ส่งเข้า prompt + แสดงบนหน้าจอ และ `KIND_CAUSES` = สาเหตุที่ AI เลือกได้ต่อประเภท — ⚠️ ทดลอง Gemini จริง: ไม่มีข้อสังเกต AI ตีความ 55 (= ผลรวม 5 เดือน) ว่า "ตั้งใจพิมพ์ 5" (3/5 → 5/5 หลังเพิ่ม)
  และสรุปทั้งปีคัดลอกรายการสาเหตุทั้งหมด (หลังให้เลือกตามประเภท = เลือกเฉพาะที่สอดคล้อง) — มี test คุม | ไม่ส่งรหัส/ชื่อหน่วยบริการและข้อความที่บันทึกจริงเข้า prompt
  — UI: `shared/data-quality-panel.ts` (หน้า kpi-results-manage) + `shared/ai-anomaly-explain.ts` (ปุ่ม `#btn-ai-anomaly` ข้างตัวนับค่าผิดปกติใน dashboard, `openAiAnomalyExplain()`) — AI ไม่แก้ค่า ไม่ห้ามบันทึก
  — Test: `api/tests/ai-quality.test.js`, `shared/anomaly.spec.ts` (fixture), `shared/ai-anomaly-explain.spec.ts`, `shared/data-quality-panel.spec.ts`, `dashboard.spec.ts`
- ⚠️ **ฐานทดสอบมีโทเคน LINE/Telegram จริง และชุดทดสอบไม่ได้บล็อกการส่งออกนอกเครื่อง** — server.js ล้มตอน require (เช่น ลืม import) = ตัวดัก uncaughtException ส่งแจ้งเตือนจริง
  (เกิดจริง 7 พ.ย. 2569 ขณะรัน route-inventory --write) — รันสคริปต์ที่ require server.js ด้วย preload ที่บล็อก net/fetch ออกนอก localhost เมื่อไม่แน่ใจ
- ชุดทดสอบห้ามเรียกผู้ให้บริการจริง: `jest.mock('@anthropic-ai/sdk')` / stub `global.fetch` / `jest.mock('../services/ai')` — Test: `api/tests/ai-core.test.js`, `ai-report-summary.test.js`,
  `shared/ai-summary-panel.spec.ts`, `shared/ai-settings-card.spec.ts`

### ระบบเตือนล่วงหน้า — คาดการณ์ผลงาน ณ สิ้นปีงบ (เริ่ม 8 พ.ย. 2569 ตามข้อเสนอแนวคิดการพัฒนา — ผู้ใช้สั่ง ทำทีละระยะ)
- ระยะ: 1) แบบจำลองคาดการณ์ + ระดับความเสี่ยง + ทดสอบย้อนหลัง ✅ → 2) หน้า "ตัวชี้วัดเสี่ยง" ตามขอบเขตสิทธิ์ ✅ → 3) สรุปรายสัปดาห์ผ่านช่องทางแจ้งเตือนเดิม ✅ → 4) AI อธิบายรายการเสี่ยง ✅
- `api/kpi-forecast.js` (ฟังก์ชันล้วน **ไม่ใช้ AI**) `forecastPair(pair, { through, method, watchPct, minPoints, missingRun })`:
  สะสม = run-rate เติมเดือนที่เหลือแล้วรวม | ค่าล่าสุด = ค่า ก.ย. จากแนวโน้มเชิงเส้น (ไม่ติดลบ) | สูตร = เติมเดือนแล้ว `evaluateFormula()` (สูตรอ้างปีที่แล้ว/ค่าเพิ่มเติมโดยไม่ส่งค่า = unsupported)
  — เดือนที่ผ่านแล้วแต่ว่างไม่เติม (ไม่เดาย้อนหลัง) | ระดับ: `evaluateTarget()` ตัวเดียวกับทั้งระบบ (คำนึงถึง ≤) ผ่าน = normal, ต่ำกว่าเป้า ≤ watchPct (10) = watch, เกิน = high
  | no_report = เดือนล่าสุดที่ควรรายงานว่างติดต่อกัน ≥ 2 (ตรวจก่อนคาดการณ์) | insufficient = < 3 เดือน | no_target | unsupported (ผลงานกรอกเอง)
  — `throughIndex(ปีงบ, วันที่)` = เดือนล่าสุดที่ควรรายงานแล้ว (ช้ากว่าเดือนปัจจุบัน 1 เดือน) | ความเชื่อมั่น low/medium/high ตามจำนวนเดือนที่มีข้อมูลและเดือนที่เหลือ
- **ทดสอบย้อนหลัง** `node api/scripts/forecast-backtest.js [ปีงบ] [เดือนตัด 0–11] [--json]` (อ่านอย่างเดียวจาก kpi_summary) — นับเฉพาะคู่ที่**มีข้อมูลหลังเดือนตัด**
  (ไม่งั้นผลจริง = ข้อมูลชุดเดียวกับที่ใช้คาดการณ์: ข้อมูลจริงปีงบ 2569 ส่วนใหญ่สิ้นสุด เม.ย.) — ผล 8 พ.ย. 2569 ตัดที่ มี.ค.: 340 คู่ linear ถูก 97.35%
  (เตือนครบ 100% เตือนแม่น 87.5%) > last 96.76% > blend 94.12% > ma3 93.82% → ค่าตั้งต้น `method: 'linear'` — ข้อมูลส่วนใหญ่คงที่ระหว่างเดือน วิธีพื้นฐาน (last) จึงแม่นใกล้เคียง
- **ระยะที่ 2 (8 พ.ย. 2569):** `services/forecast.js` `computeForecasts(scope, { year, through, watchPct })` — scope = `{ c, p }` จากผู้เรียก (route ใช้ `chartScopeClauses()` ของรายงาน — ไฟล์ routes ห้ามถูก require จาก services จึงรับเงื่อนไขเป็นพารามิเตอร์)
  อ่าน kpi_summary + คุณสมบัติตัวชี้วัด, เป้าหมายรายเดือนจาก kpi_results, ค่าเพิ่มเติมของสูตรจาก `loadBaseValues()` — คืน counts ทุกระดับ + items เฉพาะ high/watch/no_report (≤ 3000)
  — `through` (ดู ณ เดือน) ไม่เกิน `throughIndex()` | **ปีงบที่ปิดแล้วไม่ตรวจขาดการรายงาน** | **ตัวชี้วัดรายงานเป็นรอบ** (ปีงบที่แล้วหน่วยบริการที่รายงานมากที่สุด < 6 เดือน) ไม่ตรวจขาดการรายงาน
  — ⚠️ ข้อมูลจริง: ปีงบ 2569 มี 468 คู่ที่รายงานเดือนเดียว (เช่น RDU ประเมินปีละครั้ง) ถ้าไม่ยกเว้นจะเตือน "ขาดการรายงาน" ผิดหลายร้อยคู่ | ค่าตั้งค่าใน system_settings `forecast_*` (`getForecastSettings()` แคช 1 นาที)
  — `GET /report/forecast?year_bh=&through=` (routes/reports.js, pageKey charts จาก prefix /report/) + `by_indicator`/`by_district`
  — UI: แท็บที่ 3 "ตัวชี้วัดเสี่ยง" ในหน้ารายงานสถิติ `chart/risk-view.ts` (สร้างเมื่อเปิดแท็บครั้งแรก `openRisk()`) ตัวกรองยุทธศาสตร์/หน่วยงาน/โซน/อำเภอทำที่หน้าจอ (`filterRiskItems()`)
  ⚠️ ตัวเลือก `<option>` ห้ามมาจาก getter ที่สร้าง array ใหม่ทุกรอบ (NG0103 — พบใน spec) ให้คำนวณตอนโหลด
- **ระยะที่ 3 (8 พ.ย. 2569):** `jobs/forecast-digest.js` `runForecastDigest({ manual, preview, now, aiSummarize })` + `startForecastDigestScheduler()` (เริ่มใน server.js เฉพาะ require.main)
  — `isDue(cfg, now, lastDateKey)` วัน + เวลาไทยช่วง 2 นาที ไม่ส่งซ้ำวันเดียวกัน | คำนวณทั้งจังหวัด ไม่มีเสี่ยงสูง/ขาดการรายงาน = ไม่ส่ง (`reason: 'no_risk'`)
  | แจ้งเตือนในระบบ (notifications type info): super_admin = ภาพรวม, admin_ssj = เฉพาะหน่วยงานที่มีคู่เสี่ยงสูง (`buildDeptNotices()`) | อีเมล/Telegram = ภาพรวม (getNotifSettings, escape HTML)
  | ผลครั้งล่าสุด system_settings `forecast_digest_last_run` — `routes/forecast.js`: GET/PUT `/forecast/settings`, POST `/forecast/digest/run { preview }` (isSuperAdmin, PAGE_ACCESS_RULES prefix `/forecast/` → settings)
  — UI `shared/forecast-settings-card.ts` ในหน้าตั้งค่าระบบ | `AuthService.apiPut()` เพิ่มคู่กับ apiGet/apiPost | ⚠️ ชุดทดสอบ mock sendMail/sendTelegramDirect/getNotifSettings (ฐานทดสอบมีโทเคนจริง)
- **ระยะที่ 4 (8 พ.ย. 2569):** `services/ai-forecast.js` `explainForecast(fc, { userId, filters, refresh })` — `POST /report/forecast/ai-explain` (aiLimiter, prefix /report/ → charts)
  server คำนวณใหม่ตามขอบเขตผู้เรียกเสมอ + `applyRiskFilters()` (ความหมายเดียวกับ filterRiskItems ฝั่งหน้าจอ) ส่งจำนวน/ชื่อตัวชี้วัด/อำเภอ/ร้อยละที่คาด **ไม่มีรหัส/ชื่อหน่วยบริการ**
  ไม่มีรายการเสี่ยง = ไม่เรียก AI | `forecastAiSummarizer(userId)` ส่งให้สรุปรายสัปดาห์ (ตั้งค่า `forecast_digest_ai`, ล้มเหลว = ส่งต่อพร้อม `ai_error`)
  — ⚠️ ทดลอง Gemini จริง (ปีงบ 2569 ณ มี.ค.): ตัวเลข/ชื่อถูกทุกค่า แต่เขียน "หน่วยงาน 411 รายการ" แทน 411 คู่ → prompt บังคับใช้คำว่า "คู่" (มี test คุม)
  — UI `shared/ai-forecast-panel.ts` ในแท็บตัวชี้วัดเสี่ยง (`aiParams` คืน object เดิมเมื่อค่าไม่เปลี่ยน กัน NG0100)
- Test: `api/tests/kpi-forecast.test.js`, `api/tests/forecast-route.test.js`, `api/tests/forecast-digest.test.js`, `api/tests/ai-forecast.test.js`, `shared/ai-forecast-panel.spec.ts`, `chart/risk-view.spec.ts`, `shared/forecast-settings-card.spec.ts`

### ศูนย์งานผู้ดูแล + แจ้งเตือนหน่วยบริการที่ยังไม่ส่งผลงาน (22 พ.ย. 2569 — ระยะ 4 ของแผน lean งานผู้ดูแล; ผู้ใช้เลือก: หน้าใหม่ในเมนูข้าง เปิดผู้ดูแลทุกระดับ, เตือนในระบบ + LINE/อีเมล, กำหนดส่ง = วันที่ N ของเดือนถัดไป)
- pageKey `work-center` (`PAGE_ACCESS_DEFAULT_ENABLED` = ROLES_ANY_ADMIN, rule prefix `/work-center/`) — หน้า `frontend/src/app/work-center/` (lazy), เมนูข้างทั้ง 2 แบบ, `PAGE_GUIDES['work-center']`
- `services/report-scope.js`: **`chartScopeClauses()` ย้ายจาก routes/reports.js** (ใช้ร่วม) + `resultScopeFor(user)` ขอบเขตเดียวกันบน `kpi_results r` / `kpi_indicators i` (user = null = ทั้งจังหวัด; รายชื่อหน่วยบริการของอำเภอดึงแยก ไม่ JOIN chospital)
- `services/work-center.js`: วันที่ (เวลาไทย) `defaultTargetMonth()` = เดือนก่อนหน้า, `dueDateOf(ปีงบ, เดือน, N)`, `isReminderDue(cfg, now)` = กำหนดส่ง − k วัน ณ เวลาที่ตั้ง (ช่วง 2 นาที) |
  `findMissingPairs(user, ปีงบ, เดือน)` = คู่ที่มีแถวใน kpi_results ปีงบนั้นแต่เดือนนั้นผลงานว่าง — **0 = ส่งแล้ว**, ผลงานข้อย่อย/กิจกรรมเดือนนั้น = ส่งแล้ว, ไม่นับ `result_manual`, `quarter_mode = 'quarter'` เดือนกลางไตรมาส, ตัวชี้วัดรายงานเป็นรอบ (`PERIODIC_MAX_MONTHS` ของ forecast)
  — ⚠️ คอลัมน์ ธ.ค. ของ kpi_summary ชื่อ **`dece`** (ไม่ใช่ `dec` — คำสงวน SQL)
- `routes/work-center.js`: `GET /work-center/summary|review-queue|missing` (ตามขอบเขตผู้เรียก) | `GET /work-center/data-quality` + `PUT /work-center/reminder-settings` + `POST /work-center/reminders/preview|send-now` + `GET /work-center/reminders/status` = **requireSuperAdminStrict**
  — **send-now = งานเบื้องหลัง** (`startReminderJob()` คืน 202, ครั้งละงาน = 409 `REMINDER_BUSY`, หน้าจอดู status ทุก 2 วินาที — เดิม await ทั้งรอบ production ได้ 504) ส่ง LINE/อีเมลพร้อมกัน 5 ข้อความ
  — การอนุมัติ/ส่งกลับไม่มีเส้นทางใหม่: ติ๊กเลือกในแท็บรอตรวจสอบ (`approveSelected()`/`rejectSelected()` → `buildApprovePayload`/`buildRejectPayload` ชุดละ `REVIEW_BATCH` 100 ผ่าน /approve-kpi, /reject-kpi เดิม; คิวแนบ `pending_months`)
    หรือปุ่ม "ตรวจ" เปิด `/dashboard?q=<รหัสหน่วยบริการ ชื่อตัวชี้วัด>&year=` (`applyDeepLinkParams()` ใน dashboard — ค้นหาด้วย q เดิม) | เมนูข้างแสดง pendingKpiCount (`#wc-menu-badge`)
  — **ปลดล็อคเดือนที่ยังไม่มีผลงาน** (ข้อมูลที่อนุมัติทั้งปีก่อนมีอนุมัติรายเดือน): `services/unlock-future.js` `findLockedFutureMonths()` = เดือนล็อค + ผลงานว่าง + หลังเดือนล่าสุดที่มีผลงาน (รวมข้อย่อย/กิจกรรม) ข้ามคู่ผลงาน/ร้อยละกรอกเอง และ Appeal
    | `GET /work-center/locked-future` (ตัวอย่าง) + `POST /work-center/unlock-future-months { year_bh, confirm: ปีงบ }` (requireSuperAdminStrict) คำนวณใหม่ในธุรกรรม ไม่รับรายการจาก client, log `UNLOCK_FUTURE_MONTHS` — ไม่แก้อัตโนมัติ | Test: `api/tests/lean-extras.test.js`
- **ผู้รับ + เนื้อหา (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ส่งเฉพาะ**ปีงบปัจจุบัน** (`fy.currentFiscalYear()` — preview/send-now ปีอื่น = 400 `NOT_CURRENT_FY`, งานตามเวลาเดือน ก.ย. ที่เตือนใน ต.ค. = `reason: not_current_fy` ไม่ส่ง) | `assignPairs(pairs, recipients, deptOf)` (ฟังก์ชันล้วน) ผู้รับแต่ละคน = คู่ของ hospcode ตนเอง เท่านั้น; role ใน ROLE_SCOPE_OWN_DEPT เฉพาะตัวชี้วัดที่ dept_id อยู่ในกลุ่มงานหลัก + กลุ่มงานเพิ่มเติมที่อนุมัติ (ไม่มีกลุ่มงาน = ไม่ได้รับ `no_dept_users`), admin_hos/sso/cup = ทุกกลุ่มงานของหน่วยบริการตนเอง (admin_cup ไม่ได้รับของทั้งอำเภอ) — ในระบบ = notifications **รายผู้ใช้** (เดิมระดับ hospcode → ผู้ใช้กลุ่มงานอื่นเห็น), ข้อความมีชื่อตัวชี้วัด ≤ 10, ผู้รับ `RECIPIENT_ROLES` รวม user_ssj/admin_ssj, ผลรวม `recipients`/`unassigned_pairs`, ความคืบหน้า `recipients_done/total` — ชุดทดสอบ spy `currentFiscalYear` (ข้อมูลอยู่ปีงบ 2501)
- `jobs/result-reminder.js` (เริ่มใน server.js เฉพาะ require.main): ค่าตั้งค่า `reminder_enabled` (ค่าตั้งต้น false) / `_due_day` 10 (1–28) / `_days_before` [3,1] / `_time` 09:00 / `_channels` {inapp,line,email} / `_max_messages` 500 + `reminder_last_run`
  — ในระบบ = 1 แจ้งเตือนต่อผู้รับ (notifications ระดับ user_id, type info), LINE `sendLineToUser` (เคารพสวิตช์ผู้ใช้), อีเมล — ผู้รับ = ผู้ใช้ที่ hospcode ตรง + role ใน `RECIPIENT_ROLES` | **กันส่งซ้ำด้วย `kpi_reminder_log` (INSERT IGNORE ก่อนส่ง)** stage `d<k>` / `m<วันที่>` (สั่งเอง)
- Test: `api/tests/work-center.test.js` (mock core/notify — ฐานทดสอบมีโทเคนจริง), `work-center/work-center.spec.ts`, `dashboard.spec.ts`

### kpi-manage Hospitals tab
- 5 tabs: ตัวชี้วัด / หมวดหมู่หลัก / ยุทธศาสตร์ / หน่วยงาน / **หน่วยบริการ**
- CRUD endpoints `/hospitals` (super_admin): GET/POST/PUT/DELETE
- DELETE ตรวจ users + kpi_results อ้างอิงก่อน — block ถ้ามี
- Modal fields: hoscode (PK, disabled เมื่อ edit) / hosname / hostype (จาก chostype) / distid (จาก co_district, auto-fill provcode+distcode) / zone (ว่าง = ตามอำเภอ)
- Filter row: อำเภอ + ประเภท (เพิ่มเติมจาก search + count badge)
- chospital ไม่มี is_active → ซ่อน toggle column สำหรับแท็บนี้

### น้องคิดดี 3 มิติ + กล่องคำพูดมังงะ (19 พ.ย. 2569 — ผู้ใช้สั่ง 3 ระยะ: 1) ตัวละคร 3D + คุยในหน้า login ✅ 2) ผู้ช่วยทุกหน้าหลัง login ✅ 3) ตัวแทน AI ทั่วระบบ ✅)
- ผู้ใช้เลือก: **ปั้นโมเดล 3D ด้วยโค้ด** (three.js `0.187.0` — ไม่มีไฟล์โมเดล; ต้นแบบหลายมุม `public/mascot/korat-d-3.jpg`/`korat-d-2.gif` ไม่อยู่ใน git) | บทพูดหน้า login **เตรียมไว้ ไม่เรียก AI** (ไม่เปิดช่อง AI ให้ผู้ที่ยังไม่เข้าสู่ระบบ)
- `frontend/src/app/shared/mascot/`: `mascot-model.ts` (`buildMascot()` ปั้นหัวจอ/หูฟัง/หัวใจ/ลำตัว/ตรา/แขน-ขามีข้อต่อ/ผ้าคลุม, `loadThree()` = dynamic import แยก chunk — **ห้าม import three แบบปกติ** ไม่งั้นเข้า initial bundle)
  | `mascot-pose.ts` (ท่าทางฟังก์ชันล้วน: idle/wave/point/aimLeft/aimRight/fly/hover/sit/talk/think/shy/cheer/walk + `blendJoints` เปลี่ยนท่าต่อเนื่อง) | `mascot-face.ts` (ใบหน้าวาดลง canvas → texture ของจอ: กะพริบตา ขยับปาก อารมณ์)
  | `mascot-dialog.ts` (บทสนทนา `DialogScript`/`resolveNode`, `LOGIN_SCRIPT`, `graphemes()` พิมพ์ทีละตัวไม่แยกสระ/วรรณยุกต์ไทย, `bubblePath()` speech/shout/think) | `mascot-motion.ts` (`stepFly`/`poseOf`)
  | `mascot-stage.ts` `<app-mascot-stage>` (render นอก Angular zone, ข้อความเขียน DOM ตรง, CD เฉพาะเปิด/ปิด/ตัวเลือก; ไม่มี WebGL = ภาพนิ่ง `korat-d-fly.webp`) | `mascot.service.ts` `MascotService.say({ node | text })` ให้หน้าอื่นสั่งพูด
- บทสนทนา: `pointAt` = บินไปยืนนอกกล่อง `avoid` แล้วชี้ element นั้น (ต้องมี id บนหน้า เช่น `#username`, `#btn-register-link`, `#btn-forgot-password`, `#btn-thaid`), `nav:/path` = เปลี่ยนหน้า, ทักทายครั้งเดียวต่อ session (`greetKey`)
- **ระยะที่ 2 ผู้ช่วยทุกหน้า:** `mascot-assistant.ts` `<app-mascot-assistant>` ใน layout.html (stage `[dock]="true"` จอดมุมขวาล่าง, ท่าเล่นเป็นระยะ, `(action)` รับคำสั่งจากตัวเลือก)
  — **แนะนำครบทุกปุ่มทุกเมนูตามผังการทำงาน (26 พ.ย. 2569 — ผู้ใช้สั่ง):** `GuideStep.flow` = ชื่อขั้นตอนงาน (แสดงในกล่อง ไม่อ่าน), `soft` = ขั้นของหน้าต่าง/โหมดที่เปิดหลังกดปุ่มก่อนหน้า (เห็นเป้าหมาย = ชี้, ไม่เห็น = พูดอย่างเดียว ไม่ถูกตัด)
    ตัวช่วย `B()` ปุ่มตามข้อความ / `T()` ตาม title / `C()` CSS / `soft()` — ชื่อปุ่มตรวจกับหน้าจอจริงด้วย `tools/video-guide/probe-all.js` (ฐานทดสอบ) | สคริปต์วิดีโอขยายตามเดียวกัน (ปุ่มเสี่ยง = ชี้อย่างเดียว ไม่กด)
  — คำแนะนำรายหน้า `mascot-guides.ts` `PAGE_GUIDES` (key = pageKey ใน app.routes; ไม่มี pageKey = ส่วนท้ายของ path) เป้าหมาย = CSS และ/หรือข้อความบนปุ่ม (`findTarget()` เฉพาะที่มองเห็น)
  ขั้นที่หาเป้าหมายไม่เจอตอนเริ่มถูกตัด | ชี้ = ใส่ `data-mascot-target` + เลื่อนให้เห็น + วงไฮไลต์ (`.ms-ring` ตามการเลื่อนทุกเฟรม)
  — **หน้าใหม่ที่มี pageKey ต้องเพิ่มใน PAGE_GUIDES** (spec ตรวจทุก pageKey ใน app.routes) | วิดีโอคู่มือ = `HelpVideoService` ตามสิทธิ์ (`video` = id หัวข้อ)
  — เปิด-ปิด: `system_settings.mascot_assistant_enabled` (ใน `/system/maintenance-status`, สวิตช์ `#mascot-assistant-enabled`) + ผู้ใช้ซ่อนเองที่เมนูโปรไฟล์ (`#btn-toggle-mascot`)
  + "ไม่ต้องทักเมื่อเข้าหน้าใหม่" — `MascotService` เก็บ localStorage แยกตามบัญชี (`bindUser`) | Test: `shared/mascot/mascot-assistant.spec.ts`, `api/tests/login-mascot.test.js`
- **ระยะที่ 3 ตัวแทน AI:** แผง AI ทั้ง 6 (ai-summary-panel, ai-forecast-panel, ai-anomaly-explain, ai-formula-helper, ai-help-box, data-quality-panel) ใช้ `<app-mascot-avatar>` ในหัวแผง
  + `MascotService.aiThinking()` ตอนเริ่ม / `aiDone(ข้อความ, hostEl)` เมื่อสำเร็จ (ชี้เฉพาะเมื่อแผงอยู่ในจอ `inViewport`) / `aiFailed()` — **แผง AI ใหม่ต้องทำแบบเดียวกัน** (ข้อความจาก AI จริงยังแสดงในแผง ไม่ใช่ในกล่องคำพูด)
  — คำสั่งพูดจากแผงไม่ขัดจังหวะขณะผู้ใช้กำลังเลือกตัวเลือก/พิมพ์คำถาม | "ถามน้องคิดดี (AI)" ในเมนูผู้ช่วย (เฉพาะ `aiFeatureOn(status,'help')`) → ช่องพิมพ์ในกล่องคำพูด (`DialogNode.input` → action `ask:<ข้อความ>`)
  → `askAiHelp()` เส้นทางเดิม → `answerNode()`: ข้อความล้วน (textContent) ≤ 420 ตัว + `note` "ข้อความจาก AI — โปรดตรวจสอบ" + ปุ่มหัวข้อ (anchor `[a-z0-9-]` เท่านั้น) → `/help?section=<id>` (help.ts ขยายแล้วเลื่อนไป)
- **เสียง Google Gemini TTS (26 พ.ย. 2569 — ผู้ใช้เลือก: Gemini TTS ทั้งไฟล์เสียงน้องคิดดี เสียงบรรยายวิดีโอคู่มือ และอ่านคำตอบ AI แบบสด, น้ำเสียงชายวัยหนุ่ม สดใส เป็นกันเอง):**
  `api/lib/gemini-tts.js` (ไม่มี dependency — ใช้ร่วม backend + tools) `synthesize({ apiKey, text, model, voice, style })` → WAV + ms + ซองความดัง (0–9 ราย 1/25 วินาที) — Interactions API `POST /v1beta/interactions`
  (รุ่น `*-preview-tts` = generateContent) ค่าตั้งต้น `gemini-3.8-flash-tts` / เสียง `Achird` (ผู้ใช้ฟังตัวอย่าง Puck/Achird/Sadachbia/Zubenelgenubi แล้วเลือก — `tools/video-guide/voice-samples.js`) / `DEFAULT_STYLE` (คำกำกับน้ำเสียง ไม่ถูกอ่าน) คีย์ส่งใน header `x-goog-api-key` เท่านั้น | ตัดความเงียบหัว-ท้าย
  — **เสียงแบบสด:** `services/tts.js` system_settings `tts_enabled` (ไม่มีค่า = เปิด) / `tts_api_key_enc` (ไม่มี = คีย์ผู้ช่วย AI เมื่อ ai_base_url เป็น generativelanguage.googleapis.com) / `tts_model` / `tts_voice` / `tts_style` / `tts_daily_limit` (500)
  `GET /tts/status` + `POST /tts/speak { text ≤ 600 }` (authenticateToken + `ttsLimiter` 40/นาที) แคชในหน่วยความจำ 200 ประโยค, โควตานับ ai_usage_logs feature `tts` (ไม่เก็บข้อความ) | `GET|PUT /tts/settings` + `POST /tts/test` (isSuperAdmin, PAGE_ACCESS_RULES → settings)
  — **`GET /settings` ตัด `tts_api_key_enc`** | ข้อผิดพลาดสิทธิ์จากผู้ให้บริการ = 502 (ห้าม 401) | หน้าจอ: การ์ด `shared/tts-settings-card.ts` (`#set-tts` อยู่ในส่วน `#set-login-page` น้องคิดดี — ผู้ใช้สั่ง 26 พ.ย. 2569, ช่องคีย์ `#tts-api-key` บนสุด), ผู้ช่วยตั้ง `MascotService.setLiveTts()` เมื่อ /tts/status เปิด
  → `VoicePlayer.live` ขอเสียงของประโยคที่ไม่มีไฟล์พร้อมกันทุกประโยค (ส่ง `speakable()`) ล้มเหลว = speechSynthesis | หน้าเข้าสู่ระบบไม่มีเสียงแบบสด — Test: `api/tests/tts.test.js`, `mascot-voice.spec.ts`, `tts-settings-card.spec.ts`
  — **ไฟล์เสียงล่วงหน้า/วิดีโอ:** `tools/video-guide/lib/tts.js` ใช้ Gemini เมื่อมี `GEMINI_API_KEY` (ตัวแปร หรือ `tools/video-guide/.env` — gitignore) ไม่มี = Edge th-TH-NiwatNeural (เตือน) | `VG_TTS=edge|gemini`, `VG_TTS_VOICE/MODEL/STYLE/RPM`
  ค่าเสียงอยู่ในคีย์แคช | `build-mascot-voice.js` เก็บ `s` (ไฟล์ต้นฉบับในแคช) ใน index.json → เปลี่ยนเสียง = แปลงไฟล์ใหม่ทับชื่อเดิม | ⚠️ ชุดทดสอบห้ามเรียก Google จริง (stub fetch)
- **เสียงพูด (20 พ.ย. 2569 — ผู้ใช้เลือก: ไฟล์เสียงสร้างล่วงหน้า + เสียงเบราว์เซอร์สำรอง, เปิดเป็นค่าตั้งต้นมีปุ่มปิด):** `mascot-voice.ts` `VoicePlayer` เล่น `public/mascot/voice/<voiceKey>.mp3`
  (เสียง th-TH-NiwatNeural ตัวเดียวกับวิดีโอคู่มือ) ตาม `ResolvedNode.voice` (ช่วงประโยค — ไม่ระบุ = ข้อความในกล่อง) ปากขยับตามซองความดังใน index.json, ความเร็วพิมพ์ปรับให้จบพร้อมเสียง, ปิดเองรอพูดจบ
  — ไม่มีไฟล์ (คำตอบ AI/ข้อความผิดพลาด) = `speechSynthesis` ทันที (`clipFor()`: ดัชนีโหลดแล้วแต่ไม่มีคีย์ = ไม่ขอไฟล์ — เดิม 404 ใน console) เสียงไทยของเบราว์เซอร์ (ไม่มีเสียงไทย = ไม่อ่าน) | เบราว์เซอร์บล็อกเสียงก่อนคลิกแรก → เก็บไว้เล่นเมื่อผู้ใช้คลิก/กดแป้น
  — **แก้/เพิ่มข้อความในบทพูด (LOGIN_SCRIPT, PAGE_GUIDES, assistantScript, AI_SAY) ต้องรัน `node tools/video-guide/build-mascot-voice.js` แล้ว commit ไฟล์ใน public/mascot/voice/** (spec ล้มถ้าประโยคใดไม่มีไฟล์เสียง)
  ประโยคที่ประกอบจากหลายส่วนให้ระบุ `voice: [...]` เป็นช่วงที่ใช้ซ้ำได้ (เช่น คำแนะนำหน้า + "มีอะไรให้ผมช่วยไหมครับ?") | `speakable()` ขยายคำย่อ (ต.ค., ThaID, KHD) ก่อนสังเคราะห์
  — เปิด-ปิด: `system_settings.mascot_voice_enabled` (maintenance-status, สวิตช์ `#mascot-voice-enabled`) + ปุ่มลำโพง `.ms-mute` ในกล่อง (`MascotService.voiceMuted$`, localStorage `kpi_mascot_voice_off`) | Test: `shared/mascot/mascot-voice.spec.ts`
- **กิจกรรม + ไอพ่น + ลาก (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-activity.ts` (`Activity` air/hover/land/stand/walk/sit/sleep, `planRest()`, `groundYOf()` = เท้าแตะขอบล่างจอ, `loadHome/saveHome` localStorage `kpi_mascot_home`)
  — stage `updateActivity()`/`nextAct()`: หน้า login บินแล้วลงจอดเป็นระยะ (เดิน → นั่ง/นอน → บินขึ้น), ผู้ช่วยยืนที่จุดจอด (บางรอบเดินออกแล้วกลับ/นั่ง/นอน) — มีบทพูด/คลิก/ลาก = `wake()`
  | ไอพ่น `updateJets()` (กรวยเรืองแสง 3 ชั้นใต้รองเท้า แรงตามความเร็ว ดับเมื่อไม่ได้ลอย) — **กล้องเว้นที่ใต้เท้า** (`cam (0,0.9,4.85)` + canvas ใหญ่ขึ้น) ถ้าปรับกล้องต้องแก้ `groundYOf` ตาม
  | ท่า `sleep` (นอนตะแคงหันหน้า + `rootX`) / `drag` + หน้า `sleep` + Zzz (`.ms-zzz`) | ลาก: pointer events บน `.ms-fly` (ขยับ > 6px = ลาก, `suppressClick`), วางใกล้ขอบล่าง = ยืน, กลางจอ = ลอย (ผู้ช่วยจำตำแหน่ง + เมนู `home:reset` "กลับไปมุมขวาล่าง")
  — Test: `shared/mascot/mascot-activity.spec.ts`
- **ขนาด 3 ขนาด + สเกลตามจอ (20 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-size.ts` `mascotPx(size, dock, w, h)` = `SIZE_BASE` (dock 112/146/186, roam 150/200/250 — "กลาง" = ขนาดเดิม) × `viewportScale()` (กว้าง ≤ 375 = 0.68 → ≥ 1280 = 1 เส้นตรง, จำกัดด้วยสูง × 1.8) ≤ 45% ของด้านสั้น
  — ขนาดที่ใช้ = `MascotService.size$` (ผู้ใช้เลือก, localStorage `kpi_mascot_size`, ไม่แยกบัญชี) ก่อน แล้ว `system_settings.mascot_size` (maintenance-status, ค่าผิด/ไม่มี = medium, ปุ่ม `#mascot-size` ในหน้าตั้งค่าระบบ) → stage `[sizeDefault]`
  | stage คำนวณขนาดทุกเฟรมและ `renderer.setSize()` เมื่อเปลี่ยน (หมุนจอ/ปรับหน้าต่าง/เลือกขนาด) | เมนู "ปรับขนาดน้องคิดดี" = `sizeNodes()` ใน mascot-dialog (ใส่ทั้ง LOGIN_SCRIPT และ assistantScript) คำสั่ง `size:*` จัดการใน stage — Test: `shared/mascot/mascot-size.spec.ts`, `api/tests/login-mascot.test.js`
- **ชุดเทศกาล (21 พ.ย. 2569 — ผู้ใช้สั่ง: เปลี่ยนชุด/เครื่องประดับตามเทศกาลไทยและสากลให้ครบ):** `mascot-festival.ts` `FESTIVALS` 19 เทศกาล (ลำดับ = ความสำคัญเมื่อช่วงซ้อน — ย่าโมมาก่อนอีสเตอร์) แต่ละเทศกาลมี before/after (ช่วงวัน), `greet` (พูดออกเสียง — เพิ่ม/แก้ต้องรัน build-mascot-voice), `outfit` (cape/shell/hat/neck/sash/flag/prop)
  — วันที่: fixed / rule (`childrenDay()`, `easterDate()`) / lunar = `LUNAR_DATES` (ตรวจกับประกาศ 21 พ.ย. 2569: พุทธ+ลอยกระทง+ไหว้พระจันทร์+กินเจ ถึง ค.ศ. 2027, ตรุษจีนถึง 2030) **ทับด้วย `system_settings.mascot_festival_dates`** ที่ผู้ดูแลกรอก (JSON {ปี ค.ศ.: {id: YYYY-MM-DD}}) — ปีที่ไม่มีวันที่ = ไม่เปลี่ยนชุดในวันนั้น **ห้ามเดาวันที่จันทรคติใส่ตาราง** (ราชการประกาศล่วงหน้า 1–2 ปี — ตรวจกับประกาศก่อนเพิ่ม)
  | `thaiDateKey()` = วันที่ UTC+7 | `system_settings.mascot_outfit` = auto (ค่าตั้งต้น) | none | id เทศกาล — maintenance-status ส่งทั้ง 2 ค่า (ตรวจรูปแบบใน routes/users.js, frontend ตรวจซ้ำ `sanitizeFestivalDates()`) → `MascotService.setOutfitConfig()` (login + assistant) / `outfitPreview$` (ลองชุดในหน้าตั้งค่า ไม่บันทึก)
  | `mascot-outfit.ts` `dressMascot(L, rig, spec)` → { update(t), dispose() } — rig มี `head`/`hands`/`capeMat`/`capeColor` | **หมวกต้องอยู่ใน `sideHat()`** (มุมหัวขวา + เลื่อนมาด้านหน้า: กล้องเห็นเหนือหัวได้ราว 0.3 หน่วย สูงเกิน = ถูกตัดขอบ, วางกลางความลึก = หัวบัง — พบจากภาพทดสอบ) ของถืออยู่มือซ้าย (มือขวาใช้ชี้/โบก) ขยาย 1.35 เท่า
  | stage `refreshOutfit()` เมื่อค่าเปลี่ยน + ทุก 60 วินาที (ข้ามเที่ยงคืน), `festivalGreet()` วันละครั้งต่อเครื่อง (`kpi_mascot_fest_greeted`) ไม่ขัดบทที่กำลังพูด | หน้าตั้งค่า: `shared/mascot-festival-card.ts` (`festivalRows()`)
  — Test: `shared/mascot/mascot-festival.spec.ts` (ปฏิทินทุกเทศกาล + สร้างทุกชุดบนโมเดลจริง), `api/tests/login-mascot.test.js`
- **ลายน้ำพื้นหลังตามเทศกาล (24 พ.ย. 2569 — ผู้ใช้สั่ง):** `shared/festival-backdrop.ts` `<app-festival-backdrop>` ชั้นพื้นหลังใน layout.html + login.html (absolute inset-0, pointer-events none, ซ่อนตอนพิมพ์) — **เทศกาลเดียวกับชุดเสมอ** (`activeFestival()` จาก `MascotService.outfit$` + `outfitPreview$`, ตรวจทุก 1 นาที)
  | `festival-backdrop-theme.ts` (ฟังก์ชันล้วน) `FESTIVAL_BACKDROPS` ลวดลาย/สี ต่อ id — **เพิ่มเทศกาลใน FESTIVALS ต้องเพิ่มลายด้วย** (spec ตรวจครบ) ลวดลาย SVG วาดในโค้ด (`motifSvg`, ห้ามอีโมจิ/ข้อความ) ความทึบ .14 / โหมดมืด .16 + brightness(2.2) (ตรวจด้วยภาพทั้ง 2 โหมด)
  | `system_settings.festival_backdrop_enabled` (ไม่มีค่า = เปิด) ใน maintenance-status → `MascotService.setBackdropEnabled()` (login + ผู้ช่วย), สวิตช์ `#festival-backdrop-enabled` หน้าตั้งค่า (เห็นผลทันที) — Test: `shared/festival-backdrop.spec.ts`, `api/tests/login-mascot.test.js`
- **ปรับวันที่เปลี่ยนชุดอัตโนมัติเมื่อขึ้นปีใหม่ (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `system_settings.mascot_festival_auto` (ไม่มีค่า = เปิด) — `jobs/mascot-festival.js` ทุก 1 ชม. → `services/mascot-festival.js` `refreshFestivalDates()` เมื่อ `isRefreshDue()` (ไม่เคยดึง / ปีของเวลาไทยเปลี่ยน / ครบ 7 วัน; ล้มเหลวพัก 6 ชม.)
  ดึงไฟล์ iCalendar `mascot_festival_ics_url` (ว่าง = Google "วันหยุดในไทย" `DEFAULT_ICS_URL`; https เท่านั้น) → `parseHolidayIcs()` (ข้ามวันหยุดชดเชย/ตรุษจีนวันที่ 2–3, ชื่อไทย+อังกฤษ) → `mascot_festival_dates_auto` = { dates, fetched_at, last_try, error, count } — ล้มเหลว = คงวันที่เดิม
  — ⚠️ ปฏิทินนี้มีแค่ มาฆะ/วิสาขะ/อาสาฬหะ/ตรุษจีน (ไม่มีออกพรรษา ลอยกระทง ไหว้พระจันทร์ กินเจ) และวันพุทธของปีที่ยังไม่ประกาศจะยังไม่มี → frontend `mascot-lunar.ts` คำนวณต่อ: `datesFromAsalha()` (+1/+89/+118 วัน — ตรวจวันจริง 2563–2570), `chineseFestivalDates()` (Meeus: เดือนจีน = เดือนดับเวลาปักกิ่ง, เดือน 1/8/9 = เดือนที่มีจงชี่ 330°/180°/210°)
  — ⚠️ **ปัญหาปฏิทินจีนปี 2033**: สูตรได้ตรุษจีน 2034 ผิด → ตาราง `LUNAR_DATES['2034']` แก้ไว้ (ตารางมาก่อนคำนวณ) | ลำดับแหล่ง `festivalMainDate(f, y, dates, ext)`: admin → auto → table → derived/astro (`ext.compute` = เปิดอัตโนมัติ)
  | maintenance-status คืน `mascot_festival_auto` + `mascot_festival_dates_auto` (อ่านใน query เดียวกัน — ถูกเรียกทุก 3 วินาทีจากหน้า login) | `GET /mascot/festival-dates/status` + `POST /mascot/festival-dates/refresh` (isSuperAdmin, ไม่อยู่ใน PAGE_ACCESS_RULES)
  — Test: `api/tests/mascot-festival-dates.test.js` (fetchImpl/global.fetch stub — **ห้ามดึงปฏิทินจริงในชุดทดสอบ**), `shared/mascot/mascot-lunar.spec.ts`
- **แจ้งข่าว (22 พ.ย. 2569 — ผู้ใช้สั่ง):** `mascot-news.ts` (ฟังก์ชันล้วน) `newsQueue()` = ประกาศ `is_active` + `mascot_announce` (คีย์ `a:id:updated_at` — แก้ประกาศ = แจ้งใหม่) → รุ่นล่าสุดของ `CHANGELOG` (`changelog/changelog-data.ts`) ภายใน `UPDATE_NEWS_DAYS` 30 วัน
  — ผู้ช่วยตรวจหลังเข้าระบบ 2.5 วินาที + `NEWS_POLL_MS` 10 นาที (GET /announcement/active), กำลังพูดอยู่ = ลองใหม่ 20 วินาที, รอผลรอบแรก = ไม่ทักหน้าใหม่ | "รับทราบ" = `MascotService.markNewsSeen()` (localStorage `kpi_mascot_news_seen_<id>`; ข่าวอัปเดตบันทึกทุกรุ่น), "ไว้ทีหลัง" = ไม่แจ้งซ้ำรอบนี้ | เมนู `news:open` แสดงเสมอ
  — ⚠️ ผู้ช่วยโหลด CHANGELOG ด้วย dynamic import (นำเข้าตรง = initial bundle +470 KB เพราะผู้ช่วยอยู่ใน layout) | พูดเฉพาะ `NEWS_SAY` (มีไฟล์เสียง) เนื้อหาในกล่อง | `system_announcements.mascot_announce/mascot_text` (≤ 300 ข้อความล้วน — `mascotFields()` routes/announcements.js), `system_settings.mascot_news_enabled` (ปิดเฉพาะข่าวอัปเดต) | Test: `mascot-news.spec.ts`, `api/tests/mascot-news.test.js`
- **ห้ามใช้อีโมจิในบทพูด** (บางเครื่องแสดงเป็นกล่อง) | Test: `shared/mascot/mascot.spec.ts` (ทุกตัวเลือกชี้บทที่มีจริง, ทุกท่าค่าครบ), `login.spec.ts`, `login-mascot.spec.ts`

### น้องคิดดีบินในหน้าเข้าสู่ระบบ (19 พ.ย. 2569 — ผู้ใช้เลือก: 3 มิติด้วย CSS, เปิด-ปิด 2 ชั้น — ระยะที่ 1 ด้านบนแทนการแสดงผลแล้ว คงสวิตช์เปิด-ปิดเดิม)
- `shared/login-mascot.ts` `<app-login-mascot>`: ภาพ `public/mascot/korat-d-fly.webp` (สร้างด้วย `node tools/video-guide/build-mascot.js --full <ไฟล์> 260` — ไม่แก้ด้วยมือ) ซ้อนหลายชั้นตามแกน Z = ความหนา
  + หมุนตามความเร็ว (`poseOf()`) + ย่อ/ขยายตามความลึก + เงาพื้น + ไอพ่น — การเคลื่อนที่ `stepFly()` (ฟังก์ชันล้วน) รันนอก Angular zone ด้วย requestAnimationFrame แก้ style ตรง (ห้ามผูกกับ change detection)
  — ทับ `[data-login-card]` = z-index 5 (หลังเนื้อหา z-10) + pointer-events none (**ห้ามบังช่องกรอก/ปุ่มเข้าสู่ระบบ**) | prefers-reduced-motion = ลอยนิ่ง
- เปิด-ปิด: `system_settings.login_mascot_enabled` (ไม่มีค่า = เปิด) ส่งใน `GET /system/maintenance-status` (public) — สวิตช์ในหน้าตั้งค่าระบบ (`#login-mascot-enabled`)
  + ผู้เข้าชมซ่อนเองด้วยปุ่ม `#btn-login-mascot` (localStorage `kpi_login_mascot` = off) — Test: `api/tests/login-mascot.test.js`, `shared/login-mascot.spec.ts`, `login.spec.ts`

### SSO Login (ProviderID MOPH + ThaID DGA)
- Settings (super_admin): toggle เปิด/ปิด + กรอก OAuth config (client_id, secret, auth_url, token_url, userinfo_url, redirect_uri, scope)
- เก็บใน `system_settings` keys: `<provider>_{enabled,client_id,client_secret,auth_url,token_url,userinfo_url,redirect_uri,scope}`
- Backend endpoints (public, GET): `/auth/{providerid|thaid}/{start|callback}` — OAuth 2.0 Authorization Code flow
  - state CSRF stored in in-memory Map (`_ssoStateMap`, 10 min TTL, cleanup every 60s)
  - `start`: redirect → MOPH/DGA auth URL with state
  - `callback`: exchange code → access_token → userinfo → extract `cid|citizen_id|national_id|pid|sub` → SHA-256 hash → match `users.cid`
  - **ปฏิเสธ user ใหม่**: ถ้าไม่พบ cid hash → redirect กลับ `/login?sso_error=...` ให้ลงทะเบียนก่อน
  - สำเร็จ → issue JWT + active_session_id + log `login_logs` (status: `success_sso_<provider>`) → redirect `/login?sso_token=<jwt>&sso_user=<base64>&sso_provider=<p>`
- Frontend login.ts:
  - `loginWithProviderID()` / `loginWithThaID()` → `window.location.href = ${apiUrl}/auth/<p>/start`
  - `ngOnInit` → `handleSsoCallback()` อ่าน query → save token+user → redirect dashboard | แสดง error
- Frontend Settings: OAuth config form (input type=password สำหรับ client_secret พร้อมปุ่ม show/hide)
- maintenance-status endpoint (public) คืน `thaid_enabled` + `providerid_enabled` — login/register poll ทุก 3s

### เข้าสู่ระบบอัตโนมัติจาก KHD (9 พ.ย. 2569 — ผู้ใช้เลือก: JWT รหัสลับร่วม ไม่มีรหัสผ่าน, บัญชีใช้อยู่ที่อื่น = ถามก่อน, URL ตั้งได้จากหน้าตั้งค่า)
- KHD เปิด `<khd_sso_login_url>?khd_token=<JWT>` (`?token=` เป็นของ ThaID/ProviderID — ห้ามใช้ร่วม) — สเปกสำหรับทีม KHD: `docs/khd-sso-spec.md`
- `POST /auth/khd/login { token, force_login }` (public, **เฉพาะ loginIpLimiter** — loginLimiter แยกตาม username ใน body ซึ่งไม่มี = NAT เดียวโดนบล็อกทั้งหน่วยงาน):
  `jwt.verify` HS256 เท่านั้น + iss/aud + clockTolerance 30s, ต้องมี iat/exp (exp − iat ≤ 300) + jti, ชื่อผู้ใช้จาก `username` หรือ `sub` — jti จำใน Map **เมื่อสำเร็จเท่านั้น**
  (409 แล้วกด "เข้าใช้ที่นี่" ส่ง token เดิม + force_login ได้) — process เดียว | ผิด = 401 `KHD_TOKEN_INVALID` (เหตุผลจริงอยู่ใน login_logs), ไม่พบผู้ใช้ 401 `KHD_USER_NOT_FOUND`, ปิดใช้งาน 403 `KHD_SSO_DISABLED`
- **`completeLogin(req, res, user, opts)` (routes/auth.js)** = ส่วนหลังรหัสผ่านถูกของ `POST /login` (แยกคำต่อคำ) ใช้ร่วมทั้ง 2 เส้นทาง — สถานะบัญชี, 409 CONCURRENT_LOGIN, session, JWT 8 ชม., แจ้งเตือน (`method: 'khd'` → "KHD")
  — ช่องทางเข้าสู่ระบบใหม่ที่ยืนยันตัวตนแล้วให้เรียก helper นี้ ห้ามเขียนการออก session ซ้ำ | KHD ไม่บังคับเปลี่ยนรหัสผ่าน (`noForceChange`)
- ตั้งค่า `system_settings`: `khd_sso_enabled`, `khd_sso_url` (ค่าตั้งต้น https://khd.moph.go.th/ — iss ที่ยอมรับ = ชื่อโฮสต์ ถ้าไม่ตั้ง `khd_sso_issuer`), `khd_sso_login_url`, `khd_sso_audience` (khupskpi),
  `khd_sso_secret_enc` (bkEncrypt — **`GET /settings` ตัดคีย์นี้ออก**) — `getKhdSsoSettings()` ใน services/sso.js แคช 1 นาที | `GET|PUT /auth/khd/settings` (isSuperAdmin, PAGE_ACCESS_RULES exact → settings):
  URL ผ่าน `normalizeSsoUrl()` (https เท่านั้น / http เฉพาะ localhost), `generate_secret` คืนรหัสลับครั้งเดียว, `secret` ≥ 32 ตัวอักษร, เปิดโดยไม่มีรหัสลับ = 400 — **ห้าม hardcode URL ของ KHD ในโค้ดใหม่**
- Frontend: `login.ts` `handleKhdTokenParam()` (ก่อน ThaID — ล้าง token จาก URL ทันที คงพารามิเตอร์อื่น) → `loginWithKhdToken()` ใช้ `showConcurrentLoginDialog()`/`showAnnouncementThenDashboard()` ร่วมกับ login ปกติ
  | การ์ด `shared/khd-sso-settings-card.ts` ในหน้าตั้งค่าระบบ — Test: `api/tests/khd-sso.test.js`, `login.spec.ts`, `shared/khd-sso-settings-card.spec.ts`

### Form Builder Field Types
- 7 ประเภท: text / number / textarea / select / score_option / date / checkbox
- **score_option** (ตัวเลือกพร้อม %) — กำหนดป้าย + ค่า% per option:
  - Editor format: `ป้าย = % per บรรทัด` (เช่น `ดีมาก = 100\nดี = 80\nพอใช้ = 60`)
  - Storage: `field_options` JSON `[{label: "ดีมาก", percentage: 100}, ...]`
  - Backend `saveFormSchema`: สร้าง column `<field>_pct DECIMAL(10,2)` เพิ่ม + ALTER TABLE เมื่อแก้ schema
  - Backend `POST /dynamic-data`: อ่าน schema → match selected label → auto-set `<field>_pct` ก่อน INSERT/UPDATE
  - **Sync เข้า kpi_results.actual_value:** ถ้า `actual_value_field` เป็น score_option → sync **%** (จาก `<field>_pct`) ไม่ใช่ label
    - JOIN `kpi_form_fields` ใน sync query เพื่อรู้ field_type
    - dashboard/chart/report ทั้งระบบใช้ตัวเลข % คำนวณได้ตรง
- **select** (legacy) — string array, ไม่มี % column

### Dashboard Dynamic Form Modal (Grid 6×2 — 12 เดือน)
- Modal เปิดจากปุ่ม `fa-clipboard-list` ใน dashboard row → **Grid 6 คอลัมน์ × 2 แถว** เดือนละ 1 card (responsive: lg=6 / md=4 / sm=3 / mobile=2)
- Card header: ชื่อเดือน + check icon (สถานะมีข้อมูล) + fields ภายในใช้ space-y-2
- โหมดดูอย่างเดียว ↔ แก้ไข (ปุ่ม "แก้ไขข้อมูลรายเดือน")
- Batch save: ส่ง POST /dynamic-data เฉพาะเดือนที่เปลี่ยน (snapshot vs current) + แสดง progress N/12
- score_option cell: dropdown แสดง "label (X%)" + badge สีม่วงด้านขวาแสดง `= X%`
- card สีเขียวอ่อน = มีข้อมูล / สีเหลือง+shadow = edit แล้วเปลี่ยน / hover = ขอบม่วง
- modal max-w-5xl (รองรับ 6 cols ใน lg) — ทุกเดือนเห็นพร้อมกันโดยไม่ต้อง scroll
- `parseFieldOptions()` ใช้ `_parsedOptionsCache Map<string, any[]>` กัน NG0103 infinite CD
- Tab "ข้อมูลที่บันทึก" (list view) ยังอยู่เป็น history fallback
- `kpi_form_fields.field_type` ENUM ต้องรวม `'score_option'` (auto ALTER MODIFY COLUMN ใน server startup)

### Sub-Indicators (ตัวชี้วัดย่อย)
- `kpi_sub_indicators` — metadata ของตัวชี้วัดย่อย (FK → kpi_indicators.id, CASCADE delete)
- `kpi_sub_results` — ผลงานย่อย per hospcode×month (UNIQUE: sub+year+hospcode+month)
- CRUD endpoints: `/sub-indicators` (GET/POST/PUT/DELETE/toggle-active)
- Result: `GET /sub-results` / `POST /sub-results/upsert` / `DELETE`
- **Aggregate**: `loadSubAggregates(conn, {indicatorId, yearBh, hospcode})` (server.js) — ใช้ร่วมทุกจุด: `GET /sub-results/summary`,
  `performKpiExport`, `checkKpiChanges` (ทั้งโหมดปกติและ `use_sub_indicator_export`) — **ห้ามเขียน SQL AVG แยกเองอีก**
  - ค่ารายเดือน (m10–m09) = **ผลรวมผลงานข้อย่อย ÷ จำนวนตัวชี้วัดย่อยที่เปิดใช้งานทั้งหมด** (แก้ 11 ต.ค. 2569 ตามที่ผู้ใช้ขอ: ข้อที่ไม่ได้
    บันทึก = 0 โดยไม่ต้องบันทึก 0 เอง — เดิมใช้ SQL AVG หารเฉพาะข้อที่มีการบันทึก ผลงานสูงเกินจริงเมื่อบันทึกไม่ครบ)
  - **ยกยอดผลงานล่าสุดของแต่ละข้อ (12 ต.ค. 2569 ตามที่ผู้ใช้ขอ):** ข้อที่ไม่ได้บันทึกในเดือนนั้นใช้ผลงานล่าสุดของข้อนั้นจากเดือนก่อนหน้าใน
    ปีงบเดียวกัน (ไล่ ต.ค. → ก.ย., ยังไม่เคยบันทึกเลย = 0) → ข้อที่ผ่านแล้วไม่ต้องบันทึกซ้ำ บันทึกเฉพาะข้อที่ยังไม่ผ่าน/ค่าเปลี่ยน —
    ต้องการให้ข้อใดเป็น 0 ต้องบันทึก 0 (`POST /sub-results/upsert` เก็บเลข 0 ไว้ ไม่แปลงเป็นค่าว่าง) — ไม่ยกยอดข้ามปีงบ และไม่ยกยอดย้อนหลัง
  - เดือนที่ไม่มีข้อใดบันทึกเลย = null (ห้ามเป็น 0 และห้ามยกยอดทั้งเดือน — ไม่งั้นเดือนในอนาคตมีค่าทั้งหมดและ "เดือนล่าสุด" ผิด) / นับเฉพาะข้อย่อย is_active = 1
    / ค่าที่ไม่ใช่ตัวเลขไม่นับเป็นผลงาน
  - avg_target = เฉลี่ยเป้าหมายของข้อย่อยที่มีเป้าหมาย (เป้าหมายที่บันทึกเดือน ต.ค. → ไม่มีใช้ `kpi_sub_indicators.target_percentage`
    เหมือนที่ modal แสดง) — sub_count = จำนวนข้อย่อยที่เปิดใช้งาน
  - Frontend `getSubMonthlyAggregates()` (แถว "ผลงานรวมรายเดือน" ท้ายตาราง + การ์ดสรุป `getSubModalAverage()` ใน modal) ใช้ตรรกะเดียวกัน — Test: `api/tests/sub-average.test.js`, `dashboard.spec.ts`
- Dashboard main row: merge sub summary → override target_value + monthly + last_actual
  - `_mainOriginal` เก็บ raw values ก่อน override
  - `_fromSubSummary` flag = true เมื่อถูก override
  - **Edit mode ต้องคืน raw values** ก่อน snapshot `_original` — ไม่งั้น save จะเจอ "no changes"
    เพราะ `applySubSummaryToKpiData` override ค่า user's edit กลับเป็น AVG
  - `applySubSummaryToKpiData()` early-return ถ้า `isEditing === true`
  - ออกจากโหมด edit + save success → call `applySubSummaryToKpiData()` ใหม่เพื่อแสดง AVG
- Modal บันทึกผลย่อย: ตาราง 12 เดือน (ไม่ใช้ dropdown) + คอลัมน์ ผลงาน + %
- **นำเข้า Excel ใน modal บันทึกผลย่อย (12 ต.ค. 2569):** ปุ่ม "แบบฟอร์ม Excel" (`downloadSubExcelTemplate()`) / "นำเข้า Excel" เฉพาะ `subEditMode`
  (`onSubExcelFileSelected()` → `importSubAoa()`) — ตรรกะเป็นฟังก์ชันล้วนใน `frontend/src/app/shared/kpi-sub-excel.ts` (`buildSubTemplateAoa`,
  `parseSubImportAoa`, `planSubImport`, `applySubChanges`) — หลักการเดียวกับการนำเข้าของตารางหลัก: **เติมค่าลง `subResultList` เท่านั้น ไม่เรียก API เอง**
  ผู้ใช้กด "บันทึกทั้งหมด" ผ่าน `saveSubResults()` เดิม (การล็อคตรวจที่ `/sub-results/upsert`) — จับคู่แถวด้วย `sub_indicator_id`, แถวที่ hospcode/ปีงบ
  ไม่ตรงกับ modal = ไม่นำเข้า (กันไฟล์ของหน่วยบริการอื่นทับ), ช่องว่าง = ไม่เปลี่ยนค่าเดิม, ค่า 0 นำเข้าได้ — Test: `shared/kpi-sub-excel.spec.ts`, `dashboard.spec.ts`
  — ชื่อไฟล์ = `subTemplateFileName(ctx)` (6 พ.ย. 2569): `KPI_ผลงานตัวชี้วัดย่อย_ข้อ<item_no>_<ชื่อตัวชี้วัดหลัก>_ปีงบ<ปี>_<หน่วยบริการ>.xlsx` (ไม่มีเลขข้อ = ไม่ใส่ส่วน "ข้อ")
- `formatNum()` helper: จำนวนเต็มไม่มีทศนิยม (70), มีเศษ 2 ตำแหน่ง (70.50)

### ตัวชี้วัด 3 ระดับ: หลัก 1 → ย่อย 1.1 → กิจกรรม 1.1.1 (เพิ่ม 18 ต.ค. 2569)
- ต่อจากของเดิม: หลัก = `kpi_indicators`, ย่อย = `kpi_sub_indicators`, **กิจกรรม** = ตารางใหม่ `kpi_sub_activities` (FK → ข้อย่อย CASCADE,
  `value_type` ENUM('number','check'), `item_no`) + ผลงาน `kpi_activity_results` (โครงเดียวกับ `kpi_sub_results`, UNIQUE activity+year+hospcode+month,
  แบบ check เก็บ `'1'`/`'0'`) — สร้างด้วย `CREATE TABLE IF NOT EXISTS` ใน server.js (ไม่ต้องเพิ่มใน `schema.sql`)
- โหมดคำนวณ **ค่าตั้งต้น = พฤติกรรมเดิมทุกประการ**: `kpi_indicators.sub_rollup_mode` ('auto' = หลักคำนวณจากข้อย่อย / 'manual' = กรอกเอง ข้อย่อยแสดงประกอบ),
  `kpi_sub_indicators.rollup_mode` ('manual' = กรอกเอง / 'auto' = คำนวณจากกิจกรรม — auto ที่ยังไม่มีกิจกรรมเปิดใช้งาน = ใช้ค่าที่กรอกเอง), `item_no` VARCHAR(20)
  ทั้ง 3 ระดับ (ว่าง = `itemNumber()` สร้างจากเลขแม่ + ลำดับ) — `/indicators` และ `/sub-indicators` POST/PUT ผ่าน `saveHierarchyFields()` **อัปเดตเฉพาะเมื่อส่งฟิลด์มา**
  (ผู้เรียกเดิม เช่น KHD sync/นำเข้า ไม่เปลี่ยนค่า)
- การคำนวณ: `api/kpi-rollup.js` = `frontend/src/app/shared/kpi-rollup.ts` (**2 สำเนาต้องตรงกัน** + fixture ร่วม `api/tests/fixtures/rollup-cases.json` =
  `shared/kpi-rollup.cases.json` jest บังคับตรงกัน) — `rollupMonthly()` กติกาเดียวกับข้อย่อย→หลัก (ยกยอด, ÷ จำนวนทั้งหมด, เดือนว่าง = null), `activityValue()` check = 100/0
  - Backend: `loadEffectiveSubMonthly()` (ค่ารายเดือนที่มีผลของแต่ละข้อย่อย) ใช้ร่วม `loadSubAggregates()` และคอลัมน์รายข้อของ Export (`loadSubExportMonthMap()`
    ใน `performKpiExport`/`checkKpiChanges` — ข้อกรอกเองส่งข้อความเดิมทุกตัวอักษร กันตาราง export เห็นว่า "เปลี่ยน") — **ห้ามอ่าน `kpi_sub_results` ตรงเพื่อคำนวณผลงานหลักอีก**
  - `loadSubAggregates()` คืน `sub_rollup_mode` — Export merge และ `applySubSummaryToKpiData()` **ข้ามตัวชี้วัดหลักแบบ 'manual'**
- Endpoints: `/sub-activities` CRUD (`requireAction('kpi-manage', add|edit)`, DELETE = `isSuperAdmin` + บล็อคถ้ามีผลงาน), `GET /hierarchy-results`
  (โครงสร้าง+ผลงาน 1 แถว, ตรวจขอบเขตหน่วยบริการ `canAccessHospcode()`), `POST /hierarchy-results/save` (transaction: ขอบเขตหน่วยบริการ, ปิดการคีย์ของระบบ
  `getDataEntryLockState()` สำหรับ role ที่ไม่ใช่ admin, dept ตัวเองสำหรับ user, ล็อคจากการอนุมัติ, สิทธิ์ `can_edit_actual/target`, **ห้ามกรอกข้อย่อยที่คำนวณจากกิจกรรม**
  — `/sub-results/upsert` เดิมก็ปฏิเสธข้อนั้นด้วย) — cascade อนุมัติ/ส่งกลับ/ปลดล็อค/อุทธรณ์/ปลดล็อคทั้งปี, bulk delete 2 จุด และ delete guard ของ `/indicators/:id` ครอบคลุมกิจกรรมแล้ว
- Frontend: kpi-manage (เลขข้อ + โหมดหลักใน modal ตัวชี้วัด, โหมด/เลขข้อในฟอร์มข้อย่อย, modal กิจกรรม `openActModal()`) — dashboard ตาราง desktop: ปุ่ม ▶ ใน col-3
  (`toggleHier()` โหลดแบบ lazy ต่อ indicator|hospcode|ปีงบ) แถวลูกเรียงใต้แถวหลัก (`hierRows()`), **rowspan ของหมวดหมู่หลักต้องรวมแถวลูก** (`hierRowSpan(all, i)`),
  แก้ไขเฉพาะระดับกรอกเอง (`canEditHierRow()`), บันทึกด้วยปุ่ม "บันทึก" เดิม (`saveKpiData()` รวม `collectHierChanges()` ในหน้ายืนยัน → `saveHierChanges()` ก่อนแถวหลัก)
  — ตรรกะแถวลูกเป็นฟังก์ชันล้วน `buildHierRows()`/`recomputeHierRows()` (export จาก dashboard.ts) — หน้าต่างบันทึกผลงานย่อยเดิม: ข้อ auto อ่านอย่างเดียว ค่ามาจากกิจกรรม
- **กราฟ/รายงาน (`kpi_summary`) อ่านผลงานจากข้อย่อย/กิจกรรมด้วย** (18 ต.ค. 2569): `mergeSubIntoSummary()` นำค่ารายเดือน/เป้าหมายจาก `loadSubAggregates()`
  ทับช่องที่ข้อย่อยมีค่า (ช่องที่ไม่มีคงค่าจาก `kpi_results` — กติกาเดียวกับ `applySubSummaryToKpiData()` หน้าบันทึกผลงาน) และสร้างแถวให้คู่ที่ไม่มีใน `kpi_results`
  (สถานะ/ล็อคจากผลงานย่อย/กิจกรรม) เฉพาะหลักแบบ auto — เรียกใน `refreshSummaryPairs()` (ก่อน `recomputeSummaryLastActual()`) และ `/refresh-summary/batch`
  (`/refresh-summary/prepare` รวมตัวชี้วัดที่มีผลงานเฉพาะข้อย่อย/กิจกรรม) — บันทึกผลงานข้อย่อย/กิจกรรม (`/hierarchy-results/save`, `/sub-results/upsert`)
  เรียก `refreshSummaryAfterSubSave()` (refresh เฉพาะตัวชี้วัด×ปีงบ แบบ fire-and-forget) — `/dashboard-stats` นับกลุ่มงานที่บันทึก + คู่รอตรวจสอบจากข้อย่อย/กิจกรรมด้วย
  (เดิมคำนวณ `recordedCount` รวมข้อย่อยแล้วแต่ส่งค่าจาก kpi_results — แก้แล้ว)
- **ต้นไม้หลายระดับ (20 ต.ค. 2569 — หลัก 1 → ย่อย 1.1 → ย่อยระดับ 2 1.1.1 → กิจกรรม 1.1.1.1):** `kpi_sub_indicators.parent_sub_id` (FK ตัวเอง CASCADE)
  — **ทุกข้อย่อยทุกระดับเก็บ `indicator_id` ของตัวชี้วัดหลัก** (การอนุมัติ/ล็อค/ลบ/สถิติที่ JOIN `si.indicator_id` จึงครอบคลุมทุกระดับ — ห้ามเปลี่ยน)
  ระดับ: หลัก = 1, ย่อยบนสุด = 2, ลูก = พ่อ + 1, กิจกรรม = ระดับข้อแม่ + 1 — สูงสุด `system_settings.kpi_hierarchy_max_levels` (ค่าตั้งต้น 4, 3–6, หน้าตั้งค่าระบบ)
  ข้อย่อยใหม่ ≤ max − 1, กิจกรรม ≤ max (`POST /sub-indicators` ตรวจข้อแม่ต่างตัวชี้วัด/เกินระดับ → 400; PUT ไม่เปลี่ยนข้อแม่)
  - คำนวณ: `rollupTree(nodes, values)` + `isRolledNode()` ใน `kpi-rollup` (2 สำเนา + fixture `tree`) — "คำนวณจากระดับล่าง" = auto และมีลูกที่เปิดใช้งาน (ข้อย่อยลูก + กิจกรรม
    รวมกัน, กันวนลูป) ใช้ทุกจุดแทนกฎ "มีกิจกรรม" เดิม: `rolledSubIds()` (save guard + `/sub-results/upsert`), `loadEffectiveSubMonthly()`, export calc_mode
    — ข้อที่ข้อแม่ปิดใช้งาน = ซ่อนทั้งกิ่ง (`activeSubTree()`) — **ตัวชี้วัดหลัก/`avg_target`/`sub_count`/คอลัมน์รายข้อ `use_sub_indicator_export` ใช้เฉพาะข้อย่อยระดับบนสุด**
  - เลขข้อ: ลูกที่เป็นข้อย่อยได้ลำดับ 1..n ก่อน แล้วกิจกรรมต่อลำดับ (n+1…) — `shared/sub-tree.ts` `orderSubTree()` (kpi-manage + หน้าต่างบันทึกผลงานย่อย), `buildHierRows()` (dashboard)
  - `DELETE /sub-indicators/:id` ปฏิเสธถ้าข้อนี้/ข้อลูก/กิจกรรมใต้ลงไปมีผลงาน (เดิม CASCADE ลบผลงานเงียบๆ)
  - `_items`: PK (hospcode, byear, **item_kind**, item_id), `item_level` = ระดับจริง — `ensureItemsTable()` ย้ายตารางเดิม (backfill item_kind จาก item_level 3 = activity)
  - Test: `api/tests/hierarchy-tree.test.js`, `kpi-rollup.test.js` (tree), `shared/sub-tree.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`
- นอกขอบเขต: `weight` ยังไม่ใช้คำนวณ, มุมมองการ์ดมือถือ (ใช้หน้าต่างบันทึกผลงานย่อยเดิม)
- ทดสอบหน้าจอ (18 ต.ค. 2569): backend ชุดที่ 2 พอร์ต 3710 ชี้ `khups_kpi_test_db` + บล็อกการเชื่อมต่อออกนอกเครื่อง (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง)
  + Playwright เปลี่ยนคำขอ :3700 → :3710 — ⚠️ อย่ารัน `npm test` ระหว่างทดสอบหน้าจอ: `cleanupTestUsers()` ลบผู้ใช้ `test_*` ทุกคนในฐานทดสอบ (รวมบัญชี `test_e2e_*`)
- Test: `api/tests/hierarchy.test.js`, `api/tests/kpi-rollup.test.js`, `shared/kpi-rollup.spec.ts`, `dashboard.spec.ts`, `kpi-manage.spec.ts`

### อนุมัติผู้สมัครใหม่อัตโนมัติ + ส่งผู้ใช้ใหม่ขึ้น KHD (13 พ.ย. 2569 — ผู้ใช้เลือก: ทุกบทบาท + แจ้ง super_admin, เวลา = หลังลงทะเบียน, ส่ง KHD ทั้งทันทีและตามรอบ)
- ตาราง `user_registrations` (user_id PK, registered_at, source, auto_approved_at) + `user_khd_sync` (user_id PK, synced_at, last_error, attempts) — **ไม่เพิ่มคอลัมน์ใน users**
  (Users Data Sync จะ ALTER ADD COLUMN ตาราง users ของ KHD ตาม) | บันทึกเวลาลงทะเบียน: `/register` (self_register) และ POST /users ที่รออนุมัติ (admin_created)
  — **ผู้ที่รออนุมัติอยู่ก่อนไม่มีแถว = ไม่ถูกอนุมัติอัตโนมัติ** (ผู้ใช้: "เช็คเวลาเฉพาะเมื่อมีการลงทะเบียนมาใหม่")
- ตั้งค่า system_settings `user_auto_approve_enabled/_delay_min` (1–10080 นาที), `user_khd_sync_on_approve`, `user_khd_sync_schedule_enabled/_time` — `GET|PUT /user-approval/settings`,
  `POST /user-approval/run { task: approve|sync }` (isSuperAdmin, path ไม่อยู่ใต้ /users) | UI `shared/user-approval-settings-card.ts` ในหน้าตั้งค่าระบบ
- `jobs/user-approval.js` ตรวจทุก 30 วินาที: อนุมัติ (approved_by NULL, log `AUTO_APPROVE_USER`, LINE/อีเมลถึงผู้สมัครเหมือนกดเอง, notifications + notifyAdmins ถึง super_admin)
  แล้วส่งขึ้น KHD ทันทีถ้าเปิด | **ช่องทางแจ้ง super_admin (14 พ.ย. 2569):** `user_approval_notify` / `user_khd_sync_notify` (JSON inapp/email/telegram/line [+ failedOnly]) — `notifyChannels()`:
  inapp = notifications ทุก super_admin, ช่องอื่น = `notifyAdmins(…, { email, telegram, line })` | ค่าตั้งต้น อนุมัติ = ทุกช่อง, ส่ง KHD = ในระบบเฉพาะเมื่อไม่สำเร็จ | PUT ส่งบางช่อง = รวมกับค่าเดิม | ส่งรายวัน (`isSyncDue` ช่วง 2 นาที) = ผู้ใช้ใหม่ที่อนุมัติแล้วและยังส่งไม่สำเร็จ (attempts < 20) | PUT /users/:id/approve + POST /users (อนุมัติแล้ว) → `syncAfterApprove()`
- Test: `api/tests/user-auto-approve.test.js` (mock syncUsersToKhd + core/notify — ฐานทดสอบมีโทเคนจริง), `shared/user-approval-settings-card.spec.ts`

### วันที่ลงทะเบียน / วันที่อนุมัติของผู้ใช้ (15 ธ.ค. 2569 — ผู้ใช้เลือก: เพิ่มคอลัมน์ใน users, ไม่มีหลักฐาน = "ไม่มีข้อมูล", Sync กรองช่วงวันที่ + เลือกตามผลกรอง, กราฟรายเดือน + ระยะเวลารออนุมัติ + คอลัมน์ในรายชื่อเจาะลึก)
- `users.registered_at` / `users.approved_at` DATETIME NULL (เวลาไทย) — เขียนที่ POST /register (registered_at), POST /users (registered_at + approved_at เมื่อ super_admin สร้างแบบอนุมัติทันที), `approveUser()` (approved_at — กดอนุมัติ/อนุมัติอัตโนมัติ) — **ช่องทางใหม่ที่สร้าง/อนุมัติผู้ใช้ต้องเขียน 2 คอลัมน์นี้ด้วย**
- ผู้ใช้เดิม: `services/user-dates.js` `backfillUserDates()` ใน migration (เฉพาะช่องว่าง รันซ้ำได้) จากหลักฐานจริงเท่านั้น — user_registrations, system_logs (INSERT / APPROVE_USER / AUTO_APPROVE_USER ที่ชื่อผู้ใช้ใน new_value ตรง — กันรหัสผู้ใช้ถูกใช้ซ้ำ), สร้างพร้อมอนุมัติ (actor = approved_by ไม่มี log อนุมัติ) — **ห้ามเดาวันที่** (ฐานจริง 15 ธ.ค. 2569: 52 คน มีหลักฐานแค่ 1–2 คน)
- GET /users คืน `DATE_FORMAT(…'%Y-%m-%d %H:%i:%s')` | GET /users/stats `?date_field=registered|approved&date_from&date_to` (`parseUserDateFilter`/`userDateClause` รวมวันปลาย ไม่มีวันที่ = ไม่ผ่าน) มีผลกับ summary/byX + `monthly` (ในกลุ่มที่กรอง) + `wait` (`waitStats` — สร้างพร้อมอนุมัติ = instant ไม่นับค่าเฉลี่ย) + `dateCoverage` (ไม่ขึ้นกับตัวกรอง)
- หน้าจอ: `shared/user-dates.ts` (`inUserDateRange` ความหมายเดียวกับ backend — รายชื่อเจาะลึก `drillUsers` กรองด้วย `appliedStatsDate` ให้ตรงกับการ์ด, ค่า ISO จาก sync-compare แปลงเป็นเวลาไทย) | แท็บสถิติ `#stats-date-filter` `#stats-monthly` (`monthlyBars` คำนวณตอนโหลด) `#stats-wait` | Data Synchronization `#sync-date-filter` → `reselectSyncByDate()` เลือกเฉพาะ different/local_only ในช่วง
- ⚠️ 2 คอลัมน์ใหม่ถูก ALTER ADD ใน users ของ KHD ตอน Sync (ผู้ใช้รับทราบ — ไม่ต้องการให้ตั้ง "ไม่ต้อง sync" ในแท็บ Mapping) และผู้ใช้ที่มีวันที่จะขึ้น "ต่างกัน" จนกว่าจะ Sync | Test: `api/tests/user-dates.test.js`, `shared/user-dates.spec.ts`, `user-management.spec.ts`

### Users Data Sync (Local ↔ KHD)
- `GET /users/sync-compare` — เทียบ 4 สถานะ (matched/different/local_only/khd_only) — แต่ละ user ใน `different[]`
  แนบ `_diff: [{field, khd_field?, local_value, khd_value}]` (เก็บทุก field ที่ต่างกันจริง ไม่ break ที่ตัวแรก)
  พร้อม `sync_config: {exclude, mapping}` บอก context ว่ากำลังใช้ config ไหนอยู่
- `POST /users/sync-to-khd` — UPSERT batch 100 rows (สร้างตารางใน KHD อัตโนมัติถ้ายังไม่มี — เฉพาะทิศทาง
  Local→KHD คอลัมน์ที่ Local มีแต่ KHD ไม่มี ยังคง auto-ALTER ADD COLUMN เหมือนเดิม) — เขียนลงคอลัมน์ปลายทางตาม
  mapping ที่ตั้งไว้ (ถ้ามี) แทนชื่อคอลัมน์เดิม
- `GET /users/structure-compare` (super_admin) — `SHOW COLUMNS FROM users` เทียบ local vs KHD เฉพาะตาราง
  `users` (ใช้ helper `diffTableColumns()` ร่วมกับ `/db-compare`) — **รายงานอย่างเดียว ไม่แก้โครงสร้าง KHD
  อัตโนมัติ** เพราะ KHD.users ถูกใช้ร่วมกับระบบอื่นจริง (พบว่ามี user มากกว่า Local หลายเท่า)
- `GET /users/sync-mapping` + `PUT /users/sync-mapping` (super_admin) — ตั้งค่า column mapping (local field ↔
  KHD field ที่ชื่อไม่ตรงกัน) + exclude list (คอลัมน์ที่ไม่ต้อง sync/เทียบเลย) เก็บใน `system_settings` keys
  `users_sync_field_mapping` (JSON object) + `users_sync_exclude_columns` (JSON array) — default exclude
  seed คอลัมน์ session/tracking ที่เปลี่ยนตลอดเวลา (`last_seen_at`, `active_session_id`, `session_started_at`,
  `last_seen_ip`, `last_seen_ua`, `kicked_by_ip`, `kicked_by_ua`, `kicked_at`, `temp_password`,
  `temp_password_expiry`, `must_change_password`) กันขึ้น "ต่างกัน" ปลอมๆ บัง diff จริงของ role/cid — mapping
  default ว่าง (ไม่ pre-seed `cid→cid_hash` แม้จะรู้ว่าน่าจะถูก ให้ super_admin ยืนยันเองหลังดูรายงานโครงสร้าง)
  - **⚠️ ต้องประกาศ route ตรงตัว (`/users/sync-mapping`) ก่อน `/users/:id` เสมอ** — Express จับ path ตามลำดับ
    ประกาศ ถ้าวางหลัง wildcard route จะโดน `/users/:id` ดักจับ "sync-mapping" เป็นค่า `:id` ไปเงียบๆ (เจอบั๊กนี้
    จริงตอนพัฒนา แก้โดยย้าย `PUT /users/sync-mapping` มาก่อน `PUT /users/:id`)
  - `system_settings.setting_value` widen จาก `VARCHAR(255)` → `TEXT` แล้ว (migration auto-run) เพราะ JSON ของ
    exclude list เกือบเต็ม 255 ตัวอักษรตั้งแต่ default
- Log: `USERS_SYNC_TO_KHD`, `USERS_SYNC_MAPPING_UPDATE` ใน system_logs
- UI: ปุ่ม "Data Synchronization" ใน user-management (เฉพาะ super_admin) → modal 3 แท็บ (ใช้ `[hidden]` ไม่ใช่
  `*ngIf` กันโหลดซ้ำ): **เปรียบเทียบข้อมูล** (ตารางเดิม + แถวขยายดู field diff รายคนได้), **ตรวจสอบโครงสร้าง
  ตาราง** (ปุ่มเทียบ SHOW COLUMNS + diff chip list สไตล์เดียวกับ `db-compare.html`), **ตั้งค่า Mapping** (ตาราง
  input ชื่อคอลัมน์ปลายทาง + checkbox exclude ต่อคอลัมน์)

### Export KPI Tables
- Endpoint: `POST /export-kpi-tables` — สร้าง/อัปเดตตาราง MySQL แยกรายตัวชี้วัด
- **Export 3 ระดับ — ตาราง `<table_process>_items` (18 ต.ค. 2569):** เปิดรายตัวชี้วัดด้วย `kpi_indicators.export_items` (ค่าตั้งต้น 0, checkbox ใน modal
  kpi-manage ผ่าน `saveHierarchyFields()`) — 1 แถว = หน่วยบริการ × ปีงบ × ข้อย่อย (item_level 2) หรือกิจกรรม (3), PK (hospcode, byear, item_level, item_id)
  คอลัมน์ item_no/parent_no/item_name/value_type ('sub'|'number'|'check')/calc_mode/target/result/m10…m09 — `buildItemExportRows()` ใช้
  `loadSubExportMonthMap()` (ข้อ auto = จากกิจกรรม) กิจกรรมทำแล้ว/ยังไม่ทำ = 100/0, เลขข้อ `kpiRollup.itemNumber()` (สำเนาเดียวกับ frontend + fixture ร่วม)
  — `writeItemsTable()` เทียบเนื้อหา (`diffItemsTable()`) UPSERT เฉพาะที่เปลี่ยน + **ลบแถวของรายการที่ปิด/ลบแล้ว (เฉพาะปีงบที่ส่งออก)** —
  สร้างตารางด้วย `ensureItemsTable()` **ก่อน** `beginTransaction` (DDL commit เอง) — `checkKpiChanges` นับการเปลี่ยนแปลงของตารางนี้ด้วย (status has_changes)
  — **ตารางหลักไม่เปลี่ยนคอลัมน์ และ `_items` ไม่เข้า Sync to KHD** (preview/sync ใช้เฉพาะชื่อ table_process — ผู้ใช้เลือกเก็บในระบบเท่านั้น)
  — table_process ยาวเกิน 58 ตัวอักษร = ข้าม (แจ้งเหตุผลใน `items.skipped`) — Test: `api/tests/export-items.test.js`, `export-kpi.spec.ts`
- Core function: `performKpiExport(year_bh, indicator_ids, userId)` — ใช้ร่วมกับ scheduler
- **Prefilter (3 sources):** สร้างเฉพาะ indicator ที่มีข้อมูลใน source ใดsource หนึ่ง:
  1. `kpi_results` (target_value หรือ actual_value)
  2. `kpi_sub_results` (ผ่าน `kpi_sub_indicators.indicator_id` JOIN)
  3. `form_<table_process>` (year_bh ตรง + indicator_id ตรง OR NULL)
- Content-based diff: เปรียบเทียบค่าเดิมในตาราง export ทีละคอลัมน์ (ไม่ใช้ timestamp)
- `result` = **ค่าเดือนล่าสุดที่คีย์** (ไม่ใช่ SUM) — เหมือน `kpi_summary.last_actual`
- ตารางมีคอลัมน์เดือน (m10-m09) เสมอ + form fields ถ้ามี (ไม่แยก hasForm)
- `emptyToNull()` แปลง `''` → `null` ก่อน INSERT (ป้องกัน DECIMAL error)
- **Build dataMap จาก kpi_results — แปลง '' → null ทันที** กัน block merge sub_results (string `''` ไม่ใช่ null/undefined)
- **Merge sub_results AVG เข้า dataMap** — เฉพาะ slot ที่ kpi_results ยังไม่มีค่า (รวมกรณี `''`):
  ```js
  if ((cur === undefined || cur === null || cur === '') && subRow[m] !== null) entry[m] = fmtNum(subRow[m]);
  ```
- **Form schema lookup** — `ORDER BY is_active DESC, id DESC LIMIT 1` (รับ inactive schema ด้วย)
- **Fallback infer fields:** ถ้าไม่มี schema เลย แต่ตาราง form_* มีอยู่ → SHOW COLUMNS แล้ว infer fields (ตัด standard columns)
- **Dynamic data fetch:** `WHERE year_bh = ? AND (indicator_id = ? OR indicator_id IS NULL)` + `ORDER BY hospcode, month_bh ASC` (latest wins)
- Hospcode normalize: `String(hc).trim()` ทุกจุด (กัน whitespace/type mismatch)
- Card counters นับตาม unique `table_process` (dedupe)
- **`hasActualData`**: hospcode ต้องมีเดือนใด ๆ ที่ `actual_value` ไม่ว่าง (รวม `'0'` ถือว่าใช่) หรือมี dynamic form data — target อย่างเดียวไม่พอ
- **`checkKpiChanges` ใช้ logic ตรงกับ `performKpiExport`** — `sameValue()` numeric-aware + result=last actual + hasActualResult filter
  - แก้แล้ว: รวม sub_results AVG, รับ '' → null, รับ '0' valid

### Export Diagnostics
- `GET /admin/export-debug?year_bh=&indicator_id=&hospcode=` (super_admin) — ดู source ทั้งหมด:
  - indicator info, sub_indicators list, orphan_sub_indicators (indicator_id IS NULL)
  - kpi_sub_results_summary group by sub_indicator_id (เห็น belongs_to_table — ตัวชี้วัดที่ sub link)
  - kpi_results rows, kpi_sub_results rows, form_table rows + columns, schemas + active_fields, export_table existing rows
- รับ `?table_process=` แทน indicator_id ได้ (ค้นหา id จาก table_process)

### Online Users Tracking (Realtime)
- ตาราง `users` เพิ่ม 3 คอลัมน์: `last_seen_at` DATETIME + `last_seen_ip` VARCHAR(64) + `last_seen_ua` VARCHAR(255) + index `idx_last_seen_at`
- `authenticateToken` middleware: อัปเดต `last_seen_at = NOW()` + ip + ua ทุก request
  - **Throttle 1 ครั้ง/นาที/user** ผ่าน `_lastSeenCache` Map (กัน DB overload)
- Endpoint `GET /online-users?window=N` (isSuperAdmin + สิทธิ์หน้า online-users — ฐานจริงเปิดให้ admin_hos/admin_sso/admin_cup) — filter `last_seen_at >= NOW() - INTERVAL N MINUTE` (1-1440 นาที)
  — **ขอบเขตตามผู้เรียก (1 ธ.ค. 2569)** `services/online-users.js` `onlineUsersScope(user)`: ROLE_SCOPE_HOSPCODE = หน่วยบริการตน, ROLE_SCOPE_DISTRICT = อำเภอตน (h.distid), ROLE_SCOPE_OWN_DEPT = `u.dept_id IN deptIdsOf()` (รวมกันได้), super_admin = ทั้งหมด, ข้อมูลขอบเขตไม่ครบ = `1 = 0` — คืน `stats.scope` (ข้อความ `#online-scope` ในหน้า) ⚠️ เดิมคืนผู้ใช้ทั้งจังหวัด + IP | Test: `api/tests/online-users-scope.test.js`
- UI `/online-users` — auto-refresh 5-60s, filter role + time window, สถานะ dot สีตาม idle_seconds (<60/<300/<900/>900)
- Parse user-agent ฝั่ง frontend (Windows/Android/iOS/macOS/Linux × Edge/Chrome/Firefox/Safari)

### Role × Page Access (Dynamic — Super Admin ตั้งค่าได้)
- หน้า `/role-page-access` (sidebar: "สิทธิ์การเข้าถึงหน้า", super_admin เท่านั้น เสมอ ไม่ผ่านระบบนี้เอง กันปิดสิทธิ์ตัวเอง) —
  Super Admin เปิด/ปิดการเข้าถึงแต่ละหน้าของระบบ แยกตาม role ได้ทั้ง 8 role (ไม่รวม super_admin ซึ่งเข้าได้ทุกหน้าเสมอ)
- ตาราง `role_page_access` (role, page_key, is_enabled) UNIQUE(role, page_key) — auto-seed ตอน startup ให้ตรงกับ
  พฤติกรรม route guard/middleware **เดิม** เป๊ะ (ไม่เปลี่ยนพฤติกรรมจนกว่า super_admin จะแก้เอง)
- `pageKey` ต้องตรงกับ `route.data['pageKey']` ใน `app.routes.ts` เสมอ (21 หน้า: dashboard, charts, notifications, sop,
  feedback, help, changelog, users, kpi-manage, kpi-setup, audit-logs, kpi-manager, settings, announcements,
  online-users, backup-manager, kpi-audit-digest, error-logs, sso-logs, kpi-results-manage, work-center)
- **Backend enforcement** (`api/server.js`):
  - `PAGE_ACCESS_RULES` (exact/regex/prefix ผสมกัน) + `resolvePageKeyFromPath(method, path)` → เช็คใน
    `authenticateToken` กลาง (ก่อน session check) + OR เพิ่มใน `isAdmin`/`isAnyAdmin`/`isSuperAdmin` (ให้ role ที่ถูก
    เปิดสิทธิ์เพิ่มผ่านหน้านี้ ผ่าน middleware เดิมได้จริง ไม่ใช่แค่ผ่าน authenticateToken แล้วโดน middleware เดิมเตะออก)
  - **ห้าม map ด้วย prefix กว้างๆ กับ endpoint ที่มี authorization หลายระดับปนกันใต้ path เดียวกัน** (over-grant risk) —
    เช่น `/users` มีทั้ง isAnyAdmin (จัดการทั่วไป) + isAdmin (approve/reject) + isSuperAdmin (permissions/sync-to-khd)
    ปนกัน, `/indicators`+`/departments`+`/hospitals`+... มีทั้ง GET เปิดให้ทุก role (dropdown ใช้ร่วมทั้งระบบ) และ
    POST/PUT/DELETE ที่ isSuperAdmin — ต้องใช้ exact/regex เฉพาะจุด ดู comment เหนือ `PAGE_ACCESS_RULES` ในโค้ดก่อนเพิ่ม
    endpoint ใหม่เข้ากลุ่มเดิมเสมอ
  - **ข้อจำกัดที่ตั้งใจ (ไม่ครอบคลุมทั้งหน้า):** pageKey `kpi-manage` ผ่าน `PAGE_ACCESS_RULES` ครอบคลุมเฉพาะ
    `/bulk-add-kpi*` (isAdmin เดิม) — endpoint แก้ไข/ลบตัวชี้วัด/หมวดหมู่/หน่วยงาน/หน่วยบริการ **ไม่ได้ map ใน
    `PAGE_ACCESS_RULES` เลย** (`resolvePageKeyFromPath` คืน `null`) แต่ POST/PUT (add/edit) ของกลุ่มนี้ถูกคุมแยกโดย
    `requireAction('kpi-manage', 'add'|'edit')` แทนที่ `isSuperAdmin` เดิมตรงๆ (ดูระบบ Role × Action Access ด้านล่าง
    — เป็นเช็คอิสระ ไม่ผูกกับ hasPageAccess) DELETE ทุกตัวยังคง hardcode `isSuperAdmin` เสมอ, Form Builder
    (`/form-schemas` POST/DELETE, GET all-indicators) ก็ยังคง hardcode `isSuperAdmin` เสมอเช่นกัน (ตรงกับที่
    `kpi-manage.html` ซ่อนปุ่มนี้จาก admin_ssj ด้วย `*ngIf="isSuperAdmin"` อยู่แล้ว) — pageKey `users` ผ่าน
    `PAGE_ACCESS_RULES` ครอบคลุม endpoint GET (list/stats/pending-count) **และ** POST/PUT (add/edit ผู้ใช้ทั่วไป,
    เพราะ prefix rule `/users` กว้างครอบคลุมทุก method) — แต่ POST/PUT เหล่านั้นเปลี่ยนมาใช้
    `requireAction('users','add'|'edit')` แทน `isAnyAdmin` เดิมแล้ว ทำให้ต้องผ่าน **สองชั้น**: มี page access
    `users` (จาก authenticateToken กลาง) **และ** มี action access `add`/`edit` (จาก middleware บน endpoint เอง) —
    approve/reject/toggle-active/basic (isAdmin เดิม) และ bulk-toggle-active/permissions/sync-compare/sync-to-khd
    (isSuperAdmin เดิม) ไม่รวมอยู่ในระบบ action ใหม่เลย (ยัง hardcode ตามเดิมเสมอ — เป็น action คนละระดับ ไม่ใช่แค่
    "เพิ่ม/แก้ไขข้อมูลทั่วไป") แต่ยังคงต้องมี page access `users` อยู่ดี (ผ่าน prefix rule เดิม)
  - Endpoint ที่เปิดให้ทุก role ใช้ร่วมกันข้ามหน้า (เช่น `/users/change-password`, `/notifications/unread-count`,
    `/notifications/pending-kpi`) ถูก exclude ออกจากระบบนี้โดยเจตนา (`pageKey: null` ใน rule หรือไม่มี rule เลย)
  - `_rolePageAccessCache` (Map, role → Set<pageKey>) โหลดตอน startup + reload ทุกครั้งที่ `PUT /role-page-access`
- **Frontend enforcement**: `guards/page-access-guard.ts` เช็ค `route.data['pageKey']` กับ
  `authService.canAccessPage()` — ใช้แทน `adminGuard`/`anyAdminGuard`/`superAdminGuard` เดิมในทุก route ที่ toggle ได้
  (ไฟล์ guard เดิม 2 ไฟล์นี้ถูกลบแล้ว — เหลือแค่ `auth-guard.ts` + `super-admin-guard.ts` ที่ยัง hardcode จริงๆ
  เช่น `/role-page-access` เอง)
  - `AuthService.canAccessPage(pageKey)` อ่านจาก `localStorage['kpi_page_access']` (cache ที่ set โดย
    `saveUser()` ทุกครั้งหลัง login ผ่าน `GET /my-page-access`) — **fail-open** (คืน `true`) ถ้ายังไม่มี cache/pageKey
    ไม่อยู่ใน map เพราะ backend เป็นด่านตัดสินจริงเสมอ ฝั่งนี้แค่กัน navigate แบบ proactive/ซ่อนเมนู
  - Layout sidebar (ทั้ง desktop expanded/collapsed + mobile + profile dropdown) ใช้ `canAccess('pageKey')`
    (wrapper ใน `layout.ts` เรียก `authService.canAccessPage()`) แทนเช็ค role ตรงๆ ทุกจุด
- API: `GET /my-page-access` (ทุก role, คืน `{pageKey: boolean}` ของ role ตัวเอง), `GET /role-page-access` +
  `PUT /role-page-access` (super_admin เท่านั้น, จัดการทั้งเมทริกซ์)
- **⚠️ ห้าม hardcode เช็ค role ตรงๆ ใน `ngOnInit()` ของ component หน้าใหม่เด็ดขาด** (เช่น
  `if (role !== 'super_admin') { ...; router.navigate(['/dashboard']); }`) — ให้ใช้
  `if (!this.authService.canAccessPage('pageKey')) { ... }` แทนเสมอ ต่อให้ route มี `pageAccessGuard` อยู่แล้วก็ตาม
  (เพราะ sub-component ที่ embed อยู่ในหน้าอื่น เช่น `export-kpi`/`env-config` ไม่ได้ผ่าน route guard ของตัวเอง
  ต้องเช็คเองด้วย `canAccessPage()` ของ pageKey หน้าแม่) — **พบบั๊กนี้จริงจาก 9 component** (`announcements`,
  `settings`, `online-users`, `kpi-manager`, `kpi-setup`, `audit-log`, `kpi-manage`, `export-kpi`, `env-config`)
  ที่เขียนไว้ตั้งแต่ก่อนมีระบบนี้ — ทำให้ต่อให้ Super Admin เปิดสิทธิ์หน้าให้ role อื่นผ่าน `/role-page-access` แล้ว
  ก็ยังโดนเตะออกอยู่ดีเพราะ component เช็ค hardcode ซ้ำอีกชั้น (แก้ไขและทดสอบยืนยันแล้วว่าใช้งานได้จริงทุกจุด)
- เช่นเดียวกัน **ห้าม hardcode ปุ่ม "เพิ่ม"/"แก้ไข" ไว้เป็นปุ่มที่ไม่มี `*ngIf` ใดๆ เลย** ในหน้าที่ผ่าน route guard
  แบบ all-or-nothing มาก่อน (เช่น `announcements.html` เดิมไม่มี `*ngIf` บนปุ่มเพิ่ม/แก้ไข/ลบเลยสักปุ่ม เพราะพึ่งพา
  การบล็อกทั้งหน้าที่ `ngOnInit` อย่างเดียว) — เมื่อเปิดหน้าให้ role อื่นเข้าถึงได้ ต้องเพิ่ม `*ngIf` ที่ระดับปุ่มด้วย
  เสมอ ไม่ใช่แค่ที่ระดับหน้า (ปุ่ม "ลบ" ต้องเป็น `*ngIf="isSuperAdmin"` เสมอ ไม่มีข้อยกเว้น)

### Role × Action Access (Dynamic — สิทธิ์ "เพิ่ม"/"แก้ไข" ข้อมูล แยกจากสิทธิ์เข้าหน้า)
- ส่วนขยายของ Role × Page Access ด้านบน — คนละมิติ คนละตารางฐานข้อมูล ตั้งใจให้เป็น**เช็คอิสระ ไม่ผูกกับ
  hasPageAccess** เพราะ endpoint เดิมหลายจุด bundle อ่าน+เขียนไว้ใต้ pageKey เดียว (เช่น `/users`) การผูกซ้อนกัน
  จะยุ่งยากเกินจำเป็น — ระบบนี้แค่เพิ่มเงื่อนไข "เขียนได้ไหม" อีกชั้นบน endpoint ที่เป็น POST (add) / PUT (edit)
  เท่านั้น — **DELETE ยังคง hardcode `isSuperAdmin` เสมอทุกจุดตามกติกาเดิมของทั้งระบบ ไม่มีข้อยกเว้น**
  (ปุ่มลบ = super_admin เท่านั้นเสมอ)
- ครอบคลุมแค่ 3 หน้าที่มี CRUD จริงและปลอดภัยพอจะแยกระดับ: `kpi-manage` (indicators/main-indicators/main-yut/
  sub-indicators/departments/hospitals/form-schemas — ไม่รวม Form Builder), `users` (add user + PUT
  แก้ไขข้อมูลผู้ใช้ทั่วไป/reset-password — ไม่รวม approve/reject/permissions/sync), `announcements`
  (add/edit/activate — ไม่รวม send-email)
- **ไม่รวม `dashboard`/`kpi-setup`** — endpoint หลัก (`/update-kpi`) ผ่านแค่ `authenticateToken` (JWT + single
  session + page access) ไม่มี `isXxx`/`requireAction` ต่อท้าย และ dashboard มี per-user permission
  (`can_edit_actual`/`can_edit_target` ในตาราง `users`, เช็คผ่าน `getPermsForUser()`) อยู่แล้วซึ่งเป็นกลไกคนละชั้น
  — ⚠️ เดิม (ก่อน 6 ต.ค. 2569) route นี้ verify JWT เองโดยไม่ผ่าน `authenticateToken` เลย ทำให้ข้ามการตรวจ single
  session (ผู้ใช้ที่ถูกบังคับ logout ยังบันทึกผลงานได้) — แก้แล้ว + มี test `api/tests/session.test.js` คุมไว้
  **ห้าม verify JWT เองใน route ใดอีก ใช้ `authenticateToken` เสมอ**
- ตาราง `role_action_access` (role, page_key, action ENUM('add','edit'), is_enabled) UNIQUE(role, page_key, action)
  — auto-seed ให้ตรงกับ middleware เดิมของแต่ละ endpoint เป๊ะ (ดู `ACTION_ACCESS_DEFAULT_ENABLED` ในโค้ด)
- Backend: `requireAction(pageKey, action)` factory (`role==='super_admin' || hasActionAccess(...)`) ใช้แทนที่
  `isAdmin`/`isAnyAdmin`/`isSuperAdmin` เดิม**ตรงๆ** บน endpoint ที่เลือกไว้ (ไม่ใช่ OR เพิ่มแบบ page access — คือ
  การแทนที่ทั้งหมด) — `_roleActionAccessCache` (Map, role → Map<pageKey, Set<action>>) โหลดตอน startup + reload
  ทุกครั้งที่ `PUT /role-action-access`
- Frontend: `AuthService.canPerformAction(pageKey, action)` อ่านจาก `localStorage['kpi_action_access']` (set โดย
  `saveUser()` ผ่าน `GET /my-action-access`, fail-open เหมือน `canAccessPage()`) — หน้า `kpi-manage`/`users`/
  `announcements` มี `canAddData`/`canEditData` เป็น component property เรียก `canPerformAction()` ใน `ngOnInit`
  ใช้ gate ปุ่ม "เพิ่ม"/"แก้ไข" แทน `isSuperAdmin` เดิม (ปุ่ม "ลบ" ไม่แตะ ยังคง `isSuperAdmin` เสมอ)
- UI จัดการ: ตารางที่ 2 ในหน้า `/role-page-access` เดียวกัน (ไม่แยกหน้า) — แถว = "หน้า — เพิ่ม/แก้ไข" (6 แถว: 3 หน้า
  × 2 action), คอลัมน์ = role — component/service เดียวกัน แค่เพิ่ม method `loadActions()`/`saveActions()` แยกจาก
  `load()`/`save()` เดิม เพราะเป็นคนละ API/ตาราง
- API: `GET /my-action-access` (ทุก role), `GET /role-action-access` + `PUT /role-action-access` (super_admin
  เท่านั้น)

### ขอบเขตแจ้งเตือนในระบบ (local) ตามสิทธิ์ / กลุ่มงาน / หน่วยบริการ (1 ธ.ค. 2569 — ผู้ใช้เลือก: หน่วยงาน = กลุ่มงาน, ตามสิทธิ์ + กลุ่มงาน, อ่านแล้วรายคน, เฉพาะแจ้งเตือนใหม่)
- `services/notification-scope.js` `notificationVisibility(user)` / `notificationReadExpr(user)` / `markNotificationsRead(conn, user, ids)` — ใช้ใน GET `/notifications`, `/notifications/unread-count`, POST `/notifications/mark-read` (routes/review.js)
- `notifications.scope_v` (migration เพิ่มด้วยค่า 0 = แถวเดิมใช้กติกาเดิม แล้วตั้ง DEFAULT 1 → **ทุก INSERT ใหม่ได้กติกาใหม่เอง ไม่ต้องระบุ**) + `notifications.dept_id` + ตาราง `notification_reads` (notification_id, user_id PK, FK CASCADE)
  — user_id มีค่า = เฉพาะคนนั้น (⚠️ เดิม `user_id = ? OR hospcode = ?` → แจ้งเตือนถึงผู้ดูแลที่ใส่ hospcode ไว้ ผู้ใช้ทุกคนในหน่วยบริการนั้นเห็น — ข้อมูลจริง 30 แถว/101 ผู้ใช้)
  — user_id ว่าง + hospcode = ผู้ใช้ของหน่วยบริการนั้น ไม่รวม super_admin, role ใน ROLE_SCOPE_OWN_DEPT ต้อง `dept_id IN deptIdsOf(user)` (dept_id ว่าง = ทุกกลุ่มงาน), ผู้ดูแลระดับพื้นที่ = ทุกกลุ่มงาน | ทั้งคู่ว่าง = ทุกคน
  — **แจ้งเตือนระดับหน่วยบริการใหม่ต้องใส่ `dept_id` = กลุ่มงานของตัวชี้วัด** (approve-kpi, reject-kpi, appeal-approve/reject ทำแล้ว)
  — mark-read เฉพาะแถวที่มองเห็น และ Rejected → Resubmit เฉพาะแถวที่อ่านจริง (เดิมส่ง id ใดก็ได้) | Test: `api/tests/notification-scope.test.js`
- **ประเภทแจ้งเตือน = `NOTIFICATION_TYPES` ใน migrations/index.js** (คำสั่ง MODIFY ENUM ทุกจุดใช้ค่านี้ — เพิ่มประเภทใหม่ต้องเพิ่มที่นี่ + ci schema.sql; ประเภทที่ไม่อยู่ใน ENUM = INSERT ล้มเงียบ)
  — แจ้งเตือนเข้าสู่ระบบ login/login_sso (เดิมไม่เคยถูกบันทึกเพราะไม่อยู่ใน ENUM) บันทึกเป็นอ่านแล้ว เก็บ 10 รายการล่าสุดต่อผู้ใช้ (`LOGIN_NOTIF_KEEP` core/notify.js) | Test: `login-notification.test.js`

### Single Session Enforcement (กัน login ซ้อน)
- ตาราง `users` เพิ่ม 2 คอลัมน์: `active_session_id` VARCHAR(64) + `session_started_at` DATETIME + index `idx_active_session`
- หลักการ: 1 user = 1 active session — login ใหม่ขณะมี session ที่อื่นอยู่จะถูก block (ถ้า last_seen ≤ 5 นาที)
- `POST /login`: ถ้า `active_session_id` + `last_seen_at > NOW() - 5 MIN` → **409 CONCURRENT_LOGIN** + `last_seen_ip` กลับไปแจ้งผู้ใช้
  - ถ้าผ่าน — สร้าง `sessionId = crypto.randomBytes(24).toString('hex')` → บันทึก DB + ใส่ใน JWT payload
- `authenticateToken` (core/auth.js): อ่าน `active_session_id, is_active` ของผู้ใช้ (แคช 2 นาทีใน `_sessionCache`)
  - ไม่พบบัญชี / `is_active = 0` → **401 ACCOUNT_DISABLED** (ทุก token)
  - token มี sessionId แต่ในฐานว่าง (logout / บังคับ logout / session cleanup) → **401 SESSION_ENDED** — ⚠️ แก้ 25 ต.ค. 2569: เดิมปล่อยผ่าน
    ทำให้ token เดิมใช้ได้ต่อจนหมดอายุ 8 ชม. หลัง logout/บังคับ logout และบัญชีที่ถูกปิดใช้งานยังเรียก API ได้ (พบจากการทดสอบทั้งระบบ)
  - ไม่ตรง → **401 SESSION_INVALIDATED** → frontend interceptor force logout + redirect /login
  - JWT เก่าที่ไม่มี sessionId (backward compat) → ข้ามการตรวจ session (แต่ยังตรวจบัญชี) | DB error → ปล่อยผ่าน (กันระบบล่ม)
  - เส้นทางที่เปลี่ยนสถานะบัญชีต้องล้างแคช: toggle-active/ลบผู้ใช้ `_sessionCache.delete(uid)`, bulk-toggle-active `_sessionCache.clear()`
  - ชุดทดสอบ: `makeToken()` ไม่ใส่ sessionId เป็นค่าตั้งต้นแล้ว — ต้องการทดสอบ session ให้ส่ง sessionId คู่กับ `ensureTestUser({ session_id })` (`tests/session-revoke.test.js`)
- `POST /logout`: clear `active_session_id` + delete `_sessionCache.delete(uid)` + log
- `POST /admin/force-logout-user/:userId` (super_admin): บังคับ logout user ใดก็ได้ (กรณีฉุกเฉิน)
- Frontend interceptor: `frontend/src/app/interceptors/session-invalidated.interceptor.ts` — ดักจับ 401 + code SESSION_INVALIDATED → ล้าง localStorage + Swal + redirect
  — SESSION_ENDED / ACCOUNT_DISABLED: ล้าง token เสมอ, แจ้งเตือนเฉพาะเมื่อยังมี token ในเครื่อง (ไม่แจ้งหลังผู้ใช้กดออกเอง) — Test: `session-invalidated.interceptor.spec.ts`
- UI ปุ่ม "บังคับ logout" ใน user-management:
  - `GET /users` SELECT รวม `active_session_id, session_started_at, last_seen_at, last_seen_ip` (ใช้ตัดสินว่าใคร online อยู่)
  - ปุ่ม fa-sign-out-alt สีม่วง (mobile + desktop) — `*ngIf="isSuperAdmin && user.active_session_id"`
  - กดแล้ว confirm dialog แสดง IP + เวลา + เตือน "logout ทันทีเมื่อเรียกใช้งานครั้งถัดไป"
  - log: `admin_force_logout` ใน system_logs

### Report Compare — เทียบตัวชี้วัดกับ KHD (`GET /report-compare`)
- **⚠️ 16 ธ.ค. 2569 (ผู้ใช้สั่ง "เปรียบเทียบให้ตรงกับ KHD ทุกข้อ") — แทนกฎ "เฉพาะ excel" ด้านล่าง:** `YEAR_REPORTS_SQL` ดึง**ทุกรายงานของปีงบทั้ง excel (key_in) และ hdc** (ตัวชี้วัด hdc ของระบบที่ไม่ได้คู่ = missing_remote ตามปกติ, `local_hdc_skipped` = 0, `by_source` นับตามประเภท), apply-khd-table-process ไม่กรอง excel
  — หัวข้อใหม่ `services/khd-fields.js` (ฟังก์ชันล้วน) `compareKhdFields(khd, effectiveIsActive, local)`: `source_match` (reports.data_source ↔ kpi_indicators.data_source), `active_match` (is_active ของปีงบ fy → reports ↔ kpi_indicators_fy.is_active; ตัวที่ไม่อยู่ในปีงบ = null), `code_match` (report_code ↔ kpi_indicators_code) — KHD ไม่มีค่า = null ไม่นับต่าง + summary `source_different/active_different/code_different`
  — `POST /indicators/apply-khd-fields { ids, year_bh, parts: ['source'|'active'|'code'] }` (requireAction kpi-manage edit, findKhdForLocals, active เขียนผ่าน writeIndicatorYearValues, log `APPLY_KHD_FIELDS`) — **กดเองเท่านั้น ไม่ sync อัตโนมัติ**
  — รหัสที่แนะนำเพิ่ม `by: 'table_process'` (ลำดับที่ 3 หลังลิงก์/ชื่อ — table_process ตรงกันรายการเดียวทั้ง 2 ฝั่งในรายการที่ยังว่าง; **แนะนำเท่านั้น ไม่ใช่คีย์จับคู่**)
  — frontend `shared/khd-diff.ts` kind `source`/`active`/`code` (`KHD_FIELD_KINDS`, `khdSourceMatch`/`khdCodeMatch` เทียบค่าปัจจุบัน), ชิป `#btn-khd-filter-source|active|code`, `applyKhdFieldsRow()`, active ติ๊กไว้ใน "ใช้ค่า KHD ทุกหัวข้อ" เหมือนหัวข้ออื่น (ผู้ใช้สั่ง) | Test: `api/tests/khd-match.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **คีย์จับคู่ = report_id ↔ `kpi_indicators_id` อย่างเดียว (26 พ.ย. 2569 — ผู้ใช้สั่ง: report_id ไม่ซ้ำ แต่ table_process ซ้ำได้ เพราะใช้ตารางส่งออกเดียวกัน):** `matchLocalsToKhd()` ไม่ใช้ khd_report_id/table_process/ชื่อจับคู่แล้ว
  — ตัวที่ยังไม่จับคู่: `suggestions` (khd_report_id → ชื่อตรงกันรายการเดียวทั้ง 2 ฝั่ง) → แถว missing_remote `ref_suggest` + KHD `suggested_for`, รหัสซ้ำ = `refTaken` → `ref_taken_by` | `findRefTargets()` ใช้ใน apply-khd-ref (คู่ = แก้ลิงก์, แนะนำ = ตั้งรหัส)
  — **ห้ามใช้ table_process เป็นคีย์หาตัวชี้วัดของรายงาน KHD**: `/report-compare/sync` (ใช้ชื่อ KHD), add-from-khd/bulk (มีแล้ว = รหัสซ้ำ), sync-khd-link ค้นด้วยรหัสอ้างอิง | apply-khd-table-process: `REF_MISMATCH` (เดิม NAME_MISMATCH), เลิก TP_IN_USE/KHD_TP_SHARED, OLD_TABLES_EXIST เฉพาะเมื่อไม่มีตัวชี้วัดอื่นใช้ tp เดิม
  — frontend `khdRefTarget()`, `KhdTpKind = 'apply'` (tp_ambiguous/linked_other ไม่มีแล้ว) | ข้อมูลจริง 26 พ.ย. 2569: มีรหัส 270/279 ไม่ซ้ำ, ปีงบ 2570 key_in จับคู่ได้ 137/141, table_process ใช้ร่วม ระบบ 4 / KHD 12
- **ตารางหลักเปลี่ยน (24 พ.ย. 2569 — ผู้ใช้สั่ง):** ตั้งต้นจาก KHD `report_fiscal_year_config` ของปีงบที่เทียบ (ค่าตั้งต้น `currentFiscalYear()`) JOIN `reports` ด้วย `report_id` **เฉพาะ `reports.data_source = 'excel'`** (= key_in ของระบบ — ผู้ใช้สั่งรอบสอง 24 พ.ย. 2569; เลิกใช้ heuristic LENGTH)
  — รายงาน hdc ไม่แสดง/ไม่จับคู่, ตัวชี้วัดของระบบ `data_source = 'hdc'` ที่ไม่ได้คู่ = ไม่แสดงในผลเทียบ (summary `local_hdc_skipped`), apply-khd-table-process ก็กรอง excel
  — `services/khd-match.js`: `loadKhdYearReports()` (alias `fy_*` แยกคอลัมน์ชื่อซ้ำ → `fyConfigMap`), `matchLocalsToKhd()` ฟังก์ชันล้วน: **รหัสอ้างอิง `kpi_indicators_id` = report_id → `khd_report_id` → table_process** (ร่วมกันหลายรายงาน = ชื่อตรง → report_code ตรง → ท้ายสุด) แล้ว `pairByNameDifferentTp()` ด้วยชื่อ — ตัวชี้วัด 1 ตัว = รายงาน 1 รายการ (id น้อยได้ก่อน)
  — **ทุกปุ่มปรับค่า (apply-khd-criteria/types/org/fiscal-year/ref) ใช้ `findKhdForLocals(remote, db, ids, yearBh)` ตัวเดียวกัน** (จับคู่กับตัวชี้วัดทั้งระบบ — ผลเดียวกับหน้าจอ; นอกปีงบ = ข้าม `notInYearReason`) — **ห้ามจับคู่ด้วย table_process แยกเองในเส้นทางใหม่** | apply-khd-org/fiscal-year รับ `year_bh` แล้ว
  — แถวคู่: `match_by`, `ref_match`/`link_match`/`ref_conflict`, `local_kpi_indicators_id`; จับด้วยรหัสแต่ table_process ต่าง = `tp_different` (+ `name_match`) | `missing_remote` = **ไม่อยู่ในปีงบ KHD** + `khd_other_year` | summary `khd_year_total/khd_year_active/by_source/ref_different/ref_conflict/match_by`
  — `POST /indicators/apply-khd-ref { ids, year_bh }` (requireAction edit) ตั้ง `kpi_indicators_id` + `khd_report_id` + `data_source` = รายงานที่จับคู่ได้ (รหัสที่ตัวอื่นใช้แล้ว = ข้าม) log `APPLY_KHD_REF` | `insertIndicatorFromKhd()` ตั้งรหัสอ้างอิง = report_id ด้วย
  — frontend `khdCompareMap` คีย์ `L<local_id>` / `K<report_id>` (เดิม table_process — ตัวชี้วัด tp เดียวกันทับกัน), `khdRefState()`, ชิป `filterKhdStatus = 'ref'`, KhdDiffKind `'ref'` | ⚠️ ข้อมูลจริง 24 พ.ย. 2569 ปีงบ 2570: 211 รายงาน, จับคู่ด้วยรหัส/ลิงก์/tp 143 คู่ รหัสอ้างอิงไม่ตรง 109
  — Test: `api/tests/khd-match.test.js`, KHD จำลองร่วม `tests/lib/khd-year-mock.js` (ชุด khd-* ทุกชุด), `khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **แหล่งข้อมูลบน remote KHD**: ตาราง `reports` (พหูพจน์ — ไม่ใช่ `report` เอกพจน์) เป็นตารางหลักเก็บรายละเอียด
  ตัวชี้วัดทั้งหมด มีคอลัมน์ `report_id, report_name, report_code, dept, main_yut, table_process, data_source
  ENUM('hdc','excel'), target_percentage, target_condition, is_active` — query เฉพาะ `data_source = 'excel'`
  (ตัวชี้วัดที่ใช้งานจริงในระบบนี้) `AND LENGTH(report_code) = LENGTH(table_process)` (heuristic กันแถวผิดปกติ)
- **ตาราง `report_fiscal_year_config`** (คอลัมน์: `report_id, fiscal_year INT, target_percentage,
  target_condition, is_active`) เป็น**ตาราง override ต่อปีงบ** join กับ `reports` ผ่าน `report_id` (join ใน
  โค้ด ผ่าน `Map`, ไม่ใช่ SQL JOIN) — ใช้ค่าจากตารางนี้ก่อนเสมอถ้ามีแถวของปีงบที่กำลังเทียบ (`fyConfig`) ไม่งั้น
  fallback ไปที่ค่า default ใน `reports` (ฟังก์ชัน `getEffectiveKhdCriteria()`)
- **⚠️ `reports.is_active` กับ `report_fiscal_year_config.is_active` เป็นคนละค่ากัน** (ยืนยันจริงจาก remote DB
  ว่ามีบางตัวชี้วัดที่ 2 ค่านี้ต่างกันจริงระหว่างปีงบ) — ต้องใช้ `effectiveIsActive = fyConfig?.is_active ??
  khd.is_active` (ของปีงบที่กำลังเทียบก่อนเสมอ) ในการคำนวณ badge "HDC inactive"/`suggest_disable_upload` **ห้าม
  ใช้ `khd.is_active` (ค่า base จาก `reports`) ตรงๆ เด็ดขาด** — เคยเป็นบั๊กมาก่อน (แก้แล้ว)
- **เลือกปีงบที่จะเทียบได้** — `year_bh` query param (default = ปีงบปัจจุบันตามวันที่ถ้าไม่ส่งมา) — Frontend
  (`kpi-manage.ts` dropdown `khdCompareYear`, options = ปีปัจจุบัน±1) ส่ง param นี้ตอนกด "เทียบกับ KHD"/"เทียบ
  KHD อีกครั้ง" — badge เกณฑ์แสดง `(ปีงบ N)` กำกับเมื่อค่ามาจาก `report_fiscal_year_config` ของปีนั้นจริง
  (`khd_fiscal_year` field ใน response, ผ่าน `getKhdCriteriaText()`)
- **ปรับเกณฑ์ให้เท่ากับ KHD (19 ต.ค. 2569):** `POST /indicators/apply-khd-criteria { ids, year_bh }` (`requireAction('kpi-manage','edit')`) —
  **server อ่านเกณฑ์จาก KHD ใหม่เสมอ ไม่รับค่าเกณฑ์จาก client** ด้วยการจับคู่เดียวกับ `/report-compare` + `getKhdEffectiveCriteriaFor()` (ปีงบที่เลือก)
  อัปเดตเฉพาะ `criterion` + `target_condition` (**ไม่แตะ `target_percentage`/เป้าหมาย**) ตัวเลขเก็บแบบตัดศูนย์ท้าย ("85.50" → "85.5"), KHD ไม่มีเกณฑ์/ไม่พบ = ข้าม
  (ไม่ล้างค่าเดิม), log `APPLY_KHD_CRITERIA` (ค่าเดิม/ค่าใหม่) — UI: ปุ่ม "ใช้เกณฑ์ KHD" ในแถว + banner สีส้ม + ชิป "เกณฑ์ต่างกัน" (`filterKhdStatus = 'criteria'`)
  — Test: `api/tests/khd-criteria.test.js` (KHD จำลอง), `kpi-manage.spec.ts`
- **เทียบ/ปรับหน่วยงาน + หมวดหมู่หลักกับ KHD (11 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-org.js` (ฟังก์ชันล้วน) แปลง `reports.dept` / `reports.main_indicator` เป็น id ด้วย `loadKhdResolver()`
  (ตัวจับคู่เดียวกับเพิ่มตัวชี้วัดจาก KHD: khd_value_mappings → อัตโนมัติ) — `dept_match`/`main_match` true/false/**null = เทียบไม่ได้ (ไม่ระบุ / ignored / unmatched — ไม่นับต่าง)**
  | `GET /report-compare` แนบ `khd_dept_value/status/id/name`, `khd_main_*` + summary `dept_different`/`main_different`/`org_unmatched` | `POST /indicators/apply-khd-org { ids, parts: ['dept'|'main'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ เทียบไม่ได้ = ข้าม (ไม่ล้างค่าเดิม) + `scheduleSummaryRefresh` ทุกปีงบใน kpi_summary (เก็บ dept_id/ชื่อหมวดหมู่) + log `APPLY_KHD_ORG`
  | frontend เทียบจาก**ค่าปัจจุบัน** `khdOrgMatch()` (shared/khd-diff.ts) — ปรับแล้วเห็นผลทันที `applyOrgUpdates()`, ชิป `filterKhdStatus = 'dept'|'main'`, แถบสีม่วง `#khd-org-banner` (+ จำนวนที่ยังจับคู่ไม่ได้/ปุ่มไปจับคู่),
  แถว kind `dept`/`main` ในหน้าต่างรายละเอียด (`#btn-khd-diff-dept`/`#btn-khd-diff-main`) — ข้อมูลจริง 11 พ.ย. 2569: 152 คู่ หน่วยงานต่าง 16 (ระบบยังไม่ระบุหน่วยงาน) หมวดหมู่หลักต่าง 2, KHD ไม่ระบุหมวดหมู่ 72
  — Test: `api/tests/khd-org.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **เทียบ/ปรับประเภทตัวชี้วัด + ประเภทหน่วยบริการกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/khd-types.js` (ฟังก์ชันล้วน) — ประเภทตัวชี้วัด = ITYPE_KEYS 6 ประเภท (3 ธ.ค. 2569 — เดิม r9/moph/ssj/rmw/other)
  (KHD `reports` + **ค่าปีงบใน `report_fiscal_year_config` (r9/moph/ssj/rmw) ก่อน** — ปีงบ 2570 KHD ตั้งครบทุกตัว), null/'0' = 0 | ประเภทหน่วยบริการ = `hostypeSetting(evaluation_mode, required_off_types)`
  key 'all' (all_required ไม่สนรายการ) / 'any:05,07' (เรียง ไม่ซ้ำ) / 'unset' — KHD unset = `hostype_match: null` (ไม่นับต่าง ไม่มีค่าให้ใช้)
  | `GET /report-compare` แนบ `types_match`/`hostype_match` + ค่าทั้ง 2 ฝั่ง + summary `types_different`/`hostype_different` | `POST /indicators/apply-khd-types { ids, year_bh, parts: ['types'|'hostype'] }`
  (requireAction kpi-manage edit) server อ่าน KHD ใหม่ ปรับเฉพาะส่วนที่เลือกที่ต่างจริง, KHD ไม่ตั้ง = ข้าม, log `APPLY_KHD_TYPES` | **เพิ่มตัวชี้วัดจาก KHD คัดลอกทั้ง 2 อย่างด้วย** (`insertIndicatorFromKhd`)
  — UI: ชิป "ประเภทตัวชี้วัดต่างกัน"/"ประเภทหน่วยบริการต่างกัน" (`filterKhdStatus = 'types'|'hostype'`), banner สีฟ้า + ปุ่มในแถว (`applyKhdTypes()`, ข้อความ `shared/khd-types.ts`)
  — **หน้าต่าง "รายละเอียดความแตกต่าง"** (ปุ่มในแถบผลเทียบ + "ดูรายละเอียด" ในแถว): `shared/khd-diff.ts` `buildKhdDiffRows()` 1 แถว = 1 หัวข้อที่ต่าง (ชื่อ/เกณฑ์/ประเภทตัวชี้วัด/
    ประเภทหน่วยบริการ/สถานะใน KHD) ระบบ ↔ KHD + รายละเอียดทีละจุด ("R9: มี → ไม่มี", "เพิ่ม: … · เอาออก: …"), กรองหัวข้อ/ค้นหา, ดาวน์โหลด Excel, "ใช้ค่า KHD" ใช้เส้นทางเดิม
    — คำนวณใน `refreshKhdDiff()` (ไม่ใช่ getter) และคำนวณใหม่หลัง `runKhdCompare()` เมื่อหน้าต่างเปิดอยู่
    — **ใช้ค่า KHD ทั้งหมด (16 พ.ย. 2569):** `khdApplyCounts` (ตามการค้นหา + สิทธิ์ `canApplyKhdKind()`: ชื่อ = super_admin, สถานะ = add, อื่น = edit), `applyKhdDiffKind()` (ชิปหัวข้อ) / `applyKhdDiffAllKinds()` (ชิปทั้งหมด — ติ๊กหัวข้อ, table_process/สถานะไม่ติ๊กให้)
      → `runKhdApplyKinds()` เรียกเส้นทางเดิมของแต่ละหัวข้อตามลำดับ (table_process ทีละตัว ข้ามตัวที่ server ปฏิเสธพร้อมเหตุผล, สถานะ = bulk-upload-excel ปิดส่งออก) แล้ว loadAllData + runKhdCompare ครั้งเดียว
      | `khdApplicableRows()` (shared/khd-diff.ts) ตัด applicable = false — แถวสถานะที่ปิดส่งออกแล้ว = applicable false
  — **table_process (9 พ.ย. 2569 — ผู้ใช้สั่ง):** (1) table_process เดียวกันแต่ชื่อต่าง = status 'different' เดิม — ปุ่ม "ใช้ชื่อ KHD" ในหน้าต่าง/ทั้งหมด ใช้ `POST /report-compare/sync` เดิม
    (2) **ชื่อเดียวกันแต่ table_process ต่าง:** `pairByNameDifferentTp()` (routes/khd.js) จับคู่ missing_remote ↔ missing_local ด้วยชื่อ (`normName`: ตัดช่องว่างซ้ำ ไม่สนตัวพิมพ์)
    **เฉพาะชื่อที่มีคู่เดียวทั้ง 2 ฝั่ง** → แถว Local status 'tp_different' + `khd_table_process`, แถว KHD ถูกตัดจาก "ยังไม่มีใน Local" (กันเพิ่มซ้ำ), summary `tp_different`
    | `POST /indicators/apply-khd-table-process { id, khd_report_id }` (requireAction edit) server ตรวจ: ชื่อตรง (NAME_MISMATCH), `isValidIdentifier`, ไม่ซ้ำตัวอื่น (409 TP_IN_USE),
    **ไม่มีตาราง `<tp เดิม>` / `<tp>_items` / `form_<tp>`** (409 OLD_TABLES_EXIST + รายชื่อตาราง — ข้อมูลในตารางเดิมจะไม่ถูกใช้ต่อ) แล้วตั้ง table_process + รหัส + khd_report_id + data_source
    — ข้อมูลจริง: ชื่อเดียวกัน tp ต่าง 1 คู่ (จมน้ำ kpi_ems_001 ↔ excellence_indicator_1_51), tp เดียวกันชื่อต่าง 23 — Test: `api/tests/khd-table-process.test.js`, `khd-diff.spec.ts`, `kpi-manage.spec.ts`
    — **ขยาย 11 พ.ย. 2569 (ผู้ใช้สั่ง):** ⚠️ **KHD หลายรายงานใช้ table_process เดียวกันได้** (ข้อมูลจริง: excellence_indicator_2_38_4 = 6 รายงาน, 2_40_1 = 5, moph_kpi_816/817/846 = 2 — เดิมทุกรายงานถูกเทียบกับตัวชี้วัดเดียว → "ชื่อต่างกัน" ปลอม)
    → `primaryOf` เลือกรายงานหลักต่อ table_process (khd_report_id ของตัวชี้วัด → ชื่อตรง → ท้ายสุด) ที่เหลือเป็น missing_local (`khd_tp_shared`, `khd_tp_used_by`) | `pairByNameDifferentTp(items, pairFields)`: ชื่อตรงหลายรายการ → เลือกรายการที่
    `report_code` (ขีดกลาง → ขีดล่าง) = table_process ของระบบ, ตัวชี้วัดหลายตัวแย่งรายการเดียว/ยังเลือกไม่ได้ = `tp_ambiguous` + `tp_candidates`, ชื่อตรงเฉพาะรายงานที่เชื่อมกับตัวชี้วัดอื่นแล้ว = `tp_note: 'linked_other'`
    | คู่ที่จับได้ใช้ `pairFields()` ตัวเดียวกับคู่ table_process เดียวกัน (เกณฑ์/ประเภท/ปีงบ/หน่วยงาน/หมวดหมู่หลัก) | apply: KHD ใช้ table_process ร่วมหลายรายงาน + ระบบใช้แล้ว = 409 `KHD_TP_SHARED`
    | frontend `khdTpKind()` apply/khd_fix/ambiguous/linked_other (`shared/khd-diff.ts`), แถบ `#khd-tp-banner` + `openKhdTpDiff()`, แถวในหน้าต่างที่ปรับไม่ได้ = `applicable: false` + หมายเหตุ
    — ข้อมูลจริง 11 พ.ย. 2569: ตัวชี้วัดชื่อตรงกับ KHD แต่ tp ต่าง 7 ตัว (ทั้งหมดเป็นรายงาน KHD ที่ใช้ tp ซ้ำ; เดิมระบบหาไม่เจอเลย)
  — ข้อมูลจริง 9 พ.ย. 2569 (ปีงบ 2570, 149 คู่): ประเภทตัวชี้วัดต่าง 18 / ประเภทหน่วยบริการต่าง 67 (ฝั่งเรายังไม่ตั้ง 33) — Test: `api/tests/khd-types.test.js`, `khd-add-mapping.test.js`, `shared/khd-types.spec.ts`, `kpi-manage.spec.ts`
- Join กับ local ผ่าน `table_process` (key เดียวกันทั้ง 2 ทาง) — คืน field `khd_*` (`khd_report_id, khd_name,
  khd_dept, khd_main_yut, khd_is_active, khd_data_source, khd_target_percentage, khd_target_condition,
  khd_criteria_source, khd_fiscal_year`) คู่กับ `local_*` ต่อ item
- Endpoint ย่อยอื่นที่เกี่ยวข้อง (ทั้งหมด query `reports` ตรงๆ กรอง `data_source='excel'`): `POST
  /report-compare/sync` (sync ชื่อ/table_process/code/data_source เข้า local — **ไม่แตะ**
  target_percentage/target_condition/criterion), `POST /report-compare/add-from-khd` +
  `POST /report-compare/bulk-add-from-khd` (เพิ่มตัวชี้วัดใหม่จาก KHD ทีละตัว/หลายตัวพร้อมกัน — ดูหัวข้อ
  "เพิ่มตัวชี้วัดจาก KHD" ด้านล่าง), `GET /report-compare/strategies|departments|main-indicators|hospitals`
  (เทียบ main_yut/dept/table_process แบบ text match + `chospital` แยกจาก reports)

### เพิ่มตัวชี้วัดจาก KHD (ทีละตัว + หลายตัวพร้อมกัน) — ตาราง "KHD มีแต่ยังไม่มีใน Local"
- `POST /report-compare/add-from-khd` (ทีละตัว, ปุ่ม "เพิ่มเข้าระบบ" ต่อแถว) และ `POST
  /report-compare/bulk-add-from-khd` (หลายตัวพร้อมกัน, checkbox + ปุ่ม "เพิ่มที่เลือก") — ทั้งคู่รับ `year_bh`
  เพิ่มเติม (optional) เพื่อดึง `target_percentage`/`target_condition` จาก KHD `report_fiscal_year_config` ของปี
  นั้นมาตั้งเป็น `criterion`/`target_condition`/`khd_fiscal_year` ทันทีตอนสร้าง (เดิมไม่เคยตั้งเลย ต้องมาแก้เอง
  ทีหลังเสมอ) — ใช้ helper ร่วม `getKhdEffectiveCriteriaFor()` (ตรรกะเดียวกับ `getEffectiveKhdCriteria()` ใน
  `GET /report-compare` แต่ดึงทีละ/หลาย report_id แทนที่จะดึงทั้งหมดมา build map) — ถ้าไม่พบ config ของปีนั้น
  fallback ไปใช้ค่า default จาก `reports` เอง (`khd_fiscal_year` จะเป็น `null` ในกรณีนี้ ไม่ใช่ปีที่เลือก)
- Bulk endpoint: `dept_id`/`main_indicator_id`/`year_bh` ใช้ค่าเดียวกันกับทุกตัวที่เลือก (แก้แยกทีละตัวได้ภายหลัง
  ในตารางปกติ) — ข้ามรายการที่ไม่มี `table_process` หรือมี `table_process` ซ้ำกับที่มีอยู่แล้ว (นับเป็น `skipped`
  พร้อมเหตุผล ไม่ error ทั้ง batch)
- **หน่วยงาน/หมวดหมู่หลัก/ยุทธศาสตร์จาก KHD (19 ต.ค. 2569):** ทั้ง 2 endpoint ใช้ `insertIndicatorFromKhd()` → `loadKhdResolver()` + `api/khd-mapping.js`
  (`buildKhdResolver().resolveIndicator()`) แปลง `reports.dept` / `main_indicator` / `main_yut` (ข้อความ) เป็น `dept_id` / `main_indicator_id` /
  `kpi_indicators.main_yut` — **ค่าจาก KHD มาก่อน** `dept_id`/`main_indicator_id` ใน body (ใช้เฉพาะช่องที่ KHD ไม่มีค่า/ยังจับคู่ไม่ได้ — ผู้ใช้เลือกแบบนี้)
  - ลำดับจับคู่: ตาราง `khd_value_mappings` (kind dept|main|yut, `khd_key` = sha256 ของค่าที่ normalize, `local_id` NULL = "ไม่ต้องจับคู่") →
    อัตโนมัติ: หน่วยงานเทียบ `dept_code` ก่อน (**KHD เก็บรหัสหน่วยงาน เช่น ยสต., NCD ไม่ใช่ชื่อ**) แล้วชื่อ, ยุทธศาสตร์เทียบชื่อแล้วจึงตัด "(n)" ท้ายชื่อ,
    ต้องได้ผลเดียว (ไม่เดา) — ข้อความยุทธศาสตร์ใน KHD มีหลายรูปแบบมาก (มีจำนวนท้ายชื่อ/แท็บ/ชื่อชุดปีต่างกัน) จึงต้องมีหน้าจับคู่
  - `GET /khd-mappings?kind=` (ค่าใน KHD + จำนวนตัวชี้วัด/ที่ยังไม่มีในระบบ + ผลจับคู่ + ตัวเลือก) / `PUT /khd-mappings` (จับคู่ / `ignore` / ไม่ส่ง = ลบ) —
    super_admin — UI = หน้าต่างใน kpi-manage (`openKhdMapping()`, ปุ่ม "จับคู่ข้อมูล KHD") ไม่ใช่เมนูแยก (ผู้ใช้เลือก)
  - `GET /report-compare` แนบ `khd_main_indicator` + `khd_resolved` ให้แถว missing_local | แท็บเทียบหน่วยงาน/ยุทธศาสตร์ใช้ resolver เดียวกัน (เดิมเทียบชื่อหน่วยงาน = ไม่ตรงเลย)
  - **ยุทธศาสตร์ของตัวชี้วัด = `COALESCE(mi.yut_id, i.main_yut)`** (หมวดหมู่หลักมาก่อน) ใน `GET /indicators` และ `CHART_FROM_SQL` — modal ตัวชี้วัดส่ง
    `main_yut` = ยุทธศาสตร์ที่เลือก (`saveHierarchyFields()` อัปเดตเมื่อส่งมา) — ⚠️ ก่อนหน้านี้ 64 ตัวชี้วัด active ที่มี main_yut แต่ไม่มีหมวดหมู่ แสดง "ไม่ระบุยุทธศาสตร์"
  - Test: `api/tests/khd-mapping.test.js` (unit), `khd-add-mapping.test.js` (KHD จำลองด้วย `jest.mock('../db-remote')` — ห้ามเชื่อม KHD จริงใน test), `kpi-manage.spec.ts`
- Frontend (`kpi-manage.ts`): `khdMissingLocalSelected: Set<number>` (key = `khd_report_id`) — checkbox ต่อแถว +
  "เลือกทั้งหมด" (แสดง indeterminate state เมื่อเลือกบางส่วน, pattern เดียวกับ `export-kpi.ts`
  `isAllSyncSelected`/`isPartialSyncSelected`) — clear selection อัตโนมัติทุกครั้งที่ `runKhdCompare()` reload
  รายการใหม่ (กัน selection ค้างอ้างอิงรายการที่ถูกเพิ่มไปแล้ว/หายไป)

### KHD Link ถาวร + Badge แหล่งที่มาข้อมูล (key_in / hdc / local-only)
- `kpi_indicators.khd_report_id` INT NULL — link **ถาวร** ไปยัง KHD `reports.report_id` (แยกจาก
  `kpi_indicators_id` เดิมซึ่งเป็น "รหัสอ้างอิง" ที่ admin กรอกเองอิสระ ไม่เกี่ยวกับ KHD — **ห้ามใช้ column นั้น
  เก็บ report_id เด็ดขาด** เคยพิจารณาแล้วพบว่ามีข้อมูลจริง 166/172 แถวอยู่ก่อนแล้ว การใช้ซ้ำจะทับข้อมูลเดิม)
- `POST /report-compare/sync-khd-link` (super_admin) — backfill/re-sync `khd_report_id` + `data_source`
  ให้ตรงกับ KHD reports ปัจจุบันของ**ทุกตัวชี้วัด** (ไม่กรอง data_source เหมือน `/report-compare` หลัก เพราะ
  ต้องการค่าจริงทั้ง `hdc` และ `excel`) — matching ผ่าน `table_process` heuristic เดียวกับ `/report-compare`
  (`LENGTH(report_code)=LENGTH(table_process)`, เรียง `report_id ASC` แล้วให้ตัวหลังทับตัวก่อนในกรณีชนกัน)
  ตัวที่ไม่พบเทียบเคียงจะถูก reset เป็น `khd_report_id=NULL, data_source=NULL` (local-only) กันค่าเก่าค้าง —
  ปุ่ม "เชื่อมโยง KHD Link" ในหน้าจัดการตัวชี้วัด tab ตัวชี้วัด (super_admin)
- `POST /report-compare/sync` และ `POST /report-compare/add-from-khd` เขียน `khd_report_id` ควบคู่กับ
  `data_source` ไปด้วยเสมอ (ไม่ใช่แค่ backfill endpoint) กัน link หลุดตามหลังเมื่อ sync ทีละตัวผ่าน workflow ปกติ
- **Badge 3 สถานะ** — คำนวณฝั่ง frontend ล้วนๆ จาก `khd_report_id` + `data_source` (ไม่มี endpoint แยก):
  `getSourceBadge(item)` ใน `dashboard.ts` และ `kpi-manage.ts` (โค้ดเหมือนกัน คนละไฟล์) —
  `khd_report_id` มีค่า + `data_source='excel'` → **key_in** (sky, `fa-keyboard`) |
  `khd_report_id` มีค่า + `data_source='hdc'` → **hdc** (indigo, `fa-server`) |
  ไม่มี `khd_report_id` → **local-only** (gray, `fa-desktop`) — แสดงไม่มีเงื่อนไข (`*ngIf`) ให้ครบทุกตัวชี้วัดเสมอ
  ตามที่ผู้ใช้ต้องการ ("ทุกตัว") ใน dashboard col-2 (ถัดจาก badge "สะสม") และ kpi-manage แท็บตัวชี้วัด
- Dashboard SQL (`GET /kpi-results`) เพิ่ม `MIN(i.data_source) AS data_source, MIN(i.khd_report_id) AS
  khd_report_id` เข้า GROUP BY query หลัก — ต้องคงรูปแบบ `MIN(i.xxx)` เดียวกับคอลัมน์อื่นของ `kpi_indicators`
  ใน query นี้ (functionally dependent on `i.id` อยู่แล้วจาก GROUP BY)
- **สวิตช์คอลัมน์ "ส่งออก KHD" (30 ต.ค. 2569 — เดิมหัวคอลัมน์ชื่อ "key_in"):** หน้าจัดการตัวชี้วัดแท็บตัวชี้วัด = `upload_excel` (0 = ส่งออกเข้า KHD อัตโนมัติ
  = สวิตช์เปิดสีเขียวปุ่มขวา, 1 = ไม่ส่งออก = ปิดสีแดงปุ่มซ้าย) พร้อม tooltip อธิบายทั้ง 2 สถานะ — banner/ป้าย "KHD inactive" ใช้คำว่า "ปิดส่งออก KHD"
  (ป้าย key_in สีฟ้าใต้ชื่อตัวชี้วัด = แหล่งที่มา data_source เป็นคนละกลไก ยังใช้คำเดิม)
- คำว่า "upload_excel"/"Excel" ที่เป็น**ข้อความแสดงผล** (label, banner, tooltip) เปลี่ยนเป็น "key_in" ทั่วระบบแล้ว
  (kpi-manage, kpi-manager, help) — **column `upload_excel` ในฐานข้อมูล, API field name, route path
  (`/indicators/:id/upload-excel`) ไม่เปลี่ยน** (ตั้งใจ — ผู้ใช้ยืนยันแล้วว่าต้องการแค่เปลี่ยนข้อความที่แสดงผล
  ไม่ใช่โครงสร้างข้อมูล/API) — อย่าสับสนกับ badge แหล่งที่มาข้อมูลด้านบนซึ่งเป็นคนละกลไกกัน (`upload_excel` คุม
  auto-export pipeline, badge แค่แสดงผล data_source อย่างเดียว)

### Filter + Badge ปีงบประมาณ (khd_fiscal_year) — หน้าจัดการตัวชี้วัด
- `kpi_indicators.khd_fiscal_year` VARCHAR(50) (ขยายจาก VARCHAR(10) เดิม) — เก็บเป็น **comma-list** ของทุกปีงบที่
  พบใน KHD `report_fiscal_year_config` ของ `report_id` นั้น เช่น `"2569,2570"` (ไม่ใช่ปีเดียวแบบเดิมที่ column นี้
  ถูกออกแบบไว้ตอนแรก — เดิมมีไว้เป็น "audit only" บอกว่าเกณฑ์ปัจจุบันอ้างอิงปีไหนตอนเทียบ KHD ครั้งล่าสุด แต่ไม่เคย
  มีโค้ดจุดไหน UPDATE ค่านี้จริงเลยจนถึงตอนนี้ — ต้องรองรับทั้ง 2 การใช้งาน (audit เดิม + filter/badge ใหม่) จึง
  เก็บเป็น list ไม่ใช่ปีเดียว เพราะ 1 report_id มักมีมากกว่า 1 แถวใน `report_fiscal_year_config` จริง (พบปี 2569
  และ 2570 พร้อมกัน)
- **ตั้งเองได้ + เทียบกับ KHD (9 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/fiscal-years.js` (`fiscalYearsOf`/`normalizeFiscalYears` ปี พ.ศ. 2500–2699 เรียง ไม่ซ้ำ, `compareFiscalYears`, `buildKhdFiscalYearMap`)
  = `shared/khd-diff.ts` (`fiscalYearList`/`fiscalYearMatch`/`fiscalYearChoices`) | `GET /report-compare` แนบ `khd_fiscal_years`/`local_fiscal_years`/`fiscal_year_match` (KHD ไม่มีปีงบ = null ไม่นับต่าง) + summary `fiscal_year_different`
  | `POST /indicators/apply-khd-fiscal-year { ids }` (server อ่าน KHD เอง, log `APPLY_KHD_FISCAL_YEAR`) | `POST /indicators/set-fiscal-year { ids, years, mode: replace|add }` (ปีผิด = 400, log `SET_FISCAL_YEAR`)
  | POST/PUT `/indicators` รับ `khd_fiscal_year` (array/ข้อความ, ไม่ส่ง = ไม่เปลี่ยน) ผ่าน `saveHierarchyFields()` | **`sync-khd-link` ไม่ล้างปีงบแล้ว** (ตัวที่ไม่มีใน KHD/KHD ไม่มีปีงบ = คงค่าเดิม)
  | เพิ่มจาก KHD = ทุกปีงบที่ KHD ตั้งไว้ | UI: ป้ายปีงบกดตั้งได้ (`openSetFiscalYear()`), ตัวกรอง `__none` = ไม่ระบุปีงบ + ปุ่ม `#btn-set-fiscal-year`, ชิป "ปีงบต่างกัน" (`filterKhdStatus = 'fiscal_year'`,
  เทียบจากค่าปัจจุบัน `khdFiscalYearMatch()` — ปรับแล้วเห็นผลทันที `applyFiscalYearUpdates()`), แถว `fiscal_year` ในหน้าต่างรายละเอียด + `#btn-khd-diff-fy`, ช่อง `#indicator-fiscal-year` ในหน้าต่างตัวชี้วัด
  — ข้อมูลจริง 9 พ.ย. 2569: 175 ตัว ไม่ระบุปีงบ 26 (ไม่มีใน KHD 25) ปีงบต่างจาก KHD 1 — Test: `api/tests/khd-fiscal-year.test.js`, `shared/khd-diff.spec.ts`, `kpi-manage.spec.ts`
- **Backfill/populate**: `POST /report-compare/sync-khd-link` (ปุ่ม "เชื่อมโยง KHD Link") ดึง `report_id,
  fiscal_year` จาก `report_fiscal_year_config` ทั้งหมด (ไม่กรอง `is_active` — ค่านี้แค่บอกว่า KHD เคย/กำลังมี
  config ปีงบนี้ให้ตัวชี้วัดนี้ ไม่ใช่สถานะ active ซึ่งมี badge "HDC inactive" แยกต่างหากอยู่แล้วใน `/report-compare`
  หลัก) group เป็น comma-list ต่อ `report_id` แล้วเขียนคู่กับ `khd_report_id`/`data_source` ในการ backfill รอบ
  เดียวกัน — ตัวที่ไม่พบเทียบเคียง (local-only) ถูก reset เป็น `khd_fiscal_year=NULL` ด้วยเช่นกัน
- **Frontend** (`kpi-manage.ts`): `getFiscalYears(item)` แปลง comma-list → array, `fiscalYearOptions` getter
  สร้าง dropdown options จากปีที่พบจริงในข้อมูลที่โหลดมา (ไม่ hardcode ปี), `getFiscalYearBadge(item)` คืน badge
  เสมอทุกแถว (ไม่มีข้อมูล → "ไม่ระบุปีงบ" สีเทา) — `filterFiscalYear` เช็คด้วย `includes()` บน array ที่ split แล้ว
  (ไม่ใช่ string equality ตรงๆ เพราะ 1 ตัวชี้วัดอาจอยู่ได้หลายปีพร้อมกัน)
- Filter dropdown "ปีงบประมาณ" อยู่แถวเดียวกับ หมวดหมู่หลัก/หน่วยงาน ในแท็บตัวชี้วัด, badge อยู่ในกลุ่มเดียวกับ
  badge แหล่งที่มาข้อมูล (key_in/hdc/local-only) ทั้ง mobile + desktop view

### จัดการข้อมูลผลงานตัวชี้วัด (`/kpi-results-manage`, super_admin เท่านั้น)
- หน้า View + Bulk Delete ข้อมูล `kpi_results` ที่บันทึกแล้ว — คนละหน้ากับ Dashboard's Delete Mode (ซึ่งเปิดให้
  `isAdmin` และลบทั้งปีของ indicator+hospcode เดียว) — หน้านี้ลบละเอียดระดับ**รายระเบียนจริง** (`kpi_results.id`
  ตรงๆ, 1 แถว = 1 ตัวชี้วัด×1 หน่วยบริการ×1 เดือน)
- Filter 2 กลุ่มอิสระต่อกัน (เลือกอย่างน้อย 1 กลุ่มเสมอ — **บังคับ ไม่งั้น backend ปฏิเสธด้วย 400** กัน query
  ทั้งตาราง): `date_from`/`date_to` (กรอง `created_at`) และ `year_bh`+`month_from`/`month_to` (ช่วงเดือนตามปีงบ
  ต.ค.-ก.ย. — แปลงเป็นลำดับปีงบผ่าน `fiscalMonthOrdinal()` ก่อนสร้าง `month_bh IN (...)` list เพื่อรองรับช่วงที่
  ข้ามปีปฏิทิน เช่น พ.ย.-ก.พ.)
- **⚠️ ห้าม JOIN `chospital` ตรงๆ ในคิวรีนี้** — พบบั๊ก schema เดิม (มีมาก่อนงานนี้ ไม่เกี่ยวกับโค้ดใหม่):
  `kpi_results.hospcode` เป็น `varchar(5) utf8mb4_unicode_ci` แต่ `chospital.hoscode` เป็น `char(5)
  utf8mb3_general_ci` — ชนิด/charset/collation ไม่ตรงกันทั้ง 3 อย่าง ทำให้ MySQL ใช้ index ของ chospital ไม่ได้เลย
  (แม้ hoscode เป็น PRIMARY KEY) กลายเป็น full scan บนตาราง `kpi_results` ที่มีจริง ~5 แสนแถว (วัดจริงช้ากว่า
  30 วินาที) — แก้โดย query ชื่อหน่วยบริการแยกต่างหาก เฉพาะ hoscode ที่อยู่ในหน้านั้นๆ (≤ limit ต่อหน้า) แล้ว
  merge ใน JS แทน
- Index ที่ต้องมี (auto-migration): `idx_kpi_results_created_at (created_at)`,
  `idx_kpi_results_year_created (year_bh, created_at)` — จำเป็นมาก ไม่งั้น `ORDER BY created_at` filesort ทั้งตาราง
- `POST /kpi-results/manage/bulk-delete` (body `{ ids: number[] }`, **hardcode `isSuperAdmin` เสมอ ไม่เข้า
  `PAGE_ACCESS_RULES` เด็ดขาด** ตามกฎ DELETE ทั้งระบบ) — ลบ `kpi_results` ตาม id, ลบ `kpi_sub_results` ที่ตรง
  `(indicator_id, year_bh, hospcode, month_bh)` เป๊ะของแต่ละแถว แล้วเรียก `refreshKpiSummaryForIndicatorYears()`
  (DELETE + INSERT ใหม่จาก `kpi_results` ที่เหลือจริง + finalize last_actual ซ้ำ ใช้ SQL เดียวกับ
  `/refresh-summary/batch`+`/finalize` แต่ scope เฉพาะ indicator_id+year_bh ที่กระทบ) — **ไม่ลบ dynamic `form_*`
  tables ตามไปด้วย** (known gap เดิมของระบบ ไม่ใช่ regression ใหม่)
- **เลือกทั้งหมดที่ค้นหาได้ทุกหน้า (12 พ.ย. 2569):** `GET /kpi-results/manage/ids` (isSuperAdmin, อ่านอย่างเดียว) คืนรหัสทุกแถวที่ตรงเงื่อนไข ≤ `MANAGE_SELECT_ALL_MAX` 20,000 (`truncated`)
  — เงื่อนไขค้นหาร่วม `manageWhere()` กับ GET /kpi-results/manage (ต้องได้ชุดเดียวกัน) | bulk-delete รับครั้งละ ≤ `MANAGE_DELETE_BATCH_MAX` 2,000 (เกิน = 400) หน้าจอส่งชุดละ 1,000 (`deleteInBatches()`)
  | หน้าจอคงรายการที่เลือกเมื่อเปลี่ยนหน้า ล้างเมื่อค้นหาใหม่/ลบเสร็จ — Test: `api/tests/kpi-results-manage-select-all.test.js`, `kpi-results-manage.spec.ts`
- Log: `BULK_DELETE_KPI_MANAGE` ใน system_logs

### กู้คืนจากไฟล์บน Google Drive (16 พ.ย. 2569 — ผู้ใช้สั่ง)
- `services/backup.js` `listDriveBackupFiles()` (เฉพาะ .sql/.sql.gz ในโฟลเดอร์ gdrive_folder_id ≤ 1000) / `downloadDriveBackupFile(fileId)` (รหัส `[A-Za-z0-9_-]{10,200}`, **ตรวจ parents มีโฟลเดอร์ที่ตั้งไว้ + ชื่อไฟล์ backup ก่อนดาวน์โหลด** — นอกโฟลเดอร์ 404 / ไม่ใช่ไฟล์ backup 400,
  เขียน `.part` แล้วเปลี่ยนชื่อ, ชื่อซ้ำต่อท้าย `_drive<เวลา>`) / `guessConnectionId()` (ชื่อไฟล์ `<db_name>_<ชื่อการเชื่อมต่อ>_` ตรงเพียงรายการเดียว)
- `GET /backup/cloud/files` + `POST /backup/cloud/files/:fileId/fetch { connection_id }` (isSuperAdmin) — มีแถว backup_files ที่ cloud_file_id ตรง + ไฟล์อยู่ในเครื่อง = ใช้ไฟล์เดิม,
  ไฟล์หาย = ดาวน์โหลดใหม่ลงแถวเดิม, ไม่มีแถว = ต้องมีการเชื่อมต่อ (ไม่ส่ง = 400 `CONNECTION_REQUIRED`) แล้ว INSERT `trigger_type = 'cloud_download'` (ENUM เพิ่มใน migration ของ services/backup.js + ci schema.sql) — **ไม่กู้คืนเอง**: หน้าจอเปิดแท็บ Restore ด้วยไฟล์นั้นแล้วใช้ POST /backup/restore เดิม
  | log `BACKUP_CLOUD_DOWNLOAD` | `backupTablesReady` (export) = promise ของ migration ตาราง backup | UI: `#drive-restore-modal` ใน backup-manager — Test: `api/tests/backup-cloud-restore.test.js` (jest.mock googleapis + BACKUP_DIR ชั่วคราว), `backup-manager.spec.ts`
- **ล้างไฟล์ backup เก่า (16 พ.ย. 2569 — ผู้ใช้สั่ง):** `backup_schedules.keep_last` (เก็บ N ไฟล์ล่าสุด 0–1000, 0 = ไม่จำกัด) + `cleanup_cloud` (ลบสำเนาบน Drive ด้วย, ค่าตั้งต้นไม่ลบ) คู่กับ `retention_days` (0 = ไม่ลบตามอายุ — เดิม 0/ว่างกลายเป็น 30; ไม่ส่ง = 30)
  → `cleanupOldBackups(connId, days, { keepLast, deleteCloud, preview })` ลบเมื่อตรงข้อใดข้อหนึ่ง **เฉพาะ trigger_type scheduled ของการเชื่อมต่อนั้น** (manual/auto_before_restore/cloud_download ไม่ลบ) | `POST /backup/schedules/:id/cleanup { preview }` (isSuperAdmin) log `BACKUP_CLEANUP`
  | UI: ช่อง `#schedule-keep-last` / `#schedule-cleanup-cloud`, ปุ่มไม้กวาด `cleanupScheduleNow()` แสดงรายการก่อนลบ — Test: `api/tests/backup-keep-last.test.js`, `backup-manager.spec.ts`
- ⚠️ การกด Backup เอง (POST /backup/run) **ไม่ส่งขึ้น Drive** — ส่งได้ทางปุ่มอัพโหลดรายไฟล์ หรือตารางเวลาที่ติ๊ก auto_upload_cloud | Connect ต้องใช้บัญชีเจ้าของโฟลเดอร์ (scope drive.file)

### Sync to KHD
- Core function: `performSyncToKhd(tables, userId)` (`services/khd.js`) — ใช้ร่วม: `/sync-to-khd/execute`, ตารางเวลา auto_sync_khd, `/db-compare/sync-to-khd`
- HTTP: `POST /sync-to-khd/preview` (แนบ `plan` รายตาราง / สถานะ `blocked` + `reason`) + `/sync-to-khd/execute`
- **กติกากันเขียนทับ (6 พ.ย. 2569 — ผู้ใช้เลือก; เดิม UPSERT ทุกคอลัมน์โดยอาศัยคีย์ใดก็ได้ของ KHD จึงล้างผลงานใน KHD เป็นค่าว่างได้ — ตรวจพบจริง 99 แถว):**
  `planKhdTableSync()` (อ่านอย่างเดียว ใช้ทั้ง preview และตอนส่ง) → `applyKhdTableSync()`
  - ตาราง KHD ต้องมีคีย์ unique ชุดเดียว = PRIMARY (hospcode, byear) (`hasHospYearKeyOnly()` จาก SHOW KEYS) ไม่งั้นข้ามทั้งตาราง — พบจริง: `i_kpi_30`/`i_kpi_301` คีย์ province_id
  - แถวใหม่ = INSERT (`ON DUPLICATE KEY UPDATE hospcode = hospcode` กันชนระหว่างทาง) | แถวที่มีแล้ว = เทียบ local `update_date` กับเวลาฝั่ง KHD
    (`update_date` / `update_datetime` / `updated_at` — KHD ใช้ชื่อต่างกัน 41+4 / 32 / 123 ตาราง) ใหม่กว่าชนะ, เท่ากัน = คงค่า KHD,
    ฝั่งใดไม่มีคอลัมน์เวลาหรือแถว local ไม่มีเวลา = ไม่ทับ (`no_time`)
  - local ใหม่กว่า: UPDATE เฉพาะช่องที่ local มีค่าและต่างกัน (**ค่าว่างไม่ทับ** — `kept_blank`) + ตั้งเวลา KHD = เวลา local, WHERE ตรวจเวลาซ้ำ
  - ส่งได้เฉพาะตารางของตัวชี้วัดที่ `upload_excel = 0` อย่างน้อย 1 ตัว (`khdExportableTables()`) — preview ก็กรองแล้ว
  - `sync_columns` จากผู้เรียก: ตัดชื่อที่ไม่ใช่ identifier/ไม่มีทั้ง 2 ฝั่ง และเติม hospcode/byear เสมอ — คอลัมน์เวลาไม่อยู่ในชุดข้อมูล (ส่งเป็นเวลาของ KHD)
  - ผลรายตาราง: inserted, updated, unchanged, khd_newer, kept_blank, no_time, bad_key — Test: `api/tests/khd-sync-guard.test.js` (KHD จำลอง = ตาราง `<ชื่อ>__khd`), `export-kpi.spec.ts`
- Log: `SYNC_TO_KHD` ใน system_logs
- **ด่าน super_admin แบบเข้ม (22 พ.ย. 2569):** `requireSuperAdminStrict` (core/auth.js — role === 'super_admin' เท่านั้น **ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า**) ใช้กับทุกเส้นทางที่เขียน KHD/สร้างตารางใน KHD/ทับข้อมูลระบบด้วย KHD:
  `/sync-to-khd/execute`, `/db-compare/sync-data|create-remote|sync-to-khd`, `/users/sync-to-khd`, POST/PUT `/export-schedules` + `run-now` — เดิม `isSuperAdmin` ปล่อย role ที่เปิดหน้า kpi-manager ผ่าน → ส่งข้อมูลเข้า KHD ได้
  — **เส้นทางใหม่ที่เขียนข้อมูลลง KHD ต้องใช้ด่านนี้เสมอ** | Test: `api/tests/safety-fixes.test.js`
- `khdExportableTables()` กรอง `is_active = 1` ด้วย (เดิมหน้าตัวอย่างกรองแต่ตอนส่งจริงไม่กรอง)
- **กติกาการส่ง (22 พ.ย. 2569 — ผู้ใช้เลือก: ตั้งค่าได้; ค่าตั้งต้นเปลี่ยนเป็น `all` 27 พ.ย. 2569 — ทั้งระบบยังไม่มีผลงานที่อนุมัติ ตารางส่งออกจึงว่างทั้งหมด):** `services/khd-policy.js` `system_settings.khd_send_policy` = `all` (ไม่มีค่า = ค่านี้) | `approved_only`
  + `khd_sync_batch_size/pause_ms/max_rows/max_seconds`, `khd_query_timeout_ms`, `khd_sync_audit_keep_days` (แคช 60 วินาที, `GET|PUT /khd-sync/settings` requireSuperAdminStrict)
  — approved_only: `checkKpiChanges` + `performKpiExport` (ตรงกัน) เก็บเฉพาะเดือน `is_locked = 1` เดือนอื่น null, หน่วยบริการที่ไม่มีเดือนอนุมัติ = ล้างเป้าหมาย/ฟอร์ม/ผลงานกรอกเอง → ค่าว่างไม่ทับ KHD
  — **ชุดทดสอบที่ตรวจการคำนวณส่งออกด้วยข้อมูลที่ยังไม่อนุมัติต้องครอบ `withKhdPolicy(db, 'all', fn)`** (tests/helpers.js)
- **ส่งปลอดภัย + ประวัติ/ย้อนกลับ (`services/khd-sync.js` — `performSyncToKhd(tables, userId, { trigger, yearBh })` เรียก `runKhdSync()`):**
  `withKhdSyncLock()` ครั้งละงานเดียว (ตัวแปรใน process + `GET_LOCK('khupskpi_khd_sync')`) ชน = `code: 'KHD_SYNC_BUSY'` (route = 409) | เขียนเป็นชุด + พัก + เพดานแถว/เวลาต่อรอบ (เกิน = `partial`, ตารางที่เหลือ `deferred`)
  + timeout ต่อคำสั่ง (`timedRemote` — Promise.race, mock KHD ในชุดทดสอบรองรับแค่ `query(string, params)`) | ตาราง `khd_sync_runs` / `khd_sync_audit` (ค่าก่อน-หลังรายช่อง **บันทึกก่อนเขียนจริง**, แถวที่เพิ่ม = op insert JSON) / `khd_table_sync_status` (watermark = update_date สูงสุดต่อปีงบที่ส่งครบ)
  — `planKhdTableSync(remote, tp, cols, { byear })` คืน `before` (แถว KHD) + `watermark` | ย้อนกลับ `POST /khd-sync/runs/:id/rollback { confirm: '<เลขรอบ>' }`: เฉพาะรอบล่าสุดของทุกตารางที่แตะ (409 `NOT_LATEST`),
  คืนเฉพาะแถวที่ค่า**และ**เวลาใน KHD ยังเป็นของเรา (`WHERE ts = ค่าที่อ่าน`) ไม่งั้น `skipped_changed`, **แถวที่เพิ่มไม่ลบ** (`kept_insert`) | `GET /khd-sync/runs|runs/:id|tables`
  — ส่งขั้นเดียว `POST /khd-sync/quick { year_bh, dry_run, plan_token }` (requireSuperAdminStrict + `khdLimiter` 6/นาที): checkKpiChanges → performKpiExport เฉพาะ has_changes → `tablesNeedingSync()` → วางแผนปีงบนั้น → dry_run คืน `plan_token` (10 นาที, ผูกผู้ใช้+ปี)
  → ส่งจริงต้องแนบ token + ลายเซ็นแผนต้องตรง (ต่าง = 409 `PLAN_CHANGED` + preview ใหม่) — UI `shared/khd-quick-send.ts` ในหน้า export-kpi (super_admin) | Test: `api/tests/khd-sync-audit.test.js`, `khd-send-policy.test.js`, `shared/khd-quick-send.spec.ts`
  — **เส้นทาง/งานใหม่ที่เขียน KHD ต้องผ่าน `performSyncToKhd()`/`runKhdSync()` เสมอ** (ห้ามเขียน remote ตรง — จะไม่มีล็อค/บันทึก/ย้อนกลับ)
  — **รายงานค่าใน KHD ที่ยังไม่อนุมัติ** `POST /khd-sync/unapproved-report { year_bh, refresh }` (requireSuperAdminStrict + khdLimiter): `services/khd-unapproved.js` อ่าน KHD `SELECT * WHERE byear` ทีละตาราง (timedRemote + พัก + เพดานเวลา, แคช 10 นาที) เทียบ m10–m09 ที่ KHD มีค่ากับเดือนที่ยังไม่ล็อคใน kpi_results
    (`compareTable()` แยก pending/rejected/empty + same_as_local) — **อ่านอย่างเดียว ไม่ล้างค่าใน KHD** | ปุ่ม `#btn-khd-unapproved` ในกล่องส่งขั้นเดียว (`unapprovedReportHtml()`)
  — **DB Compare ปุ่มเสี่ยงต้องพิมพ์ยืนยัน:** `/db-compare/sync-data|create-remote|sync-to-khd` ต้องส่ง `confirm_text` = `typedConfirmText(tables)` (core/validate.js: 1 ตาราง = ชื่อตาราง, หลายตาราง = "N ตาราง") ไม่ตรง = 400 `CONFIRM_REQUIRED` — หน้าจอ `typedConfirmSwal()` (db-compare.ts)

### ดึงผลงานตัวชี้วัดจาก API (JSON) เข้าตารางส่งออก (13 ธ.ค. 2569 — ผู้ใช้เลือกทีละข้อ)
- ผู้ใช้เลือก: **เขียนลงตารางส่งออก `<table_process>` โดยตรง** (ไม่ผ่าน kpi_results — ไม่แสดงในหน้าบันทึกผลงาน/รายงาน), ตั้งค่าต่อตัวชี้วัด **super_admin เท่านั้น** (`requireSuperAdminStrict`), กดเอง + ตามเวลา (วันในสัปดาห์ + เวลา ต่อตัวชี้วัด), JSON 2 รูปแบบ, ยืนยันตัวตน none/bearer/header/query,
  **การส่งออกปกติข้ามตัวชี้วัดที่เปิดใช้**, **ค่าว่างไม่ทับ ไม่ลบแถว**, ปีงบตามที่ API ส่งมา (ไม่มีฟิลด์ = ปีที่สั่งดึง), ดึงตามเวลาไม่ส่ง KHD ต่อ, URL https ทุกที่ + http เฉพาะเครือข่ายภายใน
- `services/kpi-api-source.js`: ตาราง `kpi_api_sources` (indicator_id PK FK CASCADE, url, auth_type/auth_name/auth_secret_enc (bkEncrypt), json_format monthly|wide, data_path, field_map JSON, schedule_enabled/days_of_week/time_of_day, last_*) + `kpi_api_source_logs` (migrations — try แยก)
  — `parseApiRows()` (ฟังก์ชันล้วน: เดือน 1–12/mNN/oct/ต.ค., ปี พ.ศ. 2500–2699 เท่านั้น ไม่เดาแปลง ค.ศ., รหัสหน่วยบริการเติม 0 ครบ 5 หลัก + ต้องมีใน chospital, ค่า > 100 ตัวอักษร/ไม่ใช่ตัวเลข-ข้อความ = ข้ามพร้อมนับ) → `computeResult()` เมื่อไม่ได้จับคู่ฟิลด์ผลงาน (สูตรที่ไม่อ้างปีที่แล้ว/ค่าเพิ่มเติม → สะสม = รวม → ค่าเดือนล่าสุด)
  → `diffEntries()` อ่านแถวเดิมแล้ว INSERT แถวใหม่ / UPDATE เฉพาะช่องที่มีค่าและต่าง (ตัวเลขเทียบตามค่า) ในธุรกรรม — ตารางยังไม่มี = สร้างด้วยโครงเดียวกับ performKpiExport (DDL ก่อนธุรกรรม)
  — `fetchApiJson()` timeout 30 วินาที, `redirect: manual` (3xx = 502), ≤ 20 MB, ≤ 50,000 แถว, http ต้อง resolve ได้ IP ภายในทุกตัว (`assertHostAllowed`) | ข้อผิดพลาดปลายทาง = 502/422 **ห้าม 401** | ค่าลับไม่ส่งกลับ (`has_secret`) — ไม่ส่งค่าลับตอนบันทึก/ทดสอบ = ใช้ค่าเดิม**เฉพาะ origin เดียวกับ URL เดิม** | รันซ้อนตัวเดียวกัน = 409 `API_SOURCE_BUSY`
- `services/export.js` `apiSourcedIds()`: `checkKpiChanges` คืน status `api_source` (summary.api_source, ข้ามตาราง _items) และ `performKpiExport` ใส่ใน skipped (`api_source: true`) — **อย่าให้การส่งออกเขียนตารางของตัวชี้วัดนี้** | ส่ง KHD = เส้นทางเดิม (upload_excel ยังเป็น 0)
- เส้นทาง `routes/kpi-api-sources.js` (ไม่อยู่ใน PAGE_ACCESS_RULES): GET `/kpi-api-sources` (+ `/:id`), PUT `/:id`, DELETE `/:id`, POST `/:id/preview` { year, config } (ไม่เขียน), POST `/:id/run` { year } (ต้อง is_enabled), GET `/:id/logs` | log KPI_API_SOURCE_SAVE/RUN/DELETE
- `jobs/kpi-api-source.js` ทุก 30 วินาที ช่วง 2 นาที (`isDue()`), ล็อคด้วย `last_scheduled_at`, ปีงบ = `currentFiscalYear()`
- หน้าจอ: `shared/api-source-editor.ts` (`<app-api-source-editor>` ใน kpi-manage, ปุ่ม `data-act="api-source"` รูปเมฆ สีฟ้า = เปิดใช้) | export-kpi card `data-card="api_source"` + สถานะแถว "ดึงจาก API" (check-summary หมวด `api_source`)
  + ปุ่ม `data-act="api-pull"` "ดึงจาก API" ในคอลัมน์จัดการ (ตัวที่เปิดใช้, `loadApiSources()`/`pullFromApi()` → POST /run ปีงบที่เลือก)
  — ⚠️ ช่องจับคู่ฟิลด์ `slots` ต้องเป็น property ที่คำนวณตอนโหลด/เปลี่ยนรูปแบบ (+ trackBy) **ห้ามเป็น getter** — เดิม getter สร้าง object ใหม่ทุกรอบ → *ngFor สร้างช่องกรอกใหม่ + ngModel สั่งตรวจซ้ำไม่จบ หน้าค้างทั้งแท็บ (พบจริง 13 ธ.ค. 2569 — spec ไม่จับได้ ต้องทดสอบหน้าจอจริง `tools/video-guide/e2e-api-source.js`)
- Test: `api/tests/kpi-api-source.test.js` (stub global.fetch — **ห้ามเรียก API จริง**), `shared/api-source-editor.spec.ts`, `export-kpi/check-summary.spec.ts`
### Export Scheduler (ตารางเวลา Export อัตโนมัติ)
- ตาราง `export_schedules` — metadata schedule (name, days_of_week, time_of_day, indicator_scope, auto_sync_khd, notify_email/telegram)
- ตาราง `export_schedule_logs` — บันทึกการรันแต่ละครั้ง (status, inserted, updated_count, unchanged, duration_ms, error_msg)
- `startExportScheduler()` — ยิง `check()` immediate ตอน startup + `setInterval(30000)` ทุก 30 วินาที
  - **Match 2-minute window** — `time_of_day IN (hhmm_now, hhmm_prev_minute)` กัน drift จาก timing ของ setInterval
  - Dedup: `last_run_at + 120s` + UPDATE `last_run_at` ทันทีก่อน execute (atomic lock กัน overlapping ticks)
  - Log ชัด: `🚀 Running` / `Skip (day mismatch)` / `check() failed` + timezone offset ตอน start
- `indicator_scope` (3 โหมด):
  - `'changes_only'` (default/แนะนำ — ค่าตั้งต้นของ API + ตารางเวลาตั้งแต่ 22 พ.ย. 2569 เดิม API ตั้ง 'all') — เรียก `checkKpiChanges()` ก่อน → export เฉพาะ `status === 'has_changes'`
  - `'all'` — export ทุกตัวชี้วัด
  - `'selected'` — ใช้ `indicator_ids` ที่เก็บไว้ (JSON array)
- `auto_sync_khd` — ถ้า `=1` → หลัง export สำเร็จเรียก `performSyncToKhd(…, { trigger: 'schedule', yearBh })` ต่อทันที (เฉพาะปีงบที่ส่งออก) → รวมผลใน notification + `export_schedule_logs.sync_run_id`
- Notification recipients: ดึงจาก `system_settings` (keys: `admin_emails`, `telegram_chat_id`, `telegram_bot_token`) ผ่าน `getNotifSettings()` helper
- CRUD: `GET/POST/PUT/DELETE /export-schedules` + `/run-now` + `/logs` (super_admin — เขียน/รัน = `requireSuperAdminStrict`)
- ปีที่ไม่ระบุ = `currentFiscalYear()` (core/fiscal-year.js — เดิม "ปีปฏิทิน + 543" ผิดช่วง ต.ค.–ธ.ค.) | log การส่งออก = `system_logs.action_type = 'EXPORT_KPI_TABLES'` (เดิมเขียนคอลัมน์ที่ไม่มี — ไม่เคยบันทึก)
- UI: ปุ่ม gradient ม่วง-คราม "ตารางเวลา Export อัตโนมัติ" ใน export-kpi → modal รายการ + modal เพิ่ม/แก้

## 6. Role System (9 Roles)

| Role | ขอบเขต | เห็นปุ่มลบ | เมนูพิเศษ |
|------|--------|-----------|-----------|
| super_admin | ทั้งหมด | ✅ | ทุกเมนู |
| admin_ssj | dept ตัวเอง, ทุก hospcode (ล็อค dept dropdown) | ❌ | จัดการตัวชี้วัด (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_cup | อำเภอตัวเอง, ทุก dept | ❌ | - (kpi-setup: ปิดเป็นค่าเริ่มต้น — เปิดได้ที่ /role-page-access) |
| admin_hos | hospcode ตัวเอง, ทุก dept | ❌ | - |
| admin_sso | hospcode ตัวเอง, ทุก dept | ❌ | - |
| user_cup | อำเภอตัวเอง, dept ตัวเอง | ❌ | - |
| user_hos | hospcode + dept ตัวเอง | ❌ | - |
| user_sso | hospcode + dept ตัวเอง | ❌ | - |
| user_ssj | ทุก hospcode ทุกอำเภอ, dept ตัวเอง (บันทึกได้เฉพาะ hospcode ตัวเอง — 6 พ.ย. 2569) | ❌ | - |

### ขอบเขตเมื่อผู้ดูแลเพิ่ม/แก้ไขผู้ใช้ + อนุมัติผลงาน (backend เป็นด่านจริง — แก้ 25 ต.ค. 2569 จากการทดสอบทั้งระบบ)
- `services/users.js`: `ASSIGNABLE_ROLES` (8 role ในหน้าจอ ไม่มี super_admin) — ผู้ดูแลที่ไม่ใช่ super_admin กำหนด role นอกรายการ = 403
  (เดิม admin_ssj ตั้งผู้ใช้เป็น super_admin ผ่าน PUT /users/:id ได้ทันที), `hospcodeInAdminScope(user, hospcode)`: admin_hos/admin_sso = หน่วยบริการตัวเอง,
  admin_cup = อำเภอตัวเอง (เดิมตรวจเฉพาะ hospcode เดิมของผู้ใช้ → ย้ายผู้ใช้ไปหน่วยบริการอื่นได้) — admin_ssj: หน่วยงานของผู้ใช้ = หน่วยงานของ admin_ssj เสมอ
  — บัญชี super_admin แก้ไข/ลบ/รีเซ็ตรหัสผ่านได้เฉพาะ super_admin | ผู้ใช้ที่ไม่มีอยู่ → 404 | ข้อมูลไม่ครบ → 400 — Test: `api/tests/user-admin-scope.test.js`
- `core/access.js` `indicatorsOutsideOwnDept(user, ids)`: approve-kpi / reject-kpi / appeal-approve / appeal-reject ของ role ใน ROLE_SCOPE_OWN_DEPT (admin_ssj)
  ทำได้เฉพาะตัวชี้วัดของหน่วยงานตัวเอง (403) — Test: `api/tests/approval-scope.test.js`
- `core/validate.js` `parseActiveFlag()`: เส้นทาง toggle-active ทุกตัว + bulk-toggle-active + maintenance-mode **ต้องระบุค่าชัดเจน** (ไม่ส่ง = 400)
  — เดิม `is_active ? 1 : 0` ทำให้คำขอที่ข้อมูลว่างปิดใช้งาน (bulk-toggle-active ข้อมูลว่าง = ปิดผู้ใช้ทุกคนยกเว้น super_admin) — endpoint ใหม่ที่รับค่าเปิด/ปิดต้องใช้ helper นี้

### UI Rules ตาม Role
- **ปุ่มลบ**: `*ngIf="isSuperAdmin"` ทุก component
- **admin_ssj สร้าง user**: ต้องรอ super_admin อนุมัติ
- **super_admin**: ข้ามการตรวจสอบ lock ได้
- **admin_ssj / user_ssj**: ล็อค dropdown หน่วยงาน เห็นเฉพาะ dept ตัวเอง
- **admin_ssj / super_admin**: ไม่โหลดข้อมูล dashboard อัตโนมัติ ต้องกด "ค้นหา"
- **ช่องค้นหาหน้าบันทึกผลงาน (13 พ.ย. 2569):** คำค้น ≥ 2 ตัวอักษร + Enter = ค้นได้โดยไม่เลือกตัวกรอง (`hasSearchQuery` ใน `doSearch()`) → `GET /kpi-results?q=`
  กรองที่ server (ทุกคำต้องพบใน ชื่อตัวชี้วัด/หมวดหมู่หลัก/หน่วยงาน/หน่วยบริการ/อำเภอ หรือ = รหัสหน่วยบริการ, % _ escape) **ต่อท้ายขอบเขตสิทธิ์ของ role เสมอ ไม่ขยายสิทธิ์**
  — `applyFilters()` กรองซ้ำฝั่งหน้าจอด้วย `matchesSearchTerm()` กติกาเดียวกัน (ทุกคำ + รหัสหน่วยบริการ) ⚠️ เดิมเทียบทั้งวลี → ลิงก์จากศูนย์งานผู้ดูแล (`q=<รหัส> <ชื่อ>`) server พบแต่ตาราง 0 แถว (แก้ 24 พ.ย. 2569) — Test: `api/tests/kpi-results-search.test.js`, `dashboard.spec.ts`

### กลุ่มงานเพิ่มเติมของผู้ใช้ (22 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลกำหนด + ผู้ใช้ขอแล้วผู้ดูแลอนุมัติ, ผู้ใช้ทั่วไปทุกระดับ, มีผลทุกหน้า)
- ตาราง `user_departments` (user_id, dept_id UNIQUE, status approved|pending|rejected, FK users CASCADE) — users.dept_id = กลุ่มงานหลัก (ไม่อยู่ในตาราง), สูงสุด 10
- `ROLE_MULTI_DEPT` = **ทุกสิทธิ์ยกเว้น super_admin** (3 ธ.ค. 2569 ผู้ใช้สั่ง — เดิมผู้ใช้ทั่วไป 5 สิทธิ์ ไม่รวมผู้ดูแล; ผล: admin_ssj ได้ขอบเขตกลุ่มงานเพิ่มตามที่อนุมัติ, admin_cup/hos/sso เห็นทุกกลุ่มงานอยู่แล้ว กลุ่มงานเพิ่มเติมไม่เปลี่ยนสิ่งที่เห็น) | `authenticateToken` โหลดกลุ่มงานที่อนุมัติพร้อมแคช session → `req.user.deptIds`
  — **ทุกจุดที่กรองกลุ่มงานของผู้ใช้ต้องใช้ `dept_id IN (?)` + `deptIdsOf(user)` (core/access.js) ห้าม `= user.deptId`** (กลุ่มงานเพิ่มเติมจะหาย) รวมด่านบันทึก /update-kpi, /hierarchy-results/save, `indicatorsOutsideOwnDept`
  — เปลี่ยนกลุ่มงานเพิ่มเติมแล้วต้อง `_sessionCache.delete(uid)` (routes/user-departments.js ทำแล้ว)
- `services/user-departments.js`: `grantableDepts(actor)` super_admin = ทุกกลุ่มงาน (null), admin_ssj = [กลุ่มงานตัวเอง] | `setApprovedDepts` (admin_ssj แตะเฉพาะกลุ่มงานตัวเอง ที่เหลือคงเดิม → DEPT_OUT_OF_SCOPE), `requestDept`, `decideRequest` (ไม่อนุมัติต้องมีเหตุผล)
- เส้นทาง: `GET /my-departments` (+ available), `POST /my-departments/request|cancel`, `GET|PUT /users/:id/departments`, `GET /user-dept-requests` ({ requests, members }), `POST /user-dept-requests/:id/approve|reject` (isAdmin + ตรวจขอบเขตใน service)
  — admin_ssj ไม่เห็นผู้ใช้กลุ่มงานอื่นในรายชื่อผู้ใช้ (เดิม — แก้ไขผู้ใช้ของ admin_ssj บังคับย้ายกลุ่มงานหลัก) จึงจัดการผ่านคำขอ + แถบ "ได้รับกลุ่มงานแล้ว"
- หน้าจอ: `shared/my-departments.ts` (เมนูโปรไฟล์ `#btn-my-departments`), `shared/user-dept-admin.ts` (`#btn-dept-requests` + ปุ่มในแถว), GET /users คืน extra_dept_names/pending_dept_requests
- Test: `api/tests/user-departments.test.js`, `shared/user-dept-admin.spec.ts`

 = ผลรวม), `setPendingUsers()` แก้เฉพาะผู้ใช้ใหม่, `setPendingRequests()` แก้เฉพาะคำขอ | layout ดึงใหม่ทุก `PENDING_USERS_POLL_MS` (1 นาที, ข้ามเมื่อแท็บซ่อน) + title แยกหัวข้อ `[data-badge=pending-users]` | หน้าจัดการผู้ใช้งาน subscribe ชุดเดียวกัน — **คำขอชนิดใหม่ที่ผู้ดูแลพิจารณาในหน้านี้ต้องเพิ่มใน requests ด้วย**
- Test: `api/tests/pending-count.test.js`, `shared/pending-users.spec.ts`, `user-management.spec.ts`

### คำขอเปลี่ยนสิทธิ์การใช้งาน (Role) (23 พ.ย. 2569 — ผู้ใช้เลือก: ผู้ดูแลทุกระดับอนุมัติตามขอบเขต, ขอได้ทุก Role ยกเว้น super_admin, ผู้ใช้ขอเอง + ผู้ดูแลระดับพื้นที่ยื่นแทน)
- ตาราง `user_role_requests` (user_id, from_role, to_role, status pending|approved|rejected|cancelled, request_note บังคับ, requested_by, decided_by/at, decision_note) — รออนุมัติได้ครั้งละ 1 ต่อผู้ใช้ (409 `ALREADY_PENDING`)
- `services/user-role-requests.js`: `ROLE_RANK` ผู้ใช้ 1 < admin_hos/admin_sso 2 < admin_cup 3 < admin_ssj 4 < super_admin 5 | `canDecideSync(actor, target, toRole, ctx, requestedBy)` (ฟังก์ชันล้วน) =
  super_admin ทุกคำขอ / อื่น: ขอบเขต (`inScopeSync`: admin_ssj กลุ่มงานหลักของผู้ใช้ = ของตน, admin_cup อำเภอ, admin_hos/sso หน่วยบริการ) **และ** rank(สิทธิ์ที่ขอ) < rank(ผู้อนุมัติ) **และ** rank(สิทธิ์ปัจจุบัน) < rank(ผู้อนุมัติ)
  — ผู้ขอ/ผู้ยื่นแทนพิจารณาคำขอนั้นไม่ได้ (รวม super_admin) | `REQUESTABLE_ROLES` = `ASSIGNABLE_ROLES` (services/users.js) | ยื่นแทน = `ON_BEHALF_ROLES` admin_hos/admin_sso/admin_cup เท่านั้น (ส่วนกลางแก้ Role ตรงได้อยู่แล้ว)
  — อนุมัติ (ธุรกรรม + FOR UPDATE): สิทธิ์ผู้ใช้ต้องยังเป็น from_role (ไม่งั้น 409 `ROLE_CHANGED`) → `UPDATE users SET role, active_session_id = NULL` + `_sessionCache.delete` (**Role อยู่ใน JWT — ต้องเข้าสู่ระบบใหม่**)
- เส้นทาง (routes/user-role-requests.js, ไม่อยู่ใน PAGE_ACCESS_RULES): `GET|POST /my-role-request`, `GET /role-requests` ({ requests ที่ผู้เรียกตัดสินได้, filed ที่ยื่นแทน, can_file }), `POST /role-requests` (ยื่นแทน),
  `POST /role-requests/:id/cancel` (ผู้ใช้หรือผู้ยื่น), `POST /role-requests/:id/approve|reject` (isAnyAdmin + ตรวจใน service) | log `ROLE_REQUEST*` | GET /users คืน `pending_role_request`
- หน้าจอ: `shared/my-role-request.ts` (เมนูโปรไฟล์ `#btn-my-role-request-menu`), `shared/role-request-admin.ts` (`#btn-role-requests` ในหน้าจัดการผู้ใช้ + ปุ่มยื่นแทนในแถว `canFileRoleFor()`)
- แจ้งเตือน E-mail / LINE / Telegram (8 ธ.ค. 2569): ผู้อนุมัติ (ช่องทางกลาง + ส่วนตัวถึงผู้ดูแลที่ตัดสินได้), ผู้ถูกยื่นแทน, ผู้ขอ และผู้ยื่นแทน เมื่อมีผล — ดูหัวข้อ "แจ้งเตือนช่องทางภายนอก ... " ด้านล่าง (`services/request-notify.js`)
- Test: `api/tests/user-role-requests.test.js`, `shared/role-request.spec.ts`

### ขอเพิ่มกลุ่มงาน — เหตุผลแบบ checkbox + หน้าต่างรวม "กลุ่มงานของฉัน" 2 แท็บ (3 ธ.ค. 2569 — ผู้ใช้ตอบคำถามทีละข้อ: ทุกสิทธิ์ยกเว้น super_admin ขอเพิ่มได้, ผู้อนุมัติคงเดิม, เหตุผล checkbox ชุดของการเพิ่มโดยเฉพาะ, รวมเป็นหน้าต่างเดียว 2 แท็บ)
- `services/user-departments.js` `DEPT_ADD_REASONS` (6 ข้อ: indicator_owner / data_entry / cover_duty / project / follow_up / other) — `POST /my-departments/request { dept_id, reasons[], note }` ต้องเลือก ≥ 1 ข้อ, รหัสต้องอยู่ในรายการ, `other` ต้องมีรายละเอียด (`normalizeAddReasons()`); เก็บใน `user_departments.request_reasons` (รหัสคั่นจุลภาค — แถวเดิม NULL) ; `GET /my-departments` ส่ง `reasons` ให้หน้าจอ, `GET /user-dept-requests` ส่ง `reason_labels`
- **ผู้อนุมัติ "ขอเพิ่มกลุ่มงาน" = super_admin ทุกกลุ่มงาน + admin_ssj เฉพาะกลุ่มงานของตน (คงเดิม)** ต่างจาก "ขอเปลี่ยนกลุ่มงาน" ที่ super_admin เท่านั้น — อย่าสลับกัน
- หน้าจอ: `shared/my-dept-hub.ts` (`<app-my-dept-hub>` ใน layout, เมนูโปรไฟล์ `#btn-my-departments`, แท็บ `#tab-dept-add` / `#tab-dept-change`) ฝัง `MyDepartmentsComponent` + `MyDeptChangeComponent` ด้วย `[embedded]="true"` (ไม่วาดกรอบหน้าต่างซ้อน) — id ของฟอร์มทั้งสองแท็บต้องไม่ซ้ำกัน (ขอเพิ่ม `#my-dept-select`/`#btn-my-dept-request`, ขอเปลี่ยน `#my-dept-change-*`) | Test: `shared/my-dept-hub.spec.ts`, `user-dept-admin.spec.ts`, `api/tests/user-departments.test.js`

### คำขอเปลี่ยนกลุ่มงาน (กลุ่มงานหลัก users.dept_id) (3 ธ.ค. 2569 — ผู้ใช้สั่ง: ผู้ดูแลและผู้ใช้ขอได้ เลือกเหตุผลด้วย checkbox, super_admin เท่านั้นอนุมัติ)
- **ต่างจาก "กลุ่มงานเพิ่มเติม"** (user_departments — เพิ่มกลุ่มงานโดยคงกลุ่มงานหลัก) ที่นี่ = **เปลี่ยนกลุ่มงานหลัก** | ต่างจากคำขอเปลี่ยนสิทธิ์ (ผู้ดูแลตามขอบเขตอนุมัติ) — คำขอนี้ **super_admin เท่านั้น** (`requireSuperAdminStrict` + ตรวจ `role === 'super_admin'` ซ้ำใน service — ไม่ขยายผ่านสิทธิ์การเข้าถึงหน้า)
- ตาราง `user_dept_change_requests` (user_id, from_dept_id NULL ได้, to_dept_id, reasons = รหัสคั่นจุลภาค, request_note, status pending|approved|rejected|cancelled, decision_note, requested_at, decided_by/at) — รออนุมัติได้ครั้งละ 1 ต่อผู้ใช้ (409 `ALREADY_PENDING`)
- `services/user-dept-change.js`: **`DEPT_CHANGE_REASONS` = รายการเหตุผล (checkbox)** — transfer / reassigned / indicator_owner / restructure / wrong_dept / other — `GET /my-dept-change` ส่งรายการนี้ให้หน้าจอ (ไม่ hardcode ซ้ำ); `normalizeReasons()` ต้องเลือก ≥ 1 ข้อ, รหัสต้องอยู่ในรายการ, `other` ต้องมีรายละเอียด (`note`)
  — ขอได้ทุกสิทธิ์ยกเว้น super_admin (403), กลุ่มงานปลายทางต้องมีและเปิดใช้งาน (`BAD_DEPT`), ห้ามเลือกกลุ่มงานเดิม (`SAME_DEPT`), ผู้ใช้ที่ยังไม่มีกลุ่มงานขอได้ (from = NULL)
  — อนุมัติ (ธุรกรรม + FOR UPDATE): กลุ่มงานปัจจุบันของผู้ใช้ต้องยังเป็น from_dept_id (ไม่งั้น 409 `DEPT_CHANGED`) → `UPDATE users SET dept_id, active_session_id = NULL` (**กลุ่มงานอยู่ใน JWT → ต้องเข้าสู่ระบบใหม่**) + ลบแถว `user_departments` ของกลุ่มงานใหม่ (กลุ่มงานหลักไม่อยู่ในตารางนั้น) + แจ้งผู้ขอ; ไม่อนุมัติต้องมีเหตุผล
- เส้นทาง (routes/user-dept-change.js, ไม่อยู่ใน PAGE_ACCESS_RULES): `GET|POST /my-dept-change`, `POST /dept-change-requests/:id/cancel` (เจ้าของคำขอ) | super_admin: `GET /dept-change-requests`, `POST /dept-change-requests/:id/approve|reject` | log `DEPT_CHANGE_*`
- หน้าจอ: `shared/my-dept-change.ts` (แท็บ "ขอเปลี่ยนกลุ่มงาน" ในหน้าต่างรวม `my-dept-hub`, checkbox `input.dept-reason-cb`, `deptChangeFormError()` ฟังก์ชันล้วนคุมปุ่มส่ง), `shared/dept-change-admin.ts` (ปุ่ม `#btn-dept-change-requests` ในหน้าจัดการผู้ใช้ — แสดงเฉพาะ super_admin + ตัวเลขรอพิจารณา)
- ไม่ได้เพิ่มใน mascot-guides/วิดีโอคู่มือ (ต้องสร้างไฟล์เสียงใหม่ด้วย Gemini TTS) — เพิ่มได้ภายหลัง
- Test: `api/tests/user-dept-change.test.js`, `shared/dept-change.spec.ts`

### แจ้งเตือนช่องทางภายนอก (E-mail / LINE / Telegram) ของคำขอเปลี่ยนกลุ่มงาน / เพิ่มกลุ่มงาน / เปลี่ยนสิทธิ์ (Role) (8 ธ.ค. 2569 — ผู้ใช้สั่ง "เพิ่มแจ้งเตือนทาง E-mail LINE และ Telegram" แล้วสั่งต่อ "ปรับรวมแจ้งเตือนคำขอเปลี่ยนสิทธิ์ด้วย" — รายละเอียดผู้รับ/ข้อความใช้แบบแผนเดิมของระบบ (ลงทะเบียนผู้ใช้ใหม่ + ผลอนุมัติผู้ใช้) และแจ้งไว้ในรายงานแล้ว)
- `services/request-notify.js` (ตัวเดียวของทั้ง 3 คำขอ — เรียกจาก `createRequest`/`decideRequest` ของ `services/user-dept-change.js` และ `services/user-role-requests.js` กับ `requestDept`/`decideRequest` ของ `services/user-departments.js` **หลัง** INSERT/UPDATE คำขอและแจ้งเตือนในระบบ):
  `notifyRequestSubmitted({ kind: 'dept_change'|'dept_add'|'role_change', requester, fromDept, toDept, reasons, note, personalApprovers, role: { from, to }, filedBy })` / `notifyRequestDecided({ kind, requester, approved, toDept, note, role, filer })` — `role`/`filedBy`/`filer` ใช้เฉพาะ `role_change` | **ไม่โยนข้อผิดพลาดเด็ดขาด** (ล้มเหลว = `console.error`) ช่องทางภายนอกต้องไม่ทำให้การยื่น/อนุมัติคำขอล้ม
- ยื่นคำขอ → `notifyAdmins()` = ช่องทางกลาง (Telegram กลุ่ม / LINE กลุ่ม / อีเมลผู้ดูแล) ตามสวิตช์ `notif_telegram_enabled` / `notif_email_enabled` / `notif_line_enabled` ของหน้าตั้งค่า (ไม่ตั้ง = เปิด — แบบเดียวกับลงทะเบียนผู้ใช้ใหม่ใน routes/auth.js)
  + **ขอเพิ่มกลุ่มงาน:** admin_ssj ของกลุ่มงานที่ขอ → `sendLineToUser` + `sendMail` ส่วนตัว (ข้าม super_admin เพราะได้ทางช่องทางกลางแล้ว และข้ามผู้ขอเอง) | ขอเปลี่ยนกลุ่มงาน = ผู้อนุมัติ super_admin เท่านั้น → ช่องทางกลางอย่างเดียว
  + **ขอเปลี่ยนสิทธิ์ (role_change):** ผู้ดูแลที่ตัดสินคำขอได้ตามขอบเขต+ระดับ (`approversFor()` คืน `{ id, role, email }` ไม่ใช่เลขรหัสอย่างเดียวแล้ว) และไม่ใช่ super_admin → ส่วนตัว (ข้ามผู้ขอและผู้ยื่นแทน) |
    **ผู้ดูแลยื่นแทน:** ผู้ถูกยื่นแทนได้ LINE + อีเมล "มีการยื่นคำขอเปลี่ยนสิทธิ์ให้ท่าน" (`out.target`) — เท่ากับผู้รับแจ้งเตือนในระบบเดิมของคำขอนี้ (หลักการ: ผู้รับช่องทางภายนอก = กลุ่มเดียวกับแจ้งเตือนในระบบ เพิ่มแค่ช่องทางส่ง)
- ตัดสินแล้ว (อนุมัติ/ไม่อนุมัติ) → ผู้ขอได้ `sendLineToUser` (ต้องผูก `line_user_id` + เปิดรับแจ้งเตือนส่วนตัว) + `sendMail` ของตนเอง — แบบเดียวกับ `approveUser` (services/user-approval.js) | ขอเปลี่ยนสิทธิ์ที่ผู้ดูแลยื่นแทน: ผู้ยื่นแทนได้แจ้งผลด้วย (`out.filer`) | พิจารณาไม่สำเร็จ (403/400/409) = ไม่แจ้ง
- ข้อความ: ไม่มี CID/เบอร์โทร — มีชื่อ, username, สิทธิ์, หน่วยบริการ, กลุ่มงาน, เหตุผล, รายละเอียด, ผู้อนุมัติ, ลิงก์ `/khupskpi/users` (`appUrl()`: ไม่ตั้ง `APP_URL` = โดเมนระบบจริง) | **ข้อมูลที่ผู้ใช้กรอกผ่านการกรอง:** ข้อความล้วนเปลี่ยน `<` `>` `&` เป็น `‹` `›` `＆` + รวมบรรทัด (Telegram ใช้ parse_mode HTML, LINE ตัด tag) / HTML ของอีเมล escape
- `notifyAdmins`/`sendLineToUser` รอแค่คำสั่ง DB ส่วนส่งจริงทำแบบไม่รอ (fire-and-forget) — การยื่นคำขอไม่ค้างเมื่อผู้ให้บริการช้า
- ไม่ครอบคลุม (ผู้ใช้ไม่ได้สั่ง — ถามก่อนเพิ่ม): ผู้ดูแลกำหนดกลุ่มงานให้ตรง ๆ (`PUT /users/:id/departments`), การยกเลิกคำขอ (ทั้ง 3 ชนิด)
- ⚠️ **ชุดทดสอบของ 3 คำขอนี้ต้อง mock `core/notify`** (ฐานทดสอบมีโทเคน LINE/Telegram/SMTP จริง — ไม่ mock = ส่งออกนอกเครื่องจริง): `jest.mock('../core/notify', () => ({ ...jest.requireActual('../core/notify'), sendLineToUser: jest.fn(async () => true), sendMail: jest.fn(), notifyAdmins: jest.fn(async () => {}), sendTelegramDirect: jest.fn(), sendLineMulticast: jest.fn() }))` + `beforeEach(() => jest.clearAllMocks())` — **เพิ่มการเรียก `notifyRequest*` ในบริการใด ให้ใส่ mock ในชุดทดสอบของบริการนั้นก่อนรันครั้งแรกเสมอ**
- Test: `api/tests/request-notify.test.js` (เนื้อหา/การกรองอักขระ/สวิตช์ช่องทาง/ความล้มเหลว/ผู้รับส่วนตัว/ผู้ยื่นแทน), `user-dept-change.test.js`, `user-departments.test.js`, `user-role-requests.test.js` (ตรวจการเรียกต่อเหตุการณ์ — ตัดการเรียกออกแล้วล้ม 8 กรณี (กลุ่มงาน) + 5 กรณี (สิทธิ์))

### Role-based Scoping ของรายการตัวกรอง (dept/hospcode/อำเภอ ตัวเอง) — Backend เป็นหลัก
- Endpoint ที่คืนรายการให้ dropdown ใช้ร่วมกันทั้งระบบ (`GET /departments`, `/hospitals`, `/hostype`, `/districts`,
  `/indicators`) **ต้องกรองตาม role scope เสมอ** — ห้ามคืนรายการทั้งหมดแบบไม่กรองอีก (เคยเป็นบั๊กมาก่อน: 4
  endpoint แรกไม่กรองอะไรเลย, `/indicators` กรองด้วย `user.deptId != null` ตรงๆ ทำให้ `admin_cup`/`admin_hos`/
  `admin_sso` ที่บังเอิญมี `dept_id` ติดตัวอยู่ในฐานข้อมูล — แม้ scope จริงคือ "ทุก dept" — โดนจำกัดผิดๆ)
- Role constants ใน `api/server.js` ที่ใช้กำหนด scope (ต้องตรงกับตาราง Role System ด้านบนเป๊ะ — แก้ตารางต้องแก้ตรงนี้ด้วย):
  - `ROLE_SCOPE_OWN_DEPT` = `['admin_ssj','user_ssj','user_hos','user_sso','user_cup','user']` — เห็นเฉพาะ dept ตัวเอง
  - `ROLE_SCOPE_HOSPCODE` = `['user','user_hos','user_sso','admin_hos','admin_sso']` — เห็นเฉพาะ hoscode ตัวเอง (1 หน่วยบริการ)
  - `ROLE_SCOPE_ALL_HOSPCODE_OWN_DEPT` = `['admin_ssj','user_ssj']` — เห็นทุก hoscode ทุกอำเภอ เฉพาะ dept ตัวเอง (user_ssj ย้ายจาก ROLE_SCOPE_HOSPCODE 6 พ.ย. 2569 — ผู้ใช้สั่ง)
    ใช้แทน `user.role === 'admin_ssj'` เดิมในสาขาขอบเขตข้อมูลของ /kpi-results, /dashboard-stats, รายงานทุกแถบ, chart-stats, /kpi-replies
    — **ห้ามใช้กับสิทธิ์ผู้ดูแล** (อนุมัติ, bulk-add-kpi, จัดการผู้ใช้ ยังเป็น admin_ssj เท่านั้น)
  - **บันทึกผลงาน: ผู้ใช้ที่ไม่ใช่ผู้ดูแล (ไม่อยู่ใน ROLE_ADMIN_ALL) บันทึกได้เฉพาะ hospcode ตัวเอง** — `foreignWriteHospcodes(user, hospcodes)` (core/access.js) → 403 `FOREIGN_HOSPCODE`
    ที่ `/update-kpi`, `/sub-results/upsert`, `/hierarchy-results/save`, `POST /dynamic-data/:table` (เดิม /update-kpi และ dynamic-data แทน hospcode ของแถวด้วยของผู้ใช้เงียบๆ
    → ค่าที่แก้ในแถวหน่วยบริการอื่นของ user_cup ลงหน่วยบริการตัวเอง) | frontend: `isForeignRow()`/`isRowLocked()` ใน dashboard (แถวหน่วยบริการอื่น = แก้ไม่ได้, Excel ข้าม `EditPerms.rowLocked`)
    — **endpoint ใหม่ที่บันทึกผลงานต้องเรียก `foreignWriteHospcodes()` ด้วย**
  - **ผู้ดูแลระดับพื้นที่ + ปิดการคีย์ (22 พ.ย. 2569):** `hospcodesOutOfWriteScope(user, hospcodes)` (core/access.js — admin_hos/admin_sso = หน่วยบริการตัวเอง, admin_cup = อำเภอตัวเอง, ผู้ใช้ทั่วไป = foreignWriteHospcodes) → 403 `OUT_OF_SCOPE_HOSPCODE`
    และ `getDataEntryLockState()` (ย้ายไป services/data-entry-lock.js, เทียบวันที่เวลาไทย) → 403 `DATA_ENTRY_LOCKED` สำหรับ role นอก ROLE_ADMIN_ALL ที่ `/update-kpi` ทุกโหมด, `/sub-results/upsert`, `POST /dynamic-data/:table`
    (เดิม `/update-kpi` ไม่ตรวจทั้งคู่: เรียก API ตรงบันทึกได้แม้ปิดการคีย์ และ admin_hos เขียนหน่วยบริการอื่นได้) | `canAccessHospcode()` ย้ายไป core/access.js
    — `preserve_status` รับเฉพาะ `'Resubmit'` ของคู่ที่ถูกส่งคืน (Rejected/Resubmit) อยู่จริง (เดิมส่ง 'Approved' มาเองได้)
  - **อนุมัติรายเดือน (22 พ.ย. 2569 — ผู้ใช้เลือก; เดิมอนุมัติ = ล็อคทั้งปี หน่วยบริการบันทึกเดือนถัดไปไม่ได้):** 1 แถว kpi_results = 1 เดือน มี status/is_locked เอง — ไม่มีตารางใหม่
    approve-kpi `through_month` ('oct'… หรือเลขเดือน, ไม่ส่ง = เดือนล่าสุดที่มีผลงาน **รวมผลงานข้อย่อย/กิจกรรม** `latestResultOrd()` — ตัวชี้วัดหลายระดับแถวหลักอาจว่าง) ล็อคเฉพาะเดือนลำดับปีงบ ≤ M ที่ Pending/Resubmit (คืน `months`)
    | ค่าระดับปี (ค่าฐาน/ค่าเพิ่มเติมของสูตร, ผลงาน/ร้อยละกรอกเอง) ของคู่ที่มีเดือนอนุมัติแล้ว เปลี่ยนไม่ได้ = 403 `PAIR_LOCKED` (`assertPairValuesUnlocked()` — ไม่งั้นผลงานที่อนุมัติเปลี่ยน; ส่งค่าเดิมได้, super_admin ข้าม) | /update-kpi โหมดปกติ: `loadExistingResultRows()` (IN แยกคอลัมน์ ชุดละ 300 คู่ — ห้ามใช้ row-constructor IN)
    → เดือนที่ล็อค ผลงานต้องเท่าเดิม (ต่าง = 403 `MONTH_LOCKED`, super_admin = เดือนนั้นกลับรอตรวจ) เป้าหมายปรับในแถวเดิม → `DELETE … AND NOT (is_locked = 1 AND month_bh IN keep)` + INSERT ข้ามเดือนที่คงไว้ | setup_overwrite ยังบล็อคทั้งคู่ถ้ามีเดือนล็อค
    — reject-kpi ไม่ระบุเดือน = เดือนที่ยังไม่อนุมัติ (ไม่มีเดือนที่มีผลงานรอตรวจ + มีเดือนล็อค = 409), appeal-kpi/approve/reject = เฉพาะแถวที่อุทธรณ์/อนุมัติแล้ว, unlock-kpi `from_month`, `cascadeSubResultsStatus(…, opts{months, onlyStatus, unlockedOnly})`
    — ข้อย่อย/กิจกรรม (`/sub-results/upsert`, `/hierarchy-results/save`) + แบบฟอร์ม (`POST /dynamic-data` — เดิมเขียนทับเดือนที่ล็อคได้) ตรวจล็อครายเดือน | GET /hierarchy-results คืน `locked_months` (ข้อ ∪ หลัก), `locked` = ครบ 12 เดือน
    — **นับ "รอตรวจ" = `pendingReviewSumSql()` / สถานะรวม = `rowStatusSql()` (core/sql.js) ทุกจุด** (kpi_summary 3 จุด + GET /kpi-results + pending-kpi): เดือนว่างที่มีแต่เป้าหมายไม่นับ ไม่งั้นทุกคู่ค้าง "รอตรวจ"
    — GET /kpi-results: `is_locked` = ทุกเดือนล็อค (MIN), `locked_months`, `approved_through` → dashboard `isCellLocked(item, m)` / `approvedThroughText()` / `approvableMonths()` (ตัวเลือก "อนุมัติถึงเดือน"), Excel `isMonthLocked()` (shared/kpi-excel.ts) นับเป็นล็อค
    — Test: `api/tests/month-approval.test.js`, `kpi-excel.spec.ts`, `dashboard.spec.ts`
  - **อนุมัติ/ส่งคืนตรวจสถานะ (`services/review-status.js`):** approve-kpi อนุมัติเฉพาะ Pending/Resubmit (คืน `approved`/`skipped`), อยู่ระหว่างอุทธรณ์ = 409 `APPEAL_PENDING`,
    reject-kpi รายการที่อนุมัติ/ล็อคแล้ว = เฉพาะ super_admin (อื่น 409 `ALREADY_APPROVED`), ทั้งคู่ตรวจขอบเขตหน่วยบริการ | `/notifications/pending-kpi` นับ Pending+Resubmit (+ `pairCount`/`resubmitCount`/`appealCount`), ขอบเขต ROLE_SCOPE_*, รับ `year_bh` | Test: `api/tests/user-ssj-scope.test.js`, `dashboard.spec.ts`, `kpi-excel.spec.ts`
  - `ROLE_SCOPE_DISTRICT` = `['user_cup','admin_cup']` — เห็นทุกหน่วยบริการในอำเภอตัวเอง (ผ่าน `getDistrictId(hospcode)` → `chospital.distid`)
  - role ที่ไม่อยู่ใน constant ไหนเลย (`super_admin`, `admin_ssj` สำหรับ hospcode/อำเภอ, `admin_cup`/`admin_hos`/`admin_sso` สำหรับ dept) เห็น "ทุก" ตามที่ตาราง Role System กำหนด แม้ user record จะมี `dept_id`/`hospcode` ติดตัวอยู่ก็ตาม
  - **ห้ามเช็คแค่ `user.deptId != null`/`user.hospcode` เฉยๆ โดยไม่เช็ค role ก่อนเด็ดขาด** — ต้องเช็คผ่าน constant ทั้ง 3 นี้เท่านั้น กันบั๊กแบบเดียวกันเกิดซ้ำ
- Frontend (`dashboard.ts` `extractFilterLists()`/`clearFilters()`) **ไม่ hardcode รายชื่อ role ซ้ำอีก** — แค่
  auto-select ตัวกรองให้อัตโนมัติเมื่อรายการที่ backend กรองมาให้เหลือตัวเลือกเดียว (`if (list.length === 1) selected = list[0]`)
  — เป็นสัญญาณว่า role นั้นถูกล็อคจริงจาก backend แล้ว ไม่ต้องเดา/จำ role list ฝั่ง frontend อีกชั้น (เดิมมี logic
  ซ้ำ 2 จุดที่ไม่ sync กัน ทำให้ลืมเพิ่ม role ใหม่ในจุดหนึ่งแต่อีกจุดไม่ลืม)
- `getDistrictId(hospcode)` ใช้ `SELECT distid FROM chospital` ตรงๆ (ไม่ `CONCAT(provcode,distcode)` เอง — ตรงตามกฎ chospital ด้านบน)

### Profile Dropdown
- อยู่ที่ avatar มุมขวาบน Header
- มี: ข้อมูลโปรไฟล์ + ข้อเสนอแนะ + คู่มือ + ประวัติอัปเดต + เปลี่ยนรหัสผ่าน + ออกจากระบบ
- คลิกนอก → ปิดแบบ drain animation (ยุบหายเข้า avatar)
- ข้อเสนอแนะ/คู่มือ/ประวัติอัปเดต ไม่อยู่ใน sidebar แล้ว

### Chart + Report
- รวมเป็นหน้าเดียว (/charts) → 2 tabs: กราฟและสถิติ / รายงานสรุปผล
- ใช้ `[hidden]` เก็บ state ทั้ง 2 view (ไม่ destroy component)
- **แถบ "สรุปตัวชี้วัดของกลุ่มงาน" (28 พ.ย. 2569 — ผู้ใช้สั่ง):** key `by-dept-kpi` ทุกสิทธิ์ — `GET /report/by-dept-kpi` = `reportByIndicatorRows(user, q, { noLimit: true })` (คืน `dept_id` แล้ว) → `services/report-dept-kpi.js` `summarizeDeptKpi()` (ฟังก์ชันล้วน: ร้อยละผ่านของกลุ่มงาน = คู่ผ่าน ÷ คู่ที่มีเป้าหมาย ไม่ใช่ค่าเฉลี่ยร้อยละ)
  | AI สรุปรายแถบ `byDeptKpi()` | frontend `filterDeptKpiGroups()` / `deptKpiExcelRows()` (report.ts) — ต่างจากแถบ `by-dept` (ความครอบคลุมการบันทึก เฉพาะ admin_ssj/super_admin) | Test: `api/tests/report-dept-kpi.test.js`, `report/report.spec.ts`
- **แถบ "กลุ่มงานและสถานะการบันทึก" (29 พ.ย. 2569 — ผู้ใช้สั่ง: รวม 3 แถบ ไม่ซ้ำซ้อน):** แถบสรุปตัวชี้วัดของกลุ่มงาน + สรุปรายกลุ่มงาน + สถานะการบันทึก = แถบเดียว key `by-dept-kpi` (ทุกสิทธิ์) `deptView` = dept | indicator | hospital
  — รายกลุ่มงาน/รายตัวชี้วัด = `/report/by-dept-kpi` (`flattenDeptKpi()` ฝั่งหน้าจอ ไม่เรียก API แยก), รายหน่วยบริการ = `/report/by-hospital` (`hospitalRecordingRows()`, โหลดเมื่อเปิดมุมมอง — คีย์ตัวกรองเดิม = ไม่โหลดซ้ำ), คลิกจำนวนบันทึกแล้ว/ยังไม่บันทึก = `/report/by-dept-summary/hospitals`, "ดูที่ค้าง" = `/report/recording-missing/by-hospital/:hospcode`
  — **ทุกเส้นทางของแถบนี้ใช้ reportPairsSql + RECORDED + chartScopeClauses** (⚠️ เดิมแถบสถานะการบันทึกนับ actual_value ของ kpi_results ตรง = ไม่รวมผลงานข้อย่อย → ตัวเลขไม่ตรงแถบอื่น และรายชื่อหน่วยบริการ/ตัวชี้วัดที่ค้างไม่จำกัดขอบเขตหน่วยบริการ)
  | `/report/recording-status*` + `/report/by-dept-summary` (+ `/indicators`) ยังอยู่เพื่อความเข้ากันได้ หน้าจอไม่ใช้ | Test: `api/tests/report-dept-recording.test.js`, `report/report.spec.ts`
- **รายชื่อกลุ่มงานครบทุกกลุ่มงาน (29 พ.ย. 2569 — ผู้ใช้สั่ง):** `services/dept-roster.js` `loadDeptRoster(user, q, { ownDeptOnly })` = กลุ่มงานในขอบเขต (เปิดใช้งาน หรือมีตัวชี้วัด) + `ind_active`/`ind_inactive` (kpi_indicators.is_active = "เปิด/ปิดการบันทึก")
  — ใช้ใน recording-stats (`mergeDeptRoster()` by_dept + heatmap_dept + `dept_roster`, options.depts ครบ), by-dept-kpi (`summarizeDeptKpi(rows, roster)`), by-dept-summary | แถวว่าง `no_pairs`/`no_indicators` อยู่ท้าย ไม่นับในตัวเลขสรุป/AI, กราฟไม่รวม
  | ตัวกรองระดับตัวชี้วัด (itype/yut/main/indicator) = ซ่อนกลุ่มงานที่ไม่มีตัวชี้วัดตรง | หน้าจอ `shared/dept-note.ts` หมายเหตุใต้ชื่อ — **หัวข้อใหม่ที่แสดงรายชื่อกลุ่มงานในรายงานต้องใช้ roster นี้** | Test: `api/tests/report-dept-roster.test.js`, `dept-note.spec.ts`, `chart.spec.ts`, `report.spec.ts`
- **ตัวกรองรายงานสรุปผลครบทุกแถบ (28 พ.ย. 2569 — ผู้ใช้แจ้งเลือกแล้วตารางไม่เปลี่ยน):** ทุกแถบแสดงและใช้ year_bh/dept_id/zone/distid/itype/hostype (select ใช้ `(ngModelChange)`, id `#report-year|dept|zone|district|itype|hostype`)
  ยกเว้นรายปีงบ = ซ่อนปีงบ (`#report-year-note`) — ⚠️ เดิม: by-district ไม่ใช้ distid, by-dept ไม่ใช้ dept_id/distid, by-dept-summary/indicators|hospitals ไม่ใช้ distid (hospitals ไม่ตรวจกลุ่มงานด้วย — แก้แล้ว 403)
  — **เพิ่มแถบ/ตัวกรองใหม่ต้องเพิ่มเคสใน `api/tests/report-filters.test.js`** (ทุกแถบ × ทุกตัวกรอง เทียบคำตอบที่คำนวณจากชุดข้อมูล) + `report.spec.ts` + `tools/video-guide/e2e-report-filters.js` (ฐานทดสอบ)
- **คำที่แสดงผล "หน่วยงาน" → "กลุ่มงาน" ทั้งระบบ (28 พ.ย. 2569 — ผู้ใช้สั่ง):** ข้อความใหม่ใช้ "กลุ่มงาน" เสมอ (หมายถึง departments) — ตาราง/คอลัมน์/เส้นทาง API ไม่เปลี่ยน, ประวัติการอัปเดตเดิมไม่แก้,
  "ผู้ดูแลระบบของหน่วยงานท่าน" (หมายถึงองค์กร) คงไว้ | หัวข้ออื่นในไฟล์นี้ที่เขียน "หน่วยงาน" = กลุ่มงาน
- **ค้นหาในตารางรายงานสรุปผล (23 พ.ย. 2569):** `#report-search` / `#report-dept-search` กรองฝั่งหน้าจอด้วย `filterReportRows(rows, key, q)` (report.ts — ช่องต่อแถบใน `REPORT_SEARCH_FIELDS`, key สถานะการบันทึก = `recording-status:<มุมมอง>`)
  คำค้นแยกตามแถบ `searchByTab`, ตารางใช้ `viewData`/`deptViewData` (คำนวณใน `applySearch()` หลังโหลด — ไม่ใช่ getter) การ์ดสรุป/กราฟ/แผง AI ใช้ข้อมูลทั้งหมด, Excel ส่งออกเฉพาะแถวที่แสดง | Test: `report/report.spec.ts`
- **⚠️ 28 พ.ย. 2569 (ผู้ใช้สั่ง) แถบ "กราฟและสถิติ" = รายงานการบันทึกผลงาน เชิงปริมาณ + คุณภาพ — ไม่แสดงผ่าน/ไม่ผ่านเกณฑ์แล้ว:** `GET /report/recording-stats` → `services/recording-stats.js`
  (`loadRecordingStats` โหลดคู่จาก kpi_results ตาม `resultScopeFor` + ผลงานข้อย่อย/กรอกเองจาก kpi_summary, ตัวกรองทำในหน่วยความจำ, `computeRecordingStats`/`pairStats` ฟังก์ชันล้วน)
  ตัวชี้วัด: ร้อยละที่บันทึก (คู่ที่มีผลงาน ÷ คู่ที่ต้องกรอก) / ความครบถ้วน (เดือน ≤ `throughIndex` ไม่นับเดือนกลางไตรมาส 'quarter' และ result_manual) / ความทันเวลา (created_at ≤ สิ้นวันกำหนดส่ง `reminder_due_day` — เทียบตัวเลข YYYYMMDDhhmmss ไม่แปลง timezone)
  / สถานะตรวจสอบ (ล็อค/Approved, Resubmit+Rejected, อื่น = รอตรวจ) / ค่าผิดปกติ (`evaluatePairs` ของ data-quality) | หน้าจอ `chart/chart.ts` + `chart/recording-builders.ts`, AI สรุป `buildRecordingSummaryInput` + `RECORDING_SYSTEM_PROMPT`
  | `/report/chart-stats` (ด้านล่าง) ยังอยู่ให้ชุดทดสอบ/ระบบอื่น แต่หน้าจอไม่ใช้ | Test: `api/tests/recording-stats.test.js`, `chart.spec.ts`
- **⚠️ 28 พ.ย. 2569 ยอดรวมรายงานสรุปผล = ทุกหน่วยบริการที่ต้องกรอก:** `services/report-pairs.js` `reportPairsSql(year)` (kpi_summary UNION คู่ใน kpi_results ที่ยังไม่มีผลงาน — chospital ต้อง CONVERT collation) ใช้ใน by-indicator/hospital/district/year/by-dept-kpi
  ร้อยละ `achievement_pct` = ผลงานรวม ÷ เป้าหมายรวม × 100 (ไม่ใช่ผ่านเกณฑ์) + `recorded_hospitals`/`recorded_indicators`/`recorded_pairs` | Test: `api/tests/report-pairs.test.js`
- **แท็บกราฟใช้ `GET /report/chart-stats` เท่านั้น** (ก่อน 28 พ.ย. 2569) (ไม่ใช่ `/kpi-summary` ที่ LIMIT 500 — เดิมกราฟคำนวณจาก 500 แถวแรก
  และ SUM ค่าดิบต่างหน่วยนับข้ามตัวชี้วัด ผิดทั้งคู่ แก้แล้ว 7 ต.ค. 2569) — aggregate ใน SQL ทุกมิติในคำขอเดียว: overall,
  by_yut/by_main/by_dept/by_indicator/by_district/by_hostype, monthly, heatmap_main/heatmap_dept, distribution + options
  (ตัวเลือก dropdown ตามขอบเขต role+ปี) — scope เหมือน `/report/by-indicator` (`chartScopeClauses()`) + `i.is_active = 1`
- **เกณฑ์เดียวทั้งระบบ:** นับ "คู่" (ตัวชี้วัด × หน่วยบริการ) ผ่าน = target > 0 และ last_actual ≥ target, ร้อยละ = ผ่าน ÷ มีเป้าหมาย
  (ต้องตรงกับการ์ด `/dashboard-stats` — E2E ยืนยันแล้ว) — ร้อยละรายเดือนไม่รวมตัวชี้วัดสะสม/มีสูตร (ค่ารายเดือนไม่ใช่ผลงาน ณ เดือนนั้น)
- ⚠️ ห้ามใส่ `?` ใน regex/ข้อความ SQL ที่ส่งผ่าน `db.query(sql, params)` — mysql2 ตีความ `?` ทุกตัวเป็น placeholder แม้อยู่ใน
  string literal (ใช้ `{0,1}` แทน `?` ใน REGEXP)
- Frontend: options ของกราฟสร้างใน `chart/chart-builders.ts` (ฟังก์ชันล้วน มี unit test) + แสดงผ่าน `shared/apex-box.ts`
  (bind options object เดียว) — ชื่อยาวใช้ `wrapLabel()` ตัดหลายบรรทัด ไม่ตัดท้ายทิ้ง (ชื่อหมวดหมู่หลายตัวขึ้นต้นเหมือนกัน)
- Test: `api/tests/chart-stats.test.js`, `frontend/src/app/chart/chart.spec.ts`
- **ชุดประเภทตัวชี้วัด = KHD report_fiscal_year_config (3 ธ.ค. 2569 — ผู้ใช้ตอบคำถามทีละข้อ):** `ITYPE_KEYS` = moph (กระทรวง) / ceo_policy (ผู้ว่าฯ) / inspection_kpi (ตรวจราชการ) / rmw (รมว.) / r9 (เขตฯ) / ssj (สสจ.) — ชื่อแสดงภาษาไทยตามที่สั่ง เรียงตามลำดับนี้
  — **แหล่งเดียว:** backend `services/indicator-types.js` (khd-types.js / khd-year-fields.js / recording-stats ใช้ ITYPE_KEYS) = frontend `shared/indicator-types.ts` `ITYPE_KEYS`/`ITYPES` (dashboard, kpi-manage, indicator-badges, khd-types อ่านจากที่นี่ — **ห้ามเขียนรายการประเภทซ้ำในไฟล์อื่น**)
  — ตัด "อื่น ๆ" (`other` — KHD ไม่มี) ออกจากตัวเลือก/ป้าย/การเทียบ KHD: คอลัมน์ในฐานคงไว้ ไม่ลบข้อมูล, PUT /indicators **ไม่ส่ง other/ceo_policy/inspection_kpi = คงค่าเดิม**, ตัวชี้วัดที่มีแต่ other = "ไม่ระบุประเภท"
  — `kpi_indicators.ceo_policy`/`inspection_kpi` (เพิ่ม 3 ธ.ค. 2569 — เดิมมีเฉพาะ kpi_indicator_fiscal_year) อยู่ใน `FY_BASE_FIELDS` (VIEW = COALESCE(รายปี, ตารางหลัก)) — `rebuildIndicatorFyView()` ตรวจนิยาม VIEW (`` `k`.`คอลัมน์` `` ครบทุกค่ารายปี) ไม่ใช่แค่ชื่อคอลัมน์ (เดิมชื่อเหมือนกันแต่สูตรต่าง = ไม่สร้างใหม่)
  — **yut ของ KHD ไม่ใช่ประเภทตัวชี้วัด** (ผู้ใช้ยืนยัน: ยุทธศาสตร์ = main_yut, KHD เทียบผ่าน main_yut_id; ฟิลด์ yut ของ KHD เป็น 0/ว่างทุกแถว) — หัวข้อ "ประเภทเพิ่มเติม" (extra_types) ในการเทียบ KHD ถูกตัดออก
  — ค่าจาก KHD เข้าระบบด้วยปุ่มเดิม ("ใช้ค่า KHD" ประเภทตัวชี้วัด / "ดึงค่าทั้งปีงบจาก KHD") ไม่ดึงอัตโนมัติ | Test: `api/tests/indicator-types-khd.test.js`, `indicator-types.test.js`, `khd-types.test.js`, `shared/indicator-types.spec.ts`
- **แยกตามประเภทตัวชี้วัด (20 พ.ย. 2569 — ผู้ใช้สั่ง: แยกตามประเภทครบทุกประเภท — ชุดประเภทปัจจุบันดูข้อบน):** ธง `kpi_indicators.r9/moph/ssj/rmw/other` (หลายประเภทได้, ไม่มีธง = `none`)
  — `services/indicator-types.js` (`ITYPE_ALL`, `itypeCond()` ชื่อคอลัมน์จากรายการคงที่เท่านั้น, `addItypeFilter(clauses, col, value)` = subquery ไม่ขึ้นกับ alias, คีย์ไม่รู้จักทั้งหมด = `1 = 0`) = frontend `shared/indicator-types.ts` (`ITYPES` สีเดียวกับป้ายหน้าบันทึกผลงาน)
  | พารามิเตอร์ `itype` ใน `/report/chart-stats`, by-indicator/hospital/district/year, recording-status*, by-dept-summary*, `/report/ai-summary` + `ai-tab-summary` (คำอธิบายตัวกรอง) — **endpoint รายงานใหม่ที่รับ zone/hostype ต้องรับ itype ด้วย**
  | ⚠️ **คิวรีที่นับรายการตัวชี้วัดจาก `kpi_indicators` โดยตรง (ไม่ผ่าน kpi_results/kpi_summary) ต้องกรองที่ `i.id` ด้วย** — สรุปรายหน่วยงาน + หน้าเจาะลึกเคยกรองแค่ CTE ของ kpi_results ทำให้จำนวนตัวชี้วัดไม่เปลี่ยน (แก้ 20 พ.ย. 2569, ชุดทดสอบตรวจทุกแถบใน `indicator-types.test.js`)
  | chart-stats คืน `by_itype` ครบ 5 ประเภทแม้ไม่มีข้อมูล (+ none เมื่อมี) ด้วย UNION ALL ต่อประเภท (ไม่ใช่ GROUP BY — ตัวชี้วัดนับได้หลายประเภท) + `months` รายเดือน, `by_indicator` มีธง, `options.itypes`
  | หน้าจอ: ตัวกรอง `#chart-itype` / `#report-itype` / `#risk-itype`, ส่วนที่ 2 "แยกตามประเภทตัวชี้วัด" (`itypeRows` คำนวณตอนโหลด, `pickItype()`, `buildTypeMonthly()`), ป้ายประเภทในตารางรายตัวชี้วัด
  | **table_process ใต้ชื่อตัวชี้วัด (26 พ.ย. 2569 — ผู้ใช้สั่ง):** `<app-indicator-badges>` แสดงป้าย `data-badge="tp"` (ตัวอักษร mono สีเทา) จากคุณสมบัติตัวชี้วัด (`[tp]="false"` = ไม่แสดง) — ครบทุกตารางของหน้ารายงานสถิติเพราะใช้คอมโพเนนต์เดียวกัน
    | Excel รายงานสรุปผล (`exportExcel()` report.ts) ผ่าน `withTableProcess(rows, lookup)` (ฟังก์ชันล้วนใน indicator-badges.ts) ใส่คอลัมน์ต่อจาก kpi_indicators_name — Test: `shared/indicator-badges.spec.ts`
  | **แถบสีคุณสมบัติตัวชี้วัด (20 พ.ย. 2569 — ผู้ใช้สั่ง: เหมือนหน้าบันทึกผลงาน/จัดการตัวชี้วัด ครบทุกตัวชี้วัด):** `shared/indicator-badges.ts` `<app-indicator-badges [id]="row.indicator_id">`
    (`indicatorBadges()` ฟังก์ชันล้วน สี/ข้อความเดียวกับ dashboard getIndicatorTypes/getIndicatorOffTypeBadge/getCumulativeBadge/quarterBadgeText/getSourceBadge + ปีงบแบบ kpi-manage, แถบแหล่งที่มามีทุกตัว)
    อ่านคุณสมบัติจาก `GET /indicators` + `/hostype` ครั้งเดียวผ่าน `IndicatorMetaService` (แชร์ทุกแถว — ไม่ต้องแก้ SQL รายงาน) ไม่แสดง "สูตร" ซ้ำกับ app-formula-badge (ส่ง `[formula]="true"` ถ้าต้องการ)
    — ใช้ในตารางรายตัวชี้วัดของแถบกราฟ, report.html ทุกจุดที่มีชื่อตัวชี้วัด (ช่องชื่อห่อ `div.min-w-[240px]` — min-width บน td ไม่มีผลในตารางนี้), risk-view | **หน้าใหม่ที่แสดงชื่อตัวชี้วัดในรายงานควรใส่คอมโพเนนต์นี้** — Test: `shared/indicator-badges.spec.ts`
  | ตัวชี้วัดเสี่ยง: `services/forecast.js` แนบ `itypes` ต่อรายการ → `filterRiskItems` / `applyRiskFilters` (`itype`) — Test: `api/tests/indicator-types.test.js`, `shared/indicator-types.spec.ts`, `chart.spec.ts`
- **แผนที่ผลงานรายอำเภอ (เพิ่ม 11 ต.ค. 2569):** `<app-district-map [data] [selected] (pick)>` (`shared/district-map.ts`) วาด SVG choropleth จาก
  `shared/korat-district-shapes.ts` (32 อำเภอ, `distid` ตรงกับ `co_district.distid`, พิกัดฉายลง viewBox แล้ว ~59 KB) — **ไม่ใช้ Leaflet/แผนที่ฐานภายนอก
  โดยเจตนา** (ใช้ได้ในเครือข่ายภายใน ไม่ต้องแก้ CSP ไม่มี dependency ใหม่) ระบายสีจาก `districtMapData` (= `by_district` ที่ `with_target > 0`)
  เกณฑ์สีเดียวกับ `pctColor()` เทา = ไม่มีข้อมูลในขอบเขต/ตัวกรอง — คลิก → `onMapPick()` (กรองอำเภอ / คลิกซ้ำยกเลิก), `districtView: 'map' | 'cards'`
  สลับกับการ์ดรายอำเภอเดิม
  - ไฟล์รูปร่าง**สร้างด้วย `frontend/tools/build-district-map.js` ห้ามแก้ด้วยมือ** — ที่มา: geoBoundaries gbOpen THA ADM2 (กรมแผนที่ทหาร / OCHA ROAP,
    CC BY 3.0 IGO) + ทะเบียนชื่อ/รหัสอำเภอของ HDX; จับคู่ด้วย "ชื่ออังกฤษตรงกัน + รูปร่างครอบจุดกึ่งกลางอำเภอ" (ชื่ออำเภอซ้ำข้ามจังหวัดได้
    และการคัดด้วยจุดกึ่งกลางอยู่ในขอบเขตจังหวัดอย่างเดียวผิด — เคยได้ อ.เนินสง่า จ.ชัยภูมิ แทน อ.เทพารักษ์) — ต้องคงข้อความที่มา (attribution) ใต้แผนที่ไว้เสมอ
  - Test: `shared/district-map.spec.ts`, `chart.spec.ts`

### kpi-manager (หน้าเดียว ตารางเดียว — 27 พ.ย. 2569 ผู้ใช้สั่ง; เดิม wizard 2 ขั้น DB Compare / Export)
- หน้า kpi-manager = `<app-export-kpi>` + Form Builder embed — **คอมโพเนนต์ db-compare ถูกลบแล้ว** (ยืนยันพิมพ์ย้ายไป `shared/typed-confirm.ts`) | Report Compare อยู่ที่ kpi-manage
- แถวต่อตัวชี้วัด: ป้ายการตั้งค่า (table_process, ส่ง/ไม่ส่ง KHD = upload_excel, เกณฑ์, + รายละเอียด, `<app-indicator-badges [tp]="false">`) | ตารางในระบบ | ตารางใน KHD | ข้อมูลปีงบ (checkKpiChanges) | จัดการ
  — สถานะตาราง = `export-kpi/kpi-table-status.ts` (ฟังก์ชันล้วน: localBadge none/empty/blank/ok, khdBadge unknown/none/bad_key/different/match, canPush/canPull) จาก `GET /db-compare?year_bh=`
  (นับ `year_rows`/`year_filled`, เชื่อม KHD ไม่ได้ = `khd_available:false` + `remote: null` + status `khd_unknown` — **ไม่ใช่ "ไม่มีใน KHD"**, `remote.key_ok` = คีย์ hospcode+byear)
- **ตารางในระบบสร้างด้วยการส่งออก** (performKpiExport) — ปุ่มสร้างใน KHD = `/db-compare/create-remote` (พิมพ์ยืนยัน, ต้องมีตารางในระบบก่อน), เพิ่มคอลัมน์ในระบบ = `/db-compare/create-local` (ALTER เท่านั้น)
  ⚠️ เดิมปุ่ม "สร้างตาราง" คัดลอก DDL จากอีกฝั่ง → ตารางที่ยังไม่มีทั้งสองฝั่งสร้างไม่ได้ และแจ้ง "สำเร็จ" แม้สร้าง 0 ตาราง — `showStructureResult()` แสดงเหตุผลทุกครั้ง
- **ตัวกรองคุณสมบัติตัวชี้วัด** `#kpi-attr-filters` = `export-kpi/kpi-attr-filter.ts` (ฟังก์ชันล้วน `matchAttrFilter(ind, meta, f)` — meta = แถวเต็มจาก `IndicatorMetaService` ความหมายเดียวกับป้ายใต้ชื่อ): ประเภทตัวชี้วัด, ประเภทหน่วยบริการ (all_required นับทุกประเภท), วิธีคิดผลงาน, แหล่งข้อมูล, ส่ง KHD, ปีงบ, _items, เกณฑ์ — Test: `kpi-attr-filter.spec.ts`
- แถบกติกาการส่ง `#kpi-send-policy` (PUT /khd-sync/settings) + สถานะเชื่อมต่อ `#kpi-khd-conn` | ตัวกรอง `#filter-table-status` | **ค้นหา = onFilterChange (เลือกเฉพาะที่แสดง)** ค้นชื่อตารางได้ทั้งขีดกลาง/ขีดล่าง
  ⚠️ เดิมค้นหาไม่ล้างการเลือก → ค้น 1 ตัวแล้วส่งออกทั้งหมด และ `kpi_indicators_name` เป็น null ทำให้ applyFilters ล้มหลังส่งออก ปุ่มค้าง "กำลังส่งออก..." (พบจากการทดสอบหน้าจอ 27 พ.ย. 2569)
- **card สรุปผลตรวจสอบ (28 พ.ย. 2569 — ผู้ใช้แจ้ง: ตัวเลขใน card ไม่เท่าจำนวนแถวเมื่อกดกรอง):** `export-kpi/check-summary.ts` (ฟังก์ชันล้วน) `checkCategoryOf(ind, chk)` = has_changes | up_to_date | no_data (รวม invalid_name) | **not_exported** (upload_excel = 1 — checkKpiChanges ไม่ตรวจ) | unchecked
  → `summarizeCheck()` นับ**ต่อตัวชี้วัด**บนรายการที่ผ่านตัวกรองอื่นแล้ว (ก่อนกรองสถานะตรวจ) ใน `applyFilters()`, ตัวกรองใช้ `matchCheckFilter()` ตัวเดียวกัน, `setCheckFilter()` = กรอง + เลือกเฉพาะที่แสดง
  ⚠️ เดิม card นับ table_process ไม่ซ้ำ + ไม่สนตัวกรองอื่น + ตัวที่ปิดส่งออกนับ "ยังไม่ตรวจ" แต่ตัวกรองไม่มีข้อมูลแสดงรวม — **ห้ามนับ card แยกจากกติกาของตัวกรองอีก** (จำนวนตารางแสดงประกอบใน `summary.tables`)
- **ส่งข้อมูลเข้า KHD = ขั้นที่ 5 ในหน้าเดียวกัน (28 พ.ย. 2569 — ผู้ใช้สั่ง; เดิม modal ทุกตารางทุกปี):** `khd-sync-scope.ts` `khdSyncScope(indicators, selected)` → `POST /sync-to-khd/preview { indicator_ids, year_bh }` (ไม่ส่ง = ทุกตาราง/ทุกปีแบบเดิม, คืน `excluded` + `indicator_ids` ต่อตาราง)
  → `/sync-to-khd/execute { tables, year_bh }` = `performSyncToKhd(…, { yearBh })` ส่งเฉพาะแถว byear นั้น | `syncStale` (ลายเซ็นปีงบ + รายการที่เลือก) เปลี่ยน = ปุ่มส่งปิดจนกว่าจะตรวจแผนใหม่ | ส่ง/ส่งออกเสร็จ = ตรวจแผนใหม่เอง
  — ชื่อตารางส่งออก = table_process แปลงขีดกลางเป็นขีดล่าง ทั้ง preview และ `khdExportableTables()` (⚠️ เดิมเทียบชื่อดิบ: ตัวชี้วัดที่มีขีดกลางส่ง KHD ไม่ได้) | `loadStructure()` ต้อง markForCheck (zoneless — เรียกจาก callback เดิมได้ NG0100)
  — Test: `api/tests/khd-sync-scope.test.js`, `check-summary.spec.ts`, `export-kpi.spec.ts` | ทดสอบหน้าจอ `tools/video-guide/e2e-khd-sync.js` (`VG_KHD_MOCK_DB=khups_khd_mock_test node start-backend.js` = KHD จำลองบนเครื่องทดสอบ)
- Test: `api/tests/kpi-manager-export.test.js` (KHD จำลอง), `export-kpi.spec.ts`, `kpi-table-status.spec.ts` | ทดสอบหน้าจอ `tools/video-guide/e2e-kpi-manager.js` + ตรวจทุกตาราง `verify-export-all.js` (ฐานทดสอบ)

### Form Builder (kpi-manage)
- ปุ่ม `fa-clipboard-list` (สีม่วง) ในคอลัมน์ "จัดการ" ของแต่ละ indicator (super_admin)
- กดแล้วเปิด `<app-form-builder #formBuilder [embedded]="true">` modal
- `embedded` flag ซ่อน UI หลักของ form-builder (header + ตาราง + tips) เหลือเฉพาะ modal
- Public method `openForIndicator(item)` — enrich item ด้วย `schema_id` แล้วเปิด `openCreateForm()`

### Layout (Glassmorphism)
- Outer: `.layout-bg-gradient` class — gradient mint→teal→pink (light) / slate→teal→dark (dark)
- 3-layer SVG waves + sparkle dots (decorative, opacity 70%/22%)
- Sidebar: `bg-white/65 backdrop-blur-xl` + `border-white/60` — text-green-800/900
- Header: เหมือน sidebar — รวม theme toggle + bell + profile + feedback icon
- Main: `flex-1 overflow-hidden min-w-0` → `<div h-full w-full overflow-y-auto overflow-x-hidden card-scroll>`
- **`min-w-0` บน flex chain** สำคัญ — กัน table `min-w-[1600px]` ดันหน้ากว้างเกินจอ
- **ลากลงเพื่อรีเฟรช (29 พ.ย. 2569):** `html, body { overflow: hidden }` + เลื่อนในกล่องภายใน → เบราว์เซอร์มือถือไม่ทำ pull-to-refresh เอง — `shared/pull-to-refresh.ts` `<app-pull-to-refresh>` ใน app.html
  (touch listener แบบ passive ทั้งเอกสาร นอก Angular zone, `canStartPull()`: ทุกกล่อง overflow-y ที่ครอบต้อง scrollTop 0, ไม่ใช่ช่องกรอก/`.swal2-container`/ชั้น position fixed/`[data-no-ptr]`/ตัวน้องคิดดี, ไม่ทำงานเมื่อ focusMode$ = โหมดแก้ไข/ลบ) → `location.reload()`
  — พื้นที่ใหม่ที่ลากลงแล้วไม่ควรรีเฟรช (เช่น canvas วาด) ใส่ `data-no-ptr` | Test: `shared/pull-to-refresh.spec.ts`
- Mobile menu: `bg-white/85 backdrop-blur-xl` ตรงกลางจอ (top-[84px])
- Dark mode: ดูหัวข้อ "Dark Mode" ในหมวด 8 (โทน slate-teal ตัวแปร `--dk-*` + กฎสีอัตโนมัติจาก `tailwind.dark-theme.js`)

### Page Sizing Pattern (ทุกหน้าต้อง fit จอ + ไม่ scroll body)
- Outer: `<div class="p-6">` (ไม่ใช่ `<ng-container>` ตรงๆ — กัน card ติดขอบ)
- Card: `<div class="bg-white rounded-2xl shadow-sm border border-gray-100">`
- Scrollable area inside: `style="max-height: calc(100vh - Npx)"` + `overflow-auto card-scroll`
  - dashboard: `100vh - 240px` (kpi-table-wrapper) | sticky thead z-20
  - users: `100vh - 320px` mobile / `65vh` desktop | sticky thead
  - audit-logs: `100vh - 320px` table / `100vh - 340px` cards | sticky thead
  - kpi-setup: `100vh - 320px` overflow-auto (sticky thead มีอยู่แล้ว)
  - notifications: `100vh - 230px`
  - online-users: `100vh - 280px` | sticky thead
  - kpi-manage: `100vh - 280px` desktop / `100vh - 320px` mobile
  - announcements: `100vh - 250px`
  - settings: `100vh - 100px` (กล่องเลื่อน `#settings-scroll`) + **เมนูหัวข้อซ้าย** (23 พ.ย. 2569) `SETTINGS_SECTIONS` ใน settings.ts — ส่วนใหม่ในหน้าตั้งค่าต้องเพิ่มในรายการ + `id="set-<id>" data-settings-section` (superOnly = ส่วนที่อยู่ใต้ `*ngIf="isSuperAdmin"`; spec ตรวจลำดับตรงกับหน้า)
  - charts: `100vh - 200px` (chart + report views)
- Sticky thead pattern: `<thead class="... sticky top-0 z-20 shadow-md">`

### Background Tone (Mint Theme)
- `styles.css` global override `.bg-white` → `rgba(232, 245, 238, 0.92)` (mint อ่อน #e8f5ee)
- รวมไปถึง `bg-white/65 /70 /80 /85` — ใช้ mint base กับ opacity ต่างกัน
- ทำให้ทุกการ์ด/ตาราง/modal มีโทนเดียวกับ sidebar (ไม่ต้องแก้ component)

### Login / Register UI
- Background: `layout-bg-gradient` mint→teal→pink + 3-layer SVG waves + sparkle dots
- Logo: `bg-white rounded-full p-1` (กรอบบาง ~1mm) + shadow 2 ชั้น (เขียวเรืองรอง + เงาดำ)
- Glassmorphism login card: `bg-white/65 backdrop-blur-xl rounded-3xl border-white/60`
- ปุ่ม ThaID: bg-white + border + img object-contain (h-full w-auto)
- ปุ่ม ProviderID: bg-white + border + img object-contain (h-full w-auto p-2)
- Badge "รอเปิดใช้": ห่อปุ่มด้วย `<div class="relative">` แล้ววาง badge เป็น sibling (ไม่ถูก `overflow-hidden` clip)
- Register: `registerMode: 'choose' | 'manual'` — modal เลือก 3 วิธีก่อนเข้าฟอร์ม
- **เงื่อนไขชื่อผู้ใช้ตอนลงทะเบียน (3 ธ.ค. 2569 — ผู้ใช้สั่งลดการตรวจสอบ):** `POST /register` (routes/auth.js) และ `register.ts` `validateUsername()` (**ต้องตรงกัน**) — บังคับเฉพาะ**ขั้นต่ำ 6 ตัวอักษร** ไม่จำกัดชนิดอักขระ (ภาษาไทย/ช่องว่างได้) + ต้องเป็นข้อความ (`typeof`)
  — ⚠️ **รหัสผ่านไม่เปลี่ยน** (ผู้ใช้สั่งเฉพาะชื่อผู้ใช้ — เคยตีความผิดไปลดรหัสผ่านแล้วต้องย้อน): ≥ 6 ตัว + พิมพ์เล็ก + พิมพ์ใหญ่ + ตัวเลข + อักขระพิเศษครบ + ชุดอักขระ a-z A-Z 0-9 อักขระพิเศษ ทั้ง API และ `validatePassword()` — คำสั่งที่ไม่ตรงกับโค้ด (เงื่อนไขที่บอกไม่มีอยู่ในช่องนั้น) ให้ถามผู้ใช้ก่อน
  | Test: `api/tests/register-username.test.js` (ล็อกกฎรหัสผ่านเดิมด้วย; ทุกคำขอตั้งเบอร์โทรไม่ครบโดยตั้งใจ → หยุดที่ด่านเบอร์โทร ไม่สร้างผู้ใช้/ไม่ส่งแจ้งเตือนออกนอกเครื่อง), `register/register.spec.ts`

## 7. Naming Conventions

### Files
- Component: `kebab-case/kebab-case.ts` + `.html` (เช่น `kpi-manage/kpi-manage.ts`)
- Service: `services/auth.ts`
- Guard: `guards/admin-guard.ts`

### API Routes
- GET/POST/PUT/DELETE + noun (เช่น `/kpi-results`, `/users/:id`, `/feedback`)
- Nested: `/feedback/:id/replies`
- Action: `/bulk-add-kpi`, `/unlock-kpi-all`, `/refresh-summary`
- DB Compare (2 ทิศทาง): `/db-compare/create-local`, `/db-compare/sync-data` (KHD→Local), `/db-compare/create-remote`, `/db-compare/sync-to-khd` (Local→KHD)

### Database
- Table: `snake_case` (เช่น `kpi_results`, `kpi_main_indicators`)
- Column: `snake_case` (เช่น `year_bh`, `dept_id`, `is_active`)
- Form table prefix: `form_` (เช่น `form_kpi_tab_001`)

## 8. Styling Rules

### Tailwind CSS
- ใช้ Tailwind utility classes ตรงๆ (ไม่สร้าง custom CSS ยกเว้นจำเป็น)
- สี theme: green (primary), teal (feedback), indigo (kpi-manager), amber (edit), red (danger)
- Rounded: `rounded-xl` (ปุ่ม), `rounded-2xl` (card)
- Shadow: `shadow-sm` (card), `shadow-md` (ปุ่ม)

### Dark Mode (ปรับโทนใหม่ทั้งระบบ 11 พ.ย. 2569)
- ใช้ `darkMode: 'class'` ใน tailwind.config.js (`ThemeService` ใส่ `.dark` ที่ `<html>`, จำค่าใน localStorage `kpi_dark_mode`)
- **โทนเดียวทั้งระบบ = slate-teal** (เข้ากับธีมมิ้นต์ของโหมดสว่าง) — ตัวแปรใน `styles.css` `:root.dark`: `--dk-bg/--dk-surface/--dk-surface-2..4/--dk-border/--dk-text/-2/-3/--dk-accent`
  ⚠️ เดิมการ์ดเป็นสีม่วงเทา (#1e1e2e/#24243a) คนละโทนกับพื้นหลัง และพื้นพาสเทล/ข้อความสีเข้มไม่ถูกปรับ → กล่องขาวจ้า/ข้อความอ่านไม่ออก — **ห้ามใช้ `dark:bg-[#1e1e2e]` หรือสีม่วงเทาอีก**
- **`frontend/tailwind.dark-theme.js` (plugin)** สร้างกฎ `.dark` ให้ utility สีที่ใช้จริงใน src/ อัตโนมัติ (สแกน .html/.ts ตอน build): พื้น `bg-*-50…300` (+ `/opacity`, `hover:`, `from-/via-/to-`)
  = สีเฉด 500 ผสมบนพื้นการ์ดเป็นสีทึบ (คอลัมน์ตรึงยังบังเนื้อหาที่เลื่อนผ่าน), `text-*-500…900` → เฉดสว่าง, `border-/divide-/ring-*-100…300` → จาง, สีกลาง (gray/slate…) + ขาว → ตัวแปร `--dk-*`
  — พื้นหลังข้าม element ที่มี `checked:bg-*` (สวิตช์ peer-checked — เคยทำให้สวิตช์เปิดดูเหมือนปิด) | ค่า `SURFACE` ในไฟล์ต้องตรงกับ `--dk-surface`
  — **ไม่ต้องเขียน `dark:` ให้สีพาสเทลเอง** | เพิ่มคลาสสีใหม่ระหว่าง `ng serve` ต้องเริ่ม ng serve ใหม่ (plugin โหลดครั้งเดียวต่อ process; `ng build` สร้างใหม่ทุกครั้ง)
- `styles.css` ครอบคลุมเพิ่ม: ช่องกรอก/placeholder/disabled, ตาราง, SweetAlert2 (รวม HTML ที่ใช้ inline style สีขาว), ApexCharts (ตัวอักษร/กริด/tooltip), แถบเลื่อน
  — **ตราหน่วยงาน (login/register) ใส่คลาส `logo-frame`** = คงพื้นขาวหลังตรา + วงแสงเขียวในโหมดมืด (PNG พื้นโปร่ง ตัวอักษรขอบตราสีเข้ม บนพื้นมืดมองไม่เห็น)
  — สไตล์ของ component ใช้ `:host-context(.dark)` (เช่น ป้ายสถานะ/คอลัมน์ตรึงใน dashboard.css) | หน้า login/register ใช้คลาส `layout-bg-gradient` (เดิม inline style สีอ่อน → โหมดมืดพื้นยังสว่าง)
- ตรวจด้วยภาพหน้าจอจริงทุกครั้งที่แก้ (ทั้งโหมดมืดและสว่าง — โหมดสว่างต้องไม่เปลี่ยน)

### Responsive
- Mobile first: `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4`
- Mobile card view + Desktop table view
- ซ่อน/แสดง sidebar: `lg:hidden` / `hidden lg:block`

### Font
- Thai: Sarabun (`@fontsource/sarabun`)
- Icon: Font Awesome 7 (`@fortawesome/fontawesome-free`)

## 9. Security Rules

### ห้ามทำ
- ❌ API endpoint ไม่มี `authenticateToken` (ยกเว้น public)
- ❌ ปุ่มลบแสดงให้ role อื่นที่ไม่ใช่ super_admin
- ❌ SQL Injection — ใช้ parameterized queries เสมอ `?`
- ❌ เก็บ password เป็น plain text — ใช้ bcrypt.hash
- ❌ เก็บ cid (เลขบัตร) เป็น plain text — ใช้ SHA-256 hash

### ต้องทำ
- ✅ ทุก endpoint ตรวจ role + dept scope
- ✅ Rate limiting: loginLimiter (15 min window), apiLimiter (300/min)
- ✅ Helmet headers ทุก request
- ✅ CORS enabled
- ✅ JWT expiry 8 ชั่วโมง

## 9.4 ⚠️ ฐานข้อมูล `khups_kpi_db` คือฐานข้อมูลใช้งานจริง — ห้ามสร้าง/ลบผู้ใช้เพื่อการทดสอบ

- `.env.dev` (backend พอร์ต 3700) และ container production (`khups_kpi_backend`, พอร์ต 8830) ใช้ฐานข้อมูล**เดียวกัน** (`khups_kpi_db` บนเครื่องนี้)
  — ไม่มี "ฐาน dev" แยก ทุกอย่างที่ทำผ่าน dev server หรือสคริปต์ที่โหลด `.env.dev` กระทบข้อมูลจริงทันที
- `kpi_results.user_id → users.id` **เดิมเป็น ON DELETE CASCADE** (`DELETE FROM users` ลบผลงานทุกแถวที่ผู้ใช้นั้นเป็นเจ้าของ โดยไม่มี log ระดับแอป)
  — **แก้เป็น ON DELETE RESTRICT แล้ว** (constraint `fk_kpi_results_user`, auto-migration ท้าย `migrationsReady`) และ `DELETE /users/:id` ตรวจ
  `countUserKpiResults()` ก่อน → 400 `code: 'USER_HAS_KPI_RESULTS'` (ข้อความให้ "ปิดการใช้งาน" แทน); การลงทะเบียนซ้ำหลังถูกปฏิเสธก็ไม่ลบบัญชีเดิมที่มีผลงาน
  — **ห้ามเปลี่ยน FK นี้กลับเป็น CASCADE/SET NULL** | Test: `api/tests/user-delete-guard.test.js` | `cleanupTestUsers()` ในชุดทดสอบลบผลงานของผู้ใช้ทดสอบก่อนลบผู้ใช้
  (`kpi_results.indicator_id → kpi_indicators` ยังเป็น CASCADE — `DELETE /indicators/:id` ตรวจผลงานก่อนลบอยู่แล้ว)
- **เหตุการณ์จริง 11 ต.ค. 2569:** บัญชีทดสอบชั่วคราวที่สร้างด้วย INSERT ตรง (รหัสอัตโนมัติ) ได้รหัสซ้ำกับ `user_id` ของแถวผลงานเก่าที่เจ้าของเดิมไม่มีอยู่แล้ว
  (แถวกำพร้า) → ลบบัญชีทดสอบ = ลบผลงานเก่า ~17,400 แถว (มีผลงาน ~3,300 ช่อง) — ดู `docs/fix-log.md`
  — กู้คืนแล้ว 781 คู่ (9,350 แถว) จากสำเนาใน `kpi_summary` ด้วยความเห็นชอบของผู้ใช้ (เจ้าของแถว = super_admin, log `RECOVER_KPI_RESULTS`,
  รหัสแถวที่เพิ่มอยู่ใน `backups/rescue-2026-10-11/recovered-ids.json`) ส่วนแถวที่มีแต่เป้าหมาย ~8,000 แถวไม่มีสำเนา (สร้างใหม่ได้ด้วย "เพิ่ม KPI ทุกหน่วยบริการ")
- **กฎ:**
  - ❌ ห้าม INSERT/DELETE แถวใน `users` ของ `khups_kpi_db` เพื่อทดสอบ/ถ่ายภาพหน้าจอ ไม่ว่าจะได้รับอนุญาตให้ "สร้างบัญชีทดสอบ" หรือไม่ —
    ต้องอธิบายความเสี่ยงนี้และเสนอทางเลือกด้านล่างแทน
  - ✅ การทดสอบหน้าจอจริง (Playwright) ที่ต้องใช้บัญชีทดสอบ ต้องรันกับ**ฐานข้อมูลแยก**: backend อีก 1 ตัวที่ชี้ `khups_kpi_test_db` (หรือ container
    ตาม `api/tests/ci/load-ci-db.js`) บนพอร์ตอื่น + frontend ที่ชี้ไป backend ตัวนั้น — ห้ามชี้ `localhost:3700`
  - ✅ ถ้าจำเป็นต้องดูข้อมูลจริงบนหน้าจอ ให้ใช้บัญชีที่ผู้ใช้จัดให้ (ไม่สร้าง/ไม่ลบ) และทำเฉพาะการอ่าน
  - ✅ ก่อน/หลังงานใดที่แตะฐานข้อมูลจริง ให้นับแถว `kpi_results` (ทั้งหมด + ที่มีผลงาน) เทียบกัน — "ไม่มีคำขอ POST/PUT/DELETE" ไม่พอ
  - ⚠️ ก่อน refresh `kpi_summary` ถ้าพบคู่ใน `kpi_summary` ที่ไม่มีแถวใน `kpi_results` ให้หยุดและสำรอง summary ก่อน (อาจเป็นสำเนาเดียวของข้อมูลที่หาย —
    เหตุการณ์ 11 ต.ค. กู้ได้เพราะ summary ยังไม่ถูกสร้างใหม่)

## 9.5 Automated Tests (ต้องผ่านทั้งหมดก่อน commit ทุกครั้ง)

- **API (Jest + supertest)** — `cd api && npm test` — ไฟล์ใน `api/tests/` (login, permissions, error-monitoring,
  session, data-entry-lock, public-endpoints, kpi-formula, result-formula)
  - ⚠️ `build.bat` ตัด devDependencies ออก (`npm install --production`) — ก่อนรัน test ต้อง `npm install` และหลังรันเสร็จ
    ถ้ากำลังจะ deploy ให้ `npm prune --omit=dev` คืนสภาพ (api/node_modules ถูก COPY เข้า Docker image ตรงๆ)
  - **ต้องรันบน database ทดสอบแยก `khups_kpi_test_db` เท่านั้น** ผ่านไฟล์ `api/.env.test` (copy จาก `.env.dev` แล้วเปลี่ยน
    `DB_NAME=khups_kpi_test_db`, gitignore แล้ว) — `tests/setup.js` **ปฏิเสธการรัน** ถ้า DB_NAME ไม่มีคำว่า "test"
    เพราะ tests ลบข้อมูล (users ขึ้นต้น `test_`, `error_logs` ทั้งหมด) — ห้ามแก้ guard นี้ออกเด็ดขาด
  - สร้าง test DB: `mysqldump --no-data khups_kpi_db` → import เข้า `khups_kpi_test_db` + copy ข้อมูลอ้างอิง (departments,
    chospital, co_district, chostype, main_yut, kpi_main_indicators, kpi_indicators, kpi_sub_indicators, system_settings,
    role_page_access, role_action_access) — **ห้าม copy users / kpi_results จริง**
  - `api/node_modules` ต้องติดตั้ง devDependencies ด้วย (`npm install`) — build.bat รัน `npm install --production` ก่อน
    docker build ซึ่งตัด dev deps ออกให้เอง
- **Frontend (Vitest ผ่าน `ng test`)** — `cd frontend && npx ng test --watch=false` — spec ใช้ `testProviders` จาก
  `src/app/testing/test-providers.ts` (HttpClientTesting + Router + Toastr) เสมอ — มี regression test ของบั๊กจริง
  (ปีงบเด้งกลับ, ปีงบ ต.ค., กำลังดำเนินการ (เดิม "รอดำเนินการ"), เลือกคอลัมน์) ใน `dashboard.spec.ts` / `fiscal-year.util.spec.ts`
  - ⚠️ **รัน `ng test` จาก PowerShell (cwd `D:\…` ตัวใหญ่) เท่านั้น — ไม่ใช่ Git Bash** (cwd เป็น `d:\…` ตัวเล็ก): Windows นับ path ต่างตัวพิมพ์เป็นคนละโมดูล → Vitest โหลดซ้ำ 2 ชุด
    ทุกไฟล์ล้ม "Vitest failed to find the runner" ที่ `angular:test-bed-init` ก่อนรันเทสต์ใดเลย (พบ 3 ธ.ค. 2569; `--include` ไฟล์เดียวก็เป็น) — ใช้ PowerShell tool: `Set-Location D:\…\frontend; npx.cmd ng test --watch=false`
  - ⚠️ Angular unit-test builder ตั้ง Vitest **`isolate: false`** — `localStorage`/ตัวแปรโกลบอลรั่วข้ามไฟล์ทดสอบใน worker เดียวกัน (ลำดับไฟล์เปลี่ยนเมื่อเพิ่ม/ลบ spec) → spec ที่เขียน `localStorage` ต้องล้างใน `afterEach`
    (เคยเป็น: `auth.spec.ts` ทิ้ง `kpi_page_access { settings: false }` → `settings.spec.ts` ล้มด้วย `window.matchMedia is not a function` จาก Swal "Access Denied" — แก้ 3 ธ.ค. 2569) | แอปเป็น zoneless: แก้ค่าในคอมโพเนนต์ตรงๆ แล้วเรนเดอร์ใหม่ต้อง `(component as any).cdr.markForCheck(); fixture.detectChanges();` ไม่งั้น NG0100
- Integration test ที่ใช้ transaction (ลบ/refresh summary ฯลฯ) ต้อง `await migrationsReady` (export จาก server.js) ใน `beforeAll`
  ก่อนเริ่ม — migration ตอน startup (ALTER TABLE) ยังรันอยู่ระหว่าง test แรกๆ ทำให้เกิด MDL deadlock แบบสุ่ม ("Deadlock found when
  trying to get lock" แต่ไม่ปรากฏใน SHOW ENGINE INNODB STATUS)
- แก้บั๊กใหม่ → **เพิ่ม regression test ทุกครั้ง** และยืนยันว่า test fail กับโค้ดเดิมก่อนแก้จริง (ไม่ใช่ test ที่ผ่านเสมอ)
- **CI (GitHub Actions — `.github/workflows/ci.yml`, เพิ่ม 11 ต.ค. 2569):** รันทุก push เข้า `main` และทุก Pull Request — 2 งาน:
  `api` (Jest บน service container `mariadb:10.11`) และ `frontend` (`ng test` + `ng build`) — ไม่ deploy ไม่ใช้ secret
  - ฐานข้อมูลของ CI สร้างจากศูนย์ด้วย `node api/tests/ci/load-ci-db.js` = `api/tests/ci/schema.sql` (โครงสร้างตารางหลัก ไม่มีข้อมูล) +
    `seed.sql` (ข้อมูลอ้างอิงขั้นต่ำ: อำเภอ, ประเภทสถานบริการ, หน่วยบริการ 116 แห่ง, หน่วยงาน, ตัวชี้วัดตัวอย่างสังเคราะห์) — ที่เหลือมาจาก auto-migration
    ตอน `require('../server')` — ใช้สคริปต์เดียวกันนี้เตรียม test DB บนเครื่องใหม่ได้ (ทำงานเฉพาะฐานข้อมูลว่างที่ชื่อมีคำว่า "test")
  - ⚠️ **repo เป็นสาธารณะ: ห้ามใส่ users / kpi_results / login_logs / system_settings ที่มีค่าจริงลง `seed.sql`** (system_settings ในเครื่องมี
    รหัสผ่าน SMTP/โทเคน) — ชุดทดสอบต้องสร้างข้อมูลของตัวเองและลบทิ้งเอง ไม่พึ่งข้อมูลจริงในฐานข้อมูล
  - เพิ่มตารางใหม่ที่**ไม่มี** `CREATE TABLE IF NOT EXISTS` ใน server.js → ต้องเพิ่มใน `schema.sql` ด้วย (คอลัมน์ใหม่ผ่าน auto-migration ไม่ต้อง)
  - frontend ติดตั้งด้วย `npm ci --legacy-peer-deps` — `package-lock.json` ปัจจุบันมี `@angular/animations` 21.2 คู่กับ `@angular/core` 21.1
    (peer ไม่ตรง) `npm ci` เฉยๆ จะ ERESOLVE — เครื่องใหม่ก็ต้องใช้ flag นี้จนกว่าจะปรับรุ่น Angular ให้ตรงกัน
  - ทดสอบ workflow บนเครื่องได้ด้วย container ชั่วคราว: `docker run -d --name khups_ci_verify -e MARIADB_ROOT_PASSWORD=ci_root_pw -p 33106:3306
    mariadb:10.11` แล้วตั้ง `DB_HOST=127.0.0.1 DB_PORT=33106 DB_USER=root DB_PASSWORD=ci_root_pw DB_NAME=khups_kpi_test_db` รัน loader + `npm test`
    (ตัวแปรใน shell ชนะค่าใน `.env.test`) เสร็จแล้ว `docker rm -f khups_ci_verify`
- `db` (db.js) เป็น **promise pool** — ใช้ `const [rows] = await db.query(...)` เท่านั้น **ห้ามส่ง callback** เข้า db.query
  (callback จะไม่ถูกเรียกเลย → Promise ค้างตลอดไป — เคยเป็นบั๊กจริงที่ทำให้ `/errors/report` ค้างและไม่เคยส่ง alert)

## 10. Docker & Deploy

### Ports
| Service | Dev | Production |
|---------|-----|------------|
| Frontend | 4500 | 8881 |
| Backend | 3700 | 8830 |
| MySQL | 3306 | 3306 |

### Build & Deploy

**`node_modules` ไม่อยู่ใน git** (`.gitignore` = `node_modules/` ทุกระดับ — เอาออกจาก git เมื่อ 6 ต.ค. 2569) — clone ใหม่ต้องรัน
`npm ci` ใน `api/` และ `npm ci --legacy-peer-deps` ใน `frontend/` (ดูเหตุผลในหัวข้อ CI ของ 9.5) ก่อน build เสมอ (`build.bat` รัน `npm install --production` ใน api ให้แล้ว) — ห้าม
`git add -f` node_modules กลับเข้า repo (`api/Dockerfile` ใช้ `COPY node_modules/` จาก host ที่ติดตั้งไว้แล้ว ไม่ใช่จาก git)

```bash
# Dev
./dev.bat

# Production — ใช้ build.bat (แนะนำ) หรือทำตามขั้นตอนเดียวกันด้วยมือ
build.bat
```

**สรุปการ build (28 พ.ย. 2569 — ผู้ใช้สั่ง):** `build.bat` เรียก `tools/build-info.ps1` แสดงวันเวลา (ปฏิทินไทย) ที่อัปเดตล่าสุด = commit ล่าสุด, ไฟล์ที่ยังไม่ commit, และรายการ commit ตั้งแต่ deploy สำเร็จครั้งก่อน ทั้งตอนเริ่มและท้ายสรุป (+ เวลาเริ่ม/เสร็จ/ใช้เวลา)
— deploy สำเร็จ = บันทึก `.last-deploy` + ต่อท้าย `build-history.log` (ล้มเหลวบันทึกด้วย, ทั้ง 2 ไฟล์ gitignore) | `build.bat info` = ดูสรุปอย่างเดียว ไม่ build

**⚠️ สำคัญมาก — Docker ไม่ได้ build จาก source โดยตรง:** `api/Dockerfile` copy `api/dist/`
(ไม่ใช่ `api/server.js`) และ `frontend/Dockerfile` copy `frontend/dist/` (ไม่ใช่ผลลัพธ์ดิบจาก
`ng build` ที่อยู่ใน `dist/kpi-web/browser/`) — ทั้งสองเป็นไฟล์ **pre-built ที่ต้องเตรียมเองก่อน**
`docker compose up -d --build` เสมอ ไม่งั้น Docker จะใช้ `dist/` เก่าที่ค้างจากรอบก่อนหน้าเงียบๆ
โดยไม่มี error ใดๆ (container ขึ้น "Healthy" ปกติ แต่โค้ดที่รันจริงเป็นของเก่า):
**⚠️ เพิ่มไฟล์ .js ใหม่ในราก `api/` ที่ server.js `require('./xxx')` → ต้องเพิ่มชื่อไฟล์ใน `ROOT_FILES` ของ `api/scripts/build.js`
ด้วยเสมอ** (ปัจจุบัน: server.js, db.js, db-remote.js, kpi-formula.js, kpi-rollup.js, khd-mapping.js, kpi-target.js, kpi-anomaly.js, kpi-forecast.js — ไฟล์ในโฟลเดอร์ core/ lib/ migrations/ services/ routes/ jobs/ data/
ถูกคัดลอกทั้งโฟลเดอร์อัตโนมัติ — data/ = ไฟล์ข้อมูลที่อ่านตอนรัน เช่น help-kb.json) — ไม่งั้น Docker image ไม่มีไฟล์นั้น →
container backend crash `Cannot find module` (unhealthy) ตอน deploy ทั้งที่ test ผ่านหมด (test รันจาก `api/` ตรงๆ) — เกิดจริงแล้ว
7 ต.ค. 2569 กับ `kpi-formula.js` — มี `api/tests/build.test.js` คุมไว้ (fail ถ้า require local ไฟล์ที่ไม่อยู่ใน build list)
```bash
# 1) Backend — แค่ copy ไฟล์ (api/package.json "build" script)
cd api && npm run build && cd ..

# 2) Frontend — ng build + flatten dist/kpi-web/browser/* -> dist/ (ต้องใช้ base-href ถูกต้อง)
cd frontend && npm run build -- --base-href /khupskpi/
# Windows: flatten ด้วย xcopy (ดู build.bat) | git-bash: MSYS_NO_PATHCONV=1 กัน path ถูกแปลงเป็น Windows path ผิดๆ
cd ..

# 3) แล้วค่อย build+deploy Docker
docker compose down && docker compose up -d --build
docker builder prune -af
```
ถ้าใช้ Bash tool (git-bash) รัน `ng build -- --base-href /khupskpi/` ตรงๆ **ต้องใส่ `MSYS_NO_PATHCONV=1`**
นำหน้าเสมอ ไม่งั้น MSYS จะแปลง `/khupskpi/` เป็น Windows path (เช่น `C:/Program Files/Git/khupskpi/`)
ทำให้ asset ทั้งหมดโหลดผิด — ตรวจสอบด้วย `grep '<base href' frontend/dist/index.html` ก่อน deploy ทุกครั้ง

### Nginx
- Frontend serve static files ที่ `/khupskpi/`
- Proxy API ที่ `/khupskpi/api` → backend:8830
- SPA fallback: `try_files $uri $uri/ /khupskpi/index.html`

## 11. Do's and Don'ts

### DO
- เพิ่ม `cdr.detectChanges()` หลัง async subscribe ที่เปลี่ยนค่า
- ใช้ `h.distid` แทน `CONCAT(h.provcode, h.distcode)` ทุกที่
- เพิ่ม auto-migration ใน server.js สำหรับ column/table ใหม่
- ใช้ `Swal.fire()` สำหรับ dialog ทุกที่ (ไม่ใช่ alert/confirm)
- เพิ่มคำแนะนำขั้นตอน (ซ่อนได้) ในหน้าที่ซับซ้อน
- อัปเดต help.html + `changelog/changelog-data.ts` (CHANGELOG — ย้ายจาก changelog.ts 22 พ.ย. 2569, น้องคิดดีแจ้งรุ่นล่าสุดจากไฟล์นี้) ทุกครั้งที่เพิ่มฟีเจอร์
- อัปเดตเล่มผลงาน `docs/ชำนาญการ.docx` ทุกครั้งที่แก้ไข/เพิ่มฟีเจอร์ **และทดสอบความถูกต้องเรียบร้อยแล้ว** (ดูหัวข้อ 13)

### DON'T
- ❌ สร้าง NgModule — ใช้ standalone component เท่านั้น
- ❌ ใช้ constructor injection — ใช้ `inject()` function
- ❌ สร้าง CSS class ใหม่ — ใช้ Tailwind utility
- ❌ hardcode port/URL — ใช้ environment.ts + .env
- ❌ ใช้ `CONCAT(h.provcode, h.distcode)` — ใช้ `h.distid`
- ❌ ใช้ `any[]` type annotation ใน .js file (JavaScript ไม่ใช่ TypeScript)
- ❌ ใส่ escaped backtick `\`` ใน .js file — ใช้ backtick ตรงๆ
- ❌ DELETE + INSERT สำหรับ sync — ใช้ UPSERT (INSERT...ON DUPLICATE KEY UPDATE)
- ❌ ลืม dept_id filter ใน endpoint ที่ดึงตัวชี้วัด
- ❌ ลืมเพิ่ม route ใน app.routes.ts + เมนูใน layout.html (sidebar หรือ profile dropdown)
- ❌ เพิ่มเมนูใน sidebar สำหรับ feedback/help/changelog (อยู่ใน profile dropdown แล้ว)
- ❌ สร้าง route /reports แยก (รวมกับ /charts เป็น tab แล้ว)
- ❌ เรียก API ใน ngOnDestroy โดยไม่ตรวจ isLoggedIn() ก่อน
- ❌ Report endpoint ดึงจาก `kpi_results` ตรง — ต้องใช้ `kpi_summary` เสมอ (เร็วกว่ามาก)
- ❌ Export `result` ใช้ SUM ของทุกเดือน — ต้องใช้ค่าเดือนล่าสุดที่คีย์ (last actual)
- ❌ Export ใช้ timestamp-based diff (created_at vs update_date) — ต้องใช้ content-based diff
- ❌ Export แยก hasForm path (ไม่ส่ง m10-m09) — ตารางต้องมีเดือนเสมอ + form fields เพิ่มเติม
- ❌ เพิ่ม route ใหม่ใน app.routes.ts โดยไม่ใส่ `data.pageKey` + `pageAccessGuard` (ระบบ Role × Page Access จะไม่ครอบคลุมหน้านั้น)
- ❌ Map endpoint ใหม่เข้า `PAGE_ACCESS_RULES` ด้วย prefix กว้างๆ โดยไม่เช็คก่อนว่า path นั้นมี middleware ระดับต่างกันปนกันหรือไม่ (over-grant) — ดูส่วน "Role × Page Access" ก่อนเสมอ
- ❌ เขียน hardcode เช็ค role ตรงๆ ใน `ngOnInit()` ของ component หน้าใหม่ (เช่น `if (role !== 'super_admin') {...}`) — ใช้ `authService.canAccessPage('pageKey')` เสมอ แม้ route จะมี `pageAccessGuard` แล้วก็ตาม (sub-component ที่ embed ในหน้าอื่นไม่ผ่าน route guard ของตัวเอง)
- ❌ ปล่อยปุ่ม "เพิ่ม"/"แก้ไข" ไว้แบบไม่มี `*ngIf` เลยในหน้าที่เดิมพึ่งพา route guard แบบ all-or-nothing — ต้องเพิ่ม `*ngIf="canPerformAction('pageKey','add'|'edit')"` ที่ระดับปุ่มเองเสมอเมื่อหน้านั้นอาจถูกเปิดให้ role อื่นเข้าถึง

## 12. Key Tables

| Table | Purpose | Key Columns |
|-------|---------|-------------|
| users | ผู้ใช้งาน | id, username, role, dept_id, hospcode, is_approved, approved_by, last_seen_at, last_seen_ip, last_seen_ua, **active_session_id**, **session_started_at** |
| departments | หน่วยงาน | id, dept_name, dept_code |
| kpi_indicators | ตัวชี้วัด | id, kpi_indicators_name, main_indicator_id, dept_id, table_process, target_percentage (เป้าหมาย), criterion (เกณฑ์), unit (หน่วยนับผลงาน — ไม่บังคับ แสดงประกอบเท่านั้น 13 พ.ย. 2569), target_condition, is_cumulative, r9, moph, ssj, rmw, other, evaluation_mode ('any_one'\|'all_required'), required_off_types (JSON array ของ hostypecode), **khd_fiscal_year** (เดิมชื่อ hdc_fiscal_year — audit only, ปีงบฯ ที่ criterion/target_condition อ้างอิงจาก KHD ล่าสุด) |
| kpi_main_indicators | หมวดหมู่หลัก | id, main_indicator_name, yut_id |
| main_yut | ยุทธศาสตร์ | id, yut_name |
| kpi_results | ผลงาน KPI | id, indicator_id, year_bh, hospcode, month_bh, target_value, actual_value, status, is_locked |
| kpi_sub_indicators | ตัวชี้วัดย่อย | id, indicator_id, sub_indicator_name, sub_indicator_code, target_percentage, weight, sort_order, is_active |
| kpi_sub_results | ผลงานย่อย | id, sub_indicator_id, year_bh, hospcode, month_bh, target_value, actual_value (UNIQUE: sub_indicator_id+year+hospcode+month) |
| kpi_summary | สรุป (Materialized View) สำหรับ Chart + Report ทั้ง 4 แถบ | indicator_id, year_bh, hospcode, dept_id, distid, oct-sep, last_actual |
| chospital | หน่วยบริการ | hoscode, hosname, hostype, distid, provcode, distcode |
| co_district | อำเภอ | distid, distname |
| chostype | ประเภทสถานบริการ | hostypecode, hostypename |
| notifications | แจ้งเตือน | id, user_id, type, title, message |
| feedback_posts | กระทู้ | id, user_id, category, title, message, status |
| feedback_replies | ตอบกลับกระทู้ | id, post_id, user_id, message |
| system_settings | ตั้งค่าระบบ | setting_key, setting_value |
| system_announcements | ประกาศระบบ | id, title, content_html, bg_color, text_color, blink_enabled, show_on_header, show_on_login, is_active |
| export_schedules | ตารางเวลา Export อัตโนมัติ | id, name, is_enabled, days_of_week, time_of_day, year_bh, indicator_scope, indicator_ids, auto_sync_khd, notify_email, notify_telegram, last_run_at, last_status |
| export_schedule_logs | ประวัติการรัน schedule | id, schedule_id, run_at, status, inserted, updated_count, unchanged, tables_count, duration_ms, notified_email, notified_telegram, error_msg |
| role_page_access | สิทธิ์การเข้าถึงหน้าต่อ role (super_admin ตั้งค่าได้) | id, role, page_key, is_enabled (UNIQUE role+page_key) |

## 13. เล่มผลงานวิชาการ (docs/ชำนาญการ.docx) — ต้องปรับให้สอดคล้องกับระบบเสมอ

เล่มผลงานประกอบการประเมินเพื่อแต่งตั้งนักวิชาการคอมพิวเตอร์ชำนาญการ อธิบายระบบนี้ทั้งระบบ
— **ทุกครั้งที่แก้ไขบั๊กหรือเพิ่ม/ปรับฟีเจอร์ และทดสอบความถูกต้องผ่านแล้ว ต้องปรับเนื้อหาในเล่มให้สอดคล้องด้วยเสมอ** (ทำหลัง
ทดสอบผ่านเท่านั้น ห้ามใส่ฟีเจอร์ที่ยังไม่ได้ทดสอบลงเล่ม)

- **Source อยู่ที่ `docs/khupskpi-book/`** (Node.js + `docx` + `sharp`) — ห้ามแก้ไฟล์ `.docx` ด้วยมือ ให้แก้ที่ source แล้ว build ใหม่
- **⚠️ เก็บในเครื่องเท่านั้น ห้าม commit/push เด็ดขาด** — ทั้ง `docs/khupskpi-book/` และ `docs/ชำนาญการ.docx` อยู่ใน `.gitignore`
  (repo บน GitHub เป็นสาธารณะ และเล่มมีข้อมูลส่วนบุคคลของผู้จัดทำ — ผู้ใช้ตัดสินใจแล้ว) ห้ามใช้ `git add -f` กับ path เหล่านี้
  - `chapter1.js`–`chapter5.js`, `references.js`, `appendix.js` — เนื้อหาบทที่ 1–5 / บรรณานุกรม / ภาคผนวก
  - `manual.js` — ภาคผนวก ก คู่มือการใช้งานรายเมนู (ขั้นตอน + ภาพหน้าจอใน `man/*.jpg` + ผังงาน)
  - `menu-flows.js` (+ `menu-flow-svg.js`) — ผังงานรายเมนู สัญลักษณ์มาตรฐาน ISO 5807 → `flow/*.png`
  - `erd-svg.js`, `flowchart-svg.js`, `gen-charts.js` (+ `chart-svg.js`) — ER Diagram / Flowchart หลัก / กราฟ
  - `build.js` — ปก สารบัญ รายการตาราง/ภาพ (ต้องแก้ชื่อตาราง/ภาพที่นี่ด้วยเมื่อเพิ่ม/เปลี่ยน) | `assemble.js` — ประกอบเล่ม
- **โครงสร้างบทที่ 1–5 ต้องตรงกับ `docs/แนวทางการทําผลงานวิชาการนักวิชาการคอมพิวเตอร์.pdf` หน้า 11** (ปรับแล้ว 7 ต.ค. 2569):
  บท 1 = 1.1–1.6 (1.4 "ผู้ร่วมดำเนินการ (ถ้ามี)" + 1.4.1 ชื่อ "สัดส่วนของผลงานร้อยละ"), บท 3 = 3.1 "เนื้อหาสาระและขั้นตอน
  การดำเนินการ" … 3.8 "ส่วนของงานที่ผู้ขอรับการประเมินเป็นผู้ปฏิบัติ", บท 4 = 4.1 ผลสำเร็จเชิงปริมาณ / 4.2 เชิงคุณภาพ /
  4.3 การนำไปใช้ประโยชน์, บท 5 = 5.1 บทสรุป / 5.2 ความยุ่งยาก/ปัญหา/อุปสรรค / 5.3 ข้อเสนอแนะ (เชิงนโยบาย/เชิงปฏิบัติ)
  — ภาษาแบบวิชาการ: ห้ามใช้คำภาษาพูด/ศัพท์ทับศัพท์นักพัฒนา (ฟีเจอร์, บั๊ก, คีย์ข้อมูล, เทมเพลต, เรียลไทม์ → ฟังก์ชันการทำงาน,
  ข้อบกพร่อง, บันทึกข้อมูล, แบบฟอร์ม, ในเวลาจริง) ศัพท์เทคนิคให้ใส่ภาษาไทยก่อนแล้ววงเล็บภาษาอังกฤษครั้งแรก
- **ข้อเสนอแนวคิดการพัฒนาหรือปรับปรุงงาน** `docs/ข้อเสนอแนวคิดหรือปรับปรุงงาน.docx` (local only, gitignore แล้ว) สร้างด้วย
  `node docs/khupskpi-book/proposal.js` — เติมเนื้อหาลงแม่แบบ `docs/3.ข้อเสนอแนวคิดหรือปรับปรุงงาน-ระดับชำนาญการ.docx` ตรงๆ
  (คงกรอบ/ฟอนต์เดิม) แม่แบบมาจาก Google Docs ทำให้ Word ตัดคำไทยไม่ได้ → สคริปต์แทรก U+200B ระหว่างคำ (Intl.Segmenter 'th')
  ชื่อเรื่องต้องตรงกันทุกจุด (TITLE/COVER_LINES มี assert) — ชื่อเรื่องเปลี่ยนไม่ได้หลังได้รับอนุมัติ ห้ามแก้เองโดยไม่ถามผู้ใช้
- **แบบแสดงรายละเอียดประกอบการขอประเมินผลงาน** `docs/แบบประเมินผลงาน ทีร์ฆะ ติรัตนะ นวก.คอมฯชำนาญการ.docx` (local only,
  gitignore แล้ว — มีวันเกิด/เงินเดือน/ประวัติรับราชการ) ตามแม่แบบ `docs/2.แบบประเมินผลงาน-ระดับชำนาญการ.docx`:
  หน้าปก+สารบัญ+ส่วนที่ 1 ข้อ 1–9 เป็นข้อมูลที่ผู้ใช้กรอกเอง (ห้ามแก้ข้อมูลบุคคล) — ข้อ 10, หน้าสรุปผลตรวจคุณสมบัติ, ส่วนที่ 2
  ข้อ 1–11 (≥ 15 หน้า) และหน้ารับรองสัดส่วน สร้างใหม่ด้วย `node docs/khupskpi-book/eval-form.js` + สคริปต์ Word COM ประกอบลง
  ไฟล์ (เริ่มจาก `docs/khupskpi-book/out/original.docx` ทุกครั้ง) — ชื่อเรื่อง = ชื่อในเล่มชำนาญการ, ระยะเวลา = วันที่ commit แรก (25 ก.พ. 2569)
  ถึงวันที่ปรับปรุงล่าสุด (ผู้ใช้เลือกแบบนี้ — ล่าสุด 11 ต.ค. 2569; ปรับตามเมื่ออัปเดตเอกสาร) ตัวเลขต้องตรงกับเล่มเสมอ — ⚠️ ใน Word COM ห้ามหาตารางด้วย `foreach $doc.Tables` (ลำดับ/จำนวนเชื่อถือไม่ได้
  เคยลบส่วนที่ 1 ทิ้งทั้งหมด) ใช้ Find หาหัวกล่องแทน และห้ามใส่ keepNext ในเนื้อหาแถวตารางกล่อง (Word ดันทั้งแถวไปหน้าถัดไป)
- **รูปแบบเอกสารทั้ง 3 ไฟล์ตามแบบฟอร์มรูปเล่ม (14 ต.ค. 2569):** A4 ขอบบน 2 / ล่าง 2 / ซ้าย 3 / ขวา 2 ซม., ฟอนต์ TH SarabunPSK ทั้งเล่ม
  หน้าปก 18 pt เนื้อหาด้านใน 16 pt (หัวข้อหลักตัวหนา สีดำ), ย่อหน้าเว้นหลัง 0.5 ซม. บรรทัดแรกเยื้อง 1.5 ซม., เล่มมี ปกนอก → รองปก (หน้าว่าง) → ปกใน
  (เลขหน้าเริ่ม 1 ที่คำนำ — ใช้ `page.pageNumbers.start` ของ docx 9.x; `pageNumberStart` เดิมไม่มีผล) — เล่มตั้งค่าใน `generate.js`/`assemble.js`/`build.js`
  (`makeCover()`) ส่วนแบบประเมินผลงานและข้อเสนอแนวคิดผ่าน `docs/khupskpi-book/a4-fix.js` (หน้ากระดาษ, ฟอนต์, `--cover18`) — `proposal.js` เรียกให้เอง;
  แบบประเมินต้องรัน `a4-fix.js <ไฟล์> --cover18=page` แล้ว `eval-fit.ps1` (ปรับตารางเดิมของส่วนที่ 1 ที่ออกแบบสำหรับกระดาษ Letter ให้พอดีพื้นที่พิมพ์)
  หลังประกอบไฟล์และก่อนแก้สารบัญ — ⚠️ Word COM ค้างเมื่อเปิดไฟล์แบบประเมินใน `docs/` ตรงๆ (เปิดสำเนาที่อื่นได้ปกติ) จึงประกอบในโฟลเดอร์ชั่วคราวแล้วคัดลอกทับ
  — `a4-fix.js` ตั้งทุก `<w:rFonts>` เป็น TH SarabunPSK (ตัดฟอนต์ธีม; คงฟอนต์สัญลักษณ์ของ bullet) และขนาดตั้งต้น 16 pt — ใช้กับทั้ง 4 ไฟล์
  รวมเล่ม (หลัง word-update) เพราะแม่แบบ/Word ใส่ Angsana, Cordia, Arial ฯลฯ ไว้ใน styles และขนาดตั้งต้น 11 pt — ไฟล์ส่งงานใช้ชื่อ `docs/*-ทีร์ฆะ.docx` (gitignore แล้ว)
- **แบบประเมินบุคคล** `docs/แบบประเมินบุคคล-ทีร์ฆะ.docx` (local only, gitignore แล้ว) เติมแม่แบบ `docs/1.แบบประเมินบุคคล-ระดับชำนาญการ (คัดเลือก).docx`
  ด้วยข้อมูลจากแบบประเมินผลงาน/ข้อเสนอแนวคิด: `node person-form.js` (ไฟล์ย่อย `out/pf-*.docx` จากเนื้อหาของ `eval-form.js`/`proposal.js` — สองไฟล์นี้
  `module.exports` เนื้อหาและสร้างไฟล์เฉพาะเมื่อรันตรง) → `person-fill.ps1 -Work <สำเนาแม่แบบในโฟลเดอร์ชั่วคราว>` → `a4-fix.js` → `person-sizes.js`
  (ปก 18 / เนื้อหา 16 pt ทั้ง `sz` และ `szCs` — Word COM `Font.Size` ไม่แก้ขนาดอักษรไทย) แล้วคัดลอกไป `docs/` — แก้ข้อมูลบุคคลที่ `person-form.js`/
  `person-fill.ps1` แล้วรันใหม่ทั้งชุด ห้ามแก้ไฟล์ .docx ด้วยมือ
- **ห้ามใส่ข้อมูลสมมติ/ข้อมูลจำลองเป็นผลการดำเนินงานในเล่มเด็ดขาด** (เดิมมีผลสำรวจความพึงพอใจแบบ "ข้อมูลจำลอง" — เอาออกแล้ว
  เหลือแค่เครื่องมือ + แผนการสำรวจใน 4.2.4) ตัวเลขทุกตัวต้องมาจากฐานข้อมูล/git/ผลทดสอบจริงเท่านั้น
- **สิ่งที่ต้องปรับตามประเภทการเปลี่ยนแปลง:**
  - ทุกครั้ง: เพิ่มแถวในตาราง "ลำดับการพัฒนาและปรับปรุงระบบ" (ตารางที่ 23 หัวข้อ 4.2.3 ใน `chapter4.js` — จัดตามช่วงเวลา) — ช่วงวันที่ / จำนวน commit / การพัฒนาที่สำคัญ
    และปรับจำนวนกรณีทดสอบในตารางที่ 24 (หัวข้อ 4.1.3) + 5.1 ให้ตรงกับผล `npm test`/`ng test` ล่าสุด
  - ฟีเจอร์/ขั้นตอนการใช้งานเปลี่ยน: ปรับขั้นตอนใน `manual.js` + ผังงานใน `menu-flows.js` ของเมนูนั้น + ภาพหน้าจอ (ถ้า UI เปลี่ยน)
  - ตาราง/คอลัมน์ฐานข้อมูลใหม่ (ตารางที่ 5–17 — เพิ่มตารางใหม่ต้องเลื่อนเลขตารางถัดไปทั้งเล่ม): ปรับพจนานุกรมข้อมูล (3.3.5) และ ER Diagram (`erd-svg.js` + ตารางความสัมพันธ์ 3.3.4) ถ้าเป็นตารางหลัก
  - ตัวเลขสถิติ (ตารางที่ 21 หัวข้อ 4.1.1, จำนวน commits ในบทที่ 1/3/4, กราฟ commits รายเดือน): ดึงค่าจริงจากฐานข้อมูลและ `git log` ใหม่ทุกครั้ง
    ห้ามประมาณเอง — แก้ทุกจุดที่อ้างถึงตัวเลขเดียวกันให้ตรงกัน (ค้นด้วย grep ก่อนเสมอ)
  - ระยะเวลาดำเนินการ (ตาราง 1.3 ใน `chapter1.js`) เมื่อขึ้นเดือนใหม่
- **เล่มฉบับย่อ** `docs/ชำนาญการ-3-ทีร์ฆะ.docx` (1 พ.ย. 2569 — บทที่ 1–5 ย่อเหลือ 27 หน้าจาก 74 หน้า หัวข้อครบเท่าฉบับเต็ม ตาราง 9 / ภาพ 8 นับเลขใหม่):
  source `short-chapters.js` + `assemble-short.js` (ปก คำนำ บรรณานุกรม ภาคผนวกใช้ร่วมกับฉบับเต็ม) → Word อัปเดตสารบัญ → `a4-fix.js` — ตัวเลข (commit, กรณีทดสอบ) ต้องแก้ตามฉบับเต็มด้วย
- **ฉบับอัปเดตรายวัน (28 พ.ย. 2569 — ผู้ใช้ขอแยกไฟล์ฉบับอัปเดตวันนี้ ไม่ทับฉบับก่อน):** `BOOK_TAG=-<ปี>-<เดือน>-<วัน>` ต่อท้ายชื่อไฟล์ทั้ง 4 ของฉบับ AI (ai-mode.js `TAG` — assemble/proposal/ai-forms) เช่น `docs/ชำนาญการ-AI-ทีร์ฆะ-2569-11-28.docx`
  — ภาพหน้าจอเมนูจัดการข้อมูล KPI (man/kpi-manager.jpg, a-kpimgr-export.jpg) ถ่ายจากฐานทดสอบด้วย `VG_BOOK_SHOTS=<โฟลเดอร์> node tools/video-guide/e2e-khd-sync.js` (1400×875) | ตรวจหน้าว่างด้วยตัวเรนเดอร์ PDF ของ Windows (WinRT Windows.Data.Pdf — เครื่องไม่มี poppler) | แบบประเมินผลงาน: เทียบการแบ่งหน้ากับฉบับก่อน (บรรทัดแรกของทุกหน้าตรงกัน = สารบัญยังถูก)
- **เอกสารฉบับ AI (7 พ.ย. 2569 — ผู้ใช้ขอแยกเป็นไฟล์ใหม่ 4 ไฟล์ ไฟล์เดิมไม่เปลี่ยน; ฉบับ AI = ฉบับที่อัปเดตต่อตั้งแต่เริ่มงานผู้ช่วย AI):**
  `docs/ชำนาญการ-AI-ทีร์ฆะ.docx` (`BOOK_AI=1 node assemble.js` → `keep-cover.js` → Word อัปเดตสารบัญ/PDF → `a4-fix.js`),
  `docs/ข้อเสนอแนวคิดหรือปรับปรุงงาน-AI-ทีร์ฆะ.docx` (`BOOK_AI=1 node proposal.js` — ชื่อเรื่องเดิม ผู้ใช้เลือก),
  `docs/แบบประเมินผลงาน-AI-ทีร์ฆะ.docx` + `docs/แบบประเมินบุคคล-AI-ทีร์ฆะ.docx` (`node ai-forms.js` — เริ่มจากไฟล์ส่งงานล่าสุดทุกครั้ง แทรกย่อหน้า AI ต่อจากย่อหน้าอ้างอิง
  คัดลอกรูปแบบย่อหน้าข้างเคียง + แทนตัวเลข + แก้เลขหน้าสารบัญตาม `toc` ที่ตรวจด้วย Word — ⚠️ ไม่แทรกในหัวข้อ 4.5–4.8 ของแบบประเมินผลงาน: กล่องเต็มหน้าพอดี แทรกแล้ว 4.8 ล้นเป็นหน้าว่าง)
  — เนื้อหา AI อยู่ใน `ai-content.js` (`PHASES` done = พัฒนาและทดสอบแล้ว, ระยะที่ยังไม่ทำเขียนเป็นแผนเท่านั้น) | ตัวเลข/วันที่ใน `ai-mode.js` (commit นับจาก git อัตโนมัติ, `TESTS`/`AS_OF` แก้เองหลังรันชุดทดสอบ)
  ใช้ผ่าน `run()` ใน generate.js | ตัวอย่างผลจริง `ai-sample-summary.json` (สร้างด้วยสคริปต์อ่านฐานจริงอย่างเดียว เรียกผู้ให้บริการที่ผู้ใช้ตั้งไว้ตรง ไม่เขียน ai_usage_logs)
  — **ทุกครั้งที่เพิ่มฟีเจอร์ AI:** ปรับ PHASES/TESTS/AS_OF/เนื้อหา แล้วสร้างทั้ง 4 ไฟล์ใหม่ ตรวจหน้าว่างเกินครึ่งหน้า (ผังงาน AI ในภาคผนวก = `FLOW_FIT_H[110]`) และสารบัญแบบประเมินผลงาน
  — `proposal.js` ต้องประกาศ namespace `a:`/`pic:` ที่ตัวภาพ (แม่แบบไม่ประกาศที่ราก — เดิมได้ไฟล์ที่ Word เปิดไม่ได้ แก้ 7 พ.ย. 2569)
- **ฉบับข้อมูลถึง 30 ต.ค. 2569 (26 พ.ย. 2569 — ผู้ใช้ขอแยกโฟลเดอร์ `docs/ชำนาญการ 30 ต.ค. 2569/`, gitignore แล้ว):** `asof-mode.js` (BOOK_ASOF=2026-10-30 — ตัดงาน 31 ต.ค. – 6 พ.ย. ออก, commit จาก git, ผลทดสอบจาก fix-log วันนั้น, `asof-manual.json` คืนขั้นตอนเมนูรายงานสถิติก่อนมีประเภทตัวชี้วัด)
  → `BOOK_ASOF=2026-10-30 node gen-charts.js` (สำรอง/คืน chart-*.png ก่อน-หลัง) + `assemble.js` (→ ชำนาญการ-1030-khupskpi.docx) → keep-cover → Word → a4-fix | แบบประเมินผลงาน `node asof-forms.js` (แทนข้อความในไฟล์ส่งงานฉบับปกติ ตรวจจำนวนครั้งที่แทน)
- **อัปเดตพร้อมกันทั้ง 3 ไฟล์เสมอ** (เล่ม / แบบประเมินผลงาน / ข้อเสนอแนวคิด) — ตัวเลข commit, จำนวนกรณีทดสอบ, วันที่ "ณ วันที่" ต้องตรงกัน
- **ทดสอบหน้าจอจริง (Playwright):** login ซ้ำบัญชีเดิมภายใน 5 นาทีโดน 409 (single session) → สร้างบัญชีทดสอบใหม่ก่อนทุกรอบสคริปต์;
  ปุ่ม "ค้นหา" ตัวแรกบนหน้าเป็นช่องค้นหาของ header (Ctrl+K) ไม่ใช่ปุ่มตัวกรอง; `POST /dynamic-data-months/batch` เป็นการอ่านข้อมูล
- **ภาพหน้าจอ:** ถ่ายด้วย Playwright — ⚠️ **ห้ามสร้าง/ลบบัญชีทดสอบใน `khups_kpi_db` อีก (ดูหัวข้อ 9.4 — เคยทำให้ข้อมูลผลงานจริงหาย)**
  ให้ถ่ายจากชุดทดสอบที่ชี้ฐานข้อมูลแยก หรือใช้บัญชีที่ผู้ใช้จัดให้แบบอ่านอย่างเดียว ห้ามกดบันทึกข้อมูลผลงานจริงระหว่างถ่าย
  ภาพเก็บเป็น JPEG กว้าง 1400px ใน `man/` (ชื่อไฟล์อ้างใน `manual.js` เป็น `.png` — `shot()` แปลงเป็น `.jpg` ให้เอง)
- **เลขตาราง/ภาพ:** บทหลักใช้ "ตารางที่ N / ภาพที่ N" (เพิ่มกลางเล่มต้องเลื่อนเลขถัดไปทั้งหมด + แก้ข้อความที่อ้างอิง + `build.js`)
  ภาคผนวก ก ใช้ "ภาพ ก-N" นับอัตโนมัติ — เพิ่มได้โดยไม่กระทบเลขภาพบทหลัก
- **ขั้นตอน build:**
  ```bash
  cd docs/khupskpi-book
  npm ci                 # ครั้งแรก
  node menu-flows.js     # ถ้าแก้ผังงานรายเมนู
  node gen-charts.js     # ถ้าแก้กราฟ (erd-svg.js / flowchart-svg.js รันแยกเมื่อแก้)
  node assemble.js       # → ชำนาญการ-khupskpi.docx
  ```
  จากนั้นเปิดด้วย Word (COM ผ่าน PowerShell) สั่ง `Fields.Update()` + `TablesOfContents.Update()` + บันทึก เพื่ออัปเดตสารบัญ/
  เลขหน้า แล้ว export PDF ตรวจหน้าที่แก้ด้วยตา ก่อน copy ทับ `docs/ชำนาญการ-ทีร์ฆะ.docx` — ปิด WINWORD.EXE ที่ค้างก่อน build เสมอ
  (ไฟล์ถูกล็อคถ้ายังเปิดอยู่ — ปิดเฉพาะ process ที่สคริปต์ของเราเปิดเอง ตรวจเวลาเริ่มก่อน ห้ามปิด Word ที่ผู้ใช้เปิดอยู่)
  - ⚠️ (18 ต.ค. 2569) สั่ง Fields/TOC Update + Save + ExportAsFixedFormat ในรอบเดียวกับเล่ม 177 หน้า เคยค้างเกิน 20 นาที — แยกเป็น 2 รอบ:
    รอบแรกอัปเดต/บันทึก, รอบสองเปิดแบบอ่านอย่างเดียวแล้ว export PDF (ใช้ ~40 วินาที) จากนั้นรัน `a4-fix.js` กับไฟล์เล่มก่อนคัดลอก
  - **ปกเล่มฉบับเต็มผู้จัดทำแก้เองใน Word (6 พ.ย. 2569 — "ห้ามเปลี่ยนข้อความบนปก")**: หลัง `assemble.js` ต้องรัน `node keep-cover.js out/cover-ref.docx <ไฟล์>`
    ก่อนอัปเดตสารบัญ (แทนส่วนปกทั้งส่วนด้วยปกจากไฟล์อ้างอิง — `makeCover()` ใน build.js ไม่ใช่ปกจริงแล้ว)
  - **ไม่มีหน้าว่างเกินครึ่งหน้า (6 พ.ย. 2569)**: ผังงาน/ภาพหน้าจอในภาคผนวก ก ที่ย่อให้พอดีพื้นที่ท้ายหน้าก่อนหน้าอยู่ใน `FLOW_FIT_H`/`SHOT_FIT_W` ของ `manual.js`
    (คีย์ = เลขภาพ ก-n) — เพิ่ม/ลบเนื้อหาในภาคผนวกแล้วต้องคำนวณใหม่ (วัดด้วย Word COM ทีละภาพ ไม่ย่อผังงานต่ำกว่า ~65% กันตัวอักษรเล็กเกิน)
    และตรวจทุกหน้าหลัง build — ท้ายบทที่เหลือไม่กี่บรรทัดให้กระชับเนื้อหาของบทนั้นแทนการปล่อยหน้าว่าง
  - กราฟ commits รายเดือน (ภาพที่ 8 `chart-commits.png`) สร้างจาก `git log` โดย `gen-charts.js` แล้ว (เดิมเป็นไฟล์ภาพค้างค่าเก่า) — รันทุกครั้งที่ตัวเลข commit เปลี่ยน
  - ข้อเสนอแนวคิด: `proposal.js` เขียนไฟล์ชื่อส่งงาน `docs/ข้อเสนอแนวคิดหรือปรับปรุงงาน-ทีร์ฆะ.docx` โดยตรงแล้ว
  - แบบประเมินผลงาน: เลขหน้าในสารบัญ = เลขหน้า PDF − 2 (ปกและสารบัญไม่นับเลขหน้า) — ไล่หาหัวข้อใน PDF แล้วตั้งเลขด้วยสคริปต์ทีละแถว
  - แบบประเมินบุคคลดึงเนื้อหาส่วนที่ 2 ของแบบประเมินผลงานและข้อเสนอแนวคิดมาใช้ → แก้ `eval-form.js`/`proposal.js` แล้วต้องสร้างแบบประเมินบุคคลใหม่ด้วยทุกครั้ง
