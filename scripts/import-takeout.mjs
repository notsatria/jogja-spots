/**
 * Import Google Takeout Saved Places CSV -> data/seed-spots.json & seed.sql (Cloudflare D1)
 *
 * Cara pakai:
 *   1. Export bookmark dari https://takeout.google.com (centang "Saved" saja)
 *   2. Ambil file CSV list Jogja kamu (misal: Jogja.csv)
 *   3. Jalankan:
 *      node scripts/import-takeout.mjs /path/to/Jogja.csv --status=wishlist
 *      (atau --status=visited untuk list yang sudah pernah dikunjungi)
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const csvPath = args.find((a) => !a.startsWith('--'));
const statusArg = args.find((a) => a.startsWith('--status='));
const defaultStatus = statusArg ? statusArg.split('=')[1] : 'wishlist';

if (!csvPath) {
  console.error('Usage: node scripts/import-takeout.mjs <path-to-google-takeout.csv> [--status=visited|wishlist]');
  process.exit(1);
}

function parseCsvLine(line) {
  const result = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function guessCategory(text) {
  const t = text.toLowerCase();
  if (/kopi|coffee|roaster|cafe|kafe|espresso|matcha|wfc/.test(t)) return 'kopi';
  if (/sate|mie|bakmi|gudeg|soto|bakso|warung|resto|nasi|ayam|bebek|ramen|angkringan|bubur|kuliner|makan/.test(t)) return 'makan';
  if (/gelato|ice cream|es krim|bakery|pastry|bar|lounge|nongkrong|dessert/.test(t)) return 'nongkrong';
  if (/pantai|bukit|candi|curug|wisata|museum|taman|menoreh|kaliurang|gumuk/.test(t)) return 'wisata';
  return 'lainnya';
}

function guessArea(text) {
  const t = text.toLowerCase();
  if (/sleman|jakal|kaliurang|seturan|gejayan|palagan|depok|pakem|ngaglik|mlati/.test(t)) return 'utara';
  if (/bantul|imogiri|kasihan|sewon|parangtritis|pleret|pajangan/.test(t)) return 'selatan';
  if (/kulon progo|menoreh|wates|samigaluh|nanggulan/.test(t)) return 'barat';
  if (/gunungkidul|wonosari|prambanan|piyungan|patuk|playen/.test(t)) return 'timur';
  return 'kota';
}

function sqlEscape(str = '') {
  return String(str).replaceAll("'", "''");
}

const raw = fs.readFileSync(csvPath, 'utf8').replace(/^\uFEFF/, '');
const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
const headers = parseCsvLine(lines[0]).map((h) => h.trim().toLowerCase());

const titleIdx = headers.findIndex((h) => h === 'title' || h === 'name');
const noteIdx = headers.findIndex((h) => h === 'note' || h === 'notes' || h === 'comment');
const urlIdx = headers.findIndex((h) => h === 'url' || h === 'link');

if (titleIdx === -1) {
  console.error('Kolom Title tidak ditemukan di CSV. Header yang terbaca:', headers);
  process.exit(1);
}

const spots = [];
for (let i = 1; i < lines.length; i++) {
  const cols = parseCsvLine(lines[i]);
  const name = (cols[titleIdx] || '').trim();
  if (!name) continue;

  const notes = noteIdx >= 0 ? (cols[noteIdx] || '').trim() : '';
  const maps_url = urlIdx >= 0 ? (cols[urlIdx] || '').trim() : '';
  const combined = `${name} ${notes}`;

  spots.push({
    id: spots.length + 1,
    name,
    category: guessCategory(combined),
    area: guessArea(combined),
    status: defaultStatus === 'visited' ? 'visited' : 'wishlist',
    notes,
    tags: [],
    recommended_by: 'Google Maps Import',
    maps_url,
    lat: null,
    lng: null,
    price_range: '',
  });
}

const jsonOut = path.join(rootDir, 'data', 'seed-spots.json');
fs.writeFileSync(jsonOut, JSON.stringify(spots, null, 2));

const sqlLines = spots.map(
  (s) =>
    `INSERT INTO spots (name, category, area, status, notes, tags, recommended_by, maps_url, lat, lng, price_range) VALUES ('${sqlEscape(s.name)}', '${s.category}', '${s.area}', '${s.status}', '${sqlEscape(s.notes)}', '[]', '${sqlEscape(s.recommended_by)}', '${sqlEscape(s.maps_url)}', NULL, NULL, '');`
);

const sqlOut = path.join(rootDir, 'seed.sql');
fs.writeFileSync(sqlOut, sqlLines.join('\n') + '\n');

console.log(`Berhasil import ${spots.length} tempat!`);
console.log(`- JSON lokal: ${jsonOut}`);
console.log(`- SQL untuk Cloudflare D1: ${sqlOut}`);
