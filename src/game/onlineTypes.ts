import { ShotType } from './types';

export type DeliveryStyle = 'fast' | 'swing' | 'bouncer' | 'yorker' | 'offspin' | 'legspin';

export interface OnlinePlayerInfo {
  clientId: string;
  slot: 1 | 2;
  name: string;
  playerId: string;
  jerseyId: string;
  batId: string;
  connected: boolean;
}

export interface OnlineRoomSnapshot {
  code: string;
  overs: number;
  status: 'waiting' | 'playing' | 'innings_break' | 'finished';
  innings: 1 | 2;
  battingSlot: 1 | 2;
  bowlingSlot: 1 | 2;
  phase: 'AWAITING_BOWL' | 'DELIVERY' | 'POST';
  players: OnlinePlayerInfo[];
  runs: number;
  wickets: number;
  balls: number;
  freeHit: boolean;
  target: number | null;
  p1Score: number;
  p1Wickets: number;
  recentBalls: string[];
}

export interface OnlineDeliveryEvent {
  deliveryId: string;
  style: DeliveryStyle;
  speedKmh: number;
  lengthType: 'yorker' | 'bouncer' | 'good' | 'full';
  bounceZ: number;
  bounceX: number;
  swingX: number;
  spinX: number;
  isWide: boolean;
  isNoBall: boolean;
  travelTime: number;
  label: string;
  bowlerName: string;
}

export interface OnlineOutcomeEvent {
  deliveryId: string;
  shot: ShotType | null;
  hitBall: boolean;
  runsAwarded: number;
  ballTag: string;
  isFour: boolean;
  isSix: boolean;
  isWicket: boolean;
  wicketType: 'BOWLED' | 'CAUGHT' | 'LBW' | null;
  isExtra: boolean;
  extraType: 'WD' | 'NB' | null;
  bannerTitle: string | null;
  bannerSub: string | null;
  commentary: string;
  launchVel: { x: number; y: number; z: number } | null;
  azimDeg: number;
  isSweetSpot: boolean;
  room: OnlineRoomSnapshot;
}

export type ServerToClientMessage =
  | { type: 'room:state'; room: OnlineRoomSnapshot; yourSlot: 1 | 2 }
  | { type: 'match:delivery'; delivery: OnlineDeliveryEvent }
  | { type: 'match:outcome'; outcome: OnlineOutcomeEvent }
  | { type: 'room:error'; message: string }
  | { type: 'room:peer_status'; slot: 1 | 2; connected: boolean };

export type ClientToServerMessage =
  | {
      type: 'room:create';
      clientId: string;
      overs: number;
      playerName: string;
      playerId: string;
      jerseyId: string;
      batId: string;
    }
  | {
      type: 'room:join';
      clientId: string;
      code: string;
      playerName: string;
      playerId: string;
      jerseyId: string;
      batId: string;
    }
  | { type: 'room:sync'; clientId: string; code: string }
  | { type: 'room:start'; clientId: string; code: string }
  | {
      type: 'match:bowl';
      clientId: string;
      code: string;
      style: DeliveryStyle;
      aimX: number; // -0.95..0.95
      aimZ: number; // 0.8..8.2
    }
  | {
      type: 'match:shot';
      clientId: string;
      code: string;
      deliveryId: string;
      shot: ShotType | null;
      timingScore: number;
      joyX: number;
      joyY: number;
    }
  | { type: 'match:next_innings'; clientId: string; code: string }
  | { type: 'match:rematch'; clientId: string; code: string };
