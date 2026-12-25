# Peta Jogja — Shareable Spots + Telegram Bot (Cloudflare Workers & D1)

Web app ringan buat koleksi & share rekomendasi tempat di Jogja, tanpa dashboard admin. Tambah tempat baru cukup lewat chat ke Telegram Bot.

## 1. Jalankan Lokal (Preview Instan)

```bash
npm run dev
```

Buka `http://127.0.0.1:3456`.

## 2. Import Bookmark Google Maps Kamu

Cara paling rapi & 100% akurat:
1. Buka [Google Takeout](https://takeout.google.com) -> klik **Deselect all** -> centang **Saved** saja -> Export.
2. Ekstrak ZIP-nya, cari file CSV list Jogja kamu (misal `Jogja.csv`).
3. Jalankan:
   ```bash
   node scripts/import-takeout.mjs /path/to/Jogja.csv --status=wishlist
   ```
   (Gunakan `--status=visited` kalau list tersebut berisi tempat yang sudah pernah dikunjungi.)

## 3. Deploy ke Cloudflare (Gratis)

```bash
# Login Cloudflare
npx wrangler login

# Buat database D1
npx wrangler d1 create jogja-spots-db
# -> Copy database_id ke wrangler.toml dan uncomment blok [[d1_databases]]

# Buat tabel & masukkan data awal
npm run cf:db:init
npm run cf:db:seed

# Deploy website + API + Telegram Webhook dalam 1 Worker
npm run cf:deploy
```

## 4. Sambungkan Telegram Bot (Biar Nambah Tempat Tinggal Chat)

1. Chat [@BotFather](https://t.me/BotFather) di Telegram -> `/newbot` -> dapatkan `TELEGRAM_BOT_TOKEN`.
2. Chat [@userinfobot](https://t.me/userinfobot) -> catat `Id` kamu (`TELEGRAM_ALLOWED_CHAT_ID`) biar cuma kamu yang bisa nambah/hapus data.
3. Simpan secret ke Cloudflare:
   ```bash
   npx wrangler secret put TELEGRAM_BOT_TOKEN
   npx wrangler secret put TELEGRAM_ALLOWED_CHAT_ID
   ```
4. Daftarkan webhook Telegram ke URL Worker kamu:
   ```bash
   curl "https://api.telegram.org/bot<TOKEN_KAMU>/setWebhook?url=https://<NAMA-WORKER>.workers.dev/api/telegram-webhook"
   ```

Sekarang tinggal kirim link Google Maps + catatan santai ke bot Telegram kamu, otomatis masuk ke website!
