import * as pc from "playcanvas";
import { app } from "./world.ts";
import { AKEntity, playerEntity } from "./main.ts";
import { spawnImpactDecal } from "./impacts.ts";

const MAX_RAY_DIST = 200;
const MAX_RICOCHETS = 3;
const RICO_GRAZING_THRESHOLD = 0.45;
const RICO_MAX_CHANCE = 0.75;

const MUZZLE_LOCAL_POS = new pc.Vec3(0, 0.04, 1.05);

const _muzzleWorld = new pc.Vec3();
const _aimDir = new pc.Vec3();
const _hitPoint = new pc.Vec3();
const _hitNormal = new pc.Vec3();

function getMuzzleWorld(out: pc.Vec3): void {
    if (!AKEntity) {
        out.set(0, 0, 0);
        return;
    }
    AKEntity.getRotation().transformVector(MUZZLE_LOCAL_POS, out);
    out.add(AKEntity.getPosition());
}

function isExcluded(node: pc.GraphNode | null): boolean {
    let p = node;
    while (p) {
        if (p === playerEntity || p === AKEntity) return true;
        if (p.name === "impactDecal") return true;
        p = p.parent;
    }
    return false;
}

type RayHit = { t: number; nx: number; ny: number; nz: number };
const _tmpHit: RayHit = { t: 0, nx: 0, ny: 0, nz: 0 };
const _bestHit: RayHit = { t: 0, nx: 0, ny: 0, nz: 0 };

function rayAABB(
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    mnx: number, mny: number, mnz: number,
    mxx: number, mxy: number, mxz: number,
    skipNear: number,
    out: RayHit
): boolean {
    let tMin = -Infinity;
    let tMax = Infinity;
    let nAxis = -1;
    let nSign = 0;

    if (Math.abs(dx) > 1e-8) {
        let t1 = (mnx - ox) / dx;
        let t2 = (mxx - ox) / dx;
        let s = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
        if (t1 > tMin) { tMin = t1; nAxis = 0; nSign = s; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
    } else if (ox < mnx || ox > mxx) return false;

    if (Math.abs(dy) > 1e-8) {
        let t1 = (mny - oy) / dy;
        let t2 = (mxy - oy) / dy;
        let s = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
        if (t1 > tMin) { tMin = t1; nAxis = 1; nSign = s; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
    } else if (oy < mny || oy > mxy) return false;

    if (Math.abs(dz) > 1e-8) {
        let t1 = (mnz - oz) / dz;
        let t2 = (mxz - oz) / dz;
        let s = -1;
        if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; s = 1; }
        if (t1 > tMin) { tMin = t1; nAxis = 2; nSign = s; }
        if (t2 < tMax) tMax = t2;
        if (tMin > tMax) return false;
    } else if (oz < mnz || oz > mxz) return false;

    if (tMin < skipNear) return false;
    if (tMin >= MAX_RAY_DIST) return false;

    out.t = tMin;
    out.nx = nAxis === 0 ? nSign : 0;
    out.ny = nAxis === 1 ? nSign : 0;
    out.nz = nAxis === 2 ? nSign : 0;
    return true;
}

function castRay(
    ox: number, oy: number, oz: number,
    dx: number, dy: number, dz: number,
    skipNear: number,
    hitOut: pc.Vec3,
    normalOut: pc.Vec3
): number {
    let bestT = MAX_RAY_DIST;
    let hit = false;

    const tryMeshInstances = (entity: pc.GraphNode, meshInstances: any[]) => {
        if (isExcluded(entity)) return;
        for (const mi of meshInstances) {
            const aabb = mi?.aabb;
            if (!aabb) continue;
            const mn = aabb.getMin();
            const mx = aabb.getMax();
            if (rayAABB(
                ox, oy, oz, dx, dy, dz,
                mn.x, mn.y, mn.z, mx.x, mx.y, mx.z,
                skipNear, _tmpHit
            ) && _tmpHit.t < bestT) {
                bestT = _tmpHit.t;
                _bestHit.t = _tmpHit.t;
                _bestHit.nx = _tmpHit.nx;
                _bestHit.ny = _tmpHit.ny;
                _bestHit.nz = _tmpHit.nz;
                hit = true;
            }
        }
    };

    const renders = app.root.findComponents("render") as any[];
    for (const r of renders) {
        tryMeshInstances(r.entity, r.meshInstances || []);
    }
    const models = app.root.findComponents("model") as any[];
    for (const m of models) {
        const mis = m.model?.meshInstances || [];
        tryMeshInstances(m.entity, mis);
    }

    if (!hit) return -1;
    hitOut.set(ox + dx * bestT, oy + dy * bestT, oz + dz * bestT);
    normalOut.set(_bestHit.nx, _bestHit.ny, _bestHit.nz);
    return bestT;
}

export function fireBullet(): void {
    if (!AKEntity) return;

    getMuzzleWorld(_muzzleWorld);
    _aimDir.copy(AKEntity.forward).mulScalar(-1);

    let ox = _muzzleWorld.x, oy = _muzzleWorld.y, oz = _muzzleWorld.z;
    let dx = _aimDir.x, dy = _aimDir.y, dz = _aimDir.z;

    for (let bounce = 0; bounce <= MAX_RICOCHETS; bounce++) {
        const skipNear = bounce === 0 ? 0 : 0.001;
        const t = castRay(ox, oy, oz, dx, dy, dz, skipNear, _hitPoint, _hitNormal);

        if (t < 0) break;

        spawnImpactDecal(_hitPoint, _hitNormal);

        const cosA = Math.abs(dx * _hitNormal.x + dy * _hitNormal.y + dz * _hitNormal.z);
        let chance = 0;
        if (cosA < RICO_GRAZING_THRESHOLD) {
            chance = RICO_MAX_CHANCE * (1 - cosA / RICO_GRAZING_THRESHOLD);
        }

        if (Math.random() > chance) break;

        const dotDN = dx * _hitNormal.x + dy * _hitNormal.y + dz * _hitNormal.z;
        dx = dx - 2 * dotDN * _hitNormal.x;
        dy = dy - 2 * dotDN * _hitNormal.y;
        dz = dz - 2 * dotDN * _hitNormal.z;

        ox = _hitPoint.x;
        oy = _hitPoint.y;
        oz = _hitPoint.z;
    }
}
