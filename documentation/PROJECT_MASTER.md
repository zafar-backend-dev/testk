# AD PLATFORM — PROJECT MASTER

## Loyiha maqsadi
Telegram reklama va e’lonlarni boshqarish uchun professional, kengaytiriladigan, Firebase Firestore va Telegram `file_id` media omboriga asoslangan SaaS platforma.

## Texnologiyalar
- **Frontend**: React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide React, Telegram Mini Apps SDK
- **Backend**: Node.js, TypeScript, Express.js, Zod 4, Multer, REST API
- **Telegram**: Telegram Bot API, Webhook (`X-Telegram-Bot-Api-Secret-Token`), Inline `web_app` + `setChatMenuButton`, `initData` HMAC-SHA-256 tekshiruvi
- **Database & Storage**: Firebase Firestore (`private_runtime_config`, `private_bot_templates` va boshqalar), Telegram `file_id` yopiq kanal ombori, local persistent JSON store (`database/client-admin-data.json`, `database/runtime-settings.json`, `database/bot-templates.json`)
- **Konfiguratsiya**: `.env` / `dotenv` o‘chirilgan; barcha runtime sozlamalar Super Admin panelidan DB/Firestore orqali boshqariladi.

## Uchta bot va uchta mustaqil WebApp panel
1. **Customer Bot** (`telegram-bots/customer-bot/`) → **Customer WebApp** (`/customer/{chatId}`, tablar: Asosiy, E’lonlar, Yaratish, Hamyon, Profil)
2. **Client Admin Bot** (`telegram-bots/admin-bot/`) → **Client Admin Panel** (`/admin/{chatId}`, 17 ta mobil menyu, allowlist + RBAC)
3. **Super Admin Bot** (`backend/services/super-admin-auth.service.ts`) → **Super Admin Panel** (`/super-admin`, Google Auth + bir martalik OTP)

## Muhim cheklovlar
- Barcha Telegram bot tugmalari `Inline Keyboard web_app` + `setChatMenuButton` formatiga o‘tkazilgan; persistent `ReplyKeyboardMarkup` ishlatilmaydi.
- To‘lov provayderi sifatida faqat Hamyon API qo‘llab-quvvatlanadi.
