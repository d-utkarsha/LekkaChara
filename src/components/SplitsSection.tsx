import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  Plus,
  Share2,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { AVATAR_EMOJIS, PASTEL_STYLES } from '../lib/constants';
import {
  buildWhatsAppSplitSummary,
  computeGroupSummary,
  formatINR,
  toISODate,
} from '../lib/finance';
import type {
  Category,
  PastelColorKey,
  SplitExpense,
  SplitGroup,
  SplitMember,
  SplitType,
} from '../types';

interface SplitsSectionProps {
  groups: SplitGroup[];
  splitExpenses: SplitExpense[];
  categories: Category[];
  hideAmounts: boolean;
  onAddGroup: (g: Omit<SplitGroup, 'id' | 'createdAt'>) => Promise<SplitGroup>;
  onUpdateGroup: (id: string, patch: Partial<SplitGroup>) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onAddSplitExpense: (
    exp: Omit<SplitExpense, 'id' | 'createdAt' | 'syncedPersonalExpenseId'>
  ) => Promise<SplitExpense>;
  onUpdateSplitExpense: (id: string, patch: Partial<SplitExpense>) => Promise<void>;
  onDeleteSplitExpense: (id: string) => Promise<void>;
  uploadReceipt: (file: File) => Promise<{ receiptPath: string | null; receiptDataUrl: string }>;
}

export function SplitsSection({
  groups,
  splitExpenses,
  categories,
  hideAmounts,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onAddSplitExpense,
  onUpdateSplitExpense,
  onDeleteSplitExpense,
  uploadReceipt,
}: SplitsSectionProps) {
  const [activeGroupId, setActiveGroupId] = useState<string>(groups[0]?.id ?? '');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Create / Edit Person or Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [isDirectPerson, setIsDirectPerson] = useState(true);
  const [groupName, setGroupName] = useState('');
  const [groupEmoji, setGroupEmoji] = useState('🦊');
  const [groupColor, setGroupColor] = useState<PastelColorKey>('lavender');
  const [otherMembersText, setOtherMembersText] = useState('');

  // Create / Edit Split Expense Modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState(categories[0]?.name ?? 'Food');
  const [expDate, setExpDate] = useState(() => toISODate(new Date()));
  const [paidById, setPaidById] = useState('me');
  const [splitType, setSplitType] = useState<SplitType>('full_other');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [splitValidationErr, setSplitValidationErr] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) ?? groups[0] ?? null,
    [groups, activeGroupId]
  );

  const groupExpenses = useMemo(
    () =>
      activeGroup
        ? splitExpenses
            .filter((e) => e.groupId === activeGroup.id)
            .sort((a, b) => b.expenseDate.localeCompare(a.expenseDate) || b.createdAt.localeCompare(a.createdAt))
        : [],
    [splitExpenses, activeGroup]
  );

  const summary = useMemo(
    () => (activeGroup ? computeGroupSummary(activeGroup, groupExpenses) : null),
    [activeGroup, groupExpenses]
  );

  const filteredExpenses = useMemo(() => {
    if (catFilter === 'All') return groupExpenses;
    return groupExpenses.filter((e) => e.categoryName === catFilter);
  }, [groupExpenses, catFilter]);

  const selfMember = activeGroup?.members.find((m) => m.isSelf) ?? activeGroup?.members[0];

  const openNewGroupModal = (direct = true) => {
    setEditingGroupId(null);
    setIsDirectPerson(direct);
    setGroupName('');
    setGroupEmoji(direct ? '🦊' : '✈️');
    setGroupColor('lavender');
    setOtherMembersText('');
    setGroupModalOpen(true);
  };

  const openEditGroupModal = (g: SplitGroup) => {
    setEditingGroupId(g.id);
    setIsDirectPerson(g.isDirectPerson);
    setGroupName(g.name);
    setGroupEmoji(g.avatarEmoji);
    setGroupColor(g.color);
    const others = g.members.filter((m) => !m.isSelf).map((m) => m.name);
    setOtherMembersText(others.join(', '));
    setGroupModalOpen(true);
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;

    if (editingGroupId) {
      const existing = groups.find((g) => g.id === editingGroupId);
      if (!existing) return;
      let nextMembers = existing.members;
      if (existing.isDirectPerson) {
        nextMembers = existing.members.map((m) =>
          m.isSelf ? m : { ...m, name: groupName.trim(), emoji: groupEmoji }
        );
      } else {
        const selfM = existing.members.find((m) => m.isSelf) ?? { id: 'me', name: 'You', isSelf: true, emoji: '🌿' };
        const names = otherMembersText
          .split(',')
          .map((n) => n.trim())
          .filter(Boolean);
        const existingByName = new Map(existing.members.filter((m) => !m.isSelf).map((m) => [m.name.toLowerCase(), m]));
        const others: SplitMember[] = names.map((n) => {
          const matched = existingByName.get(n.toLowerCase());
          return matched ?? { id: crypto.randomUUID().slice(0, 8), name: n, isSelf: false };
        });
        nextMembers = [selfM, ...(others.length ? others : [{ id: 'friend', name: 'Friend', isSelf: false }])];
      }

      await onUpdateGroup(editingGroupId, {
        name: groupName.trim(),
        avatarEmoji: groupEmoji,
        color: groupColor,
        members: nextMembers,
      });
      setGroupModalOpen(false);
      return;
    }

    const members: SplitMember[] = [{ id: 'me', name: 'You', isSelf: true, emoji: '🌿' }];
    if (isDirectPerson) {
      members.push({
        id: crypto.randomUUID().slice(0, 8),
        name: groupName.trim(),
        isSelf: false,
        emoji: groupEmoji,
      });
    } else {
      const names = otherMembersText
        .split(',')
        .map((n) => n.trim())
        .filter(Boolean);
      for (const n of names) {
        members.push({ id: crypto.randomUUID().slice(0, 8), name: n, isSelf: false });
      }
      if (members.length === 1) {
        members.push({ id: 'friend', name: 'Friend', isSelf: false });
      }
    }

    const created = await onAddGroup({
      name: groupName.trim(),
      isDirectPerson,
      avatarEmoji: groupEmoji,
      color: groupColor,
      members,
    });
    setActiveGroupId(created.id);
    setGroupModalOpen(false);
  };

  const openAddExpense = () => {
    if (!activeGroup) return;
    setEditingExpId(null);
    setExpTitle('');
    setExpAmount('');
    setExpCategory(categories[0]?.name ?? 'Food');
    setExpDate(toISODate(new Date()));
    setPaidById(selfMember?.id ?? activeGroup.members[0].id);
    // Default to 100% under 1-on-1, Equal under multi-person groups
    setSplitType(activeGroup.isDirectPerson ? 'full_other' : 'equal');
    setCustomValues({});
    setSplitValidationErr(null);
    setReceiptPath(null);
    setReceiptDataUrl(null);
    setExpModalOpen(true);
  };

  const openEditExpense = (exp: SplitExpense) => {
    if (!activeGroup) return;
    setEditingExpId(exp.id);
    setExpTitle(exp.title);
    setExpAmount(String(exp.amount));
    setExpCategory(exp.categoryName);
    setExpDate(exp.expenseDate);
    setPaidById(exp.paidByMemberId);
    setSplitType(exp.splitType);
    const cv: Record<string, string> = {};
    for (const m of activeGroup.members) {
      if (exp.splitType === 'percent' && exp.amount > 0) {
        cv[m.id] = String(Math.round(((exp.splits[m.id] || 0) / exp.amount) * 10000) / 100);
      } else {
        cv[m.id] = String(exp.splits[m.id] ?? 0);
      }
    }
    setCustomValues(cv);
    setSplitValidationErr(null);
    setReceiptPath(exp.receiptPath ?? null);
    setReceiptDataUrl(exp.receiptDataUrl ?? null);
    setExpModalOpen(true);
  };

  const computeSplitsMap = (): { splits: Record<string, number>; error: string | null } => {
    if (!activeGroup) return { splits: {}, error: 'No active group' };
    const total = Number(expAmount) || 0;
    const members = activeGroup.members;
    const splits: Record<string, number> = {};

    if (splitType === 'equal') {
      const share = Math.round((total / members.length) * 100) / 100;
      members.forEach((m, idx) => {
        splits[m.id] =
          idx === 0 ? Math.round((total - share * (members.length - 1)) * 100) / 100 : share;
      });
      return { splits, error: null };
    }

    if (splitType === 'full_other') {
      const others = members.filter((m) => m.id !== paidById);
      const each = others.length > 0 ? Math.round((total / others.length) * 100) / 100 : total;
      for (const m of members) {
        splits[m.id] = m.id === paidById ? 0 : each;
      }
      return { splits, error: null };
    }

    if (splitType === 'percent') {
      let pctSum = 0;
      for (const m of members) {
        const pct = Number(customValues[m.id] ?? 0);
        pctSum += pct;
        splits[m.id] = Math.round(((total * pct) / 100) * 100) / 100;
      }
      if (Math.abs(pctSum - 100) > 0.5) {
        return { splits, error: `Percentages currently add up to ${pctSum}% (must equal 100%).` };
      }
      return { splits, error: null };
    }

    let exactSum = 0;
    for (const m of members) {
      const val = Number(customValues[m.id] ?? 0);
      exactSum += val;
      splits[m.id] = Math.round(val * 100) / 100;
    }
    if (Math.abs(exactSum - total) > 0.5) {
      return {
        splits,
        error: `Exact shares add up to ₹${exactSum.toFixed(2)} (must equal ₹${total.toFixed(2)}).`,
      };
    }
    return { splits, error: null };
  };

  const handleSaveSplitExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    const total = Number(expAmount);
    if (!total || total <= 0) return;

    const { splits, error } = computeSplitsMap();
    if (error) {
      setSplitValidationErr(error);
      return;
    }

    if (editingExpId) {
      await onUpdateSplitExpense(editingExpId, {
        title: expTitle.trim() || `${expCategory} split`,
        amount: Math.round(total * 100) / 100,
        expenseDate: expDate,
        categoryName: expCategory,
        paidByMemberId: paidById,
        splitType,
        splits,
      });
    } else {
      await onAddSplitExpense({
        groupId: activeGroup.id,
        title: expTitle.trim() || `${expCategory} split`,
        amount: Math.round(total * 100) / 100,
        expenseDate: expDate,
        categoryName: expCategory,
        paidByMemberId: paidById,
        splitType,
        splits,
        isSettlement: false,
        receiptPath,
        receiptDataUrl,
        note: '',
      });
    }
    setExpModalOpen(false);
  };

  const handleSettle = async (
    fromId: string,
    toId: string,
    amount: number,
    fromName: string,
    toName: string
  ) => {
    if (!activeGroup) return;
    await onAddSplitExpense({
      groupId: activeGroup.id,
      title: `${fromName} settled up with ${toName}`,
      amount,
      expenseDate: toISODate(new Date()),
      categoryName: 'Settlement',
      paidByMemberId: fromId,
      splitType: 'exact',
      splits: { [toId]: amount },
      isSettlement: true,
      note: 'Settled',
    });
  };

  const handleShareSummary = async () => {
    if (!activeGroup) return;
    const text = buildWhatsAppSplitSummary(activeGroup, groupExpenses);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const handleReceiptUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const res = await uploadReceipt(file);
    setReceiptPath(res.receiptPath);
    setReceiptDataUrl(res.receiptDataUrl);
  };

  const otherPersonName = useMemo(() => {
    if (!activeGroup || !activeGroup.isDirectPerson) return 'Other';
    return activeGroup.members.find((m) => !m.isSelf)?.name ?? activeGroup.name;
  }, [activeGroup]);

  return (
    <div className="space-y-4">
      {/* Top People & Groups Strip */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1">
        {groups.map((g) => {
          const isActive = activeGroup?.id === g.id;
          const style = PASTEL_STYLES[g.color] ?? PASTEL_STYLES.lavender;
          return (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setActiveGroupId(g.id);
                setCatFilter('All');
              }}
              className={`px-3.5 py-2 rounded-2xl text-xs font-semibold flex items-center gap-2 whitespace-nowrap transition ${
                isActive
                  ? `${style.bg} ${style.darkBg} ${style.text} ${style.darkText} ring-2 ${style.ring}`
                  : 'bg-white dark:bg-[#161B26] text-[#647084] dark:text-[#9AA5B8] border border-black/5 dark:border-white/5'
              }`}
            >
              <span className="text-base">{g.avatarEmoji}</span>
              <span>{g.name}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => openNewGroupModal(true)}
          className="px-3.5 py-2 rounded-2xl bg-[#9B89D9] hover:bg-[#8975cf] text-white text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-xs"
        >
          <UserPlus className="w-3.5 h-3.5" /> New Person / Group
        </button>
      </div>

      {/* Empty State when no split groups exist yet */}
      {!activeGroup && (
        <div className="rounded-3xl pastel-split-hero p-8 text-center border border-black/5 dark:border-white/8">
          <div className="w-14 h-14 rounded-3xl bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] flex items-center justify-center mx-auto mb-3">
            <Users className="w-7 h-7" />
          </div>
          <h3 className="font-display text-lg font-bold text-[#171C26] dark:text-white">
            Separate Split & Shared Ledger
          </h3>
          <p className="text-xs text-[#647084] dark:text-[#9AA5B8] max-w-sm mx-auto mt-1.5 mb-5">
            Track shared bills with a friend (1-on-1) or group—kept completely separate from your personal expenses.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => openNewGroupModal(true)}
              className="px-4 py-2.5 rounded-2xl bg-[#9B89D9] text-white text-xs font-semibold flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" /> Add 1-on-1 Person
            </button>
            <button
              type="button"
              onClick={() => openNewGroupModal(false)}
              className="px-4 py-2.5 rounded-2xl bg-white dark:bg-[#161B26] text-[#171C26] dark:text-white text-xs font-semibold border border-black/10 dark:border-white/10"
            >
              Create Multi-Person Group
            </button>
          </div>
        </div>
      )}

      {activeGroup && summary && (
        <>
          {/* Hero Balance Card */}
          <div className="rounded-3xl pastel-split-hero p-5 shadow-xs border border-black/5 dark:border-white/8">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-12 h-12 rounded-2xl flex items-center justify-center text-2xl ${
                    PASTEL_STYLES[activeGroup.color]?.bg ?? 'bg-[#EFEAFF]'
                  } ${PASTEL_STYLES[activeGroup.color]?.darkBg ?? 'dark:bg-[#2B2542]'}`}
                >
                  {activeGroup.avatarEmoji}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="font-display text-xl font-bold text-[#171C26] dark:text-white">
                      {activeGroup.name}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white/80 dark:bg-[#1F2636] text-[#647084]">
                      {activeGroup.isDirectPerson ? '1-on-1 Tab' : `${activeGroup.members.length} members`}
                    </span>
                  </div>
                  <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                    Total shared: {formatINR(summary.totalGroupSpend, hideAmounts)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => openEditGroupModal(activeGroup)}
                  className="p-2 rounded-xl text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
                  title="Edit person or group"
                >
                  <Edit3 className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteGroup(activeGroup.id)}
                  className="p-2 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  title="Delete person or group"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="mt-4 p-3.5 rounded-2xl bg-white/80 dark:bg-[#1F2636] flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-[11px] font-semibold text-[#647084] dark:text-[#9AA5B8]">
                  Your Net Position
                </span>
                <p
                  className={`font-display text-xl font-bold tabular-nums mt-0.5 ${
                    summary.selfNet > 0.01
                      ? 'text-[#2D755C] dark:text-[#84D1B5]'
                      : summary.selfNet < -0.01
                      ? 'text-[#B5436B] dark:text-[#FF9EBF]'
                      : 'text-[#171C26] dark:text-white'
                  }`}
                >
                  {summary.selfNet > 0.01
                    ? `Owed to you: ${formatINR(summary.selfNet, hideAmounts)}`
                    : summary.selfNet < -0.01
                    ? `You owe: ${formatINR(Math.abs(summary.selfNet), hideAmounts)}`
                    : 'All settled up ✨'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShareSummary}
                  className="px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#161B26] text-xs font-semibold text-[#171C26] dark:text-white shadow-xs flex items-center gap-1.5"
                >
                  {copiedSummary ? <Check className="w-3.5 h-3.5 text-[#5EA38C]" /> : <Share2 className="w-3.5 h-3.5" />}
                  {copiedSummary ? 'Copied!' : 'WhatsApp Summary'}
                </button>
                <button
                  type="button"
                  onClick={openAddExpense}
                  className="px-3.5 py-2 rounded-2xl bg-[#9B89D9] hover:bg-[#8975cf] text-white text-xs font-semibold flex items-center gap-1"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Split
                </button>
              </div>
            </div>

            {summary.settlements.length > 0 && (
              <div className="mt-3 space-y-2">
                {summary.settlements.map((s) => (
                  <div
                    key={`${s.fromId}-${s.toId}`}
                    className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-[#FFF5DF]/80 dark:bg-[#382F1B]/70 text-xs"
                  >
                    <div className="flex items-center gap-1.5 font-semibold text-[#171C26] dark:text-white">
                      <span>{s.fromName}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#A66E12]" />
                      <span>{s.toName}</span>
                      <span className="font-bold tabular-nums text-[#A66E12] dark:text-[#F5CC7A] ml-1">
                        {formatINR(s.amount, hideAmounts)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleSettle(s.fromId, s.toId, s.amount, s.fromName, s.toName)}
                      className="px-2.5 py-1 rounded-xl bg-white dark:bg-[#161B26] text-[#2D755C] dark:text-[#84D1B5] font-semibold flex items-center gap-1 shadow-xs"
                    >
                      <CheckCircle2 className="w-3 h-3" /> Settle
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Category Breakdown */}
          {summary.categoryTotals.length > 0 && (
            <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-[#647084] dark:text-[#9AA5B8]">
                  Shared Spending by Category
                </h3>
                {catFilter !== 'All' && (
                  <button
                    type="button"
                    onClick={() => setCatFilter('All')}
                    className="text-xs text-[#9B89D9] font-semibold"
                  >
                    Show All
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {summary.categoryTotals.map((c) => {
                  const cat = categories.find((x) => x.name === c.category);
                  const style = PASTEL_STYLES[cat?.color ?? 'slate'] ?? PASTEL_STYLES.slate;
                  const active = catFilter === c.category;
                  return (
                    <button
                      key={c.category}
                      type="button"
                      onClick={() => setCatFilter(active ? 'All' : c.category)}
                      className={`text-left p-3 rounded-2xl transition border ${
                        active
                          ? `${style.bg} ${style.darkBg} border-current`
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] border-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-semibold text-[#171C26] dark:text-white">
                        <span>
                          {cat?.icon ?? '💳'} {c.category}
                        </span>
                        <span className="tabular-nums">{formatINR(c.total, hideAmounts)}</span>
                      </div>
                      <p className="text-[11px] text-[#647084] dark:text-[#9AA5B8] mt-1">
                        You paid {formatINR(c.selfPaid, hideAmounts)} • Others paid{' '}
                        {formatINR(c.othersPaid, hideAmounts)}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Ledger Feed */}
          <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[#647084] dark:text-[#9AA5B8] mb-3">
              {activeGroup.name} Ledger ({filteredExpenses.length})
            </h3>

            {filteredExpenses.length === 0 ? (
              <div className="py-8 text-center">
                <Users className="w-8 h-8 text-[#9B89D9] mx-auto mb-2" />
                <p className="font-display text-sm font-bold text-[#171C26] dark:text-white">
                  No shared bills with {activeGroup.name} yet
                </p>
                <p className="text-xs text-[#647084] dark:text-[#9AA5B8] mt-1">
                  Tap “Add Split” whenever anyone pays for Food, Travel, or Shopping.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-black/5 dark:divide-white/5">
                {filteredExpenses.map((exp) => {
                  const payer = activeGroup.members.find((m) => m.id === exp.paidByMemberId);
                  const cat = categories.find((c) => c.name === exp.categoryName);
                  const myShare = selfMember ? exp.splits[selfMember.id] || 0 : 0;
                  return (
                    <div key={exp.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] flex items-center justify-center text-base shrink-0">
                          {exp.isSettlement ? '🤝' : cat?.icon ?? '💳'}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#171C26] dark:text-white truncate">
                            {exp.title}
                          </p>
                          <p className="text-[11px] text-[#647084] dark:text-[#9AA5B8]">
                            {exp.expenseDate} • {exp.categoryName} •{' '}
                            <strong>{payer?.name ?? 'Someone'}</strong> paid
                            {!exp.isSettlement && ` • Your share: ${formatINR(myShare, hideAmounts)}`}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <span className="text-sm font-bold tabular-nums text-[#171C26] dark:text-white mr-1">
                          {formatINR(exp.amount, hideAmounts)}
                        </span>
                        {!exp.isSettlement && (
                          <button
                            type="button"
                            onClick={() => openEditExpense(exp)}
                            className="p-1.5 rounded-xl text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
                            title="Edit split"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onDeleteSplitExpense(exp.id)}
                          className="p-1.5 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                          title="Delete split"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Modal: New / Edit Person or Group */}
      {groupModalOpen && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[90dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-[#171C26] dark:text-white">
                {editingGroupId ? 'Edit Person or Group' : 'New Person or Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="p-2 rounded-full text-[#647084]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingGroupId && (
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F0F2F7] dark:bg-[#1F2636] mb-4">
                <button
                  type="button"
                  onClick={() => setIsDirectPerson(true)}
                  className={`py-2 rounded-xl text-xs font-semibold ${
                    isDirectPerson ? 'bg-white dark:bg-[#161B26] shadow-xs' : 'text-[#647084]'
                  }`}
                >
                  1-on-1 Person
                </button>
                <button
                  type="button"
                  onClick={() => setIsDirectPerson(false)}
                  className={`py-2 rounded-xl text-xs font-semibold ${
                    !isDirectPerson ? 'bg-white dark:bg-[#161B26] shadow-xs' : 'text-[#647084]'
                  }`}
                >
                  Multi-Person Group
                </button>
              </div>
            )}

            <form onSubmit={handleSaveGroup} className="space-y-3.5">
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={isDirectPerson ? 'Friend name (e.g. Ananya, Karthik)' : 'Group name (e.g. Coorg Trip)'}
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-sm outline-none"
              />

              {!isDirectPerson && (
                <input
                  type="text"
                  value={otherMembersText}
                  onChange={(e) => setOtherMembersText(e.target.value)}
                  placeholder="Other members (comma separated: Karthik, Divya)"
                  className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
                />
              )}

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">
                  Choose Avatar ({AVATAR_EMOJIS.length} options)
                </span>
                <div className="grid grid-cols-8 gap-1.5 max-h-36 overflow-y-auto p-1">
                  {AVATAR_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => setGroupEmoji(em)}
                      className={`h-9 rounded-xl text-lg flex items-center justify-center transition ${
                        groupEmoji === em
                          ? 'bg-[#EFEAFF] dark:bg-[#2B2542] ring-2 ring-[#9B89D9] scale-105'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636]'
                      }`}
                    >
                      {em}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">Accent Colour</span>
                <div className="flex gap-2">
                  {(['lavender', 'sage', 'peach', 'sky', 'rose', 'amber', 'mint'] as PastelColorKey[]).map(
                    (c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setGroupColor(c)}
                        className={`w-7 h-7 rounded-full ${PASTEL_STYLES[c].dot} ${
                          groupColor === c ? 'ring-2 ring-offset-2 ring-[#171C26] dark:ring-white' : ''
                        }`}
                      />
                    )
                  )}
                </div>
              </div>

              <button
                type="submit"
                className="w-full py-3 rounded-2xl bg-[#9B89D9] hover:bg-[#8975cf] text-white text-sm font-semibold"
              >
                {editingGroupId
                  ? 'Save Changes'
                  : isDirectPerson
                  ? 'Create Person Ledger'
                  : 'Create Group'}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Add / Edit Split Expense */}
      {expModalOpen && activeGroup && (
        <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[92dvh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-5 sm:p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-display text-base font-bold text-[#171C26] dark:text-white">
                {editingExpId ? 'Edit Split in' : 'Add Split in'} {activeGroup.avatarEmoji} {activeGroup.name}
              </h3>
              <button
                type="button"
                onClick={() => setExpModalOpen(false)}
                className="p-2 rounded-full text-[#647084]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSplitExpense} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  autoFocus
                  value={expAmount}
                  onChange={(e) => {
                    setExpAmount(e.target.value);
                    setSplitValidationErr(null);
                  }}
                  placeholder="Total Amount ₹"
                  className="px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-base font-bold outline-none"
                />
                <input
                  type="date"
                  value={expDate}
                  onChange={(e) => setExpDate(e.target.value)}
                  className="px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
                />
              </div>

              <input
                type="text"
                value={expTitle}
                onChange={(e) => setExpTitle(e.target.value)}
                placeholder="What was it for? (e.g. Chai & snacks, Auto, Groceries)"
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-sm outline-none"
              />

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">Category</span>
                <div className="flex flex-wrap gap-1.5">
                  {categories.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setExpCategory(c.name)}
                      className={`px-2.5 py-1.5 rounded-xl text-xs font-medium ${
                        expCategory === c.name
                          ? 'bg-[#171C26] text-white dark:bg-white dark:text-[#171C26]'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                      }`}
                    >
                      {c.icon} {c.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">Who Paid?</span>
                <div className="flex flex-wrap gap-2">
                  {activeGroup.members.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setPaidById(m.id)}
                      className={`px-3 py-1.5 rounded-2xl text-xs font-semibold transition ${
                        paidById === m.id
                          ? 'bg-[#5EA38C] text-white'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                      }`}
                    >
                      {m.emoji ?? '👤'} {m.name}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">How to Split?</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                  {[
                    {
                      id: 'full_other',
                      label: activeGroup.isDirectPerson
                        ? paidById === selfMember?.id
                          ? `100% ${otherPersonName}`
                          : '100% You'
                        : '100% Others',
                    },
                    { id: 'equal', label: activeGroup.isDirectPerson ? '50/50 Equal' : 'Equal' },
                    { id: 'exact', label: 'Exact ₹' },
                    { id: 'percent', label: 'Percent %' },
                  ].map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        setSplitType(opt.id as SplitType);
                        setSplitValidationErr(null);
                      }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-semibold ${
                        splitType === opt.id
                          ? 'bg-[#EFEAFF] text-[#6248B5] dark:bg-[#2B2542] dark:text-[#C5B6FF]'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {(splitType === 'exact' || splitType === 'percent') && (
                  <div className="mt-2.5 space-y-2 p-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
                    {activeGroup.members.map((m) => (
                      <div key={m.id} className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium">{m.name}</span>
                        <input
                          type="number"
                          step="0.01"
                          value={customValues[m.id] ?? ''}
                          onChange={(e) => {
                            setCustomValues((prev) => ({ ...prev, [m.id]: e.target.value }));
                            setSplitValidationErr(null);
                          }}
                          placeholder={splitType === 'percent' ? '%' : '₹'}
                          className="w-24 px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
                        />
                      </div>
                    ))}
                  </div>
                )}

                {splitValidationErr && (
                  <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">{splitValidationErr}</p>
                )}
              </div>

              {!editingExpId && (
                <label className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs text-[#647084] cursor-pointer">
                  <Camera className="w-4 h-4 text-[#9B89D9]" />
                  <span>{receiptDataUrl || receiptPath ? 'Receipt attached ✓' : 'Attach split bill photo'}</span>
                  <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" />
                </label>
              )}

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl bg-[#9B89D9] hover:bg-[#8975cf] text-white text-sm font-semibold"
              >
                {editingExpId ? 'Update Split' : 'Save Split'}
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
