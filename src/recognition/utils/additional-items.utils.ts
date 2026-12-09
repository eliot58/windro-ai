import { XMLParser } from 'fast-xml-parser';
import JSZip from 'jszip';

import {
  COLOR,
  COLUMN_HEADERS,
  COST,
  PAGE_FOOTER,
  PDF_SECTION,
  QUANTITY,
  SIZE_PAIR,
  SIZE_SINGLE,
} from '../constants/additional-items.constants';
import { AdditionalItem, XmlNode } from '../recognition.types';

const toInt = (value: string) => Number(value.replace(/\s/g, ''));

const SECTION_END = new RegExp(
  '^\\s*(?:' +
    [
    'ИТОГО',
    'Работы',
    'Условия',
    'Комплектующие(?:\\s+изделий)?',
    'Комплектация\\s+заказа',
    'Дополнительная\\s+продукция',
    ].join('|') +
    ')(?![\\p{L}\\p{N}_])',
  'imu',
);

const TABLE_HEADER = /наименование|кол\s*-?\s*во/iu;
const TABLE_DETAILS_HEADER = /размер|стоимость/iu;

function sectionEndIndex(text: string): number {
  return SECTION_END.exec(text)?.index ?? -1;
}

function getMaterialsSectionTexts(pageTexts: string[]): string[] {
  const startPage = pageTexts.findIndex((text) => text.includes(PDF_SECTION));
  if (startPage < 0) return [];

  const sections: string[] = [];
  for (let pageIndex = startPage; pageIndex < pageTexts.length; pageIndex++) {
    const text = pageTexts[pageIndex];
    if (
      pageIndex > startPage &&
      text.trim() &&
      !(TABLE_HEADER.test(text) && TABLE_DETAILS_HEADER.test(text)) &&
      sectionEndIndex(text) < 0
    ) {
      break;
    }
    const start =
      pageIndex === startPage
        ? text.indexOf(PDF_SECTION) + PDF_SECTION.length
        : 0;
    const remaining = text.slice(start);
    const end = sectionEndIndex(remaining);
    sections.push(end < 0 ? remaining : remaining.slice(0, end));
    if (end >= 0) break;
  }
  return sections;
}

export function getAdditionalItemsPageIndexes(pageTexts: string[]): number[] {
  if (pageTexts.every((text) => !text.trim())) {
    return pageTexts.map((_, index) => index);
  }

  const startPage = pageTexts.findIndex((text) => text.includes(PDF_SECTION));
  if (startPage < 0) {
    return pageTexts.flatMap((text, index) =>
      text.trim() ? [] : [index],
    );
  }

  const indexes = [startPage];
  const sectionClosed = sectionEndIndex(
    pageTexts[startPage].slice(
      pageTexts[startPage].indexOf(PDF_SECTION) + PDF_SECTION.length,
    ),
  ) >= 0;
  for (
    let pageIndex = startPage + 1;
    !sectionClosed && pageIndex < pageTexts.length;
    pageIndex++
  ) {
    const text = pageTexts[pageIndex];
    if (!text.trim()) {
      indexes.push(pageIndex);
      continue;
    }
    if (sectionEndIndex(text) >= 0) break;
    if (TABLE_HEADER.test(text) && TABLE_DETAILS_HEADER.test(text)) {
      indexes.push(pageIndex);
      continue;
    }
    break;
  }
  return indexes;
}

function buildItem(
  nameLines: string[],
  color: string,
  numberLines: string[],
): AdditionalItem | null {
  const name = nameLines.join(' ').trim();
  if (!name) return null;

  let quantity: string | null = null;
  let size: string | null = null;
  for (const raw of numberLines) {
    const line = raw.trim();
    if (COST.test(line)) continue;
    if (SIZE_PAIR.test(line)) size = line;
    else if (QUANTITY.test(line) && quantity === null) quantity = line;
    else if (SIZE_SINGLE.test(line) && quantity !== null && size === null) {
      size = line;
    }
  }
  if (quantity === null) return null;

  const item: AdditionalItem = { name, color, qu: Number(quantity) };
  const pair = size ? SIZE_PAIR.exec(size) : null;
  if (pair) {
    item.thick = toInt(pair[1]);
    item.width = toInt(pair[2]);
  } else if (size) {
    item.thick = toInt(size);
  }
  return item;
}

function parseTable(text: string): AdditionalItem[] {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(
      (line) =>
        line &&
        !PAGE_FOOTER.test(line) &&
        !COLUMN_HEADERS.has(line) &&
        line !== PDF_SECTION &&
        !(line.startsWith('Изд') && line.length < 10),
    );

  const items: AdditionalItem[] = [];
  let nameLines: string[] = [];
  let numberLines: string[] = [];
  let color = '';
  let collecting = false;

  const flush = () => {
    const item = buildItem(nameLines, color, numberLines);
    if (item) items.push(item);
  };
  const reset = () => {
    nameLines = [];
    numberLines = [];
    color = '';
    collecting = false;
  };

  for (const line of lines) {
    if (collecting) {
      const numeric =
        QUANTITY.test(line) ||
        COST.test(line) ||
        SIZE_PAIR.test(line) ||
        SIZE_SINGLE.test(line);
      if (numeric) {
        numberLines.push(line);
        if (COST.test(line)) {
          flush();
          reset();
        }
        continue;
      }
      if (numberLines.length) flush();
      reset();
    }

    const match = COLOR.exec(line);
    if (match) {
      const namePart = line.slice(0, match.index).trim();
      if (namePart) nameLines.push(namePart);
      color = match[1].trim();
      collecting = true;
      numberLines = [];
    } else {
      nameLines.push(line);
    }
  }
  if (collecting && numberLines.length) flush();
  return items;
}

export function extractAdditionalItemsFromPages(
  pageTexts: string[],
): AdditionalItem[] {
  const sectionTexts = getMaterialsSectionTexts(pageTexts);
  return sectionTexts.length ? parseTable(sectionTexts.join('\n')) : [];
}

const childrenOf = (node: XmlNode, tag: string): XmlNode[] =>
  (node[tag] as XmlNode[] | undefined) ?? [];

const findChild = (nodes: XmlNode[], tag: string) =>
  nodes.find((node) => tag in node);

const attr = (node: XmlNode | undefined, name: string): string | undefined =>
  (node?.[':@'] as Record<string, string> | undefined)?.[`@_${name}`];

function collectText(nodes: XmlNode[]): string {
  let text = '';
  for (const node of nodes) {
    if ('#text' in node) text += String(node['#text']);
    else if ('w:tab' in node) text += '\t';
    else if ('w:br' in node) text += '\n';
    else {
      const tag = Object.keys(node).find((key) => key !== ':@');
      if (tag && Array.isArray(node[tag])) {
        text += collectText(node[tag] as XmlNode[]);
      }
    }
  }
  return text;
}

function cellText(cell: XmlNode): string {
  return childrenOf(cell, 'w:tc')
    .filter((node) => 'w:p' in node)
    .map((paragraph) => collectText(childrenOf(paragraph, 'w:p')))
    .join('\n');
}

function tableRows(table: XmlNode): string[][] {
  const rows: string[][] = [];
  for (const row of childrenOf(table, 'w:tbl').filter((n) => 'w:tr' in n)) {
    const nodes = childrenOf(row, 'w:tr');
    const properties = findChild(nodes, 'w:trPr');
    const gridBefore = properties
      ? findChild(childrenOf(properties, 'w:trPr'), 'w:gridBefore')
      : undefined;
    const cells: string[] = Array<string>(
      Number(attr(gridBefore, 'w:val') ?? 0),
    ).fill('');

    for (const cell of nodes.filter((node) => 'w:tc' in node)) {
      const cellProperties = findChild(childrenOf(cell, 'w:tc'), 'w:tcPr');
      const propertyNodes = cellProperties
        ? childrenOf(cellProperties, 'w:tcPr')
        : [];
      const gridSpan = Number(
        attr(findChild(propertyNodes, 'w:gridSpan'), 'w:val') ?? 1,
      );
      const verticalMerge = findChild(propertyNodes, 'w:vMerge');
      const continues =
        verticalMerge && attr(verticalMerge, 'w:val') !== 'restart';
      const text = continues
        ? (rows[rows.length - 1]?.[cells.length] ?? '')
        : cellText(cell);
      for (let i = 0; i < gridSpan; i++) cells.push(text);
    }
    rows.push(cells);
  }
  return rows;
}

function parseDocxQuantity(raw: string): number | null {
  const match = /^(\d+)(?:[,.]\d+)?$/u.exec(raw.trim().replace(/ /g, ''));
  return match ? Number(match[1]) : null;
}

function parseDocxSize(raw: string): [number | null, number | null] {
  const text = raw
    .trim()
    .replace(/мм\s*$/u, '')
    .trim();
  const pair = SIZE_PAIR.exec(text);
  if (pair) return [toInt(pair[1]), toInt(pair[2])];
  const single = SIZE_SINGLE.exec(text);
  return single ? [toInt(single[1]), null] : [null, null];
}

export async function extractAdditionalItemsFromDocx(
  file: Buffer,
): Promise<AdditionalItem[]> {
  const zip = await JSZip.loadAsync(file);
  const xml = await zip.file('word/document.xml')?.async('string');
  if (!xml) return [];

  const parsed = new XMLParser({
    preserveOrder: true,
    ignoreAttributes: false,
    trimValues: false,
    parseTagValue: false,
  }).parse(xml) as XmlNode[];
  const document = findChild(parsed, 'w:document');
  const body = document
    ? findChild(childrenOf(document, 'w:document'), 'w:body')
    : undefined;
  if (!body) return [];

  const items: AdditionalItem[] = [];
  let pendingMaterialsTable = false;
  for (const node of childrenOf(body, 'w:body')) {
    if ('w:p' in node) {
      const text = collectText(childrenOf(node, 'w:p')).trim();
      if (text.includes(PDF_SECTION)) pendingMaterialsTable = true;
      else if (text) pendingMaterialsTable = false;
      continue;
    }
    if (!pendingMaterialsTable || !('w:tbl' in node)) continue;
    pendingMaterialsTable = false;
    const rows = tableRows(node);
    const header = rows[0] ?? [];
    const nameIndex = header.findIndex((value) => /наименование/iu.test(value));
    const quantityIndex = header.findIndex((value) => /кол\s*-?\s*во/iu.test(value));
    const sizeIndex = header.findIndex((value) => /размер/iu.test(value));
    if (nameIndex < 0 || quantityIndex < 0) continue;
    for (const row of rows.slice(1)) {
      if (sectionEndIndex(row.join(' ')) >= 0) break;
      const name = (row[nameIndex] ?? '').trim();
      const qu = parseDocxQuantity(row[quantityIndex] ?? '');
      if (!name || qu === null || qu <= 0) continue;
      const [thick, width] = parseDocxSize(row[sizeIndex] ?? '');
      const item: AdditionalItem = { name, color: '', qu };
      if (thick !== null) item.thick = thick;
      if (width !== null) item.width = width;
      items.push(item);
    }
  }
  return items;
}
