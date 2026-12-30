# ARCHITECTURE DECISIONS (DECISIONS.md)

## ADR-001: Node.js + TypeScript + Express + Vite (No JVM)
Google AI Studio muhitiga to‘liq mosligi uchun yagona full-stack `server.ts` (Express + Vite middlewares) tanlandi.

## ADR-002: Google Drive OAuth Scope (`drive.file`)
Eng kam huquq prinsipi (least privilege) bo‘yicha `https://www.googleapis.com/auth/drive.file` tanlandi. Bu ilova yaratgan `AD_PLATFORM` papkasi, `db.json`, media va zaxira nusxalarini boshqarish uchun yetarli va xavfsiz.

## ADR-003: In-Memory OAuth Token Cache
Brauzer tomonida Google OAuth access token hech qachon `localStorage` yoki `sessionStorage` ga yozilmaydi; faqat JS xotirasida saqlanadi va serverga `Authorization: Bearer` header orqali yuboriladi.

## ADR-004: Google Drive JSON Optimistik Konkurentlik
Google Drive ACID transaksiya bermagani sababli soxta transaksiya da’vosi qilinmadi. Buning o‘rniga:
1. Per-process async mutex queue
2. `revision` + `modifiedTime` + `md5Checksum` optimistik tekshiruv (409 Conflict)
3. Bounded retry (maks. 3 urinish)
4. Zod sxema validatsiyasi
5. `Idempotency-Key` ro‘yxati

## ADR-005: Destruktiv/O‘zgartiruvchi Amallar Uchun Tasdiqlash Modali
`AD_PLATFORM` yaratish, source code sinxronizatsiyasi, `db.json` ga yozish, yozuv o‘chirish va backup tiklash amallaridan oldin har doim maxsus tasdiqlash modali ko‘rsatiladi.

## ADR-006: Admin Panel Orqali Platforma Sozlamalarini Boshqarish
Telegram bot tokenlari, webhook secretlar, ruxsat etilgan Telegram IDlar, WebApp URLlar, asosiy Google Drive papka nomi va qo‘shimcha admin emaillar **Super Admin Panel** orqali boshqariladi. Maxfiy kalitlar `GET` javoblarida brauzerga qaytarilmaydi (faqat oxirgi 4 belgi ko‘rsatiladi) va `audit_logs` da faqat o‘zgartirilgan kalit nomlari yoziladi.

## ADR-007: DB-Only Runtime Konfiguratsiya (No `.env`)
`.env` fayllari va `dotenv` butunlay o‘chirildi. Barcha bot tokenlari, webhook secretlar, custom env o‘zgaruvchilar va bot xabar shablonlari (`{f}`, `{l}`, `{fl}`) `database/*.json` hamda Firestore (`private_runtime_config`, `private_bot_templates`) da saqlanadi.

## ADR-008: Barcha Telegram Bot Tugmalari Uchun Faqat Inline `web_app` (`ADP-TELEGRAM-WEBAPP-ALL-BUTTONS`)
Persistent `ReplyKeyboardMarkup` ichidagi `web_app` tugmalari ayrim Telegram klientlarida `initData` uzatmasligi sababli, Customer Bot va Client Admin Bot navigatsiyasi to‘liq `Inline Keyboard web_app` + `setChatMenuButton` formatiga o‘tkazildi. Eski Reply Keyboard lar `{ remove_keyboard: true }` bilan tozalanadi. `initData` tekshiruvida HMAC-SHA-256, `auth_date` (eskirgan va kelajakdagi qiymatlar rad etiladi) va `user.id` == URL `chatId` mosligi majburiy tekshiriladi.
