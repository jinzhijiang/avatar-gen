import fs from 'node:fs';
import path from 'node:path';
import sharp, { OverlayOptions } from 'sharp';
import { ApiGender, GenerateAvatarOptions } from './avatar';
import { createRng, pickWeighted } from './prng';

const CANVAS_SIZE = 512;

type ResolvedGender = 'male' | 'female';
type GuofengCategory =
  | 'bg'
  | 'face'
  | 'outfit'
  | 'hair_front'
  | 'hair_back'
  | 'accessory';

interface WeightedAsset {
  id: string;
  weight: number;
  empty?: boolean;
}

interface GenderedAsset extends WeightedAsset {
  gender: ResolvedGender;
}

interface HairAsset extends GenderedAsset {
  hasBack?: boolean;
}

const BACKGROUNDS: WeightedAsset[] = [
  { id: 'mist_mountain', weight: 10 },
  { id: 'peach_blossom', weight: 10 },
  { id: 'bamboo_jade', weight: 10 },
  { id: 'golden_moon', weight: 10 },
  { id: 'lotus_pond', weight: 10 },
];

const FACES: GenderedAsset[] = [
  { id: 'f_serene_smile', gender: 'female', weight: 10 },
  { id: 'f_bright_apricot', gender: 'female', weight: 10 },
  { id: 'f_lotus_phoenix', gender: 'female', weight: 10 },
  { id: 'f_plum_elegant', gender: 'female', weight: 10 },
  { id: 'm_warm_scholar', gender: 'male', weight: 10 },
  { id: 'm_cheerful_poet', gender: 'male', weight: 10 },
  { id: 'm_gentle_jade', gender: 'male', weight: 10 },
  { id: 'm_heroic_brow', gender: 'male', weight: 10 },
];

const OUTFITS: GenderedAsset[] = [
  { id: 'f_celadon_beizi', gender: 'female', weight: 10 },
  { id: 'f_apricot_ruqun', gender: 'female', weight: 10 },
  { id: 'f_lotus_hanfu', gender: 'female', weight: 10 },
  { id: 'f_wisteria_robe', gender: 'female', weight: 10 },
  { id: 'f_vermilion_jacket', gender: 'female', weight: 10 },
  { id: 'm_bamboo_robe', gender: 'male', weight: 10 },
  { id: 'm_xuanqing_attire', gender: 'male', weight: 10 },
  { id: 'm_azure_roundcollar', gender: 'male', weight: 10 },
  { id: 'm_amber_scholar', gender: 'male', weight: 10 },
  { id: 'm_jade_duijin', gender: 'male', weight: 10 },
];

const HAIRS: HairAsset[] = [
  { id: 'f_half_up_long', gender: 'female', weight: 10 },
  { id: 'f_twin_loops', gender: 'female', weight: 10 },
  { id: 'f_lotus_buns', gender: 'female', weight: 10 },
  { id: 'f_low_bun', gender: 'female', weight: 10, hasBack: true },
  { id: 'f_cloud_bun', gender: 'female', weight: 10 },
  { id: 'm_jade_crown', gender: 'male', weight: 10 },
  { id: 'm_high_ponytail', gender: 'male', weight: 10, hasBack: true },
  { id: 'm_scholar_cap', gender: 'male', weight: 10, hasBack: true },
  { id: 'm_half_up_flowing', gender: 'male', weight: 10, hasBack: true },
  { id: 'm_ribbon_topknot', gender: 'male', weight: 10, hasBack: true },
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
  gender: ResolvedGender;
  bg: string;
  face: string;
  outfit: string;
  hairFront: string;
  hairBack: string | null;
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

function readAssetBuffer(category: GuofengCategory, name: string): Buffer {
  const key = `${category}/${name}.webp`;
  const cached = bufferCache.get(key);
  if (cached) return cached;
  const filePath = path.join(getAssetDir(), category, `${name}.webp`);
  const buf = fs.readFileSync(filePath);
  bufferCache.set(key, buf);
  return buf;
}

function readAssetDataUri(category: GuofengCategory, name: string): string {
  const key = `${category}/${name}.webp`;
  const cached = base64Cache.get(key);
  if (cached) return cached;
  const uri = `data:image/webp;base64,${readAssetBuffer(category, name).toString('base64')}`;
  base64Cache.set(key, uri);
  return uri;
}

export function selectGuofengLayers(id: string, gender: ApiGender): GuofengSelection {
  const rng = createRng(`guofeng:v4:${gender}:${id}`);

  const resolvedGender: ResolvedGender =
    gender === 'all' ? (rng() < 0.5 ? 'female' : 'male') : gender;

  const bg = pickWeighted(BACKGROUNDS, rng).id;
  const face = pickWeighted(
    FACES.filter((item) => item.gender === resolvedGender),
    rng
  ).id;
  const outfit = pickWeighted(
    OUTFITS.filter((item) => item.gender === resolvedGender),
    rng
  ).id;
  const pickedHair = pickWeighted(
    HAIRS.filter((item) => item.gender === resolvedGender),
    rng
  );
  const pickedAccessory = pickWeighted(ACCESSORIES, rng);
  const accessory = pickedAccessory.empty ? null : pickedAccessory.id;

  return {
    gender: resolvedGender,
    bg,
    face,
    outfit,
    hairFront: pickedHair.id,
    hairBack: pickedHair.hasBack ? pickedHair.id : null,
    accessory,
  };
}

/**
 * Deterministically generate a standalone SVG embedding aligned transparent WebP layers.
 * Layer order: bg -> hair_back (optional) -> face (head+neck) -> outfit (collar over neck) -> hair_front -> accessory (optional).
 */
export function generateGuofengSvg(options: GenerateAvatarOptions): string {
  const { id, gender, width, height } = options;
  const selection = selectGuofengLayers(id, gender);

  const layers: string[] = [
    `<image id="guofeng-bg" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('bg', selection.bg)}" preserveAspectRatio="xMidYMid slice"/>`,
  ];

  if (selection.hairBack) {
    layers.push(
      `<image id="guofeng-hair-back" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('hair_back', selection.hairBack)}" preserveAspectRatio="xMidYMid meet"/>`
    );
  }

  layers.push(
    `<image id="guofeng-face" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('face', selection.face)}" preserveAspectRatio="xMidYMid meet"/>`,
    `<image id="guofeng-outfit" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('outfit', selection.outfit)}" preserveAspectRatio="xMidYMid meet"/>`,
    `<image id="guofeng-hair-front" x="0" y="0" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}" href="${readAssetDataUri('hair_front', selection.hairFront)}" preserveAspectRatio="xMidYMid meet"/>`
  );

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
  const overlays: OverlayOptions[] = [];

  if (selection.hairBack) {
    overlays.push({
      input: readAssetBuffer('hair_back', selection.hairBack),
      blend: 'over',
    });
  }

  overlays.push(
    { input: readAssetBuffer('face', selection.face), blend: 'over' },
    { input: readAssetBuffer('outfit', selection.outfit), blend: 'over' },
    { input: readAssetBuffer('hair_front', selection.hairFront), blend: 'over' }
  );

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
