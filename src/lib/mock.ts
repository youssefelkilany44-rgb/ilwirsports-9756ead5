// Static sample data for design-system mockups (Phase 2).
// Replace with Supabase queries in Phase 4+.

export const sessions = [
  {
    id: "s1",
    title: "Sunday Futsal — Brotherhood League",
    sport: "Futsal",
    venue: "Padang Astaka, Damansara",
    distanceKm: 2.4,
    starts: "Today · 8:30 PM",
    price: 12,
    spots: { taken: 9, total: 12 },
    skill: "Intermediate",
    live: true,
    host: "Yusuf A.",
    image:
      "https://images.unsplash.com/photo-1543326727-cf6c39e8f84c?auto=format&fit=crop&w=1200&q=70",
  },
  {
    id: "s2",
    title: "Fajr 5-a-side · Skill 3+",
    sport: "Football",
    venue: "Bukit Jalil Mini Pitch",
    distanceKm: 5.1,
    starts: "Tomorrow · 6:15 AM",
    price: 0,
    spots: { taken: 6, total: 10 },
    skill: "Advanced",
    live: false,
    host: "Adam R.",
    image:
      "https://images.unsplash.com/photo-1517466787929-bc90951d0974?auto=format&fit=crop&w=1200&q=70",
  },
  {
    id: "s3",
    title: "Sisters-Only Padel · Verified Host",
    sport: "Padel",
    venue: "Padel Nation, KL",
    distanceKm: 7.8,
    starts: "Sat · 10:00 AM",
    price: 18,
    spots: { taken: 3, total: 4 },
    skill: "All levels",
    live: false,
    host: "Layla H.",
    image:
      "https://images.unsplash.com/photo-1554068865-24cecd4e34b8?auto=format&fit=crop&w=1200&q=70",
  },
];

export const clubs = [
  {
    id: "c1",
    name: "Al-Madinah FC",
    members: 142,
    crest:
      "https://images.unsplash.com/photo-1521412644187-c49fa049e84d?auto=format&fit=crop&w=400&q=70",
    banner:
      "https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&w=1200&q=70",
    sport: "Football",
    city: "Kuala Lumpur",
  },
  {
    id: "c2",
    name: "Crescent United",
    members: 86,
    crest:
      "https://images.unsplash.com/photo-1551958219-acbc608c6377?auto=format&fit=crop&w=400&q=70",
    banner:
      "https://images.unsplash.com/photo-1486286701208-1d58e9338013?auto=format&fit=crop&w=1200&q=70",
    sport: "Futsal",
    city: "Singapore",
  },
  {
    id: "c3",
    name: "Noor Athletic",
    members: 54,
    crest:
      "https://images.unsplash.com/photo-1547347298-4074fc3086f0?auto=format&fit=crop&w=400&q=70",
    banner:
      "https://images.unsplash.com/photo-1493238792000-8113da705763?auto=format&fit=crop&w=1200&q=70",
    sport: "Multi-sport",
    city: "London",
  },
];

export const products = [
  {
    id: "p1",
    name: "ILWIR Home Jersey '26",
    price: 89,
    tag: "DROP",
    image:
      "https://images.unsplash.com/photo-1511886929837-354d827aae26?auto=format&fit=crop&w=900&q=70",
  },
  {
    id: "p2",
    name: "Onyx Training Hoodie",
    price: 64,
    tag: "NEW",
    image:
      "https://images.unsplash.com/photo-1556821840-3a63f95609a7?auto=format&fit=crop&w=900&q=70",
  },
  {
    id: "p3",
    name: "Emerald Pro Shorts",
    price: 38,
    tag: null,
    image:
      "https://images.unsplash.com/photo-1556906781-9a412961c28c?auto=format&fit=crop&w=900&q=70",
  },
  {
    id: "p4",
    name: "Gold Captain Armband",
    price: 24,
    tag: "GOLD",
    image:
      "https://images.unsplash.com/photo-1517466787929-bc90951d0974?auto=format&fit=crop&w=900&q=70",
  },
];

export const sponsors = [
  { id: "sp1", name: "HALAL FUEL" },
  { id: "sp2", name: "QIBLA WEAR" },
  { id: "sp3", name: "DEEN ATHLETIC" },
  { id: "sp4", name: "BARAKAH CO." },
];

export const whatsappCommunities = [
  { id: "w1", name: "KL Brothers Futsal", members: 312, region: "Kuala Lumpur", verified: true },
  { id: "w2", name: "Singapore Ballers", members: 198, region: "Singapore", verified: true },
  { id: "w3", name: "London Deen FC", members: 421, region: "London", verified: true },
];

export const prayers = [
  { key: "fajr", label: "Fajr", time: "5:54" },
  { key: "dhuhr", label: "Dhuhr", time: "13:12" },
  { key: "asr", label: "Asr", time: "16:38" },
  { key: "maghrib", label: "Maghrib", time: "19:24" },
  { key: "isha", label: "Isha", time: "20:41" },
];
