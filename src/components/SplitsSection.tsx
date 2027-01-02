import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BarChart3,
  Camera,
  Check,
  CheckCircle2,
  Edit3,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Link2,
  ListChecks,
  LogOut,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Smartphone,
  Table2,
  Trash2,
  UserPlus,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AVATAR_EMOJIS, PASTEL_STYLES } from '../lib/constants';
import {
  buildWhatsAppSplitSummary,
  calculateSplitShares,
  computeGroupSummary,
  formatDateDMY,
  formatINR,
  toISODate,
} from '../lib/finance';
import { exportSplitGroupToExcel } from '../lib/parsers';
import { exportSplitReportPdf } from '../lib/pdfExport';
import { playModalOpenChime, playPopTick } from '../lib/sound';
import { getDisplayWorkspaceTitle, getGroupInviteState, getGroupJoinStats } from '../lib/splitNormalize';
import type {
  AppSettings,
  Category,
  GroupKind,
  LookupGroupPreview,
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
  settings: AppSettings;
  isSignedIn: boolean;
  currentUserId?: string | null;
  initialJoinCode?: string | null;
  onClearInitialJoinCode?: () => void;
  initialGroupTarget?: { groupId?: string; kind?: GroupKind } | null;
  onClearGroupTarget?: () => void;
  onAddGroup: (g: Omit<SplitGroup, 'id' | 'createdAt'>) => Promise<SplitGroup>;
  onUpdateGroup: (id: string, patch: Partial<SplitGroup>) => Promise<void>;
  onDeleteGroup: (id: string) => Promise<void>;
  onEnsureShareCode: (groupId: string) => Promise<string>;
  onLookupCode: (code: string) => Promise<LookupGroupPreview>;
  onJoinByCode: (
    code: string,
    claimMemberId?: string | null,
    displayNameOverride?: string
  ) => Promise<{ ok: boolean; message: string; groupId?: string }>;
  onRemoveMemberAccess: (groupId: string, memberId: string) => Promise<void>;
  onLeaveGroup: (groupId: string) => Promise<void>;
  onAddSplitExpense: (
    exp: Omit<SplitExpense, 'id' | 'createdAt' | 'syncedPersonalExpenseId'>
  ) => Promise<SplitExpense>;
  onUpdateSplitExpense: (id: string, patch: Partial<SplitExpense>) => Promise<void>;
  onDeleteSplitExpense: (id: string) => Promise<void>;
  uploadReceipt: (file: File) => Promise<{ receiptPath: string | null; receiptDataUrl: string }>;
}

type SplitSubTab = 'ledger' | 'analysis' | 'overview';
type SplitScopeFilter = 'all' | GroupKind;

export function SplitsSection({
  groups,
  splitExpenses,
  categories,
  settings,
  isSignedIn,
  currentUserId,
  initialJoinCode,
  onClearInitialJoinCode,
  initialGroupTarget,
  onClearGroupTarget,
  onAddGroup,
  onUpdateGroup,
  onDeleteGroup,
  onEnsureShareCode,
  onLookupCode,
  onJoinByCode,
  onRemoveMemberAccess,
  onLeaveGroup,
  onAddSplitExpense,
  onUpdateSplitExpense,
  onDeleteSplitExpense,
  uploadReceipt,
}: SplitsSectionProps) {
  const [selectedCategoryTab, setCategoryTab] = useState<GroupKind | null>(null);
  const categoryTab: GroupKind = selectedCategoryTab ?? groups[0]?.groupType ?? 'person';
  const [activeGroupId, setActiveGroupId] = useState<string>(groups[0]?.id ?? '');
  const [subTab, setSubTab] = useState<SplitSubTab>('ledger');
  const [scopeFilter, setScopeFilter] = useState<SplitScopeFilter>('all');
  const [catFilter, setCatFilter] = useState<string>('All');
  const [memberFilter, setMemberFilter] = useState<string>('All');
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [portfolioOpen, setPortfolioOpen] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [settleAmountInput, setSettleAmountInput] = useState('');
  const [settleUpiInput, setSettleUpiInput] = useState('');

  // Join by Invite Code Modal (2-step Lookup -> Identity Selection)
  const [joinOpen, setJoinOpen] = useState(false);
  const [joinCode, setJoinCode] = useState('');
  const [joinMsg, setJoinMsg] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [lookupLoading, setLookupLoading] = useState(false);
  const [joinSubmitting, setJoinSubmitting] = useState(false);
  const [lookupPreview, setLookupPreview] = useState<LookupGroupPreview | null>(null);
  const [selectedJoinMemberId, setSelectedJoinMemberId] = useState<string>('');
  const [customJoinName, setCustomJoinName] = useState<string>(settings.displayName || '');

  // Create / Edit Person, Trip or Group Modal
  const [groupModalOpen, setGroupModalOpen] = useState(false);
  const [editingGroupId, setEditingGroupId] = useState<string | null>(null);
  const [groupType, setGroupType] = useState<GroupKind>('person');
  const [groupName, setGroupName] = useState('');
  const [groupTagline, setGroupTagline] = useState('');
  const [groupEmoji, setGroupEmoji] = useState('🧑');
  const [groupColor, setGroupColor] = useState<PastelColorKey>('lavender');
  const [memberDrafts, setMemberDrafts] = useState<SplitMember[]>([]);
  const [newMemberName, setNewMemberName] = useState('');
  const [budgetLimitInput, setBudgetLimitInput] = useState('');

  // Create / Edit Split Expense Modal
  const [expModalOpen, setExpModalOpen] = useState(false);
  const [editingExpId, setEditingExpId] = useState<string | null>(null);
  const [expTitle, setExpTitle] = useState('');
  const [expAmount, setExpAmount] = useState('');
  const [expCategory, setExpCategory] = useState(categories[0]?.name ?? 'Food');
  const [expDate, setExpDate] = useState(() => toISODate(new Date()));
  const [paidById, setPaidById] = useState('me');
  const [includedIds, setIncludedIds] = useState<string[]>([]);
  const [splitType, setSplitType] = useState<SplitType>('equal');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});
  const [splitValidationErr, setSplitValidationErr] = useState<string | null>(null);
  const [receiptPath, setReceiptPath] = useState<string | null>(null);
  const [receiptDataUrl, setReceiptDataUrl] = useState<string | null>(null);

  const decimals = settings.showDecimals ? 2 : 0;
  const hideAmounts = settings.hideAmounts;
  const curSymbol = settings.currencySymbol ?? '₹';

  const categoryCounts = useMemo(
    () => ({
      person: groups.filter((g) => g.groupType === 'person').length,
      trip: groups.filter((g) => g.groupType === 'trip').length,
      group: groups.filter((g) => g.groupType === 'group').length,
    }),
    [groups]
  );

  const categoryGroups = useMemo(
    () => groups.filter((g) => g.groupType === categoryTab),
    [groups, categoryTab]
  );

  // Navigate directly to a specific split workspace or category when opened from notification / widget
  useEffect(() => {
    if (!initialGroupTarget) return;
    const { groupId, kind } = initialGroupTarget;
    if (groupId) {
      const target = groups.find((g) => g.id === groupId);
      if (target) {
        const t = window.setTimeout(() => {
          setCategoryTab(target.groupType);
          setActiveGroupId(target.id);
          onClearGroupTarget?.();
        }, 0);
        return () => window.clearTimeout(t);
      }
    }
    if (kind) {
      const t = window.setTimeout(() => {
        setCategoryTab(kind);
        onClearGroupTarget?.();
      }, 0);
      return () => window.clearTimeout(t);
    }
  }, [initialGroupTarget, groups, onClearGroupTarget]);

  // Aggregate Pay / Receive totals across 1-on-1, Trip, and Group workspaces
  const overallPortfolio = useMemo(() => {
    const perGroup = groups.map((g) => {
      const gExps = splitExpenses.filter((e) => e.groupId === g.id);
      const s = computeGroupSummary(g, gExps);
      return {
        group: g,
        selfNet: Math.round(s.selfNet * 100) / 100,
        totalSpend: Math.round(s.totalGroupSpend * 100) / 100,
      };
    });
    const scoped =
      scopeFilter === 'all'
        ? perGroup
        : perGroup.filter((item) => item.group.groupType === scopeFilter);

    let toReceive = 0;
    let toPay = 0;
    for (const item of scoped) {
      if (item.selfNet > 0.01) toReceive += item.selfNet;
      else if (item.selfNet < -0.01) toPay += Math.abs(item.selfNet);
    }
    return {
      scoped,
      toReceive: Math.round(toReceive * 100) / 100,
      toPay: Math.round(toPay * 100) / 100,
      netBalance: Math.round((toReceive - toPay) * 100) / 100,
    };
  }, [groups, splitExpenses, scopeFilter]);

  const activeGroup = useMemo(
    () => categoryGroups.find((g) => g.id === activeGroupId) ?? categoryGroups[0] ?? null,
    [categoryGroups, activeGroupId]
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
    return groupExpenses.filter((e) => {
      if (catFilter !== 'All' && e.categoryName !== catFilter) return false;
      if (memberFilter !== 'All' && e.paidByMemberId !== memberFilter) return false;
      return true;
    });
  }, [groupExpenses, catFilter, memberFilter]);

  const selfMember = activeGroup?.members.find((m) => m.isSelf) ?? activeGroup?.members[0];

  // Analytics datasets for active group/trip
  const splitAnalytics = useMemo(() => {
    if (!activeGroup) return null;
    const nonSettlement = groupExpenses.filter((e) => !e.isSettlement);

    // Paid vs Fair Share per member
    const memberChart = activeGroup.members.map((m) => {
      const paid = nonSettlement
        .filter((e) => e.paidByMemberId === m.id)
        .reduce((s, e) => s + e.amount, 0);
      const share = nonSettlement.reduce((s, e) => s + (e.splits[m.id] || 0), 0);
      return {
        name: m.name,
        paid: Math.round(paid * 100) / 100,
        share: Math.round(share * 100) / 100,
      };
    });

    // Category pie data
    const total = nonSettlement.reduce((s, e) => s + e.amount, 0) || 1;
    const catPie = (summary?.categoryTotals ?? []).map((c) => {
      const cat = categories.find((x) => x.name === c.category);
      const style = PASTEL_STYLES[cat?.color ?? 'slate'] ?? PASTEL_STYLES.slate;
      return {
        name: c.category,
        icon: cat?.icon ?? '💳',
        value: Math.round(c.total * 100) / 100,
        pct: Math.round((c.total / total) * 100),
        color: style.hex,
      };
    });

    // Daily trend inside trip/group
    const dayMap = new Map<string, number>();
    for (const e of nonSettlement) {
      dayMap.set(e.expenseDate, (dayMap.get(e.expenseDate) || 0) + e.amount);
    }
    const dailyTrend = Array.from(dayMap.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([date, amount]) => ({
        date: `${date.slice(8, 10)}/${date.slice(5, 7)}`,
        amount: Math.round(amount * 100) / 100,
      }));

    const topPayer = memberChart.slice().sort((a, b) => b.paid - a.paid)[0];
    const avgPerBill = nonSettlement.length > 0 ? total / nonSettlement.length : 0;

    return {
      memberChart,
      catPie,
      dailyTrend,
      topPayer,
      billCount: nonSettlement.length,
      avgPerBill,
    };
  }, [activeGroup, groupExpenses, summary, categories]);

  const openNewGroupModal = (kind: GroupKind = categoryTab) => {
    playModalOpenChime(settings.soundEffects);
    setEditingGroupId(null);
    setGroupType(kind);
    setGroupName('');
    setGroupTagline('');
    setGroupEmoji(kind === 'person' ? '🧑' : kind === 'trip' ? '✈️' : '🏠');
    setGroupColor(kind === 'trip' ? 'sky' : 'lavender');
    setMemberDrafts([]);
    setNewMemberName('');
    setBudgetLimitInput('');
    setGroupModalOpen(true);
  };

  const openEditGroupModal = (g: SplitGroup) => {
    playModalOpenChime(settings.soundEffects);
    setEditingGroupId(g.id);
    setGroupType(g.groupType);
    setGroupName(g.name);
    setGroupTagline(g.tagline ?? '');
    setGroupEmoji(g.avatarEmoji);
    setGroupColor(g.color);
    setMemberDrafts(g.members.filter((m) => !m.isSelf && m.id !== 'me'));
    setNewMemberName('');
    setBudgetLimitInput(g.budgetLimit ? String(g.budgetLimit) : '');
    setGroupModalOpen(true);
  };

  const addDraftMember = () => {
    const clean = newMemberName.trim();
    if (!clean) return;
    if (memberDrafts.some((m) => m.name.toLowerCase() === clean.toLowerCase())) return;
    setMemberDrafts((prev) => [
      ...prev,
      { id: crypto.randomUUID().slice(0, 8), name: clean, isSelf: false },
    ]);
    setNewMemberName('');
  };

  const handleSaveGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!groupName.trim()) return;
    const isDirect = groupType === 'person';
    const budgetLimit = !isDirect && budgetLimitInput ? Number(budgetLimitInput) : null;
    const tagline = isDirect ? groupTagline.trim() || null : null;

    // Also include anything typed in newMemberName input before pressing Save
    const finalDrafts = [...memberDrafts];
    if (!isDirect && newMemberName.trim()) {
      const pending = newMemberName.trim();
      if (!finalDrafts.some((m) => m.name.toLowerCase() === pending.toLowerCase())) {
        finalDrafts.push({
          id: crypto.randomUUID().slice(0, 8),
          name: pending,
          isSelf: false,
        });
      }
    }

    if (editingGroupId) {
      const existing = groups.find((g) => g.id === editingGroupId);
      if (!existing) return;
      let nextMembers = existing.members;
      if (existing.isDirectPerson) {
        const selfM = existing.members.find((m) => m.isSelf || m.id === 'me') ?? {
          id: 'me',
          name: 'You',
          isSelf: true,
          emoji: '🧑',
        };
        const keptFriend = finalDrafts[0]
          ? { ...finalDrafts[0], name: groupName.trim(), isSelf: false, emoji: groupEmoji }
          : existing.members.find((m) => !m.isSelf && m.id !== 'me') ?? {
              id: crypto.randomUUID().slice(0, 8),
              name: groupName.trim(),
              isSelf: false,
              emoji: groupEmoji,
            };
        const keepSet = new Set([selfM.id, keptFriend.id]);
        const removedExtraIds: string[] = [];
        for (const oldM of existing.members) {
          if (!keepSet.has(oldM.id)) {
            removedExtraIds.push(oldM.id);
            await onRemoveMemberAccess(editingGroupId, oldM.id);
          }
        }
        if (removedExtraIds.length > 0) {
          const affectedBills = splitExpenses.filter(
            (se) =>
              se.groupId === editingGroupId &&
              (removedExtraIds.includes(se.paidByMemberId) ||
                removedExtraIds.some((rid) => (se.splits[rid] ?? 0) > 0))
          );
          for (const bill of affectedBills) {
            const nextSplits: Record<string, number> = { ...bill.splits };
            let movedAmount = 0;
            for (const rid of removedExtraIds) {
              movedAmount += nextSplits[rid] ?? 0;
              delete nextSplits[rid];
            }
            if (movedAmount > 0) {
              nextSplits[keptFriend.id] =
                Math.round(((nextSplits[keptFriend.id] ?? 0) + movedAmount) * 100) / 100;
            }
            const nextPayer = removedExtraIds.includes(bill.paidByMemberId)
              ? keptFriend.id
              : bill.paidByMemberId;
            await onUpdateSplitExpense(bill.id, {
              paidByMemberId: nextPayer,
              splits: nextSplits,
            });
          }
        }
        nextMembers = [selfM, keptFriend];
      } else {
        const selfM = existing.members.find((m) => m.isSelf || m.id === 'me') ?? {
          id: 'me',
          name: 'You',
          isSelf: true,
          emoji: '🧑',
        };
        const others: SplitMember[] = finalDrafts.length
          ? finalDrafts.map((m) => ({ ...m, name: m.name.trim() || 'Member', isSelf: false }))
          : [{ id: 'friend', name: 'Friend', isSelf: false }];
        const keepIds = new Set(others.map((o) => o.id));
        for (const oldM of existing.members) {
          if (!oldM.isSelf && oldM.id !== 'me' && !keepIds.has(oldM.id)) {
            await onRemoveMemberAccess(editingGroupId, oldM.id);
          }
        }
        nextMembers = [selfM, ...others];
      }

      await onUpdateGroup(editingGroupId, {
        name: groupName.trim(),
        groupType,
        avatarEmoji: groupEmoji,
        color: groupColor,
        members: nextMembers,
        tagline,
        budgetLimit: budgetLimit && budgetLimit > 0 ? budgetLimit : null,
      });
      setGroupModalOpen(false);
      return;
    }

    const members: SplitMember[] = [{ id: 'me', name: 'You', isSelf: true, emoji: '🧑' }];
    if (isDirect) {
      members.push({
        id: crypto.randomUUID().slice(0, 8),
        name: groupName.trim(),
        isSelf: false,
        emoji: groupEmoji,
      });
    } else {
      for (const m of finalDrafts) {
        if (m.name.trim()) {
          members.push({ id: m.id, name: m.name.trim(), isSelf: false });
        }
      }
      if (members.length === 1) {
        members.push({ id: 'friend', name: 'Friend', isSelf: false });
      }
    }

    const created = await onAddGroup({
      name: groupName.trim(),
      isDirectPerson: isDirect,
      groupType,
      avatarEmoji: groupEmoji,
      color: groupColor,
      members,
      tagline,
      budgetLimit: budgetLimit && budgetLimit > 0 ? budgetLimit : null,
    });
    setCategoryTab(created.groupType);
    setActiveGroupId(created.id);
    setSubTab('ledger');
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
    setIncludedIds(activeGroup.members.map((m) => m.id));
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
    const ticked = activeGroup.members
      .filter((m) => (exp.splits[m.id] ?? 0) > 0)
      .map((m) => m.id);
    setIncludedIds(ticked.length > 0 ? ticked : activeGroup.members.map((m) => m.id));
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

  const toggleIncludedMember = (memberId: string) => {
    setSplitValidationErr(null);
    setIncludedIds((prev) =>
      prev.includes(memberId) ? prev.filter((id) => id !== memberId) : [...prev, memberId]
    );
  };

  const computeSplitsMap = (): { splits: Record<string, number>; error: string | null } => {
    if (!activeGroup) return { splits: {}, error: 'No active group' };
    const effectiveIncluded =
      splitType === 'equal' ? includedIds : activeGroup.members.map((m) => m.id);
    return calculateSplitShares(
      activeGroup.members,
      effectiveIncluded,
      paidById,
      splitType,
      Number(expAmount) || 0,
      customValues
    );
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
    toName: string,
    isPartial = false
  ) => {
    if (!activeGroup) return;
    const cleanAmt = Math.round(amount * 100) / 100;
    if (!Number.isFinite(cleanAmt) || cleanAmt <= 0) return;
    await onAddSplitExpense({
      groupId: activeGroup.id,
      title: isPartial
        ? `${fromName} partially settled with ${toName}`
        : `${fromName} settled up with ${toName}`,
      amount: cleanAmt,
      expenseDate: toISODate(new Date()),
      categoryName: 'Settlement',
      paidByMemberId: fromId,
      splitType: 'exact',
      splits: { [toId]: cleanAmt },
      isSettlement: true,
      note: isPartial ? 'Partial Settlement' : 'Settled',
    });
    setSettlingKey(null);
    setSettleAmountInput('');
    setSettleUpiInput('');
  };

  const handleShareSummary = async () => {
    if (!activeGroup) return;
    const resolvedGroup = { ...activeGroup, name: displayWorkspaceTitle(activeGroup) };
    const text = buildWhatsAppSplitSummary(resolvedGroup, groupExpenses, curSymbol);
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch {
        // Clipboard fallback
      }
    }
    await navigator.clipboard.writeText(text);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  const handleCopyInviteLink = async () => {
    if (!activeGroup) return;
    const code = await onEnsureShareCode(activeGroup.id);
    const link = `${window.location.origin}${window.location.pathname}?join=${code}`;
    await navigator.clipboard.writeText(
      `Join "${activeGroup.name}" on LekkaChara!\nInvite Link: ${link}\nInvite Code: ${code}`
    );
    if (!activeGroup.inviteSent) {
      await onUpdateGroup(activeGroup.id, { shareCode: code, inviteSent: true });
    }
    setCopiedInvite(true);
    setTimeout(() => setCopiedInvite(false), 2500);
  };

  const runLookupCode = useCallback(
    async (rawCode: string) => {
      const cleaned = rawCode.trim().toUpperCase();
      if (!cleaned) return;
      setLookupLoading(true);
      setJoinError(null);
      setJoinMsg(null);
      setLookupPreview(null);
      try {
        const preview = await onLookupCode(cleaned);
        setLookupPreview(preview);
        const nonSelf = preview.members.filter((m) => m.id !== 'me' && !m.isSelf);
        if (preview.is_direct_person) {
          setSelectedJoinMemberId(nonSelf[0]?.id ?? '');
        } else {
          const firstAvailable = nonSelf.find((m) => !m.claimed);
          setSelectedJoinMemberId(firstAvailable?.id ?? '__NEW__');
        }
      } catch (err) {
        setJoinError(err instanceof Error ? err.message : 'Could not find that invite code.');
      } finally {
        setLookupLoading(false);
      }
    },
    [onLookupCode]
  );

  useEffect(() => {
    if (!initialJoinCode) return;
    const code = initialJoinCode;
    onClearInitialJoinCode?.();
    const timer = window.setTimeout(() => {
      setJoinCode(code);
      setJoinOpen(true);
      void runLookupCode(code);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [initialJoinCode, onClearInitialJoinCode, runLookupCode]);

  const openJoinModal = () => {
    playModalOpenChime(settings.soundEffects);
    setJoinCode('');
    setJoinError(null);
    setJoinMsg(null);
    setLookupPreview(null);
    setSelectedJoinMemberId('');
    setCustomJoinName(settings.displayName && settings.displayName !== 'You' ? settings.displayName : '');
    setJoinOpen(true);
  };

  const handleLookupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await runLookupCode(joinCode);
  };

  const handleConfirmJoin = async () => {
    if (!lookupPreview) return;
    if (lookupPreview.is_owner || lookupPreview.already_joined) {
      setCategoryTab(lookupPreview.group_type);
      setActiveGroupId(lookupPreview.id);
      setJoinOpen(false);
      setLookupPreview(null);
      return;
    }

    const claimId =
      selectedJoinMemberId && selectedJoinMemberId !== '__NEW__'
        ? selectedJoinMemberId
        : null;
    if (!lookupPreview.is_direct_person && !claimId && !customJoinName.trim()) {
      setJoinError('Please enter your name before accepting the invitation.');
      return;
    }

    setJoinSubmitting(true);
    setJoinError(null);
    const chosenName =
      claimId
        ? lookupPreview.members.find((m) => m.id === claimId)?.name || settings.displayName
        : customJoinName.trim() || settings.displayName;
    const res = await onJoinByCode(joinCode.trim(), claimId, chosenName);
    setJoinSubmitting(false);

    if (!res.ok) {
      setJoinError(res.message);
      return;
    }
    setJoinMsg(res.message);
    if (res.groupId) {
      setCategoryTab(lookupPreview.group_type);
      setActiveGroupId(res.groupId);
      setJoinCode('');
      setTimeout(() => {
        setJoinOpen(false);
        setJoinMsg(null);
        setLookupPreview(null);
      }, 650);
    }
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

  const isGroupCreator = (g: SplitGroup) =>
    !g.ownerUserId || !currentUserId || g.ownerUserId === currentUserId;

  const displayWorkspaceTitle = (g: SplitGroup) =>
    getDisplayWorkspaceTitle(g, currentUserId);

  const activeIsOwner = activeGroup ? isGroupCreator(activeGroup) : false;
  const activeDisplayTitle = activeGroup ? displayWorkspaceTitle(activeGroup) : '';
  const activeJoinStats = activeGroup ? getGroupJoinStats(activeGroup) : null;
  const activeInviteState = activeGroup ? getGroupInviteState(activeGroup) : 'idle';

  return (
    <div className="space-y-4">
      {/* Compact Header + Action Bar + 3-Category Segmented Control */}
      <div
        data-tour="splits-actions"
        className="rounded-3xl bg-white dark:bg-[#161B26] p-4 shadow-xs border border-black/[0.06] dark:border-white/[0.08] space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div>
            <p className="type-eyebrow" style={{ color: 'var(--accent-primary)' }}>
              Shared Ledgers
            </p>
            <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
              People, Trips &amp; Groups
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={openJoinModal}
              className="py-2 px-3 btn-ghost border border-black/8 dark:border-white/10 text-xs flex items-center gap-1.5 tactile-press"
            >
              <Link2 className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--accent-primary)' }} />
              <span>Join</span>
            </button>
            {groups.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  playModalOpenChime(settings.soundEffects);
                  setPortfolioOpen(true);
                }}
                className="py-2 px-3 btn-soft text-xs font-semibold flex items-center gap-1.5 tactile-press"
              >
                <Wallet className="w-3.5 h-3.5 shrink-0" />
                <span>Pay &amp; Receive</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => openNewGroupModal(categoryTab)}
              className="py-2 px-3.5 accent-btn rounded-2xl text-xs font-semibold flex items-center gap-1.5 shadow-xs tactile-press"
            >
              <UserPlus className="w-3.5 h-3.5 shrink-0" />
              <span>
                {categoryTab === 'person'
                  ? 'New 1-on-1'
                  : categoryTab === 'trip'
                  ? 'New Trip'
                  : 'New Group'}
              </span>
            </button>
          </div>
        </div>

        {/* 3-Category Selector: 1-on-1 | Trips | Groups */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636]">
          {(
            [
              { id: 'person', label: '🧑 1-on-1', count: categoryCounts.person },
              { id: 'trip', label: '✈️ Trips', count: categoryCounts.trip },
              { id: 'group', label: '🏠 Groups', count: categoryCounts.group },
            ] as const
          ).map((cat) => {
            const active = categoryTab === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  playPopTick(settings.soundEffects);
                  setCategoryTab(cat.id);
                  setCatFilter('All');
                  setMemberFilter('All');
                }}
                className={`py-2 px-2 rounded-xl font-label text-xs font-semibold flex items-center justify-center gap-1 tactile-press ${
                  active ? 'accent-btn shadow-2xs' : 'text-[#586377] dark:text-[#A6B1C4]'
                }`}
              >
                <span className="truncate">{cat.label}</span>
                <span className="font-num text-xs opacity-80">({cat.count})</span>
              </button>
            );
          })}
        </div>

        {/* Even 2-Col / 3-Col Member / Trip / Group Chips */}
        {categoryGroups.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 pt-0.5">
            {categoryGroups.map((g) => {
              const isActive = activeGroup?.id === g.id;
              const stats = getGroupJoinStats(g);
              const invState = getGroupInviteState(g);
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    playPopTick(settings.soundEffects);
                    setActiveGroupId(g.id);
                    setConfirmLeave(false);
                    setCatFilter('All');
                    setMemberFilter('All');
                  }}
                  className={`w-full px-3 py-2 rounded-2xl font-label text-xs font-semibold flex items-center justify-between gap-2 tactile-press min-w-0 ${
                    isActive
                      ? 'btn-soft ring-1 ring-[var(--accent-primary)]/40'
                      : 'btn-ghost border border-black/[0.04] dark:border-white/[0.06]'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="text-base shrink-0">{g.avatarEmoji}</span>
                    <span className="truncate">{displayWorkspaceTitle(g)}</span>
                  </span>
                  {isSignedIn && (
                    <span
                      className={`inline-flex items-center gap-1 text-[10px] font-semibold shrink-0 ${
                        invState === 'accepted'
                          ? 'text-[#2D755C] dark:text-[#84D1B5]'
                          : invState === 'invited'
                          ? 'text-[#A66E12] dark:text-[#F5CC7A]'
                          : 'text-[#647084] dark:text-[#9AA5B8]'
                      }`}
                      title={
                        invState === 'accepted'
                          ? g.isDirectPerson
                            ? 'Joined'
                            : `${stats.joinedCount}/${stats.totalMembers} joined`
                          : invState === 'invited'
                          ? 'Invite sent — waiting for accept'
                          : 'Private split (invite not sent yet)'
                      }
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          invState === 'accepted'
                            ? 'bg-[#34A877]'
                            : invState === 'invited'
                            ? 'bg-[#E5A93C]'
                            : 'bg-[#8B95A7] dark:bg-[#7D899E]'
                        }`}
                      />
                      {!g.isDirectPerson && (
                        <span>
                          {stats.joinedCount}/{stats.totalMembers}
                        </span>
                      )}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Empty State for Selected Category */}
      {!activeGroup && (
        <div className="rounded-3xl pastel-split-hero p-7 text-center border border-black/5 dark:border-white/8">
          <div className="w-12 h-12 rounded-3xl accent-soft-pill flex items-center justify-center mx-auto mb-3 text-xl">
            {categoryTab === 'person' ? '🧑' : categoryTab === 'trip' ? '✈️' : '🏠'}
          </div>
          <h3 className="font-display text-lg font-bold text-[#171C26] dark:text-white">
            {categoryTab === 'person'
              ? 'No 1-on-1 Tabs Yet'
              : categoryTab === 'trip'
              ? 'No Trips Yet'
              : 'No Groups Yet'}
          </h3>
          <p className="text-xs text-[#647084] dark:text-[#9AA5B8] max-w-md mx-auto mt-1.5 mb-5">
            {categoryTab === 'person'
              ? 'Track 1-on-1 expenses with a friend (with a custom tagline & auto 100% / 50-50 split).'
              : categoryTab === 'trip'
              ? 'Keep trip bills, itinerary budgets, analytics, and settlements separate from your daily tracker.'
              : 'Manage roommates, flat expenses, or office outings with tick-based splits and settlements.'}
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <button
              type="button"
              onClick={() => openNewGroupModal(categoryTab)}
              className="px-4 py-2.5 rounded-2xl accent-btn text-xs font-semibold flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />{' '}
              {categoryTab === 'person'
                ? 'Start 1-on-1 Tab'
                : categoryTab === 'trip'
                ? 'Start a Trip'
                : 'Create Group'}
            </button>
            <button
              type="button"
              onClick={openJoinModal}
              className="px-4 py-2.5 rounded-2xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#2E64AD] dark:text-[#8FC0FF] text-xs font-semibold"
            >
              Join Friend’s Link
            </button>
          </div>
        </div>
      )}

      {activeGroup && summary && (
        <>
          {/* Hero Card + Sub-Tab Navigation */}
          <div className="rounded-3xl pastel-split-hero p-5 sm:p-6 shadow-xs border border-black/[0.06] dark:border-white/[0.08] space-y-4">
            <div className="flex items-start justify-between gap-2.5">
              <div className="flex items-start gap-3 min-w-0 flex-1">
                <div
                  className={`w-11 h-11 rounded-2xl flex items-center justify-center text-2xl shrink-0 ${
                    PASTEL_STYLES[activeGroup.color]?.bg ?? 'bg-[#EFEAFF]'
                  } ${PASTEL_STYLES[activeGroup.color]?.darkBg ?? 'dark:bg-[#2B2542]'}`}
                >
                  {activeGroup.avatarEmoji}
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h2 className="type-hero text-xl sm:text-2xl font-bold text-[#141923] dark:text-white leading-tight">
                      {activeDisplayTitle}
                    </h2>
                    <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-white/85 dark:bg-[#1F2636] text-[#647084] capitalize shrink-0">
                      {activeGroup.groupType === 'person'
                        ? '1-on-1 Tab'
                        : activeGroup.groupType === 'trip'
                        ? 'Trip'
                        : `${activeGroup.members.length} members`}
                    </span>
                    {!activeIsOwner && activeGroup.creatorName && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-[#EFEAFF] dark:bg-[#2B2542] text-[#6248B5] dark:text-[#C5B6FF] shrink-0">
                        Invited by {activeGroup.creatorName}
                      </span>
                    )}
                    {activeGroup.shareCode && (
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 ${
                          activeInviteState === 'accepted'
                            ? 'bg-[#E6F4EE] text-[#2D755C] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                            : activeInviteState === 'invited'
                            ? 'bg-[#FFF5DF] text-[#A66E12] dark:bg-[#382F1B] dark:text-[#F5CC7A]'
                            : 'bg-[#EEF2F7] text-[#586377] dark:bg-[#222938] dark:text-[#A6B1C4]'
                        }`}
                        title={
                          activeInviteState === 'accepted'
                            ? 'Invite accepted'
                            : activeInviteState === 'invited'
                            ? 'Invite sent — waiting for peer to accept'
                            : 'Tap Invite to share this code'
                        }
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            activeInviteState === 'accepted'
                              ? 'bg-[#34A877]'
                              : activeInviteState === 'invited'
                              ? 'bg-[#E5A93C]'
                              : 'bg-[#8B95A7] dark:bg-[#7D899E]'
                          }`}
                        />
                        Code: {activeGroup.shareCode}
                        {activeInviteState === 'accepted' && !activeGroup.isDirectPerson && activeJoinStats
                          ? ` · ${activeJoinStats.joinedCount}/${activeJoinStats.totalMembers}`
                          : activeInviteState === 'accepted'
                          ? ' · Joined'
                          : activeInviteState === 'invited'
                          ? ' · Invited'
                          : ''}
                      </span>
                    )}
                  </div>
                  {activeGroup.groupType === 'person' && activeGroup.tagline && (
                    <p className="text-xs font-medium italic text-[#586377] dark:text-[#C5B6FF] leading-snug">
                      “{activeGroup.tagline}”
                    </p>
                  )}
                  <p className="text-xs text-[#647084] dark:text-[#9AA5B8] leading-snug">
                    Total shared: {formatINR(summary.totalGroupSpend, hideAmounts, decimals, curSymbol)}
                    {activeGroup.budgetLimit
                      ? ` / Budget ${formatINR(activeGroup.budgetLimit, hideAmounts, decimals, curSymbol)}`
                      : ''}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopyInviteLink}
                  className="min-h-10 px-3 py-2 btn-ghost text-xs flex items-center gap-1.5 shadow-xs"
                  title={isSignedIn ? 'Copy live invite link' : 'Sign in to share live'}
                >
                  {copiedInvite ? <Check className="w-3.5 h-3.5" /> : <Link2 className="w-3.5 h-3.5" />}
                  <span className="hidden sm:inline">{copiedInvite ? 'Link Copied' : 'Invite'}</span>
                </button>
                {activeIsOwner ? (
                  <>
                    <button
                      type="button"
                      onClick={() => openEditGroupModal(activeGroup)}
                      className="min-w-10 min-h-10 p-2.5 btn-ghost flex items-center justify-center"
                      title="Edit trip or group & manage members"
                      aria-label="Edit trip or group"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGroup(activeGroup.id)}
                      className="min-w-10 min-h-10 p-2.5 btn-danger flex items-center justify-center"
                      title="Delete trip or group"
                      aria-label="Delete trip or group"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                ) : !confirmLeave ? (
                  <button
                    type="button"
                    onClick={() => setConfirmLeave(true)}
                    className="min-h-10 px-3 py-2 btn-ghost text-xs flex items-center gap-1.5"
                    title="Leave shared split"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      void onLeaveGroup(activeGroup.id);
                      setConfirmLeave(false);
                    }}
                    className="min-h-10 px-3 py-2 btn-danger text-xs font-semibold"
                  >
                    Confirm Leave?
                  </button>
                )}
              </div>
            </div>

            {/* Member Join Status Strip */}
            <div className="flex flex-wrap items-center gap-1.5">
              {activeGroup.members.map((m) => {
                const isJoined = Boolean(m.joined || m.isSelf || m.isHost);
                const memberState: 'accepted' | 'invited' | 'idle' = isJoined
                  ? 'accepted'
                  : activeGroup.inviteSent
                  ? 'invited'
                  : 'idle';
                const label = m.isSelf
                  ? m.originalName && m.originalName.toLowerCase() !== 'you'
                    ? `You (${m.originalName})`
                    : 'You'
                  : m.name;
                return (
                  <span
                    key={m.id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold ${
                      memberState === 'accepted'
                        ? 'bg-white/90 dark:bg-[#1F2636] text-[#141923] dark:text-white'
                        : 'bg-white/60 dark:bg-[#1F2636]/60 text-[#586377] dark:text-[#A6B1C4]'
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        memberState === 'accepted'
                          ? 'bg-[#34A877]'
                          : memberState === 'invited'
                          ? 'bg-[#E5A93C]'
                          : 'bg-[#8B95A7] dark:bg-[#7D899E]'
                      }`}
                    />
                    <span>{m.emoji ?? '🧑'}</span>
                    <span>{label}</span>
                    {m.isHost && <span className="text-[10px] opacity-75">· Host</span>}
                    {memberState === 'accepted' && !m.isHost && (
                      <span className="text-[10px] text-[#2D755C] dark:text-[#84D1B5]">Joined</span>
                    )}
                    {memberState === 'invited' && (
                      <span className="text-[10px] text-[#A66E12] dark:text-[#F5CC7A]">Invited</span>
                    )}
                  </span>
                );
              })}
            </div>

            {/* Net Position & Actions */}
            <div className="p-3.5 rounded-2xl bg-white/85 dark:bg-[#1F2636] flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="type-eyebrow text-[#586377] dark:text-[#A6B1C4]">
                  Your Net Balance
                </span>
                <p
                  className={`font-num text-xl sm:text-2xl font-bold tabular-nums mt-0.5 ${
                    summary.selfNet > 0.01
                      ? 'text-[#2D755C] dark:text-[#84D1B5]'
                      : summary.selfNet < -0.01
                      ? 'text-[#B5436B] dark:text-[#FF9EBF]'
                      : 'text-[#171C26] dark:text-white'
                  }`}
                >
                  {summary.selfNet > 0.01
                    ? `You will get ${formatINR(summary.selfNet, hideAmounts, decimals, curSymbol)}`
                    : summary.selfNet < -0.01
                    ? `You need to give ${formatINR(Math.abs(summary.selfNet), hideAmounts, decimals, curSymbol)}`
                    : 'All settled'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleShareSummary}
                  className="px-3 py-2 rounded-2xl bg-[#F5F7FC] dark:bg-[#161B26] text-xs font-semibold text-[#171C26] dark:text-white shadow-xs flex items-center gap-1.5"
                >
                  {copiedSummary ? (
                    <Check className="w-3.5 h-3.5 text-[#5EA38C]" />
                  ) : (
                    <Share2 className="w-3.5 h-3.5" />
                  )}
                  {copiedSummary ? 'Copied!' : 'WhatsApp'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    playModalOpenChime(settings.soundEffects);
                    openAddExpense();
                  }}
                  className="px-3.5 py-2 rounded-2xl accent-btn text-xs font-semibold flex items-center gap-1 tactile-press"
                >
                  <Plus className="w-3.5 h-3.5" /> Add Bill
                </button>
              </div>
            </div>

            {/* Dedicated Section 4 Sub-Tabs: Ledger | Analysis | Overview */}
            <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-white/70 dark:bg-[#1F2636]">
              {[
                { id: 'ledger', label: 'Ledger', icon: ListChecks },
                { id: 'analysis', label: 'Analysis', icon: BarChart3 },
                { id: 'overview', label: 'Overview', icon: Table2 },
              ].map((t) => {
                const Icon = t.icon;
                const active = subTab === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      playPopTick(settings.soundEffects);
                      setSubTab(t.id as SplitSubTab);
                    }}
                    className={`py-2 rounded-xl font-label text-xs font-semibold flex items-center justify-center gap-1.5 tactile-press ${
                      active
                        ? 'accent-btn shadow-xs'
                        : 'text-[#647084] dark:text-[#9AA5B8]'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* SUB-TAB 1: LEDGER */}
          {subTab === 'ledger' && (
            <div className="space-y-4">
              {summary.settlements.length > 0 && (
                <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 shadow-xs border border-black/5 dark:border-white/5 space-y-2.5">
                  <h3 className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                    Pending Settlements
                  </h3>
                  {summary.settlements.map((s) => {
                    const rowKey = `${s.fromId}-${s.toId}`;
                    const isSelfPayer = activeGroup.members.some(
                      (m) => m.id === s.fromId && (m.isSelf || m.id === 'me')
                    );
                    const isEditing = settlingKey === rowKey;
                    const parsedPartial = Number(settleAmountInput);
                    const validAmount =
                      isEditing && Number.isFinite(parsedPartial) && parsedPartial > 0
                        ? Math.min(s.amount, Math.round(parsedPartial * 100) / 100)
                        : s.amount;
                    const isPartialPay = validAmount < s.amount - 0.01;
                    const upiHref = `upi://pay?${
                      settleUpiInput.trim() ? `pa=${encodeURIComponent(settleUpiInput.trim())}&` : ''
                    }pn=${encodeURIComponent(s.toName)}&am=${validAmount.toFixed(2)}&cu=INR&tn=${encodeURIComponent(
                      `LekkaChara: ${activeDisplayTitle}`
                    )}`;

                    return (
                      <div
                        key={rowKey}
                        className="px-3.5 py-2.5 rounded-2xl bg-[#FFF5DF]/80 dark:bg-[#382F1B]/70 text-xs space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-1.5 font-semibold text-[#171C26] dark:text-white min-w-0">
                            <span>{s.fromName}</span>
                            <span className="text-[#586377] dark:text-[#A6B1C4] font-normal">
                              {s.fromName === 'You' || s.fromName.startsWith('You (')
                                ? 'need to give'
                                : 'needs to give'}
                            </span>
                            <span>{s.toName}</span>
                            <span className="font-num font-bold tabular-nums text-[#A66E12] dark:text-[#F5CC7A] ml-0.5">
                              {formatINR(s.amount, hideAmounts, decimals, curSymbol)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {isSelfPayer && (
                              <a
                                href={upiHref}
                                onClick={() => playPopTick(settings.soundEffects)}
                                className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#1F2636] text-[#25589E] dark:text-[#8FC0FF] border border-[#C3DCFC]/70 dark:border-white/10 text-xs font-semibold flex items-center gap-1 shadow-2xs tactile-press"
                                title="Open BHIM / UPI app to pay"
                              >
                                <Smartphone className="w-3.5 h-3.5" /> Pay UPI
                              </a>
                            )}
                            <button
                              type="button"
                              onClick={() => {
                                playPopTick(settings.soundEffects);
                                if (isEditing) {
                                  setSettlingKey(null);
                                } else {
                                  setSettlingKey(rowKey);
                                  setSettleAmountInput(String(s.amount));
                                  setSettleUpiInput('');
                                }
                              }}
                              className="px-2.5 py-1.5 btn-soft text-xs font-semibold flex items-center gap-1 shadow-xs tactile-press"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              {isEditing ? 'Cancel' : 'Settle'}
                            </button>
                          </div>
                        </div>

                        {isEditing && (
                          <div className="pt-2 border-t border-black/8 dark:border-white/10 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex items-center gap-1.5 flex-1 min-w-[140px]">
                                <span className="text-[11px] font-semibold text-[#586377] dark:text-[#A6B1C4] shrink-0">
                                  Amount ({curSymbol})
                                </span>
                                <input
                                  type="number"
                                  step="0.01"
                                  min="0.01"
                                  max={s.amount}
                                  aria-label="Settlement amount"
                                  value={settleAmountInput}
                                  onChange={(e) => setSettleAmountInput(e.target.value)}
                                  className="w-full px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#161B26] font-num text-xs font-bold outline-none border border-black/10 dark:border-white/15"
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => setSettleAmountInput(String(Math.round((s.amount / 2) * 100) / 100))}
                                className="px-2 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-[11px] font-semibold border border-black/10 dark:border-white/10 tactile-press"
                              >
                                Half
                              </button>
                              <button
                                type="button"
                                onClick={() => setSettleAmountInput(String(s.amount))}
                                className="px-2 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-[11px] font-semibold border border-black/10 dark:border-white/10 tactile-press"
                              >
                                Full
                              </button>
                            </div>

                            {isSelfPayer && (
                              <div className="flex flex-wrap items-center gap-2">
                                <input
                                  type="text"
                                  value={settleUpiInput}
                                  onChange={(e) => setSettleUpiInput(e.target.value)}
                                  placeholder={`Optional ${s.toName} UPI ID (e.g. name@upi)`}
                                  className="flex-1 min-w-[170px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#161B26] text-[11px] outline-none border border-black/10 dark:border-white/15"
                                />
                                <a
                                  href={upiHref}
                                  onClick={() => playPopTick(settings.soundEffects)}
                                  className="px-2.5 py-1.5 rounded-xl bg-[#E8F2FF] dark:bg-[#1E2E45] text-[#25589E] dark:text-[#8FC0FF] text-[11px] font-bold flex items-center gap-1 tactile-press"
                                >
                                  <span>Pay {formatINR(validAmount, hideAmounts, decimals, curSymbol)}</span>
                                  <ExternalLink className="w-3 h-3" />
                                </a>
                              </div>
                            )}

                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  void handleSettle(
                                    s.fromId,
                                    s.toId,
                                    validAmount,
                                    s.fromName,
                                    s.toName,
                                    isPartialPay
                                  )
                                }
                                disabled={!Number.isFinite(parsedPartial) || parsedPartial <= 0}
                                className="px-3 py-1.5 rounded-xl accent-btn text-xs font-bold flex items-center gap-1.5 tactile-press disabled:opacity-50"
                              >
                                <Check className="w-3.5 h-3.5" />
                                {isPartialPay
                                  ? `Record Partial (${formatINR(validAmount, hideAmounts, decimals, curSymbol)})`
                                  : `Record Full (${formatINR(validAmount, hideAmounts, decimals, curSymbol)})`}
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="rounded-3xl bg-white dark:bg-[#161B26] p-4 sm:p-5 shadow-xs border border-black/5 dark:border-white/5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                    {activeDisplayTitle} Bills ({filteredExpenses.length})
                  </h3>
                  <div className="flex gap-1.5">
                    <select
                      value={catFilter}
                      onChange={(e) => setCatFilter(e.target.value)}
                      className="px-2.5 py-1 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
                    >
                      <option value="All">All Categories</option>
                      {summary.categoryTotals.map((c) => (
                        <option key={c.category} value={c.category}>
                          {c.category}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {filteredExpenses.length === 0 ? (
                  <div className="py-8 text-center">
                    <Users className="w-8 h-8 text-[#9B89D9] mx-auto mb-2" />
                    <p className="font-display text-sm font-bold text-[#171C26] dark:text-white">
                      No bills in {activeDisplayTitle} yet
                    </p>
                    <p className="text-xs text-[#647084] dark:text-[#9AA5B8] mt-1">
                      Tap “Add Bill” to start logging shared expenses.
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
                              <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                                {formatDateDMY(exp.expenseDate)} • {exp.categoryName} •{' '}
                                <strong>{payer?.name ?? 'Someone'}</strong> paid
                                {!exp.isSettlement &&
                                  ` • Your share: ${formatINR(myShare, hideAmounts, decimals, curSymbol)}`}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-sm font-bold tabular-nums text-[#171C26] dark:text-white mr-1">
                              {formatINR(exp.amount, hideAmounts, decimals, curSymbol)}
                            </span>
                            {!exp.isSettlement && (
                              <button
                                type="button"
                                onClick={() => openEditExpense(exp)}
                                className="min-w-10 min-h-10 p-2.5 btn-ghost flex items-center justify-center"
                                title="Edit split"
                                aria-label="Edit split"
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onDeleteSplitExpense(exp.id)}
                              className="min-w-10 min-h-10 p-2.5 btn-danger flex items-center justify-center"
                              title="Delete split"
                              aria-label="Delete split"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB-TAB 2: DEDICATED SPLIT / TRIP ANALYSIS */}
          {subTab === 'analysis' && splitAnalytics && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-3xl bg-[#EFEAFF]/80 dark:bg-[#241E38] p-3.5 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold text-[#6248B5] dark:text-[#C5B6FF] block">
                    Total Spend
                  </span>
                  <p className="font-num text-[clamp(1rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#171C26] dark:text-white mt-2">
                    {formatINR(summary.totalGroupSpend, hideAmounts, decimals, curSymbol)}
                  </p>
                </div>
                <div className="rounded-3xl bg-[#E8F2FF]/80 dark:bg-[#1A263A] p-3.5 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold text-[#2E64AD] dark:text-[#8FC0FF] block">
                    Bills Logged
                  </span>
                  <p className="font-num text-[clamp(1rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#171C26] dark:text-white mt-2">
                    {splitAnalytics.billCount}
                  </p>
                </div>
                <div className="rounded-3xl bg-[#E6F4EE]/80 dark:bg-[#182B25] p-3.5 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold text-[#2D755C] dark:text-[#84D1B5] block">
                    Avg / Bill
                  </span>
                  <p className="font-num text-[clamp(1rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#171C26] dark:text-white mt-2">
                    {formatINR(splitAnalytics.avgPerBill, hideAmounts, decimals, curSymbol)}
                  </p>
                </div>
                <div className="rounded-3xl bg-[#FFEFE6]/80 dark:bg-[#2F211B] p-3.5 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold text-[#B8572A] dark:text-[#FFB08A] block">
                    Top Contributor
                  </span>
                  <p className="font-num text-xs sm:text-sm font-bold leading-snug text-[#171C26] dark:text-white mt-2 break-words">
                    {splitAnalytics.topPayer
                      ? `${splitAnalytics.topPayer.name} (${formatINR(splitAnalytics.topPayer.paid, hideAmounts, 0, curSymbol)})`
                      : '—'}
                  </p>
                </div>
              </div>

              {/* Member Paid vs Share Bar Chart */}
              <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
                <h3 className="font-display text-sm font-bold text-[#171C26] dark:text-white mb-3">
                  Who Paid vs. Fair Share
                </h3>
                <div className="h-56 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={splitAnalytics.memberChart}>
                      <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
                      <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                      <YAxis tick={{ fontSize: 10 }} width={46} />
                      <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
                      <Bar dataKey="paid" name="Paid" fill="#5EA38C" radius={[6, 6, 0, 0]} />
                      <Bar dataKey="share" name="Share Amount" fill="#9B89D9" radius={[6, 6, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              {/* Category Pie + Daily Trip Spend Trend */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
                  <h3 className="font-display text-sm font-bold text-[#171C26] dark:text-white mb-3">
                    {activeDisplayTitle} Categories
                  </h3>
                  {splitAnalytics.catPie.length === 0 ? (
                    <p className="text-xs text-[#647084] py-10 text-center">No categorised bills yet.</p>
                  ) : (
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      <div className="w-40 h-40 shrink-0">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={splitAnalytics.catPie}
                              dataKey="value"
                              nameKey="name"
                              innerRadius={38}
                              outerRadius={64}
                              paddingAngle={3}
                            >
                              {splitAnalytics.catPie.map((c) => (
                                <Cell key={c.name} fill={c.color} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="flex-1 w-full space-y-2">
                        {splitAnalytics.catPie.map((c) => (
                          <div key={c.name} className="flex justify-between text-xs">
                            <span className="font-medium">
                              {c.icon} {c.name}
                            </span>
                            <span className="tabular-nums text-[#647084]">
                              {formatINR(c.value, hideAmounts, decimals, curSymbol)} ({c.pct}%)
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5">
                  <h3 className="font-display text-sm font-bold text-[#171C26] dark:text-white mb-3">
                    Spend Timeline
                  </h3>
                  {splitAnalytics.dailyTrend.length === 0 ? (
                    <p className="text-xs text-[#647084] py-10 text-center">Add bills to see daily trend.</p>
                  ) : (
                    <div className="h-44 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={splitAnalytics.dailyTrend}>
                          <CartesianGrid strokeDasharray="3 3" strokeOpacity={0.12} />
                          <XAxis dataKey="date" tick={{ fontSize: 10 }} />
                          <YAxis tick={{ fontSize: 10 }} width={40} />
                          <Tooltip formatter={(val) => `${curSymbol}${Number(val).toLocaleString('en-IN')}`} />
                          <Area
                            type="monotone"
                            dataKey="amount"
                            stroke="#6E9FE0"
                            fill="#6E9FE0"
                            fillOpacity={0.2}
                          />
                        </AreaChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* SUB-TAB 3: EXPENSES OVERVIEW TABLE & EXPORT */}
          {subTab === 'overview' && (
            <div className="rounded-3xl bg-white dark:bg-[#161B26] p-5 shadow-xs border border-black/5 dark:border-white/5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-sm font-bold text-[#171C26] dark:text-white">
                    {activeDisplayTitle} — Expenses Overview
                  </h3>
                  <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                    Complete breakdown per member & exportable statement
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      exportSplitReportPdf(
                        { ...activeGroup, name: activeDisplayTitle },
                        groupExpenses,
                        curSymbol
                      )
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#FFEAF1] dark:bg-[#3B222C] text-[#B5436B] dark:text-[#FF9EBF] text-xs font-semibold flex items-center gap-1"
                  >
                    <FileText className="w-3.5 h-3.5" /> PDF Report
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      exportSplitGroupToExcel(activeDisplayTitle, activeGroup.members, groupExpenses)
                    }
                    className="px-3 py-1.5 rounded-xl bg-[#E6F4EE] dark:bg-[#1E332B] text-[#2D755C] dark:text-[#84D1B5] text-xs font-semibold flex items-center gap-1"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" /> Excel (.xlsx)
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <select
                  value={memberFilter}
                  onChange={(e) => setMemberFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
                >
                  <option value="All">Paid by: Everyone</option>
                  {activeGroup.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      Paid by: {m.name}
                    </option>
                  ))}
                </select>
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-medium outline-none"
                >
                  <option value="All">Category: All</option>
                  {summary.categoryTotals.map((c) => (
                    <option key={c.category} value={c.category}>
                      {c.category}
                    </option>
                  ))}
                </select>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-black/8 dark:border-white/10 text-[#647084] dark:text-[#9AA5B8]">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">Item</th>
                      <th className="py-2 pr-3">Category</th>
                      <th className="py-2 pr-3">Paid By</th>
                      {activeGroup.members.map((m) => (
                        <th key={m.id} className="py-2 pr-3 text-right">
                          {m.name}
                        </th>
                      ))}
                      <th className="py-2 text-right">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black/5 dark:divide-white/5">
                    {filteredExpenses.map((e) => {
                      const payer = activeGroup.members.find((m) => m.id === e.paidByMemberId)?.name ?? '—';
                      return (
                        <tr key={e.id}>
                          <td className="py-2.5 pr-3 whitespace-nowrap text-[#647084]">
                            {formatDateDMY(e.expenseDate)}
                          </td>
                          <td className="py-2.5 pr-3 font-semibold">{e.title}</td>
                          <td className="py-2.5 pr-3">{e.categoryName}</td>
                          <td className="py-2.5 pr-3">{payer}</td>
                          {activeGroup.members.map((m) => (
                            <td key={m.id} className="py-2.5 pr-3 text-right tabular-nums text-[#647084]">
                              {formatINR(e.splits[m.id] ?? 0, hideAmounts, decimals, curSymbol)}
                            </td>
                          ))}
                          <td className="py-2.5 text-right font-bold tabular-nums">
                            {formatINR(e.amount, hideAmounts, decimals, curSymbol)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      {/* Modal: Overall Pay & Receive (Balance Across Splits) */}
      {portfolioOpen &&
        groups.length > 0 &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
            <div className="w-full sm:max-w-lg max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-5 sm:p-6 shadow-2xl animate-sheet-up space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="type-eyebrow" style={{ color: 'var(--accent-primary)' }}>
                    Overall Pay &amp; Receive
                  </p>
                  <h2 className="font-heading text-base font-bold text-[#141923] dark:text-white">
                    Balance Across Splits
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <select
                    aria-label="Filter balance scope"
                    value={scopeFilter}
                    onChange={(e) => {
                      playPopTick(settings.soundEffects);
                      setScopeFilter(e.target.value as SplitScopeFilter);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs font-semibold text-[#141923] dark:text-white outline-none"
                  >
                    <option value="all">All Workspaces</option>
                    <option value="person">1-on-1 Only</option>
                    <option value="trip">Trips Only</option>
                    <option value="group">Groups Only</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => setPortfolioOpen(false)}
                    className="p-2 rounded-full text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl bg-[#E6F4EE]/90 dark:bg-[#1E332B]/85 px-2.5 py-3 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold leading-tight text-[#256750] dark:text-[#84D1B5]">
                    To Receive
                  </span>
                  <p className="font-num text-[clamp(0.9rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#256750] dark:text-[#84D1B5] mt-2">
                    {formatINR(overallPortfolio.toReceive, hideAmounts, decimals, curSymbol)}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#FFEAF1]/90 dark:bg-[#3B222C]/85 px-2.5 py-3 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold leading-tight text-[#A8385E] dark:text-[#FF9EBF]">
                    To Give
                  </span>
                  <p className="font-num text-[clamp(0.9rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap text-[#A8385E] dark:text-[#FF9EBF] mt-2">
                    {formatINR(overallPortfolio.toPay, hideAmounts, decimals, curSymbol)}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#E8F2FF]/90 dark:bg-[#1E2E45]/85 px-2.5 py-3 flex flex-col justify-between min-w-0">
                  <span className="font-label text-[11px] font-bold leading-tight text-[#25589E] dark:text-[#8FC0FF]">
                    Net Balance
                  </span>
                  <p
                    className={`font-num text-[clamp(0.95rem,3.6vw,1.15rem)] font-bold tabular-nums leading-none whitespace-nowrap mt-2 ${
                      overallPortfolio.netBalance > 0.01
                        ? 'text-[#256750] dark:text-[#84D1B5]'
                        : overallPortfolio.netBalance < -0.01
                        ? 'text-[#A8385E] dark:text-[#FF9EBF]'
                        : 'text-[#141923] dark:text-white'
                    }`}
                  >
                    {overallPortfolio.netBalance > 0.01 ? '+' : ''}
                    {formatINR(overallPortfolio.netBalance, hideAmounts, decimals, curSymbol)}
                  </p>
                </div>
              </div>

              {overallPortfolio.scoped.length === 0 ? (
                <p className="text-xs text-[#647084] dark:text-[#9AA5B8] py-2">
                  No workspaces in this filter yet.
                </p>
              ) : (
                <div className="space-y-2 pt-0.5">
                  {overallPortfolio.scoped.map(({ group: g, selfNet }) => {
                    const stats = getGroupJoinStats(g);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => {
                          playPopTick(settings.soundEffects);
                          setCategoryTab(g.groupType);
                          setActiveGroupId(g.id);
                          setCatFilter('All');
                          setMemberFilter('All');
                          setPortfolioOpen(false);
                        }}
                        className={`w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-2 text-left text-xs border transition tactile-press ${
                          activeGroup?.id === g.id
                            ? 'btn-soft border-[var(--accent-primary)]/40'
                            : 'btn-ghost border-transparent'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="text-base shrink-0">{g.avatarEmoji}</span>
                          <div className="min-w-0">
                            <span className="font-semibold block truncate">{displayWorkspaceTitle(g)}</span>
                            <span className="text-xs opacity-70 capitalize">
                              {g.groupType === 'person' ? '1-on-1' : g.groupType}
                              {!isGroupCreator(g) && g.creatorName ? ` • by ${g.creatorName}` : ''}
                              {isSignedIn ? ` • ${stats.joinedCount}/${stats.totalMembers} joined` : ''}
                            </span>
                          </div>
                        </div>
                        <span
                          className={`font-num text-xs font-bold whitespace-nowrap shrink-0 px-2.5 py-1 rounded-full ${
                            selfNet > 0.01
                              ? 'bg-[#E6F4EE] text-[#256750] dark:bg-[#1E332B] dark:text-[#84D1B5]'
                              : selfNet < -0.01
                              ? 'bg-[#FFEAF1] text-[#A8385E] dark:bg-[#3B222C] dark:text-[#FF9EBF]'
                              : 'bg-black/5 dark:bg-white/10 text-[#647084] dark:text-[#9AA5B8]'
                          }`}
                        >
                          {selfNet > 0.01
                            ? `Get ${formatINR(selfNet, hideAmounts, decimals, curSymbol)}`
                            : selfNet < -0.01
                            ? `Give ${formatINR(Math.abs(selfNet), hideAmounts, decimals, curSymbol)}`
                            : 'Settled'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Modal: Join Shared Group by Code (Lookup + Identity Confirmation Prompt) */}
      {joinOpen &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-6 shadow-2xl animate-sheet-up">
            <div className="flex items-center justify-between mb-3">
              <h3 className="font-display text-base font-bold text-[#141923] dark:text-white">
                Accept Split Invitation
              </h3>
              <button
                type="button"
                onClick={() => {
                  setJoinOpen(false);
                  setLookupPreview(null);
                  setJoinError(null);
                }}
                className="p-2 text-[#647084]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!isSignedIn ? (
              <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                Please sign in via Cloud Sync first so your splits stay synchronized across phones.
              </p>
            ) : !lookupPreview ? (
              <form onSubmit={handleLookupSubmit} className="space-y-3">
                <p className="text-xs text-[#647084] dark:text-[#9AA5B8]">
                  Enter the 6-character invite code shared by your friend. You will choose your name before joining.
                </p>
                <input
                  type="text"
                  required
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase());
                    setJoinError(null);
                  }}
                  placeholder="e.g. CKHD68"
                  className="w-full px-4 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-sm font-bold tracking-widest uppercase outline-none"
                />
                {joinError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
                    {joinError}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={lookupLoading}
                  className="w-full py-3 rounded-2xl accent-btn text-sm font-semibold flex items-center justify-center gap-1.5 disabled:opacity-60"
                >
                  <Search className="w-4 h-4" />
                  {lookupLoading ? 'Checking code...' : 'Find Split'}
                </button>
              </form>
            ) : (
              <div className="space-y-4">
                <div className="p-3.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] flex items-center gap-3">
                  <span className="text-2xl">{lookupPreview.avatar_emoji}</span>
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#141923] dark:text-white truncate">
                      {lookupPreview.is_direct_person && !lookupPreview.is_owner
                        ? `${lookupPreview.creator_name} (1-on-1)`
                        : lookupPreview.name}
                    </p>
                    <p className="text-xs text-[#586377] dark:text-[#A6B1C4]">
                      Invited by <strong>{lookupPreview.creator_name}</strong> •{' '}
                      {lookupPreview.is_direct_person
                        ? '1-on-1 Split'
                        : lookupPreview.group_type === 'trip'
                        ? 'Trip'
                        : 'Group'}
                    </p>
                  </div>
                </div>

                {lookupPreview.is_owner ? (
                  <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2.5 rounded-xl">
                    You are the creator of this split workspace.
                  </p>
                ) : lookupPreview.already_joined ? (
                  <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2.5 rounded-xl">
                    You have already joined this split!
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    <p className="text-xs font-semibold text-[#586377] dark:text-[#A6B1C4] flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4 shrink-0 text-[#5EA38C]" />
                      {lookupPreview.is_direct_person
                        ? `Accept 1-on-1 invitation (strictly 2 people). Select your name:`
                        : `Accept invitation — select your name from ${lookupPreview.creator_name}’s list:`}
                    </p>
                    <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                      {lookupPreview.members
                        .filter((m) => m.id !== 'me' && !m.isSelf)
                        .map((m) => {
                          const disabled = Boolean(m.claimed && !m.claimedByMe);
                          const selected = selectedJoinMemberId === m.id;
                          return (
                            <button
                              key={m.id}
                              type="button"
                              disabled={disabled}
                              onClick={() => setSelectedJoinMemberId(m.id)}
                              className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2 border transition ${
                                selected
                                  ? 'btn-soft border-[var(--accent-primary)]'
                                  : disabled
                                  ? 'bg-[#F5F7FC]/50 dark:bg-[#1F2636]/50 text-[#9AA5B8] border-transparent opacity-60 cursor-not-allowed'
                                  : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#141923] dark:text-white border-transparent'
                              }`}
                            >
                              <span className="flex items-center gap-2">
                                <span>{m.emoji ?? '🧑'}</span>
                                <span>{m.name}</span>
                              </span>
                              <span className="text-xs">
                                {disabled ? 'Already joined' : selected ? 'Selected ✓' : 'Select'}
                              </span>
                            </button>
                          );
                        })}

                      {!lookupPreview.is_direct_person && (
                        <>
                          <button
                            type="button"
                            onClick={() => setSelectedJoinMemberId('__NEW__')}
                            className={`w-full px-3.5 py-2.5 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2 border transition ${
                              selectedJoinMemberId === '__NEW__'
                                ? 'btn-soft border-[var(--accent-primary)]'
                                : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#586377] dark:text-[#A6B1C4] border-transparent'
                            }`}
                          >
                            <span>+ My name is not listed — join with my name</span>
                            <span>{selectedJoinMemberId === '__NEW__' ? 'Selected ✓' : ''}</span>
                          </button>

                          {selectedJoinMemberId === '__NEW__' && (
                            <input
                              type="text"
                              value={customJoinName}
                              onChange={(e) => setCustomJoinName(e.target.value)}
                              placeholder="Enter your name to join"
                              className="w-full px-3.5 py-2 rounded-xl bg-[#F5F7FC] dark:bg-[#1F2636] border border-[var(--accent-primary)]/40 text-xs font-medium outline-none"
                            />
                          )}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {joinError && (
                  <p className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 rounded-xl">
                    {joinError}
                  </p>
                )}
                {joinMsg && (
                  <p className="text-xs text-[#2D755C] dark:text-[#84D1B5] bg-[#E6F4EE] dark:bg-[#1E332B] px-3 py-2 rounded-xl">
                    {joinMsg}
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLookupPreview(null);
                      setJoinError(null);
                    }}
                    className="px-4 py-3 btn-ghost text-xs font-semibold"
                  >
                    Back
                  </button>
                  <button
                    type="button"
                    disabled={joinSubmitting}
                    onClick={() => void handleConfirmJoin()}
                    className="flex-1 py-3 rounded-2xl accent-btn text-sm font-semibold disabled:opacity-60"
                  >
                    {joinSubmitting
                      ? 'Accepting...'
                      : lookupPreview.is_owner || lookupPreview.already_joined
                      ? 'Open Split'
                      : lookupPreview.is_direct_person
                      ? `Accept & Join as ${
                          lookupPreview.members.find((m) => m.id === selectedJoinMemberId)?.name ??
                          lookupPreview.name
                        }`
                      : selectedJoinMemberId === '__NEW__'
                      ? `Accept & Join as ${customJoinName.trim() || 'Member'}`
                      : `Accept & Join as ${
                          lookupPreview.members.find((m) => m.id === selectedJoinMemberId)?.name ??
                          'Selected'
                        }`}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>,
        document.body
      )}

      {/* Modal: New / Edit Trip, Person, or Group (Creator Full Authority) */}
      {groupModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-md max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-5 sm:p-6 shadow-2xl animate-sheet-up">
            <div className="sticky top-0 z-10 bg-white dark:bg-[#161B26] pb-3 mb-3 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#171C26] dark:text-white">
                {editingGroupId ? 'Edit Trip / Split Group' : 'New Trip, Person or Group'}
              </h3>
              <button
                type="button"
                onClick={() => setGroupModalOpen(false)}
                className="p-2 rounded-full text-[#647084] hover:bg-black/5 dark:hover:bg-white/10"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!editingGroupId && (
              <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-[#F0F2F7] dark:bg-[#1F2636] mb-4">
                {[
                  { id: 'trip', label: '✈️ Trip' },
                  { id: 'person', label: '🧑 1-on-1' },
                  { id: 'group', label: '🏠 Group' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setGroupType(opt.id as GroupKind);
                      setGroupEmoji(opt.id === 'trip' ? '✈️' : opt.id === 'person' ? '🧑' : '🏠');
                    }}
                    className={`py-2 rounded-xl text-xs font-semibold ${
                      groupType === opt.id ? 'bg-white dark:bg-[#161B26] shadow-xs' : 'text-[#647084]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            )}

            <form onSubmit={handleSaveGroup} className="space-y-3.5">
              <input
                type="text"
                required
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
                placeholder={
                  groupType === 'person'
                    ? 'Friend name (e.g. Ananya, Karthik)'
                    : groupType === 'trip'
                    ? 'Trip name (e.g. Coorg Trip, Pondy Weekend)'
                    : 'Group name (e.g. Flatmates, Office Lunch)'
                }
                className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-sm outline-none"
              />

              {groupType === 'person' ? (
                <>
                  <input
                    type="text"
                    maxLength={80}
                    value={groupTagline}
                    onChange={(e) => setGroupTagline(e.target.value)}
                    placeholder="Tagline about them (e.g. Chai buddy, Hostel roommate)"
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
                  />

                  {editingGroupId && memberDrafts.length > 1 && (
                    <div className="p-3 rounded-2xl bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 space-y-2">
                      <p className="text-xs font-semibold text-rose-600 dark:text-rose-300">
                        1-on-1 allows only 2 people. Remove extra entry below:
                      </p>
                      {memberDrafts.map((m, idx) => (
                        <div key={m.id} className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-[#141923] dark:text-white">
                            {m.emoji ?? '🧑'} {m.name} {idx === 0 ? '(Kept friend)' : '(Extra)'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setMemberDrafts((prev) => prev.filter((x) => x.id !== m.id))
                            }
                            className="min-w-10 min-h-10 px-2.5 py-1.5 btn-danger text-xs flex items-center gap-1"
                            title={`Remove ${m.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
                  {/* Interactive Creator Member Manager */}
                  <div className="p-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-2.5">
                    <span className="block text-xs font-semibold text-[#586377] dark:text-[#A6B1C4]">
                      Members (Creator controls add / rename / remove)
                    </span>

                    <div className="px-3 py-2 rounded-xl bg-white/75 dark:bg-[#161B26] text-xs font-semibold flex items-center justify-between">
                      <span>🧑 You (Creator)</span>
                      <span className="text-xs text-[#5EA38C]">Admin</span>
                    </div>

                    {memberDrafts.map((m) => (
                      <div key={m.id} className="flex items-center gap-2">
                        <input
                          type="text"
                          value={m.name}
                          onChange={(e) =>
                            setMemberDrafts((prev) =>
                              prev.map((x) => (x.id === m.id ? { ...x, name: e.target.value } : x))
                            )
                          }
                          className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs font-medium outline-none"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setMemberDrafts((prev) => prev.filter((x) => x.id !== m.id))
                          }
                          className="min-w-10 min-h-10 p-2 btn-danger flex items-center justify-center shrink-0"
                          title={`Remove ${m.name}`}
                          aria-label={`Remove ${m.name}`}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))}

                    <div className="flex gap-2 pt-0.5">
                      <input
                        type="text"
                        value={newMemberName}
                        onChange={(e) => setNewMemberName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            addDraftMember();
                          }
                        }}
                        placeholder="Add person name (e.g. Karthik)"
                        className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-[#161B26] text-xs outline-none"
                      />
                      <button
                        type="button"
                        onClick={addDraftMember}
                        className="px-3 py-2 btn-soft text-xs font-semibold flex items-center gap-1 shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add
                      </button>
                    </div>
                  </div>

                  <input
                    type="number"
                    min="0"
                    value={budgetLimitInput}
                    onChange={(e) => setBudgetLimitInput(e.target.value)}
                    placeholder="Optional trip/group budget ₹ (e.g. 15000)"
                    className="w-full px-3.5 py-2.5 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] text-xs outline-none"
                  />
                </>
              )}

              <div>
                <span className="block text-xs font-semibold text-[#647084] mb-1.5">
                  Choose Avatar ({AVATAR_EMOJIS.length} realistic options)
                </span>
                <div className="grid grid-cols-6 sm:grid-cols-8 gap-1.5 max-h-36 overflow-y-auto p-1">
                  {AVATAR_EMOJIS.map((em, idx) => (
                    <button
                      key={`${em}-${idx}`}
                      type="button"
                      onClick={() => setGroupEmoji(em)}
                      className={`h-9 rounded-xl text-lg flex items-center justify-center transition ${
                        groupEmoji === em
                          ? 'accent-soft-pill ring-2 ring-[var(--accent-primary)] scale-105'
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
                <div className="flex flex-wrap gap-2">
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
                className="w-full py-3 rounded-2xl accent-btn text-sm font-semibold shadow-sm"
              >
                {editingGroupId ? 'Save Changes' : 'Create Shared Workspace'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}

      {/* Modal: Add / Edit Split Expense */}
      {expModalOpen &&
        activeGroup &&
        typeof document !== 'undefined' &&
        createPortal(
        <div className="fixed inset-0 z-[100] flex items-end sm:items-center justify-center bg-black/50 backdrop-blur-xs p-0 sm:p-4">
          <div className="w-full sm:max-w-lg max-h-[85dvh] overflow-y-auto overflow-x-hidden rounded-t-3xl sm:rounded-3xl bg-white dark:bg-[#161B26] p-5 sm:p-6 shadow-2xl animate-sheet-up">
            <div className="sticky top-0 z-10 bg-white dark:bg-[#161B26] pb-3 mb-3 border-b border-black/5 dark:border-white/5 flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-[#171C26] dark:text-white truncate pr-2">
                {editingExpId ? 'Edit Bill in' : 'Add Bill in'} {activeGroup.avatarEmoji} {activeGroup.name}
              </h3>
              <button
                type="button"
                onClick={() => setExpModalOpen(false)}
                className="p-2 rounded-full text-[#647084] hover:bg-black/5 dark:hover:bg-white/10 shrink-0"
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
                placeholder="What was it for? (e.g. Chai & snacks, Hotel, Auto)"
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
                      onClick={() => {
                        playPopTick(settings.soundEffects);
                        setPaidById(m.id);
                      }}
                      className={`px-3 py-1.5 rounded-2xl text-xs font-semibold tactile-press ${
                        paidById === m.id
                          ? 'accent-btn'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                      }`}
                    >
                      {m.emoji ?? '🧑'} {m.name}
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
                          : '100% Me'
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
                        playPopTick(settings.soundEffects);
                        setSplitType(opt.id as SplitType);
                        setSplitValidationErr(null);
                      }}
                      className={`py-2 px-2 rounded-xl text-[11px] font-semibold tactile-press ${
                        splitType === opt.id
                          ? 'accent-soft-pill ring-1 ring-[var(--accent-primary)]/40'
                          : 'bg-[#F5F7FC] dark:bg-[#1F2636] text-[#647084]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>

                {splitType === 'equal' && (
                  <div className="mt-2.5 p-3 rounded-2xl bg-[#F5F7FC] dark:bg-[#1F2636] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold text-[#647084]">
                        Include in Equal split ({includedIds.length}/{activeGroup.members.length})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          playPopTick(settings.soundEffects);
                          setIncludedIds(
                            includedIds.length === activeGroup.members.length
                              ? []
                              : activeGroup.members.map((m) => m.id)
                          );
                        }}
                        className="text-[11px] font-semibold"
                        style={{ color: 'var(--accent-primary)' }}
                      >
                        {includedIds.length === activeGroup.members.length ? 'Uncheck All' : 'Select All'}
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {activeGroup.members.map((m) => {
                        const checked = includedIds.includes(m.id);
                        return (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => {
                              playPopTick(settings.soundEffects);
                              toggleIncludedMember(m.id);
                            }}
                            className={`px-3 py-1.5 rounded-2xl text-xs font-semibold flex items-center gap-1.5 border tactile-press ${
                              checked
                                ? 'accent-soft-pill border-[var(--accent-primary)]/50'
                                : 'bg-white dark:bg-[#161B26] text-[#9AA5B8] border-transparent line-through opacity-65'
                            }`}
                          >
                            <span
                              className={`w-4 h-4 rounded-md flex items-center justify-center text-[10px] ${
                                checked
                                  ? 'accent-btn'
                                  : 'border border-[#9AA5B8]/50 text-transparent'
                              }`}
                            >
                              ✓
                            </span>
                            <span>{m.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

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
                          placeholder={splitType === 'percent' ? '%' : curSymbol}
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
                  <span>{receiptDataUrl || receiptPath ? 'Receipt attached' : 'Attach split bill photo'}</span>
                  <input type="file" accept="image/*" onChange={handleReceiptUpload} className="hidden" />
                </label>
              )}

              <button
                type="submit"
                className="w-full py-3.5 rounded-2xl accent-btn text-sm font-semibold shadow-sm"
              >
                {editingExpId ? 'Update Bill' : 'Save Bill'}
              </button>
            </form>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}
