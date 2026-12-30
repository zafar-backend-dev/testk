import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Copy,
  ExternalLink,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { apiRequest, formatDateTime, formatMoney } from '../../../shared/lib/api-client';
import { listCollectionDocs } from '../../../shared/lib/firestore-db';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  SuccessBanner,
} from '../../../shared/components/StateViews';

export interface TelegramProfileSummary {
  chatId: number;
  foundOnTelegram: boolean;
  botSource: 'super_admin' | 'admin' | 'customer' | null;
  type: string;
  firstName: string | null;
  lastName: string | null;
  username: string | null;
  title: string | null;
  bio: string | null;
  languageCode: string | null;
  lastSeenAt: string | null;
  hasPhoto: boolean;
  avatarUrl: string | null;
  error: string | null;
}

interface AllowedChatIdEntry {
  chatId: number;
  role: 'super_admin' | 'admin';
  profile: TelegramProfileSummary;
}

interface AllowedChatIdsResponse {
  superAdminId: number | null;
  adminIds: number[];
  entries: AllowedChatIdEntry[];
}

interface LookupResult {
  chatId: number;
  allowed: boolean;
  role: 'super_admin' | 'admin' | null;
  profile: TelegramProfileSummary;
  firestore: {
    user: Record<string, unknown> | null;
    wallets: Array<Record<string, unknown>>;
    advertisements: Array<Record<string, unknown>>;
    transactions: Array<Record<string, unknown>>;
    payments: Array<Record<string, unknown>>;
  };
}

function displayName(p: TelegramProfileSummary): string {
  const full = [p.firstName, p.lastName].filter(Boolean).join(' ').trim();
  return full || p.title || `ID ${p.chatId}`;
}

export function SuperAdminChatIds({
  onUnauthorized,
}: {
  onUnauthorized: () => void;
}) {
  const [data, setData] = useState<AllowedChatIdsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [newChatId, setNewChatId] = useState('');
  const [pendingRemove, setPendingRemove] = useState<number | null>(null);
  const [lookupInput, setLookupInput] = useState('');
  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookup, setLookup] = useState<LookupResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadAllowed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<AllowedChatIdsResponse>('/api/admin/allowed-chat-ids', {
        onUnauthorized,
      });
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Ruxsat etilgan Chat ID larni yuklashda xatolik.',
      );
    } finally {
      setLoading(false);
    }
  }, [onUnauthorized]);

  useEffect(() => {
    void loadAllowed();
  }, [loadAllowed]);

  const inspectChatId = useCallback(
    async (rawChatId: string | number) => {
      const cleaned = String(rawChatId).trim();
      if (!/^\d{5,20}$/.test(cleaned)) {
        setError('Chat ID faqat 5–20 ta raqamdan iborat bo‘lishi kerak.');
        return;
      }
      setLookupInput(cleaned);
      setLookupLoading(true);
      setError(null);
      try {
        const [tgRes, users, wallets, ads, txns, payments] = await Promise.all([
          apiRequest<{
            chatId: number;
            allowed: boolean;
            role: 'super_admin' | 'admin' | null;
            profile: TelegramProfileSummary;
          }>(`/api/admin/telegram-user/${cleaned}`, { onUnauthorized }),
          listCollectionDocs('users', 200).catch(() => []),
          listCollectionDocs('wallets', 200).catch(() => []),
          listCollectionDocs('advertisements', 200).catch(() => []),
          listCollectionDocs('transactions', 200).catch(() => []),
          listCollectionDocs('payments', 200).catch(() => []),
        ]);

        const matchedUser =
          users.find(
            (u) =>
              String(u.telegramId ?? '') === cleaned ||
              String(u.chatId ?? '') === cleaned ||
              String(u.id ?? '') === `tg_${cleaned}`,
          ) ?? null;
        const userIdCandidates = new Set<string>([`tg_${cleaned}`, cleaned]);
        if (matchedUser?.id) userIdCandidates.add(String(matchedUser.id));

        const matchesOwner = (row: Record<string, unknown>) =>
          userIdCandidates.has(String(row.ownerId ?? '')) ||
          userIdCandidates.has(String(row.userId ?? '')) ||
          String(row.telegramId ?? '') === cleaned ||
          String(row.chatId ?? '') === cleaned;

        setLookup({
          ...tgRes,
          firestore: {
            user: matchedUser,
            wallets: wallets.filter(matchesOwner),
            advertisements: ads.filter(matchesOwner),
            transactions: txns.filter(matchesOwner),
            payments: payments.filter(matchesOwner),
          },
        });
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : 'Foydalanuvchi ma’lumotlarini yuklashda xatolik.',
        );
      } finally {
        setLookupLoading(false);
      }
    },
    [onUnauthorized],
  );

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    const cleaned = newChatId.trim();
    if (!/^\d{5,20}$/.test(cleaned)) {
      setError('Chat ID faqat 5–20 ta raqamdan iborat bo‘lishi kerak.');
      return;
    }
    const idNum = Number(cleaned);
    const currentIds = data?.adminIds ?? [];
    if (currentIds.includes(idNum)) {
      setError('Bu Chat ID allaqachon ro‘yxatda mavjud.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const nextList = [...currentIds, idNum].join(',');
      await apiRequest('/api/admin/runtime-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          updates: { 'telegram.adminAllowedTelegramIds': nextList },
        }),
        onUnauthorized,
      });
      setNewChatId('');
      setSuccess(`Chat ID ${cleaned} ruxsat etilgan adminlar ro‘yxatiga qo‘shildi.`);
      await loadAllowed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat ID qo‘shishda xatolik.');
    } finally {
      setSaving(false);
    }
  };

  const confirmRemove = async () => {
    if (!pendingRemove) return;
    setSaving(true);
    setError(null);
    try {
      const nextIds = (data?.adminIds ?? []).filter((id) => id !== pendingRemove);
      await apiRequest('/api/admin/runtime-settings', {
        method: 'PATCH',
        body: JSON.stringify({
          updates: {
            'telegram.adminAllowedTelegramIds': nextIds.length > 0 ? nextIds.join(',') : null,
          },
        }),
        onUnauthorized,
      });
      setSuccess(`Chat ID ${pendingRemove} adminlar ro‘yxatidan olib tashlandi.`);
      setPendingRemove(null);
      await loadAllowed();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Chat ID ni o‘chirishda xatolik.');
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async (chatId: number) => {
    const url = `${window.location.origin}/admin/${chatId}`;
    try {
      await navigator.clipboard.writeText(url);
      setSuccess(`Admin havolasi nusxalandi: ${url}`);
    } catch {
      // Clipboard blocked
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
            Ruxsat etilgan Admin Chat ID lar
          </h2>
          <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">
            Faqat shu ro‘yxatdagi Telegram Chat ID lar <span className="font-mono">/admin/&#123;chatId&#125;</span> sahifasiga kira oladi
          </p>
        </div>
        <button
          type="button"
          onClick={loadAllowed}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-auto"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Yangilash
        </button>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadAllowed} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <form
        onSubmit={handleAdd}
        className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
      >
        <input
          type="text"
          inputMode="numeric"
          value={newChatId}
          onChange={(e) => setNewChatId(e.target.value)}
          placeholder="Yangi Admin Telegram Chat ID (masalan: 123456789)"
          className="flex-1 h-10 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-500/30"
        />
        <button
          type="submit"
          disabled={saving || !newChatId.trim()}
          className="h-10 px-4 inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-sm font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          Qo‘shish
        </button>
      </form>

      {loading ? (
        <LoadingRows count={3} />
      ) : !data || data.entries.length === 0 ? (
        <EmptyState
          title="Ruxsat etilgan Chat ID lar topilmadi"
          description="Yuqoridagi forma orqali admin Telegram Chat ID raqamini qo‘shing."
        />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {data.entries.map(({ chatId, role, profile }) => {
            const adminPath = `/admin/${chatId}`;
            return (
              <article
                key={chatId}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex items-start gap-3.5">
                  {profile.avatarUrl ? (
                    <img
                      src={profile.avatarUrl}
                      alt={displayName(profile)}
                      className="w-12 h-12 rounded-xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
                      <UserCheck className="w-5 h-5" />
                    </div>
                  )}

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {displayName(profile)}
                      </h3>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md ${
                          role === 'super_admin'
                            ? 'bg-amber-50 dark:bg-amber-950/50 text-amber-700 dark:text-amber-300'
                            : 'bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        {role === 'super_admin' ? 'Super Admin' : 'Admin'}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-500">
                      ID: {chatId}
                      {profile.username ? ` · @${profile.username}` : ''}
                    </p>
                    {profile.bio && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {profile.bio}
                      </p>
                    )}
                    {!profile.foundOnTelegram && profile.error && (
                      <p className="text-[11px] text-amber-600 dark:text-amber-400">
                        Telegram profili olinmadi: {profile.error}
                      </p>
                    )}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void inspectChatId(chatId)}
                      className="px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-medium hover:opacity-90"
                    >
                      Barcha ma’lumotlar
                    </button>
                    <button
                      type="button"
                      onClick={() => void copyLink(chatId)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      Havola
                    </button>
                    <a
                      href={adminPath}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Ochish
                    </a>
                  </div>

                  {role === 'admin' && (
                    <button
                      type="button"
                      onClick={() => setPendingRemove(chatId)}
                      title="O‘chirish"
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Full user lookup by Chat ID */}
      <section className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5">
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Chat ID bo‘yicha foydalanuvchi ma’lumotlari
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Istalgan Telegram Chat ID raqamini kiriting — Telegram profili va Firestore yozuvlari bir joyda ko‘rsatiladi
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void inspectChatId(lookupInput);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              inputMode="numeric"
              value={lookupInput}
              onChange={(e) => setLookupInput(e.target.value)}
              placeholder="Masalan: 7882316826"
              className="w-full h-10 pl-10 pr-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <button
            type="submit"
            disabled={lookupLoading}
            className="h-10 px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium whitespace-nowrap disabled:opacity-50"
          >
            {lookupLoading ? 'Yuklanmoqda…' : 'Ko‘rish'}
          </button>
        </form>

        {lookupLoading && <LoadingRows count={3} />}

        {lookup && !lookupLoading && (
          <div className="space-y-5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row items-start gap-4">
              {lookup.profile.avatarUrl ? (
                <img
                  src={lookup.profile.avatarUrl}
                  alt={displayName(lookup.profile)}
                  className="w-16 h-16 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-2xl bg-slate-100 dark:bg-slate-800 text-slate-500 flex items-center justify-center shrink-0">
                  <UserCheck className="w-7 h-7" />
                </div>
              )}

              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-3 text-xs flex-1 w-full">
                <div>
                  <dt className="text-slate-500">To‘liq ism</dt>
                  <dd className="font-semibold text-slate-900 dark:text-slate-100">
                    {displayName(lookup.profile)}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Telegram Chat ID</dt>
                  <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {lookup.chatId}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Username</dt>
                  <dd className="font-mono text-slate-800 dark:text-slate-200">
                    {lookup.profile.username ? `@${lookup.profile.username}` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Admin ruxsati</dt>
                  <dd
                    className={`font-semibold ${
                      lookup.allowed
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-red-600 dark:text-red-400'
                    }`}
                  >
                    {lookup.allowed
                      ? lookup.role === 'super_admin'
                        ? 'Ruxsat berilgan (Super Admin)'
                        : 'Ruxsat berilgan (Admin)'
                      : 'Ruxsat berilmagan'}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Hisob turi / Til</dt>
                  <dd className="text-slate-800 dark:text-slate-200">
                    {lookup.profile.type}
                    {lookup.profile.languageCode ? ` · ${lookup.profile.languageCode}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Ma’lumot manbasi</dt>
                  <dd className="font-mono text-slate-700 dark:text-slate-300">
                    {lookup.profile.botSource ?? 'topilmadi'}
                  </dd>
                </div>
                {lookup.profile.bio && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-slate-500">Bio / Tavsif</dt>
                    <dd className="text-slate-800 dark:text-slate-200">{lookup.profile.bio}</dd>
                  </div>
                )}
              </dl>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">E’lonlar</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {lookup.firestore.advertisements.length}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Hamyonlar</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {lookup.firestore.wallets.length}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">Tranzaksiyalar</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {lookup.firestore.transactions.length}
                </p>
              </div>
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-3">
                <p className="text-slate-500">To‘lovlar</p>
                <p className="mt-1 text-lg font-semibold tabular-nums">
                  {lookup.firestore.payments.length}
                </p>
              </div>
            </div>

            {lookup.firestore.user && (
              <div className="rounded-lg bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 p-4 text-xs space-y-1">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Firestore foydalanuvchi yozuvi
                </p>
                <p className="text-slate-600 dark:text-slate-400 font-mono break-all">
                  ID: {String(lookup.firestore.user.id)} · Holat:{' '}
                  {String(lookup.firestore.user.status ?? 'active')} · Sana:{' '}
                  {formatDateTime(String(lookup.firestore.user.createdAt ?? ''))}
                </p>
              </div>
            )}

            {lookup.firestore.advertisements.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Foydalanuvchi e’lonlari
                </p>
                <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-lg border border-slate-200 dark:border-slate-800 text-xs">
                  {lookup.firestore.advertisements.map((ad) => (
                    <div
                      key={String(ad.id)}
                      className="px-4 py-2.5 flex items-center justify-between gap-3"
                    >
                      <span className="truncate font-medium text-slate-900 dark:text-slate-100">
                        {String(ad.title ?? ad.id)}
                      </span>
                      <span className="tabular-nums text-slate-500 whitespace-nowrap">
                        {formatMoney(
                          Number(ad.budgetAmount ?? ad.priceAmount ?? 0),
                          String(ad.currency ?? 'UZS'),
                        )}{' '}
                        · {String(ad.status ?? 'draft')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <ConfirmModal
        open={pendingRemove !== null}
        title="Admin Chat ID ni o‘chirish"
        description={
          pendingRemove
            ? `${pendingRemove} raqami ruxsat etilgan adminlar ro‘yxatidan olib tashlanadi va /admin/${pendingRemove} sahifasiga kira olmaydi.`
            : ''
        }
        confirmLabel="O‘chirish"
        destructive
        busy={saving}
        onConfirm={confirmRemove}
        onCancel={() => setPendingRemove(null)}
      />
    </div>
  );
}
