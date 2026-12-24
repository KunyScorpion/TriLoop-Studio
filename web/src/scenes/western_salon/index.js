import layout from './layout.json';
import { buildRoomShell } from './parts/room_shell.js';
import {
  buildPersianRug,
  buildSofa3Seater,
  buildSofa2Seater,
  buildCoffeeTable,
  buildFireplace,
  buildConsoleTable,
  buildAntiqueChest,
  buildSideTable,
} from './parts/furniture.js';
import {
  buildChandelier,
  buildTableLamp,
  buildWallSconce,
  buildArchedMirror,
  buildFloralBouquetVase,
  buildPottedPlant,
  buildCornerPlantStand,
  buildBookStack,
  buildTeaSet,
  buildAntiqueGlobe,
  buildMantelClock,
  buildSceneLights,
} from './parts/lighting_decor.js';

export const sceneMeta = {
  id: 'western_salon',
  name: '洋館の夜の応接サロン (Western Salon)',
  category: 'environment',
  description: '洋館の夜の応接サロン（layout.json 駆動・2Fバルコニー＆階段室付）',
};

export const defaultParams = {
  hideCeiling: true,
  cutawaySouthWall: false,
  nightMode: false,
  showProps: true,
};

export const cameraPresets = {
  main: {
    label: 'MAIN',
    pos: [...layout.cameraPresets.main.pos],
    target: [...layout.cameraPresets.main.target],
    fov: layout.cameraPresets.main.fov,
  },
  diagonal: {
    label: 'DIAGONAL',
    pos: [...layout.cameraPresets.diagonal.pos],
    target: [...layout.cameraPresets.diagonal.target],
    fov: layout.cameraPresets.diagonal.fov,
  },
  farside: {
    label: 'FARSIDE',
    pos: [...layout.cameraPresets.farside.pos],
    target: [...layout.cameraPresets.farside.target],
    fov: layout.cameraPresets.farside.fov,
  },
};

export function buildModel(params = {}, H) {
  const p = { ...defaultParams, ...params };
  const root = H.group('WesternSalon');

  // 1. 建築シェル（床・壁・モールディング・2Fバルコニー・階段・ドア・格天井）
  const roomShell = buildRoomShell(layout, p, H);
  root.add(roomShell);

  if (!p.showProps) {
    return root;
  }

  // 2. 家具グループ（個別サブグループに ignoreInternalOverlap、グループ自体は干渉検知有効）
  const furnitureGroup = H.group('FurnitureGroup');
  // 3. 照明・鏡・燭台・コーナー植物グループ（plant_stand_se 接地で minY = 0.000）
  const lightingDecorGroup = H.group('LightingDecorGroup');

  for (const pl of layout.placements) {
    // 建築シェル側で既に配置済みの項目はスキップ
    if (
      pl.type.startsWith('door_') ||
      pl.type === 'staircase_switchback' ||
      pl.type === 'balcony_railing'
    ) {
      continue;
    }

    let obj = null;
    let targetGroup = furnitureGroup;

    switch (pl.type) {
      case 'persian_rug': {
        obj = buildPersianRug(H, layout.architecturalProps.persian_rug.size);
        break;
      }
      case 'sofa_3seater': {
        obj = buildSofa3Seater(H);
        obj.name = pl.id;
        break;
      }
      case 'sofa_2seater': {
        obj = buildSofa2Seater(H);
        obj.name = pl.id;
        break;
      }
      case 'coffee_table': {
        const { group, topSurface } = buildCoffeeTable(H);
        group.name = pl.id;

        // 卓上小物（すべて H.placeOn で天板厳密接地）
        const vase = buildFloralBouquetVase(H, { name: 'CoffeeTable_Bouquet', scale: 1.15 });
        vase.position.set(0, 0, 0);
        H.placeOn(vase, topSurface, 0);
        group.add(vase);

        const books = buildBookStack(H, {
          name: 'CoffeeTable_Books',
          colors: [0x3d5c3a, 0x6c2f29],
        });
        books.position.set(0.42, 0, 0.14);
        books.rotation.y = 0.35;
        H.placeOn(books, topSurface, 0);
        group.add(books);

        const tea = buildTeaSet(H, { name: 'CoffeeTable_TeaSet' });
        tea.position.set(-0.42, 0, -0.06);
        H.placeOn(tea, topSurface, 0);
        group.add(tea);

        obj = group;
        break;
      }
      case 'fireplace': {
        const { group, topSurface } = buildFireplace(H, { nightMode: p.nightMode });
        group.name = pl.id;

        const globeL = buildAntiqueGlobe(H, { name: 'Fireplace_Globe_L' });
        globeL.scale.setScalar(0.86);
        globeL.position.set(-0.56, 0, 0.0);
        H.placeOn(globeL, topSurface, 0);
        group.add(globeL);

        const globeR = buildAntiqueGlobe(H, { name: 'Fireplace_Globe_R' });
        globeR.scale.setScalar(0.86);
        globeR.position.set(0.56, 0, 0.0);
        H.placeOn(globeR, topSurface, 0);
        group.add(globeR);

        const mantelFlower = buildFloralBouquetVase(H, {
          name: 'Fireplace_CenterFlowers',
          scale: 0.48,
          whiteOnly: true,
        });
        mantelFlower.position.set(0, 0, 0.08);
        H.placeOn(mantelFlower, topSurface, 0);
        group.add(mantelFlower);

        obj = group;
        break;
      }
      case 'side_table_lamp': {
        const { group, topSurface } = buildSideTable(H, pl.id);

        const lamp = buildTableLamp(H, { name: `${pl.id}_Lamp`, nightMode: p.nightMode });
        lamp.position.set(0, 0, 0);
        H.placeOn(lamp, topSurface, 0);
        group.add(lamp);

        const cup = buildTeaSet(H, { name: `${pl.id}_Cup`, cupOnly: true });
        cup.position.set(0.16, 0, 0.08);
        H.placeOn(cup, topSurface, 0);
        group.add(cup);

        obj = group;
        break;
      }
      case 'console_table': {
        const { group, topSurface } = buildConsoleTable(H, { name: pl.id });

        if (pl.variant === 'three_potted_plants') {
          const pL = buildPottedPlant(H, { name: `${pl.id}_Plant_L`, potColor: 0xb2c0c4 });
          pL.position.set(-0.46, 0, 0.09);
          H.placeOn(pL, topSurface, 0);
          group.add(pL);

          const pC = buildPottedPlant(H, {
            name: `${pl.id}_Plant_C`,
            potColor: 0xd0d4ce,
            whiteBlossoms: true,
          });
          pC.scale.setScalar(0.92);
          pC.position.set(0, 0, 0.09);
          H.placeOn(pC, topSurface, 0);
          group.add(pC);

          const pR = buildPottedPlant(H, { name: `${pl.id}_Plant_R`, potColor: 0xb8c2c0 });
          pR.position.set(0.46, 0, 0.09);
          H.placeOn(pR, topSurface, 0);
          group.add(pR);
        } else if (pl.variant === 'mantel_clock') {
          const clock = buildMantelClock(H);
          clock.position.set(0, 0, 0.0);
          H.placeOn(clock, topSurface, 0);
          group.add(clock);
        }

        obj = group;
        break;
      }
      case 'antique_chest': {
        const { group, topSurface } = buildAntiqueChest(H, {
          name: pl.id,
          variant: pl.variant,
        });

        if (pl.variant === 'north_sideboard') {
          const vase = buildFloralBouquetVase(H, {
            name: `${pl.id}_Vase`,
            scale: 0.5,
            whiteOnly: true,
          });
          vase.position.set(-0.24, 0, 0.1);
          H.placeOn(vase, topSurface, 0);
          group.add(vase);

          const tea = buildTeaSet(H, { name: `${pl.id}_SilverSet` });
          tea.position.set(0.18, 0, 0.06);
          H.placeOn(tea, topSurface, 0);
          group.add(tea);

          const books = buildBookStack(H, {
            name: `${pl.id}_Books`,
            colors: [0x6c2f29, 0x3b352e],
          });
          books.position.set(0.36, 0, -0.02);
          H.placeOn(books, topSurface, 0);
          group.add(books);
        } else {
          const globe = buildAntiqueGlobe(H, { name: `${pl.id}_Globe` });
          globe.scale.setScalar(0.82);
          globe.position.set(-0.28, 0, 0.06);
          H.placeOn(globe, topSurface, 0);
          group.add(globe);

          const flower = buildFloralBouquetVase(H, { name: `${pl.id}_Flowers`, scale: 0.48 });
          flower.position.set(0.28, 0, 0.1);
          H.placeOn(flower, topSurface, 0);
          group.add(flower);

          const books = buildBookStack(H, {
            name: `${pl.id}_Books`,
            colors: [0x3d5c3a, 0x6c2f29],
          });
          books.position.set(0, 0, 0.06);
          H.placeOn(books, topSurface, 0);
          group.add(books);
        }

        obj = group;
        break;
      }
      case 'chandelier': {
        obj = buildChandelier(H, { nightMode: p.nightMode });
        obj.name = pl.id;
        targetGroup = lightingDecorGroup;
        break;
      }
      case 'arched_mirror': {
        obj = buildArchedMirror(H, { name: pl.id });
        targetGroup = lightingDecorGroup;
        break;
      }
      case 'wall_sconce': {
        obj = buildWallSconce(H, { name: pl.id, nightMode: p.nightMode });
        if (pl.id.startsWith('sconce_south_') && p.cutawaySouthWall) {
          obj.visible = false;
        }
        targetGroup = lightingDecorGroup;
        break;
      }
      case 'potted_plant_stand': {
        obj = buildCornerPlantStand(H);
        obj.name = pl.id;
        targetGroup = lightingDecorGroup;
        break;
      }
      default:
        continue;
    }

    if (!obj) continue;

    obj.position.set(pl.pos[0], pl.pos[1], pl.pos[2]);
    obj.rotation.y = pl.rotY || 0;
    if (Array.isArray(pl.scale)) {
      obj.scale.set(pl.scale[0], pl.scale[1], pl.scale[2]);
    }
    if (pl.grounded) {
      H.groundTo(obj, 0);
    }
    targetGroup.add(obj);
  }

  // シーン内照明
  lightingDecorGroup.add(buildSceneLights(layout, p.nightMode));

  root.add(furnitureGroup);
  root.add(lightingDecorGroup);

  return root;
}
