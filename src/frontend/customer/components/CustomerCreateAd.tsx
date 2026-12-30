import { useState, type ChangeEvent, type FormEvent } from 'react';
import { UploadCloud } from 'lucide-react';
import type { MediaAssetRef } from '../../../shared/types/platform';
import { apiRequest, formatBytes } from '../../../shared/lib/api-client';
import { getCurrentFirebaseUser } from '../../../shared/lib/firebase-auth';
import { db, formatFirestoreUserMessage, handleFirestoreError, OperationType } from '../../../shared/lib/firebase';
import { makeSafeId, saveMediaAssetMetadata } from '../../../shared/lib/firestore-db';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ConfirmModal } from '../../../shared/components/ConfirmModal';
import { ErrorBanner, SuccessBanner } from '../../../shared/components/StateViews';

export function CustomerCreateAd({
  driveInitialized: _legacy,
  onCreated,
  onUnauthorized,
}: {
  driveInitialized: boolean;
  onCreated: () => Promise<void>;
  onUnauthorized: () => void;
}) {
  const [title, setTitle] = useState('');
  const [bodyText, setBodyText] = useState('');
  const [targetUrl, setTargetUrl] = useState('');
  const [ctaLabel, setCtaLabel] = useState('');
  const [budgetAmount, setBudgetAmount] = useState('0');
  const [currency, setCurrency] = useState<'UZS' | 'USD'>('UZS');
  const [uploadedAssets, setUploadedAssets] = useState<MediaAssetRef[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('folder', 'advertisements');
      const res = await apiRequest<{ asset: MediaAssetRef }>('/api/upload', {
        method: 'POST',
        body: form,
        onUnauthorized,
      });
      if (getCurrentFirebaseUser()) {
        await saveMediaAssetMetadata(res.asset).catch(() => {});
      }
      setUploadedAssets((prev) => [res.asset, ...prev]);
    } catch (err) {
      setError(formatFirestoreUserMessage(err));
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    if (title.trim().length < 3) {
      setError("E’lon sarlavhasi kamida 3 ta belgidan iborat bo‘lishi kerak.");
      return;
    }
    if (bodyText.trim().length < 3) {
      setError("E’lon matni kamida 3 ta belgidan iborat bo‘lishi kerak.");
      return;
    }
    setConfirmOpen(true);
  };

  const confirmCreate = async () => {
    setSubmitting(true);
    setError(null);
    try {
      const fbUser = getCurrentFirebaseUser();
      const mediaFileIds = uploadedAssets
        .map((a) => a.telegramFileId ?? '')
        .filter(Boolean)
        .slice(0, 10);

      if (fbUser && fbUser.emailVerified) {
        const id = makeSafeId('ad');
        const path = `advertisements/${id}`;
        try {
          await setDoc(doc(db, 'advertisements', id), {
            id,
            ownerId: fbUser.uid,
            title: title.trim().slice(0, 140),
            bodyText: bodyText.trim().slice(0, 4000),
            ...(targetUrl.trim() ? { targetUrl: targetUrl.trim().slice(0, 500) } : {}),
            ...(ctaLabel.trim() ? { ctaLabel: ctaLabel.trim().slice(0, 80) } : {}),
            budgetAmount: Math.max(0, Number(budgetAmount) || 0),
            currency,
            mediaFileIds,
            status: 'pending',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (err) {
          handleFirestoreError(err, OperationType.CREATE, path);
        }
        setConfirmOpen(false);
        setTitle('');
        setBodyText('');
        setTargetUrl('');
        setCtaLabel('');
        setBudgetAmount('0');
        setUploadedAssets([]);
        setSuccess("E’lon Firestore bazasiga saqlandi va moderatsiyaga yuborildi.");
        await onCreated();
      } else {
        // Unauthenticated Telegram chatId-only customer: submit via backend route
        await apiRequest('/api/customer/advertisements', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            bodyText: bodyText.trim(),
            targetUrl: targetUrl.trim() || undefined,
            ctaLabel: ctaLabel.trim() || undefined,
            budgetAmount: Number(budgetAmount) || 0,
            currency,
            mediaFileIds,
          }),
          onUnauthorized,
        });
        setConfirmOpen(false);
        setTitle('');
        setBodyText('');
        setTargetUrl('');
        setCtaLabel('');
        setBudgetAmount('0');
        setUploadedAssets([]);
        setSuccess("E’lon qabul qilindi.");
        await onCreated();
      }
    } catch (err) {
      setConfirmOpen(false);
      setError(formatFirestoreUserMessage(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl space-y-6">
      <div>
        <h2 className="text-xl font-semibold text-slate-900 dark:text-slate-100">
          Yangi reklama e’loni
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Media fayllar Telegram <span className="font-mono">file_id</span> sifatida yopiq kanalda saqlanadi.
        </p>
      </div>

      {error && <ErrorBanner message={error} />}
      {success && <SuccessBanner message={success} onDismiss={() => setSuccess(null)} />}

      <form
        onSubmit={handleSubmit}
        className="rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-5"
      >
        <div className="space-y-1.5">
          <label
            htmlFor="ad-title"
            className="text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            Sarlavha
          </label>
          <input
            id="ad-title"
            type="text"
            required
            maxLength={140}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Masalan: Yozgi chegirma aksiyasi"
            className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
          />
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor="ad-body"
            className="text-sm font-medium text-slate-800 dark:text-slate-200"
          >
            E’lon matni
          </label>
          <textarea
            id="ad-body"
            required
            maxLength={4000}
            rows={5}
            value={bodyText}
            onChange={(e) => setBodyText(e.target.value)}
            placeholder="Telegram kanallarda joylanadigan asosiy matnni kiriting..."
            className="w-full p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y"
          />
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Kamida 3 ta belgi ({bodyText.trim().length}/4000)
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ad-url"
              className="text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Havola (ixtiyoriy)
            </label>
            <input
              id="ad-url"
              type="url"
              maxLength={500}
              value={targetUrl}
              onChange={(e) => setTargetUrl(e.target.value)}
              placeholder="https://example.com"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="ad-cta"
              className="text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Tugma matni (ixtiyoriy)
            </label>
            <input
              id="ad-cta"
              type="text"
              maxLength={80}
              value={ctaLabel}
              onChange={(e) => setCtaLabel(e.target.value)}
              placeholder="Batafsil"
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label
              htmlFor="ad-budget"
              className="text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Rejalashtirilgan budjet
            </label>
            <input
              id="ad-budget"
              type="number"
              min="0"
              step="any"
              value={budgetAmount}
              onChange={(e) => setBudgetAmount(e.target.value)}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            />
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Reklama uchun ajratmoqchi bo‘lgan taxminiy summa (ixtiyoriy — yuborilganda pul yechilmaydi).
            </p>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="ad-currency"
              className="text-sm font-medium text-slate-800 dark:text-slate-200"
            >
              Valyuta
            </label>
            <select
              id="ad-currency"
              value={currency}
              onChange={(e) => setCurrency(e.target.value === 'USD' ? 'USD' : 'UZS')}
              className="w-full min-h-[44px] px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500/30"
            >
              <option value="UZS">UZS</option>
              <option value="USD">USD</option>
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-sm font-medium text-slate-800 dark:text-slate-200 block">
            Media fayl (Telegram file_id)
          </span>
          <label className="flex flex-col items-center justify-center gap-2 min-h-[112px] rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/50 cursor-pointer hover:border-blue-400 transition-colors p-4 text-center">
            <UploadCloud className="w-6 h-6 text-slate-400" />
            <span className="text-sm text-slate-700 dark:text-slate-300">
              {uploading ? 'Telegram kanalga yuklanmoqda…' : 'Rasm yoki video tanlang'}
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              JPEG, PNG, WebP, GIF, MP4, WebM, PDF · maks. 20 MB
            </span>
            <input
              type="file"
              disabled={uploading}
              accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,application/pdf"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>
          {uploadedAssets.length > 0 && (
            <ul className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {uploadedAssets.map((asset) => {
                const key = asset.telegramFileId ?? asset.fileName;
                const isImg = asset.mimeType.startsWith('image/');
                return (
                  <li
                    key={key}
                    className="px-3.5 py-2.5 flex items-center justify-between text-xs gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {isImg && asset.mediaUrl && (
                        <img
                          src={asset.mediaUrl}
                          alt={asset.fileName}
                          className="w-8 h-8 rounded object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                        />
                      )}
                      <span className="truncate text-slate-800 dark:text-slate-200">
                        {asset.fileName}
                      </span>
                    </div>
                    <span className="text-slate-500 font-mono whitespace-nowrap">
                      {formatBytes(asset.sizeBytes)}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || uploading}
          className="w-full min-h-[48px] rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
        >
          E’lonni yuborish
        </button>
      </form>

      <ConfirmModal
        open={confirmOpen}
        title="E’lonni yuborishni tasdiqlang"
        description="Ushbu e’lon Firebase Firestore bazasiga saqlanadi va moderatsiyaga yuboriladi."
        details={[
          `Sarlavha: ${title}`,
          `Budjet: ${budgetAmount} ${currency}`,
          `Biriktirilgan fayllar: ${uploadedAssets.length} ta`,
        ]}
        confirmLabel="Yuborish"
        busy={submitting}
        onConfirm={confirmCreate}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
