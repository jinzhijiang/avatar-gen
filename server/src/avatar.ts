import fs from 'node:fs';
import path from 'node:path';
import { Resvg } from '@resvg/resvg-js';
import sharp from 'sharp';
import { layerList } from '../../src/views/AvatarCreator/config/refs';
import { GenderType, LAYER_ID } from '../../src/views/AvatarCreator/interface/avatar.interface';
import { LayerItemConfig } from '../../src/views/AvatarCreator/interface/layer.interface';
import { createRng, pickWeighted } from './prng';

export type ApiGender = 'all' | 'male' | 'female';

export interface GenerateAvatarOptions {
  id: string;
  gender: ApiGender;
  width: number;
  height: number;
}

interface SelectedLayer {
  id: LAYER_ID;
  dir: string;
  layer: LayerItemConfig & { color?: string[] };
}

function resolveResourceDir(): string {
  if (process.env.AVATAR_RESOURCE_DIR) {
    return path.resolve(process.env.AVATAR_RESOURCE_DIR);
  }
  const candidates = [
    path.resolve(__dirname, '../../src/views/AvatarCreator/resource'),
    path.resolve(process.cwd(), 'src/views/AvatarCreator/resource'),
    path.resolve(process.cwd(), '../src/views/AvatarCreator/resource'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(dir)) {
      return dir;
    }
  }
  throw new Error(`Cannot locate AvatarCreator/resource directory. Tried: ${candidates.join(', ')}`);
}

const RESOURCE_DIR = resolveResourceDir();
const svgCache = new Map<string, string>();

function readLayerSvg(dir: string, filename: string): string {
  const key = `${dir}/${filename}.svg`;
  const cached = svgCache.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const filePath = path.join(RESOURCE_DIR, dir, `${filename}.svg`);
  const raw = fs.readFileSync(filePath, 'utf8');
  svgCache.set(key, raw);
  return raw;
}

function toGenderType(gender: ApiGender): GenderType {
  if (gender === 'male') return GenderType.MALE;
  if (gender === 'female') return GenderType.FEMAL;
  return GenderType.UNSET;
}

/**
 * Deterministically generate an avatar SVG string for the given seed & options.
 * Reuses the exact layer configs, zIndex ordering, gender filtering, weights,
 * removeLayers, colorNotSameAs, and colorSameAs rules from AvatarCreator.
 */
export function generateAvatarSvg(options: GenerateAvatarOptions): string {
  const { id, gender, width, height } = options;
  const targetGender = toGenderType(gender);
  const rng = createRng(`${gender}:${id}`);

  const sortedLayers = [...layerList].sort((a, b) => a.zIndex - b.zIndex);

  // 1. Pick weighted random layer per category after gender filtering
  let selected: SelectedLayer[] = sortedLayers
    .map((l) => {
      const candidates = l.layers.filter(
        (item) =>
          targetGender === GenderType.UNSET ||
          item.genderType === targetGender ||
          item.genderType === GenderType.UNSET
      );
      const picked = pickWeighted(candidates, rng);
      return {
        id: l.id,
        dir: l.dir,
        layer: { ...picked },
      };
    })
    .filter(({ layer }) => !layer.empty);

  // 2. Remove layers excluded by selected items (e.g. certain female hairs remove facial hair)
  const removeIdList = selected.reduce<LAYER_ID[]>((res, item) => {
    return item.layer.removeLayers ? res.concat(item.layer.removeLayers) : res;
  }, []);
  selected = selected.filter(({ id: layerId }) => !removeIdList.includes(layerId));

  // 3. Pick colors per layer
  for (const item of selected) {
    const groups = item.layer.avaiableColorGroups;
    if (!groups || groups.length === 0) continue;
    item.layer.color = [...pickWeighted(groups, rng).value];
  }

  // 3.1 Resolve colorNotSameAs conflicts (max 10 retries)
  for (const item of selected) {
    const notSameAs = item.layer.colorNotSameAs;
    const currentColors = item.layer.color;
    if (!notSameAs || notSameAs.length === 0 || !currentColors || currentColors.length === 0) {
      continue;
    }
    for (const conflictId of notSameAs) {
      const target = selected.find((e) => e.id === conflictId);
      if (!target || !target.layer.avaiableColorGroups || target.layer.avaiableColorGroups.length === 0) {
        continue;
      }
      let tried = 0;
      const maxTry = 10;
      while (target.layer.color && target.layer.color[0] === currentColors[0]) {
        tried++;
        if (tried > maxTry) break;
        target.layer.color = [...pickWeighted(target.layer.avaiableColorGroups, rng).value];
      }
    }
  }

  // 3.2 Apply colorSameAs following
  for (const item of selected) {
    if (!item.layer.colorSameAs) continue;
    const target = selected.find((e) => e.id === item.layer.colorSameAs);
    if (target && target.layer.color) {
      item.layer.color = [...target.layer.color];
    }
  }

  // 4. Assemble SVG groups
  const groups: string[] = [];
  for (const { dir, layer } of selected) {
    if (!layer.filename) continue;
    let svgRaw = readLayerSvg(dir, layer.filename);
    const colors = layer.color || [];

    svgRaw = svgRaw.replace(/\{\{color\[(\d+)\]\}\}/g, (_match, idxStr: string) => {
      const idx = parseInt(idxStr, 10);
      return colors[idx] ?? '#000000';
    });

    const inner = svgRaw.replace(/<svg[^>]*>/, '').replace(/<\/svg>/, '');
    groups.push(`<g id="gaoxia-avatar-${dir}">${inner}</g>`);
  }

  return `<svg width="${width}" height="${height}" viewBox="0 0 380 380" fill="none" xmlns="http://www.w3.org/2000/svg">${groups.join('')}</svg>`
    .replace(/(\n|\t|\r)/g, '');
}

export function renderAvatarPng(svg: string): Buffer {
  const resvg = new Resvg(svg);
  const rendered = resvg.render();
  return rendered.asPng();
}

export async function renderAvatarJpg(svg: string, quality = 85): Promise<Buffer> {
  const resvg = new Resvg(svg);
  const rendered = resvg.render();
  return sharp(rendered.pixels, {
    raw: {
      width: rendered.width,
      height: rendered.height,
      channels: 4,
    },
  })
    .flatten({ background: '#ffffff' })
    .jpeg({ quality })
    .toBuffer();
}
