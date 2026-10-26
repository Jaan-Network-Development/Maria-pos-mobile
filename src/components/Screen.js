import React from 'react';
import { View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '../theme/colors';

// Root container for the tab screens. The top inset keeps the red header clear of the
// Android/iOS status bar; the inner view restores the normal grey page background.
export default function Screen({ children }) {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: Colors.accent }}>
      <View style={{ flex: 1, backgroundColor: Colors.secondary }}>{children}</View>
    </SafeAreaView>
  );
}
