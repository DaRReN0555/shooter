import * as pc from "playcanvas";

import particlesURL from "../public/explode3.png?url";

export const particleAsset = new pc.Asset("particleTexture", "texture", {
    url: particlesURL
});

const MUZZLE_LOCAL_POS = { x: 0, y: 0.04, z: -0.95 };

const MUZZLE_NUM = 4;
const MUZZLE_LIFETIME = 0.12;
const MUZZLE_INITIAL_VEL = 0.5;
const MUZZLE_EMITTER_RADIUS = 0.025;
const MUZZLE_INTENSITY = 2.0;

const MUZZLE_TILES_X = 8;
const MUZZLE_TILES_Y = 8;
const MUZZLE_NUM_FRAMES = 64;
const MUZZLE_ANIM_SPEED = 1;
const MUZZLE_SCALE_START = 0.1;
const MUZZLE_SCALE_END = 0.05;

let muzzleFlash: pc.Entity | null = null;

export function initMuzzleFlash(akEntity: pc.Entity, colorMap: pc.Texture | null) {
    const ent = new pc.Entity('muzzleFlash');
    ent.addComponent('particlesystem', {
        numParticles: MUZZLE_NUM,
        lifetime: MUZZLE_LIFETIME,
        rate: 0.001,
        rate2: 0.005,
        startAngle: 0,
        startAngle2: 360,
        initialVelocity: MUZZLE_INITIAL_VEL,
        emitterShape: pc.EMITTERSHAPE_SPHERE,
        emitterRadius: MUZZLE_EMITTER_RADIUS,
        blendType: pc.BLEND_ADDITIVE,
        loop: false,
        autoPlay: false,
        intensity: MUZZLE_INTENSITY,
        scaleGraph: new pc.Curve([0, MUZZLE_SCALE_START, 1, MUZZLE_SCALE_END]),
        alphaGraph: new pc.Curve(
            [   0, 0, 
                0.85, 1, 
                1, 0
            ]),
        colorGraph: new pc.CurveSet([
            [0, 1, 1, 1],
            [0, 1, 1, 1],
            [0, 1, 1, 1],
        ]),
        animTilesX: MUZZLE_TILES_X,
        animTilesY: MUZZLE_TILES_Y,
        animNumFrames: MUZZLE_NUM_FRAMES,
        animSpeed: MUZZLE_ANIM_SPEED,
        animLoop: false,
        colorMap: colorMap as any,
    });
    akEntity.addChild(ent);
    ent.setLocalPosition(MUZZLE_LOCAL_POS.x, MUZZLE_LOCAL_POS.y, MUZZLE_LOCAL_POS.z + 2);
    muzzleFlash = ent;
}

export function playMuzzleFlash() {
    if (!muzzleFlash) return;
    const ps = muzzleFlash.particlesystem;
    if (!ps) return;
    ps.reset();
    ps.play();
}
