import * as pc from "playcanvas";
import { app } from "./world.ts";

import holeURL from "../public/hole.png?url";
import smokeURL from "../public/smoke.png?url";
import smokeNormalURL from "../public/particleNormal8x8.png?url";
import debrisURL from "../public/debris4.png?url";
import debrisNormalURL from "../public/debrisNormal.png?url";

const DECAL_SIZE = 0.15;
const DECAL_NORMAL_OFFSET = 0.005;
const MAX_DECALS = 80;
const RANDOM_ROTATION = true;

const SMOKE_TILES = 8;
const SMOKE_FRAMES = 64;
const SMOKE_LIFETIME = 1.2;
const SMOKE_NUM = 5;
const SMOKE_INITIAL_VEL = 0.4;
const SMOKE_EMITTER_RADIUS = 0.025;
const SMOKE_SCALE_START = 0.04;
const SMOKE_SCALE_END = 0.22;

const DEBRIS_LIFETIME = 0.7;
const DEBRIS_NUM = 8;
const DEBRIS_INITIAL_VEL = 1.6;
const DEBRIS_EMITTER_RADIUS = 0.015;
const DEBRIS_SCALE_START = 0.025;
const DEBRIS_SCALE_END = 0.015;
const DEBRIS_GRAVITY = -6;
const DEBRIS_NORMAL_BOOST = 1.8;

const FX_LIFETIME = Math.max(SMOKE_LIFETIME, DEBRIS_LIFETIME) + 0.3;

export const holeAsset = new pc.Asset("holeTexture", "texture", { url: holeURL });
export const smokeAsset = new pc.Asset("smokeTexture", "texture", { url: smokeURL });
export const smokeNormalAsset = new pc.Asset("smokeNormalTexture", "texture", { url: smokeNormalURL });
export const debrisAsset = new pc.Asset("debrisTexture", "texture", { url: debrisURL });
export const debrisNormalAsset = new pc.Asset("debrisNormalTexture", "texture", { url: debrisNormalURL });

let _holeTex: pc.Texture | null = null;
let _smokeTex: pc.Texture | null = null;
let _smokeNormalTex: pc.Texture | null = null;
let _debrisTex: pc.Texture | null = null;
let _debrisNormalTex: pc.Texture | null = null;

holeAsset.ready((a) => { _holeTex = a.resource as pc.Texture; });
smokeAsset.ready((a) => { _smokeTex = a.resource as pc.Texture; });
smokeNormalAsset.ready((a) => { _smokeNormalTex = a.resource as pc.Texture; });
debrisAsset.ready((a) => { _debrisTex = a.resource as pc.Texture; });
debrisNormalAsset.ready((a) => { _debrisNormalTex = a.resource as pc.Texture; });

type FxEntity = { entity: pc.Entity; age: number };
const _fxEntities: FxEntity[] = [];

let _decalMesh: pc.Mesh | null = null;
const _decals: pc.Entity[] = [];

function getDecalMesh(): pc.Mesh {
    if (_decalMesh) return _decalMesh;
    const positions = [-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0];
    const normals = [0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1];
    const uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    const indices = [0, 1, 2, 0, 2, 3];
    const mesh = new pc.Mesh(app.graphicsDevice);
    mesh.setPositions(positions);
    mesh.setNormals(normals);
    mesh.setUvs(0, uvs);
    mesh.setIndices(indices);
    mesh.update();
    _decalMesh = mesh;
    return mesh;
}

function makeDecalMaterial(tex: pc.Texture): pc.StandardMaterial {
    const mat = new pc.StandardMaterial();
    mat.diffuse.set(0, 0, 0);
    mat.specular.set(0, 0, 0);
    mat.metalness = 0;
    mat.gloss = 0;
    mat.emissive.set(1, 1, 1);
    mat.emissiveMap = tex;
    mat.opacityMap = tex;
    mat.opacityMapChannel = "a";
    mat.blendType = pc.BLEND_NORMAL;
    mat.depthWrite = false;
    mat.cull = pc.CULLFACE_NONE;
    mat.update();
    return mat;
}

function spawnSmoke(parent: pc.Entity): void {
    if (!_smokeTex) return;
    const ent = new pc.Entity("smokeFx");
    ent.addComponent("particlesystem", {
        numParticles: SMOKE_NUM,
        lifetime: SMOKE_LIFETIME,
        rate: 0.001,
        rate2: 0.005,
        startAngle: 0,
        startAngle2: 360,
        initialVelocity: SMOKE_INITIAL_VEL,
        emitterShape: pc.EMITTERSHAPE_SPHERE,
        emitterRadius: SMOKE_EMITTER_RADIUS,
        blendType: pc.BLEND_NORMAL,
        loop: false,
        autoPlay: true,
        lighting: true,
        halfLambert: true,
        depthWrite: false,
        scaleGraph: new pc.Curve([0, SMOKE_SCALE_START, 1, SMOKE_SCALE_END]),
        alphaGraph: new pc.Curve([0, 0, 0.2, 0.55, 1, 0]),
        colorGraph: new pc.CurveSet([
            [0, 0.55, 1, 0.5],
            [0, 0.55, 1, 0.5],
            [0, 0.55, 1, 0.5],
        ]),
        localVelocityGraph: new pc.CurveSet([
            [0, 0, 1, 0],
            [0, 0, 1, 0],
            [0, 0.4, 1, 0.2],
        ]),
        animTilesX: SMOKE_TILES,
        animTilesY: SMOKE_TILES,
        animNumFrames: SMOKE_FRAMES,
        animSpeed: 1,
        animLoop: false,
        colorMap: _smokeTex as any,
        normalMap: _smokeNormalTex as any,
    });
    parent.addChild(ent);
}

function spawnDebris(parent: pc.Entity): void {
    if (!_debrisTex) return;
    const ent = new pc.Entity("debrisFx");
    ent.addComponent("particlesystem", {
        numParticles: DEBRIS_NUM,
        lifetime: DEBRIS_LIFETIME,
        rate: 0.001,
        rate2: 0.005,
        startAngle: 0,
        startAngle2: 360,
        initialVelocity: DEBRIS_INITIAL_VEL,
        emitterShape: pc.EMITTERSHAPE_SPHERE,
        emitterRadius: DEBRIS_EMITTER_RADIUS,
        blendType: pc.BLEND_NORMAL,
        loop: false,
        autoPlay: true,
        lighting: true,
        halfLambert: true,
        depthWrite: false,
        scaleGraph: new pc.Curve([0, DEBRIS_SCALE_START, 1, DEBRIS_SCALE_END]),
        alphaGraph: new pc.Curve([0, 1, 0.85, 1, 1, 0]),
        colorGraph: new pc.CurveSet([
            [0, 0.7],
            [0, 0.65],
            [0, 0.6],
        ]),
        localVelocityGraph: new pc.CurveSet([
            [0, 0, 1, 0],
            [0, 0, 1, 0],
            [0, DEBRIS_NORMAL_BOOST, 1, 0],
        ]),
        velocityGraph: new pc.CurveSet([
            [0, 0, 1, 0],
            [0, 0, 1, DEBRIS_GRAVITY],
            [0, 0, 1, 0],
        ]),
        colorMap: _debrisTex as any,
        normalMap: _debrisNormalTex as any,
    });
    parent.addChild(ent);
}

function spawnImpactFx(position: pc.Vec3, normal: pc.Vec3): void {
    if (!_smokeTex && !_debrisTex) return;

    const ent = new pc.Entity("impactFx");
    ent.setPosition(
        position.x + normal.x * 0.01,
        position.y + normal.y * 0.01,
        position.z + normal.z * 0.01
    );
    ent.lookAt(
        position.x - normal.x,
        position.y - normal.y,
        position.z - normal.z
    );

    spawnSmoke(ent);
    spawnDebris(ent);

    app.root.addChild(ent);
    _fxEntities.push({ entity: ent, age: 0 });
}

export function spawnImpactDecal(position: pc.Vec3, normal: pc.Vec3): void {
    spawnImpactFx(position, normal);

    if (!_holeTex) return;

    const mesh = getDecalMesh();
    const mat = makeDecalMaterial(_holeTex);
    const mi = new pc.MeshInstance(mesh, mat);

    const ent = new pc.Entity("impactDecal");
    ent.addComponent("render", { meshInstances: [mi] });

    ent.setPosition(
        position.x + normal.x * DECAL_NORMAL_OFFSET,
        position.y + normal.y * DECAL_NORMAL_OFFSET,
        position.z + normal.z * DECAL_NORMAL_OFFSET
    );

    ent.lookAt(
        position.x - normal.x,
        position.y - normal.y,
        position.z - normal.z
    );

    if (RANDOM_ROTATION) {
        ent.rotateLocal(0, 0, Math.random() * 360);
    }

    ent.setLocalScale(DECAL_SIZE, DECAL_SIZE, DECAL_SIZE);

    app.root.addChild(ent);

    _decals.push(ent);
    while (_decals.length > MAX_DECALS) {
        const old = _decals.shift();
        old?.destroy();
    }
}

export function updateImpacts(deltaTime: number): void {
    for (let i = _fxEntities.length - 1; i >= 0; i--) {
        const fx = _fxEntities[i];
        fx.age += deltaTime;
        if (fx.age >= FX_LIFETIME) {
            fx.entity.destroy();
            _fxEntities.splice(i, 1);
        }
    }
}
