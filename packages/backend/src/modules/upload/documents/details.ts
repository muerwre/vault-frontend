/** Longest description kept, in characters. */
export const MAX_DESCRIPTION_LENGTH = 4000;
export const MAX_GENRES = 10;
const MAX_GENRE_LENGTH = 64;

const collapse = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * The first `<annotation>` of a FictionBook, read from its source: parsed
 * without kept order, mixed content would come out with its words shuffled.
 */
export const fb2AnnotationOf = (xml: string): string => {
  const inner =
    /<(?:[\w-]+:)?annotation\b[^>]*>([\s\S]*?)<\/(?:[\w-]+:)?annotation>/.exec(
      xml.split(/<\/(?:[\w-]+:)?description>/)[0],
    )?.[1];

  return inner ? htmlToText(inner) : '';
};

const ENTITY = /&(?:#(\d+)|#x([\da-f]+)|(amp|lt|gt|quot|apos|nbsp));/gi;
const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** One pass, so `&amp;lt;` stays the literal `&lt;`. */
const decodeEntities = (text: string): string =>
  text.replace(ENTITY, (whole, decimal, hex, name) => {
    if (name) {
      return NAMED[String(name).toLowerCase()];
    }

    try {
      return String.fromCodePoint(
        Number.parseInt(decimal ?? hex, decimal ? 10 : 16),
      );
    } catch {
      return whole;
    }
  });

/**
 * Plain text of marked-up prose, words in document order: an EPUB's HTML
 * description, or a FictionBook annotation's inner XML.
 */
export const htmlToText = (html: string): string =>
  decodeEntities(
    html
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
      .replace(/<\s*(br|\/p|\/div|\/li|\/v|\/subtitle)\b[^>]*>/gi, '\n')
      .replace(/<[^>]*>/g, ''),
  )
    .split('\n')
    .map(collapse)
    .filter(Boolean)
    .join('\n\n')
    .slice(0, MAX_DESCRIPTION_LENGTH)
    .trim();

/** The first four-digit year in a date, or empty. */
export const yearOf = (...values: string[]): string => {
  for (const value of values) {
    const year = /\b(1[0-9]{3}|20[0-9]{2})\b/.exec(value)?.[1];

    if (year) {
      return year;
    }
  }

  return '';
};

/** A language tag's primary subtag, lower-cased: `ru`, `en`. */
export const languageOf = (value: string): string => {
  const primary = value.trim().toLowerCase().split(/[-_]/)[0];

  return /^[a-z]{2,3}$/.test(primary) ? primary : '';
};

export const uniqueGenres = (genres: string[]): string[] => {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of genres) {
    const genre = collapse(raw).slice(0, MAX_GENRE_LENGTH);
    const key = genre.toLowerCase();

    if (genre && !seen.has(key)) {
      seen.add(key);
      result.push(genre);
    }
  }

  return result.slice(0, MAX_GENRES);
};

/** FictionBook genre codes, as a reader would name them. Unknown codes are kept readable. */
const FB2_GENRES: Record<string, string> = {
  sf: 'Фантастика',
  sf_history: 'Альтернативная история',
  sf_action: 'Боевая фантастика',
  sf_epic: 'Эпическая фантастика',
  sf_heroic: 'Героическая фантастика',
  sf_detective: 'Детективная фантастика',
  sf_cyberpunk: 'Киберпанк',
  sf_space: 'Космическая фантастика',
  sf_social: 'Социальная фантастика',
  sf_horror: 'Ужасы и мистика',
  sf_humor: 'Юмористическая фантастика',
  sf_fantasy: 'Фэнтези',
  sf_postapocalyptic: 'Постапокалипсис',
  sf_etc: 'Фантастика',
  sf_mystic: 'Мистика',
  sf_stimpank: 'Стимпанк',
  sf_litrpg: 'ЛитРПГ',
  city_fantasy: 'Городское фэнтези',
  dragon_fantasy: 'Фэнтези про драконов',
  fairy_fantasy: 'Сказочное фэнтези',
  popadanec: 'Попаданцы',
  hronoopera: 'Хроноопера',
  det_classic: 'Классический детектив',
  det_police: 'Полицейский детектив',
  det_action: 'Боевик',
  det_irony: 'Иронический детектив',
  det_history: 'Исторический детектив',
  det_espionage: 'Шпионский детектив',
  det_crime: 'Криминальный детектив',
  det_political: 'Политический детектив',
  det_maniac: 'Маньяки',
  det_hard: 'Крутой детектив',
  detective: 'Детектив',
  thriller: 'Триллер',
  prose_classic: 'Классическая проза',
  prose_history: 'Историческая проза',
  prose_contemporary: 'Современная проза',
  prose_counter: 'Контркультура',
  prose_rus_classic: 'Русская классика',
  prose_su_classics: 'Советская классика',
  prose_military: 'Военная проза',
  prose: 'Проза',
  love_contemporary: 'Современный любовный роман',
  love_history: 'Исторический любовный роман',
  love_detective: 'Остросюжетный любовный роман',
  love_short: 'Короткий любовный роман',
  love_erotica: 'Эротика',
  love_sf: 'Любовная фантастика',
  love: 'Любовный роман',
  adv_western: 'Вестерн',
  adv_history: 'Исторические приключения',
  adv_indian: 'Приключения про индейцев',
  adv_maritime: 'Морские приключения',
  adv_geo: 'Путешествия и география',
  adv_animal: 'Природа и животные',
  adventure: 'Приключения',
  child_tale: 'Сказка',
  child_verse: 'Детские стихи',
  child_prose: 'Детская проза',
  child_sf: 'Детская фантастика',
  child_det: 'Детский детектив',
  child_adv: 'Детские приключения',
  child_education: 'Детская образовательная литература',
  children: 'Детское',
  poetry: 'Поэзия',
  dramaturgy: 'Драматургия',
  antique_ant: 'Античная литература',
  antique_european: 'Европейская старинная литература',
  antique_russian: 'Древнерусская литература',
  antique_east: 'Древневосточная литература',
  antique_myths: 'Мифы и легенды',
  antique: 'Старинная литература',
  sci_history: 'История',
  sci_psychology: 'Психология',
  sci_culture: 'Культурология',
  sci_religion: 'Религиоведение',
  sci_philosophy: 'Философия',
  sci_politics: 'Политика',
  sci_business: 'Деловая литература',
  sci_juris: 'Юриспруденция',
  sci_linguistic: 'Языкознание',
  sci_medicine: 'Медицина',
  sci_phys: 'Физика',
  sci_math: 'Математика',
  sci_chem: 'Химия',
  sci_biology: 'Биология',
  sci_tech: 'Технические науки',
  sci_popular: 'Научпоп',
  sci_economy: 'Экономика',
  science: 'Научная литература',
  comp_www: 'Интернет',
  comp_programming: 'Программирование',
  comp_hard: 'Компьютерное железо',
  comp_soft: 'Программы',
  comp_db: 'Базы данных',
  comp_osnet: 'ОС и сети',
  computers: 'Компьютеры',
  ref_encyc: 'Энциклопедии',
  ref_dict: 'Словари',
  ref_ref: 'Справочники',
  ref_guide: 'Руководства',
  reference: 'Справочная литература',
  nonf_biography: 'Биографии и мемуары',
  nonf_publicism: 'Публицистика',
  nonf_criticism: 'Критика',
  nonf_military: 'Военная документалистика',
  design: 'Искусство и дизайн',
  nonfiction: 'Документальная литература',
  religion_rel: 'Религия',
  religion_esoterics: 'Эзотерика',
  religion_self: 'Самосовершенствование',
  religion: 'Религия и духовность',
  humor_anecdote: 'Анекдоты',
  humor_prose: 'Юмористическая проза',
  humor_verse: 'Юмористические стихи',
  humor: 'Юмор',
  home_cooking: 'Кулинария',
  home_pets: 'Домашние животные',
  home_crafts: 'Хобби и ремёсла',
  home_entertain: 'Развлечения',
  home_health: 'Здоровье',
  home_garden: 'Сад и огород',
  home_diy: 'Сделай сам',
  home_sport: 'Спорт',
  home_sex: 'Эротика и секс',
  home: 'Дом и семья',
  comics: 'Комиксы',
  military_history: 'Военная история',
  military_weapon: 'Военная техника и оружие',
};

export const fb2GenreName = (code: string): string => {
  const key = code.trim().toLowerCase();

  return FB2_GENRES[key] ?? key.replace(/_/g, ' ');
};

/** Every genre name {@link fb2GenreName} produces, for suggesting while editing. */
export const FB2_GENRE_NAMES: readonly string[] = [
  ...new Set(Object.values(FB2_GENRES)),
];
