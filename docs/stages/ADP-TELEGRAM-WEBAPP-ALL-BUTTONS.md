# STAGE REPORT: `ADP-TELEGRAM-WEBAPP-ALL-BUTTONS`

## Maqsad
AD Platform loyihasidagi barcha Telegram botlarning navigatsiya tugmalarini to‘liq **Telegram WebApp (Mini App)** formatiga o‘tkazish (`Inline Keyboard web_app` + `setChatMenuButton`), eski persistent `ReplyKeyboardMarkup` menyularini olib tashlash va `initData` HMAC-SHA-256 autentifikatsiyasini kuchaytirish.

## O‘zgartirilgan botlar va tugmalar

### 1. Customer Bot (`/telegram-bots/customer-bot/`)
- **Olib tashlandi**: Doimiy 5 tugmali `ReplyKeyboardMarkup` (`Reklama kabineti`, `Mening e'lonlarim`, `Hamyon`, `Qo'llab-quvvatlash`, `Yordam`).
- **Qo‘shildi**: `{ remove_keyboard: true }` (`/start` va eski tugma bosilganda mijoz Telegram klientidan eski klaviaturani tozalaydi).
- **Yangi Inline `web_app` tugmalari**:
  - `Reklama kabinetini ochish` → `/customer/{chatId}`
  - `E’lonlar` → `/customer/{chatId}?tab=ads`
  - `Yangi e’lon` → `/customer/{chatId}?tab=create`
  - `Hamyon` → `/customer/{chatId}?tab=wallet`
  - `Profil` → `/customer/{chatId}?tab=profile`
- **Chat Menu Button**: `/start` da `setChatMenuButton` orqali `/customer/{chatId}` ga sozlanadi.
- **Eski `callback_query`**: Xavfsiz `answerCallbackQuery` bilan javob berilib, foydalanuvchi WebApp tugmasiga yo‘naltiriladi.
- **Shablonlar**: Barcha xabarlar Super Admin `botTemplatesService` (`{f}`, `{l}`, `{fl}`, `{u}`, `{id}`) orqali chiqariladi.

### 2. Client Admin Bot (`/telegram-bots/admin-bot/`)
- **Olib tashlandi**: Doimiy 4 tugmali `ReplyKeyboardMarkup` (`Admin panel`, `Tizim holati`, `Mening profilim`, `Mening ID`).
- **Qo‘shildi**: `{ remove_keyboard: true }` (`/start`, `/admin`, `/id`, ruxsatsiz kirish va eski tugma javoblarida).
- **Yangi Inline `web_app` tugmalari** (faqat Super Admin tasdiqlagan allowlist ichidagi adminlar uchun):
  - `Admin panelni ochish` → `/admin/{chatId}/dashboard`
  - `E’lonlar` → `/admin/{chatId}/ads`
  - `Moderatsiya` → `/admin/{chatId}/moderation`
  - `Mijozlar` → `/admin/{chatId}/customers`
  - `Moliya` → `/admin/{chatId}/finance`
- **17 ta menyu**: Mavjud Client Admin Panel ichidagi barcha 17 ta mobil menyu to‘liq saqlandi.
- **Chat Menu Button**: `/start` va `/admin` da `setChatMenuButton` orqali `/admin/{chatId}/dashboard` ga sozlanadi.
- **`/id` komandasi**: Allowlistdan oldin ham o‘z Telegram Chat ID sini bilish uchun saqlandi.
- **Eski `callback_query`**: Allowlist tekshiruvidan so‘ng WebApp tugmasiga yo‘naltiriladi; ruxsatsiz foydalanuvchilar rad etiladi.

### 3. Super Admin Bot (`/backend/services/super-admin-auth.service.ts`)
- Bir martalik kalit (OTP) Telegram orqali yuborilganda, ommaviy HTTPS URL mavjud bo‘lsa:
  - `setChatMenuButton` → `/super-admin` ga sozlanadi.
  - Inline `web_app` tugma: `Super Admin panelni ochish` → `/super-admin` (URL ichida OTP yoki token uzatilmaydi).
- **Xavfsizlik**: `/super-admin` ni WebApp orqali ochish **Google Authentication + OTP** bosqichlarini chetlab o‘tmaydi.

## WebApp `initData` autentifikatsiyasi va SDK sinxronizatsiyasi

- **`backend/services/telegram-auth.service.ts`**:
  - HMAC-SHA-256 imzosi (`WebAppData`) `crypto.timingSafeEqual` bilan tekshiriladi.
  - `auth_date` eskirganligi (`maxAgeSeconds = 86400`) VA kelajak sanasi (`> now + 300s`) rad etiladi.
  - `user.id` faqat musbat `Number.isSafeInteger` bo‘lishi talab qilinadi.
- **`backend/api/routes/auth.routes.ts`**:
  - `POST /api/auth/telegram/verify` da `bot` turi qat’iy (`customer` | `admin`) tekshiriladi.
  - `expectedChatId` yuborilganda `verified.user.id === expectedChatId` mosligi majburiy (`403` rad etish).
  - Xom `initData` hech qachon loglarga yozilmaydi va URL ga qo‘shilmaydi.
- **`backend/api/routes/admin.routes.ts`**:
  - `POST /api/admin/access/check-chat-id` da `initData` (body yoki `x-telegram-init-data` header) mavjud bo‘lganda `ADMIN_BOT_TOKEN` bilan HMAC tekshiruvi va `verified.user.id === chatId` mosligi tekshiriladi.
  - *Murosaga olingan holat*: Brauzerdan `initData` siz to‘g‘ridan-to‘g‘ri `/admin/{chatId}` ochish (avvalgi foydalanuvchi talabi) allowlist tekshiruvi bilan ishlaydi, lekin Telegram WebApp ichidan kelgan barcha so‘rovlarda `initData` yuboriladi va qat’iy tekshiriladi.
- **`backend/api/routes/client-admin.routes.ts`**:
  - `requireClientAdminAuth` da `x-telegram-init-data` mavjud bo‘lganda `ADMIN_BOT_TOKEN` bilan HMAC va `verified.user.id === x-admin-chat-id` mosligi tekshiriladi.
- **`src/App.tsx`**:
  - `/customer` da `initData` tekshiruvi muvaffaqiyatsiz bo‘lsa, fallback/bypass olib tashlandi — foydalanuvchi bloklanadi va aniq o‘zbekcha xabar ko‘rsatiladi.
  - `/admin/{chatId}` da `waitForTelegramInitData()` kutib, `initData` mavjud bo‘lsa serverga yuboriladi.
- **`src/shared/lib/telegram-webapp.ts`**, **`theme.tsx`**, **`CustomerApp.tsx`**, **`AdminApp.tsx`**:
  - `themeParams` CSS o‘zgaruvchilari (`--tg-*`), `safeAreaInset`, `contentSafeAreaInset`, `viewportHeight`, `viewportStableHeight`, `themeChanged`, `BackButton`, `HapticFeedback` to‘liq sinxronlandi.
  - `CustomerApp.tsx` `?tab=` query parametrini qo‘llab-quvvatlaydi (`ads`, `create`, `wallet`, `profile`).

## Test natijalari (Avtomatlashtirilgan — PASSED)
- `compile_applet` (Vite build): **PASSED**
- `lint_applet` (`tsc --noEmit`): **PASSED**
- Sintetik `initData` birlik testi: yaroqli imzo qabul qilindi; buzilgan hash, eskirgan `auth_date` va kelajakdagi `auth_date` rad etildi (**PASSED**).
- Klaviatura tuzilmasi testi: Customer Bot va Admin Bot faqat `{ remove_keyboard: true }` va 5 tadan Inline `web_app` tugma qaytaradi (**PASSED**).
- `POST /api/webhooks/customer-bot` va `admin-bot` (noto‘g‘ri secret): **401** (**PASSED**).
- `POST /api/admin/access/check-chat-id` (ruxsat etilgan `7882316826`): **200**, (ruxsat etilmagan `1111111111`): **403**, (soxta `initData`): **401** (**PASSED**).
- `POST /api/auth/telegram/verify` (noto‘g‘ri `bot` turi): **400** (**PASSED**).
- `GET /api/super-admin/auth/status` (autentifikatsiyasiz): **401** (**PASSED**).
- `GET /api/admin/panel/me` (soxta `x-telegram-init-data`): **401** (**PASSED**).

## Kutilayotgan qo‘lda tekshirish (Manual Device Tests — PENDING)
- Android Telegram ilovasida Customer Bot `/start` → eski Reply Keyboard o‘chishi, barcha 5 ta Inline `web_app` tugma ochilishi va `initData` tasdiqlanishi.
- iPhone (iOS) Telegram ilovasida Admin Bot `/start` → eski Reply Keyboard o‘chishi, 5 ta Inline `web_app` tugma va 17 ta mobil menyu ishlashi.
- Ruxsat etilmagan akkaunt bilan Admin Bot `/start` → rad etish xabari va `/id` ishlashi.
- Super Admin Bot OTP xabaridagi tugma `/super-admin` ni ochib, Google Auth + OTP talab qilishi.

## Keyingi tavsiya etilgan vazifalar
1. Loyihani **Publish** qilib, har uchala botda `/start` yuborish va eski Reply Keyboard yo‘qolganini jonli tasdiqlash.
2. Client Admin panelini to‘liq Telegram `initData` majburiy rejimiga o‘tkazish (agar brauzerdan to‘g‘ridan-to‘g‘ri `/admin/{chatId}` kirish endi kerak bo‘lmasa).
3. Hamyon API (`PAYMENTS`) to‘lov oqimlarini jonli kalitlar bilan sinovdan o‘tkazish.
