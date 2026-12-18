import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Flag,
  Lock,
  ShieldCheck,
  ThumbsDown,
  ThumbsUp,
} from 'lucide-react';
import { ApiClientError, apiRequest } from '../../lib/api.ts';
import type { PaginationInfo, ParticipantMatch } from '../../types/api.ts';
import { AccessibleTooltip } from '../ui/AccessibleTooltip.tsx';
import { StatusIndicator } from '../ui/StatusBadge.tsx';

interface MatchReviewViewProps {
  initialMatchId?: string | null;
  onClearInitialMatch?: () => void;
}

export function MatchReviewView({
  initialMatchId,
  onClearInitialMatch,
}: MatchReviewViewProps) {
  const [matches, setMatches] = useState<ParticipantMatch[]>([]);
  const [pagination, setPagination] = useState<PaginationInfo>({
    page: 1,
    limit: 12,
    total: 0,
    totalPages: 1,
  });
  const [selectedMatch, setSelectedMatch] = useState<ParticipantMatch | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);

  const [verificationResponse, setVerificationResponse] = useState('');
  const [finderNote, setFinderNote] = useState('');
  const [showAbuseForm, setShowAbuseForm] = useState(false);
  const [abuseReason, setAbuseReason] = useState('Suspicious Claim Activity');
  const [abuseDetails, setAbuseDetails] = useState('');

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const loadMatches = useCallback(async (page = 1) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await apiRequest<{ matches: ParticipantMatch[]; pagination: PaginationInfo }>(
        `/api/matches?page=${page}&limit=12`
      );
      setMatches(res.matches);
      setPagination(res.pagination);

      if (initialMatchId) {
        const found = res.matches.find((m) => m.id === initialMatchId);
        if (found) {
          setSelectedMatch(found);
        } else {
          const single = await apiRequest<{ match: ParticipantMatch }>(
            `/api/matches/${initialMatchId}`
          );
          setSelectedMatch(single.match);
        }
        onClearInitialMatch?.();
      } else if (res.matches.length > 0 && !selectedMatch) {
        setSelectedMatch(res.matches[0]);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load potential matches.');
    } finally {
      setLoading(false);
    }
  }, [initialMatchId, onClearInitialMatch, selectedMatch]);

  useEffect(() => {
    loadMatches(1);
  }, [loadMatches]);

  const refreshSelected = async (matchId: string) => {
    const [listRes, singleRes] = await Promise.all([
      apiRequest<{ matches: ParticipantMatch[]; pagination: PaginationInfo }>(
        `/api/matches?page=${pagination.page}&limit=12`
      ),
      apiRequest<{ match: ParticipantMatch }>(`/api/matches/${matchId}`),
    ]);
    setMatches(listRes.matches);
    setPagination(listRes.pagination);
    setSelectedMatch(singleRes.match);
  };

  const handleParticipate = async (matchId: string, decision: 'ACCEPTED' | 'DECLINED') => {
    setErrorMsg(null);
    setSuccessMsg(null);
    setActionLoading(true);
    try {
      const res = await apiRequest<{ message: string }>(`/api/matches/${matchId}/respond`, {
        method: 'POST',
        body: { decision },
      });
      setSuccessMsg(res.message);
      await refreshSelected(matchId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update participation.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleClaimSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatch) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (verificationResponse.trim().length < 5) {
      setErrorMsg('Please describe specific identifying details (at least 5 characters).');
      return;
    }

    setActionLoading(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/matches/${selectedMatch.id}/claim`,
        {
          method: 'POST',
          body: { verificationResponse: verificationResponse.trim() },
        }
      );
      setSuccessMsg(res.message);
      setVerificationResponse('');
      await refreshSelected(selectedMatch.id);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiClientError ? err.message : 'Unable to submit ownership verification.'
      );
    } finally {
      setActionLoading(false);
    }
  };

  const handleFinderConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatch) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (finderNote.trim().length < 4) {
      setErrorMsg('Enter a brief confirmation note (at least 4 characters).');
      return;
    }

    setActionLoading(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/matches/${selectedMatch.id}/finder-confirm`,
        {
          method: 'POST',
          body: { finderAdditionalNote: finderNote.trim() },
        }
      );
      setSuccessMsg(res.message);
      setFinderNote('');
      await refreshSelected(selectedMatch.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to record confirmation.');
    } finally {
      setActionLoading(false);
    }
  };

  const handleReportAbuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMatch) return;
    setErrorMsg(null);
    setSuccessMsg(null);

    if (abuseDetails.trim().length < 10) {
      setErrorMsg('Please provide at least 10 characters explaining your concern.');
      return;
    }

    setActionLoading(true);
    try {
      const res = await apiRequest<{ message: string }>(
        `/api/matches/${selectedMatch.id}/report-abuse`,
        {
          method: 'POST',
          body: { reason: abuseReason, details: abuseDetails.trim() },
        }
      );
      setSuccessMsg(res.message);
      setAbuseDetails('');
      setShowAbuseForm(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit report.');
    } finally {
      setActionLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Match Review &amp; Verification</h1>
        <p className="mt-1 text-sm text-slate-600">
          Review potential matches detected for your reports. The opposite party&apos;s personal
          details, full report, and private features are never exposed.
        </p>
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

      {successMsg && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-md border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900"
        >
          <CheckCircle2
            className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <span>{successMsg}</span>
        </div>
      )}

      {loading ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8">
          <div className="h-6 w-1/3 animate-pulse rounded bg-slate-200" />
          <div className="mt-4 h-32 animate-pulse rounded bg-slate-100" />
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-12 text-center">
          <ShieldCheck className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-base font-semibold text-slate-900">
            No potential matches detected yet
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            When another student submits a compatible report, the automated matching engine will
            create a private verification alert here.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left list of participant's matches */}
          <div className="space-y-3 lg:col-span-4">
            <h2 className="text-sm font-semibold text-slate-700">
              Your Match Alerts ({pagination.total})
            </h2>
            <div className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
              {matches.map((m) => {
                const isSelected = selectedMatch?.id === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelectedMatch(m);
                      setErrorMsg(null);
                      setSuccessMsg(null);
                    }}
                    className={`w-full p-4 text-left transition-colors ${
                      isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-tabular text-xs font-semibold text-blue-700">
                        {m.similarityScore}% {m.confidenceBand}
                      </span>
                      <StatusIndicator status={m.matchStatus} />
                    </div>
                    <p className="mt-1.5 font-semibold text-slate-900">
                      {m.ownReport?.itemName || 'Matched Report'}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Your role: {m.ownRole === 'LOST_REPORTER' ? 'Lost Item Owner' : 'Finder'} ·{' '}
                      <span className="font-mono-tabular">
                        {new Date(m.createdAt).toLocaleDateString()}
                      </span>
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Match Verification Panel */}
          <div className="lg:col-span-8">
            {selectedMatch && (
              <div className="space-y-6 rounded-lg border border-slate-200 bg-white p-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <p className="text-xs font-medium text-slate-500">
                      {selectedMatch.ownRole === 'LOST_REPORTER'
                        ? 'Potential Match for Your Lost Item'
                        : 'Potential Match for Item You Found'}
                    </p>
                    <h2 className="mt-1 text-xl font-bold text-slate-900">
                      {selectedMatch.ownReport?.itemName || 'Item Verification Case'}
                    </h2>
                    <p className="mt-1 text-xs text-slate-600">
                      {selectedMatch.ownReport?.category} · {selectedMatch.ownReport?.location} ·{' '}
                      <span className="font-mono-tabular">
                        {selectedMatch.ownReport?.date
                          ? new Date(selectedMatch.ownReport.date).toLocaleDateString()
                          : ''}
                      </span>
                    </p>
                  </div>

                  <div className="text-right">
                    <StatusIndicator status={selectedMatch.matchStatus} />
                    <div className="mt-1 flex items-center justify-end gap-1.5">
                      <span className="font-mono-tabular text-sm font-bold text-slate-900">
                        {selectedMatch.similarityScore}% Confidence ({selectedMatch.confidenceBand})
                      </span>
                      <AccessibleTooltip content="AI similarity identifies possible matches only. Final ownership requires verification and administrator approval.">
                        <button
                          type="button"
                          className="text-xs font-medium text-blue-700 underline underline-offset-2"
                        >
                          How Scored
                        </button>
                      </AccessibleTooltip>
                    </div>
                  </div>
                </div>

                {/* Generalized Match Highlights (Never reveals opposite full report) */}
                <div>
                  <h3 className="text-sm font-semibold text-slate-900">
                    Privacy-Preserving Match Indicators
                  </h3>
                  <ul className="mt-2 space-y-1.5 text-sm text-slate-700">
                    {selectedMatch.matchHighlights.length > 0 ? (
                      selectedMatch.matchHighlights.map((h) => (
                        <li key={h} className="flex items-center gap-2">
                          <CheckCircle2
                            className="h-4 w-4 shrink-0 text-emerald-700"
                            aria-hidden="true"
                          />
                          <span>{h}</span>
                        </li>
                      ))
                    ) : (
                      <li className="text-slate-600">
                        Attribute similarity detected across item category and timeframe.
                      </li>
                    )}
                  </ul>
                </div>

                {/* Participation Status & Actions */}
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Step 1: Participation Confirmation
                  </h3>
                  <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-slate-700">
                    <span>
                      Your status:{' '}
                      <strong>{selectedMatch.studentResponses.ownResponse.status}</strong>
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      Other reporter status:{' '}
                      <strong>{selectedMatch.studentResponses.otherPartyStatus}</strong>
                    </span>
                  </div>

                  {selectedMatch.studentResponses.ownResponse.status === 'PENDING' &&
                    !['VERIFIED', 'RETURNED', 'REJECTED', 'CLOSED'].includes(
                      selectedMatch.matchStatus
                    ) && (
                      <div className="mt-4 flex flex-wrap gap-3">
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleParticipate(selectedMatch.id, 'ACCEPTED')}
                          className="inline-flex items-center gap-1.5 rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                        >
                          <ThumbsUp className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Accept &amp; Participate in Verification</span>
                        </button>
                        <button
                          type="button"
                          disabled={actionLoading}
                          onClick={() => handleParticipate(selectedMatch.id, 'DECLINED')}
                          className="inline-flex items-center gap-1.5 rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                        >
                          <ThumbsDown className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Decline Match</span>
                        </button>
                      </div>
                    )}
                </div>

                {/* Step 2: Verification Response (Role-specific) */}
                {!['REJECTED', 'CLOSED', 'RETURNED'].includes(selectedMatch.matchStatus) && (
                  <div className="rounded-md border border-slate-200 p-4">
                    <div className="flex items-center gap-2">
                      <Lock className="h-4 w-4 text-blue-700" aria-hidden="true" />
                      <h3 className="text-sm font-semibold text-slate-900">
                        Step 2:{' '}
                        {selectedMatch.ownRole === 'LOST_REPORTER'
                          ? 'Submit Ownership Verification Proof'
                          : 'Confirm Found Item Custody'}
                      </h3>
                    </div>

                    {selectedMatch.ownRole === 'LOST_REPORTER' ? (
                      selectedMatch.claim ? (
                        <div className="mt-3 text-sm text-slate-700">
                          <p>
                            Your verification claim has been submitted (
                            <StatusIndicator status={selectedMatch.claim.claimStatus} />
                            ). A campus administrator will review your evidence alongside the found
                            report.
                          </p>
                        </div>
                      ) : (
                        <form onSubmit={handleClaimSubmit} className="mt-3 space-y-3">
                          <label
                            htmlFor="verification-proof"
                            className="block text-xs font-medium text-slate-700"
                          >
                            Describe private identifying details only the rightful owner would know
                            (e.g., contents inside, engraving, sticker, exact marks). This is never
                            shown to the finder.
                          </label>
                          <textarea
                            id="verification-proof"
                            rows={3}
                            required
                            value={verificationResponse}
                            onChange={(e) => setVerificationResponse(e.target.value)}
                            placeholder="Enter specific private verification details..."
                            className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                          />
                          <button
                            type="submit"
                            disabled={actionLoading}
                            className="rounded-md bg-blue-700 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50"
                          >
                            {actionLoading ? 'Submitting Claim...' : 'Submit Claim for Admin Review'}
                          </button>
                        </form>
                      )
                    ) : (
                      <form onSubmit={handleFinderConfirm} className="mt-3 space-y-3">
                        <label
                          htmlFor="finder-note"
                          className="block text-xs font-medium text-slate-700"
                        >
                          Confirm item availability or share an additional private observation for the
                          administrator (never shared with the claimant).
                        </label>
                        <textarea
                          id="finder-note"
                          rows={2}
                          required
                          value={finderNote}
                          onChange={(e) => setFinderNote(e.target.value)}
                          placeholder="e.g., Item is stored safely at Campus Security Desk / ready for verification..."
                          className="w-full rounded-md border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700/20"
                        />
                        <button
                          type="submit"
                          disabled={actionLoading}
                          className="rounded-md bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-50"
                        >
                          {actionLoading ? 'Saving Note...' : 'Submit Finder Confirmation'}
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {/* Step 3: Administrator Decision Summary */}
                <div className="rounded-md border border-slate-200 bg-slate-50 p-4 text-sm">
                  <h3 className="font-semibold text-slate-900">Step 3: Administrator Decision</h3>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-slate-700">
                    <StatusIndicator status={selectedMatch.adminDecision.decision} />
                    {selectedMatch.adminDecision.decidedAt && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono-tabular">
                          Decided: {new Date(selectedMatch.adminDecision.decidedAt).toLocaleString()}
                        </span>
                      </>
                    )}
                  </div>
                  {selectedMatch.adminDecision.reason && (
                    <p className="mt-2 text-sm text-slate-700">
                      Notes: {selectedMatch.adminDecision.reason}
                    </p>
                  )}
                </div>

                {/* Abuse Report Trigger */}
                <div className="border-t border-slate-200 pt-4">
                  <button
                    type="button"
                    onClick={() => setShowAbuseForm((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-red-700"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{showAbuseForm ? 'Hide Abuse Report Form' : 'Report Suspicious Activity'}</span>
                  </button>

                  {showAbuseForm && (
                    <form onSubmit={handleReportAbuse} className="mt-3 space-y-3 rounded-md border border-slate-200 p-4">
                      <div>
                        <label htmlFor="abuse-reason" className="block text-xs font-medium text-slate-800">
                          Concern Category
                        </label>
                        <select
                          id="abuse-reason"
                          value={abuseReason}
                          onChange={(e) => setAbuseReason(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        >
                          <option value="Suspicious Claim Activity">Suspicious Claim Activity</option>
                          <option value="Duplicate or Spam Report">Duplicate or Spam Report</option>
                          <option value="Inappropriate Content">Inappropriate Content</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="abuse-details" className="block text-xs font-medium text-slate-800">
                          Details for Administrator Review
                        </label>
                        <textarea
                          id="abuse-details"
                          rows={2}
                          required
                          value={abuseDetails}
                          onChange={(e) => setAbuseDetails(e.target.value)}
                          className="mt-1 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={actionLoading}
                        className="rounded-md bg-red-700 px-4 py-2 text-xs font-semibold text-white hover:bg-red-800"
                      >
                        Submit Abuse Report
                      </button>
                    </form>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
