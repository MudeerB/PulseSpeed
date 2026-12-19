/**
 * PulseSpend Design Tokens
 * Single source of truth matching the PulseSpend fintech design system.
 */

export const PulseColors = {
  cobalt: {
    600: '#244CE8',
    500: '#356AF4',
    400: '#5C98FA',
    100: '#EEF5FF',
  },
  ink: {
    950: '#0D1117',
    900: '#111827',
    600: '#4B5563',
    500: '#6B7280',
    400: '#8C95A6',
  },
  surface: {
    white: '#FFFFFF',
    subtle: '#F4F6F9',
    pill: '#F3F5F8',
    cardBorder: 'rgba(241, 245, 249, 0.9)',
    divider: '#F1F5F9',
    oauthBorder: 'rgba(226, 232, 240, 0.9)',
    oauthPressed: '#F4F6F9',
    backdrop: 'rgba(13, 17, 23, 0.65)',
  },
  glass: {
    surface: 'rgba(255, 255, 255, 0.15)',
    surfacePressed: 'rgba(255, 255, 255, 0.25)',
    borderStrong: 'rgba(255, 255, 255, 0.25)',
    borderSoft: 'rgba(255, 255, 255, 0.20)',
    textMuted: 'rgba(255, 255, 255, 0.75)',
    textSubtle: 'rgba(255, 255, 255, 0.85)',
  },
  semantic: {
    emerald50: '#ECFDF5',
    emerald300: '#6EE7B7',
    emerald400: '#34D399',
    emerald500: '#10B981',
    emerald600: '#059669',
    rose50Soft: 'rgba(255, 241, 242, 0.4)',
    rose500: '#F43F5E',
    rose600: '#E11D48',
    rose700: '#BE123C',
    roseRing: 'rgba(244, 63, 94, 0.45)',
    amber500: '#F59E0B',
    amber600: '#D97706',
    cobaltRing: 'rgba(53, 106, 244, 0.35)',
    passkeyRing: 'rgba(53, 106, 244, 0.20)',
  },
  avatar: {
    outerBg: '#DCEAFF',
    innerBg: '#CFE4FF',
    ring: '#EEF5FF',
    skin: '#F2C6A6',
    hair: '#2A2421',
    shirt: '#1E3A8A',
    eye: '#1F2937',
    mouth: '#A16247',
  },
  gradient: {
    heroStops: ['#2348E5', '#2D5DF0', '#5390FA', '#B9D7FF', '#FFFFFF'] as const,
    heroLocations: [0, 0.36, 0.68, 0.86, 1] as const,
  },
} as const;

export const PulseFonts = {
  regular: 'Inter_400Regular',
  medium: 'Inter_500Medium',
  semiBold: 'Inter_600SemiBold',
  bold: 'Inter_700Bold',
} as const;

export const PulseSpacing = {
  xxs: 4,
  xs: 6,
  sm: 8,
  md: 12,
  base: 16,
  lg: 20,
  xl: 24,
  xxl: 28,
  xxxl: 40,
} as const;

export const PulseRadius = {
  xs: 4,
  sm: 11,
  md: 13,
  input: 14,
  segment: 15,
  button: 15,
  snapshot: 16,
  card: 24,
  sheetTop: 28,
  full: 9999,
} as const;

export const PulseShadows = {
  heroCard: '0 14px 36px -8px rgba(36, 76, 232, 0.10), 0 4px 12px -2px rgba(15, 23, 42, 0.04)',
  actionBtn: '0 4px 14px rgba(15, 23, 42, 0.08)',
  segmentThumb: '0 1px 2px rgba(15, 23, 42, 0.06)',
  morphSuccess: '0 8px 20px -4px rgba(16, 185, 129, 0.45)',
  modalPanel: '0 24px 48px -12px rgba(13, 17, 23, 0.24)',
  toast: '0 12px 24px -6px rgba(13, 17, 23, 0.25)',
  brandBadge: '0 1px 3px rgba(15, 23, 42, 0.08)',
} as const;

export const PulseMotion = {
  pressDuration: 120,
  modalDuration: 220,
  segmentDuration: 320,
  collapseDuration: 300,
  morphWidthDuration: 260,
  morphHoldMs: 460,
  shakeStepMs: 68,
  toastHoldMs: 2600,
} as const;
