import React, { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform, Switch,
} from 'react-native';
import { productsApi } from '../../../src/services/api';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import {
  money, getCurrency, isUnlimited, isLowStock, isOutOfStock,
} from '../../../src/utils/format';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import BarcodeScannerModal from '../../../src/components/BarcodeScannerModal';
import Icon from '../../../src/components/Icon';
import { useResponsive } from '../../../src/utils/responsive';

const DEFAULT_CATEGORIES = ['Beverages', 'Snacks', 'Electronics', 'Clothing', 'Other'];

function StockBadge({ product }) {
  const { stock } = product;
  const isOut = isOutOfStock(product);
  const isLow = isLowStock(product);
  const color = isOut ? Colors.danger : isLow ? Colors.warning : Colors.success;
  const label = isUnlimited(product)
    ? 'Unlimited'
    : isOut ? 'Out of Stock' : isLow ? `Low: ${stock}` : `${stock} in stock`;
  return (
    <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function ProductRow({ item, onEdit, onDelete, onAdjust, isGrid }) {
  return (
    <View style={[styles.row, isGrid && styles.rowGrid]}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>{item.name}</Text>
        <Text style={styles.rowSku}>SKU: {item.sku || '—'}  •  {item.category || 'Uncategorized'}</Text>
      </View>
      <View style={styles.rowRight}>
        <Text style={styles.rowPrice}>{money(parseFloat(item.price), 2)}</Text>
        <StockBadge product={item} />
      </View>
      <View style={styles.rowActions}>
        {!isUnlimited(item) && (
          <TouchableOpacity style={styles.editBtn} onPress={() => onAdjust(item)}>
            <Icon name="download-outline" size={18} color={Colors.textPrimary} />
          </TouchableOpacity>
        )}
        <TouchableOpacity style={styles.editBtn} onPress={() => onEdit(item)}>
          <Icon name="create-outline" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(item)}>
          <Icon name="trash-outline" size={18} color={Colors.danger} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

function StockAdjustModal({ product, onClose, onDone }) {
  const [mode, setMode] = useState('add'); // 'add' | 'remove'
  const [qty, setQty] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [history, setHistory] = useState([]);

  React.useEffect(() => {
    productsApi.stockLog(product.id).then(setHistory).catch(() => {});
  }, [product.id]);

  const handleApply = async () => {
    const n = parseInt(qty, 10);
    if (!n || n <= 0) { Alert.alert('Quantity', 'Enter a quantity greater than zero.'); return; }
    setSaving(true);
    try {
      await productsApi.adjustStock(product.id, mode === 'add' ? n : -n, reason);
      onDone();
    } catch (e) {
      Alert.alert('Could Not Adjust', e.message);
      setSaving(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.adjustCard}>
          <Text style={styles.adjustTitle}>Adjust Stock</Text>
          <Text style={styles.adjustSub}>{product.name} • now {product.stock}</Text>

          <View style={styles.modeRow}>
            {[['add', 'Add stock'], ['remove', 'Remove']].map(([k, label]) => (
              <TouchableOpacity
                key={k}
                style={[styles.catChip, { flex: 1, alignItems: 'center' }, mode === k && styles.catChipActive]}
                onPress={() => setMode(k)}
              >
                <Text style={[styles.catChipText, mode === k && styles.catChipTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TextInput
            style={styles.formInput}
            keyboardType="numeric"
            value={qty}
            onChangeText={setQty}
            placeholder="Quantity"
            placeholderTextColor={Colors.textDisabled}
          />
          <TextInput
            style={[styles.formInput, { marginTop: Spacing.sm }]}
            value={reason}
            onChangeText={setReason}
            placeholder={mode === 'add' ? 'Reason (e.g. Supplier delivery)' : 'Reason (e.g. Damaged, expired)'}
            placeholderTextColor={Colors.textDisabled}
          />

          {history.length > 0 && (
            <View style={{ marginTop: Spacing.md, maxHeight: 130 }}>
              <Text style={styles.formLabel}>Recent changes</Text>
              <ScrollView>
                {history.map((h) => (
                  <Text key={h.id} style={styles.historyLine}>
                    {new Date(h.at).toLocaleDateString()}  {h.delta > 0 ? '+' : ''}{h.delta} to {h.stock_after}  • {h.reason}
                  </Text>
                ))}
              </ScrollView>
            </View>
          )}

          <View style={styles.adjustActions}>
            <TouchableOpacity style={[styles.adjustBtn, { backgroundColor: Colors.secondary }]} onPress={onClose}>
              <Text style={{ fontWeight: '700', color: Colors.textPrimary }}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.adjustBtn, { backgroundColor: Colors.accent }, saving && { opacity: 0.6 }]}
              onPress={handleApply}
              disabled={saving}
            >
              {saving ? <ActivityIndicator color="#fff" /> : <Text style={{ fontWeight: '700', color: '#fff' }}>Apply</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

function ProductForm({ product, categories, onSave, onClose }) {
  const [form, setForm] = useState({
    name: product?.name || '',
    sku: product?.sku || '',
    price: String(product?.price || ''),
    cost: String(product?.cost || ''),
    unlimited_stock: isUnlimited(product),
    stock: String(product?.stock || '0'),
    low_stock_threshold: String(product?.low_stock_threshold || '5'),
    category: product?.category || '',
    barcode: product?.barcode || '',
  });
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);

  const field = (label, key, opts = {}) => (
    <View style={styles.formGroup}>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={styles.formInput}
        value={form[key]}
        onChangeText={(v) => setForm((p) => ({ ...p, [key]: v }))}
        placeholderTextColor={Colors.textDisabled}
        {...opts}
      />
    </View>
  );

  const handleSave = async () => {
    if (!form.name.trim()) { Alert.alert('Error', 'Product name is required.'); return; }
    if (!form.price || isNaN(form.price)) { Alert.alert('Error', 'Enter a valid price.'); return; }
    setSaving(true);
    try {
      const payload = {
        ...form,
        price: parseFloat(form.price),
        cost: parseFloat(form.cost) || 0,
        stock: parseInt(form.stock) || 0,
        low_stock_threshold: parseInt(form.low_stock_threshold) || 5,
      };
      if (product?.id) {
        await productsApi.update(product.id, payload);
      } else {
        await productsApi.create(payload);
      }
      onSave();
    } catch (e) {
      Alert.alert('Save Failed', e.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <SafeAreaProvider>
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }} edges={['top', 'bottom', 'left', 'right']}>
      <View style={[styles.formHeader, { paddingTop: Platform.OS === 'ios' ? Spacing.md : Spacing.lg }]}>
        <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ minWidth: 70, paddingVertical: 6 }}>
          <Text style={{ color: Colors.accent, fontWeight: '700', fontSize: FontSizes.md }}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.formTitle}>{product ? 'Edit Product' : 'Add Product'}</Text>
        <TouchableOpacity
          onPress={handleSave}
          disabled={saving}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          style={{ minWidth: 70, alignItems: 'center', backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 8, paddingHorizontal: 14 }}
        >
          {saving ? <ActivityIndicator color="#fff" /> : (
            <Text style={{ color: '#fff', fontWeight: '700', fontSize: FontSizes.md }}>Save</Text>
          )}
        </TouchableOpacity>
      </View>
      <ScrollView
        contentContainerStyle={{ padding: Spacing.lg, width: '100%', maxWidth: 640, alignSelf: 'center' }}
        keyboardShouldPersistTaps="handled"
      >
        {field('Product Name *', 'name', { placeholder: 'e.g. Coca-Cola 500ml' })}
        {field('SKU', 'sku', { placeholder: 'e.g. BEV-001' })}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Barcode</Text>
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <TextInput
              style={[styles.formInput, { flex: 1 }]}
              value={form.barcode}
              onChangeText={(v) => setForm((p) => ({ ...p, barcode: v }))}
              placeholder="Scan or enter barcode"
              placeholderTextColor={Colors.textDisabled}
            />
            <TouchableOpacity style={styles.scanBtn} onPress={() => setScanOpen(true)}>
              <Text style={styles.scanBtnText}><Icon name="barcode-outline" size={16} color={Colors.textOnAccent} /> Scan</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Category</Text>
          <View style={styles.formCatWrap}>
            {categories.map((c) => {
              const active = form.category.trim().toLowerCase() === c.toLowerCase();
              return (
                <TouchableOpacity
                  key={c}
                  style={[styles.catChip, active && styles.catChipActive]}
                  onPress={() => setForm((p) => ({ ...p, category: active ? '' : c }))}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.catChipText, active && styles.catChipTextActive]}>{c}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
          <TextInput
            style={[styles.formInput, { marginTop: Spacing.sm }]}
            value={form.category}
            onChangeText={(v) => setForm((p) => ({ ...p, category: v }))}
            placeholder="Pick one above or type a new category"
            placeholderTextColor={Colors.textDisabled}
          />
        </View>
        {field(`Selling Price (${getCurrency()}) *`, 'price', { keyboardType: 'numeric', placeholder: '0.00' })}
        {field(`Cost Price (${getCurrency()})`, 'cost', { keyboardType: 'numeric', placeholder: '0.00' })}
        <View style={[styles.formGroup, styles.switchRow]}>
          <View style={{ flex: 1 }}>
            <Text style={styles.formLabel}>Unlimited Quantity</Text>
            <Text style={styles.switchHint}>Stock is not counted and never runs out</Text>
          </View>
          <Switch
            value={form.unlimited_stock}
            onValueChange={(v) => setForm((p) => ({ ...p, unlimited_stock: v }))}
            trackColor={{ true: Colors.accent }}
          />
        </View>
        {!form.unlimited_stock && (
          <>
            {field('Stock Qty', 'stock', { keyboardType: 'numeric', placeholder: '0' })}
            {field('Low Stock Alert Threshold', 'low_stock_threshold', { keyboardType: 'numeric', placeholder: '5' })}
          </>
        )}
      </ScrollView>
      <BarcodeScannerModal
        visible={scanOpen}
        onClose={() => setScanOpen(false)}
        onScanned={(code) => { setForm((p) => ({ ...p, barcode: code })); setScanOpen(false); }}
        hint="Point the camera at the product barcode"
      />
    </SafeAreaView>
    </SafeAreaProvider>
  );
}

export default function InventoryScreen() {
  const { isWide } = useResponsive();
  const numColumns = isWide ? 2 : 1;
  const [allProducts, setAllProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [formProduct, setFormProduct] = useState(null); // null = closed, {} = new, {...} = edit
  const [formVisible, setFormVisible] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState(null);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await productsApi.list(search);
      setAllProducts(data.products || data || []);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [search]);

  const categories = useMemo(() => {
    const seen = new Map();
    [...DEFAULT_CATEGORIES, ...allProducts.map((p) => (p.category || '').trim())].forEach((c) => {
      if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
    });
    return [...seen.values()];
  }, [allProducts]);

  const products = useMemo(
    () => category === 'All'
      ? allProducts
      : allProducts.filter((p) => (p.category || '').toLowerCase() === category.toLowerCase()),
    [allProducts, category]
  );

  useFocusEffect(useCallback(() => { fetchProducts(); }, [fetchProducts]));

  const handleDelete = (item) => {
    Alert.alert('Delete Product', `Delete "${item.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            await productsApi.remove(item.id);
            fetchProducts();
          } catch (e) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  const openAdd = () => { setFormProduct({}); setFormVisible(true); };
  const openEdit = (p) => { setFormProduct(p); setFormVisible(true); };
  const onSaved = () => { setFormVisible(false); fetchProducts(); };

  const lowCount = products.filter(isLowStock).length;
  const outCount = products.filter(isOutOfStock).length;

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader
        icon="cube-outline"
        title="Inventory"
        right={
          <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
            <Icon name="add" size={16} color={Colors.textOnAccent} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        }
      />

      {/* Summary Cards */}
      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryNum}>{products.length}</Text>
          <Text style={styles.summaryLabel}>Total Items</Text>
        </View>
        <View style={[styles.summaryCard, { borderColor: Colors.warning }]}>
          <Text style={[styles.summaryNum, { color: Colors.warning }]}>{lowCount}</Text>
          <Text style={styles.summaryLabel}>Low Stock</Text>
        </View>
        <View style={[styles.summaryCard, { borderColor: Colors.danger }]}>
          <Text style={[styles.summaryNum, { color: Colors.danger }]}>{outCount}</Text>
          <Text style={styles.summaryLabel}>Out of Stock</Text>
        </View>
      </View>

      {/* Search */}
      <View style={styles.searchWrap}>
        <Icon name="search-outline" size={18} color={Colors.textDisabled} />
        <TextInput
          style={styles.search}
          placeholder="Search products..."
          placeholderTextColor={Colors.textDisabled}
          value={search}
          onChangeText={setSearch}
          clearButtonMode="always"
        />
      </View>

      {/* Category Filter */}
      <View style={styles.catBar}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.catContent}
          keyboardShouldPersistTaps="handled"
        >
          {['All', ...categories].map((c) => {
            const active = category === c;
            return (
              <TouchableOpacity
                key={c}
                style={[styles.catChip, active && styles.catChipActive]}
                onPress={() => setCategory(c)}
                activeOpacity={0.7}
              >
                <Text style={[styles.catChipText, active && styles.catChipTextActive]} numberOfLines={1}>{c}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* List */}
      {loading ? (
        <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          numColumns={numColumns}
          key={`inv-${numColumns}`}
          columnWrapperStyle={numColumns > 1 ? { paddingHorizontal: Spacing.md, gap: Spacing.sm } : undefined}
          renderItem={({ item }) => (
            <ProductRow item={item} isGrid={numColumns > 1} onEdit={openEdit} onDelete={handleDelete} onAdjust={setAdjustProduct} />
          )}
          contentContainerStyle={{ paddingBottom: Spacing.xl }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No products found</Text>
          }
        />
      )}

      {adjustProduct && (
        <StockAdjustModal
          product={adjustProduct}
          onClose={() => setAdjustProduct(null)}
          onDone={() => { setAdjustProduct(null); fetchProducts(); }}
        />
      )}

      {/* Product Form Modal */}
      <Modal visible={formVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setFormVisible(false)}>
        {formVisible && (
          <ProductForm
            product={formProduct && Object.keys(formProduct).length > 0 ? formProduct : null}
            categories={categories}
            onSave={onSaved}
            onClose={() => setFormVisible(false)}
          />
        )}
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
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  addBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: 7,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.xs },

  summaryRow: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md },
  summaryCard: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
    elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
  },
  summaryNum: { fontSize: FontSizes.xxl, fontWeight: '900', color: Colors.accent },
  summaryLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2, fontWeight: '600' },

  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    backgroundColor: Colors.primary,
    borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md,
    marginHorizontal: Spacing.md,
    paddingHorizontal: Spacing.md,
  },
  search: {
    flex: 1,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: FontSizes.md,
    color: Colors.textPrimary,
  },
  catBar: { height: 52, justifyContent: 'center' },
  catContent: { paddingHorizontal: Spacing.md, gap: Spacing.sm, alignItems: 'center' },
  formCatWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  catChip: {
    borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 7,
    backgroundColor: Colors.primary,
  },
  catChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  catChipText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  catChipTextActive: { color: Colors.accent },

  row: {
    backgroundColor: Colors.primary,
    marginHorizontal: Spacing.md,
    marginBottom: Spacing.sm,
    borderRadius: Radius.md,
    padding: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
    elevation: 1,
  },
  rowGrid: {
    flex: 1,
    marginHorizontal: 0,
  },
  rowName: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  rowSku: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  rowRight: { alignItems: 'flex-end', marginHorizontal: Spacing.sm, minWidth: 100 },
  rowPrice: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.accent, marginBottom: 4 },
  rowActions: { gap: Spacing.xs },
  editBtn: { padding: 6 },
  deleteBtn: { padding: 6 },
  editBtnText: { fontSize: 16 },
  deleteBtnText: { fontSize: 16 },

  badge: {
    borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  badgeText: { fontSize: 10, fontWeight: '700' },

  scanBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.md,
    paddingHorizontal: Spacing.md, justifyContent: 'center',
  },
  scanBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.sm },

  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: Spacing.md },
  adjustCard: { backgroundColor: Colors.primary, width: '100%', maxWidth: 440, borderRadius: Radius.lg, padding: Spacing.lg },
  adjustTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  adjustSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2, marginBottom: Spacing.md },
  modeRow: { flexDirection: 'row', gap: Spacing.sm, marginBottom: Spacing.md },
  historyLine: { fontSize: FontSizes.xs, color: Colors.textSecondary, paddingVertical: 2 },
  adjustActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.lg },
  adjustBtn: { flex: 1, paddingVertical: 12, borderRadius: Radius.md, alignItems: 'center' },

  emptyText: { textAlign: 'center', color: Colors.textDisabled, marginTop: 60, fontSize: FontSizes.md },

  // Form
  formHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border,
    backgroundColor: Colors.primary,
  },
  formTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  formGroup: { marginBottom: Spacing.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.md },
  switchHint: { fontSize: FontSizes.xs, color: Colors.textSecondary },
  formLabel: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6 },
  formInput: {
    backgroundColor: Colors.secondary,
    borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 13 : 11,
    fontSize: FontSizes.md, color: Colors.textPrimary,
  },
});
