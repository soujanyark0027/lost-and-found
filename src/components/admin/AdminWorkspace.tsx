import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileCheck2,
  GitCompare,
  History,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldAlert,
  Users,
  X,
} from 'lucide-react';
import { ITEM_STATUSES } from '../../../shared/constants.ts';
import { ApiClientError, apiRequest } from '../../lib/api.ts';
import type {
  AbuseReportItem,
  AdminMatchDetail,
  AdminMatchSummary,
  AdminReportDetail,
  AdminReportSummary,
  AdminStats,
  AdminUserItem,
  AuditLogItem,
  AuthUser,
} from '../../types/api.ts';
import { StatusIndicator } from '../ui/StatusBadge.tsx';

type AdminSection =
  | 'overview'
  | 'reports'
  | 'matches'
  | 'claims'
  | 'users'
  | 'audit'
  | 'security';

interface AdminWorkspaceProps {
  user: AuthUser;
  onLogout: () => void;
}

export function AdminWorkspace({ user, onLogout }: AdminWorkspaceProps) {
  const [section, setSection] = useState<AdminSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [reports, setReports] = useState<AdminReportSummary[]>([]);
  const [reportFilterType, setReportFilterType] = useState<string>('ALL');
  const [reportFilterStatus, setReportFilterStatus] = useState<string>('ALL');
  const [inspectedReport, setInspectedReport] = useState<AdminReportDetail | null>(null);
  const [reportStatusEdit, setReportStatusEdit] = useState<string>('PENDING');
  const [reportFlagReason, setReportFlagReason] = useState('');

  const [matches, setMatches] = useState<AdminMatchSummary[]>([]);
  const [inspectedMatch, setInspectedMatch] = useState<AdminMatchDetail | null>(null);
  const [decisionReason, setDecisionReason] = useState('');
  const [markFalseClaim, setMarkFalseClaim] = useState(false);

  const [claims, setClaims] = useState<
    Array<{
      id: string;
      match: { _id: string; similarityScore: number; confidenceBand: string; matchStatus: string } | null;
      claimingStudent: { name: string; email: string; falseClaimCount?: number } | null;
      verificationComparisonScore: number;
      claimStatus: string;
      createdAt: string;
    }>
  >([]);

  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [abuseReports, setAbuseReports] = useState<AbuseReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [currPass, setCurrPass] = useState('');
  const [newPass, setNewPass] = useState('');

  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadSectionData = useCallback(async () => {
    setErrorMsg(null);
    setLoading(true);
    try {
      if (section === 'overview') {
        const res = await apiRequest<{ stats: AdminStats }>('/api/admin/stats');
        setStats(res.stats);
      } else if (section === 'reports') {
        const params = new URLSearchParams({ limit: '25' });
        if (reportFilterType !== 'ALL') params.set('reportType', reportFilterType);
        if (reportFilterStatus !== 'ALL') params.set('status', reportFilterStatus);
        const res = await apiRequest<{ reports: AdminReportSummary[] }>(
          `/api/admin/reports?${params.toString()}`
        );
        setReports(res.reports);
      } else if (section === 'matches') {
        const res = await apiRequest<{ matches: AdminMatchSummary[] }>('/api/admin/matches?limit=25');
        setMatches(res.matches);
      } else if (section === 'claims') {
        const res = await apiRequest<{ claims: typeof claims }>('/api/admin/claims?limit=25');
        setClaims(res.claims);
      } else if (section === 'users') {
        const [uRes, aRes] = await Promise.all([
          apiRequest<{ users: AdminUserItem[] }>('/api/admin/users?limit=30'),
          apiRequest<{ abuseReports: AbuseReportItem[] }>('/api/admin/abuse-reports'),
        ]);
        setUsers(uRes.users);
        setAbuseReports(aRes.abuseReports);
      } else if (section === 'audit') {
        const res = await apiRequest<{ logs: AuditLogItem[] }>('/api/admin/audit-logs?limit=30');
        setAuditLogs(res.logs);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load administrator data.');
    } finally {
      setLoading(false);
    }
  }, [section, reportFilterType, reportFilterStatus]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  const inspectReport = async (reportId: string) => {
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ report: AdminReportDetail }>(`/api/admin/reports/${reportId}`);
      setInspectedReport(res.report);
      setReportStatusEdit(res.report.status);
      setReportFlagReason(res.report.flagReason || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not inspect report.');
    }
  };

  const handleUpdateReportStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inspectedReport) return;
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/reports/${inspectedReport.id}/status`,
        {
          method: 'PATCH',
          body: { status: reportStatusEdit, flagReason: reportFlagReason.trim() || undefined },
        }
      );
      setFeedback(res.message);
      setInspectedReport(null);
      await loadSectionData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update report status.');
    }
  };

  const inspectMatch = async (matchId: string) => {
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ match: AdminMatchDetail }>(`/api/admin/matches/${matchId}`);
      setInspectedMatch(res.match);
      setDecisionReason(res.match.adminDecision?.reason || '');
      setMarkFalseClaim(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load match comparison.');
    }
  };

  const submitMatchDecision = async (decision: 'VERIFIED' | 'REJECTED' | 'RETURNED') => {
    if (!inspectedMatch) return;
    if (decisionReason.trim().length < 4) {
      setErrorMsg('Enter an administrative decision reason (minimum 4 characters).');
      return;
    }
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/admin/matches/${inspectedMatch.id}/decision`,
        {
          method: 'POST',
          body: {
            decision,
            reason: decisionReason.trim(),
            markFalseClaim: decision === 'REJECTED' ? markFalseClaim : false,
          },
        }
      );
      setFeedback(res.message);
      setInspectedMatch(null);
      await loadSectionData();
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Failed to record decision.');
    }
  };

  const toggleUserSuspension = async (target: AdminUserItem) => {
    const nextStatus = target.accountStatus === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: { accountStatus: nextStatus, reason: `Admin status update to ${nextStatus}` },
      });
      setFeedback(res.message);
      await loadSectionData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update user status.');
    }
  };

  const resolveAbuseReport = async (id: string, status: 'REVIEWED' | 'DISMISSED') => {
    try {
      const res = await apiRequest<{ message: string }>(`/api/admin/abuse-reports/${id}`, {
        method: 'PATCH',
        body: {
          status,
          adminResolutionNotes: `Marked ${status.toLowerCase()} by campus administrator.`,
        },
      });
      setFeedback(res.message);
      await loadSectionData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to update abuse report.');
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await apiRequest<{ message: string }>('/api/auth/change-password', {
        method: 'POST',
        body: { currentPassword: currPass, newPassword: newPass },
      });
      setFeedback(res.message);
      setCurrPass('');
      setNewPass('');
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : 'Unable to update password.');
    }
  };

  const navItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'reports', label: 'Manage Reports', icon: ClipboardList },
    { id: 'matches', label: 'Manage AI Matches', icon: GitCompare },
    { id: 'claims', label: 'Manage Claims', icon: FileCheck2 },
    { id: 'users', label: 'Manage Users & Abuse', icon: Users },
    { id: 'audit', label: 'Audit Logs', icon: History },
    { id: 'security', label: 'Security Settings', icon: KeyRound },
  ];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-900 text-slate-100 lg:flex">
        <div className="border-b border-slate-800 px-6 py-5">
          <span className="font-display text-xl font-bold tracking-tight text-white">FINDIT</span>
          <p className="mt-0.5 text-xs text-slate-400">Administrator Console</p>
        </div>

        <nav aria-label="Administrator navigation" className="flex-1 space-y-1 p-3">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setFeedback(null);
                }}
                className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium transition-colors ${
                  active
                    ? 'bg-blue-700 text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-3">
          <button
            type="button"
            onClick={onLogout}
            className="flex w-full items-center gap-2.5 rounded-md px-3 py-2.5 text-sm font-medium text-red-300 hover:bg-slate-800 hover:text-red-200"
          >
            <LogOut className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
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
                <span>Admin Panel</span>
                <span className="mx-2 text-slate-400" aria-hidden="true">
                  /
                </span>
                <span className="font-semibold text-slate-900">
                  {navItems.find((i) => i.id === section)?.label}
                </span>
              </nav>
            </div>
            <span className="text-xs text-slate-600">
              Administrator: <strong className="text-slate-900">{user.name}</strong>
            </span>
          </div>

          {mobileMenuOpen && (
            <nav
              aria-label="Mobile administrator navigation"
              className="mt-3 space-y-1 border-t border-slate-200 pt-3 lg:hidden"
            >
              {navItems.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium ${
                      section === item.id ? 'bg-blue-50 text-blue-800' : 'text-slate-700'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium text-red-700"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Logout</span>
              </button>
            </nav>
          )}
        </header>

        <main className="mx-auto w-full max-w-6xl flex-1 p-6 sm:p-8">
          {errorMsg && (
            <div
              role="alert"
              className="mb-6 flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {feedback && (
            <div
              role="status"
              className="mb-6 flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
            >
              <CheckCircle2
                className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
                aria-hidden="true"
              />
              <span>{feedback}</span>
            </div>
          )}

          {/* 1. Overview */}
          {section === 'overview' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Campus Operations Overview</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Authorized system statistics. Sensitive verification checks are logged to the audit
                  trail.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { label: 'Registered Students', val: stats?.totalStudents },
                  { label: 'Lost Reports', val: stats?.totalLostReports },
                  { label: 'Found Reports', val: stats?.totalFoundReports },
                  { label: 'AI Potential Matches', val: stats?.totalMatches },
                  { label: 'Pending Verifications', val: stats?.pendingVerifications },
                  { label: 'Verified Claims', val: stats?.verifiedClaims },
                  { label: 'Returned Items', val: stats?.returnedItems },
                  { label: 'Open Abuse Reports', val: stats?.openAbuseReports },
                ].map((s) => (
                  <div key={s.label} className="rounded-lg border border-slate-200 bg-white p-5">
                    <p className="text-xs font-medium text-slate-600">{s.label}</p>
                    <p className="mt-2 font-mono-tabular text-3xl font-bold text-slate-900">
                      {loading || s.val === undefined ? '—' : s.val}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 2. Manage Reports */}
          {section === 'reports' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900">Manage Reports</h1>
                  <p className="mt-1 text-sm text-slate-600">
                    Inspect reports for authorized verification or flag duplicate/inappropriate
                    submissions.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <div>
                    <label htmlFor="adm-rep-type" className="block text-xs font-medium text-slate-600">
                      Type
                    </label>
                    <select
                      id="adm-rep-type"
                      value={reportFilterType}
                      onChange={(e) => setReportFilterType(e.target.value)}
                      className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="ALL">All Types</option>
                      <option value="LOST">LOST</option>
                      <option value="FOUND">FOUND</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="adm-rep-status" className="block text-xs font-medium text-slate-600">
                      Status
                    </label>
                    <select
                      id="adm-rep-status"
                      value={reportFilterStatus}
                      onChange={(e) => setReportFilterStatus(e.target.value)}
                      className="mt-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
                    >
                      <option value="ALL">All Statuses</option>
                      {ITEM_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Item &amp; Category</th>
                        <th className="px-4 py-3">Type</th>
                        <th className="px-4 py-3">Reporter</th>
                        <th className="px-4 py-3">Date</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {reports.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                            No reports match the current filter.
                          </td>
                        </tr>
                      ) : (
                        reports.map((r) => (
                          <tr key={r.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">{r.itemName}</p>
                              <p className="text-xs text-slate-500">
                                {r.category} · {r.colour} · {r.location}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs font-semibold">
                              {r.reportType}
                            </td>
                            <td className="px-4 py-3 text-xs text-slate-700">
                              <p className="font-medium text-slate-900">{r.reporter?.name || 'Unknown'}</p>
                              <p className="text-slate-500">{r.reporter?.email}</p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">
                              {new Date(r.date).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3">
                              <StatusIndicator status={r.status} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => inspectReport(r.id)}
                                className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                              >
                                Inspect Report
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 3. Manage AI Matches */}
          {section === 'matches' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Manage AI Matches</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Compare matched lost and found reports side-by-side, inspect private evidence, and
                  record final administrative decisions.
                </p>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Lost vs Found Pair</th>
                        <th className="px-4 py-3">AI Score</th>
                        <th className="px-4 py-3">Claim Match</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {matches.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                            No AI matches recorded yet.
                          </td>
                        </tr>
                      ) : (
                        matches.map((m) => (
                          <tr key={m.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                {m.lostReport?.itemName || 'Lost Item'} ↔{' '}
                                {m.foundReport?.itemName || 'Found Item'}
                              </p>
                              <p className="text-xs text-slate-500">
                                Lost by {m.lostReport?.reporterName || 'Student'} · Found by{' '}
                                {m.foundReport?.reporterName || 'Student'}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs font-bold text-blue-700">
                              {m.similarityScore}% ({m.confidenceBand})
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs text-slate-700">
                              {m.claimSummary
                                ? `${m.claimSummary.verificationComparisonScore}% proof overlap`
                                : 'No claim yet'}
                            </td>
                            <td className="px-4 py-3">
                              <StatusIndicator status={m.matchStatus} />
                            </td>
                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => inspectMatch(m.id)}
                                className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 whitespace-nowrap"
                              >
                                Compare &amp; Decide
                              </button>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 4. Manage Claims */}
          {section === 'claims' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Ownership Claims Queue</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Review submitted verification claims and open the linked match comparison to
                  approve or reject.
                </p>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Claiming Student</th>
                        <th className="px-4 py-3">Verification Overlap</th>
                        <th className="px-4 py-3">Claim Status</th>
                        <th className="px-4 py-3">Submitted</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {claims.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                            No ownership claims submitted yet.
                          </td>
                        </tr>
                      ) : (
                        claims.map((c) => (
                          <tr key={c.id} className="hover:bg-slate-50">
                            <td className="px-4 py-3">
                              <p className="font-semibold text-slate-900">
                                {c.claimingStudent?.name || 'Student'}
                              </p>
                              <p className="text-xs text-slate-500">
                                {c.claimingStudent?.email} · Prior false claims:{' '}
                                {c.claimingStudent?.falseClaimCount ?? 0}
                              </p>
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs font-semibold text-slate-800">
                              {c.verificationComparisonScore}%
                            </td>
                            <td className="px-4 py-3">
                              <StatusIndicator status={c.claimStatus} />
                            </td>
                            <td className="px-4 py-3 font-mono-tabular text-xs text-slate-600">
                              {new Date(c.createdAt).toLocaleDateString()}
                            </td>
                            <td className="px-4 py-3 text-right">
                              {c.match && (
                                <button
                                  type="button"
                                  onClick={() => inspectMatch(c.match!._id)}
                                  className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                                >
                                  Review Evidence
                                </button>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. Manage Users & Abuse */}
          {section === 'users' && (
            <div className="space-y-8">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">
                  Student Accounts &amp; Abuse Investigations
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  Monitor false claim history, suspend abusive accounts, and resolve student-filed
                  abuse reports.
                </p>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-3.5">
                  <h2 className="text-base font-bold text-slate-900">Registered Students</h2>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Student</th>
                        <th className="px-4 py-3">False Claims</th>
                        <th className="px-4 py-3">Account Status</th>
                        <th className="px-4 py-3 text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="px-4 py-3">
                            <p className="font-semibold text-slate-900">{u.name}</p>
                            <p className="text-xs text-slate-500">
                              {u.email} {u.studentId ? `· ${u.studentId}` : ''}
                            </p>
                          </td>
                          <td className="px-4 py-3 font-mono-tabular text-xs font-semibold">
                            {u.falseClaimCount}
                          </td>
                          <td className="px-4 py-3">
                            <StatusIndicator status={u.accountStatus} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => toggleUserSuspension(u)}
                              className={`rounded-md border px-3 py-1.5 text-xs font-semibold ${
                                u.accountStatus === 'ACTIVE'
                                  ? 'border-red-300 text-red-700 hover:bg-red-50'
                                  : 'border-emerald-300 text-emerald-700 hover:bg-emerald-50'
                              }`}
                            >
                              {u.accountStatus === 'ACTIVE'
                                ? 'Suspend Account'
                                : 'Reactivate Account'}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-200 px-5 py-3.5">
                  <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
                    <ShieldAlert className="h-4 w-4 text-amber-700" aria-hidden="true" />
                    <span>Abuse &amp; Suspicious Activity Reports</span>
                  </h2>
                </div>
                {abuseReports.length === 0 ? (
                  <p className="p-6 text-sm text-slate-500">No abuse reports filed.</p>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {abuseReports.map((a) => (
                      <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 p-5">
                        <div>
                          <p className="text-sm font-semibold text-slate-900">{a.reason}</p>
                          <p className="mt-0.5 text-xs text-slate-600">{a.details}</p>
                          <p className="mt-1 text-xs text-slate-500">
                            Filed by {a.reporter?.name || 'Student'} · Status: {a.status}
                          </p>
                        </div>
                        {a.status === 'OPEN' && (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => resolveAbuseReport(a.id, 'REVIEWED')}
                              className="rounded-md bg-blue-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800"
                            >
                              Mark Reviewed
                            </button>
                            <button
                              type="button"
                              onClick={() => resolveAbuseReport(a.id, 'DISMISSED')}
                              className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 6. Audit Logs */}
          {section === 'audit' && (
            <div className="space-y-5">
              <div>
                <h1 className="text-2xl font-bold text-slate-900">Administrator Audit Logs</h1>
                <p className="mt-1 text-sm text-slate-600">
                  Chronological record of authentication events, private inspections, and claim
                  decisions.
                </p>
              </div>

              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600">
                      <tr>
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Actor</th>
                        <th className="px-4 py-3">Action</th>
                        <th className="px-4 py-3">Target</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {auditLogs.map((log) => (
                        <tr key={log.id}>
                          <td className="px-4 py-2.5 font-mono-tabular text-slate-600">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="px-4 py-2.5">
                            {log.actor?.name || 'System'} ({log.actorRole})
                          </td>
                          <td className="px-4 py-2.5 font-mono-tabular font-semibold text-slate-900">
                            {log.action}
                          </td>
                          <td className="px-4 py-2.5 font-mono-tabular text-slate-600">
                            {log.targetType} / {log.targetId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 7. Admin Security Settings */}
          {section === 'security' && (
            <div className="mx-auto max-w-xl space-y-5">
              <h1 className="text-2xl font-bold text-slate-900">Administrator Security</h1>
              <form
                onSubmit={handlePasswordChange}
                className="space-y-4 rounded-lg border border-slate-200 bg-white p-6"
              >
                <div>
                  <label htmlFor="adm-curr" className="block text-sm font-medium text-slate-800">
                    Current Password
                  </label>
                  <input
                    id="adm-curr"
                    type="password"
                    required
                    value={currPass}
                    onChange={(e) => setCurrPass(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="adm-new" className="block text-sm font-medium text-slate-800">
                    New Password
                  </label>
                  <input
                    id="adm-new"
                    type="password"
                    required
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    className="mt-1.5 w-full rounded-md border border-slate-300 px-3.5 py-2 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800"
                >
                  Update Administrator Password
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* Inspect Report Modal */}
      {inspectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-3">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Authorized Admin Inspection · {inspectedReport.reportType}
                </p>
                <h2 className="mt-1 text-lg font-bold text-slate-900">{inspectedReport.itemName}</h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedReport(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Close
              </button>
            </div>

            <div className="mt-4 space-y-3 text-sm">
              <p>
                <strong>Reporter:</strong> {inspectedReport.reporter?.name} (
                {inspectedReport.reporter?.email})
              </p>
              <p>
                <strong>Description:</strong> {inspectedReport.description}
              </p>
              <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-700">
                  Private Distinguishing Features / Observations
                </p>
                <p className="mt-1 text-slate-900">
                  {inspectedReport.privateDistinguishingFeatures || 'None provided'}
                </p>
              </div>
              {inspectedReport.imageUrl && (
                <div>
                  <p className="text-xs font-semibold text-slate-700">Private Evidence Photo</p>
                  <img
                    src={inspectedReport.imageUrl}
                    alt={`Private evidence for ${inspectedReport.itemName}`}
                    className="mt-2 max-h-56 rounded border border-slate-200 object-contain"
                  />
                </div>
              )}
            </div>

            <form onSubmit={handleUpdateReportStatus} className="mt-5 space-y-3 border-t border-slate-200 pt-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label htmlFor="edit-rep-status" className="block text-xs font-medium text-slate-700">
                    Update Status
                  </label>
                  <select
                    id="edit-rep-status"
                    value={reportStatusEdit}
                    onChange={(e) => setReportStatusEdit(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  >
                    {ITEM_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="edit-flag-reason" className="block text-xs font-medium text-slate-700">
                    Admin Flag / Note (Optional)
                  </label>
                  <input
                    id="edit-flag-reason"
                    type="text"
                    value={reportFlagReason}
                    onChange={(e) => setReportFlagReason(e.target.value)}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
              >
                Save Report Status
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Side-by-Side Match Comparison & Decision Modal */}
      {inspectedMatch && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
        >
          <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between border-b border-slate-200 pb-4">
              <div>
                <p className="font-mono-tabular text-xs font-semibold text-blue-700">
                  AI Similarity: {inspectedMatch.similarityScore}% ({inspectedMatch.confidenceBand})
                </p>
                <h2 className="mt-1 text-xl font-bold text-slate-900">
                  Side-by-Side Verification Comparison
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setInspectedMatch(null)}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700"
              >
                Close
              </button>
            </div>

            {/* Score Breakdown */}
            <div className="mt-4 grid grid-cols-2 gap-2 rounded-md bg-slate-50 p-3 text-xs sm:grid-cols-6">
              <div>
                <span className="text-slate-500">Name/Cat (25%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.nameAndCategory}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Description (25%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.description}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Colour (15%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.colour}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Location (15%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.location}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Date/Time (10%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.dateTime}%
                </p>
              </div>
              <div>
                <span className="text-slate-500">Image (10%)</span>
                <p className="font-mono-tabular font-bold">
                  {inspectedMatch.scoreBreakdown.imageAttributes !== null
                    ? `${inspectedMatch.scoreBreakdown.imageAttributes}%`
                    : 'N/A'}
                </p>
              </div>
            </div>

            {/* Lost vs Found Side-by-Side */}
            <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-slate-200 p-4 text-sm">
                <p className="text-xs font-bold text-blue-700">LOST REPORT</p>
                <h3 className="mt-1 font-bold text-slate-900">
                  {inspectedMatch.lostReport?.itemName}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectedMatch.lostUser?.name} ({inspectedMatch.lostUser?.email})
                </p>
                <p className="mt-2 text-slate-700">{inspectedMatch.lostReport?.description}</p>
                <p className="mt-2 text-xs text-slate-600">
                  Colour: {inspectedMatch.lostReport?.colour} · Location:{' '}
                  {inspectedMatch.lostReport?.location}
                </p>
                <div className="mt-3 rounded bg-slate-50 p-2.5 text-xs">
                  <p className="font-semibold text-slate-800">Owner&apos;s Private Features:</p>
                  <p className="mt-1 text-slate-700">
                    {inspectedMatch.lostReport?.privateDistinguishingFeatures}
                  </p>
                </div>
                {inspectedMatch.lostReport?.imageUrl && (
                  <img
                    src={inspectedMatch.lostReport.imageUrl}
                    alt="Lost item private photo"
                    className="mt-3 max-h-40 rounded border border-slate-200 object-contain"
                  />
                )}
              </div>

              <div className="rounded-md border border-slate-200 p-4 text-sm">
                <p className="text-xs font-bold text-emerald-700">FOUND REPORT</p>
                <h3 className="mt-1 font-bold text-slate-900">
                  {inspectedMatch.foundReport?.itemName}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectedMatch.foundUser?.name} ({inspectedMatch.foundUser?.email})
                </p>
                <p className="mt-2 text-slate-700">{inspectedMatch.foundReport?.description}</p>
                <p className="mt-2 text-xs text-slate-600">
                  Colour: {inspectedMatch.foundReport?.colour} · Location:{' '}
                  {inspectedMatch.foundReport?.location}
                </p>
                <div className="mt-3 rounded bg-slate-50 p-2.5 text-xs">
                  <p className="font-semibold text-slate-800">Finder&apos;s Private Observations:</p>
                  <p className="mt-1 text-slate-700">
                    {inspectedMatch.foundReport?.privateDistinguishingFeatures}
                  </p>
                </div>
                {inspectedMatch.foundReport?.imageUrl && (
                  <img
                    src={inspectedMatch.foundReport.imageUrl}
                    alt="Found item private photo"
                    className="mt-3 max-h-40 rounded border border-slate-200 object-contain"
                  />
                )}
              </div>
            </div>

            {/* Ownership Claim Evidence */}
            <div className="mt-5 rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-bold text-slate-900">Ownership Verification Claim</h3>
                {inspectedMatch.claim && (
                  <span className="font-mono-tabular text-xs font-semibold text-blue-700">
                    Backend Verification Match: {inspectedMatch.claim.verificationComparisonScore}%
                  </span>
                )}
              </div>
              {inspectedMatch.claim ? (
                <div className="mt-2 space-y-2">
                  <p className="text-slate-800">
                    <strong>Claimant Verification Response:</strong>{' '}
                    {inspectedMatch.claim.verificationResponse}
                  </p>
                  {inspectedMatch.claim.finderAdditionalNote && (
                    <p className="text-slate-700">
                      <strong>Finder Note:</strong> {inspectedMatch.claim.finderAdditionalNote}
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-600">
                  Claimant has not submitted an ownership verification response yet.
                </p>
              )}
            </div>

            {/* Admin Decision Controls */}
            <div className="mt-5 space-y-3 border-t border-slate-200 pt-4">
              <div>
                <label htmlFor="adm-decision-reason" className="block text-xs font-semibold text-slate-800">
                  Administrator Decision Reason &amp; Notes
                </label>
                <textarea
                  id="adm-decision-reason"
                  rows={2}
                  value={decisionReason}
                  onChange={(e) => setDecisionReason(e.target.value)}
                  placeholder="Record verification rationale, pickup desk reference, or rejection reason..."
                  className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                />
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={markFalseClaim}
                  onChange={(e) => setMarkFalseClaim(e.target.checked)}
                />
                <span>Increment false claim counter if rejecting</span>
              </label>

              <div className="flex flex-wrap gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => submitMatchDecision('VERIFIED')}
                  className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
                >
                  Approve Claim (VERIFIED)
                </button>
                <button
                  type="button"
                  onClick={() => submitMatchDecision('RETURNED')}
                  className="rounded-md bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800"
                >
                  Mark Item Returned (RETURNED)
                </button>
                <button
                  type="button"
                  onClick={() => submitMatchDecision('REJECTED')}
                  className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                >
                  Reject Claim (REJECTED)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
