import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';
import { Colors, FontSizes, Spacing } from '../theme/colors';
import Icon from './Icon';

export default function AppHeader({ title, icon, right, showLogo = false }) {
  return (
    <View style={styles.header}>
      <View style={styles.left}>
        {showLogo ? (
          <Image
            source={require('../../assets/logo-mark.png')}
            style={styles.logoMark}
            resizeMode="contain"
          />
        ) : icon ? (
          <View style={styles.iconBadge}>
            <Icon name={icon} size={18} color={Colors.accent} />
          </View>
        ) : null}
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 2,
  },
  left: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
    flex: 1,
  },
  logoMark: {
    width: 30,
    height: 30,
  },
  iconBadge: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.accentLight,
    justifyContent: 'center',
    alignItems: 'center',
  },
  title: {
    fontSize: FontSizes.lg,
    fontWeight: '800',
    color: Colors.textPrimary,
    letterSpacing: -0.2,
  },
  right: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.sm,
  },
});

