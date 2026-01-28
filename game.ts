
import { CONSTANTS } from './constants';
import {
    Entity, PlayerEntity, EnemyEntity, ProjectileEntity, ItemEntity, BombEntity, RemotePlayerEntity, SkullEntity,
    EntityType, EnemyType, Direction, Stats, ItemType, GameStatus, Room, Rect, Vector2, BulletShape, ShotMode
} from './types';
import { uuid, checkAABB, distance, normalizeVector, SeededRNG } from './utils';
import { generateDungeon, carveDoors } from './dungeon';
import { ROOM_THEMES } from './config/themes';
import { AssetLoader } from './assets';
import * as THREE from 'three';

// Import Configurations
import { ENEMIES, BOSSES } from './config/enemies';
import { ITEMS, DROPS } from './config/items';
import { CHARACTERS } from './config/characters';

const ENEMY_SHOOT_RATE_SCALE = 1 / 0.3;
const scaleEnemyShootInterval = (base: number) => Math.max(1, Math.round(base * ENEMY_SHOOT_RATE_SCALE));

const FLAME_BOSSES = new Set([
    'boss_flame_cinder',
    'boss_flame_pyre',
    'boss_flame_ember',
    'boss_flame_scorch',
    'boss_flame_lava',
    'boss_flame_ash',
    'boss_flame_forge',
    'boss_flame_bloom'
]);
const RAY_BOSSES = new Set([
    'boss_ray_prism',
    'boss_ray_lumen',
    'boss_ray_helios',
    'boss_ray_ion',
    'boss_ray_glaive',
    'boss_ray_mirror'
]);
const CHARGE_BOSSES = new Set([
    'boss_charge_bull',
    'boss_charge_ram',
    'boss_charge_drill',
    'boss_charge_stampede',
    'boss_charge_vanguard',
    'boss_charge_meteor'
]);
const GLOW_BOSSES = new Set([
    'boss_glow_oracle',
    'boss_glow_pulse',
    'boss_glow_comet',
    'boss_glow_glimmer',
    'boss_glow_neon'
]);
const CHAOS_BOSSES = new Set([
    'boss_chaos_shard',
    'boss_chaos_wild',
    'boss_chaos_crypt',
    'boss_chaos_flux',
    'boss_chaos_mirror'
]);
const FLAME_ENEMIES = new Set([
    'ember_imp',
    'flare_moth',
    'cinder_brute',
    'ash_hound',
    'pyro_gunner',
    'magma_ram',
    'emberling',
    'plague_bloom'
]);
const RAY_ENEMIES = new Set([
    'prism_wisp',
    'lumen_spire',
    'ion_hawk',
    'ray_drone',
    'mirror_slasher',
    'beam_turtle'
]);
const GLOW_BULLET_ENEMIES = new Set([
    'shard_mite',
    'glow_orb',
    'neon_sentry',
    'halo_serpent',
    'starling',
    'void_pulse'
]);

export class GameEngine {
    // Headless: No Canvas/Context here. 
    // The React Renderer will read the state of this engine.

    assets: AssetLoader;

    status: GameStatus = GameStatus.MENU;
    floorLevel: number = 1;
    baseSeed: number = 0;
    score: number = 0;
    gameTimeSeconds: number = 0;

    player: PlayerEntity;
    remotePlayers: Map<string, RemotePlayerEntity> = new Map();
    remoteTargets: Map<string, { x: number; y: number }> = new Map();
    entities: Entity[] = [];
    currentRoom: Room | null = null;
    dungeon: Room[] = [];
    roomRevision: number = 0;

    // Notification system
    notification: string | null = null;
    notificationTimer: number = 0;
    screenFlashTimer: number = 0;
    cameraShakeTimer: number = 0;

    // Restart Logic
    restartTimer: number = 0;

    // Pause Logic
    pauseLocked: boolean = false;
    bombLocked: boolean = false;

    // Selected Character
    characterId: string = 'alpha';
    floorThemeId: number | null = null;
    floorThemeLabel: string | null = null;
    difficulty: 'NORMAL' | 'HARD' = 'NORMAL';
    onlineMode: boolean = false;
    onlineIsHost: boolean = false;
    deadLocal: boolean = false;
    onlineRng: SeededRNG | null = null;
    nextFloorPromptActive: boolean = false;
    trapdoorSuppress: boolean = false;
    chargeTimer: number = 0;
    chargeDir: Vector2 | null = null;
    chargeActive: boolean = false;
    synergyApplied: Set<string> = new Set();

    // Callback to sync React UI
    onUiUpdate: (stats: any) => void;
    onItemCollected?: (item: ItemEntity, room: Room | null) => void;
    onPlayerDead?: (x: number, y: number) => void;

    // Camera State
    cameraQuaternion: THREE.Quaternion = new THREE.Quaternion();

    constructor(onUiUpdate: (stats: any) => void) {
        this.onUiUpdate = onUiUpdate;
        this.assets = new AssetLoader(); // Assets are still managed here to share textures

        // Default Player
        this.player = this.createPlayer('alpha');
    }

    startNewGame(characterId: string = 'alpha', difficulty: 'NORMAL' | 'HARD' = 'NORMAL') {
        this.characterId = characterId;
        this.difficulty = difficulty;
        this.onlineMode = false;
        this.onlineRng = null;
        this.floorLevel = 1;
        this.score = 0;
        this.gameTimeSeconds = 0;
        this.baseSeed = Math.floor(Math.random() * 1000000); // Initial random seed for the run
        this.player = this.createPlayer(characterId);
        this.chargeTimer = 0;
        this.chargeActive = false;
        this.chargeDir = null;
        this.synergyApplied = new Set();
        this.loadFloor(1);
        this.status = GameStatus.PLAYING;
        this.restartTimer = 0;
    }

    startNetworkGame(baseSeed: number, characterId: string = 'alpha', difficulty: 'NORMAL' | 'HARD' = 'NORMAL') {
        this.characterId = characterId;
        this.difficulty = difficulty;
        this.onlineMode = true;
        this.onlineRng = new SeededRNG(baseSeed + 9137);
        this.floorLevel = 1;
        this.score = 0;
        this.gameTimeSeconds = 0;
        this.baseSeed = baseSeed;
        this.player = this.createPlayer(characterId);
        this.chargeTimer = 0;
        this.chargeActive = false;
        this.chargeDir = null;
        this.synergyApplied = new Set();
        this.loadFloor(1);
        this.status = GameStatus.PLAYING;
        this.restartTimer = 0;
    }

    resumeGame() {
        if (this.status === GameStatus.PAUSED) {
            this.status = GameStatus.PLAYING;
        }
    }

    getEnemyDifficultyMultiplier() {
        return this.difficulty === 'HARD' ? 3 : 1;
    }

    getRoomAt(gx: number, gy: number): Room | undefined {
        const rx = Math.floor(gx / CONSTANTS.CANVAS_WIDTH);
        const ry = Math.floor(gy / CONSTANTS.CANVAS_HEIGHT);
        return this.dungeon.find(r => r.x === rx && r.y === ry);
    }

    createPlayer(characterId: string): PlayerEntity {
        // Find character config
        const config = CHARACTERS.find(c => c.id === characterId) || CHARACTERS[0];
        const s = config.baseStats;

        return {
            id: 'player',
            type: EntityType.PLAYER,
            x: CONSTANTS.CANVAS_WIDTH / 2 - CONSTANTS.PLAYER_SIZE / 2,
            y: CONSTANTS.CANVAS_HEIGHT / 2 - CONSTANTS.PLAYER_SIZE / 2,
            w: CONSTANTS.PLAYER_SIZE,
            h: CONSTANTS.PLAYER_SIZE,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config.color,
            markedForDeletion: false,
            stats: { ...s }, // Clone stats
            cooldown: 0,
            invincibleTimer: 0,
            inventory: [],
            keys: 1,
            bombs: 1,
            coins: 0,
            visualZ: 0,
            voxelModelId: config.voxelModelId
        };
    }

    makeItemId(kind: string, seed: number, x: number, y: number, extra?: string) {
        const suffix = extra ? `_${extra}` : '';
        return `${kind}_${Math.floor(seed)}_${Math.round(x)}_${Math.round(y)}${suffix}`;
    }

    ensureRoomLayout(room: Room) {
        const layout = room.layout;
        if (layout && layout.length > 0 && layout[0] && layout[0].length > 0) return;
        const w = CONSTANTS.ROOM_WIDTH;
        const h = CONSTANTS.ROOM_HEIGHT;
        const next: number[][] = [];
        for (let y = 0; y < h; y++) {
            const row: number[] = [];
            for (let x = 0; x < w; x++) {
                if (y === 0 || y === h - 1 || x === 0 || x === w - 1) {
                    row.push(1);
                } else {
                    row.push(0);
                }
            }
            next.push(row);
        }
        room.layout = next;
    }

    // Calculate geometric room growth based on run seed
    calculateRoomCount(level: number): number {
        const rng = new SeededRNG(this.baseSeed);
        let count = 5;

        // Simulate growth for previous levels to reach current state
        for (let i = 1; i < level; i++) {
            const increasePct = rng.range(0.2, 0.6); // 20% to 60%
            count = Math.floor(count * (1 + increasePct));
        }
        return count;
    }

    loadFloor(level: number) {
        this.floorLevel = level;
        // Deterministic seed for this floor based on run seed
        const floorSeed = this.baseSeed + (level * 1000);
        const roomCount = this.calculateRoomCount(level);
        const themeSeed = new SeededRNG(floorSeed + 12345);
        const fixedThemeId = level <= 5 ? Math.floor(themeSeed.next() * ROOM_THEMES.length) : undefined;
        this.floorThemeId = fixedThemeId !== undefined ? fixedThemeId : null;
        this.floorThemeLabel = fixedThemeId !== undefined ? (ROOM_THEMES[fixedThemeId]?.label || '???') : '???';
        this.dungeon = generateDungeon(level, floorSeed, roomCount, fixedThemeId);

        // Spawn entities for ALL rooms
        this.spawnAllEntities();

        const startRoom = this.dungeon.find(r => r.type === 'START');
        if (startRoom) {
            // Player Start Position (Global)
            const cx = startRoom.x * CONSTANTS.CANVAS_WIDTH + CONSTANTS.CANVAS_WIDTH / 2;
            const cy = startRoom.y * CONSTANTS.CANVAS_HEIGHT + CONSTANTS.CANVAS_HEIGHT / 2;
            this.player.x = cx - this.player.w / 2;
            this.player.y = cy - this.player.h / 2;
            this.currentRoom = startRoom;

            // Open doors for start room
            startRoom.doorAnim = { state: 'open', t: 1 };
        }
    }

    spawnAllEntities() {
        this.entities = [];
        this.dungeon.forEach(room => {
            const roomOffsetX = room.x * CONSTANTS.CANVAS_WIDTH;
            const roomOffsetY = room.y * CONSTANTS.CANVAS_HEIGHT;
            const cx = roomOffsetX + CONSTANTS.CANVAS_WIDTH / 2;
            const cy = roomOffsetY + CONSTANTS.CANVAS_HEIGHT / 2;

            this.ensureRoomLayout(room); // Ensure layout is generated for all rooms

            // Hidden Room Logic
            if (room.type === 'HIDDEN') {
                this.buildHiddenRoomEntities(room, cx, cy);
            }
            // Item Room
            else if (room.type === 'ITEM' && !room.itemCollected) {
                this.spawnItem(cx, cy, room.seed);
            }
            else if (room.type === 'CHEST') {
                this.spawnItem(cx, cy, room.seed);
            }
            else if (room.type === 'DEVIL') {
                this.spawnDevilItems(cx, cy, room.seed);
            }
            else if (room.type === 'EVENT') {
                this.spawnEventReward(cx, cy, room.seed);
            }
            else if (room.type === 'SHOP') {
                this.spawnShopItems(cx, cy, room.seed);
            }
            else if (room.type === 'BOSS') {
                this.spawnBoss(cx, cy, room.seed);
            }
            else if (room.type === 'NORMAL' || room.type === 'ELITE') {
                this.spawnEnemiesForRoom(room, cx, cy);
            }

            // Initialize Doors
            if (room.forcedOpen || room.cleared || room.type === 'START') {
                room.doorAnim = { state: 'open', t: 1 };
            } else {
                room.doorAnim = { state: 'closing', t: 1 }; // Default closed state, but logic will open if cleared
            }
            carveDoors(room.layout, room.doors); // Carve doors for all rooms
        });
    }

    // Renamed/Replaced enterRoom
    enterRoom(room: Room, inputDir: Direction | null) {
        // Legacy stub if needed, but we should use checkRoomTransition
        // This method is no longer used for room transitions in seamless mode.
        // Player position is handled by global coordinates.
        // Room state (cleared, visited) is updated by checkRoomTransition.
    }

    // Adjusted to use global center coordinates
    spawnEnemiesForRoom(room: Room, roomCenterX: number, roomCenterY: number) {
        const rng = new SeededRNG(room.seed + 100);
        const baseCount = 2 + rng.rangeInt(0, 2) + this.floorLevel;
        const count = baseCount + (room.type === 'ELITE' ? 2 : 0); // countBonus for elite

        const validEnemies = ENEMIES.filter(e => e.minFloor <= this.floorLevel && e.type !== EnemyType.BOSS);

        const checkTileBlocked = (x: number, y: number, size: number): boolean => {
            const ts = CONSTANTS.TILE_SIZE;
            const roomOriginX = room.x * CONSTANTS.CANVAS_WIDTH;
            const roomOriginY = room.y * CONSTANTS.CANVAS_HEIGHT;
            const localX = x - roomOriginX;
            const localY = y - roomOriginY;

            const corners = [
                { x: localX, y: localY }, { x: localX + size, y: localY }, { x: localX, y: localY + size }, { x: localX + size, y: localY + size }
            ];
            for (const p of corners) {
                const cx = Math.floor(p.x / ts);
                const cy = Math.floor(p.y / ts);
                if (cy < 0 || cy >= room.layout.length || cx < 0 || cx >= room.layout[0].length) return true;
                const tile = room.layout[cy][cx];
                if (tile === 1 || tile === 2) return true;
            }
            return false;
        };

        const isBlockedByEntity = (x: number, y: number, size: number) => {
            const rect = { x, y, w: size, h: size } as Rect;
            for (const e of this.entities) {
                if (e.markedForDeletion) continue;
                if (e.type === EntityType.OBSTACLE || e.type === EntityType.PEDESTAL || e.type === EntityType.ITEM || e.type === EntityType.TRAPDOOR) {
                    if (checkAABB(rect, e)) return true;
                }
            }
            return false;
        };

        for (let i = 0; i < count; i++) {
            let ex = 0;
            let ey = 0;
            let valid = false;

            const config = rng.weightedChoice(validEnemies);
            if (!config) continue;

            for (let attempt = 0; attempt < 10; attempt++) {
                // Spawn within room bounds, relative to room center
                ex = roomCenterX + rng.range(-CONSTANTS.CANVAS_WIDTH / 2 + CONSTANTS.TILE_SIZE * 2, CONSTANTS.CANVAS_WIDTH / 2 - CONSTANTS.TILE_SIZE * 2);
                ey = roomCenterY + rng.range(-CONSTANTS.CANVAS_HEIGHT / 2 + CONSTANTS.TILE_SIZE * 2, CONSTANTS.CANVAS_HEIGHT / 2 - CONSTANTS.TILE_SIZE * 2);

                // Check distance to player's *initial* spawn point for this floor, not current player pos
                const playerInitialX = this.player.x + this.player.w / 2;
                const playerInitialY = this.player.y + this.player.h / 2;
                if (distance({ x: ex, y: ey }, { x: playerInitialX, y: playerInitialY }) < 150) continue;

                if (checkTileBlocked(ex, ey, config.size)) continue;
                if (isBlockedByEntity(ex, ey, config.size)) continue;
                valid = true;
                break;
            }

            if (!valid) continue;

            const statMultiplier = room.type === 'ELITE' ? 1.2 : 1;
            const diffMult = this.getEnemyDifficultyMultiplier() * statMultiplier;
            const isElite = statMultiplier > 1;
            const hp = (config.hpBase * diffMult) + (this.floorLevel * config.hpPerLevel * diffMult);

            const canShoot = config.shotSpeed > 0 || config.range > 0;
            const baseFireRate = canShoot ? scaleEnemyShootInterval(config.fireRate) : config.fireRate;
            const fireRate = canShoot ? Math.max(5, Math.round(baseFireRate / diffMult)) : baseFireRate;

            const spawnSeed = Math.floor(rng.next() * 1000000);
            const enemy: EnemyEntity = {
                id: uuid(),
                type: EntityType.ENEMY,
                x: ex, y: ey,
                w: config.size, h: config.size,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: config.color,
                markedForDeletion: false,
                enemyType: config.type,
                enemyId: config.id,
                voxelModelId: config.voxelModelId,
                hp: hp,
                maxHp: hp,
                aiState: 'IDLE',
                timer: 0,
                orbitAngle: rng.next() * Math.PI * 2,
                flying: config.flying,
                spawnSeed,
                elite: isElite,
                stats: {
                    speed: config.speed * diffMult,
                    damage: config.damage * diffMult,
                    fireRate,
                    shotSpeed: config.shotSpeed * diffMult,
                    range: config.range * diffMult
                },
                visualZ: config.flying ? 20 : 0
            };
            this.entities.push(enemy);
        }
    }

    spawnEnemy(id: string, x: number, y: number, isElite: boolean) {
        const proto = ENEMIES.find(e => e.id === id);
        if (!proto) return;
        const hpMult = this.getEnemyDifficultyMultiplier() * (1 + (this.floorLevel * 0.2));
        const hp = Math.floor(proto.hpBase * hpMult * (isElite ? 2.5 : 1));

        const enemy: EnemyEntity = {
            id: uuid(),
            type: EntityType.ENEMY,
            enemyType: proto.type,
            x: x - CONSTANTS.ENEMY_SIZE / 2,
            y: y - CONSTANTS.ENEMY_SIZE / 2,
            w: CONSTANTS.ENEMY_SIZE * (isElite ? 1.4 : 1),
            h: CONSTANTS.ENEMY_SIZE * (isElite ? 1.4 : 1),
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: isElite ? '#fca5a5' : CONSTANTS.COLORS.ENEMY,
            markedForDeletion: false,
            hp, maxHp: hp,
            aiState: 'IDLE',
            timer: 0, // Use timer instead of aiTimer
            voxelModelId: proto.voxelModelId,
            enemyId: proto.id, // Add enemyId for consistency
            flying: proto.flying, // Add flying for consistency
            stats: { // Add stats for consistency
                speed: proto.speed * hpMult,
                damage: proto.damage * hpMult,
                fireRate: proto.fireRate,
                shotSpeed: proto.shotSpeed,
                range: proto.range
            },
            visualZ: proto.flying ? 20 : 0
        };

        // Attach meta for AI
        (enemy as any).protoId = id;
        this.entities.push(enemy);
    }

    spawnBoss(x: number, y: number, seed: number) {
        const rng = new SeededRNG(seed + 999);
        const config = rng.weightedChoice(BOSSES) || BOSSES[0];
        const diffMult = this.getEnemyDifficultyMultiplier();
        const hp = (config.hpBase * diffMult) + (this.floorLevel * config.hpPerLevel * diffMult);
        const canShoot = config.shotSpeed > 0 || config.range > 0;
        const baseFireRate = canShoot ? scaleEnemyShootInterval(config.fireRate) : config.fireRate;
        const fireRate = canShoot ? Math.max(5, Math.round(baseFireRate / diffMult)) : baseFireRate;
        const spawnSeed = this.onlineMode ? Math.floor((this.currentRoom?.seed ?? this.baseSeed) + 7777) : undefined;
        const boss: EnemyEntity = {
            id: uuid(),
            type: EntityType.ENEMY,
            x: x - config.size / 2, y: y - config.size / 2,
            w: config.size, h: config.size,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config.color,
            markedForDeletion: false,
            enemyType: config.type,
            hp: hp,
            maxHp: hp,
            aiState: 'IDLE',
            timer: 0,
            flying: config.flying,
            bossId: config.id,
            bossPhase: 0,
            bossSpin: 0,
            ...(spawnSeed !== undefined ? { spawnSeed } : {}),
            stats: {
                speed: config.speed * diffMult,
                damage: config.damage * diffMult,
                fireRate,
                shotSpeed: config.shotSpeed * diffMult,
                range: config.range * diffMult
            },
            visualZ: 40 // Hover high
        };
        this.entities.push(boss);
    }

    spawnPedestal(x: number, y: number) {
        this.entities.push({
            id: uuid(),
            type: EntityType.PEDESTAL,
            x: x - CONSTANTS.ITEM_SIZE / 2,
            y: y - CONSTANTS.ITEM_SIZE / 2 + 8, // Offset slightly down so item sits on top
            w: CONSTANTS.ITEM_SIZE,
            h: CONSTANTS.ITEM_SIZE,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: CONSTANTS.COLORS.PEDESTAL,
            markedForDeletion: false
        });
    }

    spawnItem(x: number, y: number, seed?: number, choiceGroupId?: string) {
        this.spawnPedestal(x, y);
        const baseSeed = this.currentRoom ? this.currentRoom.seed : this.baseSeed;
        const fallbackSeed = baseSeed + Math.floor(x) * 31 + Math.floor(y) * 17;
        const rng = seed !== undefined
            ? new SeededRNG(seed)
            : new SeededRNG(fallbackSeed);
        const config = rng.weightedChoice(ITEMS);
        if (!config) return;
        const itemSeed = seed !== undefined ? seed : fallbackSeed;
        const id = this.onlineMode ? this.makeItemId('item', itemSeed, x, y, config.type) : uuid();

        const item: ItemEntity = {
            id,
            type: EntityType.ITEM,
            x: x - CONSTANTS.ITEM_SIZE / 2,
            y: y - CONSTANTS.ITEM_SIZE / 2,
            w: CONSTANTS.ITEM_SIZE,
            h: CONSTANTS.ITEM_SIZE,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config.color,
            markedForDeletion: false,
            itemType: config.type,
            name: config.nameKey,
            description: config.descKey,
            choiceGroupId: choiceGroupId,
            visualZ: 10 // Floating
        };
        this.entities.push(item);
    }

    spawnDevilItems(x: number, y: number, seed?: number) {
        const baseSeed = this.currentRoom ? this.currentRoom.seed : this.baseSeed;
        const fallbackSeed = baseSeed + Math.floor(x) * 29 + Math.floor(y) * 19;
        const rng = seed !== undefined
            ? new SeededRNG(seed)
            : new SeededRNG(fallbackSeed);
        const count = 1 + Math.floor(rng.next() * 4);
        const spacing = 70;
        const startX = x - ((count - 1) * spacing) / 2;
        const choiceId = `devil_${this.floorLevel}_${Math.floor(seed || rng.next() * 100000)}`;
        for (let i = 0; i < count; i++) {
            this.spawnPedestal(startX + i * spacing, y);
            const config = rng.weightedChoice(ITEMS);
            if (!config) continue;
            const costHearts = 1 + Math.floor(rng.next() * 3);
            const id = this.onlineMode
                ? this.makeItemId('devil', seed || fallbackSeed, startX + i * spacing, y, `${choiceId}_${i}`)
                : uuid();
            const item: ItemEntity = {
                id,
                type: EntityType.ITEM,
                x: startX + i * spacing - CONSTANTS.ITEM_SIZE / 2,
                y: y - CONSTANTS.ITEM_SIZE / 2,
                w: CONSTANTS.ITEM_SIZE,
                h: CONSTANTS.ITEM_SIZE,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: config.color,
                markedForDeletion: false,
                itemType: config.type,
                name: config.nameKey,
                description: config.descKey,
                choiceGroupId: choiceId,
                costHearts,
                visualZ: 10
            };
            this.entities.push(item);
        }
    }

    spawnHiddenItems(x: number, y: number, seed?: number) {
        const baseSeed = this.currentRoom ? this.currentRoom.seed : this.baseSeed;
        const fallbackSeed = baseSeed + Math.floor(x) * 23 + Math.floor(y) * 31;
        const rng = seed !== undefined
            ? new SeededRNG(seed + 333)
            : new SeededRNG(fallbackSeed + 333);
        const spacing = 70;
        const startX = x - spacing;
        const choiceId = `hidden_${this.floorLevel}_${Math.floor((seed ?? fallbackSeed) * 1000)}`;
        for (let i = 0; i < 3; i++) {
            this.spawnPedestal(startX + i * spacing, y);
            const config = rng.weightedChoice(ITEMS);
            if (!config) continue;
            const itemSeed = seed !== undefined ? seed + i * 17 : fallbackSeed + i * 17;
            const id = this.onlineMode ? this.makeItemId('hidden', itemSeed, startX + i * spacing, y, config.type) : uuid();
            const item: ItemEntity = {
                id,
                type: EntityType.ITEM,
                x: startX + i * spacing - CONSTANTS.ITEM_SIZE / 2,
                y: y - CONSTANTS.ITEM_SIZE / 2,
                w: CONSTANTS.ITEM_SIZE,
                h: CONSTANTS.ITEM_SIZE,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: config.color,
                markedForDeletion: false,
                itemType: config.type,
                name: config.nameKey,
                description: config.descKey,
                choiceGroupId: choiceId,
                visualZ: 10
            };
            this.entities.push(item);
        }
    }

    buildHiddenRoomEntities(room: Room, x: number, y: number) {
        const seed = room.seed;
        const baseSeed = room.seed + 333;
        const rng = new SeededRNG(baseSeed);
        const spacing = 70;
        const startX = x - spacing;
        const choiceId = `hidden_${this.floorLevel}_${Math.floor(seed * 1000)}`;
        // Entities are directly pushed to this.entities now, not preSpawnEntities
        for (let i = 0; i < 3; i++) {
            const px = startX + i * spacing;
            this.entities.push({
                id: uuid(),
                type: EntityType.PEDESTAL,
                x: px - CONSTANTS.ITEM_SIZE / 2,
                y: y - CONSTANTS.ITEM_SIZE / 2 + 8,
                w: CONSTANTS.ITEM_SIZE,
                h: CONSTANTS.ITEM_SIZE,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: CONSTANTS.COLORS.PEDESTAL,
                markedForDeletion: false
            } as Entity);
            const config = rng.weightedChoice(ITEMS);
            if (!config) continue;
            const itemSeed = seed + i * 17;
            const id = this.onlineMode ? this.makeItemId('hidden', itemSeed, px, y, config.type) : uuid();
            this.entities.push({
                id,
                type: EntityType.ITEM,
                x: px - CONSTANTS.ITEM_SIZE / 2,
                y: y - CONSTANTS.ITEM_SIZE / 2,
                w: CONSTANTS.ITEM_SIZE,
                h: CONSTANTS.ITEM_SIZE,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: config.color,
                markedForDeletion: false,
                itemType: config.type,
                name: config.nameKey,
                description: config.descKey,
                choiceGroupId: choiceId,
                visualZ: 10
            } as ItemEntity);
        }
    }

    spawnEventReward(x: number, y: number, seed?: number) {
        const baseSeed = this.currentRoom ? this.currentRoom.seed : this.baseSeed;
        const fallbackSeed = baseSeed + Math.floor(x) * 13 + Math.floor(y) * 7;
        const rng = seed !== undefined
            ? new SeededRNG(seed + 707)
            : new SeededRNG(fallbackSeed + 707);
        const roll = rng.next();
        if (roll < 0.4) {
            this.spawnPickup(x, y);
        } else if (roll < 0.7) {
            this.spawnKey(x, y);
        } else {
            this.spawnBombPickup(x, y);
        }
        if (rng.next() < 0.25) {
            this.spawnPickup(x + 26, y + 8);
        }
    }

    spawnShopItems(x: number, y: number, seed?: number) {
        const baseSeed = this.currentRoom ? this.currentRoom.seed : this.baseSeed;
        const fallbackSeed = baseSeed + Math.floor(x) * 19 + Math.floor(y) * 11;
        const rng = seed !== undefined
            ? new SeededRNG(seed + 909)
            : new SeededRNG(fallbackSeed + 909);
        const spacing = 70;
        const startX = x - spacing;
        for (let i = 0; i < 3; i++) {
            this.spawnPedestal(startX + i * spacing, y);
            const config = rng.weightedChoice(ITEMS);
            if (!config) continue;
            const rarity = Math.max(0, 8 - Math.round(config.weight));
            const costCoins = 5 + rarity + rng.rangeInt(0, 4);
            const itemSeed = seed !== undefined ? seed + i * 31 : fallbackSeed + i * 31;
            const id = this.onlineMode ? this.makeItemId('shop', itemSeed, startX + i * spacing, y, config.type) : uuid();
            const item: ItemEntity = {
                id,
                type: EntityType.ITEM,
                x: startX + i * spacing - CONSTANTS.ITEM_SIZE / 2,
                y: y - CONSTANTS.ITEM_SIZE / 2,
                w: CONSTANTS.ITEM_SIZE,
                h: CONSTANTS.ITEM_SIZE,
                velocity: { x: 0, y: 0 },
                knockbackVelocity: { x: 0, y: 0 },
                color: config.color,
                markedForDeletion: false,
                itemType: config.type,
                name: config.nameKey,
                description: config.descKey,
                costCoins,
                visualZ: 10
            };
            this.entities.push(item);
        }
    }

    spawnPickup(x: number, y: number) {
        const config = DROPS[0];
        const id = this.onlineMode ? this.makeItemId('pickup', this.currentRoom?.seed ?? this.baseSeed, x, y, config.type) : uuid();
        const pickup: ItemEntity = {
            id,
            type: EntityType.ITEM,
            x: x - 8,
            y: y - 8,
            w: 16,
            h: 16,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config.color,
            markedForDeletion: false,
            itemType: config.type,
            name: config.nameKey,
            description: config.descKey
        };
        this.entities.push(pickup);
    }

    spawnKey(x: number, y: number) {
        const config = DROPS.find(d => d.type === ItemType.KEY);
        const id = this.onlineMode ? this.makeItemId('drop', this.currentRoom?.seed ?? this.baseSeed, x, y, 'KEY') : uuid();
        const pickup: ItemEntity = {
            id,
            type: EntityType.ITEM,
            x: x - 8,
            y: y - 8,
            w: 16,
            h: 16,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config ? config.color : '#fbbf24',
            markedForDeletion: false,
            itemType: ItemType.KEY,
            name: config ? config.nameKey : 'PICKUP_KEY_NAME',
            description: config ? config.descKey : 'PICKUP_KEY_DESC'
        };
        this.entities.push(pickup);
    }

    spawnBombPickup(x: number, y: number) {
        const config = DROPS.find(d => d.type === ItemType.BOMB);
        const id = this.onlineMode ? this.makeItemId('drop', this.currentRoom?.seed ?? this.baseSeed, x, y, 'BOMB') : uuid();
        const pickup: ItemEntity = {
            id,
            type: EntityType.ITEM,
            x: x - 8,
            y: y - 8,
            w: 16,
            h: 16,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config ? config.color : '#6b7280',
            markedForDeletion: false,
            itemType: ItemType.BOMB,
            name: config ? config.nameKey : 'PICKUP_BOMB_NAME',
            description: config ? config.descKey : 'PICKUP_BOMB_DESC'
        };
        this.entities.push(pickup);
    }

    spawnCoin(x: number, y: number) {
        const config = DROPS.find(d => d.type === ItemType.COIN);
        const id = this.onlineMode ? this.makeItemId('drop', this.currentRoom?.seed ?? this.baseSeed, x, y, 'COIN') : uuid();
        const pickup: ItemEntity = {
            id,
            type: EntityType.ITEM,
            x: x - 8,
            y: y - 8,
            w: 16,
            h: 16,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: config ? config.color : '#fbbf24',
            markedForDeletion: false,
            itemType: ItemType.COIN,
            name: config ? config.nameKey : 'PICKUP_COIN_NAME',
            description: config ? config.descKey : 'PICKUP_COIN_DESC'
        };
        this.entities.push(pickup);
    }

    applySynergyBonuses() {
        const tagCounts: Record<string, number> = {};
        for (const itemType of this.player.inventory) {
            const config = ITEMS.find(i => i.type === itemType);
            if (!config || !config.tags) continue;
            for (const tag of config.tags) {
                tagCounts[tag] = (tagCounts[tag] || 0) + 1;
            }
        }

        const pStats = this.player.stats;
        const applyOnce = (tag: string, required: number, apply: () => void) => {
            if ((tagCounts[tag] || 0) < required) return;
            if (this.synergyApplied.has(tag)) return;
            apply();
            this.synergyApplied.add(tag);
            this.notification = 'NOTIF_SYNERGY';
            this.notificationTimer = 90;
        };

        applyOnce('laser', 2, () => {
            pStats.range *= 1.08;
            pStats.shotSpeed += 0.2;
        });
        applyOnce('charge', 2, () => {
            pStats.chargeRate = Math.max(0.2, pStats.chargeRate + 0.3);
            pStats.damage *= 1.05;
        });
        applyOnce('explosive', 2, () => {
            pStats.impactDamage += 0.5;
            pStats.damage *= 1.05;
        });
        applyOnce('chain', 2, () => {
            pStats.chain += 1;
        });
        applyOnce('homing', 2, () => {
            pStats.homing += 0.2;
        });
        applyOnce('pierce', 2, () => {
            pStats.pierce += 1;
        });
        applyOnce('bounce', 2, () => {
            pStats.bounce += 1;
        });

        if (pStats.chargeRate < 0.2) pStats.chargeRate = 0.2;
        if (pStats.fireRate < 5) pStats.fireRate = 5;
    }

    recordBossClear() {
        if (typeof localStorage === 'undefined') return;
        const key = 'birth-progress';
        let progress = { bossClears: 0 };
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const parsed = JSON.parse(raw);
                if (parsed && typeof parsed === 'object') {
                    progress = { bossClears: Number(parsed.bossClears) || 0 };
                }
            }
        } catch {
            progress = { bossClears: 0 };
        }
        progress.bossClears += 1;
        try {
            localStorage.setItem(key, JSON.stringify(progress));
        } catch {
            return;
        }
        this.notification = 'NOTIF_UNLOCK_PROGRESS';
        this.notificationTimer = 120;
    }

    spawnBomb(x: number, y: number) {
        const size = 20;
        const bomb: BombEntity = {
            id: uuid(),
            type: EntityType.BOMB,
            x: x - size / 2,
            y: y - size / 2,
            w: size,
            h: size,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: '#111827',
            markedForDeletion: false,
            timer: 3,
            ownerId: 'player'
        };
        this.entities.push(bomb);
    }

    spawnRemoteBombFx(x: number, y: number) {
        const size = 20;
        const bomb: BombEntity = {
            id: uuid(),
            type: EntityType.BOMB,
            x: x - size / 2,
            y: y - size / 2,
            w: size,
            h: size,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: '#111827',
            markedForDeletion: false,
            timer: 0.05,
            ownerId: 'remote',
            fxOnly: true
        };
        this.entities.push(bomb);
    }

    spawnTrapdoor(x: number, y: number) {
        const td: Entity = {
            id: uuid(),
            type: EntityType.TRAPDOOR,
            x: x - 24, y: y - 24,
            w: 48, h: 48,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: CONSTANTS.COLORS.TRAPDOOR,
            markedForDeletion: false
        };
        this.entities.push(td);
    }

    explodeBomb(bomb: BombEntity) {
        if (!this.currentRoom) return;
        bomb.markedForDeletion = true;
        this.screenFlashTimer = Math.max(this.screenFlashTimer, 12);
        this.cameraShakeTimer = Math.max(this.cameraShakeTimer, 16);

        const ts = CONSTANTS.TILE_SIZE;
        const center = { x: bomb.x + bomb.w / 2, y: bomb.y + bomb.h / 2 };
        const radius = ts * 1.6;

        const playerCenter = { x: this.player.x + this.player.w / 2, y: this.player.y + this.player.h / 2 };
        const distToPlayer = distance(center, playerCenter);
        if (distToPlayer <= radius) {
            const hitDir = normalizeVector({ x: playerCenter.x - center.x, y: playerCenter.y - center.y });
            this.damagePlayer(1, 4, hitDir);
        }

        // Determine the room where the bomb exploded
        const roomX = Math.floor(center.x / CONSTANTS.CANVAS_WIDTH);
        const roomY = Math.floor(center.y / CONSTANTS.CANVAS_HEIGHT);
        const room = this.dungeon.find(r => r.x === roomX && r.y === roomY);
        if (!room) return;

        const layout = room.layout;
        const roomOriginX = room.x * CONSTANTS.CANVAS_WIDTH;
        const roomOriginY = room.y * CONSTANTS.CANVAS_HEIGHT;

        // Convert bomb center to local room coordinates
        const localBombCenterX = center.x - roomOriginX;
        const localBombCenterY = center.y - roomOriginY;

        const startX = Math.max(0, Math.floor((localBombCenterX - radius) / ts));
        const endX = Math.min(layout[0].length - 1, Math.floor((localBombCenterX + radius) / ts));
        const startY = Math.max(0, Math.floor((localBombCenterY - radius) / ts));
        const endY = Math.min(layout.length - 1, Math.floor((localBombCenterY + radius) / ts));

        for (let y = startY; y <= endY; y++) {
            for (let x = startX; x <= endX; x++) {
                const tileCenter = { x: (x + 0.5) * ts, y: (y + 0.5) * ts };
                if (distance({ x: localBombCenterX, y: localBombCenterY }, tileCenter) <= radius && layout[y][x] === 2) {
                    layout[y][x] = 0;
                }
            }
        }

        this.entities.forEach(e => {
            if (e.type === EntityType.OBSTACLE) {
                const ec = { x: e.x + e.w / 2, y: e.y + e.h / 2 };
                if (distance(center, ec) <= radius) {
                    e.markedForDeletion = true;
                }
            }
        });

        carveDoors(room.layout, room.doors);
        if (!room.doorAnim) {
            room.doorAnim = { state: 'open', t: 1 };
        } else {
            room.doorAnim.state = 'open';
            room.doorAnim.t = 1;
        }
        room.forcedOpen = true;

        this.tryOpenHiddenDoor(center, radius);
    }

    tryOpenHiddenDoor(center: { x: number; y: number }, radius: number) {
        if (!this.currentRoom) return;
        const ts = CONSTANTS.TILE_SIZE;
        // Room center relative to the current room
        const roomOriginX = this.currentRoom.x * CONSTANTS.CANVAS_WIDTH;
        const roomOriginY = this.currentRoom.y * CONSTANTS.CANVAS_HEIGHT;
        const roomCenter = {
            x: roomOriginX + CONSTANTS.CANVAS_WIDTH / 2,
            y: roomOriginY + CONSTANTS.CANVAS_HEIGHT / 2
        };

        const dirs: { dir: Direction; dx: number; dy: number }[] = [
            { dir: Direction.UP, dx: 0, dy: -1 },
            { dir: Direction.DOWN, dx: 0, dy: 1 },
            { dir: Direction.LEFT, dx: -1, dy: 0 },
            { dir: Direction.RIGHT, dx: 1, dy: 0 }
        ];

        const circleHitsRect = (rect: { x: number; y: number; w: number; h: number }) => {
            const closestX = Math.max(rect.x, Math.min(center.x, rect.x + rect.w));
            const closestY = Math.max(rect.y, Math.min(center.y, rect.y + rect.h));
            const dx = center.x - closestX;
            const dy = center.y - closestY;
            return (dx * dx + dy * dy) <= (radius * radius);
        };

        const hitsWallBand = (dir: Direction) => {
            const roomW = (CONSTANTS.ROOM_WIDTH - 1) * ts;
            const roomH = (CONSTANTS.ROOM_HEIGHT - 1) * ts;
            const bandSize = ts * 1.4;
            // Calculations need to be in Global Coords for the check, or local? 
            // The center passed in IS global.
            // But the rects defined below assume local 0..CANVAS_WIDTH.
            // We need to offset the rects by roomOrigin.

            if (dir === Direction.UP) {
                return circleHitsRect({ x: roomCenter.x - bandSize / 2, y: roomOriginY, w: bandSize, h: ts });
            }
            if (dir === Direction.DOWN) {
                return circleHitsRect({ x: roomCenter.x - bandSize / 2, y: roomOriginY + CONSTANTS.CANVAS_HEIGHT - ts, w: bandSize, h: ts });
            }
            if (dir === Direction.LEFT) {
                return circleHitsRect({ x: roomOriginX, y: roomCenter.y - bandSize / 2, w: ts, h: bandSize });
            }
            // RIGHT
            return circleHitsRect({ x: roomOriginX + CONSTANTS.CANVAS_WIDTH - ts, y: roomCenter.y - bandSize / 2, w: ts, h: bandSize });
        };

        for (const d of dirs) {
            const neighbor = this.dungeon.find(r => r.x === this.currentRoom!.x + d.dx && r.y === this.currentRoom!.y + d.dy);
            if (!neighbor || neighbor.type !== 'HIDDEN') continue;
            if (!hitsWallBand(d.dir)) continue;

            const carveIrregularHole = (room: Room, dir: Direction) => {
                if (!room.layout) return;
                const h = room.layout.length;
                const w = room.layout[0].length;
                const cx = Math.floor(w / 2);
                const cy = Math.floor(h / 2);
                const mark = (x: number, y: number, value: number) => {
                    if (y < 0 || y >= h || x < 0 || x >= w) return;
                    room.layout[y][x] = value;
                };
                if (dir === Direction.UP) {
                    mark(cx, 0, 4); // 4 = Broken Wall/Door
                    mark(cx - 1, 0, 0);
                    mark(cx + 1, 0, 0);
                    mark(cx, 1, 0);
                    mark(cx - 1, 1, 0);
                } else if (dir === Direction.DOWN) {
                    mark(cx, h - 1, 4);
                    mark(cx - 1, h - 1, 0);
                    mark(cx + 1, h - 1, 0);
                    mark(cx, h - 2, 0);
                    mark(cx + 1, h - 2, 0);
                } else if (dir === Direction.LEFT) {
                    mark(0, cy, 4);
                    mark(0, cy - 1, 0);
                    mark(0, cy + 1, 0);
                    mark(1, cy, 0);
                    mark(1, cy - 1, 0);
                } else if (dir === Direction.RIGHT) {
                    mark(w - 1, cy, 4);
                    mark(w - 1, cy - 1, 0);
                    mark(w - 1, cy + 1, 0);
                    mark(w - 2, cy, 0);
                    mark(w - 2, cy + 1, 0);
                }
            };

            this.currentRoom.doors[d.dir] = true;
            const opposite = d.dir === Direction.UP ? Direction.DOWN :
                d.dir === Direction.DOWN ? Direction.UP :
                    d.dir === Direction.LEFT ? Direction.RIGHT : Direction.LEFT;
            neighbor.doors[opposite] = true;
            neighbor.cleared = true;
            neighbor.forcedOpen = true;
            neighbor.visited = true;

            carveDoors(this.currentRoom.layout, this.currentRoom.doors);
            carveDoors(neighbor.layout, neighbor.doors);
            carveIrregularHole(this.currentRoom, d.dir);
            carveIrregularHole(neighbor, opposite);
            if (!neighbor.doorAnim) neighbor.doorAnim = { state: 'open', t: 1 };
            this.roomRevision += 1;
            break;
        }
    }

    checkRoomTransition() {
        // Determine which room the player is in based on Global Coordinates
        // Use center of player
        const pcx = this.player.x + this.player.w / 2;
        const pcy = this.player.y + this.player.h / 2;

        const rx = Math.floor(pcx / CONSTANTS.CANVAS_WIDTH);
        const ry = Math.floor(pcy / CONSTANTS.CANVAS_HEIGHT);

        // Only update if we changed rooms
        if (!this.currentRoom || this.currentRoom.x !== rx || this.currentRoom.y !== ry) {
            const newRoom = this.dungeon.find(r => r.x === rx && r.y === ry);
            if (newRoom) {
                this.currentRoom = newRoom;

                // On Enter Logic
                if (!newRoom.visited) {
                    newRoom.visited = true;
                    if (newRoom.type === 'ELITE') {
                        this.notification = 'NOTIF_ELITE_ROOM';
                        this.notificationTimer = 90;
                    } else if (newRoom.type === 'SHOP') {
                        this.notification = 'NOTIF_SHOP_ROOM';
                        this.notificationTimer = 90;
                    } else if (newRoom.type === 'EVENT') {
                        this.notification = 'NOTIF_EVENT_ROOM';
                        this.notificationTimer = 90;
                    }
                }
            }
        }
    }



    getUiState() {
        let nearbyItem = null;
        let bossData = null;

        if (this.currentRoom) {
            let closestDist = 120; // Increased Inspection Radius from 80 to 120
            const cx = this.player.x + this.player.w / 2;
            const cy = this.player.y + this.player.h / 2;

            for (const e of this.entities) {
                if (e.type === EntityType.ITEM && !e.markedForDeletion) {
                    const ecx = e.x + e.w / 2;
                    const ecy = e.y + e.h / 2;
                    const d = Math.sqrt(Math.pow(ecx - cx, 2) + Math.pow(ecy - cy, 2));

                    if (d < closestDist) {
                        closestDist = d;
                        nearbyItem = {
                            name: (e as ItemEntity).name,
                            desc: (e as ItemEntity).description,
                            x: e.x, y: e.y, w: e.w, h: e.h,
                            costCoins: (e as ItemEntity).costCoins
                        };
                    }
                }
                if (e.type === EntityType.ENEMY && (e as EnemyEntity).enemyType === EnemyType.BOSS) {
                    const b = e as EnemyEntity;

                    // Boss UI Logic: Only show if player is in same room as boss
                    const bRoom = this.getRoomAt(b.x, b.y);
                    const pRoom = this.getRoomAt(this.player.x, this.player.y);

                    if (bRoom && pRoom && bRoom === pRoom) {
                        const conf = BOSSES.find(x => x.id === b.bossId) || BOSSES[0];
                        bossData = {
                            name: conf ? conf.name : 'BOSS',
                            hp: b.hp,
                            maxHp: b.maxHp
                        };
                    }
                }
            }
        }

        return {
            hp: this.player.stats.hp,
            maxHp: this.player.stats.maxHp,
            floor: this.floorLevel,
            themeName: this.floorThemeLabel,
            score: this.score,
            gameTimeSeconds: this.gameTimeSeconds,
            seed: this.baseSeed,
            items: this.player.inventory.length,
            keys: this.player.keys,
            bombs: this.player.bombs,
            coins: this.player.coins,
            notification: this.notification,
            screenFlashTimer: this.screenFlashTimer,
            cameraShakeTimer: this.cameraShakeTimer,
            dungeon: this.dungeon.map(r => ({ x: r.x, y: r.y, type: r.type, visited: r.visited })),
            currentRoomPos: this.currentRoom ? { x: this.currentRoom.x, y: this.currentRoom.y } : { x: 0, y: 0 },
            stats: this.player.stats,
            nearbyItem,
            boss: bossData,
            restartTimer: this.restartTimer,
            inventory: [...this.player.inventory], // Fix: Include inventory in UI state
            nextFloorPrompt: this.nextFloorPromptActive
        };
    }

    confirmNextFloor(accept: boolean) {
        if (!this.nextFloorPromptActive) return;
        if (accept) {
            this.nextFloorPromptActive = false;
            this.trapdoorSuppress = false;
            this.loadFloor(this.floorLevel + 1);
            return;
        }
        this.nextFloorPromptActive = false;
        this.trapdoorSuppress = true;
    }

    update(input: { move: { x: number, y: number }, shoot: { x: number, y: number } | null, restart?: boolean, pause?: boolean, bomb?: boolean }, dt: number = 1 / 60) {

        let effectiveInput = input;
        if (this.onlineMode && this.deadLocal) {
            effectiveInput = { move: { x: 0, y: 0 }, shoot: null, restart: false, pause: false, bomb: false };
        }

        // Toggle Pause Logic
        if (effectiveInput.pause) {
            if (!this.pauseLocked) {
                if (this.status === GameStatus.PLAYING) {
                    this.status = GameStatus.PAUSED;
                } else if (this.status === GameStatus.PAUSED) {
                    this.status = GameStatus.PLAYING;
                }
                this.pauseLocked = true;
            }
        } else {
            this.pauseLocked = false;
        }

        if (effectiveInput.restart) {
            this.restartTimer++;
            if (this.restartTimer > 60) {
                this.startNewGame(this.characterId);
                this.notification = "NOTIF_RESTART";
                this.notificationTimer = 120;
            }
        } else {
            this.restartTimer = 0;
        }

        if (this.status === GameStatus.PAUSED) {
            this.onUiUpdate(this.getUiState());
            return;
        }

        if (this.status !== GameStatus.PLAYING) return;

        // Fallback logic not needed as player initialized in Start Room
        // if (!this.currentRoom && this.dungeon.length > 0) ...

        this.gameTimeSeconds += dt;

        if (this.notificationTimer > 0) {
            this.notificationTimer--;
            if (this.notificationTimer <= 0) {
                this.notification = null;
            }
        }
        if (this.screenFlashTimer > 0) this.screenFlashTimer--;
        if (this.cameraShakeTimer > 0) this.cameraShakeTimer--;

        if (this.currentRoom?.doorAnim) {
            const doorAnim = this.currentRoom.doorAnim;
            const doorSpeed = 0.08;
            if (doorAnim.state === 'closing') {
                doorAnim.t = Math.max(0, doorAnim.t - doorSpeed);
                if (doorAnim.t <= 0) doorAnim.state = 'closed';
            } else if (doorAnim.state === 'opening') {
                doorAnim.t = Math.min(1, doorAnim.t + doorSpeed);
                if (doorAnim.t >= 1) doorAnim.state = 'open';
            }
        }

        // --- Player Logic ---
        if (effectiveInput.move.x !== 0 || effectiveInput.move.y !== 0) {
            this.player.velocity.x = effectiveInput.move.x * this.player.stats.speed;
            this.player.velocity.y = effectiveInput.move.y * this.player.stats.speed;
        } else {
            this.player.velocity.x = 0;
            this.player.velocity.y = 0;
        }

        this.applyPhysics(this.player);
        this.checkRoomTransition();
        this.resolveWallCollision(this.player);

        if (this.player.cooldown > 0) this.player.cooldown--;
        const shotMode = this.player.stats.shotMode || 'normal';
        if (shotMode === 'charge') {
            if (effectiveInput.shoot) {
                this.chargeActive = true;
                this.chargeTimer = Math.min(1.4, this.chargeTimer + dt * Math.max(0.2, this.player.stats.chargeRate || 1));
                this.chargeDir = effectiveInput.shoot;
            } else if (this.chargeActive && this.player.cooldown <= 0) {
                const chargeRatio = Math.min(1, this.chargeTimer / 0.9);
                const dir = this.chargeDir || { x: 1, y: 0 };
                const chargedStats = {
                    ...this.player.stats,
                    damage: this.player.stats.damage * (1 + chargeRatio * 1.5),
                    range: this.player.stats.range * (1 + chargeRatio * 0.6),
                    shotSpeed: this.player.stats.shotSpeed * (1 + chargeRatio * 0.4),
                    bulletScale: this.player.stats.bulletScale + chargeRatio * 0.4
                };
                this.spawnProjectileFromStats(this.player, dir, chargedStats, chargeRatio);
                this.player.cooldown = Math.max(10, Math.round(this.player.stats.fireRate * (1.2 + chargeRatio)));
                this.chargeTimer = 0;
                this.chargeDir = null;
                this.chargeActive = false;
            }
        } else if (shotMode === 'laser') {
            if (effectiveInput.shoot && this.player.cooldown <= 0) {
                const laserStats = { ...this.player.stats, bulletShape: 'laser' as BulletShape, shotMode: 'laser' as ShotMode };
                this.spawnProjectileFromStats(this.player, effectiveInput.shoot, laserStats);
                this.player.cooldown = Math.max(8, Math.round(this.player.stats.fireRate * 0.9));
            }
        } else if (effectiveInput.shoot && this.player.cooldown <= 0) {
            this.spawnProjectileFromStats(this.player, effectiveInput.shoot, this.player.stats);
            this.player.cooldown = this.player.stats.fireRate;
        } else if (!effectiveInput.shoot) {
            this.chargeActive = false;
            this.chargeDir = null;
            this.chargeTimer = 0;
        }

        if (effectiveInput.bomb) {
            if (!this.bombLocked && this.player.bombs > 0) {
                this.player.bombs = Math.max(0, this.player.bombs - 1);
                const cx = this.player.x + this.player.w / 2;
                const cy = this.player.y + this.player.h / 2;
                this.spawnBomb(cx, cy);
            }
            this.bombLocked = true;
        } else {
            this.bombLocked = false;
        }

        if (this.player.invincibleTimer > 0) this.player.invincibleTimer--;
        if (this.player.flashTimer && this.player.flashTimer > 0) this.player.flashTimer--;

        // --- Entity Loop ---
        const enemies = this.entities.filter(e => e.type === EntityType.ENEMY && !e.markedForDeletion) as EnemyEntity[];
        const roomIsClear = enemies.length === 0;

        // Fixed logic to ensure rooms clear when last enemy dies
        // Also covers cases where room has 0 enemies initially (if enterRoom didn't catch it)
        if (this.currentRoom && !this.currentRoom.cleared && roomIsClear) {
            this.currentRoom.cleared = true;
            carveDoors(this.currentRoom.layout, this.currentRoom.doors);
            if (this.currentRoom.doorAnim && this.currentRoom.doorAnim.state !== 'open') {
                this.currentRoom.doorAnim.state = 'opening';
                this.currentRoom.doorAnim.t = Math.max(0, this.currentRoom.doorAnim.t);
            }
            if (!this.notification) {
                this.notification = 'NOTIF_ROOM_CLEAR';
                this.notificationTimer = 70;
            }

            // Spawn rewards
            const shouldSpawnReward = !this.onlineMode || this.onlineIsHost;
            const rewardEligible = this.currentRoom.type === 'NORMAL' || this.currentRoom.type === 'ELITE';
            if (shouldSpawnReward && rewardEligible) {
                const rng = new SeededRNG(this.currentRoom.seed + 5051);
                const clearChance = this.currentRoom.type === 'ELITE' ? 0.55 : 0.35;
                if (rng.next() < clearChance) {
                    const cx = CONSTANTS.CANVAS_WIDTH / 2;
                    const cy = CONSTANTS.CANVAS_HEIGHT / 2;
                    const hpRatio = Math.max(0, Math.min(1, this.player.stats.hp / Math.max(1, this.player.stats.maxHp)));
                    const heartWeight = hpRatio <= 0.35 ? 45 : hpRatio <= 0.7 ? 30 : 15;
                    const coinWeight = hpRatio >= 0.8 ? 45 : 35;
                    const rewardPick = rng.weightedChoice([
                        { id: 'HEART', weight: heartWeight },
                        { id: 'COIN', weight: coinWeight },
                        { id: 'KEY', weight: 15 },
                        { id: 'BOMB', weight: 15 }
                    ]);
                    switch (rewardPick?.id) {
                        case 'HEART':
                            this.spawnPickup(cx, cy);
                            break;
                        case 'KEY':
                            this.spawnKey(cx, cy);
                            break;
                        case 'BOMB':
                            this.spawnBombPickup(cx, cy);
                            break;
                        default:
                            this.spawnCoin(cx, cy);
                            break;
                    }
                }
            }

            if (this.currentRoom.type === 'BOSS') {
                const cx = CONSTANTS.CANVAS_WIDTH / 2;
                const cy = CONSTANTS.CANVAS_HEIGHT / 2;
                this.spawnTrapdoor(cx, cy);
                const off = 80;
                const choiceId = `boss_reward_${this.floorLevel}`;
                const rng = new SeededRNG(this.currentRoom.seed + 999);
                this.spawnItem(cx - off, cy, rng.next() * 10000, choiceId);
                this.spawnItem(cx + off, cy, rng.next() * 10000, choiceId);
                this.recordBossClear();
            }
        }

        if (this.currentRoom && this.currentRoom.doorAnim?.state === 'open') {
            this.checkDoorCollisions();
        }

        this.resolveEnemyPhysics(enemies);

        let isOnTrapdoor = false;
        this.entities.forEach(e => {
            if (e.markedForDeletion) return;

            if (e.type === EntityType.ENEMY) {
                this.applyPhysics(e);
                this.resolveWallCollision(e); // Allow enemies to move and collide with walls
            } else if (e.type !== EntityType.PROJECTILE && e.type !== EntityType.PEDESTAL) {
                e.x += e.velocity.x;
                e.y += e.velocity.y;
            }

            if (e.flashTimer && e.flashTimer > 0) e.flashTimer--;

            if (e.type === EntityType.PROJECTILE) {
                this.updateProjectile(e as ProjectileEntity);
            } else if (e.type === EntityType.ENEMY) {
                this.updateEnemy(e as EnemyEntity);
            } else if (e.type === EntityType.BOMB) {
                const bomb = e as BombEntity;
                bomb.timer -= dt;
                if (bomb.timer <= 0) {
                    if (bomb.fxOnly) {
                        bomb.markedForDeletion = true;
                    } else {
                        this.explodeBomb(bomb);
                    }
                }
            } else if (e.type === EntityType.ITEM) {
                if (checkAABB(this.player, e)) {
                    this.collectItem(e as ItemEntity);
                }
            } else if (e.type === EntityType.TRAPDOOR) {
                if (checkAABB(this.player, e)) {
                    isOnTrapdoor = true;
                    if (this.nextFloorPromptActive || this.trapdoorSuppress) return;
                    if (this.onlineMode && !this.onlineIsHost) return;
                    this.nextFloorPromptActive = true;
                    this.trapdoorSuppress = true;
                }
            }

            // Bobbing for floating items
            if (e.visualZ !== undefined && e.type === EntityType.ITEM) {
                // Simple bobbing logic could go here or in renderer
            }
        });

        this.entities = this.entities.filter(e => !e.markedForDeletion);
        if (this.trapdoorSuppress && !isOnTrapdoor) {
            this.trapdoorSuppress = false;
        }
        this.updateRemotePlayers(dt);
        this.onUiUpdate(this.getUiState());
    }

    applyPhysics(ent: Entity) {
        ent.knockbackVelocity.x *= 0.9;
        ent.knockbackVelocity.y *= 0.9;
        if (Math.abs(ent.knockbackVelocity.x) < 0.1) ent.knockbackVelocity.x = 0;
        if (Math.abs(ent.knockbackVelocity.y) < 0.1) ent.knockbackVelocity.y = 0;
        ent.velocity.x += ent.knockbackVelocity.x;
        ent.velocity.y += ent.knockbackVelocity.y;
    }

    resolveEnemyPhysics(enemies: EnemyEntity[]) {
        for (let i = 0; i < enemies.length; i++) {
            for (let j = i + 1; j < enemies.length; j++) {
                const e1 = enemies[i];
                const e2 = enemies[j];
                const fly1 = e1.enemyType === EnemyType.SHOOTER || e1.enemyType === EnemyType.ORBITER;
                const fly2 = e2.enemyType === EnemyType.SHOOTER || e2.enemyType === EnemyType.ORBITER;
                if (fly1 || fly2) continue;

                const dx = e1.x - e2.x;
                const dy = e1.y - e2.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const minDist = e1.w;
                if (dist < minDist && dist > 0) {
                    const overlap = minDist - dist;
                    const pushX = (dx / dist) * (overlap / 2);
                    const pushY = (dy / dist) * (overlap / 2);
                    e1.x += pushX; e1.y += pushY;
                    e2.x -= pushX; e2.y -= pushY;
                }
            }
        }
    }

    spawnProjectile(owner: PlayerEntity | EnemyEntity, dir: { x: number, y: number }) {
        const isPlayer = owner.type === EntityType.PLAYER;
        const stats = isPlayer ? (owner as PlayerEntity).stats : (owner as EnemyEntity).stats;
        if (!isPlayer) {
            const enemy = owner as EnemyEntity;
            const enemyId = enemy.enemyId;
            if (enemyId && FLAME_ENEMIES.has(enemyId)) {
                const overrides = { shape: 'bolt' as BulletShape, glow: '#fb923c', color: '#fb7185' };
                const flameStats = { shotSpeed: stats.shotSpeed * 1.05, range: stats.range * 0.9, explosive: 0.15 };
                this.spawnProjectileFromStats(owner, dir, { ...stats, ...flameStats }, undefined, overrides);
                return;
            }
            if (enemyId && RAY_ENEMIES.has(enemyId)) {
                const overrides = { shotMode: 'laser' as ShotMode, glow: '#60a5fa', color: '#93c5fd' };
                const rayStats = { range: stats.range * 1.2, shotSpeed: stats.shotSpeed * 1.05 };
                this.spawnProjectileFromStats(owner, dir, { ...stats, ...rayStats }, undefined, overrides);
                return;
            }
            if (enemyId && GLOW_BULLET_ENEMIES.has(enemyId)) {
                const overrides = { shape: 'ring' as BulletShape, glow: '#fde68a', color: '#fcd34d' };
                this.spawnProjectileFromStats(owner, dir, stats, undefined, overrides);
                return;
            }
        }
        this.spawnProjectileFromStats(owner, dir, stats);
    }

    spawnProjectileFromStats(
        owner: PlayerEntity | EnemyEntity,
        dir: { x: number, y: number },
        stats: Partial<Stats>,
        chargeLevel?: number,
        overrides?: { shape?: BulletShape; shotMode?: ShotMode; glow?: string; color?: string }
    ) {
        const isPlayer = owner.type === EntityType.PLAYER;
        const speed = Math.max(0.6, stats.shotSpeed ?? 2);
        const damage = stats.damage ?? 1;
        const knockback = isPlayer ? (stats.knockback ?? 1) : 0;
        const range = Math.max(120, stats.range ?? 260);
        const bulletScale = stats.bulletScale ?? 1;
        const shotSpread = stats.shotSpread ?? 1;
        const baseShape = stats.bulletShape ?? 'orb';
        const shotMode = overrides?.shotMode ?? stats.shotMode ?? 'normal';
        const shape = shotMode === 'laser' ? 'laser' : (overrides?.shape ?? baseShape);
        const pierce = Math.max(0, stats.pierce ?? 0);
        const bounce = Math.max(0, stats.bounce ?? 0);
        const homing = Math.max(0, stats.homing ?? 0);
        const explosive = Math.max(0, stats.explosive ?? 0);
        const chain = Math.max(0, stats.chain ?? 0);
        const gravityScale = stats.gravityScale ?? 0;
        const impactDamage = stats.impactDamage ?? 0;

        let baseSize = CONSTANTS.PROJECTILE_SIZE;
        if (!isPlayer) {
            baseSize *= 2.1;
        } else {
            const dmgFactor = Math.max(1, damage / 3.5);
            baseSize = baseSize * dmgFactor;
            baseSize *= bulletScale;
        }
        if (shape === 'laser') {
            baseSize *= 1.2;
        }

        const pushProj = (vx: number, vy: number) => {
            const lifeTime = range;
            const defaultGlow = !isPlayer ? '#f97316' : undefined;
            const projectile: ProjectileEntity = {
                id: uuid(),
                type: EntityType.PROJECTILE,
                x: owner.x + owner.w / 2 - baseSize / 2,
                y: owner.y + owner.h / 2 - baseSize / 2,
                w: baseSize,
                h: baseSize,
                velocity: { x: vx * speed, y: vy * speed },
                knockbackVelocity: { x: 0, y: 0 },
                color: overrides?.color || (isPlayer ? CONSTANTS.COLORS.PROJECTILE_FRIENDLY : CONSTANTS.COLORS.PROJECTILE_ENEMY),
                markedForDeletion: false,
                ownerId: owner.id,
                damage,
                knockback,
                lifeTime,
                initialRange: lifeTime,
                visualZ: 10,
                shape,
                pierce,
                bounce,
                homing,
                explosive,
                chain,
                gravityScale,
                impactDamage,
                laserLength: shape === 'laser' ? Math.max(1.1, range / 220) : undefined,
                chargeLevel,
                glow: overrides?.glow || defaultGlow
            };
            this.entities.push(projectile);
        };

        if (!isPlayer || shotSpread <= 1) {
            pushProj(dir.x, dir.y);
            return;
        }

        const count = Math.max(2, Math.round(shotSpread));
        const angle = Math.atan2(dir.y, dir.x);
        const totalSpread = Math.min(Math.PI / 2, (count - 1) * 0.18);
        const start = angle - totalSpread / 2;
        const step = count === 1 ? 0 : totalSpread / (count - 1);
        for (let i = 0; i < count; i += 1) {
            const a = start + step * i;
            pushProj(Math.cos(a), Math.sin(a));
        }
    }

    spawnRemoteProjectile(x: number, y: number, dir: Vector2, stats: Partial<Stats>) {
        const ghost: PlayerEntity = {
            id: 'player',
            type: EntityType.PLAYER,
            x: x - 16,
            y: y - 16,
            w: 32,
            h: 32,
            velocity: { x: 0, y: 0 },
            knockbackVelocity: { x: 0, y: 0 },
            color: '#ffffff',
            markedForDeletion: false,
            stats: stats as Stats,
            cooldown: 0,
            invincibleTimer: 0,
            inventory: [],
            keys: 0,
            bombs: 0,
            coins: 0,
            visualZ: 0
        };
        this.spawnProjectileFromStats(ghost, dir, stats);
    }

    updateProjectile(p: ProjectileEntity) {
        const speed = Math.hypot(p.velocity.x, p.velocity.y) || 1;
        if (p.homing && p.ownerId === 'player') {
            const targets = this.entities.filter(e => e.type === EntityType.ENEMY && !e.markedForDeletion) as EnemyEntity[];
            if (targets.length > 0) {
                let nearest = targets[0];
                let best = distance(p, nearest);
                for (let i = 1; i < targets.length; i += 1) {
                    const d = distance(p, targets[i]);
                    if (d < best) {
                        best = d;
                        nearest = targets[i];
                    }
                }
                const desired = normalizeVector({ x: (nearest.x + nearest.w / 2) - (p.x + p.w / 2), y: (nearest.y + nearest.h / 2) - (p.y + p.h / 2) });
                const current = normalizeVector(p.velocity);
                const steer = p.homing;
                const blended = normalizeVector({
                    x: current.x * (1 - steer) + desired.x * steer,
                    y: current.y * (1 - steer) + desired.y * steer
                });
                p.velocity.x = blended.x * speed;
                p.velocity.y = blended.y * speed;
            }
        }

        if (p.gravityScale) {
            p.velocity.y += p.gravityScale;
        }

        const oldX = p.x;
        const oldY = p.y;
        let hitX = false;
        let hitY = false;
        p.x += p.velocity.x;
        if (this.checkCollision(p)) {
            p.x = oldX;
            hitX = true;
        }
        p.y += p.velocity.y;
        if (this.checkCollision(p)) {
            p.y = oldY;
            hitY = true;
        }

        if (hitX || hitY) {
            if ((p.bounce ?? 0) > 0) {
                if (hitX) p.velocity.x = -p.velocity.x;
                if (hitY) p.velocity.y = -p.velocity.y;
                p.bounce = Math.max(0, (p.bounce ?? 0) - 1);
            } else {
                p.markedForDeletion = true;
                return;
            }
        }

        p.lifeTime -= Math.abs(p.velocity.x) + Math.abs(p.velocity.y);
        const dropThreshold = Math.max(30, (p.initialRange ?? p.lifeTime) * 0.25);
        if (p.lifeTime < dropThreshold) {
            p.velocity.y += 0.6;
            p.visualZ = Math.max(0, (p.visualZ ?? 10) - 0.6);
        }
        if (p.lifeTime <= 0) {
            p.markedForDeletion = true;
            return;
        }

        if (p.fxOnly) return;
        const totalDamage = p.damage + (p.impactDamage ?? 0);
        if (p.ownerId === 'player') {
            const enemies = this.entities.filter(e => e.type === EntityType.ENEMY && !e.markedForDeletion) as EnemyEntity[];
            for (const enemy of enemies) {
                if (checkAABB(p, enemy)) {
                    const hitDir = normalizeVector(p.velocity);
                    this.damageEnemy(enemy as EnemyEntity, totalDamage, p.knockback, hitDir);
                    if ((p.explosive ?? 0) > 0) {
                        const radius = p.explosive ?? 0;
                        for (const other of enemies) {
                            if (other === enemy) continue;
                            if (distance(other, p) <= radius) {
                                this.damageEnemy(other as EnemyEntity, Math.max(1, Math.floor(totalDamage * 0.6)), 0, hitDir);
                            }
                        }
                    }
                    if ((p.chain ?? 0) > 0) {
                        const chainTargets = enemies.filter(e => e !== enemy);
                        if (chainTargets.length > 0) {
                            let nearest = chainTargets[0];
                            let best = distance(nearest, enemy);
                            for (let i = 1; i < chainTargets.length; i += 1) {
                                const d = distance(chainTargets[i], enemy);
                                if (d < best) {
                                    best = d;
                                    nearest = chainTargets[i];
                                }
                            }
                            this.damageEnemy(nearest as EnemyEntity, Math.max(1, Math.floor(totalDamage * 0.7)), 0, hitDir);
                        }
                    }
                    if ((p.pierce ?? 0) > 0) {
                        p.pierce = Math.max(0, (p.pierce ?? 0) - 1);
                        return;
                    }
                    p.markedForDeletion = true;
                    return;
                }
            }
        } else {
            if (checkAABB(p, this.player)) {
                p.markedForDeletion = true;
                const hitDir = normalizeVector(p.velocity);
                this.damagePlayer(1, 10, hitDir);
                return;
            }
            for (const remote of this.remotePlayers.values()) {
                if (checkAABB(p, remote)) {
                    p.markedForDeletion = true;
                    return;
                }
            }
        }
    }

    updateEnemy(e: EnemyEntity) {
        e.timer++;
        const target = this.getTargetPlayer(e);
        const distToPlayer = distance(e, target);
        const speed = e.stats.speed;

        // Aggro Logic: Check if player is in the same room
        const enemyRoom = this.getRoomAt(e.x + e.w / 2, e.y + e.h / 2);
        const playerRoom = this.getRoomAt(target.x + target.w / 2, target.y + target.h / 2);

        // If either is undefined, or they are different, pause enemy AI
        // Exception: If we decide to keep simulating distant enemies, we remove this.
        // But user requested: "won't attack". Freezing them is the safest way to ensure they don't attack or wander out.
        if (!enemyRoom || !playerRoom || enemyRoom !== playerRoom) {
            return;
        }

        if (e.enemyType === EnemyType.BOSS) {
            this.updateBoss(e, distToPlayer, target);
            return;
        }

        if (this.updateSpecialEnemy(e, distToPlayer, target)) {
            return;
        }

        if (e.enemyType === EnemyType.CHASER) {
            if (e.timer % 5 === 0) {
                const dir = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
                e.velocity = { x: dir.x * speed, y: dir.y * speed };
            }
        }
        else if (e.enemyType === EnemyType.TANK) {
            if (e.timer % 10 === 0) {
                const dir = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
                e.velocity = { x: dir.x * speed, y: dir.y * speed };
            }
        }
        else if (e.enemyType === EnemyType.ORBITER) {
            if (!e.orbitAngle) e.orbitAngle = 0;
            e.orbitAngle += 0.02 * (speed / 0.1);
            const orbitDist = 150;
            const targetX = target.x + Math.cos(e.orbitAngle) * orbitDist;
            const targetY = target.y + Math.sin(e.orbitAngle) * orbitDist;
            const dx = targetX - e.x;
            const dy = targetY - e.y;
            e.velocity = { x: dx * 0.05 * (speed / 0.1), y: dy * 0.05 * (speed / 0.1) };
        }
        else if (e.enemyType === EnemyType.SHOOTER) {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0 && distToPlayer < e.stats.range) {
                const dir = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
                this.spawnProjectile(e, dir);
            }
        } else if (e.enemyType === EnemyType.DASHER) {
            if (e.aiState === 'IDLE') {
                e.velocity = { x: 0, y: 0 };
                const waitTime = Math.floor(60 / (speed / 0.1));
                if (e.timer > waitTime) {
                    e.aiState = 'ATTACK';
                    e.timer = 0;
                    const dir = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
                    e.velocity = { x: dir.x * speed * 4, y: dir.y * speed * 4 };
                }
            }
        }
    }

    updateSpecialEnemy(e: EnemyEntity, distToPlayer: number, target: { x: number; y: number; w: number; h: number }): boolean {
        const id = e.enemyId;
        if (!id) return false;
        const toPlayer = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
        const speed = e.stats.speed;

        if (id === 'mantis') {
            const cycle = scaleEnemyShootInterval(80);
            const fireTick = scaleEnemyShootInterval(10);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 3, y: toPlayer.y * speed * 3 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireSpreadShots(e, toPlayer, 3, 0.3);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'wisp') {
            if (!e.orbitAngle) e.orbitAngle = 0;
            e.orbitAngle += 0.03;
            const orbitDist = 140;
            const targetX = target.x + Math.cos(e.orbitAngle) * orbitDist;
            const targetY = target.y + Math.sin(e.orbitAngle) * orbitDist;
            const dir = normalizeVector({ x: targetX - e.x, y: targetY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 6, e.orbitAngle);
            }
            return true;
        }

        if (id === 'turtle') {
            if (distToPlayer > 80) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 4, Math.PI / 4);
            }
            return true;
        }

        if (id === 'slug') {
            e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 2, 0.45);
            }
            if (e.timer % scaleEnemyShootInterval(200) === 0 && distToPlayer < 120) {
                this.fireRadialShots(e, 6, 0);
            }
            return true;
        }

        if (id === 'beetle') {
            if (!e.orbitAngle) e.orbitAngle = 0;
            e.orbitAngle += 0.04;
            const orbitDist = 120;
            const targetX = target.x + Math.cos(e.orbitAngle) * orbitDist;
            const targetY = target.y + Math.sin(e.orbitAngle) * orbitDist;
            const dir = normalizeVector({ x: targetX - e.x, y: targetY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.spawnProjectile(e, toPlayer);
            }
            if (e.timer % scaleEnemyShootInterval(180) === 0) {
                this.fireRadialShots(e, 6, e.orbitAngle);
            }
            return true;
        }

        if (id === 'drone') {
            const perp = normalizeVector({ x: -toPlayer.y, y: toPlayer.x });
            e.velocity = { x: perp.x * speed, y: perp.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 3, 0.2);
            }
            return true;
        }

        if (id === 'sentry') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 3, 0.3);
            }
            return true;
        }

        if (id === 'burrower') {
            const cycle = scaleEnemyShootInterval(90);
            const fireTick = scaleEnemyShootInterval(30);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 4, y: toPlayer.y * speed * 4 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireRadialShots(e, 6, Math.PI / 6);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'blossom') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 8, Math.PI / 8);
            }
            if (e.timer % scaleEnemyShootInterval(240) === 0) {
                this.fireRadialShots(e, 12, 0);
            }
            return true;
        }

        if (id === 'voidling') {
            const zig = Math.sin(e.timer * 0.2);
            const strafe = normalizeVector({ x: -toPlayer.y, y: toPlayer.x });
            e.velocity = {
                x: (toPlayer.x + strafe.x * zig * 0.6) * speed,
                y: (toPlayer.y + strafe.y * zig * 0.6) * speed
            };
            if (e.timer % e.stats.fireRate === 0 && distToPlayer < e.stats.range) {
                this.spawnProjectile(e, toPlayer);
            }
            return true;
        }

        if (id === 'shardling') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 5, 0.22);
            }
            if (e.timer % scaleEnemyShootInterval(240) === 0) {
                this.fireRadialShots(e, 6, Math.PI / 6);
            }
            return true;
        }

        if (id === 'lantern') {
            if (!e.orbitAngle) e.orbitAngle = 0;
            e.orbitAngle += 0.025;
            const orbitDist = 170;
            const targetX = target.x + Math.cos(e.orbitAngle) * orbitDist;
            const targetY = target.y + Math.sin(e.orbitAngle) * orbitDist;
            const dir = normalizeVector({ x: targetX - e.x, y: targetY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 5, e.orbitAngle);
            }
            return true;
        }

        if (id === 'stalker') {
            const cycle = scaleEnemyShootInterval(90);
            const fireTick = scaleEnemyShootInterval(15);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 2.5, y: toPlayer.y * speed * 2.5 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireSpreadShots(e, toPlayer, 3, 0.35);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'toad') {
            const cycle = scaleEnemyShootInterval(120);
            const fireTick = scaleEnemyShootInterval(20);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 3, y: toPlayer.y * speed * 3 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireRadialShots(e, 6, Math.PI / 6);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'mimic') {
            const cycle = scaleEnemyShootInterval(140);
            const fireTick = scaleEnemyShootInterval(10);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 3.2, y: toPlayer.y * speed * 3.2 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireSpreadShots(e, toPlayer, 4, 0.25);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'charger') {
            const cycle = scaleEnemyShootInterval(70);
            const fireTick = scaleEnemyShootInterval(12);
            if (e.timer % cycle === 0) {
                e.aiState = 'ATTACK';
                e.velocity = { x: toPlayer.x * speed * 4, y: toPlayer.y * speed * 4 };
            }
            if (e.timer % cycle === fireTick) {
                this.fireRadialShots(e, 4, Math.PI / 4);
                e.aiState = 'IDLE';
            }
            return true;
        }

        if (id === 'spire') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                this.spawnProjectile(e, toPlayer);
                this.fireRadialShots(e, 4, Math.PI / 4);
            }
            return true;
        }

        if (id === 'glider') {
            if (!e.orbitAngle) e.orbitAngle = 0;
            e.orbitAngle += 0.05;
            const orbitDist = 140;
            const targetX = target.x + Math.cos(e.orbitAngle) * orbitDist;
            const targetY = target.y + Math.sin(e.orbitAngle) * orbitDist;
            const dir = normalizeVector({ x: targetX - e.x, y: targetY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 2, 0.2);
            }
            return true;
        }

        if (id === 'brute') {
            if (distToPlayer > 70) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            if (e.timer % scaleEnemyShootInterval(200) === 0) {
                this.fireRadialShots(e, 8, 0);
            }
            return true;
        }

        if (id === 'seedling') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 4, 0);
            }
            if (e.timer % scaleEnemyShootInterval(240) === 0) {
                this.fireRadialShots(e, 6, Math.PI / 6);
            }
            return true;
        }

        return false;
    }

    fireRadialShots(owner: EnemyEntity, count: number, angleOffset: number = 0) {
        const step = (Math.PI * 2) / count;
        for (let i = 0; i < count; i++) {
            const a = angleOffset + i * step;
            this.spawnProjectile(owner, { x: Math.cos(a), y: Math.sin(a) });
        }
    }

    fireSpreadShots(owner: EnemyEntity, dir: Vector2, count: number, spreadRad: number) {
        const base = Math.atan2(dir.y, dir.x);
        if (count <= 1) {
            this.spawnProjectile(owner, dir);
            return;
        }
        const start = base - (spreadRad * (count - 1)) / 2;
        for (let i = 0; i < count; i++) {
            const a = start + i * spreadRad;
            this.spawnProjectile(owner, { x: Math.cos(a), y: Math.sin(a) });
        }
    }

    getTargetPlayer(e: EnemyEntity) {
        const candidates: { x: number; y: number; w: number; h: number }[] = [];
        if (!this.deadLocal) {
            candidates.push({ x: this.player.x, y: this.player.y, w: this.player.w, h: this.player.h });
        }
        this.remotePlayers.forEach(p => {
            candidates.push({ x: p.x, y: p.y, w: p.w, h: p.h });
        });
        if (candidates.length === 0) {
            return { x: this.player.x, y: this.player.y, w: this.player.w, h: this.player.h };
        }
        let best = candidates[0];
        let bestDist = distance(e, best);
        for (let i = 1; i < candidates.length; i += 1) {
            const d = distance(e, candidates[i]);
            if (d < bestDist) {
                bestDist = d;
                best = candidates[i];
            }
        }
        return best;
    }

    updateBoss(e: EnemyEntity, distToPlayer: number, target: { x: number; y: number; w: number; h: number }) {
        const bossId = e.bossId || 'boss_skull';
        const toPlayer = normalizeVector({ x: target.x - e.x, y: target.y - e.y });
        if (e.bossPhase === undefined) {
            e.bossPhase = 0;
        }
        if (e.bossPhase < 1 && e.hp <= e.maxHp * 0.5) {
            e.bossPhase = 1;
            e.stats.fireRate = Math.max(5, Math.round(e.stats.fireRate * 0.85));
            e.stats.speed *= 1.15;
            e.stats.shotSpeed *= 1.1;
            this.notification = 'NOTIF_BOSS_PHASE';
            this.notificationTimer = 90;
        }
        const speed = e.stats.speed;
        const fireBossShot = (dir: Vector2, overrides: { shape?: BulletShape; shotMode?: ShotMode; glow?: string; color?: string } = {}, statsOverride?: Partial<Stats>) => {
            const stats = statsOverride ? { ...e.stats, ...statsOverride } : e.stats;
            this.spawnProjectileFromStats(e, dir, stats, undefined, overrides);
        };

        if (bossId === 'boss_skull') {
            if (e.timer % 6 === 0) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            }
            if (e.timer % e.stats.fireRate === 0 && distToPlayer < e.stats.range) {
                this.spawnProjectile(e, toPlayer);
            }
            return;
        }

        if (bossId === 'boss_wyrm') {
            e.bossSpin = (e.bossSpin || 0) + 0.03;
            const orbitDist = 160;
            const targetX = target.x + Math.cos(e.bossSpin) * orbitDist;
            const targetY = target.y + Math.sin(e.bossSpin) * orbitDist;
            const dir = normalizeVector({ x: targetX - e.x, y: targetY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                this.fireSpreadShots(e, toPlayer, 3, 0.25);
            }
            if (e.timer % 240 === 0) {
                this.fireRadialShots(e, 8, e.bossSpin || 0);
            }
            return;
        }

        if (bossId === 'boss_monk') {
            if (distToPlayer > 120) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 8, 0);
            }
            if (e.timer % 300 === 0) {
                this.fireRadialShots(e, 16, Math.PI / 16);
            }
            return;
        }

        if (bossId === 'boss_reaper') {
            if (e.aiState === 'IDLE') {
                e.velocity = { x: 0, y: 0 };
                if (e.timer > 60) {
                    e.aiState = 'ATTACK';
                    e.timer = 0;
                    e.velocity = { x: toPlayer.x * speed * 4, y: toPlayer.y * speed * 4 };
                }
            } else if (e.aiState === 'ATTACK') {
                if (e.timer > 15) {
                    e.aiState = 'COOLDOWN';
                    e.timer = 0;
                    this.fireRadialShots(e, 4, Math.PI / 4);
                }
            } else if (e.aiState === 'COOLDOWN') {
                e.velocity = { x: 0, y: 0 };
                if (e.timer > 30) {
                    e.aiState = 'IDLE';
                    e.timer = 0;
                }
            }
            if (e.timer % 90 === 0) {
                this.spawnProjectile(e, toPlayer);
            }
            return;
        }

        if (bossId === 'boss_nebula') {
            const minDist = 140;
            const maxDist = 260;
            if (distToPlayer < minDist) {
                e.velocity = { x: -toPlayer.x * speed, y: -toPlayer.y * speed };
            } else if (distToPlayer > maxDist) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            e.bossSpin = (e.bossSpin || 0) + 0.1;
            if (e.timer % 6 === 0) {
                this.spawnProjectile(e, { x: Math.cos(e.bossSpin), y: Math.sin(e.bossSpin) });
            }
            if (e.timer % e.stats.fireRate === 0) {
                this.fireRadialShots(e, 6, e.bossSpin || 0);
            }
            return;
        }

        if (bossId === 'boss_obelisk') {
            e.velocity = { x: 0, y: 0 };
            if (e.timer % e.stats.fireRate === 0) {
                const phase = (e.bossPhase || 0) % 2;
                if (phase === 0) {
                    this.fireRadialShots(e, 4, Math.PI / 4);
                } else {
                    this.fireRadialShots(e, 8, Math.PI / 8);
                }
                e.bossPhase = (e.bossPhase || 0) + 1;
            }
            if (e.timer % 240 === 0) {
                this.fireRadialShots(e, 12, 0);
            }
            return;
        }

        if (FLAME_BOSSES.has(bossId)) {
            e.bossSpin = (e.bossSpin || 0) + 0.04;
            const orbitDist = 150;
            const orbitX = target.x + Math.cos(e.bossSpin) * orbitDist;
            const orbitY = target.y + Math.sin(e.bossSpin) * orbitDist;
            const dir = normalizeVector({ x: orbitX - e.x, y: orbitY - e.y });
            e.velocity = { x: dir.x * speed, y: dir.y * speed };
            if (e.timer % e.stats.fireRate === 0) {
                const flameStats = { shotSpeed: e.stats.shotSpeed * 1.1, range: e.stats.range * 0.9, explosive: 0.2 };
                this.fireSpreadShots(e, toPlayer, 5, 0.22);
                fireBossShot(toPlayer, { shape: 'bolt', glow: '#fb923c', color: '#fb7185' }, flameStats);
            }
            return;
        }

        if (RAY_BOSSES.has(bossId)) {
            const minDist = 140;
            const maxDist = 220;
            if (distToPlayer < minDist) {
                e.velocity = { x: -toPlayer.x * speed, y: -toPlayer.y * speed };
            } else if (distToPlayer > maxDist) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            if (e.timer % e.stats.fireRate === 0) {
                const rayStats = { range: e.stats.range * 1.2, shotSpeed: e.stats.shotSpeed * 1.05 };
                fireBossShot(toPlayer, { shotMode: 'laser', glow: '#38bdf8', color: '#60a5fa' }, rayStats);
            }
            return;
        }

        if (CHARGE_BOSSES.has(bossId)) {
            if (e.aiState === 'IDLE') {
                e.velocity = { x: 0, y: 0 };
                if (e.timer > 90) {
                    e.aiState = 'ATTACK';
                    e.timer = 0;
                    e.velocity = { x: toPlayer.x * speed * 5.2, y: toPlayer.y * speed * 5.2 };
                }
            } else if (e.aiState === 'ATTACK') {
                if (e.timer > 20) {
                    e.aiState = 'COOLDOWN';
                    e.timer = 0;
                    this.fireRadialShots(e, 6, Math.PI / 6);
                }
            } else if (e.aiState === 'COOLDOWN') {
                e.velocity = { x: 0, y: 0 };
                if (e.timer > 50) {
                    e.aiState = 'IDLE';
                    e.timer = 0;
                }
            }
            if (e.timer % 60 === 0) {
                fireBossShot(toPlayer, { shape: 'shard', glow: '#fca5a5', color: '#f97316' }, { shotSpeed: e.stats.shotSpeed * 0.9 });
            }
            return;
        }

        if (GLOW_BOSSES.has(bossId)) {
            const minDist = 130;
            const maxDist = 210;
            if (distToPlayer < minDist) {
                e.velocity = { x: -toPlayer.x * speed, y: -toPlayer.y * speed };
            } else if (distToPlayer > maxDist) {
                e.velocity = { x: toPlayer.x * speed, y: toPlayer.y * speed };
            } else {
                e.velocity = { x: 0, y: 0 };
            }
            if (e.timer % e.stats.fireRate === 0) {
                const glowStats = { shotSpeed: e.stats.shotSpeed * 0.95, range: e.stats.range * 1.05 };
                this.fireSpreadShots(e, toPlayer, 4, 0.18);
                fireBossShot(toPlayer, { shape: 'ring', glow: '#fde68a', color: '#fcd34d' }, glowStats);
            }
            return;
        }

        if (CHAOS_BOSSES.has(bossId)) {
            e.bossSpin = (e.bossSpin || 0) + 0.06;
            if (e.timer % 90 === 0) {
                const phase = (e.bossPhase || 0) % 3;
                if (phase === 0) {
                    this.fireRadialShots(e, 10, e.bossSpin || 0);
                } else if (phase === 1) {
                    fireBossShot(toPlayer, { shotMode: 'laser', glow: '#a78bfa', color: '#a78bfa' }, { range: e.stats.range * 0.9 });
                } else {
                    this.fireSpreadShots(e, toPlayer, 6, 0.2);
                }
                e.bossPhase = (e.bossPhase || 0) + 1;
            }
            if (e.timer % 6 === 0) {
                e.velocity = { x: toPlayer.x * speed * 0.6, y: toPlayer.y * speed * 0.6 };
            }
            return;
        }
    }

    // --- Implementation of missing physics methods ---

    resolveWallCollision(ent: Entity) {
        // 1. Apply Velocity in X
        const oldX = ent.x;
        ent.x += ent.velocity.x;
        // 2. Check X Collision
        if (this.checkCollision(ent)) {
            ent.x = oldX; // Revert
            ent.velocity.x = 0;
        }

        // 3. Apply Velocity in Y
        const oldY = ent.y;
        ent.y += ent.velocity.y;
        // 4. Check Y Collision
        if (this.checkCollision(ent)) {
            ent.y = oldY; // Revert
            ent.velocity.y = 0;
        }
    }

    checkCollision(ent: Entity): boolean {
        const ts = CONSTANTS.TILE_SIZE;
        const startX = Math.floor(ent.x / ts);
        const endX = Math.floor((ent.x + ent.w - 0.01) / ts);
        const startY = Math.floor(ent.y / ts);
        const endY = Math.floor((ent.y + ent.h - 0.01) / ts);


        const getRoomAt = this.getRoomAt.bind(this);

        for (let y = startY; y <= endY; y++) {
            for (let x = startX; x <= endX; x++) {
                // Find which room this tile belongs to
                // getRoomAt expects PIXEL GLOBAL COORDINATES, so we convert back
                const room = getRoomAt(x * CONSTANTS.TILE_SIZE, y * CONSTANTS.TILE_SIZE);

                // If no room exists at these coordinates, it's void space (solid)
                if (!room) return true;

                // Calculate local coordinates within that room
                // Use modulo to handle coordinates correctly, ensuring positive indices
                const lx = ((x % CONSTANTS.ROOM_WIDTH) + CONSTANTS.ROOM_WIDTH) % CONSTANTS.ROOM_WIDTH;
                const ly = ((y % CONSTANTS.ROOM_HEIGHT) + CONSTANTS.ROOM_HEIGHT) % CONSTANTS.ROOM_HEIGHT;

                const layout = room.layout;
                // Safety check for array bounds (should be caught by logic above, but good for safety)
                if (ly < 0 || ly >= layout.length || lx < 0 || lx >= layout[0].length) continue;

                const tile = layout[ly][lx];

                // 1 = Wall, 2 = Rock.
                // Note: Doors (3) are now Floor (0) so they won't block, but keeping logic just in case.
                const doorOpen = room.doorAnim?.state === 'open' || (!room.doorAnim && room.cleared);

                if (tile === 1 || tile === 2) return true;
                if (tile === 3 && !doorOpen) return true;
            }
        }

        // Check against obstacles (Dynamic)
        for (const e of this.entities) {
            if (e.type === EntityType.OBSTACLE) {
                if (checkAABB(ent, e)) return true;
            }
        }
        return false;
    }

    checkWallCollision(ent: Entity): boolean {
        return this.checkCollision(ent);
    }

    checkDoorCollisions() {
        if (!this.currentRoom || this.currentRoom.doorAnim?.state !== 'open') return;
        const ts = CONSTANTS.TILE_SIZE;
        const cx = this.player.x + this.player.w / 2;
        const cy = this.player.y + this.player.h / 2;

        const roomOriginX = this.currentRoom.x * CONSTANTS.CANVAS_WIDTH;
        const roomOriginY = this.currentRoom.y * CONSTANTS.CANVAS_HEIGHT;
        const localX = cx - roomOriginX;
        const localY = cy - roomOriginY;

        const tx = Math.floor(localX / ts);
        const ty = Math.floor(localY / ts);

        if (ty < 0 || ty >= this.currentRoom.layout.length || tx < 0 || tx >= this.currentRoom.layout[0].length) return;

        const tile = this.currentRoom.layout[ty][tx];
        if (tile === 3) {
            // Determine Direction
            let dir: Direction | null = null;
            const h = this.currentRoom.layout.length;
            const w = this.currentRoom.layout[0].length;

            if (ty === 0) dir = Direction.UP;
            else if (ty === h - 1) dir = Direction.DOWN;
            else if (tx === 0) dir = Direction.LEFT;
            else if (tx === w - 1) dir = Direction.RIGHT;

            if (dir) {
                const dx = dir === Direction.RIGHT ? 1 : dir === Direction.LEFT ? -1 : 0;
                const dy = dir === Direction.DOWN ? 1 : dir === Direction.UP ? -1 : 0;
                const nextRoom = this.dungeon.find(r => r.x === this.currentRoom!.x + dx && r.y === this.currentRoom!.y + dy);
                if (nextRoom) {
                    if (nextRoom.type === 'CHEST' && this.floorLevel > 1) {
                        if (this.player.keys <= 0) return;
                        this.player.keys = Math.max(0, this.player.keys - 1);
                    }
                    this.enterRoom(nextRoom, dir);
                }
            }
        }
    }

    collectItem(item: ItemEntity) {
        if (item.markedForDeletion) return;

        const config = ITEMS.find(i => i.type === item.itemType) || DROPS.find(d => d.type === item.itemType);
        if (!config) return;

        if (item.costCoins && item.costCoins > 0) {
            if (this.player.coins < item.costCoins) {
                this.notification = 'NOTIF_NO_COINS';
                this.notificationTimer = 60;
                return;
            }
            this.player.coins = Math.max(0, this.player.coins - item.costCoins);
        }

        item.markedForDeletion = true;
        if (item.choiceGroupId) {
            this.entities.forEach(e => {
                if (e.type === EntityType.ITEM && (e as ItemEntity).choiceGroupId === item.choiceGroupId) {
                    e.markedForDeletion = true;
                }
            });
        }
        if (this.currentRoom && this.currentRoom.type === 'ITEM') {
            this.currentRoom.itemCollected = true;
        }
        if (this.onlineMode && this.onItemCollected) {
            this.onItemCollected(item, this.currentRoom);
        }

        if (item.itemType === ItemType.KEY) {
            this.player.keys = Math.min(99, this.player.keys + 1);
            this.notification = item.name;
            this.notificationTimer = 120;
            return;
        }

        if (item.itemType === ItemType.BOMB) {
            this.player.bombs = Math.min(99, this.player.bombs + 1);
            this.notification = item.name;
            this.notificationTimer = 120;
            return;
        }

        if (item.itemType === ItemType.COIN) {
            this.player.coins = Math.min(999, this.player.coins + 1);
            this.notification = item.name;
            this.notificationTimer = 90;
            return;
        }

        // Pickup vs Inventory
        if (!config.isPickup) {
            this.player.inventory.push(item.itemType);
            this.notification = item.name;
            this.notificationTimer = 120;
        }

        // Apply Stats
        const s = config.stats;
        const pStats = this.player.stats;

        if (s.maxHp) { pStats.maxHp += s.maxHp; pStats.hp += s.maxHp; }
        if (s.hp) { pStats.hp = Math.min(pStats.maxHp, pStats.hp + s.hp); }
        if (s.speed) pStats.speed += s.speed;
        if (s.damage) pStats.damage *= s.damage;
        if (s.fireRate) pStats.fireRate *= s.fireRate;
        if (s.shotSpeed) pStats.shotSpeed += s.shotSpeed;
        if (s.range) pStats.range *= s.range;
        if (s.bulletScale) pStats.bulletScale += s.bulletScale;
        if (s.knockback) pStats.knockback *= s.knockback;
        if (s.shotSpread) {
            if (pStats.shotSpread > 1 && s.shotSpread > 1) {
                pStats.shotSpread = Math.min(9, pStats.shotSpread + s.shotSpread);
            } else {
                pStats.shotSpread = s.shotSpread;
            }
        }
        if (s.bulletShape) pStats.bulletShape = s.bulletShape as BulletShape;
        if (s.shotMode) pStats.shotMode = s.shotMode;
        if (s.pierce) pStats.pierce = Math.max(0, pStats.pierce + s.pierce);
        if (s.bounce) pStats.bounce = Math.max(0, pStats.bounce + s.bounce);
        if (s.homing) pStats.homing = Math.max(0, pStats.homing + s.homing);
        if (s.explosive) pStats.explosive = Math.max(0, pStats.explosive + s.explosive);
        if (s.chain) pStats.chain = Math.max(0, pStats.chain + s.chain);
        if (s.gravityScale) pStats.gravityScale += s.gravityScale;
        if (s.chargeRate) pStats.chargeRate = Math.max(0.2, pStats.chargeRate + s.chargeRate);
        if (s.impactDamage) pStats.impactDamage += s.impactDamage;

        if (item.costHearts && item.costHearts > 0) {
            pStats.maxHp = Math.max(1, pStats.maxHp - item.costHearts);
            pStats.hp = Math.min(pStats.hp, pStats.maxHp);
        }

        if (!config.isPickup) {
            this.applySynergyBonuses();
        }

        // Safe guards
        if (pStats.maxHp < 1) pStats.maxHp = 1;
        if (pStats.hp > pStats.maxHp) pStats.hp = pStats.maxHp;
        if (pStats.fireRate < 5) pStats.fireRate = 5;
        if (pStats.bulletScale < 0.1) pStats.bulletScale = 0.1;
    }

    damageEnemy(enemy: EnemyEntity, damage: number, knockback: number, hitDir: Vector2) {
        enemy.hp -= damage;
        enemy.flashTimer = 5;
        const kbBase = enemy.enemyType === EnemyType.BOSS ? 0.8 : 1.6;
        enemy.knockbackVelocity.x += hitDir.x * knockback * kbBase;
        enemy.knockbackVelocity.y += hitDir.y * knockback * kbBase;

        if (enemy.hp <= 0) {
            enemy.markedForDeletion = true;
            this.score += 10 + (enemy.enemyType === EnemyType.BOSS ? 500 : 0);

            const shouldDrop = !this.onlineMode || this.onlineIsHost;
            if (shouldDrop) {
                const baseSeed = (enemy.spawnSeed !== undefined ? enemy.spawnSeed : (this.currentRoom?.seed ?? this.baseSeed)) + Math.floor(enemy.x) * 37 + Math.floor(enemy.y) * 13;
                const dropRng = new SeededRNG(baseSeed);
                const isElite = !!enemy.elite;
                const pickupRoll = dropRng.next();
                if (pickupRoll < (isElite ? 0.12 : 0.05)) {
                    this.spawnPickup(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2);
                }

                const coinDropChance = isElite ? 0.6 : 0.35;
                const coinRoll = dropRng.next();
                if (coinRoll < coinDropChance) {
                    this.spawnCoin(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2);
                }

                const keyDropChance = enemy.enemyType === EnemyType.BOSS ? 0.2 : (isElite ? 0.18 : 0.1);
                const keyRoll = dropRng.next();
                if (keyRoll < keyDropChance) {
                    this.spawnKey(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2);
                }

                const bombDropChance = isElite ? 0.3 : 0.2;
                const bombRoll = dropRng.next();
                if (bombRoll < bombDropChance) {
                    this.spawnBombPickup(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2);
                }
            }
        }
    }

    damagePlayer(damage: number, knockback: number, hitDir: Vector2) {
        if (this.player.invincibleTimer > 0) return;
        this.player.stats.hp -= damage;
        this.player.invincibleTimer = 60;
        this.player.flashTimer = 10;
        this.screenFlashTimer = Math.max(this.screenFlashTimer, 6);
        this.cameraShakeTimer = Math.max(this.cameraShakeTimer, 6);

        if (!this.onlineMode) {
            this.player.knockbackVelocity.x += hitDir.x * knockback * 0.8;
            this.player.knockbackVelocity.y += hitDir.y * knockback * 0.8;
        }

        if (this.player.stats.hp <= 0) {
            if (this.onlineMode) {
                this.player.stats.hp = 0;
                this.deadLocal = true;
                this.status = GameStatus.PLAYING;
                if (this.onPlayerDead) {
                    const x = this.player.x + this.player.w / 2;
                    const y = this.player.y + this.player.h / 2;
                    this.onPlayerDead(x, y);
                }
                return;
            }
            this.status = GameStatus.GAME_OVER;
        }
    }

    updateRemotePlayers(dt: number) {
        // Basic interpolation could go here if we were receiving frequent updates
        // For now, just ensure they have the correct visual state
        this.remotePlayers.forEach((p, id) => {
            if (this.remoteTargets.has(id)) {
                const target = this.remoteTargets.get(id)!;
                // Simple lerp
                const lerp = 0.2;
                p.x = p.x + (target.x - p.x) * lerp;
                p.y = p.y + (target.y - p.y) * lerp;
            }
        });
    }
}
