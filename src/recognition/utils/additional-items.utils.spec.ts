import JSZip from 'jszip';

import {
  extractAdditionalItemsFromDocx,
  extractAdditionalItemsFromPages,
  getAdditionalItemsPageIndexes,
} from './additional-items.utils';

const cell = (text: string) =>
  `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`;

it('reads a DOCX table following the additional materials heading', async () => {
  const zip = new JSZip();
  zip.file(
    'word/document.xml',
    `<w:document><w:body>
    <w:p><w:r><w:t>Дополнительные изделия и материалы</w:t></w:r></w:p>
    <w:tbl>${row('Наименование', 'Изд№', 'Кол-во', 'Размер,мм', '')}
    ${row('Профиль', '', '1', '1840', '')}
    ${row('Подоконник 150 мм', '', '3', '2000', '')}</w:tbl>
  </w:body></w:document>`,
  );

  const result = await extractAdditionalItemsFromDocx(
    await zip.generateAsync({ type: 'nodebuffer' }),
  );
  expect(result).toEqual([
    { name: 'Профиль', color: '', qu: 1, thick: 1840 },
    { name: 'Подоконник 150 мм', color: '', qu: 3, thick: 2000 },
  ]);
});

it('ignores DOCX additions from sections with a different heading', async () => {
  const zip = new JSZip();
  const otherSectionHeader = Array.from({ length: 20 }, (_, index) =>
    index === 0 ? 'Дополнительная продукция к заказу' : '',
  );
  const otherSectionRow = Array.from({ length: 20 }, (_, index) =>
    index === 0
      ? '1'
      : index === 3
        ? 'Чужой комплектующий'
        : index === 9
          ? '1200'
          : index === 19
            ? '2'
            : '',
  );
  zip.file(
    'word/document.xml',
    `<w:document><w:body>
    <w:tbl>${row(...otherSectionHeader)}
    ${row(...otherSectionRow)}</w:tbl>
  </w:body></w:document>`,
  );

  const result = await extractAdditionalItemsFromDocx(
    await zip.generateAsync({ type: 'nodebuffer' }),
  );

  expect(result).toEqual([]);
});

it('stops PDF text extraction at the next section heading', () => {
  const result = extractAdditionalItemsFromPages([
    `Дополнительные изделия и материалы
      Наименование
      Материал целевого раздела
      W/W/W
      2
      1200
      100,00
      Комплектующие изделий
      Чужой комплектующий
      W/W/W
      3
      1400
      200,00`,
  ]);

  expect(result).toEqual([
    {
      name: 'Материал целевого раздела',
      color: 'W/W/W',
      qu: 2,
      thick: 1200,
    },
  ]);
});

it('selects target-section pages and obvious table continuations only', () => {
  expect(
    getAdditionalItemsPageIndexes([
      'Сведения об изделиях',
      'Дополнительные изделия и материалы',
      'Наименование | Кол-во | Размер, мм | Стоимость\nПродолжение таблицы',
      'Комплектующие изделий\nНаименование | Кол-во | Размер, мм | Стоимость',
      'Другой текст',
    ]),
  ).toEqual([1, 2]);
});

it('uses all pages only when the document has no text layer', () => {
  expect(getAdditionalItemsPageIndexes(['', '  '])).toEqual([0, 1]);
  expect(
    getAdditionalItemsPageIndexes(['Изделия', 'Комплектующие изделий']),
  ).toEqual([]);
});