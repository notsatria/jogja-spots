import seedSpots from '../data/seed-spots.json' with { type: 'json' };

const VALID_CATEGORIES = new Set(['kopi', 'makan', 'nongkrong', 'wisata', 'lainnya']);
const VALID_AREAS = new Set(['utara', 'kota', 'selatan', 'barat', 'timur']);
const VALID_STATUS = new Set(['visited', 'wishlist']);

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function normalizeRow(row) {
  let tags = [];
  if (Array.isArray(row.tags)) {
    tags = row.tags;
  } else if (typeof row.tags === 'string' && row.tags.trim()) {
    try {
      tags = JSON.parse(row.tags);
    } catch {
      tags = row.tags.split(',').map((t) => t.trim()).filter(Boolean);
    }
  }
  return {
    ...row,
    tags,
    lat: row.lat !== null && row.lat !== undefined ? Number(row.lat) : null,
    lng: row.lng !== null && row.lng !== undefined ? Number(row.lng) : null,
  };
}

async function resolveMapsUrl(rawUrl) {
  if (!rawUrl) return { maps_url: '', lat: null, lng: null, placeHint: '' };
  let finalUrl = rawUrl;
  try {
    const res = await fetch(rawUrl, { redirect: 'follow' });
    finalUrl = res.url || rawUrl;
  } catch {
    // Keep original URL if redirect fails
  }

  let lat = null;
  let lng = null;
  const coordMatch = finalUrl.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) || finalUrl.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (coordMatch) {
    lat = parseFloat(coordMatch[1]);
    lng = parseFloat(coordMatch[2]);
  }

  let placeHint = '';
  const placeMatch = finalUrl.match(/\/maps\/place\/([^/?]+)/);
  if (placeMatch) {
    placeHint = decodeURIComponent(placeMatch[1].replace(/\+/g, ' '));
  }

  return { maps_url: rawUrl, lat, lng, placeHint };
}

async function parseSpotFromText(text, placeHint, env) {
  const urlMatch = text.match(/https?:\/\/\S+/);
  const rawUrl = urlMatch ? urlMatch[0] : '';
  const cleanText = text.replace(/https?:\/\/\S+/g, '').trim();

  if (env.AI) {
    try {
      const prompt = `Kamu adalah asisten untuk merapikan catatan tempat di Yogyakarta ke JSON.
Ekstrak informasi dari pesan user berikut menjadi JSON object SAJA (tanpa markdown, tanpa penjelasan).

Format JSON wajib:
{
  "name": "nama tempat (gunakan placeHint jika user tidak menyebut nama)",
  "category": "salah satu: kopi, makan, nongkrong, wisata, lainnya",
  "area": "salah satu: utara, kota, selatan, barat, timur (utara=Sleman/Jakal/Seturan/Kaliurang, kota=Malioboro/Prawirotaman/Kotabaru, selatan=Bantul/Imogiri, barat=Kulon Progo, timur=Gunungkidul/Prambanan)",
  "status": "visited jika sudah pernah/udah coba/kemarin ke sana, selain itu wishlist",
  "notes": "catatan singkat santai dalam bahasa Indonesia",
  "tags": ["maksimal 3 tag singkat seperti WFC-friendly, Murah, Buka Malam, Pedas, Estetik"],
  "recommended_by": "sumber rekomendasi jika disebut (misal: Teman, TikTok, IG), atau kosong",
  "price_range": "$ atau $$ atau $$$ atau kosong"
}

placeHint dari Google Maps: "${placeHint || ''}"
Pesan user: "${cleanText}"`;

      const aiResult = await env.AI.run('@cf/meta/llama-3.1-8b-instruct', {
        messages: [{ role: 'user', content: prompt }],
        max_tokens: 350,
      });

      const rawText = aiResult?.response || '';
      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          name: (parsed.name || placeHint || cleanText.slice(0, 50) || 'Tempat Baru').trim(),
          category: VALID_CATEGORIES.has(parsed.category) ? parsed.category : 'lainnya',
          area: VALID_AREAS.has(parsed.area) ? parsed.area : 'kota',
          status: VALID_STATUS.has(parsed.status) ? parsed.status : 'wishlist',
          notes: (parsed.notes || cleanText).trim(),
          tags: Array.isArray(parsed.tags) ? parsed.tags.slice(0, 4).map(String) : [],
          recommended_by: (parsed.recommended_by || '').trim(),
          price_range: (parsed.price_range || '').trim(),
          maps_url: rawUrl,
        };
      }
    } catch (err) {
      console.error('AI parse failed, using fallback:', err);
    }
  }

  // Fallback parser kalau Workers AI tidak tersedia
  const lower = cleanText.toLowerCase();
  let category = 'lainnya';
  if (/kopi|coffee|wfc|cafe|kafe/.test(lower)) category = 'kopi';
  else if (/makan|sate|mie|gudeg|bakso|warung|resto|soto|nasi/.test(lower)) category = 'makan';
  else if (/gelato|dessert|nongkrong|bar|es krim/.test(lower)) category = 'nongkrong';
  else if (/pantai|bukit|wisata|curug|candi|menoreh/.test(lower)) category = 'wisata';

  let area = 'kota';
  if (/jakal|kaliurang|sleman|seturan|gejayan|palagan|utara|ugm/.test(lower)) area = 'utara';
  else if (/bantul|imogiri|selatan|parangtritis|kasihan/.test(lower)) area = 'selatan';
  else if (/kulon progo|menoreh|barat|wates/.test(lower)) area = 'barat';
  else if (/gunungkidul|wonosari|prambanan|timur|piyungan/.test(lower)) area = 'timur';

  const status = /udah pernah|sudah pernah|udah coba|kemarin|enak banget|visited/.test(lower)
    ? 'visited'
    : 'wishlist';

  return {
    name: placeHint || cleanText.split(',')[0].trim() || 'Tempat Baru',
    category,
    area,
    status,
    notes: cleanText,
    tags: [],
    recommended_by: '',
    price_range: '',
    maps_url: rawUrl,
  };
}

async function sendTelegramMessage(token, chatId, text) {
  if (!token || !chatId) return;
  await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      chat_id: chatId,
      text,
      parse_mode: 'Markdown',
      disable_web_page_preview: true,
    }),
  });
}

async function insertSpot(db, spot) {
  const result = await db
    .prepare(
      `INSERT INTO spots (name, category, area, status, notes, tags, recommended_by, maps_url, rating, lat, lng, price_range)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      spot.name,
      spot.category,
      spot.area,
      spot.status,
      spot.notes || '',
      JSON.stringify(spot.tags || []),
      spot.recommended_by || '',
      spot.maps_url || '',
      spot.rating || '',
      spot.lat ?? null,
      spot.lng ?? null,
      spot.price_range || ''
    )
    .run();

  return result?.meta?.last_row_id ?? null;
}

async function handleTelegramWebhook(request, env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.DB) {
    return jsonResponse({ ok: false, error: 'Bot token atau D1 belum dikonfigurasi' }, 500);
  }

  const update = await request.json().catch(() => null);
  const message = update?.message;
  if (!message || !message.text) {
    return jsonResponse({ ok: true });
  }

  const chatId = String(message.chat.id);
  const allowedId = String(env.TELEGRAM_ALLOWED_CHAT_ID || '').trim();

  if (allowedId && chatId !== allowedId) {
    await sendTelegramMessage(
      env.TELEGRAM_BOT_TOKEN,
      chatId,
      `Maaf, bot ini khusus pribadi. (Chat ID kamu: \`${chatId}\`)`
    );
    return jsonResponse({ ok: true });
  }

  const text = message.text.trim();

  if (text === '/start' || text === '/help') {
    await sendTelegramMessage(
      env.TELEGRAM_BOT_TOKEN,
      chatId,
      [
        '*Peta Jogja Bot siap!* 🗺️',
        '',
        'Cara tambah tempat, tinggal chat santai aja (boleh kasih link Google Maps):',
        '`https://maps.app.goo.gl/xxx kopi enak buat WFC di jakal, udah pernah, colokan banyak`',
        '',
        'Perintah lain:',
        '• `/list` — lihat 10 tempat terbaru',
        '• `/visited <id>` — ubah wishlist jadi udah pernah',
        '• `/hapus <id>` — hapus tempat',
      ].join('\n')
    );
    return jsonResponse({ ok: true });
  }

  if (text === '/list') {
    const { results } = await env.DB.prepare(
      'SELECT id, name, category, status FROM spots ORDER BY id DESC LIMIT 10'
    ).all();
    const lines =
      results.length === 0
        ? ['Belum ada data tempat.']
        : results.map(
            (r) => `• \`#${r.id}\` *${r.name}* (${r.category} · ${r.status === 'visited' ? '✓' : '★'})`
          );
    await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `*10 Tempat Terbaru:*\n${lines.join('\n')}`);
    return jsonResponse({ ok: true });
  }

  if (text.startsWith('/hapus ')) {
    const id = parseInt(text.replace('/hapus ', '').trim(), 10);
    if (!Number.isNaN(id)) {
      await env.DB.prepare('DELETE FROM spots WHERE id = ?').bind(id).run();
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `🗑️ Tempat \`#${id}\` sudah dihapus.`);
    }
    return jsonResponse({ ok: true });
  }

  if (text.startsWith('/visited ')) {
    const id = parseInt(text.replace('/visited ', '').trim(), 10);
    if (!Number.isNaN(id)) {
      await env.DB.prepare("UPDATE spots SET status = 'visited' WHERE id = ?").bind(id).run();
      await sendTelegramMessage(env.TELEGRAM_BOT_TOKEN, chatId, `✅ Tempat \`#${id}\` diupdate jadi *Udah Pernah*!`);
    }
    return jsonResponse({ ok: true });
  }

  // Normal chat -> parse & save!
  const urlMatch = text.match(/https?:\/\/\S+/);
  const resolved = await resolveMapsUrl(urlMatch ? urlMatch[0] : '');
  const parsed = await parseSpotFromText(text, resolved.placeHint, env);

  const spot = {
    ...parsed,
    maps_url: resolved.maps_url || parsed.maps_url,
    lat: resolved.lat,
    lng: resolved.lng,
  };

  const newId = await insertSpot(env.DB, spot);

  await sendTelegramMessage(
    env.TELEGRAM_BOT_TOKEN,
    chatId,
    [
      `✅ *Tersimpan!* (\`#${newId}\`)`,
      `*${spot.name}*`,
      `Kategori: ${spot.category} · Area: ${spot.area}`,
      `Status: ${spot.status === 'visited' ? 'Udah Pernah ✓' : 'Wishlist ★'}`,
      spot.notes ? `Catatan: ${spot.notes}` : '',
      spot.tags?.length ? `Tag: ${spot.tags.map((t) => `#${t}`).join(' ')}` : '',
      '',
      `Salah masuk? Ketik \`/hapus ${newId}\``,
    ]
      .filter(Boolean)
      .join('\n')
  );

  return jsonResponse({ ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // GET /api/spots
    if (url.pathname === '/api/spots' && request.method === 'GET') {
      if (env.DB) {
        const { results } = await env.DB.prepare(
          'SELECT * FROM spots ORDER BY id DESC'
        ).all();
        return jsonResponse({ spots: results.map(normalizeRow) });
      }
      // Fallback ke seed data jika D1 belum terhubung
      return jsonResponse({ spots: seedSpots });
    }

    // POST /api/spots (untuk iOS Shortcut / quick add pakai Bearer token)
    if (url.pathname === '/api/spots' && request.method === 'POST') {
      const auth = request.headers.get('authorization') || '';
      if (!env.API_SECRET_TOKEN || auth !== `Bearer ${env.API_SECRET_TOKEN}`) {
        return jsonResponse({ error: 'Unauthorized' }, 401);
      }
      if (!env.DB) {
        return jsonResponse({ error: 'D1 database belum dikonfigurasi' }, 500);
      }
      const body = await request.json().catch(() => ({}));
      const rawText = body.text || [body.name, body.notes, body.maps_url].filter(Boolean).join(' ');
      const urlMatch = rawText.match(/https?:\/\/\S+/);
      const resolved = await resolveMapsUrl(body.maps_url || (urlMatch ? urlMatch[0] : ''));
      const parsed = body.name
        ? {
            name: body.name,
            category: VALID_CATEGORIES.has(body.category) ? body.category : 'lainnya',
            area: VALID_AREAS.has(body.area) ? body.area : 'kota',
            status: VALID_STATUS.has(body.status) ? body.status : 'wishlist',
            notes: body.notes || '',
            tags: Array.isArray(body.tags) ? body.tags : [],
            recommended_by: body.recommended_by || '',
            price_range: body.price_range || '',
          }
        : await parseSpotFromText(rawText, resolved.placeHint, env);

      const newId = await insertSpot(env.DB, {
        ...parsed,
        maps_url: resolved.maps_url || body.maps_url || '',
        lat: body.lat ?? resolved.lat,
        lng: body.lng ?? resolved.lng,
      });
      return jsonResponse({ ok: true, id: newId, spot: parsed }, 201);
    }

    // POST /api/telegram-webhook
    if (url.pathname === '/api/telegram-webhook' && request.method === 'POST') {
      return handleTelegramWebhook(request, env);
    }

    // Static assets (public/)
    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return new Response('Not Found', { status: 404 });
  },
};
