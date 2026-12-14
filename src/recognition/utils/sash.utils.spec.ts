import { dropIncompleteSashes } from './sash.utils';

describe('dropIncompleteSashes', () => {
  it('removes sashes without a valid type or side everywhere', () => {
    const item = {
      stvorka: { openType: 'pov' },
      vImposts: [
        {
          x: 500,
          leftStvorka: { openType: 'otk', openSide: 'left' },
          rightStvorka: { isMoskit: true },
        },
      ],
      hImposts: [
        {
          y: 700,
          topStvorka: { openType: 'povOtk', openSide: 'up' },
          bottomImposts: [{ x: 300, leftStvorka: {} }],
        },
      ],
    };
    dropIncompleteSashes(item);
    expect(item).toEqual({
      vImposts: [
        { x: 500, leftStvorka: { openType: 'otk', openSide: 'left' } },
      ],
      hImposts: [{ y: 700, bottomImposts: [{ x: 300 }] }],
    });
  });
});
