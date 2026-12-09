import React, { useState, useCallback } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput,
  ActivityIndicator, Alert, Platform, Modal, Switch,
} from 'react-native';
import { createReportPdf, sharePdf, savePdfToFolder } from '../../../src/utils/pdfReport';
import { useFocusEffect } from 'expo-router';
import { reportsApi, settingsApi } from '../../../src/services/api';
import { printerService } from '../../../src/services/printerService';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { localDateKey, money, getCurrency, qtyLabel, expiryInfo, isDistributor } from '../../../src/utils/format';
import { StatusBar } from 'expo-status-bar';
import Screen from '../../../src/components/Screen';
import AppHeader from '../../../src/components/AppHeader';
import { LineChart } from 'react-native-chart-kit';
import Icon from '../../../src/components/Icon';
import { useResponsive } from '../../../src/utils/responsive';

const RANGES = ['Today', 'This Week', 'This Month', 'Custom'];

function MetricCard({ icon, label, value, color = Colors.accent, sub, style }) {
  return (
    <View style={[styles.metricCard, style]}>
      <View style={[styles.metricIconBadge, { backgroundColor: color + '16' }]}>
        <Icon name={icon} size={20} color={color} />
      </View>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {sub && <Text style={styles.metricSub}>{sub}</Text>}
    </View>
  );
}

const rs = (n) => money(n);

const PDF_TYPES = [
  { key: 'full', label: 'Full Report', sub: 'All sales and inventory details', icon: 'documents-outline' },
  { key: 'sales', label: 'Sales Report', sub: 'Every bill, payments, returns, credit', icon: 'receipt-outline' },
  { key: 'inventory', label: 'Inventory Report', sub: 'Every product, stock, expiry, movements', icon: 'cube-outline' },
];

function PdfModal({ range, from, to, onClose }) {
  const [allTime, setAllTime] = useState(true);
  const [busy, setBusy] = useState('');

  const download = async (type) => {
    setBusy(type);
    try {
      const file = await createReportPdf(type, allTime ? { range: 'All Time' } : { range, from, to });
      if (!file) return;
      if (Platform.OS !== 'android') { await sharePdf(file); return; }
      const run = (action) => () => action(file).catch((e) => {
        if (!/cancel/i.test(e.message)) Alert.alert('Could Not Save', e.message);
      });
      Alert.alert('PDF Ready', file.name, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Share', onPress: run(sharePdf) },
        { text: 'Save to Phone', onPress: run(savePdfToFolder) },
      ]);
    } catch (e) {
      Alert.alert('PDF Failed', e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.pdfCard}>
          <Text style={styles.sectionTitle}>Download PDF Report</Text>
          <View style={styles.allTimeRow}>
            <Text style={styles.snapLabel}>
              Sales period: {allTime ? 'All time' : range === 'Custom' ? `${from} to ${to}` : range}
            </Text>
            <Text style={styles.snapLabel}>All time</Text>
            <Switch value={allTime} onValueChange={setAllTime} trackColor={{ true: Colors.accent }} />
          </View>
          {PDF_TYPES.map((t) => (
            <TouchableOpacity key={t.key} style={styles.pdfOption} onPress={() => download(t.key)} disabled={!!busy}>
              <Icon name={t.icon} size={24} color={Colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={styles.topProductName}>{t.label}</Text>
                <Text style={styles.topProductSub}>{t.sub}</Text>
              </View>
              {busy === t.key
                ? <ActivityIndicator color={Colors.accent} />
                : <Icon name="download-outline" size={22} color={Colors.textSecondary} />}
            </TouchableOpacity>
          ))}
          <TouchableOpacity style={{ alignItems: 'center', paddingTop: Spacing.md }} onPress={onClose} disabled={!!busy}>
            <Text style={{ color: Colors.accent, fontWeight: '800', fontSize: FontSizes.md }}>Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

function StockList({ title, items, color, detail }) {
  return (
    <View style={{ marginBottom: Spacing.sm }}>
      <View style={styles.snapRow}>
        <Text style={styles.snapLabel}>{title}</Text>
        <Text style={[styles.snapVal, items.length > 0 && { color }]}>{items.length}</Text>
      </View>
      {items.map((p) => (
        <View key={p.id} style={styles.stockItem}>
          <Text style={styles.stockItemName} numberOfLines={1}>{p.name}</Text>
          <Text style={[styles.stockItemDetail, { color }]}>{detail(p)}</Text>
        </View>
      ))}
    </View>
  );
}

export default function ReportsScreen() {
  const { width, isWide } = useResponsive();
  const chartWidth = Math.min(width, 1000) - Spacing.md * 2 - Spacing.lg * 2;
  const metricStyle = isWide ? { minWidth: width >= 900 ? '18%' : '30%' } : undefined;
  const todayKey = localDateKey(new Date());
  const [range, setRange] = useState('Today');
  const [from, setFrom] = useState(todayKey);
  const [to, setTo] = useState(todayKey);
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [printing, setPrinting] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    try {
      setData(await reportsApi.summary(range, from, to));
    } catch (e) {
      Alert.alert('Report Error', e.message);
    } finally {
      setLoading(false);
    }
  }, [range, from, to]);

  // Custom dates are applied with the Apply button, not on every keystroke
  useFocusEffect(
    useCallback(() => {
      if (range !== 'Custom') fetchReports();
      else if (data === null) fetchReports();
    }, [range]) // eslint-disable-line react-hooks/exhaustive-deps
  );

  const printSummary = async () => {
    if (!data) return;
    setPrinting(true);
    try {
      const store = await settingsApi.get();
      const lines = [
        store.store_name,
        `SALES SUMMARY (${range})`,
        data.period_label,
        '--------------------------------',
        `Revenue      : ${rs(data.total_revenue)}`,
        `Bills        : ${data.total_transactions}`,
        `Items sold   : ${data.total_items}`,
        `Gross profit : ${rs(data.gross_profit)}`,
        '--------------------------------',
        ...Object.entries(data.payment_breakdown).map(([m, a]) => `${m.padEnd(13)}: ${rs(a)}`),
        '', '', '',
      ];
      await printerService.print(lines);
    } catch (e) {
      Alert.alert('Print Failed', e.message);
    } finally {
      setPrinting(false);
    }
  };

  const chartConfig = {
    backgroundGradientFrom: Colors.primary,
    backgroundGradientTo: Colors.primary,
    color: (opacity = 1) => `rgba(155, 14, 23, ${opacity})`,
    strokeWidth: 2.5,
    barPercentage: 0.6,
    decimalPlaces: 0,
    propsForLabels: { fontSize: 10, fill: Colors.textSecondary },
    propsForBackgroundLines: { stroke: Colors.border },
  };

  const series = data?.series;
  const hasSales = (data?.total_transactions || 0) > 0;
  const breakdown = Object.entries(data?.payment_breakdown || {});

  return (
    <Screen>
      <StatusBar style="dark" />

      <AppHeader
        icon="bar-chart-outline"
        title="Reports"
        right={
          <>
            <TouchableOpacity style={styles.pdfBtn} onPress={() => setPdfOpen(true)}>
              <Icon name="download-outline" size={18} color={Colors.textOnAccent} />
              <Text style={styles.pdfBtnText}>PDF</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerActionBtn} onPress={printSummary} disabled={printing || !data}>
              <Icon name="print-outline" size={20} color={Colors.accent} style={{ opacity: printing || !data ? 0.4 : 1 }} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.headerActionBtn} onPress={fetchReports}>
              <Icon name="refresh-outline" size={20} color={Colors.accent} />
            </TouchableOpacity>
          </>
        }
      />

      {/* Range Selector */}
      <View style={styles.rangeBar}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rangeContent}>
          {RANGES.map((r) => (
            <TouchableOpacity
              key={r}
              style={[styles.rangeChip, range === r && styles.rangeChipActive]}
              onPress={() => { setRange(r); }}
            >
              <Text style={[styles.rangeChipText, range === r && styles.rangeChipTextActive]}>{r}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      {range === 'Custom' && (
        <View style={styles.customRow}>
          <TextInput style={styles.dateInput} value={from} onChangeText={setFrom}
            placeholder="From YYYY-MM-DD" placeholderTextColor={Colors.textDisabled} maxLength={10} />
          <Icon name="arrow-forward-outline" size={14} color={Colors.textSecondary} />
          <TextInput style={styles.dateInput} value={to} onChangeText={setTo}
            placeholder="To YYYY-MM-DD" placeholderTextColor={Colors.textDisabled} maxLength={10} />
          <TouchableOpacity style={styles.applyBtn} onPress={fetchReports}>
            <Text style={styles.applyBtnText}>Apply</Text>
          </TouchableOpacity>
        </View>
      )}

      {pdfOpen && <PdfModal range={range} from={from} to={to} onClose={() => setPdfOpen(false)} />}

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={Colors.accent} size="large" />
          <Text style={{ marginTop: Spacing.md, color: Colors.textSecondary }}>Loading reports...</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
          <Text style={styles.periodText}>{data?.period_label}</Text>

          {/* Metric Cards */}
          <View style={styles.metricsGrid}>
            <MetricCard style={metricStyle} icon="cash-outline" label="Revenue" color={Colors.accent} value={rs(data?.total_revenue)} />
            <MetricCard style={metricStyle} icon="receipt-outline" label="Bills" color={Colors.info} value={String(data?.total_transactions || 0)} />
            <MetricCard style={metricStyle} icon="cube-outline" label="Items Sold" color={Colors.success} value={String(data?.total_items || 0)} />
            <MetricCard style={metricStyle} icon="wallet-outline" label="Avg. Bill" color={Colors.warning} value={rs(data?.avg_bill)} />
            <MetricCard style={metricStyle} icon="trending-up-outline" label="Gross Profit" color={Colors.success} value={rs(data?.gross_profit)} />
          </View>

          {!hasSales && (
            <View style={styles.section}>
              <Text style={{ color: Colors.textSecondary, textAlign: 'center' }}>
                No sales in this period yet.
              </Text>
            </View>
          )}

          {/* Sales Chart */}
          {hasSales && series && (
            <View style={styles.chartCard}>
              <Text style={styles.chartTitle}>
                <Icon name="trending-up-outline" size={14} color={Colors.textPrimary} /> Sales by {series.unit === 'hour' ? 'Hour' : 'Day'} ({getCurrency()})
              </Text>
              <LineChart
                data={{ labels: series.labels, datasets: [{ data: series.data.length ? series.data : [0] }] }}
                width={chartWidth}
                height={180}
                chartConfig={chartConfig}
                bezier
                style={styles.chart}
                withDots={series.data.length <= 31}
                withShadow={false}
                fromZero
              />
            </View>
          )}

          <View style={isWide ? styles.twoColRow : undefined}>
            {/* Payment Breakdown */}
            {breakdown.length > 0 && (
              <View style={[styles.section, isWide && { flex: 1 }]}>
                <Text style={styles.sectionTitle}><Icon name="card-outline" size={16} color={Colors.textPrimary} /> Payment Methods</Text>
                {breakdown.map(([method, amount]) => {
                  const pct = data.total_revenue > 0 ? (amount / data.total_revenue) * 100 : 0;
                  return (
                    <View key={method} style={styles.payRow}>
                      <Text style={styles.payMethod} numberOfLines={1}>{method}</Text>
                      <View style={styles.payBar}>
                        <View style={[styles.payBarFill, { width: `${pct}%` }]} />
                      </View>
                      <Text style={styles.payAmount}>{rs(amount)}</Text>
                    </View>
                  );
                })}
              </View>
            )}

            {/* Stock snapshot (current, not period-based) */}
            <View style={[styles.section, isWide && { flex: 1 }]}>
              <Text style={styles.sectionTitle}><Icon name="albums-outline" size={16} color={Colors.textPrimary} /> Right Now</Text>
              <StockList title="Low stock items" color={Colors.warning} items={data?.low_stock_items || []}
                detail={(p) => `${qtyLabel(p, p.stock)} left`} />
              <StockList title="Out of stock items" color={Colors.danger} items={data?.out_of_stock_items || []}
                detail={() => 'Out'} />
              <StockList title="Expired / expiring soon" color={Colors.danger} items={data?.expiring_items || []}
                detail={(p) => expiryInfo(p).label} />
            </View>
          </View>

          {/* Areas (distributors) */}
          {isDistributor() && (data?.area_sales || []).length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}><Icon name="map-outline" size={16} color={Colors.textPrimary} /> Sales by Area</Text>
              {data.area_sales.map((a) => (
                <View key={a.area} style={styles.topRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.topProductName}>{a.area}</Text>
                    <Text style={styles.topProductSub}>{a.bills} bill{a.bills === 1 ? '' : 's'}</Text>
                  </View>
                  <Text style={styles.topProductRevenue}>{rs(a.revenue)}</Text>
                </View>
              ))}
            </View>
          )}
          {isDistributor() && (data?.area_credit || []).length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}><Icon name="time-outline" size={16} color={Colors.textPrimary} /> Credit Owed by Area</Text>
              {data.area_credit.map((a) => (
                <View key={a.area} style={styles.topRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.topProductName}>{a.area}</Text>
                    <Text style={styles.topProductSub}>{a.customers} customer{a.customers === 1 ? '' : 's'} owe money (today's balances)</Text>
                  </View>
                  <Text style={styles.topProductRevenue}>{rs(a.owed)}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Top Products */}
          {(data?.top_products || []).length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}><Icon name="trophy-outline" size={16} color={Colors.textPrimary} /> Top Products</Text>
              {data.top_products.map((p, idx) => (
                <View key={p.id || idx} style={styles.topRow}>
                  <View style={[styles.rankBadge, idx < 3 && styles.rankBadgeTop]}>
                    <Text style={[styles.rankText, idx < 3 && styles.rankTextTop]}>#{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.topProductName}>{p.name}</Text>
                    <Text style={styles.topProductSub}>{qtyLabel(p, p.qty_sold || 0)} sold</Text>
                  </View>
                  <Text style={styles.topProductRevenue}>{rs(p.revenue)}</Text>
                </View>
              ))}
            </View>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.secondary },
  header: {
    backgroundColor: Colors.accent,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    elevation: 4, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.15, shadowRadius: 4,
  },
  headerTitle: { fontSize: FontSizes.lg, fontWeight: '700', color: Colors.textOnAccent },
  rangeBar: { height: 52, justifyContent: 'center' },
  rangeContent: { paddingHorizontal: Spacing.md, gap: Spacing.sm, alignItems: 'center' },
  customRow: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.sm,
    paddingHorizontal: Spacing.md, paddingBottom: Spacing.sm,
  },
  dateInput: {
    flex: 1, backgroundColor: Colors.primary, borderWidth: 1, borderColor: Colors.inputBorder,
    borderRadius: Radius.md, paddingHorizontal: Spacing.sm,
    paddingVertical: Platform.OS === 'ios' ? 10 : 8, fontSize: FontSizes.sm, color: Colors.textPrimary,
  },
  applyBtn: { backgroundColor: Colors.accent, borderRadius: Radius.md, paddingHorizontal: Spacing.md, paddingVertical: 10 },
  applyBtnText: { color: Colors.textOnAccent, fontWeight: '700', fontSize: FontSizes.sm },
  periodText: { textAlign: 'center', color: Colors.textSecondary, fontSize: FontSizes.xs, marginBottom: Spacing.sm },
  noteText: { color: Colors.textSecondary, fontSize: FontSizes.xs, marginTop: Spacing.xs },
  snapRow: {
    flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 9,
    borderBottomWidth: 1, borderBottomColor: Colors.border,
  },
  snapLabel: { fontSize: FontSizes.sm, color: Colors.textSecondary },
  snapVal: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.textPrimary },
  rangeChip: {
    borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6,
    backgroundColor: Colors.primary,
  },
  rangeChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  rangeChipText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  rangeChipTextActive: { color: Colors.accent },
  loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: Spacing.md, paddingBottom: Spacing.xxl, width: '100%', maxWidth: 1000, alignSelf: 'center' },
  twoColRow: { flexDirection: 'row', gap: Spacing.md, alignItems: 'flex-start' },

  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  metricCard: {
    flex: 1, minWidth: '45%',
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
    elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
  },
  headerActionBtn: {
    width: 36,
    height: 36,
    borderRadius: Radius.full,
    backgroundColor: Colors.surfaceMuted,
    justifyContent: 'center',
    alignItems: 'center',
  },
  metricIconBadge: {
    width: 36,
    height: 36,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 6,
  },
  metricValue: { fontSize: FontSizes.xl, fontWeight: '900', textAlign: 'center' },
  metricLabel: { fontSize: FontSizes.xs, color: Colors.textSecondary, fontWeight: '500', marginTop: 2 },
  metricSub: { fontSize: 10, color: Colors.textDisabled, marginTop: 2 },

  chartCard: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.lg, marginBottom: Spacing.md,
    borderWidth: 1, borderColor: Colors.border,
    elevation: 1,
  },
  chartTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },
  chart: { borderRadius: Radius.sm },

  section: {
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.lg, marginBottom: Spacing.md,
    borderWidth: 1, borderColor: Colors.border, elevation: 1,
  },
  sectionTitle: { fontSize: FontSizes.md, fontWeight: '700', color: Colors.textPrimary, marginBottom: Spacing.md },

  payRow: { flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm, gap: Spacing.sm },
  payMethod: { width: 100, fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary },
  payBar: { flex: 1, height: 8, backgroundColor: Colors.secondary, borderRadius: Radius.full, overflow: 'hidden' },
  payBarFill: { height: '100%', backgroundColor: Colors.accent, borderRadius: Radius.full },
  payAmount: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary, minWidth: 80, textAlign: 'right' },

  topRow: {
    flexDirection: 'row', alignItems: 'center',
    paddingVertical: Spacing.sm, borderBottomWidth: 1, borderBottomColor: Colors.border,
    gap: Spacing.sm,
  },
  rankBadge: {
    width: 28, height: 28, borderRadius: 14,
    backgroundColor: Colors.secondary, justifyContent: 'center', alignItems: 'center',
  },
  rankBadgeTop: { backgroundColor: Colors.accentLight },
  rankText: { fontSize: 11, fontWeight: '700', color: Colors.textSecondary },
  rankTextTop: { color: Colors.accent },
  topProductName: { fontSize: FontSizes.sm, fontWeight: '700', color: Colors.textPrimary },
  topProductSub: { fontSize: FontSizes.xs, color: Colors.textSecondary, marginTop: 1 },
  topProductRevenue: { fontSize: FontSizes.sm, fontWeight: '800', color: Colors.accent },

  stockItem: { flexDirection: 'row', justifyContent: 'space-between', gap: Spacing.sm, paddingVertical: 5, paddingLeft: Spacing.sm },
  stockItemName: { flex: 1, fontSize: FontSizes.sm, color: Colors.textPrimary },
  stockItemDetail: { fontSize: FontSizes.sm, fontWeight: '700' },
  pdfBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 4, height: 36, paddingHorizontal: Spacing.md,
    borderRadius: Radius.full, backgroundColor: Colors.accent,
  },
  pdfBtnText: { color: Colors.textOnAccent, fontWeight: '800', fontSize: FontSizes.sm },
  overlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center', padding: Spacing.md },
  pdfCard: { width: '100%', maxWidth: 460, backgroundColor: Colors.primary, borderRadius: Radius.lg, padding: Spacing.lg },
  allTimeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: Spacing.sm, marginBottom: Spacing.sm },
  pdfOption: {
    flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, marginTop: Spacing.sm,
    borderWidth: 1, borderColor: Colors.border, borderRadius: Radius.md,
  },
});
