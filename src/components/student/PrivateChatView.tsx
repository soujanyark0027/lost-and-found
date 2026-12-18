import React, { useCallback, useEffect, useState } from 'react';
import { MessageCircle, RefreshCw, Send, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../lib/api.ts';
import type { AuthUser } from '../../types/api.ts';

type MatchOption = {
  id: string;
  ownReport: { itemName: string; reportType: 'LOST' | 'FOUND' } | null;
  adminDecision: { decision: string };
};
type ChatMessage = {
  id: string;
  senderUserId: string;
  senderName: string;
  body: string;
  createdAt: string;
};

export function PrivateChatView({ user }: { user: AuthUser }) {
  const [matches, setMatches] = useState<MatchOption[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const loadMatches = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ matches: MatchOption[] }>('/api/matches?limit=50');
      const approved = res.matches.filter((m) => m.adminDecision?.decision === 'APPROVED');
      setMatches(approved);
      if (approved.length && !approved.some((m) => m.id === selectedId)) {
        setSelectedId(approved[0].id);
      } else if (!approved.length) {
        setSelectedId('');
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load approved matches.');
    } finally { setLoading(false); }
  }, [selectedId]);

  const loadMessages = useCallback(async () => {
    if (!selectedId) { setMessages([]); return; }
    try {
      const res = await apiRequest<{ messages: ChatMessage[] }>(`/api/chat/${selectedId}/messages`);
      setMessages(res.messages);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load messages.');
    }
  }, [selectedId]);

  useEffect(() => { loadMatches(); }, [loadMatches]);
  useEffect(() => { loadMessages(); }, [loadMessages]);
  useEffect(() => {
    if (!selectedId) return;
    const timer = window.setInterval(() => { void loadMessages(); }, 5000);
    return () => window.clearInterval(timer);
  }, [selectedId, loadMessages]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !selectedId || sending) return;
    setSending(true); setError('');
    try {
      await apiRequest(`/api/chat/${selectedId}/messages`, { method: 'POST', body: { body } });
      setDraft('');
      await loadMessages();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Message could not be sent.');
    } finally { setSending(false); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2"><MessageCircle className="h-6 w-6" /> Private Messages</h1>
        <p className="mt-1 text-sm text-slate-600">Communicate securely with the other student after an administrator approves your match.</p>
      </div>
      <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900 flex gap-3">
        <ShieldCheck className="h-5 w-5 shrink-0" />
        <p><strong>Privacy protected.</strong> Only the two students in an approved match can access this conversation. Your phone number and email address are not shown here. Please do not type personal contact details into messages.</p>
      </div>
      {error && <div role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
      {loading ? <p className="text-sm text-slate-600">Loading approved matches…</p> : matches.length === 0 ? (
        <div className="rounded-lg border border-slate-200 bg-white p-8 text-center">
          <MessageCircle className="mx-auto h-9 w-9 text-slate-400" />
          <h2 className="mt-3 font-semibold text-slate-900">No conversations available yet</h2>
          <p className="mt-1 text-sm text-slate-600">A private conversation becomes available after the administrator approves a potential match.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-4">
            <label className="text-sm font-medium text-slate-700">
              Approved match
              <select value={selectedId} onChange={(e) => setSelectedId(e.target.value)} className="mt-1 block w-full min-w-64 rounded-md border border-slate-300 bg-white px-3 py-2 text-sm">
                {matches.map((m) => <option key={m.id} value={m.id}>{m.ownReport?.itemName || 'Matched item'} ({m.ownReport?.reportType || 'MATCH'})</option>)}
              </select>
            </label>
            <button type="button" onClick={loadMessages} className="inline-flex items-center gap-2 rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50"><RefreshCw className="h-4 w-4" /> Refresh</button>
          </div>
          <div className="min-h-64 max-h-[28rem] space-y-3 overflow-y-auto bg-slate-50 p-4" aria-live="polite">
            {messages.length === 0 ? <p className="py-10 text-center text-sm text-slate-500">No messages yet. Start the conversation to coordinate the item's return.</p> : messages.map((m) => {
              const mine = m.senderUserId === user.id;
              return <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-xl px-4 py-2.5 ${mine ? 'bg-blue-700 text-white' : 'border border-slate-200 bg-white text-slate-900'}`}>
                  <p className={`mb-1 text-xs font-semibold ${mine ? 'text-blue-100' : 'text-slate-600'}`}>{mine ? 'You' : 'Other student'}</p>
                  <p className="whitespace-pre-wrap break-words text-sm">{m.body}</p>
                  <p className={`mt-1 text-right text-[10px] ${mine ? 'text-blue-100' : 'text-slate-500'}`}>{new Date(m.createdAt).toLocaleString()}</p>
                </div>
              </div>;
            })}
          </div>
          <form onSubmit={sendMessage} className="flex gap-2 border-t border-slate-200 p-3">
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000} placeholder="Write a private message…" className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-2 text-sm focus:border-blue-700 focus:outline-none" />
            <button type="submit" disabled={!draft.trim() || sending} className="inline-flex items-center gap-2 rounded-md bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800 disabled:opacity-50"><Send className="h-4 w-4" /> {sending ? 'Sending…' : 'Send'}</button>
          </form>
        </div>
      )}
    </div>
  );
}
