import React, { useRef } from 'react';
import { Modal, View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';

// Full-screen barcode scanner. Calls onScanned(code) once per scan, then the parent decides
// whether to close it (billing keeps it open for rapid scanning, inventory closes it).
export default function BarcodeScannerModal({ visible, onClose, onScanned, hint }) {
  const [permission, requestPermission] = useCameraPermissions();
  const lastScan = useRef({ code: '', at: 0 });

  const handleScan = ({ data }) => {
    const now = Date.now();
    // The camera reports the same code many times per second; ignore repeats for 1.5s
    if (data === lastScan.current.code && now - lastScan.current.at < 1500) return;
    lastScan.current = { code: data, at: now };
    onScanned(data);
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <Text style={styles.title}>Scan Barcode</Text>
          <TouchableOpacity onPress={onClose}>
            <Text style={styles.close}>Done</Text>
          </TouchableOpacity>
        </View>

        {!permission ? null : !permission.granted ? (
          <View style={styles.center}>
            <Text style={styles.msg}>Camera access is needed to scan barcodes.</Text>
            <TouchableOpacity style={styles.btn} onPress={requestPermission}>
              <Text style={styles.btnText}>Allow Camera</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.cameraWrap}>
            <CameraView
              style={StyleSheet.absoluteFill}
              facing="back"
              barcodeScannerSettings={{
                barcodeTypes: ['ean13', 'ean8', 'upc_a', 'upc_e', 'code128', 'code39', 'qr'],
              }}
              onBarcodeScanned={handleScan}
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
