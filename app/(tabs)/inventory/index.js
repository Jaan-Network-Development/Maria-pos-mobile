import React, { useState, useCallback, useMemo } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, Modal, ScrollView, Platform, Switch,
} from 'react-native';
import { productsApi } from '../../../src/services/api';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import {
  money, getCurrency, WEIGHT_UNITS, hasWholesale, priceFor, packLabel, isDistributor, isWeighted, unitOf, priceLabel, discountLabel,
  isUnlimited, isLowStock, isOutOfStock, expiryInfo,
} from '../../../src/utils/format';
import { pickProductImage, deleteProductImage } from '../../../src/utils/productImages';
import ProductImage from '../../../src/components/ProductImage';
import DiscountInput from '../../../src/components/DiscountInput';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import BarcodeScannerModal from '../../../src/components/BarcodeScannerModal';
import CsvImportModal from '../../../src/components/CsvImportModal';
import { useBusinessMode } from '../../../src/utils/useBusinessMode';
import Icon from '../../../src/components/Icon';
import { useResponsive } from '../../../src/utils/responsive';

const DEFAULT_CATEGORIES = ['Beverages', 'Snacks', 'Electronics', 'Clothing', 'Other'];

function Badge({ label, color }) {
  return (
    <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function StockBadge({ item }) {
  if (isUnlimited(item)) return <Badge color={Colors.success} label="Unlimited" />;
  const stock = packLabel(item, item.stock, true);
  if (isOutOfStock(item)) return <Badge color={Colors.danger} label="Out of Stock" />;
  if (isLowStock(item)) return <Badge color={Colors.warning} label={`Low: ${stock}`} />;
  return <Badge color={Colors.success} label={`${stock} in stock`} />;
}

function ProductRow({ item, onEdit, onDelete, onAdjust, isGrid }) {
  const expiry = expiryInfo(item);
  const expiryColor = { expired: Colors.danger, soon: Colors.warning, ok: Colors.textSecondary };
  return (
    <View style={[styles.row, isGrid && styles.rowGrid]}>
      <ProductImage image={item.image} size={56} style={{ marginRight: Spacing.sm }} />
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>{item.name}</Text>
        <Text style={styles.rowSku}>SKU: {item.sku || '—'}  •  {item.category || 'Uncategorized'}</Text>
        {item.discount_value > 0 && <Text style={styles.rowDiscount}>{discountLabel(item)}</Text>}
        {expiry && (
          <Text style={[styles.rowSku, { color: expiryColor[expiry.status], fontWeight: '700' }]}>
            {expiry.label}
          </Text>
        )}
        {/* Actions sit in a row under the SKU line */}
        <View style={styles.rowActions}>
          {!isUnlimited(item) && (
            <TouchableOpacity style={styles.editBtn} onPress={() => onAdjust(item)} accessibilityLabel="Adjust stock">
              <Icon name="download-outline" size={18} color={Colors.textPrimary} />
            </TouchableOpacity>
          )}
          <TouchableOpacity style={styles.editBtn} onPress={() => onEdit(item)} accessibilityLabel="Edit product">
            <Icon name="create-outline" size={18} color={Colors.textPrimary} />
          </TouchableOpacity>
          <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(item)} accessibilityLabel="Delete product">
            <Icon name="trash-outline" size={18} color={Colors.danger} />
          </TouchableOpacity>
        </View>
      </View>
      <View style={styles.rowRight}>
        <Text style={styles.rowPrice}>{priceLabel(item)}</Text>
        {isDistributor() && hasWholesale(item) && (
          <Text style={styles.rowWholesale}>W: {priceLabel(priceFor(item, 'wholesale'))}</Text>
        )}
        <StockBadge item={item} />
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
    const n = parseFloat(qty.replace(',', '.'));
    if (!(n > 0)) { Alert.alert('Quantity', 'Enter a quantity greater than zero.'); return; }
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
          <Text style={styles.adjustSub}>{product.name} • now {packLabel(product, product.stock)}</Text>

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
            keyboardType={isWeighted(product) ? 'decimal-pad' : 'number-pad'}
            value={qty}
            onChangeText={setQty}
            placeholder={isWeighted(product) ? `Weight (${unitOf(product)})` : 'Quantity'}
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

// "20261231" typed on a number pad becomes "2026-12-31"
const formatDate = (text) => {
  const d = text.replace(/\D/g, '').slice(0, 8);
  return [d.slice(0, 4), d.slice(4, 6), d.slice(6)].filter(Boolean).join('-');
};

function ProductForm({ product, categories, onSave, onClose }) {
  const distributor = useBusinessMode() === 'distributor';
  const [form, setForm] = useState({
    name: product?.name || '',
    sku: product?.sku || '',
    price: String(product?.price ?? ''),
    wholesale_price: product?.wholesale_price ? String(product.wholesale_price) : '',
    case_size: product?.case_size ? String(product.case_size) : '',
    cost: String(product?.cost || ''),
    unlimited_stock: isUnlimited(product),
    stock: String(product?.stock ?? '0'),
    low_stock_threshold: String(product?.low_stock_threshold ?? '5'),
    category: product?.category || '',
    barcode: product?.barcode || '',
    sell_by: product?.sell_by || 'unit',
    unit: product?.sell_by === 'weight' ? product.unit : 'kg',
    expiry_date: product?.expiry_date || '',
    discount_type: product?.discount_type || 'percent',
    discount_value: product?.discount_value || 0,
    image: product?.image || '',
  });
  const [saving, setSaving] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const weighted = form.sell_by === 'weight';
  const per = weighted ? ` per ${form.unit}` : '';

  // Photos picked here but never saved are removed again
  const discardUnsaved = (image) => { if (image !== product?.image) deleteProductImage(image); };

  const chooseImage = async (source) => {
    try {
      const image = await pickProductImage(source);
      if (!image) return;
      discardUnsaved(form.image);
      setForm((p) => ({ ...p, image }));
    } catch (e) {
      Alert.alert('Could Not Add Image', e.message);
    }
  };

  const removeImage = () => {
    discardUnsaved(form.image);
    setForm((p) => ({ ...p, image: '' }));
  };

  const cancel = () => {
    discardUnsaved(form.image);
    onClose();
  };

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
      // The data layer validates and converts every field
      const payload = { ...form, name: form.name.trim() };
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
        <TouchableOpacity onPress={cancel} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }} style={{ minWidth: 70, paddingVertical: 6 }}>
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
        <View style={[styles.formGroup, { flexDirection: 'row', gap: Spacing.md }]}>
          <ProductImage image={form.image} size={112} />
          <View style={{ flex: 1, gap: Spacing.sm }}>
            <TouchableOpacity style={styles.imageBtn} onPress={() => chooseImage('library')}>
              <Icon name="images-outline" size={18} color={Colors.accent} />
              <Text style={styles.imageBtnText}>Upload Image</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.imageBtn} onPress={() => chooseImage('camera')}>
              <Icon name="camera-outline" size={18} color={Colors.accent} />
              <Text style={styles.imageBtnText}>Take Photo</Text>
            </TouchableOpacity>
            {!!form.image && (
              <TouchableOpacity onPress={removeImage}>
                <Text style={[styles.imageBtnText, { color: Colors.danger, textAlign: 'center' }]}>Remove</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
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
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>Sold By</Text>
          <View style={styles.formCatWrap}>
            {[['unit', 'Piece'], ['weight', 'Weight / Volume']].map(([key, label]) => (
              <TouchableOpacity
                key={key}
                style={[styles.catChip, form.sell_by === key && styles.catChipActive]}
                onPress={() => setForm((p) => ({ ...p, sell_by: key }))}
              >
                <Text style={[styles.catChipText, form.sell_by === key && styles.catChipTextActive]}>{label}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {weighted && (
            <View style={[styles.formCatWrap, { marginTop: Spacing.sm }]}>
              {WEIGHT_UNITS.map((u) => (
                <TouchableOpacity
                  key={u}
                  style={[styles.catChip, form.unit === u && styles.catChipActive]}
                  onPress={() => setForm((p) => ({ ...p, unit: u }))}
                >
                  <Text style={[styles.catChipText, form.unit === u && styles.catChipTextActive]}>{u}</Text>
                </TouchableOpacity>
              ))}
            </View>
          )}
        </View>
        {field(`Selling Price (${getCurrency()})${per} *`, 'price', { keyboardType: 'decimal-pad', placeholder: '0.00' })}
        {distributor && field(`Wholesale Price (${getCurrency()})${per}`, 'wholesale_price', { keyboardType: 'decimal-pad', placeholder: 'Leave empty to use selling price' })}
        {field(`Cost Price (${getCurrency()})${per}`, 'cost', { keyboardType: 'decimal-pad', placeholder: '0.00' })}
        <View style={styles.formGroup}>
          <Text style={styles.formLabel}>
            Product Discount{form.discount_type === 'fixed' ? ` (off each ${weighted ? form.unit : 'item'})` : ''}
          </Text>
          <DiscountInput
            type={form.discount_type}
            value={form.discount_value}
            onChange={({ type, value }) => setForm((p) => ({ ...p, discount_type: type, discount_value: value }))}
          />
        </View>
        {distributor && !weighted && field('Pieces per Case', 'case_size', { keyboardType: 'number-pad', placeholder: 'e.g. 24 (leave empty if not sold in cases)' })}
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
            {field(`Stock${weighted ? ` (${form.unit})` : ' Qty (pieces)'}`, 'stock', { keyboardType: weighted ? 'decimal-pad' : 'number-pad', placeholder: '0' })}
            {field(`Low Stock Alert Threshold${weighted ? ` (${form.unit})` : ''}`, 'low_stock_threshold', { keyboardType: weighted ? 'decimal-pad' : 'number-pad', placeholder: '5' })}
          </>
        )}
        {field('Expiry Date (YYYY-MM-DD, optional)', 'expiry_date', {
          keyboardType: 'number-pad',
          maxLength: 10,
          placeholder: 'e.g. 2027-03-31',
          onChangeText: (v) => setForm((p) => ({ ...p, expiry_date: formatDate(v) })),
        })}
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
  const businessMode = useBusinessMode(); // rows show wholesale prices and cases only for distributors
  const { isWide } = useResponsive();
  const numColumns = isWide ? 2 : 1;
  const [allProducts, setAllProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [formProduct, setFormProduct] = useState(null); // null = closed, {} = new, {...} = edit
  const [formVisible, setFormVisible] = useState(false);
  const [importVisible, setImportVisible] = useState(false);
  const [adjustProduct, setAdjustProduct] = useState(null);
  const [stockFilter, setStockFilter] = useState('all'); // 'all' | 'low' | 'out' | 'expiry'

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

  const inCategory = useMemo(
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

  const groups = {
    all: inCategory,
    low: inCategory.filter(isLowStock),
    out: inCategory.filter(isOutOfStock),
    expiry: inCategory.filter((p) => ['expired', 'soon'].includes(expiryInfo(p)?.status)),
  };
  const products = groups[stockFilter];
  const summary = [
    ['all', 'Total Items', Colors.accent],
    ['low', 'Low Stock', Colors.warning],
    ['out', 'Out of Stock', Colors.danger],
    ['expiry', 'Expiring', Colors.danger],
  ];

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader
        icon="cube-outline"
        title="Inventory"
        right={
          <View style={{ flexDirection: 'row', gap: Spacing.sm }}>
            <TouchableOpacity style={styles.importBtn} onPress={() => setImportVisible(true)}>
              <Icon name="cloud-upload-outline" size={16} color={Colors.accent} />
              <Text style={styles.importBtnText}>Import</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
              <Icon name="add" size={16} color={Colors.textOnAccent} />
              <Text style={styles.addBtnText}>Add</Text>
            </TouchableOpacity>
          </View>
        }
      />

      {/* Summary Cards: tap one to list only those products */}
      <View style={styles.summaryRow}>
        {summary.map(([key, label, color]) => (
          <TouchableOpacity
            key={key}
            style={[
              styles.summaryCard,
              { borderColor: stockFilter === key ? color : Colors.border },
              stockFilter === key && { backgroundColor: color + '14', borderWidth: 2 },
            ]}
            onPress={() => setStockFilter(stockFilter === key ? 'all' : key)}
            activeOpacity={0.7}
          >
            <Text style={[styles.summaryNum, { color }]}>{groups[key].length}</Text>
            <Text style={styles.summaryLabel} numberOfLines={2}>{label}</Text>
          </TouchableOpacity>
        ))}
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
          extraData={businessMode}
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

      <CsvImportModal
        visible={importVisible}
        onClose={() => setImportVisible(false)}
        onImported={() => { setImportVisible(false); fetchProducts(); }}
      />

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
  importBtn: {
    borderWidth: 1.5, borderColor: Colors.accent, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 4,
  },
  importBtnText: { color: Colors.accent, fontWeight: '700', fontSize: FontSizes.xs },

  summaryRow: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md },
  summaryCard: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.md, paddingVertical: Spacing.md, paddingHorizontal: 4,
    alignItems: 'center', borderWidth: 1, borderColor: Colors.border,
    elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
  },
  summaryNum: { fontSize: FontSizes.xxl, fontWeight: '900', color: Colors.accent },
  summaryLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2, fontWeight: '600', textAlign: 'center' },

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
  rowRight: { alignItems: 'flex-end', alignSelf: 'flex-start', marginLeft: Spacing.sm, maxWidth: 130 },
  rowDiscount: { fontSize: FontSizes.xs, color: Colors.success, fontWeight: '700', marginTop: 2 },
  imageBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    paddingVertical: 11, borderRadius: Radius.md, borderWidth: 1.5, borderColor: Colors.accent,
  },
  imageBtnText: { color: Colors.accent, fontWeight: '700', fontSize: FontSizes.sm },
  rowPrice: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.accent, marginBottom: 4 },
  rowWholesale: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: -2, marginBottom: 4 },
  rowActions: { flexDirection: 'row', gap: Spacing.sm, marginTop: Spacing.sm },
  editBtn: { padding: 6, borderRadius: Radius.sm, backgroundColor: Colors.surfaceMuted },
  deleteBtn: { padding: 6, borderRadius: Radius.sm, backgroundColor: Colors.dangerLight },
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
