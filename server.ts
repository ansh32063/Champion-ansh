import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  ClientToServerMessage,
  DeliveryStyle,
  OnlineDeliveryEvent,
  OnlineOutcomeEvent,
  OnlinePlayerInfo,
  OnlineRoomSnapshot,
  ServerToClientMessage,
} from './src/game/onlineTypes';
import type { ShotType } from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface PlayerConn extends OnlinePlayerInfo {
  ws: WebSocket | null;
  stats: { power: number; timing: number };
  batBonus: { power: number; timing: number };
}

interface ServerRoom {
  code: string;
  overs: number;
  status: 'waiting' | 'playing' | 'innings_break' | 'finished';
  innings: 1 | 2;
  battingSlot: 1 | 2;
  bowlingSlot: 1 | 2;
  phase: 'AWAITING_BOWL' | 'DELIVERY' | 'POST';
  players: PlayerConn[];
  runs: number;
  wickets: number;
  balls: number;
  freeHit: boolean;
  target: number | null;
  p1Score: number;
  p1Wickets: number;
  recentBalls: string[];
  activeDelivery: OnlineDeliveryEvent | null;
  resolvedDeliveryId: string | null;
  safetyTimer: NodeJS.Timeout | null;
  nextBallTimer: NodeJS.Timeout | null;
}

const PLAYER_STATS_MAP: Record<string, { power: number; timing: number }> = {
  kohli: { power: 94, timing: 99 },
  bumrah: { power: 72, timing: 78 },
  gill: { power: 86, timing: 91 },
  pandya: { power: 95, timing: 84 },
  dhoni: { power: 97, timing: 94 },
  rohit: { power: 98, timing: 96 },
};

const BAT_BONUS_MAP: Record<string, { power: number; timing: number }> = {
  mrf: { power: 1.12, timing: 0.05 },
  sg: { power: 1.03, timing: 0.02 },
  ss: { power: 1.13, timing: 0.03 },
  gm: { power: 1.08, timing: 0.04 },
};

const rooms = new Map<string, ServerRoom>();

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? makeRoomCode() : code;
}

function toSnapshot(room: ServerRoom): OnlineRoomSnapshot {
  return {
    code: room.code,
    overs: room.overs,
    status: room.status,
    innings: room.innings,
    battingSlot: room.battingSlot,
    bowlingSlot: room.bowlingSlot,
    phase: room.phase,
    players: room.players.map((p) => ({
      clientId: p.clientId,
      slot: p.slot,
      name: p.name,
      playerId: p.playerId,
      jerseyId: p.jerseyId,
      batId: p.batId,
      connected: p.connected,
    })),
    runs: room.runs,
    wickets: room.wickets,
    balls: room.balls,
    freeHit: room.freeHit,
    target: room.target,
    p1Score: room.p1Score,
    p1Wickets: room.p1Wickets,
    recentBalls: [...room.recentBalls],
  };
}

function sendMsg(ws: WebSocket | null, msg: ServerToClientMessage): void {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(msg));
  }
}

function broadcastRoomState(room: ServerRoom): void {
  const snap = toSnapshot(room);
  for (const p of room.players) {
    sendMsg(p.ws, { type: 'room:state', room: snap, yourSlot: p.slot });
  }
}

function broadcastToRoom(room: ServerRoom, msg: ServerToClientMessage): void {
  for (const p of room.players) {
    sendMsg(p.ws, msg);
  }
}

function clearRoomTimers(room: ServerRoom): void {
  if (room.safetyTimer) {
    clearTimeout(room.safetyTimer);
    room.safetyTimer = null;
  }
  if (room.nextBallTimer) {
    clearTimeout(room.nextBallTimer);
    room.nextBallTimer = null;
  }
}

function resolveAuthoritativeShot(
  room: ServerRoom,
  deliveryId: string,
  shot: ShotType | null,
  timingScore: number,
  joyX: number,
  joyY: number,
): void {
  if (!room.activeDelivery || room.activeDelivery.deliveryId !== deliveryId) return;
  if (room.resolvedDeliveryId === deliveryId) return;
  room.resolvedDeliveryId = deliveryId;
  clearRoomTimers(room);

  const d = room.activeDelivery;
  const batter = room.players.find((p) => p.slot === room.battingSlot) || room.players[0];
  const sweetRadius = 0.11 + (batter.stats.timing / 100) * 0.05 + batter.batBonus.timing;
  const diff = Math.abs(timingScore - 0.5);

  let hitBall = false;
  let runsAwarded = 0;
  let ballTag = '0';
  let isFour = false;
  let isSix = false;
  let isWicket = false;
  let wicketType: 'BOWLED' | 'CAUGHT' | 'LBW' | null = null;
  let isExtra = false;
  let extraType: 'WD' | 'NB' | null = null;
  let bannerTitle: string | null = null;
  let bannerSub: string | null = null;
  let commentary = '';
  let launchVel: { x: number; y: number; z: number } | null = null;
  let azimDeg = 0;
  let isSweetSpot = false;

  const endX = d.bounceX + d.spinX;

  if (!shot) {
    if (d.isWide) {
      isExtra = true;
      extraType = 'WD';
      runsAwarded = 1;
      ballTag = 'WD';
      bannerTitle = 'WIDE BALL!';
      bannerSub = 'Strayed down the tramlines (+1)';
      commentary = 'Wide signaled by the umpire!';
    } else if (Math.abs(endX) < 0.145 && d.lengthType !== 'bouncer') {
      if (room.freeHit || d.isNoBall) {
        ballTag = d.isNoBall ? 'NB' : '0';
        runsAwarded = d.isNoBall ? 1 : 0;
        isExtra = d.isNoBall;
        extraType = d.isNoBall ? 'NB' : null;
        bannerTitle = 'FREE HIT SAVED!';
        bannerSub = 'Hit stumps on a Free Hit — Not Out!';
        commentary = 'Clatters into the stumps, but it is a FREE HIT!';
      } else {
        isWicket = true;
        wicketType = 'BOWLED';
        ballTag = 'W';
        bannerTitle = 'BOWLED!';
        bannerSub = `${d.bowlerName} cleans up the stumps!`;
        commentary = `WICKET! ${d.bowlerName} bowls your friend out!`;
      }
    } else if (Math.abs(endX) < 0.24 && d.lengthType === 'full' && !room.freeHit && !d.isNoBall && Math.random() < 0.48) {
      isWicket = true;
      wicketType = 'LBW';
      ballTag = 'W';
      bannerTitle = 'LBW!';
      bannerSub = 'Plumb in front! Out!';
      commentary = 'Trapped in front of the stumps! LBW!';
    } else if (d.isNoBall) {
      isExtra = true;
      extraType = 'NB';
      runsAwarded = 1;
      ballTag = 'NB';
      bannerTitle = 'NO BALL!';
      bannerSub = 'Free Hit coming up!';
      commentary = 'Overstepped! Free Hit next ball!';
    } else {
      ballTag = '0';
      commentary = 'Left alone safely to the keeper.';
    }
  } else if (diff > 0.36 && shot !== 'defense') {
    if (Math.abs(endX) < 0.15 && d.lengthType !== 'bouncer' && !room.freeHit && !d.isNoBall) {
      isWicket = true;
      wicketType = 'BOWLED';
      ballTag = 'W';
      bannerTitle = 'BOWLED!';
      bannerSub = 'Swung across the line and missed!';
      commentary = 'Clean bowled! Missed it completely!';
    } else if (d.isNoBall) {
      isExtra = true;
      extraType = 'NB';
      runsAwarded = 1;
      ballTag = 'NB';
      bannerTitle = 'NO BALL!';
      bannerSub = 'Missed, but Free Hit next!';
      commentary = 'Beaten, but it was a No Ball!';
    } else if (d.isWide) {
      isExtra = true;
      extraType = 'WD';
      runsAwarded = 1;
      ballTag = 'WD';
      bannerTitle = 'WIDE BALL!';
      bannerSub = 'Out of reach (+1)';
      commentary = 'Wide ball called!';
    } else {
      ballTag = '0';
      commentary = 'Swing and a miss! Dot ball.';
    }
  } else {
    // Contact made!
    hitBall = true;
    const isPerfect = diff <= sweetRadius;
    const isGood = diff <= sweetRadius * 1.65;
    isSweetSpot = isPerfect;

    const powerFactor = (0.78 + (batter.stats.power / 100) * 0.34) * batter.batBonus.power;
    const ppOvers = Math.max(1, Math.floor(room.overs / 3));
    const isPowerplay = room.balls < ppOvers * 6;

    let compat = 1.0;
    if (shot === 'pull' && d.lengthType === 'bouncer') compat = 1.15;
    if (shot === 'pull' && d.lengthType === 'yorker') compat = 0.62;
    if (shot === 'loft' && d.lengthType === 'yorker') compat = 0.72;
    if (shot === 'drive' && (d.lengthType === 'full' || d.lengthType === 'good')) compat = 1.12;

    const joyMag = Math.hypot(joyX, joyY);
    if (joyMag > 0.18) {
      azimDeg = Math.max(-135, Math.min(135, (Math.atan2(joyX, -joyY) * 180) / Math.PI));
    } else if (shot === 'drive') {
      azimDeg = -25 - Math.random() * 35;
    } else if (shot === 'pull') {
      azimDeg = 40 + Math.random() * 45;
    } else {
      azimDeg = (Math.random() - 0.4) * 60;
    }

    let speed = 15;
    let elevDeg = 12;

    if (shot === 'defense') {
      speed = isPerfect ? 7.5 : 4.2;
      elevDeg = 3;
    } else if (shot === 'drive') {
      speed = (isPerfect ? 34.5 : isGood ? 23.5 : 13) * powerFactor * compat;
      elevDeg = isPerfect ? 4 + Math.random() * 5 : isGood ? 7 : 26;
    } else if (shot === 'pull') {
      speed = (isPerfect ? 37 : isGood ? 25 : 15) * powerFactor * compat;
      elevDeg = isPerfect ? 24 + Math.random() * 14 : isGood ? 14 : 48;
    } else {
      speed = (isPerfect ? 39.5 : isGood ? 26 : 16) * powerFactor * compat;
      elevDeg = isPerfect ? 30 + Math.random() * 12 : isGood ? 22 : 55;
    }

    if (!isGood && shot !== 'defense' && !room.freeHit && !d.isNoBall && Math.random() < 0.42) {
      elevDeg = 46;
      speed = 15;
    }
    if (isPowerplay && shot !== 'defense') speed *= 1.05;

    const elevRad = (elevDeg * Math.PI) / 180;
    const azimRad = (azimDeg * Math.PI) / 180;
    const horizSpeed = speed * Math.cos(elevRad);

    launchVel = {
      x: Math.sin(azimRad) * horizSpeed,
      y: speed * Math.sin(elevRad),
      z: -Math.cos(azimRad) * horizSpeed,
    };

    // Predict realistic range/outcome server-side deterministically for instant scoreboard truth
    const g = 15.5;
    const airTime = (2 * launchVel.y) / g;
    const carryDist = horizSpeed * airTime;

    if (elevDeg >= 40 && carryDist > 16 && carryDist < 58 && !room.freeHit && !d.isNoBall && Math.random() < 0.65) {
      isWicket = true;
      wicketType = 'CAUGHT';
      ballTag = 'W';
      bannerTitle = 'CAUGHT!';
      bannerSub = 'High in the air and taken cleanly!';
      commentary = 'Skied it! Fielder settles under it and takes the catch!';
    } else if (carryDist >= 64) {
      isSix = true;
      runsAwarded = 6;
      ballTag = '6';
      bannerTitle = 'SIX!';
      bannerSub = 'Maximum! Out of the stadium!';
      commentary = 'HUGE SIX! Sails over the boundary ropes!';
    } else if (speed >= 26 && elevDeg < 20) {
      isFour = true;
      runsAwarded = 4;
      ballTag = '4';
      bannerTitle = 'FOUR!';
      bannerSub = 'Races across the turf to the boundary!';
      commentary = 'Cracking shot! Pierces the gap for FOUR!';
    } else if (speed >= 18) {
      runsAwarded = carryDist > 42 ? 3 : 2;
      ballTag = String(runsAwarded);
      commentary = `Good running for ${runsAwarded} runs!`;
    } else if (speed >= 9) {
      runsAwarded = 1;
      ballTag = '1';
      commentary = 'Tucked away for a quick single.';
    } else {
      runsAwarded = 0;
      ballTag = '0';
      commentary = 'Solid defense! No run.';
    }

    if (d.isNoBall) {
      runsAwarded += 1;
      ballTag = `NB+${ballTag}`;
      if (isWicket) {
        isWicket = false;
        wicketType = null;
        bannerTitle = 'FREE HIT SAVED!';
        bannerSub = 'No-ball! Not out!';
      }
    }
  }

  // Apply authoritative score update
  if (isExtra) {
    room.runs += runsAwarded;
    room.freeHit = extraType === 'NB';
  } else if (isWicket) {
    room.wickets += 1;
    room.balls += 1;
    room.freeHit = false;
  } else {
    room.runs += runsAwarded;
    room.balls += 1;
    room.freeHit = d.isNoBall;
  }

  room.recentBalls.push(ballTag);
  if (room.recentBalls.length > 8) room.recentBalls.shift();

  // Check innings/match end conditions
  const targetReached = room.target !== null && room.runs >= room.target;
  const allOut = room.wickets >= 10;
  const oversComplete = room.balls >= room.overs * 6;

  if (targetReached || allOut || oversComplete) {
    if (room.innings === 1) {
      room.p1Score = room.runs;
      room.p1Wickets = room.wickets;
      room.target = room.p1Score + 1;
      room.status = 'innings_break';
      room.phase = 'POST';
    } else {
      room.status = 'finished';
      room.phase = 'POST';
    }
  } else {
    room.phase = 'POST';
  }

  const outcome: OnlineOutcomeEvent = {
    deliveryId,
    shot,
    hitBall,
    runsAwarded,
    ballTag,
    isFour,
    isSix,
    isWicket,
    wicketType,
    isExtra,
    extraType,
    bannerTitle,
    bannerSub,
    commentary,
    launchVel,
    azimDeg,
    isSweetSpot,
    room: toSnapshot(room),
  };

  broadcastToRoom(room, { type: 'match:outcome', outcome });

  if (room.status === 'playing') {
    room.nextBallTimer = setTimeout(() => {
      if (room.status === 'playing') {
        room.phase = 'AWAITING_BOWL';
        broadcastRoomState(room);
      }
    }, 2400);
  }
}

async function startServer() {
  const app = express();
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    let attachedRoomCode: string | null = null;
    let attachedClientId: string | null = null;

    ws.on('message', (raw) => {
      let msg: ClientToServerMessage;
      try {
        msg = JSON.parse(String(raw)) as ClientToServerMessage;
      } catch {
        return;
      }

      if (msg.type === 'room:create') {
        const code = makeRoomCode();
        const player: PlayerConn = {
          clientId: msg.clientId,
          slot: 1,
          name: msg.playerName || 'Player 1',
          playerId: msg.playerId || 'kohli',
          jerseyId: msg.jerseyId || 'ind',
          batId: msg.batId || 'mrf',
          connected: true,
          ws,
          stats: PLAYER_STATS_MAP[msg.playerId] || { power: 90, timing: 92 },
          batBonus: BAT_BONUS_MAP[msg.batId] || { power: 1.08, timing: 0.04 },
        };
        const room: ServerRoom = {
          code,
          overs: Math.max(1, Math.min(20, msg.overs || 5)),
          status: 'waiting',
          innings: 1,
          battingSlot: 1,
          bowlingSlot: 2,
          phase: 'AWAITING_BOWL',
          players: [player],
          runs: 0,
          wickets: 0,
          balls: 0,
          freeHit: false,
          target: null,
          p1Score: 0,
          p1Wickets: 0,
          recentBalls: [],
          activeDelivery: null,
          resolvedDeliveryId: null,
          safetyTimer: null,
          nextBallTimer: null,
        };
        rooms.set(code, room);
        attachedRoomCode = code;
        attachedClientId = msg.clientId;
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:join') {
        const code = msg.code.trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendMsg(ws, { type: 'room:error', message: `Room "${code}" not found!` });
          return;
        }

        const existing = room.players.find((p) => p.clientId === msg.clientId);
        if (existing) {
          existing.ws = ws;
          existing.connected = true;
          existing.name = msg.playerName || existing.name;
          existing.playerId = msg.playerId || existing.playerId;
          existing.jerseyId = msg.jerseyId || existing.jerseyId;
          existing.batId = msg.batId || existing.batId;
          existing.stats = PLAYER_STATS_MAP[existing.playerId] || existing.stats;
          existing.batBonus = BAT_BONUS_MAP[existing.batId] || existing.batBonus;
          attachedRoomCode = code;
          attachedClientId = msg.clientId;
          broadcastRoomState(room);
          return;
        }

        if (room.players.length >= 2) {
          sendMsg(ws, { type: 'room:error', message: 'Room is already full (2/2 players)!' });
          return;
        }

        const player2: PlayerConn = {
          clientId: msg.clientId,
          slot: 2,
          name: msg.playerName || 'Player 2',
          playerId: msg.playerId || 'rohit',
          jerseyId: msg.jerseyId || 'mi',
          batId: msg.batId || 'ss',
          connected: true,
          ws,
          stats: PLAYER_STATS_MAP[msg.playerId] || { power: 92, timing: 94 },
          batBonus: BAT_BONUS_MAP[msg.batId] || { power: 1.08, timing: 0.04 },
        };
        room.players.push(player2);
        attachedRoomCode = code;
        attachedClientId = msg.clientId;
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'room:sync') {
        const room = rooms.get(msg.code.trim().toUpperCase());
        if (!room) return;
        const p = room.players.find((x) => x.clientId === msg.clientId);
        if (p) {
          p.ws = ws;
          p.connected = true;
          attachedRoomCode = room.code;
          attachedClientId = msg.clientId;
          sendMsg(ws, { type: 'room:state', room: toSnapshot(room), yourSlot: p.slot });
        }
        return;
      }

      if (msg.type === 'room:start') {
        const room = rooms.get(msg.code);
        if (!room || room.players.length < 2) return;
        const sender = room.players.find((p) => p.clientId === msg.clientId);
        if (!sender || sender.slot !== 1) return;
        clearRoomTimers(room);
        room.status = 'playing';
        room.innings = 1;
        room.battingSlot = 1;
        room.bowlingSlot = 2;
        room.phase = 'AWAITING_BOWL';
        room.runs = 0;
        room.wickets = 0;
        room.balls = 0;
        room.freeHit = false;
        room.target = null;
        room.p1Score = 0;
        room.p1Wickets = 0;
        room.recentBalls = [];
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'match:bowl') {
        const room = rooms.get(msg.code);
        if (!room || room.status !== 'playing' || room.phase !== 'AWAITING_BOWL') return;
        const sender = room.players.find((p) => p.clientId === msg.clientId);
        if (!sender || sender.slot !== room.bowlingSlot) return;

        const style: DeliveryStyle = msg.style || 'fast';
        const isSpin = style === 'offspin' || style === 'legspin';
        const speedKmh = isSpin
          ? 82 + Math.random() * 12
          : style === 'bouncer'
            ? 142 + Math.random() * 9
            : style === 'yorker'
              ? 140 + Math.random() * 10
              : 135 + Math.random() * 13;

        const bounceX = Math.max(-0.95, Math.min(0.95, msg.aimX));
        const bounceZ = Math.max(0.8, Math.min(8.2, msg.aimZ));
        const lengthType: OnlineDeliveryEvent['lengthType'] =
          bounceZ >= 7.2 ? 'yorker' : bounceZ <= 2.3 ? 'bouncer' : bounceZ >= 5.6 ? 'full' : 'good';

        const swingX = style === 'swing' ? (Math.random() < 0.5 ? -0.45 : 0.45) : isSpin ? 0 : (Math.random() - 0.5) * 0.2;
        const spinX = style === 'legspin' ? 0.52 : style === 'offspin' ? -0.52 : (Math.random() - 0.5) * 0.14;
        const isWide = Math.abs(bounceX) > 0.85;
        const isNoBall = !isWide && Math.random() < 0.03;
        const travelTime = isSpin ? 0.92 : 0.7 - (speedKmh - 130) * 0.005;

        const deliveryId = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        const delivery: OnlineDeliveryEvent = {
          deliveryId,
          style,
          speedKmh,
          lengthType,
          bounceZ,
          bounceX,
          swingX,
          spinX,
          isWide,
          isNoBall,
          travelTime,
          label: isWide ? 'WIDE LINE' : isNoBall ? 'NO BALL!' : `${style.toUpperCase()} ${Math.round(speedKmh)}`,
          bowlerName: sender.name,
        };

        room.activeDelivery = delivery;
        room.resolvedDeliveryId = null;
        room.phase = 'DELIVERY';

        broadcastToRoom(room, { type: 'match:delivery', delivery });

        // Server safety timeout if batter leaves ball alone / doesn't tap
        room.safetyTimer = setTimeout(() => {
          resolveAuthoritativeShot(room, deliveryId, null, 0.5, 0, 0);
        }, Math.round((1.05 + travelTime + 0.25) * 1000));
        return;
      }

      if (msg.type === 'match:shot') {
        const room = rooms.get(msg.code);
        if (!room || room.status !== 'playing' || room.phase !== 'DELIVERY') return;
        const sender = room.players.find((p) => p.clientId === msg.clientId);
        if (!sender || sender.slot !== room.battingSlot) return;
        resolveAuthoritativeShot(room, msg.deliveryId, msg.shot, msg.timingScore, msg.joyX, msg.joyY);
        return;
      }

      if (msg.type === 'match:next_innings') {
        const room = rooms.get(msg.code);
        if (!room || room.status !== 'innings_break') return;
        clearRoomTimers(room);
        room.status = 'playing';
        room.innings = 2;
        room.battingSlot = 2;
        room.bowlingSlot = 1;
        room.phase = 'AWAITING_BOWL';
        room.runs = 0;
        room.wickets = 0;
        room.balls = 0;
        room.freeHit = false;
        room.recentBalls = [];
        broadcastRoomState(room);
        return;
      }

      if (msg.type === 'match:rematch') {
        const room = rooms.get(msg.code);
        if (!room) return;
        clearRoomTimers(room);
        room.status = 'playing';
        room.innings = 1;
        room.battingSlot = 1;
        room.bowlingSlot = 2;
        room.phase = 'AWAITING_BOWL';
        room.runs = 0;
        room.wickets = 0;
        room.balls = 0;
        room.freeHit = false;
        room.target = null;
        room.p1Score = 0;
        room.p1Wickets = 0;
        room.recentBalls = [];
        broadcastRoomState(room);
      }
    });

    ws.on('close', () => {
      if (!attachedRoomCode || !attachedClientId) return;
      const room = rooms.get(attachedRoomCode);
      if (!room) return;
      const p = room.players.find((x) => x.clientId === attachedClientId);
      if (p) {
        p.connected = false;
        p.ws = null;
        broadcastToRoom(room, { type: 'room:peer_status', slot: p.slot, connected: false });
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(3000, '0.0.0.0', () => {
    console.log('Cricket Champions 3D Server + WebSocket listening on http://0.0.0.0:3000');
  });
}

void startServer();
