
import React, { useRef, useMemo, useLayoutEffect } from 'react';
import * as THREE from 'three';
import { VoxelData } from '../types';

interface FreeVoxelMeshProps {
    voxelData: VoxelData[]; // The raw data (could be any coordinates)
    scaleFactor: number;    // The target width in world units effectively
    opacity?: number;
    flash?: boolean;
}

const dummy = new THREE.Object3D();

export const FreeVoxelMesh: React.FC<FreeVoxelMeshProps> = React.memo(({ voxelData, scaleFactor, opacity = 1, flash = false }) => {
    const meshRef = useRef<THREE.InstancedMesh>(null);

    // Calculate bounds and center offset
    const { offset, modelScale } = useMemo(() => {
        if (!voxelData.length) return { offset: new THREE.Vector3(), modelScale: 1 };

        let minX = Infinity, minY = Infinity, minZ = Infinity;
        let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

        voxelData.forEach(v => {
            minX = Math.min(minX, v.x); minY = Math.min(minY, v.y); minZ = Math.min(minZ, v.z);
            maxX = Math.max(maxX, v.x); maxY = Math.max(maxY, v.y); maxZ = Math.max(maxZ, v.z);
        });

        const w = maxX - minX + 1;
        const h = maxY - minY + 1;
        const d = maxZ - minZ + 1;

        // Center X/Z, Bottom Y align to 0
        const centerX = (minX + maxX) / 2;
        const centerY = minY;
        const centerZ = (minZ + maxZ) / 2;

        const maxDim = Math.max(w, h, d);

        // We want the whole model to fit roughly within `scaleFactor` units (which is usually ~1.0 for a tile)
        // If the model is 10 voxels wide, and scaleFactor is 1.0 (world unit), then each voxel is 0.1 world units.
        // However, existing VoxelMesh assumes 16px = 1 tile (scaleFactor).
        // Let's normalize so the largest dimension fits `scaleFactor`.
        // Or better: Let's assume standard voxel art (like 16x16x16). 
        // If the model is huge (e.g. 50 voxels wide), it should look huge.
        // Let's stick to "16 voxels = 1 tile width" convention for consistency?
        // OR just normalize to fit the bounding box.
        // Let's normalize to fit the scaleFactor.

        return {
            offset: new THREE.Vector3(-centerX, -centerY, -centerZ), // Center it
            modelScale: scaleFactor / Math.max(w, d) // Scale so width/depth fits the tile
        };
    }, [voxelData, scaleFactor]);

    useLayoutEffect(() => {
        if (!meshRef.current) return;

        // Voxel Size logic
        // If the whole model is `scaleFactor` wide, and it contains `W` voxels...
        // Wait, if we use `modelScale` above as "World Units per Voxel Coordinate Unit"...
        // No, `modelScale` above: (Target Width) / (Voxel Width). 
        // Example: Target 1.0, Voxel Width 10. => Each voxel coord is 0.1 world units.
        const voxelSize = modelScale;

        voxelData.forEach((v, i) => {
            // Position: (Raw + Offset) * Scaling
            const x = (v.x + offset.x) * voxelSize;
            const y = (v.y + offset.y) * voxelSize;
            const z = (v.z + offset.z) * voxelSize;

            dummy.position.set(x, y, z);
            // Voxels are 1x1x1 in raw coords. In world coords they are voxelSize.
            dummy.scale.set(voxelSize, voxelSize, voxelSize);
            dummy.updateMatrix();

            meshRef.current!.setMatrixAt(i, dummy.matrix);

            const col = new THREE.Color(flash ? '#ffffff' : v.color);
            if (flash) col.multiplyScalar(2.0);
            meshRef.current!.setColorAt(i, col);
        });

        meshRef.current.instanceMatrix.needsUpdate = true;
        if (meshRef.current.instanceColor) meshRef.current.instanceColor.needsUpdate = true;
    }, [voxelData, offset, modelScale, flash]);

    return (
        <instancedMesh ref={meshRef} args={[undefined, undefined, voxelData.length]} castShadow receiveShadow>
            <boxGeometry args={[1, 1, 1]} />
            <meshStandardMaterial
                roughness={0.6}
                metalness={0.1}
                transparent={opacity < 1}
                opacity={opacity}
            />
        </instancedMesh>
    );
});
