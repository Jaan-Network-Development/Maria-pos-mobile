import React from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '../theme/colors';

// Single icon entry point so screens never use emoji. Names are Ionicons names.
export default function Icon({ name, size = 16, color = Colors.textPrimary, style }) {
  return <Ionicons name={name} size={size} color={color} style={style} />;
}
