import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/**
 * Merge Tailwind CSS classes with clsx
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Local-date YYYY-MM-DD string. Use this — NOT toISOString().split('T')[0] —
 * to compare "today" against stored walk dates, otherwise a 9 PM walk in
 * Jakarta (UTC+7) is stored as tomorrow's UTC date and breaks streak logic.
 */
export function formatLocalDateYYYYMMDD(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Format distance in meters to human readable string
 */
export function formatDistance(meters: number, unit: 'km' | 'miles' = 'km'): string {
  if (unit === 'miles') {
    const miles = meters / 1609.344;
    // Sub-tenth-mile distances read better as feet (mirrors the metric "m" branch).
    if (miles < 0.1) return `${Math.round(meters / 0.3048)} ft`;
    return `${miles.toFixed(2).replace('.', ',')} mi`;
  }
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(2).replace('.', ',')} km`; // M-D49: decimal comma ('1,60 km')
}

/**
 * Format kilometers (the unit walks are stored in) honoring a distance-unit pref.
 * Convenience for call sites that already hold km rather than meters.
 */
export function formatKm(km: number, unit: 'km' | 'miles' = 'km'): string {
  return formatDistance(km * 1000, unit);
}

/**
 * Format duration in seconds to human readable string
 */
export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  // M-D49: Indonesian units (the history page read '19m 53s')
  if (hours > 0) {
    return `${hours} j ${minutes} mnt`;
  }
  if (minutes > 0) {
    return `${minutes} mnt ${secs} dtk`;
  }
  return `${secs} dtk`;
}

/**
 * Format number with thousand separators
 */
export function formatNumber(num: number): string {
  return new Intl.NumberFormat('id-ID').format(num);
}

/**
 * Calculate CO2 saved (grams) for a distance vs driving.
 * Canonical rate = 120 g/km, matching the complete_walk RPC and src/lib/metrics.ts.
 * For DISPLAY prefer metrics.co2KgFromGrams(storedGrams) (read the stored value);
 * this compute-from-distance helper is for previews/estimates only.
 */
export function calculateCO2Saved(distanceMeters: number): number {
  const distanceKm = distanceMeters / 1000;
  const co2GramsPerKm = 120;
  return Math.round(distanceKm * co2GramsPerKm);
}

/**
 * Get AQI level label and color
 */
export function getAQIInfo(aqi: number): { level: string; color: string; bgColor: string } {
  if (aqi <= 50) {
    return { level: 'Good', color: 'text-green-600', bgColor: 'bg-aqi-good' };
  }
  if (aqi <= 100) {
    return { level: 'Moderate', color: 'text-yellow-600', bgColor: 'bg-aqi-moderate' };
  }
  if (aqi <= 150) {
    return { level: 'Unhealthy for Sensitive', color: 'text-orange-600', bgColor: 'bg-aqi-unhealthy-sensitive' };
  }
  if (aqi <= 200) {
    return { level: 'Unhealthy', color: 'text-red-600', bgColor: 'bg-aqi-unhealthy' };
  }
  if (aqi <= 300) {
    return { level: 'Very Unhealthy', color: 'text-purple-600', bgColor: 'bg-aqi-very-unhealthy' };
  }
  return { level: 'Hazardous', color: 'text-red-900', bgColor: 'bg-aqi-hazardous' };
}

/**
 * Calculate EcoPoints based on distance and AQI avoided
 * Formula: base points + AQI bonus
 */
export function calculateEcoPoints(distanceMeters: number, avgAQI: number): number {
  const distanceKm = distanceMeters / 1000;
  const basePoints = Math.floor(distanceKm * 10); // 10 points per km
  
  // Bonus for walking in cleaner air routes
  let aqiBonus = 0;
  if (avgAQI <= 50) {
    aqiBonus = Math.floor(basePoints * 0.5); // 50% bonus for good air
  } else if (avgAQI <= 100) {
    aqiBonus = Math.floor(basePoints * 0.25); // 25% bonus for moderate
  }
  
  return basePoints + aqiBonus;
}

/**
 * Debounce function
 */
export function debounce<T extends (...args: unknown[]) => unknown>(
  func: T,
  wait: number
): (...args: Parameters<T>) => void {
  let timeout: ReturnType<typeof setTimeout> | null = null;
  
  return (...args: Parameters<T>) => {
    if (timeout) clearTimeout(timeout);
    timeout = setTimeout(() => func(...args), wait);
  };
}

/**
 * Throttle function
 */
export function throttle<T extends (...args: unknown[]) => unknown>(
  func: T,
  limit: number
): (...args: Parameters<T>) => void {
  let inThrottle = false;
  
  return (...args: Parameters<T>) => {
    if (!inThrottle) {
      func(...args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
}

/**
 * Calculate distance between two coordinates (Haversine formula)
 */
export function calculateHaversineDistance(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371e3; // Earth's radius in meters
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lng2 - lng1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return R * c; // Distance in meters
}

/**
 * Local storage helpers with JSON parsing
 */
export const storage = {
  get<T>(key: string, defaultValue: T): T {
    if (typeof window === 'undefined') return defaultValue;
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : defaultValue;
    } catch {
      return defaultValue;
    }
  },
  
  set<T>(key: string, value: T): void {
    if (typeof window === 'undefined') return;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      console.error('Failed to save to localStorage');
    }
  },
  
  remove(key: string): void {
    if (typeof window === 'undefined') return;
    localStorage.removeItem(key);
  },
};
