import { memo } from 'react';
import Svg, { Circle, G, Path, Rect } from 'react-native-svg';

import { PulseColors } from '@/constants/theme';

interface IconProps {
  size?: number;
  color?: string;
}

export const PulseLogoIcon = memo(function PulseLogoIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" fill="none">
      <G transform="translate(60,60) scale(1.25) translate(-63.5,-60)">
        <Path
          d="M31 24 C31 21.79 32.79 20 35 20 H65 C82.45 20 94.94 31.22 95.94 47.4 L68.51 47.4 Q65.91 47.4 64.56 49.62 L62.57 52.9 Q61.22 55.12 60.4 52.66 L52.44 28.76 Q51.61 26.29 50.56 28.67 L41.07 50.02 Q40.01 52.4 37.41 52.4 L31 52.4 Z"
          fill={color}
        />
        <Path
          d="M31 61.6 L43.39 61.6 Q45.99 61.6 47.05 59.22 L49.33 54.08 Q50.39 51.71 51.21 54.17 L57.95 74.41 Q58.78 76.88 60.13 74.66 L69.74 58.82 Q71.09 56.6 73.69 56.6 L95.23 56.6 C92.22 70.05 80.59 79 65 79 H53 V96 C53 98.21 51.21 100 49 100 H35 C32.79 100 31 98.21 31 96 Z"
          fill={color}
        />
      </G>
    </Svg>
  );
});

export function UserIcon({ size = 16, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 21a8 8 0 10-16 0"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={7} r={4} stroke={color} strokeWidth={2} />
    </Svg>
  );
}

export function IdBadgeIcon({ size = 16, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={4} stroke={color} strokeWidth={2} />
      <Path
        d="M16 8v5a3 3 0 006 0v-1a10 10 0 10-3.92 7.94"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function LockIcon({ size = 16, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={5} y={11} width={14} height={10} rx={2.5} stroke={color} strokeWidth={2} />
      <Path d="M8 11V7a4 4 0 018 0v4" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function EyeIcon({
  size = 16,
  color = PulseColors.ink[400],
  visible,
}: IconProps & { visible: boolean }) {
  if (!visible) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={12} cy={12} r={2.5} stroke={color} strokeWidth={2} />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 3l18 18M10.6 10.6a2.5 2.5 0 003.5 3.5M9.9 5.2A9.8 9.8 0 0112 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 01-3.3 4.1M6.6 6.6A17.3 17.3 0 002.5 12s3.5 6.5 9.5 6.5c1.5 0 2.9-.3 4.1-.9"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function FingerprintIcon({
  size = 24,
  color = PulseColors.cobalt[600],
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 10a2 2 0 00-2 2c0 1.02-.1 2.51-.26 4"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M14 13.12c0 2.38 0 6.38-1 8.88"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M17.29 21.02c.12-.6.43-2.3.5-3.02"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M2 12a10 10 0 0118-6"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M2 16h.01"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
      <Path
        d="M21.8 16c.2-2 .131-5.354 0-6"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M5 19.5C5.5 18 6 15 6 12a6 6 0 01.34-2"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M8.65 22c.21-.66.45-1.32.57-2"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
      <Path
        d="M9 6.8a6 6 0 019 5.2v2"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function BackspaceIcon({ size = 20, color = PulseColors.ink[900] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 4H8l-7 8 7 8h13a2 2 0 002-2V6a2 2 0 00-2-2z"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M18 9l-6 6M12 9l6 6"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export const ShieldCheckIcon = memo(function ShieldCheckIcon({
  size = 14,
  color = PulseColors.semantic.emerald500,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3l7 3v5c0 5-3 8.5-7 10-4-1.5-7-5-7-10V6l7-3z"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9.5 12.2l1.8 1.8 3.5-3.8"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export function ArrowRightIcon({ size = 16, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5 12h14m0 0l-5-5m5 5l-5 5"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export const CloseIcon = memo(function CloseIcon({ size = 20, color = PulseColors.ink[500] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M6 18L18 6M6 6l12 12" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
});

export const UserAvatarSvg = memo(function UserAvatarSvg({ size = 56 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      <Rect width={64} height={64} rx={32} fill={PulseColors.avatar.innerBg} />
      <Circle cx={32} cy={25} r={11} fill={PulseColors.avatar.skin} />
      <Path
        d="M21 23c0-7 5-12 11-12s11 5 11 12c-2-3-5-4-11-4s-9 1-11 4z"
        fill={PulseColors.avatar.hair}
      />
      <Path d="M14 60c2-12 9-18 18-18s16 6 18 18H14z" fill={PulseColors.avatar.shirt} />
      <Path d="M27 42l5 6 5-6" fill="#FFFFFF" />
      <Circle cx={28} cy={25} r={1.3} fill={PulseColors.avatar.eye} />
      <Circle cx={36} cy={25} r={1.3} fill={PulseColors.avatar.eye} />
      <Path
        d="M28.5 30c2 1.8 5 1.8 7 0"
        stroke={PulseColors.avatar.mouth}
        strokeWidth={1.5}
        strokeLinecap="round"
        fill="none"
      />
    </Svg>
  );
});
