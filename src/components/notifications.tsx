import { useEffect, useState, useCallback } from 'react';
import { Bell, Check } from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { Notification } from '@/lib/types';
import { formatDateTime } from '@/lib/format';

export function useNotifications() {
  const { profile } = useAuth();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unread, setUnread] = useState(0);

  const load = useCallback(async () => {
    if (!profile) return;
    const { data, error } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(30);
    if (!error && data) {
      setNotifications(data as Notification[]);
      setUnread((data as Notification[]).filter((n) => !n.read).length);
    }
  }, [profile]);

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 30000);
    return () => clearInterval(t);
  }, [load]);

  const markAllRead = useCallback(async () => {
    if (!profile || notifications.length === 0) return;
    const ids = notifications.filter((n) => !n.read).map((n) => n.id);
    if (ids.length === 0) return;
    await supabase.from('notifications').update({ read: true }).in('id', ids);
    void load();
  }, [profile, notifications, load]);

  return { notifications, unread, markAllRead, reload: load };
}

export function NotificationsPopover() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const { notifications, unread, markAllRead } = useNotifications();
  const role = profile?.role ?? 'driver';

  return (
    <div className="relative">
      <button
        onClick={() => {
          setOpen((o) => !o);
          if (!open && unread > 0) void markAllRead();
        }}
        className="relative p-2 rounded-lg text-slate-500 hover:text-slate-800 hover:bg-slate-100 transition-colors"
        aria-label="Notifications"
      >
        <Bell className="w-5 h-5" />
        {unread > 0 && (
          <span className="absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 w-80 sm:w-96 z-50 bg-white rounded-xl border border-slate-200 shadow-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 font-semibold text-sm text-slate-900">
              Notifications
            </div>
            <div className="max-h-96 overflow-y-auto divide-y divide-slate-50">
              {notifications.length === 0 && (
                <p className="text-sm text-slate-500 px-4 py-6 text-center">
                  No notifications yet.
                </p>
              )}
              {notifications.map((n) => (
                <div key={n.id} className="px-4 py-3 hover:bg-slate-50">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className={`text-sm ${n.read ? 'text-slate-600' : 'font-semibold text-slate-900'}`}>
                        {n.title}
                      </p>
                      {n.body && <p className="text-xs text-slate-500 mt-0.5">{n.body}</p>}
                      <p className="text-[11px] text-slate-400 mt-1">{formatDateTime(n.created_at)}</p>
                    </div>
                    {!n.read && <span className="w-2 h-2 rounded-full bg-teal-500 mt-1.5 shrink-0" />}
                  </div>
                </div>
              ))}
            </div>
            <div className="px-4 py-2 border-t border-slate-100 text-right">
              <span className="text-[11px] text-slate-400">
                Viewing as {role === 'admin' ? 'admin' : 'driver'}
              </span>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function NotificationDot() {
  const { unread } = useNotifications();
  if (unread === 0) return null;
  return <span className="ml-auto w-5 h-5 rounded-full bg-rose-500 text-white text-[10px] font-bold flex items-center justify-center">{unread}</span>;
}

export function MarkReadIcon({ onClick }: { onClick: () => void }) {
  return (
    <button onClick={onClick} className="p-1 text-slate-400 hover:text-teal-600" aria-label="Mark read">
      <Check className="w-4 h-4" />
    </button>
  );
}
