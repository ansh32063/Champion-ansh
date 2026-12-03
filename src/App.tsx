import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BATS,
  CameraAngle,
  GameMode,
  JERSEYS,
  MatchHudState,
  PLAYERS,
  PlayerProfile,
  ShotType,
} from './game/types';
import { soundEngine } from './game/audio';
import { LobbyStage } from './game/LobbyStage';
import { InningsResultPayload, StadiumHandle, StadiumStage } from './game/StadiumStage';
import { JoystickVector, VirtualJoystick } from './components/VirtualJoystick';
import { WagonWheelSVG } from './components/WagonWheelSVG';
import { onlineClient } from './game/onlineClient';
import type { DeliveryStyle, OnlineRoomSnapshot } from './game/onlineTypes';

type ScreenState = 'start' | 'menu' | 'game';

function formatOvers(balls: number): string {
  return `${Math.floor(balls / 6)}.${balls % 6}`;
}

export default function App() {
  const [screen, setScreen] = useState<ScreenState>('start');
  const [hideOrientation, setHideOrientation] = useState(false);

  // Player, Jersey, Bat & Unlocks
  const [players, setPlayers] = useState<PlayerProfile[]>(() => PLAYERS.map((p) => ({ ...p })));
  const [selectedPlayerId, setSelectedPlayerId] = useState('kohli');
  const [selectedJerseyId, setSelectedJerseyId] = useState('ind');
  const [selectedBatId, setSelectedBatId] = useState('mrf');
  const [starsUnlocked, setStarsUnlocked] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Mode Over Selections
  const [iplOvers, setIplOvers] = useState(5);
  const [odiOvers, setOdiOvers] = useState(10);
  const [cameraAngle, setCameraAngle] = useState<CameraAngle>('broadcast');

  // Modals
  const [unlockModalOpen, setUnlockModalOpen] = useState(false);
  const [unlockInput, setUnlockInput] = useState('');
  const [unlockError, setUnlockError] = useState(false);
  const [customizeOpen, setCustomizeOpen] = useState(false);

  // Match HUD & Banner & Result
  const stadiumRef = useRef<StadiumHandle | null>(null);
  const [hud, setHud] = useState<MatchHudState>({
    mode: 'practice',
    teamShort: 'IND',
    opponentName: 'Australia',
    opponentShort: 'AUS',
    runs: 0,
    wickets: 0,
    balls: 0,
    maxOvers: Infinity,
    powerplayOvers: 0,
    target: null,
    innings: 1,
    p1Score: 0,
    p1Wickets: 0,
    freeHit: false,
    recentBalls: [],
    batsmanLabel: 'Kohli #18*',
    batBrandShort: 'MRF',
    batterRuns: 0,
    batterBalls: 0,
    batterFours: 0,
    batterSixes: 0,
    commentary: 'Bowler ready at the mark...',
    deliveryLabel: 'FAST',
    bowlerStatus: 'Aim Joystick & Tap Shot!',
    timingNeedlePct: 0,
    wagonShots: [],
  });
  const [banner, setBanner] = useState<{ title: string; sub: string } | null>(null);
  const bannerTimerRef = useRef<number | null>(null);
  const [inningsResult, setInningsResult] = useState<InningsResultPayload | null>(null);

  // Online Friend Play State
  const [onlineModalOpen, setOnlineModalOpen] = useState(false);
  const [playerNickname, setPlayerNickname] = useState('Captain');
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [onlineOvers, setOnlineOvers] = useState(5);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [onlineRoom, setOnlineRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [onlineSlot, setOnlineSlot] = useState<1 | 2>(1);
  const [onlinePeerConnected, setOnlinePeerConnected] = useState(true);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [bowlerStyle, setBowlerStyle] = useState<DeliveryStyle>('fast');

  const screenRef = useRef(screen);
  screenRef.current = screen;
  const onlineSlotRef = useRef(onlineSlot);
  onlineSlotRef.current = onlineSlot;

  const selectedPlayer = useMemo(
    () => players.find((p) => p.id === selectedPlayerId) || players[0],
    [players, selectedPlayerId],
  );
  const selectedJersey = useMemo(
    () => JERSEYS.find((j) => j.id === selectedJerseyId) || JERSEYS[0],
    [selectedJerseyId],
  );
  const selectedBat = useMemo(
    () => BATS.find((b) => b.id === selectedBatId) || BATS[0],
    [selectedBatId],
  );

  const handleBanner = useCallback((title: string, sub: string) => {
    setBanner({ title, sub });
    if (bannerTimerRef.current) clearTimeout(bannerTimerRef.current);
    bannerTimerRef.current = window.setTimeout(() => setBanner(null), 1450);
  }, []);

  const toggleSound = () => {
    const next = !soundEnabled;
    soundEngine.enabled = next;
    setSoundEnabled(next);
    if (next) soundEngine.play('click');
  };

  const openMenu = () => {
    soundEngine.play('click');
    setScreen('menu');
  };

  const startMode = (mode: GameMode, overs = Infinity) => {
    soundEngine.play('click');
    setInningsResult(null);
    setScreen('game');
    requestAnimationFrame(() => {
      stadiumRef.current?.startMatch(mode, overs);
    });
  };

  const exitToMenu = () => {
    soundEngine.play('click');
    stadiumRef.current?.stopMatch();
    onlineClient.clearRoom();
    setOnlineRoom(null);
    setOnlinePeerConnected(true);
    setInningsResult(null);
    setBanner(null);
    setScreen('menu');
  };

  const cycleCameraAngle = () => {
    soundEngine.play('click');
    const order: CameraAngle[] = ['broadcast', 'pro', 'side'];
    const next = order[(order.indexOf(cameraAngle) + 1) % order.length];
    setCameraAngle(next);
    stadiumRef.current?.setCameraAngle(next);
  };

  const handleJoystick = useCallback((vec: JoystickVector) => {
    stadiumRef.current?.setJoystick(vec);
  }, []);

  const handlePlayShot = useCallback((shot: ShotType) => {
    stadiumRef.current?.playShot(shot);
  }, []);

  const handleOnlineShot = useCallback(
    (payload: { deliveryId: string; shot: ShotType; timingScore: number; joyX: number; joyY: number }) => {
      if (!onlineRoom) return;
      onlineClient.send({
        type: 'match:shot',
        clientId: onlineClient.clientId,
        code: onlineRoom.code,
        deliveryId: payload.deliveryId,
        shot: payload.shot,
        timingScore: payload.timingScore,
        joyX: payload.joyX,
        joyY: payload.joyY,
      });
    },
    [onlineRoom],
  );

  const handleCreateOnlineRoom = () => {
    soundEngine.play('click');
    setOnlineError(null);
    onlineClient.send({
      type: 'room:create',
      clientId: onlineClient.clientId,
      overs: onlineOvers,
      playerName: playerNickname.trim() || 'Player 1',
      playerId: selectedPlayerId,
      jerseyId: selectedJerseyId,
      batId: selectedBatId,
    });
  };

  const handleJoinOnlineRoom = () => {
    const cleanCode = roomCodeInput.trim().toUpperCase();
    if (cleanCode.length < 4) {
      setOnlineError('Enter a valid 6-character Room Code.');
      return;
    }
    soundEngine.play('click');
    setOnlineError(null);
    onlineClient.send({
      type: 'room:join',
      clientId: onlineClient.clientId,
      code: cleanCode,
      playerName: playerNickname.trim() || 'Player 2',
      playerId: selectedPlayerId,
      jerseyId: selectedJerseyId,
      batId: selectedBatId,
    });
  };

  const handleCopyInviteLink = () => {
    if (!onlineRoom) return;
    soundEngine.play('click');
    const inviteUrl = `${window.location.origin}?room=${onlineRoom.code}`;
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(inviteUrl);
    }
    setCopiedInvite(true);
    window.setTimeout(() => setCopiedInvite(false), 2000);
  };

  const handleOnlineBowl = () => {
    if (!onlineRoom || onlineRoom.phase !== 'AWAITING_BOWL') return;
    soundEngine.play('click');
    const { aimX, aimZ } = stadiumRef.current?.getBowlerAim() || { aimX: 0, aimZ: 4.4 };
    onlineClient.send({
      type: 'match:bowl',
      clientId: onlineClient.clientId,
      code: onlineRoom.code,
      style: bowlerStyle,
      aimX,
      aimZ,
    });
  };

  const verifyUnlockPassword = () => {
    const val = unlockInput.trim().toLowerCase();
    if (['india', 'champion', 'cricket', '18745', 'kohli', 'dhoni', 'rohit'].includes(val)) {
      setStarsUnlocked(true);
      setPlayers((prev) => prev.map((p) => ({ ...p, locked: false })));
      soundEngine.play('crowd_cheer');
      setUnlockModalOpen(false);
      setUnlockError(false);
    } else {
      setUnlockError(true);
    }
  };

  // Detect invite ?room=CODE query parameter
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const inviteCode = params.get('room')?.trim().toUpperCase();
    if (inviteCode && inviteCode.length >= 4) {
      setRoomCodeInput(inviteCode);
      setPlayerNickname('Friend 2');
      setScreen('menu');
      setOnlineModalOpen(true);
    }
  }, []);

  // Real-time WebSocket subscription for Online Friend Play
  useEffect(() => {
    return onlineClient.subscribe((msg) => {
      if (msg.type === 'room:state') {
        setOnlineRoom(msg.room);
        setOnlineSlot(msg.yourSlot);
        setOnlineError(null);
        const opp = msg.room.players.find((p) => p.slot !== msg.yourSlot);
        setOnlinePeerConnected(opp ? opp.connected : true);

        if (msg.room.status === 'playing') {
          if (screenRef.current !== 'game') {
            setOnlineModalOpen(false);
            setInningsResult(null);
            setScreen('game');
            requestAnimationFrame(() => {
              stadiumRef.current?.startOnlineMatch(msg.room, msg.yourSlot);
            });
          } else {
            if (msg.room.balls === 0 && msg.room.runs === 0 && msg.room.wickets === 0) {
              setInningsResult(null);
            }
            stadiumRef.current?.syncOnlineRoom(msg.room, msg.yourSlot);
          }
        }
      } else if (msg.type === 'match:delivery') {
        stadiumRef.current?.receiveOnlineDelivery(msg.delivery);
      } else if (msg.type === 'match:outcome') {
        setOnlineRoom(msg.outcome.room);
        stadiumRef.current?.receiveOnlineOutcome(msg.outcome);
      } else if (msg.type === 'room:error') {
        setOnlineError(msg.message);
      } else if (msg.type === 'room:peer_status') {
        if (msg.slot !== onlineSlotRef.current) {
          setOnlinePeerConnected(msg.connected);
        }
      }
    });
  }, []);

  // Global keyboard shortcuts (Start screen Enter/Space + In-game shots + Esc)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (screen === 'start' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        openMenu();
        return;
      }
      if (screen === 'game' && !inningsResult) {
        const k = e.key.toLowerCase();
        if (k === 'w' || k === 'arrowup' || k === '1') handlePlayShot('loft');
        else if (k === 'd' || k === 'arrowright' || k === '2') handlePlayShot('drive');
        else if (k === 'a' || k === 'arrowleft' || k === '3') handlePlayShot('pull');
        else if (k === 's' || k === 'arrowdown' || k === ' ' || k === '4') handlePlayShot('defense');
        else if (k === 'c') cycleCameraAngle();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const modeBadge =
    hud.mode === 'practice'
      ? 'NETS'
      : hud.mode === 'ipl'
        ? 'IPL'
        : hud.mode === 'worldcup'
          ? 'ODI'
          : hud.mode === 'test'
            ? 'TEST'
            : hud.innings === 1
              ? 'P1'
              : 'P2';

  const crr = hud.balls > 0 ? ((hud.runs / hud.balls) * 6).toFixed(2) : '0.00';

  return (
    <div className="w-screen h-screen overflow-hidden relative bg-[#040d17] text-white">
      {/* Portrait Orientation Prompt */}
      {!hideOrientation && (
        <div
          id="orientation-overlay"
          className="fixed inset-0 z-50 bg-slate-950/95 flex-col items-center justify-center p-6 text-center"
        >
          <div className="w-16 h-16 mb-4 rounded-2xl bg-sky-500/20 border border-sky-400 flex items-center justify-center">
            <svg className="w-9 h-9 text-sky-400 rotate-90" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <rect x="6" y="2" width="12" height="20" rx="2" />
              <line x1="12" y1="18" x2="12.01" y2="18" />
            </svg>
          </div>
          <h2 className="font-sport text-3xl text-white tracking-wide mb-2">ROTATE YOUR PHONE</h2>
          <p className="text-slate-300 text-sm max-w-xs mb-6">
            Cricket Champions 3D is built for <span className="text-sky-400 font-semibold">Landscape Mode</span> for the full 3D stadium experience.
          </p>
          <button
            onClick={() => setHideOrientation(true)}
            className="px-5 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-xs text-slate-300 hover:bg-slate-700"
          >
            Play Anyway
          </button>
        </div>
      )}

      {/* ==================== LOBBY: START SCREEN & MAIN MENU ==================== */}
      <div
        className={`w-full h-full relative bg-gradient-to-br from-slate-950 via-[#081b36] to-[#06241a] overflow-hidden ${
          screen === 'game' ? 'hidden' : 'block'
        }`}
      >
        <LobbyStage
          player={selectedPlayer}
          jersey={selectedJersey}
          bat={selectedBat}
          screenMode={screen === 'menu' ? 'menu' : 'start'}
          active={screen !== 'game'}
        />

        {/* 1. START SCREEN (Separate START button first) */}
        {screen === 'start' && (
          <div className="relative z-10 w-full h-full flex flex-col justify-between p-4 sm:p-6 pointer-events-none">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3 pointer-events-auto">
                {/* Bespoke SVG Cricket Crest */}
                <svg className="w-11 h-11 drop-shadow-lg" viewBox="0 0 48 48" fill="none">
                  <rect width="48" height="48" rx="12" fill="url(#crestGrad)" />
                  <path d="M16 33L31 15M27 13L35 21M13 31L18 36" stroke="#0f172a" strokeWidth="3.2" strokeLinecap="round" />
                  <circle cx="32" cy="31" r="4.5" fill="#dc2626" stroke="#fff" strokeWidth="1.2" />
                  <defs>
                    <linearGradient id="crestGrad" x1="0" y1="0" x2="48" y2="48">
                      <stop stopColor="#fbbf24" />
                      <stop offset="1" stopColor="#ea580c" />
                    </linearGradient>
                  </defs>
                </svg>
                <div>
                  <h1 className="font-sport text-3xl sm:text-4xl leading-none text-white tracking-wider">
                    CRICKET CHAMPIONS <span className="text-amber-400">3D</span>
                  </h1>
                  <p className="text-[11px] sm:text-xs text-sky-300 font-medium">
                    Realistic 3D Humans · Analog Joystick Aiming · Full Stadium
                  </p>
                </div>
              </div>

              <div className="px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-700 text-[11px] text-slate-300">
                Drag character to inspect 360°
              </div>
            </div>

            <div className="flex items-end justify-between gap-4">
              <div className="bg-slate-950/85 border border-slate-700 rounded-2xl p-3.5 max-w-xs">
                <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
                  {selectedPlayer.role}
                </div>
                <div className="font-sport text-3xl text-white leading-none">{selectedPlayer.name}</div>
                <div className="text-xs text-sky-300 font-semibold mt-0.5">
                  #{selectedPlayer.jerseyNo} · {selectedJersey.name} · {selectedBat.name}
                </div>
              </div>

              <div className="flex flex-col items-end gap-2">
                <button
                  onClick={openMenu}
                  className="pointer-events-auto px-10 py-4 sm:px-14 sm:py-5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 text-slate-950 font-sport text-4xl sm:text-5xl leading-none tracking-wider hover:scale-105 active:scale-95 transition-transform border-2 border-amber-200 shadow-[0_0_32px_rgba(245,158,11,0.5)] cursor-pointer"
                >
                  ▶ START
                </button>
                <span className="text-[10px] text-slate-400">Press Enter / Space or Tap START to open Menu</span>
              </div>
            </div>
          </div>
        )}

        {/* 2. MAIN MENU SCREEN (Opens after clicking START; Modes launch game immediately) */}
        {screen === 'menu' && (
          <div className="relative z-10 w-full h-full flex flex-col justify-between p-3 sm:p-4 pointer-events-none">
            <div className="flex items-center justify-between pointer-events-auto">
              <div className="flex items-center gap-2 sm:gap-3">
                <button
                  onClick={() => {
                    soundEngine.play('click');
                    setScreen('start');
                  }}
                  className="px-3 py-1.5 rounded-xl bg-slate-900/95 border border-slate-700 text-xs sm:text-sm hover:bg-slate-800 cursor-pointer"
                >
                  ⬅ Back
                </button>
                <div className="px-3 py-1 rounded-xl bg-amber-500/15 border border-amber-400/50 text-amber-300 font-sport text-xl sm:text-2xl leading-none">
                  MAIN MENU
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    soundEngine.play('click');
                    if (!starsUnlocked) {
                      setUnlockError(false);
                      setUnlockInput('');
                      setUnlockModalOpen(true);
                    }
                  }}
                  className={`px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl font-bold text-xs sm:text-sm shadow-lg flex items-center gap-1.5 cursor-pointer ${
                    starsUnlocked
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 hover:brightness-110'
                  }`}
                >
                  <span>{starsUnlocked ? '✓' : '🔓'}</span>
                  <span>{starsUnlocked ? 'Stars Unlocked' : 'Unlock Stars'}</span>
                </button>

                <button
                  onClick={() => {
                    soundEngine.play('click');
                    setCustomizeOpen(true);
                  }}
                  className="px-3 py-1.5 sm:px-4 sm:py-2 rounded-xl bg-slate-900/95 border border-slate-600 text-white font-semibold text-xs sm:text-sm hover:bg-slate-800 flex items-center gap-1.5 cursor-pointer"
                >
                  <span>👕</span> Kit &amp; Bat
                </button>

                <button
                  onClick={toggleSound}
                  className="p-2 rounded-xl bg-slate-900/95 border border-slate-600 text-white text-sm hover:bg-slate-800 cursor-pointer"
                  title="Toggle Sound"
                >
                  {soundEnabled ? '🔊' : '🔇'}
                </button>
              </div>
            </div>

            <div className="grid grid-cols-12 gap-3 my-auto items-center">
              {/* Left Player Card beside 3D Model */}
              <div className="col-span-5 flex flex-col justify-end pointer-events-none">
                <div className="bg-slate-950/88 border border-slate-700 rounded-2xl p-3 shadow-2xl max-w-[265px] pointer-events-auto">
                  <div className="text-[10px] uppercase tracking-widest text-amber-400 font-bold">
                    {selectedPlayer.role}
                  </div>
                  <div className="font-sport text-2xl sm:text-3xl leading-none text-white truncate">
                    {selectedPlayer.name}
                  </div>
                  <div className="text-xs text-sky-300 font-semibold mb-2">
                    #{selectedPlayer.jerseyNo} · {selectedJersey.name}
                  </div>

                  <div className="space-y-1 text-[10px]">
                    {(
                      [
                        ['POWER', selectedPlayer.stats.power, 'bg-rose-500'],
                        ['TIMING', selectedPlayer.stats.timing, 'bg-emerald-400'],
                        ['TECHNIQUE', selectedPlayer.stats.technique, 'bg-sky-400'],
                        ['SPEED', selectedPlayer.stats.speed, 'bg-amber-400'],
                      ] as const
                    ).map(([label, val, col]) => (
                      <div key={label}>
                        <div className="flex justify-between text-slate-300 font-semibold tabular-nums">
                          <span>{label}</span>
                          <span>{val}</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
                          <div className={`h-full ${col} rounded-full`} style={{ width: `${val}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="mt-2 bg-slate-800/90 rounded-lg px-2.5 py-1 flex items-center justify-between text-[11px] border border-slate-700">
                    <span className="text-slate-400">Bat:</span>
                    <span className="font-bold text-amber-300">{selectedBat.name}</span>
                  </div>
                </div>
              </div>

              {/* Right Game Modes Selector (Tap mode -> Starts Match Immediately) */}
              <div className="col-span-7 pointer-events-auto bg-slate-950/85 border border-slate-700 rounded-2xl p-3 shadow-2xl">
                <div className="flex items-center justify-between mb-2">
                  <span className="font-sport text-xl sm:text-2xl text-sky-300 tracking-wide">
                    SELECT GAME MODE TO PLAY
                  </span>
                  <span className="text-[10px] text-emerald-300 bg-emerald-500/15 border border-emerald-500/40 px-2 py-0.5 rounded-full">
                    Tap mode to start
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  <button
                    onClick={() => startMode('practice')}
                    className="bg-gradient-to-br from-emerald-800/90 to-emerald-950 border border-emerald-500/50 hover:border-emerald-300 rounded-xl p-2.5 text-left transition-transform hover:-translate-y-0.5 shadow-lg cursor-pointer"
                  >
                    <div className="text-xl mb-0.5">🎯</div>
                    <div className="font-sport text-lg text-white leading-tight">PRACTICE NETS</div>
                    <div className="text-[10px] text-emerald-200/80">Unlimited · Joystick Aim</div>
                  </button>

                  <div className="bg-gradient-to-br from-blue-800/90 to-indigo-950 border border-blue-400/50 hover:border-blue-300 rounded-xl p-2.5 flex flex-col justify-between shadow-lg">
                    <button onClick={() => startMode('ipl', iplOvers)} className="text-left w-full cursor-pointer">
                      <div className="text-xl mb-0.5">🏆</div>
                      <div className="font-sport text-lg text-white leading-tight">IPL T20 LEAGUE</div>
                      <div className="text-[10px] text-blue-200/80">Night Match · Powerplay</div>
                    </button>
                    <div className="flex gap-1 mt-1.5">
                      {[5, 20].map((ov) => (
                        <button
                          key={ov}
                          onClick={() => {
                            soundEngine.play('click');
                            setIplOvers(ov);
                          }}
                          className={`flex-1 py-0.5 rounded font-bold text-[10px] cursor-pointer ${
                            iplOvers === ov ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {ov} Ov
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-sky-700/90 to-slate-900 border border-sky-400/50 hover:border-sky-300 rounded-xl p-2.5 flex flex-col justify-between shadow-lg">
                    <button onClick={() => startMode('worldcup', odiOvers)} className="text-left w-full cursor-pointer">
                      <div className="text-xl mb-0.5">🌍</div>
                      <div className="font-sport text-lg text-white leading-tight">WORLD CUP ODI</div>
                      <div className="text-[10px] text-sky-200/80">Daylight · Run Chase</div>
                    </button>
                    <div className="flex gap-1 mt-1.5">
                      {[10, 50].map((ov) => (
                        <button
                          key={ov}
                          onClick={() => {
                            soundEngine.play('click');
                            setOdiOvers(ov);
                          }}
                          className={`flex-1 py-0.5 rounded font-bold text-[10px] cursor-pointer ${
                            odiOvers === ov ? 'bg-amber-400 text-slate-950' : 'bg-slate-800 text-slate-300'
                          }`}
                        >
                          {ov} Ov
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    onClick={() => startMode('test')}
                    className="bg-gradient-to-br from-slate-700/90 to-slate-900 border border-slate-400/50 hover:border-white rounded-xl p-2.5 text-left transition-transform hover:-translate-y-0.5 shadow-lg cursor-pointer"
                  >
                    <div className="text-xl mb-0.5">🏏</div>
                    <div className="font-sport text-lg text-white leading-tight">TEST MATCH</div>
                    <div className="text-[10px] text-slate-300">Red Ball · Declare</div>
                  </button>

                  <div className="col-span-2 bg-gradient-to-br from-purple-800/90 to-fuchsia-950 border border-purple-400/50 hover:border-purple-300 rounded-xl p-2.5 flex items-center justify-between gap-2 shadow-lg">
                    <button
                      onClick={() => {
                        soundEngine.play('click');
                        setOnlineError(null);
                        setOnlineModalOpen(true);
                      }}
                      className="flex-1 text-left cursor-pointer"
                    >
                      <div className="text-xl mb-0.5">🌐</div>
                      <div className="font-sport text-lg text-white leading-tight">ONLINE FRIEND PLAY (1v1)</div>
                      <div className="text-[10px] text-purple-200/85">Live Room Code · Batter vs Bowler</div>
                    </button>
                    <div className="flex flex-col gap-1 shrink-0">
                      <button
                        onClick={() => {
                          soundEngine.play('click');
                          setOnlineError(null);
                          setOnlineModalOpen(true);
                        }}
                        className="px-2.5 py-1 rounded-lg bg-amber-400 text-slate-950 font-bold text-[10px] hover:bg-amber-300 cursor-pointer"
                      >
                        PLAY ONLINE
                      </button>
                      <button
                        onClick={() => startMode('multiplayer', 5)}
                        className="px-2.5 py-0.5 rounded-lg bg-slate-900/80 border border-purple-400/40 text-[10px] font-semibold text-purple-100 hover:bg-slate-800 cursor-pointer"
                      >
                        Local 2P
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px] text-slate-300/85 pointer-events-auto">
              <span>Controls: Left Joystick (Footwork &amp; Shot Aim) · Right Shot Buttons / WASD</span>
              <span className="text-amber-400 font-semibold">Unlock Dhoni &amp; Rohit with Code: INDIA</span>
            </div>
          </div>
        )}
      </div>

      {/* ==================== 3D STADIUM GAMEPLAY SCREEN ==================== */}
      <div className={`w-full h-full relative bg-slate-950 overflow-hidden ${screen === 'game' ? 'block' : 'hidden'}`}>
        <StadiumStage
          ref={stadiumRef}
          player={selectedPlayer}
          jersey={selectedJersey}
          bat={selectedBat}
          active={screen === 'game'}
          onHudUpdate={setHud}
          onBanner={handleBanner}
          onInningsEnd={setInningsResult}
          onOnlineShot={handleOnlineShot}
        />

        {/* Top Broadcast Scoreboard */}
        <div className="broadcast-bar absolute top-0 left-0 right-0 z-20 px-3 py-1.5 flex items-center justify-between text-xs sm:text-sm">
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              onClick={exitToMenu}
              className="px-2.5 py-1 rounded-lg bg-slate-800/95 border border-slate-600 text-xs hover:bg-slate-700 cursor-pointer"
            >
              ⬅ Menu
            </button>
            <div className="flex items-center gap-2 tabular-nums">
              <span className="px-2 py-0.5 rounded bg-amber-500 text-slate-950 font-bold text-[10px] uppercase">
                {onlineRoom ? 'ONLINE' : modeBadge}
              </span>
              <span className="font-bold text-white">{hud.teamShort}</span>
              <span className="font-sport text-xl sm:text-2xl text-amber-400 leading-none">
                {hud.runs}/{hud.wickets}
              </span>
              <span className="text-slate-300 font-semibold">({formatOvers(hud.balls)})</span>
            </div>
            {onlineRoom && (
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                  onlineRoom.battingSlot === onlineSlot
                    ? 'bg-emerald-500 text-slate-950'
                    : 'bg-purple-500 text-white'
                }`}
              >
                {onlineRoom.battingSlot === onlineSlot ? 'YOU BAT' : 'YOU BOWL'}
              </span>
            )}
            {onlineRoom && !onlinePeerConnected && (
              <span className="px-2 py-0.5 rounded bg-amber-600 text-white text-[10px] font-bold">
                Friend Reconnecting...
              </span>
            )}
            {hud.powerplayOvers > 0 && hud.balls < hud.powerplayOvers * 6 && (
              <span className="px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400 text-sky-300 text-[10px] font-bold">
                P1
              </span>
            )}
            {hud.freeHit && (
              <span className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-extrabold">FREE HIT</span>
            )}
          </div>

          <div className="hidden md:flex items-center gap-3 text-xs tabular-nums">
            <span className="text-slate-300">
              CRR: <b className="text-white">{crr}</b>
            </span>
            {hud.target !== null && (
              <span className="text-amber-300 font-bold">
                Need {Math.max(0, hud.target - hud.runs)} (Target {hud.target})
              </span>
            )}
            <span className="text-sky-300 italic max-w-[220px] truncate">{hud.commentary}</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={cycleCameraAngle}
              className="px-2 py-1 rounded-lg bg-slate-800/95 border border-slate-600 text-[11px] hover:bg-slate-700 cursor-pointer"
              title="Switch Camera (C)"
            >
              📹 {cameraAngle.toUpperCase()}
            </button>
            <div className="text-right leading-tight tabular-nums">
              <div className="font-bold text-white text-xs">{hud.batsmanLabel}</div>
              <div className="text-[10px] text-sky-300">
                {hud.batBrandShort} · {hud.batterRuns}({hud.batterBalls})
              </div>
            </div>
            {hud.mode === 'test' && (
              <button
                onClick={() => stadiumRef.current?.declareInnings()}
                className="px-2.5 py-1 rounded-lg bg-amber-500 text-slate-950 font-bold text-xs hover:bg-amber-400 cursor-pointer"
              >
                Declare
              </button>
            )}
          </div>
        </div>

        {/* Ball-by-Ball Recent Strip */}
        <div className="absolute top-12 left-3 z-10 flex items-center gap-1.5 pointer-events-none">
          {hud.recentBalls.map((tag, i) => {
            let cls = 'bg-slate-800/95 border-slate-600 text-white';
            if (tag === '4') cls = 'bg-sky-500 border-sky-300 text-slate-950 font-extrabold';
            else if (tag === '6') cls = 'bg-amber-400 border-amber-200 text-slate-950 font-extrabold';
            else if (tag === 'W') cls = 'bg-rose-600 border-rose-300 text-white font-extrabold';
            else if (tag.startsWith('WD') || tag.startsWith('NB'))
              cls = 'bg-purple-600 border-purple-300 text-white font-bold';
            return (
              <span key={i} className={`px-2 py-0.5 rounded-full border text-[11px] shadow tabular-nums ${cls}`}>
                {tag}
              </span>
            );
          })}
        </div>

        {/* Center Event Banner */}
        {banner && (
          <div className="absolute inset-0 z-20 pointer-events-none flex items-center justify-center">
            <div className="animate-pop px-8 py-4 rounded-3xl bg-slate-950/95 border-2 border-amber-400 shadow-2xl text-center">
              <div className="font-sport text-5xl sm:text-6xl text-amber-400 leading-none">{banner.title}</div>
              <div className="text-xs sm:text-sm text-white font-semibold mt-1">{banner.sub}</div>
            </div>
          </div>
        )}

        {/* Bottom Controls: Virtual Joystick + Timing/Aim Meter & Batter Shot or Bowler Delivery Controls */}
        <div className="absolute bottom-2 left-0 right-0 z-20 px-3 sm:px-5 flex items-end justify-between pointer-events-none">
          <div className="flex items-end gap-2.5 pointer-events-auto">
            <VirtualJoystick onChange={handleJoystick} />

            {onlineRoom && onlineRoom.battingSlot !== onlineSlot ? (
              <div className="bg-slate-950/92 border border-purple-500/60 rounded-2xl p-2.5 w-44 sm:w-52 shadow-xl mb-1">
                <div className="flex justify-between text-[10px] text-purple-300 font-bold mb-1">
                  <span>BOWLING AIM</span>
                  <span className="text-amber-400">ROOM {onlineRoom.code}</span>
                </div>
                <div className="text-[11px] text-slate-200 leading-snug">
                  Use Joystick to move pitch target (Yorker / Good / Bouncer), choose delivery, and tap Bowl!
                </div>
                <div className="text-[10px] text-amber-300 mt-1 font-semibold truncate">{hud.bowlerStatus}</div>
              </div>
            ) : (
              <div className="bg-slate-950/90 border border-slate-700 rounded-2xl p-2 w-36 sm:w-48 shadow-xl mb-1">
                <div className="flex justify-between text-[10px] text-slate-300 mb-1">
                  <span>TIMING</span>
                  <span className="text-amber-400 font-bold tabular-nums">{hud.deliveryLabel}</span>
                </div>
                <div className="w-full h-3 bg-slate-800 rounded-full overflow-hidden relative border border-slate-600">
                  <div className="absolute top-0 bottom-0 left-[40%] w-[20%] bg-emerald-500/80" />
                  <div
                    id="hud-timing-needle"
                    className="absolute top-0 bottom-0 w-1.5 bg-white shadow-[0_0_8px_#fff]"
                    style={{ left: '0%' }}
                  />
                </div>
                <div className="text-[10px] text-slate-300 mt-1 text-center truncate">{hud.bowlerStatus}</div>
              </div>
            )}
          </div>

          {onlineRoom && onlineRoom.battingSlot !== onlineSlot ? (
            <div className="pointer-events-auto flex flex-col items-end gap-1.5">
              {onlineRoom.phase === 'AWAITING_BOWL' ? (
                <>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        ['fast', '⚡ FAST'],
                        ['swing', '🌊 SWING'],
                        ['yorker', '🎯 YORKER'],
                        ['bouncer', '💥 BOUNCER'],
                        ['offspin', '🌀 OFFSPIN'],
                        ['legspin', '🌀 LEGSPIN'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        onClick={() => {
                          soundEngine.play('click');
                          setBowlerStyle(id);
                        }}
                        className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${
                          bowlerStyle === id
                            ? 'bg-amber-400 border-amber-200 text-slate-950'
                            : 'bg-slate-900/90 border-slate-600 text-slate-200 hover:bg-slate-800'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                  <button
                    onClick={handleOnlineBowl}
                    className="shot-btn w-full py-2.5 px-6 rounded-xl bg-gradient-to-r from-amber-400 via-orange-500 to-amber-500 border border-amber-200 text-slate-950 font-sport text-2xl leading-none shadow-lg cursor-pointer"
                  >
                    ⚾ BOWL NOW!
                  </button>
                </>
              ) : (
                <div className="px-4 py-3 rounded-xl bg-slate-950/90 border border-purple-500/50 text-xs font-bold text-purple-200">
                  Ball in flight — watching friend&apos;s shot...
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 pointer-events-auto">
              <button
                onClick={() => handlePlayShot('loft')}
                className="shot-btn px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-gradient-to-br from-rose-500 to-red-700 border border-rose-300/50 text-white font-sport text-lg sm:text-xl leading-none shadow-lg cursor-pointer"
              >
                🚀 LOFT
              </button>
              <button
                onClick={() => handlePlayShot('drive')}
                className="shot-btn px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 border border-sky-300/50 text-white font-sport text-lg sm:text-xl leading-none shadow-lg cursor-pointer"
              >
                ⚡ DRIVE
              </button>
              <button
                onClick={() => handlePlayShot('pull')}
                className="shot-btn px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-gradient-to-br from-amber-500 to-orange-600 border border-amber-300/50 text-slate-950 font-sport text-lg sm:text-xl leading-none shadow-lg cursor-pointer"
              >
                💥 PULL
              </button>
              <button
                onClick={() => handlePlayShot('defense')}
                className="shot-btn px-4 py-2.5 sm:px-5 sm:py-3 rounded-xl bg-gradient-to-br from-emerald-500 to-teal-700 border border-emerald-300/50 text-white font-sport text-lg sm:text-xl leading-none shadow-lg cursor-pointer"
              >
                🛡️ DEFENSE
              </button>
            </div>
          )}
        </div>
      </div>

      {/* ==================== MODALS ==================== */}
      {/* 1. Unlock Stars Modal */}
      {unlockModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/90 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-amber-500/50 rounded-2xl max-w-sm w-full p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-3">
              <h3 className="font-sport text-2xl text-amber-400">UNLOCK STAR CRICKETERS</h3>
              <button onClick={() => setUnlockModalOpen(false)} className="text-slate-400 hover:text-white text-lg">
                ✕
              </button>
            </div>
            <p className="text-xs text-slate-300 mb-3">
              Virat Kohli (#18) is unlocked! Enter the secret code to unlock <b className="text-white">MS Dhoni (#7)</b> &amp;{' '}
              <b className="text-white">Rohit Sharma (#45)</b>.
            </p>
            <input
              type="text"
              value={unlockInput}
              onChange={(e) => setUnlockInput(e.target.value)}
              placeholder="Enter password (e.g. INDIA)..."
              className="w-full px-3 py-2.5 rounded-xl bg-slate-800 border border-slate-600 text-white text-sm focus:outline-none focus:border-amber-400 mb-2"
            />
            {unlockError && (
              <div className="text-xs text-rose-400 mb-2">Incorrect password! Hint: Try INDIA or CHAMPION.</div>
            )}
            <button
              onClick={verifyUnlockPassword}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-bold text-sm hover:brightness-110 cursor-pointer"
            >
              Unlock Now
            </button>
          </div>
        </div>
      )}

      {/* 2. Kit, Player & Bat Customizer */}
      {customizeOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/90 flex items-center justify-center p-3">
          <div className="bg-slate-900 border border-slate-700 rounded-2xl max-w-3xl w-full max-h-[90vh] flex flex-col p-4 sm:p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-3 border-b border-slate-800 pb-2">
              <h3 className="font-sport text-2xl text-white">PLAYER, OUTFIT &amp; BAT CUSTOMIZER</h3>
              <button
                onClick={() => {
                  soundEngine.play('click');
                  setCustomizeOpen(false);
                }}
                className="px-3 py-1 rounded-lg bg-sky-500 text-slate-950 font-bold text-xs cursor-pointer"
              >
                Done
              </button>
            </div>
            <div className="overflow-y-auto space-y-4 pr-1">
              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-sky-400 mb-2">Select Cricketer</div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                  {players.map((p) => {
                    const active = p.id === selectedPlayerId;
                    return (
                      <button
                        key={p.id}
                        onClick={() => {
                          if (p.locked) {
                            soundEngine.play('click');
                            setCustomizeOpen(false);
                            setUnlockModalOpen(true);
                            return;
                          }
                          soundEngine.play('click');
                          setSelectedPlayerId(p.id);
                          setSelectedBatId(p.defaultBat);
                        }}
                        className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
                          active ? 'bg-sky-500/20 border-sky-400' : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
                        } ${p.locked ? 'opacity-70' : ''}`}
                      >
                        <div className="flex justify-between items-center text-[10px] text-amber-400 font-bold">
                          <span>#{p.jerseyNo}</span>
                          <span>{p.locked ? '🔒' : active ? '✓' : ''}</span>
                        </div>
                        <div className="font-bold text-xs text-white truncate mt-0.5">{p.name}</div>
                        <div className="text-[10px] text-slate-400 truncate">{p.role}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-sky-400 mb-2">Select Outfit / Jersey</div>
                <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                  {JERSEYS.map((j) => {
                    const active = j.id === selectedJerseyId;
                    return (
                      <button
                        key={j.id}
                        onClick={() => {
                          soundEngine.play('click');
                          setSelectedJerseyId(j.id);
                        }}
                        className={`p-2 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
                          active ? 'bg-sky-500/20 border-sky-400' : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-full border border-white/40 shrink-0"
                          style={{ background: `linear-gradient(135deg, ${j.primary} 60%, ${j.secondary} 60%)` }}
                        />
                        <span className="text-xs font-semibold text-white truncate">{j.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-sky-400 mb-2">Select Original Bat</div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {BATS.map((b) => {
                    const active = b.id === selectedBatId;
                    return (
                      <button
                        key={b.id}
                        onClick={() => {
                          soundEngine.play('click');
                          setSelectedBatId(b.id);
                        }}
                        className={`p-2.5 rounded-xl border text-left cursor-pointer ${
                          active ? 'bg-amber-500/20 border-amber-400' : 'bg-slate-800/80 border-slate-700 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-xs text-white">{b.name}</span>
                          <span className="px-1.5 py-0.5 rounded text-[9px] font-bold text-white" style={{ background: b.sticker }}>
                            {b.short}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-400 mt-1">
                          Power +{Math.round((b.powerBonus - 1) * 100)}% · Timing +{Math.round(b.timingBonus * 100)}%
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* 3. Match Summary / Result Modal with Wagon Wheel */}
      {inningsResult && (
        <div className="fixed inset-0 z-40 bg-slate-950/92 flex items-center justify-center p-4">
          <div className="bg-slate-900 border-2 border-amber-400 rounded-3xl max-w-lg w-full p-5 sm:p-6 shadow-2xl">
            {(() => {
              const r = inningsResult;
              let emoji = '🏆';
              let title = 'MATCH COMPLETE';
              let summary = '';
              let btnText = 'Play Again';
              let onAction = () => startMode(r.mode, r.maxOvers);

              if (r.onlineRoom) {
                const or = r.onlineRoom;
                const p1Name = or.players.find((p) => p.slot === 1)?.name || 'Player 1';
                const p2Name = or.players.find((p) => p.slot === 2)?.name || 'Player 2';
                if (or.status === 'innings_break') {
                  emoji = '🔄';
                  title = 'INNINGS BREAK';
                  summary = `${p1Name} scored ${or.runs}/${or.wickets}. ${p2Name} needs ${or.runs + 1} runs to win!`;
                  btnText = 'Start 2nd Innings';
                  onAction = () => {
                    soundEngine.play('click');
                    onlineClient.send({
                      type: 'match:next_innings',
                      clientId: onlineClient.clientId,
                      code: or.code,
                    });
                  };
                } else {
                  const p2Won = or.target !== null && or.runs >= or.target;
                  const tied = or.runs === or.p1Score;
                  emoji = tied ? '🤝' : '🏆';
                  title = tied ? 'MATCH TIED!' : p2Won ? `${p2Name.toUpperCase()} WINS!` : `${p1Name.toUpperCase()} WINS!`;
                  summary = `${p1Name}: ${or.p1Score}/${or.p1Wickets} vs ${p2Name}: ${or.runs}/${or.wickets}.`;
                  btnText = 'Rematch';
                  onAction = () => {
                    soundEngine.play('click');
                    onlineClient.send({
                      type: 'match:rematch',
                      clientId: onlineClient.clientId,
                      code: or.code,
                    });
                  };
                }
              } else if (r.mode === 'multiplayer' && r.innings === 1) {
                emoji = '🔄';
                title = 'INNINGS BREAK';
                summary = `Player 1 scored ${r.runs}/${r.wickets}. Hand over to Player 2! Target: ${r.runs + 1} runs.`;
                btnText = 'Start Player 2 Chase';
                onAction = () => {
                  setInningsResult(null);
                  stadiumRef.current?.startNextInnings();
                };
              } else if (r.mode === 'multiplayer' && r.innings === 2) {
                const p2Won = r.target !== null && r.runs >= r.target;
                const tied = r.runs === r.p1Score;
                emoji = tied ? '🤝' : '🏆';
                title = tied ? 'MATCH TIED!' : p2Won ? 'PLAYER 2 WINS!' : 'PLAYER 1 WINS!';
                summary = `P1: ${r.p1Score}/${r.p1Wickets} vs P2: ${r.runs}/${r.wickets}.`;
                btnText = 'Rematch';
              } else if (r.mode === 'test') {
                const aiScore = Math.max(120, Math.round(r.runs * (0.75 + Math.random() * 0.42)));
                const won = r.runs > aiScore;
                emoji = won ? '🏏' : '🏳️';
                title = won ? 'TEST VICTORY!' : 'OPPONENT TAKES LEAD';
                summary = `Your Innings${r.declared ? ' (Declared)' : ''}: ${r.runs}/${r.wickets} (${formatOvers(r.balls)} ov) vs ${r.opponent.name}: ${aiScore}/10.`;
                btnText = 'New Test Match';
              } else {
                const won = r.target !== null && r.runs >= r.target;
                const tied = r.target !== null && r.runs === r.target - 1;
                emoji = won ? '🏆' : tied ? '🤝' : '💔';
                title = won ? 'VICTORY!' : tied ? 'MATCH TIED!' : 'DEFEAT';
                summary = `Scored ${r.runs}/${r.wickets} (${formatOvers(r.balls)} ov) chasing ${r.target} vs ${r.opponent.name}.`;
              }

              return (
                <div className="flex flex-col sm:flex-row items-center gap-5">
                  <div className="shrink-0">
                    <WagonWheelSVG shots={r.wagonShots} />
                  </div>
                  <div className="flex-1 text-center sm:text-left">
                    <div className="text-3xl mb-1">{emoji}</div>
                    <h2 className="font-sport text-3xl text-amber-400 leading-none mb-1">{title}</h2>
                    <p className="text-xs sm:text-sm text-slate-200 mb-4">{summary}</p>
                    <div className="flex gap-2.5 justify-center sm:justify-start">
                      <button
                        onClick={onAction}
                        className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs sm:text-sm hover:bg-amber-400 cursor-pointer"
                      >
                        {btnText}
                      </button>
                      <button
                        onClick={exitToMenu}
                        className="px-4 py-2 rounded-xl bg-slate-800 border border-slate-600 text-white font-semibold text-xs sm:text-sm hover:bg-slate-700 cursor-pointer"
                      >
                        Main Menu
                      </button>
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* 4. Online Friend Play Room Lobby Modal */}
      {onlineModalOpen && (
        <div className="fixed inset-0 z-40 bg-slate-950/92 flex items-center justify-center p-3">
          <div className="bg-slate-900 border border-purple-400/60 rounded-2xl max-w-xl w-full p-4 sm:p-5 shadow-2xl">
            <div className="flex justify-between items-center mb-3 border-b border-slate-800 pb-2">
              <div>
                <h3 className="font-sport text-2xl text-amber-400 leading-none">ONLINE FRIEND PLAY (1v1)</h3>
                <p className="text-[11px] text-slate-400">Play live with your friend via Room Code or Invite Link</p>
              </div>
              <button
                onClick={() => {
                  soundEngine.play('click');
                  setOnlineModalOpen(false);
                }}
                className="text-slate-400 hover:text-white text-lg cursor-pointer"
              >
                ✕
              </button>
            </div>

            {!onlineRoom ? (
              <div className="space-y-3">
                <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between bg-slate-800/70 border border-slate-700 rounded-xl p-2.5">
                  <div className="flex-1">
                    <label className="block text-[10px] uppercase tracking-wider text-sky-300 font-bold mb-1">
                      Your Nickname
                    </label>
                    <input
                      type="text"
                      maxLength={14}
                      value={playerNickname}
                      onChange={(e) => setPlayerNickname(e.target.value)}
                      placeholder="Enter your name..."
                      className="w-full px-3 py-1.5 rounded-lg bg-slate-950 border border-slate-600 text-white text-sm focus:outline-none focus:border-amber-400"
                    />
                  </div>
                  <div className="text-[11px] text-slate-300 sm:text-right">
                    <div className="font-bold text-amber-300">
                      {selectedPlayer.name} #{selectedPlayer.jerseyNo}
                    </div>
                    <div className="text-slate-400">
                      {selectedJersey.name} · {selectedBat.short}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex flex-col justify-between">
                    <div>
                      <div className="font-sport text-xl text-white mb-1">CREATE ROOM</div>
                      <p className="text-[11px] text-slate-400 mb-2">Host a match &amp; share code with friend</p>
                      <div className="flex gap-1.5 mb-3">
                        {[2, 5, 10].map((ov) => (
                          <button
                            key={ov}
                            onClick={() => {
                              soundEngine.play('click');
                              setOnlineOvers(ov);
                            }}
                            className={`flex-1 py-1 rounded-lg font-bold text-xs cursor-pointer ${
                              onlineOvers === ov ? 'bg-amber-400 text-slate-950' : 'bg-slate-900 text-slate-300'
                            }`}
                          >
                            {ov} Ov
                          </button>
                        ))}
                      </div>
                    </div>
                    <button
                      onClick={handleCreateOnlineRoom}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-amber-400 to-orange-500 text-slate-950 font-bold text-sm hover:brightness-110 cursor-pointer"
                    >
                      Create Friend Room
                    </button>
                  </div>

                  <div className="bg-slate-800/80 border border-slate-700 rounded-xl p-3 flex flex-col justify-between">
                    <div>
                      <div className="font-sport text-xl text-white mb-1">JOIN ROOM</div>
                      <p className="text-[11px] text-slate-400 mb-2">Enter 6-character code from friend</p>
                      <input
                        type="text"
                        maxLength={6}
                        value={roomCodeInput}
                        onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase())}
                        placeholder="E.g. K7X9P2"
                        className="w-full px-3 py-2 rounded-lg bg-slate-950 border border-slate-600 text-amber-300 font-bold tracking-widest uppercase text-center text-sm focus:outline-none focus:border-purple-400 mb-3"
                      />
                    </div>
                    <button
                      onClick={handleJoinOnlineRoom}
                      className="w-full py-2 rounded-xl bg-gradient-to-r from-purple-500 to-fuchsia-600 text-white font-bold text-sm hover:brightness-110 cursor-pointer"
                    >
                      Join Room
                    </button>
                  </div>
                </div>

                {onlineError && (
                  <div className="px-3 py-2 rounded-xl bg-rose-500/20 border border-rose-400 text-rose-200 text-xs text-center font-semibold">
                    {onlineError}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="bg-slate-950 border border-purple-500/50 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-400">Room Code · {onlineRoom.overs} Overs</div>
                    <div className="font-sport text-4xl text-amber-400 tracking-widest leading-none">{onlineRoom.code}</div>
                  </div>
                  <button
                    onClick={handleCopyInviteLink}
                    className="px-3 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold text-xs hover:bg-sky-400 cursor-pointer"
                  >
                    {copiedInvite ? '✓ Invite Link Copied!' : '🔗 Copy Invite Link'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  {([1, 2] as const).map((slotNum) => {
                    const slotPlayer = onlineRoom.players.find((pl) => pl.slot === slotNum);
                    const star = PLAYERS.find((x) => x.id === slotPlayer?.playerId);
                    return (
                      <div
                        key={slotNum}
                        className={`p-3 rounded-xl border ${
                          slotPlayer ? 'bg-slate-800/90 border-emerald-400/50' : 'bg-slate-950/60 border-slate-700'
                        }`}
                      >
                        <div className="flex justify-between items-center text-[10px] font-bold mb-1">
                          <span className="text-sky-300">PLAYER {slotNum} {slotNum === 1 ? '(HOST)' : ''}</span>
                          <span className={slotPlayer ? 'text-emerald-400' : 'text-slate-500'}>
                            {slotPlayer ? (slotPlayer.connected ? 'READY' : 'RECONNECTING') : 'WAITING'}
                          </span>
                        </div>
                        {slotPlayer ? (
                          <>
                            <div className="font-bold text-sm text-white truncate">
                              {slotPlayer.name} {slotNum === onlineSlot ? '(You)' : ''}
                            </div>
                            <div className="text-[11px] text-amber-300 truncate">
                              {star ? `${star.name} #${star.jerseyNo}` : slotPlayer.playerId} · Bat {slotPlayer.batId.toUpperCase()}
                            </div>
                          </>
                        ) : (
                          <div className="text-xs text-slate-400 italic py-1.5">Share Room Code or Invite Link...</div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    onClick={() => {
                      soundEngine.play('click');
                      onlineClient.clearRoom();
                      setOnlineRoom(null);
                    }}
                    className="px-3 py-2 rounded-xl bg-slate-800 border border-slate-600 text-xs text-slate-300 hover:bg-slate-700 cursor-pointer"
                  >
                    Leave Room
                  </button>

                  {onlineSlot === 1 ? (
                    <button
                      disabled={onlineRoom.players.length < 2}
                      onClick={() => {
                        soundEngine.play('click');
                        onlineClient.send({
                          type: 'room:start',
                          clientId: onlineClient.clientId,
                          code: onlineRoom.code,
                        });
                      }}
                      className={`px-5 py-2.5 rounded-xl font-bold text-sm cursor-pointer ${
                        onlineRoom.players.length === 2
                          ? 'bg-gradient-to-r from-emerald-400 to-teal-500 text-slate-950 hover:brightness-110'
                          : 'bg-slate-800 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      {onlineRoom.players.length === 2 ? '▶ START ONLINE MATCH' : 'Waiting for Friend to Join...'}
                    </button>
                  ) : (
                    <div className="text-xs text-emerald-300 font-semibold">
                      Connected! Waiting for Host to start match...
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
