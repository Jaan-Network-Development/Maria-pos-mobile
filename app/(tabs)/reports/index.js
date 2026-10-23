import React, { useState, useEffect } from 'react';
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity,
  ActivityIndicator, SafeAreaView, Alert, Platform,
} from 'react-native';
import { reportsApi } from '../../../src/services/api';
import { Colors, FontSizes, Spacing, Radius } from '../../../src/theme/colors';
import { StatusBar } from 'expo-status-bar';
import { LineChart, BarChart } from 'react-native-chart-kit';
import { Dimensions } from 'react-native';

const screenWidth = Dimensions.get('window').width;

const RANGES = ['Today', 'This Week', 'This Month', 'Custom'];

function MetricCard({ emoji, label, value, color = Colors.accent, sub }) {
  return (
    <View style={styles.metricCard}>
      <Text style={styles.metricEmoji}>{emoji}</Text>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      <Text style={styles.metricLabel}>{label}</Text>
      {sub && <Text style={styles.metricSub}>{sub}</Text>}
    </View>
  );
}

export default function ReportsScreen() {
  const [range, setRange] = useState('Today');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [topProducts, setTopProducts] = useState([]);

  const fetchReports = async () => {
    setLoading(true);
    try {
      const [daily, top] = await Promise.all([
        reportsApi.daily(range),
        reportsApi.topProducts(),
      ]);
      setData(daily);
      setTopProducts(daily.top_products || top.products || top || []);
    } catch (e) {
      Alert.alert('Error', 'Could not load reports: ' + e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchReports(); }, [range]);

  const chartConfig = {
    backgroundGradientFrom: Colors.primary,
    backgroundGradientTo: Colors.primary,
    color: (opacity = 1) => `rgba(198, 40, 40, ${opacity})`,
    strokeWidth: 2.5,
    barPercentage: 0.6,
    decimalPlaces: 0,
    propsForLabels: { fontSize: 10, fill: Colors.textSecondary },
    propsForBackgroundLines: { stroke: Colors.border },
  };

  const weekLabels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const weekData = data?.weekly_sales || [0, 0, 0, 0, 0, 0, 0];

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar style="dark" />

      <View style={styles.header}>
        <Text style={styles.headerTitle}>📊 Reports</Text>
        <TouchableOpacity onPress={fetchReports}>
          <Text style={{ color: Colors.textOnAccent, fontSize: 18 }}>↻</Text>
        </TouchableOpacity>
      </View>

      {/* Range Selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.rangeScroll} contentContainerStyle={{ paddingHorizontal: Spacing.md, gap: Spacing.sm }}>
        {RANGES.map((r) => (
          <TouchableOpacity
            key={r}
            style={[styles.rangeChip, range === r && styles.rangeChipActive]}
            onPress={() => setRange(r)}
          >
            <Text style={[styles.rangeChipText, range === r && styles.rangeChipTextActive]}>{r}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {loading ? (
        <View style={styles.loadingBox}>
          <ActivityIndicator color={Colors.accent} size="large" />
          <Text style={{ marginTop: Spacing.md, color: Colors.textSecondary }}>Loading reports...</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>

          {/* Metric Cards */}
          <View style={styles.metricsGrid}>
            <MetricCard
              emoji="💰" label="Revenue" color={Colors.accent}
              value={`Rs. ${(data?.total_revenue || 0).toFixed(2)}`}
            />
            <MetricCard
              emoji="🧾" label="Transactions" color={Colors.info}
              value={String(data?.total_transactions || 0)}
            />
            <MetricCard
              emoji="📦" label="Items Sold" color={Colors.success}
              value={String(data?.total_items || 0)}
            />
            <MetricCard
              emoji="💵" label="Avg. Bill" color={Colors.warning}
              value={`Rs. ${(data?.avg_bill || 0).toFixed(2)}`}
            />
          </View>

          {/* Weekly Chart */}
          <View style={styles.chartCard}>
            <Text style={styles.chartTitle}>📈 Weekly Sales (Rs.)</Text>
            <LineChart
              data={{
                labels: weekLabels,
                datasets: [{ data: weekData.length === 7 ? weekData : [0, 0, 0, 0, 0, 0, 0] }],
              }}
              width={screenWidth - Spacing.md * 2 - Spacing.xl * 2}
              height={180}
              chartConfig={chartConfig}
              bezier
              style={styles.chart}
              withDots
              withShadow={false}
              fromZero
            />
          </View>

          {/* Payment Breakdown */}
          {data?.payment_breakdown && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>💳 Payment Methods</Text>
              {Object.entries(data.payment_breakdown).map(([method, amount]) => {
                const pct = data.total_revenue > 0 ? (amount / data.total_revenue) * 100 : 0;
                return (
                  <View key={method} style={styles.payRow}>
                    <Text style={styles.payMethod}>{method}</Text>
                    <View style={styles.payBar}>
                      <View style={[styles.payBarFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.payAmount}>Rs. {parseFloat(amount).toFixed(2)}</Text>
                  </View>
                );
              })}
            </View>
          )}

          {/* Top Products */}
          {topProducts.length > 0 && (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>🏆 Top Products</Text>
              {topProducts.slice(0, 10).map((p, idx) => (
                <View key={p.id || idx} style={styles.topRow}>
                  <View style={[styles.rankBadge, idx < 3 && styles.rankBadgeTop]}>
                    <Text style={[styles.rankText, idx < 3 && styles.rankTextTop]}>#{idx + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.topProductName}>{p.name}</Text>
                    <Text style={styles.topProductSub}>{p.qty_sold || 0} sold</Text>
                  </View>
                  <Text style={styles.topProductRevenue}>Rs. {parseFloat(p.revenue || 0).toFixed(2)}</Text>
                </View>
              ))}
            </View>
          )}

        </ScrollView>
      )}
    </SafeAreaView>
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
  rangeScroll: { marginVertical: Spacing.sm, maxHeight: 44 },
  rangeChip: {
    borderWidth: 1.5, borderColor: Colors.border,
    borderRadius: Radius.full, paddingHorizontal: Spacing.md, paddingVertical: 6,
    backgroundColor: Colors.primary,
  },
  rangeChipActive: { borderColor: Colors.accent, backgroundColor: Colors.accentLight },
  rangeChipText: { fontSize: FontSizes.sm, color: Colors.textSecondary, fontWeight: '600' },
  rangeChipTextActive: { color: Colors.accent },
  loadingBox: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  content: { padding: Spacing.md, paddingBottom: Spacing.xxl },

  metricsGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.sm, marginBottom: Spacing.md },
  metricCard: {
    flex: 1, minWidth: '45%',
    backgroundColor: Colors.primary, borderRadius: Radius.md,
    padding: Spacing.md, alignItems: 'center',
    borderWidth: 1, borderColor: Colors.border,
    elevation: 1, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2,
  },
  metricEmoji: { fontSize: 22, marginBottom: 4 },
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
  payMethod: { width: 60, fontSize: FontSizes.sm, fontWeight: '600', color: Colors.textSecondary },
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
});
