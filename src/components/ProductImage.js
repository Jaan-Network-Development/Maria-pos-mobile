import React from 'react';
import { View, Image } from 'react-native';
import { Colors, Radius } from '../theme/colors';
import { productImageUri } from '../utils/productImages';
import Icon from './Icon';

export default function ProductImage({ image, size = 48, style }) {
  const box = [{ width: size, height: size, borderRadius: Radius.sm, backgroundColor: Colors.surfaceMuted }, style];
  if (image) return <Image source={{ uri: productImageUri(image) }} style={box} resizeMode="cover" />;
  return (
    <View style={[box, { alignItems: 'center', justifyContent: 'center' }]}>
      <Icon name="image-outline" size={Math.min(28, size / 2)} color={Colors.textDisabled} />
    </View>
  );
}
