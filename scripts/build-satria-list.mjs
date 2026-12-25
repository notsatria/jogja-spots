import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const rawPlaces = [
  { name: "Bakmi Jowo Selokan Mataram", sub: "Restoran Mie", rating: "4,4 (356)", area: "utara" },
  { name: "The Rock Burger Timoho", sub: "Restoran Hamburger", rating: "4,2 (2.443)", area: "kota" },
  { name: "Breezy Sipz (Smoothies & Juice), Pakuningratan", sub: "Kedai Jus", rating: "4,9 (276)", area: "kota" },
  { name: "JOKOPI - Jogja", sub: "Kedai Kopi", rating: "4,8 (1.461)", area: "kota" },
  { name: "Izoora Perfume & Cosmetic Jl. Solo", sub: "Toko Parfum", rating: "5,0 (1.414)", area: "utara" },
  { name: "Tokyo Rock Jogja", sub: "Restoran Jepang", rating: "4,8 (5.663)", area: "utara" },
  { name: "Ailen Coffee | Micro Roastery", sub: "Kedai Kopi", rating: "4,9 (321)", area: "utara" },
  { name: "Masa Kopi", sub: "Kedai Kopi", rating: "4,7 (545)", area: "utara" },
  { name: "Yammie Kemetiran", sub: "Restoran Mie", rating: "4,7 (181)", area: "kota" },
  { name: "Pizza Home Id - Maguwoharjo", sub: "Stan Pizza", rating: "4,8 (291)", area: "utara" },
  { name: "Wiratea Spices Bar", sub: "Kedai Kopi", rating: "4,9 (325)", area: "kota" },
  { name: "Nasi Goreng dan Sop iga Mapela", sub: "Restoran Nasi Goreng", rating: "4,9 (1.543)", area: "utara" },
  { name: "Ayam Presto Aroemah", sub: "Restoran Masakan Ayam", rating: "4,9 (120)", area: "utara" },
  { name: "Hutan Pinus Mangunan", sub: "Pusat Rekreasi", rating: "4,6 (27.498)", area: "selatan" },
  { name: "Jl. Tambakboyo", sub: "Area / Pin Jalan", rating: "", area: "utara" },
  { name: "Kopi Mas Agus Gentan", sub: "Kedai Kopi", rating: "4,7 (571)", area: "utara" },
  { name: "Pinarak Chotea & Eatery by Parsley", sub: "Restoran", rating: "4,9 (2.175)", area: "kota" },
  { name: "Pesanggrahan Rejawinangun", sub: "Bangunan Bersejarah", rating: "4,5 (6.448)", area: "kota" },
  { name: "Resonansi - Coffee Ramen Burger", sub: "Restoran Ramen", rating: "4,8 (1.257)", area: "utara" },
  { name: "AiCARE THE LABEL", sub: "Toko Aromaterapi", rating: "4,9 (295)", area: "utara" },
  { name: "Roka Ramen", sub: "Restoran Ramen", rating: "4,8 (10.118)", area: "utara" },
  { name: "Bakmie Bersahadja 77", sub: "Tutup sementara", rating: "4,5 (676)", area: "kota", closed: true },
  { name: "Kaktus Coffee Place", sub: "Kedai Kopi", rating: "4,7 (4.005)", area: "utara" },
  { name: "Sakura Mochi Adisucipto", sub: "Toko Roti", rating: "5,0 (294)", area: "utara" },
  { name: "Lokanusa Kotagede", sub: "Restoran Jawa Tengah", rating: "4,8 (751)", area: "kota" },
  { name: "Kaimana kopi", sub: "Kedai Kopi", rating: "4,9 (540)", area: "utara" },
  { name: "Teasaurus | Tea, Onigiri, and Sweets", sub: "Kedai Teh Tradisional", rating: "4,8 (292)", area: "kota" },
  { name: "ARAH Coffee Pandawa", sub: "Kedai Kopi", rating: "4,6 (1.536)", area: "utara" },
  { name: "Sender Coffee // Mario's Personal Space", sub: "Kedai Kopi", rating: "4,8 (713)", area: "utara" },
  { name: "COSAN - Demangan", sub: "Kedai Kopi", rating: "4,4 (1.064)", area: "utara" },
  { name: "Tentrem Bumi Coffee", sub: "Kedai Kopi", rating: "4,5 (991)", area: "utara" },
  { name: "PASAR KRANGGAN YOGYAKARTA", sub: "Pasar", rating: "4,5 (7.384)", area: "kota" },
  { name: "Giorno's Pizzeria | Halal Italian Pizza", sub: "Restoran Italia", rating: "4,7 (1.670)", area: "utara" },
  { name: "Bakso Urat Arema Soringin", sub: "Restoran Bakso", rating: "4,5 (1.223)", area: "utara" },
  { name: "Warung Mekar Jaya", sub: "Warung nasi", rating: "4,3 (959)", area: "kota" },
  { name: "Mie Bonafide Kota Baru", sub: "Restoran Mie", rating: "4,4 (2.356)", area: "kota" },
  { name: "WM MAKMUR - Wahid Hasyim", sub: "Warung nasi", rating: "4,0 (269)", area: "utara" },
  { name: "Ayam Mertua Sutomo", sub: "Restoran Hidangan Ayam", rating: "4,4 (254)", area: "kota" },
  { name: "Nanamia Pizzeria (North Area)", sub: "Restoran Italia", rating: "4,7 (5.465)", area: "utara" },
  { name: "Nabe Coffee Demangan", sub: "Kedai Kopi", rating: "4,5 (291)", area: "utara" },
  { name: "Hayati Coffee Roaster", sub: "Kedai Kopi", rating: "4,6 (3.334)", area: "utara" },
  { name: "DOU Bakes - Sweets - Coffee", sub: "Kafe", rating: "4,8 (1.457)", area: "kota" },
  { name: "Warung Makassar Daeng Tutu", sub: "Restoran Sulawesi Selatan", rating: "4,7 (459)", area: "utara" },
  { name: "Coto \"La-Capila\"", sub: "Restoran Sulawesi Selatan", rating: "4,6 (2.738)", area: "kota" },
  { name: "Torte Coffee Demangan", sub: "Kedai Kopi", rating: "4,3 (102)", area: "utara" },
  { name: "Depot Tunas Mekar", sub: "Restoran Indonesia", rating: "4,1 (210)", area: "kota" },
  { name: "Tuumis Indonesian and Asian Cuisine Seturan", sub: "Restoran Indonesia", rating: "4,2 (483)", area: "utara" },
  { name: "Berdikari Book and Coffee (Rumah Berdikari)", sub: "Toko Buku", rating: "4,8 (1.198)", area: "utara" },
  { name: "Solusi Buku", sub: "Toko Buku", rating: "4,8 (754)", area: "utara" },
  { name: "Belle.Homestore (Supplier Piring Keramik Hotel)", sub: "Grosir Perlengkapan Rumah Tangga", rating: "4,9 (39)", area: "utara" },
  { name: "Plunyon Kalikuning", sub: "Tujuan Wisata", rating: "4,6 (4.231)", area: "utara" },
  { name: "Lamaknyoo", sub: "Warung nasi", rating: "4,5 (566)", area: "utara" },
  { name: "Almaz Fried Chicken - Sultan Agung Jogja", sub: "Restoran cepat saji", rating: "4,6 (617)", area: "kota" },
  { name: "MAKMUR Chicken & Soda", sub: "Restoran Hamburger", rating: "4,7 (1.443)", area: "kota" },
  { name: "Serodja Prawirotaman", sub: "Restoran Asia", rating: "4,7 (1.972)", area: "kota" },
  { name: "Rumkul Ateeya", sub: "Restoran Timur Tengah", rating: "4,6 (1.395)", area: "utara" },
  { name: "Wake Up Saam", sub: "Kedai Sarapan", rating: "4,6 (264)", area: "kota" },
  { name: "Soto Sop Daging Sapi dan Pecel Mbak Nunung", sub: "Restoran soto", rating: "4,6 (842)", area: "kota" },
  { name: "Golden Geisha Ramen", sub: "Restoran Ramen", rating: "4,7 (4.933)", area: "utara" },
  { name: "Little Tiam | Deresan", sub: "Kedai Kopi", rating: "4,9 (2.307)", area: "utara" },
  { name: "Shokudou Japan Night Food Market", sub: "Tutup sementara", rating: "4,6 (451)", area: "utara", closed: true },
  { name: "Cinema Bakery", sub: "Toko Roti", rating: "4,5 (4.064)", area: "utara" },
  { name: "Wagokoro Jakal", sub: "Restoran Barat Ala Jepang", rating: "4,7 (439)", area: "utara" },
  { name: "LOS CIKEN - Selokan Mataram", sub: "Restoran Masakan Ayam", rating: "4,3 (165)", area: "utara" },
  { name: "Bakmi Serangkai Yogyakarta", sub: "Restoran Mie", rating: "4,7 (285)", area: "kota" },
  { name: "Hou Ji Tea Brewer", sub: "Kafe", rating: "4,6 (718)", area: "kota" },
  { name: "SÉNA - kopi & pâtisserie", sub: "Kafe", rating: "4,8 (1.137)", area: "kota" },
  { name: "Rahayu Roastery", sub: "Tempat penyangraian kopi", rating: "4,8 (187)", area: "utara" },
  { name: "Kedai kopi Sebelah Rumah", sub: "Kedai Kopi", rating: "5,0 (55)", area: "utara" },
  { name: "Impact Motor", sub: "Bengkel Sepeda Motor", rating: "4,6 (101)", area: "utara" }
];

function classifyCategory(name, sub) {
  const s = `${name} ${sub}`.toLowerCase();
  if (/kopi|coffee|roaster|kafe|teh|tea|spices bar/.test(s)) return 'kopi';
  if (/toko roti|bakes|mochi|smoothies|jus|pâtisserie|sweets/.test(s)) return 'nongkrong';
  if (/wisata|rekreasi|bersejarah|pasar|pinus|plunyon/.test(s)) return 'wisata';
  if (/toko buku|parfum|aromaterapi|bengkel|grosir|pin jalan/.test(s)) return 'lainnya';
  return 'makan';
}

function buildTags(place) {
  const tags = [];
  if (place.sub && place.sub !== 'Tutup sementara' && place.sub !== 'Area / Pin Jalan') {
    tags.push(place.sub);
  }
  if (place.closed) {
    tags.push('Tutup Sementara');
  }
  const ratingNum = parseFloat((place.rating || '').replace(',', '.'));
  if (!Number.isNaN(ratingNum) && ratingNum >= 4.8) {
    tags.push('Rating Tinggi');
  }
  return tags;
}

function sqlEscape(str = '') {
  return String(str).replaceAll("'", "''");
}

const spots = rawPlaces.map((p, idx) => {
  const category = classifyCategory(p.name, p.sub);
  const query = encodeURIComponent(`${p.name} Yogyakarta`);
  return {
    id: idx + 1,
    name: p.name,
    category,
    area: p.area || 'kota',
    status: 'wishlist',
    notes: p.closed
      ? 'Catatan Google Maps: Tutup sementara — cek jam buka dulu sebelum ke sini.'
      : p.sub && p.sub !== 'Area / Pin Jalan'
      ? `${p.sub} di Jogja.`
      : 'Pin lokasi di Jogja.',
    tags: buildTags(p),
    recommended_by: 'Google Maps List · Jogja',
    maps_url: `https://www.google.com/maps/search/?api=1&query=${query}`,
    rating: p.rating || '',
    lat: null,
    lng: null,
    price_range: '',
  };
});

fs.writeFileSync(
  path.join(rootDir, 'data', 'seed-spots.json'),
  JSON.stringify(spots, null, 2)
);

const sql = spots
  .map(
    (s) =>
      `INSERT INTO spots (name, category, area, status, notes, tags, recommended_by, maps_url, rating, lat, lng, price_range) VALUES ('${sqlEscape(s.name)}', '${s.category}', '${s.area}', '${s.status}', '${sqlEscape(s.notes)}', '${sqlEscape(JSON.stringify(s.tags))}', '${sqlEscape(s.recommended_by)}', '${sqlEscape(s.maps_url)}', '${sqlEscape(s.rating)}', NULL, NULL, '');`
  )
  .join('\n');

fs.writeFileSync(path.join(rootDir, 'seed.sql'), sql + '\n');

const byCat = spots.reduce((acc, s) => {
  acc[s.category] = (acc[s.category] || 0) + 1;
  return acc;
}, {});

console.log(`Generated ${spots.length} spots -> data/seed-spots.json & seed.sql`);
console.log('Breakdown kategori:', byCat);
