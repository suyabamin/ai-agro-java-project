import React from 'react';

export const AgriculturalTelemetryShowcase: React.FC = () => {
  return (
    <div
      style={{ backgroundColor: 'rgba(6, 29, 21, 0.86)' }}
      className="agro-hero-enter-delay-2 rounded-2xl backdrop-blur-md border border-white/20 p-5 text-white shadow-2xl space-y-3.5"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-white/10 border border-white/15 text-emerald-300 flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-[18px]">satellite_alt</span>
          </div>
          <div className="min-w-0">
            <span className="text-[10px] uppercase font-bold tracking-wider text-emerald-200/75 block">
              Telemetry Target
            </span>
            <div className="text-sm font-extrabold text-white truncate">GreenValley Ranch</div>
          </div>
        </div>
        <span className="px-3 py-1 rounded-full bg-[#0F3524] border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold shrink-0">
          Sector 4A Online
        </span>
      </div>

      {/* Inner NDVI & 3-Zone Chart Box */}
      <div className="rounded-xl bg-[#0B3220]/85 border border-white/12 p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-emerald-50">NDVI Index: 0.84 (Optimal)</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold text-[10px] tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE LORAWAN
          </span>
        </div>

        {/* 3-Zone Subtle Telemetry Visualization matching reference */}
        <div className="grid grid-cols-12 gap-2 items-end h-16">
          {/* Left Mini Area */}
          <svg viewBox="0 0 90 48" className="col-span-3 w-full h-12" preserveAspectRatio="none" aria-hidden="true">
            <path
              d="M0,40 C15,36 28,22 45,26 C62,30 75,18 90,14 L90,48 L0,48 Z"
              fill="rgba(52,211,153,0.22)"
            />
            <path
              d="M0,40 C15,36 28,22 45,26 C62,30 75,18 90,14"
              fill="none"
              stroke="#6ee7b7"
              strokeWidth="1.6"
            />
          </svg>

          {/* Center Main Curve */}
          <svg viewBox="0 0 180 56" className="col-span-6 w-full h-14" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="agroTelemetryFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0,46 C22,42 40,30 62,34 C84,38 104,22 126,26 C148,30 165,14 180,10 L180,56 L0,56 Z"
              fill="url(#agroTelemetryFill)"
            />
            <path
              d="M0,46 C22,42 40,30 62,34 C84,38 104,22 126,26 C148,30 165,14 180,10"
              fill="none"
              stroke="#6ee7b7"
              strokeWidth="1.8"
            />
          </svg>

          {/* Right Mini Bar Chart */}
          <svg viewBox="0 0 90 48" className="col-span-3 w-full h-12" preserveAspectRatio="none" aria-hidden="true">
            {[16, 24, 18, 28, 32, 22, 36, 30, 40, 34].map((h, i) => (
              <rect
                key={i}
                x={i * 9 + 1}
                y={48 - h}
                width="5"
                height={h}
                rx="1.5"
                fill="rgba(110,231,183,0.45)"
              />
            ))}
          </svg>
        </div>

        <div className="flex items-end justify-between gap-4 pt-0.5">
          <div>
            <p className="text-[11px] text-emerald-100/75">Canopy Transpiration</p>
            <p className="text-2xl font-extrabold text-white leading-tight tabular-nums">94.2%</p>
          </div>
          <div className="text-right">
            <p className="text-[11px] text-emerald-100/75">Active Soil Moisture</p>
            <p className="text-xl font-extrabold text-emerald-300 leading-tight tabular-nums">
              32.8 kPa
            </p>
          </div>
        </div>
      </div>

      {/* Bottom 2 Metric Sub-Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3 rounded-xl bg-[#0B3220]/70 border border-white/12 flex flex-col gap-0.5 hover:bg-[#0B3220]/90 transition-colors">
          <span className="text-[11px] text-emerald-100/80 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[15px] text-emerald-300">
              water_drop
            </span>
            <span>VPD Deficit</span>
          </span>
          <span className="text-lg font-extrabold text-white tabular-nums">1.18 kPa</span>
          <span className="text-[10px] text-emerald-200/75">Automatic Valve Closed</span>
        </div>

        <div className="p-3 rounded-xl bg-[#0B3220]/70 border border-white/12 flex flex-col gap-0.5 hover:bg-[#0B3220]/90 transition-colors">
          <span className="text-[11px] text-emerald-100/80 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[15px] text-emerald-300">
              nest_thermostat
            </span>
            <span>Root Zone (40cm)</span>
          </span>
          <span className="text-lg font-extrabold text-white tabular-nums">21.4°C</span>
          <span className="text-[10px] text-emerald-200/75">Nominal Range</span>
        </div>
      </div>
    </div>
  );
};
