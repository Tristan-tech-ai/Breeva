import { useEffect, useState, lazy, Suspense } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { ChevronLeft, Leaf, TreePine, Flame, TrendingUp, Award, Footprints, Share2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import { wibWeekStart } from '../lib/wibWeek';
import { useAuthStore } from '../stores/authStore';
import { supabase } from '../lib/supabase';
import BottomNavigation from '../components/layout/BottomNavigation';
import AnimatedNumber from '../components/ui/AnimatedNumber';
import WeeklySummaryCard from '../components/features/WeeklySummaryCard';
import { co2KgFromGrams, treesFromCo2Kg, caloriesFromKm, WEEKLY_GOAL_KM } from '../lib/metrics';

const LazyCharts = lazy(() => import('recharts').then(m => ({
  default: ({ data, tab }: { data: WeeklyData[]; tab: 'co2' | 'distance' }) => (
    <m.ResponsiveContainer width="100%" height="100%">
      {tab === 'co2' ? (
        <m.BarChart data={data}>
          <m.XAxis dataKey="week" tick={{ fontSize: 10 }} stroke="#9ca3af" />
          <m.YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" width={30} tickFormatter={(v: number) => (typeof v === 'number' ? v.toLocaleString('id-ID') : String(v))} />
          <m.Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} formatter={(v) => [`${v} kg`, 'CO₂ dihemat']} />
          <m.Bar dataKey="co2" fill="#10b981" radius={[4, 4, 0, 0]} />
        </m.BarChart>
      ) : (
        <m.LineChart data={data}>
          <m.XAxis dataKey="week" tick={{ fontSize: 10 }} stroke="#9ca3af" />
          <m.YAxis tick={{ fontSize: 10 }} stroke="#9ca3af" width={30} tickFormatter={(v: number) => (typeof v === 'number' ? v.toLocaleString('id-ID') : String(v))} />
          <m.Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: 'none', boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} formatter={(v) => [`${v} km`, 'Jarak']} />
          <m.Line type="monotone" dataKey="distance" stroke="#3b82f6" strokeWidth={2} dot={{ r: 3 }} />
        </m.LineChart>
      )}
    </m.ResponsiveContainer>
  )
})));

interface WeeklyData {
  week: string;
  co2: number;
  distance: number;
  walks: number;
}

export default function EcoImpactPage() {
  const navigate = useNavigate();
  const { profile, user } = useAuthStore();
  const [weeklyData, setWeeklyData] = useState<WeeklyData[]>([]);
  const [chartTab, setChartTab] = useState<'co2' | 'distance'>('co2');
  const [avgStats, setAvgStats] = useState<{ km: number; co2: number; walks: number } | null>(null);
  // Distance walked in this WIB week (N-57: the 'weekly goal' bar used total km modulo the goal)
  const [pekanIni, setPekanIni] = useState({ km: 0, walks: 0, co2: 0 });
  const kmPekanIni = pekanIni.km;

  useEffect(() => {
    if (!user) return;
    (async () => {
      const since = new Date();
      since.setDate(since.getDate() - 56); // 8 weeks
      const { data: walks } = await supabase
        .from('walks')
        .select('distance_meters, co2_saved_grams, completed_at')
        .eq('user_id', user.id)
        .gte('completed_at', since.toISOString())
        .order('completed_at', { ascending: true });

      if (!walks?.length) return;
      const mulai = Date.parse(`${wibWeekStart()}T00:00:00+07:00`);
      const ini = walks.filter((w) => Date.parse(w.completed_at) >= mulai);
      setPekanIni({
        km: ini.reduce((t, w) => t + (w.distance_meters || 0) / 1000, 0),
        walks: ini.length,
        co2: ini.reduce((t, w) => t + (w.co2_saved_grams || 0) / 1000, 0),
      });

      const buckets: Record<string, { co2: number; distance: number; walks: number }> = {};
      for (const w of walks) {
        const d = new Date(w.completed_at);
        const weekStart = new Date(d);
        weekStart.setDate(d.getDate() - d.getDay());
        const key = `${weekStart.getMonth() + 1}/${weekStart.getDate()}`;
        if (!buckets[key]) buckets[key] = { co2: 0, distance: 0, walks: 0 };
        buckets[key].co2 += (w.co2_saved_grams || 0) / 1000;
        buckets[key].distance += (w.distance_meters || 0) / 1000;
        buckets[key].walks += 1;
      }
      setWeeklyData(Object.entries(buckets).map(([week, v]) => ({
        week,
        co2: Number(v.co2.toFixed(2)),
        distance: Number(v.distance.toFixed(2)),
        walks: v.walks,
      })));
    })();

    // Fetch average stats across all users
    supabase
      .from('users')
      .select('total_distance_km, total_co2_saved_grams, total_walks')
      .then(({ data: allUsers }) => {
        if (allUsers && allUsers.length > 1) {
          const count = allUsers.length;
          const avgKm = allUsers.reduce((s, u) => s + (u.total_distance_km || 0), 0) / count;
          const avgCo2 = allUsers.reduce((s, u) => s + (u.total_co2_saved_grams || 0), 0) / count;
          const avgWalks = allUsers.reduce((s, u) => s + (u.total_walks || 0), 0) / count;
          setAvgStats({ km: avgKm, co2: avgCo2 / 1000, walks: avgWalks });
        }
      });
  }, [user]);

  const totalKm = profile?.total_distance_km || 0;
  const totalWalks = profile?.total_walks || 0;
  const co2Saved = co2KgFromGrams(profile?.total_co2_saved_grams || 0).toFixed(1);
  const treesEquivalent = treesFromCo2Kg(Number(co2Saved)).toFixed(2);
  const caloriesBurned = caloriesFromKm(totalKm);
  const currentStreak = profile?.current_streak || 0;

  const handleShareImpact = async () => {
    const text = `Dampak jalan kakiku di Breeva\n${totalKm.toLocaleString('id-ID', { maximumFractionDigits: 1 })} km (${totalWalks} jalan)\n${co2Saved.replace('.', ',')} kg CO\u2082 dihemat\nsetara ${treesEquivalent.replace('.', ',')} pohon\n${currentStreak} hari beruntun\n\nbreeva.site`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Dampak jalan kakiku - Breeva', text });
      } else {
        await navigator.clipboard.writeText(text);
        toast.success('Ringkasan dampak disalin');
      }
    } catch { /* cancelled */ }
  };

  const impactCards = [
    {
      icon: Leaf,
      label: 'CO₂ dihemat',
      value: `${co2Saved.replace('.', ',')} kg`,
      description: 'dibanding naik kendaraan sejauh itu',
      color: 'from-emerald-400 to-green-500',
      bg: 'bg-emerald-50 dark:bg-emerald-900/20',
    },
    {
      icon: TreePine,
      label: 'Setara pohon',
      value: treesEquivalent.replace('.', ','),
      description: 'serapan CO₂ satu pohon setahun',
      color: 'from-green-400 to-emerald-600',
      bg: 'bg-green-50 dark:bg-green-900/20',
    },
  ];

  const weeklyGoal = WEEKLY_GOAL_KM;
  const weeklyProgress = Math.min(kmPekanIni / weeklyGoal * 100, 100);

  const milestones = [
    { distance: 10, label: '10 km pertama', icon: '🌱', unlocked: totalKm >= 10 },
    { distance: 50, label: 'Pejalan 50 km', icon: '🚶', unlocked: totalKm >= 50 },
    { distance: 100, label: 'Klub 100 km', icon: '💯', unlocked: totalKm >= 100 },
    { distance: 500, label: 'Pejuang hijau', icon: '🌿', unlocked: totalKm >= 500 },
    { distance: 1000, label: 'Legenda 1.000 km', icon: '🏆', unlocked: totalKm >= 1000 },
  ];

  return (
    <div className="gradient-mesh-bg min-h-screen pb-24">
      {/* Header */}
      <div className="sticky top-0 z-20 glass-nav px-4 py-3 flex items-center justify-between safe-area-top">
        <button aria-label="Kembali" onClick={() => navigate(-1)} className="text-gray-600 dark:text-gray-300 p-1">
          <ChevronLeft className="w-6 h-6" />
        </button>
        <h1 className="text-base font-semibold text-gray-900 dark:text-white">Dampak lingkungan</h1>
        <button aria-label="Bagikan" onClick={handleShareImpact} className="text-primary-500 p-1">
          <Share2 className="w-5 h-5" />
        </button>
      </div>

      <div className="max-w-2xl mx-auto px-4 pt-4 pb-12 space-y-5">
        {/* Hero stat */}
        <motion.div
          initial={{ opacity: 0, scale: 0.95 }}
          animate={{ opacity: 1, scale: 1 }}
          className="gradient-primary rounded-2xl p-6 text-center shadow-lg shadow-primary-500/20"
        >
          <Leaf className="w-8 h-8 text-white/80 mx-auto mb-2" />
          <p className="text-white/70 text-xs uppercase tracking-wider mb-1">Total jalan kakimu</p>
          <AnimatedNumber value={totalKm} decimals={1} suffix=" km" className="text-4xl font-bold text-white tabular-nums" />
          <p className="text-white/60 text-xs mt-1">{totalWalks} jalan selesai</p>

          {/* Streak */}
          <div className="flex items-center justify-center gap-2 mt-3 bg-white/20 backdrop-blur-sm rounded-xl py-2 px-4">
            <Flame className="w-4 h-4 text-amber-300" />
            <span className="text-white text-sm font-medium">{currentStreak} hari beruntun</span>
          </div>
        </motion.div>

        {/* Weekly Progress */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="glass-card p-4"
        >
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-primary-500" />
              Target pekan ini
            </h3>
            <span className="text-xs text-gray-400 dark:text-gray-500">{kmPekanIni.toLocaleString('id-ID', { maximumFractionDigits: 1 })} / {weeklyGoal} km</span>
          </div>
          <div className="h-3 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${weeklyProgress}%` }}
              transition={{ duration: 1, ease: 'easeOut' }}
              className="h-full gradient-primary rounded-full"
            />
          </div>
          <p className="text-[10px] text-gray-400 dark:text-gray-500 mt-1.5">
            {weeklyProgress >= 100 ? 'Target pekan ini tercapai' : `${Math.max(0, weeklyGoal - kmPekanIni).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km lagi`}
          </p>
        </motion.div>

        {/* Weekly Summary Card */}
        <WeeklySummaryCard
          distanceKm={pekanIni.km}
          walks={pekanIni.walks}
          co2Kg={pekanIni.co2}
          streak={currentStreak}
          pointsEarned={profile?.ecopoints_balance || 0}
        />

        {/* Impact Grid */}
        <div className="grid grid-cols-2 gap-3">
          {impactCards.map((card, i) => (
            <motion.div
              key={card.label}
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.05 }}
              className="glass-card p-4"
            >
              <div className={`w-9 h-9 rounded-xl ${card.bg} flex items-center justify-center mb-2.5`}>
                <card.icon className="w-4.5 h-4.5 text-primary-600 dark:text-primary-400" />
              </div>
              <p className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{card.value}</p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500 font-medium">{card.label}</p>
              <p className="text-[9px] text-gray-300 dark:text-gray-600 mt-0.5">{card.description}</p>
            </motion.div>
          ))}
        </div>

        {/* Weekly Charts */}
        {weeklyData.length > 0 && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="glass-card p-4"
          >
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-semibold text-gray-900 dark:text-white flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary-500" />
                Tren pekanan
              </h3>
              <div className="flex rounded-lg overflow-hidden border border-gray-200 dark:border-gray-700">
                <button
                  onClick={() => setChartTab('co2')}
                  className={`px-3 py-1 text-[10px] font-medium transition ${chartTab === 'co2' ? 'bg-primary-500 text-white' : 'text-gray-500 dark:text-gray-400'}`}
                >
                  CO₂
                </button>
                <button
                  onClick={() => setChartTab('distance')}
                  className={`px-3 py-1 text-[10px] font-medium transition ${chartTab === 'distance' ? 'bg-primary-500 text-white' : 'text-gray-500 dark:text-gray-400'}`}
                >
                  Jarak
                </button>
              </div>
            </div>
            <div className="h-44">
              <Suspense fallback={<div className="h-full flex flex-col gap-2 p-2 animate-pulse"><div className="flex items-end gap-1.5 flex-1">{[...Array(7)].map((_, i) => <div key={i} className="flex-1 rounded-t bg-gray-200 dark:bg-gray-700" style={{ height: `${20 + ((i * 37) % 60)}%` }} />)}</div><div className="flex justify-between">{[...Array(7)].map((_, i) => <div key={i} className="w-6 h-2 rounded bg-gray-100 dark:bg-gray-800" />)}</div></div>}>
                <LazyCharts data={weeklyData} tab={chartTab} />
              </Suspense>
            </div>
          </motion.div>
        )}

        {/* Additional Stats */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="glass-card p-4"
        >
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
            <Footprints className="w-4 h-4 text-primary-500" />
            Manfaat kesehatan (perkiraan)
          </h3>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div>
              <p className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{caloriesBurned.toLocaleString('id-ID')}</p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500">Kalori</p>
            </div>
            <div>
              <p className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{Math.round(totalKm * 1312).toLocaleString('id-ID')}</p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500">Perkiraan langkah</p>
            </div>
            <div>
              <p className="text-lg font-bold text-gray-900 dark:text-white tabular-nums">{Math.round(totalKm / 5 * 30)}</p>
              <p className="text-[10px] text-gray-400 dark:text-gray-500">Menit aktif</p>
            </div>
          </div>
        </motion.div>

        {/* Avg Comparison */}
        {avgStats && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.45 }}
            className="glass-card p-4"
          >
            <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2">
              <Users className="w-4 h-4 text-primary-500" />
              Dibanding rata-rata pengguna Breeva
            </h3>
            <div className="space-y-3">
              {[
                { label: 'Jarak', yours: totalKm, avg: avgStats.km, unit: 'km' },
                { label: 'CO\u2082 dihemat', yours: Number(co2Saved), avg: avgStats.co2, unit: 'kg' },
                { label: 'Jalan', yours: totalWalks, avg: avgStats.walks, unit: '' },
              ].map((stat) => {
                const pct = stat.avg > 0 ? Math.round(((stat.yours - stat.avg) / stat.avg) * 100) : 0;
                return (
                  <div key={stat.label}>
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs text-gray-500 dark:text-gray-400">{stat.label}</span>
                      <span className={`text-xs font-bold ${
                        pct >= 0 ? 'text-emerald-500' : 'text-amber-500'
                      }`}>
                        {pct >= 0 ? '+' : ''}{pct}%
                      </span>
                    </div>
                    <div className="h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all ${pct >= 0 ? 'bg-emerald-500' : 'bg-amber-500'}`}
                        style={{ width: `${Math.min(Math.max((stat.yours / Math.max(stat.avg * 2, 1)) * 100, 5), 100)}%` }}
                      />
                    </div>
                    <div className="flex justify-between text-[9px] text-gray-400 dark:text-gray-500 mt-0.5">
                      <span>Kamu: {stat.yours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} {stat.unit}</span>
                      <span>Rata-rata: {stat.avg.toLocaleString('id-ID', { maximumFractionDigits: 1 })} {stat.unit}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}

        {/* Milestones */}
        <div>
          <h3 className="text-sm font-semibold text-gray-900 dark:text-white mb-3 flex items-center gap-2 px-1">
            <Award className="w-4 h-4 text-amber-500" />
            Tonggak
          </h3>
          <div className="space-y-2">
            {milestones.map((milestone, i) => (
              <motion.div
                key={milestone.distance}
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: 0.5 + i * 0.05 }}
                className={`glass-card p-3.5 flex items-center gap-3 ${
                  milestone.unlocked ? '' : 'opacity-50'
                }`}
              >
                <div className="text-2xl">{milestone.icon}</div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white">{milestone.label}</p>
                  <p className="text-[10px] text-gray-400 dark:text-gray-500">total {milestone.distance.toLocaleString('id-ID')} km</p>
                </div>
                {milestone.unlocked ? (
                  <div className="text-primary-500 text-xs font-bold">✓ Terbuka</div>
                ) : (
                  <div className="text-[10px] text-gray-400 dark:text-gray-500">
                    {(milestone.distance - totalKm).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km lagi
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </div>

      <BottomNavigation />
    </div>
  );
}
