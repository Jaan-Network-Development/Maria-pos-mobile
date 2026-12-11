import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import { getCurrency } from '../utils/format';

// Percentage or fixed-amount discount. onChange({ type, value }) with a numeric value.
export default function DiscountInput({ type, value, onChange }) {
  const [text, setText] = useState(value ? String(value) : '');
  const [lastValue, setLastValue] = useState(value);

  // Follow outside changes (cart cleared, value capped) without disturbing "1." while typing
  if (value !== lastValue) {
    setLastValue(value);
    if ((parseFloat(text) || 0) !== (value || 0)) setText(value ? String(value) : '');
  }

  return (
    <View style={styles.row}>
      {[['percent', '%'], ['fixed', getCurrency()]].map(([key, label]) => (
        <TouchableOpacity
          key={key}
          style={[styles.type, type === key && styles.typeActive]}
          onPress={() => {
            if (type === key) return;
            setText('');
            onChange({ type: key, value: 0 }); // 10% and Rs.10 are not interchangeable
          }}
        >
          <Text style={[styles.typeText, type === key && styles.typeTextActive]}>{label}</Text>
        </TouchableOpacity>
      ))}
      <TextInput
        style={styles.input}
        keyboardType="decimal-pad"
        returnKeyType="done"
        value={text}
        onChangeText={(v) => {
          const clean = v.replace(',', '.');
          setText(clean);
          onChange({ type, value: Math.max(0, parseFloat(clean) || 0) });
        }}
        placeholder="0"
        placeholderTextColor={Colors.textDisabled}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: Spacing.xs },
  type: {
    minWidth: 48, height: 44, paddingHorizontal: Spacing.sm, borderRadius: Radius.sm,
    borderWidth: 1.5, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.primary,
  },
  typeActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  typeText: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textSecondary },
  typeTextActive: { color: Colors.accent },
  input: {
    flex: 1, minWidth: 80, height: 44, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md, fontSize: FontSizes.lg,
    textAlign: 'right', color: Colors.textPrimary, backgroundColor: Colors.secondary,
  },
});
