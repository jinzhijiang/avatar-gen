import fs from 'node:fs';
import path from 'node:path';
import sharp, { OverlayOptions } from 'sharp';
import { ApiGender, GenerateAvatarOptions } from './avatar';
import { createRng, pickWeighted } from './prng';

const CANVAS_SIZE = 512;

interface WeightedAsset {
  id: string;
  weight: number;
  empty?: boolean;
}

interface CharacterAsset extends WeightedAsset {
  gender: 'male' | 'female';
}

const BACKGROUNDS: WeightedAsset[] = [
  { id: 'mist_mountain', weight: 10 },
  { id: 'peach_blossom', weight: 10 },
  { id: 'bamboo_jade', weight: 10 },
  { id: 'golden_moon', weight: 10 },
  { id: 'lotus_pond', weight: 10 },
];

const CHARACTERS: CharacterAsset[] = [
  { id: 'xuanqing_swordsman', gender: 'male', weight: 10 },
  { id: 'bamboo_noble', gender: 'male', weight: 10 },
  { id: 'azure_scholar', gender: 'male', weight: 10 },
  { id: 'amber_poet', gender: 'male', weight: 10 },
  { id: 'lotus_maiden', gender: 'female', weight: 10 },
  { id: 'wisteria_lady', gender: 'female', weight: 10 },
  { id: 'apricot_girl', gender: 'female', weight: 10 },
  { id: 'celadon_lady', gender: 'female', weight: 10 },
];

const ACCESSORIES: WeightedAsset[] = [
  { id: 'plum_branch', weight: 18 },
  { id: 'palace_lantern', weight: 18 },
  { id: 'bamboo_branch', weight: 18 },
  { id: 'ginkgo_branch', weight: 18 },
  { id: 'swallow_seal', weight: 16 },
  { id: 'none', weight: 12, empty: true },
];

export interface GuofengSelection {
  bg: string;
  character: string;
  accessory: string | null;
}

function resolveGuofengAssetDir(): string {
  if (process.env.AVATAR_GUOFENG_DIR) {
    return path.resolve(process.env.AVATAR_GUOFENG_DIR);
  }
  const candidates = [
    path.resolve(__dirname, '../assets/guofeng'),
    path.resolve(process.cwd(), 'assets/guofeng'),
    path.resolve(process.cwd(), 'server/assets/guofeng'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  throw new Error(
    `Cannot locate guofeng assets directory. Tried: ${candidates.join(', ')}`
  );
}

let cachedAssetDir: string | null = null;
const bufferCache = new Map<string, Buffer>();
const base64Cache = new Map<string, string>();

function getAssetDir(): string {
  if (!cachedAssetDir) {
    cachedAssetDir = resolveGuofengAssetDir();
  }
  return cachedAssetDir;
}

function readAssetBuffer(category: 'bg' | 'character' | 'accessory', name: string): Buffer {
  const key = `${category}/${name}.webp`;
  const cached = bufferCache.get(key);
  if (cached) return cached;
  const filePath = path.join(getAssetDir(), category, `${name}.webp`);
  const buf = fs.readFileSync(filePath);
  bufferCache.set(key, buf);
  return buf;
}

function readAssetDataUri(category: 'bg' | 'character' | 'accessory', name: string): string {
  const key = `${category}/${name}.webp`;
  const cached = base64Cache.get(key);
  if (cached) return cached;
  const uri = `data:image/webp;base64,${readAssetBuffer(category, name).toString('base64')}`;
  base64Cache.set(key, uri);
  return uri;
}

export function selectGuofengLayers(id: string, gender: ApiGender): GuofengSelection {
  const rng = createRng(`guofeng:${gender}:${id}`);

  const bg = pickWeighted(BACKGROUNDS, rng).id;
  const charCandidates =
    gender === 'all'
      ? CHARACTERS
      : CHARACTERS.filter((item) => item.gender === gender);
  const character = pickWeighted(charCandidates, rng).id;
  const pickedAccessory = pickWeighted(ACCESSORIES, rng);
  const accessory = pickedAccessory.empty ? null : pickedAccessory.id;

  return { bg, character, accessory };
}

/**
 * Deterministically generate a standalone SVG embedding aligned transparent WebP layers.
 */
export function generateGuofengSvg(options: GenerateAvatarOptions): string {
  const { id, gender, width, height } = options;
  const selection = selectGuofengLayers(id, gender);

  const layers: string[] = [
    `<image id="guofeng-bg" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('bg', selection.bg)}" preserveAspectRatio="xMidYMid slice"/>`,
    `<image id="guofeng-character" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('character', selection.character)}" preserveAspectRatio="xMidYMid meet"/>`,
  ];

  if (selection.accessory) {
    layers.push(
      `<image id="guofeng-accessory" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('accessory', selection.accessory)}" preserveAspectRatio="xMidYMid meet"/>`
    );
  }

  return `<svg width="${width}" height="${height}" viewBox="0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}" xmlns="http://www.w3.org/2000/svg">${layers.join('')}</svg>`;
}

async function renderGuofengRawComposite(options: GenerateAvatarOptions): Promise<{
  data: Buffer;
  width: number;
  height: number;
  channels: 1 | 2 | 3 | 4;
}> {
  const selection = selectGuofengLayers(options.id, options.gender);
  const bgBuf = readAssetBuffer('bg', selection.bg);
  const overlays: OverlayOptions[] = [
    { input: readAssetBuffer('character', selection.character), blend: 'over' },
  ];
  if (selection.accessory) {
    overlays.push({
      input: readAssetBuffer('accessory', selection.accessory),
      blend: 'over',
    });
  }

  // Composite at native 512x512 first so every layer anchor stays pixel-exact before resizing
  const { data, info } = await sharp(bgBuf)
    .ensureAlpha()
    .composite(overlays)
    .raw()
    .toBuffer({ resolveWithObject: true });

  return {
    data,
    width: info.width,
    height: info.height,
    channels: info.channels as 1 | 2 | 3 | 4,
  };
}

export async function renderGuofengPng(options: GenerateAvatarOptions): Promise<Buffer> {
  const composite = await renderGuofengRawComposite(options);
  return sharp(composite.data, {
    raw: {
      width: composite.width,
      height: composite.height,
      channels: composite.channels,
    },
  })
    .resize(options.width, options.height, { fit: 'cover' })
    .png({ compressionLevel: 9 })
    .toBuffer();
}

export async function renderGuofengJpg(
  options: GenerateAvatarOptions,
  quality = 85
): Promise<Buffer> {
  const composite = await renderGuofengRawComposite(options);
  return sharp(composite.data, {
    raw: {
      width: composite.width,
      height: composite.height,
      channels: composite.channels,
    },
  })
    .resize(options.width, options.height, { fit: 'cover' })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality })
    .toBuffer();
}
