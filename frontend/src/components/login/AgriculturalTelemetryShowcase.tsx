import React from 'react';

export const AgriculturalTelemetryShowcase: React.FC = () => {
  return (
    <div className="agro-hero-enter-delay-2 rounded-2xl bg-[#0f2b1a]/82 backdrop-blur-md border border-white/15 p-5 sm:p-6 text-white shadow-2xl space-y-4">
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
        <span className="px-3 py-1 rounded-full bg-[#173f27] border border-emerald-400/25 text-emerald-200 text-[11px] font-semibold shrink-0">
          Sector 4A Online
        </span>
      </div>

      {/* Inner NDVI & Sparkline Card */}
      <div className="rounded-xl bg-[#091d11]/80 border border-white/10 p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-emerald-50">NDVI Index: 0.84 (Optimal)</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold text-[10px] tracking-wide">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            LIVE LORAWAN
          </span>
        </div>

        {/* Subtle SVG Telemetry Trend Graphic */}
        <div className="w-full h-20 relative overflow-hidden rounded-lg bg-gradient-to-b from-emerald-950/30 to-transparent">
          <svg
            viewBox="0 0 360 80"
            className="w-full h-full"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="agroTelemetryFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#34d399" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
              </linearGradient>
            </defs>
            <path
              d="M0,62 C35,58 60,44 95,48 C130,52 155,34 190,38 C225,42 255,22 290,26 C320,29 340,18 360,15 L360,80 L0,80 Z"
              fill="url(#agroTelemetryFill)"
            />
            <path
              d="M0,62 C35,58 60,44 95,48 C130,52 155,34 190,38 C225,42 255,22 290,26 C320,29 340,18 360,15"
              fill="none"
              stroke="#6ee7b7"
              strokeWidth="2"
            />
          </svg>
        </div>

        <div className="flex items-end justify-between gap-4 pt-1">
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
        <div className="p-3.5 rounded-xl bg-[#091d11]/70 border border-white/10 flex flex-col gap-1 hover:bg-[#0d2818]/80 transition-colors">
          <span className="text-[11px] text-emerald-100/80 flex items-center gap-1.5">
            <span className="material-symbols-outlined text-[15px] text-emerald-300">
              water_drop
            </span>
            <span>VPD Deficit</span>
          </span>
          <span className="text-lg font-extrabold text-white tabular-nums">1.18 kPa</span>
          <span className="text-[10px] text-emerald-200/75">Automatic Valve Closed</span>
        </div>

        <div className="p-3.5 rounded-xl bg-[#091d11]/70 border border-white/10 flex flex-col gap-1 hover:bg-[#0d2818]/80 transition-colors">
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
