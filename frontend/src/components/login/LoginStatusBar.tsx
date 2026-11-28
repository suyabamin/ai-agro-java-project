import React from 'react';

export const LoginStatusBar: React.FC = () => {
  return (
    <div className="agro-hero-enter w-full flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-white/85 dark:bg-surface-container-lowest/90 backdrop-blur-md px-4 sm:px-5 py-2.5 shadow-sm border border-outline-variant/35">
      <div className="flex items-center gap-2.5 min-w-0">
        <span className="flex h-2 w-2 relative shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-600 opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
        </span>
        <span className="text-[11px] font-extrabold uppercase tracking-wider text-on-surface">
          AGROAI MULTI-TENANT GATEWAY V4.12
        </span>
        <span className="text-outline-variant hidden sm:inline">•</span>
        <span className="text-[11px] font-medium text-on-surface-variant hidden sm:inline">
          256-Bit Encrypted Telemetry Link
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-container-low border border-outline-variant/30 text-[11px] text-on-surface">
          <span className="material-symbols-outlined text-[14px] text-primary">sensors</span>
          <span>
            Mesh Status: <strong className="text-primary font-bold">148 Nodes Active</strong>
          </span>
        </div>
        <div className="hidden md:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#dcebe1] dark:bg-secondary-container text-[#16422b] dark:text-on-secondary-container text-[11px]">
          <span className="material-symbols-outlined text-[14px]">satellite_alt</span>
          <span>
            Sentinel-2 Orbit Sync: <strong className="font-bold">18m ago</strong>
          </span>
        </div>
      </div>
    </div>
  );
};
