import React from 'react';

export const LoginTestimonial: React.FC = () => {
  return (
    <div
      style={{ backgroundColor: 'rgba(6, 29, 21, 0.84)' }}
      className="agro-hero-enter-delay-3 rounded-2xl backdrop-blur-md border border-white/20 p-4 sm:p-5 text-white shadow-xl space-y-2.5"
    >
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-full bg-white/15 border border-white/20 text-white flex items-center justify-center font-bold text-xs shrink-0">
          MV
        </div>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-white truncate">Dr. Marcus Vance</div>
          <div className="text-[11px] text-emerald-100/75 truncate">
            VP of Agronomy, Pacific Agro Operations
          </div>
        </div>
      </div>
      <blockquote className="text-xs text-emerald-50/90 italic pl-3 border-l-2 border-emerald-400/75 leading-relaxed">
        &ldquo;AgroAI securely protects proprietary soil telemetry and harvest analytics across
        420,000+ acres.&rdquo;
      </blockquote>
    </div>
  );
};
