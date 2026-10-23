import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, SafeAreaView,
  Modal, ScrollView, Platform, useWindowDimensions,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCart } from '../../../src/context/CartContext';
import { useAuth } from '../../../src/context/AuthContext';
import { productsApi, salesApi, customersApi } from '../../../src/services/api';
import { printerService, buildReceipt } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';

// ─── Product Card ────────────────────────────────────────────
function ProductCard({ item, onPress }) {
  const isLow = item.stock <= (item.low_stock_threshold || 5);
  const isOut = item.stock <= 0;

  return (
    <TouchableOpacity
      style={[styles.productCard, isOut && styles.productCardOut]}
      onPress={() => !isOut && onPress(item)}
      activeOpacity={0.75}
      disabled={isOut}
    >
      <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
      <Text style={styles.productPrice}>Rs. {parseFloat(item.price).toFixed(2)}</Text>
      <View style={[styles.stockBadge, isOut ? styles.stockOut : isLow ? styles.stockLow : styles.stockOk]}>
        <Text style={styles.stockBadgeText}>
          {isOut ? 'Out' : isLow ? `Low: ${item.stock}` : `${item.stock}`}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

// ─── Cart Item Row ────────────────────────────────────────────
function CartItemRow({ item, onQtyChange, onRemove }) {
  const net = (item.price * item.qty * (1 - (item.itemDiscount || 0) / 100));
  return (
    <View style={styles.cartRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.cartItemName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.cartItemPrice}>Rs. {parseFloat(item.price).toFixed(2)} each</Text>
      </View>
      <View style={styles.qtyControls}>
        <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty - 1)}>
          <Text style={styles.qtyBtnText}>−</Text>
        </TouchableOpacity>
        <Text style={styles.qtyText}>{item.qty}</Text>
        <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty + 1)}>
          <Text style={styles.qtyBtnText}>+</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.cartLineTotal}>Rs. {net.toFixed(2)}</Text>
      <TouchableOpacity onPress={() => onRemove(item.id)} style={styles.removeBtn}>
        <Text style={{ color: Colors.danger, fontSize: 16 }}>✕</Text>
      </TouchableOpacity>
    </View>
  );
}

const DEFAULT_CUSTOMER = { id: null, name: 'Walk-in Customer' };
const STORAGE_PARKED_CARTS = '@mariapos_parked_carts_v1';

// ─── Main Billing Screen ─────────────────────────────────────
export default function BillingScreen() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;

  const { user } = useAuth();
  const { items, addItem, removeItem, updateQty, clearCart,
    subtotal, discountAmount, total, itemCount, discount, setDiscount, restoreCart } = useCart();

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cashTendered, setCashTendered] = useState('');
  const [processing, setProcessing] = useState(false);
  const [cartVisible, setCartVisible] = useState(false);

  // Customer state & picker
  const [selectedCustomer, setSelectedCustomer] = useState(DEFAULT_CUSTOMER);
  const [customerModal, setCustomerModal] = useState(false);
  const [customerList, setCustomerList] = useState([]);
  const [customerSearch, setCustomerSearch] = useState('');

  // Parked bills
  const [parkedCarts, setParkedCarts] = useState([]);
  const [parkedModal, setParkedModal] = useState(false);

  const fetchProducts = useCallback(async (q = '') => {
    setLoading(true);
    try {
      const data = await productsApi.list(q);
      setProducts(data.products || data || []);
    } catch (e) {
      Alert.alert('Error', 'Could not load products: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadParkedCarts = async () => {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_PARKED_CARTS);
      setParkedCarts(raw ? JSON.parse(raw) : []);
    } catch (_) {}
  };

  useEffect(() => {
    fetchProducts();
    loadParkedCarts();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => fetchProducts(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  // Load Customers for Picker
  const openCustomerPicker = async () => {
    try {
      const list = await customersApi.list(customerSearch);
      setCustomerList(list || []);
      setCustomerModal(true);
    } catch (e) {
      Alert.alert('Error', 'Could not load customers');
    }
  };

  // Park active cart
  const handleParkCart = async () => {
    if (items.length === 0) {
      Alert.alert('Empty Cart', 'Add items before parking.');
      return;
    }
    const newParked = [
      ...parkedCarts,
      {
        id: `parked-${Date.now()}`,
        date: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        customer: selectedCustomer,
        items: [...items],
        discount,
        subtotal,
        total,
      },
    ];
    await AsyncStorage.setItem(STORAGE_PARKED_CARTS, JSON.stringify(newParked));
    setParkedCarts(newParked);
    clearCart();
    setSelectedCustomer(DEFAULT_CUSTOMER);
    Alert.alert('⏸️ Cart Parked', 'You can resume this bill from the top "Parked" button.');
  };

  // Resume parked cart
  const handleResumeParked = async (parked) => {
    if (items.length > 0) {
      Alert.alert('Active Cart', 'Please complete or clear your current cart before resuming.');
      return;
    }
    clearCart();
    (parked.items || []).forEach((i) => {
      for (let n = 0; n < i.qty; n++) addItem(i);
    });
    setDiscount(parked.discount || 0);
    setSelectedCustomer(parked.customer || DEFAULT_CUSTOMER);

    const remaining = parkedCarts.filter((p) => p.id !== parked.id);
    await AsyncStorage.setItem(STORAGE_PARKED_CARTS, JSON.stringify(remaining));
    setParkedCarts(remaining);
    setParkedModal(false);
  };

  const handleCheckout = async () => {
    if (items.length === 0) {
      Alert.alert('Empty Cart', 'Add items before checking out.');
      return;
    }
    setPaymentModal(true);
  };

  const handleConfirmSale = async () => {
    // Credit Sale Validation
    if (paymentMethod === 'Credit') {
      if (!selectedCustomer.id) {
        Alert.alert(
          'Customer Required',
          'Please select a registered customer for Credit ("Pay Later") sales.',
          [
            { text: 'Cancel' },
            { text: 'Select Customer', onPress: () => { setPaymentModal(false); openCustomerPicker(); } },
          ]
        );
        return;
      }
      const availableCredit = (selectedCustomer.credit_limit || 0) - (selectedCustomer.credit_balance || 0);
      if (total > availableCredit) {
        Alert.alert(
          'Credit Limit Exceeded',
          `Sale total (Rs. ${total.toFixed(2)}) exceeds available credit limit (Rs. ${availableCredit.toFixed(2)}).\nMax Limit: Rs. ${selectedCustomer.credit_limit}.`
        );
        return;
      }
    }

    const change = paymentMethod === 'Cash'
      ? parseFloat(cashTendered || 0) - total
      : 0;

    if (paymentMethod === 'Cash' && parseFloat(cashTendered || 0) < total) {
      Alert.alert('Insufficient Cash', 'Cash tendered is less than total.');
      return;
    }

    setProcessing(true);
    try {
      const receiptNo = `RCP-${Date.now().toString().slice(-6)}`;
      const salePayload = {
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          qty: i.qty,
          price: i.price,
          item_discount: i.itemDiscount || 0,
        })),
        discount_pct: discount,
        subtotal,
        total,
        payment_method: paymentMethod,
        customer_id: selectedCustomer.id,
        customer_name: selectedCustomer.name,
        cash_tendered: paymentMethod === 'Cash' ? parseFloat(cashTendered) : null,
        change_given: paymentMethod === 'Cash' ? change : null,
        receipt_no: receiptNo,
      };

      await salesApi.create(salePayload);

      // Print receipt
      try {
        const receiptLines = buildReceipt({
          storeName: 'MariaPOS',
          items,
          subtotal,
          discountAmount,
          total,
          paymentMethod,
          change,
          cashier: user?.full_name || user?.username || 'Admin',
          customerName: selectedCustomer.name,
          receiptNo,
        });
        await printerService.print(receiptLines);
      } catch (printErr) {
        Alert.alert('Print Notice', `Sale saved. Print alert: ${printErr.message}`);
      }

      Alert.alert('✅ Sale Complete', `Receipt: ${receiptNo}\nCustomer: ${selectedCustomer.name}\nPayment: ${paymentMethod}`, [
        {
          text: 'OK',
          onPress: () => {
            clearCart();
            setSelectedCustomer(DEFAULT_CUSTOMER);
            setPaymentModal(false);
            setCashTendered('');
            fetchProducts();
          },
        },
      ]);
    } catch (e) {
      Alert.alert('Sale Error', e.message);
    } finally {
      setProcessing(false);
    }
  };

  // Cart Panel
  const CartPanel = () => (
    <View style={[styles.cartPanel, isTablet && styles.cartPanelTablet]}>
      {/* Customer Selector Chip */}
      <View style={styles.customerSelectorBar}>
        <View style={{ flex: 1 }}>
          <Text style={styles.customerSelectLabel}>CUSTOMER</Text>
          <Text style={styles.customerSelectName} numberOfLines={1}>
            👤 {selectedCustomer.name}
          </Text>
          {selectedCustomer.id && (
            <Text style={styles.customerSelectDebt}>
              Debt: Rs. {parseFloat(selectedCustomer.credit_balance || 0).toFixed(2)} / Max: Rs. {parseFloat(selectedCustomer.credit_limit || 0).toFixed(0)}
            </Text>
          )}
        </View>
        <TouchableOpacity style={styles.changeCustBtn} onPress={openCustomerPicker}>
          <Text style={styles.changeCustBtnText}>Change</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.cartHeader}>
        <Text style={styles.cartTitle}>🛒 Cart ({itemCount})</Text>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <TouchableOpacity onPress={handleParkCart}>
            <Text style={{ color: Colors.warning, fontSize: FontSizes.xs, fontWeight: '700' }}>⏸️ Park</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clearCart}>
            <Text style={{ color: Colors.danger, fontSize: FontSizes.xs, fontWeight: '700' }}>Clear</Text>
          </TouchableOpacity>
        </View>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyCart}>
          <Text style={{ fontSize: 40 }}>🛒</Text>
          <Text style={{ color: Colors.textDisabled, marginTop: Spacing.sm }}>Cart is empty</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          {items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              onQtyChange={updateQty}
              onRemove={removeItem}
            />
          ))}
        </ScrollView>
      )}

      {/* Discount */}
      <View style={styles.discountRow}>
        <Text style={styles.discountLabel}>Bill Discount %</Text>
        <TextInput
          style={styles.discountInput}
          keyboardType="numeric"
          value={String(discount)}
          onChangeText={(v) => setDiscount(Math.min(100, Math.max(0, parseFloat(v) || 0)))}
          placeholder="0"
        />
      </View>

      {/* Totals */}
      <View style={styles.totalsBox}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Subtotal</Text>
          <Text style={styles.totalValue}>Rs. {subtotal.toFixed(2)}</Text>
        </View>
        {discountAmount > 0 && (
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: Colors.success }]}>Discount</Text>
            <Text style={[styles.totalValue, { color: Colors.success }]}>- Rs. {discountAmount.toFixed(2)}</Text>
          </View>
        )}
        <View style={[styles.totalRow, styles.totalFinal]}>
          <Text style={styles.totalFinalLabel}>TOTAL</Text>
          <Text style={styles.totalFinalValue}>Rs. {total.toFixed(2)}</Text>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.checkoutBtn, items.length === 0 && styles.checkoutBtnDisabled]}
        onPress={handleCheckout}
        disabled={items.length === 0}
        activeOpacity={0.85}
      >
        <Text style={styles.checkoutBtnText}>Checkout →</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.headerTitle}>🧾 POS Billing</Text>
        <View style={{ flexDirection: 'row', gap: Spacing.xs, alignItems: 'center' }}>
          {parkedCarts.length > 0 && (
            <TouchableOpacity style={styles.parkedBadge} onPress={() => setParkedModal(true)}>
              <Text style={styles.parkedBadgeText}>📂 Parked ({parkedCarts.length})</Text>
            </TouchableOpacity>
          )}
          {!isTablet && (
            <TouchableOpacity
              style={styles.cartBadge}
              onPress={() => setCartVisible(true)}
            >
              <Text style={styles.cartBadgeText}>Cart ({itemCount})</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>

      <View style={[styles.body, isTablet && styles.bodyTablet]}>
        {/* Product Grid */}
        <View style={[styles.productsPane, isTablet && styles.productsPaneTablet]}>
          <TextInput
            style={styles.searchInput}
            placeholder="🔍 Search products..."
            placeholderTextColor={Colors.textDisabled}
            value={search}
            onChangeText={setSearch}
            clearButtonMode="always"
          />

          {loading ? (
            <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={products}
              keyExtractor={(item) => String(item.id)}
              numColumns={isTablet ? 4 : 2}
              key={isTablet ? 'tablet' : 'phone'}
              renderItem={({ item }) => (
                <ProductCard item={item} onPress={addItem} />
              )}
              contentContainerStyle={styles.productGrid}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No products found</Text>
              }
            />
          )}
        </View>

        {/* Tablet: side cart */}
        {isTablet && <CartPanel />}
      </View>

      {/* Phone: cart modal */}
      {!isTablet && (
        <Modal
          visible={cartVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onRequestClose={() => setCartVisible(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setCartVisible(false)}
            >
              <Text style={{ fontSize: 16, color: Colors.accent, fontWeight: '700' }}>← Back to Products</Text>
            </TouchableOpacity>
            <CartPanel />
          </SafeAreaView>
        </Modal>
      )}

      {/* Payment Modal */}
      <Modal
        visible={paymentModal}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPaymentModal(false)}
      >
        <SafeAreaView style={styles.payModal}>
          <Text style={styles.payTitle}>💳 Payment</Text>
          <Text style={styles.payTotal}>Rs. {total.toFixed(2)}</Text>

          {/* Customer Indicator */}
          <View style={styles.payCustBox}>
            <Text style={styles.payCustText}>
              Billed To: <Text style={{ fontWeight: '800', color: Colors.accent }}>{selectedCustomer.name}</Text>
            </Text>
            {selectedCustomer.id && (
              <Text style={styles.payCustLimit}>
                Available Credit: Rs. {((selectedCustomer.credit_limit || 0) - (selectedCustomer.credit_balance || 0)).toFixed(2)}
              </Text>
            )}
          </View>

          <Text style={styles.payLabel}>Payment Method</Text>
          <View style={styles.payMethods}>
            {[
              { key: 'Cash', label: '💵 Cash' },
              { key: 'Card', label: '💳 Card' },
              { key: 'Online / QR', label: '📱 QR' },
              { key: 'Credit', label: '📋 Credit (Khata)' },
            ].map((m) => (
              <TouchableOpacity
                key={m.key}
                style={[styles.payMethodBtn, paymentMethod === m.key && styles.payMethodBtnActive]}
                onPress={() => setPaymentMethod(m.key)}
              >
                <Text style={[styles.payMethodText, paymentMethod === m.key && styles.payMethodTextActive]}>
                  {m.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {paymentMethod === 'Cash' && (
            <View style={{ marginTop: Spacing.md }}>
              <Text style={styles.payLabel}>Cash Tendered (Rs.)</Text>
              <TextInput
                style={styles.payInput}
                keyboardType="numeric"
                value={cashTendered}
                onChangeText={setCashTendered}
                placeholder={total.toFixed(2)}
                autoFocus
              />
              {parseFloat(cashTendered || 0) >= total && (
                <Text style={styles.changeText}>
                  Change: Rs. {(parseFloat(cashTendered) - total).toFixed(2)}
                </Text>
              )}
            </View>
          )}

          {paymentMethod === 'Credit' && (
            <View style={styles.creditAlertBox}>
              <Text style={styles.creditAlertTitle}>📋 Credit ("Pay Later") Sale</Text>
              <Text style={styles.creditAlertBody}>
                The amount of Rs. {total.toFixed(2)} will be added to {selectedCustomer.name}'s credit balance.
              </Text>
              {!selectedCustomer.id && (
                <TouchableOpacity style={styles.selectCustPromptBtn} onPress={() => { setPaymentModal(false); openCustomerPicker(); }}>
                  <Text style={styles.selectCustPromptText}>👉 Tap to Select Customer</Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          <View style={styles.payActions}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={() => setPaymentModal(false)}
            >
              <Text style={styles.cancelBtnText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.confirmBtn, processing && { opacity: 0.6 }]}
              onPress={handleConfirmSale}
              disabled={processing}
            >
              {processing ? (
                <ActivityIndicator color={Colors.textOnAccent} />
              ) : (
                <Text style={styles.confirmBtnText}>Complete Sale ✓</Text>
              )}
            </TouchableOpacity>
          </View>
        </SafeAreaView>
      </Modal>

      {/* Customer Picker Modal */}
      <Modal visible={customerModal} animationType="slide">
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
          <View style={styles.pickerHeader}>
            <Text style={styles.pickerTitle}>Select Customer</Text>
            <TouchableOpacity onPress={() => setCustomerModal(false)}>
              <Text style={{ fontSize: 18, color: Colors.accent, fontWeight: '700' }}>Done</Text>
            </TouchableOpacity>
          </View>

          <View style={{ padding: Spacing.md }}>
            <TextInput
              style={styles.searchInput}
              placeholder="🔍 Search name or phone..."
              value={customerSearch}
              onChangeText={async (v) => {
                setCustomerSearch(v);
                const list = await customersApi.list(v);
                setCustomerList(list || []);
              }}
            />
          </View>

          <TouchableOpacity
            style={styles.walkInRow}
            onPress={() => {
              setSelectedCustomer(DEFAULT_CUSTOMER);
              setCustomerModal(false);
            }}
          >
            <Text style={styles.walkInText}>👤 Walk-in Customer (Default)</Text>
          </TouchableOpacity>

          <FlatList
            data={customerList}
            keyExtractor={(item) => item.id}
            contentContainerStyle={{ padding: Spacing.md, gap: Spacing.xs }}
            renderItem={({ item }) => (
              <TouchableOpacity
                style={styles.pickerCustCard}
                onPress={() => {
                  setSelectedCustomer(item);
                  setCustomerModal(false);
                }}
              >
                <View>
                  <Text style={styles.pickerCustName}>{item.name}</Text>
                  <Text style={styles.pickerCustPhone}>📞 {item.phone || 'No phone'}</Text>
                </View>
                <View style={{ alignItems: 'flex-end' }}>
                  <Text style={styles.pickerCustDebt}>Debt: Rs. {parseFloat(item.credit_balance || 0).toFixed(0)}</Text>
                  <Text style={styles.pickerCustLimit}>Limit: Rs. {parseFloat(item.credit_limit || 0).toFixed(0)}</Text>
                </View>
              </TouchableOpacity>
            )}
          />
        </SafeAreaView>
      </Modal>

      {/* Parked Carts Modal */}
      <Modal visible={parkedModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.parkedCardModal}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}>📂 Parked Bills</Text>
              <TouchableOpacity onPress={() => setParkedModal(false)}>
                <Text style={{ fontSize: 18, color: Colors.accent, fontWeight: '700' }}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginVertical: Spacing.sm }}>
              {parkedCarts.map((p) => (
                <View key={p.id} style={styles.parkedItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.parkedCust}>{p.customer?.name || 'Walk-in'}</Text>
                    <Text style={styles.parkedSub}>{p.items?.length || 0} items • {p.date}</Text>
                  </View>
                  <Text style={styles.parkedTotal}>Rs. {p.total?.toFixed(2)}</Text>
                  <TouchableOpacity style={styles.resumeBtn} onPress={() => handleResumeParked(p)}>
                    <Text style={styles.resumeBtnText}>Resume</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.secondary },
  header: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  cartBadge: {
    backgroundColor: Colors.textOnAccent,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  cartBadgeText: { color: Colors.accent, fontWeight: '800', fontSize: FontSizes.xs },
  parkedBadge: {
    backgroundColor: 'rgba(255,255,255,0.25)',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 6,
  },
  parkedBadgeText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.xs },

  body: { flex: 1 },
  bodyTablet: { flexDirection: 'row' },
  productsPane: { flex: 1, padding: Spacing.md },
  productsPaneTablet: { flex: 1.6 },
  searchInput: {
    backgroundColor: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.inputBorder,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
    fontSize: FontSizes.sm,
    color: Colors.textPrimary,
    marginBottom: Spacing.md,
  },
  productGrid: { gap: Spacing.sm },
  emptyText: { textAlign: 'center', color: Colors.textDisabled, marginTop: 40, fontSize: FontSizes.md },

  productCard: {
    flex: 1,
    backgroundColor: Colors.primary,
    borderRadius: Radius.md,
    padding: Spacing.md,
    margin: 4,
    borderWidth: 1,
    borderColor: Colors.border,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
    justifyContent: 'space-between',
    minHeight: 110,
  },
  productCardOut: { opacity: 0.45 },
  productName: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary, marginBottom: 4 },
  productPrice: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.accent },
  stockBadge: { alignSelf: 'flex-start', borderRadius: Radius.sm, paddingHorizontal: 6, paddingVertical: 2, marginTop: 4 },
  stockOk: { backgroundColor: Colors.successLight },
  stockLow: { backgroundColor: Colors.warningLight },
  stockOut: { backgroundColor: Colors.dangerLight },
  stockBadgeText: { fontSize: 10, fontWeight: '700', color: Colors.textPrimary },

  customerSelectorBar: {
    backgroundColor: Colors.secondary,
    padding: Spacing.sm,
    borderRadius: Radius.md,
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  customerSelectLabel: { fontSize: 9, fontWeight: '800', color: Colors.textSecondary, letterSpacing: 1 },
  customerSelectName: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary },
  customerSelectDebt: { fontSize: 10, color: Colors.danger, fontWeight: '600' },
  changeCustBtn: { paddingHorizontal: Spacing.sm, paddingVertical: 4, backgroundColor: Colors.primary, borderRadius: Radius.sm, borderWidth: 1, borderColor: Colors.border },
  changeCustBtnText: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.accent },

  cartPanel: {
    backgroundColor: Colors.primary,
    padding: Spacing.md,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    flex: 1,
  },
  cartPanelTablet: {
    flex: 1,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
  },
  cartHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Spacing.sm,
    paddingBottom: Spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cartTitle: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  emptyCart: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  cartRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    gap: Spacing.xs,
  },
  cartItemName: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary },
  cartItemPrice: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  qtyBtn: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.secondary,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  qtyBtnText: { fontSize: 16, fontWeight: '700', color: Colors.accent },
  qtyText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary, minWidth: 20, textAlign: 'center' },
  cartLineTotal: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary, minWidth: 70, textAlign: 'right' },
  removeBtn: { padding: 4 },

  discountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: Spacing.sm },
  discountLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  discountInput: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.sm,
    paddingHorizontal: Spacing.sm, paddingVertical: 6,
    fontSize: FontSizes.sm, color: Colors.textPrimary,
    width: 70, textAlign: 'right', backgroundColor: Colors.secondary,
  },

  totalsBox: { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: Spacing.sm, paddingTop: Spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  totalLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  totalValue: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary },
  totalFinal: { marginTop: Spacing.xs, paddingTop: Spacing.xs, borderTopWidth: 1, borderTopColor: Colors.border },
  totalFinalLabel: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  totalFinalValue: { fontSize: FontSizes.lg, fontWeight: '900', color: Colors.accent },

  checkoutBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: Spacing.md,
    elevation: 4,
  },
  checkoutBtnDisabled: { opacity: 0.4 },
  checkoutBtnText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md, letterSpacing: 0.5 },
  modalClose: { padding: Spacing.lg },

  // Payment Modal
  payModal: { flex: 1, backgroundColor: Colors.primary, padding: Spacing.xl },
  payTitle: { fontSize: FontSizes.xl, fontWeight: '800', color: Colors.textPrimary, marginBottom: 2 },
  payTotal: { fontSize: FontSizes.title, fontWeight: '900', color: Colors.accent, marginBottom: Spacing.md },
  payCustBox: {
    backgroundColor: Colors.secondary, padding: Spacing.sm, borderRadius: Radius.md,
    marginBottom: Spacing.md, borderWidth: 1, borderColor: Colors.border,
  },
  payCustText: { fontSize: FontSizes.sm, color: Colors.textPrimary },
  payCustLimit: { fontSize: 11, color: Colors.textSecondary, marginTop: 2 },

  payLabel: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: Spacing.xs },
  payMethods: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.xs },
  payMethodBtn: {
    flex: 1, minWidth: '45%', borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.md, paddingVertical: 12, alignItems: 'center',
    backgroundColor: Colors.secondary,
  },
  payMethodBtnActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  payMethodText: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary },
  payMethodTextActive: { color: Colors.accent },

  payInput: {
    backgroundColor: Colors.secondary,
    borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, paddingVertical: 12,
    fontSize: FontSizes.xl, fontWeight: '700',
    color: Colors.textPrimary,
  },
  changeText: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.success, textAlign: 'center', marginTop: Spacing.xs },

  creditAlertBox: {
    backgroundColor: Colors.warningLight, padding: Spacing.md, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.warning, marginTop: Spacing.md,
  },
  creditAlertTitle: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary },
  creditAlertBody: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  selectCustPromptBtn: { backgroundColor: Colors.accent, padding: 8, borderRadius: Radius.sm, marginTop: Spacing.sm, alignItems: 'center' },
  selectCustPromptText: { color: '#fff', fontWeight: '800', fontSize: FontSizes.xs },

  payActions: { flexDirection: 'row', gap: Spacing.md, marginTop: 'auto', paddingTop: Spacing.xl },
  cancelBtn: {
    flex: 1, borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center',
  },
  cancelBtnText: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textSecondary },
  confirmBtn: {
    flex: 2, backgroundColor: Colors.accent,
    borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center',
    elevation: 4,
  },
  confirmBtnText: { color: Colors.textOnAccent, fontSize: FontSizes.md, fontWeight: '800' },

  // Picker Modal
  pickerHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.md, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  pickerTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  walkInRow: {
    padding: Spacing.md, backgroundColor: Colors.secondary, marginHorizontal: Spacing.md,
    borderRadius: Radius.md, marginBottom: Spacing.sm, borderWidth: 1, borderColor: Colors.border,
  },
  walkInText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.accent },
  pickerCustCard: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.md, backgroundColor: Colors.primary, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border,
  },
  pickerCustName: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  pickerCustPhone: { fontSize: 11, color: Colors.textSecondary, marginTop: 1 },
  pickerCustDebt: { fontSize: FontSizes.xs, fontWeight: '800', color: Colors.danger },
  pickerCustLimit: { fontSize: 10, color: Colors.textSecondary },

  // Parked modal
  modalOverlay: {
    flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: Spacing.md,
  },
  parkedCardModal: {
    backgroundColor: Colors.primary, width: '100%', maxWidth: 460, borderRadius: Radius.lg, padding: Spacing.md,
  },
  parkedItemRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: Spacing.sm,
  },
  parkedCust: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary },
  parkedSub: { fontSize: 10, color: Colors.textSecondary, marginTop: 1 },
  parkedTotal: { fontSize: FontSizes.sm, fontWeight: '900', color: Colors.accent },
  resumeBtn: { backgroundColor: Colors.accent, paddingHorizontal: 10, paddingVertical: 6, borderRadius: Radius.sm },
  resumeBtnText: { color: '#fff', fontSize: 11, fontWeight: '800' },
});
