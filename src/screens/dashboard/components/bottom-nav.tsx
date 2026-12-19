import * as Haptics from 'expo-haptics';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PulseColors, PulseFonts } from '@/constants/theme';
import {
  NavAnalyticsIcon,
  NavBillsIcon,
  NavBudgetsIcon,
  NavHomeIcon,
  NavSettingsIcon,
} from '@/screens/dashboard/components/dashboard-icons';
import { DashboardTab } from '@/types/dashboard';

interface BottomNavProps {
  activeTab: DashboardTab;
  onSelectTab: (tab: DashboardTab) => void;
}

const TABS: { id: DashboardTab; label: string }[] = [
  { id: 'home', label: 'Home' },
  { id: 'bills', label: 'Bills' },
  { id: 'insights', label: 'Insights' },
  { id: 'budgets', label: 'Budgets' },
  { id: 'settings', label: 'Settings' },
];

export function BottomNav({ activeTab, onSelectTab }: BottomNavProps) {
  const insets = useSafeAreaInsets();

  const renderIcon = (tabId: DashboardTab, active: boolean) => {
    const color = active ? PulseColors.ink[950] : PulseColors.ink[500];
    switch (tabId) {
      case 'home':
        return <NavHomeIcon size={20} color={color} active={active} />;
      case 'bills':
        return <NavBillsIcon size={20} color={color} />;
      case 'insights':
        return <NavAnalyticsIcon size={20} color={color} />;
      case 'budgets':
        return <NavBudgetsIcon size={20} color={color} />;
      case 'settings':
        return <NavSettingsIcon size={20} color={color} />;
    }
  };

  return (
    <View
      style={[
        styles.bar,
        { paddingBottom: Math.max(insets.bottom, 10) },
      ]}
    >
      <View style={styles.inner}>
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <Pressable
              key={tab.id}
              onPress={() => {
                if (tab.id !== activeTab && Platform.OS !== 'web') {
                  Haptics.selectionAsync().catch(() => {});
                }
                onSelectTab(tab.id);
              }}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
              accessibilityLabel={tab.label}
              style={styles.tabBtn}
            >
              {renderIcon(tab.id, active)}
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  active ? styles.labelActive : styles.labelInactive,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    boxShadow: '0 -4px 24px rgba(15, 23, 42, 0.06)',
    elevation: 14,
    paddingTop: 8,
    paddingHorizontal: 16,
  },
  inner: {
    maxWidth: 440,
    width: '100%',
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    borderRadius: 16,
  },
  label: {
    fontSize: 10.5,
  },
  labelActive: {
    fontFamily: PulseFonts.semiBold,
    color: PulseColors.ink[950],
  },
  labelInactive: {
    fontFamily: PulseFonts.medium,
    color: PulseColors.ink[500],
  },
});

