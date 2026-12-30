# ROADMAP

## Phase 1 — Project Foundation (Hozirgi bosqich)
Arxitektura, Google Drive `AD_PLATFORM` integratsiyasi, `DatabaseRepository`, RBAC, ikkita bot moduli, mustaqil Customer va Admin WebApp asoslari, hujjatlar.

## Phase 2 — Advertisements, Categories, Templates & Channels
- Admin paneldan kategoriya, shablon, kanal va tarif rejalarini to‘liq CRUD boshqarish
- Customer WebApp’da kanal tanlash, narx kalkulyatori va moderatsiyaga yuborish
- Admin Bot orqali e’lonlarni tasdiqlash/rad etish bildirishnomalari

## Phase 3 — Wallets, Payments & Idempotent Checkout
- To‘lov provayderi sifatida faqat **Hamyon API** integratsiyasi
- `payments`, `payment_attempts`, `wallets`, `transactions` oqimlari
- Qayta so‘rovlardan himoyalangan idempotent to‘lov qayta ishlash

## Phase 4 — Scheduled Publishing, WebApp Migration & Analytics
- [x] Barcha bot tugmalari Telegram WebApp formatiga o‘tkazildi (`ADP-TELEGRAM-WEBAPP-ALL-BUTTONS`)
- Tasdiqlangan e’lonlarni Telegram kanallarga rejalashtirilgan joylash
- Kanal bo‘yicha statistika va mijoz bildirishnomalari
- Kunlik/haftalik avtomatik zaxira nusxa jadvali
