import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Camera, ClipboardPaste, Sparkles, Tag, X } from 'lucide-react';
import { PAYMENT_METHODS, PASTEL_STYLES } from '../lib/constants';
import { toISODate } from '../lib/finance';
import { parseUpiSms } from '../lib/parsers';
import { playPopTick } from '../lib/sound';
import type { Category, CurrencySymbol, Expense, PaymentMethod } from '../types';

interface QuickAddModalProps {
  open: boolean;
  onClose: () => void;
  categories: Category[];
  defaultPaymentMethod?: PaymentMethod;
  defaultIsExtra?: boolean;
  currencySymbol?: CurrencySymbol;
  soundEnabled?: boolean;
  editingExpense?: Expense | null;
  prefill?: Partial<Omit<Expense, 'id' | 'createdAt'>> | null;
  onSave: (data: Omit<Expense, 'id' | 'createdAt'>, editId?: string) => Promise<void>;
  uploadReceipt: (file: File) => Promise<{ receiptPath: string | null; receiptDataUrl: string }>;
}

export function QuickAddModal(props: QuickAddModalProps) {
  if (!props.open) return null;
  const modalKey = `${props.editingExpense?.id ?? 'new'}-${props.prefill?.amount ?? ''}-${props.prefill?.note ?? ''}-${props.prefill?.paymentMethod ?? ''}`;
  return <QuickAddForm key={modalKey} {...props} />;
}

function QuickAddForm({
  onClose,
  categories,
  defaultPaymentMethod = 'BHIM UPI',
  defaultIsExtra = false,
  currencySymbol = '₹',
  soundEnabled = true,
  editingExpense,
  prefill,
  onSave,
  uploadReceipt,
}: QuickAddModalProps) {
  const [amount, setAmount] = useState(() =>
    editingExpense ? String(editingExpense.amount) : prefill?.amount ? String(prefill.amount) : ''
  );
  const [categoryName, setCategoryName] = useState(
    () => editingExpense?.categoryName ?? prefill?.categoryName ?? categories[0]?.name ?? 'Food'
  );
  const [isExtra, setIsExtra] = useState(
    () => editingExpense?.isExtra ?? prefill?.isExtra ?? Boolean(defaultIsExtra)
  );
  const [expenseDate, setExpenseDate] = useState(
    () => editingExpense?.expenseDate ?? prefill?.expenseDate ?? toISODate(new Date())
  );
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod | string>(
    () => editingExpense?.paymentMethod ?? prefill?.paymentMethod ?? defaultPaymentMethod
  );
  const [note, setNote] = useState(() => editingExpense?.note ?? prefill?.note ?? '');
  const [tagsText, setTagsText] = useState(
    () => editingExpense?.tags.join(', ') ?? prefill?.tags?.join(', ') ?? ''
  );
  const [smsOpen, setSmsOpen] = useState(false);
  const [smsText, setSmsText] = useState('');
  const [receiptPath, setReceiptPath] = useState<string | null>(
    () => editingExpense?.receiptPath ?? null
  );
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(
    () => editingExpense?.receiptDataUrl ?? null
  );
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleParseSms = () => {
    if (!smsText.trim()) return;
    playPopTick(soundEnabled);
    const parsed = parseUpiSms(smsText);
    if (parsed.amount) setAmount(String(parsed.amount));
    if (parsed.note) setNote(parsed.note);
    if (parsed.categoryName) setCategoryName(parsed.categoryName);
    setPaymentMethod(parsed.paymentMethod);
    setExpenseDate(parsed.expenseDate);
    setSmsOpen(false);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const res = await uploadReceipt(file);
      setReceiptPath(res.receiptPath);
      setReceiptDataUrl(res.receiptDataUrl);
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numeric = Number(amount);
    if (!numeric || numeric <= 0) return;

    setSaving(true);
    try {
      const matchedCat = categories.find((c) => c.name === categoryName);
      const tags = tagsText
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);

      await onSave(
        {
          amount: Math.round(numeric * 100) / 100,
          expenseDate,
          categoryId: matchedCat?.id ?? null,
          categoryName,
          isExtra,
          paymentMethod,
          note: note.trim(),
          tags,
          receiptPath,
          receiptDataUrl,
        },
        editingExpense?.id
      );
      onClose();
    } finally {
      setSaving(false);
    }
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={editingExpense ? 'Edit Expense' : 'Add Expense'}
    >
      <div className="w-full sm:max-w-lg max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#171A23] p-5 sm:p-6 shadow-2xl border border-black/5 dark:border-white/10 animate-sheet-up">
        <div className="sticky top-0 z-10 bg-white dark:bg-[#171A23] pb-3 mb-3 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-[#171C26] dark:text-white">
              {editingExpense ? 'Edit Expense' : 'Add Expense'}
            </h3>
            <p className="text-xs text-[#687385] dark:text-[#98A2B3]">
              Quick entry or paste a BHIM / UPI alert
            </p>
          </div>
          <div className="flex items-center gap-1.5">
            {!editingExpense && (
              <button
                type="button"
                onClick={() => setSmsOpen((s) => !s)}
                className={`px-3 py-1.5 rounded-full text-xs font-medium flex items-center gap-1.5 transition ${
                  smsOpen
                    ? 'bg-[#E8F2FF] text-[#2E64AD] dark:bg-[#1E2E45] dark:text-[#8FC0FF]'
                    : 'bg-[#F0F2F7] dark:bg-[#202532] text-[#687385] dark:text-[#98A2B3]'
                }`}
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                BHIM / UPI Paste
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/10 text-[#687385]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {smsOpen && (
          <div className="mb-4 p-3 rounded-2xl bg-[#E8F2FF]/70 dark:bg-[#1E2E45]/60 border border-[#C3DCFC] dark:border-[#2E4870]">
            <textarea
              rows={2}
              value={smsText}
              onChange={(e) => setSmsText(e.target.value)}
              placeholder="Paste BHIM / bank UPI message, e.g. Paid Rs.240 to Zomato via BHIM UPI on 30-12-2026"
              className="w-full bg-white dark:bg-[#171A23] rounded-xl p-2.5 text-xs outline-none resize-none"
            />
            <div className="flex justify-end mt-2">
              <button
                type="button"
                onClick={handleParseSms}
                className="px-3 py-1.5 rounded-xl bg-[#6E9FE0] text-white text-xs font-semibold flex items-center gap-1"
              >
                <Sparkles className="w-3.5 h-3.5" /> Auto-Fill Details
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Amount Hero */}
          <div className="rounded-3xl bg-[#F6F7FA] dark:bg-[#202532] p-4 flex items-center justify-between">
            <div>
              <span className="text-[11px] font-medium uppercase tracking-wider text-[#687385] dark:text-[#98A2B3]">
                Amount
              </span>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-2xl font-bold text-[var(--accent-primary)]">{currencySymbol}</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  autoFocus
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0"
                  className="w-36 bg-transparent font-num text-3xl font-bold tabular-nums outline-none text-[#171C26] dark:text-white"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                playPopTick(soundEnabled);
                setIsExtra((v) => !v);
              }}
              className={`px-3.5 py-2 rounded-2xl text-xs font-semibold transition border ${
                isExtra
                  ? 'bg-[#EFEAFF] text-[#6248B5] border-[#D4C8FA] dark:bg-[#2B2542] dark:text-[#C5B6FF] dark:border-[#493D75]'
                  : 'bg-white dark:bg-[#171A23] text-[#687385] border-black/5 dark:border-white/10'
              }`}
            >
              {isExtra ? '💼 Extra Expense' : '📅 Daily Expense'}
            </button>
          </div>

          {/* Categories */}
          <div>
            <label className="block text-xs font-medium text-[#687385] dark:text-[#98A2B3] mb-2">
              Category
            </label>
            <div className="flex flex-wrap gap-2">
              {categories.map((cat) => {
                const style = PASTEL_STYLES[cat.color] ?? PASTEL_STYLES.slate;
                const active = categoryName === cat.name;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      playPopTick(soundEnabled);
                      setCategoryName(cat.name);
                      setIsExtra(cat.isExtra);
                    }}
                    className={`px-3 py-1.5 rounded-2xl text-xs font-medium flex items-center gap-1.5 transition ${
                      active
                        ? `${style.bg} ${style.darkBg} ${style.text} ${style.darkText} ring-2 ${style.ring}`
                        : 'bg-[#F6F7FA] dark:bg-[#202532] text-[#687385] dark:text-[#98A2B3] hover:opacity-80'
                    }`}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Date & Payment */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[#687385] dark:text-[#98A2B3] mb-1">
                Date
              </label>
              <input
                type="date"
                required
                value={expenseDate}
                onChange={(e) => setExpenseDate(e.target.value)}
                className="w-full px-3 py-2.5 rounded-2xl bg-[#F6F7FA] dark:bg-[#202532] text-xs font-medium outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#687385] dark:text-[#98A2B3] mb-1">
                Payment Mode
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2.5 rounded-2xl bg-[#F6F7FA] dark:bg-[#202532] text-xs font-medium outline-none"
              >
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Note & Tags */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Note (e.g. Chai & samosa)"
              className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F6F7FA] dark:bg-[#202532] text-xs outline-none"
            />
            <div className="relative">
              <Tag className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#98A2B3]" />
              <input
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="Tags (e.g. weekend, treat)"
                className="w-full pl-8 pr-3 py-2.5 rounded-2xl bg-[#F6F7FA] dark:bg-[#202532] text-xs outline-none"
              />
            </div>
          </div>

          {/* Receipt photo attachment */}
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-[#F6F7FA] dark:bg-[#202532] px-3.5 py-2.5">
            <label className="flex items-center gap-2 text-xs font-medium text-[#687385] dark:text-[#98A2B3] cursor-pointer">
              <Camera className="w-4 h-4 text-[#5EA38C]" />
              <span>
                {uploading
                  ? 'Compressing receipt...'
                  : receiptDataUrl || receiptPath
                  ? 'Receipt attached'
                  : 'Attach receipt photo (optional)'}
              </span>
              <input type="file" accept="image/*" onChange={handleFileChange} className="hidden" />
            </label>
            {receiptDataUrl && (
              <div className="flex items-center gap-2">
                <img src={receiptDataUrl} alt="Receipt" className="w-8 h-8 rounded-lg object-cover" />
                <button
                  type="button"
                  onClick={() => {
                    setReceiptDataUrl(null);
                    setReceiptPath(null);
                  }}
                  className="text-[11px] text-rose-500"
                >
                  Remove
                </button>
              </div>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="w-full py-3.5 rounded-2xl accent-btn font-semibold text-sm shadow-sm transition active:scale-[0.98] disabled:opacity-60"
          >
            {saving ? 'Saving...' : editingExpense ? 'Update Expense' : 'Save Expense'}
          </button>
        </form>
      </div>
    </div>,
    document.body
  );
}
