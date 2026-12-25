import { parentPort, workerData } from 'node:worker_threads';
import libheif from 'libheif-js/wasm-bundle.js';
import sharp from 'sharp';

const { bytes, maxPixels } = workerData;
const { HeifDecoder } = await libheif;
const input = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
const metadata = await sharp(input, { limitInputPixels: maxPixels }).metadata();
if (metadata.format !== 'heif' || metadata.compression !== 'hevc') throw new Error('Expected an HEVC image');

const images = new HeifDecoder().decode(input);
const image = images.find(item => item.is_primary());
if (!image) throw new Error('No primary image');

const width = image.get_width(), height = image.get_height();
if (!width || !height || width * height > maxPixels) throw new Error('Image exceeds the pixel limit');
const { data } = await new Promise((resolve, reject) => {
  image.display({ data: new Uint8ClampedArray(width * height * 4), width, height }, out => {
    if (out) resolve(out);
    else reject(new Error('Could not decode HEIF image'));
  });
});
for (const item of images) item.free();

// libheif applies container rotations and mirrors. Sharp metadata exposes any
// remaining EXIF orientation separately.
let pipeline = sharp(data, { raw: { width, height, channels: 4 }, limitInputPixels: maxPixels });
switch (metadata.orientation) {
  case 2: pipeline = pipeline.flop(); break;
  case 3: pipeline = pipeline.rotate(180); break;
  case 4: pipeline = pipeline.flip(); break;
  case 5: pipeline = pipeline.flip().rotate(90); break;
  case 6: pipeline = pipeline.rotate(90); break;
  case 7: pipeline = pipeline.flop().rotate(90); break;
  case 8: pipeline = pipeline.rotate(270); break;
}
const full = await pipeline.resize({ width: 1600, height: 1600, fit: 'inside', withoutEnlargement: true }).webp({ quality: 84 }).toBuffer();
parentPort.postMessage(full);
