import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, Platform, ActivityIndicator, Switch, Image,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useAuth } from '../../../src/context/AuthContext';
import { authApi, dataApi, settingsApi, cleanAreas } from '../../../src/services/api';
import { BUSINESS_MODES } from '../../../src/utils/format';
import { BILL_LANGUAGES } from '../../../src/utils/receipt';

import { printerService } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import Icon from '../../../src/components/Icon';
import { pickLogo } from '../../../src/utils/logo';
import { ORIENTATION_OPTIONS, applyOrientation } from '../../../src/utils/orientation';

const MODE_ICONS = { retail: 'storefront-outline', distributor: 'cube-outline' };

const CURRENCY_PRESETS = ['Rs.', 'LKR', '$', '€', '£', '₹'];

function SettingSection({ title, icon, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{icon ? <Icon name={icon} size={14} color={Colors.textSecondary} /> : null}{icon ? ' ' : ''}{title}</Text>
      {children}
    </View>
  );
}

function SettingRow({ label, value, onPress, chevron = true }) {
  return (
    <TouchableOpacity style={styles.settingRow} onPress={onPress} activeOpacity={0.7}>
      <Text style={styles.settingLabel}>{label}</Text>
      <View style={styles.settingRight}>
        {value && <Text style={styles.settingValue}>{value}</Text>}
        {chevron && <Icon name="chevron-forward" size={16} color={Colors.textDisabled} style={{ marginLeft: 4 }} />}
      </View>
    </TouchableOpacity>
  );
}

export default function SettingsScreen() {
  const { user, logout } = useAuth();

  // Store details
  const [store, setStore] = useState({ store_name: '', address: '', phone: '', footer: '', auto_print: true, currency: 'Rs.', orientation: 'auto', business_mode: 'retail', areas: [] });
  const [savingStore, setSavingStore] = useState(false);

  // Printer
  const [printerConfig, setPrinterConfig] = useState(null);
  const [testPrinting, setTestPrinting] = useState(false);

  // PIN change
  const [pinOpen, setPinOpen] = useState(false);
  const [oldPin, setOldPin] = useState('');
  const [newPin, setNewPin] = useState('');

  // Business mode and the area list
  const [newArea, setNewArea] = useState('');

  // Reset data
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPin, setResetPin] = useState('');

  useFocusEffect(
    useCallback(() => {
      settingsApi.get().then(setStore);
      printerService.getConfig().then(setPrinterConfig);
    }, [])
  );

  const paperMm = printerConfig?.paperMm || 58;

  const saveStore = async () => {
    if (!store.store_name.trim()) { Alert.alert('Store Name', 'Store name cannot be empty.'); return; }
    setSavingStore(true);
    try {
      await settingsApi.save({
        store_name: store.store_name.trim(),
        address: store.address.trim(),
        phone: store.phone.trim(),
        footer: store.footer.trim(),
        currency: store.currency.trim() || 'Rs.',
      });
      Alert.alert('Saved', 'Store details saved. Open each tab to see the new currency.');
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
    } finally {
      setSavingStore(false);
    }
  };

  // Saved straight away, like the logo, so the next bill prints in the chosen language
  const saveBillLanguage = async (bill_language) => {
    try {
      const saved = await settingsApi.save({ bill_language });
      setStore((s) => ({ ...s, bill_language: saved.bill_language }));
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
    }
  };

  const saveLogo = async (logo) => {
    await settingsApi.save({ logo });
    setStore((s) => ({ ...s, logo })); // keep any unsaved text edits
  };

  const chooseLogo = async () => {
    try {
      const logo = await pickLogo();
      if (logo) await saveLogo(logo);
    } catch (e) {
      Alert.alert('Could Not Add Logo', e.message);
    }
  };

  const switchMode = async (mode) => {
    if (store.business_mode === mode) return;
    try {
      const saved = await settingsApi.save({ business_mode: mode });
      setStore((s) => ({ ...s, business_mode: saved.business_mode }));
      Alert.alert('Business Mode', saved.business_mode === 'distributor'
        ? 'Distributor features are on. Your data was not changed.'
        : 'Retail mode is on. Distributor features are hidden; nothing was deleted.');
    } catch (e) {
      Alert.alert('Could Not Change Mode', e.message);
    }
  };

  const saveAreas = async (areas) => {
    try {
      const saved = await settingsApi.save({ areas });
      setStore((s) => ({ ...s, areas: saved.areas }));
    } catch (e) {
      Alert.alert('Could Not Save', e.message);
    }
  };

  const addArea = async () => {
    const name = newArea.trim();
    if (!name) return;
    if (store.areas.some((a) => a.toLowerCase() === name.toLowerCase())) { Alert.alert('Area', `"${name}" is already in the list.`); return; }
    await saveAreas(cleanAreas([...store.areas, name]));
    setNewArea('');
  };

  const removeArea = (name) => Alert.alert(
    'Remove area?',
    `"${name}" will be removed from the list. Customers already in it keep their area.`,
    [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Remove', style: 'destructive', onPress: () => saveAreas(store.areas.filter((a) => a !== name)) },
    ],
  );

  const toggleAutoPrint = async (value) => {
    setStore((s) => ({ ...s, auto_print: value }));
    try { await settingsApi.save({ auto_print: value }); } catch (e) { Alert.alert('Error', e.message); }
  };

  const changeOrientation = async (mode) => {
    setStore((s) => ({ ...s, orientation: mode }));
    await applyOrientation(mode);
    try { await settingsApi.save({ orientation: mode }); } catch (e) { Alert.alert('Error', e.message); }
  };

  const setPaper = async (mm) => {
    const next = { ...(printerConfig || {}), paperMm: mm };
    await printerService.saveConfig(next);
    setPrinterConfig(next);
  };

  const [btDevices, setBtDevices] = useState(null);
  const [btLoading, setBtLoading] = useState(false);

  const loadBtDevices = async () => {
    setBtLoading(true);
    try {
      const list = await printerService.listBluetoothPrinters();
      setBtDevices(list);
      if (!list.length) Alert.alert('No Paired Printers', 'Pair the printer in Android Settings > Bluetooth first (PIN is usually 0000 or 1234), then try again.');
    } catch (e) {
      Alert.alert('Bluetooth', e.message);
    } finally {
      setBtLoading(false);
    }
  };

  const chooseBtDevice = async (d) => {
    setPrinterConfig(await printerService.selectBluetoothPrinter(d));
    setBtDevices(null);
  };

  const pickPrinter = async () => {
    try {
      setPrinterConfig(await printerService.selectPrinter());
    } catch (e) {
      if (!/cancel/i.test(e.message || '')) Alert.alert('Printer', e.message);
    }
  };

  const testPrint = async () => {
    setTestPrinting(true);
    try {
      const sent = await printerService.print([
        store.store_name || 'MariaPOS',
        'Test print',
        '--------------------------------',
        `Paper width: ${paperMm}mm`,
        'If you can read this, printing works.',
        '', '', '',
      ]);
      if (sent) Alert.alert('Test Print', 'Test page sent to the printer.');
    } catch (e) {
      Alert.alert('Print Failed', e.message);
    } finally {
      setTestPrinting(false);
    }
  };

  const changePin = async () => {
    try {
      await authApi.changePin(oldPin, newPin);
      setPinOpen(false); setOldPin(''); setNewPin('');
      Alert.alert('PIN Changed', 'Use your new PIN next time you sign in.');
    } catch (e) {
      Alert.alert('Could Not Change PIN', e.message);
    }
  };

  const resetData = () => {
    Alert.alert(
      'Erase all data?',
      'This permanently deletes every product and sale on this device. This cannot be undone.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Erase Everything', style: 'destructive',
          onPress: async () => {
            if (!(await authApi.verifyPin(resetPin))) { Alert.alert('Incorrect PIN', 'Data was not erased.'); return; }
            try {
              await dataApi.clearAll();
              await dataApi.startEmpty();
              setResetOpen(false); setResetPin('');
              Alert.alert('Done', 'All business data has been erased.');
            } catch (e) {
              Alert.alert('Reset Failed', e.message);
            }
          },
        },
      ]
    );
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: logout },
    ]);
  };

  const field = (label, key, props = {}) => (
    <>
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={styles.formInput}
        value={store[key]}
        onChangeText={(v) => setStore((s) => ({ ...s, [key]: v }))}
        placeholderTextColor={Colors.textDisabled}
        {...props}
      />
    </>
  );

  const pinField = (value, setValue, placeholder) => (
    <TextInput
      style={styles.formInput}
      value={value}
      onChangeText={(v) => setValue(v.replace(/\D/g, ''))}
      placeholder={placeholder}
      placeholderTextColor={Colors.textDisabled}
      secureTextEntry
      keyboardType="number-pad"
      maxLength={6}
    />
  );

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader icon="settings-outline" title="Settings" />

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">

        {/* User Info */}
        <View style={styles.userCard}>
          <View style={styles.userAvatar}>
            <Text style={styles.userAvatarText}>
              {(user?.full_name || user?.username || 'U')[0].toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.userName}>{user?.full_name || user?.username}</Text>
            <Text style={styles.userRole}>{(user?.role || 'owner').toUpperCase()}</Text>
          </View>
        </View>

        {/* Business mode */}
        <SettingSection icon="briefcase-outline" title="Business Mode">
          <View style={styles.printerForm}>
            <View style={styles.modeTabs}>
              {BUSINESS_MODES.map((m) => {
                const active = store.business_mode === m.key;
                return (
                  <TouchableOpacity
                    key={m.key}
                    activeOpacity={0.85}
                    style={[styles.modeTab, active && styles.modeTabActive]}
                    onPress={() => switchMode(m.key)}
                  >
                    <View style={[styles.modeIcon, active && styles.modeIconActive]}>
                      <Icon name={MODE_ICONS[m.key]} size={20} color={active ? '#ffffff' : Colors.textSecondary} />
                    </View>
                    <View style={styles.modeText}>
                      <Text style={[styles.modeLabel, active && styles.modeLabelActive]}>{m.label}</Text>
                      <Text style={styles.modeSub}>{m.sub}</Text>
                    </View>
                    <Icon
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={22}
                      color={active ? Colors.accent : Colors.textDisabled}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.hint}>
              Distributor adds cases, credit limits, payment terms and area tracking. Wholesale prices work in both modes.
              Switching never deletes data; hidden details are kept.
            </Text>

            {store.business_mode === 'distributor' && (
              <>
                <Text style={styles.formLabel}>Areas / Routes</Text>
                <View style={styles.typeRow}>
                  {store.areas.length === 0 && <Text style={styles.hint}>No areas yet. Add your first one below.</Text>}
                  {store.areas.map((a) => (
                    <TouchableOpacity key={a} style={styles.typeChip} onPress={() => removeArea(a)}>
                      <Text style={styles.typeChipText}>{a}  ✕</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TextInput
                  style={styles.formInput}
                  value={newArea}
                  onChangeText={setNewArea}
                  onSubmitEditing={addArea}
                  placeholder="e.g. Kandy Town"
                  placeholderTextColor={Colors.textDisabled}
                  returnKeyType="done"
                />
                <TouchableOpacity style={styles.saveBtn} onPress={addArea}>
                  <Text style={styles.saveBtnText}>Add Area</Text>
                </TouchableOpacity>
                <Text style={styles.hint}>Tap an area to remove it. Pick areas when adding or editing a customer.</Text>
              </>
            )}
          </View>
        </SettingSection>

        {/* Display & Orientation */}
        <SettingSection icon="phone-landscape-outline" title="Display & Orientation">
          <View style={styles.printerForm}>
            <Text style={styles.formLabel}>Screen Orientation</Text>
            <View style={styles.typeRow}>
              {ORIENTATION_OPTIONS.map((opt) => {
                const active = (store.orientation || 'auto') === opt.key;
                return (
                  <TouchableOpacity
                    key={opt.key}
                    style={[styles.typeChip, active && styles.typeChipActive, { flexDirection: 'row', alignItems: 'center', gap: 6 }]}
                    onPress={() => changeOrientation(opt.key)}
                  >
                    <Icon name={opt.icon} size={15} color={active ? Colors.accent : Colors.textSecondary} />
                    <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{opt.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.hint}>
              Choose Portrait, Landscape, or Auto to follow your device rotation (great for tablets & stands).
            </Text>
          </View>
        </SettingSection>

        {/* Store details */}
        <SettingSection icon="storefront-outline" title="Store Details & Currency">
          <View style={styles.printerForm}>
            <Text style={styles.formLabel}>Company Logo (printed at the top of bills)</Text>
            {store.logo ? (
              <Image source={{ uri: `data:image/png;base64,${store.logo}` }} style={styles.logoPreview} resizeMode="contain" />
            ) : null}
            <View style={styles.typeRow}>
              <TouchableOpacity style={styles.typeChip} onPress={chooseLogo}>
                <Text style={styles.typeChipText}>{store.logo ? 'Change Logo' : 'Add Logo'}</Text>
              </TouchableOpacity>
              {store.logo ? (
                <TouchableOpacity style={styles.typeChip} onPress={() => saveLogo('')}>
                  <Text style={styles.typeChipText}>Remove Logo</Text>
                </TouchableOpacity>
              ) : null}
            </View>
            {field('Store Name', 'store_name', { placeholder: 'e.g. Maria Super' })}
            {field('Address', 'address', { placeholder: 'Optional' })}
            {field('Phone', 'phone', { placeholder: 'Optional', keyboardType: 'phone-pad' })}
            {field('Receipt Footer', 'footer', { placeholder: 'Thank you!' })}
            <Text style={styles.formLabel}>Bill Language</Text>
            <View style={styles.typeRow}>
              {BILL_LANGUAGES.map((l) => {
                const active = (store.bill_language || 'en') === l.key;
                return (
                  <TouchableOpacity
                    key={l.key}
                    style={[styles.typeChip, active && styles.typeChipActive]}
                    onPress={() => saveBillLanguage(l.key)}
                  >
                    <Text style={[styles.typeChipText, active && styles.typeChipTextActive]}>{l.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.hint}>
              Language of printed bills and payment receipts. Product and customer names print as you typed them.
            </Text>
            <Text style={styles.formLabel}>Currency</Text>
            <View style={styles.typeRow}>
              {CURRENCY_PRESETS.map((c) => (
                <TouchableOpacity
                  key={c}
                  style={[styles.typeChip, store.currency === c && styles.typeChipActive]}
                  onPress={() => setStore((st) => ({ ...st, currency: c }))}
                >
                  <Text style={[styles.typeChipText, store.currency === c && styles.typeChipTextActive]}>{c}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.formInput}
              value={store.currency}
              onChangeText={(v) => setStore((st) => ({ ...st, currency: v }))}
              placeholder="Or type your own, e.g. LKR"
              placeholderTextColor={Colors.textDisabled}
              maxLength={6}
              autoCapitalize="none"
            />
            <Text style={styles.hint}>Preview: {(store.currency.trim() || 'Rs.') + ' 1234.50'}</Text>

            <TouchableOpacity style={[styles.saveBtn, savingStore && { opacity: 0.6 }]} onPress={saveStore} disabled={savingStore}>
              <Text style={styles.saveBtnText}>Save Store Details</Text>
            </TouchableOpacity>
          </View>
        </SettingSection>

        {/* Printer */}
        <SettingSection icon="print-outline" title="Receipt Printing">
          <View style={styles.settingRow}>
            <View style={{ flex: 1, paddingRight: Spacing.md }}>
              <Text style={styles.settingLabel}>Print after every sale</Text>
              <Text style={styles.hint}>Off = ask each time</Text>
            </View>
            <Switch value={!!store.auto_print} onValueChange={toggleAutoPrint} trackColor={{ true: Colors.accent }} />
          </View>

          <View style={styles.printerForm}>
            <Text style={styles.formLabel}>Paper Size</Text>
            <View style={styles.typeRow}>
              {[58, 80].map((mm) => (
                <TouchableOpacity
                  key={mm}
                  style={[styles.typeChip, paperMm === mm && styles.typeChipActive]}
                  onPress={() => setPaper(mm)}
                >
                  <Text style={[styles.typeChipText, paperMm === mm && styles.typeChipTextActive]}>{mm}mm</Text>
                </TouchableOpacity>
              ))}
            </View>

            {Platform.OS === 'ios' ? (
              <SettingRow
                label="AirPrint printer"
                value={printerConfig?.printerName || 'Ask every time'}
                onPress={pickPrinter}
              />
            ) : (
              <>
                <SettingRow
                  label="Bluetooth printer"
                  value={printerConfig?.btName || 'Not set (uses print dialog)'}
                  onPress={loadBtDevices}
                />
                {btLoading ? <ActivityIndicator color={Colors.accent} style={{ marginVertical: Spacing.sm }} /> : null}
                {btDevices?.map((d) => (
                  <SettingRow key={d.address} label={d.name} value={d.address} onPress={() => chooseBtDevice(d)} />
                ))}
                {printerConfig?.btAddress ? (
                  <SettingRow
                    label="Remove Bluetooth printer"
                    value=""
                    onPress={async () => setPrinterConfig(await printerService.clearBluetoothPrinter())}
                  />
                ) : null}
                <Text style={styles.hint}>
                  Pair the printer in Android Settings first, then tap above to choose it. Without one, the system print dialog is used.
                </Text>
              </>
            )}

            <TouchableOpacity
              style={[styles.testBtn, { marginHorizontal: 0 }, testPrinting && { opacity: 0.6 }]}
              onPress={testPrint}
              disabled={testPrinting}
            >
              {testPrinting ? (
                <ActivityIndicator color={Colors.accent} />
              ) : (
                <>
                  <Icon name="print-outline" size={16} color={Colors.accent} />
                  <Text style={styles.testBtnText}>Send Test Print</Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </SettingSection>

        {/* Security */}
        <SettingSection icon="lock-closed-outline" title="Security">
          <SettingRow label="Change PIN" onPress={() => setPinOpen(!pinOpen)} />
          {pinOpen && (
            <View style={styles.printerForm}>
              {pinField(oldPin, setOldPin, 'Current PIN')}
              {pinField(newPin, setNewPin, 'New PIN (4-6 digits)')}
              <TouchableOpacity style={styles.saveBtn} onPress={changePin}>
                <Text style={styles.saveBtnText}>Update PIN</Text>
              </TouchableOpacity>
            </View>
          )}
        </SettingSection>

        {/* Data */}
        <SettingSection icon="server-outline" title="Data">
          <Text style={[styles.hint, { margin: Spacing.md }]}>
            All data lives only on this device. Erasing it cannot be undone.
          </Text>
          <SettingRow label="Erase all data" onPress={() => setResetOpen(!resetOpen)} />
          {resetOpen && (
            <View style={styles.printerForm}>
              {pinField(resetPin, setResetPin, 'Enter your PIN to confirm')}
              <TouchableOpacity style={[styles.saveBtn, { backgroundColor: Colors.danger }]} onPress={resetData}>
                <Text style={styles.saveBtnText}>Erase Everything</Text>
              </TouchableOpacity>
            </View>
          )}
        </SettingSection>

        {/* About */}
        <SettingSection icon="information-circle-outline" title="About">
          <View style={styles.aboutLogoWrap}>
            <Image
              source={require('../../../assets/logo.png')}
              style={styles.aboutLogo}
              resizeMode="contain"
            />
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>App</Text>
            <Text style={styles.aboutValue}>MariaPOS Mobile</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>Version</Text>
            <Text style={styles.aboutValue}>1.0.0</Text>
          </View>
          <View style={[styles.aboutRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.aboutLabel}>Company</Text>
            <Text style={styles.aboutValue}>JAAN Network (PVT) Ltd.</Text>
          </View>
        </SettingSection>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.85}>
          <Icon name="log-out-outline" size={18} color={Colors.danger} />
          <Text style={styles.logoutBtnText}>Logout</Text>
        </TouchableOpacity>

      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.secondary },
  header: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg, paddingVertical: Spacing.md,
    elevation: 4,
    shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  content: { padding: Spacing.md, paddingBottom: 40, width: '100%', maxWidth: 680, alignSelf: 'center' },

  userCard: {
    backgroundColor: Colors.primary, borderRadius: Radius.lg,
    padding: Spacing.lg, flexDirection: 'row', alignItems: 'center',
    gap: Spacing.md, marginBottom: Spacing.md,
    borderWidth: 1, borderColor: Colors.border, elevation: 1,
  },
  userAvatar: {
    width: 52, height: 52, borderRadius: 26,
    backgroundColor: Colors.accent, justifyContent: 'center', alignItems: 'center',
  },
  userAvatarText: { fontSize: FontSizes.xl, fontWeight: '800', color: Colors.textOnAccent },
  userName: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textPrimary },
  userRole: { fontSize: FontSizes.xs, color: Colors.accent, fontWeight: '700', letterSpacing: 1, marginTop: 2 },

  section: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    borderWidth: 1, borderColor: Colors.border,
    marginBottom: Spacing.md, overflow: 'hidden', elevation: 1,
  },
  sectionTitle: {
    fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary,
    paddingHorizontal: Spacing.lg, paddingTop: Spacing.md, paddingBottom: Spacing.sm,
    backgroundColor: Colors.secondary, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  settingRow: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: Spacing.lg, paddingVertical: 14,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  settingLabel: { fontSize: FontSizes.md, color: Colors.textPrimary, fontWeight: '500' },
  settingRight: { flexDirection: 'row', alignItems: 'center' },
  settingValue: { fontSize: FontSizes.sm, color: Colors.textSecondary },

  printerStatus: { margin: Spacing.md, padding: Spacing.sm, backgroundColor: Colors.secondary, borderRadius: Radius.sm },
  printerStatusText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '500' },
  noPrinter: { margin: Spacing.md, fontSize: FontSizes.sm, color: Colors.textDisabled, fontStyle: 'italic' },
  testBtn: {
    margin: Spacing.md, borderWidth: 1.5, borderColor: Colors.accent,
    borderRadius: Radius.md, paddingVertical: 11,
    flexDirection: 'row', gap: 6, justifyContent: 'center', alignItems: 'center',
    backgroundColor: Colors.accentLight,
  },
  testBtnText: { color: Colors.accent, fontWeight: '700', fontSize: FontSizes.sm },
  aboutLogoWrap: {
    alignItems: 'center',
    paddingVertical: Spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  aboutLogo: {
    width: 170,
    height: 76,
  },

  logoPreview: { width: '100%', height: 90, marginBottom: Spacing.sm },
  printerForm: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  formLabel: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6, marginTop: Spacing.sm },
  formInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: FontSizes.md, color: Colors.textPrimary, marginBottom: Spacing.sm,
  },
  modeTabs: { gap: Spacing.sm, marginBottom: Spacing.sm },
  modeTab: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md,
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.md,
    backgroundColor: Colors.secondary, paddingVertical: Spacing.md, paddingHorizontal: Spacing.md,
  },
  modeTabActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  modeIcon: {
    width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center',
    backgroundColor: Colors.border,
  },
  modeIconActive: { backgroundColor: Colors.accent },
  modeText: { flex: 1 },
  modeLabel: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary },
  modeLabelActive: { color: Colors.accent },
  modeSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 2, lineHeight: 16 },
  typeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.sm },
  typeChip: {
    borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.full,
    paddingHorizontal: Spacing.md, paddingVertical: 7, backgroundColor: Colors.secondary,
  },
  typeChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  typeChipText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  typeChipTextActive: { color: Colors.accent },
  saveBtn: {
    backgroundColor: Colors.accent, borderRadius: Radius.md,
    paddingVertical: 13, alignItems: 'center', marginTop: Spacing.sm,
    elevation: 2,
  },
  saveBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.md },

  hint: { fontSize: FontSizes.xs, color: Colors.textDisabled, marginTop: 2, marginBottom: Spacing.sm },
  aboutRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: 13,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  aboutLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  aboutValue: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary },

  logoutBtn: {
    backgroundColor: Colors.dangerLight, borderWidth: 1.5, borderColor: Colors.danger,
    borderRadius: Radius.md, paddingVertical: 15,
    flexDirection: 'row', gap: 8, justifyContent: 'center', alignItems: 'center',
    marginTop: Spacing.sm,
  },
  logoutBtnText: { color: Colors.danger, fontWeight: '700', fontSize: FontSizes.md },
});
