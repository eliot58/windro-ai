import {
  H_STVORKAS,
  OPEN_SIDES,
  OPEN_TYPES,
  SUB_IMPOSTS,
  V_STVORKAS,
} from '../constants/order.constants';
import { Obj, OrderItem } from '../recognition.types';
import { isObject } from './guards.utils';

const objects = (value: unknown): Obj[] =>
  Array.isArray(value) ? (value as unknown[]).filter(isObject) : [];

function isComplete(stvorka: unknown): boolean {
  if (!isObject(stvorka)) return false;
  const { openType, openSide } = stvorka as {
    openType?: unknown;
    openSide?: unknown;
  };
  return (
    typeof openType === 'string' &&
    typeof openSide === 'string' &&
    OPEN_TYPES.has(openType) &&
    openType !== 'gluh' &&
    OPEN_SIDES.has(openSide)
  );
}

function dropFrom(owner: Obj, keys: readonly string[]) {
  for (const key of keys) {
    if (key in owner && !isComplete(owner[key])) delete owner[key];
  }
}

export function dropIncompleteSashes(item: OrderItem): void {
  dropFrom(item, ['stvorka']);
  for (const impost of objects(item.vImposts)) dropFrom(impost, V_STVORKAS);
  for (const impost of objects(item.hImposts)) {
    dropFrom(impost, H_STVORKAS);
    for (const key of SUB_IMPOSTS) {
      for (const sub of objects(impost[key])) dropFrom(sub, V_STVORKAS);
    }
  }
}
