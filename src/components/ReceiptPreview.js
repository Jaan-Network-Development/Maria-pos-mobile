// On-screen copy of a printed bill: same lines, paper width and bill language as the printer uses.
import React, { useEffect, useState } from 'react';
import { View, Text, Image, ActivityIndicator, StyleSheet } from 'react-native';
import { settingsApi } from '../services/api';
import { printerService } from '../services/printerService';
import { buildReceipt, billLanguageOf } from '../utils/receipt';
import { ReceiptLines, CHAR_EM } from './ReceiptImageHost';
import { Colors, Spacing } from '../theme/colors';

export default function ReceiptPreview({ sale }) {
  const [data, setData] = useState(null);
  const [boxWidth, setBoxWidth] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([settingsApi.get(), printerService.getConfig()]).then(([store, config]) => {
      if (!alive) return;
      const paperMm = config?.paperMm || 58;
      setData({
        store,
        paperMm,
        lines: buildReceipt(sale, store, { paperMm, lang: billLanguageOf(store) }),
      });
    });
    return () => { alive = false; };
  }, [sale]);

  if (!data) return <ActivityIndicator color={Colors.accent} style={{ marginVertical: Spacing.lg }} />;

  const columns = data.paperMm >= 80 ? 48 : 32;
  // Paper about as wide as on a real roll, never wider than the space available
  const width = Math.min(boxWidth || 300, data.paperMm >= 80 ? 380 : 300);
  const charW = width / columns;
  return (
    <View style={styles.box} onLayout={(e) => setBoxWidth(e.nativeEvent.layout.width - 2 * Spacing.md)}>
      <View style={[styles.paper, { width: width + 2 * Spacing.md }]}>
        {data.store.logo ? (
          <Image source={{ uri: `data:image/png;base64,${data.store.logo}` }} style={styles.logo} resizeMode="contain" />
        ) : null}
        <ReceiptLines lines={data.lines} fontSize={charW / CHAR_EM} charW={charW} />
        <Text style={styles.barcode}>{`|||| ${sale.receipt_no} ||||`}</Text>
      </View>
      <Text style={styles.note}>{`${data.paperMm}mm paper • as it prints`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', paddingVertical: Spacing.sm },
  paper: {
    backgroundColor: '#fff',
    padding: Spacing.md,
    borderWidth: 1,
    borderColor: Colors.border,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  logo: { width: '70%', height: 60, alignSelf: 'center', marginBottom: 6 },
  barcode: { textAlign: 'center', marginTop: 8, color: '#000', fontWeight: '700', letterSpacing: 1 },
  note: { fontSize: 11, color: Colors.textDisabled, marginTop: 6 },
});
