import React, { useRef, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, ActivityIndicator,
  Alert, KeyboardAvoidingView, Platform, Switch,
} from 'react-native';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import { money, getCurrency, round2, priceTypeOf, isDistributor, isShopCustomer } from '../utils/format';
import { PAYMENT_METHODS, buildPayment } from '../utils/payments';
import CustomersPanel from './CustomersPanel';
import Icon from './Icon';

function Input({ label, ...props }) {
  return (
    <View style={{ marginTop: Spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={Colors.textDisabled} {...props} />
    </View>
  );
}

// Extra details that only some methods need
function Details({ row, onChange }) {
  if (row.method === 'Cheque') {
    return (
      <>
        <Input label="Cheque Number *" value={row.reference} onChangeText={(reference) => onChange({ reference })} />
        <Input label="Bank (optional)" value={row.bank} onChangeText={(bank) => onChange({ bank })} />
        <Input label="Cheque Date (YYYY-MM-DD, optional)" value={row.cheque_date} maxLength={10}
          keyboardType="numbers-and-punctuation" onChangeText={(cheque_date) => onChange({ cheque_date })} />
      </>
    );
  }
  return null;
}

// The part of a credit sale that is paid straight away
const newPaid = (method, amount) => ({
  key: `paid-${method}`, method, amount: amount.toFixed(2), reference: '', bank: '', cheque_date: '',
});
const PAID_NOW_METHODS = ['Cash', 'Card', 'Bank Transfer', 'Online / QR'];
const blankRow = (key, method, amount = '') => ({
  key, method, amount, reference: '', bank: '', cheque_date: '',
});

// Single or split payment for a bill. onConfirm(rows, customer)
// The customer belongs to the cart (it sets the prices), so changing it here re-prices the bill.
export default function PaymentForm({ total, customer, onCustomerChange, processing, onCancel, onConfirm }) {
  const nextKey = useRef(1); // key 0 is the first row
  const newRow = (method, amount = '') => blankRow(nextKey.current++, method, amount);
  const [split, setSplit] = useState(false);
  const [rows, setRows] = useState(() => [blankRow(0, 'Cash')]);
  const [picking, setPicking] = useState(false);
  // Credit sale: part can be paid now, the rest goes on the customer's balance
  const [paidNow, setPaidNow] = useState('');
  const [paidMethod, setPaidMethod] = useState('Cash');

  if (picking) {
    return (
      <CustomersPanel
        onSelect={(c) => {
          setPicking(false);
          const repriced = priceTypeOf(c) !== priceTypeOf(customer);
          onCustomerChange(c);
          if (repriced) Alert.alert('Prices Updated', `${c.name} buys at ${priceTypeOf(c)} prices, so the total was updated.`);
        }}
        onClose={() => setPicking(false)}
      />
    );
  }

  const creditSale = !split && rows[0].method === 'Credit';
  const paidValue = creditSale ? round2(parseFloat(paidNow) || 0) : 0;
  const onCredit = creditSale ? round2(Math.max(0, total - paidValue)) : 0;
  // A single non-cash payment is always for the whole bill. A credit sale with a part paid now
  // is stored as two payments: what was paid now and the credit for the rest.
  const effective = split || rows[0].method === 'Cash'
    ? rows
    : creditSale && paidValue > 0
      ? [{ ...newPaid(paidMethod, paidValue) }, { ...rows[0], amount: onCredit.toFixed(2) }]
      : [{ ...rows[0], amount: total.toFixed(2) }];
  const result = creditSale && paidValue >= total - 0.001
    ? { error: 'The amount paid now covers the whole bill. Choose Cash (or another method) instead of Credit.' }
    : buildPayment(effective, total, { customer });
  const entered = round2(rows.reduce((s, r) => s + (parseFloat(r.amount) || 0), 0));
  const remaining = round2(total - entered);
  const usesCredit = rows.some((r) => r.method === 'Credit');
  const change = result.change_given || 0;

  const update = (key, patch) => setRows((p) => p.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  const toggleSplit = (on) => {
    setSplit(on);
    setRows((p) => [on ? { ...p[0], amount: p[0].method === 'Cash' ? p[0].amount : '' } : { ...p[0], amount: '' }]);
  };

  const pickMethod = (method) => {
    if (!split) { setRows([newRow(method)]); setPaidNow(''); return; }
    // New split line starts with whatever is still unpaid
    setRows((p) => [...p, newRow(method, remaining > 0 ? remaining.toFixed(2) : '')]);
  };

  const confirm = () => {
    if (result.error) { Alert.alert('Payment', result.error); return; }
    onConfirm(effective, customer);
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>Payment</Text>
        <Text style={styles.total}>{money(total)}</Text>

        <View style={styles.splitRow}>
          <Text style={styles.splitLabel}>Split payment</Text>
          <Switch value={split} onValueChange={toggleSplit} trackColor={{ true: Colors.accent }} />
        </View>

        <Text style={styles.label}>{split ? 'Add a payment' : 'Payment Method'}</Text>
        <View style={styles.methods}>
          {PAYMENT_METHODS.map((m) => {
            const active = !split && rows[0].method === m.key;
            return (
              <TouchableOpacity key={m.key} style={[styles.method, active && styles.methodActive]} onPress={() => pickMethod(m.key)}>
                <Icon name={m.icon} size={20} color={active ? Colors.accent : Colors.textSecondary} />
                <Text style={[styles.methodText, active && { color: Colors.accent }]}>{m.label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {creditSale && (
          <View style={styles.creditBox}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm }}>
              <View style={{ flex: 1 }}>
                <Input
                  label={`Paid Now (${getCurrency()}) - optional`}
                  keyboardType="decimal-pad"
                  value={paidNow}
                  onChangeText={(v) => setPaidNow(v.replace(',', '.'))}
                  placeholder="0.00"
                />
              </View>
            </View>
            {paidValue > 0 && (
              <View style={styles.paidMethods}>
                {PAID_NOW_METHODS.map((m) => (
                  <TouchableOpacity key={m} style={[styles.paidChip, paidMethod === m && styles.paidChipActive]} onPress={() => setPaidMethod(m)}>
                    <Text style={[styles.paidChipText, paidMethod === m && { color: Colors.accent }]}>
                      {m === 'Online / QR' ? 'QR' : m}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Bill total</Text>
              <Text style={styles.sumValue}>{money(total)}</Text>
            </View>
            <View style={styles.sumRow}>
              <Text style={styles.sumLabel}>Paid now</Text>
              <Text style={[styles.sumValue, { color: Colors.success }]}>{money(paidValue)}</Text>
            </View>
            <View style={[styles.sumRow, styles.sumTotal]}>
              <Text style={styles.sumStrong}>Balance on credit</Text>
              <Text style={[styles.sumStrong, { color: Colors.danger }]}>{money(onCredit)}</Text>
            </View>
            {customer && (
              <Text style={styles.sumNote}>
                {customer.name} will owe {money(round2((customer.credit_balance || 0) + onCredit))} in total
                {(customer.credit_balance || 0) > 0.009 ? ` (already owes ${money(customer.credit_balance)})` : ''}
              </Text>
            )}
          </View>
        )}

        {rows.map((row) => (
          <View key={row.key} style={split ? styles.splitBox : undefined}>
            {split && (
              <View style={styles.splitHead}>
                <Text style={styles.splitMethod}>{row.method}</Text>
                <TouchableOpacity onPress={() => setRows((p) => p.filter((r) => r.key !== row.key))} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                  <Icon name="trash-outline" size={22} color={Colors.danger} />
                </TouchableOpacity>
              </View>
            )}
            {(split || row.method === 'Cash') && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: Spacing.sm }}>
                <View style={{ flex: 1 }}>
                  <Input
                    label={`${row.method === 'Cash' ? 'Cash Tendered' : 'Amount'} (${getCurrency()})`}
                    keyboardType="decimal-pad"
                    value={row.amount}
                    onChangeText={(v) => update(row.key, { amount: v.replace(',', '.') })}
                    placeholder="0.00"
                  />
                </View>
                {!split && (
                  <TouchableOpacity style={styles.exact} onPress={() => update(row.key, { amount: total.toFixed(2) })}>
                    <Text style={styles.exactText}>Exact</Text>
                  </TouchableOpacity>
                )}
              </View>
            )}
            <Details row={row} onChange={(patch) => update(row.key, patch)} />
          </View>
        ))}

        {(usesCredit || customer) && (
          <TouchableOpacity style={styles.customer} onPress={() => setPicking(true)}>
            <Icon name="person-outline" size={22} color={Colors.accent} />
            <View style={{ flex: 1 }}>
              <Text style={styles.customerName}>{customer ? customer.name : 'Select customer *'}</Text>
              {customer && (
                <Text style={styles.customerSub}>
                  Owes {money(customer.credit_balance)}{isDistributor() && isShopCustomer(customer) ? ` • Limit ${money(customer.credit_limit)}` : ''}
                </Text>
              )}
            </View>
            <Icon name="chevron-forward" size={18} color={Colors.textDisabled} />
          </TouchableOpacity>
        )}

        {split && (
          <Text style={[styles.status, { color: remaining > 0 ? Colors.danger : Colors.success }]}>
            {remaining > 0 ? `Remaining: ${money(remaining)}` : 'Fully covered'}
          </Text>
        )}
        {change > 0 && <Text style={[styles.status, { color: Colors.success }]}>Change: {money(change)}</Text>}
      </ScrollView>

      <View style={styles.actions}>
        <TouchableOpacity style={styles.cancel} onPress={onCancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.confirm, (processing || result.error) && { opacity: 0.6 }]} onPress={confirm} disabled={processing}>
          {processing
            ? <ActivityIndicator color={Colors.textOnAccent} />
            : <Text style={styles.confirmText}>Complete Sale</Text>}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.xl, width: '100%', maxWidth: 560, alignSelf: 'center' },
  title: { fontSize: FontSizes.xl, fontWeight: '800', color: Colors.textPrimary },
  total: { fontSize: FontSizes.title + 4, fontWeight: '900', color: Colors.accent, marginBottom: Spacing.sm },
  splitRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm },
  splitLabel: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  label: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: Spacing.xs },
  methods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  method: {
    flexGrow: 1, flexBasis: '30%', borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
    paddingVertical: 12, alignItems: 'center', gap: 4, backgroundColor: Colors.secondary,
  },
  methodActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  methodText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary, textAlign: 'center' },
  creditBox: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md, padding: Spacing.md,
    marginTop: Spacing.md, backgroundColor: Colors.secondary,
  },
  paidMethods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.sm },
  paidChip: {
    paddingHorizontal: Spacing.md, paddingVertical: 6, borderRadius: Radius.full,
    borderWidth: 1.5, borderColor: Colors.border, backgroundColor: Colors.primary,
  },
  paidChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  paidChipText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary },
  sumRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3 },
  sumTotal: { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: 4, paddingTop: 6 },
  sumLabel: { fontSize: FontSizes.md, color: Colors.textSecondary },
  sumValue: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  sumStrong: { fontSize: FontSizes.lg, fontWeight: '900', color: Colors.textPrimary },
  sumNote: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: Spacing.xs },
  splitBox: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.md },
  splitHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  splitMethod: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  input: {
    backgroundColor: Colors.secondary, borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 11, fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textPrimary,
  },
  exact: { backgroundColor: Colors.surfaceMuted, borderRadius: Radius.md, paddingHorizontal: Spacing.lg, paddingVertical: 14 },
  exactText: { fontWeight: '800', fontSize: FontSizes.md, color: Colors.accent },
  customer: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginTop: Spacing.md, padding: Spacing.md,
    borderWidth: 1.5, borderColor: Colors.accent, borderRadius: Radius.md,
  },
  customerName: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  customerSub: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: 2 },
  status: { fontSize: FontSizes.lg, fontWeight: '800', textAlign: 'center', marginTop: Spacing.md },
  actions: {
    flexDirection: 'row', gap: Spacing.md, padding: Spacing.lg, borderTopWidth: 1, borderTopColor: Colors.border,
    width: '100%', maxWidth: 560, alignSelf: 'center',
  },
  cancel: { flex: 1, borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md, paddingVertical: 15, alignItems: 'center' },
  cancelText: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textSecondary },
  confirm: { flex: 2, backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 15, alignItems: 'center' },
  confirmText: { color: Colors.textOnAccent, fontSize: FontSizes.lg, fontWeight: '800' },
});
