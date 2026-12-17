import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform,
} from 'react-native';
import { salesApi } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import { lineNet, money, qtyLabel, packLabel, discountLabel, isWeighted, round3 } from '../../../src/utils/format';
import { paymentsOf, paymentLabel, creditPortion } from '../../../src/utils/payments';
import CustomersPanel from '../../../src/components/CustomersPanel';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import Icon from '../../../src/components/Icon';
import ReceiptPreview from '../../../src/components/ReceiptPreview';
import { useResponsive } from '../../../src/utils/responsive';

const FILTERS = ['All', 'Today', 'Credit', 'Refunded'];

// Damaged and expired goods are written off by default; the rest go back into stock
const RETURN_REASONS = [
  { label: 'Damaged', restock: false },
  { label: 'Expired', restock: false },
  { label: 'Unsold', restock: true },
  { label: 'Wrong item', restock: true },
  { label: 'Customer Return', restock: true },
];

function Choice({ options, value, onChange }) {
  return (
    <View style={styles.choiceRow}>
      {options.map((o) => (
        <TouchableOpacity key={String(o.key)} style={[styles.choice, value === o.key && styles.choiceActive]}
          onPress={() => onChange(o.key)}>
          <Text style={[styles.choiceText, value === o.key && styles.choiceTextActive]}>{o.label}</Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

export default function SalesHistoryScreen() {
  const { isWide } = useResponsive();
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState(null);
  const [refundModalVisible, setRefundModalVisible] = useState(false);
  const [refundReason, setRefundReason] = useState('Customer Return');
  const [restock, setRestock] = useState(true);
  const [settle, setSettle] = useState('balance'); // credit customers: 'balance' | 'cash'
  const [refundQty, setRefundQty] = useState({}); // item id -> qty to return
  const [refunding, setRefunding] = useState(false);
  const [printing, setPrinting] = useState(false);
  // Sale whose bill is shown as it prints (another sale opens on its details again)
  const [billFor, setBillFor] = useState(null);
  const [customersOpen, setCustomersOpen] = useState(false);

  const fetchSales = useCallback(async () => {
    setLoading(true);
    try {
      const data = await salesApi.list(search, activeFilter);
      setSales(data || []);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [search, activeFilter]);

  useFocusEffect(
    useCallback(() => {
      fetchSales();
    }, [fetchSales])
  );

  // Items still eligible for return on a sale
  const outstanding = (sale, line) => round3((line.qty || 0) - ((sale.refunded_qty || {})[line.id] || 0));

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
    if (!refundModalVisible) {
      const t = setTimeout(() => setDetailHidden(false), Platform.OS === 'ios' ? 500 : 0);
      return () => clearTimeout(t);
    }
  }, [refundModalVisible]);

  const openRefund = () => {
    const init = {};
    (selectedSale.items || []).forEach((l) => { init[l.id] = outstanding(selectedSale, l); });
    setRefundQty(init);
    setRefundReason('Customer Return');
    setRestock(true);
    setSettle('balance');
    if (isWide) setRefundModalVisible(true);
    else openOver(() => setRefundModalVisible(true));
  };

  const isRefundable = (sale) => sale.status !== 'refunded';

  // Re-print receipt
  const handleReprint = async (sale) => {
    setPrinting(true);
    try {
      const sent = await printerService.printSale(sale, { reprint: true });
      if (sent) Alert.alert('Sent', 'Receipt sent to printer.');
    } catch (e) {
      Alert.alert('Print Error', e.message);
    } finally {
      setPrinting(false);
    }
  };

  // Process Return / Refund
  const handleProcessRefund = async () => {
    if (!selectedSale) return;
    const items = Object.entries(refundQty)
      .map(([id, qty]) => ({ id, qty: parseFloat(qty) || 0 }))
      .filter((r) => r.qty > 0);
    if (items.length === 0) {
      Alert.alert('Nothing Selected', 'Choose at least one item to return.');
      return;
    }
    setRefunding(true);
    try {
      const { handBack, creditCancelled, balanceApplied } = await salesApi.refund(selectedSale.id, {
        reason: refundReason, items, restock, settle,
      });

      const refundNote = [
        restock ? 'Items with counted stock returned to stock.' : 'Items written off (not put back in stock).',
        creditCancelled > 0 ? `${money(creditCancelled)} was removed from this bill's credit.` : null,
        balanceApplied > 0 ? `${money(balanceApplied)} was taken off the customer's other unpaid bills.` : null,
        handBack > 0 ? `Give the customer ${money(handBack)} back.` : null,
      ].filter(Boolean).join('\n');
      Alert.alert('Return Completed', refundNote);
      setRefundModalVisible(false);
      setSelectedSale(null);
      fetchSales();
    } catch (e) {
      Alert.alert('Refund Failed', e.message);
    } finally {
      setRefunding(false);
    }
  };

  const getPaymentBadgeColor = (method) => {
    switch (method) {
      case 'Cash': return Colors.success;
      case 'Card': return Colors.info;
      case 'Bank Transfer': return '#00796b';
      case 'Cheque': return '#5d4037';
      case 'Split': return Colors.accent;
      case 'Credit': return Colors.warning;
      case 'Online / QR': return '#8e24aa';
      default: return Colors.textSecondary;
    }
  };

  const renderReceiptDetail = (sale, embedded = false) => {
    const billView = billFor === sale.id;
    return (
    <View style={embedded ? styles.detailPaneCard : styles.modalCard}>
      <View style={styles.modalHeader}>
        <View>
          <Text style={styles.modalTitle}>{sale.receipt_no}</Text>
          <Text style={styles.modalSub}>{new Date(sale.created_at).toLocaleString()}</Text>
        </View>
        <View style={styles.headerBtns}>
          <TouchableOpacity
            style={[styles.billBtn, billView && styles.billBtnActive]}
            onPress={() => setBillFor(billView ? null : sale.id)}
            accessibilityLabel={billView ? 'Show sale details' : 'View bill'}
          >
            <Icon name={billView ? 'list-outline' : 'receipt-outline'} size={15} color={billView ? Colors.textOnAccent : Colors.accent} />
            <Text style={[styles.billBtnText, billView && { color: Colors.textOnAccent }]}>{billView ? 'Details' : 'View Bill'}</Text>
          </TouchableOpacity>
          {!embedded && (
            <TouchableOpacity onPress={() => setSelectedSale(null)}>
              <Icon name="close" size={24} color={Colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>
      </View>

      <ScrollView style={styles.modalScroll}>
        {billView ? <ReceiptPreview sale={sale} /> : (
        <>
        <View style={styles.receiptSection}>
          <Text style={styles.receiptLabel}>Cashier: <Text style={styles.receiptVal}>{sale.cashier || 'Admin'}</Text></Text>
          <Text style={styles.receiptLabel}>Customer: <Text style={styles.receiptVal}>{sale.customer_name || 'Walk-in Customer'}</Text></Text>
          <Text style={styles.receiptLabel}>Payment: <Text style={styles.receiptVal}>{sale.payment_method}</Text></Text>
          {paymentsOf(sale).map((p, idx) => (
            <Text key={idx} style={styles.receiptLabel}>
              {paymentLabel(p)}: <Text style={styles.receiptVal}>{money(p.amount)}</Text>
            </Text>
          ))}
          {sale.change_given > 0 && (
            <Text style={styles.receiptLabel}>
              Cash given {money(sale.cash_tendered)}, change <Text style={styles.receiptVal}>{money(sale.change_given)}</Text>
            </Text>
          )}
          {creditPortion(sale) > 0 && (
            <Text style={[styles.receiptLabel, { color: Colors.warning, fontWeight: '700' }]}>
              Sold on credit: {money(creditPortion(sale))}
            </Text>
          )}
          {(sale.status === 'refunded' || sale.status === 'partially_refunded') && (
            <Text style={[styles.receiptLabel, { color: Colors.danger, fontWeight: '700' }]}>
              {sale.status === 'refunded' ? 'Status: REFUNDED' : 'Status: PARTIALLY RETURNED'}
              {' '}({money((sale.refunded_amount || 0), 2)} • {sale.refund_reason || 'Return'})
            </Text>
          )}
        </View>

        {/* Items Table */}
        <View style={styles.itemsTable}>
          <Text style={styles.tableHead}>ITEMS</Text>
          {(sale.items || []).map((i, idx) => (
            <View key={idx} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.itemName, { flex: 0 }]} numberOfLines={2}>{i.name}</Text>
                {!!discountLabel(i) && (
                  <Text style={{ fontSize: FontSizes.xs, color: Colors.success }}>{discountLabel(i)}</Text>
                )}
              </View>
              <Text style={styles.itemQty}>
                {isWeighted(i) ? qtyLabel(i) : `${i.qty}x`}
                {((sale.refunded_qty || {})[i.id] || 0) > 0 ? ` (-${sale.refunded_qty[i.id]})` : ''}
              </Text>
              <Text style={styles.itemPrice}>{money(lineNet(i), 2)}</Text>
            </View>
          ))}
        </View>

        {/* Totals */}
        <View style={styles.totalsBox}>
          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Subtotal</Text>
            <Text style={styles.totalVal}>{money(parseFloat(sale.subtotal || sale.total), 2)}</Text>
          </View>
          {sale.discount > 0 && (
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Discount</Text>
              <Text style={[styles.totalVal, { color: Colors.danger }]}>-{money(parseFloat(sale.discount), 2)}</Text>
            </View>
          )}
          <View style={[styles.totalRow, styles.grandTotalRow]}>
            <Text style={styles.grandTotalLabel}>TOTAL</Text>
            <Text style={styles.grandTotalVal}>{money(parseFloat(sale.total), 2)}</Text>
          </View>
        </View>
        </>
        )}
      </ScrollView>

      {/* Action Buttons */}
      <View style={styles.modalActions}>
        <TouchableOpacity
          style={[styles.actionBtn, styles.reprintBtn, printing && { opacity: 0.6 }]}
          onPress={() => handleReprint(sale)}
          disabled={printing}
        >
          <Icon name="print-outline" size={16} color={Colors.textOnAccent} />
          <Text style={styles.reprintBtnText}>Re-Print</Text>
        </TouchableOpacity>

        {isRefundable(sale) && (
          <TouchableOpacity
            style={[styles.actionBtn, styles.refundBtn]}
            onPress={openRefund}
          >
            <Icon name="return-up-back-outline" size={16} color={Colors.danger} />
            <Text style={styles.refundBtnText}>Return / Void</Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
    );
  };

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader
        icon="list-outline"
        title="Sales History"
        right={
          <>
            <TouchableOpacity onPress={() => setCustomersOpen(true)} style={styles.refreshBtn}>
              <Icon name="people-outline" size={20} color={Colors.accent} />
            </TouchableOpacity>
            <TouchableOpacity onPress={fetchSales} style={styles.refreshBtn}>
              <Icon name="refresh-outline" size={20} color={Colors.accent} />
            </TouchableOpacity>
          </>
        }
      />

      {/* Customers, credit balances and repayments */}
      <Modal
        visible={customersOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setCustomersOpen(false)}
      >
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            {customersOpen && <CustomersPanel onClose={() => setCustomersOpen(false)} />}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      {/* Search & Filter */}
      <View style={styles.filterBar}>
        <View style={styles.searchWrap}>
          <Icon name="search-outline" size={18} color={Colors.textDisabled} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search receipt #, payment, cheque no..."
            placeholderTextColor={Colors.textDisabled}
            value={search}
            onChangeText={setSearch}
          />
        </View>
        <View style={styles.chipRow}>
          {FILTERS.map((f) => (
            <TouchableOpacity
              key={f}
              style={[styles.chip, activeFilter === f && styles.chipActive]}
              onPress={() => setActiveFilter(f)}
            >
              <Text style={[styles.chipText, activeFilter === f && styles.chipTextActive]}>
                {f}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* List + Tablet Detail Split */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={{ marginTop: Spacing.sm, color: Colors.textSecondary }}>Loading sales...</Text>
        </View>
      ) : sales.length === 0 ? (
        <View style={styles.centerBox}>
          <Icon name="receipt-outline" size={40} color={Colors.textDisabled} style={{ marginBottom: Spacing.sm }} />
          <Text style={{ fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary }}>
            No Sales Found
          </Text>
          <Text style={{ color: Colors.textSecondary, marginTop: 4 }}>
            Completed transactions will appear here.
          </Text>
        </View>
      ) : (
        <View style={[styles.body, isWide && styles.bodyWide]}>
          <FlatList
            data={sales}
            keyExtractor={(item) => item.id || item.receipt_no}
            style={{ flex: 1 }}
            contentContainerStyle={styles.listContent}
            renderItem={({ item }) => {
              const isRefunded = item.status === 'refunded';
              const isPartial = item.status === 'partially_refunded';
              const payColor = getPaymentBadgeColor(item.payment_method);
              const dateStr = item.created_at ? new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '—';
              const isSelected = isWide && selectedSale?.id === item.id;

              return (
                <TouchableOpacity
                  style={[styles.saleCard, isRefunded && styles.saleCardRefunded, isSelected && styles.saleCardSelected]}
                  onPress={() => setSelectedSale(item)}
                  activeOpacity={0.8}
                >
                  <View style={styles.cardTop}>
                    <View>
                      <Text style={styles.receiptNo}>{item.receipt_no}</Text>
                      <Text style={styles.dateText}>{dateStr} • {item.cashier || 'Cashier'}</Text>
                    </View>
                    <Text style={[styles.saleTotal, isRefunded && { textDecorationLine: 'line-through', color: Colors.textDisabled }]}>
                      {money(parseFloat(item.total), 2)}
                    </Text>
                  </View>

                  <View style={styles.cardBottom}>
                    <View style={{ flex: 1 }} />
                    <View style={styles.badgeRow}>
                      <View style={[styles.badge, { backgroundColor: payColor + '20', borderColor: payColor }]}>
                        <Text style={[styles.badgeText, { color: payColor }]}>{item.payment_method}</Text>
                      </View>
                      {isRefunded || isPartial ? (
                        <View style={[styles.badge, { backgroundColor: Colors.danger + '20', borderColor: Colors.danger }]}>
                          <Text style={[styles.badgeText, { color: Colors.danger }]}>{isPartial ? 'PARTIAL RETURN' : 'REFUNDED'}</Text>
                        </View>
                      ) : (
                        <View style={[styles.badge, { backgroundColor: Colors.success + '20', borderColor: Colors.success }]}>
                          <Text style={[styles.badgeText, { color: Colors.success }]}>Completed</Text>
                        </View>
                      )}
                    </View>
                  </View>
                </TouchableOpacity>
              );
            }}
          />

          {isWide && (
            <View style={styles.detailPane}>
              {selectedSale ? (
                renderReceiptDetail(selectedSale, true)
              ) : (
                <View style={styles.detailEmpty}>
                  <Icon name="receipt-outline" size={44} color={Colors.textDisabled} />
                  <Text style={{ color: Colors.textDisabled, marginTop: Spacing.sm, fontWeight: '600' }}>
                    Select a sale to view receipt
                  </Text>
                </View>
              )}
            </View>
          )}
        </View>
      )}

      {/* Phone: Sale Detail / Receipt Modal */}
      {!isWide && selectedSale && (
        <Modal visible={!detailHidden && !refundModalVisible} onDismiss={runPending} transparent animationType="slide">
          <View style={styles.modalOverlay}>
            {renderReceiptDetail(selectedSale, false)}
          </View>
        </Modal>
      )}

      {/* Return Confirmation Modal */}
      {refundModalVisible && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <ScrollView keyboardShouldPersistTaps="handled">
              <Text style={styles.modalTitle}>Return Items</Text>
              <Text style={{ color: Colors.textSecondary, marginVertical: Spacing.sm }}>
                Choose how many of each item come back.
              </Text>

              <View>
                {(selectedSale?.items || []).map((l) => {
                  const max = outstanding(selectedSale, l);
                  const q = refundQty[l.id] || 0;
                  return (
                    <View key={l.id} style={styles.returnRow}>
                      <Text style={[styles.itemName, { opacity: max > 0 ? 1 : 0.4 }]} numberOfLines={2}>{l.name}</Text>
                      {max > 0 && isWeighted(l) ? (
                        <View style={styles.stepper}>
                          <TextInput
                            style={[styles.modalInput, { width: 90, marginBottom: 0, textAlign: 'right' }]}
                            keyboardType="decimal-pad"
                            value={String(refundQty[l.id] ?? '')}
                            onChangeText={(v) => setRefundQty((p) => ({ ...p, [l.id]: v.replace(',', '.') }))}
                          />
                          <Text style={styles.stepQty}>/ {qtyLabel(l, max)}</Text>
                        </View>
                      ) : max > 0 ? (
                        <View style={styles.stepper}>
                          <TouchableOpacity
                            style={styles.stepBtn}
                            onPress={() => setRefundQty((p) => ({ ...p, [l.id]: Math.max(0, q - 1) }))}
                          >
                            <Text style={styles.stepText}><Icon name="remove" size={16} color={Colors.textPrimary} /></Text>
                          </TouchableOpacity>
                          <TextInput
                            style={[styles.modalInput, { width: 64, marginBottom: 0, textAlign: 'center' }]}
                            keyboardType="number-pad"
                            value={String(refundQty[l.id] ?? '')}
                            onChangeText={(v) => setRefundQty((p) => ({
                              ...p, [l.id]: Math.min(max, parseInt(v.replace(/\D/g, ''), 10) || 0),
                            }))}
                          />
                          <Text style={styles.stepQty}>/ {packLabel(l, max)}</Text>
                          <TouchableOpacity
                            style={styles.stepBtn}
                            onPress={() => setRefundQty((p) => ({ ...p, [l.id]: Math.min(max, q + 1) }))}
                          >
                            <Text style={styles.stepText}>+</Text>
                          </TouchableOpacity>
                        </View>
                      ) : (
                        <Text style={{ color: Colors.textDisabled, fontSize: FontSizes.xs }}>returned</Text>
                      )}
                    </View>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Return Reason</Text>
              <Choice
                options={RETURN_REASONS.map((r) => ({ key: r.label, label: r.label }))}
                value={refundReason}
                onChange={(label) => {
                  setRefundReason(label);
                  setRestock(RETURN_REASONS.find((r) => r.label === label).restock);
                }}
              />
              <TextInput
                style={styles.modalInput}
                value={refundReason}
                onChangeText={setRefundReason}
                placeholder="e.g. Defective item, customer return"
              />

              <Text style={styles.inputLabel}>Returned Goods</Text>
              <Choice
                options={[{ key: true, label: 'Back to stock' }, { key: false, label: 'Write off' }]}
                value={restock}
                onChange={setRestock}
              />

              {!!selectedSale?.customer_id && (
                <>
                  <Text style={styles.inputLabel}>Money</Text>
                  <Choice
                    options={[{ key: 'balance', label: 'Take off balance' }, { key: 'cash', label: 'Give cash back' }]}
                    value={settle}
                    onChange={setSettle}
                  />
                  <Text style={{ color: Colors.textSecondary, fontSize: FontSizes.xs }}>
                    Unpaid credit on this bill is always cancelled first.
                    {settle === 'balance' ? ' The rest comes off the shop’s other unpaid bills; cash only if they owe nothing.' : ''}
                  </Text>
                </>
              )}

              <View style={styles.confirmRow}>
                <TouchableOpacity
                  style={[styles.btn, styles.cancelBtn]}
                  onPress={() => setRefundModalVisible(false)}
                >
                  <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.btn, styles.dangerBtn, refunding && { opacity: 0.6 }]}
                  onPress={handleProcessRefund}
                  disabled={refunding}
                >
                  {refunding ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={{ fontWeight: '700', color: '#fff' }}>Confirm Return</Text>
                  )}
                </TouchableOpacity>
              </View>
              </ScrollView>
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
  refreshBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },

  filterBar: {
    backgroundColor: Colors.primary,
    padding: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.inputBg,
    borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 10,
    fontSize: FontSizes.sm, color: Colors.textPrimary,
  },
  chipRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: 6,
    borderRadius: Radius.full, borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.secondary,
  },
  chipActive: { backgroundColor: Colors.accentLight, borderColor: Colors.accent },
  chipText: { fontSize: FontSizes.xs, fontWeight: '600', color: Colors.textSecondary },
  chipTextActive: { color: Colors.accent, fontWeight: '700' },

  body: { flex: 1 },
  bodyWide: { flexDirection: 'row' },
  detailPane: {
    flex: 1,
    maxWidth: 460,
    backgroundColor: Colors.primary,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
  },
  detailPaneCard: { flex: 1, padding: Spacing.lg },
  detailEmpty: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },

  listContent: { padding: Spacing.md, gap: Spacing.sm },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },

  saleCard: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
    elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3,
  },
  saleCardRefunded: { opacity: 0.75, backgroundColor: '#fff5f5' },
  saleCardSelected: { borderColor: Colors.accent, borderWidth: 1.5, backgroundColor: '#fffafa' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  receiptNo: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  dateText: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  saleTotal: { fontSize: FontSizes.lg, fontWeight: '900', color: Colors.accent },

  cardBottom: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.md, paddingTop: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  badgeRow: { flexDirection: 'row', gap: 6 },
  badge: {
    paddingHorizontal: 8, paddingVertical: 2, borderRadius: Radius.sm,
    borderWidth: 1,
  },
  badgeText: { fontSize: 10, fontWeight: '700' },

  // Modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center', alignItems: 'center', padding: Spacing.md,
  },
  modalCard: {
    backgroundColor: Colors.primary, width: '100%', maxWidth: 440, maxHeight: '85%',
    borderRadius: Radius.lg, padding: Spacing.lg,
    elevation: 10,
  },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start',
    borderBottomWidth: 1, borderBottomColor: Colors.border, paddingBottom: Spacing.sm,
  },
  modalTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  modalSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  headerBtns: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  billBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6,
    borderRadius: Radius.full, borderWidth: 1.5, borderColor: Colors.accent, backgroundColor: Colors.accentLight,
  },
  billBtnActive: { backgroundColor: Colors.accent },
  billBtnText: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.accent },
  modalScroll: { marginVertical: Spacing.sm },

  receiptSection: { paddingVertical: Spacing.xs, gap: 4 },
  receiptLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary },
  receiptVal: { fontWeight: '700', color: Colors.textPrimary },

  itemsTable: { marginTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: Spacing.sm },
  tableHead: { fontSize: 11, fontWeight: '800', color: Colors.textSecondary, letterSpacing: 1, marginBottom: 4 },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4 },
  itemName: { flex: 2, fontSize: FontSizes.sm, color: Colors.textPrimary },
  itemQty: { flex: 0.6, fontSize: FontSizes.sm, color: Colors.textSecondary, textAlign: 'center' },
  itemPrice: { flex: 1, fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary, textAlign: 'right' },

  totalsBox: { marginTop: Spacing.md, paddingTop: Spacing.sm, borderTopWidth: 1, borderTopColor: Colors.border },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  totalLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary },
  totalVal: { fontSize: FontSizes.xs, fontWeight: '600', color: Colors.textPrimary },
  grandTotalRow: { borderTopWidth: 1, borderTopColor: Colors.border, paddingTop: 6, marginTop: 4 },
  grandTotalLabel: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  grandTotalVal: { fontSize: FontSizes.lg, fontWeight: '900', color: Colors.accent },

  modalActions: { flexDirection: 'row', gap: Spacing.sm, paddingTop: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  actionBtn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, flexDirection: 'row', gap: 6, alignItems: 'center', justifyContent: 'center' },
  reprintBtn: { backgroundColor: Colors.accent },
  reprintBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.sm },
  choiceRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs, marginBottom: Spacing.sm },
  choice: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6 },
  choiceActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  choiceText: { fontSize: FontSizes.xs, fontWeight: '600', color: Colors.textSecondary },
  choiceTextActive: { color: Colors.accent },
  refundBtn: { backgroundColor: Colors.danger + '15', borderWidth: 1, borderColor: Colors.danger },
  refundBtnText: { color: Colors.danger, fontWeight: '700', fontSize: FontSizes.sm },

  inputLabel: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  modalInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, padding: Spacing.md, fontSize: FontSizes.sm, color: Colors.textPrimary,
    marginTop: 4,
  },
  returnRow: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: Spacing.sm,
  },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  stepBtn: {
    width: 30, height: 30, borderRadius: 15, backgroundColor: Colors.secondary,
    borderWidth: 1, borderColor: Colors.border, alignItems: 'center', justifyContent: 'center',
  },
  stepText: { fontSize: 16, fontWeight: '700', color: Colors.textPrimary },
  stepQty: { minWidth: 44, textAlign: 'center', fontWeight: '700', color: Colors.textPrimary },
  confirmRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  btn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  cancelBtn: { backgroundColor: Colors.secondary },
  dangerBtn: { backgroundColor: Colors.danger },
});
