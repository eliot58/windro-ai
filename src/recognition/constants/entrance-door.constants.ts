export const DOOR_FURNITURE = 'Фурнитура Дверная';

export const DOOR_PROFILE = 'Выберите дверной профиль';

export const DOOR_PARAMETERS = [
  { name: 'Тип дверной ручки', fallback: 'Нажимной гарнитур' },
  { name: 'Замок', fallback: 'Многозапорный с защелкой' },
  { name: 'Цилиндр', fallback: 'Ключ-Ключ' },
  { name: 'Петли', fallback: 'Elementis' },
  { name: 'Количество петель', fallback: '2' },
  { name: 'Доводчик', fallback: 'Не ставить' },
] as const;
