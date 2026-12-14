export const CLASSIFIER_INPUT_SIZE = 224;

export const OPENING_CLASSES = [
  'down',
  'down_left',
  'down_right',
  'left',
  'none',
  'right',
  'up',
] as const;

export const OVERRIDE_CONFIDENCE = 0.75;
export const STRUCTURE_CONFIDENCE = 0.9;

export const MIN_GLASS_AREA_RATIO = 0.0008;
export const MIN_GLASS_SIDE_PX = 25;
export const MIN_GLASS_FILL_RATIO = 0.45;

export const SIDE_OPENING_TYPES = new Set(['pov', 'povOtk']);
