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
    <div className="relative w-full min-h-[calc(100vh-4rem)] overflow-hidden bg-[#F2EEE5] dark:bg-surface flex flex-col justify-center">
      {/* Split Warm Cream (#F2EEE5) + Aerial Crop Field Backdrop */}
      <div aria-hidden="true" className="absolute inset-0 pointer-events-none">
        <img
          src={aerialCropFieldImg}
          alt=""
          className="absolute inset-y-0 right-0 w-full lg:w-[62%] h-full object-cover object-center opacity-20 lg:opacity-95 dark:opacity-35"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-[#F2EEE5] via-[#F2EEE5]/95 via-45% to-transparent dark:from-surface dark:via-surface/95 dark:to-surface/65 hidden lg:block" />
        <div className="absolute inset-0 bg-gradient-to-b from-[#F2EEE5]/90 via-[#F2EEE5]/90 to-[#F2EEE5]/95 dark:from-surface/90 dark:via-surface/85 dark:to-surface/95 lg:hidden" />
      </div>

      <div className="relative w-full max-w-[1180px] mx-auto px-4 sm:px-6 lg:px-8 py-4 lg:py-5 space-y-4">
        {/* Top System Status Bar */}
        <LoginStatusBar />

        {/* Main Two-Column Composition matching 1232x864 reference */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-stretch">
          {/* Left Column: Floating Warm-White Login Card */}
          <div className="lg:col-span-6">
            <div className="agro-hero-enter-delay-1 bg-[#F7F6F1]/95 dark:bg-surface-container-lowest rounded-2xl p-6 sm:p-7 shadow-xl border border-[#DCDAD0]/70 dark:border-outline-variant/25">
              <div className="flex flex-wrap items-center gap-2.5 mb-2.5">
                <span className="px-2.5 py-0.5 rounded-full bg-[#E5EDE7] dark:bg-surface-container-low text-[#1B4D32] dark:text-primary text-[11px] font-extrabold uppercase tracking-wider inline-flex items-center gap-1.5 border border-[#C8D8CD] dark:border-outline-variant/30">
                  <span className="material-symbols-outlined text-[13px]">shield</span>
                  <span>Workspace Identity</span>
                </span>
                <span className="text-[#5E584E] dark:text-on-surface-variant text-xs font-medium">
                  Precision Agronomic Intelligence
                </span>
              </div>

              <h1 className="text-2xl sm:text-[28px] font-extrabold text-[#1C1914] dark:text-on-surface tracking-tight leading-tight">
                Sign In to Your Workspace
              </h1>
              <p className="text-xs sm:text-[13px] text-[#5E584E] dark:text-on-surface-variant mt-1 max-w-md leading-relaxed">
                Access real-time in-situ telemetry, crop disease diagnostics, and automated
                irrigation management.
              </p>

              {error && (
                <div
                  role="alert"
                  className="mt-3 p-3 rounded-xl bg-error-container text-error text-xs font-medium border border-error/20 flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[17px]">error</span>
                  <span>{error}</span>
                </div>
              )}

              {message && (
                <div
                  role="status"
                  className="mt-3 p-3 rounded-xl bg-secondary-container text-on-secondary-container text-xs font-medium border border-secondary/20 flex items-center gap-2"
                >
                  <span className="material-symbols-outlined text-[17px]">check_circle</span>
                  <span>{message}</span>
                </div>
              )}

              <form className="mt-4 flex flex-col gap-3.5" onSubmit={handleFirebaseLogin}>
                {/* Email Input */}
                <div className="flex flex-col gap-1">
                  <label
                    className="text-xs font-bold text-[#1C1914] dark:text-on-surface flex items-center justify-between"
                    htmlFor="work-email"
                  >
                    <span>Work / Farm Operations Email</span>
                    <span className="text-[#5E584E] dark:text-on-surface-variant font-medium text-[11px]">
                      SSO Auto-Detect
                    </span>
                  </label>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-[#5E584E] dark:text-on-surface-variant pointer-events-none flex items-center">
                      <span className="material-symbols-outlined text-[18px]">corporate_fare</span>
                    </span>
                    <input
                      id="work-email"
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="e.g., elena.vance@greenvalleyranch.com"
                      required
                      className="w-full h-10 pl-10 pr-4 rounded-xl bg-[#EAE9E4] dark:bg-surface-container-low text-[#1C1914] dark:text-on-surface placeholder:text-[#8A8376] text-xs sm:text-sm focus:bg-white dark:focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-[#1B4D32]/50 transition-all border border-[#D8D5CC] dark:border-outline-variant/35"
                    />
                  </div>
                </div>

                {/* Password Input */}
                <div className="flex flex-col gap-1">
                  <div className="flex items-center justify-between">
                    <label
                      className="text-xs font-bold text-[#1C1914] dark:text-on-surface"
                      htmlFor="auth-password"
                    >
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      className="text-xs font-semibold text-[#1B4D32] dark:text-primary hover:underline transition-colors no-underline"
                    >
                      Forgot Password?
                    </Link>
                  </div>
                  <div className="relative flex items-center">
                    <span className="absolute left-3.5 text-[#5E584E] dark:text-on-surface-variant pointer-events-none flex items-center">
                      <span className="material-symbols-outlined text-[18px]">key</span>
                    </span>
                    <input
                      id="auth-password"
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your security credential"
                      required
                      className="w-full h-10 pl-10 pr-10 rounded-xl bg-[#EAE9E4] dark:bg-surface-container-low text-[#1C1914] dark:text-on-surface placeholder:text-[#8A8376] text-xs sm:text-sm focus:bg-white dark:focus:bg-surface-container-lowest focus:outline-none focus:ring-2 focus:ring-[#1B4D32]/50 transition-all border border-[#D8D5CC] dark:border-outline-variant/35"
                    />
                    <button
                      type="button"
                      aria-label="Toggle password visibility"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2 h-7 w-7 rounded-lg flex items-center justify-center text-[#5E584E] hover:text-[#1C1914] hover:bg-black/5 transition-colors cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-[18px]">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Remember Me */}
                <div className="flex items-center gap-2">
                  <input
                    id="remember-me"
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded text-[#1B4D32] focus:ring-[#1B4D32] bg-[#EAE9E4] accent-[#1B4D32] cursor-pointer"
                  />
                  <label
                    htmlFor="remember-me"
                    className="text-xs text-[#1C1914] dark:text-on-surface cursor-pointer select-none"
                  >
                    Keep me signed in on this device
                  </label>
                </div>

                {/* Submit Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-10 bg-[#1B4D32] hover:bg-[#143B26] active:scale-[0.99] text-white font-bold text-xs sm:text-sm rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <span className="material-symbols-outlined text-[17px] animate-spin">
                        refresh
                      </span>
                      <span>Verifying Security Token...</span>
                    </>
                  ) : (
                    <>
                      <span>Sign In to AgroAI</span>
                      <span className="material-symbols-outlined text-[17px]">arrow_forward</span>
                    </>
                  )}
                </button>

                {/* SSO / Demo Splitter */}
                <div className="relative my-1.5 flex items-center justify-center">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full h-[1px] bg-[#DCDAD0] dark:bg-outline-variant/40" />
                  </div>
                  <span className="relative bg-[#F7F6F1] dark:bg-surface-container-lowest px-3 text-[10px] font-bold uppercase tracking-wider text-[#5E584E] dark:text-on-surface-variant">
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
                    className="h-9 px-3 rounded-xl bg-[#EAECE8] hover:bg-[#DFE3DC] dark:bg-surface-container-low text-[#1C1914] dark:text-on-surface flex items-center justify-center gap-2 transition-all text-xs font-semibold border border-[#D1D7CE] dark:border-outline-variant/40 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[#1B4D32] dark:text-primary text-[17px]">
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
                    className="h-9 px-3 rounded-xl bg-[#DCE7DF] hover:bg-[#CEDFD3] dark:bg-secondary-container/40 text-[#1B4D32] dark:text-on-surface flex items-center justify-center gap-2 transition-all text-xs font-semibold border border-[#C1D4C6] dark:border-outline-variant/40 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[#1B4D32] dark:text-secondary text-[17px]">
                      grass
                    </span>
                    <span>Farmer Workdesk Demo</span>
                  </button>
                </div>

                {/* Register Callout */}
                <div className="mt-1 pt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs border-t border-[#DCDAD0]/80 dark:border-outline-variant/25">
                  <span className="text-[#5E584E] dark:text-on-surface-variant">
                    Don&apos;t have an AgroAI account?
                  </span>
                  <Link
                    to="/register"
                    className="text-[#1B4D32] dark:text-primary font-bold hover:underline inline-flex items-center gap-1 no-underline"
                  >
                    <span>Create Account / Request Access</span>
                    <span className="material-symbols-outlined text-[14px]">open_in_new</span>
                  </Link>
                </div>
              </form>

              {/* Bottom Security Bar */}
              <div className="mt-4 p-2.5 px-3 rounded-xl bg-[#EAE9E5] dark:bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-2 text-[#5E584E] dark:text-on-surface-variant text-[11px] border border-[#DCDAD0]/80 dark:border-outline-variant/30">
                <div className="flex items-center gap-2">
                  <span className="material-symbols-outlined text-[16px] text-[#1B4D32] dark:text-secondary">
                    verified_user
                  </span>
                  <span className="text-[#1C1914] dark:text-on-surface font-semibold">
                    SOC 2 Type II Certified Infrastructure
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-[#1B4D32] animate-pulse" />
                  <span>
                    Regional Clusters:{' '}
                    <strong className="text-[#1C1914] dark:text-on-surface font-semibold">
                      14ms latency
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Aligned Telemetry Showcase (lowered) + Testimonial (bottom-aligned) */}
          <div className="lg:col-span-6 flex flex-col justify-between gap-4 lg:pt-12">
            <AgriculturalTelemetryShowcase />
            <LoginTestimonial />
          </div>
        </div>
      </div>
    </div>
  );
};
