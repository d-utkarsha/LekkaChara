import type { AccentPreset, Category, PastelColorKey, PaymentMethod } from '../types';

export const APP_NAME = 'LekkaChara';
export const APP_TAGLINE = 'Your daily lekkha, made effortless';

export const ACCENT_PRESETS: Record<
  AccentPreset,
  {
    label: string;
    primary: string;
    hover: string;
    softBg: string;
    darkSoftBg: string;
    softText: string;
    darkSoftText: string;
  }
> = {
  sage: {
    label: 'Mint Sage',
    primary: '#5EA38C',
    hover: '#4E8F79',
    softBg: '#E6F4EE',
    darkSoftBg: '#1E332B',
    softText: '#2D755C',
    darkSoftText: '#84D1B5',
  },
  sky: {
    label: 'Ocean Sky',
    primary: '#5B8FD6',
    hover: '#497BC2',
    softBg: '#E8F2FF',
    darkSoftBg: '#1E2E45',
    softText: '#2E64AD',
    darkSoftText: '#8FC0FF',
  },
  lavender: {
    label: 'Soft Iris',
    primary: '#8A76D1',
    hover: '#7661BE',
    softBg: '#EFEAFF',
    darkSoftBg: '#2B2542',
    softText: '#6248B5',
    darkSoftText: '#C5B6FF',
  },
  peach: {
    label: 'Warm Coral',
    primary: '#E07F5A',
    hover: '#CC6D49',
    softBg: '#FFEFE6',
    darkSoftBg: '#3A2720',
    softText: '#B8572A',
    darkSoftText: '#FFB08A',
  },
};

export const PASTEL_STYLES: Record<
  PastelColorKey,
  {
    bg: string;
    darkBg: string;
    text: string;
    darkText: string;
    ring: string;
    hex: string;
    dot: string;
  }
> = {
  peach: {
    bg: 'bg-[#FFEFE6]',
    darkBg: 'dark:bg-[#3A2720]',
    text: 'text-[#B8572A]',
    darkText: 'dark:text-[#FFB08A]',
    ring: 'ring-[#F7CBB2]',
    hex: '#F4976C',
    dot: 'bg-[#F4976C]',
  },
  lavender: {
    bg: 'bg-[#EFEAFF]',
    darkBg: 'dark:bg-[#2B2542]',
    text: 'text-[#6248B5]',
    darkText: 'dark:text-[#C5B6FF]',
    ring: 'ring-[#D4C8FA]',
    hex: '#9B89D9',
    dot: 'bg-[#9B89D9]',
  },
  sage: {
    bg: 'bg-[#E6F4EE]',
    darkBg: 'dark:bg-[#1E332B]',
    text: 'text-[#2D755C]',
    darkText: 'dark:text-[#84D1B5]',
    ring: 'ring-[#BCE2D2]',
    hex: '#5EA38C',
    dot: 'bg-[#5EA38C]',
  },
  sky: {
    bg: 'bg-[#E8F2FF]',
    darkBg: 'dark:bg-[#1E2E45]',
    text: 'text-[#2E64AD]',
    darkText: 'dark:text-[#8FC0FF]',
    ring: 'ring-[#C3DCFC]',
    hex: '#6E9FE0',
    dot: 'bg-[#6E9FE0]',
  },
  amber: {
    bg: 'bg-[#FFF5DF]',
    darkBg: 'dark:bg-[#382F1B]',
    text: 'text-[#A66E12]',
    darkText: 'dark:text-[#F5CC7A]',
    ring: 'ring-[#F7E0AD]',
    hex: '#E5A93C',
    dot: 'bg-[#E5A93C]',
  },
  mint: {
    bg: 'bg-[#E5F7F5]',
    darkBg: 'dark:bg-[#1B3533]',
    text: 'text-[#1E7A74]',
    darkText: 'dark:text-[#7CE0D8]',
    ring: 'ring-[#BBEAE5]',
    hex: '#4FBDB5',
    dot: 'bg-[#4FBDB5]',
  },
  rose: {
    bg: 'bg-[#FFEAF1]',
    darkBg: 'dark:bg-[#3B222C]',
    text: 'text-[#B5436B]',
    darkText: 'dark:text-[#FF9EBF]',
    ring: 'ring-[#F7C5D6]',
    hex: '#E27D9E',
    dot: 'bg-[#E27D9E]',
  },
  slate: {
    bg: 'bg-[#EEF1F6]',
    darkBg: 'dark:bg-[#252A36]',
    text: 'text-[#4B5565]',
    darkText: 'dark:text-[#B8C0CC]',
    ring: 'ring-[#D4DAE4]',
    hex: '#7C8799',
    dot: 'bg-[#7C8799]',
  },
};

export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'Food', icon: '🍽️', color: 'peach', isExtra: false, sortOrder: 1 },
  { id: 'cat-shopping', name: 'Shopping', icon: '🛍️', color: 'lavender', isExtra: false, sortOrder: 2 },
  { id: 'cat-groceries', name: 'Groceries', icon: '🛒', color: 'sage', isExtra: false, sortOrder: 3 },
  { id: 'cat-travel', name: 'Travel', icon: '🚕', color: 'sky', isExtra: false, sortOrder: 4 },
  { id: 'cat-bills', name: 'Bills', icon: '🧾', color: 'amber', isExtra: false, sortOrder: 5 },
  { id: 'cat-health', name: 'Health', icon: '🩺', color: 'mint', isExtra: false, sortOrder: 6 },
  { id: 'cat-fun', name: 'Entertainment', icon: '🎬', color: 'rose', isExtra: false, sortOrder: 7 },
  { id: 'cat-daily', name: 'Daily Track', icon: '📅', color: 'sky', isExtra: false, sortOrder: 8 },
  { id: 'cat-extra', name: 'Extra', icon: '💼', color: 'slate', isExtra: true, sortOrder: 9 },
];

export const PAYMENT_METHODS: PaymentMethod[] = ['BHIM UPI', 'UPI', 'Cash', 'Card', 'NetBanking'];

export const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

// Realistic everyday & lifestyle emojis
export const CATEGORY_EMOJIS = [
  '🍽️', '☕', '🍛', '🍕', '🛒', '🛍️', '🚕', '🚌',
  '⛽', '🧾', '⚡', '📱', '🏠', '🩺', '💊', '🎬',
  '🎧', '📚', '🎓', '💼', '🎁', '✈️', '🏋️', '📅',
];

export const AVATAR_EMOJIS = [
  '🧑', '👩', '👨', '👫', '🧑‍💻', '👩‍🎓', '👨‍💼', '🧑‍🍳',
  '✈️', '🏖️', '⛰️', '🚗', '🚆', '🏨', '🏠', '🏢',
  '🍽️', '☕', '🍕', '🛒', '🎉', '🎓', '💼', '🏋️',
  '📷', '🎧', '🎟️', '🧾', '💳', '💼', '🌿', '🗺️',
];
