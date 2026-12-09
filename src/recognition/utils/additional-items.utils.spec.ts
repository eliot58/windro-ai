import JSZip from 'jszip';

import { extractAdditionalItemsFromDocx } from './additional-items.utils';

it('reads a DOCX table following the additional materials heading', async () => {
  const cell = (text: string) => `<w:tc><w:p><w:r><w:t>${text}</w:t></w:r></w:p></w:tc>`;
  const row = (...cells: string[]) => `<w:tr>${cells.map(cell).join('')}</w:tr>`;
  const zip = new JSZip();
  zip.file('word/document.xml', `<w:document><w:body>
    <w:p><w:r><w:t>Дополнительные изделия и материалы</w:t></w:r></w:p>
    <w:tbl>${row('Наименование', 'Изд№', 'Кол-во', 'Размер,мм', '')}
    ${row('Профиль', '', '1', '1840', '')}
    ${row('Подоконник 150 мм', '', '3', '2000', '')}</w:tbl>
  </w:body></w:document>`);

  const result = await extractAdditionalItemsFromDocx(await zip.generateAsync({ type: 'nodebuffer' }));
  expect(result).toEqual([
    { name: 'Профиль', color: '', qu: 1, thick: 1840 },
    { name: 'Подоконник 150 мм', color: '', qu: 3, thick: 2000 },
  ]);
});