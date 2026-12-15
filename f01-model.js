import * as THREE from "three";

const tau = Math.PI * 2;

function surfaceTexture(type) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = type === "metal" ? 768 : 256;
  const context = canvas.getContext("2d");
  const size = canvas.width;
  const pixels = context.createImageData(size, size);
  let seed = 41;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = seed / 4294967296 - .5;
      const dx = (x - size / 2) / size;
      const dy = (y - size / 2) / size;
      const radius = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      let light;
      if (type === "metal") {
        const reflection = Math.cos(2 * (angle - .84));
        const satin = 34 * reflection + 14 * Math.cos(4 * (angle - .84));
        const tooling = 2.4 * Math.sin(radius * 1920) + 2.0 * Math.sin(radius * 2780);
        light = 204 + satin * Math.min(radius * 24, 1) + tooling + 6 * grain;
      } else if (type === "fabric") {
        const warp = Math.pow(.5 + .5 * Math.cos(x * tau / 8), 3);
        const weft = Math.pow(.5 + .5 * Math.cos(y * tau / 8), 3);
        const crossing = Math.cos(x * tau / 16) * Math.cos(y * tau / 16);
        light = 104 + 56 * Math.max(warp * (.76 + .24 * crossing), weft * (.76 - .24 * crossing))
          + 7 * grain;
      } else {
        const folds = Math.sin(x * .18 + Math.sin(y * .09) * 1.8) * Math.sin(y * .14);
        const grainPits = Math.cos(x * .86 + Math.cos(y * .71)) * Math.cos(y * .73);
        light = 143 + 7 * folds + 9 * grainPits + 18 * grain;
      }
      const index = (y * size + x) * 4;
      pixels.data[index] = pixels.data[index + 1] = pixels.data[index + 2] = light;
      pixels.data[index + 3] = 255;
    }
  }
  context.putImageData(pixels, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  if (type === "metal") {
    texture.colorSpace = THREE.SRGBColorSpace;
  } else {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
    if (type === "fabric") texture.repeat.set(3, 10);
    else texture.repeat.set(4, 2);
  }
  texture.anisotropy = 4;
  return texture;
}

function turningDirection() {
  const size = 128;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - (size - 1) / 2;
      const dy = y - (size - 1) / 2;
      const radius = Math.hypot(dx, dy);
      const index = (y * size + x) * 4;
      pixels[index] = 128 - 127 * dy / radius;
      pixels[index + 1] = 128 + 127 * dx / radius;
      pixels[index + 2] = Math.min(255, radius * 30);
      pixels[index + 3] = 255;
    }
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

function smoothSeams(geometry, rows, columns) {
  const normal = geometry.getAttribute("normal");
  const average = new THREE.Vector3();
  for (let row = 0; row < rows; row++) {
    const first = row * (columns + 1);
    const last = first + columns;
    average.set(normal.getX(first) + normal.getX(last),
      normal.getY(first) + normal.getY(last), normal.getZ(first) + normal.getZ(last)).normalize();
    normal.setXYZ(first, average.x, average.y, average.z);
    normal.setXYZ(last, average.x, average.y, average.z);
  }
}

// Each pair in profile is [radius, depth], winding from the front towards the rear.
function turned(profile, radiusX, radiusY, { rings = 96, wrapped = false, crease = 0 } = {}) {
  const points = [], uvs = [], indices = [];
  for (let row = 0; row < profile.length; row++) {
    const [radius, depth] = profile[row];
    for (let column = 0; column <= rings; column++) {
      const u = column / rings;
      const angle = u * tau;
      const fold = Math.sin(angle * 21 + .45 * Math.sin(angle * 6) + depth * 6)
        + .38 * Math.sin(angle * 37 + depth * 9);
      const wrinkle = crease * fold * THREE.MathUtils.smoothstep(-depth, -.02, .38);
      points.push(radiusX * (radius + wrinkle) * Math.cos(angle),
        radiusY * (radius + wrinkle) * Math.sin(angle), depth + .44 * wrinkle);
      uvs.push(
        wrapped ? u : .5 + radius * Math.cos(angle) * .49,
        wrapped ? row / (profile.length - 1) : .5 + radius * Math.sin(angle) * .49
      );
      if (row === 0 || column === 0) continue;
      const d = row * (rings + 1) + column;
      const a = d - rings - 2;
      indices.push(a, d - 1, a + 1, a + 1, d - 1, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  smoothSeams(geometry, profile.length, rings);
  return geometry;
}

function strap(path, halfWidth, halfThickness, { segments = 88, band = true } = {}) {
  const points = [], uvs = [], indices = [];
  const sides = 40;
  const power = x => Math.sign(x) * Math.pow(Math.abs(x), band ? .64 : .43);
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const p = path.getPointAt(t), tangent = path.getTangentAt(t);
    const normal = new THREE.Vector3(-tangent.y,tangent.x,0).normalize();
    const lateral = new THREE.Vector3().crossVectors(tangent,normal).normalize();
    const taper = band ? .80 + .20 * Math.sin(t * Math.PI) : 1 - .43 * t ** 3;
    for (let j = 0; j <= sides; j++) {
      const angle = j / sides * tau;
      const offset = p.clone()
        .addScaledVector(normal,power(Math.cos(angle)) * halfThickness * taper)
        .addScaledVector(lateral,power(Math.sin(angle)) * halfWidth * taper);
      points.push(offset.x,offset.y,offset.z);
      uvs.push(j / sides, t);
      if (i === 0 || j === 0) continue;
      const d = i * (sides + 1) + j;
      const a = d - sides - 2;
      indices.push(a, a + 1, d - 1, a + 1, d, d - 1);
    }
  }
  for (const end of [0,segments]) {
    const centre = points.length / 3;
    const p = path.getPointAt(end === 0 ? 0 : 1);
    points.push(p.x,p.y,p.z);
    uvs.push(.5,end === 0 ? 0 : 1);
    for (let j=0;j<sides;j++) {
      const a = end*(sides+1)+j;
      if (end === 0) indices.push(centre,a+1,a);
      else indices.push(centre,a,a+1);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  smoothSeams(geometry, segments + 1, sides);
  return geometry;
}

function mesh(parent, geometry, material, x = 0, y = 0, z = 0) {
  const object = new THREE.Mesh(geometry, material);
  object.position.set(x, y, z);
  parent.add(object);
  return object;
}

function stitch(parent, rx, ry, depth) {
  const segments = [];
  for (let i = 0; i < 114; i++) {
    const a = i / 114 * tau;
    const b = a + .028;
    segments.push(rx * Math.cos(a), ry * Math.sin(a), depth, rx * Math.cos(b), ry * Math.sin(b), depth);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(segments, 3));
  parent.add(new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({color:0x414244, transparent:true, opacity:.46})));
}

export function createF01({ internals = true } = {}) {
  const brushed = surfaceTexture("metal");
  const clothBump = surfaceTexture("fabric");
  const clothColor = clothBump.clone();
  clothColor.colorSpace = THREE.SRGBColorSpace;
  const padBump = surfaceTexture("leather");
  const padColor = padBump.clone();
  padColor.colorSpace = THREE.SRGBColorSpace;
  const dark = new THREE.MeshStandardMaterial({color:0x23282a,roughness:.61,metalness:.27});
  const steel = new THREE.MeshPhysicalMaterial({color:0xbabdc0,metalness:.86,roughness:.38});
  const suspension = new THREE.MeshPhysicalMaterial({
    color:0xc0c2c4,metalness:.88,roughness:.36,anisotropy:.22
  });
  const cupSeam = new THREE.MeshStandardMaterial({color:0x343638,metalness:.65,roughness:.34});
  const face = new THREE.MeshPhysicalMaterial({
    color:0xd4d7da,map:brushed,metalness:.81,roughness:.38,
    anisotropy:.33,anisotropyMap:turningDirection()
  });
  const leather = new THREE.MeshPhysicalMaterial({
    color:0x303033,map:padColor,roughness:.80,
    bumpMap:padBump,bumpScale:.009,specularIntensity:.32,envMapIntensity:.52
  });
  const cloth = new THREE.MeshStandardMaterial({
    color:0x46474a,map:clothColor,roughness:.93,bumpMap:clothBump,bumpScale:.014
  });
  const grille = new THREE.MeshStandardMaterial({
    color:0x1b1b1d,map:clothColor,roughness:1,side:THREE.DoubleSide
  });
  const copper = new THREE.MeshStandardMaterial({color:0xc68a46,metalness:.79,roughness:.33});
  const accent = new THREE.MeshStandardMaterial({color:0xb86b28,metalness:.60,roughness:.39});
  const seam = new THREE.MeshStandardMaterial({color:0x242426,roughness:.94});
  const cushionSeat = new THREE.MeshStandardMaterial({color:0x242629,roughness:.82});
  const circuit = new THREE.MeshStandardMaterial({color:0x233d34,roughness:.69,metalness:.16});

  const model = new THREE.Group();
  const arc = new THREE.CatmullRomCurve3(Array.from({length:26}, (_, index) => {
    const t = Math.PI - .24 - (Math.PI - .48) * index / 25;
    return new THREE.Vector3(1.43 * Math.cos(t), .45 + 1.61 * Math.sin(t), 0);
  }));
  mesh(model,strap(arc,.327,.105),cloth);
  const innerArc = new THREE.CatmullRomCurve3(arc.points.map(p => new THREE.Vector3(p.x*.967,p.y-.055,0)));
  mesh(model,strap(innerArc,.287,.084),cloth);
  for (const side of [-1,1]) {
    const edge = new THREE.CatmullRomCurve3(Array.from({length:37},(_,i) => {
      const t = i/36;
      const p = arc.getPointAt(t);
      const tangent = arc.getTangentAt(t);
      const taper = .80+.20*Math.sin(t*Math.PI);
      p.z += side*.311*taper;
      p.x += tangent.y*.049*taper;
      p.y -= tangent.x*.049*taper;
      return p;
    }));
    mesh(model,new THREE.TubeGeometry(edge,88,.015,8,false),seam);
  }
  const cupBevel = [[.906,.305],[.934,.288],[.960,.253]];
  const shellGeometry = turned([
    [0,.270],[.83,.270],[.885,.275],[.889,.302],...cupBevel,
    [.984,.204],[.997,.15],[1,.085],[.998,.043],[.983,.008],
    [.962,-.011],[.917,-.02],[.90,-.008],[.884,.037],[.879,.110],[.84,.175],[.62,.19],[0,.192]
  ], .765, .955);
  const discGeometry = turned([
    [0,.316],[.28,.316],[.58,.315],[.79,.313],[.862,.310],[.873,.307],[.879,.302],[.880,.292],[.874,.278]
  ], .765, .955);
  // The rear collar bridges the shell and cushion and encloses the electronics.
  const collarGeometry = turned([
    [.836,.015],[.920,.015],[.950,-.005],[.960,-.035],[.952,-.071],
    [.937,-.109],[.919,-.145],[.900,-.173],[.863,-.186],
    [.815,-.183],[.809,-.162],[.817,-.027],[.836,.015]
  ],.765,.955);
  const rimGeometry = turned([[.877,.299],[.882,.295],[.888,.296],[.894,.300]],.765,.955);
  const padProfile = new THREE.CatmullRomCurve3([
    [.57,.12],[.76,.115],[.91,.083],[.977,.008],[.993,-.097],[.98,-.21],
    [.933,-.308],[.846,-.374],[.736,-.390],[.63,-.342],[.55,-.258],
    [.513,-.143],[.515,-.015],[.538,.075]
  ].map(([radius, depth]) => new THREE.Vector3(radius, depth, 0)), true);
  const padGeometry = turned(padProfile.getPoints(56).map(point => [point.x, point.y]),
    .752,.915,{rings:144,wrapped:true,crease:.006});
  const padBacking = turned([
    [.790,.155],[.890,.155],[.930,.137],[.944,.112],[.952,.067],
    [.940,.033],[.90,.022],[.836,.022],[.815,.053],[.79,.155]
  ],.752,.915);
  const baffleGeometry = turned([
    [0,.058],[.74,.058],[.9,.055],[.968,.039],[.981,.015],[.981,-.045],[.948,-.065],[0,-.065]
  ],.69,.85);
  const grilleGeometry = turned([
    [0,.024],[.35,.022],[.70,.009],[.94,-.012],[1,-.046]
  ],.43,.57);
  const diaphragm = turned([[0,-.13],[.19,-.128],[.43,-.10],[.635,-.062],[.785,-.047],[.85,-.051]],.44,.44);
  const board = turned([[0,.025],[.90,.025],[1,.012],[1,-.022],[.938,-.03],[0,-.03]],.58,.746);
  const coil = new THREE.TorusGeometry(.384,.015,8,56);
  const chip = new THREE.BoxGeometry(1,1,1);

  function addCircuit(group) {
    mesh(group,board,circuit);
    mesh(group,chip,dark,.05,0,-.062).scale.set(.30,.25,.07);
    let seed = 49;
    const random = () => {
      seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
      return seed/4294967296;
    };
    const traces = [];
    for (let i=0;i<92;i++) {
      const x = (random()-.5)*1.10, y = (random()-.5)*1.40;
      if (Math.hypot(x/.54,y/.69) > .98 || (Math.abs(x-.05)<.19 && Math.abs(y)<.17)) continue;
      mesh(group,chip,i%3 ? copper : dark,x,y,-.041).scale.set(.025+random()*.045,.015+random()*.035,.02);
      if (i%2 === 0) traces.push(x,y,-.031,x*.79,y,-.031,x*.79,y,-.031,x*.79,y*.83,-.031);
    }
    const lines = new THREE.BufferGeometry().setAttribute("position",new THREE.Float32BufferAttribute(traces,3));
    group.add(new THREE.LineSegments(lines,new THREE.LineBasicMaterial({color:0x8c9469,transparent:true,opacity:.66})));
  }

  function makeCup(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 1.40,-.56,.012);
    pivot.rotation.set(.027,side * (Math.PI / 2 - .045),-.044 * side);
    const parts = {};
    const depths = {pad:-.23,driver:-.125,board:-.025,shell:.05};
    for (const [name, depth] of Object.entries(depths)) {
      const part = new THREE.Group();
      part.position.z = depth;
      pivot.add(part);
      parts[name] = part;
    }

    mesh(parts.shell,shellGeometry,steel);
    mesh(parts.shell,collarGeometry,cushionSeat);
    mesh(parts.shell,discGeometry,face);
    mesh(parts.shell,rimGeometry,cupSeam);
    // The enamel marker traces the same bevel as the aluminum underneath it.
    const markerCenter = -Math.PI / 2 - side * .56;
    const vertices = cupBevel.flatMap(([radius, depth]) =>
      [markerCenter-.008,markerCenter+.008].flatMap(angle =>
        [.765 * radius * Math.cos(angle), .955 * radius * Math.sin(angle), depth+.0017]));
    const marker = new THREE.BufferGeometry();
    marker.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    marker.setIndex([0,2,1,1,2,3,2,4,3,3,4,5]);
    marker.computeVertexNormals();
    mesh(parts.shell,marker,accent);
    mesh(parts.pad,padGeometry,leather);
    mesh(parts.pad,padBacking,cushionSeat);
    stitch(parts.pad,.697,.85,-.252);
    mesh(parts.driver,baffleGeometry,dark);
    if (side === 1 && internals) {
      const cone = mesh(parts.driver,diaphragm,dark,0,0,-.145);
      cone.rotation.y = Math.PI;
      mesh(parts.driver,coil,copper,0,0,-.089);
      addCircuit(parts.board);
      parts.board.visible = false;
    }
    mesh(parts.pad,grilleGeometry,grille);
    model.add(pivot);
    return {parts,depths};
  }

  makeCup(-1);
  const rightCup = makeCup(1);
  for (const side of [-1,1]) {
    const mount = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side*1.385,.909,-.03),
      new THREE.Vector3(side*1.389,.727,-.033),
      new THREE.Vector3(side*1.410,.568,.022),
      new THREE.Vector3(side*1.466,.440,.127),
      new THREE.Vector3(side*1.556,.334,.249),
      new THREE.Vector3(side*1.647,.242,.318),
      new THREE.Vector3(side*1.676,.154,.340)
    ]);
    mesh(model,strap(mount,.137,.026,{segments:68,band:false}),suspension);
  }
  return {model,...rightCup};
}
