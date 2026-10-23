import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, SafeAreaView,
  Modal, ScrollView, Platform,
} from 'react-native';
import { salesApi } from '../../../src/services/api';
import { printerService, buildReceipt } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';

const FILTERS = ['All', 'Today', 'Credit'];

export default function SalesHistoryScreen() {
  const [sales, setSales] = useState([]);
  const [search, setSearch] = useState('');
  const [activeFilter, setActiveFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [selectedSale, setSelectedSale] = useState(null);
  const [refundModalVisible, setRefundModalVisible] = useState(false);
  const [refundReason, setRefundReason] = useState('Customer Return');
  const [refunding, setRefunding] = useState(false);
  const [printing, setPrinting] = useState(false);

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

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  // Re-print receipt
  const handleReprint = async (sale) => {
    setPrinting(true);
    try {
      const receiptLines = buildReceipt({
        storeName: 'MariaPOS',
        receiptNo: `${sale.receipt_no} (REPRINT)`,
        cashier: sale.cashier || 'Admin',
        customerName: sale.customer_name,
        items: sale.items || [],
        subtotal: sale.subtotal || sale.total,
        discountAmount: sale.discount || 0,
        total: sale.total,
        paymentMethod: sale.payment_method,
        change: sale.change || 0,
      });

      await printerService.print(receiptLines);
      Alert.alert('✅ Sent', 'Receipt sent to printer.');
    } catch (e) {
      Alert.alert('Print Error', e.message);
    } finally {
      setPrinting(false);
    }
  };

  // Process Return / Refund
  const handleProcessRefund = async () => {
    if (!selectedSale) return;
    setRefunding(true);
    try {
      await salesApi.refund(selectedSale.id, {
        reason: refundReason,
        items: selectedSale.items || [],
      });

      Alert.alert('✅ Refund Completed', 'Items returned to stock and transaction marked refunded.');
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
      case 'Credit': return Colors.warning;
      case 'Online / QR': return '#8e24aa';
      default: return Colors.textSecondary;
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>📋 Sales History & Receipts</Text>
        <TouchableOpacity onPress={fetchSales} style={styles.refreshBtn}>
          <Text style={{ color: Colors.textOnAccent, fontSize: 18 }}>↻</Text>
        </TouchableOpacity>
      </View>

      {/* Search & Filter */}
      <View style={styles.filterBar}>
        <TextInput
          style={styles.searchInput}
          placeholder="🔍 Search receipt #, customer..."
          placeholderTextColor={Colors.textDisabled}
          value={search}
          onChangeText={setSearch}
        />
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

      {/* List */}
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={Colors.accent} />
          <Text style={{ marginTop: Spacing.sm, color: Colors.textSecondary }}>Loading sales...</Text>
        </View>
      ) : sales.length === 0 ? (
        <View style={styles.centerBox}>
          <Text style={{ fontSize: 36, marginBottom: Spacing.sm }}>🧾</Text>
          <Text style={{ fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary }}>
            No Sales Found
          </Text>
          <Text style={{ color: Colors.textSecondary, marginTop: 4 }}>
            Completed transactions will appear here.
          </Text>
        </View>
      ) : (
        <FlatList
          data={sales}
          keyExtractor={(item) => item.id || item.receipt_no}
          contentContainerStyle={styles.listContent}
          renderItem={({ item }) => {
            const isRefunded = item.status === 'refunded';
            const payColor = getPaymentBadgeColor(item.payment_method);
            const dateStr = item.created_at ? new Date(item.created_at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) : '—';

            return (
              <TouchableOpacity
                style={[styles.saleCard, isRefunded && styles.saleCardRefunded]}
                onPress={() => setSelectedSale(item)}
                activeOpacity={0.8}
              >
                <View style={styles.cardTop}>
                  <View>
                    <Text style={styles.receiptNo}>{item.receipt_no}</Text>
                    <Text style={styles.dateText}>{dateStr} • {item.cashier || 'Cashier'}</Text>
                  </View>
                  <Text style={[styles.saleTotal, isRefunded && { textDecorationLine: 'line-through', color: Colors.textDisabled }]}>
                    Rs. {parseFloat(item.total).toFixed(2)}
                  </Text>
                </View>

                <View style={styles.cardBottom}>
                  <Text style={styles.customerName} numberOfLines={1}>
                    👤 {item.customer_name || 'Walk-in Customer'}
                  </Text>
                  <View style={styles.badgeRow}>
                    <View style={[styles.badge, { backgroundColor: payColor + '20', borderColor: payColor }]}>
                      <Text style={[styles.badgeText, { color: payColor }]}>{item.payment_method}</Text>
                    </View>
                    {isRefunded ? (
                      <View style={[styles.badge, { backgroundColor: Colors.danger + '20', borderColor: Colors.danger }]}>
                        <Text style={[styles.badgeText, { color: Colors.danger }]}>REFUNDED</Text>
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
      )}

      {/* Sale Detail / Receipt Modal */}
      {selectedSale && (
        <Modal visible transparent animationType="slide">
          <View style={styles.modalOverlay}>
            <View style={styles.modalCard}>
              <View style={styles.modalHeader}>
                <View>
                  <Text style={styles.modalTitle}>{selectedSale.receipt_no}</Text>
                  <Text style={styles.modalSub}>{new Date(selectedSale.created_at).toLocaleString()}</Text>
                </View>
                <TouchableOpacity onPress={() => setSelectedSale(null)}>
                  <Text style={{ fontSize: 20, color: Colors.textSecondary }}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScroll}>
                <View style={styles.receiptSection}>
                  <Text style={styles.receiptLabel}>Customer: <Text style={styles.receiptVal}>{selectedSale.customer_name || 'Walk-in'}</Text></Text>
                  <Text style={styles.receiptLabel}>Cashier: <Text style={styles.receiptVal}>{selectedSale.cashier || 'Admin'}</Text></Text>
                  <Text style={styles.receiptLabel}>Payment: <Text style={styles.receiptVal}>{selectedSale.payment_method}</Text></Text>
                  {selectedSale.status === 'refunded' && (
                    <Text style={[styles.receiptLabel, { color: Colors.danger, fontWeight: '700' }]}>
                      Status: REFUNDED ({selectedSale.refund_reason || 'Return'})
                    </Text>
                  )}
                </View>

                {/* Items Table */}
                <View style={styles.itemsTable}>
                  <Text style={styles.tableHead}>ITEMS</Text>
                  {(selectedSale.items || []).map((i, idx) => (
                    <View key={idx} style={styles.itemRow}>
                      <Text style={styles.itemName} numberOfLines={1}>{i.name}</Text>
                      <Text style={styles.itemQty}>{i.qty}x</Text>
                      <Text style={styles.itemPrice}>Rs. {(i.price * i.qty).toFixed(2)}</Text>
                    </View>
                  ))}
                </View>

                {/* Totals */}
                <View style={styles.totalsBox}>
                  <View style={styles.totalRow}>
                    <Text style={styles.totalLabel}>Subtotal</Text>
                    <Text style={styles.totalVal}>Rs. {parseFloat(selectedSale.subtotal || selectedSale.total).toFixed(2)}</Text>
                  </View>
                  {selectedSale.discount > 0 && (
                    <View style={styles.totalRow}>
                      <Text style={styles.totalLabel}>Discount</Text>
                      <Text style={[styles.totalVal, { color: Colors.danger }]}>-Rs. {parseFloat(selectedSale.discount).toFixed(2)}</Text>
                    </View>
                  )}
                  <View style={[styles.totalRow, styles.grandTotalRow]}>
                    <Text style={styles.grandTotalLabel}>TOTAL</Text>
                    <Text style={styles.grandTotalVal}>Rs. {parseFloat(selectedSale.total).toFixed(2)}</Text>
                  </View>
                </View>
              </ScrollView>

              {/* Action Buttons */}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.actionBtn, styles.reprintBtn, printing && { opacity: 0.6 }]}
                  onPress={() => handleReprint(selectedSale)}
                  disabled={printing}
                >
                  <Text style={styles.reprintBtnText}>🖨️ Re-Print</Text>
                </TouchableOpacity>

                {selectedSale.status !== 'refunded' && (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.refundBtn]}
                    onPress={() => setRefundModalVisible(true)}
                  >
                    <Text style={styles.refundBtnText}>↩️ Return / Void</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        </Modal>
      )}

      {/* Return Confirmation Modal */}
      {refundModalVisible && (
        <Modal visible transparent animationType="fade">
          <View style={styles.modalOverlay}>
            <View style={[styles.modalCard, { maxHeight: 320 }]}>
              <Text style={styles.modalTitle}>Confirm Return / Refund</Text>
              <Text style={{ color: Colors.textSecondary, marginVertical: Spacing.sm }}>
                This will restock the {selectedSale?.items?.length || 0} items into inventory and mark this bill as refunded.
              </Text>

              <Text style={styles.inputLabel}>Return Reason</Text>
              <TextInput
                style={styles.modalInput}
                value={refundReason}
                onChangeText={setRefundReason}
                placeholder="e.g. Defective item, customer return"
              />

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
                    <Text style={{ fontWeight: '700', color: '#fff' }}>Confirm Refund</Text>
                  )}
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
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    elevation: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  refreshBtn: { padding: Spacing.xs },

  filterBar: {
    backgroundColor: Colors.primary,
    padding: Spacing.md,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  searchInput: {
    backgroundColor: Colors.secondary,
    borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10,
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

  listContent: { padding: Spacing.md, gap: Spacing.sm },
  centerBox: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },

  saleCard: {
    backgroundColor: Colors.primary,
    borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
    elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.06, shadowRadius: 3,
  },
  saleCardRefunded: { opacity: 0.75, backgroundColor: '#fff5f5' },
  cardTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  receiptNo: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  dateText: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  saleTotal: { fontSize: FontSizes.lg, fontWeight: '900', color: Colors.accent },

  cardBottom: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    marginTop: Spacing.md, paddingTop: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.border,
  },
  customerName: { fontSize: FontSizes.xs, color: Colors.textSecondary, flex: 1, marginRight: Spacing.sm },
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
  actionBtn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  reprintBtn: { backgroundColor: Colors.accent },
  reprintBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.sm },
  refundBtn: { backgroundColor: Colors.danger + '15', borderWidth: 1, borderColor: Colors.danger },
  refundBtnText: { color: Colors.danger, fontWeight: '700', fontSize: FontSizes.sm },

  inputLabel: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.sm },
  modalInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, padding: Spacing.md, fontSize: FontSizes.sm, color: Colors.textPrimary,
    marginTop: 4,
  },
  confirmRow: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  btn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },
  cancelBtn: { backgroundColor: Colors.secondary },
  dangerBtn: { backgroundColor: Colors.danger },
});
