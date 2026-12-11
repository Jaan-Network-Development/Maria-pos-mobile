import React, { useEffect, useState } from 'react';
import {
  View, Text, TouchableOpacity, StyleSheet, ScrollView, Alert, Modal, ActivityIndicator, Platform,
} from 'react-native';
import { SafeAreaView, SafeAreaProvider } from 'react-native-safe-area-context';
import { productsApi } from '../services/api';
import { readProductCsv, pickCsvText, shareTemplate, saveTemplateToFolder } from '../utils/productCsv';
import { Colors, FontSizes, Spacing, Radius } from '../theme/colors';
import Icon from './Icon';

const MODES = [
  { key: 'skip', label: 'Skip (keep existing)' },
  { key: 'update', label: 'Update existing' },
];
const STATUS = {
  new: { label: 'New', color: Colors.success },
  update: { label: 'Update', color: Colors.accent },
  skip: { label: 'Skip', color: Colors.textSecondary },
  error: { label: 'Error', color: Colors.danger },
};
const PREVIEW_LIMIT = 50;

// Bulk-add products from a CSV file, with the same columns as the desktop app's import
export default function CsvImportModal({ visible, onClose, onImported }) {
  const [file, setFile] = useState(null); // { name, rows, ignored }
  const [mode, setMode] = useState('skip');
  const [preview, setPreview] = useState(null); // dry-run result
  const [busy, setBusy] = useState(false);
  const [wasVisible, setWasVisible] = useState(visible);

  // Start fresh each time the modal is closed
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (!visible) { setFile(null); setPreview(null); setMode('skip'); }
  }

  // Re-check every row whenever the file or the duplicate rule changes
  useEffect(() => {
    if (!file) return;
    let live = true;
    productsApi.importRows(file.rows, { mode, dryRun: true })
      .then((res) => { if (live) setPreview(res); })
      .catch((e) => Alert.alert('Error', e.message));
    return () => { live = false; };
  }, [file, mode]);

  const run = async (action) => {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      Alert.alert('CSV Import', e.message);
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = () => run(async () => {
    const picked = await pickCsvText();
    if (!picked) return;
    const { rows, ignored } = readProductCsv(picked.text);
    setPreview(null); // the effect fills it in for the new file
    setFile({ name: picked.name, rows, ignored });
  });

  const template = () => {
    const share = () => run(shareTemplate);
    if (Platform.OS !== 'android') { share(); return; }
    Alert.alert('Download Template', 'Save the CSV template to a folder on this phone, or send it (WhatsApp, Drive, email) to open on a computer.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Share', onPress: share },
      {
        text: 'Save to Folder',
        onPress: () => run(async () => {
          const name = await saveTemplateToFolder();
          Alert.alert('Template Saved', `${name} was saved. Fill it in with Excel or Google Sheets, save as CSV, then tap "Choose CSV File".`);
        }),
      },
    ]);
  };

  const doImport = () => run(async () => {
    const res = await productsApi.importRows(file.rows, { mode });
    const lines = [
      res.created ? `${res.created} new product${res.created === 1 ? '' : 's'} added` : null,
      res.updated ? `${res.updated} updated` : null,
      res.skipped ? `${res.skipped} skipped (already exist)` : null,
      res.failed ? `${res.failed} not imported (errors)` : null,
    ].filter(Boolean);
    Alert.alert('Import Finished', lines.join('\n') || 'Nothing was imported.');
    onImported();
  });

  const toImport = preview ? preview.created + preview.updated : 0;
  const shown = preview ? preview.results.slice(0, PREVIEW_LIMIT) : [];

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <SafeAreaProvider>
        <SafeAreaView style={{ flex: 1, backgroundColor: Colors.primary }} edges={['top', 'bottom', 'left', 'right']}>
          <View style={styles.header}>
            <TouchableOpacity onPress={onClose} hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}>
              <Icon name="close" size={26} color={Colors.accent} />
            </TouchableOpacity>
            <Text style={styles.title}>Import Products (CSV)</Text>
            <View style={{ width: 26 }} />
          </View>

          <ScrollView contentContainerStyle={styles.content}>
            <View style={styles.actions}>
              <TouchableOpacity style={[styles.bigBtn, styles.outlineBtn]} onPress={template} disabled={busy}>
                <Icon name="download-outline" size={20} color={Colors.accent} />
                <Text style={styles.outlineText}>Download Template</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.bigBtn, styles.fillBtn]} onPress={chooseFile} disabled={busy}>
                <Icon name="document-attach-outline" size={20} color={Colors.textOnAccent} />
                <Text style={styles.fillText}>{file ? 'Choose Another File' : 'Choose CSV File'}</Text>
              </TouchableOpacity>
            </View>

            {!file && (
              <View style={styles.help}>
                <Text style={styles.helpHead}>How it works</Text>
                <Text style={styles.helpText}>1. Download the template and fill it in (Excel, Google Sheets).</Text>
                <Text style={styles.helpText}>2. Save it as CSV and put it on this phone (Downloads, Drive, WhatsApp).</Text>
                <Text style={styles.helpText}>3. Choose the file, check the preview, then import.</Text>
                <Text style={[styles.helpText, { marginTop: Spacing.sm }]}>
                  Only name and price are required. Files from the MariaPOS desktop app work too.
                  For weighed items set product_type to &quot;unit&quot; and unit to KG, G or L.
                  case_size is pieces per case. Format the barcode column as Text in Excel.
                </Text>
              </View>
            )}

            {file && (
              <>
                <Text style={styles.fileName} numberOfLines={1}>
                  <Icon name="document-text-outline" size={14} color={Colors.textSecondary} /> {file.name} • {file.rows.length} rows
                </Text>
                {file.ignored.length > 0 && (
                  <Text style={styles.note}>Ignored columns: {file.ignored.join(', ')}</Text>
                )}

                <Text style={styles.label}>If the product already exists (same barcode, or same name when there is no barcode)</Text>
                <View style={styles.chips}>
                  {MODES.map((m) => (
                    <TouchableOpacity key={m.key} style={[styles.chip, mode === m.key && styles.chipActive]} onPress={() => setMode(m.key)}>
                      <Text style={[styles.chipText, mode === m.key && styles.chipTextActive]}>{m.label}</Text>
                    </TouchableOpacity>
                  ))}
                </View>

                {!preview ? <ActivityIndicator color={Colors.accent} style={{ marginTop: Spacing.lg }} /> : (
                  <>
                    <View style={styles.counts}>
                      {[['new', preview.created], ['update', preview.updated], ['skip', preview.skipped], ['error', preview.failed]]
                        .filter(([, n]) => n > 0)
                        .map(([key, n]) => (
                          <Text key={key} style={[styles.count, { color: STATUS[key].color }]}>{n} {STATUS[key].label}</Text>
                        ))}
                    </View>
                    <Text style={styles.label}>
                      Preview{preview.results.length > PREVIEW_LIMIT ? ` (first ${PREVIEW_LIMIT} rows)` : ''}
                    </Text>
                    {shown.map((r) => (
                      <View key={r.line} style={styles.row}>
                        <Text style={styles.rowLine}>{r.line}</Text>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.rowName} numberOfLines={1}>{r.name}</Text>
                          {!!r.error && <Text style={styles.rowError}>{r.error}</Text>}
                        </View>
                        <Text style={[styles.badge, { color: STATUS[r.status].color, borderColor: STATUS[r.status].color }]}>
                          {STATUS[r.status].label}
                        </Text>
                      </View>
                    ))}
                    {preview.failed > 0 && (
                      <Text style={styles.note}>Rows with errors are left out. Fix them in the file and import again.</Text>
                    )}
                  </>
                )}
              </>
            )}
          </ScrollView>

          {file && (
            <View style={styles.footer}>
              <TouchableOpacity style={[styles.bigBtn, styles.fillBtn, (!toImport || busy) && { opacity: 0.5 }]}
                onPress={doImport} disabled={!toImport || busy}>
                {busy ? <ActivityIndicator color={Colors.textOnAccent} /> : (
                  <Text style={styles.fillText}>
                    {toImport ? `Import ${toImport} Product${toImport === 1 ? '' : 's'}` : 'Nothing to Import'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: Spacing.lg, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  title: { fontSize: FontSizes.lg, fontWeight: '800', color: Colors.textPrimary },
  content: { padding: Spacing.lg, width: '100%', maxWidth: 640, alignSelf: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  bigBtn: {
    flexGrow: 1, flexBasis: 160, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 6, borderRadius: Radius.md, paddingVertical: 13,
  },
  fillBtn: { backgroundColor: Colors.accent },
  fillText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.md },
  outlineBtn: { borderWidth: 1.5, borderColor: Colors.accent },
  outlineText: { color: Colors.accent, fontWeight: '800', fontSize: FontSizes.md },
  help: { marginTop: Spacing.lg, backgroundColor: Colors.secondary, borderRadius: Radius.md, padding: Spacing.md },
  helpHead: { fontSize: FontSizes.md, fontWeight: '800', color: Colors.textPrimary, marginBottom: Spacing.xs },
  helpText: { fontSize: FontSizes.sm, color: Colors.textSecondary, marginTop: 2 },
  fileName: { marginTop: Spacing.lg, fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  note: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: Spacing.xs },
  label: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textSecondary, marginTop: Spacing.lg, marginBottom: Spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm },
  chip: { borderWidth: 1.5, borderColor: Colors.border, borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 8 },
  chipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  chipText: { fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary },
  chipTextActive: { color: Colors.accent },
  counts: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.md, marginTop: Spacing.lg },
  count: { fontSize: FontSizes.md, fontWeight: '800' },
  row: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  rowLine: { width: 30, fontSize: FontSizes.xs, color: Colors.textDisabled, textAlign: 'right' },
  rowName: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  rowError: { fontSize: FontSizes.xs, color: Colors.danger, marginTop: 2 },
  badge: {
    fontSize: FontSizes.xs, fontWeight: '800', borderWidth: 1, borderRadius: Radius.full,
    paddingHorizontal: Spacing.sm, paddingVertical: 2, overflow: 'hidden',
  },
  footer: { padding: Spacing.md, borderTopWidth: 1, borderTopColor: Colors.border },
});
