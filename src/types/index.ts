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

export type PaymentMethod = 'BHIM UPI' | 'UPI' | 'Cash' | 'Card' | 'NetBanking';

export type AccentPreset = 'sage' | 'sky' | 'lavender' | 'peach';

export interface Category {
  id: string;
  name: string;
  icon: string;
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
  receiptDataUrl?: string | null;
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
export type GroupKind = 'person' | 'trip' | 'group';

export interface SplitGroup {
  id: string;
  name: string;
  isDirectPerson: boolean;
  groupType: GroupKind;
  avatarEmoji: string;
  color: PastelColorKey;
  members: SplitMember[];
  shareCode?: string | null;
  budgetLimit?: number | null;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  ownerUserId?: string | null;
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
  splits: Record<string, number>;
  isSettlement: boolean;
  receiptPath?: string | null;
  receiptDataUrl?: string | null;
  note: string;
  createdAt: string;
}

export interface AppSettings {
  displayName: string;
  defaultMonthlyBudget: number;
  includeExtraInBudget: boolean;
  defaultPaymentMethod: PaymentMethod;
  weekStartsOn: 'sunday' | 'monday';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  showDecimals: boolean;
  warningThresholdPct: 70 | 80 | 90;
  compactList: boolean;
  accentPreset: AccentPreset;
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
