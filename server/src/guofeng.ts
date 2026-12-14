import fs from 'node:fs';
import path from 'node:path';
import sharp, { OverlayOptions } from 'sharp';
import { ApiGender, GenerateAvatarOptions } from './avatar';
import { createRng, pickWeighted } from './prng';

const CANVAS_SIZE = 512;

type ResolvedGender = 'male' | 'female';
type GuofengCategory = 'bg' | 'character' | 'accessory';

interface WeightedAsset {
  id: string;
  weight: number;
  empty?: boolean;
}

interface CharacterAsset extends WeightedAsset {
  gender: ResolvedGender;
}

const BACKGROUNDS: WeightedAsset[] = [
  { id: 'mist_mountain', weight: 10 },
  { id: 'peach_blossom', weight: 10 },
  { id: 'bamboo_jade', weight: 10 },
  { id: 'golden_moon', weight: 10 },
  { id: 'lotus_pond', weight: 10 },
  { id: 'pine_ink', weight: 10 },
  { id: 'autumn_osmanthus', weight: 10 },
  { id: 'celadon_glaze', weight: 10 },
  { id: 'jiangnan_rain', weight: 10 },
  { id: 'snow_clear_sky', weight: 10 },
  { id: 'summer_lotus_breeze', weight: 10 },
  { id: 'bamboo_wind_shadow', weight: 10 },
  { id: 'crimson_wall_snow', weight: 10 },
  { id: 'twilight_starlight', weight: 10 },
  { id: 'distant_cyan_peaks', weight: 10 },
  { id: 'peach_spring_dawn', weight: 10 },
  { id: 'osmanthus_full_moon', weight: 10 },
  { id: 'red_maple_autumn', weight: 10 },
  { id: 'jade_duckweed_water', weight: 10 },
  { id: 'cloud_sea_fairyland', weight: 10 },
  { id: 'wisteria_morning_dew', weight: 10 },
  { id: 'pine_wind_snow', weight: 10 },
  { id: 'desert_gentle_sand', weight: 10 },
  { id: 'blue_tile_drizzle', weight: 10 },
];

const CHARACTERS: CharacterAsset[] = [
  // Male (20)
  { id: 'xuanqing_swordsman', gender: 'male', weight: 10 },
  { id: 'bamboo_noble', gender: 'male', weight: 10 },
  { id: 'azure_scholar', gender: 'male', weight: 10 },
  { id: 'amber_poet', gender: 'male', weight: 10 },
  { id: 'crimson_swordsman', gender: 'male', weight: 10 },
  { id: 'purple_jade_noble', gender: 'male', weight: 10 },
  { id: 'green_robe_scholar', gender: 'male', weight: 10 },
  { id: 'moonwhite_immortal', gender: 'male', weight: 10 },
  { id: 'martial_youth', gender: 'male', weight: 10 },
  { id: 'warm_brown_noble', gender: 'male', weight: 10 },
  { id: 'pine_ink_scholar', gender: 'male', weight: 10 },
  { id: 'vermilion_official', gender: 'male', weight: 10 },
  { id: 'snow_fur_noble', gender: 'male', weight: 10 },
  { id: 'scarlet_zhuangyuan_youth', gender: 'male', weight: 10 },
  { id: 'ink_bamboo_guqin_scholar', gender: 'male', weight: 10 },
  { id: 'obsidian_gold_swordsman', gender: 'male', weight: 10 },
  { id: 'moonwhite_academy_student', gender: 'male', weight: 10 },
  { id: 'pine_daoist_sage', gender: 'male', weight: 10 },
  { id: 'silver_gray_heir', gender: 'male', weight: 10 },
  { id: 'warm_apricot_scholar', gender: 'male', weight: 10 },
  // Female (20)
  { id: 'lotus_maiden', gender: 'female', weight: 10 },
  { id: 'wisteria_lady', gender: 'female', weight: 10 },
  { id: 'apricot_girl', gender: 'female', weight: 10 },
  { id: 'celadon_lady', gender: 'female', weight: 10 },
  { id: 'ming_crimson_lady', gender: 'female', weight: 10 },
  { id: 'ming_teal_lady', gender: 'female', weight: 10 },
  { id: 'tang_peony_maiden', gender: 'female', weight: 10 },
  { id: 'crimson_heroine', gender: 'female', weight: 10 },
  { id: 'emerald_heroine', gender: 'female', weight: 10 },
  { id: 'moonwhite_daoist_lady', gender: 'female', weight: 10 },
  { id: 'plum_hairpin_lady', gender: 'female', weight: 10 },
  { id: 'song_celadon_lady', gender: 'female', weight: 10 },
  { id: 'feitian_azure_fairy', gender: 'female', weight: 10 },
  { id: 'dunhuang_apricot_lady', gender: 'female', weight: 10 },
  { id: 'snow_fox_maiden', gender: 'female', weight: 10 },
  { id: 'ink_orchid_scholar_lady', gender: 'female', weight: 10 },
  { id: 'emerald_kingfisher_lady', gender: 'female', weight: 10 },
  { id: 'peach_twinbun_girl', gender: 'female', weight: 10 },
  { id: 'indigo_brocade_lady', gender: 'female', weight: 10 },
  { id: 'lavender_jade_lady', gender: 'female', weight: 10 },
];

const ACCESSORIES: WeightedAsset[] = [
  { id: 'plum_branch', weight: 5 },
  { id: 'palace_lantern', weight: 5 },
  { id: 'bamboo_branch', weight: 5 },
  { id: 'ginkgo_branch', weight: 5 },
  { id: 'swallow_seal', weight: 5 },
  { id: 'pine_branch', weight: 5 },
  { id: 'osmanthus_branch', weight: 5 },
  { id: 'ink_orchid_corner', weight: 5 },
  { id: 'paper_kite_corner', weight: 5 },
  { id: 'distant_cranes_corner', weight: 5 },
  { id: 'begonia_branch_corner', weight: 5 },
  { id: 'lotus_dragonfly_corner', weight: 5 },
  { id: 'weeping_willow_corner', weight: 5 },
  { id: 'red_maple_corner', weight: 5 },
  { id: 'wisteria_cluster_corner', weight: 5 },
  { id: 'white_magnolia_corner', weight: 5 },
  { id: 'round_fan_corner', weight: 5 },
  { id: 'cloud_crane_corner', weight: 5 },
  { id: 'ink_scroll_corner', weight: 5 },
  { id: 'gold_plum_seal_corner', weight: 5 },
  { id: 'none', weight: 10, empty: true },
];

export interface GuofengSelection {
  gender: ResolvedGender;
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
  const rng = createRng(`guofeng:v7:${gender}:${id}`);

  const resolvedGender: ResolvedGender =
    gender === 'all' ? (rng() < 0.5 ? 'female' : 'male') : gender;

  const bg = pickWeighted(BACKGROUNDS, rng).id;
  const character = pickWeighted(
    CHARACTERS.filter((item) => item.gender === resolvedGender),
    rng
  ).id;
  const pickedAccessory = pickWeighted(ACCESSORIES, rng);
  const accessory = pickedAccessory.empty ? null : pickedAccessory.id;

  return {
    gender: resolvedGender,
    bg,
    character,
    accessory,
  };
}

/**
 * Deterministically generate a standalone SVG embedding aligned transparent WebP layers.
 * Layer order: bg -> character -> accessory (optional).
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
