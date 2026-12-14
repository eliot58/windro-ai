import { OrderItem } from '../recognition.types';
import { finalizeEntranceDoor } from './entrance-door.utils';

const door = (overrides: object = {}): OrderItem => ({
  constructionType: 'Дверь входная открывание наружу',
  profileName: 'REHAU двери 60 мм',
  furnitureName: '',
  width: 700,
  height: 2120,
  qu: 1,
  stvorka: { openType: 'povOtk', openSide: 'right', isMoskit: true },
  ...overrides,
});

const values = (item: OrderItem) =>
  (item.stvorka as { parameters: Array<{ value: string }> }).parameters.map(
    (parameter) => parameter.value,
  );

describe('finalizeEntranceDoor', () => {
  it('fills fixed fields and the six parameters in order', () => {
    const item = finalizeEntranceDoor(door());
    expect(item.furnitureName).toBe('Фурнитура Дверная');
    expect(item.stvorka).toMatchObject({ openType: 'pov', openSide: 'right' });
    expect(item.stvorka).not.toHaveProperty('isMoskit');
    expect(values(item)).toEqual([
      'Нажимной гарнитур',
      'Многозапорный с защелкой',
      'Ключ-Ключ',
      'Elementis',
      '2',
      'Не ставить',
    ]);
  });

  it('keeps parameters returned by the model', () => {
    const item = finalizeEntranceDoor(
      door({
        stvorka: {
          openType: 'pov',
          openSide: 'left',
          parameters: [
            { name: 'Доводчик', value: 'Ставить' },
            { name: 'Количество петель', value: '3' },
          ],
        },
      }),
    );
    expect(values(item)).toEqual([
      'Нажимной гарнитур',
      'Многозапорный с защелкой',
      'Ключ-Ключ',
      'Elementis',
      '3',
      'Ставить',
    ]);
  });

  it('asks to choose a profile when none is given', () => {
    expect(finalizeEntranceDoor(door({ profileName: '' })).profileName).toBe(
      'Выберите дверной профиль',
    );
  });

  it('does not invent a sash the model left out', () => {
    const item = finalizeEntranceDoor(door({ stvorka: undefined }));
    expect(item.stvorka).toBeUndefined();
  });

  it('leaves windows alone', () => {
    const window = { constructionType: 'Окно', furnitureName: 'Ворне' };
    expect(finalizeEntranceDoor({ ...window })).toEqual(window);
  });
});
