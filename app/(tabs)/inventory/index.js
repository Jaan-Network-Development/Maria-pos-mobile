import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, FlatList, TextInput, TouchableOpacity,
  StyleSheet, ActivityIndicator, Alert, SafeAreaView,
  Modal, ScrollView, Platform,
} from 'react-native';
import { productsApi } from '../../../src/services/api';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';

const CATEGORIES = ['All', 'Beverages', 'Snacks', 'Electronics', 'Clothing', 'Other'];

function StockBadge({ stock, threshold = 5 }) {
  const isOut = stock <= 0;
  const isLow = stock <= threshold && stock > 0;
  const color = isOut ? Colors.danger : isLow ? Colors.warning : Colors.success;
  const label = isOut ? 'Out of Stock' : isLow ? `Low: ${stock}` : `${stock} in stock`;
  return (
    <View style={[styles.badge, { backgroundColor: color + '22', borderColor: color }]}>
      <Text style={[styles.badgeText, { color }]}>{label}</Text>
    </View>
  );
}

function ProductRow({ item, onEdit, onDelete }) {
  return (
    <View style={styles.row}>
      <View style={{ flex: 1 }}>
        <Text style={styles.rowName}>{item.name}</Text>
        <Text style={styles.rowSku}>SKU: {item.sku || '—'}  •  {item.category || 'Uncategorized'}</Text>
      </View>
      <View style={styles.rowRight}>
        <Text style={styles.rowPrice}>Rs. {parseFloat(item.price).toFixed(2)}</Text>
        <StockBadge stock={item.stock} threshold={item.low_stock_threshold} />
      </View>
      <View style={styles.rowActions}>
        <TouchableOpacity style={styles.editBtn} onPress={() => onEdit(item)}>
          <Text style={styles.editBtnText}>✏️</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.deleteBtn} onPress={() => onDelete(item)}>
          <Text style={styles.deleteBtnText}>🗑️</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

function ProductForm({ product, onSave, onClose }) {
  const [form, setForm] = useState({
    name: product?.name || '',
    sku: product?.sku || '',
    price: String(product?.price || ''),
    cost: String(product?.cost || ''),
    stock: String(product?.stock || '0'),
    low_stock_threshold: String(product?.low_stock_threshold || '5'),
    category: product?.category || '',
    barcode: product?.barcode || '',
  });
  const [saving, setSaving] = useState(false);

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
    <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
      <View style={styles.formHeader}>
        <TouchableOpacity onPress={onClose}>
          <Text style={{ color: Colors.accent, fontWeight: '700', fontSize: FontSizes.md }}>Cancel</Text>
        </TouchableOpacity>
        <Text style={styles.formTitle}>{product ? 'Edit Product' : 'Add Product'}</Text>
        <TouchableOpacity onPress={handleSave} disabled={saving}>
          {saving ? <ActivityIndicator color={Colors.accent} /> : (
            <Text style={{ color: Colors.accent, fontWeight: '700', fontSize: FontSizes.md }}>Save</Text>
          )}
        </TouchableOpacity>
      </View>
      <ScrollView style={{ padding: Spacing.lg }} keyboardShouldPersistTaps="handled">
        {field('Product Name *', 'name', { placeholder: 'e.g. Coca-Cola 500ml' })}
        {field('SKU', 'sku', { placeholder: 'e.g. BEV-001' })}
        {field('Barcode', 'barcode', { placeholder: 'Scan or enter barcode' })}
        {field('Category', 'category', { placeholder: 'e.g. Beverages' })}
        {field('Selling Price (Rs.) *', 'price', { keyboardType: 'numeric', placeholder: '0.00' })}
        {field('Cost Price (Rs.)', 'cost', { keyboardType: 'numeric', placeholder: '0.00' })}
        {field('Stock Qty', 'stock', { keyboardType: 'numeric', placeholder: '0' })}
        {field('Low Stock Alert Threshold', 'low_stock_threshold', { keyboardType: 'numeric', placeholder: '5' })}
      </ScrollView>
    </SafeAreaView>
  );
}

export default function InventoryScreen() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('All');
  const [loading, setLoading] = useState(true);
  const [formProduct, setFormProduct] = useState(null); // null = closed, {} = new, {...} = edit
  const [formVisible, setFormVisible] = useState(false);

  const fetchProducts = useCallback(async () => {
    setLoading(true);
    try {
      const data = await productsApi.list(search, category === 'All' ? '' : category);
      setProducts(data.products || data || []);
    } catch (e) {
      Alert.alert('Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [search, category]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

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

  const lowCount = products.filter((p) => p.stock > 0 && p.stock <= (p.low_stock_threshold || 5)).length;
  const outCount = products.filter((p) => p.stock <= 0).length;

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>📦 Inventory</Text>
        <TouchableOpacity style={styles.addBtn} onPress={openAdd}>
          <Text style={styles.addBtnText}>+ Add</Text>
        </TouchableOpacity>
      </View>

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
      <TextInput
        style={styles.search}
        placeholder="🔍 Search products..."
        placeholderTextColor={Colors.textDisabled}
        value={search}
        onChangeText={setSearch}
        clearButtonMode="always"
      />

      {/* Category Filter */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll} contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: Spacing.sm }}>
        {CATEGORIES.map((c) => (
          <TouchableOpacity
            key={c}
            style={[styles.catChip, category === c && styles.catChipActive]}
            onPress={() => setCategory(c)}
          >
            <Text style={[styles.catChipText, category === c && styles.catChipTextActive]}>{c}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* List */}
      {loading ? (
        <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={products}
          keyExtractor={(item) => String(item.id)}
          renderItem={({ item }) => (
            <ProductRow item={item} onEdit={openEdit} onDelete={handleDelete} />
          )}
          contentContainerStyle={{ paddingBottom: Spacing.xl }}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <Text style={styles.emptyText}>No products found</Text>
          }
        />
      )}

      {/* Product Form Modal */}
      <Modal visible={formVisible} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => setFormVisible(false)}>
        {formVisible && (
          <ProductForm
            product={formProduct && Object.keys(formProduct).length > 0 ? formProduct : null}
            onSave={onSaved}
            onClose={() => setFormVisible(false)}
          />
        )}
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
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  addBtn: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: Radius.full,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.4)',
  },
  addBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.sm },

  summaryRow: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md },
  summaryCard: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.md,
    alignItems: 'center', borderWidth: 1.5, borderColor: Colors.border,
    elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
  },
  summaryNum: { fontSize: FontSizes.xxl, fontWeight: '900', color: Colors.accent },
  summaryLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2, fontWeight: '500' },

  search: {
    backgroundColor: Colors.primary,
    borderWidth: 1, borderColor: Colors.border,
    borderRadius: Radius.md,
    marginHorizontal: Spacing.md,
    paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: FontSizes.md,
    color: Colors.textPrimary,
    elevation: 1,
  },
  catScroll: { marginVertical: Spacing.sm, maxHeight: 44 },
  catChip: {
    borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6,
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

  emptyText: { textAlign: 'center', color: Colors.textDisabled, marginTop: 60, fontSize: FontSizes.md },

  // Form
  formHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border,
    backgroundColor: Colors.primary,
  },
  formTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  formGroup: { marginBottom: Spacing.md },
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
