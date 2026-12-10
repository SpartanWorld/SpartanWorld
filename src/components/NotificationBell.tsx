import { AlertTriangle, Bell, CalendarClock, CircleAlert, Target } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFinance } from '../lib/context';
import { formatMoney, todayISO } from '../lib/finance';
import { buildNotices, type Notice, type NoticeTarget } from '../lib/notifications';

const ICON = { danger: CircleAlert, warn: AlertTriangle, info: CalendarClock, success: Target } as const;

export function NotificationBell({ onOpen }: { onOpen: (target: NoticeTarget) => void }) {
  const { stats: data } = useFinance();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const notices: Notice[] = buildNotices(data, todayISO(), (c) => formatMoney(c));
  const urgent = notices.filter((n) => n.tone === 'danger').length;

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc);
    };
  }, [open]);

  return (
    <div className="bell" ref={ref}>
      <button
        className="icon-btn"
        aria-label={notices.length ? `Сповіщення: ${notices.length}` : 'Сповіщень немає'}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <Bell aria-hidden />
        {notices.length > 0 && <span className={urgent ? 'badge' : 'badge calm'}>{notices.length}</span>}
      </button>
      {open && (
        <div className="notice-pop" role="dialog" aria-label="Сповіщення">
          <h3>Сповіщення</h3>
          {notices.length === 0 && <p className="muted small">Усе спокійно: бюджети в нормі, найближчих платежів немає.</p>}
          <ul>
            {notices.map((n) => {
              const Icon = ICON[n.tone];
              return (
                <li key={n.id}>
                  <button
                    className={`notice ${n.tone}`}
                    onClick={() => {
                      setOpen(false);
                      onOpen(n.target);
                    }}
                  >
                    <Icon aria-hidden />
                    <span>
                      <strong>{n.title}</strong>
                      <span className="muted small">{n.text}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
