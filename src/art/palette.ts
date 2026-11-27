// ORBIA palette — one source of truth for canvas art and CSS (mirrored in tailwind.config.js).
export const C = {
  ink: '#271f35',
  inkSoft: '#4b4060',
  inkMute: '#7a6f8c',
  cream: '#fbf5ea',
  paper: '#f3ead8',
  sand: '#e6d6b8',
  sandDark: '#cdb791',
  straw: '#e9d39b',
  strawDark: '#c9a964',

  gold: '#f6c445',
  goldLight: '#ffe58f',
  goldDark: '#c98a1c',
  purple: '#7f5ae0',
  purpleLight: '#ab8ff3',
  purpleDark: '#55389f',
  red: '#e4534f',
  redLight: '#f6877a',
  redDark: '#a9343c',
  green: '#5cb45c',
  greenLight: '#92d77c',
  greenDark: '#3a7d47',
  gray: '#8e8a98',
  grayLight: '#bfbbc7',
  grayDark: '#5e5a69',

  blue: '#4b78d6',
  blueDark: '#33529e',
  coral: '#f27b67',
  coralDark: '#c4544a',

  skyTop: '#86b9e6',
  skyMid: '#a9d0ef',
  skyLow: '#d2e7f1',
  skyHorizon: '#f6e3c6',
  sun: '#fff1c2',
  mountainFar: '#a9a4d6',
  mountainFarDark: '#8b86c2',
  mountainNear: '#7d7bb8',
  snow: '#f4f1fb',
  hillFar: '#93c48a',
  hillNear: '#74b066',
  hillDark: '#5b9655',
  grass: '#7fbd5f',
  grassLight: '#9bd06d',
  grassDark: '#5e9c4c',
  grassDeep: '#4b8341',
  wood: '#a96b3c',
  woodLight: '#cf9259',
  woodDark: '#6f4327',
  steel: '#c7cbd6',
  steelLight: '#f1f3f8',
  steelDark: '#7f8496',
  white: '#ffffff',
} as const;

export type ResultKey = 'bullseye' | 'extremely_close' | 'close' | 'far_away' | 'completely_wrong';

export const RESULT_COLORS: Record<ResultKey, { base: string; light: string; dark: string }> = {
  bullseye: { base: C.gold, light: C.goldLight, dark: C.goldDark },
  extremely_close: { base: C.purple, light: C.purpleLight, dark: C.purpleDark },
  close: { base: C.red, light: C.redLight, dark: C.redDark },
  far_away: { base: C.green, light: C.greenLight, dark: C.greenDark },
  completely_wrong: { base: C.gray, light: C.grayLight, dark: C.grayDark },
};

export const RESULT_LABELS: Record<ResultKey, string> = {
  bullseye: 'BULLSEYE!',
  extremely_close: 'EXTREMELY CLOSE!',
  close: 'CLOSE!',
  far_away: 'FAR AWAY!',
  completely_wrong: 'COMPLETELY WRONG!',
};

export const RESULT_NAMES: Record<ResultKey, string> = {
  bullseye: 'Bullseye',
  extremely_close: 'Extremely Close',
  close: 'Close',
  far_away: 'Far Away',
  completely_wrong: 'Completely Wrong',
};

export const RESULT_ORDER: ResultKey[] = ['bullseye', 'extremely_close', 'close', 'far_away', 'completely_wrong'];
