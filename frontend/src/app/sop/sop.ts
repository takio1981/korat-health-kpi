import { Component, ElementRef, ViewChild, inject, ChangeDetectorRef, AfterViewInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AuthService } from '../services/auth';
import { PdfExportService } from '../services/pdf-export.service';
import Swal from 'sweetalert2';

// ── Types ──────────────────────────────────────────────────────────────────
interface SopNode { id: string; r: number; c: number; t: 'start'|'end'|'process'|'decision'|'db'; l: string; s?: string; }
interface SopEdge { f: string; t: string; l?: string; x?: string; n?: string; v?: string; }
interface SopSubflow { id: string; title: string; nodes: SopNode[]; edges: SopEdge[]; }
interface SopSystem {
  id: string; icon: string; title: string; sub: string; desc: string;
  actors: string[]; nodes?: SopNode[]; edges?: SopEdge[];
  subflows?: SopSubflow[]; notes?: string[];
  overview?: boolean;
  modules?: { id: string; icon: string; title: string; desc: string }[];
}

// ── SVG constants ──────────────────────────────────────────────────────────
const NS = 'http://www.w3.org/2000/svg';
const LW = 108; const CW = 205; const LH = 122; const NW = 162; const NH = 52; const DS = 54;

// ── Actor lane colors ──────────────────────────────────────────────────────
const ACTOR: Record<string, { fill: string; border: string; dot: string; text: string }> = {
  'ผู้ใช้งาน':         { fill:'#f0fdf4', border:'#86efac', dot:'#16a34a', text:'#15803d' },
  'ผู้ใช้ใหม่':        { fill:'#f0fdf4', border:'#86efac', dot:'#16a34a', text:'#15803d' },
  'Admin':              { fill:'#eff6ff', border:'#93c5fd', dot:'#2563eb', text:'#1d4ed8' },
  'Admin / Super Admin':{ fill:'#eef2ff', border:'#a5b4fc', dot:'#4f46e5', text:'#4338ca' },
  'Super Admin':        { fill:'#faf5ff', border:'#c4b5fd', dot:'#7c3aed', text:'#6d28d9' },
  'Backend API':        { fill:'#fff7ed', border:'#fdba74', dot:'#c2410c', text:'#9a3412' },
  'ฐานข้อมูล':         { fill:'#f8fafc', border:'#cbd5e1', dot:'#475569', text:'#334155' },
  'kpi_summary':        { fill:'#f0f9ff', border:'#7dd3fc', dot:'#0284c7', text:'#0369a1' },
  'ระบบภายนอก':        { fill:'#fff1f2', border:'#fca5a5', dot:'#b91c1c', text:'#991b1b' },
  'ข้อผิดพลาด':        { fill:'#fef2f2', border:'#fca5a5', dot:'#dc2626', text:'#b91c1c' },
};

// ── System definitions ─────────────────────────────────────────────────────
const SYSTEMS: SopSystem[] = [
{
  id:'overview', icon:'🗺️', title:'ภาพรวมระบบ', sub:'System Overview', overview: true,
  desc:'ภาพรวมความเชื่อมโยงของ 15 ระบบหลัก และทิศทางการไหลของข้อมูลระหว่างระบบ',
  actors: [],
  modules: [
    {id:'auth',    icon:'🔐', title:'ระบบ Login',      desc:'Authentication / SSO'},
    {id:'reg',     icon:'📝', title:'ลงทะเบียน',       desc:'Registration & Approval'},
    {id:'dash',    icon:'📊', title:'บันทึก KPI',      desc:'Dashboard Data Entry'},
    {id:'manage',  icon:'⚙️', title:'จัดการตัวชี้วัด', desc:'KPI Manage 6 Tabs'},
    {id:'setup',   icon:'🗓️', title:'ตั้งค่าปีงบ',     desc:'New Fiscal Year Setup'},
    {id:'charts',  icon:'📈', title:'กราฟ & รายงาน',   desc:'Charts & 4 Report Tabs'},
    {id:'users',   icon:'👥', title:'จัดการผู้ใช้',    desc:'User Management'},
    {id:'roleaccess',icon:'🔑', title:'สิทธิ์การเข้าถึง', desc:'Role × Page/Action Access'},
    {id:'online',  icon:'🟢', title:'ผู้ใช้งานออนไลน์', desc:'Online Users Tracking'},
    {id:'export',  icon:'💾', title:'Export & KHD',    desc:'Export + Sync KHD Wizard'},
    {id:'notif',   icon:'🔔', title:'แจ้งเตือน',       desc:'Notifications & Announcements'},
    {id:'settings',icon:'🛠️', title:'ตั้งค่าระบบ',    desc:'System Settings & SSO'},
    {id:'feedback',icon:'💬', title:'ข้อเสนอแนะ',      desc:'Feedback Board'},
    {id:'sub',     icon:'🔢', title:'ตัวชี้วัดหลายระดับ', desc:'หลัก → ย่อย → ย่อยระดับถัดไป → กิจกรรม'},
    {id:'resultsmanage', icon:'🧹', title:'จัดการข้อมูลผลงาน', desc:'Bulk Delete kpi_results'},
    {id:'ai',      icon:'✨', title:'ผู้ช่วย AI',        desc:'สรุปรายงาน · สูตร · จับคู่ KHD · ถามคู่มือ · คุณภาพข้อมูล · อธิบายตัวชี้วัดเสี่ยง (เสนอแนะเท่านั้น)'},
  ],
},{
  id:'auth', icon:'🔐', title:'ระบบเข้าสู่ระบบ', sub:'Authentication',
  desc:'ยืนยันตัวตนผู้ใช้งาน 4 วิธี: Username/Password, ThaiD Direct JWT, ProviderID OAuth, ลิงก์จากระบบ KHD (JWT รหัสลับร่วม) พร้อม Single Session Enforcement',
  actors:['ผู้ใช้งาน','Backend API','ฐานข้อมูล','ข้อผิดพลาด'],
  subflows:[
    { id:'pw', title:'Username / Password', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'เปิดหน้า Login'},
      {id:'n1', r:0,c:1,t:'process', l:'กรอก Username + Password'},
      {id:'n2', r:1,c:1,t:'process', l:'POST /login',s:'rate-limit 15 req/15min'},
      {id:'n3', r:2,c:1,t:'db',      l:'SELECT * FROM users'},
      {id:'d1', r:1,c:2,t:'decision',l:'พบ User?'},
      {id:'d2', r:1,c:3,t:'decision',l:'อนุมัติ &\nActive?'},
      {id:'n4', r:1,c:4,t:'process', l:'bcrypt.compare(password)'},
      {id:'d3', r:1,c:5,t:'decision',l:'รหัสถูก?'},
      {id:'d4', r:1,c:6,t:'decision',l:'Session ซ้อน\n< 5 min?'},
      {id:'n5', r:1,c:7,t:'process', l:'ออก JWT (8h) + sessionId'},
      {id:'n6', r:2,c:7,t:'db',      l:'บันทึก active_session + logs'},
      {id:'ok', r:0,c:8,t:'end',     l:'→ /dashboard'},
      {id:'e1', r:3,c:2,t:'end',     l:'ไม่พบผู้ใช้\n401'},
      {id:'e2', r:3,c:3,t:'end',     l:'รอการอนุมัติ\n/ ถูกระงับ 403'},
      {id:'e3', r:3,c:5,t:'end',     l:'รหัสผ่านผิด\n401'},
      {id:'e4', r:3,c:6,t:'end',     l:'409 Concurrent\nLogin'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2',x:'bottom',n:'top',v:'vh'},
      {f:'n2',t:'n3',x:'bottom',n:'top'},
      {f:'n3',t:'d1',x:'right',n:'left',v:'hv'},
      {f:'d1',t:'d2',x:'right',n:'left',l:'ใช่'},
      {f:'d1',t:'e1',x:'bottom',n:'top',l:'ไม่'},
      {f:'d2',t:'n4',x:'right',n:'left',l:'ใช่'},
      {f:'d2',t:'e2',x:'bottom',n:'top',l:'ไม่'},
      {f:'n4',t:'d3'},
      {f:'d3',t:'d4',x:'right',n:'left',l:'ใช่'},
      {f:'d3',t:'e3',x:'bottom',n:'top',l:'ไม่'},
      {f:'d4',t:'e4',x:'bottom',n:'top',l:'ใช่'},
      {f:'d4',t:'n5',x:'right',n:'left',l:'ไม่'},
      {f:'n5',t:'n6',x:'bottom',n:'top'},
      {f:'n6',t:'ok',x:'right',n:'left',v:'hvh'},
    ]},
    { id:'thaid', title:'ThaiD Direct JWT', nodes:[
      {id:'n1', r:0,c:0,t:'start',   l:'คลิกปุ่ม ThaID'},
      {id:'n2', r:0,c:1,t:'process', l:'Redirect → thaid_login_url'},
      {id:'s',  r:3,c:0,t:'start',   l:'DGA redirect\n?token=JWT'},
      {id:'n3', r:3,c:1,t:'process', l:'ผู้ใช้สแกน QR\nยืนยัน Identity'},
      {id:'n4', r:0,c:2,t:'process', l:'handleThaidTokenParam()\ndetect ?token='},
      {id:'n5', r:1,c:2,t:'process', l:'POST /auth/thaid/verify-token'},
      {id:'n6', r:1,c:3,t:'process', l:'JWT verify (HS256)\nextract cid → SHA-256'},
      {id:'n7', r:2,c:3,t:'db',      l:'Lookup users.cid\n(dual-hash lookup)'},
      {id:'d1', r:1,c:4,t:'decision',l:'พบ User?'},
      {id:'n8', r:1,c:5,t:'process', l:'ตรวจ approved\n+ session check'},
      {id:'n9', r:1,c:6,t:'process', l:'ออก KHUPS JWT\nlog audit trail'},
      {id:'ok', r:0,c:7,t:'end',     l:'→ /dashboard'},
      {id:'e1', r:3,c:4,t:'end',     l:'reg_token → Swal\n"ลงทะเบียน?"'},
      {id:'e2', r:2,c:7,t:'end',     l:'→ /register\n?thaid_reg=token'},
    ], edges:[
      {f:'n1',t:'n2'},
      {f:'n2',t:'n4',x:'right',n:'right',v:'hv'},
      {f:'s', t:'n3'},
      {f:'n3',t:'n4',x:'top',n:'bottom',v:'hv'},
      {f:'n4',t:'n5',x:'bottom',n:'top'},
      {f:'n5',t:'n6'},
      {f:'n6',t:'n7',x:'bottom',n:'top'},
      {f:'n7',t:'d1',x:'right',n:'left',v:'hv'},
      {f:'d1',t:'n8',x:'right',n:'left',l:'ใช่'},
      {f:'d1',t:'e1',x:'bottom',n:'top',l:'ไม่พบ'},
      {f:'n8',t:'n9'},
      {f:'n9',t:'ok',x:'top',n:'bottom',v:'vh'},
      {f:'e1',t:'e2',x:'right',n:'top',v:'hv',l:'ยืนยัน'},
    ]},
    { id:'providerid', title:'ProviderID MOPH Health ID (Direct JWT)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'คลิกปุ่ม ProviderID'},
      {id:'n1', r:0,c:1,t:'process', l:'sessionStorage\nsso_intent=providerid'},
      {id:'n2', r:0,c:2,t:'process', l:'GET /auth/providerid/start\nอ่าน providerid_login_url'},
      {id:'n3', r:2,c:2,t:'process', l:'Redirect →\nMOPH Portal\n(ผู้ใช้ Login\nบัตรประชาชน)'},
      {id:'n4', r:0,c:3,t:'process', l:'MOPH redirect\n→ /login?token=JWT'},
      {id:'n5', r:1,c:3,t:'process', l:'handleThaidTokenParam()\nอ่าน sso_intent\n= providerid'},
      {id:'n6', r:1,c:4,t:'process', l:'POST /auth/thaid/verify-token\nhint_provider=providerid'},
      {id:'n7', r:1,c:5,t:'process', l:'decode JWT\nextract cid → SHA-256\n(detect by iss + hint)'},
      {id:'n8', r:2,c:5,t:'db',      l:'Lookup users.cid\n(SHA-256 match)'},
      {id:'d1', r:1,c:6,t:'decision',l:'พบ User\n+ อนุมัติ?'},
      {id:'n9', r:1,c:7,t:'process', l:'ออก KHUPS JWT 8h\nsendLoginNotifications\n(ProviderID)'},
      {id:'ok', r:0,c:7,t:'end',     l:'Swal "ProviderID"\n→ /dashboard'},
      {id:'e1', r:2,c:6,t:'end',     l:'→ /login\n?sso_error=ไม่พบ\n/รออนุมัติ'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2'},
      {f:'n2',t:'n3',x:'bottom',n:'top',v:'vh'},
      {f:'n3',t:'n4',x:'top',n:'bottom',v:'hv'},
      {f:'n4',t:'n5',x:'bottom',n:'top'},
      {f:'n5',t:'n6'},
      {f:'n6',t:'n7'},
      {f:'n7',t:'n8',x:'bottom',n:'top'},
      {f:'n8',t:'d1',x:'top',n:'bottom'},
      {f:'d1',t:'n9',l:'ใช่'},
      {f:'d1',t:'e1',x:'bottom',n:'top',l:'ไม่'},
      {f:'n9',t:'ok',x:'top',n:'bottom',v:'vh'},
    ]},
    { id:'khd', title:'เข้าสู่ระบบอัตโนมัติจาก KHD (JWT รหัสลับร่วม)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'ผู้ใช้กดลิงก์\nในระบบ KHD'},
      {id:'n1', r:0,c:1,t:'process', l:'KHD สร้าง JWT HS256\nusername, iat, exp ≤ 5 นาที\njti, iss, aud'},
      {id:'n2', r:0,c:2,t:'process', l:'เปิด /login\n?khd_token=JWT'},
      {id:'n3', r:1,c:2,t:'process', l:'handleKhdTokenParam()\nล้าง token จาก URL'},
      {id:'d0', r:2,c:2,t:'decision',l:'มี khd_token?'},
      {id:'m',  r:2,c:1,t:'end',     l:'กรอกชื่อผู้ใช้/\nรหัสผ่านเอง'},
      {id:'n4', r:1,c:3,t:'process', l:'POST /auth/khd/login\njwt.verify HS256\niss = โฮสต์ URL KHD ที่ตั้ง'},
      {id:'d1', r:1,c:4,t:'decision',l:'token ถูกต้อง\n+ jti ยังไม่ใช้?'},
      {id:'n5', r:2,c:4,t:'db',      l:'หา users.username'},
      {id:'d2', r:2,c:5,t:'decision',l:'บัญชีใช้งาน\nที่อื่นอยู่?'},
      {id:'n6', r:3,c:5,t:'process', l:'หน้าต่าง 409\n"เข้าใช้ที่นี่"\n→ force_login'},
      {id:'n7', r:1,c:6,t:'process', l:'completeLogin()\nsession + JWT 8h\nจำ jti'},
      {id:'ok', r:0,c:6,t:'end',     l:'เข้าสู่ระบบสำเร็จ (KHD)\n→ /dashboard'},
      {id:'e1', r:0,c:4,t:'end',     l:'แจ้งเหตุผล\n→ กรอกรหัสผ่านเอง'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2'},
      {f:'n2',t:'n3',x:'bottom',n:'top'},
      {f:'n3',t:'d0',x:'bottom',n:'top'},
      {f:'d0',t:'m', l:'ไม่'},
      {f:'d0',t:'n4',x:'right',n:'bottom',v:'hv',l:'มี'},
      {f:'n4',t:'d1'},
      {f:'d1',t:'e1',x:'top',n:'bottom',l:'ไม่'},
      {f:'d1',t:'n5',x:'bottom',n:'top',l:'ใช่'},
      {f:'n5',t:'d2'},
      {f:'d2',t:'n6',x:'bottom',n:'top',l:'ใช่'},
      {f:'d2',t:'n7',x:'top',n:'bottom',v:'vh',l:'ไม่'},
      {f:'n6',t:'n7',x:'right',n:'bottom',v:'hv'},
      {f:'n7',t:'ok',x:'top',n:'bottom'},
    ]},
  ],
  notes:[
    'น้องคิดดีแจ้งข่าว (22 พ.ย. 2569): ผู้ช่วย (mascot-assistant) เข้าระบบ 2.5 วินาที + ทุก 10 นาที → GET /announcement/active → newsQueue (mascot-news.ts): ประกาศที่ is_active + mascot_announce และยังไม่เคยแจ้ง (คีย์ id:updated_at) → รุ่นล่าสุดของ CHANGELOG (changelog-data.ts) ภายใน 30 วันที่ยังไม่เคยแจ้ง (ปิดได้ที่ system_settings.mascot_news_enabled) → กล่องคำพูด รับทราบ (บันทึก localStorage kpi_mascot_news_seen_<id>) / ดูรายละเอียด (/changelog หรือหน้าต่างประกาศ) / ไว้ทีหลัง (แจ้งอีกครั้งเข้าระบบครั้งหน้า) | หน้าประกาศ: mascot_announce + mascot_text (≤ 300 ข้อความล้วน)',
    'วันที่ลงทะเบียน/อนุมัติ (15 ธ.ค. 2569): users.registered_at (POST /register, POST /users) + users.approved_at (approveUser = กดอนุมัติ/อนุมัติอัตโนมัติ, POST /users โดย super_admin) → GET /users คืน YYYY-MM-DD HH:mm:ss → GET /users/stats?date_field=registered|approved&date_from&date_to (การ์ด/กล่องสถิติ/monthly/wait) | ผู้ใช้เดิมเติมจากหลักฐานจริงตอนเริ่มระบบ (user_registrations, system_logs ชื่อผู้ใช้ตรง) ไม่มี = NULL แสดง ไม่มีข้อมูล | Data Synchronization กรองช่วงวันที่ → เลือก sync เฉพาะต่างกัน/เฉพาะ Local ในช่วง → POST /users/sync-to-khd (2 คอลัมน์ถูก ALTER ADD ใน users ของ KHD)',
    'คำขอเปลี่ยนสิทธิ์การใช้งาน (23 พ.ย. 2569): ผู้ใช้ POST /my-role-request { role, note } หรือผู้ดูแลระดับพื้นที่ POST /role-requests { user_id, role, note } (ผู้ใช้ในขอบเขต) → user_role_requests (pending ครั้งละ 1) + แจ้งเตือนผู้อนุมัติที่มีสิทธิ์ → GET /role-requests (คัดตามขอบเขต + ระดับ) → POST /role-requests/:id/approve|reject (ไม่อนุมัติต้องมีเหตุผล) | ผู้อนุมัติ: สิทธิ์ที่ขอและสิทธิ์ปัจจุบันต่ำกว่าระดับตน, ไม่ใช่ผู้ขอ/ผู้ยื่นแทน | อนุมัติ = UPDATE users.role + ล้าง active_session_id (เข้าสู่ระบบใหม่) | สิทธิ์เปลี่ยนหลังยื่น = 409 ROLE_CHANGED',
    'ขอเพิ่มกลุ่มงาน (3 ธ.ค. 2569 — ทุกสิทธิ์ยกเว้น super_admin): POST /my-departments/request { dept_id, reasons[checkbox], note } (เหตุผลต้องเลือก >= 1 ข้อ — "อื่น ๆ" ต้องมีรายละเอียด) → user_departments (pending + request_reasons) → ผู้อนุมัติ = super_admin / admin_ssj ของกลุ่มงานนั้น | เมนูโปรไฟล์ "กลุ่มงานของฉัน" = หน้าต่างเดียว 2 แท็บ (ขอเพิ่ม / ขอเปลี่ยน)',
    'คำขอเปลี่ยนกลุ่มงาน (3 ธ.ค. 2569): ผู้ใช้/ผู้ดูแลทุกระดับ (ยกเว้น super_admin) POST /my-dept-change { to_dept_id, reasons[checkbox], note } (เหตุผลต้องเลือกอย่างน้อย 1 ข้อ — "อื่น ๆ" ต้องมีรายละเอียด) → user_dept_change_requests (pending ครั้งละ 1) + แจ้งเตือน super_admin → GET /dept-change-requests + POST /dept-change-requests/:id/approve|reject (requireSuperAdminStrict — super_admin เท่านั้น, ไม่อนุมัติต้องมีเหตุผล) | อนุมัติ = UPDATE users.dept_id + ล้าง active_session_id (เข้าสู่ระบบใหม่) + ลบแถวกลุ่มงานเพิ่มเติมที่ซ้ำ | กลุ่มงานเปลี่ยนหลังยื่น = 409 DEPT_CHANGED',
    'แจ้งเตือนช่องทางภายนอกของคำขอเปลี่ยนกลุ่มงาน/เพิ่มกลุ่มงาน/เปลี่ยนสิทธิ์ (8 ธ.ค. 2569): services/request-notify.js notifyRequestSubmitted (หลัง INSERT คำขอ + แจ้งเตือนในระบบ) → notifyAdmins ช่องทางกลาง (Telegram/LINE กลุ่ม/อีเมลผู้ดูแล ตามสวิตช์ notif_*_enabled; ไม่ตั้ง = เปิด) + ส่วนตัว (sendLineToUser + sendMail) ถึงผู้ดูแลที่ตัดสินคำขอนั้นได้ (ขอเพิ่มกลุ่มงาน = admin_ssj ของกลุ่มงานที่ขอ | ขอเปลี่ยนสิทธิ์ = approversFor ตามขอบเขต+ระดับ; ข้าม super_admin/ผู้ขอ/ผู้ยื่นแทน) + ขอเปลี่ยนสิทธิ์ที่ผู้ดูแลยื่นแทน: แจ้งผู้ถูกยื่นแทนด้วย | notifyRequestDecided (หลังอนุมัติ/ไม่อนุมัติ) → sendLineToUser + sendMail ถึงผู้ขอ (+ ผู้ยื่นแทนของคำขอเปลี่ยนสิทธิ์) | ไม่โยนข้อผิดพลาด (ล้มเหลว = log — คำขอไม่ล้ม) | ข้อความไม่มี CID/เบอร์โทร, ข้อมูลจากผู้ใช้กรอง < > & | ไม่ครอบคลุมผู้ดูแลกำหนดกลุ่มงานตรง ๆ และการยกเลิกคำขอ',
    'กลุ่มงานเพิ่มเติมของผู้ใช้ (22 พ.ย. 2569): ผู้ใช้ทั่วไป (ROLE_MULTI_DEPT) → POST /my-departments/request (pending + แจ้งเตือน super_admin และ admin_ssj ของกลุ่มงานนั้น) → GET /user-dept-requests → POST /user-dept-requests/:id/approve|reject (ไม่อนุมัติต้องมีเหตุผล) หรือผู้ดูแล PUT /users/:id/departments (อนุมัติทันที; admin_ssj แตะได้เฉพาะกลุ่มงานตัวเอง) → user_departments → ล้าง _sessionCache → authenticateToken ใส่ req.user.deptIds = หลัก + เพิ่มเติม → ทุกจุดที่กรองกลุ่มงาน (ROLE_SCOPE_OWN_DEPT / ALL_HOSPCODE_OWN_DEPT) ใช้ dept_id IN (deptIdsOf(user)) รวม /update-kpi และ /hierarchy-results/save',
    'ส่วนต่อ lean งานผู้ดูแล (22 พ.ย. 2569): (1) ศูนย์งาน แท็บรอตรวจสอบ ติ๊กเลือก → /approve-kpi { through_month? } หรือ /reject-kpi { comment } เดิม ชุดละ 100 (คิวแนบ pending_months) (2) ปลดล็อคเดือนที่ยังไม่มีผลงาน: GET /work-center/locked-future (ดูตัวอย่าง) → POST /work-center/unlock-future-months { year_bh, confirm = ปีงบ } (requireSuperAdminStrict) — services/unlock-future.js คำนวณใหม่ในธุรกรรม: เดือนล็อค + ว่าง + หลังเดือนล่าสุดที่มีผลงาน (รวมข้อย่อย/กิจกรรม) ข้ามผลงานกรอกเอง/อุทธรณ์ → log UNLOCK_FUTURE_MONTHS → scheduleSummaryRefresh (3) POST /khd-sync/unapproved-report (อ่าน KHD ทีละตาราง timeout+พัก, แคช 10 นาที) เทียบ m10–m09 ที่ KHD มีค่า กับเดือนที่ยังไม่ล็อคใน kpi_results (4) DB Compare sync-data/create-remote/sync-to-khd ต้องส่ง confirm_text (core/validate.js typedConfirmText) ไม่ตรง = 400 CONFIRM_REQUIRED (5) kpi-setup หลายหน่วยบริการ = setup_insert_new ชุดละ 30 แห่ง แถวระบุ hospcode (6) jobs/khd-snapshot.js ทุก 1 ชม. อ่าน KHD reports + report_fiscal_year_config เมื่อสำเนาเก่าเกิน 24 ชม. → khd_reports_snapshot → readiness khd_inactive/khd_report_missing | POST /khd-snapshot/refresh (super_admin)',
    'รายงานสถิติแยกประเภทตัวชี้วัด (20 พ.ย. 2569): พารามิเตอร์ itype (moph/ceo_policy/inspection_kpi/rmw/r9/ssj/none — 3 ธ.ค. 2569 ตรงกับ KHD report_fiscal_year_config, ตัด other; คั่นด้วยจุลภาค) ใช้กับ /report/chart-stats, รายงานสรุปผลทุกแถบ, สถานะการบันทึก, สรุปรายกลุ่มงาน และ AI สรุป (services/indicator-types.js addItypeFilter = subquery บน kpi_indicators) → chart-stats คืน by_itype ครบทุกประเภท (UNION ALL ต่อประเภท เพราะตัวชี้วัดหนึ่งตัวอยู่ได้หลายประเภท) + ธง r9..other ใน by_indicator | แถบตัวชี้วัดเสี่ยง: รายการมี itypes กรองที่หน้าจอ',
    'หน่วยบริการยกเลิก + เทียบกับ hcode.moph.go.th (18 ธ.ค. 2569): super_admin ดาวน์โหลด CSV/Excel จากเว็บ hcode → แท็บหน่วยบริการ ปุ่ม "เทียบ/อัปเดตจาก hcode" → POST /hospitals/hcode-compare (อ่านอย่างเดียว เทียบด้วยรหัส 5 หลัก: สถานะ กำลังใช้งาน=1/ยกเลิก=2, ชื่อ, ที่อยู่, หมู่, ไปรษณีย์, รหัส 9 หลัก, เตียง + หน่วยในจังหวัดที่ยังไม่มี) → ติ๊กเลือก → POST /hospitals/hcode-apply (เทียบใหม่ เขียนเฉพาะช่องที่เลือก ธุรกรรมเดียว log HOSPITAL_HCODE_IMPORT) | status 2 = ไม่อยู่ใน GET /hospitals /public/hospitals /hostype /bulk-add-kpi และบันทึกผลงานใหม่ = 403 HOSPITAL_CLOSED (ผลงานเดิมคงไว้ แสดงในรายงาน)',
    'ความพร้อมของตัวชี้วัด (22 พ.ย. 2569): kpi-manage โหลด GET /indicators/readiness?year_bh=<ปีงบปัจจุบัน> (สิทธิ์หน้า kpi-manage, ROLE_SCOPE_OWN_DEPT เฉพาะกลุ่มงานตัวเอง) → services/indicator-readiness.js evaluateReadiness: block (ไม่มีชื่อ / ยังไม่ตั้งประเภทหน่วยบริการ / table_process ผิด / สูตรผิด) | warn (เป้าหมาย เกณฑ์ กลุ่มงาน หมวดหมู่ / ยังไม่ได้เพิ่มให้หน่วยบริการปีนี้ / ปีงบไม่ตรง) | info (ปิดส่งออก / ไม่เชื่อม KHD) → ป้ายในแถว + ตัวกรอง → คลิก = openModal + เลื่อนไปช่อง field | /bulk-add-kpi ข้ามตัวชี้วัด unset (skipped_unset)',
    'ศูนย์งานผู้ดูแล + แจ้งเตือนหน่วยบริการ (22 พ.ย. 2569): /work-center (pageKey work-center, ค่าตั้งต้นผู้ดูแลทุกระดับ) → GET /work-center/summary (รอตรวจ = kpi_summary.pending_count > 0 ตาม chartScopeClauses, ยังไม่ส่ง = findMissingPairs ตาม resultScopeFor, กำหนดส่ง = วันที่ N ของเดือนถัดไป) → รายการ /work-center/missing|review-queue → ปุ่ม "เปิด/ตรวจ" = /dashboard?q=<รหัสหน่วยบริการ ชื่อตัวชี้วัด>&year= (อนุมัติผ่าน /approve-kpi เดิม) | jobs/result-reminder.js ทุก 30 วินาที: isReminderDue (กำหนดส่ง − k วัน ณ เวลาที่ตั้ง เวลาไทย) → runResultReminders: ปีงบปัจจุบันเท่านั้น (NOT_CURRENT_FY) → assignPairs แบ่งคู่ให้ผู้รับ (hospcode ตนเอง + กลุ่มงาน deptIds เฉพาะ ROLE_SCOPE_OWN_DEPT, admin_hos/sso/cup ทุกกลุ่มงาน, ไม่มีกลุ่มงาน = ไม่ได้รับ) → kpi_reminder_log INSERT IGNORE ก่อนส่ง (รายผู้รับ) → notifications รายผู้ใช้ + sendLineToUser + sendMail (เพดานต่อรอบ) → สรุปถึง super_admin | ตั้งค่า/ส่งทันที = requireSuperAdminStrict',
    'ส่ง KHD ขั้นเดียว + กติกา + ประวัติ/ย้อนกลับ (22 พ.ย. 2569): khd_send_policy (ค่าตั้งต้น approved_only = ตารางส่งออกเก็บเฉพาะเดือนที่ล็อคแล้ว ค่าว่างไม่ทับ KHD) → POST /khd-sync/quick dry_run: checkKpiChanges → performKpiExport เฉพาะที่เปลี่ยน → tablesNeedingSync (update_date สูงสุดของปีงบ > จุดที่ส่งครบล่าสุด) → planKhdTableSync({ byear }) → plan_token 10 นาที → ส่งจริงแนบ token (แผนต่าง = 409 PLAN_CHANGED) | ทุกการส่ง (execute/schedule/quick/db_compare) ผ่าน services/khd-sync.js: withKhdSyncLock (ครั้งละงานเดียว 409 KHD_SYNC_BUSY) → khd_sync_runs + khd_sync_audit (ค่าก่อนเขียนจริง) → เขียนเป็นชุด พัก เพดานแถว/เวลา (partial) timeout → khd_table_sync_status | ย้อนกลับ POST /khd-sync/runs/:id/rollback { confirm: เลขรอบ } = รอบล่าสุดของทุกตาราง คืนเฉพาะแถวที่ค่า+เวลาใน KHD ยังเป็นของเรา ไม่ลบแถวที่เพิ่ม',
    'อนุมัติรายเดือน (22 พ.ย. 2569): approve-kpi { through_month } → ล็อคเฉพาะเดือนลำดับปีงบ ≤ M ที่ Pending/Resubmit (ไม่ส่ง = เดือนล่าสุดที่มีผลงาน) → /update-kpi โหลดแถวเดิมครั้งเดียว (loadExistingResultRows) → เดือนที่ล็อค: ผลงานต้องเท่าเดิม (ต่าง = 403 MONTH_LOCKED; super_admin = เดือนนั้นกลับรอตรวจ), เป้าหมายปรับในแถวเดิม → ลบ-เพิ่มเฉพาะเดือนที่ไม่ล็อค | reject-kpi ไม่ระบุเดือน = เดือนที่ยังไม่อนุมัติ | appeal-* เฉพาะเดือนที่อุทธรณ์ | unlock-kpi { from_month } | ข้อย่อย/กิจกรรม/แบบฟอร์ม ตรวจล็อครายเดือน | pending_count/indicator_status = pendingReviewSumSql/rowStatusSql (core/sql.js) | GET /kpi-results: is_locked = ทุกเดือนล็อค + locked_months/approved_through → หน้าจอล็อครายช่อง',
    'ด่านความปลอดภัยการบันทึก/ตรวจสอบ/ส่ง KHD (22 พ.ย. 2569): /update-kpi → ขอบเขตหน่วยบริการ (hospcodesOutOfWriteScope) → ปิดการคีย์ (getDataEntryLockState — ผู้ดูแลไม่ถูกปิด) → สถานะ Resubmit เฉพาะคู่ที่ถูกส่งคืนจริง | approve-kpi เฉพาะ Pending/Resubmit, อุทธรณ์ = 409 | reject-kpi รายการที่อนุมัติแล้ว = super_admin เท่านั้น | เส้นทางเขียน KHD = requireSuperAdminStrict (ไม่ขยายผ่านสิทธิ์หน้า) | ปีงบฝั่ง backend = core/fiscal-year.js',
    'ปรับวันที่ชุดเทศกาลอัตโนมัติ (22 พ.ย. 2569): jobs/mascot-festival.js ตรวจทุก 1 ชั่วโมง → services/mascot-festival.js isRefreshDue (ไม่เคยดึง / ขึ้นปีใหม่ตามเวลาไทย / ครบ 7 วัน; ล้มเหลวพัก 6 ชม.) → ดึงไฟล์ iCalendar ปฏิทินวันหยุดในไทย (https เท่านั้น, ≤ 3 MB, 20 วินาที) → parseHolidayIcs (ข้ามวันหยุดชดเชย/ตรุษจีนวันที่ 2–3) → system_settings.mascot_festival_dates_auto → maintenance-status ส่ง mascot_festival_dates_auto (ปิด = ว่าง) → frontend festivalMainDate: ผู้ดูแลกรอก → ปฏิทินอัตโนมัติ → ตาราง → คำนวณ (mascot-lunar.ts: เข้าพรรษา/ออกพรรษา/ลอยกระทง = อาสาฬหบูชา +1/+89/+118 วัน, เทศกาลจีนจากเดือนดับ + จงชี่) | หน้าตั้งค่า: สวิตช์ mascot_festival_auto, GET /mascot/festival-dates/status + POST /refresh (super_admin)',
    'ลายน้ำพื้นหลังตามเทศกาล (24 พ.ย. 2569): shared/festival-backdrop.ts <app-festival-backdrop> (ใน layout.html + login.html ชั้นพื้นหลัง pointer-events none) → activeFestival() ตัวเดียวกับชุดน้องคิดดี (outfit$ + outfitPreview$, ตรวจทุก 1 นาที) → festival-backdrop-theme.ts FESTIVAL_BACKDROPS (ทุกเทศกาลใน FESTIVALS) วาดลวดลาย SVG ซ้ำ + สีไล่จาง | สวิตช์ system_settings.festival_backdrop_enabled (ไม่มีค่า = เปิด) ส่งใน maintenance-status → MascotService.backdropOn$',
    'ชุดเทศกาลน้องคิดดี (21 พ.ย. 2569): shared/mascot/mascot-festival.ts (ฟังก์ชันล้วน) FESTIVALS 19 เทศกาล — วันที่ 3 แบบ: fixed (วันเดิมทุกปี), rule (วันเด็ก = เสาร์ที่ 2 ม.ค., อีสเตอร์), lunar (ตาราง LUNAR_DATES ที่ตรวจกับประกาศแล้ว + system_settings.mascot_festival_dates ที่ผู้ดูแลกรอก) → festivalOn(วันที่เวลาไทย) → activeFestival(mascot_outfit: auto | none | id) → stage refreshOutfit() ทุก 1 นาที → mascot-outfit.ts dressMascot() ต่อเสื้อกั๊ก/หมวก/มาลัย/ของถือเข้ากับโมเดล + เปลี่ยนสีผ้าคลุม → อวยพรวันละครั้งต่อเครื่อง (localStorage kpi_mascot_fest_greeted) | หน้าตั้งค่า: การ์ด app-mascot-festival-card (โหมด + ปฏิทินรายปี + ลองชุดผ่าน MascotService.outfitPreview$)',
    'ขนาดน้องคิดดี (20 พ.ย. 2569): shared/mascot/mascot-size.ts — ขนาดที่ใช้ = ผู้ใช้เลือก (MascotService.size$, localStorage kpi_mascot_size) ก่อน แล้วจึงค่าระบบ system_settings.mascot_size (ส่งใน /system/maintenance-status, ไม่มีค่า = medium) → mascotPx(ขนาด, dock, กว้าง, สูง) = ขนาดบนจอคอม (ผู้ช่วย 112/146/186, หน้าเข้าสู่ระบบ 150/200/250) × viewportScale (กว้าง ≤ 375 = 0.68 → ≥ 1280 = 1 แบบเส้นตรง, จำกัดด้วยสูง × 1.8) ไม่เกิน 45% ของด้านสั้น — คำนวณทุกเฟรม (หมุนจอ/ปรับหน้าต่าง) และปรับความละเอียด canvas ตาม | เมนูของน้อง "ปรับขนาดน้องคิดดี" (บท size/sizeDone, คำสั่ง size:small|medium|large|default จัดการใน stage)',
    'เสียง Google Gemini TTS (26 พ.ย. 2569): api/lib/gemini-tts.js (Interactions API, ใช้ร่วม backend + tools) — ไฟล์เสียงล่วงหน้าและเสียงวิดีโอสร้างด้วย GEMINI_API_KEY ใน tools/video-guide/.env, ข้อความที่ไม่มีไฟล์ (คำตอบ AI) ผู้ช่วยขอ POST /tts/speak (ตั้งค่า /tts/settings เฉพาะ super_admin, คีย์ว่าง = คีย์ผู้ช่วย AI ของ Google) ล้มเหลว = เสียงเบราว์เซอร์ | แนะนำหน้าทีละขั้นครบทุกปุ่มตามผังการทำงาน (flow + soft)',
    'เสียงพูดน้องคิดดี (20 พ.ย. 2569): บทพูดที่เตรียมไว้ทั้งหมด (collectVoicePhrases) สร้างเป็นไฟล์เสียงล่วงหน้า public/mascot/voice/<voiceKey>.mp3 + index.json (ความยาว + ซองความดัง) ด้วย tools/video-guide/build-mascot-voice.js → เปิดบท = เล่นไฟล์ตามช่วง voice ปากขยับตามซองความดัง ข้อความพิมพ์จบพร้อมเสียง | ไม่มีไฟล์ (คำตอบ AI) = speechSynthesis ภาษาไทยของเบราว์เซอร์ | เปิด-ปิด: mascot_voice_enabled + ปุ่มลำโพงในกล่อง (localStorage kpi_mascot_voice_off)',
    'น้องคิดดีตัวแทน AI (19 พ.ย. 2569 ระยะที่ 3): แผง AI ทุกแผงใช้ <app-mascot-avatar> + MascotService.aiThinking() ตอนเริ่ม → aiDone(ข้อความ, element แผง) เมื่อสำเร็จ (บินไปชี้เฉพาะเมื่อแผงอยู่ในจอ) → aiFailed() เมื่อล้มเหลว | ถามน้องคิดดี (AI) = POST /ai/help-ask เดิม (ขอบเขตสิทธิ์/โควตา/aiLimiter เดิม) → answerNode(): ข้อความล้วน ≤ 420 ตัว + ป้ายข้อความจาก AI + ปุ่มหัวข้อ → /help?section=<id>',
    'ผู้ช่วยน้องคิดดีทุกหน้า (19 พ.ย. 2569 ระยะที่ 2): <app-mascot-assistant> ใน layout จอดมุมขวาล่าง → เข้าหน้าใหม่ครั้งแรก (จำต่อบัญชีในเครื่อง) ถามว่าให้แนะนำไหม → แนะนำทีละขั้นจาก PAGE_GUIDES (mascot-guides.ts ตาม pageKey + สิทธิ์ ขั้นที่ไม่มีปุ่มในหน้าถูกตัด) บินไปชี้ + วงไฮไลต์ → วิดีโอคู่มือหน้านี้ (manifest ตามสิทธิ์) — ปิดทั้งระบบ mascot_assistant_enabled, ผู้ใช้ซ่อนเองที่เมนูโปรไฟล์',
    'น้องคิดดี 3 มิติ (19 พ.ย. 2569 ระยะที่ 1): shared/mascot/ — โมเดล three.js ปั้นด้วยโค้ด (โหลดแยกเมื่อแสดง) + ท่าทาง/ใบหน้า/บทสนทนาเป็นฟังก์ชันล้วน → กล่องคำพูดแบบมังงะ (SVG) บทพูดเตรียมไว้ LOGIN_SCRIPT ไม่เรียก AI → เลือกคำถาม = บินไปชี้ช่อง/ปุ่ม (pointAt) | โฟกัสช่องรหัสผ่าน = ปิดตา | เข้าสู่ระบบไม่สำเร็จ = MascotService.say({ node: loginError })',
    'น้องคิดดีบินในหน้าเข้าสู่ระบบ (19 พ.ย. 2569): shared/login-mascot.ts (3 มิติด้วย CSS ไม่มีไลบรารีเพิ่ม) — แสดงเมื่อ system_settings.login_mascot_enabled ≠ false (ส่งผ่าน /system/maintenance-status) และผู้เข้าชมไม่ได้ซ่อน (localStorage kpi_login_mascot) — ทับกล่องเข้าสู่ระบบ = อยู่หลังกล่องและไม่รับคลิก',
    'JWT หมดอายุใน 8 ชั่วโมง | sessionId ตรวจสอบทุก request (30s cache)',
    'Login ซ้อน > 5 นาที = 409 Concurrent Login → บังคับ logout',
    'ThaID + ProviderID ใช้ Direct JWT Flow เหมือนกัน — ทั้งคู่ redirect มาที่ /login?token=JWT',
    'ProviderID: ตั้งเฉพาะ providerid_login_url ใน Settings — ไม่ต้องกรอก OAuth config เพิ่ม',
    'Provider detection: ใช้ sessionStorage sso_intent (hint_provider) OR JWT iss field (auto-detect)',
    'สถานะ connectivity ของปุ่ม ThaID/ProviderID แสดงแบบ realtime ด้วย GET /sso/connectivity (server-side HEAD check)',
    'sendLoginNotifications แสดง login method ที่ถูกต้อง: Username/Password | ThaID | ProviderID | KHD — ทุกช่องทาง (LINE/Telegram/Email/in-app)',
    'KHD (9 พ.ย. 2569): ?khd_token= ลงนาม HS256 ด้วยรหัสลับร่วม (มีแค่ชื่อผู้ใช้ ไม่มีรหัสผ่าน) อายุ ≤ 5 นาที ใช้ครั้งเดียว — URL ระบบ KHD/หน้าเข้าสู่ระบบตั้งได้ที่ตั้งค่าระบบ, ไม่มี token/ไม่ผ่าน = กรอกรหัสผ่านเอง',
  ],
},{
  id:'reg', icon:'📝', title:'ระบบลงทะเบียน', sub:'User Registration',
  desc:'สมัครใช้งาน 3 วิธี พร้อมรออนุมัติจาก Admin | CID เก็บเป็น SHA-256 hash เท่านั้น',
  actors:['ผู้ใช้ใหม่','Admin / Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิดหน้า Register'},
    {id:'d1', r:0,c:1,t:'decision',l:'วิธีลงทะเบียน?'},
    {id:'na', r:0,c:2,t:'process', l:'Manual Form\nกรอกเอง'},
    {id:'nb', r:3,c:2,t:'process', l:'ThaiD OAuth\npre-fill ชื่อ+CID'},
    {id:'nc', r:3,c:3,t:'process', l:'ProviderID OAuth\npre-fill ชื่อ+CID'},
    {id:'n1', r:0,c:3,t:'process', l:'กรอก Role + Dept\n+ Hospcode'},
    {id:'n2', r:2,c:3,t:'process', l:'POST /register'},
    {id:'n3', r:2,c:4,t:'process', l:'bcrypt.hash(pw)\nSHA-256(cid)'},
    {id:'n4', r:3,c:4,t:'db',      l:'INSERT users\nis_approved=0'},
    {id:'n5', r:1,c:4,t:'process', l:'แจ้ง Admin\n(badge + notification)'},
    {id:'d2', r:1,c:5,t:'decision',l:'Admin อนุมัติ?'},
    {id:'n6', r:1,c:6,t:'db',      l:'UPDATE is_approved=1\napproved_by=adminId'},
    {id:'n7', r:3,c:6,t:'db',      l:'UPDATE status\n= rejected'},
    {id:'ok', r:0,c:7,t:'end',     l:'→ เข้าใช้งานได้'},
    {id:'e1', r:2,c:7,t:'end',     l:'แจ้งผู้ใช้\n"ถูกปฏิเสธ"'},
  ],
  edges:[
    {f:'s', t:'d1'},
    {f:'d1',t:'na',l:'Manual'},
    {f:'d1',t:'nb',x:'bottom',n:'top',l:'ThaiD'},
    {f:'nb',t:'nc'},
    {f:'nc',t:'n1',x:'top',n:'bottom',v:'hv'},
    {f:'na',t:'n1'},
    {f:'n1',t:'n2',x:'bottom',n:'top',v:'vh'},
    {f:'n2',t:'n3'},
    {f:'n3',t:'n4',x:'bottom',n:'top'},
    {f:'n4',t:'n5',x:'left',n:'right',v:'hv'},
    {f:'n5',t:'d2'},
    {f:'d2',t:'n6',x:'right',n:'left',l:'อนุมัติ'},
    {f:'d2',t:'n7',x:'bottom',n:'top',l:'ปฏิเสธ'},
    {f:'n6',t:'ok',x:'top',n:'bottom',v:'hv'},
    {f:'n7',t:'e1',x:'top',n:'bottom',v:'hv'},
  ],
  notes:['admin_ssj สร้าง user → รอ super_admin อนุมัติ | super_admin สร้างเอง → อนุมัติทันที','CID (เลขบัตร 13 หลัก) ห้ามเก็บ plain text → SHA-256 hash เท่านั้น','ตรวจข้อมูลที่ POST /register (3 ธ.ค. 2569): ชื่อผู้ใช้บังคับเฉพาะขั้นต่ำ 6 ตัวอักษร ไม่จำกัดชนิดอักขระ | รหัสผ่านยังบังคับเดิม คือ ≥ 6 ตัว และต้องมีพิมพ์เล็ก พิมพ์ใหญ่ ตัวเลข อักขระพิเศษครบ — หน้าจอ register.ts validateUsername/validatePassword กติกาเดียวกับ API'],
},{
  id:'dash', icon:'📊', title:'ระบบบันทึกผลงาน KPI', sub:'Dashboard — Data Entry',
  desc:'บันทึกผลงาน 4 รูปแบบ (ตรง / Form / หน้าต่างข้อย่อย / ขยายแถวหลายระดับ) + Approval Workflow | Focus Mode ซ่อน sidebar อัตโนมัติ',
  actors:['ผู้ใช้งาน','Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิดหน้า Dashboard'},
    {id:'n1', r:0,c:1,t:'process', l:'ตั้งค่า Filters\nปีงบ, hospcode, dept'},
    {id:'n2', r:2,c:1,t:'process', l:'GET /kpi-results\n(dept-filtered by role)'},
    {id:'n3', r:3,c:1,t:'db',      l:'kpi_results + sub_summary\n+ applySubSummary()'},
    {id:'n4', r:0,c:2,t:'process', l:'เลือก KPI\n→ กด "แก้ไข" (Focus Mode)'},
    {id:'d1', r:0,c:3,t:'decision',l:'ประเภท\nบันทึก?'},
    {id:'na', r:0,c:4,t:'process', l:'บันทึกตรง\n12 ช่องเดือน'},
    {id:'nb', r:1,c:4,t:'process', l:'Dynamic Form Modal\n6×2 Grid (12 เดือน)'},
    {id:'nc', r:2,c:4,t:'process', l:'Sub-indicator Modal\nN sub × 12 เดือน'},
    {id:'nd', r:2,c:3,t:'process', l:'ขยายแถว ▶ ข้อย่อย/กิจกรรม\nPOST /hierarchy-results/save'},
    {id:'n5', r:1,c:5,t:'process', l:'POST /update-kpi\n(เฉพาะที่เปลี่ยน)'},
    {id:'n6', r:3,c:5,t:'db',      l:'kpi_results status=pending\nform_* / kpi_sub_results\n/ kpi_activity_results'},
    {id:'n7', r:1,c:6,t:'process', l:'แจ้ง Admin\n(pendingStats badge)'},
    {id:'d2', r:1,c:7,t:'decision',l:'Admin\nตรวจสอบ?'},
    {id:'ok', r:0,c:8,t:'end',     l:'status=approved\nis_locked=1'},
    {id:'e1', r:3,c:7,t:'process', l:'POST /reject-kpi\n+ comment → appeal'},
  ],
  edges:[
    {f:'s', t:'n1'},
    {f:'n1',t:'n2',x:'bottom',n:'top',v:'vh'},
    {f:'n2',t:'n3',x:'bottom',n:'top'},
    {f:'n3',t:'n4',x:'left',n:'bottom',v:'hv'},
    {f:'n4',t:'d1'},
    {f:'d1',t:'na',l:'ตรง'},
    {f:'d1',t:'nb',x:'bottom',n:'top',l:'Form'},
    {f:'d1',t:'nc',x:'bottom',n:'top',l:'Sub',v:'hv'},
    {f:'d1',t:'nd',x:'bottom',n:'top',l:'หลายระดับ'},
    {f:'nd',t:'n6',x:'bottom',n:'left',v:'vh'},
    {f:'na',t:'n5'},
    {f:'nb',t:'n5',x:'right',n:'bottom',v:'hv'},
    {f:'nc',t:'n5',x:'right',n:'bottom',v:'hv'},
    {f:'n5',t:'n6',x:'bottom',n:'top',v:'vh'},
    {f:'n6',t:'n7',x:'left',n:'right',v:'hv'},
    {f:'n7',t:'d2'},
    {f:'d2',t:'ok',x:'top',n:'bottom',l:'อนุมัติ',v:'vh'},
    {f:'d2',t:'e1',x:'bottom',n:'top',l:'ปฏิเสธ'},
    {f:'e1',t:'d2',x:'top',n:'bottom',l:'re-submit',v:'hvh'},
  ],
  notes:['วิดีโอคู่มือ (18 พ.ย. 2569): tools/video-guide ถ่ายหน้าจอจริงบนฐานทดสอบ (Playwright) + เสียงบรรยายไทย + คำบรรยายใต้ภาพ → videos/<สิทธิ์>/<หัวข้อ>.mp4 + manifest.json (ไม่อยู่ใน git, nginx เสิร์ฟ /khupskpi/videos/ จาก volume) → หน้าคู่มือแสดงปุ่มวิดีโอตามสิทธิ์ผู้ใช้ (shared/help-video.ts) — ไม่มีไฟล์ = ไม่แสดงปุ่ม','อนุมัติผู้สมัครใหม่อัตโนมัติ (13 พ.ย. 2569): ตั้งค่าระบบ → เปิด + เวลาหลังลงทะเบียน (นาที) → ทุก 30 วินาที อนุมัติทุกบทบาทที่ครบเวลา (เฉพาะผู้ที่ลงทะเบียนหลังเปิด) → แจ้ง super_admin ตามช่องทางที่เลือก (ในระบบ/อีเมล/Telegram/LINE) → ส่งขึ้น KHD ทันที/รายวันตามที่ตั้ง (ส่งซ้ำที่ไม่สำเร็จ, แจ้งผลตามช่องทาง — เลือกเฉพาะเมื่อไม่สำเร็จได้)','เทียบกับ KHD — ชื่อเดียวกันแต่ table_process ต่าง (11 พ.ย. 2569): KHD หลายรายงานใช้ table_process เดียวกันได้ → เทียบกับตัวชี้วัดเฉพาะรายงานหลัก (khd_report_id → ชื่อตรง) ที่เหลือจับคู่ด้วยชื่อ, ชื่อตรงหลายรายการเลือกด้วยรหัสรายงาน = table_process ของระบบ, เลือกไม่ได้ = tp_ambiguous (ไม่เดา), table_process ของ KHD ถูกตัวชี้วัดอื่นใช้แล้ว = ต้องแก้ที่ KHD (409 KHD_TP_SHARED)','เทียบกับ KHD — กลุ่มงาน/หมวดหมู่หลัก (11 พ.ย. 2569): services/khd-org.js แปลงค่าข้อความ KHD (reports.dept / main_indicator) เป็น id ด้วยตัวจับคู่เดียวกับเพิ่มตัวชี้วัดจาก KHD → dept_match/main_match (ยังจับคู่ไม่ได้/ไม่ระบุ = null ไม่นับต่าง), ปรับด้วย POST /indicators/apply-khd-org (server อ่าน KHD เอง + คำนวณตารางสรุปใหม่)','หน้าต่างเพิ่มตัวชี้วัดให้หน่วยบริการ (11 พ.ย. 2569): นำตัวกรองของหน้าบันทึกผลงานมาใช้อัตโนมัติ + ตัวกรอง สถานะ เปิด/ปิด (ปิด = เฉพาะผู้เข้าหน้าจัดการตัวชี้วัดได้), ประเภทหน่วยบริการ (จำกัดปลายทาง), ชื่อตัวชี้วัด, ตัวชี้วัดของ, ประเภทตัวชี้วัด','ตัวชี้วัดหลายระดับ: กด ▶ หน้าชื่อตัวชี้วัด → แถวข้อย่อย (1.1) ข้อย่อยระดับถัดไป (1.1.1) และกิจกรรม เยื้องตามระดับ ใต้แถวหลัก (โหลดเมื่อขยาย GET /hierarchy-results) → โหมดแก้ไขกรอกเฉพาะระดับ "กรอกเอง" ระดับที่คำนวณแสดงสีเทาและคำนวณทันที (shared/kpi-rollup.ts) กิจกรรมทำแล้วกดวนช่องเดือน → ปุ่ม "บันทึก" เดิม (หน้ายืนยันรวมแถวลูก) — ล็อคตามตัวชี้วัดหลัก','นำเข้า/วางจาก Excel (โหมดแก้ไข): ปุ่ม "แบบฟอร์ม Excel" ดาวน์โหลดรายการในตาราง → กรอก → "นำเข้า Excel" (สรุปก่อนเติม) หรือคัดลอกหลายช่องมาวาง Ctrl+V — เติมลงตารางเท่านั้น ยังไม่บันทึก (ใช้เส้นทางบันทึก/สิทธิ์/ล็อคเดิมทั้งหมด), ช่องว่างไม่ทับค่าเดิม, ข้ามแถวล็อค/ไม่มีสิทธิ์ — ตรรกะ shared/kpi-excel.ts','เตือนค่าที่อาจผิดปกติ: ค่าที่แก้ในรอบนี้ต่างจากเดือนอื่นส่วนใหญ่ ≥ 5 เท่า → ช่องสีแดง + รายการในหน้ายืนยันการบันทึก (เตือนเท่านั้น) — อ้างอิง: เดือนอื่นปีนี้ → ปีงบที่แล้ว (GET /kpi-summary/prev-year-months โหลดตอนเข้าโหมดแก้ไข) → เป้าหมาย — ตรรกะ shared/anomaly.ts','เพิ่มตัวชี้วัดให้หน่วยบริการ (ปุ่ม "เพิ่มตัวชี้วัด"): 1) ค้นหา+ติ๊กตัวชี้วัด (เฉพาะที่เปิดใช้งาน) 2) ตรวจคอลัมน์ "หน่วยบริการที่จะเพิ่ม" — ไม่ต้องเลือกหน่วยบริการ ระบบเลือกตามประเภทหน่วยบริการที่ตั้งไว้ในตัวชี้วัด (any_one = ประเภทที่ระบุ, all_required = รพศ./รพท./รพช./รพ.สต.; จำกัดอำเภอได้; admin_cup = อำเภอตัวเอง, ผู้ใช้/admin_hos = หน่วยตัวเอง — shared/indicator-scope.ts) 3) บันทึก (/update-kpi mode setup_insert_new ชุดละ ≤ 30 หน่วยบริการ, ข้ามคู่ที่มีอยู่แล้ว/ล็อค, ตรวจขอบเขตหน่วยบริการ) — ตัวชี้วัดที่ยังไม่ได้ตั้งประเภทติ๊กไม่ได้ ปุ่ม "ไปตั้งค่า" → /kpi-manage?editIndicator=<id> (backend ข้ามเป็น skipped_unset), ช่องรายเดือนซ่อนเป็นค่าเริ่มต้น','หน้าต่างเพิ่มตัวชี้วัด (15 พ.ย. 2569): GET /kpi-template/added?year_bh= (หน่วยบริการที่มีแถวใน kpi_results ตามขอบเขตสิทธิ์) → ป้าย "เพิ่มแล้ว N แห่ง" (tooltip แยกประเภท), ปลายทาง = ตามประเภทที่ตั้งไว้ ลบแห่งที่มีแล้ว, ป้ายสรุปกดกรอง ทั้งหมด/มีอยู่แล้ว/ยังไม่มี (ค่าตั้งต้น)/ยังไม่ได้ตั้งประเภท/ไม่มีปลายทาง | ค้นหาตัวชี้วัดแล้วไม่พบ → นับถอยหลัง 5 วินาที → กล่องไม่พบข้อมูล ปุ่ม "ปิด" + "เพิ่มข้อมูลตัวชี้วัดนี้ให้หน่วยบริการ…" (เปิดหน้าต่างพร้อมตัวชี้วัด/คำค้นและเลือกให้ — ผู้ใช้กดบันทึกเอง)','ป้ายสูตร (ไอคอนเครื่องคิดเลข + ตัวสูตร) ต่อท้ายชื่อตัวชี้วัดทุกหน้าที่มีรายชื่อตัวชี้วัด — component app-formula-badge','Focus Mode: เข้าแก้ไข → sidebar ซ่อน (focusMode$ BehaviorSubject)','admin_ssj + super_admin ไม่โหลดอัตโนมัติ ต้องกด "ค้นหา"','applySubSummaryToKpiData() early-return ถ้า isEditing=true','ตัวชี้วัดสะสม (is_cumulative=1): badge "สะสม" สีม่วงต่อชื่อตัวชี้วัด — ผลงานล่าสุด = SUM ทุกเดือนที่มีค่าในปีงบ แทนค่าเดือนล่าสุดปกติ','สูตรคำนวณผลงาน (result_formula): ตั้งในหน้าจัดการตัวชี้วัด → ผลงาน = ตามสูตร (เช่น AVG(ALL)) มีลำดับเหนือ is_cumulative — badge "สูตร" / คำนวณด้วย kpi-formula ตัวเดียวกันทั้ง frontend + backend (kpi_summary, Export) — อ้างข้อมูลปีงบที่แล้วได้ (prev_m10–prev_m09, prev_target, prev_result, PREV_ALL) จาก kpi_results ปี-1 ของหน่วยบริการเดียวกัน','แสดงเฉพาะตัวชี้วัดที่เปิดใช้งาน (is_active=1) — ตัวที่ปิดซ่อนจากตาราง/ตัวกรอง/กราฟ/รายงาน/สถิติ/Export ทันที (กรองตอนอ่านด้วย activeIndicatorSql ไม่ต้อง refresh summary) เห็นครบเฉพาะหน้าจัดการตัวชี้วัด (include_inactive=1)','ปุ่ม ⏳ ในช่องเดือน (โหมดแก้ไข): ตั้ง/ยกเลิกค่า "กำลังดำเนินการ" (เดิมใช้คำว่า "รอดำเนินการ" ยังนับเป็นสถานะเดียวกัน) — เก็บเป็นข้อความใน actual_value (นับเป็นผลงานล่าสุด ร้อยละ = 0%)','ปุ่ม "คอลัมน์": เลือกคอลัมน์/เดือนที่แสดงในตาราง — จำตามบัญชีผู้ใช้ (user_ui_prefs ผ่าน /my-ui-prefs/dashboard_columns)'],
},{
  id:'manage', icon:'⚙️', title:'ระบบจัดการตัวชี้วัด', sub:'KPI Management (6 Tabs)',
  desc:'5 แท็บ: ตัวชี้วัด | หมวดหมู่ | ยุทธศาสตร์ | กลุ่มงาน | หน่วยบริการ + Bulk Import + Form Builder',
  actors:['Admin / Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด KPI Manage'},
    {id:'d1', r:0,c:1,t:'decision',l:'เลือก Tab?'},
    {id:'ta', r:0,c:2,t:'process', l:'Tab ตัวชี้วัด\n(admin_ssj+super)'},
    {id:'tb', r:2,c:2,t:'process', l:'Tab หมวดหมู่\nยุทธศาสตร์ กลุ่มงาน\nหน่วยบริการ (super)'},
    {id:'tc', r:0,c:3,t:'process', l:'CRUD + Toggle\n+ Form Builder embed'},
    {id:'imp',r:1,c:3,t:'process', l:'Bulk Import Excel\nPOST /indicators/bulk-import'},
    {id:'td', r:2,c:3,t:'process', l:'CRUD + Toggle Active\n(super_admin only)'},
    {id:'n1', r:1,c:4,t:'process', l:'POST/PUT/DELETE\n/indicators'},
    {id:'d2', r:1,c:5,t:'decision',l:'Validation\nผ่าน?'},
    {id:'n2', r:1,c:6,t:'db',      l:'INSERT/UPDATE\nkpi_indicators\n+ normalizeEvalMode()'},
    {id:'ok', r:0,c:7,t:'end',     l:'อัปเดต Dashboard\n+ Filters'},
    {id:'e1', r:2,c:5,t:'end',     l:'แจ้ง Error\nข้อมูลไม่ครบ'},
  ],
  edges:[
    {f:'s', t:'d1'},
    {f:'d1',t:'ta',l:'ตัวชี้วัด'},
    {f:'d1',t:'tb',x:'bottom',n:'top',l:'อื่นๆ'},
    {f:'ta',t:'tc'},
    {f:'ta',t:'imp',x:'bottom',n:'top'},
    {f:'tb',t:'td'},
    {f:'tc',t:'n1'},
    {f:'imp',t:'n1',x:'right',n:'bottom'},
    {f:'td',t:'n1',x:'right',n:'bottom'},
    {f:'n1',t:'d2'},
    {f:'d2',t:'n2',x:'right',n:'left',l:'ผ่าน'},
    {f:'d2',t:'e1',x:'bottom',n:'top',l:'ไม่ผ่าน'},
    {f:'n2',t:'ok',x:'right',n:'bottom',v:'hv'},
  ],
  notes:['รูปแบบการกรอก (17 ธ.ค. 2569): kpi_indicators.value_format (JSON ต่อช่อง criterion/target/result + decide) ตั้งในกล่อง "รูปแบบการกรอก" ของหน้าต่างตัวชี้วัด/ข้อย่อย/กิจกรรม — ตัวเลข | มี/ไม่มี | ผ่าน/ไม่ผ่าน | ใช่/ไม่ใช่ | ตัวเลือกกำหนดเอง; ผลงานแบบตัวเลือก = ค่าที่นับว่าผ่าน + ตัดสินจากเดือนล่าสุด/มีเดือนใดผ่าน → ร้อยละ 100/0, kpi_summary.manual_pct = 100/0 (applyChoiceToSummary), รายงานนับจำนวนหน่วยบริการ (ยังไม่กรอก = ไม่ผ่าน) | backend ตรวจค่าที่บันทึกต้องอยู่ในตัวเลือก (400 VALUE_NOT_IN_OPTIONS) | ใช้ร่วมกับสูตร/สะสม/กรอกเอง/ไตรมาสรวม-เฉลี่ยไม่ได้', 'ตัวชี้วัดรายปีงบ (30 พ.ย. 2569): kpi_indicators = ข้อมูลหลัก + ค่าตั้งต้น, kpi_indicator_fiscal_year = ค่าที่ต่างตามปี (NULL = ค่าหลัก), VIEW kpi_indicators_fy = ค่าที่มีผลต่อตัวชี้วัด×ปีงบ — ทุกคิวรีที่มีปีงบ JOIN VIEW นี้; ตัวชี้วัดที่แยกปีแล้ว (fy_scoped) ไม่มีแถวของปีนั้น = ไม่อยู่ในปีงบ | เส้นทาง POST /indicator-years/copy, /indicator-years/:year/members, /indicators/apply-khd-year; PUT /indicators/:id + toggle-active รับ fiscal_year; ตั้งต้นครั้งเดียวตอนอัปเดตระบบ (SEED_INDICATOR_FY)', 'รอบการวัดผล (quarter_mode — 10 พ.ย. 2569): รายเดือน (เดิม) / รายไตรมาส → บันทึกรายไตรมาส (\'quarter\' กรอกได้เฉพาะ ธ.ค./มี.ค./มิ.ย./ก.ย. — /update-kpi ตอบ 400 ถ้าส่งค่าใหม่ในเดือนกลางไตรมาส) หรือบันทึกรายเดือน (month_sum/month_last/month_avg = ค่าไตรมาส รวม/เดือนสุดท้าย/เฉลี่ย) + วิธีคิดผลงาน "ค่าไตรมาสล่าสุด" = สูตร LASTQ(SUM|AVG) | ส่งออก/ส่ง KHD คงคอลัมน์ m10–m09 | ข้อย่อย/กิจกรรม + kpi-setup ใช้รอบการวัดผลของตัวชี้วัดหลัก (11 พ.ย. 2569): /hierarchy-results/save และ /sub-results/upsert ตอบ 400 QUARTER_ENTRY_ONLY เมื่อค่าใหม่อยู่เดือนกลางไตรมาส, โหมด setup_* ล้างเดือนกลางไตรมาสเป็นค่าว่าง | กราฟร้อยละรายเดือน (chart-stats) นับตัวชี้วัดรายไตรมาสเฉพาะ ธ.ค./มี.ค./มิ.ย./ก.ย. ด้วยค่าของไตรมาส, _items ผลงานรายข้อ = ค่าไตรมาสล่าสุด (รวม/เฉลี่ย)','แท็บโซน (9 พ.ย. 2569): ตั้งชื่อโซน (แสดง "โซน N · ชื่อ" ในตัวกรองทุกหน้า) / เพิ่มโซน (รหัสถัดไปอัตโนมัติ 1–99) / ย้ายอำเภอ → PUT /zones/districts ตั้งโซนให้หน่วยบริการทุกแห่งในอำเภอ (transaction) + หน่วยบริการใหม่ในอำเภอได้โซนนี้ (district_zones) | เตือนอำเภอที่หน่วยบริการอยู่คนละโซน | ลบโซน = super_admin เฉพาะโซนว่าง','เป้าหมายรายเดือน (target_monthly = latest|cumulative): เป้าแต่ละเดือนเก็บใน kpi_results.target_value ของเดือนนั้น ผ่าน /update-kpi ฟิลด์ t_<เดือน> (ไม่ส่ง = คงค่าเดิม) | เป้าหมายรวม = เป้าเดือนของผลงานล่าสุด / รวมเป้าถึงเดือนนั้น (aggregateMonthlyTarget ใน kpi-target 2 สำเนา) → ตารางสรุป รายงาน Export','ผลงานล่าสุด/ร้อยละ กรอกเอง (result_manual/pct_manual): ค่าที่กรอกเก็บ kpi_base_values var_key __result/__pct ผ่าน /update-kpi (manual_result/manual_pct, สิทธิ์ผลงาน) → kpi_summary.last_actual/manual_pct | ผ่านเกณฑ์ = ร้อยละที่กรอก ≥ 100 | รายเดือนไม่นำมาคำนวณ ยังไม่กรอก = ว่าง','ค่าเพิ่มเติมที่ตั้งชื่อเอง (custom_vars [{key,label}] ≤ 10 ค่า เช่น pop) → ใช้ในสูตรผลงาน/สูตรร้อยละ ค่าต่อหน่วยบริการ = kpi_base_values.var_key กรอกใต้เป้าหมาย/Excel คอลัมน์ "ชื่อ [key]" | สูตรร้อยละ (pct_formula) ใช้ result/target/ค่าเพิ่มเติม — ว่าง = ตามเงื่อนไขเป้าหมาย, ผ่าน/ไม่ผ่านไม่เปลี่ยน','ค่าฐาน (base) ในสูตร: ค่าต่อหน่วยบริการ × ปีงบ (kpi_base_values) เช่น ค่าเฉลี่ย 5 ปี — กรอกช่อง "ฐาน" ใต้เป้าหมายในหน้าบันทึกผลงาน/นำเข้า Excel คอลัมน์ "ค่าฐาน" | ตัวอย่างจมน้ำ: บันทึกจำนวนผู้เสียชีวิตรายเดือน สูตร (base - SUM(ALL)) / base * 100 เป้าหมาย 30 ≥','เงื่อนไขเป้าหมาย (target_condition ≥ > ≤ < =) ในกล่อง "เกณฑ์" — ผ่าน/ร้อยละคิดตามเงื่อนไข: ≥ > = ผลงาน÷เป้าหมาย, ≤ < = เป้าหมาย÷ผลงาน (ยิ่งน้อยยิ่งดี), = = ค่าน้อย÷ค่ามาก (shared/kpi-target.ts = api/kpi-target.js, SQL targetPassSql) ใช้ทั้งหน้าบันทึกผลงาน การ์ดสถิติ รายงาน กราฟ | วิธีคิดผลงานสำเร็จรูป: ล่าสุด/สะสม/เฉลี่ย/สูงสุด/ต่ำสุด/สูตรเอง (ทางลัดของ is_cumulative + result_formula)','ตัวชี้วัดหลายระดับ: ปุ่ม "+ ข้อย่อย" ในแถวข้อย่อยเพิ่มข้อย่อยลูก (parent_sub_id, ระดับไม่เกิน kpi_hierarchy_max_levels − 1 ตั้งที่หน้าตั้งค่าระบบ 3–6 ค่าตั้งต้น 4) — ลบข้อย่อยที่มีผลงานใต้ลงไปไม่ได้','modal ตัวชี้วัดมี "เลขข้อ" + "ผลงานตัวชี้วัดหลัก: คำนวณจากตัวชี้วัดย่อย/กรอกเอง" (sub_rollup_mode) + "ส่งออกรายละเอียดตัวชี้วัดย่อย/กิจกรรม" (export_items) | ฟอร์มข้อย่อยมีเลขข้อ + "ผลงานของข้อนี้: กรอกเอง/คำนวณจากกิจกรรม" (rollup_mode) | ปุ่ม "กิจกรรม (n)" เปิดหน้าต่างกิจกรรม (ชื่อ เลขข้อ วิธีบันทึก ตัวเลข/ทำแล้ว เป้าหมาย ลำดับ เปิด/ปิด) — เพิ่ม/แก้ไขตามสิทธิ์ kpi-manage add/edit, ลบ super_admin','เพิ่มตัวชี้วัดใหม่: ไม่ต้องกรอกรหัส — ระบบสร้างชื่อตาราง (table_process = kpi_<รหัสย่อกลุ่มงาน หรือ d+id>_<ลำดับ 3 หลัก>) และรหัสตัวชี้วัด (แบบขีดกลาง) ให้อัตโนมัติ (GET /indicators/suggest-code แสดงตัวอย่าง, POST /indicators สร้างจริงเมื่อส่งค่าว่าง) — กด "กำหนดเอง" เพื่อกรอกเอง, รหัสอ้างอิง = เลขรายงาน KHD (ไม่บังคับ), ชื่อตารางซ้ำ = เตือนสีเหลือง (ไม่บล็อก)','Bulk Import: แสดง แถว+คอลัมน์ที่ error ชัดเจน | import แถวถูกต้อง skip แถว error','Form Builder embed: กด clipboard icon → modal สร้าง/แก้ schema (super_admin)','evaluation_mode: any_one (บางประเภท) | all_required (บังคับทุกประเภท) — ตั้งค่าที่ section "เกณฑ์การประเมิน" ในโมดัล','Modal เพิ่ม/แก้ไข: 2 กล่องแยกกัน — "เป้าหมาย" (target_percentage, ค่าเริ่มต้น copy ครั้งเดียวตอนตั้งปีงบใหม่/เพิ่ม KPI ให้หน่วยบริการ) กับ "เกณฑ์" (criterion+target_condition, ใช้เทียบกับ KHD ทั่วระบบผ่าน criteriaText pipe) — คนละความหมาย ห้ามสลับกัน','checkbox "ตัวชี้วัดสะสม" ในกล่อง "เกณฑ์" → เปิดแล้ว Dashboard แสดง badge "สะสม" สีม่วง (ดูระบบบันทึก KPI)'],
},{
  id:'setup', icon:'🗓️', title:'ระบบตั้งค่า KPI ปีงบใหม่', sub:'KPI Setup',
  desc:'คัดลอกตัวชี้วัดจากปีก่อน สร้าง shell records ใน kpi_results รอบันทึกข้อมูลจริง',
  actors:['Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด KPI Setup'},
    {id:'n1', r:1,c:0,t:'process', l:'GET /kpi-setup-check\nตรวจปีที่มีอยู่แล้ว'},
    {id:'n2', r:2,c:0,t:'db',      l:'SELECT DISTINCT year_bh\nFROM kpi_results'},
    {id:'n3', r:0,c:1,t:'process', l:'เลือกปีงบ (พ.ศ.)\n+ ตัวชี้วัดที่ต้องการ'},
    {id:'n4', r:1,c:1,t:'process', l:'GET /bulk-add-kpi/preview'},
    {id:'d1', r:1,c:2,t:'decision',l:'มีข้อมูล\nซ้ำ?'},
    {id:'n5', r:1,c:3,t:'process', l:'Preview: ใหม่ N\nข้าม M รายการ'},
    {id:'n6', r:0,c:4,t:'process', l:'ยืนยัน POST\n/bulk-add-kpi'},
    {id:'n7', r:1,c:4,t:'process', l:'Batch INSERT\nkpi_results'},
    {id:'n8', r:2,c:4,t:'db',      l:'hospcode × indicator × year\n(SKIP ON DUPLICATE)'},
    {id:'ok', r:0,c:5,t:'end',     l:'N inserted\nM skipped'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'n3',x:'left',n:'bottom',v:'hv'},
    {f:'n3',t:'n4',x:'bottom',n:'top'},
    {f:'n4',t:'d1'},
    {f:'d1',t:'n5',x:'right',n:'left',l:'แสดง'},
    {f:'n5',t:'n6',x:'top',n:'bottom',v:'hv'},
    {f:'n6',t:'n7',x:'bottom',n:'top'},
    {f:'n7',t:'n8',x:'bottom',n:'top'},
    {f:'n8',t:'ok',x:'left',n:'bottom',v:'hv'},
  ],
  notes:['ปีงบประมาณ: ต.ค.(10) ถึง ก.ย.(9) | year_bh = VARCHAR(10) เช่น "2569"','Shell records: target_value จาก default, actual_value ว่าง, status=pending'],
},{
  id:'charts', icon:'📈', title:'ระบบกราฟและรายงาน', sub:'Charts & Reports',
  desc:'ดึงจาก kpi_summary materialized view เท่านั้น (รวมผลงานที่บันทึกที่ข้อย่อย/กิจกรรม) | อัปเดตอัตโนมัติทันทีหลังบันทึกผลงานหลัก/ย่อย/กิจกรรม/แบบฟอร์ม อนุมัติ ส่งกลับ ปลดล็อค อุทธรณ์ (คิวต่อตัวชี้วัด×ปีงบ scheduleSummaryRefresh) — ปุ่มอัปเดต Summary = สร้างใหม่ทั้งปี | เดิม: ผลงานย่อย/กิจกรรมอัปเดตให้ทันที',
  actors:['ผู้ใช้งาน','Backend API','kpi_summary'],
  subflows:[
    { id:'chart', title:'กราฟและสถิติ', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'Tab กราฟและสถิติ'},
      {id:'n1', r:0,c:1,t:'process', l:'ตั้งค่า Filters 8 มิติ\nปี ยุทธฯ หมวด กลุ่มงาน\nตัวชี้วัด โซน อำเภอ ประเภท'},
      {id:'n2', r:1,c:1,t:'process', l:'GET /report/chart-stats\n(role-filtered, SQL aggregate)'},
      {id:'n3', r:2,c:1,t:'db',      l:'kpi_summary\ncomposite index'},
      {id:'d1', r:1,c:2,t:'decision',l:'ข้อมูล\nทันสมัย?'},
      {id:'n4', r:1,c:3,t:'process', l:'POST /refresh-summary\n(super_admin)'},
      {id:'nr', r:2,c:3,t:'db',      l:'Batch 50 indicators\nprepare→batch(+ข้อย่อย/กิจกรรม)→finalize'},
      {id:'n5', r:0,c:4,t:'process', l:'Render 7 หมวดกราฟ\nภาพรวม ยุทธฯ หมวด กลุ่มงาน\nตัวชี้วัด รายเดือน พื้นที่'},
      {id:'n6', r:0,c:5,t:'process', l:'คลิกแท่ง/การ์ด\n→ กรองเจาะลึก'},
      {id:'ok', r:0,c:6,t:'end',     l:'กราฟ Interactive'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2',x:'bottom',n:'top'},
      {f:'n2',t:'n3',x:'bottom',n:'top'},
      {f:'n3',t:'d1',x:'left',n:'bottom',v:'hv'},
      {f:'d1',t:'n5',x:'right',n:'left',l:'ทันสมัย'},
      {f:'d1',t:'n4',x:'bottom',n:'top',l:'เก่า'},
      {f:'n4',t:'nr',x:'bottom',n:'top'},
      {f:'nr',t:'n5',x:'right',n:'bottom',v:'hv'},
      {f:'n5',t:'n6'},
      {f:'n6',t:'ok'},
    ]},
    { id:'risk', title:'ตัวชี้วัดเสี่ยง (เตือนล่วงหน้า)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'Tab ตัวชี้วัดเสี่ยง'},
      {id:'n1', r:0,c:1,t:'process', l:'GET /report/forecast\n(ขอบเขตเดียวกับรายงาน)'},
      {id:'n2', r:1,c:1,t:'db',      l:'kpi_summary\n+ คุณสมบัติตัวชี้วัด'},
      {id:'d1', r:0,c:2,t:'decision',l:'ว่างล่าสุด\n≥ 2 เดือน?'},
      {id:'e1', r:1,c:2,t:'process', l:'ขาดการรายงาน'},
      {id:'d2', r:0,c:3,t:'decision',l:'ข้อมูล\n≥ 3 เดือน?'},
      {id:'e2', r:1,c:3,t:'process', l:'ข้อมูลไม่พอ\n(ไม่คาดการณ์)'},
      {id:'n3', r:0,c:4,t:'process', l:'คาดการณ์ ก.ย.\nสะสม/เส้นตรง/สูตร'},
      {id:'n4', r:1,c:4,t:'process', l:'เทียบเป้าหมาย\nevaluateTarget'},
      {id:'ok', r:0,c:5,t:'end',     l:'เสี่ยงสูง / เฝ้าระวัง\n/ ปกติ'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2',x:'bottom',n:'top'},
      {f:'n2',t:'d1',x:'right',n:'bottom',v:'hv'},
      {f:'d1',t:'e1',x:'bottom',n:'top',l:'ใช่'},
      {f:'d1',t:'d2',l:'ไม่'},
      {f:'d2',t:'e2',x:'bottom',n:'top',l:'ไม่'},
      {f:'d2',t:'n3',l:'ใช่'},
      {f:'n3',t:'n4',x:'bottom',n:'top'},
      {f:'n4',t:'ok',x:'right',n:'bottom',v:'hv'},
    ]},
    { id:'report', title:'รายงานสรุปผล', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'Tab รายงาน'},
      {id:'d1', r:0,c:1,t:'decision',l:'เลือก Tab\nรายงาน?'},
      {id:'r1', r:0,c:2,t:'process', l:'by-indicator\nทุก hospcode'},
      {id:'r2', r:1,c:2,t:'process', l:'by-hospital\nทุก indicator'},
      {id:'r3', r:2,c:2,t:'process', l:'by-district\naggregate'},
      {id:'r4', r:3,c:2,t:'process', l:'by-year\nเปรียบเทียบปี'},
      {id:'n1', r:1,c:3,t:'process', l:'GET /report/by-*\n(query kpi_summary)'},
      {id:'n2', r:2,c:3,t:'db',      l:'kpi_summary\ncomposite index'},
      {id:'ok', r:0,c:4,t:'end',     l:'ตาราง + Export Excel'},
    ], edges:[
      {f:'s', t:'d1'},
      {f:'d1',t:'r1',l:'Indicator'},
      {f:'d1',t:'r2',x:'bottom',n:'top',l:'Hospital'},
      {f:'d1',t:'r3',x:'bottom',n:'top',l:'District'},
      {f:'d1',t:'r4',x:'bottom',n:'top',l:'Year'},
      {f:'r1',t:'n1'},
      {f:'r2',t:'n1',x:'right',n:'bottom'},
      {f:'r3',t:'n1',x:'right',n:'bottom'},
      {f:'r4',t:'n1',x:'right',n:'bottom'},
      {f:'n1',t:'n2',x:'bottom',n:'top'},
      {f:'n2',t:'ok',x:'right',n:'bottom',v:'hv'},
    ]},
  ],
  notes:['แถบสรุปการบันทึกผลงาน (22 ธ.ค. 2569): GET /report/recording-summary (+ /hospitals) — services/recording-summary.js คู่ตัวชี้วัด × หน่วยบริการจาก kpi_results ตามขอบเขต resultScopeFor รวมผลงานข้อย่อย/กิจกรรม, ช่วงเวลา period = year (ปีงบของผลงาน) / perf_month (เดือนของผลงาน) / rec_month (เดือนปฏิทินที่บันทึก) / rec_date (ช่วงวันที่บันทึก) — เวลาบันทึก = recorded_at (ไม่ใช่ created_at) และนับจำนวนครั้งอนุมัติ/ส่งกลับ/ปลดล็อคจาก approved_at/rejected_at/unlocked_at ในช่วงนั้น | โหมดวันที่: ยังไม่บันทึก = ไม่มีการบันทึกในช่วงนั้น', 'เวลาและผู้ทำรายการ (22 ธ.ค. 2569): kpi_results / kpi_sub_results / kpi_activity_results มี recorded_at/by, approved_at/by, rejected_at/by, unlocked_at/by (services/result-stamps.js) — recorded_at เปลี่ยนเฉพาะเมื่อค่าผลงานเปลี่ยน, เส้นทางที่ลบแล้วเขียนแถวใหม่ส่งต่อเวลาเดิม (carryStamps), created_at ยังเปลี่ยนทุกครั้งที่แก้แถว (ON UPDATE) จึงห้ามใช้เป็นเวลาบันทึก', 'ตัวชี้วัดร้อยละในรายงานสรุปผล (9 ธ.ค. 2569): ชื่อขึ้นต้น "ร้อยละ" หรือหน่วยนับ % / ร้อยละ → แถบรายข้อตัวชี้วัด + กลุ่มงานฯ แสดงเป้าหมายรวม = จำนวนหน่วยบริการที่มีเป้าหมาย, ผลงานรวม = จำนวนหน่วยบริการที่ผ่านเกณฑ์ (target_mode units, ป้าย แห่ง) — ตัวชี้วัดอื่นรวมยอดเหมือนเดิม', 'แถบกลุ่มงานและสถานะการบันทึก (29 พ.ย. 2569): รวมแถบสรุปตัวชี้วัดของกลุ่มงาน + สรุปรายกลุ่มงาน + สถานะการบันทึก เป็นแถบเดียว (key by-dept-kpi ทุกสิทธิ์) 3 มุมมอง — รายกลุ่มงาน/รายตัวชี้วัด = /report/by-dept-kpi (flattenDeptKpi ฝั่งหน้าจอ), รายหน่วยบริการ = /report/by-hospital (hospitalRecordingRows), รายชื่อหน่วยบริการ = /report/by-dept-summary/hospitals, ตัวชี้วัดที่ค้าง = /report/recording-missing/by-hospital — ทุกเส้นทางใช้ reportPairsSql + RECORDED + chartScopeClauses (นับบันทึกแล้วชุดเดียวกัน, จำกัดขอบเขตหน่วยบริการตาม role)', 'ทุกกลุ่มงาน (29 พ.ย. 2569): services/dept-roster.js loadDeptRoster() = กลุ่มงานทั้งหมดในขอบเขต (ROLE_SCOPE_OWN_DEPT = ของตัวเอง; แถบสรุปรายกลุ่มงาน ownDeptOnly) ที่เปิดใช้งานหรือมีตัวชี้วัด + ind_active/ind_inactive (kpi_indicators.is_active) — เติมแถวว่างใน recording-stats by_dept/heatmap_dept (mergeDeptRoster), by-dept-kpi (summarizeDeptKpi roster), by-dept-summary | ตัวกรองระดับตัวชี้วัด (ประเภท/ยุทธศาสตร์/หมวดหมู่/ตัวชี้วัด) ซ่อนกลุ่มงานที่ไม่มีตัวชี้วัดตรง | แถวว่าง no_pairs/no_indicators อยู่ท้ายตาราง ไม่นับในตัวเลขสรุปและไม่ส่งเข้า AI | หน้าจอ shared/dept-note.ts','สรุปตัวชี้วัดของกลุ่มงาน (28 พ.ย. 2569): แถบในรายงานสรุปผล เปิดได้ทุกสิทธิ์ — GET /report/by-dept-kpi = แถวรายตัวชี้วัดชุดเดียวกับแถบรายข้อตัวชี้วัด (kpi_summary ตามขอบเขต role, ไม่จำกัด 500 แถว) จัดกลุ่มตามกลุ่มงานด้วย services/report-dept-kpi.js summarizeDeptKpi() → ร้อยละผ่านเกณฑ์ของกลุ่มงาน = คู่ผ่าน ÷ คู่ที่มีเป้าหมาย, นับตัวชี้วัดผ่านทุกแห่ง/บางแห่ง/ยังไม่ผ่าน/ไม่มีเป้าหมาย, เรียงร้อยละมาก→น้อย | ต้องเลือกปีงบ | ค้นหา filterDeptKpiGroups (ชื่อกลุ่มงาน = คงทุกตัว, ชื่อตัวชี้วัด/หมวดหมู่ = เฉพาะตัวที่ตรง) | Excel 1 แถว/ตัวชี้วัด | AI สรุปรายแถบ key by-dept-kpi','ยอดรวมรายงานสรุปผล (28 พ.ย. 2569): services/report-pairs.js reportPairsSql() = คู่ใน kpi_summary (มีผลงาน) UNION คู่ใน kpi_results ที่ยังไม่มีผลงาน (เป้าหมายตามโหมดเป้าหมายรายเดือน) — ร้อยละ = ผลงานรวม ÷ เป้าหมายรวม × 100, recorded_hospitals/recorded_pairs = บันทึกแล้ว','แถบกราฟและสถิติ = รายงานการบันทึกผลงาน (28 พ.ย. 2569): GET /report/recording-stats (services/recording-stats.js) คู่จาก kpi_results ตามขอบเขต resultScopeFor + ผลงานข้อย่อยจาก kpi_summary — ร้อยละที่บันทึก / ความครบถ้วน (เดือนที่ถึงกำหนด throughIndex) / ความทันเวลา (created_at ≤ วันกำหนดส่ง reminder_due_day) / สถานะตรวจสอบ / ค่าผิดปกติ (data-quality evaluatePairs) — AI สรุปแถบกราฟใช้ข้อมูลชุดนี้ (RECORDING_SYSTEM_PROMPT) /report/chart-stats ยังอยู่แต่หน้าจอไม่ใช้','ตัวกรองรายงานสรุปผล (28 พ.ย. 2569): ทุกแถบใช้ปีงบ/กลุ่มงาน/โซน/อำเภอ/ประเภทตัวชี้วัด/ประเภทหน่วยบริการ ยกเว้นรายปีงบที่แสดงทุกปี (ซ่อนปีงบ) — สรุปรายกลุ่มงาน: ตัวกรองพื้นที่/ประเภทหน่วยบริการมีผลกับจำนวนที่บันทึกแล้วและหน้าเจาะลึก','คำว่า หน่วยงาน → กลุ่มงาน ทั้งระบบ (28 พ.ย. 2569): เปลี่ยนเฉพาะข้อความที่แสดงผล — ตาราง departments, คอลัมน์ dept_id/dept_name, ชื่อเส้นทาง API ไม่เปลี่ยน','ค้นหาในตารางรายงานสรุปผล (23 พ.ย. 2569): กล่องค้นหาเหนือตารางของทุกแถบ กรองฝั่งหน้าจอ (ไม่เรียก API ใหม่) — คำค้นแยกตามแถบ/มุมมอง, การ์ดสรุปและกราฟใช้ข้อมูลทั้งหมด, Excel ส่งออกเฉพาะแถวที่แสดง','AI วิเคราะห์และสรุปรายแถบ (15 พ.ย. 2569): แผงเหนือการ์ดสรุปของทุกแถบรายงานสรุปผล → POST /report/ai-tab-summary { tab, view, ตัวกรอง } → server คำนวณรายงานของแถบใหม่ด้วยฟังก์ชันเดียวกับ GET /report/<แถบ> (ขอบเขต role) → services/ai-report-tabs.js สรุปเป็นตัวเลขรวม/อันดับ (ไม่มีรหัส/ชื่อหน่วยบริการรายแห่ง) → AI → แคช 1 ชม. | ไม่มีข้อมูล = 400 ไม่เรียก AI','ผลงานจากตัวชี้วัดย่อย/กิจกรรม: mergeSubIntoSummary() ทับช่องที่ข้อย่อยมีค่าด้วยค่าที่คำนวณ (เหมือนแถวหลักในหน้าบันทึกผลงาน) และสร้างแถวให้ตัวชี้วัดที่มีผลงานเฉพาะข้อย่อย — เฉพาะหลักแบบ "คำนวณจากตัวชี้วัดย่อย"; บันทึกผลงานย่อย/กิจกรรมแล้ว refresh summary ของตัวชี้วัดนั้นทันที','การ์ดหน้าแรก (/dashboard-stats): "กลุ่มงานที่บันทึกแล้ว" และ "รอการตรวจสอบ" นับผลงานข้อย่อย/กิจกรรมด้วย','แผนที่ผลงานรายอำเภอ (ส่วนที่ 7 ของแท็บกราฟ): app-district-map วาด SVG จากรูปร่าง 32 อำเภอที่ฝังมากับแอป (korat-district-shapes.ts — ไม่เรียกแผนที่ภายนอก) ระบายสีจาก by_district ของ /report/chart-stats, คลิก = กรองอำเภอ/คลิกซ้ำ = ยกเลิก, สลับเป็นมุมมองการ์ดได้','ห้าม query kpi_results ตรง — ต้องใช้ kpi_summary เสมอ (เร็วกว่ามาก)','2 tabs ใช้ [hidden] เก็บ state ไม่ destroy component', 'AI อธิบายตัวชี้วัดเสี่ยง: POST /report/forecast/ai-explain (aiLimiter) → server คำนวณใหม่ตามขอบเขต + ตัวกรอง → services/ai-forecast.js ส่งจำนวน/ชื่อตัวชี้วัด/อำเภอ (ไม่มีหน่วยบริการ) → ข้อความ 5 หัวข้อ | สรุปรายสัปดาห์แนบสรุป AI เมื่อตั้งค่า (AI ล้มเหลว = ส่งโดยไม่มีสรุป AI)', 'สรุปตัวชี้วัดเสี่ยงรายสัปดาห์: jobs/forecast-digest.js ตัวตั้งเวลาเช็คทุก 30 วินาที (วัน+เวลาไทยตามตั้งค่า, ไม่ส่งซ้ำวันเดียวกัน) → computeForecasts ทั้งจังหวัด → ไม่มีเสี่ยงสูง/ขาดรายงาน = ไม่ส่ง | แจ้งเตือนในระบบ (super_admin ภาพรวม, admin_ssj กลุ่มงานตน) + อีเมล/Telegram ผู้ดูแล | ตั้งค่า GET/PUT /forecast/settings, ดูตัวอย่าง/ส่งทันที POST /forecast/digest/run (isSuperAdmin)', 'ตัวชี้วัดเสี่ยง (ระบบเตือนล่วงหน้า): api/kpi-forecast.js ไม่ใช้ AI — ตัวชี้วัดรายงานเป็นรอบ (ปีที่แล้ว < 6 เดือน) ไม่ตรวจขาดการรายงาน, ปีงบที่ปิดแล้ว = ผลจริง, ดู ณ เดือน (through) ย้อนดูได้'],
},{
  id:'users', icon:'👥', title:'ระบบจัดการผู้ใช้งาน', sub:'User Management',
  desc:'CRUD ผู้ใช้งาน อนุมัติ บังคับ logout | ซิงค์กับ KHD | Force Logout / ปิดใช้งาน มีผลทันที (คำขอถัดไป) | admin_ssj กำหนด role ได้เฉพาะในรายการ (ไม่มี super_admin) ผู้ดูแลระดับพื้นที่ย้ายผู้ใช้ได้เฉพาะในขอบเขต',
  actors:['Admin / Super Admin','Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด User Management'},
    {id:'n1', r:2,c:0,t:'process', l:'GET /users\nincl. session info'},
    {id:'n2', r:3,c:0,t:'db',      l:'users + last_seen_at\nactive_session_id'},
    {id:'d1', r:0,c:1,t:'decision',l:'Action?'},
    {id:'aa', r:0,c:2,t:'process', l:'อนุมัติ / ปฏิเสธ\nผู้ใช้ใหม่'},
    {id:'ab', r:1,c:2,t:'process', l:'แก้ไข Role\nDept / Hospcode'},
    {id:'ac', r:2,c:2,t:'process', l:'Reset Password\n/ Toggle Active'},
    {id:'ad', r:1,c:3,t:'process', l:'Force Logout\n(super_admin)'},
    {id:'ae', r:2,c:3,t:'decision',l:'Data Sync\nเลือกแท็บ?'},
    {id:'n3', r:0,c:3,t:'db',      l:'PUT /users/:id/approve\nis_approved=1'},
    {id:'n4', r:3,c:2,t:'process', l:'POST /admin/force-logout\nclear active_session_id'},
    {id:'af', r:1,c:4,t:'process', l:'เปรียบเทียบข้อมูล\n4 สถานะ + field diff'},
    {id:'ag', r:2,c:4,t:'process', l:'ตรวจโครงสร้างตาราง\n(รายงานอย่างเดียว)'},
    {id:'ah', r:3,c:4,t:'process', l:'ตั้งค่า Mapping\ncolumn + exclude list'},
    {id:'n5', r:1,c:5,t:'process', l:'POST /users/sync-to-khd\nUPSERT batch 100 (ตาม mapping)'},
    {id:'n5b',r:2,c:5,t:'db',      l:'GET /users/structure-compare\ndiffTableColumns()'},
    {id:'n5c',r:3,c:5,t:'db',      l:'system_settings:\nusers_sync_field_mapping/exclude'},
    {id:'ok', r:0,c:7,t:'end',     l:'อัปเดตสำเร็จ'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'d1',x:'left',n:'bottom',v:'hv'},
    {f:'d1',t:'aa',l:'อนุมัติ'},
    {f:'d1',t:'ab',x:'bottom',n:'top',l:'แก้ไข'},
    {f:'d1',t:'ac',x:'bottom',n:'top',l:'Toggle'},
    {f:'d1',t:'ad',x:'right',n:'left',l:'F-Logout'},
    {f:'d1',t:'ae',x:'right',n:'left',l:'Sync'},
    {f:'aa',t:'n3'},
    {f:'ab',t:'n3',x:'right',n:'bottom'},
    {f:'ac',t:'n3',x:'right',n:'bottom'},
    {f:'ad',t:'n4',x:'bottom',n:'top'},
    {f:'ae',t:'af',x:'top',n:'bottom',l:'เปรียบเทียบ'},
    {f:'ae',t:'ag',l:'โครงสร้าง'},
    {f:'ae',t:'ah',x:'bottom',n:'top',l:'Mapping'},
    {f:'af',t:'n5',x:'right',n:'left'},
    {f:'ag',t:'n5b',x:'right',n:'left'},
    {f:'ah',t:'n5c',x:'right',n:'left'},
    {f:'n3',t:'ok'},
    {f:'n4',t:'ok',x:'top',n:'bottom',v:'hv'},
    {f:'n5',t:'ok',x:'top',n:'bottom',v:'hvh'},
    {f:'n5b',t:'ok',x:'right',n:'left',v:'hv'},
    {f:'n5c',t:'ok',x:'top',n:'bottom',v:'hvh'},
  ],
  notes:['ลบผู้ใช้: ถ้าผู้ใช้เป็นเจ้าของผลงาน (kpi_results.user_id) ลบไม่ได้ — DELETE /users/:id ตอบ 400 code USER_HAS_KPI_RESULTS และ FK เป็น ON DELETE RESTRICT (เดิม CASCADE ทำให้ผลงานหายตามบัญชี) → ให้ปิดการใช้งานบัญชีแทน','Force Logout → ผู้ถูก logout จะถูกตัด session ใน ~30 วินาที (session cache TTL)','Sync users to KHD: 3 แท็บ — เปรียบเทียบข้อมูล (4 สถานะ) / ตรวจโครงสร้างตาราง (รายงานอย่างเดียว) / ตั้งค่า Mapping คอลัมน์+exclude list'],
},{
  id:'roleaccess', icon:'🔑', title:'ระบบสิทธิ์การเข้าถึง', sub:'Role × Page/Action Access',
  desc:'Super Admin กำหนดสิทธิ์เข้าถึงหน้า (8 role × 19 หน้า) + สิทธิ์เพิ่ม/แก้ไขข้อมูล (8 role × 3 หน้า × 2 action) แบบไดนามิก ไม่ต้องแก้โค้ด',
  actors:['Super Admin','Backend API','ฐานข้อมูล'],
  subflows:[
    { id:'page', title:'สิทธิ์เข้าถึงหน้า (Page Access)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'เปิด /role-page-access\n(super_admin)'},
      {id:'n1', r:0,c:1,t:'process', l:'GET /role-page-access\nmatrix 8 role × 19 หน้า'},
      {id:'n2', r:0,c:2,t:'process', l:'Toggle checkbox\nเปิด/ปิดต่อ role×page'},
      {id:'n3', r:0,c:3,t:'process', l:'PUT /role-page-access'},
      {id:'n4', r:2,c:3,t:'db',      l:'UPDATE role_page_access\nis_enabled'},
      {id:'n5', r:1,c:4,t:'process', l:'reload\n_rolePageAccessCache'},
      {id:'n6', r:1,c:5,t:'process', l:'authenticateToken เช็ค\nPAGE_ACCESS_RULES ทุก request'},
      {id:'n7', r:0,c:5,t:'process', l:'GET /my-page-access\n(ทุก role หลัง login)'},
      {id:'n8', r:0,c:6,t:'process', l:'canAccessPage()\nlocalStorage cache'},
      {id:'ok', r:0,c:7,t:'end',     l:'sidebar + guard\nกรองตามสิทธิ์'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2'},
      {f:'n2',t:'n3'},
      {f:'n3',t:'n4',x:'bottom',n:'top',v:'vh'},
      {f:'n4',t:'n5',x:'top',n:'bottom',v:'hv'},
      {f:'n5',t:'n6',x:'top',n:'bottom'},
      {f:'n6',t:'n7',x:'top',n:'bottom',v:'vh'},
      {f:'n7',t:'n8'},
      {f:'n8',t:'ok'},
    ]},
    { id:'action', title:'สิทธิ์เพิ่ม/แก้ไขข้อมูล (Action Access)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'ตารางที่ 2\nหน้า /role-page-access เดียวกัน'},
      {id:'n1', r:0,c:1,t:'process', l:'GET /role-action-access\n3 หน้า × 2 action (เพิ่ม/แก้ไข)'},
      {id:'n2', r:0,c:2,t:'process', l:'Toggle checkbox\nต่อ role/page/action'},
      {id:'n3', r:0,c:3,t:'process', l:'PUT /role-action-access'},
      {id:'n4', r:2,c:3,t:'db',      l:'UPDATE role_action_access'},
      {id:'n5', r:1,c:4,t:'process', l:'reload\n_roleActionAccessCache'},
      {id:'n6', r:1,c:5,t:'process', l:'requireAction(page,action)\nแทนที่ isSuperAdmin เดิม'},
      {id:'n7', r:0,c:5,t:'process', l:'GET /my-action-access\n(ทุก role)'},
      {id:'n8', r:0,c:6,t:'process', l:'canPerformAction()\ngate ปุ่ม เพิ่ม/แก้ไข'},
      {id:'ok', r:0,c:7,t:'end',     l:'ปุ่มแสดง/ซ่อน\nตามสิทธิ์'},
    ], edges:[
      {f:'s', t:'n1'},
      {f:'n1',t:'n2'},
      {f:'n2',t:'n3'},
      {f:'n3',t:'n4',x:'bottom',n:'top',v:'vh'},
      {f:'n4',t:'n5',x:'top',n:'bottom',v:'hv'},
      {f:'n5',t:'n6',x:'top',n:'bottom'},
      {f:'n6',t:'n7',x:'top',n:'bottom',v:'vh'},
      {f:'n7',t:'n8'},
      {f:'n8',t:'ok'},
    ]},
  ],
  notes:[
    'Page Access ครอบคลุม 19 หน้า | Action Access ครอบคลุมแค่ 3 หน้าที่ปลอดภัยพอ: kpi-manage / users / announcements (เฉพาะเพิ่ม+แก้ไข)',
    'DELETE ทุกจุดยัง hardcode super_admin เสมอ ไม่มีข้อยกเว้น — Action Access ไม่แตะ DELETE เลย',
    '2 ระบบนี้เป็นเช็คอิสระ ไม่ผูกกัน — บางหน้า (เช่น users) ต้องผ่านทั้ง Page Access และ Action Access คนละชั้น',
    'super_admin ข้ามทั้ง 2 ระบบนี้เสมอ (เข้าได้/ทำได้ทุกอย่าง) | localStorage cache แบบ fail-open กันเมนูหาย ฝั่ง backend เป็นด่านตัดสินจริง',
  ],
},{
  id:'online', icon:'🟢', title:'ระบบติดตามผู้ใช้งานออนไลน์', sub:'Online Users Tracking',
  desc:'ติดตามผู้ใช้ที่ active แบบ realtime จาก last_seen_at ที่อัปเดตทุก request (throttled)',
  actors:['ผู้ใช้งาน','Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'ผู้ใช้งานทุกคน\nใช้งานระบบ (ทุก request)'},
    {id:'n1', r:2,c:0,t:'process', l:'authenticateToken\nUPDATE last_seen_at+ip+ua'},
    {id:'n2', r:3,c:0,t:'db',      l:'users.last_seen_at\n(throttle 1 ครั้ง/นาที/user)'},
    {id:'s2', r:1,c:1,t:'start',   l:'ผู้ดูแลที่มีสิทธิ์\nเปิด /online-users'},
    {id:'n3', r:2,c:1,t:'process', l:'GET /online-users?window=N\nfilter role + 1-1440 นาที'},
    {id:'n4', r:3,c:1,t:'db',      l:'SELECT users ในขอบเขตผู้ดูแล\nWHERE last_seen_at >= NOW()-N min'},
    {id:'n5', r:1,c:2,t:'process', l:'คำนวณ idle_seconds\n+ status dot สี'},
    {id:'n6', r:1,c:3,t:'process', l:'auto-refresh\n5-60 วินาที'},
    {id:'ok', r:1,c:4,t:'end',     l:'ตาราง realtime\nonline users'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top',v:'vh'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'n4',x:'right',n:'left',v:'hv'},
    {f:'s2',t:'n3',x:'bottom',n:'top',v:'vh'},
    {f:'n3',t:'n4',x:'bottom',n:'top'},
    {f:'n4',t:'n5',x:'top',n:'bottom',v:'hv'},
    {f:'n5',t:'n6'},
    {f:'n6',t:'ok'},
  ],
  notes:['Throttle ผ่าน _lastSeenCache Map (กัน DB overload ทุก request)','สถานะ dot: เขียว <60s / เหลือง <300s / ส้ม <900s / เทา >900s'],
},{
  id:'resultsmanage', icon:'🧹', title:'ระบบจัดการข้อมูลผลงานตัวชี้วัด', sub:'Bulk Delete kpi_results',
  desc:'View + Bulk Delete รายระเบียน (1 แถว = 1 ตัวชี้วัด×1 หน่วยบริการ×1 เดือน) — super_admin เท่านั้น บังคับเลือกตัวกรองก่อนค้นหาเสมอ',
  actors:['Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด /kpi-results-manage\n(super_admin)'},
    {id:'d1', r:0,c:1,t:'decision',l:'เลือกตัวกรอง\nอย่างน้อย 1 กลุ่ม?'},
    {id:'e1', r:2,c:1,t:'end',     l:'แจ้งเตือน\n"กรุณาเลือกตัวกรอง"'},
    {id:'n1', r:0,c:2,t:'process', l:'GET /kpi-results/manage\ndate_from/to หรือ year_bh+month'},
    {id:'n2', r:1,c:2,t:'db',      l:'kpi_results JOIN kpi_indicators\n(ไม่ join chospital ตรง — บั๊ก collation เดิม)'},
    {id:'n3', r:0,c:3,t:'process', l:'เติมชื่อหน่วยบริการแยก\n(hoscode ในหน้านี้เท่านั้น)'},
    {id:'n4', r:0,c:4,t:'process', l:'ติ๊กเลือก checkbox\nทีละแถว/ทั้งหน้า/\nทั้งหมดที่ค้นหาได้'},
    {id:'n5', r:0,c:5,t:'process', l:'ยืนยัน Swal\n"ลบถาวร ไม่มี Undo"'},
    {id:'n6', r:0,c:6,t:'process', l:'POST /kpi-results/manage\n/bulk-delete { ids }'},
    {id:'n7', r:1,c:6,t:'db',      l:'DELETE kpi_results\n+ kpi_sub_results + kpi_activity_results\n(เดือนตรงกัน)'},
    {id:'n8', r:2,c:6,t:'process', l:'refreshKpiSummary\nForIndicatorYears()'},
    {id:'n9', r:3,c:6,t:'db',      l:'DELETE+INSERT kpi_summary\nเฉพาะ indicator+year ที่กระทบ'},
    {id:'ok', r:0,c:7,t:'end',     l:'ลบสำเร็จ\n+ log system_logs'},
  ],
  edges:[
    {f:'s', t:'d1'},
    {f:'d1',t:'e1',x:'bottom',n:'top',l:'ไม่เลือก'},
    {f:'d1',t:'n1',l:'เลือกแล้ว'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'n3',x:'top',n:'bottom'},
    {f:'n3',t:'n4'},
    {f:'n4',t:'n5'},
    {f:'n5',t:'n6'},
    {f:'n6',t:'n7',x:'bottom',n:'top'},
    {f:'n7',t:'n8',x:'bottom',n:'top'},
    {f:'n8',t:'n9',x:'bottom',n:'top'},
    {f:'n9',t:'ok',x:'right',n:'bottom',v:'hv'},
  ],
  notes:[
    'ความละเอียดการลบ = รายระเบียนจริง (id ตรงๆ) ไม่ใช่ทั้งปีเหมือนโหมดลบใน Dashboard (isAdmin) เดิม',
    'kpi_summary เป็น aggregate รายปี (1 แถว = 12 เดือน) — ลบบางเดือนต้อง re-aggregate ใหม่ทั้งแถว ไม่ใช่ลบทิ้งเฉยๆ',
    'Known gap: ไม่ลบ dynamic form_* tables (ข้อมูลจาก Form Builder) ตามไปด้วย — ต้องลบแยกที่ Form Builder เอง',
    'บังคับ filter ก่อนค้นหาเสมอ เพราะ kpi_results มีข้อมูลจริงหลายแสนแถว — ORDER BY+LIMIT ไม่มี WHERE จะช้ามาก',
  ],
},{
  id:'export', icon:'💾', title:'ระบบ Export & Sync KHD', sub:'KPI Manager — ตารางเดียว',
  desc:'หน้าเดียว ตารางเดียว (27 พ.ย. 2569): สถานะตารางในระบบ/KHD → ตรวจข้อมูล → ส่งออก (สร้างตารางที่ขาดให้เอง) → สร้าง/ปรับตาราง KHD → Sync + Scheduler อัตโนมัติ',
  actors:['Super Admin','Backend API','ฐานข้อมูล','KHD Remote DB'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด KPI Manager'},
    {id:'w1', r:0,c:1,t:'process', l:'GET /db-compare?year_bh=\nสถานะตารางในระบบ/KHD'},
    {id:'w2', r:0,c:2,t:'process', l:'กติกาการส่ง\n(ค่าตั้งต้น ส่งทุกค่า)'},
    {id:'n1', r:1,c:3,t:'process', l:'POST /check-kpi-export\ncheckKpiChanges()'},
    {id:'d1', r:1,c:4,t:'decision',l:'มีการ\nเปลี่ยนแปลง?'},
    {id:'n2', r:1,c:5,t:'process', l:'performKpiExport()\n3 sources merged'},
    {id:'n3', r:2,c:5,t:'db',      l:'Export tables\ncontent-based diff\n(+ <table_process>_items)'},
    {id:'d2', r:1,c:6,t:'decision',l:'auto_sync\nKHD?'},
    {id:'n4', r:1,c:7,t:'process', l:'performSyncToKhd()\nคีย์ hospcode+byear\nใหม่กว่าชนะ'},
    {id:'n5', r:3,c:7,t:'db',      l:'KHD Remote DB\n(ไม่ลบข้อมูลเดิม)'},
    {id:'n6', r:2,c:7,t:'process', l:'notify email\n+ Telegram'},
    {id:'ok', r:0,c:8,t:'end',     l:'Export สำเร็จ\n+ log'},
    {id:'skip',r:3,c:4,t:'end',    l:'Skip\n(ไม่มีการเปลี่ยน)'},
  ],
  edges:[
    {f:'s', t:'w1'},
    {f:'w1',t:'w2'},
    {f:'w2',t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'d1'},
    {f:'d1',t:'n2',x:'right',n:'left',l:'มี'},
    {f:'d1',t:'skip',x:'bottom',n:'top',l:'ไม่มี'},
    {f:'n2',t:'n3',x:'bottom',n:'top'},
    {f:'n3',t:'d2',x:'left',n:'bottom',v:'hv'},
    {f:'d2',t:'n4',x:'right',n:'left',l:'ใช่'},
    {f:'d2',t:'n6',x:'bottom',n:'top',l:'ไม่'},
    {f:'n4',t:'n5',x:'bottom',n:'top'},
    {f:'n5',t:'n6',x:'left',n:'right',v:'hv'},
    {f:'n6',t:'ok',x:'top',n:'bottom',v:'hv'},
  ],
  notes:['ดึงผลงานจาก API (JSON) (13 ธ.ค. 2569 — super_admin): หน้าจัดการตัวชี้วัด ปุ่มรูปเมฆ → ตั้ง URL ({year}) + การยืนยันตัวตน (none/bearer/header/query เข้ารหัส bkEncrypt) + รูปแบบ JSON (monthly / wide) + data path + ชื่อฟิลด์ → ทดสอบ (POST /kpi-api-sources/:id/preview ไม่เขียน) → บันทึก (PUT) → ดึงตอนนี้ (POST /run) หรือตามเวลา (jobs/kpi-api-source.js วัน+เวลาไทย ปีงบปัจจุบัน ไม่ส่ง KHD ต่อ) → เขียนตารางส่งออก <table_process> โดยตรง ค่าว่างไม่ทับ ไม่ลบแถว — ตัวชี้วัดที่เปิดใช้ checkKpiChanges คืนสถานะ api_source และ performKpiExport ข้าม (card "ดึงจาก API") | หน้าจัดการข้อมูล KPI มีปุ่ม "ดึงจาก API" ในแถว (data-act="api-pull" → POST /run ปีงบที่เลือก) | ส่ง KHD ด้วยขั้นที่ 5 เดิม','Card สรุปผลตรวจสอบ (28 พ.ย. 2569): นับต่อตัวชี้วัดบนรายการที่ผ่านตัวกรองอื่นแล้ว (export-kpi/check-summary.ts — กติกาเดียวกับตัวกรอง) 5 กลุ่ม เพิ่ม/แก้ไข · ล่าสุดแล้ว · ไม่มีข้อมูล (รวมชื่อตารางผิด) · ปิดส่งออก KHD (upload_excel = 1 ไม่ถูกตรวจ/ส่งออก) · ยังไม่ตรวจ — ผลรวม = ทั้งหมด, กด Card = กรอง + เลือกเฉพาะรายการนั้น | ส่งข้อมูลเข้า KHD = ขั้นที่ 5 ในหน้าเดียวกัน: POST /sync-to-khd/preview { indicator_ids ที่เลือก, year_bh } (นับ/วางแผนเฉพาะแถวปีงบ, excluded = ตัวที่ส่งไม่ได้พร้อมเหตุผล) → เลือกตาราง → POST /sync-to-khd/execute { tables, year_bh } ส่งเฉพาะแถวปีงบนั้น — เปลี่ยนรายการ/ปีงบหลังตรวจแผน = ต้องตรวจใหม่ก่อนส่ง | ชื่อตารางส่งออก = table_process แปลงขีดกลางเป็นขีดล่าง (khdExportableTables เทียบแบบเดียวกัน)','เทียบกับ KHD (24 พ.ย. 2569): GET /report-compare ตั้งต้นจาก KHD report_fiscal_year_config ของปีงบ (ค่าตั้งต้นปีงบปัจจุบัน) JOIN reports ด้วย report_id ทุกรายงานทั้ง excel (key_in) และ hdc (16 ธ.ค. 2569 — เดิมเฉพาะ excel) → services/khd-match.js จับคู่ด้วยรหัสอ้างอิง (kpi_indicators_id) = report_id อย่างเดียว (26 พ.ย. 2569 — table_process ใช้ร่วมกันได้ จึงไม่ใช้จับคู่; ตัวที่ยังไม่ตั้งรหัสมีรหัสที่แนะนำจาก khd_report_id → ชื่อตรงกันรายการเดียว → table_process ตรงกันรายการเดียว) — ทุกปุ่ม apply-khd-* ใช้ findKhdForLocals() ตัวเดียวกัน (นอกปีงบ = ข้าม) | ชิป "รหัสอ้างอิงไม่ตรง" → POST /indicators/apply-khd-ref { ids, year_bh } ตั้ง kpi_indicators_id + khd_report_id + data_source ตามรหัสที่แนะนำ / แก้ลิงก์ของคู่ (รหัสที่ตัวอื่นใช้แล้ว = ข้าม) | ใช้ชื่อ KHD / เพิ่มจาก KHD / เชื่อมโยง KHD Link ค้นด้วยรหัสอ้างอิง | apply-khd-table-process ต้องรหัสตรง ใช้ table_process ร่วมได้ log APPLY_KHD_REF | ตัวชี้วัดนอกปีงบ = missing_remote + khd_other_year | หัวข้อ ประเภท HDC/key_in (data_source) · สถานะเปิดใช้งานของปีงบ (is_active ของ report_fiscal_year_config → reports) · รหัสตัวชี้วัด (report_code) → ชิป/หน้าต่างรายละเอียด → POST /indicators/apply-khd-fields { ids, year_bh, parts } log APPLY_KHD_FIELDS (16 ธ.ค. 2569)','ปีงบประมาณของตัวชี้วัด (khd_fiscal_year): ตั้งเอง — กดป้ายปีงบใต้ชื่อ / ตัวกรอง "ไม่ระบุปีงบ" + ปุ่ม "ตั้งปีงบ" (POST /indicators/set-fiscal-year แทนที่/เพิ่ม) / ช่องปีงบในหน้าต่างตัวชี้วัด | เทียบกับ KHD: ชิป "ปีงบต่างกัน" (KHD ไม่มีปีงบ = ไม่นับ) → "ใช้ปีงบ KHD" (POST /indicators/apply-khd-fiscal-year server อ่าน KHD เอง) log SET_FISCAL_YEAR / APPLY_KHD_FISCAL_YEAR | เชื่อมโยง KHD Link ไม่ล้างปีงบที่ตั้งเอง','เทียบ table_process: tp เดียวกันชื่อต่าง → "ใช้ชื่อ KHD" (POST /report-compare/sync เดิม) | ชื่อเดียวกัน tp ต่าง (จับคู่ด้วยชื่อที่มีคู่เดียว) → status tp_different + POST /indicators/apply-khd-table-process (ตรวจชื่อ/ซ้ำ/ตาราง <tp>, <tp>_items, form_<tp> ชื่อเดิม) log APPLY_KHD_TABLE_PROCESS','หน้าต่าง "รายละเอียดความแตกต่าง" (หลังเทียบกับ KHD): ตารางเทียบคู่ ระบบ ↔ KHD 1 แถวต่อหัวข้อที่ต่าง (ชื่อ/เกณฑ์/ประเภทตัวชี้วัด/ประเภทหน่วยบริการ/สถานะ KHD) + รายละเอียดทีละจุด, กรอง/ค้นหา/Excel, ใช้ค่า KHD ผ่านหน้ายืนยันเดิม — shared/khd-diff.ts | ใช้ค่า KHD ทั้งหมด (16 พ.ย. 2569): ชิปหัวข้อ → "ใช้…ตาม KHD ทั้งหมด", ชิปทั้งหมด → เลือกหลายหัวข้อ → เรียกเส้นทางเดิมของแต่ละหัวข้อตามลำดับ (table_process ทีละตัว, สถานะ = bulk-upload-excel ปิดส่งออก) แล้วเทียบใหม่ครั้งเดียว — khdApplicableRows() ตัดแถวที่ใช้ไม่ได้','เทียบกับ KHD (หน้าจัดการตัวชี้วัด) เทียบประเภทตัวชี้วัด (r9/moph/ssj/rmw/other — report_fiscal_year_config ปีงบที่เลือกก่อน reports) + ประเภทหน่วยบริการ (evaluation_mode/required_off_types) → ชิป/banner/ปุ่ม "ใช้ประเภท…KHD" → POST /indicators/apply-khd-types { ids, year_bh, parts } server อ่าน KHD ใหม่ ปรับเฉพาะที่ต่าง (KHD ไม่ตั้ง = ข้าม) log APPLY_KHD_TYPES | เพิ่มตัวชี้วัดจาก KHD คัดลอกทั้ง 2 อย่าง','ส่งเข้า KHD (performSyncToKhd — ใช้ทั้งหน้าส่งออก ตารางเวลาอัตโนมัติ และ DB Compare): ตาราง KHD ต้องมีคีย์ PRIMARY (hospcode, byear) เท่านั้น ไม่งั้นข้ามทั้งตาราง | แถวใหม่ = เพิ่ม | แถวที่มีแล้ว = เทียบ update_date ของระบบกับ update_date/update_datetime/updated_at ของ KHD ใหม่กว่าชนะ (เท่ากัน/ไม่มีเวลา = คงค่า KHD) | ช่องว่างในระบบไม่ทับค่า KHD | ตัวชี้วัดที่ปิดส่งออก KHD ส่งไม่ได้','ปรับเกณฑ์ให้เท่ากับ KHD: หลัง "เทียบกับ KHD" ตัวที่ criteria_match = false มีปุ่ม "ใช้เกณฑ์ KHD" + banner ปรับทั้งหมด → POST /indicators/apply-khd-criteria { ids, year_bh } (requireAction kpi-manage/edit) — server อ่านเกณฑ์จาก KHD ใหม่ (report_fiscal_year_config ของปีงบ → reports) อัปเดตเฉพาะ criterion + target_condition, ไม่แตะ target_percentage, ข้ามตัวที่ KHD ไม่มีเกณฑ์ — log APPLY_KHD_CRITERIA','เพิ่มตัวชี้วัดจาก KHD (หน้าจัดการตัวชี้วัด → เทียบกับ KHD → ตัวชี้วัดที่ยังไม่มีในระบบ): กลุ่มงาน/หมวดหมู่หลัก/ยุทธศาสตร์ มาจาก reports.dept / main_indicator / main_yut ผ่านการจับคู่ (khd_value_mappings → จับคู่อัตโนมัติ: รหัสกลุ่มงาน, ชื่อ, ยุทธศาสตร์ตัด "(n)" ท้ายชื่อ — api/khd-mapping.js) ค่าที่เลือกในหน้าต่างใช้เฉพาะช่องที่ยังจับคู่ไม่ได้ — ปุ่ม "จับคู่ข้อมูล KHD" (GET/PUT /khd-mappings) จับคู่ / สร้างใหม่ / ไม่ต้องจับคู่ / ล้าง — ยุทธศาสตร์เก็บที่ kpi_indicators.main_yut (แสดงเมื่อไม่มีหมวดหมู่หลัก)','Report Compare (เทียบ + เพิ่มตัวชี้วัดจาก KHD) ย้ายไปอยู่ในหน้า "จัดการตัวชี้วัด" แล้ว (ปุ่ม "เทียบกับ KHD" ต่อแท็บ) ไม่ได้อยู่ใน Wizard นี้','Scheduler: setInterval 30s, match 2-min window, atomic lock via UPDATE last_run_at','result = last actual value (ค่าเดือนล่าสุด) ไม่ใช่ SUM | content-based diff ไม่ใช่ timestamp','ตัวชี้วัดที่เปิด export_items → สร้างตาราง <table_process>_items (ข้อย่อย/กิจกรรม 1 แถวต่อหน่วยบริการ: เลขข้อ ชื่อ m10–m09 เป้าหมาย ผลงานรวม, ทำแล้ว = 100/0) เก็บในระบบเท่านั้น ไม่ Sync KHD — ส่งออกซ้ำอัปเดตเฉพาะแถวที่เปลี่ยน ลบแถวของรายการที่ปิดแล้ว และ checkKpiChanges นับการเปลี่ยนแปลงของตารางนี้ด้วย','Export ครบทุกหน่วยบริการในขอบเขตตัวชี้วัด (evaluation_mode/required_off_types) แม้ยังไม่มีผลงาน — ผลงานหลักของตัวชี้วัดที่มีข้อย่อยใช้ค่าที่คำนวณจากข้อย่อย/กิจกรรม (เติมเฉพาะช่องที่ผลงานหลักว่าง ยกเว้นหลักแบบกรอกเอง)'],
},{
  id:'notif', icon:'🔔', title:'ระบบแจ้งเตือนและประกาศ', sub:'Notifications & Announcements',
  desc:'4 ช่องทาง: Local DB | LINE (group admin + personal user) | Email | Telegram — KPI events + SSO login + Announcements',
  actors:['ผู้ใช้งาน','Admin / Super Admin','Backend API','ฐานข้อมูล'],
  subflows:[
    { id:'kpi', title:'KPI / Register Notifications', nodes:[
      {id:'s',  r:2,c:0,t:'start',   l:'เหตุการณ์ KPI\nหรือ Register'},
      {id:'d1', r:2,c:1,t:'decision',l:'ประเภท?'},
      {id:'ea', r:1,c:2,t:'process', l:'KPI approve\nreject / appeal'},
      {id:'eb', r:2,c:2,t:'process', l:'ผู้ใช้\nลงทะเบียน'},
      {id:'ec', r:3,c:2,t:'process', l:'super_admin\nสร้างประกาศ'},
      {id:'n1', r:2,c:3,t:'db',      l:'[1] Local DB\nINSERT notifications'},
      {id:'n2', r:3,c:3,t:'process', l:'PUT /announcements\n/:id/activate'},
      {id:'n3', r:3,c:4,t:'db',      l:'system_announcements\nis_active=1'},
      {id:'n4', r:0,c:3,t:'process', l:'GET /unread-count\n(poll layout)'},
      {id:'n5', r:0,c:4,t:'process', l:'Bell badge\nunreadCount$'},
      {id:'n6', r:0,c:5,t:'process', l:'คลิก → อ่าน\nmark-read'},
      {id:'ok', r:0,c:6,t:'end',     l:'Badge ลด\nอ่านแล้ว'},
      {id:'ok2',r:2,c:6,t:'end',     l:'Banner\nทุก session'},
    ], edges:[
      {f:'s', t:'d1'},
      {f:'d1',t:'ea',x:'top',n:'bottom',l:'KPI'},
      {f:'d1',t:'eb',x:'right',n:'left',l:'Register'},
      {f:'d1',t:'ec',x:'bottom',n:'top',l:'ประกาศ'},
      {f:'ea',t:'n1',x:'right',n:'top',v:'hv'},
      {f:'eb',t:'n1'},
      {f:'ec',t:'n2',x:'right',n:'left'},
      {f:'n2',t:'n3',x:'bottom',n:'top'},
      {f:'n1',t:'n4',x:'left',n:'right',v:'hv'},
      {f:'n4',t:'n5'},
      {f:'n5',t:'n6'},
      {f:'n6',t:'ok'},
      {f:'n3',t:'ok2',x:'right',n:'bottom',v:'hv'},
    ]},
    { id:'login', title:'SSO Login Notifications (4 ช่องทาง)', nodes:[
      {id:'s',  r:0,c:0,t:'start',   l:'Login สำเร็จ\nThaiD / ProviderID'},
      {id:'n0', r:1,c:0,t:'process', l:'sendLoginNotifications\n(user, ip, ua, provider)'},
      {id:'n1', r:0,c:1,t:'db',      l:'[1] Local DB\nINSERT notifications\n(ทุก user)'},
      {id:'d1', r:1,c:1,t:'decision',l:'Admin role?'},
      {id:'n2', r:0,c:2,t:'process', l:'[2] LINE group\nnotifyLineAction\n(admin_login)'},
      {id:'n3', r:0,c:3,t:'process', l:'[5] Telegram\nsendTelegramDirect\n(admin group)'},
      {id:'n4', r:2,c:2,t:'process', l:'[3] LINE personal\nsendLineToUser\n(ถ้าผูก line_user_id)'},
      {id:'d2', r:3,c:2,t:'decision',l:'มี email\nในระบบ?'},
      {id:'n5', r:3,c:3,t:'process', l:'[4] Email\nsendMail\n(login alert HTML)'},
      {id:'ok', r:0,c:4,t:'end',     l:'แจ้งเตือนส่งแล้ว\n(fire & forget)'},
    ], edges:[
      {f:'s',  t:'n0',x:'bottom',n:'top'},
      {f:'n0', t:'n1',x:'top',n:'bottom',v:'vh'},
      {f:'n0', t:'d1',x:'right',n:'left'},
      {f:'d1', t:'n2',x:'top',n:'bottom',l:'ใช่'},
      {f:'d1', t:'n4',x:'bottom',n:'top',l:'ไม่'},
      {f:'n2', t:'n3'},
      {f:'n3', t:'ok'},
      {f:'n4', t:'d2',x:'bottom',n:'top'},
      {f:'d2', t:'n5',x:'right',n:'left',l:'มี'},
      {f:'d2', t:'ok',x:'right',n:'bottom',v:'hv',l:'ไม่มี'},
      {f:'n5', t:'ok',x:'top',n:'bottom',v:'vh'},
    ]},
  ],
  notes:[
    '4 ช่องทาง: [1] Local DB (ทุก user) [2] LINE group admin [3] LINE personal user [4] Email [5] Telegram admin',
    'ขอบเขตแจ้งเตือนในระบบ (1 ธ.ค. 2569 — services/notification-scope.js): notifications.scope_v = 1 (ค่าตั้งต้นของแถวใหม่) → user_id มีค่า = เฉพาะผู้ใช้คนนั้น | ระดับหน่วยบริการ (user_id ว่าง) = ผู้ใช้ของ hospcode นั้น ไม่รวม super_admin + role ใน ROLE_SCOPE_OWN_DEPT ต้องมี notifications.dept_id (กลุ่มงานของตัวชี้วัด) อยู่ใน deptIdsOf(user) | อ่านแล้วของแถวระดับหน่วยบริการ = notification_reads (รายคน) | mark-read เฉพาะแถวที่มองเห็น (Rejected → Resubmit ตามแถวที่อ่านจริง) | แถวเดิม scope_v = 0 ใช้กติกาเดิม',
    'LINE group + Telegram: เฉพาะ super_admin/admin_ssj | LINE personal: ทุก user ที่ผูก line_user_id',
    'unreadCount$ BehaviorSubject ใน AuthService ← layout poll ทุกครั้งที่ load',
    'show_on_header=1 → banner ติดทุกหน้า | show_on_login=1 → แสดงบน login page',
  ],
},{
  id:'ai', icon:'✨', title:'ระบบผู้ช่วย AI', sub:'AI Assistant',
  desc:'AI สรุป/เสนอแนะเท่านั้น ไม่บันทึกผลงาน ไม่อนุมัติ | ส่งเฉพาะตัวเลขรวมตามสิทธิ์ผู้ใช้ | ผู้ให้บริการ: Claude API / Ollama ในเครื่อง / API แบบ OpenAI-compatible (OpenAI, Gemini, xAI, DeepSeek, Mistral, Groq, OpenRouter, Together, Cerebras — ตัวกรองเฉพาะที่ใช้ฟรีได้) | ปิดเป็นค่าตั้งต้น',
  actors:['ผู้ใช้งาน','Super Admin','Backend API','ผู้ให้บริการ AI'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'หน้ากราฟ\nกด "สร้างสรุป"'},
    {id:'n1', r:0,c:1,t:'process', l:'POST /report/ai-summary\n(ตัวกรองปัจจุบัน)'},
    {id:'n2', r:1,c:1,t:'db',      l:'computeChartStats\nkpi_summary ตามสิทธิ์'},
    {id:'d1', r:0,c:2,t:'decision',l:'เปิดใช้ +\nยังไม่เกินโควตา?'},
    {id:'e1', r:1,c:2,t:'process', l:'แจ้ง 503 ปิดอยู่ /\n429 ครบโควตา'},
    {id:'d2', r:0,c:3,t:'decision',l:'มีในแคช\n1 ชม.?'},
    {id:'n3', r:1,c:3,t:'process', l:'callLlm → ผู้ให้บริการ\n+ บันทึก ai_usage_logs'},
    {id:'n4', r:0,c:4,t:'process', l:'แสดงข้อความล้วน\n+ ป้าย "โปรดตรวจสอบ"'},
    {id:'ok', r:0,c:5,t:'end',     l:'ผู้ใช้ตรวจ/คัดลอก'},
  ],
  edges:[
    {f:'s', t:'n1'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'d1',x:'right',n:'bottom',v:'hv'},
    {f:'d1',t:'d2',l:'ใช่'},
    {f:'d1',t:'e1',x:'bottom',n:'top',l:'ไม่'},
    {f:'d2',t:'n4',l:'มี'},
    {f:'d2',t:'n3',x:'bottom',n:'top',l:'ไม่มี'},
    {f:'n3',t:'n4',x:'right',n:'bottom',v:'hv'},
    {f:'n4',t:'ok'},
  ],
  notes:[
    'ตั้งค่า (super_admin): ตั้งค่าระบบ → ผู้ช่วย AI — GET/PUT /ai/settings, POST /ai/test (ไม่นับโควตา) | API key เข้ารหัส (bkEncrypt) ไม่ส่งกลับหน้าจอ และไม่อยู่ใน GET /settings',
    'ลองใหม่อัตโนมัติ (17 พ.ย. 2569): callLlm ลองใหม่เมื่อผู้ให้บริการตอบ 5xx / เชื่อมต่อไม่ได้ / ตอบว่าง สูงสุด 3 ครั้ง (รอ 1.5 / 4 วินาที) ภายในเวลารวม 50 วินาที — 4xx/429/ปุ่มทดสอบไม่ลองใหม่ | ai_usage_logs.error_msg เก็บสถานะ/ข้อความจริงของผู้ให้บริการทุกครั้ง',
    'เปิด-ปิด AI รายหน้า (17 พ.ย. 2569): system_settings ai_features = JSON { ส่วน: false } (ไม่มี = เปิด) — AI_AREAS ใน services/ai.js จับคู่ feature ของ callLlm กับส่วน → ส่วนที่ปิด = 503 AI_FEATURE_DISABLED (callLlm + ก่อนอ่านแคช/ค้นคู่มือ) | GET /ai/status คืน features ให้หน้าจอซ่อนปุ่ม (shared/ai-feature.ts aiFeatureOn) | PUT /ai/settings รับ features บางส่วน = รวมกับค่าเดิม',
    'ตัวจำกัด aiLimiter 10 ครั้ง/นาที/ผู้ใช้ + โควตารายวันทั้งระบบ (ai_daily_limit) | ข้อผิดพลาดจากผู้ให้บริการส่งกลับเป็น 502/504 (ไม่ใช้ 401)',
    'ระยะที่ 2 ช่วยเขียนสูตร: POST /ai/formula-suggest (requireAnyAction kpi-manage add|edit) → AI เสนอ → parseFormulaInput ตรวจ (ผิด = ให้ AI แก้ 1 รอบ) → ผู้ใช้กด "ใช้สูตรนี้" + ทดลองคำนวณ → บันทึกตัวชี้วัดเอง | สูตรร้อยละ (13 พ.ย. 2569): ส่งข้อมูลตัวชี้วัด (เป้าหมาย/เกณฑ์/เงื่อนไข/วิธีคิดผลงาน) ไม่ต้องอธิบาย — AI ขอข้อมูลเพิ่ม (need_more) จึงให้อธิบาย',
    'ระยะที่ 3 แนะนำการจับคู่ KHD: POST /ai/khd-mapping-suggest (isSuperAdmin) → listKhdMappings (ชุดเดียวกับ GET /khd-mappings) → ส่งเฉพาะค่าที่ยังไม่จับคู่ ทีละ 40 ค่า (≤ 120) → ตัด id ที่ไม่อยู่ในตัวเลือก → ป้าย AI แนะนำ → ผู้ดูแลกด ใช้ + จับคู่ (PUT /khd-mappings เดิม)',
    'ระยะที่ 4 ผู้ช่วยคู่มือ: หน้าคู่มือ → POST /ai/help-ask (pageKey help) → ค้นเฉพาะหัวข้อคู่มือที่ role เห็น (data/help-kb.json สร้างจาก help.html ด้วย scripts/build-help-kb.js) → ไม่พบ = ตอบว่าไม่พบโดยไม่เรียก AI | พบ = AI ตอบจากเนื้อหาที่ส่งไปพร้อมเลขอ้างอิง → ปุ่มหัวข้ออ้างอิงเลื่อนไปอ่านในคู่มือ',
    'ระยะที่ 5 คุณภาพข้อมูล (ก): หน้าจัดการข้อมูลผลงาน → GET /kpi-results/manage/data-quality (isSuperAdmin) ตรวจแบบกฎทั้งปีงบ ไม่ใช้ AI (ติดลบ / สูง-ต่ำ ≥ 5 เท่า ด้วย kpi-anomaly.js สำเนาเดียวกับหน้าบันทึกผลงาน / ข้อความในตัวชี้วัดตัวเลข / ร้อยละเกิน 100) + ข้อสังเกตที่คำนวณได้ → POST /ai/data-quality-explain ตรวจใหม่ที่ server แล้วให้ AI สรุป (ไม่พบ = ไม่เรียก AI)',
    'ระยะที่ 5 อธิบายค่าผิดปกติ (ข): หน้าบันทึกผลงาน โหมดแก้ไข → ปุ่ม "AI อธิบาย" → POST /ai/anomaly-explain (pageKey dashboard) → server คำนวณคำเตือนใหม่ (detectAnomaly) + ข้อสังเกต เช่น เท่ากับผลรวมเดือนก่อนหน้า → AI อธิบายรายช่อง → ผู้ใช้ตรวจแล้วแก้/บันทึกเอง (เตือนเท่านั้น ไม่ห้ามบันทึก) | ไม่ส่งรหัส/ชื่อหน่วยบริการและข้อความที่บันทึก',
    'รายชื่อรุ่นโมเดล: POST /ai/models ดึงจากผู้ให้บริการ (Claude Models API / GET {base}/models) เก็บใน ai_models_cache — ปุ่ม "อัปเดตรายชื่อรุ่น" = ดึงใหม่เมื่อมีรุ่นใหม่',
  ],
},{
  id:'settings', icon:'🛠️', title:'ระบบตั้งค่า', sub:'System Settings',
  desc:'General config | Maintenance Mode | SSO (ThaiD, ProviderID) | Backup | Notification channels',
  actors:['Super Admin','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'เปิด Settings'},
    {id:'n1', r:1,c:0,t:'process', l:'GET /settings\nโหลด system_settings'},
    {id:'d1', r:0,c:1,t:'decision',l:'Section?\n(เมนูหัวข้อซ้าย)'},
    {id:'sa', r:0,c:2,t:'process', l:'General\n(name, email, Line, TG)'},
    {id:'sb', r:1,c:2,t:'process', l:'SSO Config\n(ThaiD, ProviderID)'},
    {id:'sc', r:2,c:2,t:'process', l:'Maintenance Mode\nON / OFF'},
    {id:'sd', r:0,c:3,t:'process', l:'POST /settings\nUPSERT key-value'},
    {id:'n2', r:1,c:3,t:'db',      l:'system_settings\nkey-value store'},
    {id:'te', r:2,c:3,t:'process', l:'Test email/TG/Line\n→ send test msg'},
    {id:'bk', r:0,c:4,t:'process', l:'GET /backup-database\nmysqldump'},
    {id:'ok', r:0,c:5,t:'end',     l:'บันทึกสำเร็จ'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'d1',x:'left',n:'bottom',v:'hv'},
    {f:'d1',t:'sa',l:'General'},
    {f:'d1',t:'sb',x:'bottom',n:'top',l:'SSO'},
    {f:'d1',t:'sc',x:'bottom',n:'top',l:'Maint.'},
    {f:'sa',t:'sd'},
    {f:'sb',t:'sd',x:'right',n:'bottom'},
    {f:'sc',t:'te',x:'right',n:'left'},
    {f:'sd',t:'n2',x:'bottom',n:'top'},
    {f:'n2',t:'ok',x:'right',n:'bottom',v:'hv'},
    {f:'te',t:'ok',x:'right',n:'bottom',v:'hv'},
    {f:'bk',t:'ok'},
  ],
  notes:['ล้างไฟล์ backup เก่า (16 พ.ย. 2569): backup_schedules.retention_days (0 = ไม่ลบตามอายุ) + keep_last (เก็บ N ไฟล์ล่าสุด, 0 = ไม่จำกัด) + cleanup_cloud (ลบสำเนาบน Drive) → cleanupOldBackups() หลัง backup ตามตารางเวลา (เฉพาะ scheduled ของการเชื่อมต่อนั้น) | POST /backup/schedules/:id/cleanup { preview } ล้างทันที log BACKUP_CLEANUP','กู้คืนจาก Google Drive (16 พ.ย. 2569, หน้าสำรอง & กู้คืน): GET /backup/cloud/files (ไฟล์ .sql/.sql.gz ในโฟลเดอร์ที่ตั้งไว้ + สถานะในเซิร์ฟเวอร์ + เดาการเชื่อมต่อจากชื่อไฟล์) → POST /backup/cloud/files/:fileId/fetch { connection_id } (ตรวจว่าอยู่ในโฟลเดอร์ → ดาวน์โหลดลง BACKUP_DIR (.part แล้วเปลี่ยนชื่อ) → backup_files trigger_type cloud_download, มีไฟล์แล้ว = ใช้ไฟล์เดิม) → POST /backup/restore เดิม | log BACKUP_CLOUD_DOWNLOAD','maintenance-status (public): login/register poll ทุก 3s','thaid_login_url: URL DGA QR สำหรับปุ่ม ThaID | client_secret: password field + show/hide'],
},{
  id:'feedback', icon:'💬', title:'ระบบข้อเสนอแนะ', sub:'Feedback System',
  desc:'กระดานข้อเสนอแนะ เข้าถึงผ่าน Profile Dropdown | thread reply | status open→in-progress→closed',
  actors:['ผู้ใช้งาน','Admin / Super Admin','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'Profile Dropdown\n→ ข้อเสนอแนะ'},
    {id:'n1', r:1,c:0,t:'process', l:'GET /feedback\nโหลดรายการ'},
    {id:'d1', r:0,c:1,t:'decision',l:'Action?'},
    {id:'pa', r:0,c:2,t:'process', l:'สร้างกระทู้\ntitle + category'},
    {id:'pb', r:1,c:2,t:'process', l:'ตอบกระทู้\n(reply thread)'},
    {id:'pc', r:2,c:2,t:'process', l:'เปลี่ยน Status\n(super_admin)'},
    {id:'n2', r:1,c:3,t:'process', l:'POST /feedback\n/ replies / status'},
    {id:'n3', r:2,c:3,t:'db',      l:'feedback_posts\nfeedback_replies'},
    {id:'ok', r:0,c:4,t:'end',     l:'อัปเดต Thread'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'d1',x:'left',n:'bottom',v:'hv'},
    {f:'d1',t:'pa',l:'สร้าง'},
    {f:'d1',t:'pb',x:'bottom',n:'top',l:'ตอบ'},
    {f:'d1',t:'pc',x:'bottom',n:'top',l:'Status'},
    {f:'pa',t:'n2'},
    {f:'pb',t:'n2',x:'right',n:'bottom'},
    {f:'pc',t:'n2',x:'right',n:'bottom'},
    {f:'n2',t:'n3',x:'bottom',n:'top'},
    {f:'n3',t:'ok',x:'right',n:'bottom',v:'hv'},
  ],
  notes:['เข้าถึงผ่าน Profile Dropdown เท่านั้น ไม่แสดงใน Sidebar','Status ต้องเป็น super_admin เท่านั้น | ปิด thread ไม่ลบข้อมูล'],
},{
  id:'sub', icon:'🔢', title:'ระบบตัวชี้วัดหลายระดับ (ย่อย/กิจกรรม)', sub:'Sub-Indicators & Activities',
  desc:'ตัวชี้วัดหลัก (1) → ตัวชี้วัดย่อย (1.1) → ข้อย่อยระดับถัดไป (1.1.1, parent_sub_id) → กิจกรรม | จำนวนระดับสูงสุดตั้งได้ 3–6 (ค่าตั้งต้น 4) | ระดับบน "คำนวณจากระดับล่าง" หรือ "กรอกเอง" เลือกรายตัว | ผลงานใช้ร่วมกันทั้งหน้าบันทึกผลงาน กราฟ/รายงาน และ Export',
  actors:['Super Admin','ผู้ใช้งาน','Backend API','ฐานข้อมูล'],
  nodes:[
    {id:'s',  r:0,c:0,t:'start',   l:'KPI Manage\n→ จัดการ Sub'},
    {id:'n1', r:2,c:0,t:'process', l:'CRUD /sub-indicators\n+ /sub-activities\n(ต้นไม้ parent_sub_id)'},
    {id:'n2', r:3,c:0,t:'db',      l:'kpi_sub_indicators\n+ kpi_sub_activities'},
    {id:'n3', r:1,c:1,t:'start',   l:'Dashboard\n→ กด Sub icon'},
    {id:'n4', r:1,c:2,t:'process', l:'Modal: 12 เดือน × N sub\n(ข้อ auto = อ่านอย่างเดียว)'},
    {id:'n5', r:2,c:2,t:'process', l:'POST /sub-results/upsert\n(พิมพ์เอง หรือ นำเข้า Excel → บันทึกทั้งหมด)'},
    {id:'n6', r:3,c:2,t:'db',      l:'kpi_sub_results\nsub+year+hospcode+month'},
    {id:'n7', r:2,c:3,t:'process', l:'loadEffectiveSubMonthly()\n→ loadSubAggregates()\nค่าล่าสุดแต่ละข้อ ÷ จำนวนข้อ'},
    {id:'n8', r:1,c:3,t:'process', l:'applySubSummaryToKpiData()\n(ข้าม ถ้าหลัก = กรอกเอง)'},
    {id:'n9', r:0,c:3,t:'process', l:'Dashboard row\nแสดงผลงานหลักที่คำนวณ'},
    {id:'ok', r:0,c:4,t:'end',     l:'Export (+ ตาราง _items)\n+ kpi_summary กราฟ/รายงาน'},
    {id:'h1', r:1,c:4,t:'start',   l:'Dashboard\n→ กด ▶ ขยายแถว'},
    {id:'h2', r:2,c:4,t:'process', l:'POST /hierarchy-results/save\nขอบเขต/ล็อค/สิทธิ์ (transaction)'},
    {id:'h3', r:3,c:4,t:'db',      l:'kpi_activity_results\n+ kpi_sub_results'},
  ],
  edges:[
    {f:'s', t:'n1',x:'bottom',n:'top'},
    {f:'n1',t:'n2',x:'bottom',n:'top'},
    {f:'n3',t:'n4'},
    {f:'n4',t:'n5',x:'bottom',n:'top'},
    {f:'n5',t:'n6',x:'bottom',n:'top'},
    {f:'n6',t:'n7',x:'right',n:'bottom',v:'hv'},
    {f:'n7',t:'n8',x:'top',n:'bottom'},
    {f:'n8',t:'n9',x:'top',n:'bottom'},
    {f:'n9',t:'ok'},
    {f:'n2',t:'n4',x:'left',n:'bottom',v:'hv'},
    {f:'h1',t:'h2',x:'bottom',n:'top'},
    {f:'h2',t:'h3',x:'bottom',n:'top'},
    {f:'h3',t:'n7',x:'left',n:'bottom',v:'hv'},
  ],
  notes:['กิจกรรมบันทึกได้ 2 แบบ: ตัวเลข หรือ ทำแล้ว/ยังไม่ทำ (เก็บ 1/0 คำนวณเป็น 100/0) — ข้อย่อย rollup_mode=auto ที่มีกิจกรรมเปิดใช้งาน กรอกเองไม่ได้ (ทั้ง /hierarchy-results/save และ /sub-results/upsert ปฏิเสธ)','การอนุมัติ/ส่งกลับ/ปลดล็อค/อุทธรณ์/ปลดล็อคทั้งปี และการลบแบบชุด มีผลถึงข้อย่อยและกิจกรรม — ลบตัวชี้วัด/กิจกรรมที่มีผลงานไม่ได้ (ให้ปิดใช้งาน)','บันทึกผลงานข้อย่อย/กิจกรรม → refresh kpi_summary ของตัวชี้วัดนั้นทันที (refreshSummaryAfterSubSave) และบันทึกประวัติ kpi_save_audit (action_type hierarchy_results)','applySubSummaryToKpiData() early-return เมื่อ isEditing=true (ป้องกัน override ค่า user กด แก้ไข)','_mainOriginal เก็บค่าจริง | _fromSubSummary=true หมายถึงถูก override ด้วย AVG','ตัวชี้วัดหลายระดับ (18–20 ต.ค. 2569): ข้อย่อยลูก (parent_sub_id) + กิจกรรม → ข้อย่อย rollup_mode=auto คำนวณจากลูกทั้งสองชนิด ล่างขึ้นบน (rollupTree ใน kpi-rollup, loadEffectiveSubMonthly) หลักคำนวณจากข้อย่อยระดับบนสุดเท่านั้น | หลัก sub_rollup_mode=manual ไม่ถูก override','Dashboard กด ▶ ขยายแถวลูก (GET /hierarchy-results) → บันทึกด้วยปุ่มเดิม → POST /hierarchy-results/save (ตรวจขอบเขต/ล็อค/ปิดการคีย์ ใน transaction เดียว)','กราฟ/รายงาน: mergeSubIntoSummary() นำผลงานข้อย่อย/กิจกรรมเข้า kpi_summary (ตอนอัปเดต Summary + ทันทีหลังบันทึกผลงานย่อย)'],
}];

// ── Component ───────────────────────────────────────────────────────────────
@Component({
  selector: 'app-sop',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './sop.html',
})
export class SopComponent implements AfterViewInit, OnDestroy {
  private cdr = inject(ChangeDetectorRef);
  private authService = inject(AuthService);
  private pdfExport = inject(PdfExportService);

  systems = SYSTEMS;
  selectedSystem: SopSystem = SYSTEMS[0];
  selectedSubflow: string | null = null;
  animFrame = 0;
  exportingPdf = false;

  @ViewChild('flowArea') flowArea!: ElementRef<HTMLDivElement>;
  @ViewChild('captureArea') captureArea!: ElementRef<HTMLDivElement>;
  @ViewChild('diagramBox') diagramBox!: ElementRef<HTMLDivElement>;

  ngAfterViewInit() { this.renderDiagram(); }
  ngOnDestroy() { if (this.animFrame) cancelAnimationFrame(this.animFrame); }

  selectSystem(sys: SopSystem, sfId?: string) {
    this.selectedSystem = sys;
    this.selectedSubflow = sfId || null;
    this.cdr.detectChanges();
    setTimeout(() => this.renderDiagram(), 20);
  }

  selectSubflow(sfId: string) { this.selectSystem(this.selectedSystem, sfId); }
  getSystemById(id: string): SopSystem { return SYSTEMS.find(s => s.id === id) || SYSTEMS[0]; }

  get activeSubflows() { return this.selectedSystem.subflows || []; }
  get activeSubflowId() { return this.selectedSubflow || (this.activeSubflows[0]?.id ?? null); }
  get activeSubflowTitle(): string | null {
    const list = this.activeSubflows;
    if (list.length === 0) return null;
    return list.find(sf => sf.id === this.activeSubflowId)?.title || null;
  }

  /** รอ N มิลลิวินาที — ใช้รอ renderDiagram() (setTimeout 20ms ภายใน selectSystem) วาด SVG เสร็จก่อน capture */
  private wait(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * ส่งออกผังกระบวนการทุกระบบ + ทุก sub-flow เป็น PDF (1 หน้าต่อระบบ/sub-flow)
   * วน selectSystem() ทีละตัว รอ render เสร็จ แล้ว capture #captureArea (description + diagram + legend)
   */
  async exportToPdf() {
    if (this.exportingPdf) return;
    this.exportingPdf = true;
    this.cdr.detectChanges();

    // เก็บ system/subflow ปัจจุบันไว้ คืนค่าหลัง export เสร็จ ไม่ให้ผู้ใช้เห็นหน้าจอเปลี่ยนค้างไว้
    const origSystem = this.selectedSystem;
    const origSubflow = this.selectedSubflow;

    // รายการ (system, subflowId?) ทั้งหมดที่ต้อง capture — ระบบที่มี subflow นับทีละ subflow
    const jobs: { sys: SopSystem; sfId?: string }[] = [];
    for (const sys of this.systems) {
      if (sys.subflows && sys.subflows.length > 0) {
        for (const sf of sys.subflows) jobs.push({ sys, sfId: sf.id });
      } else {
        jobs.push({ sys });
      }
    }

    Swal.fire({
      title: 'กำลังสร้าง PDF...',
      html: `<div class="text-left text-sm space-y-2">
        <div class="flex items-center gap-2"><i class="fas fa-spinner fa-spin text-red-500"></i> <span id="sop-pdf-step">เตรียมข้อมูล...</span></div>
        <div class="w-full bg-gray-200 rounded-full h-3 mt-2"><div id="sop-pdf-progress" class="bg-red-500 h-3 rounded-full transition-all duration-300" style="width: 0%"></div></div>
      </div>`,
      allowOutsideClick: false,
      showConfirmButton: false,
    });

    try {
      await this.pdfExport.waitFontsReady();
      const doc = this.pdfExport.createDoc();

      for (let i = 0; i < jobs.length; i++) {
        const { sys, sfId } = jobs[i];
        this.selectSystem(sys, sfId);
        await this.wait(400); // renderDiagram() ใช้ setTimeout 20ms ภายใน + เผื่อเวลา browser paint SVG ที่ node/edge เยอะ

        const stepEl = document.getElementById('sop-pdf-step');
        const progEl = document.getElementById('sop-pdf-progress');
        const label = sfId ? `${sys.title} — ${this.activeSubflowTitle}` : sys.title;
        if (stepEl) stepEl.textContent = `${i + 1}/${jobs.length}: ${label}`;
        if (progEl) (progEl as HTMLElement).style.width = `${Math.round(((i + 1) / jobs.length) * 100)}%`;

        // ถอด max-height/overflow ของกล่อง diagram ชั่วคราว กัน canvas ตัดภาพเฉพาะส่วนที่ scroll เห็น
        const diagramEl = this.diagramBox?.nativeElement;
        const prevStyle = diagramEl ? diagramEl.getAttribute('style') : null;
        if (diagramEl) diagramEl.style.cssText = 'max-height:none; overflow:visible;';
        await this.wait(80); // ให้ reflow ก่อน capture

        if (this.captureArea?.nativeElement) {
          await this.pdfExport.addElementAsPages(doc, this.captureArea.nativeElement, i === 0);
        }

        if (diagramEl && prevStyle !== null) diagramEl.setAttribute('style', prevStyle);
      }

      const dateStr = new Date().toISOString().slice(0, 10);
      this.pdfExport.save(doc, `SOP_ผังกระบวนการทำงาน_KHUPS-KPI_${dateStr}.pdf`);
      Swal.close();
      Swal.fire({ icon: 'success', title: 'สร้าง PDF สำเร็จ', timer: 1800, showConfirmButton: false });
    } catch (e: any) {
      Swal.close();
      Swal.fire('ผิดพลาด', 'ไม่สามารถสร้าง PDF ได้: ' + (e?.message || e), 'error');
    } finally {
      // คืนค่า system/subflow เดิมที่ผู้ใช้กำลังดูอยู่ก่อนกด export
      this.selectSystem(origSystem, origSubflow || undefined);
      this.exportingPdf = false;
      this.cdr.detectChanges();
    }
  }

  getActorStyle(actor: string): string {
    const ac = ACTOR[actor] || ACTOR['Backend API'];
    return `background:${ac.fill};border-color:${ac.border};color:${ac.text}`;
  }
  getActorDot(actor: string): string {
    return (ACTOR[actor] || ACTOR['Backend API']).dot;
  }

  // ── SVG Helpers ────────────────────────────────────────────────────────
  private mk(tag: string, attrs: Record<string, string | number>, par?: Element): SVGElement {
    const el = document.createElementNS(NS, tag) as SVGElement;
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, String(v)));
    par?.appendChild(el);
    return el;
  }

  private cx(c: number) { return LW + c * CW + CW / 2; }
  private cy(r: number) { return r * LH + LH / 2; }
  private hw(t: string) { return t === 'decision' ? DS : NW / 2; }
  private hh(t: string) { return t === 'decision' ? DS : t === 'db' ? NH / 2 + 6 : NH / 2; }

  private exitPt(nd: SopNode, side?: string): { x: number; y: number } {
    const x = this.cx(nd.c), y = this.cy(nd.r);
    const hw = this.hw(nd.t), hh = this.hh(nd.t);
    const m: Record<string, { x: number; y: number }> = {
      right: { x: x + hw, y }, left: { x: x - hw, y },
      bottom: { x, y: y + hh }, top: { x, y: y - hh }
    };
    return m[side || 'right'] ?? { x: x + hw, y };
  }
  private enterPt(nd: SopNode, side?: string): { x: number; y: number } {
    const x = this.cx(nd.c), y = this.cy(nd.r);
    const hw = this.hw(nd.t), hh = this.hh(nd.t);
    const m: Record<string, { x: number; y: number }> = {
      left: { x: x - hw, y }, right: { x: x + hw, y },
      top: { x, y: y - hh }, bottom: { x, y: y + hh }
    };
    return m[side || 'left'] ?? { x: x - hw, y };
  }

  private routePath(fp: { x: number; y: number }, tp: { x: number; y: number }, via?: string): string {
    const s = (v: number) => Math.round(v * 10) / 10;
    if (via === 'hv') return `M${s(fp.x)},${s(fp.y)} L${s(tp.x)},${s(fp.y)} L${s(tp.x)},${s(tp.y)}`;
    if (via === 'vh') return `M${s(fp.x)},${s(fp.y)} L${s(fp.x)},${s(tp.y)} L${s(tp.x)},${s(tp.y)}`;
    if (via === 'hvh') {
      const mx = s((fp.x + tp.x) / 2);
      return `M${s(fp.x)},${s(fp.y)} L${mx},${s(fp.y)} L${mx},${s(tp.y)} L${s(tp.x)},${s(tp.y)}`;
    }
    const dx = tp.x - fp.x, dy = tp.y - fp.y;
    if (Math.abs(dx) < 3 || Math.abs(dy) < 3) return `M${s(fp.x)},${s(fp.y)} L${s(tp.x)},${s(tp.y)}`;
    if (Math.abs(dx) >= Math.abs(dy)) return `M${s(fp.x)},${s(fp.y)} L${s(tp.x)},${s(fp.y)} L${s(tp.x)},${s(tp.y)}`;
    return `M${s(fp.x)},${s(fp.y)} L${s(fp.x)},${s(tp.y)} L${s(tp.x)},${s(tp.y)}`;
  }

  private shorten(fp: { x: number; y: number }, tp: { x: number; y: number }, d = 9) {
    const dx = tp.x - fp.x, dy = tp.y - fp.y, len = Math.sqrt(dx * dx + dy * dy);
    if (len < d) return tp;
    return { x: tp.x - dx / len * d, y: tp.y - dy / len * d };
  }

  // ── Main renderer ──────────────────────────────────────────────────────
  renderDiagram() {
    const wrap = this.flowArea?.nativeElement;
    if (!wrap) return;
    wrap.innerHTML = '';

    const sys = this.selectedSystem;
    if (sys.overview) { this.renderOverview(wrap, sys); return; }

    const sfId = this.activeSubflowId;
    const flow = sys.subflows ? (sys.subflows.find(s => s.id === sfId) || sys.subflows[0]) : sys;
    const nodes: SopNode[] = flow.nodes || [];
    const edges: SopEdge[] = flow.edges || [];

    const numCols = nodes.length ? Math.max(...nodes.map(n => n.c)) + 1 : 4;
    const numRows = sys.actors.length || 2;
    const svgW = LW + numCols * CW + 40;
    const svgH = numRows * LH + 4;

    const outer = document.createElement('div');
    outer.style.cssText = 'overflow-x:auto;border-radius:12px 12px 0 0;';
    wrap.appendChild(outer);

    const svg = this.mk('svg', { width: svgW, height: svgH, viewBox: `0 0 ${svgW} ${svgH}` }) as SVGSVGElement;

    // CSS animations injected into SVG
    const style = document.createElementNS(NS, 'style');
    style.textContent = `
      .fe { stroke-dasharray:10 6; animation: fd 1.6s linear infinite; }
      @keyframes fd { to { stroke-dashoffset:-32; } }
      .ns { animation: ni 0.45s cubic-bezier(.2,1.1,.4,1) both; }
      @keyframes ni { from{opacity:0;transform:scale(0.65) translate(0,10px)} to{opacity:1;transform:scale(1) translate(0,0)} }
      .gS { animation: gP 2.8s ease-in-out infinite; }
      @keyframes gP { 0%,100%{filter:drop-shadow(0 0 4px rgba(15,124,84,.45))} 50%{filter:drop-shadow(0 0 14px rgba(45,181,115,.9))} }
      .gE { animation: gR 2.8s ease-in-out infinite; }
      @keyframes gR { 0%,100%{filter:drop-shadow(0 0 4px rgba(220,38,38,.4))} 50%{filter:drop-shadow(0 0 12px rgba(239,68,68,.85))} }
      .dot { animation: dotO 0.3s ease-in both; }
      @keyframes dotO { from{opacity:0} to{opacity:0.85} }
    `;
    svg.appendChild(style);

    // Defs
    const defs = this.mk('defs', {}, svg);
    // Arrowhead
    const arr = this.mk('marker', { id: 'arr', markerWidth: 9, markerHeight: 7, refX: 8, refY: 3.5, orient: 'auto' }, defs);
    this.mk('path', { d: 'M0,0 L0,7 L9,3.5z', fill: '#94a3b8' }, arr);
    // Drop shadow filter
    const flt = this.mk('filter', { id: 'sh', x: '-12%', y: '-20%', width: '124%', height: '140%' }, defs);
    this.mk('feDropShadow', { dx: 0, dy: 2, stdDeviation: 2.5, 'flood-opacity': 0.1 }, flt);
    // Lane gradients
    sys.actors.forEach((actor, i) => {
      const ac = ACTOR[actor] || ACTOR['Backend API'];
      const grad = this.mk('linearGradient', { id: `lg${i}`, x1: '0', y1: '0', x2: '1', y2: '0' }, defs);
      this.mk('stop', { offset: '0%', 'stop-color': ac.fill, 'stop-opacity': '1' }, grad);
      this.mk('stop', { offset: '100%', 'stop-color': ac.fill, 'stop-opacity': '0.45' }, grad);
    });

    // Label column bg
    this.mk('rect', { x: 0, y: 0, width: LW, height: svgH, fill: '#f8fafc' }, svg);

    // Lane bands
    sys.actors.forEach((actor, i) => {
      const ac = ACTOR[actor] || ACTOR['Backend API'];
      this.mk('rect', { x: LW, y: i * LH, width: svgW - LW, height: LH, fill: `url(#lg${i})` }, svg);
      this.mk('line', { x1: 0, y1: i * LH, x2: svgW, y2: i * LH, stroke: '#e2e8f0', 'stroke-width': 1 }, svg);
      // Label background pill
      this.mk('rect', { x: 4, y: i * LH + LH / 2 - 32, width: LW - 8, height: 64, rx: 8, fill: ac.fill, stroke: ac.border, 'stroke-width': 1 }, svg);
      // Dot indicator
      this.mk('circle', { cx: LW / 2, cy: i * LH + 16, r: 5, fill: ac.dot }, svg);
      // Lane label (horizontal, multi-line if needed)
      const lines = actor.split('/').map(s => s.trim());
      lines.forEach((line, li) => {
        this.mk('text', {
          x: LW / 2, y: i * LH + LH / 2 - 4 + li * 14,
          'text-anchor': 'middle', 'dominant-baseline': 'middle',
          'font-family': "'IBM Plex Sans Thai','Sarabun',sans-serif",
          'font-size': 10, 'font-weight': 600, fill: ac.text
        }, svg).textContent = line;
      });
    });
    // Bottom border
    this.mk('line', { x1: 0, y1: numRows * LH, x2: svgW, y2: numRows * LH, stroke: '#e2e8f0', 'stroke-width': 1 }, svg);
    this.mk('line', { x1: LW, y1: 0, x2: LW, y2: svgH, stroke: '#cbd5e1', 'stroke-width': 1.5 }, svg);

    const ndMap: Record<string, SopNode> = Object.fromEntries(nodes.map(n => [n.id, n]));

    // Draw edges
    edges.forEach((edge, ei) => {
      const fn = ndMap[edge.f], tn = ndMap[edge.t];
      if (!fn || !tn) return;
      const fp = this.exitPt(fn, edge.x);
      const tp = this.enterPt(tn, edge.n);
      const tpS = this.shorten(fp, tp);
      const pathD = this.routePath(fp, tpS, edge.v);
      const fullD = this.routePath(fp, tp, edge.v);  // for dot

      // Edge path (animated dashes)
      const pathId = `ep${ei}`;
      this.mk('path', {
        id: pathId, d: pathD, fill: 'none',
        stroke: '#94a3b8', 'stroke-width': 1.7, 'marker-end': 'url(#arr)',
        class: 'fe', 'stroke-dasharray': '10 6'
      }, svg);

      // Moving data dot
      const dot = this.mk('circle', { r: 3.8, fill: '#2db573', opacity: 0, class: 'dot' }, svg);
      const anim = this.mk('animateMotion', {
        dur: `${1.5 + ei * 0.08}s`, repeatCount: 'indefinite', path: fullD, calcMode: 'linear'
      }, dot);
      dot.appendChild(anim);

      // Edge label
      if (edge.l) {
        const pts = fullD.match(/-?\d+\.?\d*/g)!.map(Number);
        const mx = (pts[0] + pts[pts.length - 2]) / 2;
        const my = (pts[1] + pts[pts.length - 1]) / 2;
        this.mk('rect', { x: mx - 20, y: my - 9, width: 40, height: 18, rx: 5, fill: 'white', opacity: 0.93, stroke: '#e2e8f0', 'stroke-width': 1 }, svg);
        const lt = this.mk('text', {
          x: mx, y: my + 1, 'text-anchor': 'middle', 'dominant-baseline': 'middle',
          'font-family': "'IBM Plex Sans Thai','Sarabun',sans-serif", 'font-size': 10, 'font-weight': 700, fill: '#475569'
        }, svg);
        lt.textContent = edge.l;
      }
    });

    // Draw nodes
    nodes.forEach((nd, ni) => {
      const x = this.cx(nd.c), y = this.cy(nd.r);
      const delay = `${ni * 0.04}s`;
      if (nd.t === 'start') this.drawOval(svg, x, y, nd.l, false, delay);
      else if (nd.t === 'end') this.drawOval(svg, x, y, nd.l, true, delay);
      else if (nd.t === 'process') this.drawProcess(svg, x, y, nd.l, nd.s, delay);
      else if (nd.t === 'decision') this.drawDecision(svg, x, y, nd.l, delay);
      else if (nd.t === 'db') this.drawDB(svg, x, y, nd.l, nd.s, delay);
    });

    outer.appendChild(svg);

    // Notes
    if (sys.notes?.length) {
      const nd = document.createElement('div');
      nd.className = 'flex flex-wrap gap-x-5 gap-y-1 px-4 py-3 border-t border-gray-100 bg-gray-50 rounded-b-xl';
      sys.notes.forEach(note => {
        const p = document.createElement('div');
        p.className = 'flex items-start gap-1.5 text-[11.5px] text-gray-500';
        p.innerHTML = `<span class="text-green-600 mt-0.5">▸</span><span>${note}</span>`;
        nd.appendChild(p);
      });
      wrap.appendChild(nd);
    }
  }

  // ── Shape drawing ───────────────────────────────────────────────────────
  private drawOval(svg: Element, x: number, y: number, label: string, isEnd: boolean, delay: string) {
    const W = NW * 0.85, H = NH;
    const fill = isEnd ? '#dc2626' : '#0f7c54';
    const cls = isEnd ? 'gE ns' : 'gS ns';
    const g = this.mk('g', { class: cls, style: `animation-delay:${delay}` }, svg);
    this.mk('ellipse', { cx: x, cy: y, rx: W / 2, ry: H / 2, fill }, g);
    if (isEnd) this.mk('ellipse', { cx: x, cy: y, rx: W / 2 - 3, ry: H / 2 - 3, fill: 'none', stroke: 'rgba(255,255,255,0.35)', 'stroke-width': 1.5 }, g);
    this.addMultilineText(g, x, y, label, { fill: 'white', 'font-size': 10.5, 'font-weight': 700 });
  }

  private drawProcess(svg: Element, x: number, y: number, label: string, sub: string | undefined, delay: string) {
    const g = this.mk('g', { class: 'ns', style: `animation-delay:${delay}`, filter: 'url(#sh)' }, svg);
    this.mk('rect', { x: x - NW / 2, y: y - NH / 2, width: NW, height: NH, rx: 9, ry: 9, fill: 'white', stroke: '#cbd5e1', 'stroke-width': 1.5 }, g);
    // Accent top strip
    this.mk('rect', { x: x - NW / 2 + 1, y: y - NH / 2 + 1, width: NW - 2, height: 3, rx: 2, fill: '#0f7c54', opacity: 0.3 }, g);
    this.addMultilineText(g, x, y - (sub ? 6 : 0), label, { fill: '#1e293b', 'font-size': 11, 'font-weight': 500 });
    if (sub) {
      this.addMultilineText(g, x, y + 11, sub, {
        fill: '#64748b', 'font-size': 9.5, 'font-family': "'JetBrains Mono',monospace"
      });
    }
  }

  private drawDecision(svg: Element, x: number, y: number, label: string, delay: string) {
    const g = this.mk('g', { class: 'ns', style: `animation-delay:${delay}`, filter: 'url(#sh)' }, svg);
    const S = DS;
    this.mk('path', { d: `M${x},${y - S} L${x + S},${y} L${x},${y + S} L${x - S},${y}Z`, fill: '#fef3c7', stroke: '#d97706', 'stroke-width': 2 }, g);
    // Inner accent
    this.mk('path', { d: `M${x},${y - S + 5} L${x + S - 5},${y} L${x},${y + S - 5} L${x - S + 5},${y}Z`, fill: 'none', stroke: '#f59e0b', 'stroke-width': 0.5, opacity: 0.6 }, g);
    this.addMultilineText(g, x, y, label, { fill: '#92400e', 'font-size': 10.5, 'font-weight': 700 });
  }

  private drawDB(svg: Element, x: number, y: number, label: string, sub: string | undefined, delay: string) {
    const W = NW, H = NH, ry = 10;
    const g = this.mk('g', { class: 'ns', style: `animation-delay:${delay}`, filter: 'url(#sh)' }, svg);
    this.mk('rect', { x: x - W / 2, y: y - H / 2 + ry, width: W, height: H - ry, fill: '#f1f5f9', stroke: '#94a3b8', 'stroke-width': 1.5 }, g);
    this.mk('ellipse', { cx: x, cy: y - H / 2 + ry, rx: W / 2, ry, fill: '#e2e8f0', stroke: '#94a3b8', 'stroke-width': 1.5 }, g);
    this.mk('ellipse', { cx: x, cy: y + H / 2, rx: W / 2, ry: 5, fill: '#f1f5f9', stroke: '#94a3b8', 'stroke-width': 1.5 }, g);
    this.mk('line', { x1: x - W / 2, y1: y - H / 2 + ry, x2: x - W / 2, y2: y + H / 2, stroke: '#94a3b8', 'stroke-width': 1.5 }, g);
    this.mk('line', { x1: x + W / 2, y1: y - H / 2 + ry, x2: x + W / 2, y2: y + H / 2, stroke: '#94a3b8', 'stroke-width': 1.5 }, g);
    this.addMultilineText(g, x, y - (sub ? 6 : 0) + 4, label, {
      fill: '#334155', 'font-size': 10.5, 'font-family': "'JetBrains Mono',monospace"
    });
    if (sub) this.addMultilineText(g, x, y + 12, sub, { fill: '#64748b', 'font-size': 9 });
  }

  private addMultilineText(parent: Element, x: number, y: number, label: string, attrs: Record<string, string | number>) {
    const lines = label.split('\n');
    const base = y - (lines.length - 1) * 7;
    lines.forEach((line, i) => {
      const t = this.mk('text', {
        x, y: base + i * 14,
        'text-anchor': 'middle', 'dominant-baseline': 'middle',
        'font-family': "'IBM Plex Sans Thai','Sarabun',sans-serif",
        ...attrs
      }, parent);
      t.textContent = line;
    });
  }

  // ── Overview renderer ────────────────────────────────────────────────────
  private renderOverview(wrap: HTMLElement, sys: SopSystem) {
    const grid = document.createElement('div');
    grid.className = 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 p-4';
    (sys.modules || []).forEach(m => {
      const card = document.createElement('div');
      card.className = 'bg-white border border-gray-200 rounded-xl p-4 cursor-pointer hover:border-green-400 hover:shadow-md transition-all hover:-translate-y-0.5';
      card.innerHTML = `<div class="text-2xl mb-2">${m.icon}</div><div class="text-sm font-semibold text-gray-800 font-[IBM_Plex_Sans_Thai]">${m.title}</div><div class="text-[11px] text-gray-400 mt-1 leading-snug">${m.desc}</div>`;
      card.onclick = () => {
        const target = SYSTEMS.find(s => s.id === m.id);
        if (target) this.selectSystem(target);
      };
      grid.appendChild(card);
    });
    wrap.appendChild(grid);

    // Connection map
    const dep = document.createElement('div');
    dep.className = 'mx-4 mb-4 bg-gray-50 border border-gray-200 rounded-xl p-4';
    dep.innerHTML = `<div class="text-xs font-semibold text-gray-400 uppercase tracking-wider mb-3">การเชื่อมโยงระหว่างระบบ</div>`;
    const rows: [string, string][] = [
      ['🔐 Auth', 'รับ SSO config จาก Settings | ส่ง JWT session ให้ทุกระบบ'],
      ['📝 Register', 'ส่ง pending user → User Management รออนุมัติ'],
      ['📊 Dashboard', 'ส่ง kpi_results → kpi_summary → Charts | รับ indicators จาก KPI Manage'],
      ['📈 Charts', 'ดึงจาก kpi_summary เท่านั้น (refresh โดย Export step 3)'],
      ['💾 Export', 'Export tables → KHD | Refresh kpi_summary → Charts ทันสมัย'],
      ['🔢 Sub-indicators', 'AVG → override Dashboard main row | merge → Export (empty slots)'],
      ['🛠️ Settings', 'SSO config → Auth | Notify config → Export Scheduler'],
      ['🔑 สิทธิ์การเข้าถึง', 'ควบคุมว่า Role ไหนเห็นเมนู/หน้าไหนบ้าง + เพิ่ม/แก้ไขได้ไหม — คุมทุกระบบข้างบน'],
      ['🟢 ผู้ใช้งานออนไลน์', 'อ่าน last_seen_at ที่ Auth อัปเดตทุก request — ไม่ผูกกับระบบอื่น'],
    ];
    rows.forEach(([badge, txt]) => {
      const r = document.createElement('div');
      r.className = 'flex items-start gap-2 mb-2 text-[12px]';
      r.innerHTML = `<span class="bg-green-100 text-green-700 rounded px-2 py-0.5 text-[10px] font-bold whitespace-nowrap">${badge}</span><span class="text-gray-600 leading-5">${txt}</span>`;
      dep.appendChild(r);
    });
    wrap.appendChild(dep);
  }

  // ── Symbol legend ────────────────────────────────────────────────────────
  readonly symbols = [
    { label: 'เริ่มต้น / สิ้นสุด', color: '#0f7c54', shape: 'oval' },
    { label: 'กระบวนการ (Process)', color: '#3b82f6', shape: 'rect' },
    { label: 'การตัดสินใจ', color: '#d97706', shape: 'diamond' },
    { label: 'ฐานข้อมูล', color: '#64748b', shape: 'db' },
    { label: 'ข้อมูลไหล + dot = realtime flow', color: '#2db573', shape: 'arrow' },
  ];
}
