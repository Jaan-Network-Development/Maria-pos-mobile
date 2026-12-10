import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Modal, ActivityIndicator, ScrollView } from 'react-native';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import { money } from '../utils/format';
import { paymentsOf, paymentLabel, creditPortion } from '../utils/payments';
import Icon from './Icon';

const PRINT_TEXT = {
  printing: 'Printing receipt...',
  printed: 'Receipt printed',
  cancelled: 'Receipt not printed (cancelled)',
  failed: 'Receipt could not be printed',
};

// Shown after a sale is saved. The cart is already cleared by then, so closing this popup
// (button, back key or tapping outside) can never leave the sold items in the cart.
// done: { sale, print: 'off' | 'printing' | 'printed' | 'cancelled' | 'failed', error? }
export default function SaleSuccessModal({ done, onPrint, onClose }) {
  if (!done) return null;
  const { sale, print, error } = done;
  const change = sale.change_given || 0;
  const credit = creditPortion(sale);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} style={styles.card}>
          <ScrollView contentContainerStyle={{ alignItems: 'center' }}>
            <View style={styles.iconCircle}>
              <Icon name="checkmark" size={44} color="#fff" />
            </View>
            <Text style={styles.title}>Sale Successful</Text>
            <Text style={styles.sub}>Receipt {sale.receipt_no}</Text>
            {sale.customer_id ? <Text style={styles.sub}>{sale.customer_name}</Text> : null}

            <Text style={styles.total}>{money(sale.total)}</Text>

            <View style={styles.lines}>
              {paymentsOf(sale).map((p, i) => (
                <View key={i} style={styles.line}>
                  <Text style={styles.lineLabel}>{paymentLabel(p)}</Text>
                  <Text style={styles.lineValue}>{money(p.amount)}</Text>
                </View>
              ))}
            </View>

            {change > 0 && (
              <View style={[styles.note, { backgroundColor: Colors.successLight }]}>
                <Text style={[styles.noteText, { color: Colors.success }]}>Give change: {money(change)}</Text>
              </View>
            )}
            {credit > 0 && (
              <View style={[styles.note, { backgroundColor: Colors.warningLight }]}>
                <Text style={[styles.noteText, { color: Colors.textPrimary }]}>
                  {money(credit)} added to {sale.customer_name}&apos;s credit
                </Text>
              </View>
            )}

            {print !== 'off' && (
              <View style={styles.printRow}>
                {print === 'printing'
                  ? <ActivityIndicator size="small" color={Colors.accent} />
                  : <Icon name={print === 'printed' ? 'print' : 'alert-circle-outline'} size={16}
                      color={print === 'printed' ? Colors.success : Colors.danger} />}
                <Text style={[styles.printText, print === 'failed' && { color: Colors.danger }]}>
                  {PRINT_TEXT[print]}
                </Text>
              </View>
            )}
            {print === 'failed' && !!error && <Text style={styles.error}>{error}</Text>}
          </ScrollView>

          <View style={styles.actions}>
            {print !== 'printing' && print !== 'printed' && (
              <TouchableOpacity style={styles.secondary} onPress={onPrint}>
                <Icon name="print-outline" size={18} color={Colors.accent} />
                <Text style={styles.secondaryText}>{print === 'off' ? 'Print' : 'Try Again'}</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.primary} onPress={onClose}>
              <Text style={styles.primaryText}>New Sale</Text>
            </TouchableOpacity>
          </View>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: Spacing.lg },
  card: {
    width: '100%', maxWidth: 400, maxHeight: '90%', backgroundColor: Colors.primary,
    borderRadius: Radius.lg, padding: Spacing.lg, elevation: 10,
  },
  iconCircle: {
    width: 76, height: 76, borderRadius: 38, backgroundColor: Colors.success,
    alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.md,
  },
  title: { fontSize: FontSizes.xl, fontWeight: '900', color: Colors.textPrimary },
  sub: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: 2 },
  total: { fontSize: 32, fontWeight: '900', color: Colors.accent, marginVertical: Spacing.md },
  lines: { alignSelf: 'stretch', borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm },
  line: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  lineLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  lineValue: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  note: { alignSelf: 'stretch', borderRadius: Radius.md, padding: Spacing.sm, marginTop: Spacing.sm, alignItems: 'center' },
  noteText: { fontSize: FontSizes.md, fontWeight: '800' },
  printRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: Spacing.md },
  printText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  error: { fontSize: FontSizes.xs, color: Colors.danger, textAlign: 'center', marginTop: 4 },
  actions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  secondary: {
    flex: 1, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1.5, borderColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 13,
  },
  secondaryText: { color: Colors.accent, fontWeight: '800', fontSize: FontSizes.md },
  primary: { flex: 1.4, backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md },
});
