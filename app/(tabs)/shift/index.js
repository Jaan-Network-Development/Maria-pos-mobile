import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, SafeAreaView,
  Modal, ScrollView, Platform, Switch,
} from 'react-native';
import { shiftApi, expensesApi } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';

const EXPENSE_CATEGORIES = [
  'Meals & Tea', 'Utilities', 'Maintenance', 'Supplies', 'Transport', 'Rent', 'Other'
];

export default function ShiftAndExpensesScreen() {
  const [activeTab, setActiveTab] = useState('shift'); // 'shift' | 'expenses'
  const [shift, setShift] = useState(null);
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);

  // Shift Modals
  const [openShiftModal, setOpenShiftModal] = useState(false);
  const [openingFloat, setOpeningFloat] = useState('5000');

  const [cashInModal, setCashInModal] = useState(false);
  const [cashInAmount, setCashInAmount] = useState('');
  const [cashInReason, setCashInReason] = useState('Float Top-up');

  const [cashOutModal, setCashOutModal] = useState(false);
  const [cashOutAmount, setCashOutAmount] = useState('');
  const [cashOutReason, setCashOutReason] = useState('');

  const [closeShiftModal, setCloseShiftModal] = useState(false);
  const [countedCash, setCountedCash] = useState('');
  const [closingNotes, setClosingNotes] = useState('');

  // Expense Modal
  const [expenseModal, setExpenseModal] = useState(false);
  const [expTitle, setExpTitle] = useState('');
  const [expCategory, setExpCategory] = useState('Meals & Tea');
  const [expAmount, setExpAmount] = useState('');
  const [expMethod, setExpMethod] = useState('Cash');
  const [expPaidFromTill, setExpPaidFromTill] = useState(true);
  const [expNotes, setExpNotes] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [curShift, expList] = await Promise.all([
        shiftApi.getCurrent(),
        expensesApi.list(),
      ]);
      setShift(curShift);
      setExpenses(expList || []);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Open Shift
  const handleOpenShift = async () => {
    try {
      await shiftApi.openShift({ openingFloat: parseFloat(openingFloat) || 0, cashier: 'Admin' });
      setOpenShiftModal(false);
      Alert.alert('✅ Shift Opened', 'Cash drawer shift has been initialized.');
      loadData();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  // Cash In
  const handleCashIn = async () => {
    if (!cashInAmount || isNaN(cashInAmount) || parseFloat(cashInAmount) <= 0) {
      Alert.alert('Error', 'Enter a valid amount.');
      return;
    }
    try {
      await shiftApi.cashIn({ amount: parseFloat(cashInAmount), reason: cashInReason });
      setCashInModal(false);
      setCashInAmount('');
      Alert.alert('✅ Cash Added', 'Petty cash added to drawer.');
      loadData();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  // Cash Out
  const handleCashOut = async () => {
    if (!cashOutAmount || isNaN(cashOutAmount) || parseFloat(cashOutAmount) <= 0) {
      Alert.alert('Error', 'Enter a valid amount.');
      return;
    }
    try {
      await shiftApi.cashOut({ amount: parseFloat(cashOutAmount), reason: cashOutReason });
      setCashOutModal(false);
      setCashOutAmount('');
      Alert.alert('✅ Cash Deducted', 'Payout recorded from drawer.');
      loadData();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  // Close Shift & Print Z-Report
  const handleCloseShift = async () => {
    if (countedCash === '' || isNaN(countedCash)) {
      Alert.alert('Error', 'Enter the physical counted cash amount.');
      return;
    }
    try {
      const updated = await shiftApi.closeShift({
        countedCash: parseFloat(countedCash),
        notes: closingNotes,
      });

      const summary = updated.closed_summary;
      const varianceStr = summary.variance >= 0
        ? `+Rs. ${summary.variance.toFixed(2)} (OVER)`
        : `-Rs. ${Math.abs(summary.variance).toFixed(2)} (SHORT)`;

      // Print Z-Report
      try {
        await printerService.print([
          '================================',
          '     MariaPOS Z-REPORT (SHIFT)  ',
          '================================',
          `Closed  : ${new Date().toLocaleString()}`,
          `Cashier : Admin`,
          '--------------------------------',
          `Opening Float : Rs. ${summary.opening_float.toFixed(2)}`,
          `Cash Sales    : Rs. ${summary.cash_sales.toFixed(2)}`,
          `Cash In (+)   : Rs. ${summary.cash_in.toFixed(2)}`,
          `Cash Out (-)  : Rs. ${summary.cash_out.toFixed(2)}`,
          '--------------------------------',
          `Expected Cash : Rs. ${summary.expected_cash.toFixed(2)}`,
          `Actual Count  : Rs. ${summary.actual_counted.toFixed(2)}`,
          `Difference    : ${varianceStr}`,
          '--------------------------------',
          `Notes: ${closingNotes || 'None'}`,
          '================================',
          '', '', '',
        ]);
      } catch (_) {}

      Alert.alert('✅ Shift Closed', `Z-Report generated.\nDrawer difference: ${varianceStr}`);
      setCloseShiftModal(false);
      setCountedCash('');
      setClosingNotes('');
      loadData();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  // Save Expense
  const handleSaveExpense = async () => {
    if (!expTitle.trim() || !expAmount || isNaN(expAmount) || parseFloat(expAmount) <= 0) {
      Alert.alert('Error', 'Please enter a title and valid expense amount.');
      return;
    }
    try {
      await expensesApi.create({
        title: expTitle.trim(),
        category: expCategory,
        amount: parseFloat(expAmount),
        payment_method: expMethod,
        paid_from_till: expPaidFromTill && expMethod === 'Cash',
        notes: expNotes,
      });

      Alert.alert('✅ Saved', 'Store expense recorded.');
      setExpenseModal(false);
      setExpTitle('');
      setExpAmount('');
      setExpNotes('');
      loadData();
    } catch (e) {
      Alert.alert('Error', e.message);
    }
  };

  const isShiftOpen = shift && shift.status === 'open';
  const expectedDrawerCash = isShiftOpen
    ? (shift.opening_float || 0) + (shift.cash_sales || 0) + (shift.cash_in || 0) - (shift.cash_out || 0)
    : 0;

  const totalExpenses = expenses.reduce((acc, e) => acc + (parseFloat(e.amount) || 0), 0);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>💵 Shift & Store Expenses</Text>
        <TouchableOpacity onPress={loadData} style={styles.refreshBtn}>
          <Text style={{ color: Colors.textOnAccent, fontSize: 18 }}>↻</Text>
        </TouchableOpacity>
      </View>

      {/* Segmented Tab Bar */}
      <View style={styles.tabBar}>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'shift' && styles.tabBtnActive]}
          onPress={() => setActiveTab('shift')}
        >
          <Text style={[styles.tabText, activeTab === 'shift' && styles.tabTextActive]}>
            💵 Till & Shift Drawer
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, activeTab === 'expenses' && styles.tabBtnActive]}
          onPress={() => setActiveTab('expenses')}
        >
          <Text style={[styles.tabText, activeTab === 'expenses' && styles.tabTextActive]}>
            💸 Store Expenses ({expenses.length})
          </Text>
        </TouchableOpacity>
      </View>

      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={{ marginTop: Spacing.sm, color: Colors.textSecondary }}>Loading data...</Text>
        </View>
      ) : activeTab === 'shift' ? (
        // ── TAB 1: TILL & SHIFT ──
        <ScrollView contentContainerStyle={styles.scrollContent}>
          {/* Status Banner */}
          <View style={[styles.statusBanner, isShiftOpen ? styles.statusOpen : styles.statusClosed]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.statusTitle}>
                {isShiftOpen ? '🟢 Current Shift Active' : '🔴 Till Shift Closed'}
              </Text>
              <Text style={styles.statusSub}>
                {isShiftOpen
                  ? `Opened at ${new Date(shift.opened_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} by ${shift.cashier || 'Admin'}`
                  : 'Open a shift to start cash tracking.'}
              </Text>
            </View>
            {!isShiftOpen ? (
              <TouchableOpacity style={styles.openShiftBtn} onPress={() => setOpenShiftModal(true)}>
                <Text style={styles.openShiftBtnText}>🔓 Open Till</Text>
              </TouchableOpacity>
            ) : (
              <TouchableOpacity style={styles.closeShiftBtn} onPress={() => setCloseShiftModal(true)}>
                <Text style={styles.closeShiftBtnText}>🔒 Close Till</Text>
              </TouchableOpacity>
            )}
          </View>

          {isShiftOpen && (
            <>
              {/* Expected Drawer Card */}
              <View style={styles.drawerCard}>
                <Text style={styles.drawerLabel}>EXPECTED CASH IN DRAWER</Text>
                <Text style={styles.drawerValue}>Rs. {expectedDrawerCash.toFixed(2)}</Text>
                <Text style={styles.drawerSub}>Count cash before closing shift</Text>
              </View>

              {/* Shift Breakdown Grid */}
              <View style={styles.grid}>
                <View style={styles.gridCard}>
                  <Text style={styles.gridLabel}>Opening Float</Text>
                  <Text style={styles.gridVal}>Rs. {parseFloat(shift.opening_float || 0).toFixed(2)}</Text>
                </View>
                <View style={styles.gridCard}>
                  <Text style={styles.gridLabel}>Cash Sales</Text>
                  <Text style={[styles.gridVal, { color: Colors.success }]}>+Rs. {parseFloat(shift.cash_sales || 0).toFixed(2)}</Text>
                </View>
                <View style={styles.gridCard}>
                  <Text style={styles.gridLabel}>Cash In (Float Top-up)</Text>
                  <Text style={[styles.gridVal, { color: Colors.info }]}>+Rs. {parseFloat(shift.cash_in || 0).toFixed(2)}</Text>
                </View>
                <View style={styles.gridCard}>
                  <Text style={styles.gridLabel}>Cash Out (Expenses)</Text>
                  <Text style={[styles.gridVal, { color: Colors.danger }]}>-Rs. {parseFloat(shift.cash_out || 0).toFixed(2)}</Text>
                </View>
              </View>

              {/* Petty Cash Action Buttons */}
              <View style={styles.pettyRow}>
                <TouchableOpacity
                  style={[styles.pettyBtn, { backgroundColor: Colors.info + '18', borderColor: Colors.info }]}
                  onPress={() => setCashInModal(true)}
                >
                  <Text style={[styles.pettyBtnText, { color: Colors.info }]}>📥 Cash In (+ Float)</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.pettyBtn, { backgroundColor: Colors.danger + '18', borderColor: Colors.danger }]}
                  onPress={() => setCashOutModal(true)}
                >
                  <Text style={[styles.pettyBtnText, { color: Colors.danger }]}>📤 Cash Out (- Payout)</Text>
                </TouchableOpacity>
              </View>

              {/* Cash Log Entries */}
              <View style={styles.logSection}>
                <Text style={styles.logTitle}>Recent Shift Drawer Activity</Text>
                {[
                  ...(shift.cash_in_entries || []).map((e) => ({ ...e, type: 'IN' })),
                  ...(shift.cash_out_entries || []).map((e) => ({ ...e, type: 'OUT' })),
                ].length === 0 ? (
                  <Text style={styles.emptyLogText}>No petty cash adjustments yet.</Text>
                ) : (
                  [
                    ...(shift.cash_in_entries || []).map((e) => ({ ...e, type: 'IN' })),
                    ...(shift.cash_out_entries || []).map((e) => ({ ...e, type: 'OUT' })),
                  ].map((e, idx) => (
                    <View key={idx} style={styles.logRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.logReason}>{e.reason}</Text>
                        <Text style={styles.logTime}>{new Date(e.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                      </View>
                      <Text style={[styles.logAmount, e.type === 'IN' ? { color: Colors.success } : { color: Colors.danger }]}>
                        {e.type === 'IN' ? '+' : '-'}Rs. {parseFloat(e.amount).toFixed(2)}
                      </Text>
                    </View>
                  ))
                )}
              </View>
            </>
          )}

          {!isShiftOpen && shift?.closed_summary && (
            <View style={styles.summaryCard}>
              <Text style={styles.summaryTitle}>Last Shift Summary (Z-Report)</Text>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Expected Cash:</Text>
                <Text style={styles.summaryVal}>Rs. {shift.closed_summary.expected_cash.toFixed(2)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Actual Counted:</Text>
                <Text style={styles.summaryVal}>Rs. {shift.closed_summary.actual_counted.toFixed(2)}</Text>
              </View>
              <View style={[styles.summaryRow, { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 4 }]}>
                <Text style={styles.summaryLabel}>Variance:</Text>
                <Text style={[styles.summaryVal, { fontWeight: '900', color: shift.closed_summary.variance < 0 ? Colors.danger : Colors.success }]}>
                  {shift.closed_summary.variance >= 0 ? '+' : ''}Rs. {shift.closed_summary.variance.toFixed(2)}
                </Text>
              </View>
            </View>
          )}
        </ScrollView>
      ) : (
        // ── TAB 2: STORE EXPENSES ──
        <View style={{ flex: 1 }}>
          <View style={styles.expenseSummaryBar}>
            <View>
              <Text style={styles.expSumLabel}>Total Store Expenses</Text>
              <Text style={styles.expSumVal}>Rs. {totalExpenses.toFixed(2)}</Text>
            </View>
            <TouchableOpacity style={styles.addExpBtn} onPress={() => setExpenseModal(true)}>
              <Text style={styles.addExpBtnText}>+ Log Expense</Text>
            </TouchableOpacity>
          </View>

          <FlatList
            data={expenses}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => (
              <View style={styles.expenseCard}>
                <View style={styles.expCardHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.expTitle}>{item.title}</Text>
                    <Text style={styles.expCategory}>🏷️ {item.category} • {item.payment_method}</Text>
                  </View>
                  <Text style={styles.expAmount}>-Rs. {parseFloat(item.amount).toFixed(2)}</Text>
                </View>
                <View style={styles.expCardFooter}>
                  <Text style={styles.expDate}>{new Date(item.date).toLocaleDateString()} {new Date(item.date).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text>
                  {item.paid_from_till && (
                    <View style={styles.tillBadge}>
                      <Text style={styles.tillBadgeText}>Paid from Till</Text>
                    </View>
                  )}
                </View>
                {item.notes ? <Text style={styles.expNotes}>"{item.notes}"</Text> : null}
              </View>
            )}
          />
        </View>
      )}

      {/* Open Shift Modal */}
      {openShiftModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Open Cash Drawer Shift</Text>
              <Text style={styles.inputLabel}>Starting Cash Float (Rs.) *</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={openingFloat}
                onChangeText={setOpeningFloat}
                placeholder="5000"
              />
              <View style={styles.confirmRow}>
                <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => setOpenShiftModal(false)}>
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.saveBtn]} onPress={handleOpenShift}>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Start Shift</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Cash In Modal */}
      {cashInModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>📥 Cash In (Add to Drawer)</Text>
              <Text style={styles.inputLabel}>Amount (Rs.) *</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={cashInAmount}
                onChangeText={setCashInAmount}
                placeholder="1000"
              />
              <Text style={styles.inputLabel}>Reason</Text>
              <TextInput
                style={styles.modalInput}
                value={cashInReason}
                onChangeText={setCashInReason}
                placeholder="e.g. Added change, owner deposit"
              />
              <View style={styles.confirmRow}>
                <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => setCashInModal(false)}>
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.saveBtn]} onPress={handleCashIn}>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Add Cash</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Cash Out Modal */}
      {cashOutModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>📤 Cash Out (Drawer Payout)</Text>
              <Text style={styles.inputLabel}>Amount (Rs.) *</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={cashOutAmount}
                onChangeText={setCashOutAmount}
                placeholder="500"
              />
              <Text style={styles.inputLabel}>Reason / Payout For *</Text>
              <TextInput
                style={styles.modalInput}
                value={cashOutReason}
                onChangeText={setCashOutReason}
                placeholder="e.g. Milk delivery, cleaning, courier"
              />
              <View style={styles.confirmRow}>
                <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => setCashOutModal(false)}>
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.dangerBtn]} onPress={handleCashOut}>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Deduct Cash</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Close Shift Modal */}
      {closeShiftModal && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>🔒 Close Till & End Shift</Text>
              <Text style={{ color: Colors.textSecondary, marginBottom: Spacing.sm }}>
                Expected in drawer: <Text style={{ fontWeight: '900', color: Colors.accent }}>Rs. {expectedDrawerCash.toFixed(2)}</Text>
              </Text>
              <Text style={styles.inputLabel}>Actual Counted Cash (Rs.) *</Text>
              <TextInput
                style={styles.modalInput}
                keyboardType="numeric"
                value={countedCash}
                onChangeText={setCountedCash}
                placeholder="Count physical cash in drawer"
              />
              <Text style={styles.inputLabel}>Closing Remarks / Notes</Text>
              <TextInput
                style={styles.modalInput}
                value={closingNotes}
                onChangeText={setClosingNotes}
                placeholder="e.g. Drawer balanced, shift handover"
              />
              <View style={styles.confirmRow}>
                <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => setCloseShiftModal(false)}>
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.dangerBtn]} onPress={handleCloseShift}>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Reconcile & Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Log Expense Modal */}
      {expenseModal && (
        <Modal visible transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Log Store Expense</Text>
              <ScrollView style={{ marginVertical: Spacing.sm }}>
                <Text style={styles.inputLabel}>Expense Title *</Text>
                <TextInput
                  style={styles.modalInput}
                  value={expTitle}
                  onChangeText={setExpTitle}
                  placeholder="e.g. Tea & snacks, Light bulb"
                />

                <Text style={styles.inputLabel}>Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginVertical: 4 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <TouchableOpacity
                        key={c}
                        style={[styles.categoryChip, expCategory === c && styles.categoryChipActive]}
                        onPress={() => setExpCategory(c)}
                      >
                        <Text style={[styles.categoryChipText, expCategory === c && styles.categoryChipTextActive]}>{c}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>
                </ScrollView>

                <Text style={styles.inputLabel}>Amount (Rs.) *</Text>
                <TextInput
                  style={styles.modalInput}
                  keyboardType="numeric"
                  value={expAmount}
                  onChangeText={setExpAmount}
                  placeholder="0.00"
                />

                <Text style={styles.inputLabel}>Payment Method</Text>
                <View style={{ flexDirection: 'row', gap: 6, marginVertical: 4 }}>
                  {['Cash', 'Bank Transfer', 'Card'].map((m) => (
                    <TouchableOpacity
                      key={m}
                      style={[styles.categoryChip, expMethod === m && styles.categoryChipActive, { flex: 1, alignItems: 'center' }]}
                      onPress={() => setExpMethod(m)}
                    >
                      <Text style={[styles.categoryChipText, expMethod === m && styles.categoryChipTextActive]}>{m}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {expMethod === 'Cash' && isShiftOpen && (
                  <View style={styles.switchRow}>
                    <Text style={{ fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textPrimary, flex: 1 }}>
                      Deduct directly from Current Till Drawer
                    </Text>
                    <Switch value={expPaidFromTill} onValueChange={setExpPaidFromTill} />
                  </View>
                )}

                <Text style={styles.inputLabel}>Notes</Text>
                <TextInput
                  style={styles.modalInput}
                  value={expNotes}
                  onChangeText={setExpNotes}
                  placeholder="Remarks..."
                />
              </ScrollView>

              <View style={styles.confirmRow}>
                <TouchableOpacity style={[styles.btn, styles.cancelBtn]} onPress={() => setExpenseModal(false)}>
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity style={[styles.btn, styles.saveBtn]} onPress={handleSaveExpense}>
                  <Text style={{ fontWeight: '700', color: '#fff' }}>Save Expense</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </Modal>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.secondary },
  header: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    elevation: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  refreshBtn: { padding: Spacing.xs },

  tabBar: {
    flexDirection: 'row', backgroundColor: Colors.primary,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: 'center' },
  tabBtnActive: { borderBottomWidth: 3, borderBottomColor: Colors.accent },
  tabText: { fontSize: FontSizes.xs, fontWeight: '600', color: Colors.textSecondary },
  tabTextActive: { color: Colors.accent, fontWeight: '800' },

  scrollContent: { padding: Spacing.md },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },

  statusBanner: {
    padding: Spacing.md, borderRadius: Radius.md, flexDirection: 'row',
    alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md,
    borderWidth: 1,
  },
  statusOpen: { backgroundColor: Colors.success + '12', borderColor: Colors.success },
  statusClosed: { backgroundColor: Colors.danger + '12', borderColor: Colors.danger },
  statusTitle: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  statusSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  openShiftBtn: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.sm },
  openShiftBtnText: { color: '#fff', fontWeight: '800', fontSize: FontSizes.xs },
  closeShiftBtn: { backgroundColor: Colors.danger, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.sm },
  closeShiftBtnText: { color: '#fff', fontWeight: '800', fontSize: FontSizes.xs },

  drawerCard: {
    backgroundColor: Colors.accent, borderRadius: Radius.lg,
    padding: Spacing.lg, alignItems: 'center', marginBottom: Spacing.md,
    elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.15, shadowRadius: 6,
  },
  drawerLabel: { fontSize: 11, fontWeight: '800', color: 'rgba(255,255,255,0.8)', letterSpacing: 1 },
  drawerValue: { fontSize: 32, fontWeight: '900', color: '#fff', marginVertical: 4 },
  drawerSub: { fontSize: 11, color: 'rgba(255,255,255,0.7)' },

  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  gridCard: {
    flex: 1, minWidth: '45%', backgroundColor: Colors.primary,
    borderRadius: Radius.md, padding: Spacing.md, borderWidth: 1, borderColor: Colors.border,
  },
  gridLabel: { fontSize: 11, color: Colors.textSecondary, fontWeight: '600' },
  gridVal: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary, marginTop: 2 },

  pettyRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  pettyBtn: {
    flex: 1, paddingVertical: 12, borderRadius: Radius.md, borderWidth: 1,
    alignItems: 'center',
  },
  pettyBtnText: { fontWeight: '800', fontSize: FontSizes.sm },

  logSection: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.md, borderWidth: 1, borderColor: Colors.border,
  },
  logTitle: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary, marginBottom: Spacing.sm },
  emptyLogText: { color: Colors.textDisabled, fontSize: FontSizes.xs, paddingVertical: Spacing.xs },
  logRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 6, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  logReason: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary },
  logTime: { fontSize: 10, color: Colors.textSecondary, marginTop: 1 },
  logAmount: { fontSize: FontSizes.sm, fontWeight: '800' },

  summaryCard: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.lg, borderWidth: 1, borderColor: Colors.border, marginTop: Spacing.md,
  },
  summaryTitle: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary, marginBottom: Spacing.md },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  summaryLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  summaryVal: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },

  // Expenses Tab
  expenseSummaryBar: {
    backgroundColor: Colors.primary, padding: Spacing.md,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  expSumLabel: { fontSize: 11, color: Colors.textSecondary, textTransform: 'uppercase', fontWeight: '700' },
  expSumVal: { fontSize: FontSizes.xl, fontWeight: '900', color: Colors.accent, marginTop: 1 },
  addExpBtn: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.md, paddingVertical: 8, borderRadius: Radius.md },
  addExpBtnText: { color: '#fff', fontWeight: '800', fontSize: FontSizes.sm },

  listContent: { padding: Spacing.md, gap: Spacing.sm },
  expenseCard: {
    backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
  },
  expCardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  expTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  expCategory: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  expAmount: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.danger },
  expCardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: Spacing.sm },
  expDate: { fontSize: 10, color: Colors.textSecondary },
  tillBadge: { backgroundColor: Colors.info + '18', paddingHorizontal: 6, paddingVertical: 2, borderRadius: Radius.sm },
  tillBadgeText: { fontSize: 9, fontWeight: '700', color: Colors.info },
  expNotes: { fontSize: 11, color: Colors.textSecondary, fontStyle: 'italic', marginTop: 4 },

  // Modals
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center', padding: Spacing.md,
  },
  modalCard: {
    backgroundColor: Colors.primary, width: '100%', maxWidth: 460, maxHeight: '88%',
    borderRadius: Radius.lg, padding: Spacing.lg,
  },
  modalTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary, marginBottom: Spacing.sm },
  inputLabel: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  modalInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, padding: Spacing.md, fontSize: FontSizes.sm, color: Colors.textPrimary,
    marginTop: 4,
  },
  categoryChip: {
    paddingHorizontal: 12, paddingVertical: 8, borderRadius: Radius.sm, borderWidth: 1,
    borderColor: Colors.border, backgroundColor: Colors.secondary,
  },
  categoryChipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  categoryChipText: { fontSize: FontSizes.xs, color: Colors.textSecondary, fontWeight: '600' },
  categoryChipTextActive: { color: Colors.accent, fontWeight: '800' },
  switchRow: { flexDirection: 'row', alignItems: 'center', marginVertical: Spacing.sm },

  confirmRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  btn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  cancelBtn: { backgroundColor: Colors.secondary },
  saveBtn: { backgroundColor: Colors.accent },
  dangerBtn: { backgroundColor: Colors.danger },
});
