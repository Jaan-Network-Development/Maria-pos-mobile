import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform,
  ScrollView, Alert, Image,
} from 'react-native';
import { useAuth } from '../src/context/AuthContext';
import { dataApi, settingsApi } from '../src/services/api';
import { authStyles as styles } from '../src/theme/authStyles';
import { Colors } from '../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import Icon from '../src/components/Icon';
import { BUSINESS_MODES } from '../src/utils/format';

export default function SetupScreen() {
  const { completeSetup } = useAuth();
  const [storeName, setStoreName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [dataMode, setDataMode] = useState('empty'); // 'empty' | 'demo'
  const [businessMode, setBusinessMode] = useState('retail'); // 'retail' | 'distributor'
  const [existingData, setExistingData] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    dataApi.hasData().then(setExistingData).catch(() => {});
  }, []);

  const handleSetup = async () => {
    if (!storeName.trim()) { Alert.alert('Store Name', 'Enter your store name.'); return; }
    if (!/^\d{4,6}$/.test(pin)) { Alert.alert('PIN', 'PIN must be 4 to 6 digits.'); return; }
    if (pin !== pin2) { Alert.alert('PIN', 'The two PINs do not match.'); return; }

    setSaving(true);
    try {
      if (!existingData) {
        if (dataMode === 'demo') await dataApi.loadDemo();
        else await dataApi.startEmpty();
      }
      await settingsApi.save({ store_name: storeName.trim(), business_mode: businessMode });
      await completeSetup({ name: ownerName, pin });
    } catch (e) {
      Alert.alert('Setup Failed', e.message);
      setSaving(false);
    }
  };

  const pinInput = (value, setValue) => (
    <TextInput
      style={styles.input}
      value={value}
      onChangeText={(v) => setValue(v.replace(/\D/g, ''))}
      secureTextEntry
      keyboardType="number-pad"
      maxLength={6}
      placeholder="4-6 digits"
      placeholderTextColor={Colors.textDisabled}
    />
  );

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <StatusBar style="dark" />
      <View style={styles.topAccentBar} />
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View style={styles.logoWrap}>
            <Image
              source={require('../assets/logo.png')}
              style={styles.logoImage}
              resizeMode="contain"
            />
          </View>
          <Text style={styles.brand}>Welcome to MariaPOS</Text>
          <Text style={styles.tagline}>Set up your store</Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.label}>Store Name *</Text>
          <TextInput
            style={styles.input}
            value={storeName}
            onChangeText={setStoreName}
            placeholder="e.g. Maria Super"
            placeholderTextColor={Colors.textDisabled}
          />

          <Text style={styles.label}>Your Name</Text>
          <TextInput
            style={styles.input}
            value={ownerName}
            onChangeText={setOwnerName}
            placeholder="Shown on receipts as cashier"
            placeholderTextColor={Colors.textDisabled}
          />

          <Text style={styles.label}>Create PIN (4-6 digits) *</Text>
          {pinInput(pin, setPin)}

          <Text style={styles.label}>Confirm PIN *</Text>
          {pinInput(pin2, setPin2)}

          <Text style={styles.label}>Business Type</Text>
          {BUSINESS_MODES.map((m) => {
            const active = businessMode === m.key;
            return (
              <TouchableOpacity
                key={m.key}
                activeOpacity={0.8}
                onPress={() => setBusinessMode(m.key)}
                style={[styles.choice, active && styles.choiceActive]}
              >
                <Icon name={m.key === 'retail' ? 'storefront-outline' : 'cube-outline'} size={22}
                  color={active ? Colors.accent : Colors.textSecondary} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.choiceTitle}>{m.label}</Text>
                  <Text style={styles.choiceSub}>{m.sub}</Text>
                </View>
                <Icon name={active ? 'checkmark-circle' : 'ellipse-outline'} size={20}
                  color={active ? Colors.accent : Colors.textDisabled} />
              </TouchableOpacity>
            );
          })}

          {existingData ? (
            <Text style={[styles.cardSub, { marginTop: 12, marginBottom: 0 }]}>
              Existing data on this device will be kept.
            </Text>
          ) : (
            <>
              <Text style={styles.label}>Starting Data</Text>
              {[
                { key: 'empty', title: 'Start empty', sub: 'Add your own products', icon: 'add-circle-outline' },
                { key: 'demo', title: 'Load sample data', sub: 'Try the app with demo products and sales', icon: 'layers-outline' },
              ].map((o) => {
                const active = dataMode === o.key;
                return (
                  <TouchableOpacity
                    key={o.key}
                    activeOpacity={0.8}
                    onPress={() => setDataMode(o.key)}
                    style={[styles.choice, active && styles.choiceActive]}
                  >
                    <Icon name={o.icon} size={22} color={active ? Colors.accent : Colors.textSecondary} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choiceTitle}>{o.title}</Text>
                      <Text style={styles.choiceSub}>{o.sub}</Text>
                    </View>
                    <Icon
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={active ? Colors.accent : Colors.textDisabled}
                    />
                  </TouchableOpacity>
                );
              })}
            </>
          )}

          <TouchableOpacity
            style={[styles.loginBtn, saving && styles.loginBtnDisabled]}
            onPress={handleSetup}
            disabled={saving}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator color={Colors.textOnAccent} />
            ) : (
              <>
                <Icon name="checkmark-circle-outline" size={18} color={Colors.textOnAccent} />
                <Text style={styles.loginBtnText}>Finish Setup</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
