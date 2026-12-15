import * as THREE from "three";
import { createF01 } from "./f01-model.js";
import { createF01Studio, lightF01 } from "./f01-studio.js";

export function mountEngineering(section) {
  const stage = section.querySelector(".fq-explosion");
  const canvas = stage.querySelector(".fq-model-canvas");
  const screen = section.querySelector(".engineering-screen");
  const actions = section.querySelector(".fq-viewing-controls");
  const picker = section.querySelector(".fq-part-picker");
  const reset = actions.querySelector("[data-view-reset]");
  const mode = actions.querySelector(".fq-model-mode");
  const zoomButtons = actions.querySelectorAll("[data-view-zoom]");
  const hint = section.querySelector(".engineering-title p");
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const directPointer = matchMedia("(pointer:fine)");
  const studio = createF01Studio(canvas);
  if (!studio) return;
  const { renderer, scene } = studio;
  const camera = new THREE.OrthographicCamera(-4,4,2.4,-2.4,.1,35);
  camera.position.set(0,.92,9);
  camera.lookAt(0,0,0);

  let reflections;
  function lightTheRoom() {
    reflections?.dispose();
    reflections = lightF01(renderer, scene);
  }
  lightTheRoom();

  const {model,parts,depths} = createF01();
  const orbit = new THREE.Group();
  model.position.y = -.30;
  orbit.add(model);
  scene.add(orbit);
  const horizontalAxis = new THREE.Vector3(0,1,0).applyQuaternion(camera.quaternion);
  const verticalAxis = new THREE.Vector3(1,0,0).applyQuaternion(camera.quaternion);
  const facingAxis = new THREE.Vector3(0,0,1).applyQuaternion(camera.quaternion);
  const initial = new THREE.Quaternion().setFromAxisAngle(horizontalAxis,-1.02);
  initial.premultiply(new THREE.Quaternion().setFromAxisAngle(facingAxis,-.12));
  const target = initial.clone();
  const step = new THREE.Quaternion();
  const bounds = new THREE.Box3();
  const corner = new THREE.Vector3();
  const paths = [
    {name:"pad",distance:.52,y:-.27,angle:-2.93,delay:.14},
    {name:"driver",distance:1.93,y:.06,angle:-3.02,delay:.10},
    {name:"board",distance:3.46,y:.28,angle:-3.05,delay:.055},
    {name:"shell",distance:5.14,y:-.07,angle:2.55,delay:0}
  ];
  // Local copies keep the opposite, assembled cup free of the selection tint.
  for (const path of paths) {
    const copies = new Map();
    parts[path.name].traverse(object => {
      if (!object.isMesh || !object.material.emissive) return;
      if (!copies.has(object.material)) {
        const material = object.material.clone();
        material.emissive.setHex(0x3e91c6);
        material.emissiveIntensity = 0;
        copies.set(object.material,material);
      }
      object.material = copies.get(object.material);
    });
    path.materials = [...copies.values()];
    path.highlight = 0;
  }
  orbit.quaternion.copy(initial);
  let active = true, available = true, animation = 0, last = 0;
  let hasFrame = false;
  let drag = null;
  let aspect = 1, zoom = 1, targetZoom = 1;
  let reveal = 0, targetReveal = 0;
  let selected = "";

  function showInstructions() {
    hint.textContent = directPointer.matches
      ? "Поверните модель перетаскиванием или выберите деталь, чтобы раскрыть чашку."
      : "Поверните модель стрелками или выберите деталь, чтобы раскрыть чашку.";
  }

  function draw() {
    const spread = THREE.MathUtils.smoothstep(reveal,0,1);
    const light = THREE.MathUtils.smoothstep(reveal,.20,.84);
    parts.board.visible = reveal > .14;
    for (const {name,distance,y,angle,delay,highlight,materials} of paths) {
      const part = parts[name];
      const travel = THREE.MathUtils.smootherstep(reveal,delay,1);
      part.position.set(0,y*travel + .14*light*highlight,depths[name]+distance*travel);
      part.rotation.y = angle*travel;
      for (const material of materials) material.emissiveIntensity = .42*light*highlight;
    }
    model.position.set(-1.75*spread,-.3+.10*spread,0);
    model.scale.setScalar(1-.12*spread);
    orbit.updateMatrixWorld(true);
    bounds.setFromObject(orbit);
    let needed = 0;
    for (const x of [bounds.min.x,bounds.max.x]) {
      for (const y of [bounds.min.y,bounds.max.y]) {
        for (const z of [bounds.min.z,bounds.max.z]) {
          corner.set(x,y,z).applyMatrix4(camera.matrixWorldInverse);
          needed = Math.max(needed,Math.abs(corner.y),Math.abs(corner.x)/aspect);
        }
      }
    }
    const base = Math.max(5.05,THREE.MathUtils.lerp(4.78,7.65,spread)/aspect);
    const view = Math.max(base/zoom,needed*2.08);
    camera.left = -view * aspect / 2;
    camera.right = view * aspect / 2;
    camera.top = view / 2;
    camera.bottom = -view / 2;
    camera.updateProjectionMatrix();
    renderer.render(scene,camera);
  }

  function frame(now) {
    animation = 0;
    if (!active || !available) return;
    const dt = last ? Math.min((now-last)/1000,.12) : .016;
    last = now;
    const still = reduced.matches;
    const orienting = !still && orbit.quaternion.angleTo(target) >= .001;
    const opening = !still && Math.abs(reveal-targetReveal) >= .001;
    const focusing = !still && Math.abs(zoom-targetZoom) >= .001;
    if (orienting) orbit.quaternion.slerp(target,1-Math.exp(-11*dt));
    else orbit.quaternion.copy(target);
    reveal = opening ? THREE.MathUtils.damp(reveal,targetReveal,7,dt) : targetReveal;
    zoom = focusing ? THREE.MathUtils.damp(zoom,targetZoom,9,dt) : targetZoom;
    let highlighting = false;
    for (const path of paths) {
      const strength = path.name === selected ? 1 : 0;
      if (!still && Math.abs(path.highlight-strength) > .001) {
        path.highlight = THREE.MathUtils.damp(path.highlight,strength,10,dt);
        highlighting = true;
      } else {
        path.highlight = strength;
      }
    }
    draw();
    const atHome = String(!orienting && !focusing && targetZoom === 1 && target.angleTo(initial) < .001);
    if (reset.getAttribute("aria-disabled") !== atHome) reset.setAttribute("aria-disabled",atHome);
    if (!hasFrame) {
      hasFrame = true;
      stage.classList.add("is-rendered");
      actions.hidden = false;
      showInstructions();
    }
    if (orienting || opening || focusing || highlighting) requestFrame();
    else last = 0;
  }

  function requestFrame() {
    if (active && available && !animation) animation = requestAnimationFrame(frame);
  }

  function turn(horizontal,vertical) {
    if (horizontal) target.premultiply(step.setFromAxisAngle(horizontalAxis,horizontal));
    if (vertical) target.premultiply(step.setFromAxisAngle(verticalAxis,vertical));
    target.normalize();
    requestFrame();
  }

  function size() {
    const {clientWidth:width,clientHeight:height} = stage;
    if (!width || !height) return;
    aspect = width / height;
    renderer.setSize(width,height,false);
    requestFrame();
  }

  canvas.hidden = false;
  size();
  new ResizeObserver(size).observe(stage);
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    if (active) requestFrame();
  },{rootMargin:"80px"}).observe(screen);

  canvas.addEventListener("pointerdown",event => {
    if (!available || drag || !event.isPrimary || event.button !== 0) return;
    drag = {id:event.pointerId,x:event.clientX,y:event.clientY};
    canvas.setPointerCapture(event.pointerId);
    stage.classList.add("is-dragging");
  });
  canvas.addEventListener("pointermove",event => {
    if (drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    drag.x = event.clientX;
    drag.y = event.clientY;
    turn(dx * .0105,dy * .0105);
  });
  function endDrag(event) {
    if (drag?.id !== event.pointerId) return;
    drag = null;
    stage.classList.remove("is-dragging");
  }
  for (const type of ["pointerup","pointercancel","lostpointercapture"]) {
    canvas.addEventListener(type,endDrag);
  }
  actions.querySelectorAll("[data-view-direction]").forEach(button => {
    button.addEventListener("click",() => {
      const [x,y] = button.dataset.viewDirection.split(",").map(Number);
      turn(x*.34,y*.34);
    });
  });
  reset.addEventListener("click",() => {
    if (reset.getAttribute("aria-disabled") === "true") return;
    target.copy(initial);
    targetZoom = 1;
    zoomButtons[0].setAttribute("aria-disabled","true");
    zoomButtons[1].setAttribute("aria-disabled","false");
    requestFrame();
  });
  zoomButtons.forEach(button => {
    button.addEventListener("click",() => {
      if (button.getAttribute("aria-disabled") === "true") return;
      targetZoom = THREE.MathUtils.clamp(targetZoom + Number(button.dataset.viewZoom)*.11,1,1.22);
      zoomButtons[0].setAttribute("aria-disabled",String(targetZoom <= 1));
      zoomButtons[1].setAttribute("aria-disabled",String(targetZoom >= 1.22));
      requestFrame();
    });
  });
  function setInspection(part) {
    selected = part;
    const open = Boolean(part);
    targetReveal = Number(open);
    if (open) target.setFromAxisAngle(horizontalAxis,-.58);
    else delete stage.dataset.inspect;
    mode.textContent = open ? "Собрать чашку" : "Разобрать чашку";
    mode.setAttribute("aria-expanded",String(open));
    const label = picker.querySelector("input:checked")?.nextElementSibling.textContent;
    stage.setAttribute("aria-label",open
      ? `Разобранная чашка F01. Выделена деталь «${label}».`
      : "Пространственная модель беспроводных наушников F01.");
    requestFrame();
  }
  stage.addEventListener("partinspect",() => setInspection(stage.dataset.inspect));
  mode.addEventListener("click",() => {
    setInspection(targetReveal ? "" : stage.dataset.component);
  });
  if (stage.dataset.inspect) setInspection(stage.dataset.inspect);
  reduced.addEventListener("change",requestFrame);
  directPointer.addEventListener("change",() => {if (hasFrame && available) showInstructions();});

  canvas.addEventListener("webglcontextlost",event => {
    event.preventDefault();
    available = false;
    drag = null;
    cancelAnimationFrame(animation);
    animation = 0;
    stage.classList.remove("is-rendered","is-dragging");
    actions.hidden = true;
    hint.textContent = "Выберите деталь, чтобы узнать, как устроена чашка F01.";
  });
  canvas.addEventListener("webglcontextrestored",() => {
    lightTheRoom();
    available = true;
    hasFrame = false;
    requestFrame();
  });
}
