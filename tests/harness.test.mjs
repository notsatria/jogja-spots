import { describe, it, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import worker from '../src/worker.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

const VALID_CATEGORIES = new Set(['kopi', 'makan', 'nongkrong', 'wisata', 'lainnya']);
const VALID_AREAS = new Set(['utara', 'kota', 'selatan', 'barat', 'timur']);
const VALID_STATUS = new Set(['visited', 'wishlist']);

/**
 * Minimal in-memory mock of Cloudflare D1Database supporting the SQL queries
 * executed by src/worker.js.
 */
function createMockD1(initialRows = []) {
  const rows = initialRows.map((r) => ({ ...r }));
  let nextId = rows.reduce((max, r) => Math.max(max, Number(r.id) || 0), 0) + 1;

  return {
    rows,
    prepare(sql) {
      const normalized = sql.replace(/\s+/g, ' ').trim();
      let boundArgs = [];

      const statement = {
        bind(...args) {
          boundArgs = args;
          return statement;
        },

        async all() {
          if (/^SELECT \* FROM spots ORDER BY id DESC$/i.test(normalized)) {
            const results = [...rows].sort((a, b) => b.id - a.id);
            return { results };
          }
          if (/^SELECT id, name, category, status FROM spots ORDER BY id DESC LIMIT 10$/i.test(normalized)) {
            const results = [...rows]
              .sort((a, b) => b.id - a.id)
              .slice(0, 10)
              .map(({ id, name, category, status }) => ({ id, name, category, status }));
            return { results };
          }
          throw new Error(`Mock D1 unsupported .all() SQL: ${normalized}`);
        },

        async run() {
          if (/^INSERT INTO spots\b/i.test(normalized)) {
            const [
              name,
              category,
              area,
              status,
              notes,
              tags,
              recommended_by,
              maps_url,
              rating,
              lat,
              lng,
              price_range,
            ] = boundArgs;
            const id = nextId++;
            rows.push({
              id,
              name,
              category,
              area,
              status,
              notes,
              tags,
              recommended_by,
              maps_url,
              rating,
              lat,
              lng,
              price_range,
              created_at: new Date().toISOString(),
            });
            return { success: true, meta: { last_row_id: id, changes: 1 } };
          }

          if (/^DELETE FROM spots WHERE id = \?$/i.test(normalized)) {
            const targetId = Number(boundArgs[0]);
            const idx = rows.findIndex((r) => Number(r.id) === targetId);
            if (idx !== -1) {
              rows.splice(idx, 1);
              return { success: true, meta: { changes: 1 } };
            }
            return { success: true, meta: { changes: 0 } };
          }

          if (/^UPDATE spots SET status = 'visited' WHERE id = \?$/i.test(normalized)) {
            const targetId = Number(boundArgs[0]);
            const row = rows.find((r) => Number(r.id) === targetId);
            if (row) {
              row.status = 'visited';
              return { success: true, meta: { changes: 1 } };
            }
            return { success: true, meta: { changes: 0 } };
          }

          throw new Error(`Mock D1 unsupported .run() SQL: ${normalized}`);
        },
      };

      return statement;
    },
  };
}

// =============================================================================
// 1. Dataset Integrity Tests
// =============================================================================
describe('Dataset Integrity (seed-spots.json, seed.sql, schema.sql)', () => {
  const seedJsonPath = path.join(ROOT, 'data', 'seed-spots.json');
  const seedSqlPath = path.join(ROOT, 'seed.sql');
  const schemaSqlPath = path.join(ROOT, 'schema.sql');

  const seedSpots = JSON.parse(fs.readFileSync(seedJsonPath, 'utf8'));
  const seedSql = fs.readFileSync(seedSqlPath, 'utf8');
  const schemaSql = fs.readFileSync(schemaSqlPath, 'utf8');

  it('seed-spots.json has exactly 70 valid entries with unique IDs and required fields', () => {
    assert.ok(Array.isArray(seedSpots), 'seed-spots.json must be a JSON array');
    assert.equal(seedSpots.length, 70, `expected 70 spots, got ${seedSpots.length}`);

    const seenIds = new Set();
    for (const [idx, spot] of seedSpots.entries()) {
      const label = `entry[${idx}] (id=${spot.id}, name=${spot.name})`;

      assert.ok(
        typeof spot.id === 'number' && Number.isInteger(spot.id) && spot.id > 0,
        `${label}: id must be a positive integer`
      );
      assert.ok(!seenIds.has(spot.id), `${label}: duplicate id ${spot.id}`);
      seenIds.add(spot.id);

      assert.ok(
        typeof spot.name === 'string' && spot.name.trim().length > 0,
        `${label}: name must be a non-empty string`
      );
      assert.ok(
        VALID_CATEGORIES.has(spot.category),
        `${label}: invalid category "${spot.category}"`
      );
      assert.ok(
        VALID_AREAS.has(spot.area),
        `${label}: invalid area "${spot.area}"`
      );
      assert.ok(
        VALID_STATUS.has(spot.status),
        `${label}: invalid status "${spot.status}"`
      );
      assert.ok(
        typeof spot.maps_url === 'string' && spot.maps_url.startsWith('https://'),
        `${label}: maps_url must start with https://`
      );
      assert.ok(
        Array.isArray(spot.tags),
        `${label}: tags must be an array`
      );
    }
  });

  it('seed.sql has 70 INSERT INTO spots statements matching seed-spots.json count', () => {
    const insertMatches = seedSql.match(/^INSERT INTO spots\b/gm) || [];
    assert.equal(insertMatches.length, 70, `expected 70 INSERT statements, got ${insertMatches.length}`);
    assert.equal(insertMatches.length, seedSpots.length);
  });

  it('schema.sql defines the spots table with all required columns', () => {
    assert.match(schemaSql, /CREATE TABLE IF NOT EXISTS spots\s*\(/i);

    const requiredColumns = [
      'name',
      'category',
      'area',
      'status',
      'notes',
      'tags',
      'maps_url',
      'rating',
    ];

    for (const col of requiredColumns) {
      const colRegex = new RegExp(`^\\s*${col}\\s+TEXT\\b`, 'im');
      assert.match(schemaSql, colRegex, `schema.sql missing column definition for "${col}"`);
    }
  });
});

// =============================================================================
// 2. Cloudflare Worker API & Telegram Bot Unit/Integration Tests
// =============================================================================
describe('Cloudflare Worker API & Telegram Bot', () => {
  const originalFetch = globalThis.fetch;
  let telegramCalls = [];
  let mapsRedirects = new Map();

  beforeEach(() => {
    telegramCalls = [];
    mapsRedirects = new Map();

    globalThis.fetch = async (url, init = {}) => {
      const urlStr = String(url);

      if (urlStr.startsWith('https://api.telegram.org/')) {
        const body = init.body ? JSON.parse(init.body) : null;
        telegramCalls.push({ url: urlStr, method: init.method || 'GET', body });
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }

      if (mapsRedirects.has(urlStr)) {
        const resolvedUrl = mapsRedirects.get(urlStr);
        const res = new Response('', { status: 200 });
        Object.defineProperty(res, 'url', { value: resolvedUrl });
        return res;
      }

      throw new Error(`Unexpected external fetch in test: ${urlStr}`);
    };
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  describe('GET /api/spots', () => {
    it('falls back to 70 seed spots when env.DB is absent', async () => {
      const req = new Request('https://jogja.example/api/spots', { method: 'GET' });
      const res = await worker.fetch(req, {});

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.ok(Array.isArray(data.spots));
      assert.equal(data.spots.length, 70);
      assert.equal(data.spots[0].name, 'Bakmi Jowo Selokan Mataram');
    });

    it('returns normalized rows ordered by id DESC when env.DB is present', async () => {
      const db = createMockD1([
        {
          id: 1,
          name: 'Kopi Pertama',
          category: 'kopi',
          area: 'utara',
          status: 'wishlist',
          notes: 'Enak',
          tags: '["WFC","Murah"]',
          recommended_by: '',
          maps_url: 'https://maps.google.com/?q=kopi+pertama',
          rating: '4,8',
          lat: -7.75,
          lng: 110.37,
          price_range: '$',
        },
        {
          id: 2,
          name: 'Sate Kedua',
          category: 'makan',
          area: 'kota',
          status: 'visited',
          notes: 'Mantap',
          tags: 'Pedas, Buka Malam',
          recommended_by: 'Teman',
          maps_url: 'https://maps.google.com/?q=sate+kedua',
          rating: '4,7',
          lat: null,
          lng: null,
          price_range: '$$',
        },
      ]);

      const req = new Request('https://jogja.example/api/spots', { method: 'GET' });
      const res = await worker.fetch(req, { DB: db });

      assert.equal(res.status, 200);
      const data = await res.json();
      assert.equal(data.spots.length, 2);
      assert.equal(data.spots[0].id, 2);
      assert.deepEqual(data.spots[0].tags, ['Pedas', 'Buka Malam']);
      assert.equal(data.spots[0].lat, null);
      assert.equal(data.spots[1].id, 1);
      assert.deepEqual(data.spots[1].tags, ['WFC', 'Murah']);
      assert.equal(data.spots[1].lat, -7.75);
      assert.equal(data.spots[1].lng, 110.37);
    });
  });

  describe('POST /api/spots', () => {
    it('rejects missing Bearer token with 401', async () => {
      const db = createMockD1();
      const req = new Request('https://jogja.example/api/spots', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Kopi Rahasia' }),
      });

      const res = await worker.fetch(req, { DB: db, API_SECRET_TOKEN: 'super-secret' });
      assert.equal(res.status, 401);
      assert.equal(db.rows.length, 0);
    });

    it('rejects wrong Bearer token with 401', async () => {
      const db = createMockD1();
      const req = new Request('https://jogja.example/api/spots', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer wrong-token',
        },
        body: JSON.stringify({ name: 'Kopi Rahasia' }),
      });

      const res = await worker.fetch(req, { DB: db, API_SECRET_TOKEN: 'super-secret' });
      assert.equal(res.status, 401);
      assert.equal(db.rows.length, 0);
    });

    it('creates a new spot (201) with valid Bearer token and resolves Maps URL coordinates', async () => {
      const db = createMockD1();
      const shortUrl = 'https://maps.app.goo.gl/test123';
      mapsRedirects.set(
        shortUrl,
        'https://www.google.com/maps/place/Kopi+Klotok/@-7.6584123,110.4215678,17z/data=!3m1!4b1'
      );

      const req = new Request('https://jogja.example/api/spots', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: 'Bearer super-secret',
        },
        body: JSON.stringify({
          name: 'Warung Kopi Klotok',
          category: 'makan',
          area: 'utara',
          status: 'visited',
          notes: 'Pisang gorengnya wajib coba',
          tags: ['Sarapan', 'Kaliurang'],
          maps_url: shortUrl,
        }),
      });

      const res = await worker.fetch(req, { DB: db, API_SECRET_TOKEN: 'super-secret' });
      assert.equal(res.status, 201);

      const data = await res.json();
      assert.equal(data.ok, true);
      assert.equal(data.id, 1);
      assert.equal(db.rows.length, 1);
      assert.equal(db.rows[0].name, 'Warung Kopi Klotok');
      assert.equal(db.rows[0].category, 'makan');
      assert.equal(db.rows[0].area, 'utara');
      assert.equal(db.rows[0].status, 'visited');
      assert.equal(db.rows[0].lat, -7.6584123);
      assert.equal(db.rows[0].lng, 110.4215678);
      assert.equal(db.rows[0].maps_url, shortUrl);
    });
  });

  describe('POST /api/telegram-webhook', () => {
    const makeWebhookRequest = (chatId, text) =>
      new Request('https://jogja.example/api/telegram-webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message: {
            chat: { id: chatId },
            text,
          },
        }),
      });

    it('rejects unauthorized chat.id without inserting into DB and sends polite rejection', async () => {
      const db = createMockD1();
      const env = {
        DB: db,
        TELEGRAM_BOT_TOKEN: 'bot-token-123',
        TELEGRAM_ALLOWED_CHAT_ID: '99999',
      };

      const res = await worker.fetch(
        makeWebhookRequest(12345, 'Kopi Nalar di Jakal, udah pernah'),
        env
      );
      assert.equal(res.status, 200);
      assert.equal(db.rows.length, 0, 'unauthorized chat must not insert into DB');
      assert.equal(telegramCalls.length, 1);
      assert.equal(telegramCalls[0].body.chat_id, '12345');
      assert.match(telegramCalls[0].body.text, /khusus pribadi/i);
      assert.match(telegramCalls[0].body.text, /12345/);
    });

    it('handles /start command with usage instructions', async () => {
      const db = createMockD1();
      const env = {
        DB: db,
        TELEGRAM_BOT_TOKEN: 'bot-token-123',
        TELEGRAM_ALLOWED_CHAT_ID: '99999',
      };

      const res = await worker.fetch(makeWebhookRequest(99999, '/start'), env);
      assert.equal(res.status, 200);
      assert.equal(db.rows.length, 0);
      assert.equal(telegramCalls.length, 1);
      assert.equal(telegramCalls[0].body.chat_id, '99999');
      assert.match(telegramCalls[0].body.text, /Peta Jogja Bot siap/i);
      assert.match(telegramCalls[0].body.text, /\/list/);
    });

    it('handles /list, /visited <id>, and /hapus <id> commands', async () => {
      const db = createMockD1([
        {
          id: 10,
          name: 'JOKOPI - Jogja',
          category: 'kopi',
          area: 'kota',
          status: 'wishlist',
          notes: '',
          tags: '[]',
        },
        {
          id: 11,
          name: 'Roka Ramen',
          category: 'makan',
          area: 'utara',
          status: 'wishlist',
          notes: '',
          tags: '[]',
        },
      ]);
      const env = {
        DB: db,
        TELEGRAM_BOT_TOKEN: 'bot-token-123',
        TELEGRAM_ALLOWED_CHAT_ID: '99999',
      };

      // 1. /list
      let res = await worker.fetch(makeWebhookRequest(99999, '/list'), env);
      assert.equal(res.status, 200);
      assert.equal(telegramCalls.length, 1);
      assert.match(telegramCalls[0].body.text, /#11.*Roka Ramen/);
      assert.match(telegramCalls[0].body.text, /#10.*JOKOPI - Jogja/);

      // 2. /visited 10
      res = await worker.fetch(makeWebhookRequest(99999, '/visited 10'), env);
      assert.equal(res.status, 200);
      assert.equal(db.rows.find((r) => r.id === 10).status, 'visited');
      assert.equal(telegramCalls.length, 2);
      assert.match(telegramCalls[1].body.text, /#10.*Udah Pernah/i);

      // 3. /hapus 11
      res = await worker.fetch(makeWebhookRequest(99999, '/hapus 11'), env);
      assert.equal(res.status, 200);
      assert.equal(db.rows.length, 1);
      assert.equal(db.rows.find((r) => r.id === 11), undefined);
      assert.equal(telegramCalls.length, 3);
      assert.match(telegramCalls[2].body.text, /#11.*sudah dihapus/i);
    });

    it('parses natural Indonesian chat message via fallback parser (no env.AI), inserts into DB, and replies', async () => {
      const db = createMockD1();
      const env = {
        DB: db,
        TELEGRAM_BOT_TOKEN: 'bot-token-123',
        TELEGRAM_ALLOWED_CHAT_ID: '99999',
      };

      const res = await worker.fetch(
        makeWebhookRequest(99999, 'Kopi Nalar di Jakal, udah pernah, enak buat WFC'),
        env
      );
      assert.equal(res.status, 200);

      assert.equal(db.rows.length, 1);
      const inserted = db.rows[0];
      assert.equal(inserted.name, 'Kopi Nalar di Jakal');
      assert.equal(inserted.category, 'kopi');
      assert.equal(inserted.area, 'utara');
      assert.equal(inserted.status, 'visited');
      assert.equal(inserted.notes, 'Kopi Nalar di Jakal, udah pernah, enak buat WFC');

      assert.equal(telegramCalls.length, 1);
      assert.equal(telegramCalls[0].body.chat_id, '99999');
      assert.match(telegramCalls[0].body.text, /Tersimpan/);
      assert.match(telegramCalls[0].body.text, /Kopi Nalar di Jakal/);
      assert.match(telegramCalls[0].body.text, /Kategori: kopi · Area: utara/);
      assert.match(telegramCalls[0].body.text, /Udah Pernah/);
    });

    it('resolves Google Maps redirect URL in Telegram chat message to extract placeHint and coordinates', async () => {
      const db = createMockD1();
      const shortUrl = 'https://maps.app.goo.gl/sateklatak';
      mapsRedirects.set(
        shortUrl,
        'https://www.google.com/maps/place/Sate+Klatak+Pak+Pong/@-7.871234,110.389012,17z'
      );

      const env = {
        DB: db,
        TELEGRAM_BOT_TOKEN: 'bot-token-123',
        TELEGRAM_ALLOWED_CHAT_ID: '99999',
      };

      const res = await worker.fetch(
        makeWebhookRequest(99999, `${shortUrl} sate enak di Bantul, mau coba`),
        env
      );
      assert.equal(res.status, 200);

      assert.equal(db.rows.length, 1);
      const inserted = db.rows[0];
      assert.equal(inserted.name, 'Sate Klatak Pak Pong');
      assert.equal(inserted.category, 'makan');
      assert.equal(inserted.area, 'selatan');
      assert.equal(inserted.status, 'wishlist');
      assert.equal(inserted.maps_url, shortUrl);
      assert.equal(inserted.lat, -7.871234);
      assert.equal(inserted.lng, 110.389012);

      assert.equal(telegramCalls.length, 1);
      assert.match(telegramCalls[0].body.text, /Sate Klatak Pak Pong/);
    });
  });
});
