import { describe, expect, it } from 'vitest';
import {
  buildWhatsAppSplitSummary,
  calculateSplitShares,
  clampDayToMonth,
  computeGroupSummary,
  computeMonthBudgetStats,
  computeWeeklyBreakdown,
  formatDateDMY,
  formatINR,
  getDaysInMonth,
  hashPinPBKDF2,
  isValidISODate,
  sha256Hex,
  syncBudgetFromDaily,
  syncDailyFromBudget,
  verifyPinHash,
} from '../finance';
import type { Expense, MonthlyBudget, SplitExpense, SplitGroup } from '../../types';

describe('Calendar days & leap year validation', () => {
  it('returns exact days for all 12 months in 2026, 2027, and leap year 2028', () => {
    const expected2026 = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    expected2026.forEach((days, m0) => {
      expect(getDaysInMonth(2026, m0)).toBe(days);
      expect(getDaysInMonth(2027, m0)).toBe(days);
    });
    expect(getDaysInMonth(2028, 1)).toBe(29); // Feb 2028 leap year
  });

  it('validates ISO dates strictly and rejects impossible calendar dates', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2028-02-29')).toBe(true);
    expect(isValidISODate('2026-04-31')).toBe(false);
    expect(isValidISODate('2026-04-30')).toBe(true);
    expect(isValidISODate('2026-13-01')).toBe(false);
  });

  it('clamps recurring billing days to month length safely', () => {
    expect(clampDayToMonth(2026, 1, 31)).toBe(28);
    expect(clampDayToMonth(2028, 1, 31)).toBe(29);
    expect(clampDayToMonth(2026, 3, 31)).toBe(30);
    expect(clampDayToMonth(2026, 11, 31)).toBe(31);
  });
});

describe('Budget & Daily Allowance engine', () => {
  const sampleExpenses: Expense[] = [
    {
      id: '1',
      amount: 100,
      expenseDate: '2026-12-01',
      categoryName: 'Food',
      isExtra: false,
      paymentMethod: 'BHIM UPI',
      note: 'Lunch',
      tags: [],
      createdAt: '2026-12-01T10:00:00Z',
    },
    {
      id: '2',
      amount: 200,
      expenseDate: '2026-12-30',
      categoryName: 'Shopping',
      isExtra: false,
      paymentMethod: 'UPI',
      note: 'Shirt',
      tags: [],
      createdAt: '2026-12-30T10:00:00Z',
    },
    {
      id: '3',
      amount: 1500,
      expenseDate: '2026-12-15',
      categoryName: 'Extra',
      isExtra: true,
      paymentMethod: 'Card',
      note: 'Gift',
      tags: [],
      createdAt: '2026-12-15T10:00:00Z',
    },
  ];

  const baseBudget: MonthlyBudget = {
    yearMonth: '2026-12',
    budgetAmount: 6200,
    includeExtra: false,
  };

  it('computes current month allowance excluding extra expenses by default', () => {
    const stats = computeMonthBudgetStats(
      sampleExpenses,
      '2026-12',
      baseBudget,
      new Date('2026-12-30T12:00:00')
    );
    expect(stats.daysInMonth).toBe(31);
    expect(stats.daysElapsed).toBe(30);
    expect(stats.daysRemaining).toBe(2); // Dec 30 and Dec 31
    expect(stats.regularSpent).toBe(300);
    expect(stats.extraSpent).toBe(1500);
    expect(stats.trackedSpent).toBe(300);
    expect(stats.amountLeft).toBe(5900);
    expect(stats.dailyAverage).toBe(10); // 300 / 30
    expect(stats.todayDailyAllowance).toBe(3050); // (5900 + 200) / 2
    expect(stats.maxAllowedPerDay).toBe(2850); // 3050 - 200 spent today
    expect(stats.todaySpent).toBe(200);
  });

  it('includes extra expenses when toggled on and handles over-budget gracefully', () => {
    const tightBudget: MonthlyBudget = {
      yearMonth: '2026-12',
      budgetAmount: 1000,
      includeExtra: true,
    };
    const stats = computeMonthBudgetStats(
      sampleExpenses,
      '2026-12',
      tightBudget,
      new Date('2026-12-30T12:00:00')
    );
    expect(stats.trackedSpent).toBe(1800);
    expect(stats.amountLeft).toBe(-800);
    expect(stats.maxAllowedPerDay).toBe(0);
    expect(stats.progressPct).toBe(100);
  });

  it('handles past and future months accurately', () => {
    const past = computeMonthBudgetStats(
      sampleExpenses,
      '2026-11',
      { yearMonth: '2026-11', budgetAmount: 6000, includeExtra: false },
      new Date('2026-12-30T12:00:00')
    );
    expect(past.daysInMonth).toBe(30);
    expect(past.daysElapsed).toBe(30);
    expect(past.daysRemaining).toBe(0);

    const future = computeMonthBudgetStats(
      sampleExpenses,
      '2027-02',
      { yearMonth: '2027-02', budgetAmount: 5600, includeExtra: false },
      new Date('2026-12-30T12:00:00')
    );
    expect(future.daysInMonth).toBe(28);
    expect(future.daysElapsed).toBe(0);
    expect(future.daysRemaining).toBe(28);
    expect(future.maxAllowedPerDay).toBe(200);
  });

  it('maintains ₹220/day target when synced with monthly budget and tracks today allowance', () => {
    const budget = syncBudgetFromDaily(220, 2026, 11); // Dec 31 days -> 6820
    expect(budget).toBe(6820);
    expect(syncDailyFromBudget(budget, 2026, 11)).toBe(220);

    const decStats = computeMonthBudgetStats(
      [
        {
          id: 't1',
          amount: 150,
          expenseDate: '2026-12-31',
          categoryName: 'Food',
          isExtra: false,
          paymentMethod: 'BHIM UPI',
          note: 'Lunch',
          tags: [],
          createdAt: '2026-12-31T12:00:00Z',
        },
      ],
      '2026-12',
      { yearMonth: '2026-12', budgetAmount: 6820, targetDaily: 220, includeExtra: false },
      new Date('2026-12-31T12:00:00')
    );
    expect(decStats.amountLeft).toBe(6670);
    expect(decStats.maxAllowedPerDay).toBe(6670); // remaining room today
    expect(decStats.todayDailyAllowance).toBe(6820); // start-of-day room today
    expect(decStats.dailyAverage).toBeCloseTo(150 / 31, 4);

    // Mid-month: 10 days left (Dec 22..31), ₹3,000 remaining -> ₹300 morning allowance -> spend ₹100 -> ₹200 left today!
    const midMonth = computeMonthBudgetStats(
      [
        {
          id: 'm-today',
          amount: 100,
          expenseDate: '2026-12-22',
          categoryName: 'Food',
          isExtra: false,
          paymentMethod: 'BHIM UPI',
          note: 'Lunch',
          tags: [],
          createdAt: '2026-12-22T12:00:00Z',
        },
      ],
      '2026-12',
      { yearMonth: '2026-12', budgetAmount: 3000, targetDaily: 300, includeExtra: false },
      new Date('2026-12-22T12:00:00')
    );
    expect(midMonth.todayDailyAllowance).toBe(300);
    expect(midMonth.maxAllowedPerDay).toBe(200);
  });

  it('formats INR with privacy masking support', () => {
    expect(formatINR(6820, false)).toBe('₹6,820');
    expect(formatINR(-450, false)).toBe('-₹450');
    expect(formatINR(6820, true)).toBe('₹ ••••');
    expect(formatDateDMY('2026-12-31')).toBe('31/12/2026');
  });
});

describe('1-on-1 & Group Split ledger math', () => {
  const oneOnOneGroup: SplitGroup = {
    id: 'g1',
    name: 'Riya',
    isDirectPerson: true,
    groupType: 'person',
    avatarEmoji: '🧑',
    color: 'lavender',
    members: [
      { id: 'me', name: 'You', isSelf: true },
      { id: 'riya', name: 'Riya', isSelf: false },
    ],
    createdAt: '2026-12-01T00:00:00Z',
  };

  it('handles 100% splits both ways, category totals, and settlements', () => {
    const splits: SplitExpense[] = [
      {
        id: 's1',
        groupId: 'g1',
        title: 'Coffee',
        amount: 300,
        expenseDate: '2026-12-10',
        categoryName: 'Food',
        paidByMemberId: 'me',
        splitType: 'full_other',
        splits: { me: 0, riya: 300 },
        isSettlement: false,
        note: '',
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 's2',
        groupId: 'g1',
        title: 'Cab',
        amount: 200,
        expenseDate: '2026-12-11',
        categoryName: 'Travel',
        paidByMemberId: 'riya',
        splitType: 'equal',
        splits: { me: 100, riya: 100 },
        isSettlement: false,
        note: '',
        createdAt: '2026-12-11T10:00:00Z',
      },
    ];

    const summary = computeGroupSummary(oneOnOneGroup, splits);
    // You paid 300 (owed 300), Riya paid 200 (you owe 100) -> net +200 owed to You
    expect(summary.selfNet).toBe(200);
    expect(summary.totalGroupSpend).toBe(500);
    expect(summary.categoryTotals).toHaveLength(2);
    expect(summary.settlements).toEqual([
      { fromId: 'riya', fromName: 'Riya', toId: 'me', toName: 'You', amount: 200 },
    ]);

    // After Riya settles ₹200
    const settledSplits: SplitExpense[] = [
      ...splits,
      {
        id: 's3',
        groupId: 'g1',
        title: 'Riya settled up with You',
        amount: 200,
        expenseDate: '2026-12-12',
        categoryName: 'Settlement',
        paidByMemberId: 'riya',
        splitType: 'exact',
        splits: { me: 200 },
        isSettlement: true,
        note: 'Settled',
        createdAt: '2026-12-12T10:00:00Z',
      },
    ];
    const after = computeGroupSummary(oneOnOneGroup, settledSplits);
    expect(after.selfNet).toBe(0);
    expect(after.settlements).toEqual([]);

    const waText = buildWhatsAppSplitSummary(oneOnOneGroup, splits);
    expect(waText).toContain('Riya');
    expect(waText).toContain('Food: ₹300');
    expect(waText).toContain('*Riya* needs to give *You* ₹200');
  });

  it('simplifies multi-person 3-way debts minimally', () => {
    const trio: SplitGroup = {
      id: 'g2',
      name: 'Trip',
      isDirectPerson: false,
      groupType: 'trip',
      avatarEmoji: '✈️',
      color: 'sky',
      members: [
        { id: 'me', name: 'You', isSelf: true },
        { id: 'a', name: 'Alex', isSelf: false },
        { id: 's', name: 'Sam', isSelf: false },
      ],
      createdAt: '2026-12-01T00:00:00Z',
    };
    const expenses: SplitExpense[] = [
      {
        id: 'e1',
        groupId: 'g2',
        title: 'Hotel',
        amount: 3000,
        expenseDate: '2026-12-20',
        categoryName: 'Travel',
        paidByMemberId: 'me',
        splitType: 'equal',
        splits: { me: 1000, a: 1000, s: 1000 },
        isSettlement: false,
        note: '',
        createdAt: '2026-12-20T10:00:00Z',
      },
    ];
    const summary = computeGroupSummary(trio, expenses);
    expect(summary.selfNet).toBe(2000);
    expect(summary.settlements).toHaveLength(2);
  });

  it('excludes unticked members accurately across equal, 100% others, and exact splits', () => {
    const members = [
      { id: 'me', name: 'You', isSelf: true },
      { id: 'a', name: 'Karthik', isSelf: false },
      { id: 'b', name: 'Divya', isSelf: false },
      { id: 'c', name: 'Rohan', isSelf: false },
    ];

    // Equal split excluding Rohan ('c') -> 900 / 3 = 300 each, Rohan = 0
    const eq = calculateSplitShares(members, ['me', 'a', 'b'], 'me', 'equal', 900);
    expect(eq.error).toBeNull();
    expect(eq.splits).toEqual({ me: 300, a: 300, b: 300, c: 0 });

    // 100% Others excluding Rohan -> You paid 1000 for Karthik & Divya only -> 500 each
    const fullOther = calculateSplitShares(members, ['me', 'a', 'b'], 'me', 'full_other', 1000);
    expect(fullOther.error).toBeNull();
    expect(fullOther.splits).toEqual({ me: 0, a: 500, b: 500, c: 0 });

    // Exact split excluding Karthik & Rohan
    const exact = calculateSplitShares(members, ['me', 'b'], 'me', 'exact', 500, {
      me: '200',
      b: '300',
      a: '999', // excluded, ignored
    });
    expect(exact.error).toBeNull();
    expect(exact.splits).toEqual({ me: 200, a: 0, b: 300, c: 0 });

    // Validation when 0 members are ticked
    const empty = calculateSplitShares(members, [], 'me', 'equal', 500);
    expect(empty.error).not.toBeNull();
  });

  it('mutually syncs daily target and monthly budget across 28/29/30/31-day months', () => {
    expect(syncBudgetFromDaily(220, 2026, 11)).toBe(6820); // Dec (31 days)
    expect(syncBudgetFromDaily(220, 2026, 10)).toBe(6600); // Nov (30 days)
    expect(syncBudgetFromDaily(220, 2026, 1)).toBe(6160);  // Feb 2026 (28 days)
    expect(syncBudgetFromDaily(220, 2028, 1)).toBe(6380);  // Feb 2028 (29 days)
    expect(syncDailyFromBudget(6820, 2026, 11)).toBe(220);
    expect(syncDailyFromBudget(6160, 2026, 1)).toBe(220);

    const febStats = computeMonthBudgetStats(
      [],
      '2026-02',
      { yearMonth: '2026-02', budgetAmount: 6160, targetDaily: 220, includeExtra: false },
      new Date('2026-02-01T09:00:00')
    );
    expect(febStats.targetDaily).toBe(220);
    expect(febStats.maxAllowedPerDay).toBe(220);
  });

  it('computes 5-bucket weekly breakdown accurately', () => {
    const sample: Expense[] = [
      {
        id: 'w1',
        amount: 200,
        expenseDate: '2026-12-03',
        categoryName: 'Food',
        isExtra: false,
        paymentMethod: 'UPI',
        note: '',
        tags: [],
        createdAt: '2026-12-03T10:00:00Z',
      },
      {
        id: 'w2',
        amount: 350,
        expenseDate: '2026-12-10',
        categoryName: 'Food',
        isExtra: false,
        paymentMethod: 'UPI',
        note: '',
        tags: [],
        createdAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'w5',
        amount: 500,
        expenseDate: '2026-12-31',
        categoryName: 'Travel',
        isExtra: true,
        paymentMethod: 'Card',
        note: '',
        tags: [],
        createdAt: '2026-12-31T10:00:00Z',
      },
    ];
    const dailyOnlyWeeks = computeWeeklyBreakdown(sample, '2026-12', false);
    expect(dailyOnlyWeeks).toHaveLength(5);
    expect(dailyOnlyWeeks[0].total).toBe(200);
    expect(dailyOnlyWeeks[1].total).toBe(350);
    expect(dailyOnlyWeeks[4].total).toBe(0);

    const allWeeks = computeWeeklyBreakdown(sample, '2026-12', true);
    expect(allWeeks[4].total).toBe(500);
  });
});

describe('Security PIN hashing (PBKDF2 + legacy SHA-256 compatibility)', () => {
  it('hashes with unique random salts and verifies 4-digit and 6-digit PINs', async () => {
    const hashA = await hashPinPBKDF2('2580');
    const hashB = await hashPinPBKDF2('2580');
    expect(hashA.startsWith('pbkdf2$')).toBe(true);
    expect(hashA).not.toBe(hashB);
    expect(await verifyPinHash('2580', hashA)).toBe(true);
    expect(await verifyPinHash('1234', hashA)).toBe(false);

    const hash6 = await hashPinPBKDF2('246810');
    expect(await verifyPinHash('246810', hash6)).toBe(true);
    expect(await verifyPinHash('246811', hash6)).toBe(false);
  });

  it('continues verifying legacy unsalted SHA-256 PIN hashes seamlessly', async () => {
    const legacy = await sha256Hex('4321');
    expect(await verifyPinHash('4321', legacy)).toBe(true);
    expect(await verifyPinHash('9999', legacy)).toBe(false);
  });
});
