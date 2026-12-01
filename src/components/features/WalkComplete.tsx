import { useState } from 'react';
import { motion } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { MapPin, Clock, Leaf, Flame, Sparkles, Star, Map, ChevronRight, Wind, Shield, AlertTriangle } from 'lucide-react';
import type { WalkSession, ExposureResult } from '../../types';
import PostWalkRating from './PostWalkRating';
import CelebrationBurst from '../ui/CelebrationBurst';
import { submitAQCalibration } from '../../lib/api';
import { getSupabase } from '../../lib/supabaseLazy';
import { useAuthStore } from '../../stores/authStore';
import { useIsGuest } from '../../stores/guestStore';
import { co2KgFromGrams, co2SavedGramsForKm, caloriesFromKm } from '../../lib/metrics';

interface WalkCompleteProps {
  session: WalkSession;
  onClose: () => void;
  exposureResult?: ExposureResult | null;
}

export default function WalkComplete({ session, onClose, exposureResult }: WalkCompleteProps) {
  const navigate = useNavigate();
  const [showRating, setShowRating] = useState(false);
  const [rated, setRated] = useState(false);
  const [ratingSubmitting, setRatingSubmitting] = useState(false);
  const isFailed = session.status === 'failed';
  // A guest's walk is recorded on this device; the air-quality rating needs the account server.
  const guest = useIsGuest();

  const km = session.distance_meters / 1000;
  const distKm = km.toFixed(2);
  const durMin = Math.floor(session.duration_seconds / 60);
  // Canonical eco math (120 g CO₂/km, 60 kcal/km) — keeps the finish screen
  // consistent with Profile / Eco-Impact, which read the same metrics helpers.
  const co2Saved = co2KgFromGrams(co2SavedGramsForKm(km)).toFixed(2);
  const calories = Math.round(caloriesFromKm(km));

  const handleRatingSubmit = async (rating: number) => {
    if (ratingSubmitting || rated) return;
    setRatingSubmitting(true);
    const user = useAuthStore.getState().user;
    const lastPoint = session.route_points?.[session.route_points.length - 1];
    if (!user || !lastPoint) {
      toast.error('Unable to save rating right now.');
      setRatingSubmitting(false);
      return;
    }

    const ok = await submitAQCalibration(session.id, user.id, rating, lastPoint.lat, lastPoint.lng);
    if (!ok) {
      toast.error('Rating failed to save — try again later.');
      setRatingSubmitting(false);
      return;
    }

    try {
      await (await getSupabase()).rpc('claim_reward', {
        p_user_id: user.id,
        p_type: 'aqi_rating',
        p_reference_id: session.id,
      });
      await useAuthStore.getState().fetchProfile();
    } catch { /* points failed, rating still saved */ }

    setRated(true);
    setShowRating(false);
    setRatingSubmitting(false);
    toast.success('+5 EcoPoints — terima kasih sudah rate!');
  };

  if (showRating) {
    return (
      <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/40 backdrop-blur-sm p-4">
        <PostWalkRating
          onSubmit={handleRatingSubmit}
          onSkip={() => setShowRating(false)}
        />
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-md p-4" role="dialog" aria-modal="true" aria-label="Walk complete">
      <CelebrationBurst active={true} />
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 24 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.92 }}
        transition={{ type: 'spring', stiffness: 260, damping: 24 }}
        className="rounded-[28px] overflow-hidden bg-white dark:bg-gray-900/95 backdrop-blur-2xl border border-gray-200/70 dark:border-gray-700/40 shadow-2xl max-w-sm w-full max-h-[90vh] overflow-y-auto scrollbar-hide"
      >
        {/* Gradient hero header */}
        <div className={`relative px-6 pt-7 pb-6 text-center overflow-hidden ${isFailed ? 'bg-gradient-to-br from-amber-400 to-orange-500' : 'bg-gradient-to-br from-emerald-400 via-primary-500 to-primary-600'}`}>
          {/* soft glow accents */}
          <div className="pointer-events-none absolute -top-8 -right-6 w-28 h-28 rounded-full bg-white/15 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 -left-8 w-32 h-32 rounded-full bg-white/10 blur-2xl" />
          <motion.div
            initial={{ scale: 0, rotate: -20 }}
            animate={{ scale: 1, rotate: 0 }}
            transition={{ type: 'spring', delay: 0.15, stiffness: 220 }}
            className="relative inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-white/20 ring-1 ring-white/40 backdrop-blur-sm mb-3 shadow-lg"
          >
            {isFailed ? <AlertTriangle size={30} className="text-white" /> : <Sparkles size={30} className="text-white" />}
          </motion.div>
          <h2 className="relative text-2xl font-extrabold text-white tracking-tight">
            {isFailed ? 'Gagal Menyimpan' : 'Perjalanan Selesai!'}
          </h2>
          <p className="relative text-sm text-white/85 mt-1">
            {isFailed
              ? (guest ? 'Perjalanan tidak lolos pemeriksaan kecepatan, jadi tidak diberi poin.' : 'Tersimpan lokal, gagal sinkron — akan dicoba lagi nanti.')
              : guest ? 'Tercatat di perangkat ini (mode tamu). 🌿' : 'Kerja bagus, langkahmu berarti! 🌿'}
          </p>
        </div>

        <div className="p-5">
        {/* Stats grid */}
        <motion.div
          className="grid grid-cols-2 gap-2.5 mb-5"
          initial="hidden"
          animate="show"
          variants={{ hidden: {}, show: { transition: { staggerChildren: 0.1 } } }}
        >
          <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
            <StatCard icon={<MapPin size={16} />} label="Jarak" value={`${distKm} km`} color="text-blue-500" bg="bg-blue-50 dark:bg-blue-500/10" />
          </motion.div>
          <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
            <StatCard icon={<Clock size={16} />} label="Durasi" value={`${durMin} mnt`} color="text-violet-500" bg="bg-violet-50 dark:bg-violet-500/10" />
          </motion.div>
          <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
            <StatCard icon={<Leaf size={16} />} label="CO₂ Dihemat" value={`${co2Saved} kg`} color="text-emerald-500" bg="bg-emerald-50 dark:bg-emerald-500/10" />
          </motion.div>
          <motion.div variants={{ hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0 } }}>
            <StatCard icon={<Flame size={16} />} label="Kalori" value={`${calories}`} color="text-orange-500" bg="bg-orange-50 dark:bg-orange-500/10" />
          </motion.div>
        </motion.div>

        {/* VAYU Exposure card */}
        {exposureResult && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.3 }}
            className="mb-5 rounded-2xl border border-gray-200 dark:border-gray-700/30 overflow-hidden"
          >
            <div className="px-4 py-3 bg-gray-50 dark:bg-gray-800/50 flex items-center gap-2">
              <Wind size={14} className="text-blue-500" />
              <span className="text-xs font-bold text-gray-700 dark:text-gray-300">Paparan udara</span>
              <span className={`ml-auto text-[10px] font-semibold px-2 py-0.5 rounded-full ${
                exposureResult.health_risk_level === 'low' ? 'bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400' :
                exposureResult.health_risk_level === 'moderate' ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-700 dark:text-yellow-400' :
                exposureResult.health_risk_level === 'high' ? 'bg-orange-100 dark:bg-orange-900/30 text-orange-700 dark:text-orange-400' :
                'bg-red-100 dark:bg-red-900/30 text-red-700 dark:text-red-400'
              }`}>
                {exposureResult.health_risk_level === 'low' ? 'Risiko Rendah' :
                 exposureResult.health_risk_level === 'moderate' ? 'Risiko Sedang' :
                 exposureResult.health_risk_level === 'high' ? 'Risiko Tinggi' : 'Risiko Sangat Tinggi'}
              </span>
            </div>
            <div className="px-4 py-3 grid grid-cols-2 gap-3">
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
                  {exposureResult.cigarette_equivalent.toFixed(2)}
                </p>
                <p className="text-[10px] text-gray-500 dark:text-gray-400">🚬 Setara rokok</p>
              </div>
              <div className="text-center">
                <p className="text-lg font-bold tabular-nums text-gray-900 dark:text-white">
                  {exposureResult.avg_pm25.toFixed(1)}
                </p>
                <p className="text-[10px] text-gray-500 dark:text-gray-400">µg/m³ PM2.5 avg</p>
              </div>
            </div>
            {exposureResult.cigarette_equivalent < 0.5 && (
              <div className="px-4 pb-3">
                <div className="flex items-center gap-1.5 text-[10px] text-green-600 dark:text-green-400">
                  <Shield size={10} />
                  <span>Paparan udara aman untuk aktivitas ini! 🎉</span>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {/* Points earned */}
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.4 }}
          className="gradient-primary rounded-2xl p-4 text-center mb-5"
        >
          <p className="text-white/80 text-xs mb-1">EcoPoin Didapat</p>
          <div className="flex items-center justify-center gap-2">
            <Star size={22} className="text-amber-300" fill="currentColor" />
            <motion.span
              initial={{ opacity: 0, scale: 0 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ type: 'spring', delay: 0.6 }}
              className="text-3xl font-bold text-white tabular-nums"
            >
              +{session.eco_points_earned}
            </motion.span>
          </div>
          {rated && (
            <p className="text-white/80 text-xs mt-1">+5 bonus dari rating!</p>
          )}
        </motion.div>

        {/* Actions */}
        <div className="flex flex-col gap-2">
          {!rated && !guest && (
            <button
              onClick={() => setShowRating(true)}
              className="flex items-center justify-center gap-2 rounded-xl border border-primary-200 dark:border-primary-800 bg-primary-50/50 dark:bg-primary-500/10 px-4 py-3 text-sm font-semibold text-primary-600 dark:text-primary-400 hover:bg-primary-100 dark:hover:bg-primary-500/20 transition-colors"
            >
              <Leaf size={16} />
              Nilai Kualitas Udara (+5 poin)
            </button>
          )}
          <button
            onClick={() => { onClose(); navigate('/home'); }}
            className="flex items-center justify-center gap-2 gradient-primary text-white text-sm font-semibold py-3 rounded-xl shadow-lg shadow-primary-500/25 hover:shadow-xl transition-all"
          >
            <Map size={16} />
            Kembali ke Peta
            <ChevronRight size={14} />
          </button>
          <button
            onClick={() => { onClose(); navigate('/profile/history'); }}
            className="text-sm text-gray-500 dark:text-gray-400 py-2 hover:text-gray-700 dark:hover:text-gray-200 transition"
          >
            Lihat Riwayat Jalan
          </button>
        </div>
        </div>
      </motion.div>
    </div>
  );
}

function StatCard({ icon, label, value, color, bg }: { icon: React.ReactNode; label: string; value: string; color: string; bg: string }) {
  return (
    <div className={`${bg} rounded-xl p-3 text-center`}>
      <div className={`inline-flex ${color} mb-1`}>{icon}</div>
      <p className="text-sm font-bold tabular-nums text-gray-900 dark:text-white">{value}</p>
      <p className="text-[10px] text-gray-500 dark:text-gray-400">{label}</p>
    </div>
  );
}
