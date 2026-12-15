import * as THREE from "three";
import { createF01 } from "./f01-model.js";
import { createF01Studio, lightF01 } from "./f01-studio.js";

const shots = [
  { rotation:[-.055,.92,.025], aim:[0,.25,0], distance:17.2, position:[.76,.52], mobile:[.54,.66], mobileFit:.88 },
  { rotation:[.055, .65,-.07], aim:[0,.28,0], distance:8.25, position:[.73,.48], mobile:[.51,.34], mobileFit:.82 },
  { rotation:[.06, .91,-.12], aim:[-1.23,.60,.15], distance:5.25, position:[.71,.42], mobile:[.48,.30], mobileFit:.70 },
  { rotation:[-.03, 1.43,.08], aim:[-1.5,-.51,0], distance:3.55, position:[.74,.48], mobile:[.49,.32], mobileFit:.70 }
];

function makeContactShadow() {
  const mask = document.createElement("canvas");
  mask.width = mask.height = 64;
  const brush = mask.getContext("2d");
  const falloff = brush.createRadialGradient(32,32,1,32,32,31);
  falloff.addColorStop(0,"#ffffff8c");
  falloff.addColorStop(.38,"#ffffff7a");
  falloff.addColorStop(.73,"#ffffff18");
  falloff.addColorStop(1,"#ffffff00");
  brush.fillStyle = falloff;
  brush.fillRect(0,0,64,64);
  for (const x of [13,51]) {
    const contact = brush.createRadialGradient(x,32,1,x,32,12);
    contact.addColorStop(0,"#ffffffeb");
    contact.addColorStop(.47,"#ffffff78");
    contact.addColorStop(1,"#ffffff00");
    brush.fillStyle = contact;
    brush.fillRect(x-12,20,24,24);
  }
  const material = new THREE.MeshBasicMaterial({
    color:0x22364b,map:new THREE.CanvasTexture(mask),transparent:true,depthWrite:false,toneMapped:false
  });
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(4.35,2.65),material);
  shadow.rotation.x = -Math.PI / 2;
  shadow.rotateZ(shots[0].rotation[1]);
  return shadow;
}

export function mountStoryModel(section, getProgress) {
  const canvas = section.querySelector(".story-model");
  const compact = matchMedia("(max-width: 720px)");
  const studio = createF01Studio(canvas, { antialias:!compact.matches, pixelRatio:compact.matches ? 1.2 : 1.45 });
  if (!studio) return null;

  const { renderer, scene } = studio;
  const { model } = createF01({ internals:false });
  model.rotation.set(...shots[0].rotation);
  const floor = new THREE.Box3().setFromObject(model,true).min.y;
  const shadow = makeContactShadow();
  shadow.position.y = floor - .015;
  const camera = new THREE.PerspectiveCamera(33, 1, .1, 65);
  const aim = new THREE.Vector3();
  let width = 0, height = 0, available = true;
  renderer.debug.onShaderError = showStill;
  let reflections = lightF01(renderer, scene);
  scene.add(model,shadow);
  canvas.hidden = false;

  function draw(progress) {
    if (!available || !width || !height) return;
    const path = progress * (shots.length - 1);
    const index = Math.min(shots.length - 2, Math.floor(path));
    const from = shots[index], to = shots[index + 1];
    const phase = THREE.MathUtils.smoothstep(path - index, 0, 1);
    const mix = (property, axis) => THREE.MathUtils.lerp(from[property][axis], to[property][axis], phase);

    model.rotation.set(mix("rotation", 0), mix("rotation", 1), mix("rotation", 2));
    aim.set(mix("aim", 0), mix("aim", 1), mix("aim", 2));
    model.localToWorld(aim);
    const mobile = compact.matches;
    const framing = mobile ? THREE.MathUtils.lerp(from.mobileFit, to.mobileFit, phase) : .89;
    const fit = Math.max(1, framing / camera.aspect);
    const distance = THREE.MathUtils.lerp(from.distance, to.distance, phase) * fit;
    const entering = index === 0;
    const elevation = entering ? THREE.MathUtils.lerp(.14,.055,phase) : .055;
    camera.position.copy(aim).addScaledVector(THREE.Object3D.DEFAULT_UP, distance * elevation);
    camera.position.z += distance;
    camera.lookAt(aim);
    const layout = mobile ? "mobile" : "position";
    // The fly-in crosses the frame on a curve and settles into the first product view.
    const arc = entering ? Math.sin(Math.PI * phase) : 0;
    const rise = mobile && entering ? THREE.MathUtils.smoothstep(path, .18, 1) : phase;
    const horizontal = mix(layout, 0) - arc * (mobile ? .11 : .125);
    const vertical = THREE.MathUtils.lerp(from[layout][1], to[layout][1], rise) - arc * (mobile ? .025 : .105);
    camera.setViewOffset(width, height, (.5 - horizontal) * width, (.5 - vertical) * height, width, height);
    shadow.material.opacity = .39 * (1 - THREE.MathUtils.smoothstep(path, .02, .44));
    shadow.visible = shadow.material.opacity > .001;
    renderer.render(scene, camera);
    if (available) section.classList.add("has-story-model");
  }

  function size() {
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    if (!width || !height) return;
    camera.aspect = width / height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compact.matches ? 1.2 : 1.45));
    renderer.setSize(width, height, false);
    draw(getProgress());
  }

  function showStill() {
    available = false;
    section.classList.remove("has-story-model");
  }

  function lost(event) {
    event.preventDefault();
    showStill();
  }

  function restored() {
    reflections.dispose();
    available = true;
    reflections = lightF01(renderer, scene);
    size();
  }

  const resize = new ResizeObserver(size);
  resize.observe(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);
  size();

  return {
    draw,
    dispose() {
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      const resources = new Set();
      model.traverse(object => {
        if (object.geometry) resources.add(object.geometry);
        if (!object.material) return;
        resources.add(object.material);
        if (object.material.map) resources.add(object.material.map);
        if (object.material.bumpMap) resources.add(object.material.bumpMap);
        if (object.material.anisotropyMap) resources.add(object.material.anisotropyMap);
      });
      resources.forEach(resource => resource.dispose());
      shadow.geometry.dispose();
      shadow.material.map.dispose();
      shadow.material.dispose();
      reflections.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.hidden = true;
      section.classList.remove("has-story-model");
    }
  };
}
