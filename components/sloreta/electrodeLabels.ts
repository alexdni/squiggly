import * as THREE from 'three';
import type { BrainScene } from './brainScene';
import { ELECTRODES } from './electrodes';

// Channel names around the 3D brain: a dot at each electrode's scalp position with its name above.
// Sprites, so they face the camera from every angle.

const LABEL_HEIGHT = 0.15;
const TEXTURE = { width: 128, height: 96, dotY: 80 };

function labelTexture(name: string): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE.width;
  canvas.height = TEXTURE.height;
  const ctx = canvas.getContext('2d')!;
  ctx.font = 'bold 44px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#0e1117';
  ctx.strokeText(name, TEXTURE.width / 2, 38);
  ctx.fillStyle = '#e6edf5';
  ctx.fillText(name, TEXTURE.width / 2, 38);
  ctx.beginPath();
  ctx.arc(TEXTURE.width / 2, TEXTURE.dotY, 8, 0, 2 * Math.PI);
  ctx.stroke();
  ctx.fill();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/**
 * How visible a label is from where the camera stands: full on the near side, gone on the far side,
 * where it would sit on top of its mirror-image channel. The midline stays visible from the side.
 */
export function labelOpacity(position: THREE.Vector3, camera: THREE.Vector3): number {
  const facing = position.dot(camera) / (position.length() * camera.length() || 1);
  return THREE.MathUtils.smoothstep(facing, -0.25, 0);
}

/** Adds the labels to the scene; returns their disposer. */
export function addElectrodeLabels(scene: BrainScene, toMesh: (mni: number[]) => [number, number, number]): () => void {
  const group = new THREE.Group();
  for (const [name, mni] of Object.entries(ELECTRODES)) {
    const material = new THREE.SpriteMaterial({ map: labelTexture(name), transparent: true, depthTest: false, depthWrite: false });
    const sprite = new THREE.Sprite(material);
    sprite.position.set(...toMesh(mni));
    sprite.scale.set((LABEL_HEIGHT * TEXTURE.width) / TEXTURE.height, LABEL_HEIGHT, 1);
    sprite.center.set(0.5, 1 - TEXTURE.dotY / TEXTURE.height); // anchored at the dot
    sprite.renderOrder = 1;
    sprite.onBeforeRender = (_renderer, _scene, camera) => {
      material.opacity = labelOpacity(sprite.position, camera.position);
    };
    group.add(sprite);
  }
  scene.scene.add(group);
  return () => {
    scene.scene.remove(group);
    for (const child of group.children) {
      const { material } = child as THREE.Sprite;
      material.map?.dispose();
      material.dispose();
    }
  };
}
