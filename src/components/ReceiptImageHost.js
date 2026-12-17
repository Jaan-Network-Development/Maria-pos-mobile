// Draws a Sinhala (rich) receipt as a black-and-white image for Bluetooth thermal printers,
// which only have built-in English characters. Mounted once at the root, underneath every
// screen, so the user never sees it; printerService asks for an image with renderReceiptImage.
import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, PixelRatio, Platform } from 'react-native';
import { captureRef } from 'react-native-view-shot';

const MONO = Platform.select({ ios: 'Courier', default: 'monospace' });
export const CHAR_EM = 0.6; // width of one monospace character, in font sizes

let enqueue = null;

// Resolves with a base64 PNG `dots` pixels wide (384 for 58mm paper, 576 for 80mm)
export function renderReceiptImage(lines, { dots, columns }) {
  if (!enqueue) return Promise.reject(new Error('The receipt could not be drawn. Restart the app and try again.'));
  return new Promise((resolve, reject) => enqueue({ lines, dots, columns, resolve, reject }));
}

// A dashed line across the whole paper ("-----" in the text bill)
function Dashed({ fontSize }) {
  return (
    <View style={[styles.dashes, { marginVertical: fontSize * 0.3 }]}>
      {Array.from({ length: 48 }, (_, i) => <View key={i} style={styles.dash} />)}
    </View>
  );
}

// Also used on screen by ReceiptPreview, so the preview matches the printed bill
export function ReceiptLines({ lines, fontSize, charW }) {
  // No extra Android font padding: the Sinhala font's tall padding pushed text off its line
  const base = {
    fontFamily: MONO, fontSize, lineHeight: Math.round(fontSize * 1.35), color: '#000', includeFontPadding: false,
  };
  return lines.map((l, idx) => {
    if (typeof l === 'string') {
      // Rules are drawn as lines so they always reach both edges of the paper
      if (/^=+$/.test(l)) return <View key={idx} style={[styles.double, { marginVertical: fontSize * 0.3 }]} />;
      if (/^-+$/.test(l)) return <Dashed key={idx} fontSize={fontSize} />;
      if (!l) return <View key={idx} style={{ height: fontSize * 0.5 }} />;
      return <Text key={idx} style={base} numberOfLines={1}>{l}</Text>;
    }
    if (l.t === 'center') {
      return <Text key={idx} style={[base, styles.center, l.bold && styles.bold]}>{l.text}</Text>;
    }
    if (l.t === 'text') return <Text key={idx} style={base}>{l.text}</Text>;
    const size = fontSize * (l.small ? 0.8 : l.big ? 1.2 : 1);
    const lineH = Math.round(size * 1.35);
    // Each row is exactly one line tall and every cell starts at its top, so a label and its
    // amount always print side by side. The label sits in its own View: a Text that stretches
    // with flex is measured too tall on Android, which pushed labels a line below their amounts.
    const cell = [base, { fontSize: size, lineHeight: lineH }, l.bold && styles.bold];
    return (
      <View key={idx} style={[styles.row, { height: lineH }]}>
        {l.cells.map((c, i) => (i === 0
          ? <View key={i} style={styles.first}><Text style={cell} numberOfLines={1}>{c}</Text></View>
          : (
            <Text
              key={i}
              numberOfLines={1}
              style={[cell, styles.num, l.widths?.[i] ? { width: (l.widths[i] + 1) * charW } : null]}
            >
              {c}
            </Text>
          )))}
      </View>
    );
  });
}

export default function ReceiptImageHost() {
  const [job, setJob] = useState(null);
  const queue = useRef([]);
  const viewRef = useRef(null);
  const done = useRef(null); // the job already captured, so a second layout pass is ignored

  useEffect(() => {
    let seq = 0;
    enqueue = (j) => {
      queue.current.push({ ...j, id: ++seq });
      setJob((current) => current || queue.current.shift());
    };
    return () => { enqueue = null; };
  }, []);

  const capture = async () => {
    if (!job || done.current === job.id) return;
    done.current = job.id;
    try {
      await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 30)));
      const base64 = await captureRef(viewRef, { format: 'png', result: 'base64' });
      job.resolve(base64);
    } catch (e) {
      job.reject(e);
    }
    setJob(queue.current.shift() || null);
  };

  if (!job) return null;
  // Sizes are in physical pixels divided by the pixel ratio, so the image comes out `dots` wide
  const ratio = PixelRatio.get();
  const width = job.dots / ratio;
  const charW = width / job.columns;
  const fontSize = charW / CHAR_EM;
  return (
    <View pointerEvents="none" style={styles.host}>
      <View key={job.id} ref={viewRef} collapsable={false} onLayout={capture} style={[styles.paper, { width }]}>
        <ReceiptLines lines={job.lines} fontSize={fontSize} charW={charW} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  host: { position: 'absolute', top: 0, left: 0 },
  paper: { backgroundColor: '#fff' },
  center: { textAlign: 'center' },
  bold: { fontWeight: 'bold' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  dashes: { flexDirection: 'row', justifyContent: 'space-between' },
  dash: { width: '1.2%', height: 2, backgroundColor: '#000' },
  double: { height: 6, borderTopWidth: 2, borderBottomWidth: 2, borderColor: '#000' },
  first: { flex: 1 },
  num: { textAlign: 'right' },
});
