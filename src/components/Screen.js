import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';

// Root container for the tab screens. The top inset keeps the red header clear of the
// Android/iOS status bar; horizontal insets protect landscape content from notches/cutouts.
export default function Screen({ children }) {
  const { top, left, right } = useSafeAreaInsets();
  return (
    <View style={{ flex: 1, backgroundColor: Colors.accent, paddingTop: top }}>
      <View style={{ flex: 1, backgroundColor: Colors.secondary, paddingLeft: left, paddingRight: right }}>
        {children}
      </View>
    </View>
  );
}
