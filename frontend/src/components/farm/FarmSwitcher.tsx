import React, { useState } from 'react';
import { useFarm } from '../../context/FarmContext';
import { useLanguage } from '../../context/LanguageContext';

interface FarmSwitcherProps {
  onOpenCreateModal: () => void;
}

export const FarmSwitcher: React.FC<FarmSwitcherProps> = ({ onOpenCreateModal }) => {
  const { farms, activeFarm, setActiveFarmId, loading } = useFarm();
  const { t } = useLanguage();
  const [dropdownOpen, setDropdownOpen] = useState(false);

  const getRoleLabel = (role?: string) => {
    if (!role) return t('badge.owner');
    const key = `badge.${role.toLowerCase()}`;
    const translated = t(key);
    return translated !== key ? translated : role.toLowerCase();
  };

  return (
    <div className="relative inline-block text-left">
      <button
        type="button"
        onClick={() => setDropdownOpen(!dropdownOpen)}
        disabled={loading}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high border border-outline-variant/50 transition-colors cursor-pointer text-xs font-medium text-on-surface"
      >
        <span className="material-symbols-outlined text-[16px] text-primary">warehouse</span>
        <span className="truncate max-w-[150px]">
          {loading
            ? t('farm.loadingFarms')
            : activeFarm
            ? activeFarm.name
            : farms.length > 0
            ? t('farm.selectFarm')
            : t('farm.noFarms')}
        </span>
        {activeFarm && (
          <span className="px-1.5 py-0.5 rounded bg-secondary-container text-on-secondary-container text-[10px] font-medium capitalize">
            {getRoleLabel(activeFarm.myRole)}
          </span>
        )}
        <span className="material-symbols-outlined text-[14px] text-on-surface-variant">
          expand_more
        </span>
      </button>

      {dropdownOpen && (
        <div
          className="absolute left-0 mt-1.5 w-64 rounded-lg bg-surface-container-lowest border border-outline-variant/50 shadow-lg py-1.5 z-50 text-xs"
          onClick={() => setDropdownOpen(false)}
        >
          <div className="px-3 py-1.5 text-xs font-medium text-on-surface-variant border-b border-outline-variant/30">
            {t('farm.activeFarms', { count: farms.length })}
          </div>

          <div className="max-h-60 overflow-y-auto divide-y divide-outline-variant/20">
            {farms.map((f) => (
              <div
                key={f.farmId}
                onClick={() => setActiveFarmId(f.farmId)}
                className={`p-2.5 cursor-pointer flex items-center justify-between hover:bg-surface-container-low transition-colors ${
                  f.farmId === activeFarm?.farmId ? 'bg-secondary-container/40' : ''
                }`}
              >
                <div>
                  <div className="font-medium text-on-surface">{f.name}</div>
                  <div className="text-[11px] text-on-surface-variant">
                    {f.district}, {f.division} • {f.visibility === 'PUBLIC' ? t('farm.public') : t('farm.private')}
                  </div>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-surface-container text-on-surface-variant font-medium text-[10px] capitalize">
                  {getRoleLabel(f.myRole)}
                </span>
              </div>
            ))}
          </div>

          <div
            onClick={onOpenCreateModal}
            className="p-2.5 bg-surface-container-low hover:bg-surface-container text-primary font-medium cursor-pointer flex items-center gap-2 border-t border-outline-variant/30 transition-colors"
          >
            <span className="material-symbols-outlined text-[16px]">add_circle</span>
            <span>{t('farm.registerNewFarm')}</span>
          </div>
        </div>
      )}
    </div>
  );
};
