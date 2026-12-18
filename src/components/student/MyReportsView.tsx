import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Eye, FileText, Search, X } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { PaginationInfo, ReportSummary } from '../../types/api.ts';
import { StatusIndicator } from '../ui/StatusBadge.tsx';

interface MyReportsViewProps {
  onNavigateReport: (type: 'LOST' | 'FOUND') => void;
}

export function MyReportsView({ onNavigateReport }: MyReportsViewProps) {
  const [reports, setReports] = useState<ReportSummary[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'LOST' | 'FOUND'>('ALL');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [selectedReport, setSelectedReport] = useState<ReportSummary | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadReports = useCallback(async (page = 1) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams({ page: String(page), limit: '10' });
      if (typeFilter !== 'ALL') params.set('reportType', typeFilter);
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ reports: ReportSummary[]; pagination: PaginationInfo }>(
        `/api/reports?${params.toString()}`
      );
      setReports(res.reports);
      setPagination(res.pagination);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load your reports.');
    } finally {
      setLoading(false);
    }
  }, [typeFilter, search]);

  useEffect(() => {
    loadReports(1);
  }, [loadReports]);

  const openDetail = async (reportId: string) => {
    setDetailLoading(true);
    try {
      const res = await apiRequest<{ report: ReportSummary }>(`/api/reports/${reportId}`);
      setSelectedReport(res.report);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not load report details.');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCloseReport = async (reportId: string) => {
    try {
      await apiRequest(`/api/reports/${reportId}/close`, { method: 'PATCH' });
      setSelectedReport(null);
      await loadReports(pagination.page);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not close report.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Private Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Only reports submitted under your account appear here. Other students cannot view these
            entries.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigateReport('LOST')}
            className="rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800 whitespace-nowrap"
          >
            Report Lost Item
          </button>
          <button
            type="button"
            onClick={() => onNavigateReport('FOUND')}
            className="rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
          >
            Report Found Item
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-slate-200 bg-white p-4">
        <div>
          <span className="block text-xs font-semibold text-slate-600">Filter by Type</span>
          <div className="mt-1.5 inline-flex rounded-md bg-slate-100 p-1">
            {(['ALL', 'LOST', 'FOUND'] as const).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTypeFilter(t)}
                className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                  typeFilter === t
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {t === 'ALL' ? 'All Reports' : t === 'LOST' ? 'Lost Items' : 'Found Items'}
              </button>
            ))}
          </div>
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="my-reports-search" className="block text-xs font-semibold text-slate-600">
            Search Your Reports
          </label>
          <div className="relative mt-1.5">
            <Search
              className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
              aria-hidden="true"
            />
            <input
              id="my-reports-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Item name, location, category..."
              className="w-full rounded-md border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
            />
          </div>
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-md border border-red-200 bg-red-50 p-4 text-sm text-red-800"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-700" aria-hidden="true" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Table / Empty / Loading */}
      <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
        {loading ? (
          <div className="divide-y divide-slate-200 p-6">
            {[1, 2, 3].map((n) => (
              <div key={n} className="py-4">
                <div className="h-4 w-1/3 animate-pulse rounded bg-slate-200" />
                <div className="mt-2 h-3 w-1/2 animate-pulse rounded bg-slate-100" />
              </div>
            ))}
          </div>
        ) : reports.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 text-center">
            <FileText className="h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-base font-semibold text-slate-900">No reports submitted yet</h2>
            <p className="mt-1 max-w-md text-sm text-slate-600">
              Submit a private lost or found report to let FINDIT automatically search for matches.
            </p>
            <button
              type="button"
              onClick={() => onNavigateReport('LOST')}
              className="mt-5 rounded-md bg-blue-700 px-4 py-2 text-sm font-medium text-white hover:bg-blue-800"
            >
              Submit First Report
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="px-5 py-3">Item</th>
                  <th className="px-5 py-3">Type</th>
                  <th className="px-5 py-3">Location &amp; Colour</th>
                  <th className="px-5 py-3">Incident Date</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {reports.map((rep) => (
                  <tr key={rep.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5">
                      <p className="font-semibold text-slate-900">{rep.itemName}</p>
                      <p className="text-xs text-slate-500">{rep.category}</p>
                    </td>
                    <td className="px-5 py-3.5 font-mono-tabular text-xs font-semibold text-slate-700">
                      {rep.reportType}
                    </td>
                    <td className="px-5 py-3.5 text-slate-700">
                      <span>{rep.location}</span>
                      <span className="mx-1.5 text-slate-400" aria-hidden="true">
                        ·
                      </span>
                      <span className="text-slate-600">{rep.colour}</span>
                    </td>
                    <td className="px-5 py-3.5 font-mono-tabular text-xs text-slate-600">
                      {new Date(rep.date).toLocaleDateString()}
                    </td>
                    <td className="px-5 py-3.5">
                      <StatusIndicator status={rep.status} />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(rep.id)}
                        disabled={detailLoading}
                        className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                      >
                        <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>View Details</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-xs text-slate-600">
            <span className="font-mono-tabular">
              Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={pagination.page <= 1}
                onClick={() => loadReports(pagination.page - 1)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Previous Page
              </button>
              <button
                type="button"
                disabled={pagination.page >= pagination.totalPages}
                onClick={() => loadReports(pagination.page + 1)}
                className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                Next Page
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Own Report Detail Modal */}
      {selectedReport && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="report-detail-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-lg border border-slate-200 bg-white p-6">
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  {selectedReport.reportType} Report · {selectedReport.category}
                </p>
                <h2 id="report-detail-title" className="mt-1 text-xl font-bold text-slate-900">
                  {selectedReport.itemName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Close</span>
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm">
              <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                <StatusIndicator status={selectedReport.status} />
                <span aria-hidden="true">·</span>
                <span>Colour: {selectedReport.colour}</span>
                <span aria-hidden="true">·</span>
                <span>Location: {selectedReport.location}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono-tabular">
                  Date: {new Date(selectedReport.date).toLocaleDateString()}
                </span>
              </div>

              <div>
                <p className="font-semibold text-slate-800">Description</p>
                <p className="mt-1 text-slate-700">{selectedReport.description}</p>
              </div>

              {selectedReport.privateDistinguishingFeatures && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5">
                  <p className="text-xs font-semibold text-slate-800">
                    Your Private Verification Details (Hidden from Other Students)
                  </p>
                  <p className="mt-1 text-sm text-slate-700">
                    {selectedReport.privateDistinguishingFeatures}
                  </p>
                </div>
              )}

              {selectedReport.hasImage && (
                <div>
                  <p className="font-semibold text-slate-800">Private Uploaded Photograph</p>
                  <img
                    src={`/api/reports/${selectedReport.id}/image`}
                    alt={`Uploaded photograph for ${selectedReport.itemName}`}
                    className="mt-2 max-h-64 rounded-md border border-slate-200 object-contain"
                  />
                </div>
              )}

              {selectedReport.imageMetadata?.analyzed && (
                <div className="rounded-md border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600">
                  <p className="font-semibold text-slate-800">Extracted Object Attributes</p>
                  <p className="mt-1">
                    Type: {selectedReport.imageMetadata.objectType || 'Unspecified'} · Material:{' '}
                    {selectedReport.imageMetadata.material || 'Unspecified'} · Colours:{' '}
                    {selectedReport.imageMetadata.primaryColors?.join(', ') || 'Unspecified'}
                  </p>
                </div>
              )}
            </div>

            <div className="mt-6 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
              {!['RETURNED', 'VERIFIED', 'CLOSED'].includes(selectedReport.status) && (
                <button
                  type="button"
                  onClick={() => handleCloseReport(selectedReport.id)}
                  className="rounded-md border border-red-300 bg-white px-4 py-2 text-xs font-semibold text-red-700 hover:bg-red-50"
                >
                  Withdraw &amp; Close Report
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedReport(null)}
                className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
