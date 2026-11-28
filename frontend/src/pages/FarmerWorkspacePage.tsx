import React, { useState, useEffect, useCallback } from 'react';
import { useAuth } from '../context/AuthContext';
import { assignmentService } from '../services/assignmentService';
import { paymentService } from '../services/paymentService';
import type { FieldAssignment } from '../types/assignment';
import type { Field } from '../types/field';
import type { PaymentRecord } from '../types/payment';
import { FieldMonitoringPanel } from '../components/monitoring/FieldMonitoringPanel';
import { AssignmentReviewModal } from '../components/review/AssignmentReviewModal';

export const FarmerWorkspacePage: React.FC = () => {
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<'active' | 'history' | 'payments'>('active');
  const [assignments, setAssignments] = useState<FieldAssignment[]>([]);
  const [historyAssignments, setHistoryAssignments] = useState<FieldAssignment[]>([]);
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [reviewModalAssignment, setReviewModalAssignment] = useState<FieldAssignment | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [activeCursor, setActiveCursor] = useState<string | null>(null);
  const [historyCursor, setHistoryCursor] = useState<string | null>(null);
  const [pageLoading, setPageLoading] = useState(false);

  // Field details modal
  const [selectedFieldDetails, setSelectedFieldDetails] = useState<Field | null>(null);

  const loadAssignments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (activeTab === 'active') {
        const resp = await assignmentService.fetchMyActiveAssignments();
        setAssignments(resp.data?.items || []);
        setActiveCursor(resp.data?.nextCursor || null);
      } else if (activeTab === 'history') {
        const resp = await assignmentService.fetchMyAssignmentHistory();
        setHistoryAssignments(resp.data?.items || []);
        setHistoryCursor(resp.data?.nextCursor || null);
      } else {
        const resp = await paymentService.listMyPayments();
        setPayments(resp.data || []);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load workspace data';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  const loadMore = async () => {
    const cursor = activeTab === 'active' ? activeCursor : historyCursor;
    if (!cursor) return;
    setPageLoading(true);
    setError(null);
    try {
      const resp = activeTab === 'active'
        ? await assignmentService.fetchMyActiveAssignments(cursor)
        : await assignmentService.fetchMyAssignmentHistory(cursor);
      const items = resp.data?.items || [];
      if (activeTab === 'active') {
        setAssignments((previous) => [...previous, ...items.filter((next) => !previous.some((item) => item.assignmentId === next.assignmentId))]);
        setActiveCursor(resp.data?.nextCursor || null);
      } else {
        setHistoryAssignments((previous) => [...previous, ...items.filter((next) => !previous.some((item) => item.assignmentId === next.assignmentId))]);
        setHistoryCursor(resp.data?.nextCursor || null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load the next page');
    } finally {
      setPageLoading(false);
    }
  };

  useEffect(() => {
    loadAssignments();
  }, [loadAssignments]);

  const handleInspectField = async (fieldId: string) => {
    setError(null);
    try {
      const resp = await assignmentService.fetchMyAssignedField(fieldId);
      setSelectedFieldDetails(resp.data || null);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to load field operational details';
      setError(msg);
    }
  };

  return (
    <div>
      {/* Header */}
      <div className="bg-surface-container-lowest p-6 rounded-2xl border border-outline-variant/30 mb-6 shadow-sm">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-on-surface m-0 mb-1.5 flex items-center gap-2">
              <span>🌾</span> Farmer Operational Workspace
            </h2>
            <p className="text-xs sm:text-sm text-on-surface-variant m-0">
              Field-scoped access to fields you are actively assigned to. Crop analysis and soil telemetry are not available in this milestone.
            </p>
          </div>
          <div className="text-right p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 shrink-0">
            <span className="text-[10px] text-on-surface-variant block uppercase font-bold">Farmer UID:</span>
            <code className="text-xs font-bold text-primary">{user?.uid}</code>
          </div>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-2.5 mt-5 border-b border-outline-variant/20 pb-3">
          <button
            onClick={() => setActiveTab('active')}
            className={`px-4 py-2 text-xs font-bold rounded-lg border-0 cursor-pointer transition-colors ${
              activeTab === 'active'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            Active Field Assignments ({assignments.length})
          </button>
          <button
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2 text-xs font-bold rounded-lg border-0 cursor-pointer transition-colors ${
              activeTab === 'history'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            Assignment History
          </button>
          <button
            onClick={() => setActiveTab('payments')}
            className={`px-4 py-2 text-xs font-bold rounded-lg border-0 cursor-pointer transition-colors ${
              activeTab === 'payments'
                ? 'bg-primary text-on-primary shadow-xs'
                : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
            }`}
          >
            💰 Payments Received ({payments.length})
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-error-container text-error text-xs font-medium border border-error/20 flex items-center gap-2 mb-5">
          <span className="material-symbols-outlined text-[18px]">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Main Content Area */}
      {loading ? (
        <div className="p-8 text-center text-on-surface-variant text-sm">
          Loading your assigned fields...
        </div>
      ) : activeTab === 'active' ? (
        <div>
          {assignments.length === 0 ? (
            <div className="bg-surface-container-lowest p-10 rounded-xl border border-outline-variant/30 text-center">
              <div style={{ fontSize: '36px', marginBottom: '12px' }}>🌱</div>
              <h3 className="text-lg font-semibold text-on-surface mb-2">No Active Field Assignments</h3>
              <p className="text-xs text-on-surface-variant max-w-md mx-auto m-0">
                You do not currently have any active field assignments. Once a farm manager or owner assigns you to a field, it will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {assignments.map((asgn) => (
                <div
                  key={asgn.assignmentId}
                  className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 p-5 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <div>
                        <span className="text-[11px] text-primary font-semibold">
                          Farm: {asgn.farmId}
                        </span>
                        <h4 className="text-base font-bold text-on-surface m-0 mt-1">
                          {asgn.fieldId}
                        </h4>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[11px] font-bold">
                        ACTIVE
                      </span>
                    </div>

                    <div className="text-xs text-on-surface-variant mb-2">
                      <strong className="text-on-surface">Permissions:</strong> {asgn.permissions.join(', ')}
                    </div>
                    <div className="text-[11px] text-on-surface-variant mb-4">
                      Assigned on {new Date(asgn.assignedAt).toLocaleDateString()} by manager
                    </div>
                  </div>

                  <button
                    onClick={() => handleInspectField(asgn.fieldId)}
                    className="w-full py-2 px-3.5 bg-primary hover:bg-secondary text-on-primary rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors border-0"
                  >
                    🔍 View Operational Details
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeTab === 'history' ? (
        /* History Tab */
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
          {historyAssignments.length === 0 ? (
            <div className="p-8 text-center text-on-surface-variant text-xs">
              No past assignment records found.
            </div>
          ) : (
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '13px' }}>
              <thead>
                <tr className="bg-surface-container-low border-b border-outline-variant/30 text-on-surface">
                  <th style={{ padding: '12px 16px' }}>Field ID</th>
                  <th style={{ padding: '12px 16px' }}>Farm ID</th>
                  <th style={{ padding: '12px 16px' }}>Status</th>
                  <th style={{ padding: '12px 16px' }}>Assigned Date</th>
                  <th style={{ padding: '12px 16px' }}>Release Reason</th>
                  <th style={{ padding: '12px 16px', textAlign: 'center' }}>Review</th>
                </tr>
              </thead>
              <tbody>
                {historyAssignments.map((h) => (
                  <tr key={h.assignmentId} className="border-b border-outline-variant/15 hover:bg-surface-container-low/50 transition-colors">
                    <td className="p-3.5 font-bold text-on-surface">{h.fieldId}</td>
                    <td className="p-3.5 text-on-surface-variant">{h.farmId}</td>
                    <td className="p-3.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                          h.status === 'ACTIVE'
                            ? 'bg-secondary-container text-on-secondary-container'
                            : 'bg-error-container text-error'
                        }`}
                      >
                        {h.status}
                      </span>
                    </td>
                    <td className="p-3.5 text-on-surface-variant">
                      {new Date(h.assignedAt).toLocaleDateString()}
                    </td>
                    <td className={`p-3.5 text-on-surface-variant ${h.releaseReason ? 'italic' : ''}`}>
                      {h.releaseReason || '—'}
                    </td>
                    <td className="p-3.5 text-center">
                      <button
                        onClick={() => setReviewModalAssignment(h)}
                        className="px-2.5 py-1 text-[11px] font-bold rounded bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/30 hover:bg-amber-500/20 cursor-pointer transition-colors"
                      >
                        ⭐ Review
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        /* Payments Tab */
        <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/30 overflow-hidden">
          <div className="p-4 border-b border-outline-variant/30 bg-surface-container-low">
            <h3 className="text-sm font-semibold text-on-surface m-0">
              💰 Recorded Compensation Entries
            </h3>
            <p className="text-xs text-on-surface-variant mt-1 m-0">
              Payments recorded by farm owners for your completed assignments and farm tasks (BDT).
            </p>
          </div>

          {payments.length === 0 ? (
            <div className="p-8 text-center text-on-surface-variant text-xs">
              No payments recorded for your profile yet.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-surface-container-low border-b border-outline-variant/30 text-on-surface">
                    <th className="p-3.5">Date</th>
                    <th className="p-3.5">Farm ID</th>
                    <th className="p-3.5">Scope</th>
                    <th className="p-3.5">Purpose</th>
                    <th className="p-3.5 text-right">Amount</th>
                    <th className="p-3.5">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((p) => (
                    <tr key={p.paymentId} className="border-b border-outline-variant/15 hover:bg-surface-container-low/50 transition-colors">
                      <td className="p-3.5 whitespace-nowrap text-on-surface">
                        {new Date(p.paymentDate).toLocaleDateString()}
                      </td>
                      <td className="p-3.5 text-on-surface-variant">{p.farmId}</td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-surface-container text-on-surface">
                          {p.scope}
                        </span>
                      </td>
                      <td className="p-3.5 text-on-surface">
                        <div>{p.purpose}</div>
                        {p.notes && <div className="text-[11px] text-on-surface-variant italic mt-0.5">{p.notes}</div>}
                      </td>
                      <td className="p-3.5 text-right font-bold text-primary whitespace-nowrap">
                        {typeof p.amount === 'number' ? p.amount.toFixed(2) : p.amount} {p.currency}
                      </td>
                      <td className="p-3.5 whitespace-nowrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            p.status === 'RECORDED'
                              ? 'bg-secondary-container text-on-secondary-container'
                              : 'bg-error-container text-error'
                          }`}
                        >
                          {p.status}
                        </span>
                        {p.status === 'REVERSED' && (
                          <div className="text-[10px] text-error mt-0.5">
                            Reversed: {p.reversalReason}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Review Modal */}
      {reviewModalAssignment && (
        <AssignmentReviewModal
          isOpen={true}
          onClose={() => setReviewModalAssignment(null)}
          assignmentId={reviewModalAssignment.assignmentId}
          farmId={reviewModalAssignment.farmId}
          fieldId={reviewModalAssignment.fieldId}
          farmerUid={reviewModalAssignment.farmerUid}
          farmerName={reviewModalAssignment.farmerName}
          isOwner={false}
          currentUserUid={user?.uid || ''}
        />
      )}

      {(activeTab === 'active' ? activeCursor : historyCursor) && !loading && (
        <div className="text-center my-5">
          <button
            onClick={loadMore}
            disabled={pageLoading}
            className="px-4 py-2 text-xs font-bold bg-surface-container-low hover:bg-surface-container text-on-surface rounded-lg border border-outline-variant/30 cursor-pointer disabled:opacity-50"
          >
            {pageLoading ? 'Loading…' : 'Load more assignments'}
          </button>
        </div>
      )}

      {/* Field Inspection Modal */}
      {selectedFieldDetails && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
          <div className="bg-surface-container-lowest rounded-xl border border-outline-variant/40 w-full max-w-4xl max-h-[92vh] overflow-y-auto p-6 shadow-xl">
            <div className="flex justify-between items-center mb-4">
              <div>
                <span className="text-[11px] text-secondary font-semibold">OPERATIONAL FIELD INSPECTION</span>
                <h3 className="text-base font-semibold text-on-surface m-0">
                  {selectedFieldDetails.name} ({selectedFieldDetails.localFieldId})
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedFieldDetails(null)}
                className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer border-0 bg-transparent text-sm"
              >
                ✕
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5">
              <div className="p-3 bg-surface-container-low border border-outline-variant/20 rounded-lg">
                <span className="text-[11px] text-on-surface-variant">Land Area:</span>
                <div className="text-sm font-semibold text-on-surface">
                  {selectedFieldDetails.areaHectares} Hectares
                </div>
              </div>
              <div className="p-3 bg-surface-container-low border border-outline-variant/20 rounded-lg">
                <span className="text-[11px] text-on-surface-variant">Crop Type:</span>
                <div className="text-sm font-semibold text-on-surface">
                  {selectedFieldDetails.cropType || 'None specified'}
                </div>
              </div>
              <div className="p-3 bg-surface-container-low border border-outline-variant/20 rounded-lg">
                <span className="text-[11px] text-on-surface-variant">Soil Classification:</span>
                <div className="text-sm font-semibold text-on-surface">
                  {selectedFieldDetails.soilType || 'Unspecified'}
                </div>
              </div>
              <div className="p-3 bg-surface-container-low border border-outline-variant/20 rounded-lg">
                <span className="text-[11px] text-on-surface-variant">Irrigation Type:</span>
                <div className="text-sm font-semibold text-on-surface">
                  {selectedFieldDetails.irrigationType || 'Rainfed'}
                </div>
              </div>
            </div>

            {selectedFieldDetails.notes && (
              <div className="p-3 bg-primary-container text-on-primary-container rounded-lg text-xs mb-5">
                <strong>Agronomy Notes:</strong> {selectedFieldDetails.notes}
              </div>
            )}

            <FieldMonitoringPanel farmId={selectedFieldDetails.farmId} fieldId={selectedFieldDetails.fieldId} compact />

            <div className="flex justify-end mt-4">
              <button
                onClick={() => setSelectedFieldDetails(null)}
                className="px-4 py-2 bg-primary hover:bg-secondary text-on-primary rounded-lg text-xs font-bold border-0 cursor-pointer shadow-xs transition-colors"
              >
                Close Inspection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
