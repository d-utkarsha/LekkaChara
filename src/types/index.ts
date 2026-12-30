export type SectionTab = 'expenses' | 'budget' | 'analytics' | 'splits' | 'settings';

export type PastelColorKey =
  | 'peach'
  | 'lavender'
  | 'sage'
  | 'sky'
  | 'amber'
  | 'mint'
  | 'rose'
  | 'slate';

export type PaymentMethod = 'UPI' | 'BHIM UPI' | 'Cash' | 'Card' | 'NetBanking';

export interface Category {
  id: string;
  name: string;
  icon: string; // Emoji or short cute icon
  color: PastelColorKey;
  isExtra: boolean;
  monthlyCap?: number | null;
  sortOrder: number;
}

export interface Expense {
  id: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  categoryId?: string | null;
  categoryName: string;
  isExtra: boolean;
  paymentMethod: PaymentMethod | string;
  note: string;
  tags: string[];
  receiptPath?: string | null;
  receiptDataUrl?: string | null; // Local preview/fallback
  sourceGroupExpenseId?: string | null;
  createdAt: string;
}

export interface MonthlyBudget {
  yearMonth: string; // YYYY-MM
  budgetAmount: number;
  includeExtra: boolean;
}

export interface RecurringExpense {
  id: string;
  title: string;
  amount: number;
  categoryName: string;
  isExtra: boolean;
  paymentMethod: PaymentMethod | string;
  dayOfMonth: number;
  lastGeneratedYm?: string | null;
  isActive: boolean;
}

export interface SplitMember {
  id: string;
  name: string;
  isSelf: boolean;
  emoji?: string;
}

export type SplitType = 'equal' | 'exact' | 'percent' | 'full_other';

export interface SplitGroup {
  id: string;
  name: string;
  isDirectPerson: boolean;
  avatarEmoji: string;
  color: PastelColorKey;
  members: SplitMember[];
  createdAt: string;
}

export interface SplitExpense {
  id: string;
  groupId: string;
  title: string;
  amount: number;
  expenseDate: string; // YYYY-MM-DD
  categoryName: string;
  paidByMemberId: string;
  splitType: SplitType;
  splits: Record<string, number>; // memberId -> owed share amount in ₹
  isSettlement: boolean;
  syncedPersonalExpenseId?: string | null;
  receiptPath?: string | null;
  receiptDataUrl?: string | null;
  note: string;
  createdAt: string;
}

export interface AppSettings {
  displayName: string;
  defaultMonthlyBudget: number;
  includeExtraInBudget: boolean;
  themePreference: 'light' | 'dark' | 'system';
  hideAmounts: boolean;
  pinHash: string | null;
}

export interface ParsedSmsResult {
  amount: number | null;
  note: string;
  categoryName: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
}
