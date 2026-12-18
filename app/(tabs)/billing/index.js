import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCart } from '../../../src/context/CartContext';
import { useAuth } from '../../../src/context/AuthContext';
import { productsApi, salesApi, settingsApi, customersApi, STORAGE_PARKED_CARTS } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import BarcodeScannerModal from '../../../src/components/BarcodeScannerModal';
import {
  lineNet, money, priceLabel, discountLabel, isWeighted, isUnlimited, isLowStock, isOutOfStock,
  expiryInfo, isExpired, round3, priceFor, caseSize, packLabel, getBusinessMode, PRICE_TYPES, hasWholesale,
} from '../../../src/utils/format';
import ProductImage from '../../../src/components/ProductImage';
import LineEditor from '../../../src/components/LineEditor';
import PaymentForm from '../../../src/components/PaymentForm';
import SaleSuccessModal from '../../../src/components/SaleSuccessModal';
import CustomersPanel from '../../../src/components/CustomersPanel';
import { useBusinessMode } from '../../../src/utils/useBusinessMode';
import DiscountInput from '../../../src/components/DiscountInput';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import Icon from '../../../src/components/Icon';
import { useResponsive } from '../../../src/utils/responsive';

// ─── Product Card ────────────────────────────────────────────
function ProductCard({ item, priceType, onPress, maxWidth }) {
  const isOut = isOutOfStock(item);
  const isLow = isLowStock(item);
  const expiry = expiryInfo(item);
  const expired = expiry?.status === 'expired';
  const stock = isUnlimited(item) ? 'Unlimited' : packLabel(item, item.stock, true);

  return (
    <TouchableOpacity
      style={[styles.productCard, { maxWidth }, (isOut || expired) && styles.productCardOut]}
      onPress={() => onPress(item)}
      activeOpacity={0.75}
      disabled={isOut}
    >
      {!!item.image && <ProductImage image={item.image} style={styles.productImage} />}
      <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
      {item.discount_value > 0 && <Text style={styles.productDiscount}>{discountLabel(item)}</Text>}
      {/* Price and stock share one row, pinned to the bottom so cards in a row line up */}
      <View style={styles.priceRow}>
        <Text style={styles.productPrice} numberOfLines={1} adjustsFontSizeToFit>{priceLabel(priceFor(item, priceType))}</Text>
        <View style={[styles.stockBadge, { marginTop: 0, alignSelf: 'center' }, isOut ? styles.stockOut : isLow ? styles.stockLow : styles.stockOk]}>
          <Text style={styles.stockBadgeText} numberOfLines={1}>
            {isOut ? 'Out' : isLow ? `Low: ${stock}` : stock}
          </Text>
        </View>
      </View>
      {expiry && expiry.status !== 'ok' && (
        <View style={[styles.stockBadge, expired ? styles.stockOut : styles.stockLow]}>
          <Text style={styles.stockBadgeText}>{expiry.label}</Text>
        </View>
      )}
    </TouchableOpacity>
  );
}

// ─── Cart Item Row ────────────────────────────────────────────
function CartItemRow({ item, onQtyChange, onRemove, onEdit }) {
  const weighted = isWeighted(item);
  const size = caseSize(item);
  const discount = discountLabel(item);
  return (
    <View style={styles.cartRow}>
      <View style={styles.cartRowTop}>
        <ProductImage image={item.image} size={40} />
        <View style={{ flex: 1 }}>
          <Text style={styles.cartItemName} numberOfLines={2}>{item.name}</Text>
          <Text style={styles.cartItemPrice}>{priceLabel(item)}</Text>
          {!!discount && <Text style={styles.cartItemDiscount}>{discount}</Text>}
        </View>
        <Text style={styles.cartLineTotal}>{money(lineNet(item))}</Text>
      </View>
      <View style={styles.cartRowBottom}>
        <View style={styles.qtyControls}>
          {!weighted && (
            <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty - 1)}>
              <Icon name="remove" size={16} color={Colors.textPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={() => onEdit(item)} style={weighted && styles.weightBtn}>
            <Text style={styles.qtyText}>{packLabel(item)}</Text>
          </TouchableOpacity>
          {!weighted && (
            <TouchableOpacity style={styles.qtyBtn} onPress={() => onQtyChange(item.id, item.qty + 1)}>
              <Icon name="add" size={16} color={Colors.textPrimary} />
            </TouchableOpacity>
          )}
        </View>
        {size > 0 && (
          <TouchableOpacity style={styles.discountBtn} onPress={() => onQtyChange(item.id, item.qty + size)}>
            <Icon name="cube-outline" size={14} color={Colors.accent} />
            <Text style={styles.discountBtnText}>+1 Case</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.discountBtn} onPress={() => onEdit(item)}>
          <Icon name="pricetag-outline" size={14} color={Colors.accent} />
          <Text style={styles.discountBtnText}>{weighted ? 'Edit' : 'Discount'}</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={() => onRemove(item.id)} style={styles.removeBtn}>
          <Icon name="trash-outline" size={18} color={Colors.danger} />
        </TouchableOpacity>
      </View>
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
  const { items, addItem, removeItem, updateQty, updateLineDiscount, clearCart,
    subtotal, discountAmount, total, itemCount, discount, setDiscount, loadItems,
    customer, setCustomer, repriceCart, priceType, setPriceType } = useCart();
  // The bill's price type: set by the customer chosen, or switched with the Retail/Wholesale buttons
  const [pickingCustomer, setPickingCustomer] = useState(false);
  // Both modes can pick the customer in the cart. For distributors the shop also sets the prices.
  const distributor = useBusinessMode() === 'distributor';

  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [paymentModal, setPaymentModal] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [cartVisible, setCartVisible] = useState(false);
  const [editor, setEditor] = useState(null); // { line, isNew } while entering weight / discount
  const [saleDone, setSaleDone] = useState(null); // { sale, print, error } for the success popup

  // Parked bills
  const [parkedCarts, setParkedCarts] = useState([]);
  const [parkedModal, setParkedModal] = useState(false);

  // Barcode scanner
  const [scannerOpen, setScannerOpen] = useState(false);
  const [creditOpen, setCreditOpen] = useState(false); // Credit screen: who owes, take payments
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

  const lastMode = useRef(null);
  useFocusEffect(
    useCallback(() => {
      fetchProducts(query);
      loadParkedCarts();
      // The business mode may have been changed in Settings: price the cart for the new mode
      if (lastMode.current !== getBusinessMode()) {
        if (lastMode.current) repriceCart();
        lastMode.current = getBusinessMode();
      }
    }, [query, fetchProducts, repriceCart])
  );

  const inCartQty = (id) => items.find((i) => i.id === id)?.qty || 0;

  // New weighed items need a weight and case items cases + pieces; an existing line keeps its discount
  const openQtyEditor = (product) => {
    const line = items.find((i) => i.id === product.id);
    setEditor({
      isNew: true,
      line: line
        ? { ...priceFor(product, priceType), discount_type: line.discount_type, discount_value: line.discount_value }
        : priceFor(product, priceType),
    });
  };

  const handleAddProduct = (product) => {
    if (isExpired(product)) {
      Alert.alert('Expired Product', `"${product.name}" expired on ${product.expiry_date} and cannot be sold.`);
      return;
    }
    if (isWeighted(product) || caseSize(product)) { openQtyEditor(product); return; }
    if (!addItem(product)) {
      Alert.alert('Stock Limit', `Only ${product.stock} of "${product.name}" in stock.`);
    }
  };

  const handleQtyChange = (id, qty) => {
    if (!updateQty(id, qty)) Alert.alert('Stock Limit', 'Quantity reduced to the available stock.');
  };

  const handleEditorSave = ({ qty, discount: lineDisc }) => {
    const { line, isNew } = editor;
    if (isNew) addItem(line, qty);
    else updateQty(line.id, qty);
    updateLineDiscount(line.id, lineDisc.type, lineDisc.value);
    setEditor(null);
  };

  const renderEditor = () => editor && (
    <LineEditor
      line={editor.line}
      isNew={editor.isNew}
      alreadyInCart={editor.isNew ? inCartQty(editor.line.id) : 0}
      onSave={handleEditorSave}
      onClose={() => setEditor(null)}
    />
  );

  // Returns false when the scan was rejected, so the scanner gives an error vibration
  const handleScanned = async (code) => {
    let product;
    try {
      product = await productsApi.findByBarcode(code);
    } catch (e) {
      setScanHint(`Could not look up ${code}: ${e.message}`);
      return false;
    }
    if (!product) { setScanHint(`No product with barcode ${code}`); return false; }
    if (isOutOfStock(product)) { setScanHint(`${product.name} is out of stock`); return false; }
    if (isExpired(product)) { setScanHint(`${product.name} has expired`); return false; }
    if (isWeighted(product)) { setScannerOpen(false); openQtyEditor(product); return true; }
    if (addItem(product)) {
      setScanHint(`Added: ${product.name} (${inCartQty(product.id) + 1} in cart)`);
      return true;
    }
    setScanHint(`Stock limit reached for ${product.name}`);
    return false;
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
        customer_id: customer?.id || null,
        customer_name: customer?.name || '',
        price_type: priceType,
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
      if (isExpired(prod)) { notes.push(`${i.name}: expired`); return; }
      const qty = isUnlimited(prod) ? round3(i.qty) : round3(Math.min(i.qty, prod.stock));
      if (qty <= 0) { notes.push(`${i.name}: out of stock`); return; }
      if (qty < i.qty) notes.push(`${i.name}: reduced to ${packLabel(prod, qty)} (stock)`);
      restored.push({
        ...prod,
        qty,
        discount_type: i.discount_type || 'percent',
        discount_value: i.discount_value ?? i.itemDiscount ?? 0,
      });
    });
    // Prices follow the price type the bill was parked with (older parked bills: the customer's)
    const parkedCustomer = parked.customer_id ? await customersApi.get(parked.customer_id) : null;
    if (parked.customer_id && !parkedCustomer) notes.push(`Customer ${parked.customer_name}: no longer exists`);
    loadItems(restored, parked.discount || 0, parkedCustomer, parked.price_type);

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
    // Pick up any balance change made since the customer was chosen
    if (customer) {
      const fresh = await customersApi.get(customer.id);
      if (!fresh) {
        setCustomer(null);
        Alert.alert('Customer Removed', `${customer.name} no longer exists. The bill is now for a walk-in customer.`);
        return;
      }
      setCustomer(fresh);
    }
    // On phones the cart itself is a modal; iOS cannot present a second modal until it has dismissed
    if (cartVisible) {
      setCartVisible(false);
      afterModalsClose(() => setPaymentModal(true));
      return;
    }
    setPaymentModal(true);
  };

  // A ref blocks a quick second tap at once (the processing state only disables the button after a re-render)
  const checkingOutRef = useRef(false);
  const handleConfirmSale = async (paymentRows, customer) => {
    if (checkingOutRef.current) return;
    checkingOutRef.current = true;
    setProcessing(true);
    try {
      // The receipt number is given by salesApi.create, which makes sure it is unique
      const salePayload = {
        items: items.map((i) => ({
          id: i.id,
          name: i.name,
          qty: i.qty,
          price: i.price,
          retail_price: i.retail_price ?? i.price,
          price_type: i.price_type || 'retail',
          sell_by: i.sell_by || 'unit',
          case_size: caseSize(i),
          unit: i.unit || 'pcs',
          discount_type: i.discount_type || 'percent',
          discount_value: i.discount_value || 0,
        })),
        discount_type: discount.type,
        discount_value: discount.value,
        discount: discountAmount,
        subtotal,
        total,
        cashier: user?.full_name || user?.username || 'Admin',
        customer_id: customer?.id || null,
        customer_name: customer?.name || 'Walk-in Customer',
        // Wholesale only when some line really was priced at a wholesale price
        price_type: items.some((i) => i.price_type === 'wholesale') ? 'wholesale' : 'retail',
        payment_rows: paymentRows,
      };

      const { sale } = await salesApi.create(salePayload);

      // The sale is saved: empty the cart right away so it can never be checked out twice,
      // then show the success popup once the payment sheet has closed
      clearCart();
      setPaymentModal(false);
      fetchProducts(query);
      const { auto_print } = await settingsApi.get();
      afterModalsClose(() => {
        setSaleDone({ sale, print: auto_print ? 'printing' : 'off' });
        if (auto_print) printReceipt(sale);
      });
    } catch (e) {
      Alert.alert('Sale Error', e.message);
    } finally {
      checkingOutRef.current = false;
      setProcessing(false);
    }
  };

  const chooseCustomer = (c) => {
    setPickingCustomer(false);
    setCustomer(c);
  };

  const renderCustomerBar = () => (
    <View style={styles.customerSelectorBar}>
      <Icon name={distributor ? 'storefront-outline' : 'person-outline'} size={20} color={Colors.accent} />
      <View style={{ flex: 1, marginLeft: Spacing.sm }}>
        <Text style={styles.customerSelectLabel}>
          {`${distributor ? 'SHOP' : 'CUSTOMER'} • ${priceType === 'wholesale' ? 'WHOLESALE' : 'RETAIL'} PRICES`}
        </Text>
        <Text style={styles.customerSelectName} numberOfLines={1}>{customer ? customer.name : 'Walk-in'}</Text>
        {customer?.credit_balance > 0.009 && (
          <Text style={styles.customerSelectDebt}>Owes {money(customer.credit_balance)}</Text>
        )}
      </View>
      {customer && (
        <TouchableOpacity style={[styles.changeCustBtn, { marginRight: Spacing.xs }]} onPress={() => chooseCustomer(null)}>
          <Text style={styles.changeCustBtnText}>Walk-in</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity style={styles.changeCustBtn} onPress={() => setPickingCustomer(true)}>
        <Text style={styles.changeCustBtnText}>{customer ? 'Change' : 'Select'}</Text>
      </TouchableOpacity>
    </View>
  );

  // Shown when any product has a wholesale price
  const showPriceSwitch = products.some(hasWholesale);

  // Retail / Wholesale for this bill. Products without a wholesale price stay at retail.
  const renderPriceSwitch = () => (
    <View style={styles.priceSwitch}>
      {PRICE_TYPES.map((t) => {
        const active = priceType === t.key;
        return (
          <TouchableOpacity
            key={t.key}
            style={[styles.priceSwitchBtn, active && styles.priceSwitchBtnActive]}
            onPress={() => {
              if (active) return;
              setPriceType(t.key);
            }}
          >
            <Text style={[styles.priceSwitchText, active && styles.priceSwitchTextActive]}>{t.label} prices</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );

  // Prints from the success popup and shows how it went there (no extra alerts)
  const printReceipt = async (sale) => {
    const update = (patch) => setSaleDone((d) => (d && d.sale.id === sale.id ? { ...d, ...patch } : d));
    update({ print: 'printing', error: '' });
    try {
      const sent = await printerService.printSale(sale);
      update({ print: sent ? 'printed' : 'cancelled' });
    } catch (e) {
      update({ print: 'failed', error: e.message });
    }
  };

  // Cart Panel
  const renderCartPanel = () => (pickingCustomer ? (
    <View style={[styles.cartPanel, showSideCart && styles.cartPanelTablet]}>
      <CustomersPanel onSelect={chooseCustomer} onClose={() => setPickingCustomer(false)} />
    </View>
  ) : (
    <View style={[styles.cartPanel, showSideCart && styles.cartPanelTablet]}>
      <View style={styles.cartHeader}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: Spacing.sm }}>
          <Icon name="cart-outline" size={18} color={Colors.textPrimary} />
          <Text style={styles.cartTitle}>Cart ({itemCount})</Text>
        </View>
        <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
          <TouchableOpacity style={styles.cartAction} onPress={handleParkCart}>
            <Icon name="pause-circle-outline" size={14} color={Colors.warning} />
            <Text style={[styles.cartActionText, { color: Colors.warning }]}>Park</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.cartAction} onPress={clearCart}>
            <Text style={[styles.cartActionText, { color: Colors.danger }]}>Clear</Text>
          </TouchableOpacity>
        </View>
      </View>

      {renderCustomerBar()}
      {showPriceSwitch && renderPriceSwitch()}

      {items.length === 0 ? (
        <View style={styles.emptyCart}>
          <Icon name="cart-outline" size={44} color={Colors.textDisabled} />
          <Text style={{ color: Colors.textDisabled, marginTop: Spacing.sm }}>Cart is empty</Text>
        </View>
      ) : (
        <ScrollView style={{ flex: 1 }} keyboardShouldPersistTaps="handled">
          {items.map((item) => (
            <CartItemRow
              key={item.id}
              item={item}
              onQtyChange={handleQtyChange}
              onRemove={removeItem}
              onEdit={(line) => setEditor({ line, isNew: false })}
            />
          ))}
        </ScrollView>
      )}

      {/* Whole-bill discount */}
      <View style={styles.discountRow}>
        <Text style={styles.discountLabel}>Bill Discount</Text>
        <View style={{ flex: 1, maxWidth: 230 }}>
          <DiscountInput type={discount.type} value={discount.value} onChange={setDiscount} />
        </View>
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
  ));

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
            <TouchableOpacity style={styles.scanHeaderBtn} onPress={() => setCreditOpen(true)}>
              <Icon name="wallet-outline" size={16} color={Colors.textPrimary} />
              <Text style={styles.scanHeaderText}>Credit</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.scanHeaderBtn}
              onPress={() => { setScanHint(''); setScannerOpen(true); }}
            >
              <Icon name="barcode-outline" size={16} color={Colors.textPrimary} />
              <Text style={styles.scanHeaderText}>Scan</Text>
            </TouchableOpacity>
            {!showSideCart && (
              <TouchableOpacity
                testID="open-cart"
                style={styles.cartBadge}
                onPress={() => setCartVisible(true)}
              >
                <Icon name="cart-outline" size={16} color={Colors.textOnAccent} />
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
              extraData={`${priceType}-${distributor}`} // re-draw prices and case labels when they change
              renderItem={({ item }) => (
                <ProductCard item={item} priceType={priceType} onPress={handleAddProduct} maxWidth={`${100 / numColumns - 2}%`} />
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

      {/* Credit: customers who owe, record their payments and print the payment receipt */}
      <Modal
        visible={creditOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setCreditOpen(false)}
      >
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            {creditOpen && <CustomersPanel creditMode onClose={() => setCreditOpen(false)} />}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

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
          <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            <TouchableOpacity
              style={styles.modalClose}
              onPress={() => setCartVisible(false)}
            >
              <Text style={{ fontSize: 18, color: Colors.accent, fontWeight: '700' }}><Icon name="arrow-back" size={18} color={Colors.accent} /> Back to Products</Text>
            </TouchableOpacity>
            {renderCartPanel()}
            {renderEditor()}
          </SafeAreaView>
          </SafeAreaProvider>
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
        <SafeAreaProvider>
          <SafeAreaView style={styles.payModal}>
            {paymentModal && (
              <PaymentForm
                total={total}
                customer={customer}
                onCustomerChange={setCustomer}
                processing={processing}
                onCancel={() => setPaymentModal(false)}
                onConfirm={handleConfirmSale}
              />
            )}
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>

      <SaleSuccessModal
        done={saleDone}
        onPrint={() => saleDone && printReceipt(saleDone.sale)}
        onClose={() => setSaleDone(null)}
      />

      {/* Weight / discount entry (phones show it inside the cart modal) */}
      {(showSideCart || !cartVisible) && renderEditor()}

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
                    {!!p.customer_name && <Text style={styles.parkedCust}>{p.customer_name}</Text>}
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
  cartBadgeText: { color: Colors.textOnAccent, fontWeight: '900', fontSize: FontSizes.xs },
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
    minHeight: 96,
  },
  productCardOut: { opacity: 0.45 },
  productImage: { width: '100%', height: 96, borderRadius: Radius.sm, marginBottom: Spacing.sm },
  productDiscount: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.success },
  productName: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary, marginBottom: 4 },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 'auto', // push to the bottom of the card
    paddingTop: Spacing.sm,
  },
  productPrice: { flexShrink: 1, fontSize: FontSizes.sm, fontWeight: '800', color: Colors.accent },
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
  priceSwitch: {
    flexDirection: 'row',
    backgroundColor: Colors.secondary,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 2,
    marginBottom: Spacing.sm,
  },
  priceSwitchBtn: { flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: Radius.sm },
  priceSwitchBtnActive: { backgroundColor: Colors.accent },
  priceSwitchText: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary },
  priceSwitchTextActive: { color: Colors.primary },

  cartPanel: {
    backgroundColor: Colors.primary,
    padding: Spacing.md,
    borderTopLeftRadius: Radius.lg,
    borderTopRightRadius: Radius.lg,
    flex: 1,
  },
  cartPanelTablet: {
    flex: 1,
    minWidth: 320,
    maxWidth: 480,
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
    paddingBottom: Spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  cartTitle: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  cartAction: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32,
    paddingHorizontal: Spacing.sm, borderRadius: Radius.full, backgroundColor: Colors.secondary,
  },
  cartActionText: { fontSize: FontSizes.xs, fontWeight: '800' },
  emptyCart: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  cartRow: { paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border, gap: Spacing.xs },
  cartRowTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.sm },
  cartRowBottom: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm },
  cartItemName: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  cartItemPrice: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  cartItemDiscount: { fontSize: FontSizes.xs, color: Colors.success, fontWeight: '700', marginTop: 2 },
  qtyControls: { flexDirection: 'row', alignItems: 'center', gap: Spacing.sm },
  qtyBtn: {
    width: 30, height: 30, borderRadius: 15,
    backgroundColor: Colors.secondary,
    justifyContent: 'center', alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
  },
  weightBtn: {
    minHeight: 30, justifyContent: 'center', paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md, backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.border,
  },
  qtyText: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary, minWidth: 24, textAlign: 'center' },
  discountBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 30, paddingHorizontal: Spacing.sm,
    borderRadius: Radius.md, backgroundColor: Colors.accentLight,
  },
  discountBtnText: { fontSize: FontSizes.xs, fontWeight: '800', color: Colors.accent },
  cartLineTotal: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary, textAlign: 'right' },
  removeBtn: { padding: 6 },

  discountRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.md, marginTop: Spacing.sm },
  discountLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '700' },

  totalsBox: { borderTopWidth: 1, borderTopColor: Colors.border, marginTop: Spacing.sm, paddingTop: Spacing.sm },
  totalRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 },
  totalLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  totalValue: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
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
  modalClose: { padding: Spacing.md },

  // Payment Modal
  payModal: { flex: 1, backgroundColor: Colors.primary },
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
