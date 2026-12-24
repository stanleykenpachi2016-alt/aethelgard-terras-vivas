import * as THREE from 'three';

export type AnimalSpecies = 'deer' | 'wolf' | 'fox' | 'rabbit' | 'eagle' | 'boitata' | 'curupira';

export interface AnimalRig {
  root: THREE.Group;
  body: THREE.Object3D;
  neck?: THREE.Object3D;
  head?: THREE.Object3D;
  legs: THREE.Object3D[];
  wings?: THREE.Object3D[];
  tail?: THREE.Object3D;
  segments?: THREE.Object3D[];
  glowLight?: THREE.PointLight;
}

function makeLeg(radiusTop: number, radiusBot: number, length: number, mat: THREE.Material): THREE.Group {
  const pivot = new THREE.Group();
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radiusTop, radiusBot, length, 8), mat);
  mesh.position.y = -length / 2;
  mesh.castShadow = true;
  pivot.add(mesh);
  return pivot;
}

/**
 * Builds sculpted, organic 3D animal & Brazilian folklore creature models.
 * Zero cubic/voxel geometry — all silhouettes use tapered capsules, spheres, and smooth limbs.
 */
export function buildAnimalRig(species: AnimalSpecies, variantSeed = 0): AnimalRig {
  const root = new THREE.Group();
  const legs: THREE.Object3D[] = [];

  if (species === 'deer') {
    const coatColor = variantSeed % 2 === 0 ? '#a97b50' : '#966b45';
    const coat = new THREE.MeshStandardMaterial({ color: coatColor, roughness: 0.82 });
    const belly = new THREE.MeshStandardMaterial({ color: '#e5d8c5', roughness: 0.85 });
    const antlerMat = new THREE.MeshStandardMaterial({ color: '#cbb99d', roughness: 0.72 });
    const hoofMat = new THREE.MeshStandardMaterial({ color: '#2b241f', roughness: 0.8 });

    const body = new THREE.Group();
    body.position.y = 1.05;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.32, 0.78, 8, 12), coat);
    torso.rotation.x = Math.PI / 2;
    torso.scale.set(0.95, 1.0, 1.08);
    torso.castShadow = true;
    body.add(torso);

    const under = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), belly);
    under.scale.set(0.85, 0.6, 1.75);
    under.position.set(0, -0.14, 0);
    body.add(under);

    const neck = new THREE.Group();
    neck.position.set(0, 0.16, 0.52);
    const neckMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 0.58, 10), coat);
    neckMesh.position.set(0, 0.24, 0.08);
    neckMesh.rotation.x = 0.28;
    neckMesh.castShadow = true;
    neck.add(neckMesh);

    const head = new THREE.Group();
    head.position.set(0, 0.52, 0.18);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 10), coat);
    skull.scale.set(0.9, 0.9, 1.45);
    head.add(skull);

    const snout = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 8), hoofMat);
    snout.position.set(0, -0.02, 0.21);
    head.add(snout);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.19, 6), coat);
      ear.position.set(side * 0.11, 0.11, -0.05);
      ear.rotation.set(-0.2, 0, side * -0.55);
      head.add(ear);

      // Branched antlers on stags
      if (variantSeed % 2 === 0) {
        const main = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.024, 0.48, 6), antlerMat);
        main.position.set(side * 0.12, 0.28, -0.02);
        main.rotation.set(-0.15, 0, side * -0.35);
        head.add(main);
        const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.016, 0.24, 5), antlerMat);
        tine.position.set(side * 0.18, 0.36, 0.08);
        tine.rotation.set(0.55, 0, side * -0.15);
        head.add(tine);
      }
    }

    neck.add(head);
    body.add(neck);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.075, 0.22, 7), belly);
    tail.position.set(0, 0.06, -0.62);
    tail.rotation.x = -0.6;
    body.add(tail);

    const legOffsets: Array<[number, number]> = [
      [-0.18, 0.42],
      [0.18, 0.42],
      [-0.18, -0.44],
      [0.18, -0.44],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = makeLeg(0.068, 0.042, 0.96, coat);
      leg.position.set(lx, -0.08, lz);
      body.add(leg);
      legs.push(leg);
    }

    root.add(body);
    return { root, body, neck, head, legs, tail };
  }

  if (species === 'wolf' || species === 'fox') {
    const isFox = species === 'fox';
    const scale = isFox ? 0.68 : 0.96;
    const primary = isFox ? '#c95c26' : variantSeed % 2 === 0 ? '#696e75' : '#4a4e54';
    const accent = isFox ? '#f2eadc' : '#b7bcc2';
    const coat = new THREE.MeshStandardMaterial({ color: primary, roughness: 0.85 });
    const light = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.85 });
    const eyeMat = new THREE.MeshStandardMaterial({
      color: isFox ? '#241c14' : '#f4c752',
      emissive: isFox ? '#000000' : '#a87d1a',
      emissiveIntensity: isFox ? 0 : 0.45,
    });

    const body = new THREE.Group();
    body.position.y = 0.72 * scale;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.25 * scale, 0.66 * scale, 8, 12), coat);
    torso.rotation.x = Math.PI / 2;
    torso.castShadow = true;
    body.add(torso);

    const chest = new THREE.Mesh(new THREE.SphereGeometry(0.24 * scale, 10, 8), light);
    chest.position.set(0, -0.03 * scale, 0.34 * scale);
    body.add(chest);

    const neck = new THREE.Group();
    neck.position.set(0, 0.1 * scale, 0.44 * scale);
    const head = new THREE.Group();
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.18 * scale, 10, 10), coat);
    skull.scale.set(0.95, 0.88, 1.25);
    head.add(skull);

    const muzzle = new THREE.Mesh(new THREE.ConeGeometry(0.11 * scale, 0.28 * scale, 8), light);
    muzzle.rotation.x = Math.PI / 2;
    muzzle.position.set(0, -0.04 * scale, 0.24 * scale);
    head.add(muzzle);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.ConeGeometry(0.065 * scale, 0.21 * scale, 6), coat);
      ear.position.set(side * 0.11 * scale, 0.17 * scale, -0.02 * scale);
      ear.rotation.z = side * -0.18;
      head.add(ear);

      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.026 * scale, 6, 6), eyeMat);
      eye.position.set(side * 0.08 * scale, 0.05 * scale, 0.15 * scale);
      head.add(eye);
    }

    neck.add(head);
    body.add(neck);

    // Bushy organic tail
    const tail = new THREE.Group();
    tail.position.set(0, 0.04 * scale, -0.48 * scale);
    const tailBody = new THREE.Mesh(new THREE.CapsuleGeometry(0.095 * scale, 0.42 * scale, 6, 8), coat);
    tailBody.rotation.x = -1.1;
    tailBody.position.set(0, -0.08 * scale, -0.22 * scale);
    tail.add(tailBody);
    const tailTip = new THREE.Mesh(new THREE.SphereGeometry(0.09 * scale, 8, 8), light);
    tailTip.position.set(0, -0.18 * scale, -0.44 * scale);
    tail.add(tailTip);
    body.add(tail);

    const offsets: Array<[number, number]> = [
      [-0.15 * scale, 0.34 * scale],
      [0.15 * scale, 0.34 * scale],
      [-0.15 * scale, -0.34 * scale],
      [0.15 * scale, -0.34 * scale],
    ];
    for (const [lx, lz] of offsets) {
      const leg = makeLeg(0.062 * scale, 0.042 * scale, 0.68 * scale, coat);
      leg.position.set(lx, -0.05 * scale, lz);
      body.add(leg);
      legs.push(leg);
    }

    root.add(body);
    return { root, body, neck, head, legs, tail };
  }

  if (species === 'rabbit') {
    const furColor = variantSeed % 3 === 0 ? '#dcd4c8' : variantSeed % 3 === 1 ? '#9d8267' : '#736558';
    const fur = new THREE.MeshStandardMaterial({ color: furColor, roughness: 0.9 });
    const white = new THREE.MeshStandardMaterial({ color: '#f6f3ee', roughness: 0.85 });

    const body = new THREE.Group();
    body.position.y = 0.24;
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), fur);
    torso.scale.set(0.88, 0.86, 1.28);
    torso.castShadow = true;
    body.add(torso);

    const head = new THREE.Group();
    head.position.set(0, 0.14, 0.22);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), fur);
    skull.scale.set(0.95, 0.92, 1.15);
    head.add(skull);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CapsuleGeometry(0.032, 0.2, 5, 8), fur);
      ear.position.set(side * 0.06, 0.2, -0.03);
      ear.rotation.set(-0.22, 0, side * -0.15);
      head.add(ear);
    }
    body.add(head);

    const tail = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), white);
    tail.position.set(0, 0.02, -0.28);
    body.add(tail);

    const legOffsets: Array<[number, number]> = [
      [-0.1, 0.12],
      [0.1, 0.12],
      [-0.12, -0.12],
      [0.12, -0.12],
    ];
    for (const [lx, lz] of legOffsets) {
      const leg = makeLeg(0.045, 0.035, 0.22, fur);
      leg.position.set(lx, -0.04, lz);
      body.add(leg);
      legs.push(leg);
    }

    root.add(body);
    return { root, body, head, legs, tail };
  }

  if (species === 'eagle') {
    const feather = new THREE.MeshStandardMaterial({ color: '#4c3829', roughness: 0.78 });
    const headWhite = new THREE.MeshStandardMaterial({ color: '#f3f1eb', roughness: 0.72 });
    const beakMat = new THREE.MeshStandardMaterial({ color: '#e5a92a', roughness: 0.45 });

    const body = new THREE.Group();
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.45, 8, 10), feather);
    torso.rotation.x = Math.PI / 2;
    body.add(torso);

    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 10), headWhite);
    head.position.set(0, 0.07, 0.34);
    body.add(head);

    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.16, 6), beakMat);
    beak.rotation.x = Math.PI / 2 + 0.25;
    beak.position.set(0, 0.04, 0.48);
    body.add(beak);

    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.42, 6), headWhite);
    tail.rotation.x = -Math.PI / 2;
    tail.scale.set(1.3, 1, 0.25);
    tail.position.set(0, 0.02, -0.45);
    body.add(tail);

    const wings: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const wingPivot = new THREE.Group();
      wingPivot.position.set(side * 0.14, 0.06, 0.06);
      const wingBlade = new THREE.Mesh(new THREE.SphereGeometry(0.55, 10, 8), feather);
      wingBlade.scale.set(1.65, 0.08, 0.52);
      wingBlade.position.set(side * 0.72, 0, -0.05);
      wingBlade.castShadow = true;
      wingPivot.add(wingBlade);
      body.add(wingPivot);
      wings.push(wingPivot);
    }

    root.add(body);
    return { root, body, head, legs, wings, tail };
  }

  if (species === 'boitata') {
    // Brazilian Folklore: Boitatá — Supernatural Fire Serpent protecting the forests & rivers at night
    const body = new THREE.Group();
    const segments: THREE.Object3D[] = [];
    const segCount = 11;

    for (let i = 0; i < segCount; i++) {
      const t = i / (segCount - 1);
      const radius = i === 0 ? 0.34 : Math.max(0.08, 0.31 * (1 - t * 0.72));
      const col = new THREE.Color('#2ef5d0').lerp(new THREE.Color('#ff8a24'), t * 0.75);
      const em = new THREE.Color('#18d9b8').lerp(new THREE.Color('#ff5500'), t * 0.85);
      const segMat = new THREE.MeshStandardMaterial({
        color: col,
        emissive: em,
        emissiveIntensity: 1.45,
        roughness: 0.25,
        transparent: true,
        opacity: 0.92,
      });

      const segGroup = new THREE.Group();
      const sphere = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 10), segMat);
      sphere.scale.set(1, 0.9, 1.35);
      segGroup.add(sphere);

      if (i === 0) {
        // Serpentine horned crest & blazing golden eyes
        const eyeMat = new THREE.MeshStandardMaterial({
          color: '#fff4a3',
          emissive: '#ffcf24',
          emissiveIntensity: 2.4,
        });
        for (const side of [-1, 1]) {
          const eye = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), eyeMat);
          eye.position.set(side * 0.2, 0.09, 0.24);
          segGroup.add(eye);
          const crest = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 6), segMat);
          crest.position.set(side * 0.16, 0.28, -0.05);
          crest.rotation.set(-0.55, 0, side * -0.35);
          segGroup.add(crest);
        }
      } else if (i % 2 === 1) {
        // Spectral dorsal flame fin
        const fin = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.45, radius * 1.45, 5), segMat);
        fin.position.set(0, radius * 1.05, 0);
        fin.rotation.x = -0.35;
        segGroup.add(fin);
      }

      segGroup.position.set(0, 1.25, -i * 0.52);
      body.add(segGroup);
      segments.push(segGroup);
    }

    const glowLight = new THREE.PointLight('#45ffd8', 2.8, 22, 1.5);
    glowLight.position.set(0, 1.6, 0);
    body.add(glowLight);

    root.add(body);
    return { root, body, legs, segments, glowLight };
  }

  // Brazilian Folklore: Curupira — Mystical Forest Guardian with flaming crimson-gold hair
  const body = new THREE.Group();
  const skinMat = new THREE.MeshStandardMaterial({ color: '#9c6848', roughness: 0.72 });
  const leafTunic = new THREE.MeshStandardMaterial({ color: '#2b6e3f', roughness: 0.8 });
  const flameHair = new THREE.MeshStandardMaterial({
    color: '#ff5e1f',
    emissive: '#ff3b0a',
    emissiveIntensity: 1.5,
    roughness: 0.3,
  });

  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.42, 8, 10), leafTunic);
  torso.position.y = 0.95;
  torso.castShadow = true;
  body.add(torso);

  const head = new THREE.Group();
  head.position.set(0, 1.44, 0);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.19, 12, 12), skinMat);
  head.add(skull);

  // Crown of living flame hair
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.34, 6), flameHair);
    tuft.position.set(Math.cos(a) * 0.11, 0.24, Math.sin(a) * 0.11);
    tuft.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
    head.add(tuft);
  }
  body.add(head);

  // Backwards-pointing folklore feet!
  for (const side of [-1, 1]) {
    const leg = makeLeg(0.068, 0.052, 0.62, skinMat);
    leg.position.set(side * 0.11, 0.62, 0);
    const foot = new THREE.Mesh(new THREE.SphereGeometry(0.075, 8, 8), skinMat);
    foot.scale.set(0.9, 0.6, 1.6);
    foot.position.set(0, -0.6, -0.07); // Backwards footprints to confuse hunters!
    leg.add(foot);
    body.add(leg);
    legs.push(leg);
  }

  const glowLight = new THREE.PointLight('#ff6a2b', 1.8, 14, 1.6);
  glowLight.position.set(0, 1.8, 0);
  body.add(glowLight);

  root.add(body);
  return { root, body, head, legs, glowLight };
}
