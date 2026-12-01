import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, ChevronRight, BarChart3, Trophy, Coins, Settings, HelpCircle, LogOut, Leaf, Flame, TreePine, Pencil, Info, Footprints, MapPin, Calendar } from 'lucide-react';
import { useAuthStore } from '../stores/authStore';
import { useGuestStore, useIsGuest } from '../stores/guestStore';
import { formatNumber } from '../lib/utils';
import BottomNavigation from '../components/layout/BottomNavigation';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import LazyImage from '../components/ui/LazyImage';
import ActivityRings from '../components/ui/ActivityRings';
import StreakHeatmap from '../components/features/StreakHeatmap';
import InAppStories from '../components/features/InAppStories';
import OnboardingTour from '../components/features/OnboardingTour';
import type { TourStep } from '../components/features/OnboardingTour';
import type { HeatmapCategory } from '../components/features/StreakHeatmap';
import { getSupabase } from '../lib/supabaseLazy';
import { co2KgFromGrams, treesFromCo2Kg, caloriesFromKm } from '../lib/metrics';
import NextBadgeCard from '../components/features/NextBadgeCard';
import { formatAngka } from '../lib/angka';

export default function ProfilePage() {
  const { profile, user, signOut, isLoading, leaveGuest } = useAuthStore();
  const guest = useIsGuest();
  const guestWalks = useGuestStore((s) => s.walks);
  const navigate = useNavigate();
  const [walkDays, setWalkDays] = useState<Record<string, number>>({});
  const [contributionDays, setContributionDays] = useState<Record<string, number>>({});
  const [heatmapLoading, setHeatmapLoading] = useState(true);

  // Fetch walk + contribution dates for the heatmap. Both queries run in parallel;
  // we only flip `loading` off once BOTH resolve so the grid never flashes empty
  // before data arrives (it would read as "0 walks" even when you have some).
  useEffect(() => {
    if (!user) return;
    const since = new Date(Date.now() - 365 * 86400000).toISOString();
    let cancelled = false;
    // `heatmapLoading` starts true, so no synchronous reset here is needed for the
    // first load; the queries below flip it false once both resolve.

    const walksQ = getSupabase().then((supabase) => supabase
      .from('walks')
      .select('started_at')
      .eq('user_id', user.id)
      .gte('started_at', since)
      .then(({ data }) => {
        const counts: Record<string, number> = {};
        for (const w of data ?? []) {
          const day = new Date(w.started_at).toISOString().split('T')[0];
          counts[day] = (counts[day] || 0) + 1;
        }
        if (!cancelled) setWalkDays(counts);
      }));

    const contribQ = getSupabase().then((supabase) => supabase
      .from('air_quality_reports')
      .select('created_at')
      .eq('user_id', user.id)
      .gte('created_at', since)
      .then(({ data }) => {
        const counts: Record<string, number> = {};
        for (const r of data ?? []) {
          const day = new Date(r.created_at).toISOString().split('T')[0];
          counts[day] = (counts[day] || 0) + 1;
        }
        // Also merge local (offline-queued) contributions
        try {
          const stored = JSON.parse(localStorage.getItem('breeva_contributions') || '[]') as { createdAt: string }[];
          for (const c of stored) {
            const day = new Date(c.createdAt).toISOString().split('T')[0];
            counts[day] = (counts[day] || 0) + 1;
          }
        } catch { /* ignore */ }
        if (!cancelled) setContributionDays(counts);
      }));

    Promise.all([walksQ, contribQ]).finally(() => {
      if (!cancelled) setHeatmapLoading(false);
    });

    return () => { cancelled = true; };
  }, [user]);

  // A guest's heatmap comes from the walks recorded on this device (no server query).
  const guestWalkDays: Record<string, number> = {};
  if (guest) {
    for (const w of guestWalks) {
      const day = new Date(w.started_at).toISOString().split('T')[0];
      guestWalkDays[day] = (guestWalkDays[day] || 0) + 1;
    }
  }

  const heatmapCategories: HeatmapCategory[] = [
    {
      key: 'walks',
      label: 'Jalan',
      icon: Footprints,
      data: guest ? guestWalkDays : walkDays,
      colors: [
        'bg-emerald-200 dark:bg-emerald-800',
        'bg-emerald-300 dark:bg-emerald-700',
        'bg-emerald-400 dark:bg-emerald-600',
        'bg-emerald-500',
      ],
      hexColors: ['#a7f3d0', '#6ee7b7', '#34d399', '#10b981'],
      hexColorsDark: ['#065f46', '#047857', '#059669', '#10b981'],
      hexEmpty: '#ebedf0',
      hexEmptyDark: '#1e293b',
      empty: 'bg-gray-100 dark:bg-gray-800/80',
      unit: 'jalan',
    },
    {
      key: 'contributions',
      label: 'Kontribusi',
      icon: MapPin,
      data: guest ? {} : contributionDays,
      colors: [
        'bg-sky-200 dark:bg-sky-800',
        'bg-sky-300 dark:bg-sky-700',
        'bg-sky-400 dark:bg-sky-600',
        'bg-sky-500',
      ],
      hexColors: ['#bae6fd', '#7dd3fc', '#38bdf8', '#0ea5e9'],
      hexColorsDark: ['#075985', '#0369a1', '#0284c7', '#0ea5e9'],
      hexEmpty: '#ebedf0',
      hexEmptyDark: '#1e293b',
      empty: 'bg-gray-100 dark:bg-gray-800/80',
      unit: 'kontribusi',
    },
  ];

  const handleSignOut = async () => {
    if (guest) leaveGuest();
    else await signOut();
    navigate('/login', { replace: true });
  };

  // CO₂ from STORED grams (canonical 120 g/km) via metrics — never recomputed from
  // distance — so Profile / EcoImpact / YearInReview all agree.
  const co2Kg = co2KgFromGrams(profile?.total_co2_saved_grams || 0);
  const co2Saved = co2Kg.toFixed(1);
  const calories = caloriesFromKm(profile?.total_distance_km || 0);
  const treesEquivalent = treesFromCo2Kg(co2Kg).toFixed(2);

  const profileTourSteps: TourStep[] = [
    { target: '[data-tour="stats-bar"]', title: 'Ringkasan statistikmu', description: 'EcoPoin, jarak, jumlah jalan, dan hari beruntun dalam satu tempat.' },
    { target: '[data-tour="activity-rings"]', title: 'Cincin kemajuan', description: 'Cincin terisi saat kamu berjalan: jarak, jumlah jalan, dan poin.' },
    { target: '[data-tour="heatmap"]', title: 'Peta aktivitas', description: 'Hari-hari kamu berjalan; makin gelap, makin banyak.' },
    { target: '[data-tour="impact"]', title: 'Dampak lingkungan', description: 'Perkiraan CO₂ yang tidak keluar karena kamu berjalan kaki, bukan naik kendaraan.' },
  ];

  const menuItems = [
    { icon: <BarChart3 size={18} />, label: 'Riwayat jalan', path: '/profile/history', color: 'text-blue-500' },
    { icon: <Trophy size={18} />, label: 'Pencapaian', path: '/profile/achievements', color: 'text-amber-500' },
    { icon: <Coins size={18} />, label: 'Transaksi poin', path: '/profile/transactions', color: 'text-emerald-500' },
    { icon: <Calendar size={18} />, label: 'Kilas balik setahun', path: '/year-in-review', color: 'text-rose-500' },
    { icon: <Settings size={18} />, label: 'Pengaturan', path: '/profile/settings', color: 'text-gray-500 dark:text-gray-400' },
    { icon: <HelpCircle size={18} />, label: 'Bantuan', path: '/help', color: 'text-violet-500' },
    { icon: <Info size={18} />, label: 'Tentang Breeva', path: '/about', color: 'text-cyan-500' },
  ];

  // Skeleton loading state
  if (!profile || isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 dark:bg-gray-950 pb-24">
        {/* Header skeleton */}
        <div className="relative gradient-primary pb-20 pt-12 px-6">
          <div className="absolute inset-0 bg-white/10 dark:bg-gray-900/20" />
          <div className="max-w-2xl mx-auto relative z-10">
            <div className="w-6 h-6 rounded bg-white/20 mb-6" />
            <div className="flex flex-col items-center">
              <div className="w-24 h-24 rounded-full bg-white/20 animate-pulse" />
              <div className="mt-3 w-32 h-5 rounded-lg bg-white/20 animate-pulse" />
              <div className="mt-2 w-24 h-3.5 rounded-lg bg-white/10 animate-pulse" />
              <div className="mt-2 w-16 h-3 rounded bg-white/10 animate-pulse" />
            </div>
          </div>
        </div>

        <div className="max-w-2xl mx-auto">
          {/* Stats bar skeleton */}
          <div className="mx-4 -mt-12 relative z-10">
            <div className="rounded-2xl bg-white dark:bg-gray-900/90 border border-gray-200 dark:border-gray-700/30 shadow-lg p-5">
              <div className="grid grid-cols-4 gap-3 text-center">
                {[...Array(4)].map((_, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5">
                    <div className="w-12 h-5 rounded-md bg-gray-200 dark:bg-gray-700 animate-pulse" />
                    <div className="w-8 h-2.5 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Stories skeleton */}
          <div className="mx-4 mt-4">
            <div className="flex gap-4 overflow-hidden">
              {[...Array(5)].map((_, i) => (
                <div key={i} className="flex flex-col items-center gap-1.5 shrink-0">
                  <div className="w-16 h-16 rounded-full bg-gray-200 dark:bg-gray-800 animate-pulse" />
                  <div className="w-10 h-2.5 rounded bg-gray-100 dark:bg-gray-800/60 animate-pulse" />
                </div>
              ))}
            </div>
          </div>

          {/* Daily Progress skeleton */}
          <div className="mx-4 mt-4">
            <div className="rounded-2xl bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
              <div className="w-24 h-3 rounded bg-gray-200 dark:bg-gray-700 animate-pulse mb-4" />
              <div className="flex items-center gap-5">
                <div className="w-[100px] h-[100px] rounded-full border-[10px] border-gray-200 dark:border-gray-700 animate-pulse" />
                <div className="flex-1 space-y-3">
                  {[...Array(3)].map((_, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <div className="w-2.5 h-2.5 rounded-full bg-gray-200 dark:bg-gray-700 animate-pulse" />
                      <div className="w-14 h-3 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                      <div className="w-10 h-3 rounded bg-gray-100 dark:bg-gray-800 animate-pulse ml-auto" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Heatmap skeleton */}
          <div className="mx-4 mt-4">
            <div className="rounded-2xl bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
              <div className="w-16 h-3 rounded bg-gray-200 dark:bg-gray-700 animate-pulse mb-3" />
              <div className="grid grid-cols-[repeat(20,1fr)] gap-[3px]">
                {[...Array(140)].map((_, i) => (
                  <div key={i} className="aspect-square rounded-[2px] bg-gray-100 dark:bg-gray-800 animate-pulse" />
                ))}
              </div>
            </div>
          </div>

          {/* Impact skeleton */}
          <div className="mx-4 mt-4">
            <div className="rounded-2xl bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
              <div className="w-36 h-3 rounded bg-gray-200 dark:bg-gray-700 animate-pulse mb-4" />
              <div className="grid grid-cols-3 gap-4 text-center">
                {[...Array(3)].map((_, i) => (
                  <div key={i} className="flex flex-col items-center gap-1.5">
                    <div className="w-10 h-10 rounded-xl bg-gray-100 dark:bg-gray-800 animate-pulse" />
                    <div className="w-12 h-4 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                    <div className="w-10 h-2.5 rounded bg-gray-100 dark:bg-gray-800/60 animate-pulse" />
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Menu skeleton */}
          <div className="mx-4 mt-4">
            <div className="rounded-2xl bg-white dark:bg-gray-900/80 border border-gray-200 dark:border-gray-700/30 shadow-sm overflow-hidden divide-y divide-gray-100 dark:divide-gray-800/50">
              {[...Array(7)].map((_, i) => (
                <div key={i} className="flex items-center justify-between px-5 py-4">
                  <div className="flex items-center gap-3">
                    <div className="w-[18px] h-[18px] rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                    <div className="w-24 h-3.5 rounded bg-gray-200 dark:bg-gray-700 animate-pulse" />
                  </div>
                  <div className="w-4 h-4 rounded bg-gray-100 dark:bg-gray-800 animate-pulse" />
                </div>
              ))}
            </div>
          </div>
        </div>

        <BottomNavigation />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950 pb-24">
      {/* Gradient Header */}
      <div className="relative gradient-primary pb-20 pt-12 px-6">
        <div className="absolute inset-0 bg-white/10 dark:bg-gray-900/20 backdrop-blur-sm" />

        <div className="max-w-2xl mx-auto relative z-10">
          <motion.button
            initial={{ opacity: 0, x: -10 }}
            animate={{ opacity: 1, x: 0 }}
            onClick={() => navigate(-1)}
            aria-label="Kembali"
            className="text-white/80 hover:text-white mb-6 p-1 -ml-1"
          >
            <ChevronLeft size={24} />
          </motion.button>

          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: 0.1 }}
            className="flex flex-col items-center"
          >
            <div className="w-24 h-24 rounded-full border-4 border-white/30 overflow-hidden bg-white dark:bg-gray-900/20 backdrop-blur-sm shadow-xl">
              {profile?.avatar_url ? (
                <LazyImage src={profile.avatar_url} alt={profile.full_name || 'Profil'} className="w-full h-full" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-3xl text-white font-bold">
                  {profile?.full_name?.[0]?.toUpperCase() || '?'}
                </div>
              )}
            </div>
            <h1 className="mt-3 text-xl font-bold text-white">{profile?.full_name || 'Eco Walker'}</h1>
            <p className="text-white/70 text-sm">{guest ? 'Mode tamu · data di perangkat ini' : `@${profile?.email?.split('@')[0] || 'user'}`}</p>
            {/* Level + tier + XP progress (derived from xp/level; thresholds match _level_for_xp) */}
            {(() => {
              const xp = profile?.xp ?? 0;
              const level = profile?.level ?? 1;
              const tier = profile?.tier ?? 'seed';
              const into = Math.max(0, xp - 50 * (level - 1) * (level - 1));
              const span = 50 * (2 * level - 1);
              const pct = Math.min(100, Math.round((into / span) * 100));
              const tierLabel: Record<string, string> = {
                seed: 'Benih', sprout: 'Tunas', sapling: 'Semai', tree: 'Pohon', forest: 'Hutan',
              };
              return (
                <div className="mt-3 w-full max-w-[220px] mx-auto">
                  <div className="flex items-center justify-center mb-1.5">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white/20 text-white">
                      Lv {level} · {tierLabel[tier] || tier}
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-white/20 overflow-hidden">
                    <div className="h-full bg-white/80 rounded-full transition-all duration-500" style={{ width: `${pct}%` }} />
                  </div>
                  <div className="text-[10px] text-white/60 text-center mt-1">{into}/{span} XP ke Lv {level + 1}</div>
                </div>
              );
            })()}
            {!guest && (
              <Link
                to="/profile/edit"
                className="mt-2 flex items-center gap-1 text-xs text-white/60 hover:text-white/90 transition"
              >
                <Pencil size={11} />
                Ubah profil
              </Link>
            )}
          </motion.div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto">
        {/* Glass Stats Bar */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="mx-4 -mt-12 relative z-10"
        >
          <div data-tour="stats-bar" className="rounded-2xl bg-white dark:bg-gray-900/90 backdrop-blur-2xl border border-gray-200 dark:border-gray-700/30 shadow-lg p-5">
            <div className="grid grid-cols-4 gap-3 text-center">
              <div>
                <AnimatedNumber value={profile?.ecopoints_balance || 0} className="text-lg font-bold tabular-nums text-accent-500" />
                <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">Poin</div>
              </div>
              <div>
                <AnimatedNumber value={profile?.total_distance_km || 0} decimals={1} className="text-lg font-bold tabular-nums text-gray-900 dark:text-white" />
                <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">km</div>
              </div>
              <div>
                <AnimatedNumber value={profile?.total_walks || 0} className="text-lg font-bold tabular-nums text-gray-900 dark:text-white" />
                <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">Jalan</div>
              </div>
              <div>
                <AnimatedNumber value={profile?.current_streak || 0} className="text-lg font-bold tabular-nums text-primary-500" />
                <div className="text-[10px] text-gray-500 dark:text-gray-400 uppercase tracking-wider mt-1">Beruntun</div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Stories */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="mx-4 mt-4"
        >
          <InAppStories />
        </motion.div>

        {/* Environmental Impact Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="mx-4 mt-4"
        >
          <div className="rounded-2xl bg-white dark:bg-gray-900/80 backdrop-blur-xl border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-4">
              Kemajuan
            </h3>
            <div data-tour="activity-rings" className="flex items-center gap-5">
              <ActivityRings
                size={100}
                rings={[
                  { label: 'Jarak', value: profile?.total_distance_km || 0, max: Math.max(profile?.total_distance_km || 0, 5), color: '#10b981' },
                  { label: 'Jalan', value: profile?.total_walks || 0, max: Math.max(profile?.total_walks || 0, 3), color: '#3b82f6' },
                  { label: 'Poin', value: profile?.ecopoints_balance || 0, max: Math.max(profile?.ecopoints_balance || 0, 500), color: '#f59e0b' },
                ]}
              />
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
                  <span className="text-xs text-gray-600 dark:text-gray-400">Jarak</span>
                  <span className="text-xs font-bold text-gray-900 dark:text-white ml-auto">{formatAngka(profile?.total_distance_km || 0, 1, 1)} km</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-blue-500" />
                  <span className="text-xs text-gray-600 dark:text-gray-400">Jalan</span>
                  <span className="text-xs font-bold text-gray-900 dark:text-white ml-auto">{profile?.total_walks || 0}</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                  <span className="text-xs text-gray-600 dark:text-gray-400">Poin</span>
                  <span className="text-xs font-bold text-gray-900 dark:text-white ml-auto">{formatNumber(profile?.ecopoints_balance || 0)}</span>
                </div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Environmental Impact Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.32 }}
          className="mx-4 mt-4"
        >
          <div data-tour="heatmap" className="rounded-2xl bg-white dark:bg-gray-900/80 backdrop-blur-xl border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-3">
              Aktivitas
            </h3>
            <StreakHeatmap categories={heatmapCategories} loading={guest ? false : heatmapLoading} />
          </div>
        </motion.div>

        {/* Environmental Impact Card */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="mx-4 mt-4"
        >
          <div data-tour="impact" className="rounded-2xl bg-white dark:bg-gray-900/80 backdrop-blur-xl border border-gray-200 dark:border-gray-700/30 shadow-sm p-5">
            <h3 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-4">
              Dampak lingkunganmu
            </h3>
            <div className="grid grid-cols-3 gap-4 text-center">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-500/10 mb-1.5">
                  <Leaf size={18} className="text-emerald-500" />
                </div>
                <div className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{co2Saved.replace('.', ',')} kg</div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">CO₂ dihemat</div>
              </div>
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-orange-50 dark:bg-orange-500/10 mb-1.5">
                  <Flame size={18} className="text-orange-500" />
                </div>
                <div className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{formatNumber(calories)}</div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">Kalori</div>
              </div>
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-xl bg-green-50 dark:bg-green-500/10 mb-1.5">
                  <TreePine size={18} className="text-green-600" />
                </div>
                <div className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{treesEquivalent.replace('.', ',')}</div>
                <div className="text-[10px] text-gray-500 dark:text-gray-400 mt-0.5">Setara pohon</div>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Next-badge nudge */}
        <div className="mx-4 mt-4">
          <NextBadgeCard />
        </div>

        {/* Menu List */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="mx-4 mt-4"
        >
          <div className="rounded-2xl bg-white dark:bg-gray-900/80 backdrop-blur-xl border border-gray-200 dark:border-gray-700/30 shadow-sm overflow-hidden divide-y divide-gray-100 dark:divide-gray-800/50">
            {menuItems.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className="flex items-center justify-between px-5 py-4 hover:bg-gray-50 dark:bg-gray-950/50 dark:hover:bg-white dark:bg-gray-900/5 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <span className={item.color}>{item.icon}</span>
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">{item.label}</span>
                </div>
                <ChevronRight size={16} className="text-gray-400 dark:text-gray-500" />
              </Link>
            ))}
          </div>
        </motion.div>

        {/* Sign Out */}
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.5 }}
          className="mx-4 mt-4"
        >
          <button
            onClick={handleSignOut}
            className="rounded-2xl bg-white dark:bg-gray-900/80 backdrop-blur-xl border border-gray-200 dark:border-gray-700/30 shadow-sm w-full py-4 px-5 flex items-center justify-center gap-2 text-red-600 dark:text-red-400 hover:bg-red-50/50 dark:hover:bg-red-900/10 transition-colors"
          >
            <LogOut size={18} />
            <span className="text-sm font-medium">{guest ? 'Keluar dari mode tamu' : 'Keluar'}</span>
          </button>
        </motion.div>
      </div>

      <OnboardingTour tourId="profile" steps={profileTourSteps} />
      <BottomNavigation />
    </div>
  );
}
