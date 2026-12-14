import { NavLink, Outlet, Link, useLocation } from 'react-router-dom';
import { Icon } from './Icon';
import { cx } from './ui';
import { useStore } from '../state/store';
import { useEffect, useState } from 'react';

function useOnline(): boolean {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const up = () => setOn(true), down = () => setOn(false);
    window.addEventListener('online', up); window.addEventListener('offline', down);
    return () => { window.removeEventListener('online', up); window.removeEventListener('offline', down); };
  }, []);
  return on;
}
import { daysBetween } from '../lib/dates';

const NAV = [
  { to: '/', label: 'Today', icon: 'today', end: true },
  { to: '/learn', label: 'Learn', icon: 'learn' },
  { to: '/progress', label: 'Progress', icon: 'progress' },
  { to: '/journal', label: 'Journal', icon: 'journal' },
  { to: '/content', label: 'Content', icon: 'content' },
];

export function Layout() {
  const { data, today } = useStore();
  const loc = useLocation();
  const online = useOnline();
  const theme = data.settings.theme;
  useEffect(() => {
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', dark);
    };
    apply();
    const mq = matchMedia('(prefers-color-scheme: dark)');
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [theme]);
  useEffect(() => {
    document.documentElement.classList.toggle('reduce-motion', data.settings.accessibility.reducedMotion);
  }, [data.settings.accessibility.reducedMotion]);
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);

  const lastBackup = data.settings.lastBackupAt?.slice(0, 10);
  const hasData = data.attempts.length + data.journal.length + data.content.length > 0;
  const backupDue = hasData && (!lastBackup || daysBetween(lastBackup, today) >= data.settings.backupReminderDays);

  return (
    <div className="academy-shell mx-auto flex min-h-screen max-w-3xl flex-col">
      <header className="safe-top sticky top-0 z-20 border-b border-line/70 bg-bg/90 backdrop-blur">
        <div className="flex h-14 items-center justify-between px-4">
          <Link to="/" className="font-display text-[17px] tracking-tight">The Musicianship Project</Link>
          <div className="flex items-center gap-1">
            {!online && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Offline</span>}
            <NavLink to="/settings" aria-label="Settings" className={({ isActive }) => cx('grid size-11 place-items-center rounded-xl', isActive ? 'text-accent' : 'text-muted hover:text-ink')}>
              <Icon name="settings" />
            </NavLink>
          </div>
        </div>
        {backupDue && !loc.pathname.startsWith('/settings') && (
          <Link to="/settings#data" className="block bg-warn-soft px-4 py-1.5 text-center text-xs text-ink">
            {lastBackup ? `Last backup ${daysBetween(lastBackup, today)} days ago.` : 'No backup yet.'} Your data lives only in this browser — <span className="underline">export a backup</span>.
          </Link>
        )}
      </header>
      <main className="flex-1 px-4 pb-28 pt-5">
        <Outlet />
      </main>
      <nav aria-label="Primary" className="safe-bottom fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur">
        <div className="mx-auto grid max-w-3xl grid-cols-5">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => cx('flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium', isActive ? 'text-accent' : 'text-muted')}>
              <Icon name={n.icon} className="size-6" />
              {n.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}
