export type GameMode = 'practice' | 'ipl' | 'worldcup' | 'test' | 'multiplayer';
export type ShotType = 'loft' | 'drive' | 'pull' | 'defense';
export type CameraAngle = 'broadcast' | 'pro' | 'side';

export interface PlayerProfile {
  id: string;
  name: string;
  jerseyNo: number;
  locked: boolean;
  skin: string;
  skinShadow: string;
  hair: string;
  eyeColor: string;
  beardStyle: 'kohli' | 'full' | 'goatee' | 'stubble' | 'light';
  hairStyle: 'pompadour' | 'fade' | 'swept' | 'short';
  faceShape: 'sharp' | 'broad' | 'oval';
  browThickness: number;
  tattoo: boolean;
  role: string;
  defaultBat: string;
  stats: {
    power: number;
    timing: number;
    technique: number;
    speed: number;
  };
}

export interface JerseyKit {
  id: string;
  name: string;
  short: string;
  primary: string;
  secondary: string;
  pants: string;
  helmet: string;
}

export interface BatSpec {
  id: string;
  name: string;
  short: string;
  blade: string;
  grip: string;
  sticker: string;
  powerBonus: number;
  timingBonus: number;
}

export interface OpponentTeam {
  short: string;
  name: string;
  color: string;
}

export interface BowlerProfile {
  name: string;
  type: string;
  speedRange: [number, number];
  spin: boolean;
}

export interface WagonShotRecord {
  angleDeg: number;
  distanceRatio: number; // 0..1
  runs: number;
  isSix: boolean;
  isFour: boolean;
}

export interface MatchHudState {
  mode: GameMode;
  teamShort: string;
  opponentName: string;
  opponentShort: string;
  runs: number;
  wickets: number;
  balls: number;
  maxOvers: number;
  powerplayOvers: number;
  target: number | null;
  innings: number;
  p1Score: number;
  p1Wickets: number;
  freeHit: boolean;
  recentBalls: string[];
  batsmanLabel: string;
  batBrandShort: string;
  batterRuns: number;
  batterBalls: number;
  batterFours: number;
  batterSixes: number;
  commentary: string;
  deliveryLabel: string;
  bowlerStatus: string;
  timingNeedlePct: number;
  wagonShots: WagonShotRecord[];
}

export const PLAYERS: PlayerProfile[] = [
  {
    id: 'kohli',
    name: 'Virat Kohli',
    jerseyNo: 18,
    locked: false,
    skin: '#d89b74',
    skinShadow: '#a66844',
    hair: '#121010',
    eyeColor: '#2d1910',
    beardStyle: 'kohli',
    hairStyle: 'pompadour',
    faceShape: 'sharp',
    browThickness: 11,
    tattoo: true,
    role: 'Star Batter',
    defaultBat: 'mrf',
    stats: { power: 94, timing: 99, technique: 98, speed: 95 },
  },
  {
    id: 'bumrah',
    name: 'Jasprit Bumrah',
    jerseyNo: 93,
    locked: false,
    skin: '#b87c58',
    skinShadow: '#875234',
    hair: '#121212',
    eyeColor: '#24140d',
    beardStyle: 'stubble',
    hairStyle: 'short',
    faceShape: 'oval',
    browThickness: 9,
    tattoo: false,
    role: 'Strike Bowler',
    defaultBat: 'sg',
    stats: { power: 72, timing: 78, technique: 76, speed: 88 },
  },
  {
    id: 'gill',
    name: 'Shubman Gill',
    jerseyNo: 77,
    locked: false,
    skin: '#e0a680',
    skinShadow: '#b37552',
    hair: '#161616',
    eyeColor: '#2f1c12',
    beardStyle: 'light',
    hairStyle: 'swept',
    faceShape: 'oval',
    browThickness: 8,
    tattoo: false,
    role: 'Opener',
    defaultBat: 'ss',
    stats: { power: 86, timing: 91, technique: 90, speed: 90 },
  },
  {
    id: 'pandya',
    name: 'Hardik Pandya',
    jerseyNo: 33,
    locked: false,
    skin: '#b67854',
    skinShadow: '#824f32',
    hair: '#191919',
    eyeColor: '#271710',
    beardStyle: 'goatee',
    hairStyle: 'fade',
    faceShape: 'sharp',
    browThickness: 9,
    tattoo: true,
    role: 'All-Rounder',
    defaultBat: 'sg',
    stats: { power: 95, timing: 84, technique: 81, speed: 89 },
  },
  {
    id: 'dhoni',
    name: 'MS Dhoni',
    jerseyNo: 7,
    locked: true,
    skin: '#c88964',
    skinShadow: '#945b3b',
    hair: '#242222',
    eyeColor: '#25160e',
    beardStyle: 'stubble',
    hairStyle: 'swept',
    faceShape: 'broad',
    browThickness: 9,
    tattoo: false,
    role: 'Finisher / WK',
    defaultBat: 'ss',
    stats: { power: 97, timing: 94, technique: 92, speed: 91 },
  },
  {
    id: 'rohit',
    name: 'Rohit Sharma',
    jerseyNo: 45,
    locked: true,
    skin: '#d3956e',
    skinShadow: '#9e6240',
    hair: '#141414',
    eyeColor: '#2a1810',
    beardStyle: 'full',
    hairStyle: 'short',
    faceShape: 'broad',
    browThickness: 9,
    tattoo: false,
    role: 'Hitman Opener',
    defaultBat: 'gm',
    stats: { power: 98, timing: 96, technique: 93, speed: 84 },
  },
];

export const JERSEYS: JerseyKit[] = [
  { id: 'ind', name: 'India Blue', short: 'IND', primary: '#1357be', secondary: '#f97316', pants: '#0e4599', helmet: '#0b3475' },
  { id: 'test', name: 'Test Whites', short: 'IND', primary: '#f1f5f9', secondary: '#1e3a8a', pants: '#e2e8f0', helmet: '#0f172a' },
  { id: 'mi', name: 'Mumbai Gold', short: 'MI', primary: '#004ba0', secondary: '#fbbf24', pants: '#003b80', helmet: '#002c60' },
  { id: 'csk', name: 'Chennai Yellow', short: 'CSK', primary: '#facc15', secondary: '#1d4ed8', pants: '#eab308', helmet: '#ca8a04' },
  { id: 'rcb', name: 'RCB Red & Black', short: 'RCB', primary: '#b91c1c', secondary: '#111827', pants: '#18181b', helmet: '#7f1d1d' },
];

export const BATS: BatSpec[] = [
  { id: 'mrf', name: 'MRF Genius', short: 'MRF', blade: '#f5dab0', grip: '#b91c1c', sticker: '#b91c1c', powerBonus: 1.12, timingBonus: 0.05 },
  { id: 'sg', name: 'SG Sunny', short: 'SG', blade: '#f3d29b', grip: '#1e293b', sticker: '#dc2626', powerBonus: 1.03, timingBonus: 0.02 },
  { id: 'ss', name: 'SS Ton', short: 'SS', blade: '#efd097', grip: '#0284c7', sticker: '#0369a1', powerBonus: 1.13, timingBonus: 0.03 },
  { id: 'gm', name: 'GM Noir', short: 'GM', blade: '#f6dec0', grip: '#111827', sticker: '#f59e0b', powerBonus: 1.08, timingBonus: 0.04 },
];

export const BATTING_LINEUP = [
  { name: 'Kohli', no: 18 },
  { name: 'Rohit', no: 45 },
  { name: 'Gill', no: 77 },
  { name: 'Surya', no: 63 },
  { name: 'Rahul', no: 1 },
  { name: 'Hardik', no: 33 },
  { name: 'Jadeja', no: 8 },
  { name: 'Axar', no: 20 },
  { name: 'Kuldeep', no: 23 },
  { name: 'Bumrah', no: 93 },
  { name: 'Siraj', no: 73 },
];

export const OPPONENT_TEAMS: Record<'ipl' | 'worldcup' | 'test', OpponentTeam[]> = {
  ipl: [
    { short: 'CSK', name: 'Chennai Kings', color: '#facc15' },
    { short: 'MI', name: 'Mumbai Indians', color: '#004ba0' },
    { short: 'RCB', name: 'Royal Challengers', color: '#b91c1c' },
    { short: 'KKR', name: 'Kolkata Knights', color: '#581c87' },
  ],
  worldcup: [
    { short: 'AUS', name: 'Australia', color: '#eab308' },
    { short: 'ENG', name: 'England', color: '#dc2626' },
    { short: 'SA', name: 'South Africa', color: '#15803d' },
    { short: 'NZ', name: 'New Zealand', color: '#1e293b' },
  ],
  test: [
    { short: 'AUS', name: 'Australia Test', color: '#f8fafc' },
    { short: 'ENG', name: 'England Test', color: '#f8fafc' },
  ],
};

export const BOWLERS: BowlerProfile[] = [
  { name: 'M. Starc', type: 'Left-Arm Fast', speedRange: [139, 152], spin: false },
  { name: 'P. Cummins', type: 'Right-Arm Fast', speedRange: [135, 148], spin: false },
  { name: 'A. Zampa', type: 'Leg Spin', speedRange: [82, 94], spin: true },
  { name: 'N. Lyon', type: 'Off Spin', speedRange: [84, 93], spin: true },
];
