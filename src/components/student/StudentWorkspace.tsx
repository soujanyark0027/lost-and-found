import React, { useCallback, useEffect, useState } from 'react';
import {
  Bell,
  MessageCircle,
  CheckCircle2,
  ClipboardList,
  FilePlus2,
  GitCompare,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  PackageSearch,
  User,
  X,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '../../lib/api.ts';
import type {
  AuthUser,
  HealthStatus,
  NotificationItem,
  StudentDashboardStats,
} from '../../types/api.ts';
import { AccessibleTooltip } from '../ui/AccessibleTooltip.tsx';
import { MatchReviewView } from './MatchReviewView.tsx';
import { MyReportsView } from './MyReportsView.tsx';
import { NotificationsView } from './NotificationsView.tsx';
import { ReportFormView } from './ReportFormView.tsx';
import { PrivateChatView } from './PrivateChatView.tsx';

type StudentSection =
  | 'dashboard'
  | 'report-lost'
  | 'report-found'
  | 'my-reports'
  | 'notifications'
  | 'matches'
  | 'messages'
  | 'profile'
  | 'security';

interface StudentWorkspaceProps {
  user: AuthUser;
  health: HealthStatus | null;
  onUserUpdated: (user: AuthUser) => void;
  onLogout: () => void;
}

export function StudentWorkspace({
  user,
  health,
  onUserUpdated,
  onLogout,
}: StudentWorkspaceProps) {
  const [section, setSection] = useState<StudentSection>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<string | null>(null);

  const [stats, setStats] = useState<StudentDashboardStats>({
    totalReports: 0,
    lostReports: 0,
    foundReports: 0,
    potentialMatches: 0,
    pendingNotifications: 0,
    resolvedReports: 0,
  });
  const [recentNotifications, setRecentNotifications] = useState<NotificationItem[]>([]);
  const [dashLoading, setDashLoading] = useState(true);

  // Profile form state
  const [profName, setProfName] = useState(user.name);
  const [profStudentId, setProfStudentId] = useState(user.studentId || '');
  const [profDept, setProfDept] = useState(user.department || '');
  const [profMsg, setProfMsg] = useState<string | null>(null);
  const [profErr, setProfErr] = useState<string | null>(null);

  // Security password change state
  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [secMsg, setSecMsg] = useState<string | null>(null);
  const [secErr, setSecErr] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    setDashLoading(true);
    try {
      const res = await apiRequest<{
        stats: StudentDashboardStats;
        recentNotifications: NotificationItem[];
      }>('/api/student/dashboard');
      setStats(res.stats);
      setRecentNotifications(res.recentNotifications);
    } catch {
      // Handled gracefully
    } finally {
      setDashLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const navigate = (next: StudentSection) => {
    setSection(next);
    setMobileMenuOpen(false);
    setProfMsg(null);
    setProfErr(null);
    setSecMsg(null);
    setSecErr(null);
  };

  const openMatchReview = (matchId: string) => {
    setSelectedMatchId(matchId);
    setSection('matches');
    setMobileMenuOpen(false);
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfMsg(null);
    setProfErr(null);
    try {
      const res = await apiRequest<{ message: string; user: AuthUser }>('/api/auth/profile', {
        method: 'PATCH',
        body: {
          name: profName.trim(),
          studentId: profStudentId.trim() || undefined,
          department: profDept.trim() || undefined,
        },
      });
      onUserUpdated(res.user);
      setProfMsg(res.message);
    } catch (err) {
      setProfErr(err instanceof ApiClientError ? err.message : 'Could not update profile.');
    }
  };

  const handleResendVerification = async () => {
    setProfMsg(null);
    setProfErr(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/resend-verification', {
        method: 'POST',
      });
      setProfMsg(res.message);
    } catch (err) {
      setProfErr(err instanceof ApiClientError ? err.message : 'Unable to send verification email.');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setSecMsg(null);
    setSecErr(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: currPass, newPassword: newPass },
      });
      setSecMsg(res.message);
      setCurrPass('');
      setNewPass('');
    } catch (err) {
      setSecErr(err instanceof ApiClientError ? err.message : 'Unable to update password.');
    }
  };

  const navItems: Array<{
    id: StudentSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'report-lost', label: 'Report Lost Item', icon: PackageSearch },
      { id: 'report-found', label: 'Report Found Item', icon: FilePlus2 },
      { id: 'my-reports', label: 'My Reports', icon: ClipboardList },
      {
        id: 'notifications',
        label: 'Notifications',
        icon: Bell,
        count: stats.pendingNotifications,
      },
      { id: 'matches', label: 'Match History', icon: GitCompare, count: stats.potentialMatches },
      { id: 'messages', label: 'Private Messages', icon: MessageCircle },
      { id: 'profile', label: 'Profile', icon: User },
      { id: 'security', label: 'Security Settings', icon: KeyRound },
    ];

  const sectionLabelMap: Record<StudentSection, string> = {
    dashboard: 'Dashboard',
    'report-lost': 'Report Lost Item',
    'report-found': 'Report Found Item',
    'my-reports': 'My Reports',
    notifications: 'Notifications',
    matches: 'Match History',
    messages: 'Private Messages',
    profile: 'Profile',
    security: 'Security Settings',
  };

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-white lg:flex">
        <div className="border-b border-slate-200 px-6 py-5">
          <span className="font-display text-xl font-bold tracking-tight text-slate-900">
            FINDIT
          </span>
          <p className="mt-0.5 text-xs text-slate-500">Student Privacy Workspace</p>
        </div>

        <nav aria-label="Student navigation" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id)}
                className={`flex w-full items-center justify-between rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${active
                    ? 'bg-blue-50 text-blue-800'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                  }`}
              >
                <span className="flex items-center gap-2.5 whitespace-nowrap">
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {typeof item.count === 'number' && item.count > 0 && (
                  <span className="font-mono-tabular text-xs font-semibold text-blue-700">
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-3">
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-red-700 hover:bg-red-50"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top Bar with Breadcrumbs + Mobile Drawer Toggle */}
        <header className="border-b border-slate-200 bg-white px-6 py-3.5">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((o) => !o)}
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 lg:hidden"
              >
                {mobileMenuOpen ? (
                  <>
                    <X className="h-4 w-4" aria-hidden="true" />
                    <span>Close Menu</span>
                  </>
                ) : (
                  <>
                    <Menu className="h-4 w-4" aria-hidden="true" />
                    <span>Menu</span>
                  </>
                )}
              </button>

              <nav aria-label="Breadcrumb" className="text-sm text-slate-600">
                <span>Student Portal</span>
                <span className="mx-2 text-slate-400" aria-hidden="true">
                  /
                </span>
                <span className="font-semibold text-slate-900">{sectionLabelMap[section]}</span>
              </nav>
            </div>

            <div className="flex items-center gap-4">
              <span className="hidden text-xs text-slate-600 sm:inline">
                Signed in as <strong className="text-slate-900">{user.name}</strong>
              </span>
              <button
                type="button"
                onClick={onLogout}
                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 lg:hidden"
              >
                Logout
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile student navigation"
              className="mt-3 space-y-1 border-t border-slate-200 pt-3 lg:hidden"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = section === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`flex w-full items-center justify-between rounded-md px-3 py-2 text-sm font-medium ${active ? 'bg-blue-50 text-blue-800' : 'text-slate-700 hover:bg-slate-100'
                      }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      <span>{item.label}</span>
                    </span>
                    {typeof item.count === 'number' && item.count > 0 && (
                      <span className="font-mono-tabular text-xs font-semibold">{item.count}</span>
                    )}
                  </button>
                );
              })}
            </nav>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-6 sm:p-8">
          {/* 1. Dashboard Overview */}
          {section === 'dashboard' && (
            <div className="space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">
                    Welcome back, {user.name}
                  </h1>
                  <p className="mt-1 text-sm text-slate-600">
                    All your lost and found submissions remain private and protected from public
                    browsing.
                  </p>
                </div>

                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={() => navigate('report-lost')}
                    className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                  >
                    Report Lost Item
                  </button>
                  <button
                    type="button"
                    onClick={() => navigate('report-found')}
                    className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                  >
                    Report Found Item
                  </button>
                </div>
              </div>

              {/* 6 Key Metrics */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {[
                  { label: 'Total Reports Submitted', value: stats.totalReports },
                  { label: 'Lost Item Reports', value: stats.lostReports },
                  { label: 'Found Item Reports', value: stats.foundReports },
                  { label: 'Active Potential Matches', value: stats.potentialMatches },
                  { label: 'Unread Notifications', value: stats.pendingNotifications },
                  { label: 'Resolved & Returned Reports', value: stats.resolvedReports },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="rounded-lg border border-slate-200 bg-white p-5"
                  >
                    <p className="text-xs font-medium text-slate-600">{metric.label}</p>
                    <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                      {dashLoading ? '—' : metric.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* Recent Private Notifications */}
              <div className="rounded-lg border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
                  <h2 className="text-base font-bold text-slate-900">Recent Match Notifications</h2>
                  <button
                    type="button"
                    onClick={() => navigate('notifications')}
                    className="text-xs font-semibold text-blue-700 hover:underline"
                  >
                    View All Notifications
                  </button>
                </div>

                {recentNotifications.length === 0 ? (
                  <div className="p-6 text-sm text-slate-600">
                    No match notifications yet. Submit a lost or found report and our matching engine
                    will notify you privately when a potential match is found.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {recentNotifications.map((n) => (
                      <div
                        key={n.id}
                        className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
                      >
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{n.title}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{n.message}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openMatchReview(n.matchId)}
                          className="rounded-md border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                        >
                          Review Match
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. Report Lost Item */}
          {section === 'report-lost' && (
            <ReportFormView
              reportType="LOST"
              onSubmitted={() => {
                loadDashboard();
                navigate('my-reports');
              }}
              onCancel={() => navigate('dashboard')}
            />
          )}

          {/* 3. Report Found Item */}
          {section === 'report-found' && (
            <ReportFormView
              reportType="FOUND"
              onSubmitted={() => {
                loadDashboard();
                navigate('my-reports');
              }}
              onCancel={() => navigate('dashboard')}
            />
          )}

          {/* 4. My Reports */}
          {section === 'my-reports' && (
            <MyReportsView
              onNavigateReport={(type) =>
                navigate(type === 'LOST' ? 'report-lost' : 'report-found')
              }
            />
          )}

          {/* 5. Notifications */}
          {section === 'notifications' && (
            <NotificationsView
              onOpenMatch={openMatchReview}
              onUnreadChange={loadDashboard}
            />
          )}

          {/* 6. Match History & Review */}
          {section === 'matches' && (
            <MatchReviewView
              initialMatchId={selectedMatchId}
              onClearInitialMatch={() => setSelectedMatchId(null)}
            />
          )}

          {/* 7. Profile */}
          {section === 'messages' && <PrivateChatView user={user} />}\n\n          {section === 'profile' && (
            <div className="mx-auto max-w-2xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Student Profile</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Manage your campus contact profile. Your identity is never shown to other students
                  in match alerts.
                </p>
              </div>

              {profMsg && (
                <div
                  role="status"
                  className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
                >
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
                  <span>{profMsg}</span>
                </div>
              )}

              {profErr && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
                >
                  {profErr}
                </div>
              )}

              <form
                onSubmit={handleProfileSave}
                className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
              >
                <div>
                  <label htmlFor="prof-email" className="block text-sm font-medium text-slate-800">
                    Campus Email Address
                  </label>
                  <input
                    id="prof-email"
                    type="email"
                    disabled
                    value={user.email}
                    className="mt-1.5 w-full rounded-md border border-slate-200 bg-slate-100 px-3.5 py-2 text-sm text-slate-600"
                  />
                  <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
                    <span>
                      Verification status:{' '}
                      <strong>{user.emailVerified ? 'Verified' : 'Unverified'}</strong>
                    </span>
                    {!user.emailVerified && (
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="font-semibold text-blue-700 underline underline-offset-2"
                      >
                        {health?.services.emailDelivery.configured
                          ? 'Send Verification Email'
                          : 'Check Email Verification Service'}
                      </button>
                    )}
                  </div>
                </div>

                <div>
                  <label htmlFor="prof-name" className="block text-sm font-medium text-slate-800">
                    Full Name
                  </label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={profName}
                    onChange={(e) => setProfName(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label htmlFor="prof-sid" className="block text-sm font-medium text-slate-800">
                      Student ID
                    </label>
                    <input
                      id="prof-sid"
                      type="text"
                      value={profStudentId}
                      onChange={(e) => setProfStudentId(e.target.value)}
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                  <div>
                    <label htmlFor="prof-dept" className="block text-sm font-medium text-slate-800">
                      Department
                    </label>
                    <input
                      id="prof-dept"
                      type="text"
                      value={profDept}
                      onChange={(e) => setProfDept(e.target.value)}
                      className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                    />
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    Save Profile Changes
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 8. Security Settings */}
          {section === 'security' && (
            <div className="mx-auto max-w-2xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Account Security Settings</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Update your password to rotate your session token and revoke all previously issued
                  cookies.
                </p>
              </div>

              {secMsg && (
                <div
                  role="status"
                  className="rounded-md border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-900"
                >
                  {secMsg}
                </div>
              )}
              {secErr && (
                <div
                  role="alert"
                  className="rounded-md border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
                >
                  {secErr}
                </div>
              )}

              <form
                onSubmit={handlePasswordChange}
                className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
              >
                <div>
                  <label htmlFor="sec-curr" className="block text-sm font-medium text-slate-800">
                    Current Password
                  </label>
                  <input
                    id="sec-curr"
                    type="password"
                    required
                    value={currPass}
                    onChange={(e) => setCurrPass(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>
                <div>
                  <label htmlFor="sec-new" className="block text-sm font-medium text-slate-800">
                    New Password (8+ characters, letters &amp; numbers)
                  </label>
                  <input
                    id="sec-new"
                    type="password"
                    required
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                  />
                </div>

                <div className="flex items-center justify-between pt-2">
                  <button
                    type="submit"
                    className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                  >
                    Update Password
                  </button>
                  <AccessibleTooltip content="Changing your password immediately invalidates older session tokens.">
                    <button
                      type="button"
                      className="text-xs font-medium text-slate-600 underline underline-offset-4"
                    >
                      Session Revocation Info
                    </button>
                  </AccessibleTooltip>
                </div>
              </form>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
