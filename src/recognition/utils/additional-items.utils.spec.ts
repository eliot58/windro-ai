import { parseMaterialName } from './additional-items.utils';

describe('parseMaterialName', () => {
  it('drops the article code, color and kit tail', () => {
    expect(
      parseMaterialName(
        '561113/701 REHAU 70 доборный профиль 60 мм (Белый) белый, белый Комплект:Расширитель 60 мм',
      ),
    ).toEqual({
      name: 'REHAU 70 доборный профиль 60 мм',
      colorIn: 'W',
      colorOut: 'W',
    });
  });

  it('keeps a real color and leaves sills without color', () => {
    expect(
      parseMaterialName('732460-01 Соединитель (Дуб) белый, золотой дуб'),
    ).toEqual({ name: 'Соединитель', colorIn: 'W', colorOut: 'золотой дуб' });
    expect(
      parseMaterialName(
        '10107150119 Подоконник Brusbox 150 мм белый (Белый) белый Комплект:Подоконник Brusbox',
      ),
    ).toEqual({ name: 'Подоконник Brusbox 150 мм белый' });
  });
});
