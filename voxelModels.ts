
import rabbitData from './assets/models/enemy/rabbit.json';
import catData from './assets/models/enemy/cat.json';
import dogData from './assets/models/enemy/dog.json';
import robotData from './assets/models/enemy/robot.json';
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
    'robot': normalize(robotData)
};
