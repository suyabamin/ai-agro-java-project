import React, { useEffect, useState } from 'react';
import { farmService } from '../../services/farmService';
import { useLanguage } from '../../context/LanguageContext';
import type { Farm, FarmMember } from '../../types/farm';

interface FarmMembersModalProps {
  isOpen: boolean;
  farm: Farm;
  onClose: () => void;
}

export const FarmMembersModal: React.FC<FarmMembersModalProps> = ({ isOpen, farm, onClose }) => {
  const { t } = useLanguage();
  const [members, setMembers] = useState<FarmMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Form for adding new member
  const [targetUserId, setTargetUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<'MANAGER' | 'OBSERVER'>('MANAGER');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    loadMembers();
  }, [isOpen, farm.farmId]);

  const loadMembers = async () => {
    setLoading(true);
    setError(null);
    try {
      const resp = await farmService.fetchFarmMembers(farm.farmId);
      setMembers(resp.data || []);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch members';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetUserId.trim()) return;

    setSubmitting(true);
    setError(null);
    setSuccess(null);

    try {
      await farmService.addFarmMember(farm.farmId, {
        userId: targetUserId.trim(),
        role: selectedRole,
      });
      setSuccess(`User successfully added as ${selectedRole}`);
      setTargetUserId('');
      loadMembers();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to add member';
      setError(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleRoleChange = async (targetUid: string, newRole: 'MANAGER' | 'OBSERVER') => {
    setError(null);
    setSuccess(null);
    try {
      await farmService.updateFarmMemberRole(farm.farmId, targetUid, { role: newRole });
      setSuccess(`Role updated to ${newRole}`);
      loadMembers();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to update role';
      setError(msg);
    }
  };

  const handleRevoke = async (targetUid: string) => {
    if (!confirm('Are you sure you want to revoke this user membership?')) {
      return;
    }
    setError(null);
    setSuccess(null);
    try {
      await farmService.removeFarmMember(farm.farmId, targetUid);
      setSuccess('Membership revoked');
      loadMembers();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to revoke membership';
      setError(msg);
    }
  };

  const isOwner = farm.myRole === 'OWNER';

  const getRoleLabel = (role: string) => {
    if (role === 'OWNER') return t('badge.owner');
    if (role === 'MANAGER') return t('badge.manager');
    if (role === 'OBSERVER') return t('badge.observer');
    return role.toLowerCase();
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-center justify-center z-50 p-4">
      <div className="bg-surface-container-lowest rounded-xl w-full max-w-xl max-h-[90vh] flex flex-col shadow-xl border border-outline-variant/50 overflow-hidden">
        <div className="px-6 py-4 border-b border-outline-variant/30 flex justify-between items-center">
          <div>
            <h3 className="text-base font-semibold text-on-surface m-0">{t('farm.rosterTitle')}</h3>
            <p className="text-xs text-on-surface-variant mt-0.5 m-0">
              {farm.name} <span className="font-mono text-[11px]">({farm.farmId})</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg hover:bg-surface-container text-on-surface-variant flex items-center justify-center transition-colors cursor-pointer border-0 bg-transparent text-sm"
          >
            ✕
          </button>
        </div>

        <div className="p-6 overflow-y-auto flex-1">
          {error && (
            <div className="p-3 rounded-lg bg-error-container text-error text-xs font-medium border border-error/20 mb-4">
              {error}
            </div>
          )}

          {success && (
            <div className="p-3 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-medium border border-emerald-200 mb-4">
              {success}
            </div>
          )}

          {isOwner && (
            <form
              onSubmit={handleAddMember}
              className="p-3.5 bg-surface-container-low rounded-lg mb-4 border border-outline-variant/40"
            >
              <div className="text-xs font-medium text-on-surface mb-2">
                {t('farm.grantMembership')}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-[2fr_1fr_auto] gap-2">
                <input
                  type="text"
                  value={targetUserId}
                  onChange={(e) => setTargetUserId(e.target.value)}
                  placeholder={t('farm.targetUid')}
                  required
                  className="h-9 px-3 border border-outline-variant/60 rounded-lg text-xs bg-surface-container-lowest text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary"
                />
                <select
                  value={selectedRole}
                  onChange={(e) => setSelectedRole(e.target.value as 'MANAGER' | 'OBSERVER')}
                  className="h-9 px-3 border border-outline-variant/60 rounded-lg text-xs bg-surface-container-lowest text-on-surface outline-none focus:border-primary focus:ring-1 focus:ring-primary cursor-pointer"
                >
                  <option value="MANAGER">MANAGER</option>
                  <option value="OBSERVER">OBSERVER</option>
                </select>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 px-4 bg-primary hover:bg-secondary text-on-primary rounded-lg text-xs font-medium cursor-pointer transition-colors shadow-sm disabled:opacity-60"
                >
                  {submitting ? t('farm.registering') : t('farm.addMember')}
                </button>
              </div>
            </form>
          )}

          <div>
            <div className="text-xs font-medium text-on-surface-variant mb-2">
              {t('farm.members', { count: members.length })}
            </div>

            {loading ? (
              <div className="p-6 text-center text-on-surface-variant text-xs">
                {t('common.loading')}
              </div>
            ) : members.length === 0 ? (
              <div className="p-6 text-center text-on-surface-variant text-xs">
                {t('common.nodata')}
              </div>
            ) : (
              <div className="flex flex-col gap-2">
                {members.map((m) => (
                  <div
                    key={m.membershipId}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-lg border border-outline-variant/30 gap-2 ${
                      m.status === 'REVOKED' ? 'bg-surface-container-low opacity-60' : 'bg-surface-container-lowest'
                    }`}
                  >
                    <div>
                      <div className="text-xs font-medium text-on-surface font-mono">
                        UID: {m.userId}
                      </div>
                      <div className="text-[11px] text-on-surface-variant mt-0.5">
                        {t('common.status')}: <strong className={m.status === 'ACTIVE' ? 'text-primary font-medium' : 'text-error font-medium'}>{m.status === 'ACTIVE' ? t('badge.active') : t('badge.revoked')}</strong>
                        {' • '}{t('farm.addedDate', { date: new Date(m.createdAt).toLocaleDateString() })}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-md font-medium capitalize border ${
                          m.role === 'OWNER'
                            ? 'bg-[#fbf4e8] dark:bg-[#3d2605] text-[#935b13] dark:text-[#f5ba5e] border-[#f0debe] dark:border-[#633e08]'
                            : m.role === 'MANAGER'
                            ? 'bg-[#eaf4ee] dark:bg-[#143521] text-[#1b4d32] dark:text-[#6ec28d] border-[#cce5d6] dark:border-[#1e4a30]'
                            : 'bg-surface-container text-on-surface-variant border-outline-variant/40'
                        }`}
                      >
                        {getRoleLabel(m.role)}
                      </span>

                      {isOwner && m.role !== 'OWNER' && m.status === 'ACTIVE' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              handleRoleChange(m.userId, m.role === 'MANAGER' ? 'OBSERVER' : 'MANAGER')
                            }
                            className="text-[11px] px-2.5 py-1 rounded-md border border-outline-variant/50 bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                          >
                            {t('farm.setRole', { role: m.role === 'MANAGER' ? t('badge.observer') : t('badge.manager') })}
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRevoke(m.userId)}
                            className="text-[11px] px-2.5 py-1 rounded-md border border-error/30 bg-error-container text-error hover:bg-error/20 transition-colors cursor-pointer"
                          >
                            {t('farm.revoke')}
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-6 py-3 border-t border-outline-variant/30 flex justify-end bg-surface-container-low">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 rounded-lg text-xs font-medium text-on-surface cursor-pointer transition-colors"
          >
            {t('common.close')}
          </button>
        </div>
      </div>
    </div>
  );
};
