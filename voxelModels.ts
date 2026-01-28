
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
    'player_armor_2': normalize(playerArmor2Data)
};
