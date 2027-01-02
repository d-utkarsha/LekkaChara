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

export type CurrencySymbol = '₹' | '$' | '€' | '£';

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
  targetDaily?: number;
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
  joined?: boolean;
  isHost?: boolean;
  originalName?: string;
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
  tagline?: string | null;
  shareCode?: string | null;
  inviteSent?: boolean;
  budgetLimit?: number | null;
  tripStartDate?: string | null;
  tripEndDate?: string | null;
  ownerUserId?: string | null;
  creatorName?: string | null;
  createdAt: string;
}

export interface LookupGroupMember {
  id: string;
  name: string;
  isSelf: boolean;
  emoji?: string;
  claimed?: boolean;
  claimedByMe?: boolean;
}

export interface LookupGroupPreview {
  id: string;
  name: string;
  group_type: GroupKind;
  is_direct_person: boolean;
  avatar_emoji: string;
  color: PastelColorKey;
  creator_name: string;
  is_owner: boolean;
  already_joined: boolean;
  my_member_id: string | null;
  members: LookupGroupMember[];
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
  defaultDailyTarget: number;
  defaultMonthlyBudget: number;
  includeExtraInBudget: boolean;
  defaultPaymentMethod: PaymentMethod;
  defaultLandingTab: Exclude<SectionTab, 'settings'>;
  quickAddDefaultExtra: boolean;
  currencySymbol: CurrencySymbol;
  weekStartsOn: 'sunday' | 'monday';
  dateFormat: 'DD/MM/YYYY' | 'YYYY-MM-DD';
  showDecimals: boolean;
  warningThresholdPct: 70 | 80 | 90;
  compactList: boolean;
  soundEffects: boolean;
  accentPreset: AccentPreset;
  themePreference: 'light' | 'dark' | 'system';
  hideAmounts: boolean;
  autoHideOnLaunch: boolean;
  pinHash: string | null;
  pinLength?: 4 | 6;
  autoLockMinutes?: 0 | 1 | 5 | 15;
  biometricCredentialId?: string | null;
  reminderEnabled: boolean;
  reminderTime: string; // HH:MM (24h), default "22:00"
  reminderOnlyIfNoExpenseToday: boolean;
  reminderMessage: string;
  splitNotifyEnabled: boolean;
  reportEmailEnabled: boolean;
  reportNotifyEnabled: boolean;
  reportTime: string; // HH:MM (24h), default "09:00"
  reportEmails: string[]; // Extra recipient emails (default login email is always included)
}

export interface ParsedSmsResult {
  amount: number | null;
  note: string;
  categoryName: string;
  expenseDate: string;
  paymentMethod: PaymentMethod;
}
