import { useCallback, useEffect, useState } from 'react';
import { ArrowRight, Bell, Check, CheckCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { NotificationItem, PaginationInfo } from '../../types/api.ts';

interface NotificationsViewProps {
  onOpenMatch: (matchId: string) => void;
  onUnreadChange: () => void;
}

export function NotificationsView({ onOpenMatch, onUnreadChange }: NotificationsViewProps) {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 20,
    total: 0,
    totalPages: 1,
  });
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadNotifications = useCallback(async (page = 1) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{
        notifications: NotificationItem[];
        unreadCount: number;
        pagination: PaginationInfo;
      }>(`/api/notifications?page=${page}&limit=20`);
      setNotifications(res.notifications);
      setUnreadCount(res.unreadCount);
      setPagination(res.pagination);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications(1);
  }, [loadNotifications]);

  const markAsRead = async (id: string) => {
    try {
      await apiRequest(`/api/notifications/${id}/read`, { method: 'PATCH' });
      await loadNotifications(pagination.page);
      onUnreadChange();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update notification.');
    }
  };

  const markAllRead = async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      await loadNotifications(pagination.page);
      onUnreadChange();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not mark notifications read.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Private Notifications</h1>
          <p className="mt-1 text-sm text-slate-600">
            Alerts are sent privately when the backend matching engine identifies a candidate match.
            Unread: <span className="font-mono-tabular font-semibold">{unreadCount}</span>
          </p>
        </div>

        {unreadCount > 0 && (
          <button
            type="button"
            onClick={markAllRead}
            className="inline-flex items-center gap-2 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>Mark All as Read</span>
          </button>
        )}
      </div>

      {errorMsg && (
        <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {errorMsg}
        </div>
      )}

      <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="space-y-3 p-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-14 animate-pulse rounded bg-slate-100" />
            ))}
          </div>
        ) : notifications.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <Bell className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">No notifications yet</h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              When a lost or found report matches one of your submissions, a private alert will
              appear here.
            </p>
          </div>
        ) : (
          notifications.map((n) => (
            <div
              key={n.id}
              className={`flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center ${
                n.isRead ? 'bg-white' : 'bg-blue-50/40'
              }`}
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                  <span className={`font-semibold ${n.isRead ? 'text-slate-500' : 'text-blue-700'}`}>
                    {n.isRead ? 'Read' : 'Unread Alert'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-tabular">
                    {new Date(n.createdAt).toLocaleString()}
                  </span>
                </div>
                <h2 className="text-base font-semibold text-slate-900">{n.title}</h2>
                <p className="text-sm text-slate-600">{n.message}</p>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-2">
                {!n.isRead && (
                  <button
                    type="button"
                    onClick={() => markAsRead(n.id)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Mark Read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={async () => {
                    if (!n.isRead) {
                      await markAsRead(n.id);
                    }
                    onOpenMatch(n.matchId);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                >
                  <span>Review Match</span>
                  <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
