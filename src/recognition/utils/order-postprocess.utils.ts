import { MAX_FEEDBACK_ERRORS } from '../constants/recognition.constants';
import {
  AdditionalItem,
  DocumentBlock,
  DocumentType,
  MosquitoNetMap,
  OrderItem,
} from '../recognition.types';
import { applyMosquitoNet } from './mosquito-net.utils';
import { dropIncompleteSashes } from './sash.utils';
import {
  applyFillParams,
  coerceNumbers,
  decomposeComposite,
  detectComposite,
  fixOpenSides,
  fixSwappedDimensions,
  normalizeFillsInStructure,
  normalizeFurnitureName,
  normalizeImpostStructure,
  normalizeProfileName,
  normalizeSectionFill,
  normalizeStvorkaPositions,
  roundCoordinates,
  stripSmallDoorTransoms,
  validateColors,
} from './order-normalizer.utils';
function normalizeCommon(item: OrderItem): OrderItem {
  dropIncompleteSashes(item);
  if ('profileName' in item) {
    item.profileName = normalizeProfileName(item.profileName);
  }
  if ('furnitureName' in item) {
    item.furnitureName = normalizeFurnitureName(item.furnitureName);
  }
  if ('fill' in item) item.fill = normalizeSectionFill(item.fill, false);
  normalizeFillsInStructure(item);
  return fixSwappedDimensions(validateColors(item));
}

export function postprocessBlockItems(
  rawItems: OrderItem[],
  block: Pick<DocumentBlock, 'blockNumber' | 'documentType' | 'pageText'>,
  mosquitoNets: MosquitoNetMap,
): OrderItem[] {
  const composite = detectComposite(block.pageText, block.blockNumber);
  const isComposite = composite.count > 1;
  let items = structuredClone(rawItems).map(coerceNumbers);

  const { totalWidth } = composite;
  if (
    isComposite &&
    totalWidth &&
    items.some((item) => Number(item.width) > totalWidth * 0.7)
  ) {
    items = items.map((item) => decomposeComposite(item, composite.count));
  }

  const nets =
    block.documentType !== DocumentType.Image && !isComposite
      ? mosquitoNets.get(block.blockNumber)
      : undefined;

  return items.map((item) => {
    stripSmallDoorTransoms(item);
    fixOpenSides(item);
    normalizeImpostStructure(item);
    normalizeStvorkaPositions(item);
    normalizeCommon(item);
    if (nets) applyMosquitoNet(item, nets);
    roundCoordinates(item);
    return applyFillParams(item);
  });
}

export function postprocessPhotoItems(rawItems: OrderItem[]): OrderItem[] {
  return structuredClone(rawItems)
    .map(coerceNumbers)
    .map((item) => {
      fixOpenSides(item);
      normalizeImpostStructure(item);
      normalizeStvorkaPositions(item);
      normalizeCommon(item);

      for (const key of ['width', 'height']) {
        const value: unknown = item[key];
        if (typeof value === 'number' && value >= 30 && value <= 300) {
          item[key] = Math.trunc(value * 10);
        }
      }
      roundCoordinates(item);

      if (typeof item.fill === 'string' && !item.fill.trim()) delete item.fill;
      if (!String(item.colorIn ?? '').trim()) item.colorIn = 'W';
      if (!String(item.colorOut ?? '').trim()) item.colorOut = 'W';
      return applyFillParams(item);
    });
}

export function buildAdditionalItems(raw: unknown): AdditionalItem[] {
  if (!Array.isArray(raw)) return [];
  const positive = (value: unknown) =>
    typeof value === 'number' && value > 0 ? Math.trunc(value) : undefined;
  const color = (value: unknown) =>
    typeof value === 'string' && value.trim() ? value.trim() : undefined;

  const result: AdditionalItem[] = [];
  for (const entry of raw as unknown[]) {
    if (typeof entry !== 'object' || entry === null) continue;
    const fields = entry as Record<string, unknown>;
    const name = typeof fields.name === 'string' ? fields.name.trim() : '';
    if (!name) continue;
    const qu = positive(fields.qu) ?? 1;

    let thick = positive(fields.thick);
    let width = positive(fields.width);
    if (thick !== undefined && width !== undefined && thick < width) {
      [thick, width] = [width, thick];
    }
    const colorIn = color(fields.colorIn);
    const colorOut = color(fields.colorOut);
    result.push({
      name,
      qu,
      ...(thick !== undefined && { thick }),
      ...(width !== undefined && { width }),
      ...(colorIn !== undefined && { colorIn }),
      ...(colorOut !== undefined && { colorOut }),
    });
  }
  return result;
}

export const feedbackPrompt = (basePrompt: string, errors: string[]) =>
  errors.length
    ? `${basePrompt}\n\nПредыдущий ответ не прошёл проверку. Внимательно перечитай изображение и исправь: ${errors.slice(0, MAX_FEEDBACK_ERRORS).join('; ')}`
    : basePrompt;
