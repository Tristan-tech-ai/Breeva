import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../stores/authStore';
import { Eye, EyeOff, Mail, Lock, User, ArrowLeft, Check, X, UserRound } from 'lucide-react';
import logoBreeva from '../assets/logo-breeva.svg';

type AuthView = 'login' | 'signup' | 'forgot-password' | 'reset-sent';

export default function LoginPage() {
  const {
    user, isLoading, signInWithGoogle, signInWithEmail, signUpWithEmail,
    sendResetPasswordEmail, pendingVerification,
    error, setError, enterGuest,
  } = useAuthStore();
  const [view, setView] = useState<AuthView>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const location = useLocation();
  const navigate = useNavigate();
  const from = (location.state as { from?: { pathname: string } })?.from?.pathname || '/home';

  // If there's a pending verification, redirect to the dedicated verify page
  if (pendingVerification) {
    return <Navigate to="/verify-email" replace />;
  }

  // Redirect if already authenticated
  if (user && !isLoading) {
    return <Navigate to={from} replace />;
  }

  // Password strength calculator
  const getPasswordStrength = (pw: string) => {
    let score = 0;
    if (pw.length >= 6) score++;
    if (pw.length >= 8) score++;
    if (/[A-Z]/.test(pw)) score++;
    if (/[0-9]/.test(pw)) score++;
    if (/[^A-Za-z0-9]/.test(pw)) score++;
    return score; // 0-5
  };

  const strengthScore = getPasswordStrength(password);
  const strengthLabel = ['', 'Lemah', 'Lemah', 'Cukup', 'Kuat', 'Sangat kuat'][strengthScore] || '';
  const strengthColor = ['', 'bg-red-500', 'bg-orange-500', 'bg-amber-500', 'bg-primary-500', 'bg-emerald-500'][strengthScore] || '';
  const strengthTextColor = ['', 'text-red-500', 'text-orange-500', 'text-amber-500', 'text-primary-500', 'text-emerald-500'][strengthScore] || '';

  const handleGoogleSignIn = async () => {
    setIsSubmitting(true);
    await signInWithGoogle();
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);

    if (view === 'login') {
      const ok = await signInWithEmail(email, password);
      if (!ok) setIsSubmitting(false);
    } else {
      if (!fullName.trim()) {
        setError('Isi nama lengkapmu');
        setIsSubmitting(false);
        return;
      }
      if (password !== confirmPassword) {
        setError('Kata sandi tidak sama');
        setIsSubmitting(false);
        return;
      }
      if (strengthScore < 3) {
        setError('Kata sandi terlalu lemah. Pakai minimal 8 karakter dengan huruf besar, angka, atau simbol.');
        setIsSubmitting(false);
        return;
      }
      const ok = await signUpWithEmail(email, password, fullName.trim());
      setIsSubmitting(false);
      if (ok) navigate('/verify-email', { replace: true });
    }
  };

  const handleForgotPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetEmail.trim()) {
      setError('Isi emailmu');
      return;
    }
    setIsSubmitting(true);
    const ok = await sendResetPasswordEmail(resetEmail.trim());
    setIsSubmitting(false);
    if (ok) setView('reset-sent');
  };

  // Guest mode (F1-17): the full app without an account, data kept on this device.
  const handleGuest = () => {
    enterGuest();
    navigate(from, { replace: true });
  };

  const switchView = (v: AuthView) => {
    setView(v);
    setError(null);
  };

  return (
    <div className="gradient-mesh-bg min-h-screen flex flex-col overflow-hidden scrollbar-hide">
      {/* Back to landing */}
      <button
        onClick={() => navigate('/')}
        className="fixed left-4 z-30 inline-flex items-center gap-1.5 text-sm font-medium text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white bg-white/70 dark:bg-gray-800/60 backdrop-blur border border-white/60 dark:border-white/10 rounded-full pl-2 pr-3.5 py-1.5 shadow-sm transition-colors"
        style={{ top: 'max(1rem, env(safe-area-inset-top))' }}
        aria-label="Kembali ke beranda"
      >
        <ArrowLeft className="w-4 h-4" /> Kembali ke beranda
      </button>

      {/* Desktop: Split layout / Mobile: Single column */}
      <div className="flex flex-1 flex-col lg:flex-row h-screen">
        {/* Left Panel - Branding (Desktop only, fixed position) */}
        <div className="hidden lg:flex lg:w-1/2 lg:h-screen lg:sticky lg:top-0 relative overflow-hidden items-center justify-center p-12">
          {/* Decorative gradient blobs */}
          <div className="absolute inset-0">
            <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary-500/20 rounded-full blur-3xl animate-pulse" />
            <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-accent-500/15 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '1s' }} />
            <div className="absolute top-1/2 left-1/2 w-72 h-72 bg-secondary-500/10 rounded-full blur-3xl animate-pulse" style={{ animationDelay: '2s' }} />
          </div>

          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: 'easeOut' }}
            className="relative z-10 max-w-lg text-center"
          >
            {/* Logo */}
            <div className="flex items-center justify-center gap-3 mb-8">
              {logoBreeva ? (
                <img src={logoBreeva} alt="Breeva" className="h-14 w-auto" />
              ) : (
                <span className="text-5xl">🍃</span>
              )}
              <h1 className="text-4xl font-bold text-gray-900 dark:text-white tracking-tight">
                Breeva
              </h1>
            </div>

            <h2 className="text-2xl font-semibold text-gray-800 dark:text-gray-200 mb-4">
              Pilih jalan dengan asap kendaraan paling sedikit
            </h2>
            <p className="text-lg text-gray-600 dark:text-gray-400 leading-relaxed">
              Peta asap kendaraan per ruas jalan untuk Badung–Denpasar dan Kota Bogor, rute yang dihitung di ponselmu, dan EcoPoints untuk setiap jalan kaki.
            </p>

            {/* Stats */}
            <div className="mt-12 grid grid-cols-3 gap-6">
              {[
                { label: 'peta asap kendaraan', value: 'Per ruas' },
                { label: 'dihitung ulang di cloud', value: 'Tiap jam' },
                { label: 'peta dan rute untuk tamu', value: 'Tanpa akun' },
              ].map((stat) => (
                <div key={stat.label} className="glass-card p-4">
                  <div className="text-xl font-bold text-primary-600 dark:text-primary-400">
                    {stat.value}
                  </div>
                  <div className="text-xs text-gray-500 dark:text-gray-400 mt-1">
                    {stat.label}
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Right Panel / Main (Login Card) */}
        {/* M-D250 (Tristan 3 Dec, laptop photo: "Masuk sebagai tamu" cut off): the card was centred with items-center, so on a
            laptop shorter than the card (1366x768 with the browser bar, or zoom 125%) its top hung above the screen where it
            cannot be scrolled to (-117 to -182 px). my-auto centres it when it fits and starts it at the top when it does not. */}
        <div className="flex-1 min-h-0 flex justify-center p-6 lg:p-12 overflow-y-auto lg:h-screen scrollbar-hide" data-panel-masuk>
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5, ease: 'easeOut' }}
            className="w-full max-w-md my-auto"
          >
            {/* Mobile Logo (tap → landing) */}
            <button
              type="button"
              onClick={() => navigate('/')}
              className="lg:hidden w-full flex items-center justify-center gap-2 mt-10 mb-6 hover:opacity-80 transition"
              aria-label="Ke beranda Breeva"
            >
              {logoBreeva ? (
                <img src={logoBreeva} alt="Breeva" className="h-10 w-auto" />
              ) : (
                <span className="text-4xl">🍃</span>
              )}
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white tracking-tight">
                Breeva
              </h1>
            </button>

            {/* Guest mode stays one tap away for people who do not want an account yet */}
            <div className="mb-4 rounded-2xl border border-gray-200 dark:border-gray-700/50 bg-white/80 dark:bg-gray-900/40 p-4">
              <p className="text-sm font-semibold text-gray-900 dark:text-white">Belum mau membuat akun?</p>
              <p className="mt-1 text-[13px] leading-relaxed text-gray-600 dark:text-gray-300">
                Pakai Breeva sebagai tamu: peta, rute di perangkat, dan catatan jalan tersimpan di perangkat ini. Poin, misi,
                dan riwayat di akun butuh masuk dengan Google atau email.
              </p>
              <button
                type="button"
                onClick={handleGuest}
                className="mt-3 w-full flex items-center justify-center gap-2 rounded-xl border border-primary-500/40 py-3 text-sm font-semibold text-primary-700 dark:text-primary-300 hover:bg-primary-50 dark:hover:bg-primary-900/20 transition"
              >
                <UserRound className="w-4 h-4" />
                Masuk sebagai tamu
              </button>
            </div>

            {/* Glass Login Card */}
            <div className="glass-card p-8 lg:p-10">
              <AnimatePresence mode="wait">
                {/* ─── LOGIN / SIGNUP ─── */}
                {(view === 'login' || view === 'signup') && (
                  <motion.div key="auth-form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
                    {/* Tab Switcher */}
                    <div className="flex rounded-xl bg-gray-100 dark:bg-gray-800/60 p-1 mb-6">
                      {(['login', 'signup'] as AuthView[]).map((v) => (
                        <button
                          key={v}
                          onClick={() => switchView(v)}
                          className={`flex-1 py-2.5 text-sm font-semibold rounded-lg transition-all duration-200 ${
                            view === v
                              ? 'bg-white dark:bg-gray-700 text-gray-900 dark:text-white shadow-sm'
                              : 'text-gray-600 dark:text-gray-300 hover:text-gray-800 dark:hover:text-gray-100'
                          }`}
                        >
                          {v === 'login' ? 'Masuk' : 'Daftar'}
                        </button>
                      ))}
                    </div>

                    <div className="text-center mb-6">
                      <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
                        {view === 'login' ? 'Selamat datang kembali' : 'Buat akun'}
                      </h2>
                      <p className="text-gray-500 dark:text-gray-400 mt-1 text-sm">
                        {view === 'login' ? 'Masuk untuk melanjutkan EcoPoints-mu' : 'Mulai jalan kaki lewat udara yang lebih bersih'}
                      </p>
                    </div>

                    {/* Error message */}
                    <AnimatePresence>
                      {error && (
                        <motion.div
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm text-center"
                        >
                          {error}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    {/* Email/Password Form */}
                    <form onSubmit={handleEmailSubmit} className="space-y-4">
                      {/* Name field (signup only) */}
                      <AnimatePresence>
                        {view === 'signup' && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                          >
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                              Nama lengkap
                            </label>
                            <div className="relative">
                              <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400" />
                              <input
                                type="text"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder="Nama lengkap"
                                className="w-full pl-11 pr-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition"
                                required
                              />
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Email */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                          Email
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400" />
                          <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="you@email.com"
                            className="w-full pl-11 pr-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition"
                            required
                          />
                        </div>
                      </div>

                      {/* Password */}
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                          Kata sandi
                        </label>
                        <div className="relative">
                          <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400" />
                          <input
                            type={showPassword ? 'text' : 'password'}
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="••••••••"
                            className="w-full pl-11 pr-12 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition"
                            required
                            minLength={6}
                          />
                          <button aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                            type="button"
                            onClick={() => setShowPassword(!showPassword)}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 dark:hover:text-gray-300 transition"
                          >
                            {showPassword ? <EyeOff className="w-4.5 h-4.5" /> : <Eye className="w-4.5 h-4.5" />}
                          </button>
                        </div>

                        {/* Password strength indicator (signup only) */}
                        {view === 'signup' && password.length > 0 && (
                          <div className="mt-2">
                            <div className="flex gap-1 mb-1.5">
                              {[1, 2, 3, 4, 5].map((level) => (
                                <div
                                  key={level}
                                  className={`h-1.5 flex-1 rounded-full transition-all duration-300 ${
                                    level <= strengthScore ? strengthColor : 'bg-gray-200 dark:bg-gray-700'
                                  }`}
                                />
                              ))}
                            </div>
                            <div className="flex items-center justify-between">
                              <span className={`text-xs font-medium ${strengthTextColor}`}>{strengthLabel}</span>
                              <div className="flex items-center gap-2 text-xs text-gray-400">
                                <span className={`flex items-center gap-0.5 ${password.length >= 8 ? 'text-emerald-500' : ''}`}>
                                  {password.length >= 8 ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />} 8+
                                </span>
                                <span className={`flex items-center gap-0.5 ${/[A-Z]/.test(password) ? 'text-emerald-500' : ''}`}>
                                  {/[A-Z]/.test(password) ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />} A-Z
                                </span>
                                <span className={`flex items-center gap-0.5 ${/[0-9]/.test(password) ? 'text-emerald-500' : ''}`}>
                                  {/[0-9]/.test(password) ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />} 0-9
                                </span>
                                <span className={`flex items-center gap-0.5 ${/[^A-Za-z0-9]/.test(password) ? 'text-emerald-500' : ''}`}>
                                  {/[^A-Za-z0-9]/.test(password) ? <Check className="w-3 h-3" /> : <X className="w-3 h-3" />} !@#
                                </span>
                              </div>
                            </div>
                          </div>
                        )}
                      </div>

                      {/* ulangi kata sandi (hanya saat daftar) */}
                      <AnimatePresence>
                        {view === 'signup' && (
                          <motion.div
                            initial={{ opacity: 0, height: 0 }}
                            animate={{ opacity: 1, height: 'auto' }}
                            exit={{ opacity: 0, height: 0 }}
                            transition={{ duration: 0.2 }}
                          >
                            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                              Ulangi kata sandi
                            </label>
                            <div className="relative">
                              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400" />
                              <input
                                type={showPassword ? 'text' : 'password'}
                                value={confirmPassword}
                                onChange={(e) => setConfirmPassword(e.target.value)}
                                placeholder="••••••••"
                                className={`w-full pl-11 pr-12 py-3 rounded-xl border bg-white/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 transition ${
                                  confirmPassword && confirmPassword !== password
                                    ? 'border-red-300 dark:border-red-700 focus:border-red-500'
                                    : confirmPassword && confirmPassword === password
                                    ? 'border-emerald-300 dark:border-emerald-700 focus:border-emerald-500'
                                    : 'border-gray-200 dark:border-gray-700 focus:border-primary-500'
                                }`}
                                required
                              />
                              {confirmPassword && (
                                <div className="absolute right-3.5 top-1/2 -translate-y-1/2">
                                  {confirmPassword === password ? (
                                    <Check className="w-4.5 h-4.5 text-emerald-500" />
                                  ) : (
                                    <X className="w-4.5 h-4.5 text-red-400" />
                                  )}
                                </div>
                              )}
                            </div>
                            {confirmPassword && confirmPassword !== password && (
                              <p className="text-xs text-red-500 mt-1">Kata sandi tidak sama</p>
                            )}
                          </motion.div>
                        )}
                      </AnimatePresence>

                      {/* Forgot Password link (login only) */}
                      {view === 'login' && (
                        <div className="text-right">
                          <button
                            type="button"
                            onClick={() => switchView('forgot-password')}
                            className="text-sm text-primary-500 hover:text-primary-600 dark:hover:text-primary-400 font-medium transition"
                          >
                            Lupa kata sandi?
                          </button>
                        </div>
                      )}

                      {/* Submit Button */}
                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white font-semibold shadow-lg shadow-primary-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
                      >
                        {isSubmitting ? (
                          <div className="flex items-center justify-center gap-2">
                            <div className="w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>{view === 'login' ? 'Masuk...' : 'Mengirim verifikasi...'}</span>
                          </div>
                        ) : (
                          view === 'login' ? 'Masuk' : 'Buat akun'
                        )}
                      </button>
                    </form>

                    {/* Divider */}
                    <div className="my-6 flex items-center gap-3">
                      <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                      <span className="text-xs text-gray-400 dark:text-gray-500 uppercase tracking-wider">atau</span>
                      <div className="flex-1 h-px bg-gray-200 dark:bg-gray-700" />
                    </div>

                    {/* Google Sign-In Button */}
                    <button
                      onClick={handleGoogleSignIn}
                      disabled={isSubmitting}
                      className="glass-button w-full flex items-center justify-center gap-3 py-3 px-6 text-sm font-medium text-gray-700 dark:text-gray-200 hover:border-primary-300 dark:hover:border-primary-600 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
                    >
                      <svg className="w-5 h-5" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
                      </svg>
                      <span>Lanjut dengan Google</span>
                    </button>

                    <p className="mt-5 text-center text-xs text-gray-400 dark:text-gray-500 leading-relaxed">
                      Koneksi terenkripsi; data akunmu tidak kami bagikan.
                    </p>
                  </motion.div>
                )}

                {/* ─── FORGOT PASSWORD ─── */}
                {view === 'forgot-password' && (
                  <motion.div key="forgot-form" initial={{ opacity: 0, x: 20 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -20 }} transition={{ duration: 0.2 }}>
                    <button
                      onClick={() => switchView('login')}
                      className="flex items-center gap-1.5 text-sm text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300 mb-4 transition"
                    >
                      <ArrowLeft className="w-4 h-4" />
                      Kembali ke halaman masuk
                    </button>

                    <div className="text-center mb-6">
                      <div className="w-14 h-14 mx-auto mb-4 rounded-2xl bg-gradient-to-br from-amber-100 to-amber-200 dark:from-amber-900/40 dark:to-amber-800/30 flex items-center justify-center">
                        <Lock className="w-7 h-7 text-amber-600 dark:text-amber-400" />
                      </div>
                      <h2 className="text-2xl font-bold text-gray-900 dark:text-white">Atur ulang kata sandi</h2>
                      <p className="text-gray-500 dark:text-gray-400 mt-2 text-sm">
                        Masukkan emailmu, kami kirim tautan untuk mengatur ulang kata sandi.
                      </p>
                    </div>

                    {/* Error message */}
                    <AnimatePresence>
                      {error && (
                        <motion.div
                          initial={{ opacity: 0, y: -10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -10 }}
                          className="mb-4 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 text-red-600 dark:text-red-400 text-sm text-center"
                        >
                          {error}
                        </motion.div>
                      )}
                    </AnimatePresence>

                    <form onSubmit={handleForgotPassword} className="space-y-4">
                      <div>
                        <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1.5">
                          Email
                        </label>
                        <div className="relative">
                          <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4.5 h-4.5 text-gray-400" />
                          <input
                            type="email"
                            value={resetEmail}
                            onChange={(e) => setResetEmail(e.target.value)}
                            placeholder="you@email.com"
                            className="w-full pl-11 pr-4 py-3 rounded-xl border border-gray-200 dark:border-gray-700 bg-white/50 dark:bg-gray-800/50 text-gray-900 dark:text-white placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-primary-500/30 focus:border-primary-500 transition"
                            required
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white font-semibold shadow-lg shadow-primary-500/25 disabled:opacity-50 disabled:cursor-not-allowed transition-all duration-200"
                      >
                        {isSubmitting ? (
                          <div className="flex items-center justify-center gap-2">
                            <div className="w-4.5 h-4.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                            <span>Mengirim...</span>
                          </div>
                        ) : 'Kirim tautan atur ulang'}
                      </button>
                    </form>
                  </motion.div>
                )}

                {/* ─── RESET EMAIL SENT ─── */}
                {view === 'reset-sent' && (
                  <motion.div key="reset-sent" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ duration: 0.3 }}>
                    <div className="text-center">
                      <div className="w-16 h-16 mx-auto mb-5 rounded-full bg-gradient-to-br from-primary-100 to-primary-200 dark:from-primary-900/40 dark:to-primary-800/30 flex items-center justify-center">
                        <Mail className="w-8 h-8 text-primary-600 dark:text-primary-400" />
                      </div>
                      <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">Cek emailmu</h2>
                      <p className="text-gray-500 dark:text-gray-400 text-sm mb-2">
                        Kami mengirim tautan atur ulang ke
                      </p>
                      <p className="font-semibold text-gray-700 dark:text-gray-300 mb-6">{resetEmail}</p>
                      <p className="text-xs text-gray-400 dark:text-gray-500 mb-6">
                        Tidak menerima email? Cek folder spam atau coba lagi.
                      </p>
                      <button
                        onClick={() => switchView('login')}
                        className="w-full py-3 rounded-xl bg-gradient-to-r from-primary-500 to-primary-600 hover:from-primary-600 hover:to-primary-700 text-white font-semibold shadow-lg shadow-primary-500/25 transition-all duration-200"
                      >
                        Kembali ke halaman masuk
                      </button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Terms & Privacy */}
            <p className="mt-6 text-center text-xs text-gray-400 dark:text-gray-500">
              Dengan melanjutkan, kamu menyetujui{' '}
              <a href="/terms" className="text-primary-500 hover:underline">
                Ketentuan Layanan
              </a>{' '}
              dan{' '}
              <a href="/privacy" className="text-primary-500 hover:underline">
                Kebijakan Privasi
              </a>
            </p>
          </motion.div>
        </div>
      </div>
    </div>
  );
}
