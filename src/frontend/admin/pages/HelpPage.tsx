import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { ClientAdminSection } from '../../../shared/types/client-admin';
import { PageHeader } from '../components/mobile/MobileUI';

const GUIDES = [
  {
    q: 'E’lonlarni qanday tasdiqlayman yoki rad etaman?',
    a: 'E’lonlarni boshqarish yoki Moderatsiya bo‘limiga kiring, e’lon kartasiga bosing. Avtomatik tekshiruv natijasini ko‘rib, Tasdiqlash yoki sabab bilan Rad etish tugmasini bosing.',
  },
  {
    q: 'Telegram kanalni qanday ulayman?',
    a: 'Avval botni kanalingizga administrator qilib qo‘shing va "Xabar joylash" huquqini bering. So‘ng Telegram kanallar bo‘limida kanal ID yoki @username kiritib, "Tekshir" tugmasini bosing.',
  },
  {
    q: 'To‘lovlar qaysi tizim orqali ishlaydi?',
    a: 'Barcha moliyaviy operatsiyalar faqat Hamyon API orqali bajariladi. Kutilayotgan yoki noaniq tranzaksiyalar avtomatik tasdiqlanmaydi.',
  },
  {
    q: 'Takroriy nashr qanday oldini olinadi?',
    a: 'Nashrlarni boshqarish bo‘limi bir e’lonni bitta kanalga ikki marta yuborilishini bloklaydi. Zarur bo‘lsa, faqat "Qayta nashr" tugmasi orqali yuborishingiz mumkin.',
  },
];

export function HelpPage({ onNavigate }: { onNavigate: (s: ClientAdminSection) => void }) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Yordam va qo‘llanma"
        subtitle="Tezkor yo‘riqnomalar va ko‘p so‘raladigan savollar"
      />

      <div className="space-y-2">
        {GUIDES.map((g, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div
              key={g.q}
              className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden"
            >
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between gap-3 text-left text-sm font-medium text-slate-900 dark:text-slate-100"
              >
                <span>{g.q}</span>
                <ChevronDown
                  className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <div className="px-4 pb-4 text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {g.a}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-2.5">
        <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
          Texnik yordam kerakmi?
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
          Muammo yoki savol bo‘lsa, Mijozlar bilan aloqa bo‘limi orqali murojaat yarating.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('support')}
          className="w-full min-h-[46px] rounded-xl bg-blue-600 text-white text-sm font-medium"
        >
          Murojaat yozish
        </button>
      </section>
    </div>
  );
}
