import { useCallback, useEffect, useState } from 'react';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';
import { clientAdminRequest, type ClientAdminApiCtx } from '../lib/client-admin-api';
import {
  FilterStrip,
  PageHeader,
  SkeletonCards,
  TextAreaField,
  TextField,
  ToggleRow,
} from '../components/mobile/MobileUI';

interface SettingsState {
  profile: { displayName: string; phone: string; note: string };
  interface: { compactCards: boolean; defaultPageSize: number; defaultLanding: string };
  notifications: {
    newAd: boolean;
    newCustomer: boolean;
    newPayment: boolean;
    publishError: boolean;
    supportTicket: boolean;
  };
  ads: { defaultCurrency: 'UZS' | 'USD'; defaultDurationDays: number; requireMedia: boolean; allowLinks: boolean };
  moderation: { autoSpamCheck: boolean; checkDuplicates: boolean; maxLinksPerAd: number; blockedWords: string[] };
  publishing: { preventDuplicatePublish: boolean; autoRetryFailed: boolean; defaultButtonLabel: string };
  locale: {
    currency: 'UZS' | 'USD';
    timezone: string;
    dateFormat: 'dd.MM.yyyy' | 'yyyy-MM-dd' | 'dd/MM/yyyy';
    timeFormat: '24h' | '12h';
  };
}

type SettingsTab = 'profile' | 'interface' | 'notifications' | 'ads' | 'moderation' | 'publishing' | 'locale';

export function SettingsPage({ ctx }: { ctx: ClientAdminApiCtx }) {
  const [tab, setTab] = useState<SettingsTab>('profile');
  const [settings, setSettings] = useState<SettingsState | null>(null);
  const [blockedWordsRaw, setBlockedWordsRaw] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await clientAdminRequest<{ settings: SettingsState }>('/settings', ctx);
      setSettings(res.settings);
      setBlockedWordsRaw(res.settings.moderation.blockedWords.join(', '));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sozlamalarni yuklab bo‘lmadi.');
    } finally {
      setLoading(false);
    }
  }, [ctx.adminChatId]);

  useEffect(() => {
    void load();
  }, [load]);

  const save = async () => {
    if (!settings) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const payload: SettingsState = {
        ...settings,
        moderation: {
          ...settings.moderation,
          blockedWords: blockedWordsRaw
            .split(',')
            .map((w) => w.trim())
            .filter(Boolean),
        },
      };
      const res = await clientAdminRequest<{ settings: SettingsState }>('/settings', ctx, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      setSettings(res.settings);
      setSuccess('Sozlamalar saqlandi.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Saqlab bo‘lmadi.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !settings) {
    return (
      <div className="space-y-4">
        <PageHeader title="Umumiy sozlamalar" />
        <SkeletonCards count={3} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Umumiy sozlamalar"
        subtitle="Faqat Client Admin vakolatidagi sozlamalar"
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <FilterStrip
        items={[
          { id: 'profile', label: 'Profil' },
          { id: 'interface', label: 'Interfeys' },
          { id: 'notifications', label: 'Bildirishnoma' },
          { id: 'ads', label: 'Reklama' },
          { id: 'moderation', label: 'Moderatsiya' },
          { id: 'publishing', label: 'Nashr' },
          { id: 'locale', label: 'Valyuta / Vaqt' },
        ]}
        active={tab}
        onChange={setTab}
      />

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
        {tab === 'profile' && (
          <>
            <TextField
              label="Ko‘rinadigan ism"
              value={settings.profile.displayName}
              onChange={(v) => setSettings({ ...settings, profile: { ...settings.profile, displayName: v } })}
            />
            <TextField
              label="Aloqa telefoni"
              value={settings.profile.phone}
              onChange={(v) => setSettings({ ...settings, profile: { ...settings.profile, phone: v } })}
              inputMode="tel"
            />
            <TextAreaField
              label="Qisqa izoh"
              value={settings.profile.note}
              onChange={(v) => setSettings({ ...settings, profile: { ...settings.profile, note: v } })}
            />
          </>
        )}

        {tab === 'interface' && (
          <>
            <ToggleRow
              label="Ixcham kartalar"
              checked={settings.interface.compactCards}
              onChange={(v) => setSettings({ ...settings, interface: { ...settings.interface, compactCards: v } })}
            />
            <TextField
              label="Sahifadagi yozuvlar soni (5–50)"
              type="number"
              inputMode="numeric"
              value={String(settings.interface.defaultPageSize)}
              onChange={(v) =>
                setSettings({
                  ...settings,
                  interface: { ...settings.interface, defaultPageSize: Math.min(50, Math.max(5, Number(v) || 15)) },
                })
              }
            />
          </>
        )}

        {tab === 'notifications' && (
          <div>
            <ToggleRow
              label="Yangi e’lonlar"
              checked={settings.notifications.newAd}
              onChange={(v) => setSettings({ ...settings, notifications: { ...settings.notifications, newAd: v } })}
            />
            <ToggleRow
              label="Yangi mijozlar"
              checked={settings.notifications.newCustomer}
              onChange={(v) => setSettings({ ...settings, notifications: { ...settings.notifications, newCustomer: v } })}
            />
            <ToggleRow
              label="Yangi to‘lovlar"
              checked={settings.notifications.newPayment}
              onChange={(v) => setSettings({ ...settings, notifications: { ...settings.notifications, newPayment: v } })}
            />
            <ToggleRow
              label="Nashr xatoliklari"
              checked={settings.notifications.publishError}
              onChange={(v) => setSettings({ ...settings, notifications: { ...settings.notifications, publishError: v } })}
            />
            <ToggleRow
              label="Mijoz murojaatlari"
              checked={settings.notifications.supportTicket}
              onChange={(v) => setSettings({ ...settings, notifications: { ...settings.notifications, supportTicket: v } })}
            />
          </div>
        )}

        {tab === 'ads' && (
          <>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Standart valyuta</span>
              <select
                value={settings.ads.defaultCurrency}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    ads: { ...settings.ads, defaultCurrency: e.target.value === 'USD' ? 'USD' : 'UZS' },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <TextField
              label="Standart davomiylik (kun)"
              type="number"
              inputMode="numeric"
              value={String(settings.ads.defaultDurationDays)}
              onChange={(v) =>
                setSettings({ ...settings, ads: { ...settings.ads, defaultDurationDays: Number(v) || 7 } })
              }
            />
            <ToggleRow
              label="Media fayl majburiy"
              checked={settings.ads.requireMedia}
              onChange={(v) => setSettings({ ...settings, ads: { ...settings.ads, requireMedia: v } })}
            />
            <ToggleRow
              label="Havolalarga ruxsat berish"
              checked={settings.ads.allowLinks}
              onChange={(v) => setSettings({ ...settings, ads: { ...settings.ads, allowLinks: v } })}
            />
          </>
        )}

        {tab === 'moderation' && (
          <>
            <ToggleRow
              label="Avtomatik spam tekshiruvi"
              checked={settings.moderation.autoSpamCheck}
              onChange={(v) => setSettings({ ...settings, moderation: { ...settings.moderation, autoSpamCheck: v } })}
            />
            <ToggleRow
              label="Takroriy e’lonlarni aniqlash"
              checked={settings.moderation.checkDuplicates}
              onChange={(v) => setSettings({ ...settings, moderation: { ...settings.moderation, checkDuplicates: v } })}
            />
            <TextField
              label="Maksimal havolalar soni"
              type="number"
              inputMode="numeric"
              value={String(settings.moderation.maxLinksPerAd)}
              onChange={(v) =>
                setSettings({ ...settings, moderation: { ...settings.moderation, maxLinksPerAd: Number(v) || 2 } })
              }
            />
            <TextAreaField
              label="Taqiqlangan so‘zlar (vergul bilan)"
              value={blockedWordsRaw}
              onChange={setBlockedWordsRaw}
              rows={3}
            />
          </>
        )}

        {tab === 'publishing' && (
          <>
            <ToggleRow
              label="Takroriy nashrni bloklash"
              description="Bir e’lonni bir kanalga ikki marta yuborishdan himoya qiladi"
              checked={settings.publishing.preventDuplicatePublish}
              onChange={(v) =>
                setSettings({ ...settings, publishing: { ...settings.publishing, preventDuplicatePublish: v } })
              }
            />
            <ToggleRow
              label="Xatolikda avtomatik qayta urinish"
              checked={settings.publishing.autoRetryFailed}
              onChange={(v) =>
                setSettings({ ...settings, publishing: { ...settings.publishing, autoRetryFailed: v } })
              }
            />
            <TextField
              label="Standart tugma matni"
              value={settings.publishing.defaultButtonLabel}
              onChange={(v) =>
                setSettings({ ...settings, publishing: { ...settings.publishing, defaultButtonLabel: v } })
              }
            />
          </>
        )}

        {tab === 'locale' && (
          <>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Asosiy valyuta</span>
              <select
                value={settings.locale.currency}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    locale: { ...settings.locale, currency: e.target.value === 'USD' ? 'USD' : 'UZS' },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="UZS">UZS</option>
                <option value="USD">USD</option>
              </select>
            </label>
            <TextField
              label="Vaqt zonasi"
              value={settings.locale.timezone}
              onChange={(v) => setSettings({ ...settings, locale: { ...settings.locale, timezone: v } })}
            />
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Sana formati</span>
              <select
                value={settings.locale.dateFormat}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    locale: {
                      ...settings.locale,
                      dateFormat: e.target.value as SettingsState['locale']['dateFormat'],
                    },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="dd.MM.yyyy">KK.OO.YYYY</option>
                <option value="yyyy-MM-dd">YYYY-OO-KK</option>
                <option value="dd/MM/yyyy">KK/OO/YYYY</option>
              </select>
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Vaqt formati</span>
              <select
                value={settings.locale.timeFormat}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    locale: { ...settings.locale, timeFormat: e.target.value === '12h' ? '12h' : '24h' },
                  })
                }
                className="w-full min-h-[44px] px-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm"
              >
                <option value="24h">24 soatlik</option>
                <option value="12h">12 soatlik</option>
              </select>
            </label>
          </>
        )}

        <div className="pt-2">
          <button
            type="button"
            disabled={saving}
            onClick={save}
            className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {saving ? 'Saqlanmoqda…' : 'Sozlamalarni saqlash'}
          </button>
        </div>
      </section>
    </div>
  );
}
