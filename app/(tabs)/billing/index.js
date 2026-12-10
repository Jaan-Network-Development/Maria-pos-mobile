import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform,
  Keyboard, TouchableWithoutFeedback,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCart } from '../../../src/context/CartContext';
import { useAuth } from '../../../src/context/AuthContext';
import { productsApi, salesApi, settingsApi, STORAGE_PARKED_CARTS } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import BarcodeScannerModal from '../../../src/components/BarcodeScannerModal';
import {
  lineNet, money, getCurrency, isUnlimited, isLowStock, isOutOfStock,
} from '../../../src/utils/format';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import Icon from '../../../src/components/Icon';
import { useResponsive } from '../../../src/utils/responsive';

// ─── Product Card ────────────────────────────────────────────
function ProductCard({ item, onPress }) {
  const isLow = isLowStock(item);
  const isOut = isOutOfStock(item);

  return (
    <TouchableOpacity
      style={[styles.productCard, isOut && styles.productCardOut]}
      onPress={() => !isOut && onPress(item)}
      activeOpacity={0.75}
      disabled={isOut}
    >
      <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
      <Text style={styles.productPrice}>{money(parseFloat(item.price), 2)}</Text>
      <View style={[styles.stockBadge, isOut ? styles.stockOut : isLow ? styles.stockLow : styles.stockOk]}>
        <Text style={styles.stockBadgeText}>
          {isUnlimited(item) ? 'Unlimited' : isOut ? 'Out' : isLow ? `Low: ${item.stock}` : `${item.stock}`}
        </Text>
      </View>
    </TouchableOpacity>
  );
}

// ─── Cart Item Row ────────────────────────────────────────────
function CartItemRow({ item, onQtyChange, onRemove }) {
  const net = lineNet(item);
  return (
    <View style={styles.cartRow}>
      <View style={{ flex: 1 }}>
        <Text style={styles.cartItemName} numberOfLines={1}>{item.name}</Text>
        <Text style={styles.cartItemPrice}>{money(parseFloat(item.price), 2)} each</Text>
      </View>
      <View style={styles.qtyControls}>
        <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty - 1)}>
          <Text style={styles.qtyBtnText}><Icon name="remove" size={16} color={Colors.textPrimary} /></Text>
        </TouchableOpacity>
        <Text style={styles.qtyText}>{item.qty}</Text>
        <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty + 1)}>
          <Text style={styles.qtyBtnText}><Icon name="add" size={16} color={Colors.textPrimary} /></Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.cartLineTotal}>{money(net, 2)}</Text>
      <TouchableOpacity onPress={() => onRemove(item.id)} style={styles.removeBtn}>
        <Icon name="close" size={18} color={Colors.danger} />
      </TouchableOpacity>
    </View>
  );
}

// ─── Main Billing Screen ─────────────────────────────────────
export default function BillingScreen() {
  const { width, isTablet, isLandscape } = useResponsive();
  const showSideCart = isTablet || (isLandscape && width >= 640);
  const numColumns = showSideCart
    ? (width >= 1100 ? 4 : width >= 850 ? 3 : 2)
    : (isTablet ? 3 : 2);

  const { user } = useAuth();
  const { items, addItem, removeItem, updateQty, clearCart,
    subtotal, discountAmount, total, itemCount, discount, setDiscount, loadItems } = useCart();

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [paymentModal, setPaymentModal] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cashTendered, setCashTendered] = useState('');
  const [processing, setProcessing] = useState(false);
  const [cartVisible, setCartVisible] = useState(false);

  // Parked bills
  const [parkedCarts, setParkedCarts] = useState([]);
  const [parkedModal, setParkedModal] = useState(false);

  // Barcode scanner
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanHint, setScanHint] = useState('');

  // iOS cannot present a modal until the previous one has finished dismissing. Modal.onDismiss
  // (iOS only) runs the queued action; the timer is a fallback for Android or a missed callback.
  const pendingRef = useRef(null);
  const runPending = () => {
    const fn = pendingRef.current;
    pendingRef.current = null;
    if (fn) fn();
  };
  const afterModalsClose = (fn) => {
    pendingRef.current = fn;
    setTimeout(runPending, Platform.OS === 'ios' ? 1500 : 150);
  };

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

  // Debounce typing, and reload whenever this tab regains focus (stock/products may have changed)
  useEffect(() => {
    const t = setTimeout(() => setQuery(search), 350);
    return () => clearTimeout(t);
  }, [search]);

  useFocusEffect(
    useCallback(() => {
      fetchProducts(query);
      loadParkedCarts();
    }, [query, fetchProducts])
  );

  const handleAddProduct = (product) => {
    if (!addItem(product)) {
      Alert.alert('Stock Limit', `Only ${product.stock} of "${product.name}" in stock.`);
    }
  };

  const handleQtyChange = (id, qty) => {
    if (!updateQty(id, qty)) Alert.alert('Stock Limit', 'Quantity reduced to the available stock.');
  };

  const handleScanned = async (code) => {
    const product = await productsApi.findByBarcode(code);
    if (!product) { setScanHint(`No product with barcode ${code}`); return; }
    if (isOutOfStock(product)) { setScanHint(`${product.name} is out of stock`); return; }
    if (addItem(product)) setScanHint(`Added: ${product.name}`);
    else setScanHint(`Stock limit reached for ${product.name}`);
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
        items: [...items],
        discount,
        subtotal,
        total,
      },
    ];
    await AsyncStorage.setItem(STORAGE_PARKED_CARTS, JSON.stringify(newParked));
    setParkedCarts(newParked);
    clearCart();
    Alert.alert('Cart Parked', 'You can resume this bill from the top "Parked" button.');
  };

  // Resume parked cart (re-checked against current stock and prices)
  const handleResumeParked = async (parked) => {
    if (items.length > 0) {
      Alert.alert('Active Cart', 'Please complete or clear your current cart before resuming.');
      return;
    }
    const current = await productsApi.list('');
    const restored = [];
    const notes = [];
    (parked.items || []).forEach((i) => {
      const prod = current.find((p) => p.id === i.id);
      if (!prod) { notes.push(`${i.name}: no longer exists`); return; }
      const qty = isUnlimited(prod) ? i.qty : Math.min(i.qty, prod.stock);
      if (qty <= 0) { notes.push(`${i.name}: out of stock`); return; }
      if (qty < i.qty) notes.push(`${i.name}: reduced to ${qty} (stock)`);
      restored.push({ ...prod, qty, itemDiscount: i.itemDiscount || 0 });
    });
    loadItems(restored, parked.discount || 0);

    const remaining = parkedCarts.filter((p) => p.id !== parked.id);
    await AsyncStorage.setItem(STORAGE_PARKED_CARTS, JSON.stringify(remaining));
    setParkedCarts(remaining);
    setParkedModal(false);
    if (notes.length) Alert.alert('Bill Adjusted', notes.join('\n'));
  };

  const handleCheckout = async () => {
    if (items.length === 0) {
      Alert.alert('Empty Cart', 'Add items before checking out.');
      return;
    }
    // On phones the cart itself is a modal; iOS cannot present a second modal until it has dismissed
    if (cartVisible) {
      setCartVisible(false);
      afterModalsClose(() => setPaymentModal(true));
      return;
    }
    setPaymentModal(true);
  };

  const handleConfirmSale = async () => {
    const tendered = parseFloat(cashTendered);
    const change = paymentMethod === 'Cash' ? tendered - total : 0;

    if (paymentMethod === 'Cash' && (isNaN(tendered) || tendered < total - 0.005)) {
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
        discount: discountAmount,
        subtotal,
        total,
        cashier: user?.full_name || user?.username || 'Admin',
        payment_method: paymentMethod,
        customer_id: null,
        customer_name: 'Walk-in Customer',
        cash_tendered: paymentMethod === 'Cash' ? tendered : null,
        change_given: paymentMethod === 'Cash' ? change : null,
        receipt_no: receiptNo,
      };

      const { sale } = await salesApi.create(salePayload);

      const finish = () => {
        clearCart();
        setPaymentModal(false);
        setCashTendered('');
        setPaymentMethod('Cash');
        fetchProducts(query);
      };

      const tryPrint = async () => {
        try {
          await printerService.printSale(sale);
        } catch (printErr) {
          Alert.alert('Print Failed', `The sale is saved. ${printErr.message}`);
        }
      };

      const { auto_print } = await settingsApi.get();
      if (auto_print) await tryPrint();

      Alert.alert(
        'Sale Complete',
        `Receipt: ${receiptNo}
Payment: ${paymentMethod}` +
          (paymentMethod === 'Cash' ? `
Change: ${money(change, 2)}` : ''),
        auto_print
          ? [{ text: 'OK', onPress: finish }]
          : [
              { text: 'Print Receipt', onPress: async () => { await tryPrint(); finish(); } },
              { text: 'Done', onPress: finish },
            ]
      );
    } catch (e) {
      Alert.alert('Sale Error', e.message);
    } finally {
      setProcessing(false);
    }
  };

  // Cart Panel
  const renderCartPanel = () => (
    <View style={[styles.cartPanel, showSideCart && styles.cartPanelTablet]}>
      <View style={styles.cartHeader}>
        <Text style={styles.cartTitle}><Icon name="cart-outline" size={16} color={Colors.textPrimary} /> Cart ({itemCount})</Text>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <TouchableOpacity onPress={handleParkCart}>
            <Text style={{ color: Colors.warning, fontSize: FontSizes.xs, fontWeight: '700' }}><Icon name="pause-circle-outline" size={14} color={Colors.warning} /> Park</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={clearCart}>
            <Text style={{ color: Colors.danger, fontSize: FontSizes.xs, fontWeight: '700' }}>Clear</Text>
          </TouchableOpacity>
        </View>
      </View>

      {items.length === 0 ? (
        <View style={styles.emptyCart}>
          <Icon name="cart-outline" size={44} color={Colors.textDisabled} />
          <Text style={{ color: Colors.textDisabled, marginTop: Spacing.sm }}>Cart is empty</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} showsVerticalScrollIndicator={false}>
          {items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              onQtyChange={handleQtyChange}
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
          keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'numeric'}
          returnKeyType="done"
          value={String(discount)}
          onChangeText={(v) => setDiscount(Math.min(100, Math.max(0, parseFloat(v) || 0)))}
          placeholder="0"
        />
      </View>

      {/* Totals */}
      <View style={styles.totalsBox}>
        <View style={styles.totalRow}>
          <Text style={styles.totalLabel}>Subtotal</Text>
          <Text style={styles.totalValue}>{money(subtotal, 2)}</Text>
        </View>
        {discountAmount > 0 && (
          <View style={styles.totalRow}>
            <Text style={[styles.totalLabel, { color: Colors.success }]}>Discount</Text>
            <Text style={[styles.totalValue, { color: Colors.success }]}>- {money(discountAmount, 2)}</Text>
          </View>
        )}
        <View style={[styles.totalRow, styles.totalFinal]}>
          <Text style={styles.totalFinalLabel}>TOTAL</Text>
          <Text style={styles.totalFinalValue}>{money(total, 2)}</Text>
        </View>
      </View>

      <TouchableOpacity
        style={[styles.checkoutBtn, items.length === 0 && styles.checkoutBtnDisabled]}
        onPress={handleCheckout}
        disabled={items.length === 0}
        activeOpacity={0.85}
      >
        <Text style={styles.checkoutBtnText}>Checkout</Text>
        <Icon name="arrow-forward" size={18} color={Colors.textOnAccent} />
      </TouchableOpacity>
    </View>
  );

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader
        showLogo
        title="MariaPOS"
        right={
          <>
            {parkedCarts.length > 0 && (
              <TouchableOpacity style={styles.parkedBadge} onPress={() => setParkedModal(true)}>
                <Icon name="folder-open-outline" size={14} color={Colors.warning} />
                <Text style={styles.parkedBadgeText}>Parked ({parkedCarts.length})</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity
              style={styles.scanHeaderBtn}
              onPress={() => { setScanHint(''); setScannerOpen(true); }}
            >
              <Icon name="barcode-outline" size={16} color={Colors.textPrimary} />
              <Text style={styles.scanHeaderText}>Scan</Text>
            </TouchableOpacity>
            {!showSideCart && (
              <TouchableOpacity
                style={styles.cartBadge}
                onPress={() => setCartVisible(true)}
              >
                <Icon name="cart-outline" size={15} color={Colors.textOnAccent} />
                <Text style={styles.cartBadgeText}>{itemCount}</Text>
              </TouchableOpacity>
            )}
          </>
        }
      />

      <View style={[styles.body, showSideCart && styles.bodyTablet]}>
        {/* Product Grid */}
        <View style={[styles.productsPane, showSideCart && styles.productsPaneTablet]}>
          <View style={styles.searchWrap}>
            <Icon name="search-outline" size={18} color={Colors.textDisabled} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search products or SKU..."
              placeholderTextColor={Colors.textDisabled}
              value={search}
              onChangeText={setSearch}
              clearButtonMode="always"
            />
          </View>

          {loading ? (
            <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
          ) : (
            <FlatList
              data={products}
              keyExtractor={(item) => String(item.id)}
              numColumns={numColumns}
              key={`grid-${numColumns}`}
              renderItem={({ item }) => (
                <ProductCard item={item} onPress={handleAddProduct} />
              )}
              contentContainerStyle={styles.productGrid}
              showsVerticalScrollIndicator={false}
              ListEmptyComponent={
                <Text style={styles.emptyText}>No products found</Text>
              }
            />
          )}
        </View>

        {/* Tablet / Landscape: side cart */}
        {showSideCart && renderCartPanel()}
      </View>

      <BarcodeScannerModal
        visible={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onScanned={handleScanned}
        hint={scanHint || 'Point the camera at a product barcode. Scan as many as you like.'}
      />

      {/* Phone portrait: cart modal */}
      {!showSideCart && (
        <Modal
          visible={cartVisible}
          animationType="slide"
          presentationStyle="pageSheet"
          onDismiss={runPending}
          onRequestClose={() => setCartVisible(false)}
        >
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setCartVisible(false)}
            >
              <Text style={{ fontSize: 16, color: Colors.accent, fontWeight: '700' }}><Icon name="arrow-back" size={16} color={Colors.accent} /> Back to Products</Text>
            </TouchableOpacity>
            {renderCartPanel()}
          </SafeAreaView>
        </Modal>
      )}

      {/* Payment Modal */}
      <Modal
        visible={paymentModal}
        animationType="slide"
        presentationStyle={isTablet ? 'formSheet' : 'pageSheet'}
        onDismiss={runPending}
        onRequestClose={() => setPaymentModal(false)}
      >
        <SafeAreaView style={styles.payModal}>
          <TouchableWithoutFeedback onPress={Keyboard.dismiss} accessible={false}>
          <View style={{ flex: 1, width: '100%', maxWidth: 520, alignSelf: 'center' }}>
          <Text style={styles.payTitle}><Icon name="card-outline" size={18} color={Colors.textPrimary} /> Payment</Text>
          <Text style={styles.payTotal}>{money(total, 2)}</Text>

          <Text style={styles.payLabel}>Payment Method</Text>
          <View style={styles.payMethods}>
            {[
              { key: 'Cash', label: 'Cash', icon: 'cash-outline' },
              { key: 'Card', label: 'Card', icon: 'card-outline' },
              { key: 'Online / QR', label: 'QR', icon: 'qr-code-outline' },
            ].map((m) => (
              <TouchableOpacity
                key={m.key}
                style={[styles.payMethodBtn, paymentMethod === m.key && styles.payMethodBtnActive]}
                onPress={() => setPaymentMethod(m.key)}
              >
                <Text style={[styles.payMethodText, paymentMethod === m.key && styles.payMethodTextActive]}>
                  <Icon name={m.icon} size={14} color={paymentMethod === m.key ? Colors.accent : Colors.textSecondary} /> {m.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {paymentMethod === 'Cash' && (
            <View style={{ marginTop: Spacing.md }}>
              <Text style={styles.payLabel}>Cash Tendered ({getCurrency()})</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
              <TextInput
                style={[styles.payInput, { flex: 1 }]}
                keyboardType="numeric"
                value={cashTendered}
                onChangeText={setCashTendered}
                placeholder={total.toFixed(2)}
                autoFocus
              />
                <TouchableOpacity style={styles.keyboardDoneBtn} onPress={Keyboard.dismiss}>
                  <Text style={styles.keyboardDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
              {parseFloat(cashTendered || 0) >= total && (
                <Text style={styles.changeText}>
                  Change: {money((parseFloat(cashTendered) - total), 2)}
                </Text>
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
                <Text style={styles.confirmBtnText}>Complete Sale <Icon name="checkmark" size={16} color={Colors.textOnAccent} /></Text>
              )}
            </TouchableOpacity>
          </View>
          </View>
          </TouchableWithoutFeedback>
        </SafeAreaView>
      </Modal>

      {/* Parked Carts Modal */}
      <Modal visible={parkedModal} transparent animationType="fade">
        <View style={styles.modalOverlay}>
          <View style={styles.parkedCardModal}>
            <View style={styles.pickerHeader}>
              <Text style={styles.pickerTitle}><Icon name="folder-open-outline" size={16} color={Colors.textPrimary} /> Parked Bills</Text>
              <TouchableOpacity onPress={() => setParkedModal(false)}>
                <Icon name="close" size={22} color={Colors.accent} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ marginVertical: Spacing.sm }}>
              {parkedCarts.map((p) => (
                <View key={p.id} style={styles.parkedItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.parkedSub}>{p.items?.length || 0} items • {p.date}</Text>
                  </View>
                  <Text style={styles.parkedTotal}>{money(p.total)}</Text>
                  <TouchableOpacity style={styles.resumeBtn} onPress={() => handleResumeParked(p)}>
                    <Text style={styles.resumeBtnText}>Resume</Text>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </Screen>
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
    backgroundColor: Colors.accent,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  cartBadgeText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.xs },
  parkedBadge: {
    backgroundColor: Colors.warningLight,
    borderWidth: 1,
    borderColor: Colors.warning + '55',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  parkedBadgeText: { color: Colors.warning, fontWeight: '700', fontSize: FontSizes.xs },
  scanHeaderBtn: {
    backgroundColor: Colors.surfaceMuted,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  scanHeaderText: { color: Colors.textPrimary, fontWeight: '700', fontSize: FontSizes.xs },

  body: { flex: 1 },
  bodyTablet: { flexDirection: 'row' },
  productsPane: { flex: 1, padding: Spacing.md },
  productsPaneTablet: { flex: 1.6 },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primary,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    marginBottom: Spacing.md,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 11,
    fontSize: FontSizes.sm,
    color: Colors.textPrimary,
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
    minWidth: 280,
    maxWidth: 420,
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
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 8,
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
  keyboardDoneBtn: { backgroundColor: Colors.accent, borderRadius: Radius.md, paddingHorizontal: Spacing.lg, paddingVertical: 14 },
  keyboardDoneText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md },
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
