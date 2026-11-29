// ตรวจเสียงตรงภาพของวิดีโอที่ตัดต่อแล้ว (29 พ.ย. 2569): นับจุดสัญญาณเวลา (4×4 px มุมซ้ายบน) ในไฟล์ .mp4
//   ถูกต้อง = จุดแรกที่ ~0 วินาที และไม่มีจุดซ้อนกันภายใน 1.5 วินาที (จุดซ้อน = เฟรมกะพริบกลางคลิป → เสียงเลื่อน ต้องถ่ายใหม่)
//   คำเตือน "จุดสัญญาณเวลาเกิน" ตอนถ่าย = มีจุดเกินในวิดีโอดิบ — ถ้าจุดเกินอยู่ก่อนเริ่มคลิป ไฟล์ที่ตัดแล้วยังถูกต้อง (ตรวจด้วยสคริปต์นี้)
// ใช้: node check-sync.js <ไฟล์.mp4 หรือโฟลเดอร์> ...
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');
const FFMPEG = require('ffmpeg-static');

function flips(file) {
    const buf = execFileSync(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', 'crop=2:2:1:1,format=gray', '-vsync', 'passthrough', '-f', 'rawvideo', '-'], { maxBuffer: 1 << 28 });
    const out = []; let prev = null;
    for (let i = 0; i * 4 + 3 < buf.length; i++) {
        const v = (buf[i * 4] + buf[i * 4 + 1] + buf[i * 4 + 2] + buf[i * 4 + 3]) / 4;
        const bit = v > 160 ? 1 : v < 90 ? 0 : prev;
        if (prev !== null && bit !== prev) out.push(i / 25);
        prev = bit;
    }
    return out;
}

const files = process.argv.slice(2).flatMap(p => fs.statSync(p).isDirectory()
    ? fs.readdirSync(p, { recursive: true }).filter(f => String(f).endsWith('.mp4')).map(f => path.join(p, String(f)))
    : [p]);
let bad = 0;
for (const f of files) {
    const t = flips(f);
    const close = t.filter((x, i) => i > 0 && x - t[i - 1] < 1.5);
    const ok = t.length > 0 && t[0] < 1.5 && close.length === 0;
    if (!ok) bad++;
    console.log(`${ok ? '✓' : '✗'} ${f} — ${t.length} จุด, เริ่ม ${t[0]?.toFixed(1)} วินาที${close.length ? `, จุดซ้อน ${close.length} (${close.slice(0, 4).map(x => x.toFixed(1)).join(', ')})` : ''}`);
}
process.exit(bad ? 1 : 0);
