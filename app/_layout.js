import { useEffect } from 'react';
import { Stack } from 'expo-router';
import { useAuth } from '../src/context/AuthContext';
import { View, ActivityIndicator } from 'react-native';
import { Colors } from '../src/theme/colors';
import { AuthProvider } from '../src/context/AuthContext';
import { CartProvider } from '../src/context/CartContext';
import { settingsApi } from '../src/services/api';
import { applyOrientation } from '../src/utils/orientation';


function RootLayoutNav() {
  const { user, setupDone, loading } = useAuth();

  useEffect(() => {
    settingsApi.get().then((s) => applyOrientation(s.orientation)).catch(() => {});
  }, []);

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: Colors.primary }}>
        <ActivityIndicator size="large" color={Colors.accent} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!setupDone}>
        <Stack.Screen name="setup" />
      </Stack.Protected>
      <Stack.Protected guard={setupDone && !user}>
        <Stack.Screen name="login" />
      </Stack.Protected>
      <Stack.Protected guard={setupDone && !!user}>
        <Stack.Screen name="(tabs)" />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <CartProvider>
        <RootLayoutNav />
      </CartProvider>
    </AuthProvider>
  );
}
