import * as THREE from 'three';
import { HERO_PPU } from '../character/HeroBillboardSprites';
import { HERO_STYLE, HumanoidRig } from '../character/HumanoidRig';
import { defaultAnimInput, HumanoidAnimator, type AnimInput } from '../character/HumanoidAnimator';
import { SkeletalBillboard } from '../character/SkeletalBillboard';

export const HERO_SHEET_CELL = 160; // 160x160 px @ 56 PPU = 2.86m x 2.86m (1x1 nativo, zero cortes em pulos/ataques/morte)

export const HERO_SHEET_PITCHES: readonly { deg: number; label: string }[] = [
  { deg: 85, label: 'Topo (+85°)' },
  { deg: 45, label: 'Alto (+45°)' },
  { deg: 20, label: 'Leve Alto (+20°)' },
  { deg: 0, label: 'Nível (0°)' },
  { deg: -35, label: 'Baixo (-35°)' },
];

export const HERO_SHEET_YAWS: readonly number[] = [0, 45, 90, 135, 180, 225, 270, 315];

interface HeroFrameSpec {
  anim: string;
  frame: number;
  build: (animator: HumanoidAnimator) => void;
}

function stepAnim(animator: HumanoidAnimator, input: AnimInput, steps: number, dt = 1 / 30) {
  for (let i = 0; i < steps; i++) animator.update(dt, input);
}

function makeFresh(rig: HumanoidRig): HumanoidAnimator {
  rig.root.position.set(0, 0, 0);
  rig.root.rotation.set(0, 0, 0);
  rig.body.position.set(0, rig.bodyPivotY, 0);
  rig.body.rotation.set(0, 0, 0);
  rig.body.scale.set(1, 1, 1);
  return new HumanoidAnimator(rig);
}

function buildHeroFrameSpecs(rig: HumanoidRig): HeroFrameSpec[] {
  const list: HeroFrameSpec[] = [];
  const pushCycle = (anim: string, count: number, configure: (idx: number, inp: AnimInput, animCtrl: HumanoidAnimator) => { warmup: number; stepDt: number }) => {
    for (let i = 0; i < count; i++) {
      list.push({
        anim,
        frame: i,
        build: () => {
          const ctrl = makeFresh(rig);
          const inp = defaultAnimInput();
          const { warmup, stepDt } = configure(i, inp, ctrl);
          stepAnim(ctrl, inp, warmup, stepDt);
        },
      });
    }
  };

  // 1. Parado relaxado (4 frames)
  pushCycle('idle', 4, (i, inp) => {
    inp.speed = 0; inp.ready = 0;
    return { warmup: 10 + i * 12, stepDt: 1 / 30 };
  });

  // 2. Guarda de combate / pronto (4 frames)
  pushCycle('ready', 4, (i, inp) => {
    inp.speed = 0; inp.ready = 1; inp.hasShieldUp = true;
    return { warmup: 16 + i * 10, stepDt: 1 / 30 };
  });

  // 3. Andar (6 frames)
  pushCycle('walk', 6, (i, inp, ctrl) => {
    inp.speed = 2.6; inp.runSpeed = 5.4; inp.walkSpeed = 2.6;
    ctrl.phase = (i / 6) * Math.PI * 2;
    return { warmup: 18, stepDt: 1 / 60 };
  });

  // 4. Correr (6 frames)
  pushCycle('run', 6, (i, inp, ctrl) => {
    inp.speed = 5.4; inp.runSpeed = 5.4;
    ctrl.phase = (i / 6) * Math.PI * 2;
    return { warmup: 18, stepDt: 1 / 60 };
  });

  // 5. Corrida rápida / Sprint (6 frames)
  pushCycle('sprint', 6, (i, inp, ctrl) => {
    inp.speed = 7.4; inp.runSpeed = 5.4; inp.sprinting = true;
    ctrl.phase = (i / 6) * Math.PI * 2;
    return { warmup: 18, stepDt: 1 / 60 };
  });

  // 6. Esgueirar andando (6 frames)
  pushCycle('sneak', 6, (i, inp, ctrl) => {
    inp.speed = 2.1; inp.runSpeed = 5.4; inp.sneak = true; inp.crouch = 1;
    ctrl.phase = (i / 6) * Math.PI * 2;
    return { warmup: 18, stepDt: 1 / 60 };
  });

  // 7. Agachado parado (2 frames)
  pushCycle('crouch', 2, (i, inp) => {
    inp.speed = 0; inp.sneak = true; inp.crouch = 1;
    return { warmup: 20 + i * 15, stepDt: 1 / 30 };
  });

  // 8. Pulo: subida -> ápice -> queda -> aterrissagem (4 frames)
  pushCycle('jump', 4, (i, inp, ctrl) => {
    if (i < 3) {
      inp.grounded = false;
      inp.vy = [6.5, 0.4, -7.2][i];
      inp.speed = 3.2;
      return { warmup: 14, stepDt: 1 / 30 };
    }
    inp.grounded = true; inp.vy = 0;
    ctrl.land(0.95);
    return { warmup: 3, stepDt: 1 / 30 };
  });

  // 9. Defesa com escudo + impacto (3 frames)
  pushCycle('guard', 3, (i, inp) => {
    inp.guard = 1; inp.hasShieldUp = true; inp.ready = 1;
    if (i === 2) { inp.action = 'guardHit'; inp.actionU = 0.35; inp.actionT = 0.1; }
    return { warmup: 14 + i * 4, stepDt: 1 / 30 };
  });

  // 10. Ataque corte horizontal (4 frames)
  pushCycle('attack_slash', 4, (i, inp) => {
    inp.action = 'attack'; inp.ready = 1; inp.attackSide = 1; inp.attackMotion = 1;
    inp.attackTwist = [-0.95, 0.15, 1.05, 0.45][i];
    inp.attackBody = [-0.8, 0.3, 1.0, 0.35][i];
    inp.actionU = [0.15, 0.48, 0.78, 0.95][i];
    return { warmup: 16, stepDt: 1 / 30 };
  });

  // 11. Ataque pesado de cima para baixo (4 frames)
  pushCycle('attack_overhead', 4, (i, inp) => {
    inp.action = 'attack'; inp.ready = 1; inp.attackOverhead = true; inp.attackMotion = 1;
    inp.attackTwist = [-0.35, -0.1, 0.45, 0.2][i];
    inp.attackBody = [-0.9, 0.2, 1.0, 0.4][i];
    inp.actionU = [0.15, 0.48, 0.78, 0.95][i];
    return { warmup: 16, stepDt: 1 / 30 };
  });

  // 12. Ataque giratório (4 frames)
  pushCycle('attack_spin', 4, (i, inp) => {
    inp.action = 'attack'; inp.ready = 1; inp.attackSpin = true; inp.attackMotion = 1;
    inp.spinYaw = (i / 4) * Math.PI * 2;
    inp.attackBody = 0.85;
    inp.actionU = (i + 0.5) / 4;
    return { warmup: 14, stepDt: 1 / 30 };
  });

  // 13. Carregando golpe (3 frames)
  pushCycle('charge', 3, (i, inp) => {
    inp.action = 'charge'; inp.ready = 1;
    inp.actionU = [0.25, 0.65, 1.0][i];
    inp.actionT = [0.2, 0.6, 1.1][i];
    return { warmup: 18, stepDt: 1 / 30 };
  });

  // 14. Arco mirando e puxando (3 frames)
  pushCycle('bow', 3, (i, inp) => {
    inp.action = 'bow'; inp.bowDraw = [0.2, 0.65, 1.0][i];
    inp.actionU = inp.bowDraw;
    return { warmup: 18, stepDt: 1 / 30 };
  });

  // 15. Esquiva / rolamento frontal (4 frames)
  pushCycle('dodge_roll', 4, (i, inp) => {
    inp.action = 'dodge'; inp.dodgeType = 'hopF';
    inp.actionU = [0.12, 0.38, 0.68, 0.90][i];
    inp.actionT = inp.actionU * 0.45;
    return { warmup: 14, stepDt: 1 / 30 };
  });

  // 16. Salto mortal para trás (4 frames)
  pushCycle('dodge_back', 4, (i, inp) => {
    inp.action = 'dodge'; inp.dodgeType = 'flip';
    inp.actionU = [0.12, 0.40, 0.70, 0.92][i];
    inp.actionT = inp.actionU * 0.48;
    return { warmup: 14, stepDt: 1 / 30 };
  });

  // 17. Escalando parede (4 frames)
  pushCycle('climb', 4, (i, inp) => {
    inp.action = 'climb'; inp.grounded = false;
    inp.climbPhase = (i / 4) * Math.PI * 2;
    inp.climbMove = 1; inp.climbDirY = 1;
    return { warmup: 18, stepDt: 1 / 30 };
  });

  // 18. Levando dano (2 frames)
  pushCycle('hurt', 2, (i, inp) => {
    inp.action = 'hurt'; inp.hurtZ = 1;
    inp.actionU = [0.25, 0.70][i];
    return { warmup: 12, stepDt: 1 / 30 };
  });

  // 19. Atordoado (3 frames)
  pushCycle('stagger', 3, (i, inp) => {
    inp.action = 'stagger';
    inp.actionU = [0.2, 0.55, 0.85][i];
    return { warmup: 14 + i * 6, stepDt: 1 / 30 };
  });

  // 20. Derrotado / caído (2 frames)
  pushCycle('dead', 2, (i, inp) => {
    inp.action = 'dead';
    inp.actionU = [0.45, 1.0][i];
    inp.actionT = [0.35, 1.2][i];
    return { warmup: 18 + i * 10, stepDt: 1 / 30 };
  });

  return list;
}

export async function exportHeroFullSpritesheet() {
  const cell = HERO_SHEET_CELL;
  const halfM = cell / (2 * HERO_PPU); // exato 1.0m -> 1 texel = 1 pixel na tela!

  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(cell, cell, false);
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-halfM, halfM, halfM, -halfM, 0.1, 30);

  const rig = new HumanoidRig(HERO_STYLE);
  const viewport = { value: new THREE.Vector2(cell, cell) };
  const billboard = new SkeletalBillboard(rig, viewport);
  scene.add(rig.root);
  scene.add(billboard.root);

  const frames = buildHeroFrameSpecs(rig);
  const cols = HERO_SHEET_PITCHES.length * HERO_SHEET_YAWS.length; // 5 * 8 = 40
  const rows = frames.length; // 74
  const sheetW = cols * cell;
  const sheetH = rows * cell;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = sheetW;
  outCanvas.height = sheetH;
  const ctx2d = outCanvas.getContext('2d')!;
  ctx2d.imageSmoothingEnabled = false;

  const target = new THREE.Vector3(0, 0.90, 0);
  const dist = 6.0;
  const dummyCtrl = new HumanoidAnimator(rig);

  for (let r = 0; r < rows; r++) {
    frames[r].build(dummyCtrl);
    rig.root.updateMatrixWorld(true);

    for (let pi = 0; pi < HERO_SHEET_PITCHES.length; pi++) {
      const pitchRad = THREE.MathUtils.degToRad(HERO_SHEET_PITCHES[pi].deg);
      const cp = Math.cos(pitchRad);
      const sp = Math.sin(pitchRad);

      for (let yi = 0; yi < HERO_SHEET_YAWS.length; yi++) {
        const yawRad = THREE.MathUtils.degToRad(HERO_SHEET_YAWS[yi]);
        camera.position.set(
          target.x + Math.sin(yawRad) * cp * dist,
          target.y + sp * dist,
          target.z + Math.cos(yawRad) * cp * dist,
        );
        camera.up.set(0, 1, 0);
        camera.lookAt(target);
        camera.updateMatrixWorld(true);

        billboard.update(camera);
        renderer.clear();
        renderer.render(scene, camera);

        const col = pi * HERO_SHEET_YAWS.length + yi;
        ctx2d.drawImage(renderer.domElement, col * cell, r * cell);
      }
    }
  }

  billboard.dispose();
  renderer.dispose();

  const blob = await new Promise<Blob>((resolve, reject) => {
    outCanvas.toBlob(b => (b ? resolve(b) : reject(new Error('Falha ao gerar PNG'))), 'image/png');
  });

  const layoutLines = [
    `Heroi_Todas_Animacoes_Todos_Angulos.png — Escala 1x1 nativa (${HERO_PPU} PPU)`,
    `Dimensao total: ${sheetW}x${sheetH} px`,
    `Grade uniforme: ${cols} colunas x ${rows} linhas | Celula: ${cell}x${cell} px`,
    '',
    'COLUNAS (0..39 = 5 alturas x 8 direcoes horizontais [0, 45, 90, 135, 180, 225, 270, 315 deg]):',
    ...HERO_SHEET_PITCHES.map((p, i) => `  Cols ${String(i * 8).padStart(2, ' ')}..${String(i * 8 + 7).padStart(2, ' ')}: ${p.label}`),
    '',
    `LINHAS (0..${rows - 1} = todas as 20 animacoes do heroi):`,
    ...frames.map((f, i) => `  ${String(i).padStart(2, '0')}: ${f.anim}_${f.frame}`),
    '',
  ];

  return {
    blob,
    layoutText: layoutLines.join('\n'),
    width: sheetW,
    height: sheetH,
    frames: rows,
    angles: cols,
  };
}
