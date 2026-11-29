import { TestBed } from '@angular/core/testing';
import { testProviders } from '../testing/test-providers';
import { AuthService } from '../services/auth';
import { PullToRefreshComponent, canStartPull, pullDistance, PTR_MAX } from './pull-to-refresh';

function touch(target: Element, x: number, y: number, n = 1): any {
  const t = { clientX: x, clientY: y };
  return { target, touches: Array.from({ length: n }, () => t) };
}

function scroller(top: number): HTMLElement {
  const el = document.createElement('div');
  el.style.overflowY = 'auto';
  Object.defineProperty(el, 'scrollTop', { value: top, configurable: true });
  document.body.appendChild(el);
  return el;
}

describe('ลากลงเพื่อรีเฟรช (pull-to-refresh)', () => {
  afterEach(() => { document.body.innerHTML = ''; document.body.classList.remove('swal2-shown'); });

  it('pullDistance หน่วงครึ่งหนึ่งและมีเพดาน', () => {
    expect(pullDistance(-20)).toBe(0);
    expect(pullDistance(100)).toBe(50);
    expect(pullDistance(1000)).toBe(PTR_MAX);
  });

  it('canStartPull: เริ่มได้เมื่อกล่องเลื่อนอยู่บนสุด ไม่ได้เมื่อเลื่อนลงไปแล้ว', () => {
    const top = scroller(0); const inner = document.createElement('span'); top.appendChild(inner);
    expect(canStartPull(inner)).toBe(true);
    const down = scroller(120); const inner2 = document.createElement('span'); down.appendChild(inner2);
    expect(canStartPull(inner2)).toBe(false);
  });

  it('canStartPull: ไม่เริ่มในช่องกรอก, หน้าต่าง fixed, SweetAlert ที่เปิดอยู่, data-no-ptr', () => {
    const box = scroller(0);
    const input = document.createElement('input'); box.appendChild(input);
    expect(canStartPull(input)).toBe(false);
    const modal = document.createElement('div'); modal.style.position = 'fixed';
    const btn = document.createElement('button'); modal.appendChild(btn); document.body.appendChild(modal);
    expect(canStartPull(btn)).toBe(false);
    const np = document.createElement('div'); np.setAttribute('data-no-ptr', ''); const c = document.createElement('i'); np.appendChild(c); box.appendChild(np);
    expect(canStartPull(c)).toBe(false);
    const ok = document.createElement('p'); box.appendChild(ok);
    expect(canStartPull(ok)).toBe(true);
    document.body.classList.add('swal2-shown');
    expect(canStartPull(ok)).toBe(false);
    expect(canStartPull(null)).toBe(false);
  });

  describe('คอมโพเนนต์', () => {
    let cmp: PullToRefreshComponent;
    let reload: ReturnType<typeof vi.fn>;
    beforeEach(() => {
      vi.useFakeTimers();
      TestBed.configureTestingModule({ imports: [PullToRefreshComponent], providers: testProviders });
      const f = TestBed.createComponent(PullToRefreshComponent);
      f.detectChanges();
      cmp = f.componentInstance;
      reload = vi.fn();
      cmp.reload = reload as any;
    });
    afterEach(() => { cmp.ngOnDestroy(); vi.useRealTimers(); });

    it('ลากลงเกินเกณฑ์แล้วปล่อย = รีเฟรชหน้า', () => {
      const p = document.createElement('p'); scroller(0).appendChild(p);
      cmp.onStart(touch(p, 100, 100));
      cmp.onMove(touch(p, 102, 200));
      cmp.onMove(touch(p, 102, 300));
      cmp.onEnd();
      vi.advanceTimersByTime(200);
      expect(reload).toHaveBeenCalledTimes(1);
    });

    it('ลากสั้นเกินไป / เลื่อนแนวนอน / สองนิ้ว = ไม่รีเฟรช', () => {
      const p = document.createElement('p'); scroller(0).appendChild(p);
      cmp.onStart(touch(p, 100, 100)); cmp.onMove(touch(p, 100, 160)); cmp.onEnd();
      cmp.onStart(touch(p, 100, 100)); cmp.onMove(touch(p, 200, 130)); cmp.onMove(touch(p, 220, 400)); cmp.onEnd();
      cmp.onStart(touch(p, 100, 100, 2)); cmp.onMove(touch(p, 100, 400, 2)); cmp.onEnd();
      vi.advanceTimersByTime(200);
      expect(reload).not.toHaveBeenCalled();
    });

    it('โหมดแก้ไข/ลบ (focus mode) = ไม่รีเฟรช กันข้อมูลที่ยังไม่บันทึกหาย', () => {
      TestBed.inject(AuthService).setFocusMode(true);
      const p = document.createElement('p'); scroller(0).appendChild(p);
      cmp.onStart(touch(p, 100, 100)); cmp.onMove(touch(p, 100, 400)); cmp.onEnd();
      vi.advanceTimersByTime(200);
      expect(reload).not.toHaveBeenCalled();
      TestBed.inject(AuthService).setFocusMode(false);
    });

    it('เริ่มแตะขณะกล่องเลื่อนไม่อยู่บนสุด = ไม่รีเฟรช', () => {
      const p = document.createElement('p'); scroller(50).appendChild(p);
      cmp.onStart(touch(p, 100, 100)); cmp.onMove(touch(p, 100, 400)); cmp.onEnd();
      vi.advanceTimersByTime(200);
      expect(reload).not.toHaveBeenCalled();
    });
  });
});
