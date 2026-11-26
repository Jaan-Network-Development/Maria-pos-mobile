// Company logo for receipts: pick from the gallery, and convert to ESC/POS raster data.
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Buffer } from 'buffer';
import UPNG from 'upng-js';

const MAX_W = 384; // fits both 58mm (384 dots) and 80mm (576 dots) paper
const MAX_H = 200;
const BAND_ROWS = 100; // send tall images in slices so small printer buffers cope

// Resolves to a base64 PNG sized for receipts, or null if the user cancelled.
export async function pickLogo() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
  if (res.canceled) return null;
  const { uri, width, height } = res.assets[0];
  const scale = Math.min(1, MAX_W / width, MAX_H / height);
  const context = ImageManipulator.manipulate(uri);
  context.resize({ width: Math.max(1, Math.round(width * scale)) });
  const image = await context.renderAsync();
  const out = await image.saveAsync({ format: SaveFormat.PNG, base64: true });
  return out.base64;
}

// Converts the stored PNG to centred ESC/POS "GS v 0" black-and-white raster bytes.
export function logoToEscPos(base64, maxDots) {
  const png = Buffer.from(base64, 'base64');
  const img = UPNG.decode(png.buffer.slice(png.byteOffset, png.byteOffset + png.byteLength));
  const rgba = new Uint8Array(UPNG.toRGBA8(img)[0]);

  const scale = Math.min(1, maxDots / img.width);
  const width = Math.max(1, Math.floor(img.width * scale));
  const height = Math.max(1, Math.floor(img.height * scale));
  const rowBytes = Math.ceil(width / 8);

  const isBlack = (x, y) => {
    const i = (Math.floor(y / scale) * img.width + Math.floor(x / scale)) * 4;
    const a = rgba[i + 3] / 255;
    const lum = 0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2];
    return lum * a + 255 * (1 - a) < 160; // transparent areas count as white paper
  };

  const chunks = [Buffer.from([0x1b, 0x61, 0x01])]; // ESC a 1: centre
  for (let top = 0; top < height; top += BAND_ROWS) {
    const rows = Math.min(BAND_ROWS, height - top);
    const data = Buffer.alloc(rowBytes * rows);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < width; x++) {
        if (isBlack(x, top + y)) data[y * rowBytes + (x >> 3)] |= 0x80 >> (x & 7);
      }
    }
    chunks.push(Buffer.from([0x1d, 0x76, 0x30, 0x00, rowBytes & 0xff, rowBytes >> 8, rows & 0xff, rows >> 8]), data);
  }
  chunks.push(Buffer.from([0x0a, 0x1b, 0x61, 0x00])); // newline, back to left alignment
  return Buffer.concat(chunks);
}
