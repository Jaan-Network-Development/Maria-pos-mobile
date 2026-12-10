// Product photos are kept as files in the app's document folder. Only the file name is stored
// with the product, because the folder's full path can change between app updates.
import { Platform } from 'react-native';
import { Asset } from 'expo-asset';
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';

const FOLDER = 'product-images';
const MAX_SIDE = 600;

const isInline = (value) => value.startsWith('data:'); // used on web, which has no file folder

export function productImageUri(image) {
  if (!image) return null;
  if (isInline(image)) return image;
  return new File(Paths.document, FOLDER, image).uri;
}

// Resolves to the value to store on the product, or null if the user cancelled.
export async function pickProductImage(source = 'library') {
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('Camera access was denied. Allow it in your phone settings.');
  }
  const launch = source === 'camera' ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync;
  const res = await launch({ mediaTypes: ['images'], allowsEditing: true, aspect: [1, 1], quality: 1 });
  if (res.canceled) return null;

  const { uri, width, height } = res.assets[0];
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > MAX_SIDE) {
    context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  }
  const rendered = await context.renderAsync();
  const web = Platform.OS === 'web';
  const out = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: 0.7, base64: web });
  if (web) return `data:image/jpeg;base64,${out.base64}`;

  const folder = new Directory(Paths.document, FOLDER);
  folder.create({ idempotent: true, intermediates: true });
  const name = `p-${Date.now()}.jpg`;
  await new File(out.uri).copy(new File(folder, name));
  return name;
}

// Copies a photo bundled with the app (a require()'d asset) into the product photo folder,
// so it is stored and shown like one the user picked. Resolves to the value to store on the product.
export async function installBundledImage(assetModule, name) {
  const asset = Asset.fromModule(assetModule);
  // In Android release builds, bundled images are app resources: expo-asset gives a bare resource
  // name (e.g. "assets_demoproducts_tea") as localUri and marks it downloaded, which can't be copied
  // as a file. Clearing that makes downloadAsync copy the resource into a real cache file first.
  if (Platform.OS === 'android' && asset.localUri && !asset.localUri.includes(':')) {
    asset.downloaded = false;
    asset.localUri = null;
  }
  await asset.downloadAsync();

  if (Platform.OS === 'web') {
    const blob = await (await fetch(asset.uri)).blob();
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result); // data:image/jpeg;base64,...
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  }

  const folder = new Directory(Paths.document, FOLDER);
  folder.create({ idempotent: true, intermediates: true });
  const dest = new File(folder, name);
  if (dest.exists) dest.delete(); // reloading sample data replaces the old copy
  await new File(asset.localUri || asset.uri).copy(dest);
  return name;
}

export function deleteProductImage(image) {
  if (!image || isInline(image)) return;
  try {
    const file = new File(Paths.document, FOLDER, image);
    if (file.exists) file.delete();
  } catch (e) {
    console.log('Could not delete product image:', e);
  }
}

// For PDF reports, which cannot load local file paths
export async function productImageDataUri(image) {
  if (!image) return null;
  if (isInline(image)) return image;
  try {
    const file = new File(Paths.document, FOLDER, image);
    return file.exists ? `data:image/jpeg;base64,${await file.base64()}` : null;
  } catch (_) {
    return null;
  }
}
