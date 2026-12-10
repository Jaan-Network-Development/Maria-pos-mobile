import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView,
  KeyboardAvoidingView, Platform, Alert,
} from 'react-native';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import {
  isWeighted, isUnlimited, unitOf, priceLabel, lineNet, money, round3, caseSize, splitCases, packLabel,
} from '../utils/format';
import DiscountInput from './DiscountInput';

const QUICK = { kg: [0.25, 0.5, 1, 2], g: [100, 250, 500, 1000], L: [0.25, 0.5, 1, 2] };

// Enter a weight and/or a discount for one product. A plain overlay rather than a Modal, so it
// can be shown inside the cart modal (iOS cannot reliably stack two modals).
// line: product or cart line. alreadyInCart > 0 means the entered qty is added to it.
// Products sold in cases are entered as cases + pieces; everything is stored in pieces.
export default function LineEditor({ line, isNew, alreadyInCart = 0, onSave, onClose }) {
  const weighted = isWeighted(line);
  const unit = unitOf(line);
  const size = caseSize(line);
  const [qty, setQty] = useState(isNew ? (weighted ? '' : '1') : String(line.qty));
  const start = isNew ? { cases: 1, pieces: 0 } : splitCases(line);
  const [cases, setCases] = useState(String(start.cases));
  const [pieces, setPieces] = useState(String(start.pieces));
  const [discount, setDiscount] = useState({
    type: line.discount_type || 'percent',
    value: line.discount_value || 0,
  });

  const whole = (v) => (/^\d*$/.test(v.trim()) ? parseInt(v, 10) || 0 : NaN);
  const number = size
    ? whole(cases) * size + whole(pieces)
    : weighted ? round3(parseFloat(qty)) : parseInt(qty, 10);
  const preview = lineNet({
    ...line,
    qty: number > 0 ? number : 0,
    discount_type: discount.type,
    discount_value: discount.value,
  });
  const available = isUnlimited(line) ? Infinity : round3((line.stock ?? Infinity) - alreadyInCart);

  const save = () => {
    if (!(number > 0)) { Alert.alert('Quantity', `Enter the ${weighted ? 'weight' : 'quantity'}.`); return; }
    if (number > available) {
      Alert.alert('Stock Limit', `Only ${packLabel(line, Math.max(0, available))} more available.`);
      return;
    }
    if (discount.type === 'percent' && discount.value > 100) {
      Alert.alert('Discount', 'Discount cannot exceed 100%.');
      return;
    }
    if (discount.type === 'fixed' && discount.value > line.price) {
      Alert.alert('Discount', 'Discount cannot exceed the price.');
      return;
    }
    onSave({ qty: number, discount });
  };

  return (
    <KeyboardAvoidingView
      style={styles.overlay}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView
        style={{ width: '100%' }}
        contentContainerStyle={styles.center}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.card}>
          <Text style={styles.title}>{line.name}</Text>
          <Text style={styles.sub}>
            {priceLabel(line)}
            {size ? `  •  ${money(line.price * size)} / case of ${size}` : ''}
            {isUnlimited(line)
              ? '  •  Unlimited'
              : typeof line.stock === 'number' ? `  •  Stock ${packLabel(line, line.stock)}` : ''}
            {alreadyInCart > 0 ? `  •  In cart ${packLabel(line, alreadyInCart)}` : ''}
          </Text>

          {size ? (
            <View style={styles.caseRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Cases ({size} pcs)</Text>
                <TextInput style={styles.qtyInput} keyboardType="number-pad" value={cases}
                  onChangeText={setCases} placeholder="0" placeholderTextColor={Colors.textDisabled} selectTextOnFocus autoFocus />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.label}>Pieces</Text>
                <TextInput style={styles.qtyInput} keyboardType="number-pad" value={pieces}
                  onChangeText={setPieces} placeholder="0" placeholderTextColor={Colors.textDisabled} selectTextOnFocus />
              </View>
            </View>
          ) : (
          <>
          <Text style={styles.label}>{weighted ? `Weight (${unit})` : 'Quantity'}</Text>
          <TextInput
            style={styles.qtyInput}
            keyboardType={weighted ? 'decimal-pad' : 'number-pad'}
            value={qty}
            onChangeText={(v) => setQty(v.replace(',', '.'))}
            placeholder={weighted ? '0.000' : '1'}
            placeholderTextColor={Colors.textDisabled}
            autoFocus={weighted}
            selectTextOnFocus
          />
          {weighted && (
            <View style={styles.quickRow}>
              {(QUICK[unit] || QUICK.kg).map((q) => (
                <TouchableOpacity key={q} style={styles.quick} onPress={() => setQty(String(q))}>
                  <Text style={styles.quickText}>{q} {unit}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
          </>
          )}
          {size > 0 && number > 0 && (
            <Text style={styles.sub}>= {number} pcs</Text>
          )}

          <Text style={styles.label}>
            Product Discount{discount.type === 'fixed' ? ` (per ${weighted ? unit : 'item'})` : ''}
          </Text>
          <DiscountInput type={discount.type} value={discount.value} onChange={setDiscount} />

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Line total</Text>
            <Text style={styles.total}>{money(preview)}</Text>
          </View>

          <View style={styles.actions}>
            <TouchableOpacity style={styles.cancel} onPress={onClose}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.save} onPress={save}>
              <Text style={styles.saveText}>{isNew ? 'Add to Cart' : 'Update'}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.5)', zIndex: 20, elevation: 20 },
  center: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  card: { width: '100%', maxWidth: 440, backgroundColor: Colors.primary, borderRadius: Radius.lg, padding: Spacing.lg },
  title: { fontSize: FontSizes.xl, fontWeight: '800', color: Colors.textPrimary },
  sub: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: 4 },
  label: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.lg, marginBottom: 6 },
  qtyInput: {
    borderWidth: 1.5, borderColor: Colors.inputBorder, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 12, fontSize: FontSizes.xxl,
    fontWeight: '800', color: Colors.textPrimary, backgroundColor: Colors.secondary,
  },
  caseRow: { flexDirection: 'row', gap: Spacing.md },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginTop: Spacing.sm },
  quick: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  quickText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.accent },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: Spacing.lg },
  totalLabel: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textPrimary },
  total: { fontSize: FontSizes.xl, fontWeight: '900', color: Colors.accent },
  actions: { flexDirection: 'row', gap: Spacing.md, marginTop: Spacing.lg },
  cancel: { flex: 1, borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  cancelText: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textSecondary },
  save: { flex: 2, backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center' },
  saveText: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textOnAccent },
});
