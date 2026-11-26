import { useWindowDimensions } from 'react-native';

/**
 * Responsive breakpoints for phones and tablets in portrait or landscape.
 * Uses shortestSide >= 600dp (standard Android sw600dp / iPad breakpoint)
 * so landscape phones are not misclassified as tablets.
 */
export function useResponsive() {
  const { width, height } = useWindowDimensions();
  const isLandscape = width > height;
  const shortestSide = Math.min(width, height);
  const isTablet = shortestSide >= 600;
  const isWide = width >= 720;

  return {
    width,
    height,
    isLandscape,
    isTablet,
    isWide,
  };
}

