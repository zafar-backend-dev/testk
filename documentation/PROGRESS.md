# PROGRESS

## Phase 1 — Project Foundation (Yakunlandi)
- [x] Loyiha arxitekturasi va barcha modul papkalari yaratildi (`backend/`, `telegram-bots/`, `src/frontend/customer/`, `src/frontend/admin/`, `src/shared/`, `database/`, `documentation/`).
- [x] Google Drive OAuth ruxsati (`https://www.googleapis.com/auth/drive.file`) sozlandi.
- [x] `GoogleDriveService` — haqiqiy Drive REST API v3 bilan ishlash (papka yaratish, tekshirish, multipart yuklash, o‘qish, ro‘yxatlash).
- [x] `DatabaseRepository` — 17 ta kolleksiya, async mutex, optimistik `revision`/`modifiedTime`/`md5Checksum` tekshiruvi, Zod validatsiyasi, `Idempotency-Key`.
- [x] `BackupService` — `backups/daily` va `backups/weekly` yaratish, ro‘yxatlash, safety-snapshot bilan tiklash.
- [x] `SourceSyncService` — manba kodlarini xavfsiz path confinement bilan Google Drive `AD_PLATFORM` papkalariga sinxronlash.
- [x] Telegram `initData` HMAC-SHA256 tekshiruvi va timing-safe Webhook secret tekshiruvi.
- [x] Ikkita mustaqil Telegram bot moduli (`customer-bot` va `admin-bot`).
- [x] Mustaqil Customer WebApp (mobile-first, Telegram safe-area, Light/Dark theme).
- [x] Mustaqil Admin WebApp (sidebar SaaS panel, Drive, DB Explorer, Backups, Media, Bots, Security/Audit).
- [x] Barcha 5 ta loyiha hujjati tayyorlandi.

## Kutilayotgan tashqi konfiguratsiya (foydalanuvchi tomonidan)
- `CUSTOMER_BOT_TOKEN`
- `ADMIN_BOT_TOKEN`
- `CUSTOMER_BOT_WEBHOOK_SECRET`
- `ADMIN_BOT_WEBHOOK_SECRET`
- `ADMIN_ALLOWED_TELEGRAM_IDS`

## Yangilanish — Admin Panel Sozlamalari
- [x] `.env.example` faqat platforma boshqaradigan `GEMINI_API_KEY` va `APP_URL` ga qisqartirildi.
- [x] **Admin WebApp → Sozlamalar** bo‘limi qo‘shildi: bot tokenlari, webhook secret (yaratish tugmasi bilan), WebApp URLlar, admin Telegram IDlar, Drive papka nomi va admin emaillar.
- [x] Real Telegram `getMe`/`getWebhookInfo` tekshiruvi va bir tugma bilan `setWebhook` o‘rnatish qo‘shildi.

## Yangilanish — DB-Only Config, 17-Menyuli Client Admin & `ADP-TELEGRAM-WEBAPP-ALL-BUTTONS`
- [x] `.env` / `dotenv` o‘chirildi; barcha runtime o‘zgaruvchilar va bot xabar shablonlari (`{f}`, `{l}`, `{fl}`) DB/Firestore orqali boshqariladi.
- [x] Mobile-first 17 menyuli Client Admin Panel (`/admin/{chatId}`) va RBAC to‘liq ishga tushirildi.
- [x] Customer Bot va Client Admin Bot persistent `ReplyKeyboardMarkup` menyulari olib tashlandi; o‘rniga `{ remove_keyboard: true }`, `setChatMenuButton` va Inline `web_app` tugmalari joriy etildi.
- [x] Super Admin OTP xabariga `/super-admin` ni ochuvchi Inline `web_app` tugma qo‘shildi (Google Auth + OTP chetlab o‘tilmaydi).
- [x] `initData` HMAC-SHA-256 tekshiruvi kelajak `auth_date` rad etishi, `user.id` safe-integer tekshiruvi va `expectedChatId` / `x-admin-chat-id` moslik nazorati bilan kuchaytirildi.
- [x] `CustomerApp` (`?tab=`) va `AdminApp` da `themeParams`, `safeAreaInset`, `viewportHeight`, `BackButton` va `HapticFeedback` sinxronlandi.
- [ ] Real Android / iPhone Telegram WebView qurilmalarida jonli sinov (Publish + `/start` dan keyin foydalanuvchi tomonidan bajariladi).
