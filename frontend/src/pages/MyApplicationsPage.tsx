import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { applicationService } from '../services/applicationService';
import type { JobApplication, ApplicationMessage, ApplicationStatus } from '../types/job';

export const MyApplicationsPage: React.FC = () => {
  const [applications, setApplications] = useState<JobApplication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Active chat modal
  const [activeApp, setActiveApp] = useState<JobApplication | null>(null);
  const [messages, setMessages] = useState<ApplicationMessage[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  useEffect(() => {
    loadMyApplications();
  }, []);

  const loadMyApplications = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await applicationService.getMyApplications();
      setApplications(res.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load applications';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleWithdraw = async (applicationId: string) => {
    if (!window.confirm('Are you sure you want to withdraw this application?')) return;
    setError(null);
    setSuccess(null);
    try {
      const res = await applicationService.withdrawApplication(applicationId);
      if (res.data) {
        setSuccess('Application successfully withdrawn');
        setApplications((prev) => prev.map((a) => (a.applicationId === applicationId ? res.data! : a)));
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to withdraw application');
    }
  };

  const openChat = async (app: JobApplication) => {
    setActiveApp(app);
    setChatLoading(true);
    try {
      const res = await applicationService.getApplicationMessages(app.applicationId);
      setMessages(res.data || []);
    } catch (err) {
      console.warn('Failed to fetch messages:', err);
    } finally {
      setChatLoading(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeApp || !newMessage.trim()) return;

    try {
      const res = await applicationService.sendMessage(activeApp.applicationId, {
        message: newMessage.trim(),
      });
      if (res.data) {
        const msgItem = res.data;
        setMessages((prev) => [...prev, msgItem]);
        setNewMessage('');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to send message');
    }
  };

  const getStatusBadge = (status: ApplicationStatus) => {
    const badgeStyles: Record<ApplicationStatus, string> = {
      SUBMITTED: 'bg-primary/10 text-primary border-primary/20',
      UNDER_REVIEW: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/30',
      SHORTLISTED: 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30',
      APPROVED: 'bg-secondary-container text-on-secondary-container border-secondary/20',
      REJECTED: 'bg-error-container text-error border-error/20',
      WITHDRAWN: 'bg-surface-container text-on-surface-variant border-outline-variant/30',
    };
    const style = badgeStyles[status] || 'bg-surface-container text-on-surface-variant border-outline-variant/30';
    return (
      <span
        className={`inline-block px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider border ${style}`}
      >
        {status.replace(/_/g, ' ')}
      </span>
    );
  };

  return (
    <div>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold text-on-surface m-0">
            My Job Applications
          </h2>
          <p className="text-xs sm:text-sm text-on-surface-variant m-0 mt-1">
            Track the status of your applications, communicate with hiring managers, and view recruitment feedback.
          </p>
        </div>
        <Link
          to="/jobs"
          className="px-4 py-2 bg-primary hover:bg-secondary text-on-primary rounded-xl text-xs font-bold no-underline inline-flex items-center gap-1.5 shadow-sm transition-all self-start sm:self-auto"
        >
          <span className="material-symbols-outlined text-[16px]">work</span>
          <span>Explore More Jobs</span>
        </Link>
      </div>

      {error && (
        <div style={{ padding: '10px 14px', backgroundColor: '#FEE2E2', color: '#991B1B', borderRadius: '6px', fontSize: '13px', marginBottom: '16px' }}>
          {error}
        </div>
      )}
      {success && (
        <div style={{ padding: '10px 14px', backgroundColor: '#D1FAE5', color: '#065F46', borderRadius: '6px', fontSize: '13px', marginBottom: '16px' }}>
          {success}
        </div>
      )}

      {loading ? (
        <p style={{ color: '#6B7280' }}>Loading your applications...</p>
      ) : applications.length === 0 ? (
        <div className="bg-surface-container-lowest p-10 text-center rounded-xl border border-outline-variant/30">
          <p className="text-sm font-medium text-on-surface m-0">You have not applied for any jobs yet.</p>
          <p className="text-xs text-on-surface-variant mt-1.5 m-0">
            Visit the <Link to="/jobs" className="text-primary font-medium hover:underline">Farmer Marketplace</Link> to explore open vacancies.
          </p>
        </div>
      ) : (
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
            <thead>
              <tr className="bg-surface-container-low border-b border-outline-variant/30 text-left text-on-surface">
                <th style={{ padding: '12px 16px' }}>Application ID</th>
                <th style={{ padding: '12px 16px' }}>Job ID</th>
                <th style={{ padding: '12px 16px' }}>Date Submitted</th>
                <th style={{ padding: '12px 16px' }}>Status</th>
                <th style={{ padding: '12px 16px' }}>Review Notes</th>
                <th style={{ padding: '12px 16px', textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.map((app) => (
                <tr key={app.applicationId} className="border-b border-outline-variant/15 hover:bg-surface-container-low/50 transition-colors">
                  <td className="p-3.5 font-mono text-on-surface-variant text-xs">
                    {app.applicationId}
                  </td>
                  <td className="p-3.5">
                    <span className="font-bold text-primary">{app.jobId}</span>
                  </td>
                  <td className="p-3.5 text-on-surface text-xs">
                    {new Date(app.submittedAt).toLocaleDateString()}
                  </td>
                  <td className="p-3.5">{getStatusBadge(app.status)}</td>
                  <td className="p-3.5 text-on-surface-variant text-xs">
                    {app.reviewNotes || '—'}
                  </td>
                  <td className="p-3.5 text-right">
                    <div className="flex gap-2 justify-end">
                      <button
                        onClick={() => openChat(app)}
                        className="px-2.5 py-1 bg-surface-container hover:bg-surface-container-high text-on-surface rounded-lg text-xs font-semibold cursor-pointer border border-outline-variant/30 transition-all flex items-center gap-1"
                      >
                        <span className="material-symbols-outlined text-[14px]">chat</span>
                        <span>Messages</span>
                      </button>
                      {app.status !== 'WITHDRAWN' && app.status !== 'REJECTED' && (
                        <button
                          onClick={() => handleWithdraw(app.applicationId)}
                          className="px-2.5 py-1 bg-error-container text-error rounded-lg text-xs font-semibold cursor-pointer border border-error/20 hover:opacity-80 transition-all"
                        >
                          Withdraw
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Messaging Drawer / Modal */}
      {activeApp && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 p-6 w-full max-w-lg h-[500px] flex flex-col shadow-xl">
            <div className="flex justify-between items-center mb-3">
              <div>
                <h3 className="text-base font-semibold text-on-surface m-0">Candidate Message Thread</h3>
                <span className="text-[11px] text-on-surface-variant font-mono">Application: {activeApp.applicationId}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveApp(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer border-0 bg-transparent text-sm"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto flex flex-col gap-2 p-2.5 bg-surface-container-low rounded-lg mb-3 border border-outline-variant/30">
              {chatLoading ? (
                <p style={{ textAlign: 'center', color: '#6B7280', fontSize: '13px' }}>Loading conversation...</p>
              ) : messages.length === 0 ? (
                <p style={{ textAlign: 'center', color: '#6B7280', fontSize: '13px', margin: 'auto' }}>
                  No messages yet. Send a note to the farm hiring team!
                </p>
              ) : (
                messages.map((m) => (
                  <div
                    key={m.messageId}
                    className={`p-2.5 rounded-lg border max-w-[85%] ${
                      m.senderUid === activeApp.applicantUid
                        ? 'bg-secondary-container text-on-secondary-container border-secondary/20 self-end'
                        : 'bg-surface-container-lowest text-on-surface border-outline-variant/30 self-start'
                    }`}
                  >
                    <div className="flex justify-between gap-2.5 text-[11px] text-on-surface-variant mb-1">
                      <span className="font-semibold">{m.senderName}</span>
                      <span>{new Date(m.sentAt).toLocaleTimeString()}</span>
                    </div>
                    <div className="text-xs text-on-surface">{m.message}</div>
                  </div>
                ))
              )}
            </div>

            <form onSubmit={handleSendMessage} className="flex gap-2">
              <input
                type="text"
                placeholder="Write a message to farm manager..."
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                className="flex-1 px-3 py-2 bg-surface-container-low text-on-surface placeholder:text-outline border border-outline-variant/30 rounded-lg text-xs focus:ring-2 focus:ring-primary outline-none"
              />
              <button
                type="submit"
                disabled={!newMessage.trim()}
                className="px-4 py-2 bg-primary hover:bg-secondary text-on-primary rounded-lg text-xs font-bold border-0 cursor-pointer disabled:opacity-50 transition-all flex items-center gap-1 shadow-xs"
              >
                <span>Send</span>
                <span className="material-symbols-outlined text-[14px]">send</span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
