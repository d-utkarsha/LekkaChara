import type { GroupKind, PastelColorKey, SplitExpense, SplitGroup, SplitMember, SplitType } from '../types';

export interface RawSplitGroupRow {
  id: string;
  user_id: string;
  name: string;
  is_direct_person: boolean;
  group_type?: GroupKind | null;
  avatar_emoji: string;
  color: PastelColorKey;
  members?: Array<{ id: string; name: string; isSelf: boolean; emoji?: string }> | null;
  tagline?: string | null;
  share_code?: string | null;
  invite_sent?: boolean | null;
  budget_limit?: number | string | null;
  trip_start_date?: string | null;
  trip_end_date?: string | null;
  creator_name?: string | null;
  created_at: string;
}

export interface RawSplitAccessRow {
  group_id: string;
  member_id: string;
  user_id: string;
  display_name?: string | null;
}

export interface RawSplitExpenseRow {
  id: string;
  group_id: string;
  title: string;
  amount: number | string;
  expense_date: string;
  category_name: string;
  paid_by_member_id: string;
  split_type: SplitType;
  splits?: Record<string, number> | null;
  is_settlement: boolean;
  receipt_path?: string | null;
  note?: string | null;
  created_at: string;
}

export function normalizeSplitGroups(
  grpData: RawSplitGroupRow[],
  accessData: RawSplitAccessRow[],
  currentUserId: string
): SplitGroup[] {
  const myAccessId = `u_${currentUserId.slice(0, 8)}`;
  const myClaimedMap = new Map<string, string>();
  const joinedMembersByGroup = new Map<string, Set<string>>();
  const joinedDisplayByGroup = new Map<string, Map<string, string>>();

  for (const row of accessData) {
    if (row.user_id === currentUserId) {
      myClaimedMap.set(row.group_id, row.member_id);
    }
    let set = joinedMembersByGroup.get(row.group_id);
    if (!set) {
      set = new Set<string>();
      joinedMembersByGroup.set(row.group_id, set);
    }
    set.add(row.member_id);

    if (row.display_name?.trim()) {
      let names = joinedDisplayByGroup.get(row.group_id);
      if (!names) {
        names = new Map<string, string>();
        joinedDisplayByGroup.set(row.group_id, names);
      }
      names.set(row.member_id, row.display_name.trim());
    }
  }

  return grpData.map((g) => {
    const isOwner = g.user_id === currentUserId;
    const claimedId = myClaimedMap.get(g.id) ?? myAccessId;
    const joinedSet = joinedMembersByGroup.get(g.id) ?? new Set<string>();
    const displayMap = joinedDisplayByGroup.get(g.id) ?? new Map<string, string>();
    const rawMembers = g.members ?? [];

    const normalizedMembers: SplitMember[] = rawMembers.map((m) => {
      const isCreatorSlot = m.id === 'me' || Boolean(m.isSelf);
      if (isOwner) {
        if (isCreatorSlot) {
          return { ...m, isSelf: true, joined: true, isHost: true };
        }
        return {
          ...m,
          isSelf: false,
          joined: joinedSet.has(m.id),
          originalName: m.name,
        };
      }

      if (isCreatorSlot) {
        return {
          ...m,
          name: g.creator_name?.trim() || 'Host',
          isSelf: false,
          joined: true,
          isHost: true,
        };
      }

      if (m.id === claimedId) {
        return {
          ...m,
          name: 'You',
          originalName: displayMap.get(m.id) || m.name,
          isSelf: true,
          joined: true,
        };
      }

      return {
        ...m,
        isSelf: false,
        joined: joinedSet.has(m.id),
        originalName: m.name,
      };
    });

    return {
      id: g.id,
      name: g.name,
      isDirectPerson: Boolean(g.is_direct_person),
      groupType: g.group_type ?? (g.is_direct_person ? 'person' : 'trip'),
      avatarEmoji: g.avatar_emoji,
      color: g.color,
      members: normalizedMembers,
      tagline: g.tagline ?? null,
      shareCode: g.share_code ?? null,
      inviteSent: Boolean(g.invite_sent),
      budgetLimit: g.budget_limit ? Number(g.budget_limit) : null,
      tripStartDate: g.trip_start_date ?? null,
      tripEndDate: g.trip_end_date ?? null,
      ownerUserId: g.user_id,
      creatorName: g.creator_name ?? null,
      createdAt: g.created_at,
    };
  });
}

export function normalizeSplitExpenses(rows: RawSplitExpenseRow[]): SplitExpense[] {
  return rows.map((se) => ({
    id: se.id,
    groupId: se.group_id,
    title: se.title,
    amount: Number(se.amount),
    expenseDate: se.expense_date,
    categoryName: se.category_name,
    paidByMemberId: se.paid_by_member_id,
    splitType: se.split_type,
    splits: se.splits ?? {},
    isSettlement: Boolean(se.is_settlement),
    receiptPath: se.receipt_path,
    note: se.note ?? '',
    createdAt: se.created_at,
  }));
}

export function getDisplayWorkspaceTitle(
  group: Pick<SplitGroup, 'name' | 'isDirectPerson' | 'ownerUserId' | 'creatorName'>,
  currentUserId?: string | null
): string {
  const isOwner = !group.ownerUserId || !currentUserId || group.ownerUserId === currentUserId;
  if (group.isDirectPerson && !isOwner) {
    return group.creatorName?.trim() || group.name;
  }
  return group.name;
}

export function getGroupJoinStats(group: Pick<SplitGroup, 'members'>): {
  totalMembers: number;
  joinedCount: number;
  otherJoined: boolean;
  allJoined: boolean;
} {
  const totalMembers = group.members.length;
  const joinedCount = group.members.filter((m) => Boolean(m.joined || m.isSelf || m.isHost)).length;
  const otherJoined = group.members.some((m) => !m.isSelf && Boolean(m.joined || m.isHost));
  return {
    totalMembers,
    joinedCount,
    otherJoined,
    allJoined: totalMembers > 0 && joinedCount >= totalMembers,
  };
}

export type InviteBadgeState = 'accepted' | 'invited' | 'idle';

export function getGroupInviteState(
  group: Pick<SplitGroup, 'members' | 'inviteSent'>
): InviteBadgeState {
  const { otherJoined } = getGroupJoinStats(group);
  if (otherJoined) return 'accepted';
  if (group.inviteSent) return 'invited';
  return 'idle';
}
