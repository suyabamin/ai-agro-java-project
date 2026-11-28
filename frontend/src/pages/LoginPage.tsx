import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isFirebaseClientConfigured, auth } from '../services/firebase';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { LoginStatusBar } from '../components/login/LoginStatusBar';
import { AgriculturalTelemetryShowcase } from '../components/login/AgriculturalTelemetryShowcase';
import { LoginTestimonial } from '../components/login/LoginTestimonial';
import aerialCropFieldImg from '../assets/login/aerial-crop-field.jpg';

export const LoginPage: React.FC = () => {
  const { mockLogin, isAuthenticated, user, perspective } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/dashboard';

  React.useEffect(() => {
    if (isAuthenticated) {
      const isFarmer =
        user?.role === 'farmer' ||
        user?.activeRoles?.includes('FARMER') ||
        perspective === 'farmer';
      const defaultTarget = isFarmer ? '/farmer/dashboard' : '/dashboard';
      const target = from !== '/dashboard' ? from : defaultTarget;
      navigate(target, { replace: true });
    }
  }, [isAuthenticated, user, perspective, from, navigate]);

  const handleFirebaseLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!auth || !isFirebaseClientConfigured) {
      if (import.meta.env.DEV) {
        mockLogin('owner');
        navigate(from, { replace: true });
        return;
      }
      setError('Authentication is unavailable because Firebase is not configured.');
      return;
    }
    try {
      setLoading(true);
      setError(null);
      setMessage(null);
      await signInWithEmailAndPassword(auth, email, password);
      navigate(from, { replace: true });
    } catch (err: unknown) {
      let msg = 'Authentication failed';
      const axiosErr = err as {
        code?: string;
        message?: string;
        response?: { data?: { message?: string } };
      };
      if (axiosErr.response?.data?.message) {
        msg = axiosErr.response.data.message;
      } else if (axiosErr.code === 'ERR_NETWORK' || axiosErr.message === 'Network Error') {
        msg =
          'Network Error: Unable to reach the authentication service. Please check your network connection.';
      } else if (axiosErr.message?.includes('auth/invalid-credential')) {
        msg = 'Invalid email address or password.';
      } else if (axiosErr.message?.includes('auth/user-not-found')) {
        msg = 'No account found with this email address.';
      } else if (axiosErr.message?.includes('auth/wrong-password')) {
        msg = 'Incorrect password.';
      } else if (axiosErr.message?.includes('auth/network-request-failed')) {
        msg =
          'Network Error: Failed to reach Firebase Authentication service. Please check your network connection.';
      } else if (err instanceof Error) {
        msg = err.message;
      }
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative w-full min-h-[calc(100vh-4rem)] overflow-hidden bg-[#f4f3ee] dark:bg-surface flex flex-col justify-center">
      {/* Split Cream + Aerial Agricultural Backdrop */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        <img
          src={aerialCropFieldImg}
          alt=""
          className="absolute inset-y-0 right-0 w-full lg:w-[64%] h-full object-cover object-center opacity-25 lg:opacity-95 dark:opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#f4f3ee] via-[#f4f3ee]/95 via-45% to-transparent dark:from-surface dark:via-surface/95 dark:to-surface/65 hidden lg:block" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#f4f3ee]/90 via-[#f4f3ee]/85 to-[#f4f3ee]/95 dark:from-surface/90 dark:via-surface/85 dark:to-surface/95 lg:hidden" />
      </div>

      <div className="relative w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
        {/* Top System Status Bar */}
        <LoginStatusBar />

        {/* Main Two-Column Reference Composition */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-start">
          {/* Left Column: Floating White Login Card */}
          <div className="lg:col-span-6">
            <div className="agro-hero-enter-delay-1 bg-white/95 dark:bg-surface-container-lowest rounded-3xl p-6 sm:p-8 lg:p-9 shadow-xl border border-outline-variant/25">
              <div className="flex flex-wrap items-center gap-2.5 mb-3">
                <span className="px-3 py-1 rounded-full bg-[#eaf1ec] dark:bg-surface-container-low text-[#16422b] dark:text-primary text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 border border-[#cfe0d5] dark:border-outline-variant/30">
                  <span className="material-symbols-outlined text-[14px]">shield</span>
                  <span>Workspace Identity</span>
                </span>
                <span className="text-on-surface-variant text-xs font-medium">
                  Precision Agronomic Intelligence
                </span>
              </div>

              <h1 className="text-2xl sm:text-[30px] font-extrabold text-on-surface tracking-tight leading-tight">
                Sign In to Your Workspace
              </h1>
              <p className="text-xs sm:text-sm text-on-surface-variant mt-1.5 max-w-lg leading-relaxed">
                Access real-time in-situ telemetry, crop disease diagnostics, and automated
                irrigation management.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-4 p-3 rounded-xl bg-error-container text-error text-xs font-medium border border-error/20 flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[18px]">error</span>
                  <span>{error}</span>
                </div>
              )}

              {message && (
                <div
                  role="status"
                  className="mt-4 p-3 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-medium border border-secondary/20 flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[18px]">check_circle</span>
                  <span>{message}</span>
                </div>
              )}

              <form className="mt-5 flex flex-col gap-4" onSubmit={handleFirebaseLogin}>
                {/* Email Input */}
                <div className="flex flex-col gap-1.5">
                  <label
                    className="text-xs font-bold text-on-surface flex items-center justify-between"
                    htmlFor="work-email"
                  >
                    <span>Work / Farm Operations Email</span>
                    <span className="text-on-surface-variant font-medium text-[11px]">
                      SSO Auto-Detect
                    </span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-on-surface-variant pointer-events-none flex items-center">
                      <span className="material-symbols-outlined text-[19px]">corporate_fare</span>
                    </span>
                    <input
                      id="work-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g., elena.vance@greenvalleyranch.com"
                      required
                      className="w-full h-11 pl-11 pr-4 rounded-xl bg-[#e7e6e1]/75 dark:bg-surface-container-low text-on-surface placeholder:text-outline text-sm focus:bg-white dark:focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all border border-outline-variant/35"
                    />
                  </div>
                </div>

                {/* Password Input */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold text-on-surface" htmlFor="auth-password">
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold text-primary hover:text-secondary hover:underline transition-colors no-underline"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-on-surface-variant pointer-events-none flex items-center">
                      <span className="material-symbols-outlined text-[19px]">key</span>
                    </span>
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your security credential"
                      required
                      className="w-full h-11 pl-11 pr-11 rounded-xl bg-[#e7e6e1]/75 dark:bg-surface-container-low text-on-surface placeholder:text-outline text-sm focus:bg-white dark:focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-primary/50 transition-all border border-outline-variant/35"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 h-8 w-8 rounded-lg flex items-center justify-center text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[19px]">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Remember Me */}
                <div className="flex items-center gap-2 py-0.5">
                  <input
                    id="remember-me"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded text-primary focus:ring-primary bg-surface-container-low accent-primary cursor-pointer"
                  />
                  <label
                    htmlFor="remember-me"
                    className="text-xs text-on-surface cursor-pointer select-none"
                  >
                    Keep me signed in on this device
                  </label>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-11 bg-[#16422b] hover:bg-[#1e5638] active:scale-[0.99] text-white font-bold text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="material-symbols-outlined text-[18px] animate-spin">
                        refresh
                      </span>
                      <span>Verifying Security Token...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In to AgroAI</span>
                      <span className="material-symbols-outlined text-[18px]">arrow_forward</span>
                    </>
                  )}
                </button>

                {/* SSO / Demo Splitter */}
                <div className="relative my-2 flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full h-[1px] bg-outline-variant/40" />
                  </div>
                  <span className="relative bg-white dark:bg-surface-container-lowest px-3 text-[10px] font-bold uppercase tracking-wider text-on-surface-variant">
                    Development &amp; Enterprise Sign-In
                  </span>
                </div>

                {/* Fast Sign-In Helpers */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      mockLogin('owner');
                      navigate(from, { replace: true });
                    }}
                    className="h-10 px-3 rounded-xl bg-[#f3f2ed] hover:bg-[#e8e6df] dark:bg-surface-container-low dark:hover:bg-surface-container text-on-surface flex items-center justify-center gap-2 transition-all text-xs font-semibold border border-outline-variant/40 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-primary text-[18px]">
                      warehouse
                    </span>
                    <span>Owner Workspace Demo</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      mockLogin('farmer');
                      navigate('/farmer/dashboard', { replace: true });
                    }}
                    className="h-10 px-3 rounded-xl bg-[#dcebe1] hover:bg-[#cfe3d6] dark:bg-secondary-container/40 dark:hover:bg-secondary-container/60 text-[#16422b] dark:text-on-surface flex items-center justify-center gap-2 transition-all text-xs font-semibold border border-[#bfd5c6] dark:border-outline-variant/40 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-secondary text-[18px]">
                      grass
                    </span>
                    <span>Farmer Workdesk Demo</span>
                  </button>
                </div>

                {/* Register Callout */}
                <div className="mt-2 pt-3 flex flex-wrap items-center justify-between gap-2 text-xs border-t border-outline-variant/25">
                  <span className="text-on-surface-variant">Don&apos;t have an AgroAI account?</span>
                  <Link
                    to="/register"
                    className="text-primary hover:text-secondary font-bold hover:underline inline-flex items-center gap-1 no-underline"
                  >
                    <span>Create Account / Request Access</span>
                    <span className="material-symbols-outlined text-[15px]">open_in_new</span>
                  </Link>
                </div>
              </form>

              {/* Bottom Security Bar */}
              <div className="mt-5 p-3 rounded-xl bg-[#f3f2ed] dark:bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-2 text-on-surface-variant text-xs border border-outline-variant/30">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[17px] text-secondary">
                    verified_user
                  </span>
                  <span className="text-on-surface font-semibold">
                    SOC 2 Type II Certified Infrastructure
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-emerald-600 animate-pulse" />
                  <span>
                    Regional Clusters:{' '}
                    <strong className="text-on-surface font-semibold">14ms latency</strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Translucent Telemetry Showcase + Testimonial */}
          <div className="lg:col-span-6 flex flex-col gap-5 lg:pt-4">
            <AgriculturalTelemetryShowcase />
            <LoginTestimonial />
          </div>
        </div>
      </div>
    </div>
  );
};
