import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  PulseColors,
  PulseFonts,
  PulseMotion,
  PulseRadius,
  PulseShadows,
  PulseSpacing,
} from '@/constants/theme';
import { CloseIcon } from '@/screens/auth/components/auth-icons';
import { MorphButton, MorphButtonHandle } from '@/screens/auth/components/morph-button';
import { CategoryIcon, TrashIcon } from '@/screens/dashboard/components/dashboard-icons';
import { ModalErrorBanner } from '@/screens/dashboard/components/modal-error-banner';
import { MAX_CUSTOM_CATEGORIES } from '@/services/category-service';
import { CategoryIconKey, CategoryRecord } from '@/types/dashboard';
import { confirmAction } from '@/utils/confirm-action';

const EASE_SHEET = Easing.bezier(0.16, 1, 0.3, 1);

const ICON_CHOICES: { key: CategoryIconKey; label: string }[] = [
  { key: 'bag', label: 'Bag' },
  { key: 'coffee', label: 'Dining' },
  { key: 'car', label: 'Travel' },
  { key: 'bolt', label: 'Utility' },
  { key: 'wifi', label: 'Internet' },
  { key: 'droplet', label: 'Health' },
  { key: 'cloud', label: 'Digital' },
  { key: 'emi', label: 'Loan' },
];

interface CustomCategoryModalProps {
  visible: boolean;
  categories: CategoryRecord[];
  onCreateCategory: (input: {
    name: string;
    icon: CategoryIconKey;
  }) => Promise<CategoryRecord>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
  onClose: () => void;
  onCreated?: (created: CategoryRecord) => void;
}

function CustomCategorySheet({
  categories,
  onCreateCategory,
  onDeleteCategory,
  onClose,
  onCreated,
}: Omit<CustomCategoryModalProps, 'visible'>) {
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const [name, setName] = useState('');
  const [icon, setIcon] = useState<CategoryIconKey>('bag');
  const [formError, setFormError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const btnRef = useRef<MorphButtonHandle>(null);
  const backdropOpacity = useSharedValue(0);
  const panelTranslateY = useSharedValue(18);
  const panelOpacity = useSharedValue(0);

  useEffect(() => {
    if (reducedMotion) {
      backdropOpacity.set(1);
      panelTranslateY.set(0);
      panelOpacity.set(1);
    } else {
      backdropOpacity.set(withTiming(1, { duration: 180, easing: EASE_SHEET }));
      panelTranslateY.set(
        withTiming(0, { duration: PulseMotion.modalDuration, easing: EASE_SHEET })
      );
      panelOpacity.set(withTiming(1, { duration: 180 }));
    }
  }, [backdropOpacity, panelOpacity, panelTranslateY, reducedMotion]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.get(),
  }));

  const panelStyle = useAnimatedStyle(() => ({
    opacity: panelOpacity.get(),
    transform: [{ translateY: panelTranslateY.get() }],
  }));

  const customCategories = categories.filter((c) => !c.isDefault);
  const atLimit = customCategories.length >= MAX_CUSTOM_CATEGORIES;

  const handleSubmit = async () => {
    if (isSaving) return;
    Keyboard.dismiss();

    const trimmed = name.trim();
    if (!trimmed) {
      setFormError('Enter a category name.');
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const created = await onCreateCategory({ name: trimmed, icon });
      btnRef.current?.triggerSuccess({
        holdMs: 380,
        onComplete: () => {
          setIsSaving(false);
          onCreated?.(created);
          onClose();
        },
      });
    } catch (err) {
      setIsSaving(false);
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
      }
      setFormError(err instanceof Error ? err.message : 'Unable to create category.');
    }
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      style={styles.root}
    >
      <Animated.View style={[styles.backdrop, backdropStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      </Animated.View>

      <Animated.View
        accessibilityViewIsModal
        style={[
          styles.panel,
          { paddingBottom: Math.max(insets.bottom + 18, 22) },
          panelStyle,
        ]}
      >
        <View style={styles.grabHandle} />

        <View style={styles.header}>
          <View style={styles.headerCopy}>
            <Text style={styles.title}>Custom Categories</Text>
            <Text style={styles.subtitle}>
              {customCategories.length} of {MAX_CUSTOM_CATEGORIES} custom buckets used
            </Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close custom categories"
            style={({ pressed }) => [styles.closeBtn, pressed && styles.closeBtnPressed]}
          >
            <CloseIcon size={18} color={PulseColors.ink[500]} />
          </Pressable>
        </View>

        <ScrollView
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          style={styles.scrollBody}
          contentContainerStyle={styles.form}
        >
          <View>
            <Text style={styles.label}>Category Name</Text>
            <TextInput
              value={name}
              onChangeText={(txt) => {
                setName(txt);
                if (formError) setFormError(null);
              }}
              placeholder="e.g., Health, Rent, Education"
              placeholderTextColor={PulseColors.ink[600]}
              maxLength={24}
              editable={!atLimit}
              style={styles.input}
              returnKeyType="done"
              onSubmitEditing={handleSubmit}
            />
          </View>

          <View>
            <Text style={styles.label}>Icon</Text>
            <View accessibilityRole="radiogroup" style={styles.iconGrid}>
              {ICON_CHOICES.map((opt) => {
                const active = icon === opt.key;
                return (
                  <Pressable
                    key={opt.key}
                    onPress={() => setIcon(opt.key)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    accessibilityLabel={`${opt.label} icon`}
                    style={[
                      styles.iconChip,
                      active && styles.iconChipActive,
                    ]}
                  >
                    <CategoryIcon
                      iconKey={opt.key}
                      size={18}
                      color={active ? '#FFFFFF' : PulseColors.cobalt[600]}
                    />
                  </Pressable>
                );
              })}
            </View>
          </View>

          <ModalErrorBanner message={formError} />

          <MorphButton
            ref={btnRef}
            label={atLimit ? `Limit Reached (${MAX_CUSTOM_CATEGORIES})` : 'Add Category'}
            onPress={handleSubmit}
            disabled={isSaving || atLimit}
            height={46}
            borderRadius={PulseRadius.input}
            fontSize={14}
          />

          {customCategories.length > 0 ? (
            <View style={styles.existingSection}>
              <Text style={styles.label}>Your Custom Categories</Text>
              <View style={styles.existingList}>
                {customCategories.map((cat) => (
                  <View key={cat.id} style={styles.existingRow}>
                    <View style={styles.existingLeft}>
                      <View style={styles.existingIcon}>
                        <CategoryIcon
                          iconKey={cat.icon}
                          size={16}
                          color={PulseColors.cobalt[600]}
                        />
                      </View>
                      <Text style={styles.existingName} numberOfLines={1}>
                        {cat.name}
                      </Text>
                    </View>
                    <Pressable
                      onPress={() =>
                        confirmAction({
                          title: `Delete "${cat.name}"?`,
                          message:
                            'Existing expenses keep their label, and this category will be removed from pickers.',
                          confirmLabel: 'Delete',
                          destructive: true,
                          onConfirm: () => onDeleteCategory(cat.id),
                        })
                      }
                      accessibilityRole="button"
                      accessibilityLabel={`Delete ${cat.name} category`}
                      style={({ pressed }) => [
                        styles.deleteBtn,
                        pressed && styles.deleteBtnPressed,
                      ]}
                    >
                      <TrashIcon size={15} color={PulseColors.semantic.rose600} />
                    </Pressable>
                  </View>
                ))}
              </View>
            </View>
          ) : null}
        </ScrollView>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

export function CustomCategoryModal(props: CustomCategoryModalProps) {
  return (
    <Modal
      visible={props.visible}
      transparent
      statusBarTranslucent
      animationType="none"
      onRequestClose={props.onClose}
    >
      {props.visible ? <CustomCategorySheet {...props} /> : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: PulseColors.surface.backdrop,
  },
  panel: {
    width: '100%',
    maxWidth: 440,
    maxHeight: '85%',
    alignSelf: 'center',
    backgroundColor: PulseColors.surface.white,
    borderTopLeftRadius: PulseRadius.sheetTop,
    borderTopRightRadius: PulseRadius.sheetTop,
    paddingHorizontal: PulseSpacing.lg,
    paddingTop: 10,
    boxShadow: PulseShadows.modalPanel,
    elevation: 22,
  },
  grabHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#CBD5E1',
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 14,
  },
  headerCopy: {
    flex: 1,
    minWidth: 0,
  },
  title: {
    fontFamily: PulseFonts.bold,
    fontSize: 18,
    color: PulseColors.ink[950],
  },
  subtitle: {
    fontFamily: PulseFonts.regular,
    fontSize: 12,
    color: PulseColors.ink[500],
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: PulseRadius.full,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtnPressed: {
    backgroundColor: '#E2E8F0',
  },
  scrollBody: {
    flexGrow: 0,
  },
  form: {
    gap: 14,
    paddingBottom: 6,
  },
  label: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 12,
    color: PulseColors.ink[600],
    marginBottom: 6,
  },
  input: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: PulseRadius.input,
    backgroundColor: PulseColors.surface.subtle,
    fontFamily: PulseFonts.regular,
    fontSize: 14,
    color: PulseColors.ink[950],
  },
  iconGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  iconChip: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PulseColors.surface.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  iconChipActive: {
    backgroundColor: PulseColors.cobalt[600],
    borderColor: PulseColors.cobalt[600],
  },
  existingSection: {
    marginTop: 4,
  },
  existingList: {
    gap: 8,
  },
  existingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: PulseColors.surface.subtle,
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
  },
  existingLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minWidth: 0,
  },
  existingIcon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: PulseColors.cobalt[100],
    alignItems: 'center',
    justifyContent: 'center',
  },
  existingName: {
    fontFamily: PulseFonts.semiBold,
    fontSize: 13.5,
    color: PulseColors.ink[950],
  },
  deleteBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deleteBtnPressed: {
    backgroundColor: '#FFF1F2',
  },
});

