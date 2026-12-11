import React, { useCallback, useEffect, useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, Alert,
  KeyboardAvoidingView, Platform,
} from 'react-native';
import { customersApi, settingsApi, NO_AREA } from '../services/api';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import { money, getCurrency, PRICE_TYPES, dueDateKey, daysLate, round2, priceTypeOf } from '../utils/format';
import { createStatementPdf, sharePdf } from '../utils/pdfReport';
import { useBusinessMode } from '../utils/useBusinessMode';
import { REPAYMENT_METHODS, paymentLabel } from '../utils/payments';
import { printerService } from '../services/printerService';
import { useAuth } from '../context/AuthContext';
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

function Chips({ options, value, onChange }) {
  return (
    <View style={styles.chips}>
      {options.map((o) => (
        <TouchableOpacity key={o.key} style={[styles.chip, value === o.key && styles.chipActive]} onPress={() => onChange(o.key)}>
          <Text style={[styles.chipText, value === o.key && styles.chipTextActive]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const isWholesale = (c) => priceTypeOf(c) === 'wholesale';
const lateText = (days) => `${days} day${days === 1 ? '' : 's'} late`;

const LIST_FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'owes', label: 'Owes money' },
  { key: 'overdue', label: 'Overdue' },
];

function CustomerDetail({ customer, onChanged, onEdit }) {
  // Price type, area, payment terms and due dates are distributor features
  const distributor = useBusinessMode() === 'distributor';
  const { user } = useAuth();
  const [bills, setBills] = useState([]);
  const [repayments, setRepayments] = useState([]);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('Cash');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);

  const loadBills = useCallback(() => {
    customersApi.getCreditBills(customer.id).then(setBills).catch((e) => Alert.alert('Error', e.message));
    customersApi.getRepayments(customer.id).then(setRepayments).catch(() => {});
  }, [customer.id]);

  const printPayment = async (rep, reprint = false) => {
    try {
      await printerService.printRepayment(rep, { reprint });
    } catch (e) {
      Alert.alert('Print Failed', e.message);
    }
  };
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
      cashier: user?.full_name || user?.username || '',
    });
    setAmount('');
    setReference('');
    await onChanged();
    loadBills();
    const r = res.repayment;
    Alert.alert(
      'Payment Received',
      [
        `Receipt: ${r.receipt_no}`,
        `Previous balance: ${money(r.balance_before)}`,
        `Paid: ${money(r.amount)} (${r.method})`,
        r.balance_after > 0.009 ? `Balance due: ${money(r.balance_after)}` : 'All credit is now paid.',
      ].join('\n'),
      [
        { text: 'Done', style: 'cancel' },
        { text: 'Print Receipt', onPress: () => printPayment(r) },
      ]
    );
  });

  const shareStatement = () => run(async () => {
    const file = await createStatementPdf(customer.id);
    if (file) await sharePdf(file); // web opens the print dialog instead
  });

  const owed = customer.credit_balance || 0;
  const overdue = distributor
    ? round2(bills.reduce((s, b) => s + (daysLate(b, customer) ? b.remaining_amount : 0), 0))
    : 0;
  // Unpaid bills first (oldest due first), then paid ones newest first
  const sortedBills = [...bills].sort((a, b) => {
    const ua = a.remaining_amount > 0.01;
    const ub = b.remaining_amount > 0.01;
    if (ua !== ub) return ua ? -1 : 1;
    return ua ? dueDateKey(a, customer).localeCompare(dueDateKey(b, customer)) : new Date(b.date) - new Date(a.date);
  });

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm }}>
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{customer.name}</Text>
          {!!customer.contact_name && <Text style={styles.sub}>{customer.contact_name}</Text>}
          {!!customer.phone && <Text style={styles.sub}>{customer.phone}</Text>}
          {!!customer.address && <Text style={styles.sub}>{customer.address}</Text>}
        </View>
        <TouchableOpacity style={styles.editBtn} onPress={onEdit}>
          <Icon name="create-outline" size={16} color={Colors.accent} />
          <Text style={styles.editBtnText}>Edit</Text>
        </TouchableOpacity>
      </View>
      <View style={[styles.chips, { marginTop: Spacing.sm }]}>
        {distributor && (
          <>
            <Text style={[styles.tag, isWholesale(customer) && styles.tagWholesale]}>
              {isWholesale(customer) ? 'Wholesale' : 'Retail'}
            </Text>
            {!!customer.area && <Text style={styles.tag}>{customer.area}</Text>}
            <Text style={styles.tag}>Pays in {customer.payment_days ?? 30} days</Text>
          </>
        )}
      </View>
      <Text style={styles.balance}>Owes {money(owed)}</Text>
      {distributor && overdue > 0 && <Text style={styles.overdue}>Overdue {money(overdue)}</Text>}
      {distributor && <Text style={styles.sub}>Available credit {money(available(customer))}</Text>}
      <TouchableOpacity style={[styles.statementBtn, busy && { opacity: 0.5 }]} onPress={shareStatement} disabled={busy}>
        <Icon name="share-social-outline" size={18} color={Colors.accent} />
        <Text style={styles.editBtnText}>Share Statement (PDF)</Text>
      </TouchableOpacity>

      {owed > 0.009 && (
        <View style={styles.box}>
          <Text style={styles.heading}>Record Repayment</Text>
          <Field label={`Amount (${getCurrency()})`} value={amount} onChangeText={(v) => setAmount(v.replace(',', '.'))}
            keyboardType="decimal-pad" placeholder={owed.toFixed(2)} />
          <TouchableOpacity style={styles.fullBtn} onPress={() => setAmount(owed.toFixed(2))}>
            <Text style={styles.editBtnText}>Pay full balance ({money(owed)})</Text>
          </TouchableOpacity>
          {parseFloat(amount) > 0 && (
            <Text style={styles.sub}>
              Balance after this payment: {money(Math.max(0, round2(owed - (parseFloat(amount) || 0))))}
            </Text>
          )}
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

      {repayments.length > 0 && (
        <>
          <Text style={styles.heading}>Payment History</Text>
          {repayments.map((r) => (
            <View key={r.id} style={styles.billRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.billNo}>{r.receipt_no || 'Payment'}</Text>
                <Text style={styles.sub}>{new Date(r.at).toLocaleDateString()} • {paymentLabel({ method: r.method, reference: r.reference })}</Text>
                {r.balance_after != null && <Text style={styles.sub}>Balance after: {money(r.balance_after)}</Text>}
              </View>
              <Text style={[styles.billDue, { color: Colors.success }]}>{money(r.amount)}</Text>
              <TouchableOpacity onPress={() => printPayment(r, true)} style={{ marginLeft: Spacing.sm }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
                <Icon name="print-outline" size={22} color={Colors.accent} />
              </TouchableOpacity>
            </View>
          ))}
        </>
      )}

      <Text style={styles.heading}>Credit Bills</Text>
      {bills.length === 0 && <Text style={styles.sub}>No credit bills yet.</Text>}
      {sortedBills.map((b) => {
        const paid = b.remaining_amount <= 0.01;
        const late = distributor ? daysLate(b, customer) : 0;
        return (
          <View key={b.id} style={styles.billRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.billNo}>{b.receipt_no}</Text>
              <Text style={styles.sub}>{new Date(b.date).toLocaleDateString()} • {money(b.total_amount)}</Text>
              {!paid && distributor && (
                <Text style={[styles.sub, late > 0 && styles.lateText]}>
                  Due {dueDateKey(b, customer)}{late > 0 ? ` • ${lateText(late)}` : ''}
                </Text>
              )}
            </View>
            <Text style={[styles.billDue, paid && { color: Colors.success }]}>
              {paid ? 'Paid' : money(b.remaining_amount)}
            </Text>
          </View>
        );
      })}
    </ScrollView>
  );
}

// Add a new customer (no customer given) or edit an existing one
function CustomerForm({ customer, initialName = '', onSaved }) {
  const distributor = useBusinessMode() === 'distributor';
  const [areas, setAreas] = useState([]);
  useEffect(() => { settingsApi.get().then((s) => setAreas(s.areas)).catch(() => {}); }, []);
  const [form, setForm] = useState({
    name: customer?.name ?? initialName,
    contact_name: customer?.contact_name || '',
    phone: customer?.phone || '',
    address: customer?.address || '',
    area: customer?.area || '',
    price_type: customer?.price_type || 'retail',
    payment_days: String(customer?.payment_days ?? 30),
    credit_limit: String(customer?.credit_limit ?? 10000),
  });
  const set = (key) => (v) => setForm((p) => ({ ...p, [key]: v }));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setBusy(true);
    try {
      // The data layer validates and trims every field
      onSaved(customer
        ? await customersApi.update(customer.id, form)
        : await customersApi.create(form));
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Field label={distributor ? 'Shop / Customer Name *' : 'Customer Name *'} value={form.name}
        onChangeText={set('name')} autoFocus={!customer} />
      {distributor && (
        <Field label="Owner / Contact Person" value={form.contact_name} onChangeText={set('contact_name')} />
      )}
      <Field label="Phone" value={form.phone} onChangeText={set('phone')} keyboardType="phone-pad" />
      <Field label="Address" value={form.address} onChangeText={set('address')} multiline />
      {distributor && (
        <>
          <Text style={styles.label}>Area / Route</Text>
          {areas.length > 0 || form.area ? (
            <Chips
              options={[{ key: '', label: 'None' }, ...[...new Set([...areas, form.area].filter(Boolean))].map((a) => ({ key: a, label: a }))]}
              value={form.area}
              onChange={set('area')}
            />
          ) : (
            <Text style={[styles.sub, { marginBottom: Spacing.sm }]}>
              {'No areas yet. Add them in Settings > Business Mode.'}
            </Text>
          )}
          <Text style={styles.label}>Price Type</Text>
          <Chips options={PRICE_TYPES} value={form.price_type} onChange={set('price_type')} />
          <Field label="Payment Days (credit bills due after)" value={form.payment_days}
            onChangeText={set('payment_days')} keyboardType="number-pad" placeholder="30" />
          <Field label={`Credit Limit (${getCurrency()})`} value={form.credit_limit}
            onChangeText={set('credit_limit')} keyboardType="decimal-pad" />
        </>
      )}
      <Button title={customer ? 'Save Changes' : 'Save Customer'} onPress={save} disabled={busy} />
    </ScrollView>
  );
}

// With onSelect it picks a customer for a sale; without it, it manages credit and repayments.
// creditMode opens it as the Credit screen: customers who owe money first
export default function CustomersPanel({ onSelect, onClose, creditMode = false }) {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [filter, setFilter] = useState(creditMode ? 'owes' : 'all');
  const [areaFilter, setAreaFilter] = useState('all');
  const [overdueById, setOverdueById] = useState({});
  const distributor = useBusinessMode() === 'distributor';
  const filters = distributor ? LIST_FILTERS : LIST_FILTERS.filter((f) => f.key !== 'overdue');
  // Overdue tracking (payment terms) is a distributor feature
  const lateOf = (c) => (distributor ? overdueById[c.id] : null);

  // Retail customers and distributor shops are separate lists
  const fetchList = useCallback(() => Promise.all([
    customersApi.list(search, distributor ? 'distributor' : 'retail'),
    customersApi.overdueSummary(),
  ]), [search, distributor]);
  const showList = ([list, overdue]) => {
    setCustomers(list);
    setOverdueById(overdue);
  };
  const loadFailed = (e) => Alert.alert('Error', e.message);
  const load = () => fetchList().then(showList).catch(loadFailed);

  // A slower, older search must not overwrite the results of the newer one
  useEffect(() => {
    let live = true;
    fetchList()
      .then((res) => { if (live) showList(res); })
      .catch(loadFailed);
    return () => { live = false; };
  }, [fetchList]);

  const selected = customers.find((c) => c.id === selectedId);
  const inSubView = adding || !!selected;
  const back = () => {
    if (editing) setEditing(false);
    else if (inSubView) { setAdding(false); setSelectedId(null); } else onClose();
  };
  const owedTotal = customers.reduce((s, c) => s + (c.credit_balance || 0), 0);
  const overdueTotal = customers.reduce((s, c) => s + (lateOf(c)?.amount || 0), 0);
  // Overdue: most days late first, so the rep knows who to visit
  const byStatus = filter === 'overdue' && distributor
    ? customers.filter((c) => overdueById[c.id]).sort((a, b) => overdueById[b.id].days - overdueById[a.id].days)
    : filter === 'owes' ? customers.filter((c) => (c.credit_balance || 0) > 0.009) : customers;
  // Area filter (distributors): the areas in use, plus customers without one
  const areaNames = [...new Set(customers.map((c) => (c.area || '').trim()).filter(Boolean))].sort();
  const hasNoArea = customers.some((c) => !(c.area || '').trim());
  const areaOptions = [
    { key: 'all', label: 'All areas' },
    ...areaNames.map((a) => ({ key: a, label: a })),
    ...(hasNoArea && areaNames.length ? [{ key: NO_AREA, label: NO_AREA }] : []),
  ];
  const shown = distributor && areaFilter !== 'all'
    ? byStatus.filter((c) => ((c.area || '').trim() || NO_AREA) === areaFilter)
    : byStatus;

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <View style={styles.header}>
        <TouchableOpacity onPress={back} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
          <Icon name={inSubView ? 'arrow-back' : 'close'} size={26} color={Colors.accent} />
        </TouchableOpacity>
        <Text style={styles.title}>
          {distributor
            ? (adding ? 'New Shop' : editing ? 'Edit Shop' : selected ? 'Shop' : onSelect ? 'Select Shop' : 'Shops & Credit')
            : (adding ? 'New Customer' : editing ? 'Edit Customer' : selected ? 'Customer' : onSelect ? 'Select Customer' : creditMode ? 'Credit' : 'Customers & Credit')}
        </Text>
        <TouchableOpacity onPress={() => { setSelectedId(null); setAdding(true); }} disabled={inSubView}>
          <Icon name="person-add-outline" size={24} color={inSubView ? 'transparent' : Colors.accent} />
        </TouchableOpacity>
      </View>

      {adding ? (
        <CustomerForm
          initialName={search}
          onSaved={async (c) => {
            if (onSelect) { onSelect(c); return; }
            setSearch('');
            setAdding(false);
            setCustomers(await customersApi.list('', distributor ? 'distributor' : 'retail'));
          }}
        />
      ) : selected ? (
        editing ? (
          <CustomerForm
            customer={selected}
            onSaved={async () => { setEditing(false); await load(); }}
          />
        ) : (
          <CustomerDetail customer={selected} onChanged={load} onEdit={() => setEditing(true)} />
        )
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <TextInput style={[styles.input, { marginBottom: Spacing.sm }]} value={search} onChangeText={setSearch}
            placeholder={distributor ? 'Search shop, owner, area or phone...' : 'Search name or phone...'} placeholderTextColor={Colors.textDisabled} />
          {!onSelect && (
            <>
              <Chips options={filters} value={filter} onChange={setFilter} />
              {distributor && areaOptions.length > 1 && (
                <Chips options={areaOptions} value={areaFilter} onChange={setAreaFilter} />
              )}
              {!search && (
                <Text style={styles.sub}>
                  Total outstanding: {money(owedTotal)}
                  {distributor && overdueTotal > 0 ? <Text style={styles.lateText}>  •  Overdue: {money(overdueTotal)}</Text> : null}
                </Text>
              )}
            </>
          )}
          {shown.length === 0 && (
            <Text style={[styles.sub, { textAlign: 'center', marginTop: Spacing.xl }]}>
              {filter === 'overdue' && customers.length ? 'No overdue customers.'
                : filter === 'owes' && customers.length ? 'Nobody owes money.'
                  : 'No customers found. Tap the add-person icon to create one.'}
            </Text>
          )}
          {shown.map((c) => (
            <TouchableOpacity key={c.id} style={styles.billRow} onPress={() => (onSelect ? onSelect(c) : setSelectedId(c.id))}>
              <View style={{ flex: 1 }}>
                <Text style={styles.billNo}>{c.name}</Text>
                <Text style={styles.sub}>
                  {[isWholesale(c) && 'Wholesale', distributor && c.area, c.phone].filter(Boolean).join(' • ') || 'No phone'}
                </Text>
                {lateOf(c) ? (
                  <Text style={[styles.sub, styles.lateText]}>
                    Overdue {money(lateOf(c).amount)} • {lateText(lateOf(c).days)}
                  </Text>
                ) : distributor ? (
                  <Text style={styles.sub}>Available {money(available(c))}</Text>
                ) : null}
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
  fullBtn: { alignSelf: 'flex-start', paddingVertical: 6, marginBottom: Spacing.xs },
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
  editBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderColor: Colors.accent,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 6,
  },
  editBtnText: { color: Colors.accent, fontWeight: '700', fontSize: FontSizes.sm },
  tag: {
    fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, backgroundColor: Colors.secondary,
    borderRadius: Radius.full, paddingHorizontal: Spacing.sm, paddingVertical: 3, overflow: 'hidden',
  },
  overdue: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.danger, marginTop: 2 },
  lateText: { color: Colors.danger, fontWeight: '700' },
  statementBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: Spacing.md,
    borderWidth: 1.5, borderColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 11,
  },
  tagWholesale: { color: Colors.accent, backgroundColor: Colors.accentLight },
  billDue: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.danger },
});
