/**
 * Lightweight static city → coordinates map. Only major cities are mapped;
 * unmapped cities are skipped from the globe but still counted in totals.
 * Keys are normalized (lowercase, trimmed).
 */
export type CityCoord = { lat: number; lng: number; country: string };

const RAW: Record<string, CityCoord> = {
  "kuala lumpur": { lat: 3.139, lng: 101.6869, country: "Malaysia" },
  "petaling jaya": { lat: 3.1073, lng: 101.6068, country: "Malaysia" },
  "shah alam": { lat: 3.0738, lng: 101.5183, country: "Malaysia" },
  "subang jaya": { lat: 3.0567, lng: 101.5851, country: "Malaysia" },
  "johor bahru": { lat: 1.4927, lng: 103.7414, country: "Malaysia" },
  "penang": { lat: 5.4141, lng: 100.3288, country: "Malaysia" },
  "george town": { lat: 5.4141, lng: 100.3288, country: "Malaysia" },
  "ipoh": { lat: 4.5975, lng: 101.0901, country: "Malaysia" },
  "kuching": { lat: 1.5533, lng: 110.3592, country: "Malaysia" },
  "kota kinabalu": { lat: 5.978, lng: 116.0753, country: "Malaysia" },
  "melaka": { lat: 2.1896, lng: 102.2501, country: "Malaysia" },
  "singapore": { lat: 1.3521, lng: 103.8198, country: "Singapore" },
  "jakarta": { lat: -6.2088, lng: 106.8456, country: "Indonesia" },
  "bandung": { lat: -6.9175, lng: 107.6191, country: "Indonesia" },
  "surabaya": { lat: -7.2575, lng: 112.7521, country: "Indonesia" },
  "bangkok": { lat: 13.7563, lng: 100.5018, country: "Thailand" },
  "chiang mai": { lat: 18.7883, lng: 98.9853, country: "Thailand" },
  "manila": { lat: 14.5995, lng: 120.9842, country: "Philippines" },
  "ho chi minh city": { lat: 10.8231, lng: 106.6297, country: "Vietnam" },
  "hanoi": { lat: 21.0285, lng: 105.8542, country: "Vietnam" },
  "hong kong": { lat: 22.3193, lng: 114.1694, country: "Hong Kong" },
  "tokyo": { lat: 35.6762, lng: 139.6503, country: "Japan" },
  "osaka": { lat: 34.6937, lng: 135.5023, country: "Japan" },
  "seoul": { lat: 37.5665, lng: 126.978, country: "South Korea" },
  "beijing": { lat: 39.9042, lng: 116.4074, country: "China" },
  "shanghai": { lat: 31.2304, lng: 121.4737, country: "China" },
  "shenzhen": { lat: 22.5431, lng: 114.0579, country: "China" },
  "taipei": { lat: 25.033, lng: 121.5654, country: "Taiwan" },
  "dubai": { lat: 25.2048, lng: 55.2708, country: "UAE" },
  "abu dhabi": { lat: 24.4539, lng: 54.3773, country: "UAE" },
  "doha": { lat: 25.2854, lng: 51.531, country: "Qatar" },
  "riyadh": { lat: 24.7136, lng: 46.6753, country: "Saudi Arabia" },
  "jeddah": { lat: 21.4858, lng: 39.1925, country: "Saudi Arabia" },
  "mecca": { lat: 21.3891, lng: 39.8579, country: "Saudi Arabia" },
  "medina": { lat: 24.5247, lng: 39.5692, country: "Saudi Arabia" },
  "istanbul": { lat: 41.0082, lng: 28.9784, country: "Turkey" },
  "ankara": { lat: 39.9334, lng: 32.8597, country: "Turkey" },
  "cairo": { lat: 30.0444, lng: 31.2357, country: "Egypt" },
  "karachi": { lat: 24.8607, lng: 67.0011, country: "Pakistan" },
  "lahore": { lat: 31.5204, lng: 74.3587, country: "Pakistan" },
  "islamabad": { lat: 33.6844, lng: 73.0479, country: "Pakistan" },
  "mumbai": { lat: 19.076, lng: 72.8777, country: "India" },
  "delhi": { lat: 28.7041, lng: 77.1025, country: "India" },
  "new delhi": { lat: 28.6139, lng: 77.209, country: "India" },
  "bangalore": { lat: 12.9716, lng: 77.5946, country: "India" },
  "dhaka": { lat: 23.8103, lng: 90.4125, country: "Bangladesh" },
  "london": { lat: 51.5074, lng: -0.1278, country: "United Kingdom" },
  "manchester": { lat: 53.4808, lng: -2.2426, country: "United Kingdom" },
  "birmingham": { lat: 52.4862, lng: -1.8904, country: "United Kingdom" },
  "paris": { lat: 48.8566, lng: 2.3522, country: "France" },
  "berlin": { lat: 52.52, lng: 13.405, country: "Germany" },
  "madrid": { lat: 40.4168, lng: -3.7038, country: "Spain" },
  "barcelona": { lat: 41.3851, lng: 2.1734, country: "Spain" },
  "rome": { lat: 41.9028, lng: 12.4964, country: "Italy" },
  "amsterdam": { lat: 52.3676, lng: 4.9041, country: "Netherlands" },
  "new york": { lat: 40.7128, lng: -74.006, country: "United States" },
  "los angeles": { lat: 34.0522, lng: -118.2437, country: "United States" },
  "san francisco": { lat: 37.7749, lng: -122.4194, country: "United States" },
  "chicago": { lat: 41.8781, lng: -87.6298, country: "United States" },
  "houston": { lat: 29.7604, lng: -95.3698, country: "United States" },
  "toronto": { lat: 43.6532, lng: -79.3832, country: "Canada" },
  "vancouver": { lat: 49.2827, lng: -123.1207, country: "Canada" },
  "sydney": { lat: -33.8688, lng: 151.2093, country: "Australia" },
  "melbourne": { lat: -37.8136, lng: 144.9631, country: "Australia" },
  "auckland": { lat: -36.8485, lng: 174.7633, country: "New Zealand" },
  "lagos": { lat: 6.5244, lng: 3.3792, country: "Nigeria" },
  "nairobi": { lat: -1.2921, lng: 36.8219, country: "Kenya" },
  "johannesburg": { lat: -26.2041, lng: 28.0473, country: "South Africa" },
  "cape town": { lat: -33.9249, lng: 18.4241, country: "South Africa" },
};

export function lookupCity(name: string | null | undefined): CityCoord | null {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  return RAW[key] ?? null;
}

export const CITY_INDEX = RAW;
