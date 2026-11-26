import React, { useState, useEffect } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  ActivityIndicator, KeyboardAvoidingView, Platform,
  ScrollView, Alert, Image,
} from 'react-native';
import { useAuth } from '../src/context/AuthContext';
import { settingsApi } from '../src/services/api';
import { authStyles as styles } from '../src/theme/authStyles';
import { Colors } from '../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import Icon from '../src/components/Icon';

export default function LoginScreen() {
  const { login } = useAuth();
  const [pin, setPin] = useState('');
  const [showPin, setShowPin] = useState(false);
  const [loading, setLoading] = useState(false);
  const [storeName, setStoreName] = useState('MariaPOS');

  useEffect(() => {
    settingsApi.get().then((s) => {
      if (s?.store_name) setStoreName(s.store_name);
    }).catch(() => {});
  }, []);

  const handleLogin = async () => {
    if (!pin) {
      Alert.alert('PIN Required', 'Enter your PIN to continue.');
      return;
    }
    setLoading(true);
    try {
      await login(pin); // root layout switches to the tabs once the session starts
    } catch (e) {
      setPin('');
      Alert.alert('Sign In Failed', e.message || 'Incorrect PIN.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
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
          {storeName && storeName !== 'MariaPOS' ? (
            <View style={styles.storePill}>
              <Icon name="storefront-outline" size={14} color={Colors.accent} />
              <Text style={styles.storePillText}>{storeName}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.cardTitle}>Sign In</Text>
          <Text style={styles.cardSub}>Enter your cashier PIN to open the register</Text>

          <Text style={styles.label}>PIN</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={[styles.input, { flex: 1, marginBottom: 0 }]}
              placeholder="4-6 digit PIN"
              placeholderTextColor={Colors.textDisabled}
              value={pin}
              onChangeText={(v) => setPin(v.replace(/\D/g, ''))}
              secureTextEntry={!showPin}
              keyboardType="number-pad"
              maxLength={6}
              returnKeyType="done"
              onSubmitEditing={handleLogin}
              autoFocus
            />
            <TouchableOpacity style={styles.eyeBtn} onPress={() => setShowPin(!showPin)}>
              <Icon name={showPin ? 'eye-off-outline' : 'eye-outline'} size={22} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={[styles.loginBtn, loading && styles.loginBtnDisabled]}
            onPress={handleLogin}
            disabled={loading}
            activeOpacity={0.85}
          >
            {loading ? (
              <ActivityIndicator color={Colors.textOnAccent} />
            ) : (
              <>
                <Icon name="lock-open-outline" size={18} color={Colors.textOnAccent} />
                <Text style={styles.loginBtnText}>Sign In</Text>
              </>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>MariaPOS Mobile  •  JAAN Network (PVT) Ltd.</Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
