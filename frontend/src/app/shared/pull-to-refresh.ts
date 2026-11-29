import { Component, ElementRef, NgZone, OnDestroy, OnInit, inject } from '@angular/core';
import { AuthService } from '../services/auth';

// ลากลงเพื่อรีเฟรชบนโทรศัพท์/แท็บเล็ต (29 พ.ย. 2569)
// ระบบตั้ง html/body overflow: hidden และให้เนื้อหาเลื่อนในกล่องภายใน (Page Sizing Pattern) → เบราว์เซอร์ไม่ทำ pull-to-refresh เอง
// ตัวนี้ฟัง touch ทั้งเอกสาร (passive — ไม่ขวางการเลื่อน) เริ่มลากได้เมื่อทุกกล่องเลื่อนที่อยู่ใต้นิ้วอยู่บนสุดแล้ว

export const PTR_THRESHOLD = 70;   // ระยะ (หลังหน่วง) ที่ปล่อยแล้วรีเฟรช
export const PTR_MAX = 110;
export const PTR_DAMP = 0.5;

/** ระยะที่แสดงจากระยะนิ้วจริง (หน่วงครึ่งหนึ่ง สูงสุด PTR_MAX) */
export function pullDistance(dy: number): number {
  return dy <= 0 ? 0 : Math.min(PTR_MAX, Math.round(dy * PTR_DAMP));
}

const BLOCK_SELECTOR = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], .swal2-container, [data-no-ptr], .ms-fly';

/** เริ่มลากรีเฟรชจากจุดที่แตะได้หรือไม่ — ทุกกล่องเลื่อนแนวตั้งที่ครอบอยู่ต้องอยู่บนสุด, ไม่อยู่ในช่องกรอก/หน้าต่าง/ชั้นลอย (position fixed) */
export function canStartPull(target: EventTarget | null, doc: Document = document): boolean {
  if (!(target instanceof Element)) return false;
  if (doc.body.classList.contains('swal2-shown')) return false;
  if (target.closest(BLOCK_SELECTOR)) return false;
  const win = doc.defaultView || window;
  for (let el: Element | null = target; el && el !== doc.documentElement; el = el.parentElement) {
    const cs = win.getComputedStyle(el);
    if (cs.position === 'fixed') return false; // เมนูมือถือ / หน้าต่างแบบ fixed inset-0
    const oy = cs.overflowY;
    if ((oy === 'auto' || oy === 'scroll') && (el as HTMLElement).scrollTop > 0) return false;
  }
  return true;
}

@Component({
  selector: 'app-pull-to-refresh',
  standalone: true,
  template: `
    <div class="ptr" aria-hidden="true">
      <div class="ptr-bubble"><i class="fas fa-arrow-down ptr-icon"></i></div>
      <span class="ptr-text"></span>
    </div>`,
  styles: [`
    :host { position: fixed; left: 0; right: 0; top: 0; z-index: 2147483000; pointer-events: none; display: flex; justify-content: center; }
    .ptr { display: flex; flex-direction: column; align-items: center; gap: 4px; transform: translateY(-60px); opacity: 0; }
    .ptr.anim { transition: transform .2s ease, opacity .2s ease; }
    .ptr-bubble { width: 40px; height: 40px; border-radius: 9999px; background: #fff; box-shadow: 0 4px 14px rgba(0,0,0,.18);
      display: flex; align-items: center; justify-content: center; color: #059669; font-size: 16px; }
    .ptr-icon { transition: transform .15s ease; }
    .ptr.ready .ptr-icon { transform: rotate(180deg); }
    .ptr-text { font-size: 12px; font-weight: 600; color: #065f46; background: rgba(255,255,255,.9); padding: 2px 10px; border-radius: 9999px; }
    :host-context(.dark) .ptr-bubble { background: #1f2f35; color: #5eead4; }
    :host-context(.dark) .ptr-text { background: rgba(31,47,53,.92); color: #99f6e4; }
  `],
})
export class PullToRefreshComponent implements OnInit, OnDestroy {
  private zone = inject(NgZone);
  private host = inject(ElementRef<HTMLElement>);
  private auth = inject(AuthService);

  private focusMode = false;
  private sub: any;
  private startX = 0;
  private startY = 0;
  private tracking = false;
  private pulling = false;
  private dist = 0;
  private refreshing = false;
  private off: Array<() => void> = [];

  /** ทดแทนได้ในชุดทดสอบ */
  reload = () => location.reload();

  ngOnInit() {
    this.sub = this.auth.focusMode$.subscribe(v => this.focusMode = v);
    if (typeof window === 'undefined') return;
    this.zone.runOutsideAngular(() => {
      const opt: AddEventListenerOptions = { passive: true, capture: true };
      const on = (type: string, fn: (e: TouchEvent) => void) => {
        document.addEventListener(type, fn as EventListener, opt);
        this.off.push(() => document.removeEventListener(type, fn as EventListener, opt));
      };
      on('touchstart', e => this.onStart(e));
      on('touchmove', e => this.onMove(e));
      on('touchend', () => this.onEnd());
      on('touchcancel', () => this.cancel());
    });
  }

  ngOnDestroy() {
    this.off.forEach(f => f());
    this.sub?.unsubscribe?.();
  }

  onStart(e: TouchEvent) {
    this.tracking = false;
    if (this.refreshing || this.focusMode || e.touches.length !== 1) return;
    if (!canStartPull(e.target)) return;
    this.tracking = true;
    this.pulling = false;
    this.startX = e.touches[0].clientX;
    this.startY = e.touches[0].clientY;
  }

  onMove(e: TouchEvent) {
    if (!this.tracking) return;
    if (e.touches.length !== 1) { this.cancel(); return; }
    const dx = e.touches[0].clientX - this.startX;
    const dy = e.touches[0].clientY - this.startY;
    if (!this.pulling) {
      if (dy < 0 || Math.abs(dx) > Math.abs(dy)) {        // เลื่อนขึ้น / เลื่อนแนวนอน (ตารางกว้าง) = ไม่ใช่การลากรีเฟรช
        if (Math.abs(dx) > 8 || dy < -8) this.tracking = false;
        return;
      }
      if (dy < 10) return;
      this.pulling = true;
    }
    this.dist = pullDistance(dy);
    this.render(false);
  }

  onEnd() {
    if (!this.tracking) return;
    this.tracking = false;
    if (this.pulling && this.dist >= PTR_THRESHOLD) {
      this.refreshing = true;
      this.dist = PTR_THRESHOLD;
      this.render(true, 'กำลังรีเฟรช...');
      const icon = this.el('.ptr-icon');
      if (icon) icon.className = 'fas fa-spinner fa-spin ptr-icon';
      setTimeout(() => this.reload(), 150);
      return;
    }
    this.cancel();
  }

  cancel() {
    this.tracking = false;
    this.pulling = false;
    this.dist = 0;
    this.render(true);
  }

  private el(sel: string): HTMLElement | null {
    return (this.host.nativeElement as HTMLElement).querySelector(sel);
  }

  private render(anim: boolean, text?: string) {
    const box = this.el('.ptr');
    if (!box) return;
    const ready = this.dist >= PTR_THRESHOLD;
    box.classList.toggle('anim', anim);
    box.classList.toggle('ready', ready);
    box.style.transform = `translateY(${this.dist - 60}px)`;
    box.style.opacity = this.dist > 0 ? String(Math.min(1, this.dist / PTR_THRESHOLD)) : '0';
    const t = this.el('.ptr-text');
    if (t) {
      t.textContent = text || (ready ? 'ปล่อยเพื่อรีเฟรช' : 'ลากลงเพื่อรีเฟรช');
      t.style.display = this.dist > 0 ? '' : 'none';
    }
  }
}
