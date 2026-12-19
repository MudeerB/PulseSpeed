import { View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { PulseColors } from '@/constants/theme';
import { CategoryIconKey } from '@/types/dashboard';

interface IconProps {
  size?: number;
  color?: string;
}

export function SearchIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <View style={{ transform: [{ translateX: 0.5 }, { translateY: 0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={2} />
        <Path d="M20 20l-3.5-3.5" stroke={color} strokeWidth={2} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export function RefreshIcon({ size = 18, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 11a8 8 0 00-14.9-4M4 4v4h4M4 13a8 8 0 0014.9 4M20 20v-4h-4"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function BellIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: -0.75 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0a3 3 0 11-6 0h6z"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function PlusIcon({ size = 16, color = PulseColors.ink[950] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path d="M12 5v14M5 12h14" stroke={color} strokeWidth={2.4} strokeLinecap="round" />
    </Svg>
  );
}

export function EditPencilIcon({ size = 15, color = PulseColors.ink[950] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M16.5 3.5a2.12 2.12 0 113 3L7 19l-4 1 1-4L16.5 3.5z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ArrowsUpDownIcon({ size = 16, color = PulseColors.ink[950] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M7 16V4m0 0L3 8m4-4l4 4m6 0v12m0 0l4-4m-4 4l-4-4"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function FilterSlidersIcon({ size = 16, color = PulseColors.ink[950] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 6h16M7 12h10M10 18h4"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function SortListIcon({ size = 16, color = PulseColors.ink[950] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 6h10M3 12h7M3 18h5M17 7v11m0 0l-3-3m3 3l3-3"
        stroke={color}
        strokeWidth={2.1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CurrencyIcon({ size = 18, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={2} />
      <Path
        d="M14.5 9.5c0-1.1-1.1-2-2.5-2s-2.5.9-2.5 2c0 1.2 1.1 1.7 2.5 2.1 1.4.4 2.5.9 2.5 2.1 0 1.2-1.1 2-2.5 2s-2.5-.8-2.5-2M12 6v1.5M12 16.5V18"
        stroke={color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function DownloadIcon({ size = 18, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 4v11m0 0l-4-4m4 4l4-4M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function UploadIcon({ size = 18, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 15V4m0 0L8 8m4-4l4 4M4 17v1a2 2 0 002 2h12a2 2 0 002-2v-1"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function TrashIcon({ size = 18, color = PulseColors.semantic.rose600 }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12M9 7V5a1 1 0 011-1h4a1 1 0 011 1v2"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ShieldIcon({ size = 18, color = PulseColors.ink[900] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ScanReceiptIcon({ size = 20, color = '#FFFFFF' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4 8V6a2 2 0 012-2h2M4 16v2a2 2 0 002 2h2m8-16h2a2 2 0 012 2v2m-4 12h2a2 2 0 002-2v-2M7 12h10"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function ChevronLeftIcon({ size = 14, color = PulseColors.ink[900] }: IconProps) {
  return (
    <View style={{ transform: [{ translateX: -0.75 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M15 19l-7-7 7-7"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function ChevronRightIcon({ size = 14, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <View style={{ transform: [{ translateX: 0.75 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M9 5l7 7-7 7"
          stroke={color}
          strokeWidth={2.3}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function ChevronDownIcon({ size = 14, color = PulseColors.ink[400] }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: 0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M6 9l6 6 6-6"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function CalendarIcon({ size = 16, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: -0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Rect x={3} y={4} width={18} height={17} rx={3} stroke={color} strokeWidth={2.1} />
        <Path d="M8 2v4M16 2v4M3 10h18" stroke={color} strokeWidth={2.1} strokeLinecap="round" />
      </Svg>
    </View>
  );
}

export function DocumentIcon({ size = 24, color = PulseColors.cobalt[500] }: IconProps) {
  return (
    <View style={{ transform: [{ translateX: 0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.6a1 1 0 01.7.3l5.4 5.4a1 1 0 01.3.7V19a2 2 0 01-2 2z"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function ArrowUpIcon({ size = 20, color = PulseColors.cobalt[600] }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: 1 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 19V5m0 0l-5 5m5-5l5 5"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function ArrowDownIcon({ size = 20, color = PulseColors.semantic.emerald600 }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: -1 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M12 5v14m0 0l-5-5m5 5l5-5"
          stroke={color}
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function CheckMarkIcon({ size = 16, color = PulseColors.semantic.emerald600 }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: -0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M5 13l4 4L19 7"
          stroke={color}
          strokeWidth={2.4}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function NavHomeIcon({ size = 20, color, active }: IconProps & { active: boolean }) {
  return (
    <View style={{ transform: [{ translateY: -0.5 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill={active ? color : 'none'}>
        <Path
          d="M11.4 3.2a1 1 0 011.2 0l8 6.4a1 1 0 01.4.8V19a2 2 0 01-2 2h-4.5a1 1 0 01-1-1v-4.5h-3V20a1 1 0 01-1 1H5a2 2 0 01-2-2v-8.6a1 1 0 01.4-.8l8-6.4z"
          stroke={active ? undefined : color}
          strokeWidth={active ? undefined : 2}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function NavAnalyticsIcon({ size = 20, color = PulseColors.ink[400] }: IconProps) {
  return (
    <View style={{ transform: [{ translateY: -1 }] }}>
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
        <Path
          d="M4 19h16M7 15v-4m5 4V7m5 8v-6"
          stroke={color}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

export function NavBudgetsIcon({ size = 20, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect x={3} y={5} width={18} height={14} rx={3} stroke={color} strokeWidth={2} />
      <Path d="M3 10h18" stroke={color} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function NavBillsIcon({ size = 20, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 3h12a1 1 0 011 1v17l-2.5-1.6L14 21l-2-1.6L10 21l-2.5-1.6L5 21V4a1 1 0 011-1z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9 8h6M9 12h6M9 16h4"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function NavSettingsIcon({ size = 20, color = PulseColors.ink[400] }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={2} />
      <Path
        d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 110 4h-.09c-.66 0-1.25.4-1.51 1z"
        stroke={color}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CategoryIcon({
  iconKey,
  size = 20,
  color = '#339AF8',
}: {
  iconKey: CategoryIconKey;
  size?: number;
  color?: string;
}) {
  switch (iconKey) {
    case 'wifi':
      return (
        <View style={{ transform: [{ translateY: -1.5 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M5 12.6a10 10 0 0114 0M8.5 16.1a5 5 0 017 0M12 19.5h.01"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
    case 'bolt':
      return (
        <View style={{ transform: [{ translateX: 0.5 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
            <Path d="M13 2L4.5 13.5H11l-1 8.5 8.5-11.5H12L13 2z" />
          </Svg>
        </View>
      );
    case 'droplet':
      return (
        <View style={{ transform: [{ translateY: -1.5 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
            <Path d="M12 2.5C12 2.5 5.5 10 5.5 14.5a6.5 6.5 0 0013 0C18.5 10 12 2.5 12 2.5z" />
          </Svg>
        </View>
      );
    case 'coffee':
      return (
        <View style={{ transform: [{ translateX: 1 }, { translateY: -1.5 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M4 9h12v5a5 5 0 01-5 5H9a5 5 0 01-5-5V9zm12 1h2a2 2 0 010 4h-2"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
    case 'car':
      return (
        <View style={{ transform: [{ translateY: -0.75 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M5 13l1.5-5A2 2 0 018.4 6.5h7.2a2 2 0 011.9 1.5L19 13m-14 0h14v4a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H8v1a1 1 0 01-1 1H6a1 1 0 01-1-1v-4z"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
    case 'cloud':
      return (
        <View style={{ transform: [{ translateY: -0.75 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M7 18h10a4 4 0 00.9-7.9A5.5 5.5 0 007.2 8.5 4 4 0 007 18z"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
    case 'emi':
      return (
        <View style={{ transform: [{ translateY: -0.5 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Rect x={3} y={5} width={18} height={14} rx={3} stroke={color} strokeWidth={2} />
            <Path d="M3 10h18M7 15h4" stroke={color} strokeWidth={2} strokeLinecap="round" />
          </Svg>
        </View>
      );
    case 'income':
      return (
        <View style={{ transform: [{ translateY: -1 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M12 5v14m0 0l-5-5m5 5l5-5"
              stroke={color}
              strokeWidth={2.2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
    case 'bag':
    default:
      return (
        <View style={{ transform: [{ translateY: -1 }] }}>
          <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
            <Path
              d="M6 8h12l-1 12H7L6 8zm3 0V6a3 3 0 016 0v2"
              stroke={color}
              strokeWidth={2}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </Svg>
        </View>
      );
  }
}

