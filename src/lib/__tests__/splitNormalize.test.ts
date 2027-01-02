import { describe, expect, it } from 'vitest';
import {
  getDisplayWorkspaceTitle,
  getGroupInviteState,
  getGroupJoinStats,
  normalizeSplitGroups,
  type RawSplitAccessRow,
  type RawSplitGroupRow,
} from '../splitNormalize';

const CREATOR_ID = 'f81db67b-7ebe-4b94-bffc-7b1181dd796b';
const SHESHUNATH_ID = '3f7b3865-64e8-46b4-ace6-c31f683a232c';

const DIRECT_ROW: RawSplitGroupRow = {
  id: 'g1',
  user_id: CREATOR_ID,
  name: 'Sheshunath',
  is_direct_person: true,
  group_type: 'person',
  avatar_emoji: '🧑',
  color: 'lavender',
  creator_name: 'D Utkarsha',
  share_code: 'AWM87B',
  created_at: '2027-01-02T05:14:33Z',
  members: [
    { id: 'me', name: 'You', isSelf: true, emoji: '🧑' },
    { id: 'a9b530ea', name: 'Sheshunath', isSelf: false, emoji: '🧑' },
  ],
};

const GROUP_ROW: RawSplitGroupRow = {
  id: 'g2',
  user_id: CREATOR_ID,
  name: 'Mini Project',
  is_direct_person: false,
  group_type: 'group',
  avatar_emoji: '🏠',
  color: 'sage',
  creator_name: 'D Utkarsha',
  share_code: 'V7ESL7',
  created_at: '2026-12-31T08:45:11Z',
  members: [
    { id: 'me', name: 'You', isSelf: true, emoji: '🧑' },
    { id: 'm1', name: 'Chiranth', isSelf: false },
    { id: 'u_3f7b3865', name: 'G sheshunath', isSelf: false },
  ],
};

const ACCESS_ROWS: RawSplitAccessRow[] = [
  {
    group_id: 'g1',
    member_id: 'a9b530ea',
    user_id: SHESHUNATH_ID,
    display_name: 'Sheshunath',
  },
  {
    group_id: 'g2',
    member_id: 'u_3f7b3865',
    user_id: SHESHUNATH_ID,
    display_name: 'G sheshunath',
  },
];

describe('splitNormalize helpers', () => {
  it('shows peer name and joined badge to the creator, and inviter name + You to the joined 1-on-1 peer', () => {
    const ownerGroups = normalizeSplitGroups([DIRECT_ROW], ACCESS_ROWS, CREATOR_ID);
    expect(getDisplayWorkspaceTitle(ownerGroups[0], CREATOR_ID)).toBe('Sheshunath');
    expect(ownerGroups[0].members[0]).toMatchObject({ name: 'You', isSelf: true, joined: true, isHost: true });
    expect(ownerGroups[0].members[1]).toMatchObject({ name: 'Sheshunath', isSelf: false, joined: true });
    expect(getGroupJoinStats(ownerGroups[0])).toEqual({
      totalMembers: 2,
      joinedCount: 2,
      otherJoined: true,
      allJoined: true,
    });

    const peerGroups = normalizeSplitGroups([DIRECT_ROW], ACCESS_ROWS, SHESHUNATH_ID);
    expect(getDisplayWorkspaceTitle(peerGroups[0], SHESHUNATH_ID)).toBe('D Utkarsha');
    expect(peerGroups[0].members[0]).toMatchObject({
      name: 'D Utkarsha',
      isSelf: false,
      joined: true,
      isHost: true,
    });
    expect(peerGroups[0].members[1]).toMatchObject({
      name: 'You',
      originalName: 'Sheshunath',
      isSelf: true,
      joined: true,
    });
  });

  it('tracks joined vs invited members accurately across groups for both creator and joined members', () => {
    const peerGroups = normalizeSplitGroups([GROUP_ROW], ACCESS_ROWS, SHESHUNATH_ID);
    expect(getDisplayWorkspaceTitle(peerGroups[0], SHESHUNATH_ID)).toBe('Mini Project');
    expect(peerGroups[0].members[0]).toMatchObject({ name: 'D Utkarsha', joined: true, isHost: true, isSelf: false });
    expect(peerGroups[0].members[1]).toMatchObject({ name: 'Chiranth', joined: false, isSelf: false });
    expect(peerGroups[0].members[2]).toMatchObject({
      name: 'You',
      originalName: 'G sheshunath',
      joined: true,
      isSelf: true,
    });
    expect(getGroupJoinStats(peerGroups[0])).toEqual({
      totalMembers: 3,
      joinedCount: 2,
      otherJoined: true,
      allJoined: false,
    });
  });

  it('distinguishes idle, invited, and accepted invite badge states cleanly', () => {
    const idleGroup = normalizeSplitGroups([DIRECT_ROW], [], CREATOR_ID)[0];
    expect(getGroupInviteState(idleGroup)).toBe('idle');

    const invitedGroup = normalizeSplitGroups([{ ...DIRECT_ROW, invite_sent: true }], [], CREATOR_ID)[0];
    expect(getGroupInviteState(invitedGroup)).toBe('invited');

    const acceptedGroup = normalizeSplitGroups([{ ...DIRECT_ROW, invite_sent: true }], ACCESS_ROWS, CREATOR_ID)[0];
    expect(getGroupInviteState(acceptedGroup)).toBe('accepted');
  });
});
