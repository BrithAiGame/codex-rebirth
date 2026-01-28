
import rabbitData from './assets/models/enemy/rabbit.json';
import catData from './assets/models/enemy/cat.json';
import dogData from './assets/models/enemy/dog.json';
import robotData from './assets/models/enemy/robot.json';
import beholderData from './assets/models/enemy/beholder_voxel.json';
import butterfly1Data from './assets/models/enemy/butterfly_1_voxel.json';
import butterflyData from './assets/models/enemy/butterfly_voxel.json';
import elephantData from './assets/models/enemy/elephant_voxel.json';
import giraffeData from './assets/models/enemy/giraffe_voxel.json';
import goblinData from './assets/models/enemy/goblin_voxel.json';
import kittyData from './assets/models/enemy/kitty.json';
import koalaData from './assets/models/enemy/koala_voxel.json';
import lionData from './assets/models/enemy/lion_voxel.json';
import mimicData from './assets/models/enemy/mimic_voxel.json';
import minotaurData from './assets/models/enemy/minotaur_voxel.json';
import owlData from './assets/models/enemy/owl_voxel.json';
import pandaData from './assets/models/enemy/panda_voxel.json';
import penguinData from './assets/models/enemy/penguin_voxel.json';
import playerRobot1Data from './assets/models/player/cool_robot_1_voxel.json';
import playerRobot2Data from './assets/models/player/cool_robot_2_voxel.json';
import playerRobot3Data from './assets/models/player/cool_robot_3_voxel.json';
import playerGundam1Data from './assets/models/player/gundam_1_voxel.json';
import playerGundam2Data from './assets/models/player/gundam_2_voxel.json';
import playerGundam3Data from './assets/models/player/gundam_3_voxel.json';
import playerArmor1Data from './assets/models/player/plate_armor_1_voxel.json';
import playerArmor2Data from './assets/models/player/plate_armor_2_voxel.json';
import boss1Data from './assets/models/boss/1.json';
import boss2Data from './assets/models/boss/2.json';
import boss3Data from './assets/models/boss/3.json';
import boss4Data from './assets/models/boss/4.json';
import boss5Data from './assets/models/boss/5.json';
import boss6Data from './assets/models/boss/6.json';
import boss7Data from './assets/models/boss/7.json';
import boss8Data from './assets/models/boss/8.json';
import floor1Data from './assets/models/floor/floor_tile_1_voxel.json';
import floor2Data from './assets/models/floor/floor_tile_2_voxel.json';
import floor3Data from './assets/models/floor/floor_tile_3_voxel.json';
import floor4Data from './assets/models/floor/floor_tile_4_voxel.json';
import block1Data from './assets/models/blocks/block_1_voxel.json';
import block2Data from './assets/models/blocks/block_2_voxel.json';
import block3Data from './assets/models/blocks/block_3_voxel.json';

import { VoxelData } from './types';

// Helper to normalize data (some exports use 'c', some use 'color')
const normalize = (data: any[]): VoxelData[] => {
    return data.map((v: any) => ({
        x: v.x,
        y: v.y,
        z: v.z,
        color: v.color || v.c || '#ffffff'
    }));
};

export const VOXEL_MODELS: Record<string, VoxelData[]> = {
    'rabbit': normalize(rabbitData),
    'cat': normalize(catData),
    'dog': normalize(dogData),
    'robot': normalize(robotData),
    'beholder': normalize(beholderData),
    'butterfly_1': normalize(butterfly1Data),
    'butterfly': normalize(butterflyData),
    'elephant': normalize(elephantData),
    'giraffe': normalize(giraffeData),
    'goblin': normalize(goblinData),
    'kitty': normalize(kittyData),
    'koala': normalize(koalaData),
    'lion': normalize(lionData),
    'mimic': normalize(mimicData),
    'minotaur': normalize(minotaurData),
    'owl': normalize(owlData),
    'panda': normalize(pandaData),
    'penguin': normalize(penguinData),
    'player_robot_1': normalize(playerRobot1Data),
    'player_robot_2': normalize(playerRobot2Data),
    'player_robot_3': normalize(playerRobot3Data),
    'player_gundam_1': normalize(playerGundam1Data),
    'player_gundam_2': normalize(playerGundam2Data),
    'player_gundam_3': normalize(playerGundam3Data),
    'player_armor_1': normalize(playerArmor1Data),
    'player_armor_2': normalize(playerArmor2Data),
    'boss_model_1': normalize(boss1Data),
    'boss_model_2': normalize(boss2Data),
    'boss_model_3': normalize(boss3Data),
    'boss_model_4': normalize(boss4Data),
    'boss_model_5': normalize(boss5Data),
    'boss_model_6': normalize(boss6Data),
    'boss_model_7': normalize(boss7Data),
    'boss_model_8': normalize(boss8Data),
    'floor_1': normalize(floor1Data),
    'floor_2': normalize(floor2Data),
    'floor_3': normalize(floor3Data),
    'floor_4': normalize(floor4Data),
    'block_1': normalize(block1Data),
    'block_2': normalize(block2Data),
    'block_3': normalize(block3Data)
};
