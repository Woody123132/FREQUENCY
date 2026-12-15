import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";

export function lightF01(renderer, scene) {
  const mapper = new THREE.PMREMGenerator(renderer);
  const studio = new RoomEnvironment();
  const reflections = mapper.fromScene(studio, .035);
  scene.environment = reflections.texture;
  scene.environmentIntensity = .92;
  studio.dispose();
  mapper.dispose();
  return reflections;
}

export function createF01Studio(canvas, { antialias = true, pixelRatio = 1.65 } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias, alpha:true, powerPreference:"low-power" });
  } catch {
    return null;
  }
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, pixelRatio));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;

  const scene = new THREE.Scene();
  const key = new THREE.DirectionalLight(0xfff9f2, 2.30);
  key.position.set(-4, 5, 6);
  const rim = new THREE.DirectionalLight(0xe5edff, 1.65);
  rim.position.set(4, 3, -4);
  const side = new THREE.DirectionalLight(0xf0f4ff, .80);
  side.position.set(5, .25, 5);
  scene.add(key, rim, side, new THREE.HemisphereLight(0xe7edf5, 0x4d4b4a, .95));
  return { renderer, scene };
}
