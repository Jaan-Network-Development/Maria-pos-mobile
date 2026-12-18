import { Tabs } from 'expo-router';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../../src/theme/colors';
import Icon from '../../src/components/Icon';
import { useResponsive } from '../../src/utils/responsive';

function TabIcon({ name, focused, size = 19 }) {
  return (
    <View
      style={{
        minWidth: 44,
        height: 26,
        borderRadius: 13,
        backgroundColor: focused ? Colors.accentLight : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <Icon
        name={focused ? name : `${name}-outline`}
        size={size}
        color={focused ? Colors.accent : Colors.textDisabled}
      />
    </View>
  );
}

export default function TabsLayout() {
  // Android draws the app behind the system navigation bar; lift the tabs above it
  // (large inset with 3-button navigation, small with gestures).
  const { bottom } = useSafeAreaInsets();
  const { isTablet, isLandscape } = useResponsive();
  const useWideTabs = isTablet || isLandscape;
  const barHeight = (isLandscape && !isTablet ? 54 : 66) + bottom;

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: Colors.accent,
        tabBarInactiveTintColor: Colors.textDisabled,
        tabBarLabelPosition: useWideTabs ? 'beside-icon' : 'below-icon',
        tabBarIconStyle: {
          width: 44,
          height: 26,
        },
        tabBarItemStyle: {
          paddingVertical: 4,
        },
        tabBarStyle: {
          backgroundColor: Colors.primary,
          borderTopColor: Colors.border,
          borderTopWidth: 1,
          height: barHeight,
          paddingBottom: (isLandscape && !isTablet ? 4 : 6) + bottom,
          paddingTop: 4,
          elevation: 8,
          shadowColor: '#000',
          shadowOffset: { width: 0, height: -2 },
          shadowOpacity: 0.05,
          shadowRadius: 8,
        },
        tabBarLabelStyle: {
          fontSize: useWideTabs ? 12 : 10,
          fontWeight: '700',
          marginTop: useWideTabs ? 0 : 2,
          marginLeft: useWideTabs ? 6 : 0,
        },
      }}
    >
      <Tabs.Screen
        name="billing/index"
        options={{
          title: 'Billing',
          tabBarIcon: ({ focused }) => <TabIcon name="receipt" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="inventory/index"
        options={{
          title: 'Inventory',
          tabBarIcon: ({ focused }) => <TabIcon name="cube" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="reports/index"
        options={{
          title: 'Reports',
          tabBarIcon: ({ focused }) => <TabIcon name="bar-chart" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="sales/index"
        options={{
          title: 'Sales',
          tabBarIcon: ({ focused }) => <TabIcon name="list" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="expenses/index"
        options={{
          title: 'Expenses',
          tabBarIcon: ({ focused }) => <TabIcon name="wallet" focused={focused} />,
        }}
      />
      <Tabs.Screen
        name="settings/index"
        options={{
          title: 'Settings',
          tabBarIcon: ({ focused }) => <TabIcon name="settings" focused={focused} />,
        }}
      />
    </Tabs>
  );
}
