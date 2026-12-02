import { create } from 'zustand';
import ngeohash from 'ngeohash';
import toast from 'react-hot-toast';
import { batasLaju, ringkasMotor } from '../lib/walkLaju';
import type { Coordinate, RoutePoint, WalkSession, ExposureResult, RouteSegmentAQI } from '../types';
import { getSupabase } from '../lib/supabaseLazy';
import { useAuthStore } from './authStore';
import { isGuest, useGuestStore } from './guestStore';
import { useSettingsStore } from './settingsStore';
import { completeWalkViaApi, getVayuVehicleType, submitVayuContribution, getRouteScoreSegments, pm25ToAQISimple } from '../lib/api';
import { showNotification, isNotificationEnabled } from '../lib/notifications';
import { formatLocalDateYYYYMMDD } from '../lib/utils';
import { computeDose, type ExposureMode, type ExposureDoseResult, type UserExposureProfile } from '../lib/exposure';
import { saveExposureLedger } from '../lib/exposure-ledger';
import { bearing, smoothHeading, routeProgress, withinGeofence } from '../lib/geo';
import { kecepatanSisa, nilaiKeluar } from '../lib/route/perjalanan';
import { daftarPenjaga } from '../lib/penjaga-muat';

// Map the walk's transport mode to the exposure dose model's mode.
function transportToExposureMode(t: string): ExposureMode {
  switch (t) {
    case 'cycling': case 'ebike': return 'cycle';
    case 'motorcycle': return 'motorcycle_open';
    case 'car': return 'car_ac_fresh';
    default: return 'walk_slow';
  }
}

interface WalkTrackingState {
  // Walk session
  session: WalkSession | null;
  isTracking: boolean;
  isPaused: boolean;

  // GPS
  routePoints: RoutePoint[];
  currentPosition: Coordinate | null;
  watchId: number | null;

  // Stats
  distanceMeters: number;
  durationSeconds: number;
  currentSpeed: number; // m/s
  pointsEarned: number;

  // Timer
  timerInterval: ReturnType<typeof setInterval> | null;
  startTime: number | null;
  pausedDuration: number;

  // Anti-cheat
  maxSpeed: number; // 7 km/h = ~1.94 m/s
  speedWarnings: number;
  stepCount: number;

  // VAYU exposure result
  exposureResult: ExposureResult | null;
  activeTransportMode: string;
  /**
   * Mean PM2.5 (µg/m³) of the on-device route the walk follows (static field model), or null. When set, the walk's
   * exposure and AQI bonus come from it and no server route scoring is requested.
   */
  routePm25: number | null;

  // Live AQI refresh throttle — last time we asked mapStore to refetch AQI
  // for the user's current location during a walk.
  _lastAqiAt: number;
  /** fixes in a row beyond the off-route limit (lib/route/perjalanan.ts nilaiKeluar) */
  _keluarBeruntun: number;

  // Navigation: live heading (deg, de-jittered), progress along the selected
  // route, off-route flag, and arrival latch (consumed by HomePage to auto-finish).
  heading: number | null;
  navProgress: { fraction: number; metersRemaining: number; etaSeconds: number } | null;
  offRoute: boolean;
  arrived: boolean;

  // Actions
  startWalk: (routeId?: string, transportMode?: string, opts?: { routePm25?: number | null }) => void;
  pauseWalk: () => void;
  resumeWalk: () => void;
  endWalk: () => Promise<WalkSession | null>;
  cancelWalk: () => void;
  addRoutePoint: (point: RoutePoint) => void;
  updateStats: () => void;
}

// Haversine distance between two coordinates (meters)
function haversineDistance(a: Coordinate, b: Coordinate): number {
  const R = 6371000; // Earth's radius in meters
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const aVal =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((a.lat * Math.PI) / 180) *
      Math.cos((b.lat * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(aVal), Math.sqrt(1 - aVal));
  return R * c;
}

// Calculate EcoPoints for a walk
function calculatePoints(distanceMeters: number, avgAQI: number): number {
  // Base: 10 points per km
  let points = (distanceMeters / 1000) * 10;

  // Multiplier for cleaner routes
  if (avgAQI <= 50) points *= 1.5; // Good AQI
  else if (avgAQI <= 100) points *= 1.2; // Moderate
  // No bonus for unhealthy

  return Math.round(points);
}

export const useWalkStore = create<WalkTrackingState>()((set, get) => ({
  session: null,
  isTracking: false,
  isPaused: false,
  routePoints: [],
  currentPosition: null,
  watchId: null,
  distanceMeters: 0,
  durationSeconds: 0,
  currentSpeed: 0,
  pointsEarned: 0,
  timerInterval: null,
  startTime: null,
  pausedDuration: 0,
  maxSpeed: 1.94, // 7 km/h
  speedWarnings: 0,
  stepCount: 0,
  exposureResult: null,
  activeTransportMode: 'walking',
  routePm25: null,
  _lastAqiAt: 0,
  _keluarBeruntun: 0,
  heading: null,
  navProgress: null,
  offRoute: false,
  arrived: false,

  startWalk: (routeId, transportMode, opts) => {
    const user = useAuthStore.getState().user;
    // Guests walk too: the walk is recorded on the device (guestStore).
    if (!user && !isGuest()) return;

    const session: WalkSession = {
      id: routeId || crypto.randomUUID(),
      user_id: user?.id ?? 'guest',
      start_time: new Date().toISOString(),
      route_points: [],
      distance_meters: 0,
      duration_seconds: 0,
      avg_speed_mps: 0,
      eco_points_earned: 0,
      status: 'active',
    };

    set({
      session,
      isTracking: true,
      isPaused: false,
      routePoints: [],
      distanceMeters: 0,
      durationSeconds: 0,
      currentSpeed: 0,
      pointsEarned: 0,
      speedWarnings: 0,
      stepCount: 0,
      startTime: Date.now(),
      pausedDuration: 0,
      exposureResult: null,
      activeTransportMode: transportMode || 'walking',
      routePm25: opts?.routePm25 != null && Number.isFinite(opts.routePm25) ? opts.routePm25 : null,
      heading: null,
      navProgress: null,
      offRoute: false,
      arrived: false,
    });

    // Start GPS tracking
    if (navigator.geolocation) {
      const watchId = navigator.geolocation.watchPosition(
        (position) => {
          if (get().isPaused) return;

          const point: RoutePoint = {
            lat: position.coords.latitude,
            lng: position.coords.longitude,
            timestamp: new Date().toISOString(),
          };

          // Heading from movement delta (GPS heading is unreliable when slow/
          // stationary). De-jitter with a circular EMA; ignore sub-3 m wobble.
          const prev = get().currentPosition;
          let heading = get().heading;
          if (prev) {
            const moved = haversineDistance(prev, point);
            if (moved >= 3) heading = smoothHeading(get().heading, bearing(prev, point));
          }

          get().addRoutePoint(point);
          set({ currentPosition: point, heading });

          // Route progress + off-route + arrival. Needs the selected route +
          // destination from mapStore (dynamic import avoids a store cycle).
          const now = Date.now();
          const refreshAqi = now - get()._lastAqiAt > 60_000;
          if (refreshAqi) set({ _lastAqiAt: now });
          import('./mapStore')
            .then(({ useMapStore }) => {
              const ms = useMapStore.getState();
              // Live AQI refresh for the exposure tracker (throttled to 60s).
              if (refreshAqi) void ms.fetchAreaReading(point); // M-F25: field first, as on the map

              const route = ms.selectedRoute;
              const wps = route?.waypoints;
              let routeMetersRemaining: number | null = null;
              if (wps && wps.length >= 2) {
                const prog = routeProgress(point, wps, route?.distance_meters);
                if (prog) {
                  routeMetersRemaining = prog.metersRemaining;
                  const { distanceMeters, durationSeconds } = get();
                  // ETA from the rolling average speed, floored so a brief stop
                  // doesn't blow the estimate to infinity.
                  // the route's planned speed (the card's time) until some ground is covered, then the measured pace
                  const rencana = route?.duration_seconds ? (route.distance_meters ?? 0) / route.duration_seconds : NaN;
                  const spd = kecepatanSisa(rencana, distanceMeters, durationSeconds, get().activeTransportMode !== 'motorcycle');
                  // off the route only when really off: the fix's own error is counted and it takes two fixes in a row
                  // (one wobbly fix at the start showed "Kamu keluar dari rute" while the walker stood at the start)
                  const k = nilaiKeluar(prog.perpMeters, position.coords.accuracy, get()._keluarBeruntun);
                  set({
                    _keluarBeruntun: k.beruntun,
                    navProgress: {
                      fraction: prog.fraction,
                      metersRemaining: prog.metersRemaining,
                      etaSeconds: Math.round(prog.metersRemaining / spd),
                    },
                    offRoute: k.keluar,
                  });
                }
              }

              // Arrival latch (after a real >50 m walk): fire when close to the
              // destination OR when the route is essentially complete — the tapped
              // destination can sit a few metres off the snapped route end, so the
              // geofence alone would miss "0 m tersisa". HomePage observes `arrived`
              // to run the finish + celebration flow.
              const dest = ms.destination;
              const nearDest = dest != null && withinGeofence(point, dest, 35);
              const routeDone = routeMetersRemaining != null && routeMetersRemaining < 20;
              if (dest && !get().arrived && get().distanceMeters > 50 && (nearDest || routeDone)) {
                set({ arrived: true });
              }
            })
            .catch(() => { /* non-fatal */ });
        },
        (error) => {
          console.warn('GPS error during walk:', error.message);
        },
        {
          enableHighAccuracy: true,
          maximumAge: 2000,
          timeout: 10000,
        }
      );

      set({ watchId });
    }

    // Start timer
    const timerInterval = setInterval(() => {
      if (!get().isPaused) {
        const { startTime, pausedDuration } = get();
        if (startTime) {
          const elapsed = Math.floor((Date.now() - startTime - pausedDuration) / 1000);
          set({ durationSeconds: elapsed });
        }
        get().updateStats();
      }
    }, 1000);

    set({ timerInterval });
  },

  pauseWalk: () => {
    set({ isPaused: true });
    const session = get().session;
    if (session) {
      set({ session: { ...session, status: 'paused' } });
    }
  },

  resumeWalk: () => {
    set({ isPaused: false });
    const session = get().session;
    if (session) {
      set({ session: { ...session, status: 'active' } });
    }
  },

  endWalk: async () => {
    const { session, routePoints, distanceMeters, durationSeconds, watchId, timerInterval } = get();

    // Clean up watchers
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
    }
    if (timerInterval) {
      clearInterval(timerInterval);
    }

    if (!session || distanceMeters < 50) {
      // Minimum 50m to count as a walk. Show feedback so users don't tap
      // "End Walk" into a void.
      set({
        session: null,
        isTracking: false,
        isPaused: false,
        watchId: null,
        timerInterval: null,
        heading: null,
        navProgress: null,
        offRoute: false,
        arrived: false,
      });
      if (session) {
        toast('Jalan terlalu pendek (<50m) — tidak dicatat.', { icon: '🚶' });
      }
      return null;
    }

    const avgSpeed = durationSeconds > 0 ? distanceMeters / durationSeconds : 0;
    const clientEstimate = calculatePoints(distanceMeters, 50); // Fallback AQI
    let points = clientEstimate;

    const completedSession: WalkSession = {
      ...session,
      end_time: new Date().toISOString(),
      route_points: routePoints,
      distance_meters: distanceMeters,
      duration_seconds: durationSeconds,
      avg_speed_mps: avgSpeed,
      eco_points_earned: points,
      status: 'completed',
    };

    // M-D113: a motorcycle trip is tracked for navigation only: no EcoPoints (the cards say so) and no walk record, so
    // it is not judged by the walking speed rules ("Kecepatan rata-rata di atas batas jalan kaki" was shown for it).
    if (get().activeTransportMode === 'motorcycle') {
      set({
        session: null, isTracking: false, isPaused: false, watchId: null, timerInterval: null, pointsEarned: 0,
        routePm25: null, heading: null, navProgress: null, offRoute: false, arrived: false,
      });
      toast(ringkasMotor(distanceMeters, durationSeconds), { icon: '🛵' });
      return null;
    }

    // Compute VAYU exposure. Await with a 3s timeout so the WalkComplete modal
    // can render the "Air Exposure" card with real data. Without the await,
    // the modal opens with exposureResult=null and the user never sees this.
    // Unified inhaled-dose (shared src/lib/exposure) from the walk's v2-scored polyline — replaces
    // the old vehicle-model exposure.ts call so the modal + ledger use ONE methodology. Captured for
    // best-effort persistence after the walk row is saved.
    let walkDose: ExposureDoseResult | null = null;
    let walkProfile: UserExposureProfile | null = null;
    let walkSegCount = 0;
    let walkSegments: RouteSegmentAQI[] | null = null; // persisted to walks.route_segments for instant Paparan
    const polyline: [number, number][] = routePoints.map(p => [p.lat, p.lng]);
    const guest = isGuest();
    const routePm25 = get().routePm25;
    if (polyline.length >= 2 && routePm25 != null) {
      // Walk along an on-device route: the route's model mean PM2.5 (static field) gives the dose; no server call.
      walkProfile = { age_bucket: 'adult', mode: transportToExposureMode(get().activeTransportMode), health_sensitive: false };
      const dose = computeDose([{ pm25: routePm25, fraction_along: 0 }], durationSeconds, walkProfile);
      walkDose = dose;
      walkSegCount = 1;
      set({ exposureResult: {
        total_dose_ug: dose.dose_ug,
        cigarette_equivalent: dose.cigarette_equiv,
        health_risk_level: dose.risk_level,
        avg_pm25: dose.mean_pm25,
        vehicle_type: get().activeTransportMode,
        vehicle_label: '',
        duration_minutes: dose.duration_minutes,
        sample_count: 1,
      } });
    } else if (polyline.length >= 2) {
      const vehicleType = getVayuVehicleType(get().activeTransportMode);
      walkProfile = { age_bucket: 'adult', mode: transportToExposureMode(get().activeTransportMode), health_sensitive: false };

      const scorePromise = getRouteScoreSegments(polyline, durationSeconds);
      const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 4000));
      try {
        const score = await Promise.race([scorePromise, timeoutPromise]);
        if (score?.segments?.length) {
          const dose = computeDose(score.segments, durationSeconds, walkProfile);
          walkDose = dose;
          walkSegCount = score.segments.length;
          walkSegments = score.segments;
          set({ exposureResult: {
            total_dose_ug: dose.dose_ug,
            cigarette_equivalent: dose.cigarette_equiv,
            health_risk_level: dose.risk_level,
            avg_pm25: dose.mean_pm25,
            vehicle_type: get().activeTransportMode,
            vehicle_label: '',
            duration_minutes: dose.duration_minutes,
            sample_count: score.segments.length,
          } });
        }
      } catch { /* ignore */ }

      // Auto-contribute walk trace. Geohash from route midpoint (precision 7
      // ≈ 153m × 153m cells) replaces the literal 'unknown' string that was
      // polluting the contributions table.
      // Consent gate: skip the passive trace (and its reward) if the user opted out
      // via Settings → Privacy → "VAYU Auto-trace". Read the unified settings store
      // (cloud-synced, mirrors breeva_anonymous_data); default = off since 26 Nov 2026 (N-59).
      // Guests send no trace: it is a server write that pays points to an account.
      const autoTraceEnabled = useSettingsStore.getState().anonymous_data;
      if (autoTraceEnabled && !guest) {
        const midPoint = polyline[Math.floor(polyline.length / 2)];
        const geohash = ngeohash.encode(midPoint[0], midPoint[1], 7);
        submitVayuContribution(session.id, vehicleType, undefined, geohash).then(async (ok) => {
          if (ok) {
            const user = useAuthStore.getState().user;
            if (user) {
              try {
                await (await getSupabase()).rpc('claim_reward', {
                  p_user_id: user.id,
                  p_type: 'vayu_contribution',
                  p_reference_id: session.id,
                });
              } catch { /* ignore */ }
            }
          }
        }).catch(() => {});
      }
    }

    // Real route-mean AQI from the scored polyline or the on-device route (drives the AQI bonus).
    const walkAvgAqi = walkDose && Number.isFinite(walkDose.mean_pm25) ? pm25ToAQISimple(walkDose.mean_pm25) : undefined;

    // Guest: the walk is recorded on this device with the server's formula (guestStore); nothing is sent.
    if (guest) {
      const r = useGuestStore.getState().completeWalk({
        id: completedSession.id,
        started_at: completedSession.start_time,
        distance_meters: distanceMeters,
        duration_seconds: durationSeconds,
        avg_aqi: walkAvgAqi ?? null,
        transport_mode: get().activeTransportMode,
        route_points: routePoints,
      });
      if (r.ok) {
        points = r.walk.ecopoints_earned;
        completedSession.eco_points_earned = points;
        localStorage.setItem('breeva_last_walk_date', formatLocalDateYYYYMMDD());
      } else {
        completedSession.status = 'failed' as WalkSession['status'];
        toast(r.reason === 'Speed too high for walking'
          ? 'Kecepatan rata-rata di atas batas jalan kaki: perjalanan tidak diberi poin.'
          : 'Perjalanan tidak lolos pemeriksaan (kecepatan atau lompatan GPS): tidak diberi poin.', { icon: '⚠️' });
      }
      set({
        session: completedSession,
        isTracking: false,
        isPaused: false,
        watchId: null,
        timerInterval: null,
        pointsEarned: completedSession.status === 'completed' ? points : 0,
        routePm25: null,
        heading: null,
        navProgress: null,
        offRoute: false,
        arrived: false,
      });
      return completedSession;
    }

    // Complete walk via API (with offline queue fallback)
    try {
      const user = useAuthStore.getState().user;
      if (user) {
        // Real route-mean AQI from the v2-scored polyline (drives the server AQI
        // bonus + the "clean air" quest). Omit when exposure couldn't be scored.
        const avgAqi = walkAvgAqi;
        const completionResult = await completeWalkViaApi({
          walk_id: completedSession.id,
          user_id: user.id,
          distance_meters: Math.round(distanceMeters),
          duration_seconds: durationSeconds,
          avg_aqi: avgAqi,
          transport_mode: get().activeTransportMode,
          started_at: completedSession.start_time,
          route_points: routePoints,
        });

        if (!completionResult.success) {
          throw new Error('Walk completion failed');
        }

        if (!completionResult.queued && completionResult.ecopoints_earned > 0) {
          points = completionResult.ecopoints_earned;
          // Mutate the session object too — the WalkComplete modal reads
          // session.eco_points_earned, so without this it would display the
          // stale clientEstimate.
          completedSession.eco_points_earned = points;
          // Achievement unlocks are now done server-side inside complete.ts —
          // no client-side double-fire (was causing double-pay races).
        }

        // Await profile refresh so ProfilePage / header chips show the new
        // balance immediately, not on next session.
        await useAuthStore.getState().fetchProfile();

        // Best-effort: persist the unified exposure dose to exposure_ledger (RLS own-rows; non-blocking).
        if (walkDose && walkProfile) {
          saveExposureLedger(walkDose, walkProfile, {
            source: 'walk', walk_id: completedSession.id, durationSeconds, segmentCount: walkSegCount,
          }).catch(() => {});
        }

        // Best-effort: stash the v2 segments on the walk row so the Exposure (Paparan)
        // page can dose this walk instantly later, with no route-score round-trip.
        // Non-blocking; RLS "Users can update own walks" (auth.uid() = user_id).
        if (!completionResult.queued && walkSegments && walkSegments.length > 0) {
          void (await getSupabase()).from('walks')
            .update({ route_segments: walkSegments })
            .eq('id', completedSession.id)
            .then(() => {}, () => {});
        }

        localStorage.setItem('breeva_last_walk_date', formatLocalDateYYYYMMDD());

        if (isNotificationEnabled()) {
          const body = completionResult.queued
            ? `${(distanceMeters / 1000).toFixed(2)} km saved offline. Akan sinkron saat online.`
            : `${(distanceMeters / 1000).toFixed(2)} km walked — +${points} EcoPoints earned`;

          showNotification('🚶 Walk Complete!', body, { url: '/eco-impact', tag: 'walk-complete' }).catch(() => {});
        }
      }
    } catch (error) {
      console.error('Failed to save walk:', error);
      // Mark session as failed so UI can inform user
      completedSession.status = 'failed' as WalkSession['status'];
    }

    set({
      session: completedSession,
      isTracking: false,
      isPaused: false,
      watchId: null,
      timerInterval: null,
      pointsEarned: completedSession.status === 'completed' ? points : 0,
      routePm25: null,
      heading: null,
      navProgress: null,
      offRoute: false,
      arrived: false,
    });

    return completedSession;
  },

  cancelWalk: () => {
    const { watchId, timerInterval } = get();
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    if (timerInterval) clearInterval(timerInterval);

    set({
      session: null,
      isTracking: false,
      isPaused: false,
      routePoints: [],
      distanceMeters: 0,
      durationSeconds: 0,
      currentSpeed: 0,
      pointsEarned: 0,
      watchId: null,
      timerInterval: null,
      startTime: null,
      pausedDuration: 0,
      routePm25: null,
      heading: null,
      navProgress: null,
      offRoute: false,
      arrived: false,
    });
  },

  addRoutePoint: (point) => {
    const { routePoints, maxSpeed } = get();
    const lastPoint = routePoints[routePoints.length - 1];

    if (lastPoint) {
      const dist = haversineDistance(lastPoint, point);
      const timeDiff =
        (new Date(point.timestamp || '').getTime() -
          new Date(lastPoint.timestamp || '').getTime()) /
        1000;

      if (timeDiff > 0) {
        const speed = dist / timeDiff;

        // Anti-cheat: skip if moving too fast (> 7 km/h). M-D113: a motorcycle trip only drops real GPS jumps; the
        // walking cap dropped every fix on a motorcycle, so its distance stayed 0,00 km (Tristan 2 Des, photo).
        if (speed > batasLaju(get().activeTransportMode, maxSpeed)) {
          set({ speedWarnings: get().speedWarnings + 1 });
          return; // Likely GPS teleportation
        }

        set((state) => ({
          routePoints: [...state.routePoints, point],
          distanceMeters: state.distanceMeters + dist,
          currentSpeed: speed,
        }));
        return;
      }
    }

    // First point or no time diff
    set((state) => ({
      routePoints: [...state.routePoints, point],
    }));
  },

  updateStats: () => {
    const { distanceMeters } = get();
    const points = calculatePoints(distanceMeters, 50);
    set({ pointsEarned: points });
  },
}));

// A new build must not reload the page in the middle of a walk (pwa.ts, M-U00).
daftarPenjaga(() => { const s = useWalkStore.getState().session; return !!s && (s.status === 'active' || s.status === 'paused'); });
