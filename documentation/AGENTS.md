# AGENTS GUIDE (AGENTS.md)

## Loyiha bilan ishlash qoidalari
1. **Hech qachon maxfiy kalitlarni kodga yozmang**: `.env` va `process.env` runtime config uchun ishlatilmaydi — barcha tokenlar va kalitlar faqat DB/Firestore (`runtime-config-store.service.ts` / `env.service.ts`) orqali olinadi.
2. **Soxta ma’lumot yaratmang**: UI da mock/fake foydalanuvchilar, reklama raqamlari yoki soxta API javoblarini ko‘rsatmang.
3. **DatabaseRepository / Store orqali yozing**: Ma’lumot fayllarini to‘g‘ridan-to‘g‘ri emas, tegishli service/repository qatlami orqali o‘zgartiring (validatsiya + audit).
4. **Customer va Admin chegaralarini saqlang**: `src/frontend/customer`, `src/frontend/admin` va `src/frontend/super-admin` bir-biridan mustaqil qolishi kerak; umumiy kodlar `src/shared/` ichida joylashadi.
5. **Hujjatlarni yangilang**: Har bir bosqich yoki arxitektura o‘zgarishidan keyin `PROJECT_MASTER.md`, `PROGRESS.md`, `DECISIONS.md` va `docs/stages/` fayllarini yangilang.
6. **Xavfsizlik & WebApp**: Barcha Telegram bot tugmalari faqat `Inline Keyboard web_app` + `setChatMenuButton` bo‘lsin (`ReplyKeyboardMarkup` qo‘shmang). Xom `initData` ni loglamang va URL ga qo‘shmang.
