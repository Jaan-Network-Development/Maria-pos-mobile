import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { customersApi } from '../services/api';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import { money, getCurrency } from '../utils/format';
import { REPAYMENT_METHODS } from '../utils/payments';
import Icon from './Icon';

const available = (c) => Math.max(0, (c.credit_limit || 0) - (c.credit_balance || 0));

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: Spacing.sm }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={Colors.textDisabled} {...props} />
    </View>
  );
}

function Button({ title, onPress, disabled }) {
  return (
    <TouchableOpacity style={[styles.button, disabled && { opacity: 0.5 }]} onPress={onPress} disabled={disabled}>
      <Text style={styles.buttonText}>{title}</Text>
    </TouchableOpacity>
  );
}

function CustomerDetail({ customer, onChanged }) {
  const [bills, setBills] = useState([]);
  const [limit, setLimit] = useState(String(customer.credit_limit || 0));
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

  const loadBills = useCallback(() => {
    customersApi.getCreditBills(customer.id).then(setBills).catch((e) => Alert.alert('Error', e.message));
  }, [customer.id]);
  useEffect(loadBills, [loadBills]);

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
    } finally {
      setBusy(false);
    }
  };

  const repay = () => run(async () => {
    if (method === 'Cheque' && !reference.trim()) throw new Error('Enter the cheque number.');
    const res = await customersApi.recordRepayment({
      customerId: customer.id, amount, paymentMethod: method, reference,
    });
    setAmount('');
    setReference('');
    await onChanged();
    loadBills();
    Alert.alert('Repayment Recorded', `Outstanding balance: ${money(res.updated_balance)}`);
  });

  const saveLimit = () => run(async () => {
    const value = parseFloat(limit);
    if (!(value >= 0)) throw new Error('Enter a valid credit limit.');
    await customersApi.update(customer.id, { credit_limit: value });
    await onChanged();
    Alert.alert('Saved', 'Credit limit updated.');
  });

  const owed = customer.credit_balance || 0;

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.name}>{customer.name}</Text>
      {!!customer.phone && <Text style={styles.sub}>{customer.phone}</Text>}
      <Text style={styles.balance}>Owes {money(owed)}</Text>
      <Text style={styles.sub}>Available credit {money(available(customer))}</Text>

      {owed > 0.009 && (
        <View style={styles.box}>
          <Text style={styles.heading}>Record Repayment</Text>
          <Field label={`Amount (${getCurrency()})`} value={amount} onChangeText={setAmount}
            keyboardType="decimal-pad" placeholder={owed.toFixed(2)} />
          <View style={styles.chips}>
            {REPAYMENT_METHODS.map((m) => (
              <TouchableOpacity key={m.key} style={[styles.chip, method === m.key && styles.chipActive]} onPress={() => setMethod(m.key)}>
                <Text style={[styles.chipText, method === m.key && styles.chipTextActive]}>{m.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {method !== 'Cash' && method !== 'Bank Transfer' && (
            <Field label={method === 'Cheque' ? 'Cheque Number' : 'Reference (optional)'}
              value={reference} onChangeText={setReference} />
          )}
          <Button title="Save Repayment" onPress={repay} disabled={busy} />
        </View>
      )}

      <View style={styles.box}>
        <Field label={`Credit Limit (${getCurrency()})`} value={limit} onChangeText={setLimit} keyboardType="decimal-pad" />
        <Button title="Update Limit" onPress={saveLimit} disabled={busy} />
      </View>

      <Text style={styles.heading}>Credit Bills</Text>
      {bills.length === 0 && <Text style={styles.sub}>No credit bills yet.</Text>}
      {bills.map((b) => (
        <View key={b.id} style={styles.billRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.billNo}>{b.receipt_no}</Text>
            <Text style={styles.sub}>{new Date(b.date).toLocaleDateString()} • {money(b.total_amount)}</Text>
          </View>
          <Text style={[styles.billDue, b.remaining_amount <= 0.01 && { color: Colors.success }]}>
            {b.remaining_amount <= 0.01 ? 'Paid' : `Due ${money(b.remaining_amount)}`}
          </Text>
        </View>
      ))}
    </ScrollView>
  );
}

function NewCustomer({ initialName, onCreated }) {
  const [form, setForm] = useState({ name: initialName, phone: '', credit_limit: '10000' });
  const set = (key) => (v) => setForm((p) => ({ ...p, [key]: v }));
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!form.name.trim()) { Alert.alert('Customer', 'Name is required.'); return; }
    setBusy(true);
    try {
      onCreated(await customersApi.create({ ...form, name: form.name.trim(), phone: form.phone.trim() }));
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Field label="Name *" value={form.name} onChangeText={set('name')} autoFocus />
      <Field label="Phone" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label={`Credit Limit (${getCurrency()})`} value={form.credit_limit} onChangeText={set('credit_limit')} keyboardType="decimal-pad" />
      <Button title="Save Customer" onPress={create} disabled={busy} />
    </ScrollView>
  );
}

// With onSelect it picks a customer for a sale; without it, it manages credit and repayments.
export default function CustomersPanel({ onSelect, onClose }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [adding, setAdding] = useState(false);

  const load = useCallback(async () => {
    try {
      setCustomers(await customersApi.list(search));
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  }, [search]);
  useEffect(() => { load(); }, [load]);

  const selected = customers.find((c) => c.id === selectedId);
  const inSubView = adding || !!selected;
  const back = () => {
    if (inSubView) { setAdding(false); setSelectedId(null); } else onClose();
  };
  const owedTotal = customers.reduce((s, c) => s + (c.credit_balance || 0), 0);

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Icon name={inSubView ? 'arrow-back' : 'close'} size={26} color={Colors.accent} />
        </TouchableOpacity>
        <Text style={styles.title}>
          {adding ? 'New Customer' : selected ? 'Customer' : onSelect ? 'Select Customer' : 'Customers & Credit'}
        </Text>
        <TouchableOpacity onPress={() => { setSelectedId(null); setAdding(true); }} disabled={inSubView}>
          <Icon name="person-add-outline" size={24} color={inSubView ? 'transparent' : Colors.accent} />
        </TouchableOpacity>
      </View>

      {adding ? (
        <NewCustomer
          initialName={search}
          onCreated={async (c) => {
            if (onSelect) { onSelect(c); return; }
            setSearch('');
            setAdding(false);
            setCustomers(await customersApi.list(''));
          }}
        />
      ) : selected ? (
        <CustomerDetail customer={selected} onChanged={load} />
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextInput style={[styles.input, { marginBottom: Spacing.sm }]} value={search} onChangeText={setSearch}
            placeholder="Search name or phone..." placeholderTextColor={Colors.textDisabled} />
          {!onSelect && !search && <Text style={styles.sub}>Total outstanding: {money(owedTotal)}</Text>}
          {customers.length === 0 && (
            <Text style={[styles.sub, { textAlign: 'center', marginTop: Spacing.xl }]}>
              No customers found. Tap the add-person icon to create one.
            </Text>
          )}
          {customers.map((c) => (
            <TouchableOpacity key={c.id} style={styles.billRow} onPress={() => (onSelect ? onSelect(c) : setSelectedId(c.id))}>
              <View style={{ flex: 1 }}>
                <Text style={styles.billNo}>{c.name}</Text>
                <Text style={styles.sub}>{c.phone || 'No phone'} • Available {money(available(c))}</Text>
              </View>
              <Text style={[styles.billDue, !c.credit_balance && { color: Colors.success }]}>
                {money(c.credit_balance || 0)}
              </Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  title: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  content: { padding: Spacing.lg, width: '100%', maxWidth: 600, alignSelf: 'center' },
  label: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: 4 },
  input: {
    borderWidth: 1, borderColor: Colors.inputBorder, borderRadius: Radius.md, backgroundColor: Colors.secondary,
    paddingHorizontal: Spacing.md, paddingVertical: 12, fontSize: FontSizes.md, color: Colors.textPrimary,
  },
  button: { backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 13, alignItems: 'center', marginTop: Spacing.xs },
  buttonText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md },
  name: { fontSize: FontSizes.xl, fontWeight: '800', color: Colors.textPrimary },
  sub: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: 2 },
  balance: { fontSize: FontSizes.xxl, fontWeight: '900', color: Colors.accent, marginTop: Spacing.sm },
  box: { borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, padding: Spacing.md, marginTop: Spacing.lg },
  heading: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary, marginVertical: Spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.sm },
  chip: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  chipText: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary },
  chipTextActive: { color: Colors.accent },
  billRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingVertical: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  billNo: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  billDue: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.danger },
});
