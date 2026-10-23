import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  TextInput, Alert, SafeAreaView, Platform, ActivityIndicator,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../../../src/context/AuthContext';
import { printerService, PrinterType } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

function SettingSection({ title, children }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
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
        {chevron && <Text style={{ color: Colors.textDisabled, marginLeft: 4 }}>›</Text>}
      </View>
    </TouchableOpacity>
  );
}

export default function SettingsScreen() {
  const { user, logout } = useAuth();
  const router = useRouter();
  const [printerConfig, setPrinterConfig] = useState(null);
  const [showPrinterForm, setShowPrinterForm] = useState(false);
  const [printerType, setPrinterType] = useState(PrinterType.BLUETOOTH);
  const [printerIp, setPrinterIp] = useState('');
  const [printerPort, setPrinterPort] = useState('9100');
  const [paperSize, setPaperSize] = useState('58');
  const [testPrinting, setTestPrinting] = useState(false);

  useEffect(() => {
    printerService.getConfig().then(setPrinterConfig);
  }, []);

  const savePrinter = async () => {
    const config = {
      type: printerType,
      paperMm: parseInt(paperSize),
      charsPerLine: parseInt(paperSize) >= 80 ? 48 : 32,
      ...(printerType === PrinterType.WIFI ? { ip: printerIp.trim(), port: parseInt(printerPort) } : {}),
    };
    await printerService.saveConfig(config);
    setPrinterConfig(config);
    setShowPrinterForm(false);
    Alert.alert('✅ Saved', 'Printer configuration saved.');
  };

  const testPrint = async () => {
    setTestPrinting(true);
    try {
      await printerService.print([
        '================================',
        '       MariaPOS Test Print      ',
        '================================',
        'Printer connection is working!  ',
        '--------------------------------',
        '',
        '',
        '',
      ]);
      Alert.alert('✅ Test Print', 'Test page sent to printer.');
    } catch (e) {
      Alert.alert('Print Failed', e.message);
    } finally {
      setTestPrinting(false);
    }
  };

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to log out?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Logout', style: 'destructive', onPress: logout },
    ]);
  };

  const printerTypeLabel = {
    [PrinterType.BLUETOOTH]: '🔵 Bluetooth',
    [PrinterType.WIFI]: '📶 WiFi / LAN',
    [PrinterType.USB]: '🔌 USB',
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>⚙️ Settings</Text>
      </View>

      <ScrollView contentContainerStyle={styles.content}>

        {/* User Info */}
        <View style={styles.userCard}>
          <View style={styles.userAvatar}>
            <Text style={styles.userAvatarText}>
              {(user?.full_name || user?.username || 'U')[0].toUpperCase()}
            </Text>
          </View>
          <View>
            <Text style={styles.userName}>{user?.full_name || user?.username}</Text>
            <Text style={styles.userRole}>{(user?.role || 'cashier').toUpperCase()}</Text>
          </View>
        </View>

        {/* Printer */}
        <SettingSection title="🖨️ Printer">
          {printerConfig ? (
            <View style={styles.printerStatus}>
              <Text style={styles.printerStatusText}>
                {printerTypeLabel[printerConfig.type] || printerConfig.type}
                {printerConfig.ip ? `  •  ${printerConfig.ip}:${printerConfig.port}` : ''}
                {'  •  ' + printerConfig.paperMm + 'mm'}
              </Text>
            </View>
          ) : (
            <Text style={styles.noPrinter}>No printer configured</Text>
          )}
          <SettingRow label="Configure Printer" onPress={() => setShowPrinterForm(!showPrinterForm)} />
          {printerConfig && (
            <TouchableOpacity
              style={[styles.testBtn, testPrinting && { opacity: 0.6 }]}
              onPress={testPrint}
              disabled={testPrinting}
            >
              {testPrinting ? (
                <ActivityIndicator color={Colors.accent} />
              ) : (
                <Text style={styles.testBtnText}>🖨️ Send Test Print</Text>
              )}
            </TouchableOpacity>
          )}

          {showPrinterForm && (
            <View style={styles.printerForm}>
              <Text style={styles.formLabel}>Connection Type</Text>
              <View style={styles.typeRow}>
                {Object.entries(printerTypeLabel).map(([type, label]) => (
                  <TouchableOpacity
                    key={type}
                    style={[styles.typeChip, printerType === type && styles.typeChipActive]}
                    onPress={() => setPrinterType(type)}
                  >
                    <Text style={[styles.typeChipText, printerType === type && styles.typeChipTextActive]}>{label}</Text>
                  </TouchableOpacity>
                ))}
              </View>

              {printerType === PrinterType.WIFI && (
                <View>
                  <Text style={styles.formLabel}>Printer IP Address</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="192.168.1.100"
                    value={printerIp}
                    onChangeText={setPrinterIp}
                    keyboardType="numeric"
                    placeholderTextColor={Colors.textDisabled}
                  />
                  <Text style={styles.formLabel}>Port</Text>
                  <TextInput
                    style={styles.formInput}
                    placeholder="9100"
                    value={printerPort}
                    onChangeText={setPrinterPort}
                    keyboardType="numeric"
                    placeholderTextColor={Colors.textDisabled}
                  />
                </View>
              )}

              <Text style={styles.formLabel}>Paper Size</Text>
              <View style={styles.typeRow}>
                {['58', '80'].map((s) => (
                  <TouchableOpacity
                    key={s}
                    style={[styles.typeChip, paperSize === s && styles.typeChipActive]}
                    onPress={() => setPaperSize(s)}
                  >
                    <Text style={[styles.typeChipText, paperSize === s && styles.typeChipTextActive]}>{s}mm</Text>
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity style={styles.saveBtn} onPress={savePrinter}>
                <Text style={styles.saveBtnText}>Save Printer</Text>
              </TouchableOpacity>
            </View>
          )}
        </SettingSection>

        {/* About */}
        <SettingSection title="ℹ️ About">
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>App</Text>
            <Text style={styles.aboutValue}>MariaPOS Mobile</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>Version</Text>
            <Text style={styles.aboutValue}>1.0.0</Text>
          </View>
          <View style={styles.aboutRow}>
            <Text style={styles.aboutLabel}>Company</Text>
            <Text style={styles.aboutValue}>JAAN Network (PVT) Ltd.</Text>
          </View>
          <View style={[styles.aboutRow, { borderBottomWidth: 0 }]}>
            <Text style={styles.aboutLabel}>Tagline</Text>
            <Text style={styles.aboutValue}>Made to Bill</Text>
          </View>
        </SettingSection>

        {/* Logout */}
        <TouchableOpacity style={styles.logoutBtn} onPress={handleLogout} activeOpacity={0.85}>
          <Text style={styles.logoutBtnText}>🚪 Logout</Text>
        </TouchableOpacity>

      </ScrollView>
    </SafeAreaView>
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
  content: { padding: Spacing.md, paddingBottom: 40 },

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
    borderRadius: Radius.md, paddingVertical: 10, alignItems: 'center',
    backgroundColor: Colors.accentLight,
  },
  testBtnText: { color: Colors.accent, fontWeight: '700', fontSize: FontSizes.sm },

  printerForm: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
  formLabel: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary, marginBottom: 6, marginTop: Spacing.sm },
  formInput: {
    backgroundColor: Colors.secondary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.sm, paddingHorizontal: Spacing.md,
    paddingVertical: Platform.OS === 'ios' ? 12 : 10,
    fontSize: FontSizes.md, color: Colors.textPrimary, marginBottom: Spacing.sm,
  },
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

  aboutRow: {
    flexDirection: 'row', justifyContent: 'space-between',
    paddingHorizontal: Spacing.lg, paddingVertical: 13,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  aboutLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  aboutValue: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textPrimary },

  logoutBtn: {
    backgroundColor: '#ffebee', borderWidth: 1.5, borderColor: Colors.danger,
    borderRadius: Radius.md, paddingVertical: 15, alignItems: 'center', marginTop: Spacing.sm,
  },
  logoutBtnText: { color: Colors.danger, fontWeight: '700', fontSize: FontSizes.md },
});
