import { StyleSheet, Text, View } from 'react-native';

import { PulseColors, PulseFonts, PulseRadius } from '@/constants/theme';

interface ModalErrorBannerProps {
  message: string | null;
}

/**
 * Inline validation alert rendered inside React Native <Modal> forms
 * so errors remain visible and screen-reader announced above the backdrop.
 */
export function ModalErrorBanner({ message }: ModalErrorBannerProps) {
  if (!message) return null;

  return (
    <View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={styles.banner}
    >
      <Text style={styles.text}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: PulseRadius.input,
    backgroundColor: '#FFF1F2',
    borderWidth: 1,
    borderColor: 'rgba(225, 29, 72, 0.28)',
  },
  text: {
    fontFamily: PulseFonts.medium,
    fontSize: 12.5,
    color: PulseColors.semantic.rose700,
    lineHeight: 17,
  },
});

