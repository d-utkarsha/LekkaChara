import { useMemo, useState } from 'react';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { MONTH_NAMES } from '../lib/constants';
import { parseYearMonth, toYearMonth } from '../lib/finance';
import type { Expense } from '../types';

interface MonthYearPickerProps {
  value: string; // YYYY-MM
  onChange: (ym: string) => void;
  expenses?: Expense[];
}

export function MonthYearPicker({ value, onChange, expenses = [] }: MonthYearPickerProps) {
  const { year, monthIndex0 } = parseYearMonth(value);
  const [open, setOpen] = useState(false);
  const [pickerYear, setPickerYear] = useState(year);

  const monthsWithData = useMemo(() => {
    const set = new Set<string>();
    for (const e of expenses) {
      set.add(e.expenseDate.slice(0, 7));
    }
    return set;
  }, [expenses]);

  const stepMonth = (delta: number) => {
    const d = new Date(year, monthIndex0 + delta, 1);
    onChange(toYearMonth(d));
  };

  const openPicker = () => {
    setPickerYear(year);
    setOpen((v) => !v);
  };

  const selectMonth = (mIdx0: number) => {
    const mm = String(mIdx0 + 1).padStart(2, '0');
    onChange(`${pickerYear}-${mm}`);
    setOpen(false);
  };

  const [currentYM] = useState(() => toYearMonth(new Date()));

  return (
    <div className="relative">
      <div className="inline-flex items-center gap-1 rounded-2xl bg-white/90 dark:bg-[#1F2636] p-1 shadow-xs border border-black/5 dark:border-white/10">
        <button
          type="button"
          onClick={() => stepMonth(-1)}
          className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#647084] dark:text-[#9AA5B8] transition"
          title="Previous month"
          aria-label="Previous month"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        <button
          type="button"
          onClick={openPicker}
          className="px-2.5 py-1 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-xs font-semibold text-[#171C26] dark:text-white flex items-center gap-1.5 transition"
        >
          <CalendarDays className="w-3.5 h-3.5 text-[#5EA38C]" />
          <span className="font-num">{MONTH_NAMES[monthIndex0].slice(0, 3)} {year}</span>
          <ChevronDown className="w-3.5 h-3.5 opacity-60" />
        </button>

        <button
          type="button"
          onClick={() => stepMonth(1)}
          className="p-1.5 rounded-xl hover:bg-black/5 dark:hover:bg-white/10 text-[#647084] dark:text-[#9AA5B8] transition"
          title="Next month"
          aria-label="Next month"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="absolute right-0 mt-2 z-50 w-72 rounded-3xl bg-white dark:bg-[#161B26] p-4 shadow-2xl border border-black/8 dark:border-white/10 animate-sheet-up">
            <div className="flex items-center justify-between mb-3">
              <button
                type="button"
                onClick={() => setPickerYear((y) => y - 1)}
                className="p-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084] dark:text-[#9AA5B8]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="font-num text-sm font-bold text-[#171C26] dark:text-white">
                {pickerYear}
              </span>
              <button
                type="button"
                onClick={() => setPickerYear((y) => y + 1)}
                className="p-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084] dark:text-[#9AA5B8]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {MONTH_NAMES.map((mName, idx) => {
                const ym = `${pickerYear}-${String(idx + 1).padStart(2, '0')}`;
                const isSelected = ym === value;
                const hasData = monthsWithData.has(ym);
                return (
                  <button
                    key={mName}
                    type="button"
                    onClick={() => selectMonth(idx)}
                    className={`relative py-2 px-2 rounded-2xl text-xs font-semibold transition flex flex-col items-center ${
                      isSelected
                        ? 'bg-[#5EA38C] text-white shadow-xs'
                        : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#171C26] dark:text-white hover:bg-[#E6F4EE] dark:hover:bg-[#1E332B]'
                    }`}
                  >
                    <span>{mName.slice(0, 3)}</span>
                    {hasData && (
                      <span
                        className={`w-1.5 h-1.5 rounded-full mt-0.5 ${
                          isSelected ? 'bg-white' : 'bg-[#5EA38C]'
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                onChange(currentYM);
                setOpen(false);
              }}
              className="mt-3 w-full py-2 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#2E64AD] dark:text-[#8FC0FF] text-xs font-semibold"
            >
              Jump to Current Month
            </button>
          </div>
        </>
      )}
    </div>
  );
}
