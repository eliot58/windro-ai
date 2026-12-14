import {
  DOOR_FURNITURE,
  DOOR_PARAMETERS,
  DOOR_PROFILE,
} from '../constants/entrance-door.constants';
import { OrderItem } from '../recognition.types';
import { isObject } from './guards.utils';

const text = (value: unknown): string =>
  typeof value === 'string'
    ? value.trim()
    : typeof value === 'number'
      ? String(value)
      : '';

export const isEntranceDoor = (item: OrderItem): boolean =>
  String(item.constructionType ?? '').startsWith('Дверь входная');

export function finalizeEntranceDoor(item: OrderItem): OrderItem {
  if (!isEntranceDoor(item)) return item;

  item.profileName = text(item.profileName) || DOOR_PROFILE;
  item.furnitureName = DOOR_FURNITURE;

  const { stvorka } = item;
  if (!isObject(stvorka)) return item;
  stvorka.openType = 'pov';
  delete stvorka.isMoskit;

  const given = Array.isArray(stvorka.parameters)
    ? (stvorka.parameters as unknown[]).filter(isObject)
    : [];
  stvorka.parameters = DOOR_PARAMETERS.map(({ name, fallback }) => ({
    name,
    value:
      text(given.find((entry) => text(entry.name) === name)?.value) || fallback,
  }));
  return item;
}
