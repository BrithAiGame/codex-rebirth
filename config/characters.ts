
import { Stats } from '../types';
import { CONSTANTS } from '../constants';

export interface CharacterConfig {
  id: string;
  nameKey: string;
  descKey: string;
  sprite: string;
  color: string;
  voxelModelId?: string;
  baseStats: Stats;
}

export const CHARACTERS: CharacterConfig[] = [
  {
    id: 'alpha',
    nameKey: 'CHAR_ALPHA_NAME',
    descKey: 'CHAR_ALPHA_DESC',
    sprite: 'PLAYER',
    color: CONSTANTS.PALETTE.PLAYER_MAIN,
    voxelModelId: 'player_robot_1',
    baseStats: {
      hp: 6, // 3 Hearts
      maxHp: 6,
      speed: 4.32,
      damage: 3.5,
      fireRate: 28,
      shotSpeed: 2.52,
      range: 400,
      shotSpread: 1,
      bulletScale: 0.6,
      knockback: 1,
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'titan',
    nameKey: 'CHAR_TITAN_NAME',
    descKey: 'CHAR_TITAN_DESC',
    sprite: 'PLAYER_TANK',
    color: '#15803d', // Green
    voxelModelId: 'player_armor_1',
    baseStats: {
      hp: 10, // 5 Hearts
      maxHp: 10,
      speed: 3.0, // Slow
      damage: 4.5, // High Damage
      fireRate: 35, // Slow Fire
      shotSpeed: 2.0,
      range: 350,
      shotSpread: 1,
      bulletScale: 0.6,
      knockback: 2.0, // High Knockback
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'strider',
    nameKey: 'CHAR_STRIDER_NAME',
    descKey: 'CHAR_STRIDER_DESC',
    sprite: 'PLAYER_ROGUE',
    color: '#eab308', // Yellow
    voxelModelId: 'player_gundam_1',
    baseStats: {
      hp: 4, // 2 Hearts
      maxHp: 4,
      speed: 6.0, // Very Fast
      damage: 2.5, // Low Damage
      fireRate: 15, // Fast Fire
      shotSpeed: 3.5, // Fast bullets
      range: 300, // Short range
      shotSpread: 1,
      bulletScale: 0.6,
      knockback: 0.5,
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'blaster',
    nameKey: 'CHAR_BLASTER_NAME',
    descKey: 'CHAR_BLASTER_DESC',
    sprite: 'PLAYER_MAGE',
    color: '#a855f7', // Purple
    voxelModelId: 'player_robot_2',
    baseStats: {
      hp: 6,
      maxHp: 6,
      speed: 3.9,
      damage: 3.0,
      fireRate: 45, // Very Slow
      shotSpeed: 2.2,
      range: 350,
      shotSpread: 3, // Triple Shot!
      bulletScale: 0.6,
      knockback: 1.0,
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'sniper',
    nameKey: 'CHAR_SNIPER_NAME',
    descKey: 'CHAR_SNIPER_DESC',
    sprite: 'PLAYER_SNIPER', // Updated
    color: '#3b82f6', // Blue
    voxelModelId: 'player_gundam_2',
    baseStats: {
      hp: 4,
      maxHp: 4,
      speed: 4.2,
      damage: 6.0, // Huge Damage
      fireRate: 40, // Slow
      shotSpeed: 5.0, // Instant
      range: 800, // Sniper range
      shotSpread: 1,
      bulletScale: 0.6,
      knockback: 1.5,
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'swarm',
    nameKey: 'CHAR_SWARM_NAME',
    descKey: 'CHAR_SWARM_DESC',
    sprite: 'PLAYER_SWARM', // Updated
    color: '#ef4444', // Red
    voxelModelId: 'player_robot_3',
    baseStats: {
      hp: 6,
      maxHp: 6,
      speed: 4.5,
      damage: 2.0, // Low Damage
      fireRate: 50, // Slow cooldown...
      shotSpeed: 2.5,
      range: 300,
      shotSpread: 4, // ...but Quad Shot
      bulletScale: 0.6,
      knockback: 0.2,
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  },
  {
    id: 'void',
    nameKey: 'CHAR_VOID_NAME',
    descKey: 'CHAR_VOID_DESC',
    sprite: 'PLAYER_VOID', // Updated
    color: '#171717', // Black/Dark
    voxelModelId: 'player_gundam_3',
    baseStats: {
      hp: 2, // 1 Heart (Glass Cannon)
      maxHp: 2,
      speed: 4.8,
      damage: 5.0,
      fireRate: 20,
      shotSpeed: 3.0,
      range: 500,
      shotSpread: 1,
      bulletScale: 0.6,
      knockback: 3.0, // Massive push
      bulletShape: 'orb',
      shotMode: 'normal',
      pierce: 0,
      bounce: 0,
      homing: 0,
      explosive: 0,
      chain: 0,
      gravityScale: 0,
      chargeRate: 1,
      impactDamage: 0
    }
  }
];
