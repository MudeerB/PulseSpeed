import { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import {
  PulseColors,
  PulseFonts,
  PulseRadius,
  PulseShadows,
} from '@/constants/theme';
import { ChevronRightIcon } from '@/screens/dashboard/components/dashboard-icons';

interface SettingsGroupProps {
  title: string;
  onHero?: boolean;
  children: ReactNode;
}

export function SettingsGroup({ title, onHero = false, children }: SettingsGroupProps) {
  return (
    <View style={styles.group}>
      <Text style={[styles.groupTitle, onHero && styles.groupTitleOnHero]}>
        {title}
      </Text>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

interface SettingsRowProps {
  icon: ReactNode;
  iconBg?: string;
  title: string;
  subtitle?: string;
  rightValue?: string;
  rightElement?: ReactNode;
  showChevron?: boolean;
  destructive?: boolean;
  disabled?: boolean;
  showDivider?: boolean;
  onPress?: () => void;
}

export function SettingsRow({
  icon,
  iconBg = PulseColors.cobalt[100],
  title,
  subtitle,
  rightValue,
  rightElement,
  showChevron = false,
  destructive = false,
  disabled = false,
  showDivider = false,
  onPress,
}: SettingsRowProps) {
  const content = (
    <>
      <View style={styles.rowInner}>
        <View style={[styles.iconBadge, { backgroundColor: iconBg }]}>{icon}</View>

        <View style={styles.copyCol}>
          <Text
            style={[styles.rowTitle, destructive && styles.rowTitleDestructive]}
            numberOfLines={1}
          >
            {title}
          </Text>
          {subtitle ? (
            <Text style={styles.rowSubtitle} numberOfLines={2}>
              {subtitle}
            </Text>
          ) : null}
        </View>

        <View style={styles.rightCol}>
          {rightValue ? (
            <Text style={styles.rightValueText} numberOfLines={1}>
              {rightValue}
            </Text>
          ) : null}
          {rightElement ?? null}
          {showChevron ? (
            <ChevronRightIcon
              size={15}
              color={destructive ? PulseColors.semantic.rose500 : PulseColors.ink[500]}
            />
          ) : null}
        </View>
      </View>

      {showDivider ? <View style={styles.insetDivider} /> : null}
    </>
  );

  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={title}
        style={({ pressed }) => [
          styles.rowBtn,
          pressed && styles.rowBtnPressed,
          disabled && styles.rowDisabled,
        ]}
      >
        {content}
      </Pressable>
    );
  }

  return <View style={[styles.rowBtn, disabled && styles.rowDisabled]}>{content}</View>;
}

const styles = StyleSheet.create({
  group: {
    gap: 8,
  },
  groupTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 11.5,
    color: PulseColors.ink[500],
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: 6,
  },
  groupTitleOnHero: {
    color: 'rgba(255, 255, 255, 0.85)',
  },
  card: {
    backgroundColor: PulseColors.surface.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#F1F5F9',
    boxShadow: PulseShadows.heroCard,
    elevation: 4,
    overflow: 'hidden',
  },
  rowBtn: {
    backgroundColor: PulseColors.surface.white,
  },
  rowBtnPressed: {
    backgroundColor: '#F8FAFC',
  },
  rowDisabled: {
    opacity: 0.5,
  },
  rowInner: {
    minHeight: 58,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  iconBadge: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copyCol: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  rowTitle: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 14.5,
    color: PulseColors.ink[950],
  },
  rowTitleDestructive: {
    color: PulseColors.semantic.rose600,
  },
  rowSubtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    lineHeight: 16,
  },
  rightCol: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    maxWidth: '42%',
  },
  rightValueText: {
    fontFamily: PulseFonts.medium,
    fontSize: 13,
    color: PulseColors.ink[500],
    fontVariant: ['tabular-nums'],
  },
  insetDivider: {
    height: 1,
    marginLeft: 62,
    backgroundColor: PulseColors.surface.divider,
  },
  badgePill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.cobalt[100],
  },
});

