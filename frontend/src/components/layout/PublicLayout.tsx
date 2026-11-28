import React from 'react';
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { ThemeToggle } from '../common/ThemeToggle';
import { LanguageToggle } from '../common/LanguageToggle';

export const PublicLayout: React.FC = () => {
  const { isAuthenticated, logout } = useAuth();
  const { t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const isLoginRoute = location.pathname === '/login';

  return (
    <div className="min-h-screen flex flex-col bg-surface text-on-surface font-sans selection:bg-secondary-container selection:text-on-secondary-container overflow-x-hidden">
      {/* Top Fixed Header */}
      <header className="sticky top-0 z-50 bg-surface/90 backdrop-blur-md border-b border-outline-variant/30 shadow-sm">
        <div className="min-h-16 py-2 sm:py-0 w-full max-w-[1600px] mx-auto px-3 sm:px-8 flex flex-wrap items-center justify-between gap-2 sm:gap-4">
          {/* Logo & Brand */}
          <Link to="/" className="flex items-center gap-2 sm:gap-3 no-underline group shrink-0">
            <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-primary-container flex items-center justify-center text-on-primary shadow-sm group-hover:scale-105 transition-transform">
              <span className="material-symbols-outlined text-[20px] sm:text-[22px]">psychiatry</span>
            </div>
            <div className="flex flex-col">
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-lg sm:text-xl text-on-surface tracking-tight">AgroAI</span>
                <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-full bg-secondary-container text-on-secondary-container text-[10px] font-bold uppercase tracking-wider">
                  {t('public.enterprise')}
                </span>
              </div>
              <span className="text-[11px] text-on-surface-variant font-medium -mt-1 hidden sm:inline">
                {t('public.platformSubtitle')}
              </span>
            </div>
          </Link>

          {/* Navigation Links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-semibold text-on-surface-variant">
            <Link to="/" className="hover:text-primary transition-colors py-1">
              {t('nav.overview')}
            </Link>
            <Link to="/explore" className="hover:text-primary transition-colors py-1">
              {t('nav.explore')}
            </Link>
            <Link to="/jobs" className="hover:text-primary transition-colors py-1">
              {t('nav.jobsMarket')}
            </Link>
            <Link to="/about" className="hover:text-primary transition-colors py-1">
              {t('nav.about')}
            </Link>
          </nav>

          {/* Status, Preferences & Auth Actions */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
            {/* Language & Theme Controls */}
            <LanguageToggle />
            <ThemeToggle />

            {isAuthenticated ? (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => navigate('/dashboard')}
                  className="h-9 px-3 sm:px-3.5 rounded-lg bg-primary hover:bg-secondary text-on-primary font-semibold text-xs transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[16px]">dashboard</span>
                  <span>{t('nav.dashboard')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => logout()}
                  className="h-9 px-2.5 rounded-lg border border-outline-variant/60 hover:bg-surface-container-high text-on-surface text-xs font-medium transition-colors cursor-pointer"
                  title={t('nav.logout')}
                >
                  <span className="material-symbols-outlined text-[16px]">logout</span>
                </button>
              </div>
            ) : (
              <div className="hidden sm:flex items-center gap-2">
                <Link
                  to="/login"
                  className="h-9 px-3.5 rounded-lg border border-primary/40 hover:bg-primary/10 text-primary font-semibold text-xs transition-colors flex items-center justify-center no-underline"
                >
                  {t('auth.signIn')}
                </Link>
                <Link
                  to="/register"
                  className="h-9 px-3.5 rounded-lg bg-primary hover:bg-secondary text-on-primary font-semibold text-xs transition-all shadow-sm flex items-center justify-center no-underline"
                >
                  {t('auth.signUp')}
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Page Slot */}
      <main className="flex-1 w-full">
        <Outlet />
      </main>

      {/* Footer (omitted on /login to match full-viewport reference canvas) */}
      {!isLoginRoute && (
        <footer className="w-full bg-surface-container-lowest border-t border-outline-variant/30 py-8 shadow-sm">
        <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-8 flex flex-col md:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant">
          <div className="flex flex-wrap items-center gap-4">
            <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface-container-high text-on-surface font-semibold">
              <span className="w-2 h-2 rounded-full bg-primary" />
              <span>Systems Operational</span>
            </div>
            <div className="flex items-center gap-1">
              <span className="material-symbols-outlined text-[16px] text-secondary">verified_user</span>
              <span>SOC 2 Type II Certified Infrastructure</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6">
            <Link to="/about" className="hover:text-primary transition-colors no-underline text-on-surface-variant">
              About AgroAI
            </Link>
            <a href="#privacy" className="hover:text-primary transition-colors no-underline text-on-surface-variant">
              Privacy Policy
            </a>
            <a href="#terms" className="hover:text-primary transition-colors no-underline text-on-surface-variant">
              Terms of Service
            </a>
            <span className="text-outline-variant">•</span>
            <span>© 2026 AgroAI Platform Inc.</span>
          </div>
        </div>
        </footer>
      )}
    </div>
  );
};
