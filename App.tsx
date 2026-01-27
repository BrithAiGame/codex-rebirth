
import React, { useEffect, useRef, useState, useMemo } from 'react';
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { Stats } from '@react-three/drei';
import { GameEngine } from './game';
import { InputManager } from './utils';
import { GameStatus, Settings, Language, KeyMap, Stats as GameStats, Vector2, ItemType, Direction, EntityType } from './types';
import { CONSTANTS, TRANSLATIONS, DEFAULT_KEYMAP } from './constants';
import { CHARACTERS } from './config/characters';
import { ENEMIES, BOSSES } from './config/enemies';
import { ITEMS, DROPS } from './config/items';
import { AssetLoader } from './assets';
import { GameScene } from './Renderer3D';
import * as THREE from 'three';

// --- UI Components ---

// Pixel Heart Icon
const PixelHeart: React.FC<{ full: boolean }> = ({ full }) => (
    <svg viewBox="0 0 16 16" className="w-6 h-6 md:w-8 md:h-8 mr-1 drop-shadow-md" style={{ imageRendering: 'pixelated' }}>
        <path d="M2 5 h2 v3 h-2 v-3 M4 3 h2 v2 h-2 v-2 M6 3 h4 v2 h-4 v-2 M10 3 h2 v2 h-2 v-2 M12 5 h2 v3 h-2 v-3 M2 8 h2 v3 h-2 v-3 M12 8 h2 v3 h-2 v-3 M4 11 h2 v2 h-2 v-2 M10 11 h2 v2 h-2 v-2 M6 13 h4 v2 h-4 v-2"
            fill={full ? "#ef4444" : "#374151"} />
        <path d="M4 4 h2 v1 h-2 v-1 M10 4 h1 v1 h-1 v-1" fill={full ? "#fca5a5" : "#4b5563"} opacity="0.6" />
    </svg>
);

// Stat Bar (for Character Select)
const StatBar: React.FC<{ label: string, value: number, max: number, color: string }> = ({ label, value, max, color }) => (
    <div className="flex items-center gap-2 w-full text-sm md:text-base font-bold tracking-wide">
        <span className="w-10 text-gray-400 text-right">{label}</span>
        <div className="flex-1 h-3 bg-gray-800 rounded border border-gray-600 overflow-hidden relative">
            <div
                className="h-full transition-all duration-300"
                style={{ width: `${Math.min(100, (value / max) * 100)}%`, backgroundColor: color }}
            />
        </div>
        <span className="w-6 text-right text-white">{value}</span>
    </div>
);

const AttributePill: React.FC<{ icon: string; value: string; title: string; className?: string }> = ({ icon, value, title, className }) => (
    <div className={`flex items-center gap-1 px-2 py-1 rounded border border-gray-700 bg-black/40 text-xs md:text-sm font-bold text-gray-200 ${className || ''}`} title={title} aria-label={title}>
        <span aria-hidden="true">{icon}</span>
        <span>{value}</span>
    </div>
);

// Icons
const PauseIcon = () => (
    <svg viewBox="0 0 24 24" className="w-8 h-8 fill-current text-white">
        <rect x="6" y="4" width="4" height="16" rx="1" />
        <rect x="14" y="4" width="4" height="16" rx="1" />
    </svg>
);

const PlayIcon = () => (
    <svg viewBox="0 0 24 24" className="w-8 h-8 fill-current text-white">
        <path d="M8 5v14l11-7z" />
    </svg>
);

// Sprite Preview Component
const SpritePreview: React.FC<{ spriteName: string, assetLoader: AssetLoader, size?: number, className?: string }> = ({ spriteName, assetLoader, size = 64, className }) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    useEffect(() => {
        const canvas = canvasRef.current;
        const source = assetLoader.get(spriteName);
        if (canvas && source) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
                ctx.imageSmoothingEnabled = false;
                ctx.clearRect(0, 0, canvas.width, canvas.height);
                // Maintain aspect ratio
                const scale = Math.min(canvas.width / source.width, canvas.height / source.height);
                const w = source.width * scale;
                const h = source.height * scale;
                const x = (canvas.width - w) / 2;
                const y = (canvas.height - h) / 2;
                ctx.drawImage(source, 0, 0, source.width, source.height, x, y, w, h);
            }
        }
    }, [spriteName, assetLoader]);
    return <canvas ref={canvasRef} width={size} height={size} className={className} style={{ width: size, height: size, imageRendering: 'pixelated' }} />;
};

// Virtual Joystick
interface JoystickProps {
    onMove: (vec: Vector2) => void;
    color?: string;
    label?: string;
}

const VirtualJoystick: React.FC<JoystickProps> = ({ onMove, color = 'white', label }) => {
    const size = 120;
    const stickSize = 50;
    const [active, setActive] = useState(false);
    const [pos, setPos] = useState({ x: 0, y: 0 });
    const ref = useRef<HTMLDivElement>(null);

    const handleTouchStart = (e: React.TouchEvent) => setActive(true);
    const handleTouchMove = (e: React.TouchEvent) => {
        if (!ref.current) return;
        const touch = e.targetTouches[0];
        const rect = ref.current.getBoundingClientRect();
        const dx = touch.clientX - (rect.left + rect.width / 2);
        const dy = touch.clientY - (rect.top + rect.height / 2);
        const dist = Math.sqrt(dx * dx + dy * dy);
        const maxDist = (size / 2) - (stickSize / 2);
        const angle = Math.atan2(dy, dx);
        const cappedDist = Math.min(dist, maxDist);
        const cappedX = Math.cos(angle) * cappedDist;
        const cappedY = Math.sin(angle) * cappedDist;

        setPos({ x: cappedX, y: cappedY });
        onMove({ x: cappedX / maxDist, y: cappedY / maxDist });
    };
    const handleTouchEnd = () => {
        setActive(false);
        setPos({ x: 0, y: 0 });
        onMove({ x: 0, y: 0 });
    };

    return (
        <div className="flex flex-col items-center justify-center select-none touch-none">
            <div
                ref={ref}
                className={`relative rounded-full flex items-center justify-center border-4 transition-colors ${active ? 'border-white bg-white/10' : 'border-white/20 bg-black/20'}`}
                style={{ width: size, height: size }}
                onTouchStart={handleTouchStart}
                onTouchMove={handleTouchMove}
                onTouchEnd={handleTouchEnd}
                onTouchCancel={handleTouchEnd}
            >
                <div
                    className={`absolute rounded-full shadow-lg ${active ? 'bg-white' : 'bg-white/50'}`}
                    style={{
                        width: stickSize,
                        height: stickSize,
                        transform: `translate(${pos.x}px, ${pos.y}px)`,
                        backgroundColor: active ? color : undefined
                    }}
                />
            </div>
            {label && <div className="mt-2 text-gray-500 text-xs font-bold uppercase tracking-widest">{label}</div>}
        </div>
    );
};

// Utils
type ShotMeta = Pick<GameStats, 'damage' | 'fireRate' | 'shotSpeed' | 'range' | 'knockback' | 'shotSpread' | 'bulletScale' | 'bulletShape' | 'shotMode' | 'pierce' | 'bounce' | 'homing' | 'explosive' | 'chain' | 'gravityScale' | 'chargeRate' | 'impactDamage'>;
type NetInput = { move: Vector2; shoot: Vector2 | null; bomb: boolean; pause: boolean; restart: boolean; shotMeta?: ShotMeta };
type LocalInput = NetInput & { shotMetaKey: string };

const formatKey = (code: string) => {
    if (code.startsWith('Key')) return code.replace('Key', '');
    if (code.startsWith('Arrow')) return code.replace('Arrow', 'ARW-');
    if (code === 'Space') return 'SPC';
    if (code === 'Escape') return 'ESC';
    if (code === 'Enter') return 'ENT';
    return code;
};

// Camera Control
const CameraRig: React.FC<{ engine?: GameEngine }> = ({ engine }) => {
    const { camera, size } = useThree();
    useFrame(() => {
        const targetWidth = 18;
        camera.zoom = size.width / targetWidth;
        camera.updateProjectionMatrix();

        if (engine) {
            const TILE_SIZE = CONSTANTS.TILE_SIZE;
            const cx = engine.player.x + engine.player.w / 2;
            const cy = engine.player.y + engine.player.h / 2;
            const x = (cx / TILE_SIZE) - (CONSTANTS.CANVAS_WIDTH / TILE_SIZE / 2);
            const z = (cy / TILE_SIZE) - (CONSTANTS.CANVAS_HEIGHT / TILE_SIZE / 2);

            // Interpolate camera position
            const targetX = x;
            const targetZ = z + 30;

            camera.position.x += (targetX - camera.position.x) * 0.1;
            camera.position.z += (targetZ - camera.position.z) * 0.1;
            // Y is constant 40
            camera.position.y = 40;

            camera.lookAt(camera.position.x, 0, camera.position.z - 30);
        }
    });
    return null;
};

// Main Loop
const GameLoop: React.FC<{ engine: GameEngine, input: React.MutableRefObject<InputManager | null>, joyMove: React.MutableRefObject<Vector2>, joyShoot: React.MutableRefObject<Vector2>, fpsLock: 30 | 60, latestInput: React.MutableRefObject<LocalInput>, isOnline: boolean, isHost: boolean, onHostRestart: () => void, localDeadRef: React.MutableRefObject<boolean> }> = ({ engine, input, joyMove, joyShoot, fpsLock, latestInput, isOnline, isHost, onHostRestart, localDeadRef }) => {
    const { invalidate } = useThree();
    const restartHoldRef = useRef(0);
    useEffect(() => {
        const effectiveFps = isOnline ? 60 : fpsLock;
        const frameInterval = 1000 / effectiveFps;
        let lastTime = performance.now();
        let accumulator = 0;
        const loop = () => {
            const now = performance.now();
            const delta = now - lastTime;
            lastTime = now;
            accumulator += delta;

            let didUpdate = false;
            let steps = 0;
            while (accumulator >= frameInterval && steps < 2) {
                if (input.current) {
                    if (engine.status === GameStatus.PLAYING) {
                        const kbMove = input.current.getMovementVector();
                        const kbShoot = input.current.getShootingDirection();
                        const rawMove = {
                            x: (Math.abs(kbMove.x) > 0 ? kbMove.x : joyMove.current.x),
                            y: (Math.abs(kbMove.y) > 0 ? kbMove.y : joyMove.current.y)
                        };
                        const rawShoot = (kbShoot && (Math.abs(kbShoot.x) > 0 || Math.abs(kbShoot.y) > 0)) ? kbShoot : (Math.abs(joyShoot.current.x) > 0.2 || Math.abs(joyShoot.current.y) > 0.2) ? joyShoot.current : null;
                        const restartPressed = input.current.isRestartPressed();
                        const pause = isOnline ? false : input.current.isPausePressed();
                        const bomb = input.current.isBombPressed();
                        const restart = !isOnline ? restartPressed : false;
                        const isSpectating = isOnline && localDeadRef.current;
                        const hasFloorPrompt = engine.nextFloorPromptActive;
                        const move = (isSpectating || hasFloorPrompt) ? { x: 0, y: 0 } : rawMove;
                        const shoot = (isSpectating || hasFloorPrompt) ? null : rawShoot;
                        const bombSafe = (isSpectating || hasFloorPrompt) ? false : bomb;
                        const shotMeta = shoot ? {
                            damage: engine.player.stats.damage,
                            fireRate: engine.player.stats.fireRate,
                            shotSpeed: engine.player.stats.shotSpeed,
                            range: engine.player.stats.range,
                            knockback: engine.player.stats.knockback,
                            shotSpread: engine.player.stats.shotSpread,
                            bulletScale: engine.player.stats.bulletScale,
                            bulletShape: engine.player.stats.bulletShape,
                            shotMode: engine.player.stats.shotMode,
                            pierce: engine.player.stats.pierce,
                            bounce: engine.player.stats.bounce,
                            homing: engine.player.stats.homing,
                            explosive: engine.player.stats.explosive,
                            chain: engine.player.stats.chain,
                            gravityScale: engine.player.stats.gravityScale,
                            chargeRate: engine.player.stats.chargeRate,
                            impactDamage: engine.player.stats.impactDamage
                        } : undefined;
                        const shotMetaKey = shotMeta
                            ? `${shotMeta.damage}|${shotMeta.fireRate}|${shotMeta.shotSpeed}|${shotMeta.range}|${shotMeta.knockback}|${shotMeta.shotSpread}|${shotMeta.bulletScale}|${shotMeta.bulletShape}|${shotMeta.shotMode}|${shotMeta.pierce}|${shotMeta.bounce}|${shotMeta.homing}|${shotMeta.explosive}|${shotMeta.chain}|${shotMeta.gravityScale}|${shotMeta.chargeRate}|${shotMeta.impactDamage}`
                            : '';
                        latestInput.current = { move, shoot, bomb: bombSafe, pause, restart, shotMeta, shotMetaKey };
                        engine.update({ move, shoot, restart, pause, bomb: bombSafe }, frameInterval / 1000);

                        if (isOnline && isHost) {
                            if (restartPressed) {
                                restartHoldRef.current += 1;
                                if (restartHoldRef.current === 60) {
                                    onHostRestart();
                                }
                            } else {
                                restartHoldRef.current = 0;
                            }
                        }
                    }
                }
                accumulator -= frameInterval;
                didUpdate = true;
                steps++;
            }
            if (didUpdate) invalidate();
            requestAnimationFrame(loop);
        };
        const id = requestAnimationFrame(loop);
        return () => cancelAnimationFrame(id);
    }, [engine, input, joyMove, joyShoot, invalidate, fpsLock]);
    return null;
};

// --- SETTINGS CONFIG ---
const SETTING_ITEMS = [
    { id: 'lang', type: 'select' },
    { id: 'joystick', type: 'toggle' },
    { id: 'minimap', type: 'toggle' },
    { id: 'fpsLock', type: 'select' },
    { id: 'fps', type: 'toggle' },
    { id: 'fullscreen', type: 'toggle' },
    // Keys follow after this...
];

const ORDERED_KEYS = [
    'moveUp', 'moveDown', 'moveLeft', 'moveRight',
    'shootUp', 'shootDown', 'shootLeft', 'shootRight',
    'bomb',
    'restart', 'pause', 'toggleFullscreen'
] as (keyof KeyMap)[];

const DIFFICULTY_OPTIONS = [
    { id: 'NORMAL', labelKey: 'DIFFICULTY_NORMAL' },
    { id: 'HARD', labelKey: 'DIFFICULTY_HARD' }
] as const;

const SETTINGS_STORAGE_KEY = 'birth-settings';

export default function App() {
    const engineRef = useRef<GameEngine | null>(null);
    const inputRef = useRef<InputManager | null>(null);
    const joystickMoveRef = useRef<Vector2>({ x: 0, y: 0 });
    const joystickShootRef = useRef<Vector2>({ x: 0, y: 0 });
    const keyListRef = useRef<HTMLDivElement>(null);
    const containerRef = useRef<HTMLDivElement>(null);
    const prevRoomPosRef = useRef<{ x: number; y: number } | null>(null);

    const uiAssetLoader = useMemo(() => new AssetLoader(), []);

    const [displayDims, setDisplayDims] = useState({ width: 1, height: 1 });

    const [gameStats, setGameStats] = useState<{
        hp: number; maxHp: number; floor: number; score: number; seed: number; items: number; notification: string | null;
        dungeon: { x: number, y: number, type: string, visited: boolean }[];
        currentRoomPos: { x: number, y: number };
        stats?: GameStats; nearbyItem?: any; boss?: any;
        themeName?: string | null;
        restartTimer?: number;
        inventory?: ItemType[];
        keys?: number;
        bombs?: number;
        coins?: number;
        screenFlashTimer?: number;
        cameraShakeTimer?: number;
    } | null>(null);

    const [status, setStatus] = useState<GameStatus>(GameStatus.MENU);
    const [showSettings, setShowSettings] = useState(false);

    const [waitingForKey, setWaitingForKey] = useState<keyof KeyMap | null>(null);
    const [menuSelection, setMenuSelection] = useState(0);
    const [settingsSelection, setSettingsSelection] = useState(0);
    const [selectedCharIndex, setSelectedCharIndex] = useState(0);
    const [difficultyIndex, setDifficultyIndex] = useState(0);
    const [nextFloorSelection, setNextFloorSelection] = useState(0);
    const [floorTransition, setFloorTransition] = useState<{ phase: 'in' | 'out'; key: number } | null>(null);
    const floorRef = useRef<number | null>(null);
    const [onlineView, setOnlineView] = useState<'menu' | 'create' | 'join' | 'lobby'>('menu');
    const [roomId, setRoomId] = useState<string>('');
    const [joinRoomId, setJoinRoomId] = useState('');
    const [joinStatus, setJoinStatus] = useState<'idle' | 'loading' | 'error'>('idle');
    const [lobbySlots, setLobbySlots] = useState<(number | null)[]>([0, null, null, null]);
    const [localSlot, setLocalSlot] = useState(0);
    const [onlinePlayers, setOnlinePlayers] = useState<Record<string, { id: string; slot: number; characterId: string; ready: boolean }>>({});
    const [onlineHostId, setOnlineHostId] = useState<string>('');
    const [localPlayerId, setLocalPlayerId] = useState<string>('');
    const [wsStatus, setWsStatus] = useState<'idle' | 'connecting' | 'open' | 'closed' | 'error'>('idle');
    const [isOnlineSession, setIsOnlineSession] = useState(false);
    const [codexView, setCodexView] = useState<'menu' | 'items' | 'enemies' | 'bosses' | 'characters'>('menu');
    const [codexSelection, setCodexSelection] = useState(0);
    const [itemTooltip, setItemTooltip] = useState<{ name: string; desc: string; x: number; y: number } | null>(null);
    const [deadListVersion, setDeadListVersion] = useState(0);
    const loadProgress = () => {
        if (typeof window === 'undefined') return { bossClears: 0 };
        try {
            const raw = localStorage.getItem('birth-progress');
            if (!raw) return { bossClears: 0 };
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return { bossClears: 0 };
            return { bossClears: Number(parsed.bossClears) || 0 };
        } catch {
            return { bossClears: 0 };
        }
    };
    const [progress, setProgress] = useState(loadProgress());
    const lastFloorBroadcastRef = useRef<number | null>(null);
    const isOnlineSessionRef = useRef(false);
    const wsRef = useRef<WebSocket | null>(null);
    const seqRef = useRef(1);
    const roomIdRef = useRef('');
    const onlinePlayersRef = useRef<Record<string, { id: string; slot: number; characterId: string; ready: boolean }>>({});
    const localPlayerIdRef = useRef('');
    const onlineHostIdRef = useRef('');
    const latestInputRef = useRef<LocalInput>({ move: { x: 0, y: 0 }, shoot: null, bomb: false, pause: false, restart: false, shotMeta: undefined, shotMetaKey: '' });
    const lastSentInputRef = useRef<LocalInput | null>(null);
    const lastInputSendTimeRef = useRef(0);
    const networkTickRef = useRef(0);
    const lastServerTickRef = useRef(0);
    const onlineInGameRef = useRef(false);
    const hasSnapshotRef = useRef(false);
    const serverTickBaseRef = useRef(0);
    const serverTickTimeRef = useRef(0);
    const remotePrevPosRef = useRef<Record<string, { x: number; y: number }>>({});
    const remoteFireCooldownRef = useRef<Record<string, number>>({});
    const remoteChargeRef = useRef<Record<string, { timer: number; dir: Vector2 | null }>>({});
    const remoteShootDirRef = useRef<Record<string, Vector2>>({});
    const remoteLastMoveRef = useRef<Record<string, number>>({});
    const inputBufferRef = useRef<Map<number, Map<string, NetInput>>>(new Map());
    const lastInputByPlayerRef = useRef<Record<string, NetInput>>({});
    const replayTickRef = useRef(0);
    const remoteSimStateRef = useRef<Record<string, { id: string; x: number; y: number; w: number; h: number; characterId: string }>>({});
    const lastSnapshotTickRef = useRef(0);
    const lastRoomCoordRef = useRef<{ x: number; y: number } | null>(null);
    const lastRoomDirRef = useRef<Direction | null>(null);
    const localTickRef = useRef(0);
    const hashHistoryRef = useRef<Map<number, string>>(new Map());
    const suppressRoomBroadcastRef = useRef(false);
    const deadPlayersRef = useRef<Set<string>>(new Set());
    const localDeadRef = useRef(false);
    const deathMarkersRef = useRef<Set<string>>(new Set());
    const bossReviveSentRef = useRef<string | null>(null);
    const codexScrollRef = useRef<HTMLDivElement>(null);
    const codexItems = useMemo(() => [...ITEMS, ...DROPS], []);
    const tooltipClamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
    const handleItemTooltip = (e: React.MouseEvent, name: string, desc: string) => {
        if (!desc) return;
        const padding = 12;
        const maxWidth = 260;
        const maxHeight = 140;
        const x = tooltipClamp(e.clientX + 16, padding, window.innerWidth - maxWidth - padding);
        const y = tooltipClamp(e.clientY - 12, padding, window.innerHeight - maxHeight - padding);
        setItemTooltip({ name, desc, x, y });
    };
    const isCharacterUnlocked = (id: string) => {
        if (id === 'sniper') return progress.bossClears >= 1;
        if (id === 'void') return progress.bossClears >= 3;
        return true;
    };

    const [settings, setSettings] = useState<Settings>(() => {
        const isMobile = typeof window !== 'undefined' && (window.innerWidth <= 768 || /Mobi|Android/i.test(navigator.userAgent));
        const baseSettings: Settings = {
            language: Language.ZH_CN,
            showMinimap: true,
            showFPS: false,
            fpsLock: 60,
            isFullScreen: false,
            enableJoysticks: isMobile,
            keyMap: { ...DEFAULT_KEYMAP }
        };
        if (typeof window === 'undefined') return baseSettings;

        try {
            const storedRaw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
            if (!storedRaw) return baseSettings;
            const stored = JSON.parse(storedRaw);
            const langValues = Object.values(Language);
            const language = langValues.includes(stored.language) ? stored.language : baseSettings.language;
            const fpsLock = stored.fpsLock === 30 ? 30 : 60;
            return {
                ...baseSettings,
                language,
                showMinimap: stored.showMinimap ?? baseSettings.showMinimap,
                showFPS: stored.showFPS ?? baseSettings.showFPS,
                fpsLock,
                enableJoysticks: stored.enableJoysticks ?? baseSettings.enableJoysticks,
                keyMap: { ...baseSettings.keyMap, ...(stored.keyMap || {}) },
                isFullScreen: !!document.fullscreenElement
            };
        } catch {
            return baseSettings;
        }
    });

    const t = (key: string) => {
        if (key.includes(':')) {
            const parts = key.split(':');
            const name = TRANSLATIONS[settings.language][parts[0]] || parts[0];
            const desc = TRANSLATIONS[settings.language][parts[1]] || parts[1];
            return `${name}: ${desc}`;
        }
        return TRANSLATIONS[settings.language][key] || key;
    };

    useEffect(() => {
        const handleResize = () => {
            if (containerRef.current) {
                const { clientWidth, clientHeight } = containerRef.current;

                // Mobile Adaptation Constraint: 
                // The canvas should never exceed 90% of the available view port to ensure 
                // it doesn't touch the edges or interfere with browser UI/gestures.
                const MAX_RATIO = 0.90;
                const maxWidth = clientWidth * MAX_RATIO;
                const maxHeight = clientHeight * MAX_RATIO;

                const aspect = CONSTANTS.CANVAS_WIDTH / CONSTANTS.CANVAS_HEIGHT;

                // Try to fit by width
                let w = maxWidth;
                let h = w / aspect;

                // If resulting height is too tall, fit by height instead
                if (h > maxHeight) {
                    h = maxHeight;
                    w = h * aspect;
                }

                setDisplayDims({ width: Math.floor(w), height: Math.floor(h) });
            }
        };
        window.addEventListener('resize', handleResize);
        handleResize();
        const interval = setInterval(handleResize, 500);
        return () => {
            window.removeEventListener('resize', handleResize);
            clearInterval(interval);
        };
    }, [settings.enableJoysticks, status]);

    const toggleFullScreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => console.error(err));
        } else {
            if (document.exitFullscreen) document.exitFullscreen();
        }
    };

    useEffect(() => {
        const handleFsChange = () => setSettings(s => ({ ...s, isFullScreen: !!document.fullscreenElement }));
        document.addEventListener('fullscreenchange', handleFsChange);
        return () => document.removeEventListener('fullscreenchange', handleFsChange);
    }, []);

    useEffect(() => {
        if (typeof window === 'undefined') return;
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    }, [settings]);

    useEffect(() => { roomIdRef.current = roomId; }, [roomId]);
    useEffect(() => { onlinePlayersRef.current = onlinePlayers; }, [onlinePlayers]);
    useEffect(() => { localPlayerIdRef.current = localPlayerId; }, [localPlayerId]);
    useEffect(() => { onlineHostIdRef.current = onlineHostId; }, [onlineHostId]);
    useEffect(() => {
        isOnlineSessionRef.current = isOnlineSession;
    }, [isOnlineSession]);

    useEffect(() => {
        inputRef.current = new InputManager(settings.keyMap);
        engineRef.current = new GameEngine((stats) => {
            setGameStats(stats);
            if (engineRef.current?.status !== status) {
                setStatus(engineRef.current?.status || GameStatus.MENU);
            }
        });
        engineRef.current.cameraQuaternion = new THREE.Quaternion();
        return () => {
            inputRef.current?.destroy();
            wsRef.current?.close();
        };
    }, []);

    useEffect(() => {
        if (!engineRef.current) return;
        engineRef.current.onItemCollected = (item, room) => {
            if (!isOnlineSessionRef.current) return;
            const roomPos = room ? { x: room.x, y: room.y } : undefined;
            sendWs('game.item_picked', {
                itemId: item.id,
                x: item.x + item.w / 2,
                y: item.y + item.h / 2,
                itemType: item.itemType,
                choiceGroupId: item.choiceGroupId,
                room: roomPos
            });
        };
        engineRef.current.onPlayerDead = (x, y) => {
            if (!isOnlineSession) return;
            if (localDeadRef.current) return;
            const playerId = localPlayerIdRef.current;
            const label = `PLAYER ${(onlinePlayersRef.current[playerId]?.slot ?? 0) + 1}`;
            localDeadRef.current = true;
            engineRef.current!.deadLocal = true;
            engineRef.current!.screenFlashTimer = 0;
            engineRef.current!.cameraShakeTimer = 0;
            deadPlayersRef.current.add(playerId);
            addDeathMarker(playerId, x, y, label);
            sendWs('game.player_dead', { playerId, x, y, label });
            setDeadListVersion(v => v + 1);
        };
    }, [isOnlineSession]);

    useEffect(() => { if (inputRef.current) inputRef.current.updateKeyMap(settings.keyMap); }, [settings.keyMap]);

    useEffect(() => {
        const currentFloor = gameStats?.floor ?? null;
        if (currentFloor === null) return;
        if (floorRef.current === null) {
            floorRef.current = currentFloor;
            return;
        }
        if (floorRef.current !== currentFloor) {
            floorRef.current = currentFloor;
            const transitionKey = Date.now();
            setFloorTransition({ phase: 'out', key: transitionKey });
            const toIn = setTimeout(() => setFloorTransition({ phase: 'in', key: transitionKey }), 1000);
            const toClear = setTimeout(() => setFloorTransition(null), 2000);
            return () => { clearTimeout(toIn); clearTimeout(toClear); };
        }
    }, [gameStats?.floor]);

    // Key Rebinding Listener
    useEffect(() => {
        if (!waitingForKey) return;
        const handleRebind = (e: KeyboardEvent) => {
            e.preventDefault(); e.stopPropagation();
            const code = e.code;
            if (code === 'Escape') { setWaitingForKey(null); return; }
            setSettings(prev => ({ ...prev, keyMap: { ...prev.keyMap, [waitingForKey]: code } }));
            setWaitingForKey(null);
        };
        window.addEventListener('keydown', handleRebind, { once: true });
        return () => window.removeEventListener('keydown', handleRebind);
    }, [waitingForKey]);

    useEffect(() => {
        if (status === GameStatus.GAME_OVER || status === GameStatus.VICTORY) {
            onlineInGameRef.current = false;
        }
    }, [status]);

    useEffect(() => {
        if (gameStats?.nextFloorPrompt) {
            setNextFloorSelection(0);
        }
    }, [gameStats?.nextFloorPrompt]);

    useEffect(() => {
        if (!isOnlineSession || status !== GameStatus.GAME_OVER) return;
        if (localDeadRef.current) return;
        const playerId = localPlayerIdRef.current;
        const label = `PLAYER ${(onlinePlayersRef.current[playerId]?.slot ?? 0) + 1}`;
        if (engineRef.current) {
            const x = engineRef.current.player.x + engineRef.current.player.w / 2;
            const y = engineRef.current.player.y + engineRef.current.player.h / 2;
            localDeadRef.current = true;
            if (engineRef.current) {
                engineRef.current.deadLocal = true;
                engineRef.current.screenFlashTimer = 0;
                engineRef.current.cameraShakeTimer = 0;
            }
            deadPlayersRef.current.add(playerId);
            addDeathMarker(playerId, x, y, label);
            sendWs('game.player_dead', { playerId, x, y, label });
            setDeadListVersion(v => v + 1);
        }
    }, [status, isOnlineSession]);

    useEffect(() => {
        if (!isOnlineSession || status !== GameStatus.PLAYING) return;
        if (localDeadRef.current) return;
        if (!gameStats || gameStats.hp > 0) return;
        const playerId = localPlayerIdRef.current;
        const label = `PLAYER ${(onlinePlayersRef.current[playerId]?.slot ?? 0) + 1}`;
        if (engineRef.current) {
            const x = engineRef.current.player.x + engineRef.current.player.w / 2;
            const y = engineRef.current.player.y + engineRef.current.player.h / 2;
            localDeadRef.current = true;
            engineRef.current.deadLocal = true;
            engineRef.current.screenFlashTimer = 0;
            engineRef.current.cameraShakeTimer = 0;
            deadPlayersRef.current.add(playerId);
            addDeathMarker(playerId, x, y, label);
            sendWs('game.player_dead', { playerId, x, y, label });
            setDeadListVersion(v => v + 1);
        }
    }, [status, isOnlineSession, gameStats?.hp]);

    useEffect(() => {
        if (!onlineInGameRef.current || status !== GameStatus.PLAYING) return;
        const tickInterval = setInterval(() => {
            localTickRef.current += 1;
        }, 1000 / 60);
        const interval = setInterval(() => {
            const ws = wsRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            if (!onlineInGameRef.current) return;
            if (localDeadRef.current) return;

            const now = performance.now();
            const latest = latestInputRef.current;
            const lastSent = lastSentInputRef.current;
            const heartbeatDue = now - lastInputSendTimeRef.current >= 100;

            const changed =
                !lastSent ||
                lastSent.move.x !== latest.move.x ||
                lastSent.move.y !== latest.move.y ||
                (lastSent.shoot?.x ?? 0) !== (latest.shoot?.x ?? 0) ||
                (lastSent.shoot?.y ?? 0) !== (latest.shoot?.y ?? 0) ||
                lastSent.bomb !== latest.bomb ||
                lastSent.pause !== latest.pause ||
                lastSent.restart !== latest.restart ||
                lastSent.shotMetaKey !== latest.shotMetaKey;

            if (!changed && !heartbeatDue) return;

            const nextTick = Math.max(1, localTickRef.current);
            lastInputSendTimeRef.current = now;
            lastSentInputRef.current = { ...latest };

            const outgoing: NetInput = {
                move: latest.move,
                shoot: latest.shoot,
                bomb: latest.bomb,
                pause: latest.pause,
                restart: latest.restart,
                shotMeta: latest.shotMeta
            };
            ws.send(JSON.stringify({
                t: 'game.input',
                roomId: roomIdRef.current,
                seq: seqRef.current++,
                clientTime: Date.now(),
                payload: {
                    tick: nextTick,
                    input: outgoing
                }
            }));
        }, 16);
        return () => {
            clearInterval(interval);
            clearInterval(tickInterval);
        };
    }, [roomId, status]);

    useEffect(() => {
        if (!engineRef.current) return;
        engineRef.current.onlineIsHost = localPlayerIdRef.current === onlineHostIdRef.current;
    }, [isOnlineSession, onlineHostId, localPlayerId]);

    useEffect(() => {
        if (!isOnlineSession) return;
        const interval = setInterval(() => {
            const ws = wsRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            if (!engineRef.current) return;
            const x = engineRef.current.player.x + engineRef.current.player.w / 2;
            const y = engineRef.current.player.y + engineRef.current.player.h / 2;
            ws.send(JSON.stringify({
                t: 'game.heartbeat',
                roomId: roomIdRef.current,
                seq: seqRef.current++,
                clientTime: Date.now(),
                payload: { x, y }
            }));
        }, 1000);
        return () => clearInterval(interval);
    }, [roomId, isOnlineSession]);

    useEffect(() => {
        if (!onlineInGameRef.current || status !== GameStatus.PLAYING) return;
        const interval = setInterval(() => {
            const hash = computeStateHash();
            if (!hash) return;
            const tick = localTickRef.current;
            hashHistoryRef.current.set(tick, hash);
            if (hashHistoryRef.current.size > 240) {
                const oldest = Math.min(...hashHistoryRef.current.keys());
                hashHistoryRef.current.delete(oldest);
            }
            sendWs('game.hash', { tick, hash });
        }, 3000);
        return () => clearInterval(interval);
    }, [roomId, status]);

    useEffect(() => {
        if (!onlineInGameRef.current || status !== GameStatus.PLAYING) return;
        if (localPlayerIdRef.current !== onlineHostIdRef.current) return;
        const interval = setInterval(() => {
            const sync = buildStateSync();
            if (!sync) return;
            sendWs('game.state_sync', sync);
        }, 3000);
        return () => clearInterval(interval);
    }, [roomId, status]);

    useEffect(() => {
        if (!onlineInGameRef.current || status !== GameStatus.PLAYING) return;
        const interval = setInterval(() => {
            const ws = wsRef.current;
            if (!ws || ws.readyState !== WebSocket.OPEN) return;
            if (!engineRef.current) return;
            const x = engineRef.current.player.x;
            const y = engineRef.current.player.y;
            ws.send(JSON.stringify({
                t: 'game.position',
                roomId: roomIdRef.current,
                seq: seqRef.current++,
                clientTime: Date.now(),
                payload: { x, y }
            }));
        }, 1000);
        return () => clearInterval(interval);
    }, [roomId, status]);

    useEffect(() => {
        if (!isOnlineSession || status !== GameStatus.PLAYING) return;
        if (localPlayerIdRef.current !== onlineHostIdRef.current) return;
        if (!gameStats?.floor || !gameStats.seed) return;
        if (lastFloorBroadcastRef.current === gameStats.floor) return;
        lastFloorBroadcastRef.current = gameStats.floor;
        sendWs('game.next_floor', { floor: gameStats.floor, seed: gameStats.seed, room: gameStats.currentRoomPos });
    }, [gameStats?.floor, gameStats?.seed, isOnlineSession, status]);

    useEffect(() => {
        if (!onlineInGameRef.current || status !== GameStatus.PLAYING) return;
        const interval = setInterval(() => {
            const targetTick = getEstimatedServerTick();
            const localId = localPlayerIdRef.current;
            const playerMap = onlinePlayersRef.current;
            let steps = 0;
            while (replayTickRef.current < targetTick && steps < 12) {
                replayTickRef.current += 1;
                const tick = replayTickRef.current;
                const inputMap = inputBufferRef.current.get(tick);
                Object.values(playerMap).forEach(p => {
                    if (p.id === localId) return;
                    const input = inputMap?.get(p.id) ?? lastInputByPlayerRef.current[p.id] ?? {};
                    lastInputByPlayerRef.current[p.id] = input;
                    const sim = remoteSimStateRef.current[p.id];
                    if (!sim) return;
                    const characterId = p.characterId || 'alpha';
                    const baseStats = CHARACTERS.find(c => c.id === characterId)?.baseStats || CHARACTERS[0].baseStats;
                    const stats = input.shotMeta ?? {
                        damage: baseStats.damage,
                        fireRate: baseStats.fireRate,
                        shotSpeed: baseStats.shotSpeed,
                        range: baseStats.range,
                        knockback: baseStats.knockback,
                        shotSpread: baseStats.shotSpread,
                        bulletScale: baseStats.bulletScale,
                        bulletShape: baseStats.bulletShape,
                        shotMode: baseStats.shotMode,
                        pierce: baseStats.pierce,
                        bounce: baseStats.bounce,
                        homing: baseStats.homing,
                        explosive: baseStats.explosive,
                        chain: baseStats.chain,
                        gravityScale: baseStats.gravityScale,
                        chargeRate: baseStats.chargeRate,
                        impactDamage: baseStats.impactDamage
                    };
                    const move = normalizeMove(input.move);
                    sim.x = clamp(sim.x + move.x * baseStats.speed, 0, CONSTANTS.CANVAS_WIDTH);
                    sim.y = clamp(sim.y + move.y * baseStats.speed, 0, CONSTANTS.CANVAS_HEIGHT);

                    const shoot = input.shoot;
                    const cd = remoteFireCooldownRef.current[p.id] ?? 0;
                    if (shoot && (Math.abs(shoot.x) > 0 || Math.abs(shoot.y) > 0)) {
                        const len = Math.hypot(shoot.x, shoot.y) || 1;
                        const dir = { x: shoot.x / len, y: shoot.y / len };
                        remoteShootDirRef.current[p.id] = dir;
                        const shotMode = stats.shotMode ?? 'normal';
                        if (shotMode === 'charge') {
                            const state = remoteChargeRef.current[p.id] ?? { timer: 0, dir: null };
                            state.timer = Math.min(1.4, state.timer + (1 / 60) * Math.max(0.2, stats.chargeRate ?? 1));
                            state.dir = dir;
                            remoteChargeRef.current[p.id] = state;
                            remoteFireCooldownRef.current[p.id] = Math.max(0, cd - 1);
                        } else if (cd <= 0) {
                            const spawnX = sim.x + sim.w / 2;
                            const spawnY = sim.y + sim.h / 2;
                            engineRef.current?.spawnRemoteProjectile(spawnX, spawnY, dir, stats);
                            remoteFireCooldownRef.current[p.id] = stats.fireRate;
                        } else {
                            remoteFireCooldownRef.current[p.id] = cd - 1;
                        }
                    } else {
                        const shotMode = stats.shotMode ?? 'normal';
                        if (shotMode === 'charge') {
                            const state = remoteChargeRef.current[p.id];
                            if (state && state.timer > 0 && cd <= 0 && state.dir) {
                                const chargeRatio = Math.min(1, state.timer / 0.9);
                                const chargedStats = {
                                    ...stats,
                                    damage: stats.damage * (1 + chargeRatio * 1.5),
                                    range: stats.range * (1 + chargeRatio * 0.6),
                                    shotSpeed: stats.shotSpeed * (1 + chargeRatio * 0.4),
                                    bulletScale: stats.bulletScale + chargeRatio * 0.4
                                };
                                const spawnX = sim.x + sim.w / 2;
                                const spawnY = sim.y + sim.h / 2;
                                engineRef.current?.spawnRemoteProjectile(spawnX, spawnY, state.dir, chargedStats);
                                remoteFireCooldownRef.current[p.id] = Math.max(10, Math.round(stats.fireRate * (1.2 + chargeRatio)));
                            } else {
                                remoteFireCooldownRef.current[p.id] = Math.max(0, cd - 1);
                            }
                            remoteChargeRef.current[p.id] = { timer: 0, dir: null };
                        } else {
                            remoteFireCooldownRef.current[p.id] = Math.max(0, cd - 1);
                        }
                    }

                    if (input.bomb) {
                        engineRef.current?.spawnRemoteBombFx(sim.x, sim.y);
                    }
                });

                if (tick > 2) inputBufferRef.current.delete(tick - 2);
                steps += 1;
            }

            const remotes = Object.values(remoteSimStateRef.current).filter(p => p.id !== localId);
            if (remotes.length) {
                engineRef.current?.syncRemotePlayers(remotes);
            }
        }, 1000 / 60);
        return () => clearInterval(interval);
    }, [roomId, status]);

    useEffect(() => {
        if (!onlineInGameRef.current || !gameStats?.currentRoomPos) return;
        if (suppressRoomBroadcastRef.current) {
            suppressRoomBroadcastRef.current = false;
            prevRoomPosRef.current = { ...gameStats.currentRoomPos };
            return;
        }
        if (!prevRoomPosRef.current) {
            prevRoomPosRef.current = { ...gameStats.currentRoomPos };
            return;
        }
        const dx = gameStats.currentRoomPos.x - prevRoomPosRef.current.x;
        const dy = gameStats.currentRoomPos.y - prevRoomPosRef.current.y;
        if (dx !== 0 || dy !== 0) {
            const dir = dx === 1 ? 'RIGHT' : dx === -1 ? 'LEFT' : dy === 1 ? 'DOWN' : 'UP';
            sendWs('game.enter_room', { dir, to: { ...gameStats.currentRoomPos } });
            prevRoomPosRef.current = { ...gameStats.currentRoomPos };
        }
    }, [gameStats?.currentRoomPos, gameStats?.floor, roomId]);

    useEffect(() => {
        if (!isOnlineSession) return;
        if (localPlayerIdRef.current !== onlineHostIdRef.current) return;
        const engine = engineRef.current;
        if (!engine || !engine.currentRoom) return;
        if (engine.currentRoom.type !== 'BOSS') return;
        if (!engine.currentRoom.cleared) return;
        if (deadPlayersRef.current.size === 0) return;
        const roomKey = `${engine.floorLevel}:${engine.currentRoom.x},${engine.currentRoom.y}`;
        if (bossReviveSentRef.current === roomKey) return;
        bossReviveSentRef.current = roomKey;
        const reviveX = CONSTANTS.TILE_SIZE + 12;
        const reviveY = CONSTANTS.CANVAS_HEIGHT - CONSTANTS.TILE_SIZE - engine.player.h - 12;
        const playerIds = Array.from(deadPlayersRef.current);
        sendWs('game.revive', { playerIds, x: reviveX, y: reviveY });
    }, [gameStats?.currentRoomPos, gameStats?.floor, isOnlineSession, deadListVersion]);

    useEffect(() => {
        if (gameStats?.notification === 'NOTIF_UNLOCK_PROGRESS') {
            setProgress(loadProgress());
        }
    }, [gameStats?.notification]);

    const startGame = () => {
        if (engineRef.current) {
            if (!isCharacterUnlocked(CHARACTERS[selectedCharIndex].id)) {
                engineRef.current.notification = 'NOTIF_LOCKED_CHAR';
                engineRef.current.notificationTimer = 90;
                return;
            }
            setIsOnlineSession(false);
            engineRef.current.startNewGame(CHARACTERS[selectedCharIndex].id, DIFFICULTY_OPTIONS[difficultyIndex].id);
            setStatus(GameStatus.PLAYING);
            setShowSettings(false);
        }
    };

    const getEntrancePosition = (dir: 'UP' | 'DOWN' | 'LEFT' | 'RIGHT', index: number, count: number, w: number, h: number) => {
        const cx = CONSTANTS.CANVAS_WIDTH / 2;
        const cy = CONSTANTS.CANVAS_HEIGHT / 2;
        const offset = CONSTANTS.TILE_SIZE + 16;
        const doorW = CONSTANTS.TILE_SIZE * 3;
        const minX = cx - doorW / 2;
        const maxX = cx + doorW / 2 - w;
        const minY = cy - doorW / 2;
        const maxY = cy + doorW / 2 - h;
        const t = count <= 1 ? 0.5 : index / (count - 1);
        const spreadX = minX + (maxX - minX) * t;
        const spreadY = minY + (maxY - minY) * t;

        if (dir === 'UP') return { x: spreadX, y: CONSTANTS.CANVAS_HEIGHT - offset - h };
        if (dir === 'DOWN') return { x: spreadX, y: offset };
        if (dir === 'LEFT') return { x: CONSTANTS.CANVAS_WIDTH - offset - w, y: spreadY };
        return { x: offset, y: spreadY };
    };

    const normalizeMove = (move?: Vector2) => {
        if (!move) return { x: 0, y: 0 };
        const len = Math.hypot(move.x, move.y);
        if (len <= 1 || len === 0) return move;
        return { x: move.x / len, y: move.y / len };
    };

    const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));

    const getEstimatedServerTick = () => localTickRef.current;

    const hashString = (value: string) => {
        let hash = 5381;
        for (let i = 0; i < value.length; i += 1) {
            hash = (hash * 33) ^ value.charCodeAt(i);
        }
        return (hash >>> 0).toString(16);
    };

    const addDeathMarker = (playerId: string, x: number, y: number, label: string) => {
        if (!engineRef.current) return;
        const markerId = `skull_${playerId}`;
        if (deathMarkersRef.current.has(markerId)) return;
        deathMarkersRef.current.add(markerId);
        engineRef.current.entities.push({
            id: markerId,
            type: EntityType.SKULL,
            x: x - 12,
            y: y - 12,
            w: 24,
            h: 24,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: '#ffffff',
            markedForDeletion: false,
            label
        } as any);
        setDeadListVersion(v => v + 1);
    };

    const removeDeathMarker = (playerId: string) => {
        if (!engineRef.current) return;
        const markerId = `skull_${playerId}`;
        if (!deathMarkersRef.current.has(markerId)) return;
        deathMarkersRef.current.delete(markerId);
        engineRef.current.entities = engineRef.current.entities.filter(e => e.id !== markerId);
        setDeadListVersion(v => v + 1);
    };

    const applyItemPickup = (payload: any) => {
        if (!engineRef.current || !payload) return;
        const itemId = payload.itemId;
        const x = typeof payload.x === 'number' ? payload.x : null;
        const y = typeof payload.y === 'number' ? payload.y : null;
        const itemType = payload.itemType;
        const choiceGroupId = payload.choiceGroupId;
        const roomPos = payload.room;
        const roomRef = roomPos
            ? engineRef.current.dungeon.find(r => r.x === roomPos.x && r.y === roomPos.y)
            : engineRef.current.currentRoom;
        if (roomRef) {
            roomRef.visited = true;
            if (roomRef.type === 'ITEM') {
                roomRef.itemCollected = true;
            }
        }
        const threshold = CONSTANTS.ITEM_SIZE * 0.75;
        engineRef.current.entities = engineRef.current.entities.filter(e => {
            if (e.type !== EntityType.ITEM) return true;
            const item = e as any;
            if (itemId && item.id === itemId) return false;
            if (choiceGroupId && item.choiceGroupId === choiceGroupId) return false;
            if (!choiceGroupId && itemType && item.itemType !== itemType) return true;
            if (x !== null && y !== null) {
                const dx = (item.x + item.w / 2) - x;
                const dy = (item.y + item.h / 2) - y;
                if (Math.hypot(dx, dy) <= threshold) return false;
            }
            return true;
        });
        if (roomRef?.savedEntities) {
            roomRef.savedEntities = roomRef.savedEntities.filter(e => {
                if (e.type !== EntityType.ITEM) return true;
                const item = e as any;
                if (itemId && item.id === itemId) return false;
                if (choiceGroupId && item.choiceGroupId === choiceGroupId) return false;
                if (!choiceGroupId && itemType && item.itemType !== itemType) return true;
                if (x !== null && y !== null) {
                    const dx = (item.x + item.w / 2) - x;
                    const dy = (item.y + item.h / 2) - y;
                    if (Math.hypot(dx, dy) <= threshold) return false;
                }
                return true;
            });
        }
    };

    const buildStateSync = () => {
        if (!engineRef.current) return null;
        const engine = engineRef.current;
        const room = engine.currentRoom;
        const players = [
            {
                id: localPlayerIdRef.current,
                x: engine.player.x,
                y: engine.player.y,
                w: engine.player.w,
                h: engine.player.h,
                characterId: engine.characterId
            },
            ...Object.values(remoteSimStateRef.current).map(p => ({
                id: p.id,
                x: p.x,
                y: p.y,
                w: p.w,
                h: p.h,
                characterId: p.characterId
            }))
        ];
        return {
            tick: localTickRef.current,
            state: {
                seed: engine.baseSeed,
                floor: engine.floorLevel,
                score: engine.score,
                room: room
                    ? {
                        x: room.x,
                        y: room.y,
                        type: room.type,
                        cleared: room.cleared,
                        forcedOpen: room.forcedOpen,
                        visited: room.visited,
                        doors: room.doors,
                        itemCollected: room.itemCollected,
                        doorAnim: room.doorAnim ?? null
                    }
                    : null,
                players,
                deadPlayers: Array.from(deadPlayersRef.current),
                entities: engine.entities.map(e => ({ ...e }))
            }
        };
    };

    const applyStateSync = (payload: any) => {
        if (!engineRef.current || !payload?.state) return;
        const engine = engineRef.current;
        const state = payload.state;
        if (state.seed !== undefined) engine.baseSeed = state.seed;
        if (typeof state.floor === 'number' && state.floor !== engine.floorLevel) {
            engine.loadFloor(state.floor);
        } else if (typeof state.floor === 'number') {
            engine.floorLevel = state.floor;
        }
        if (typeof state.score === 'number') engine.score = state.score;

        if (state.room) {
            const target = engine.dungeon.find(r => r.x === state.room.x && r.y === state.room.y);
            if (target) {
                target.cleared = !!state.room.cleared;
                target.forcedOpen = !!state.room.forcedOpen;
                target.visited = !!state.room.visited;
                if (state.room.itemCollected !== undefined) target.itemCollected = !!state.room.itemCollected;
                if (state.room.doors) target.doors = { ...target.doors, ...state.room.doors };
                if (state.room.doorAnim) target.doorAnim = state.room.doorAnim;
                engine.currentRoom = target;
                lastRoomCoordRef.current = { x: target.x, y: target.y };
                prevRoomPosRef.current = { x: target.x, y: target.y };
            }
        }

        if (Array.isArray(state.deadPlayers)) {
            deadPlayersRef.current = new Set(state.deadPlayers);
            const localId = localPlayerIdRef.current;
            const isDead = deadPlayersRef.current.has(localId);
            localDeadRef.current = isDead;
            if (engineRef.current) engineRef.current.deadLocal = isDead;
            deathMarkersRef.current = new Set(state.deadPlayers.map((id: string) => `skull_${id}`));
            setDeadListVersion(v => v + 1);
        }

        if (Array.isArray(state.players)) {
            const localId = localPlayerIdRef.current;
            remoteSimStateRef.current = {};
            const remoteList: { id: string; x: number; y: number; w: number; h: number; characterId: string }[] = [];
            state.players.forEach((p: any) => {
                if (!p || !p.id) return;
                if (deadPlayersRef.current.has(p.id)) {
                    return;
                }
                if (p.id === localId) {
                    engine.player.x = p.x ?? engine.player.x;
                    engine.player.y = p.y ?? engine.player.y;
                    engine.player.w = p.w ?? engine.player.w;
                    engine.player.h = p.h ?? engine.player.h;
                } else {
                    remoteSimStateRef.current[p.id] = { ...p };
                    remoteList.push({ ...p });
                }
            });
            engine.syncRemotePlayers(remoteList);
        }

        if (Array.isArray(state.entities)) {
            engine.entities = state.entities.map((e: any) => ({ ...e }));
        }
    };

    const computeStateHash = () => {
        if (!engineRef.current) return null;
        const engine = engineRef.current;
        const entities = engine.entities
            .map(e => ({
                type: e.type,
                x: Math.round(e.x),
                y: Math.round(e.y),
                w: Math.round(e.w),
                h: Math.round(e.h),
                hp: (e as any).hp ?? undefined,
                enemyType: (e as any).enemyType ?? undefined,
                bossId: (e as any).bossId ?? undefined
            }))
            .sort((a, b) => {
                const ta = `${a.type}-${a.enemyType ?? ''}-${a.bossId ?? ''}-${a.x}-${a.y}-${a.w}-${a.h}-${a.hp ?? 0}`;
                const tb = `${b.type}-${b.enemyType ?? ''}-${b.bossId ?? ''}-${b.x}-${b.y}-${b.w}-${b.h}-${b.hp ?? 0}`;
                return ta.localeCompare(tb);
            });
        const room = engine.currentRoom;
        const players = [
            { id: localPlayerIdRef.current, x: Math.round(engine.player.x), y: Math.round(engine.player.y) },
            ...Object.values(remoteSimStateRef.current).map(p => ({ id: p.id, x: Math.round(p.x), y: Math.round(p.y) }))
        ].sort((a, b) => a.id.localeCompare(b.id));
        const data = JSON.stringify({
            seed: engine.baseSeed,
            floor: engine.floorLevel,
            score: engine.score,
            room: room ? { x: room.x, y: room.y, type: room.type, cleared: room.cleared } : null,
            players,
            entities
        });
        return hashString(data);
    };

    const applyRoomTransition = (dir: Direction, actorId?: string, to?: { x: number; y: number }) => {
        if (!engineRef.current) return;
        const isLocalHost = localPlayerIdRef.current === onlineHostIdRef.current;
        const isLocalActor = actorId && actorId === localPlayerIdRef.current;
        if (actorId && !isLocalActor) {
            suppressRoomBroadcastRef.current = true;
        }
        const current = engineRef.current.currentRoom;
        if (!current) return;
        const shouldEnter = !(isLocalHost && isLocalActor);
        const dx = dir === Direction.RIGHT ? 1 : dir === Direction.LEFT ? -1 : 0;
        const dy = dir === Direction.DOWN ? 1 : dir === Direction.UP ? -1 : 0;
        const target = shouldEnter
            ? engineRef.current.dungeon.find(r => r.x === (to?.x ?? current.x + dx) && r.y === (to?.y ?? current.y + dy))
            : current;
        if (!target) return;

        if (shouldEnter) {
            if (target.x !== current.x || target.y !== current.y) {
                engineRef.current.enterRoom(target, dir);
            }
        }
        lastRoomCoordRef.current = { x: target.x, y: target.y };
        lastRoomDirRef.current = dir;
        prevRoomPosRef.current = { x: target.x, y: target.y };

        const playerMap = onlinePlayersRef.current;
        const ordered = Object.values(playerMap).sort((a, b) => a.slot - b.slot);
        ordered.forEach((p, index) => {
            const pos = getEntrancePosition(dir, index, ordered.length, 32, 32);
            if (p.id === localPlayerIdRef.current) {
                engineRef.current!.player.x = pos.x;
                engineRef.current!.player.y = pos.y;
            } else if (remoteSimStateRef.current[p.id]) {
                remoteSimStateRef.current[p.id].x = pos.x;
                remoteSimStateRef.current[p.id].y = pos.y;
            }
        });
        const remotes = Object.values(remoteSimStateRef.current).filter(p => p.id !== localPlayerIdRef.current);
        if (remotes.length) {
            engineRef.current.syncRemotePlayers(remotes);
        }
    };

    const connectWs = () => {
        if (wsRef.current && (wsRef.current.readyState === WebSocket.OPEN || wsRef.current.readyState === WebSocket.CONNECTING)) {
            return wsRef.current;
        }
        const ws = new WebSocket('wss://birth-relay.sid.mom');
        wsRef.current = ws;
        setWsStatus('connecting');

        ws.onopen = () => setWsStatus('open');
        ws.onclose = () => setWsStatus('closed');
        ws.onerror = () => setWsStatus('error');
        const applyInputToSim = (playerId: string, input: NetInput) => {
            const sim = remoteSimStateRef.current[playerId];
            if (!sim) return;
            const playerMeta = onlinePlayersRef.current[playerId];
            const characterId = playerMeta?.characterId || 'alpha';
            const baseStats = CHARACTERS.find(c => c.id === characterId)?.baseStats || CHARACTERS[0].baseStats;
            const stats = input.shotMeta ?? {
                damage: baseStats.damage,
                fireRate: baseStats.fireRate,
                shotSpeed: baseStats.shotSpeed,
                range: baseStats.range,
                knockback: baseStats.knockback,
                shotSpread: baseStats.shotSpread,
                bulletScale: baseStats.bulletScale,
                bulletShape: baseStats.bulletShape,
                shotMode: baseStats.shotMode,
                pierce: baseStats.pierce,
                bounce: baseStats.bounce,
                homing: baseStats.homing,
                explosive: baseStats.explosive,
                chain: baseStats.chain,
                gravityScale: baseStats.gravityScale,
                chargeRate: baseStats.chargeRate,
                impactDamage: baseStats.impactDamage
            };
            const move = normalizeMove(input.move);
            sim.x = clamp(sim.x + move.x * baseStats.speed, 0, CONSTANTS.CANVAS_WIDTH);
            sim.y = clamp(sim.y + move.y * baseStats.speed, 0, CONSTANTS.CANVAS_HEIGHT);

            const shoot = input.shoot;
            const cd = remoteFireCooldownRef.current[playerId] ?? 0;
            if (shoot && (Math.abs(shoot.x) > 0 || Math.abs(shoot.y) > 0)) {
                const len = Math.hypot(shoot.x, shoot.y) || 1;
                const dir = { x: shoot.x / len, y: shoot.y / len };
                remoteShootDirRef.current[playerId] = dir;
                const shotMode = stats.shotMode ?? 'normal';
                if (shotMode === 'charge') {
                    const state = remoteChargeRef.current[playerId] ?? { timer: 0, dir: null };
                    state.timer = Math.min(1.4, state.timer + (1 / 60) * Math.max(0.2, stats.chargeRate ?? 1));
                    state.dir = dir;
                    remoteChargeRef.current[playerId] = state;
                    remoteFireCooldownRef.current[playerId] = Math.max(0, cd - 1);
                } else if (cd <= 0) {
                    const spawnX = sim.x + sim.w / 2;
                    const spawnY = sim.y + sim.h / 2;
                    engineRef.current?.spawnRemoteProjectile(spawnX, spawnY, dir, stats);
                    remoteFireCooldownRef.current[playerId] = stats.fireRate;
                } else {
                    remoteFireCooldownRef.current[playerId] = cd - 1;
                }
            } else {
                const shotMode = stats.shotMode ?? 'normal';
                if (shotMode === 'charge') {
                    const state = remoteChargeRef.current[playerId];
                    if (state && state.timer > 0 && cd <= 0 && state.dir) {
                        const chargeRatio = Math.min(1, state.timer / 0.9);
                        const chargedStats = {
                            ...stats,
                            damage: stats.damage * (1 + chargeRatio * 1.5),
                            range: stats.range * (1 + chargeRatio * 0.6),
                            shotSpeed: stats.shotSpeed * (1 + chargeRatio * 0.4),
                            bulletScale: stats.bulletScale + chargeRatio * 0.4
                        };
                        const spawnX = sim.x + sim.w / 2;
                        const spawnY = sim.y + sim.h / 2;
                        engineRef.current?.spawnRemoteProjectile(spawnX, spawnY, state.dir, chargedStats);
                        remoteFireCooldownRef.current[playerId] = Math.max(10, Math.round(stats.fireRate * (1.2 + chargeRatio)));
                    } else {
                        remoteFireCooldownRef.current[playerId] = Math.max(0, cd - 1);
                    }
                    remoteChargeRef.current[playerId] = { timer: 0, dir: null };
                } else {
                    remoteFireCooldownRef.current[playerId] = Math.max(0, cd - 1);
                }
            }

            if (input.bomb) {
                engineRef.current?.spawnRemoteBombFx(sim.x, sim.y);
            }
        };
        const applyRemoteInput = (playerId: string | undefined, input: any, tick?: number) => {
            if (!playerId || !input || typeof input !== 'object') return;
            if (typeof tick !== 'number') return;
            lastInputByPlayerRef.current[playerId] = input as NetInput;
            if (tick > localTickRef.current) {
                localTickRef.current = tick;
            }
            if (tick <= replayTickRef.current) {
                applyInputToSim(playerId, input as NetInput);
                return;
            }
            if (!inputBufferRef.current.has(tick)) {
                inputBufferRef.current.set(tick, new Map());
            }
            inputBufferRef.current.get(tick)?.set(playerId, input as NetInput);
        };
        ws.onmessage = (evt) => {
            let msg: any;
            try { msg = JSON.parse(evt.data); } catch { return; }
            const t = msg.t;
            const payload = msg.payload || {};

            if (t === 'room.created') {
                const nextRoomId = msg.roomId || payload.roomId;
                const hostId = payload.hostId || '';
                setRoomId(nextRoomId || '');
                setOnlineHostId(hostId);
                setLocalPlayerId(hostId);
                setOnlinePlayers({
                    [hostId]: { id: hostId, slot: 0, characterId: 'alpha', ready: false }
                });
                setLobbySlots([0, null, null, null]);
                setLocalSlot(0);
                setOnlineView('lobby');
            }

            if (t === 'room.joined') {
                const nextRoomId = msg.roomId || payload.roomId;
                setRoomId(nextRoomId || '');
                setOnlineHostId(payload.hostId || '');
                setLocalPlayerId(payload.playerId || '');
                const list = (payload.players || []) as { id: string; slot: number; characterId: string; ready: boolean }[];
                const map: Record<string, { id: string; slot: number; characterId: string; ready: boolean }> = {};
                const slots: (number | null)[] = [null, null, null, null];
                list.forEach(p => {
                    map[p.id] = p;
                    const idx = CHARACTERS.findIndex(c => c.id === p.characterId);
                    slots[p.slot] = idx >= 0 ? idx : 0;
                });
                setOnlinePlayers(map);
                setLobbySlots(slots);
                const local = list.find(p => p.id === payload.playerId);
                if (local) setLocalSlot(local.slot);
                setOnlineView('lobby');
                setJoinStatus('idle');
            }

            if (t === 'room.player_update') {
                setOnlinePlayers(prev => {
                    const next = { ...prev };
                    const playerId = payload.playerId;
                    if (playerId) {
                        const current = next[playerId] || { id: playerId, slot: payload.slot ?? 0, characterId: 'alpha', ready: false };
                        next[playerId] = {
                            ...current,
                            ...(payload.slot !== undefined ? { slot: payload.slot } : {}),
                            ...(payload.characterId ? { characterId: payload.characterId } : {}),
                            ...(payload.ready !== undefined ? { ready: payload.ready } : {})
                        };
                    }
                    if (payload.hostId) setOnlineHostId(payload.hostId);
                    const slots: (number | null)[] = [null, null, null, null];
                    Object.values(next).forEach(p => {
                        const idx = CHARACTERS.findIndex(c => c.id === p.characterId);
                        slots[p.slot] = idx >= 0 ? idx : 0;
                    });
                    setLobbySlots(slots);
                    return next;
                });
            }

            if (t === 'room.player_left') {
                setOnlinePlayers(prev => {
                    const next = { ...prev };
                    if (payload.playerId) {
                        delete next[payload.playerId];
                        delete remoteSimStateRef.current[payload.playerId];
                        delete lastInputByPlayerRef.current[payload.playerId];
                        delete remoteFireCooldownRef.current[payload.playerId];
                        delete remoteShootDirRef.current[payload.playerId];
                        delete remotePrevPosRef.current[payload.playerId];
                    }
                    const slots: (number | null)[] = [null, null, null, null];
                    Object.values(next).forEach(p => {
                        const idx = CHARACTERS.findIndex(c => c.id === p.characterId);
                        slots[p.slot] = idx >= 0 ? idx : 0;
                    });
                    setLobbySlots(slots);
                    return next;
                });
            }

            if (t === 'room.error') {
                setJoinStatus('error');
            }

            if (t === 'game.input_broadcast' || t === 'game.player_input') {
                const inputTick = payload.tick ?? msg.tick;
                applyRemoteInput(payload.playerId, payload.input, inputTick);
            }

            if (t === 'game.start') {
                const players = payload.players || [];
                const localId = localPlayerIdRef.current;
                const local = players.find((p: any) => p.id === localId);
                const localCharacterId = local?.characterId || 'alpha';
                const baseSeed = payload.baseSeed || Math.floor(Math.random() * 1000000);

                onlineInGameRef.current = true;
                setIsOnlineSession(true);
                isOnlineSessionRef.current = true;
                lastFloorBroadcastRef.current = null;
                prevRoomPosRef.current = null;
                networkTickRef.current = 0;
                lastServerTickRef.current = 0;
                hasSnapshotRef.current = false;
                serverTickBaseRef.current = 0;
                serverTickTimeRef.current = performance.now();
                remotePrevPosRef.current = {};
                remoteFireCooldownRef.current = {};
                remoteShootDirRef.current = {};
                remoteLastMoveRef.current = {};
                inputBufferRef.current = new Map();
                lastInputByPlayerRef.current = {};
                replayTickRef.current = 0;
                remoteSimStateRef.current = {};
                lastSnapshotTickRef.current = 0;
                lastRoomCoordRef.current = null;
                lastRoomDirRef.current = null;
                localTickRef.current = 0;
                deadPlayersRef.current = new Set();
                localDeadRef.current = false;
                deathMarkersRef.current = new Set();
                bossReviveSentRef.current = null;

                if (engineRef.current) {
                    engineRef.current.startNetworkGame(baseSeed, localCharacterId, payload.difficulty || 'NORMAL');
                    engineRef.current.onlineIsHost = localPlayerIdRef.current === onlineHostIdRef.current;
                    engineRef.current.deadLocal = false;
                }
                setStatus(GameStatus.PLAYING);

                const remotePlayers = players
                    .filter((p: any) => p.id !== localId)
                    .map((p: any) => ({
                        id: p.id,
                        x: 320 + (p.slot || 0) * 40,
                        y: 240,
                        w: 32,
                        h: 32,
                        characterId: p.characterId || 'alpha'
                    }));
                remoteSimStateRef.current = {};
                remotePlayers.forEach(p => {
                    remoteSimStateRef.current[p.id] = { ...p };
                });
                engineRef.current?.syncRemotePlayers(remotePlayers);
            }

            if (t === 'game.restart') {
                const seed = payload?.seed;
                const localId = localPlayerIdRef.current;
                const characterId = onlinePlayersRef.current[localId]?.characterId || 'alpha';
                if (typeof seed === 'number' && engineRef.current) {
                    engineRef.current.startNetworkGame(seed, characterId, 'NORMAL');
                    isOnlineSessionRef.current = true;
                    localDeadRef.current = false;
                    engineRef.current.deadLocal = false;
                    deadPlayersRef.current = new Set();
                    deathMarkersRef.current = new Set();
                    bossReviveSentRef.current = null;
                    lastFloorBroadcastRef.current = null;
                    engineRef.current.onlineIsHost = localPlayerIdRef.current === onlineHostIdRef.current;
                    setDeadListVersion(v => v + 1);
                }
            }

            if (t === 'game.snapshot') {
                return;
            }

            if (t === 'game.enter_room') {
                if (payload?.dir) {
                    applyRoomTransition(payload.dir as Direction, payload.playerId, payload.to);
                }
            }

            if (t === 'game.hash') {
                const tick = payload?.tick;
                const hash = payload?.hash;
                if (typeof tick === 'number' && typeof hash === 'string') {
                    const localHash = hashHistoryRef.current.get(tick);
                    if (localHash && localHash !== hash) {
                        console.warn('Hash mismatch', { tick, localHash, remoteHash: hash, playerId: payload?.playerId });
                    }
                }
            }

            if (t === 'game.state_sync') {
                if (payload?.state) {
                    applyStateSync(payload);
                }
            }

            if (t === 'game.player_dead') {
                const playerId = payload?.playerId;
                if (!playerId || typeof playerId !== 'string') return;
                const x = typeof payload?.x === 'number' ? payload.x : undefined;
                const y = typeof payload?.y === 'number' ? payload.y : undefined;
                const label = typeof payload?.label === 'string' ? payload.label : `PLAYER ${payload?.slot ?? ''}`.trim();
                deadPlayersRef.current.add(playerId);
                if (playerId === localPlayerIdRef.current) {
                    localDeadRef.current = true;
                    if (engineRef.current) {
                        engineRef.current.deadLocal = true;
                        engineRef.current.screenFlashTimer = 0;
                        engineRef.current.cameraShakeTimer = 0;
                    }
                }
                if (remoteSimStateRef.current[playerId]) {
                    delete remoteSimStateRef.current[playerId];
                    engineRef.current?.syncRemotePlayers(Object.values(remoteSimStateRef.current));
                }
                if (x !== undefined && y !== undefined) {
                    addDeathMarker(playerId, x, y, label);
                }
                setDeadListVersion(v => v + 1);
            }

            if (t === 'game.item_picked') {
                applyItemPickup(payload);
            }

            if (t === 'game.position') {
                const playerId = payload?.playerId;
                const x = payload?.x;
                const y = payload?.y;
                if (!playerId || playerId === localPlayerIdRef.current) return;
                if (typeof x !== 'number' || typeof y !== 'number') return;
                if (remoteSimStateRef.current[playerId]) {
                    remoteSimStateRef.current[playerId].x = x;
                    remoteSimStateRef.current[playerId].y = y;
                    const remotes = Object.values(remoteSimStateRef.current).filter(p => p.id !== localPlayerIdRef.current);
                    engineRef.current?.syncRemotePlayers(remotes);
                }
            }

            if (t === 'game.next_floor') {
                const floor = payload?.floor;
                const seed = payload?.seed;
                if (typeof floor === 'number' && typeof seed === 'number' && engineRef.current) {
                    engineRef.current.baseSeed = seed;
                    engineRef.current.loadFloor(floor);
                    if (payload?.room) {
                        const target = engineRef.current.dungeon.find(r => r.x === payload.room.x && r.y === payload.room.y);
                        if (target) {
                            engineRef.current.enterRoom(target, null);
                        }
                    }
                    lastFloorBroadcastRef.current = floor;
                }
            }

            if (t === 'game.revive') {
                const ids: string[] = payload?.playerIds || [];
                const x = payload?.x;
                const y = payload?.y;
                if (!Array.isArray(ids) || typeof x !== 'number' || typeof y !== 'number') return;
                const localId = localPlayerIdRef.current;
                ids.forEach(pid => {
                    deadPlayersRef.current.delete(pid);
                    removeDeathMarker(pid);
                    if (pid === localId && engineRef.current) {
                        localDeadRef.current = false;
                        engineRef.current.deadLocal = false;
                        engineRef.current.status = GameStatus.PLAYING;
                        engineRef.current.player.stats.hp = engineRef.current.player.stats.maxHp;
                        engineRef.current.player.x = x;
                        engineRef.current.player.y = y;
                    } else if (remoteSimStateRef.current[pid]) {
                        remoteSimStateRef.current[pid].x = x;
                        remoteSimStateRef.current[pid].y = y;
                    }
                });
                engineRef.current?.syncRemotePlayers(Object.values(remoteSimStateRef.current));
                setDeadListVersion(v => v + 1);
            }

            if (t === 'game.bomb') {
                if (engineRef.current && payload?.x !== undefined && payload?.y !== undefined) {
                    engineRef.current.spawnRemoteBombFx(payload.x, payload.y);
                }
            }
        };
        return ws;
    };

    const sendWs = (t: string, payload?: any) => {
        const ws = connectWs();
        if (!ws || ws.readyState !== WebSocket.OPEN) return;
        const msg = {
            t,
            roomId: roomIdRef.current || undefined,
            seq: seqRef.current++,
            clientTime: Date.now(),
            payload
        };
        ws.send(JSON.stringify(msg));
    };

    const resumeGame = () => { if (engineRef.current) { engineRef.current.resumeGame(); setStatus(GameStatus.PLAYING); } };
    const returnToMenu = () => {
        if (engineRef.current) engineRef.current.status = GameStatus.MENU;
        sendWs('room.leave');
        onlineInGameRef.current = false;
        setIsOnlineSession(false);
        isOnlineSessionRef.current = false;
        lastFloorBroadcastRef.current = null;
        prevRoomPosRef.current = null;
        hasSnapshotRef.current = false;
        serverTickBaseRef.current = 0;
        serverTickTimeRef.current = 0;
        remotePrevPosRef.current = {};
        remoteFireCooldownRef.current = {};
        remoteShootDirRef.current = {};
        remoteLastMoveRef.current = {};
        inputBufferRef.current = new Map();
        lastInputByPlayerRef.current = {};
        replayTickRef.current = 0;
        remoteSimStateRef.current = {};
        lastSnapshotTickRef.current = 0;
        lastRoomCoordRef.current = null;
        lastRoomDirRef.current = null;
        localTickRef.current = 0;
        deadPlayersRef.current = new Set();
        localDeadRef.current = false;
        deathMarkersRef.current = new Set();
        setStatus(GameStatus.MENU);
        setShowSettings(false);
    };
    const toggleMobilePause = () => {
        if (isOnlineSession) return;
        if (status === GameStatus.PLAYING) { if (engineRef.current) engineRef.current.status = GameStatus.PAUSED; setStatus(GameStatus.PAUSED); }
        else if (status === GameStatus.PAUSED) { resumeGame(); }
    };

    const handleHostRestart = () => {
        if (!isOnlineSession) return;
        if (localPlayerIdRef.current !== onlineHostIdRef.current) return;
        const localId = localPlayerIdRef.current;
        const characterId = onlinePlayersRef.current[localId]?.characterId || 'alpha';
        const newSeed = Math.floor(Math.random() * 1_000_000);
        if (engineRef.current) {
            engineRef.current.startNetworkGame(newSeed, characterId, 'NORMAL');
            engineRef.current.deadLocal = false;
        }
        sendWs('game.restart', { seed: newSeed });
    };
    const simulateEnter = () => {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Enter', bubbles: true }));
    };

    // Reset menu selection when state changes
    useEffect(() => {
        setMenuSelection(0);
        setSettingsSelection(0);
    }, [status, showSettings]);

    // Keyboard Navigation System
    useEffect(() => {
        if (waitingForKey) return;

        const handleMenuNav = (e: KeyboardEvent) => {
            // Prevent scrolling with arrows in menus
            if (status !== GameStatus.PLAYING && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) {
                e.preventDefault();
            }

            const isEnter = e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter';
            const isEsc = e.code === 'Escape';

            if (status === GameStatus.PLAYING && gameStats?.nextFloorPrompt) {
                if (['ArrowUp', 'ArrowLeft'].includes(e.code)) setNextFloorSelection(0);
                if (['ArrowDown', 'ArrowRight'].includes(e.code)) setNextFloorSelection(1);
                if (isEnter) {
                    if (engineRef.current) {
                        engineRef.current.confirmNextFloor(nextFloorSelection === 0);
                    }
                    setNextFloorSelection(0);
                }
                if (isEsc) {
                    if (engineRef.current) {
                        engineRef.current.confirmNextFloor(false);
                    }
                    setNextFloorSelection(0);
                }
                return;
            }

            // Global Toggle
            if (e.code === settings.keyMap.toggleFullscreen) {
                toggleFullScreen();
                return;
            }

            // --- SETTINGS MENU NAV ---
            if (showSettings) {
                const totalItems = SETTING_ITEMS.length + ORDERED_KEYS.length + 1; // +1 for Close

                if (e.code === 'ArrowUp') setSettingsSelection(p => (p - 1 + totalItems) % totalItems);
                if (e.code === 'ArrowDown') setSettingsSelection(p => (p + 1) % totalItems);

                // Language Toggle (Index 0)
                if (settingsSelection === 0 && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
                    const langs = Object.values(Language);
                    const idx = langs.indexOf(settings.language);
                    const dir = e.code === 'ArrowLeft' ? -1 : 1;
                    setSettings(s => ({ ...s, language: langs[(idx + dir + langs.length) % langs.length] }));
                }
                if (settingsSelection === 3 && (e.code === 'ArrowLeft' || e.code === 'ArrowRight')) {
                    setSettings(s => ({ ...s, fpsLock: s.fpsLock === 60 ? 30 : 60 }));
                }

                if (isEnter) {
                    if (settingsSelection === 0) { // Lang
                        const langs = Object.values(Language);
                        const idx = langs.indexOf(settings.language);
                        setSettings(s => ({ ...s, language: langs[(idx + 1) % langs.length] }));
                    }
                    else if (settingsSelection === 1) setSettings(s => ({ ...s, enableJoysticks: !s.enableJoysticks }));
                    else if (settingsSelection === 2) setSettings(s => ({ ...s, showMinimap: !s.showMinimap }));
                    else if (settingsSelection === 3) setSettings(s => ({ ...s, fpsLock: s.fpsLock === 60 ? 30 : 60 }));
                    else if (settingsSelection === 4) setSettings(s => ({ ...s, showFPS: !s.showFPS }));
                    else if (settingsSelection === 5) toggleFullScreen();
                    // Key Bindings
                    else if (settingsSelection >= 6 && settingsSelection < 6 + ORDERED_KEYS.length) {
                        const keyIdx = settingsSelection - 6;
                        setWaitingForKey(ORDERED_KEYS[keyIdx]);
                    }
                    // Close
                    else if (settingsSelection === totalItems - 1) {
                        setShowSettings(false);
                    }
                }

                if (isEsc) setShowSettings(false);

                // Auto-scroll logic for list
                if (keyListRef.current && settingsSelection >= 6) {
                    const listIndex = settingsSelection - 6;
                    // Simple heuristic to scroll list
                    const element = keyListRef.current.children[listIndex] as HTMLElement;
                    if (element) element.scrollIntoView({ block: "nearest" });
                }
                return;
            }

            // --- MAIN MENU NAV ---
            if (status === GameStatus.MENU) {
                if (e.code === 'ArrowUp') setMenuSelection(prev => (prev - 1 + 4) % 4);
                if (e.code === 'ArrowDown') setMenuSelection(prev => (prev + 1) % 4);
                if (isEnter) {
                    if (menuSelection === 0) setStatus(GameStatus.CHARACTER_SELECT);
                    else if (menuSelection === 1) { setStatus(GameStatus.ONLINE); setOnlineView('menu'); setMenuSelection(0); connectWs(); }
                    else if (menuSelection === 2) setStatus(GameStatus.CODEX);
                    else setShowSettings(true);
                }
            }
            // --- CODEX NAV ---
            else if (status === GameStatus.CODEX) {
                if (codexView === 'menu') {
                    if (e.code === 'ArrowUp') setCodexSelection(prev => (prev - 1 + 4) % 4);
                    if (e.code === 'ArrowDown') setCodexSelection(prev => (prev + 1) % 4);
                    if (isEnter) {
                        if (codexSelection === 0) setCodexView('items');
                        if (codexSelection === 1) setCodexView('enemies');
                        if (codexSelection === 2) setCodexView('bosses');
                        if (codexSelection === 3) setCodexView('characters');
                    }
                    if (isEsc) { setCodexView('menu'); setStatus(GameStatus.MENU); }
                } else {
                    if (e.code === 'ArrowUp') {
                        codexScrollRef.current?.scrollBy({ top: -80, behavior: 'smooth' });
                    }
                    if (e.code === 'ArrowDown') {
                        codexScrollRef.current?.scrollBy({ top: 80, behavior: 'smooth' });
                    }
                    if (isEsc) setCodexView('menu');
                }
            }
            // --- PAUSE MENU NAV ---
            else if (status === GameStatus.PAUSED) {
                if (e.code === 'ArrowUp') setMenuSelection(prev => (prev - 1 + 4) % 4);
                if (e.code === 'ArrowDown') setMenuSelection(prev => (prev + 1) % 4);
                if (isEnter) {
                    if (menuSelection === 0) resumeGame();
                    if (menuSelection === 1) setShowSettings(true);
                    if (menuSelection === 2) returnToMenu();
                    if (menuSelection === 3 && gameStats) navigator.clipboard.writeText(gameStats.seed.toString());
                }
                if (isEsc) resumeGame();
            }
            // --- GAME OVER NAV ---
            else if (status === GameStatus.GAME_OVER) {
                if (e.code === 'ArrowUp') setMenuSelection(prev => (prev - 1 + 2) % 2);
                if (e.code === 'ArrowDown') setMenuSelection(prev => (prev + 1) % 2);
                if (isEnter) {
                    if (menuSelection === 0) startGame();
                    if (menuSelection === 1) returnToMenu();
                }
            }
            // --- CHAR SELECT NAV ---
            else if (status === GameStatus.CHARACTER_SELECT) {
                if (e.code === 'ArrowLeft') setSelectedCharIndex(p => (p - 1 + CHARACTERS.length) % CHARACTERS.length);
                if (e.code === 'ArrowRight') setSelectedCharIndex(p => (p + 1) % CHARACTERS.length);
                if (e.code === 'ArrowUp') setDifficultyIndex(p => (p - 1 + DIFFICULTY_OPTIONS.length) % DIFFICULTY_OPTIONS.length);
                if (e.code === 'ArrowDown') setDifficultyIndex(p => (p + 1) % DIFFICULTY_OPTIONS.length);
                if (isEnter) startGame();
                if (isEsc) setStatus(GameStatus.MENU);
            }
            // --- ONLINE MENU NAV ---
            else if (status === GameStatus.ONLINE) {
                if (onlineView === 'menu') {
                    if (e.code === 'ArrowUp') setMenuSelection(prev => (prev - 1 + 3) % 3);
                    if (e.code === 'ArrowDown') setMenuSelection(prev => (prev + 1) % 3);
                    if (isEnter) {
                        if (menuSelection === 0) {
                            sendWs('room.create', { maxPlayers: 4 });
                        } else if (menuSelection === 1) {
                            setOnlineView('join');
                            setJoinStatus('idle');
                        } else {
                            sendWs('room.leave');
                            setStatus(GameStatus.MENU);
                        }
                    }
                } else if (onlineView === 'lobby') {
                    if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
                        setLobbySlots(prev => {
                            const next = [...prev];
                            const currentChar = next[localSlot] ?? 0;
                            const dir = e.code === 'ArrowLeft' ? -1 : 1;
                            const nextIndex = (currentChar + dir + CHARACTERS.length) % CHARACTERS.length;
                            next[localSlot] = nextIndex;
                            const characterId = CHARACTERS[nextIndex]?.id || 'alpha';
                            sendWs('room.select_character', { characterId });
                            return next;
                        });
                    }
                    if (e.code === 'KeyE' && localPlayerId === onlineHostId) {
                        sendWs('game.start');
                    }
                    if (isEsc) {
                        sendWs('room.leave');
                        setOnlineView('menu');
                        setMenuSelection(0);
                    }
                } else if (onlineView === 'join') {
                    if (isEsc) {
                        setOnlineView('menu');
                        setMenuSelection(0);
                    }
                } else if (onlineView === 'create') {
                    if (isEsc) {
                        setOnlineView('menu');
                        setMenuSelection(0);
                    }
                }
            }
        };
        window.addEventListener('keydown', handleMenuNav);
        return () => window.removeEventListener('keydown', handleMenuNav);
    }, [status, showSettings, menuSelection, waitingForKey, selectedCharIndex, settingsSelection, settings, gameStats, onlineView, localSlot, codexView, codexSelection]);

    const selectedChar = CHARACTERS[selectedCharIndex];
    const selectedCharUnlocked = isCharacterUnlocked(selectedChar.id);
    const isInGame = status === GameStatus.PLAYING || status === GameStatus.PAUSED;

    const getBtnClass = (index: number) => `px-8 py-3 mb-2 md:mb-4 font-bold text-xl border-4 transition-all duration-75 transform text-center w-64 md:w-80 ${menuSelection === index
        ? 'bg-white text-black border-white scale-105'
        : 'bg-black/60 text-gray-400 border-gray-700 hover:border-gray-500'
        }`;

    const onlineMenuSelection = menuSelection;
    const onlineBtnClass = (index: number) => `px-8 py-3 mb-2 md:mb-4 font-bold text-xl border-4 transition-all duration-75 transform text-center w-64 md:w-80 ${onlineMenuSelection === index
        ? 'bg-white text-black border-white scale-105'
        : 'bg-black/60 text-gray-400 border-gray-700 hover:border-gray-500'
        }`;
    const codexBtnClass = (index: number) => `px-6 py-3 mb-2 font-bold text-lg border-4 transition-all duration-75 transform text-center w-64 md:w-80 ${codexSelection === index
        ? 'bg-white text-black border-white scale-105'
        : 'bg-black/60 text-gray-400 border-gray-700 hover:border-gray-500'
        }`;

    const joinRoom = () => {
        const targetId = joinRoomId.trim();
        if (!targetId) return;
        setJoinStatus('loading');
        const ws = connectWs();
        if (!ws) return;
        const sendJoin = () => {
            ws.send(JSON.stringify({
                t: 'room.join',
                roomId: targetId,
                seq: seqRef.current++,
                clientTime: Date.now(),
                payload: {}
            }));
        };
        if (ws.readyState === WebSocket.OPEN) {
            sendJoin();
        } else {
            ws.addEventListener('open', sendJoin, { once: true });
        }
    };

    const stats = gameStats?.stats;
    const floorThemeLabel = gameStats?.themeName || '???';
    const fireRate = stats ? Math.max(0.1, Math.round((60 / stats.fireRate) * 10) / 10) : null;
    const range = stats ? Math.round(stats.range) : null;
    const speed = stats ? Math.round(stats.speed * 10) / 10 : null;
    const knockback = stats ? Math.round(stats.knockback * 10) / 10 : null;
    const shakeTimer = gameStats?.cameraShakeTimer ?? 0;
    const flashTimer = gameStats?.screenFlashTimer ?? 0;
    const shakeRatio = Math.min(1, shakeTimer / 16);
    const shakePhase = shakeTimer * 0.9;
    const shakeX = Math.sin(shakePhase * 7.3) * 10 * shakeRatio;
    const shakeY = Math.cos(shakePhase * 9.1) * 8 * shakeRatio;
    const flashOpacity = Math.min(1, flashTimer / 12);
    const deadList = isOnlineSession
        ? Array.from(deadPlayersRef.current).map(id => {
            const slot = onlinePlayersRef.current[id]?.slot;
            return { id, label: `PLAYER ${(slot ?? 0) + 1}` };
        })
        : [];

    return (
        <div className="flex flex-col h-screen w-screen bg-[#050505] text-white select-none overflow-hidden">

            {/* HEADER */}
            <header className="flex-none h-16 bg-neutral-900 border-b border-gray-800 flex items-center justify-between px-4 z-50 shadow-md">
                <div className="flex flex-col items-start w-1/3">
                    {isInGame && (
                        <>
                            <div className="text-xs text-gray-500 font-bold uppercase tracking-wider mb-1 hidden md:block">{t('HEALTH')}</div>
                            <div className="flex flex-wrap max-w-[200px]">
                                {gameStats ? (() => {
                                    const hearts = [];
                                    const totalHearts = Math.ceil(gameStats.maxHp / 2);
                                    for (let i = 0; i < totalHearts; i++) {
                                        const heartHealth = Math.max(0, Math.min(2, gameStats.hp - (i * 2)));
                                        hearts.push(<PixelHeart key={i} full={heartHealth > 0} />);
                                    }
                                    return hearts;
                                })() : <div className="text-gray-700 text-sm">--/--</div>}
                            </div>
                        </>
                    )}
                </div>
                <div className="flex flex-col items-center w-1/3">
                    {isInGame && (
                        <>
                            <div className="flex items-baseline gap-2">
                                <span className="text-amber-500 font-black text-2xl md:text-3xl tracking-tighter" style={{ fontFamily: "'GameFontZh', monospace" }}>
                                    {t('FLOOR')} {gameStats?.floor || 1} [{(gameStats?.floor || 1) <= 5 ? floorThemeLabel : '???'}]
                                </span>
                            </div>
                            <div className="text-gray-400 font-bold text-sm md:text-base tracking-widest">{gameStats?.score || 0}</div>
                        </>
                    )}
                </div>
                <div className="flex items-center justify-end w-1/3 gap-2">
                    {!isOnlineSession && (
                        <div onClick={toggleMobilePause} className="md:hidden p-2 bg-gray-800 rounded border border-gray-700 active:bg-gray-700">
                            {status === GameStatus.PAUSED ? <PlayIcon /> : <PauseIcon />}
                        </div>
                    )}
                </div>
            </header>

            {/* MAIN CONTENT */}
            <div className="flex-1 flex overflow-hidden">
                <main className="flex-1 flex flex-col relative bg-[#0a0a0a]">
                    <div ref={containerRef} className="flex-1 flex items-center justify-center p-2 relative w-full h-full">
                        {stats && isInGame && (
                            <div className="absolute left-2 md:left-4 top-1/2 -translate-y-1/2 z-40 flex flex-col gap-2">
                                <AttributePill icon="🔫" value={`${fireRate}`} title="Fire Rate" />
                                <AttributePill icon="🎯" value={`${range}`} title="Range" />
                                <AttributePill icon="🏃" value={`${speed}`} title="Speed" />
                                <AttributePill icon="💥" value={`${knockback}`} title="Knockback" />
                                <AttributePill icon="🔑" value={`${gameStats?.keys ?? 0}`} title="Keys" />
                                <AttributePill icon="🪙" value={`${gameStats?.coins ?? 0}`} title="Coins" />
                                <AttributePill icon="💣" value={`${gameStats?.bombs ?? 0}`} title="Bombs" />
                                <AttributePill icon="⏱️" value={`${(() => {
                                    const total = Math.floor(gameStats?.gameTimeSeconds || 0);
                                    const min = Math.floor(total / 60);
                                    const sec = total % 60;
                                    return `${min}:${sec.toString().padStart(2, '0')}`;
                                })()}`} title="Time" />
                            </div>
                        )}
                        {isOnlineSession && deadList.length > 0 && (
                            <div className="absolute right-2 md:right-4 top-2 z-40 bg-black/70 border border-gray-700 px-3 py-2 rounded text-xs md:text-sm">
                                <div className="text-gray-300 font-bold tracking-widest mb-1">DEAD</div>
                                <div className="flex flex-col gap-1">
                                    {deadList.map(item => (
                                        <div key={item.id} className="text-gray-400">{item.label}</div>
                                    ))}
                                </div>
                            </div>
                        )}
                        {isOnlineSession && localDeadRef.current && (
                            <div className="absolute inset-0 z-50 flex items-center justify-center pointer-events-none">
                                <div className="bg-black/70 border border-gray-700 px-6 py-3 text-2xl font-black tracking-widest text-gray-200">SPECTATING</div>
                            </div>
                        )}
                        {isInGame && gameStats?.nextFloorPrompt && (
                            <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/60">
                                <div className="bg-black/80 border border-gray-600 px-8 py-6 rounded-lg text-center min-w-[260px]">
                                    <div className="text-sm text-gray-400 tracking-widest mb-2">NEXT FLOOR</div>
                                    <div className="text-2xl font-black text-white mb-6">Proceed?</div>
                                    <div className="flex items-center justify-center gap-4">
                                        <div className={`px-4 py-2 border text-sm font-bold ${nextFloorSelection === 0 ? 'border-white text-white bg-white/10' : 'border-gray-600 text-gray-400'}`}>CONFIRM</div>
                                        <div className={`px-4 py-2 border text-sm font-bold ${nextFloorSelection === 1 ? 'border-white text-white bg-white/10' : 'border-gray-600 text-gray-400'}`}>CANCEL</div>
                                    </div>
                                    <div className="text-[10px] text-gray-500 mt-4">Arrow Keys + Enter</div>
                                </div>
                            </div>
                        )}
                        <div
                            className="relative shadow-2xl overflow-hidden bg-black border-4 border-neutral-800"
                            style={{ width: displayDims.width, height: displayDims.height, transform: `translate(${shakeX}px, ${shakeY}px)` }}
                        >
                            {flashTimer > 0 && (
                                <div className="absolute inset-0 z-[80] bg-white pointer-events-none" style={{ opacity: flashOpacity }} />
                            )}
                            {floorTransition && (
                                <div
                                    key={floorTransition.key}
                                    className={`mosaic-overlay ${floorTransition.phase === 'out' ? 'mosaic-in' : 'mosaic-out'}`}
                                />
                            )}
                            <Canvas
                                orthographic
                                shadows
                                dpr={window.devicePixelRatio}
                                gl={{ antialias: true, toneMapping: THREE.NoToneMapping }}
                                camera={{ position: [0, 40, 30], zoom: 50, near: 0.1, far: 1000 }}
                                onCreated={({ camera, scene }) => {
                                    scene.background = new THREE.Color('#f0f2f5');
                                    scene.fog = new THREE.Fog('#f0f2f5', 60, 140);
                                    camera.lookAt(0, 0, 0);
                                }}
                            >
                                <CameraRig engine={engineRef.current} />
                                {settings.showFPS && <Stats className="fps-stats" />}
                                {engineRef.current && (
                                    <>
                                        <GameLoop engine={engineRef.current} input={inputRef} joyMove={joystickMoveRef} joyShoot={joystickShootRef} fpsLock={settings.fpsLock} latestInput={latestInputRef} isOnline={isOnlineSession} isHost={localPlayerIdRef.current === onlineHostIdRef.current} onHostRestart={handleHostRestart} localDeadRef={localDeadRef} />
                                        <GameScene engine={engineRef.current} />
                                    </>
                                )}
                            </Canvas>

                            {/* RESTART BAR */}
                            {gameStats && gameStats.restartTimer !== undefined && gameStats.restartTimer > 0 && (
                                <div className="absolute top-1/4 left-1/2 transform -translate-x-1/2 z-50 flex flex-col items-center">
                                    <div className="text-red-300 text-lg md:text-xl mb-2 font-black tracking-widest bg-black/90 px-4 py-1 rounded-full border border-red-400/60 shadow-[0_0_18px_rgba(248,113,113,0.4)] whitespace-nowrap">
                                        {t('HOLD_R')}
                                    </div>
                                    <div className="restart-bar w-52 md:w-72 h-4 rounded-full overflow-hidden border border-red-500/60 shadow-[0_0_22px_rgba(239,68,68,0.35)]">
                                        <div className="restart-fill h-full" style={{ width: `${Math.min(100, (gameStats.restartTimer / 60) * 100)}%` }} />
                                        <div className="restart-sheen" />
                                    </div>
                                </div>
                            )}

                            {/* BOSS BAR */}
                            {gameStats && gameStats.boss && (
                                <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 w-[80%] max-w-[600px] z-10">
                                    <div className="text-center text-red-300 font-black mb-2 text-lg tracking-[0.3em] uppercase drop-shadow-[0_0_10px_rgba(239,68,68,0.6)]">{gameStats.boss.name}</div>
                                    <div className="boss-bar h-5 rounded-sm relative overflow-hidden border border-red-500/70 shadow-[0_0_24px_rgba(239,68,68,0.35)]">
                                        <div className="boss-fill h-full transition-all duration-300" style={{ width: `${(gameStats.boss.hp / gameStats.boss.maxHp) * 100}%` }} />
                                        <div className="boss-sheen" />
                                    </div>
                                </div>
                            )}

                            {/* STATUS NOTIFICATION */}
                            {isInGame && gameStats && gameStats.notification && (
                                <div className="absolute top-20 left-1/2 transform -translate-x-1/2 z-40 px-4 py-2 bg-black/85 border border-cyan-400/70 rounded-full shadow-[0_0_18px_rgba(34,211,238,0.35)]">
                                    <div className="text-cyan-200 font-bold tracking-widest text-sm md:text-base">{t(gameStats.notification as string)}</div>
                                </div>
                            )}

                            {/* PICKUP NOTIFICATION */}
                            {gameStats && gameStats.nearbyItem && (
                                <div className="absolute bottom-20 left-1/2 transform -translate-x-1/2 bg-black/95 border border-amber-500 px-4 py-2 rounded text-center z-40 shadow-xl min-w-[200px]">
                                    <div className="text-amber-400 font-bold text-lg">{t(gameStats.nearbyItem.name as string)}</div>
                                    <div className="text-gray-400 text-sm">{t(gameStats.nearbyItem.desc as string)}</div>
                                    {gameStats.nearbyItem.costCoins ? (
                                        <div className="text-yellow-400 text-sm font-bold mt-1">🪙 {gameStats.nearbyItem.costCoins}</div>
                                    ) : null}
                                </div>
                            )}

                            {/* MAIN MENU */}
                            {status === GameStatus.MENU && !showSettings && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-sm">
                                    <h1 className="text-6xl md:text-8xl font-black text-transparent bg-clip-text bg-gradient-to-b from-cyan-400 to-blue-900 mb-8 tracking-tighter drop-shadow-2xl" style={{ fontFamily: "'GameFontZh', monospace" }}>{t('GAME_TITLE')}</h1>
                                    <button className={getBtnClass(0)} onClick={() => setStatus(GameStatus.CHARACTER_SELECT)} onMouseEnter={() => setMenuSelection(0)}>{t('START_RUN')}</button>
                                    <button className={getBtnClass(1)} onClick={() => { setStatus(GameStatus.ONLINE); setOnlineView('menu'); setMenuSelection(0); connectWs(); }} onMouseEnter={() => setMenuSelection(1)}>联机游戏</button>
                                    <button className={getBtnClass(2)} onClick={() => { setStatus(GameStatus.CODEX); setCodexView('menu'); setCodexSelection(0); }} onMouseEnter={() => setMenuSelection(2)}>{t('CODEX')}</button>
                                    <button className={getBtnClass(3)} onClick={() => setShowSettings(true)} onMouseEnter={() => setMenuSelection(3)}>{t('SETTINGS')}</button>
                                </div>
                            )}

                            {status === GameStatus.CODEX && !showSettings && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/90 backdrop-blur-md px-6">
                                    <div className="w-full max-w-6xl flex flex-col items-center">
                                        <div className="text-4xl md:text-5xl font-black text-white tracking-[0.2em] border-b-4 border-white pb-4 mb-6">{t('CODEX_TITLE')}</div>
                                        {codexView === 'menu' && (
                                            <div className="flex flex-col items-center">
                                                <button className={codexBtnClass(0)} onClick={() => setCodexView('items')} onMouseEnter={() => setCodexSelection(0)}>{t('CODEX_ITEMS')}</button>
                                                <button className={codexBtnClass(1)} onClick={() => setCodexView('enemies')} onMouseEnter={() => setCodexSelection(1)}>{t('CODEX_ENEMIES')}</button>
                                                <button className={codexBtnClass(2)} onClick={() => setCodexView('bosses')} onMouseEnter={() => setCodexSelection(2)}>{t('CODEX_BOSSES')}</button>
                                                <button className={codexBtnClass(3)} onClick={() => setCodexView('characters')} onMouseEnter={() => setCodexSelection(3)}>{t('CODEX_CHARACTERS')}</button>
                                                <button className="mt-6 px-6 py-2 border-2 border-gray-500 text-gray-300 font-bold tracking-widest hover:border-white hover:text-white transition-colors" onClick={() => setStatus(GameStatus.MENU)}>
                                                    {t('CODEX_BACK')}
                                                </button>
                                            </div>
                                        )}
                                        {codexView === 'items' && (
                                            <div className="w-full max-w-5xl bg-neutral-950 border-2 border-gray-700 shadow-2xl p-4">
                                                <div className="text-gray-400 text-xs font-bold tracking-widest uppercase mb-3">{t('CODEX_ITEMS')}</div>
                                                <div ref={codexScrollRef} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 max-h-[60vh] overflow-y-auto custom-scrollbar pr-2">
                                                    {codexItems.map((item, idx) => (
                                                        <div key={`${item.id}-${idx}`} className="flex gap-3 bg-black/70 border border-gray-700 rounded p-3 hover:border-amber-500 transition-colors">
                                                            <div className="w-16 h-16 bg-black border border-gray-800 rounded flex items-center justify-center flex-shrink-0">
                                                                <SpritePreview spriteName={item.sprite} assetLoader={uiAssetLoader} size={48} />
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <div className="text-amber-400 font-bold text-sm md:text-base">{t(item.nameKey)}</div>
                                                                <div className="text-gray-400 text-xs md:text-sm leading-snug">{t(item.descKey)}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">weight {item.weight}</div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {codexView === 'enemies' && (
                                            <div className="w-full max-w-5xl bg-neutral-950 border-2 border-gray-700 shadow-2xl p-4">
                                                <div className="text-gray-400 text-xs font-bold tracking-widest uppercase mb-3">{t('CODEX_ENEMIES')}</div>
                                                <div ref={codexScrollRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto custom-scrollbar pr-2">
                                                    {ENEMIES.map((enemy, idx) => (
                                                        <div key={`${enemy.id}-${idx}`} className="flex gap-3 bg-black/70 border border-gray-700 rounded p-3">
                                                            <div className="w-16 h-16 bg-black border border-gray-800 rounded flex items-center justify-center flex-shrink-0">
                                                                <SpritePreview spriteName={enemy.sprite} assetLoader={uiAssetLoader} size={48} />
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <div className="text-amber-300 font-bold text-sm md:text-base">{enemy.nameKey ? t(enemy.nameKey) : enemy.name}</div>
                                                                <div className="text-gray-400 text-xs md:text-sm">{enemy.descKey ? t(enemy.descKey) : ''}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">AI: {enemy.ai} · {enemy.flying ? 'Flying' : 'Ground'}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">
                                                                    HP {enemy.hpBase}+{enemy.hpPerLevel}/floor · DMG {enemy.damage} · SPD {enemy.speed.toFixed(2)} · FR {enemy.fireRate} · SS {enemy.shotSpeed} · RNG {enemy.range}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {codexView === 'bosses' && (
                                            <div className="w-full max-w-5xl bg-neutral-950 border-2 border-gray-700 shadow-2xl p-4">
                                                <div className="text-gray-400 text-xs font-bold tracking-widest uppercase mb-3">{t('CODEX_BOSSES')}</div>
                                                <div ref={codexScrollRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto custom-scrollbar pr-2">
                                                    {BOSSES.map((boss, idx) => (
                                                        <div key={`${boss.id}-${idx}`} className="flex gap-3 bg-black/70 border border-gray-700 rounded p-3">
                                                            <div className="w-20 h-20 bg-black border border-gray-800 rounded flex items-center justify-center flex-shrink-0">
                                                                <SpritePreview spriteName={boss.sprite} assetLoader={uiAssetLoader} size={56} />
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <div className="text-red-300 font-bold text-sm md:text-base">{boss.nameKey ? t(boss.nameKey) : boss.name}</div>
                                                                <div className="text-gray-400 text-xs md:text-sm">{boss.descKey ? t(boss.descKey) : ''}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">AI: {boss.ai} · {boss.flying ? 'Flying' : 'Ground'}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">
                                                                    HP {boss.hpBase}+{boss.hpPerLevel}/floor · DMG {boss.damage} · SPD {boss.speed.toFixed(2)} · FR {boss.fireRate} · SS {boss.shotSpeed} · RNG {boss.range}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {codexView === 'characters' && (
                                            <div className="w-full max-w-5xl bg-neutral-950 border-2 border-gray-700 shadow-2xl p-4">
                                                <div className="text-gray-400 text-xs font-bold tracking-widest uppercase mb-3">{t('CODEX_CHARACTERS')}</div>
                                                <div ref={codexScrollRef} className="grid grid-cols-1 md:grid-cols-2 gap-4 max-h-[60vh] overflow-y-auto custom-scrollbar pr-2">
                                                    {CHARACTERS.map((char, idx) => (
                                                        <div key={`${char.id}-${idx}`} className="flex gap-3 bg-black/70 border border-gray-700 rounded p-3">
                                                            <div className="w-16 h-16 bg-black border border-gray-800 rounded flex items-center justify-center flex-shrink-0">
                                                                <SpritePreview spriteName={char.sprite} assetLoader={uiAssetLoader} size={48} />
                                                            </div>
                                                            <div className="flex flex-col">
                                                                <div className="text-cyan-300 font-bold text-sm md:text-base">{t(char.nameKey)}</div>
                                                                <div className="text-gray-400 text-xs md:text-sm">{t(char.descKey)}</div>
                                                                <div className="text-gray-500 text-[10px] md:text-xs mt-1">
                                                                    HP {char.baseStats.maxHp} · SPD {char.baseStats.speed.toFixed(2)} · DMG {char.baseStats.damage.toFixed(1)} · FR {char.baseStats.fireRate} · SS {char.baseStats.shotSpeed.toFixed(1)} · RNG {char.baseStats.range} · Spread {char.baseStats.shotSpread}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    ))}
                                                </div>
                                            </div>
                                        )}
                                        {codexView !== 'menu' && (
                                            <button className="mt-6 px-6 py-2 border-2 border-gray-500 text-gray-300 font-bold tracking-widest hover:border-white hover:text-white transition-colors" onClick={() => setCodexView('menu')}>
                                                {t('CODEX_BACK')}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            )}

                            {/* ONLINE MENU */}
                            {status === GameStatus.ONLINE && !showSettings && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/85 backdrop-blur-sm">
                                    <div className="flex flex-col items-center mb-8">
                                        <h2 className="text-5xl md:text-6xl font-black text-white tracking-[0.2em] border-b-4 border-white pb-4">联机游戏</h2>
                                        <div className="mt-2 text-xs font-bold tracking-widest text-gray-500">WS: {wsStatus.toUpperCase()}</div>
                                    </div>

                                    {onlineView === 'menu' && (
                                        <div className="flex flex-col items-center">
                                            <button className={onlineBtnClass(0)} onClick={() => sendWs('room.create', { maxPlayers: 4 })} onMouseEnter={() => setMenuSelection(0)}>新建房间</button>
                                            <button className={onlineBtnClass(1)} onClick={() => { setOnlineView('join'); setJoinStatus('idle'); }} onMouseEnter={() => setMenuSelection(1)}>加入房间</button>
                                            <button className={onlineBtnClass(2)} onClick={() => { sendWs('room.leave'); setStatus(GameStatus.MENU); }} onMouseEnter={() => setMenuSelection(2)}>返回</button>
                                        </div>
                                    )}

                                    {onlineView === 'join' && (
                                        <div className="bg-neutral-900 border-2 border-gray-700 p-6 w-full max-w-md shadow-2xl">
                                            <div className="text-gray-400 text-sm font-bold mb-2">输入房间号</div>
                                            <input
                                                className="w-full px-3 py-2 bg-black border border-gray-600 text-white font-bold tracking-widest"
                                                value={joinRoomId}
                                                onChange={(e) => { setJoinRoomId(e.target.value); setJoinStatus('idle'); }}
                                                placeholder="房间号"
                                            />
                                            <div className="mt-4 flex gap-2">
                                                <button className="flex-1 px-4 py-2 bg-white text-black font-bold border-2 border-white" onClick={joinRoom} disabled={joinStatus === 'loading'}>
                                                    {joinStatus === 'loading' ? '连接中...' : '加入'}
                                                </button>
                                                <button className="flex-1 px-4 py-2 bg-black text-gray-300 font-bold border-2 border-gray-600" onClick={() => setOnlineView('menu')}>返回</button>
                                            </div>
                                            {joinStatus === 'error' && (
                                                <div className="mt-3 text-red-400 text-sm font-bold">房间不存在</div>
                                            )}
                                            {wsStatus !== 'open' && <div className="mt-3 text-gray-600 text-xs">连接中...</div>}
                                        </div>
                                    )}

                                    {onlineView === 'lobby' && (
                                        <div className="relative w-full max-w-4xl bg-neutral-900 border-2 border-gray-700 p-6 shadow-2xl">
                                            <div className="absolute top-4 right-4 flex items-center gap-2 text-gray-300 text-sm font-bold">
                                                <span>房间号: {roomId}</span>
                                                <button className="px-2 py-1 border border-gray-500 text-[10px] uppercase tracking-widest" onClick={() => navigator.clipboard.writeText(roomId)}>Copy</button>
                                            </div>
                                            <div className="text-xl font-black text-white mb-4 tracking-widest">房间</div>
                                            <div className="grid grid-cols-2 gap-4">
                                                {lobbySlots.map((slot, idx) => {
                                                    const isLocal = idx === localSlot;
                                                    const char = slot !== null ? CHARACTERS[slot] : null;
                                                    return (
                                                        <div key={idx} className={`border-2 ${isLocal ? 'border-cyan-400' : 'border-gray-700'} bg-black/40 p-4 h-40 flex flex-col items-center justify-center`}>
                                                            <div className="text-gray-500 text-xs font-bold uppercase mb-2">SLOT {idx + 1}</div>
                                                            {char ? (
                                                                <>
                                                                    <SpritePreview spriteName={char.sprite as any} assetLoader={uiAssetLoader} size={72} />
                                                                    <div className="mt-2 text-white font-bold">{t(char.nameKey)}</div>
                                                                </>
                                                            ) : (
                                                                <div className="text-gray-700 text-sm">空位</div>
                                                            )}
                                                            {isLocal && (
                                                                <div className="mt-2 text-cyan-400 text-xs font-bold">← / → 选择角色</div>
                                                            )}
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            <div className="mt-6 flex items-center justify-between">
                                                <div className="text-gray-400 text-sm">房主按下 <span className="text-white font-bold">E</span> 开始游戏</div>
                                                <button className="px-6 py-2 bg-white text-black font-bold border-2 border-white" onClick={() => sendWs('game.start')} disabled={localPlayerId !== onlineHostId}>
                                                    {localPlayerId === onlineHostId ? '开始游戏' : '等待房主'}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}

                            {/* PAUSE MENU */}
                            {status === GameStatus.PAUSED && !showSettings && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/80 backdrop-blur-md">
                                    <h2 className="text-5xl md:text-6xl font-black text-white mb-8 tracking-[0.2em] border-b-4 border-white pb-4">{t('PAUSE_TITLE')}</h2>
                                    <div className="flex flex-col items-center">
                                        <button className={getBtnClass(0)} onClick={resumeGame} onMouseEnter={() => setMenuSelection(0)}>{t('RESUME')}</button>
                                        <button className={getBtnClass(1)} onClick={() => setShowSettings(true)} onMouseEnter={() => setMenuSelection(1)}>{t('SETTINGS')}</button>
                                        <button className={getBtnClass(2)} onClick={returnToMenu} onMouseEnter={() => setMenuSelection(2)}>{t('RETURN_TO_MENU')}</button>
                                        <button className={getBtnClass(3)} onClick={() => gameStats && navigator.clipboard.writeText(gameStats.seed.toString())} onMouseEnter={() => setMenuSelection(3)}>
                                            <span className="flex items-center justify-between w-full text-sm md:text-base">
                                                <span className="mr-3">SEED: {gameStats?.seed ?? '--'}</span>
                                                <span className="px-2 py-1 border border-gray-500 text-[10px] uppercase tracking-widest">Copy</span>
                                            </span>
                                        </button>
                                    </div>
                                </div>
                            )}

                            {/* GAME OVER */}
                            {status === GameStatus.GAME_OVER && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-red-950/90 backdrop-blur-md">
                                    <h2 className="text-6xl font-black text-red-600 mb-4">{t('GAME_OVER')}</h2>
                                    <div className="text-white mb-8 text-2xl font-bold">{t('SCORE')}: <span className="text-yellow-400">{gameStats?.score}</span></div>
                                    <button className={getBtnClass(0)} onClick={startGame} onMouseEnter={() => setMenuSelection(0)}>{t('TRY_AGAIN')}</button>
                                    <button className={getBtnClass(1)} onClick={returnToMenu} onMouseEnter={() => setMenuSelection(1)}>{t('RETURN_TO_MENU')}</button>
                                </div>
                            )}

                            {/* CHARACTER SELECT */}
                            {status === GameStatus.CHARACTER_SELECT && (
                                <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-black/95 px-6">
                                    <div className="w-full max-w-5xl flex flex-col items-center">
                                        <div className="w-full flex items-center justify-between text-xs text-gray-500 tracking-widest uppercase mb-4">
                                            <span>LEFT / RIGHT</span>
                                            <span>{t('NEW_RUN')}</span>
                                            <span>UP / DOWN</span>
                                        </div>

                                        <div className="w-full grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-6 mb-8">
                                            <div className="text-left space-y-3">
                                                <div className="text-3xl font-black text-cyan-400">{t(selectedChar.nameKey)}</div>
                                                {!selectedCharUnlocked && (
                                                    <div className="text-sm font-bold text-red-400 tracking-widest">{t('LOCKED')}</div>
                                                )}
                                                <div className="text-gray-300 text-sm flex items-start gap-2">
                                                    <span className="text-yellow-400">INFO</span>
                                                    <span>{selectedCharUnlocked ? t(selectedChar.descKey) : t('UNLOCK_HINT')}</span>
                                                </div>
                                                <div className="flex flex-wrap gap-2 text-xs font-bold text-gray-300">
                                                    <span className="px-2 py-1 border border-gray-700 rounded">HP {Math.ceil(selectedChar.baseStats.hp / 2)}</span>
                                                    <span className="px-2 py-1 border border-gray-700 rounded">DMG {Math.round(selectedChar.baseStats.damage * 10) / 10}</span>
                                                    <span className="px-2 py-1 border border-gray-700 rounded">SPD {Math.round(selectedChar.baseStats.speed * 10) / 10}</span>
                                                    <span className="px-2 py-1 border border-gray-700 rounded">ROF {Math.max(0.1, Math.round((60 / selectedChar.baseStats.fireRate) * 10) / 10)}/s</span>
                                                    <span className="px-2 py-1 border border-gray-700 rounded">RNG {Math.round(selectedChar.baseStats.range)}</span>
                                                </div>
                                            </div>

                                            <div className="flex items-center gap-6 justify-center">
                                                <button onClick={() => setSelectedCharIndex(p => (p - 1 + CHARACTERS.length) % CHARACTERS.length)} className="text-6xl text-gray-600 hover:text-white">&lt;</button>
                                                <div className="text-center">
                                                    <div className="w-32 h-32 mx-auto bg-gray-800 rounded-full mb-3 flex items-center justify-center border-4 border-gray-700 overflow-hidden relative">
                                                        <div className={`transform scale-[2.5] ${selectedCharUnlocked ? '' : 'opacity-30'}`}>
                                                            <SpritePreview spriteName={selectedChar.sprite} assetLoader={uiAssetLoader} />
                                                        </div>
                                                        {!selectedCharUnlocked && (
                                                            <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-red-300 text-xs font-bold tracking-widest">
                                                                {t('LOCKED')}
                                                            </div>
                                                        )}
                                                    </div>
                                                    <div className="text-xs text-gray-500 uppercase tracking-widest">{t('CHARACTER_SELECT')}</div>
                                                </div>
                                                <button onClick={() => setSelectedCharIndex(p => (p + 1) % CHARACTERS.length)} className="text-6xl text-gray-600 hover:text-white">&gt;</button>
                                            </div>

                                            <div className="text-left md:text-right space-y-2 text-sm text-gray-400">
                                                <div className="uppercase tracking-widest text-xs text-gray-500">{t('STARTER_INFO')}</div>
                                                <div>ITEM: {t('STARTER_ITEM_NONE')}</div>
                                                <div>PASSIVE: {t('PASSIVE_HINT')}</div>
                                            </div>
                                        </div>

                                        <div className="w-full max-w-lg border-t border-gray-700 pt-5 mt-2">
                                            <div className="text-xs text-gray-500 uppercase tracking-widest mb-3">{t('DIFFICULTY_TITLE')}</div>
                                            <div className="flex flex-col gap-2">
                                                {DIFFICULTY_OPTIONS.map((opt, idx) => {
                                                    const active = idx === difficultyIndex;
                                                    return (
                                                        <button
                                                            key={opt.id}
                                                            onClick={() => setDifficultyIndex(idx)}
                                                            className={`flex items-center justify-between px-4 py-2 border-2 text-sm font-bold transition-colors ${active ? 'border-white bg-white text-black' : 'border-gray-700 text-gray-300 hover:border-gray-500'}`}
                                                        >
                                                            <span>{t(opt.labelKey)}</span>
                                                            <span className="text-xs text-gray-500">{active ? '[x]' : '[ ]'}</span>
                                                        </button>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        <div className="mt-8 flex flex-col items-center">
                                            <button
                                                className={`px-10 py-3 font-black text-2xl transition-colors ${selectedCharUnlocked ? 'bg-white text-black hover:bg-cyan-400' : 'bg-gray-700 text-gray-400 cursor-not-allowed'}`}
                                                onClick={startGame}
                                                disabled={!selectedCharUnlocked}
                                            >
                                                {t('START_RUN')}
                                            </button>
                                            <button className="mt-4 text-gray-500 hover:text-white underline" onClick={() => setStatus(GameStatus.MENU)}>{t('CANCEL')}</button>
                                        </div>
                                    </div>
                                </div>
                            )}
                            {/* SETTINGS MODAL */}
                            {showSettings && (
                                <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/90 p-4">
                                    <div className="bg-neutral-900 border-2 border-gray-600 p-6 w-full max-w-lg shadow-2xl max-h-[90%] overflow-y-auto flex flex-col">
                                        <h2 className="text-3xl font-bold text-white mb-4 border-b border-gray-700 pb-2">{t('SETTING_TITLE')}</h2>
                                        <div className="space-y-2 flex-1 overflow-y-auto pr-2 custom-scrollbar" ref={keyListRef}>

                                            {/* 0: Language */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 0 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={() => {
                                                const langs = Object.values(Language);
                                                const idx = langs.indexOf(settings.language);
                                                setSettings(s => ({ ...s, language: langs[(idx + 1) % langs.length] }));
                                            }} onMouseEnter={() => setSettingsSelection(0)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_LANG')}</span>
                                                <div className="flex gap-1">
                                                    {Object.values(Language).map(l => (
                                                        <span key={l} className={`px-2 py-1 text-xs font-bold border rounded ${settings.language === l ? 'bg-white text-black' : 'text-gray-500 border-gray-700'}`}>{l.split('-')[1] || l.toUpperCase()}</span>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 1: Joysticks */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 1 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={() => setSettings(s => ({ ...s, enableJoysticks: !s.enableJoysticks }))} onMouseEnter={() => setSettingsSelection(1)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_JOYSTICKS')}</span>
                                                <div className={`w-6 h-6 border rounded flex items-center justify-center ${settings.enableJoysticks ? 'bg-cyan-500 border-cyan-500' : 'border-gray-600'}`}>
                                                    {settings.enableJoysticks && <div className="w-3 h-3 bg-white rounded-sm" />}
                                                </div>
                                            </div>

                                            {/* 2: Minimap */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 2 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={() => setSettings(s => ({ ...s, showMinimap: !s.showMinimap }))} onMouseEnter={() => setSettingsSelection(2)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_MINIMAP')}</span>
                                                <div className={`w-6 h-6 border rounded flex items-center justify-center ${settings.showMinimap ? 'bg-cyan-500 border-cyan-500' : 'border-gray-600'}`}>
                                                    {settings.showMinimap && <div className="w-3 h-3 bg-white rounded-sm" />}
                                                </div>
                                            </div>

                                            {/* 3: FPS Lock */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 3 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={() => setSettings(s => ({ ...s, fpsLock: s.fpsLock === 60 ? 30 : 60 }))} onMouseEnter={() => setSettingsSelection(3)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_FPS_LOCK')}</span>
                                                <div className="flex gap-1">
                                                    {[30, 60].map(v => (
                                                        <span key={v} className={`px-2 py-1 text-xs font-bold border rounded ${settings.fpsLock === v ? 'bg-white text-black' : 'text-gray-500 border-gray-700'}`}>{v}FPS</span>
                                                    ))}
                                                </div>
                                            </div>

                                            {/* 4: FPS */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 4 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={() => setSettings(s => ({ ...s, showFPS: !s.showFPS }))} onMouseEnter={() => setSettingsSelection(4)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_FPS')}</span>
                                                <div className={`w-6 h-6 border rounded flex items-center justify-center ${settings.showFPS ? 'bg-cyan-500 border-cyan-500' : 'border-gray-600'}`}>
                                                    {settings.showFPS && <div className="w-3 h-3 bg-white rounded-sm" />}
                                                </div>
                                            </div>

                                            {/* 5: Fullscreen */}
                                            <div className={`flex justify-between items-center p-2 rounded cursor-pointer ${settingsSelection === 5 ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`} onClick={toggleFullScreen} onMouseEnter={() => setSettingsSelection(5)}>
                                                <span className="text-gray-300 font-bold">{t('SETTING_FULLSCREEN')}</span>
                                                <div className={`w-6 h-6 border rounded flex items-center justify-center ${settings.isFullScreen ? 'bg-cyan-500 border-cyan-500' : 'border-gray-600'}`}>
                                                    {settings.isFullScreen && <div className="w-3 h-3 bg-white rounded-sm" />}
                                                </div>
                                            </div>

                                            {/* 5+: Keys */}
                                            <div className="pt-2 border-t border-gray-700 mt-2">
                                                <div className="text-gray-500 text-xs font-bold uppercase mb-2">{t('SETTING_KEYS')}</div>
                                                {ORDERED_KEYS.map((key, idx) => {
                                                    const globalIdx = 6 + idx;
                                                    const isActive = settingsSelection === globalIdx;
                                                    const isWaiting = waitingForKey === key;
                                                    return (
                                                        <div key={key} className={`flex justify-between items-center p-2 rounded cursor-pointer mb-1 ${isActive ? 'bg-white/10 border border-white/50' : 'border border-transparent'}`}
                                                            onClick={() => setWaitingForKey(key)}
                                                            onMouseEnter={() => setSettingsSelection(globalIdx)}>
                                                            <span className="text-gray-400 text-sm">{t(`KEY_${key.replace(/([A-Z])/g, '_$1').toUpperCase()}`)}</span>
                                                            <span className={`font-bold ${isWaiting ? 'text-red-500 animate-pulse' : 'text-cyan-400'}`}>
                                                                {isWaiting ? '...' : formatKey(settings.keyMap[key])}
                                                            </span>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        </div>

                                        {/* Close Button */}
                                        <div className="mt-4 pt-2 border-t border-gray-700">
                                            <button
                                                className={`w-full py-3 font-bold border-2 transition-colors ${settingsSelection === (6 + ORDERED_KEYS.length) ? 'bg-white text-black border-white' : 'bg-transparent text-gray-400 border-gray-600'}`}
                                                onClick={() => setShowSettings(false)}
                                                onMouseEnter={() => setSettingsSelection(6 + ORDERED_KEYS.length)}
                                            >
                                                {t('CLOSE')}
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}
                        </div>
                    </div>
                </main>

                {/* DESKTOP SIDEBAR */}
                {isInGame && (
                    <aside className="hidden md:flex flex-col w-72 bg-[#080808] border-l border-gray-800 z-40">
                        <div className="p-4 border-b border-gray-800 bg-black/40 h-72 flex flex-col items-center justify-center">
                            <div className="text-gray-600 text-xs font-bold uppercase mb-2 w-full text-center tracking-widest">{t('MAP')}</div>
                            <div className="relative w-full h-full bg-[#050505] rounded border border-gray-800 flex items-center justify-center overflow-hidden">
                                {settings.showMinimap && gameStats && gameStats.dungeon ? (() => {
                                    const visibleRooms = gameStats.dungeon;
                                    const xs = visibleRooms.map(r => r.x);
                                    const ys = visibleRooms.map(r => r.y);
                                    const minX = Math.min(...xs); const maxX = Math.max(...xs);
                                    const minY = Math.min(...ys); const maxY = Math.max(...ys);
                                    const w = maxX - minX + 1; const h = maxY - minY + 1;
                                    const cellSize = Math.min(20, 200 / Math.max(w, h));
                                    return (
                                        <div className="relative" style={{ width: w * cellSize, height: h * cellSize }}>
                                            {visibleRooms.map((r, i) => {
                                                const isCurrent = r.x === gameStats.currentRoomPos.x && r.y === gameStats.currentRoomPos.y;
                                                const isHidden = r.type === 'HIDDEN';
                                                return (
                                                    <div key={i}
                                                        className={`absolute border border-black/20 rounded-sm flex items-center justify-center text-[10px] font-bold ${isCurrent ? 'z-10 shadow-[0_0_8px_rgba(255,255,255,0.8)]' : ''} ${isHidden ? 'bg-[#0b1b3f] text-slate-200' : r.visited ? (r.type === 'BOSS' ? 'bg-red-900' : r.type === 'ITEM' ? 'bg-amber-600' : r.type === 'CHEST' ? 'bg-yellow-500' : r.type === 'DEVIL' ? 'bg-rose-700' : r.type === 'ELITE' ? 'bg-orange-700' : r.type === 'EVENT' ? 'bg-purple-700' : r.type === 'SHOP' ? 'bg-emerald-700' : 'bg-gray-600') : 'bg-gray-800'} ${isCurrent && isHidden ? 'ring-1 ring-cyan-200/70' : ''} ${isCurrent && !isHidden ? 'bg-white text-black' : ''}`}
                                                        style={{ left: (r.x - minX) * cellSize, top: (r.y - minY) * cellSize, width: cellSize, height: cellSize }}
                                                    >
                                                        {isHidden ? '?' : ''}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })() : <div className="text-gray-800 text-xs">OFFLINE</div>}
                            </div>
                        </div>
                        <div className="flex-1 p-4 overflow-y-auto custom-scrollbar bg-neutral-900/50">
                            <div className="text-gray-600 text-xs font-bold uppercase mb-3 w-full text-center tracking-widest border-b border-gray-800 pb-2">{t('ITEMS')}</div>
                            <div className="grid grid-cols-4 gap-2">
                                {gameStats && gameStats.inventory && gameStats.inventory.map((itemType, idx) => {
                                    const conf = ITEMS.find(i => i.type === itemType) || DROPS.find(d => d.type === itemType);
                                    const itemName = conf ? t(conf.nameKey) : String(itemType);
                                    const itemDesc = conf ? t(conf.descKey) : '';
                                    return (
                                        <div
                                            key={idx}
                                            className="aspect-square bg-black border border-gray-700 rounded p-1 flex items-center justify-center relative group hover:border-amber-500 transition-colors"
                                            title={itemDesc ? `${itemName} - ${itemDesc}` : itemName}
                                            onMouseEnter={(e) => handleItemTooltip(e, itemName, itemDesc)}
                                            onMouseMove={(e) => handleItemTooltip(e, itemName, itemDesc)}
                                            onMouseLeave={() => setItemTooltip(null)}
                                        >
                                            <SpritePreview spriteName={conf ? conf.sprite : 'ITEM'} assetLoader={uiAssetLoader} size={40} />
                                        </div>
                                    );
                                })}
                                {(!gameStats || !gameStats.inventory || gameStats.inventory.length === 0) && (
                                    <div className="col-span-4 text-center text-gray-700 text-xs italic py-4">Empty</div>
                                )}
                            </div>
                        </div>
                    </aside>
                )}
            </div>

            {/* MOBILE INFO */}
            {isInGame && (
                <div className="md:hidden flex h-24 bg-neutral-900 border-t border-gray-800 flex-none overflow-hidden">
                    <div className="w-24 h-full border-r border-gray-800 p-2 flex items-center justify-center bg-black/20">
                        {settings.showMinimap && gameStats && gameStats.dungeon && (
                            <div className="relative w-full h-full flex items-center justify-center transform scale-75 origin-center">
                                {(() => {
                                    const visibleRooms = gameStats.dungeon;
                                    const xs = visibleRooms.map(r => r.x);
                                    const ys = visibleRooms.map(r => r.y);
                                    const minX = Math.min(...xs); const minY = Math.min(...ys);
                                    return (
                                        <div className="relative">
                                            {visibleRooms.map((r, i) => {
                                                const isCurrent = r.x === gameStats.currentRoomPos.x && r.y === gameStats.currentRoomPos.y;
                                                const isHidden = r.type === 'HIDDEN';
                                                return (
                                                    <div key={i} className={`absolute w-3 h-3 rounded-sm flex items-center justify-center text-[8px] font-bold ${isHidden ? 'bg-[#0b1b3f] text-slate-200' : r.visited ? (r.type === 'BOSS' ? 'bg-red-800' : r.type === 'ITEM' ? 'bg-amber-700' : r.type === 'CHEST' ? 'bg-yellow-600' : r.type === 'DEVIL' ? 'bg-rose-700' : r.type === 'ELITE' ? 'bg-orange-700' : r.type === 'EVENT' ? 'bg-purple-700' : r.type === 'SHOP' ? 'bg-emerald-700' : 'bg-gray-500') : 'bg-gray-800'} ${isCurrent && !isHidden ? 'bg-white text-black' : ''} ${isCurrent && isHidden ? 'ring-1 ring-cyan-200/70' : ''}`}
                                                        style={{ left: (r.x - minX) * 12, top: (r.y - minY) * 12 }}>
                                                        {isHidden ? '?' : ''}
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    );
                                })()}
                            </div>
                        )}
                    </div>
                    <div className="flex-1 p-2 overflow-x-auto whitespace-nowrap flex items-center gap-2 custom-scrollbar">
                        {gameStats && gameStats.inventory && gameStats.inventory.length > 0 ? gameStats.inventory.map((itemType, idx) => {
                            const conf = ITEMS.find(i => i.type === itemType) || DROPS.find(d => d.type === itemType);
                            const itemName = conf ? t(conf.nameKey) : String(itemType);
                            const itemDesc = conf ? t(conf.descKey) : '';
                            return (
                                <div
                                    key={idx}
                                    className="inline-block w-16 h-16 bg-black border border-gray-700 rounded flex-shrink-0 flex items-center justify-center"
                                    title={itemDesc ? `${itemName} - ${itemDesc}` : itemName}
                                >
                                    <SpritePreview spriteName={conf ? conf.sprite : 'ITEM'} assetLoader={uiAssetLoader} size={48} />
                                </div>
                            );
                        }) : <span className="text-gray-700 text-sm italic pl-2">No Items</span>}
                    </div>
                </div>
            )}

            {/* FOOTER */}
            {settings.enableJoysticks && (
                <div className="flex-none h-48 bg-black/95 border-t-2 border-gray-800 relative z-50 flex items-center justify-between px-8 md:px-32">
                    <VirtualJoystick onMove={(v) => joystickMoveRef.current = v} label="MOVE" />
                    <div className="flex flex-col gap-4 items-center justify-center">
                        {!isOnlineSession && (
                            <button onClick={toggleMobilePause} className="w-16 h-16 rounded-full bg-gray-800 border border-gray-600 flex items-center justify-center active:bg-gray-700">
                                {status === GameStatus.PAUSED ? <PlayIcon /> : <PauseIcon />}
                            </button>
                        )}
                        {/* Added 'A' Button simulating Enter key */}
                        <button onClick={simulateEnter} className="w-16 h-16 rounded-full bg-green-700 border-2 border-green-500 flex items-center justify-center active:bg-green-600 shadow-lg" aria-label="Confirm">
                            <span className="font-black text-2xl text-white">A</span>
                        </button>
                    </div>
                    <VirtualJoystick onMove={(v) => joystickShootRef.current = v} label="SHOOT" color="#ef4444" />
                </div>
            )}

            {itemTooltip && (
                <div
                    className="fixed z-[90] pointer-events-none max-w-[260px] bg-black border border-amber-600 rounded shadow-xl p-2"
                    style={{ left: itemTooltip.x, top: itemTooltip.y }}
                >
                    <div className="text-amber-500 font-bold text-sm">{itemTooltip.name}</div>
                    <div className="text-gray-400 text-xs">{itemTooltip.desc}</div>
                </div>
            )}

            <style>{`
        .custom-scrollbar::-webkit-scrollbar { width: 6px; height: 6px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #111; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #444; border-radius: 3px; }
        .fps-stats { position: absolute !important; top: 0px !important; left: 0px !important; z-index: 100; transform: scale(1.2); transform-origin: top left; }
        .mosaic-overlay {
          position: absolute;
          inset: 0;
          pointer-events: none;
          background-image:
            linear-gradient(rgba(0,0,0,0.45) 1px, transparent 1px),
            linear-gradient(90deg, rgba(0,0,0,0.45) 1px, transparent 1px);
          background-size: 6px 6px;
          opacity: 0;
          z-index: 70;
        }
        .mosaic-in { animation: mosaicIn 1s steps(6) forwards; }
        .mosaic-out { animation: mosaicOut 1s steps(6) forwards; }
        .restart-bar {
          background: radial-gradient(circle at 20% 50%, rgba(239,68,68,0.25), rgba(20,20,20,0.9));
          position: relative;
        }
        .restart-fill {
          background: linear-gradient(90deg, #f43f5e, #fb7185, #fbbf24);
          box-shadow: 0 0 18px rgba(251,113,133,0.65), inset 0 0 8px rgba(255,255,255,0.2);
        }
        .restart-sheen {
          position: absolute;
          inset: 0;
          background: linear-gradient(120deg, transparent, rgba(255,255,255,0.35), transparent);
          transform: translateX(-60%);
          animation: sheen 1.4s linear infinite;
          pointer-events: none;
        }
        .boss-bar {
          background: linear-gradient(180deg, rgba(60,0,0,0.8), rgba(10,0,0,0.95));
        }
        .boss-fill {
          background: linear-gradient(90deg, #dc2626, #fb7185, #f59e0b);
          box-shadow: 0 0 22px rgba(239,68,68,0.6), inset 0 0 8px rgba(255,255,255,0.18);
        }
        .boss-sheen {
          position: absolute;
          inset: 0;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,0.25), transparent);
          opacity: 0.6;
          animation: sheen 1.8s linear infinite;
          pointer-events: none;
        }
        @keyframes sheen {
          0% { transform: translateX(-70%); }
          100% { transform: translateX(120%); }
        }
        @keyframes mosaicIn {
          0% { opacity: 0; background-size: 4px 4px; }
          100% { opacity: 1; background-size: 24px 24px; }
        }
        @keyframes mosaicOut {
          0% { opacity: 1; background-size: 24px 24px; }
          100% { opacity: 0; background-size: 4px 4px; }
        }
      `}</style>
        </div>
    );
}
