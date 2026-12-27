/**
 * Curated worldwide city list for the Deen tab's prayer-times picker.
 *
 * Every row carries the coordinates and the IANA timezone so the schedule is
 * always computed for the SELECTED city's clock (including daylight saving),
 * never the phone's. Search works in English and Arabic.
 */

export type PrayerCity = {
  id: string;
  name: string;
  nameAr: string;
  country: string;
  countryAr: string;
  lat: number;
  lng: number;
  timezone: string;
  aliases?: string[];
};

type Raw = [string, string, string, string, string, number, number, string, string[]?];

const RAW: Raw[] = [
  // Malaysia
  ["kuala-lumpur", "Kuala Lumpur", "كوالالمبور", "Malaysia", "ماليزيا", 3.139, 101.6869, "Asia/Kuala_Lumpur", ["KL"]],
  ["putrajaya", "Putrajaya", "بوتراجايا", "Malaysia", "ماليزيا", 2.9264, 101.6964, "Asia/Kuala_Lumpur"],
  ["george-town", "George Town (Penang)", "جورج تاون (بينانغ)", "Malaysia", "ماليزيا", 5.4141, 100.3288, "Asia/Kuala_Lumpur", ["Penang", "Pulau Pinang"]],
  ["johor-bahru", "Johor Bahru", "جوهور باهرو", "Malaysia", "ماليزيا", 1.4927, 103.7414, "Asia/Kuala_Lumpur", ["JB"]],
  ["ipoh", "Ipoh", "إيبوه", "Malaysia", "ماليزيا", 4.5975, 101.0901, "Asia/Kuala_Lumpur"],
  ["melaka", "Melaka", "ميلاكا", "Malaysia", "ماليزيا", 2.1896, 102.2501, "Asia/Kuala_Lumpur", ["Malacca"]],
  ["shah-alam", "Shah Alam", "شاه عالم", "Malaysia", "ماليزيا", 3.0733, 101.5185, "Asia/Kuala_Lumpur"],
  ["kuantan", "Kuantan", "كوانتان", "Malaysia", "ماليزيا", 3.8077, 103.326, "Asia/Kuala_Lumpur"],
  ["kota-bharu", "Kota Bharu", "كوتا بهارو", "Malaysia", "ماليزيا", 6.1254, 102.2386, "Asia/Kuala_Lumpur"],
  ["alor-setar", "Alor Setar", "ألور ستار", "Malaysia", "ماليزيا", 6.1184, 100.3665, "Asia/Kuala_Lumpur"],
  ["seremban", "Seremban", "سيريمبان", "Malaysia", "ماليزيا", 2.7297, 101.9381, "Asia/Kuala_Lumpur"],
  ["kuala-terengganu", "Kuala Terengganu", "كوالا ترينغانو", "Malaysia", "ماليزيا", 5.3302, 103.1408, "Asia/Kuala_Lumpur"],
  ["kuching", "Kuching", "كوتشينغ", "Malaysia", "ماليزيا", 1.5533, 110.3592, "Asia/Kuala_Lumpur"],
  ["kota-kinabalu", "Kota Kinabalu", "كوتا كينابالو", "Malaysia", "ماليزيا", 5.9804, 116.0735, "Asia/Kuala_Lumpur"],
  ["miri", "Miri", "ميري", "Malaysia", "ماليزيا", 4.3995, 113.9914, "Asia/Kuala_Lumpur"],
  // Egypt
  ["cairo", "Cairo", "القاهرة", "Egypt", "مصر", 30.0444, 31.2357, "Africa/Cairo"],
  ["alexandria", "Alexandria", "الإسكندرية", "Egypt", "مصر", 31.2001, 29.9187, "Africa/Cairo"],
  ["giza", "Giza", "الجيزة", "Egypt", "مصر", 30.0131, 31.2089, "Africa/Cairo"],
  ["port-said", "Port Said", "بور سعيد", "Egypt", "مصر", 31.2653, 32.3019, "Africa/Cairo"],
  ["suez", "Suez", "السويس", "Egypt", "مصر", 29.9668, 32.5498, "Africa/Cairo"],
  ["luxor", "Luxor", "الأقصر", "Egypt", "مصر", 25.6872, 32.6396, "Africa/Cairo"],
  ["aswan", "Aswan", "أسوان", "Egypt", "مصر", 24.0889, 32.8998, "Africa/Cairo"],
  ["mansoura", "Mansoura", "المنصورة", "Egypt", "مصر", 31.0409, 31.3785, "Africa/Cairo"],
  ["tanta", "Tanta", "طنطا", "Egypt", "مصر", 30.7865, 31.0004, "Africa/Cairo"],
  ["asyut", "Asyut", "أسيوط", "Egypt", "مصر", 27.1809, 31.1837, "Africa/Cairo"],
  ["ismailia", "Ismailia", "الإسماعيلية", "Egypt", "مصر", 30.5965, 32.2715, "Africa/Cairo"],
  ["hurghada", "Hurghada", "الغردقة", "Egypt", "مصر", 27.2579, 33.8116, "Africa/Cairo"],
  // Saudi Arabia
  ["makkah", "Makkah", "مكة المكرمة", "Saudi Arabia", "السعودية", 21.4225, 39.8262, "Asia/Riyadh", ["Mecca"]],
  ["madinah", "Madinah", "المدينة المنورة", "Saudi Arabia", "السعودية", 24.4672, 39.6111, "Asia/Riyadh", ["Medina"]],
  ["riyadh", "Riyadh", "الرياض", "Saudi Arabia", "السعودية", 24.7136, 46.6753, "Asia/Riyadh"],
  ["jeddah", "Jeddah", "جدة", "Saudi Arabia", "السعودية", 21.4858, 39.1925, "Asia/Riyadh"],
  ["dammam", "Dammam", "الدمام", "Saudi Arabia", "السعودية", 26.4207, 50.0888, "Asia/Riyadh"],
  ["taif", "Taif", "الطائف", "Saudi Arabia", "السعودية", 21.2703, 40.4158, "Asia/Riyadh"],
  ["tabuk", "Tabuk", "تبوك", "Saudi Arabia", "السعودية", 28.3835, 36.5662, "Asia/Riyadh"],
  // Gulf
  ["dubai", "Dubai", "دبي", "United Arab Emirates", "الإمارات", 25.2048, 55.2708, "Asia/Dubai"],
  ["abu-dhabi", "Abu Dhabi", "أبوظبي", "United Arab Emirates", "الإمارات", 24.4539, 54.3773, "Asia/Dubai"],
  ["sharjah", "Sharjah", "الشارقة", "United Arab Emirates", "الإمارات", 25.3463, 55.4209, "Asia/Dubai"],
  ["doha", "Doha", "الدوحة", "Qatar", "قطر", 25.2854, 51.531, "Asia/Qatar"],
  ["kuwait-city", "Kuwait City", "مدينة الكويت", "Kuwait", "الكويت", 29.3759, 47.9774, "Asia/Kuwait"],
  ["manama", "Manama", "المنامة", "Bahrain", "البحرين", 26.2285, 50.586, "Asia/Bahrain"],
  ["muscat", "Muscat", "مسقط", "Oman", "عُمان", 23.588, 58.3829, "Asia/Muscat"],
  // Levant + Iraq + Yemen
  ["amman", "Amman", "عمّان", "Jordan", "الأردن", 31.9539, 35.9106, "Asia/Amman"],
  ["beirut", "Beirut", "بيروت", "Lebanon", "لبنان", 33.8938, 35.5018, "Asia/Beirut"],
  ["damascus", "Damascus", "دمشق", "Syria", "سوريا", 33.5138, 36.2765, "Asia/Damascus"],
  ["baghdad", "Baghdad", "بغداد", "Iraq", "العراق", 33.3152, 44.3661, "Asia/Baghdad"],
  ["jerusalem", "Jerusalem", "القدس", "Palestine", "فلسطين", 31.7683, 35.2137, "Asia/Jerusalem"],
  ["gaza", "Gaza", "غزة", "Palestine", "فلسطين", 31.5017, 34.4668, "Asia/Gaza"],
  ["sanaa", "Sanaa", "صنعاء", "Yemen", "اليمن", 15.3694, 44.191, "Asia/Aden"],
  // Turkey
  ["istanbul", "Istanbul", "إسطنبول", "Turkey", "تركيا", 41.0082, 28.9784, "Europe/Istanbul"],
  ["ankara", "Ankara", "أنقرة", "Turkey", "تركيا", 39.9334, 32.8597, "Europe/Istanbul"],
  ["izmir", "Izmir", "إزمير", "Turkey", "تركيا", 38.4237, 27.1428, "Europe/Istanbul"],
  ["bursa", "Bursa", "بورصة", "Turkey", "تركيا", 40.1885, 29.061, "Europe/Istanbul"],
  ["antalya", "Antalya", "أنطاليا", "Turkey", "تركيا", 36.8969, 30.7133, "Europe/Istanbul"],
  // Europe
  ["london", "London", "لندن", "United Kingdom", "المملكة المتحدة", 51.5074, -0.1278, "Europe/London"],
  ["manchester", "Manchester", "مانشستر", "United Kingdom", "المملكة المتحدة", 53.4808, -2.2426, "Europe/London"],
  ["birmingham", "Birmingham", "برمنغهام", "United Kingdom", "المملكة المتحدة", 52.4862, -1.8904, "Europe/London"],
  ["glasgow", "Glasgow", "غلاسكو", "United Kingdom", "المملكة المتحدة", 55.8642, -4.2518, "Europe/London"],
  ["paris", "Paris", "باريس", "France", "فرنسا", 48.8566, 2.3522, "Europe/Paris"],
  ["marseille", "Marseille", "مرسيليا", "France", "فرنسا", 43.2965, 5.3698, "Europe/Paris"],
  ["lyon", "Lyon", "ليون", "France", "فرنسا", 45.764, 4.8357, "Europe/Paris"],
  ["berlin", "Berlin", "برلين", "Germany", "ألمانيا", 52.52, 13.405, "Europe/Berlin"],
  ["frankfurt", "Frankfurt", "فرانكفورت", "Germany", "ألمانيا", 50.1109, 8.6821, "Europe/Berlin"],
  ["munich", "Munich", "ميونخ", "Germany", "ألمانيا", 48.1351, 11.582, "Europe/Berlin"],
  ["amsterdam", "Amsterdam", "أمستردام", "Netherlands", "هولندا", 52.3676, 4.9041, "Europe/Amsterdam"],
  ["brussels", "Brussels", "بروكسل", "Belgium", "بلجيكا", 50.8503, 4.3517, "Europe/Brussels"],
  ["madrid", "Madrid", "مدريد", "Spain", "إسبانيا", 40.4168, -3.7038, "Europe/Madrid"],
  ["barcelona", "Barcelona", "برشلونة", "Spain", "إسبانيا", 41.3874, 2.1686, "Europe/Madrid"],
  ["rome", "Rome", "روما", "Italy", "إيطاليا", 41.9028, 12.4964, "Europe/Rome"],
  ["milan", "Milan", "ميلانو", "Italy", "إيطاليا", 45.4642, 9.19, "Europe/Rome"],
  ["vienna", "Vienna", "فيينا", "Austria", "النمسا", 48.2082, 16.3738, "Europe/Vienna"],
  ["zurich", "Zurich", "زيورخ", "Switzerland", "سويسرا", 47.3769, 8.5417, "Europe/Zurich"],
  ["stockholm", "Stockholm", "ستوكهولم", "Sweden", "السويد", 59.3293, 18.0686, "Europe/Stockholm"],
  ["oslo", "Oslo", "أوسلو", "Norway", "النرويج", 59.9139, 10.7522, "Europe/Oslo"],
  ["copenhagen", "Copenhagen", "كوبنهاغن", "Denmark", "الدنمارك", 55.6761, 12.5683, "Europe/Copenhagen"],
  ["helsinki", "Helsinki", "هلسنكي", "Finland", "فنلندا", 60.1699, 24.9384, "Europe/Helsinki"],
  ["moscow", "Moscow", "موسكو", "Russia", "روسيا", 55.7558, 37.6173, "Europe/Moscow"],
  ["sarajevo", "Sarajevo", "سراييفو", "Bosnia and Herzegovina", "البوسنة والهرسك", 43.8563, 18.4131, "Europe/Sarajevo"],
  ["tirana", "Tirana", "تيرانا", "Albania", "ألبانيا", 41.3275, 19.8187, "Europe/Tirane"],
  // North America
  ["new-york", "New York", "نيويورك", "United States", "الولايات المتحدة", 40.7128, -74.006, "America/New_York", ["NYC"]],
  ["los-angeles", "Los Angeles", "لوس أنجلوس", "United States", "الولايات المتحدة", 34.0522, -118.2437, "America/Los_Angeles"],
  ["chicago", "Chicago", "شيكاغو", "United States", "الولايات المتحدة", 41.8781, -87.6298, "America/Chicago"],
  ["houston", "Houston", "هيوستن", "United States", "الولايات المتحدة", 29.7604, -95.3698, "America/Chicago"],
  ["dallas", "Dallas", "دالاس", "United States", "الولايات المتحدة", 32.7767, -96.797, "America/Chicago"],
  ["miami", "Miami", "ميامي", "United States", "الولايات المتحدة", 25.7617, -80.1918, "America/New_York"],
  ["washington", "Washington, D.C.", "واشنطن", "United States", "الولايات المتحدة", 38.9072, -77.0369, "America/New_York", ["Washington DC"]],
  ["atlanta", "Atlanta", "أتلانتا", "United States", "الولايات المتحدة", 33.749, -84.388, "America/New_York"],
  ["boston", "Boston", "بوسطن", "United States", "الولايات المتحدة", 42.3601, -71.0589, "America/New_York"],
  ["detroit", "Detroit", "ديترويت", "United States", "الولايات المتحدة", 42.3314, -83.0458, "America/Detroit"],
  ["minneapolis", "Minneapolis", "مينيابوليس", "United States", "الولايات المتحدة", 44.9778, -93.265, "America/Chicago"],
  ["denver", "Denver", "دنفر", "United States", "الولايات المتحدة", 39.7392, -104.9903, "America/Denver"],
  ["phoenix", "Phoenix", "فينيكس", "United States", "الولايات المتحدة", 33.4484, -112.074, "America/Phoenix"],
  ["seattle", "Seattle", "سياتل", "United States", "الولايات المتحدة", 47.6062, -122.3321, "America/Los_Angeles"],
  ["toronto", "Toronto", "تورونتو", "Canada", "كندا", 43.6532, -79.3832, "America/Toronto"],
  ["montreal", "Montreal", "مونتريال", "Canada", "كندا", 45.5017, -73.5673, "America/Toronto"],
  ["vancouver", "Vancouver", "فانكوفر", "Canada", "كندا", 49.2827, -123.1207, "America/Vancouver"],
  ["calgary", "Calgary", "كالغاري", "Canada", "كندا", 51.0447, -114.0719, "America/Edmonton"],
  // Latin America
  ["sao-paulo", "São Paulo", "ساو باولو", "Brazil", "البرازيل", -23.5505, -46.6333, "America/Sao_Paulo"],
  ["rio-de-janeiro", "Rio de Janeiro", "ريو دي جانيرو", "Brazil", "البرازيل", -22.9068, -43.1729, "America/Sao_Paulo"],
  ["buenos-aires", "Buenos Aires", "بوينس آيرس", "Argentina", "الأرجنتين", -34.6037, -58.3816, "America/Argentina/Buenos_Aires"],
  ["mexico-city", "Mexico City", "مكسيكو سيتي", "Mexico", "المكسيك", 19.4326, -99.1332, "America/Mexico_City"],
  ["bogota", "Bogotá", "بوغوتا", "Colombia", "كولومبيا", 4.711, -74.0721, "America/Bogota"],
  ["lima", "Lima", "ليما", "Peru", "بيرو", -12.0464, -77.0428, "America/Lima"],
  ["santiago", "Santiago", "سانتياغو", "Chile", "تشيلي", -33.4489, -70.6693, "America/Santiago"],
  // Africa
  ["casablanca", "Casablanca", "الدار البيضاء", "Morocco", "المغرب", 33.5731, -7.5898, "Africa/Casablanca"],
  ["rabat", "Rabat", "الرباط", "Morocco", "المغرب", 34.0209, -6.8416, "Africa/Casablanca"],
  ["marrakesh", "Marrakesh", "مراكش", "Morocco", "المغرب", 31.6295, -7.9811, "Africa/Casablanca"],
  ["algiers", "Algiers", "الجزائر", "Algeria", "الجزائر", 36.7538, 3.0588, "Africa/Algiers"],
  ["tunis", "Tunis", "تونس", "Tunisia", "تونس", 36.8065, 10.1815, "Africa/Tunis"],
  ["tripoli", "Tripoli", "طرابلس", "Libya", "ليبيا", 32.8872, 13.1913, "Africa/Tripoli"],
  ["khartoum", "Khartoum", "الخرطوم", "Sudan", "السودان", 15.5007, 32.5599, "Africa/Khartoum"],
  ["lagos", "Lagos", "لاغوس", "Nigeria", "نيجيريا", 6.5244, 3.3792, "Africa/Lagos"],
  ["abuja", "Abuja", "أبوجا", "Nigeria", "نيجيريا", 9.0765, 7.3986, "Africa/Lagos"],
  ["accra", "Accra", "أكرا", "Ghana", "غانا", 5.6037, -0.187, "Africa/Accra"],
  ["dakar", "Dakar", "داكار", "Senegal", "السنغال", 14.7167, -17.4677, "Africa/Dakar"],
  ["nairobi", "Nairobi", "نيروبي", "Kenya", "كينيا", -1.2921, 36.8219, "Africa/Nairobi"],
  ["addis-ababa", "Addis Ababa", "أديس أبابا", "Ethiopia", "إثيوبيا", 9.03, 38.74, "Africa/Addis_Ababa"],
  ["johannesburg", "Johannesburg", "جوهانسبرغ", "South Africa", "جنوب أفريقيا", -26.2041, 28.0473, "Africa/Johannesburg"],
  ["cape-town", "Cape Town", "كيب تاون", "South Africa", "جنوب أفريقيا", -33.9249, 18.4241, "Africa/Johannesburg"],
  ["durban", "Durban", "ديربان", "South Africa", "جنوب أفريقيا", -29.8587, 31.0218, "Africa/Johannesburg"],
  ["mogadishu", "Mogadishu", "مقديشو", "Somalia", "الصومال", 2.0469, 45.3182, "Africa/Mogadishu"],
  // Asia
  ["jakarta", "Jakarta", "جاكرتا", "Indonesia", "إندونيسيا", -6.2088, 106.8456, "Asia/Jakarta"],
  ["surabaya", "Surabaya", "سورابايا", "Indonesia", "إندونيسيا", -7.2575, 112.7521, "Asia/Jakarta"],
  ["bandung", "Bandung", "باندونغ", "Indonesia", "إندونيسيا", -6.9175, 107.6191, "Asia/Jakarta"],
  ["medan", "Medan", "ميدان", "Indonesia", "إندونيسيا", 3.5952, 98.6722, "Asia/Jakarta"],
  ["singapore", "Singapore", "سنغافورة", "Singapore", "سنغافورة", 1.3521, 103.8198, "Asia/Singapore"],
  ["bangkok", "Bangkok", "بانكوك", "Thailand", "تايلاند", 13.7563, 100.5018, "Asia/Bangkok"],
  ["manila", "Manila", "مانيلا", "Philippines", "الفلبين", 14.5995, 120.9842, "Asia/Manila"],
  ["ho-chi-minh", "Ho Chi Minh City", "هو تشي منه", "Vietnam", "فيتنام", 10.8231, 106.6297, "Asia/Ho_Chi_Minh"],
  ["hanoi", "Hanoi", "هانوي", "Vietnam", "فيتنام", 21.0278, 105.8342, "Asia/Ho_Chi_Minh"],
  ["phnom-penh", "Phnom Penh", "بنوم بنه", "Cambodia", "كمبوديا", 11.5564, 104.9282, "Asia/Phnom_Penh"],
  ["yangon", "Yangon", "يانغون", "Myanmar", "ميانمار", 16.8409, 96.1735, "Asia/Yangon"],
  ["dhaka", "Dhaka", "دكا", "Bangladesh", "بنغلاديش", 23.8103, 90.4125, "Asia/Dhaka"],
  ["delhi", "Delhi", "دلهي", "India", "الهند", 28.6139, 77.209, "Asia/Kolkata"],
  ["mumbai", "Mumbai", "مومباي", "India", "الهند", 19.076, 72.8777, "Asia/Kolkata"],
  ["hyderabad", "Hyderabad", "حيدر أباد", "India", "الهند", 17.385, 78.4867, "Asia/Kolkata"],
  ["bengaluru", "Bengaluru", "بنغالورو", "India", "الهند", 12.9716, 77.5946, "Asia/Kolkata"],
  ["chennai", "Chennai", "تشيناي", "India", "الهند", 13.0827, 80.2707, "Asia/Kolkata"],
  ["kolkata", "Kolkata", "كولكاتا", "India", "الهند", 22.5726, 88.3639, "Asia/Kolkata"],
  ["karachi", "Karachi", "كراتشي", "Pakistan", "باكستان", 24.8607, 67.0011, "Asia/Karachi"],
  ["lahore", "Lahore", "لاهور", "Pakistan", "باكستان", 31.5204, 74.3587, "Asia/Karachi"],
  ["islamabad", "Islamabad", "إسلام أباد", "Pakistan", "باكستان", 33.6844, 73.0479, "Asia/Karachi"],
  ["kabul", "Kabul", "كابول", "Afghanistan", "أفغانستان", 34.5553, 69.2075, "Asia/Kabul"],
  ["tehran", "Tehran", "طهران", "Iran", "إيران", 35.6892, 51.389, "Asia/Tehran"],
  ["mashhad", "Mashhad", "مشهد", "Iran", "إيران", 36.2605, 59.6168, "Asia/Tehran"],
  ["tashkent", "Tashkent", "طشقند", "Uzbekistan", "أوزبكستان", 41.2995, 69.2401, "Asia/Tashkent"],
  ["almaty", "Almaty", "ألماتي", "Kazakhstan", "كازاخستان", 43.222, 76.8512, "Asia/Almaty"],
  ["baku", "Baku", "باكو", "Azerbaijan", "أذربيجان", 40.4093, 49.8671, "Asia/Baku"],
  ["beijing", "Beijing", "بكين", "China", "الصين", 39.9042, 116.4074, "Asia/Shanghai"],
  ["shanghai", "Shanghai", "شنغهاي", "China", "الصين", 31.2304, 121.4737, "Asia/Shanghai"],
  ["guangzhou", "Guangzhou", "غوانغجو", "China", "الصين", 23.1291, 113.2644, "Asia/Shanghai"],
  ["shenzhen", "Shenzhen", "شنتشن", "China", "الصين", 22.5431, 114.0579, "Asia/Shanghai"],
  ["hong-kong", "Hong Kong", "هونغ كونغ", "Hong Kong", "هونغ كونغ", 22.3193, 114.1694, "Asia/Hong_Kong"],
  ["taipei", "Taipei", "تايبيه", "Taiwan", "تايوان", 25.033, 121.5654, "Asia/Taipei"],
  ["tokyo", "Tokyo", "طوكيو", "Japan", "اليابان", 35.6762, 139.6503, "Asia/Tokyo"],
  ["osaka", "Osaka", "أوساكا", "Japan", "اليابان", 34.6937, 135.5023, "Asia/Tokyo"],
  ["seoul", "Seoul", "سيول", "South Korea", "كوريا الجنوبية", 37.5665, 126.978, "Asia/Seoul"],
  ["colombo", "Colombo", "كولومبو", "Sri Lanka", "سريلانكا", 6.9271, 79.8612, "Asia/Colombo"],
  ["male", "Malé", "ماليه", "Maldives", "المالديف", 4.1755, 73.5093, "Indian/Maldives"],
  ["ulaanbaatar", "Ulaanbaatar", "أولان باتور", "Mongolia", "منغوليا", 47.8864, 106.9057, "Asia/Ulaanbaatar"],
  // Oceania
  ["sydney", "Sydney", "سيدني", "Australia", "أستراليا", -33.8688, 151.2093, "Australia/Sydney"],
  ["melbourne", "Melbourne", "ملبورن", "Australia", "أستراليا", -37.8136, 144.9631, "Australia/Melbourne"],
  ["brisbane", "Brisbane", "بريزبن", "Australia", "أستراليا", -27.4698, 153.0251, "Australia/Brisbane"],
  ["perth", "Perth", "بيرث", "Australia", "أستراليا", -31.9505, 115.8605, "Australia/Perth"],
  ["auckland", "Auckland", "أوكلاند", "New Zealand", "نيوزيلندا", -36.8485, 174.7633, "Pacific/Auckland"],
];

export const PRAYER_CITIES: readonly PrayerCity[] = RAW.map(
  ([id, name, nameAr, country, countryAr, lat, lng, timezone, aliases]) => ({
    id,
    name,
    nameAr,
    country,
    countryAr,
    lat,
    lng,
    timezone,
    ...(aliases ? { aliases } : {}),
  }),
);

export const QUICK_PRAYER_CITY_IDS = [
  "kuala-lumpur",
  "cairo",
  "makkah",
  "london",
  "tokyo",
  "new-york",
  "sao-paulo",
] as const;

export const DEFAULT_PRAYER_CITY_ID = "kuala-lumpur";

const AR_DIACRITICS = /[\u064B-\u065F\u0670\u0640]/g;

function foldArabic(value: string): string {
  return value
    .replace(AR_DIACRITICS, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627")
    .replace(/\u0649/g, "\u064A")
    .replace(/\u0629/g, "\u0647")
    .replace(/\u0624/g, "\u0648")
    .replace(/\u0626/g, "\u064A");
}

export function normalizePrayerSearch(input: string): string {
  const base = String(input ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
  return foldArabic(base)
    .toLowerCase()
    .replace(/['\u2019`.,\u060C/\\()-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function getPrayerCity(id: string | null | undefined): PrayerCity | null {
  if (!id) return null;
  return PRAYER_CITIES.find((c) => c.id === id) ?? null;
}

export function findCityForTimezone(tz: string | null | undefined): PrayerCity | null {
  if (!tz) return null;
  return PRAYER_CITIES.find((c) => c.timezone === tz) ?? null;
}

export function searchPrayerCities(query: string, limit = 8): PrayerCity[] {
  const q = normalizePrayerSearch(query);
  if (!q) return [];
  const terms = q.split(" ").filter(Boolean);
  const scored: { city: PrayerCity; score: number; order: number }[] = [];
  PRAYER_CITIES.forEach((city, order) => {
    const hay = [city.name, city.nameAr, city.country, city.countryAr, ...(city.aliases ?? [])].map(
      normalizePrayerSearch,
    );
    const joined = hay.join(" | ");
    if (!terms.every((term) => joined.includes(term))) return;
    const primary = [normalizePrayerSearch(city.name), normalizePrayerSearch(city.nameAr)];
    let score = 4;
    if (primary.some((n) => n === q)) score = 0;
    else if (primary.some((n) => n.startsWith(q))) score = 1;
    else if (primary.some((n) => n.includes(q))) score = 2;
    else if (hay.some((n) => n.startsWith(q))) score = 3;
    scored.push({ city, score, order });
  });
  scored.sort((a, b) => a.score - b.score || a.order - b.order);
  return scored.slice(0, limit).map((s) => s.city);
}

export function cityDisplayName(city: PrayerCity, locale: string): string {
  const arabicUi = locale === "ar" || locale === "ur";
  return arabicUi ? `${city.nameAr}\u060C ${city.countryAr}` : `${city.name}, ${city.country}`;
}

export function cityShortName(city: PrayerCity, locale: string): string {
  return locale === "ar" || locale === "ur" ? city.nameAr : city.name;
}
