// Global mocks for native modules that have no implementation under Jest.

// In-memory AsyncStorage (official mock from the package)
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock')
);

// In-memory keychain for the PIN and session
jest.mock('expo-secure-store', () => {
  const store = new Map();
  return {
    __store: store,
    getItemAsync: jest.fn(async (k) => (store.has(k) ? store.get(k) : null)),
    setItemAsync: jest.fn(async (k, v) => { store.set(k, String(v)); }),
    deleteItemAsync: jest.fn(async (k) => { store.delete(k); }),
  };
});

// Product photos live on the device file system; tests never need real files
jest.mock('./src/utils/productImages', () => ({
  productImageUri: jest.fn(() => null),
  pickProductImage: jest.fn(async () => null),
  deleteProductImage: jest.fn(),
  installBundledImage: jest.fn(async (_asset, name) => name),
  productImageDataUri: jest.fn(async () => null),
}));
