import React, { useEffect, useRef } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet, Linking, Vibration, Platform } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';

const BARCODE_TYPES = ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'code93', 'itf14', 'qr'];

// The same code is accepted again only after it has been out of view this long,
// so holding an item in front of the camera adds it once, not every second.
const SAME_CODE_GAP_MS = 1200;
// Minimum time between any two accepted scans (guards against misreads of neighbouring codes)
const ANY_CODE_GAP_MS = 350;

const VIBRATE_OK = 60;
const VIBRATE_ERROR = Platform.OS === 'android' ? [0, 90, 80, 90] : 400; // iOS ignores patterns' durations

// Full-screen barcode scanner.
// onScanned(code) may return false (or a promise resolving to false) when the code was rejected
// (unknown product, out of stock...), which gives an error vibration instead of the success one.
// The parent decides whether to close it (billing keeps it open for rapid scanning, inventory closes it).
export default function BarcodeScannerModal({ visible, onClose, onScanned, hint }) {
  const [permission, requestPermission] = useCameraPermissions();
  // Every code already handled -> when the camera last saw it. Tracking all of them (not just the
  // last one) matters when several barcodes are in view: the camera alternates between them, and
  // remembering only the last code made each switch look like a new scan, adding items repeatedly.
  const seen = useRef(new Map());
  const lastAcceptedAt = useRef(0);
  const busy = useRef(false);

  // Start fresh each time the scanner opens, so the first scan always counts
  useEffect(() => {
    if (visible) {
      seen.current = new Map();
      lastAcceptedAt.current = 0;
      busy.current = false;
    }
  }, [visible]);

  const handleScan = async ({ data }) => {
    const code = (data || '').trim();
    if (!code) return;
    const now = Date.now();

    // Already handled and still in view (the camera reports it many times per second).
    // It counts again only after being out of view for SAME_CODE_GAP_MS.
    const seenAt = seen.current.get(code);
    if (seenAt !== undefined && now - seenAt < SAME_CODE_GAP_MS) {
      seen.current.set(code, now);
      return;
    }
    // Skipped codes are not remembered, so they are picked up on a later frame
    if (busy.current || now - lastAcceptedAt.current < ANY_CODE_GAP_MS) return;

    busy.current = true;
    seen.current.set(code, now);
    lastAcceptedAt.current = now;
    try {
      const ok = await onScanned(code);
      Vibration.vibrate(ok === false ? VIBRATE_ERROR : VIBRATE_OK);
    } catch (_) {
      Vibration.vibrate(VIBRATE_ERROR);
    } finally {
      busy.current = false;
    }
  };

  const renderPermission = () => {
    // Once "Don't allow" is chosen permanently, the system will not ask again: send them to Settings
    const blocked = !permission.canAskAgain;
    return (
      <View style={styles.center}>
        <Text style={styles.msg}>
          {blocked
            ? 'Camera access is turned off for MariaPOS. Turn on Camera in the app settings to scan barcodes.'
            : 'Camera access is needed to scan barcodes.'}
        </Text>
        <TouchableOpacity
          style={styles.btn}
          onPress={blocked ? () => Linking.openSettings() : requestPermission}
        >
          <Text style={styles.btnText}>{blocked ? 'Open Settings' : 'Allow Camera'}</Text>
        </TouchableOpacity>
      </View>
    );
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Scan Barcode</Text>
          <TouchableOpacity onPress={onClose} hitSlop={12}>
            <Text style={styles.close}>Done</Text>
          </TouchableOpacity>
        </View>

        {!permission ? null : !permission.granted ? renderPermission() : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: BARCODE_TYPES }}
              onBarcodeScanned={visible ? handleScan : undefined}
            />
            <View style={styles.reticle} pointerEvents="none" />
            {hint ? <Text style={styles.hint}>{hint}</Text> : null}
          </View>
        )}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#000' },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    padding: Spacing.lg, backgroundColor: Colors.accent,
  },
  title: { color: Colors.textOnAccent, fontSize: FontSizes.lg, fontWeight: '700' },
  close: { color: Colors.textOnAccent, fontSize: FontSizes.md, fontWeight: '700' },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: Spacing.xl },
  msg: { color: '#fff', fontSize: FontSizes.md, textAlign: 'center', marginBottom: Spacing.lg },
  btn: { backgroundColor: Colors.accent, paddingHorizontal: Spacing.xl, paddingVertical: 12, borderRadius: Radius.md },
  btnText: { color: '#fff', fontWeight: '700' },
  cameraWrap: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  reticle: {
    width: '75%', height: 160, borderWidth: 3, borderColor: Colors.accentLight,
    borderRadius: Radius.md, backgroundColor: 'transparent',
  },
  hint: {
    position: 'absolute', bottom: 40, left: 20, right: 20, textAlign: 'center',
    color: '#fff', backgroundColor: 'rgba(0,0,0,0.6)', padding: Spacing.md,
    borderRadius: Radius.md, overflow: 'hidden',
  },
});
