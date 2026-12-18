import React, { useState, useCallback } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  View, Text, FlatList, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator,
  Alert, Modal, ScrollView, KeyboardAvoidingView, Platform,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { expensesApi, EXPENSE_CATEGORIES } from '../../../src/services/api';
import { money, localDateKey } from '../../../src/utils/format';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import Icon from '../../../src/components/Icon';

const blankForm = () => ({
  title: '', amount: '', category: 'Other', date: localDateKey(new Date()), note: '',
});

export default function ExpensesScreen() {
  const [expenses, setExpenses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState(null); // null = closed, otherwise the expense being added / edited
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setExpenses(await expensesApi.list());
    } catch (e) {
      Alert.alert('Error', 'Could not load expenses: ' + e.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const set = (key) => (v) => setForm((p) => ({ ...p, [key]: v }));
  const openNew = () => { setEditingId(null); setForm(blankForm()); };
  const openEdit = (x) => {
    setEditingId(x.id);
    setForm({ title: x.title, amount: String(x.amount), category: x.category, date: x.date, note: x.note || '' });
  };

  const save = async () => {
    setSaving(true);
    try {
      if (editingId) await expensesApi.update(editingId, form);
      else await expensesApi.create(form);
      setForm(null);
      await load();
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
    } finally {
      setSaving(false);
    }
  };

  const confirmDelete = (x) => {
    Alert.alert('Delete Expense', `Delete "${x.title}" (${money(x.amount)})?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          try {
            await expensesApi.remove(x.id);
            await load();
          } catch (e) {
            Alert.alert('Error', e.message);
          }
        },
      },
    ]);
  };

  const total = expenses.reduce((s, x) => s + x.amount, 0);
  const monthKey = localDateKey(new Date()).slice(0, 7);
  const thisMonth = expenses.filter((x) => x.date.startsWith(monthKey)).reduce((s, x) => s + x.amount, 0);

  return (
    <Screen>
      <StatusBar style="dark" />
      <AppHeader
        icon="wallet-outline"
        title="Expenses"
        right={(
          <TouchableOpacity style={styles.addBtn} onPress={openNew}>
            <Icon name="add" size={18} color={Colors.primary} />
            <Text style={styles.addBtnText}>Add</Text>
          </TouchableOpacity>
        )}
      />

      <View style={styles.summary}>
        <View style={styles.summaryBox}>
          <Text style={styles.summaryLabel}>THIS MONTH</Text>
          <Text style={styles.summaryValue}>{money(thisMonth)}</Text>
        </View>
        <View style={styles.summaryBox}>
          <Text style={styles.summaryLabel}>ALL TIME</Text>
          <Text style={styles.summaryValue}>{money(total)}</Text>
        </View>
      </View>

      {loading ? (
        <ActivityIndicator color={Colors.accent} style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={expenses}
          keyExtractor={(x) => x.id}
          contentContainerStyle={{ padding: Spacing.md, paddingBottom: Spacing.xl }}
          ListEmptyComponent={<Text style={styles.empty}>No expenses yet. Tap Add to record one.</Text>}
          renderItem={({ item }) => (
            <TouchableOpacity style={styles.row} onPress={() => openEdit(item)}>
              <View style={{ flex: 1 }}>
                <Text style={styles.rowTitle} numberOfLines={1}>{item.title}</Text>
                <Text style={styles.rowSub}>
                  {[item.category, item.date, item.note].filter(Boolean).join(' • ')}
                </Text>
              </View>
              <Text style={styles.rowAmount}>{money(item.amount)}</Text>
              <TouchableOpacity style={styles.delBtn} onPress={() => confirmDelete(item)} hitSlop={8}>
                <Icon name="trash-outline" size={18} color={Colors.danger} />
              </TouchableOpacity>
            </TouchableOpacity>
          )}
        />
      )}

      <Modal visible={!!form} animationType="slide" onRequestClose={() => setForm(null)}>
        <SafeAreaProvider>
          <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }}>
            <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>{editingId ? 'Edit Expense' : 'New Expense'}</Text>
                <TouchableOpacity onPress={() => setForm(null)} hitSlop={8}>
                  <Icon name="close" size={24} color={Colors.accent} />
                </TouchableOpacity>
              </View>
              {form && (
                <ScrollView contentContainerStyle={{ padding: Spacing.lg }} keyboardShouldPersistTaps="handled">
                  <Text style={styles.label}>What was it for? *</Text>
                  <TextInput style={styles.input} value={form.title} onChangeText={set('title')}
                    placeholder="e.g. Shop rent" placeholderTextColor={Colors.textDisabled} autoFocus={!editingId} />

                  <Text style={styles.label}>Amount *</Text>
                  <TextInput style={styles.input} value={form.amount} onChangeText={set('amount')}
                    keyboardType="decimal-pad" placeholder="0.00" placeholderTextColor={Colors.textDisabled} />

                  <Text style={styles.label}>Category</Text>
                  <View style={styles.chips}>
                    {EXPENSE_CATEGORIES.map((c) => (
                      <TouchableOpacity key={c} style={[styles.chip, form.category === c && styles.chipActive]}
                        onPress={() => set('category')(c)}>
                        <Text style={[styles.chipText, form.category === c && styles.chipTextActive]}>{c}</Text>
                      </TouchableOpacity>
                    ))}
                  </View>

                  <Text style={styles.label}>Date (YYYY-MM-DD)</Text>
                  <TextInput style={styles.input} value={form.date} onChangeText={set('date')}
                    placeholder="YYYY-MM-DD" placeholderTextColor={Colors.textDisabled} />

                  <Text style={styles.label}>Note (optional)</Text>
                  <TextInput style={[styles.input, { minHeight: 70 }]} value={form.note} onChangeText={set('note')}
                    multiline placeholderTextColor={Colors.textDisabled} />

                  <TouchableOpacity style={[styles.saveBtn, saving && { opacity: 0.6 }]} onPress={save} disabled={saving}>
                    <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save Expense'}</Text>
                  </TouchableOpacity>
                </ScrollView>
              )}
            </KeyboardAvoidingView>
          </SafeAreaView>
        </SafeAreaProvider>
      </Modal>
    </Screen>
  );
}

const styles = StyleSheet.create({
  addBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.md,
  },
  addBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSizes.sm },
  summary: { flexDirection: 'row', gap: Spacing.sm, padding: Spacing.md, paddingBottom: 0 },
  summaryBox: {
    flex: 1, backgroundColor: Colors.primary, borderRadius: Radius.md, padding: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
  },
  summaryLabel: { fontSize: 10, fontWeight: '800', color: Colors.textSecondary, letterSpacing: 1 },
  summaryValue: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.danger, marginTop: 2 },
  empty: { textAlign: 'center', color: Colors.textDisabled, marginTop: 40 },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm, backgroundColor: Colors.primary,
    borderRadius: Radius.md, padding: Spacing.md, marginBottom: Spacing.sm, borderWidth: 1, borderColor: Colors.border,
  },
  rowTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  rowSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2 },
  rowAmount: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary },
  delBtn: { padding: 4 },
  modalHeader: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  modalTitle: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  label: { fontSize: FontSizes.xs, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.md, marginBottom: 4 },
  input: {
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md, backgroundColor: Colors.secondary,
    paddingHorizontal: Spacing.md, paddingVertical: 10, fontSize: FontSizes.md, color: Colors.textPrimary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: {
    paddingHorizontal: Spacing.md, paddingVertical: 7, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border, backgroundColor: Colors.secondary,
  },
  chipActive: { backgroundColor: Colors.accent, borderColor: Colors.accent },
  chipText: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary },
  chipTextActive: { color: Colors.primary },
  saveBtn: { backgroundColor: Colors.accent, borderRadius: Radius.md, paddingVertical: 14, alignItems: 'center', marginTop: Spacing.xl },
  saveBtnText: { color: Colors.primary, fontWeight: '800', fontSize: FontSizes.md },
});
