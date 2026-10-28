import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform,
} from 'react-native';
import { customersApi, settingsApi } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { money, getCurrency } from '../../../src/utils/format';
import { StatusBar } from 'expo-status-bar';
import Screen from '../../../src/components/Screen';
import Icon from '../../../src/components/Icon';

export default function CustomersScreen() {
  const [customers, setCustomers] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [creditBills, setCreditBills] = useState([]);

  // Add customer modal state
  const [addModalVisible, setAddModalVisible] = useState(false);
  const [newCust, setNewCust] = useState({
    name: '', phone: '', address: '', credit_limit: '15000', notes: '',
  });
  const [savingCust, setSavingCust] = useState(false);
  const [editingId, setEditingId] = useState(null); // null = adding a new customer

  const EMPTY_CUSTOMER = { name: '', phone: '', address: '', credit_limit: '15000', notes: '' };

  // Repayment modal state
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [payAmount, setPayAmount] = useState('');
  const [payMethod, setPayMethod] = useState('Cash');
  const [payNotes, setPayNotes] = useState('');
  const [processingPay, setProcessingPay] = useState(false);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    try {
      const data = await customersApi.list(search);
      setCustomers(data || []);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  useFocusEffect(
    useCallback(() => {
      fetchCustomers();
    }, [fetchCustomers])
  );

  // iOS cannot present a modal over another one: hide the detail modal first, show it again after
  const [detailHidden, setDetailHidden] = useState(false);
  const pendingRef = useRef(null);
  const runPending = () => {
    const fn = pendingRef.current;
    pendingRef.current = null;
    if (fn) fn();
  };
  const openOver = (open) => {
    pendingRef.current = open;
    setDetailHidden(true);
    setTimeout(runPending, Platform.OS === 'ios' ? 1500 : 150); // fallback if onDismiss never fires
  };
  useEffect(() => {
    if (!payModalVisible && !addModalVisible) {
      const t = setTimeout(() => setDetailHidden(false), Platform.OS === 'ios' ? 500 : 0);
      return () => clearTimeout(t);
    }
  }, [payModalVisible, addModalVisible]);

  const openAdd = () => {
    setEditingId(null);
    setNewCust(EMPTY_CUSTOMER);
    setAddModalVisible(true);
  };

  const openEdit = (c) => {
    setEditingId(c.id);
    setNewCust({
      name: c.name || '',
      phone: c.phone || '',
      address: c.address || '',
      credit_limit: String(c.credit_limit ?? ''),
      notes: c.notes || '',
    });
    openOver(() => setAddModalVisible(true));
  };

  const handleDeleteCustomer = (c) => {
    Alert.alert('Delete Customer', `Delete "${c.name}"? Their past sales stay in history.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await customersApi.remove(c.id);
            setSelectedCustomer(null);
            fetchCustomers();
          } catch (e) {
            Alert.alert('Cannot Delete', e.message);
          }
        },
      },
    ]);
  };

  // View Customer Profile & Credit Bills
  const handleSelectCustomer = async (cust) => {
    setSelectedCustomer(cust);
    try {
      const bills = await customersApi.getCreditBills(cust.id);
      setCreditBills(bills || []);
    } catch (_) {
      setCreditBills([]);
    }
  };

  // Add Customer
  const handleSaveCustomer = async () => {
    if (!newCust.name.trim()) {
      Alert.alert('Missing Name', 'Please enter customer name.');
      return;
    }
    setSavingCust(true);
    try {
      if (editingId) {
        const updated = await customersApi.update(editingId, newCust);
        if (selectedCustomer?.id === editingId) setSelectedCustomer(updated);
      } else {
        await customersApi.create(newCust);
      }
      Alert.alert('Saved', 'Customer saved successfully.');
      setAddModalVisible(false);
      setNewCust(EMPTY_CUSTOMER);
      setEditingId(null);
      fetchCustomers();
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setSavingCust(false);
    }
  };

  // Record Repayment
  const handleRecordRepayment = async () => {
    if (!payAmount || isNaN(payAmount) || parseFloat(payAmount) <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid repayment amount.');
      return;
    }
    if (parseFloat(payAmount) > selectedCustomer.credit_balance + 0.009) {
      Alert.alert('Too Much', `The customer only owes ${money(selectedCustomer.credit_balance, 2)}.`);
      return;
    }

    setProcessingPay(true);
    try {
      await customersApi.recordRepayment({
        customerId: selectedCustomer.id,
        amount: parseFloat(payAmount),
        paymentMethod: payMethod,
        notes: payNotes,
      });

      // Print repayment receipt (a print problem must not hide that the payment was saved)
      let printNote = '';
      try {
        const store = await settingsApi.get();
        await printerService.print([
          store.store_name,
          'CREDIT REPAYMENT RECEIPT',
          '--------------------------------',
          `Customer : ${selectedCustomer.name}`,
          `Phone    : ${selectedCustomer.phone || '-'}`,
          `Date     : ${new Date().toLocaleString()}`,
          '--------------------------------',
          `Repaid   : ${money(parseFloat(payAmount), 2)}`,
          `Method   : ${payMethod}`,
          `Remaining: ${money(Math.max(0, selectedCustomer.credit_balance - parseFloat(payAmount)), 2)}`,
          '--------------------------------',
          store.footer,
          '', '', '',
        ]);
      } catch (printErr) {
        printNote = `\n\nReceipt not printed: ${printErr.message}`;
      }

      Alert.alert('Payment Recorded', `${money(parseFloat(payAmount), 2)} credited to account.${printNote}`);
      setPayModalVisible(false);
      setPayAmount('');
      setPayNotes('');

      // Refresh customer details
      const updated = await customersApi.get(selectedCustomer.id);
      setSelectedCustomer(updated);
      const bills = await customersApi.getCreditBills(selectedCustomer.id);
      setCreditBills(bills || []);
      fetchCustomers();
    } catch (e) {
      Alert.alert('Payment Error', e.message);
    } finally {
      setProcessingPay(false);
    }
  };

  return (
    <Screen>
      <StatusBar style="light" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}><Icon name="people-outline" size={18} color={Colors.textOnAccent} /> Customers & Credit (Khata)</Text>
        <TouchableOpacity
          style={styles.addBtn}
          onPress={openAdd}
          activeOpacity={0.8}
        >
          <Text style={styles.addBtnText}>+ Add</Text>
        </TouchableOpacity>
      </View>

      {/* Search Bar */}
      <View style={styles.searchBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="Search name or phone..."
          placeholderTextColor={Colors.textDisabled}
          value={search}
          onChangeText={setSearch}
        />
      </View>

      {/* Customers List */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={{ marginTop: Spacing.sm, color: Colors.textSecondary }}>Loading customers...</Text>
        </View>
      ) : customers.length === 0 ? (
        <View style={styles.centerBox}>
          <Icon name="people-outline" size={40} color={Colors.textDisabled} style={{ marginBottom: Spacing.sm }} />
          <Text style={{ fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary }}>
            No Customers Found
          </Text>
          <Text style={{ color: Colors.textSecondary, marginTop: 4 }}>
            Tap "+ Add" to create your first customer.
          </Text>
        </View>
      ) : (
        <FlatList
          data={customers}
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const hasDebt = (item.credit_balance || 0) > 0;
            const debtPct = item.credit_limit > 0 ? (item.credit_balance / item.credit_limit) * 100 : 0;

            return (
              <TouchableOpacity
                style={styles.customerCard}
                onPress={() => handleSelectCustomer(item)}
                activeOpacity={0.8}
              >
                <View style={styles.cardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.custName}>{item.name}</Text>
                    <Text style={styles.custPhone}><Icon name="call-outline" size={12} color={Colors.textSecondary} /> {item.phone || 'No phone'}</Text>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={styles.balanceLabel}>Outstanding Debt</Text>
                    <Text style={[styles.balanceVal, hasDebt && { color: Colors.danger }]}>
                      {money(parseFloat(item.credit_balance || 0), 2)}
                    </Text>
                  </View>
                </View>

                {/* Credit Limit Bar */}
                <View style={styles.creditBarBox}>
                  <View style={styles.creditBarTrack}>
                    <View
                      style={[
                        styles.creditBarFill,
                        { width: `${Math.min(100, debtPct)}%` },
                        debtPct > 80 && { backgroundColor: Colors.danger },
                      ]}
                    />
                  </View>
                  <View style={styles.creditBarLabels}>
                    <Text style={styles.limitText}>Limit: {money(parseFloat(item.credit_limit || 0), 0)}</Text>
                    <Text style={styles.spentText}>Total Spent: {money(parseFloat(item.total_spent || 0), 0)}</Text>
                  </View>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      )}

      {/* Customer Profile & Credit Ledger Modal */}
      {selectedCustomer && (
        <Modal visible={!detailHidden && !payModalVisible && !addModalVisible} onDismiss={runPending} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>{selectedCustomer.name}</Text>
                  <Text style={styles.modalSub}>{selectedCustomer.phone || 'No phone'}{selectedCustomer.address ? ` • ${selectedCustomer.address}` : ''}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedCustomer(null)}>
                  <Icon name="close" size={24} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                {/* Credit Card Banner */}
                <View style={styles.debtBanner}>
                  <Text style={styles.debtBannerLabel}>Outstanding Credit Balance</Text>
                  <Text style={styles.debtBannerVal}>
                    {money(parseFloat(selectedCustomer.credit_balance || 0), 2)}
                  </Text>
                  <Text style={styles.debtBannerSub}>
                    Max Credit Limit: {money(parseFloat(selectedCustomer.credit_limit || 0), 2)}
                  </Text>
                </View>

                {/* Unpaid Credit Bills Ledger */}
                <Text style={styles.sectionHeading}><Icon name="book-outline" size={16} color={Colors.textPrimary} /> Credit Ledger (Unpaid Bills)</Text>
                {creditBills.length === 0 ? (
                  <Text style={styles.emptyLedgerText}>No outstanding credit invoices.</Text>
                ) : (
                  creditBills.map((b) => (
                    <View key={b.id} style={styles.billRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.billReceipt}>{b.receipt_no}</Text>
                        <Text style={styles.billDate}>{new Date(b.date).toLocaleDateString()}</Text>
                      </View>
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.billAmount}>{money(parseFloat(b.remaining_amount), 2)}</Text>
                        <View style={[styles.statusBadge, b.status === 'paid' ? styles.statusPaid : styles.statusPending]}>
                          <Text style={[styles.statusBadgeText, b.status === 'paid' ? { color: Colors.success } : { color: Colors.warning }]}>
                            {b.status.toUpperCase()}
                          </Text>
                        </View>
                      </View>
                    </View>
                  ))
                )}
              </ScrollView>

              {/* Action Buttons */}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.payBtn, (selectedCustomer.credit_balance <= 0) && { opacity: 0.5 }]}
                  disabled={selectedCustomer.credit_balance <= 0}
                  onPress={() => {
                    setPayAmount(String(selectedCustomer.credit_balance || ''));
                    openOver(() => setPayModalVisible(true));
                  }}
                >
                  <Text style={styles.payBtnText}><Icon name="cash-outline" size={16} color={Colors.textOnAccent} /> Record Repayment</Text>
                </TouchableOpacity>
                <View style={{ flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm }}>
                  <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => openEdit(selectedCustomer)}>
                    <Text style={{ fontWeight: '700', color: Colors.textPrimary }}><Icon name="create-outline" size={16} color={Colors.textPrimary} /> Edit</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btn, { backgroundColor: Colors.danger + '15', borderWidth: 1, borderColor: Colors.danger }]}
                    onPress={() => handleDeleteCustomer(selectedCustomer)}
                  >
                    <Text style={{ fontWeight: '700', color: Colors.danger }}><Icon name="trash-outline" size={16} color={Colors.danger} /> Delete</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Record Repayment Modal */}
      {payModalVisible && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { maxHeight: 380 }]}>
              <Text style={styles.modalTitle}>Record Repayment</Text>
              <Text style={{ color: Colors.textSecondary, marginBottom: Spacing.sm }}>
                Customer: <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>{selectedCustomer?.name}</Text>
              </Text>

              <Text style={styles.inputLabel}>Payment Amount ({getCurrency()}) *</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={payAmount}
                onChangeText={setPayAmount}
                placeholder="0.00"
              />

              <Text style={styles.inputLabel}>Payment Method</Text>
              <View style={styles.payMethodsRow}>
                {['Cash', 'Card', 'Bank Transfer'].map((m) => (
                  <TouchableOpacity
                    key={m}
                    style={[styles.payMethodChip, payMethod === m && styles.payMethodChipActive]}
                    onPress={() => setPayMethod(m)}
                  >
                    <Text style={[styles.payMethodText, payMethod === m && styles.payMethodTextActive]}>{m}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <Text style={styles.inputLabel}>Notes / Reference</Text>
              <TextInput
                style={styles.modalInput}
                value={payNotes}
                onChangeText={setPayNotes}
                placeholder="e.g. Receipt #, deposit slip, cash handed"
              />

              <View style={styles.confirmRow}>
                <TouchableOpacity
                  style={[styles.btn, styles.cancelBtn]}
                  onPress={() => setPayModalVisible(false)}
                >
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.saveBtn, processingPay && { opacity: 0.6 }]}
                  onPress={handleRecordRepayment}
                  disabled={processingPay}
                >
                  {processingPay ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ fontWeight: '700', color: '#fff' }}>Submit Payment</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Add New Customer Modal */}
      {addModalVisible && (
        <Modal visible transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{editingId ? 'Edit Customer' : 'Add New Customer'}</Text>
                <TouchableOpacity onPress={() => setAddModalVisible(false)}>
                  <Icon name="close" size={24} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                <Text style={styles.inputLabel}>Full Name *</Text>
                <TextInput
                  style={styles.modalInput}
                  value={newCust.name}
                  onChangeText={(v) => setNewCust((p) => ({ ...p, name: v }))}
                  placeholder="e.g. Ruwan Silva"
                />

                <Text style={styles.inputLabel}>Phone Number</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="phone-pad"
                  value={newCust.phone}
                  onChangeText={(v) => setNewCust((p) => ({ ...p, phone: v }))}
                  placeholder="07xxxxxxxx"
                />

                <Text style={styles.inputLabel}>Address</Text>
                <TextInput
                  style={styles.modalInput}
                  value={newCust.address}
                  onChangeText={(v) => setNewCust((p) => ({ ...p, address: v }))}
                  placeholder="e.g. Colombo 03"
                />

                <Text style={styles.inputLabel}>Credit Limit ({getCurrency()})</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={newCust.credit_limit}
                  onChangeText={(v) => setNewCust((p) => ({ ...p, credit_limit: v }))}
                  placeholder="15000"
                />

                <Text style={styles.inputLabel}>Notes</Text>
                <TextInput
                  style={styles.modalInput}
                  value={newCust.notes}
                  onChangeText={(v) => setNewCust((p) => ({ ...p, notes: v }))}
                  placeholder="Customer remarks..."
                />
              </ScrollView>

              <View style={styles.confirmRow}>
                <TouchableOpacity
                  style={[styles.btn, styles.cancelBtn]}
                  onPress={() => setAddModalVisible(false)}
                >
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.saveBtn, savingCust && { opacity: 0.6 }]}
                  onPress={handleSaveCustomer}
                  disabled={savingCust}
                >
                  {savingCust ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ fontWeight: '700', color: '#fff' }}>{editingId ? 'Save Changes' : 'Save Customer'}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.secondary },
  header: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    elevation: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  addBtn: {
    backgroundColor: Colors.textOnAccent,
    paddingHorizontal: Spacing.md, paddingVertical: 6,
    borderRadius: Radius.full,
  },
  addBtnText: { color: Colors.accent, fontWeight: '800', fontSize: FontSizes.sm },

  searchBar: {
    backgroundColor: Colors.primary, padding: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  searchInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10,
    fontSize: FontSizes.sm, color: Colors.textPrimary,
  },

  listContent: { padding: Spacing.md, gap: Spacing.sm },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },

  customerCard: {
    backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
    elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 3,
  },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  custName: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  custPhone: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  balanceLabel: { fontSize: 10, color: Colors.textSecondary, textTransform: 'uppercase', fontWeight: '700' },
  balanceVal: { fontSize: FontSizes.md, fontWeight: '900', color: Colors.textPrimary, marginTop: 1 },

  creditBarBox: { marginTop: Spacing.sm, paddingTop: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.border },
  creditBarTrack: { height: 6, backgroundColor: Colors.secondary, borderRadius: Radius.full, overflow: 'hidden' },
  creditBarFill: { height: '100%', backgroundColor: Colors.accent, borderRadius: Radius.full },
  creditBarLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
  limitText: { fontSize: 10, color: Colors.textSecondary },
  spentText: { fontSize: 10, color: Colors.textSecondary },

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center', padding: Spacing.md,
  },
  modalCard: {
    backgroundColor: Colors.primary, width: '100%', maxWidth: 460, maxHeight: '88%',
    borderRadius: Radius.lg, padding: Spacing.lg,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: Spacing.sm,
  },
  modalTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  modalSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  modalScroll: { marginVertical: Spacing.sm },

  debtBanner: {
    backgroundColor: Colors.accentLight, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center', marginVertical: Spacing.sm,
    borderWidth: 1, borderColor: Colors.accent + '33',
  },
  debtBannerLabel: { fontSize: FontSizes.xs, color: Colors.accent, fontWeight: '700', textTransform: 'uppercase' },
  debtBannerVal: { fontSize: FontSizes.xxl, fontWeight: '900', color: Colors.accent, marginVertical: 2 },
  debtBannerSub: { fontSize: 11, color: Colors.textSecondary },

  sectionHeading: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary, marginTop: Spacing.md, marginBottom: Spacing.xs },
  emptyLedgerText: { color: Colors.textDisabled, fontSize: FontSizes.xs, paddingVertical: Spacing.sm },

  billRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  billReceipt: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  billDate: { fontSize: 10, color: Colors.textSecondary, marginTop: 1 },
  billAmount: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.danger },
  statusBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm, marginTop: 2, borderWidth: 1 },
  statusPending: { backgroundColor: Colors.warning + '18', borderColor: Colors.warning },
  statusPaid: { backgroundColor: Colors.success + '18', borderColor: Colors.success },
  statusBadgeText: { fontSize: 9, fontWeight: '800' },

  modalActions: { paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  payBtn: { backgroundColor: Colors.accent, paddingVertical: 14, borderRadius: Radius.md, alignItems: 'center' },
  payBtnText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md },

  inputLabel: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  modalInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, padding: Spacing.md, fontSize: FontSizes.sm, color: Colors.textPrimary,
    marginTop: 4,
  },
  payMethodsRow: { flexDirection: 'row', gap: Spacing.xs, marginTop: 4 },
  payMethodChip: {
    flex: 1, paddingVertical: 8, borderRadius: Radius.sm, borderWidth: 1,
    borderColor: Colors.border, alignItems: 'center', backgroundColor: Colors.secondary,
  },
  payMethodChipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  payMethodText: { fontSize: FontSizes.xs, color: Colors.textSecondary, fontWeight: '600' },
  payMethodTextActive: { color: Colors.accent, fontWeight: '800' },

  confirmRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  btn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  cancelBtn: { backgroundColor: Colors.secondary },
  saveBtn: { backgroundColor: Colors.accent },
});
