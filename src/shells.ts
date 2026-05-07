import * as pc from "playcanvas";
import { app } from "./world.ts";

let shellTemplate: any = null;

export function setShellTemplate(template: any) {
    shellTemplate = template;
}

const FLOOR_Y = 0.005;
const GRAVITY = -9.8;

const SHELL_SCALE = 1.0;
const SHELL_LIFETIME = 3.0;
const SHELL_FADE_TIME = 0.6;

const SHELL_EJECT_SPEED = 2.2;
const SHELL_EJECT_SPEED_RAND = 0.8;
const SHELL_EJECT_UP = 1.6;
const SHELL_EJECT_UP_RAND = 0.6;
const SHELL_EJECT_FWD_RAND = 0.4;
const SHELL_EJECT_SPREAD = 0.4;
const SHELL_SPIN_RAND = 1500;

const SHELL_AIR_DRAG = 0.6;
const SHELL_BOUNCE_RESTITUTION = 0.28;
const SHELL_BOUNCE_PLANAR_DAMP = 0.55;
const SHELL_SETTLE_VEL = 0.35;
const SHELL_FLOOR_FRICTION = 4.5;
const SHELL_REST_SPEED = 0.04;
const SHELL_ROLL_RATE_DEG = 600;
const SHELL_BOUNCE_SPIN_DAMP = 0.4;

type Shell = {
    entity: pc.Entity;
    vel: pc.Vec3;
    angVel: pc.Vec3;
    age: number;
    settled: boolean;
    materials: pc.StandardMaterial[];
};

const shells: Shell[] = [];

const _tmpRollAxis = new pc.Vec3();
const _tmpAxisRot = new pc.Quat();
const _tmpNewRot = new pc.Quat();

export function spawnShell(worldPos: pc.Vec3, ejectRight: pc.Vec3, ejectForward: pc.Vec3, weaponRot: pc.Quat, inheritVel?: pc.Vec3) {
    if (!shellTemplate) return;
    const ent = shellTemplate.instantiateRenderEntity() as pc.Entity;
    app.root.addChild(ent);
    ent.setPosition(worldPos);
    ent.setRotation(weaponRot);
    ent.setLocalScale(SHELL_SCALE, SHELL_SCALE, SHELL_SCALE);

    const rand = () => Math.random() * 2 - 1;
    const sideSpeed  = SHELL_EJECT_SPEED + Math.random() * SHELL_EJECT_SPEED_RAND;
    const upSpeed    = SHELL_EJECT_UP + Math.random() * SHELL_EJECT_UP_RAND;
    const fwdSpeed   = rand() * SHELL_EJECT_FWD_RAND;
    const sidewaysJitter = rand() * SHELL_EJECT_SPREAD;

    const vel = new pc.Vec3(
        ejectRight.x * sideSpeed + ejectForward.x * fwdSpeed + ejectRight.z * sidewaysJitter,
        ejectRight.y * sideSpeed + upSpeed,
        ejectRight.z * sideSpeed + ejectForward.z * fwdSpeed - ejectRight.x * sidewaysJitter
    );

    if (inheritVel) {
        vel.x += inheritVel.x;
        vel.y += inheritVel.y;
        vel.z += inheritVel.z;
    }

    const angVel = new pc.Vec3(
        rand() * SHELL_SPIN_RAND,
        rand() * SHELL_SPIN_RAND,
        rand() * SHELL_SPIN_RAND
    );

    const materials: pc.StandardMaterial[] = [];
    const renders = ent.findComponents('render') as pc.RenderComponent[];
    for (const r of renders) {
        if (!r.meshInstances) continue;
        for (const mi of r.meshInstances) {
            const src = mi.material as pc.StandardMaterial | null;
            if (!src) continue;
            const m = src.clone();
            m.blendType = pc.BLEND_NORMAL;
            m.opacity = 1;
            m.update();
            mi.material = m;
            materials.push(m);
        }
    }

    shells.push({ entity: ent, vel, angVel, age: 0, settled: false, materials });
}

export function updateShells(deltaTime: number) {
    if (deltaTime <= 0) return;
    const dt = deltaTime;

    for (let i = shells.length - 1; i >= 0; i--) {
        const s = shells[i];
        s.age += dt;

        if (!s.settled) {
            const drag = Math.exp(-SHELL_AIR_DRAG * dt);
            s.vel.x *= drag;
            s.vel.z *= drag;
            s.vel.y += GRAVITY * dt;

            const pos = s.entity.getPosition();
            let nx = pos.x + s.vel.x * dt;
            let ny = pos.y + s.vel.y * dt;
            let nz = pos.z + s.vel.z * dt;

            if (ny <= FLOOR_Y && s.vel.y < 0) {
                ny = FLOOR_Y;
                s.vel.y = -s.vel.y * SHELL_BOUNCE_RESTITUTION;
                s.vel.x *= SHELL_BOUNCE_PLANAR_DAMP;
                s.vel.z *= SHELL_BOUNCE_PLANAR_DAMP;
                s.angVel.x *= SHELL_BOUNCE_SPIN_DAMP;
                s.angVel.y *= SHELL_BOUNCE_SPIN_DAMP;
                s.angVel.z *= SHELL_BOUNCE_SPIN_DAMP;
                if (s.vel.y < SHELL_SETTLE_VEL) {
                    s.vel.y = 0;
                    s.settled = true;
                }
            }

            s.entity.setPosition(nx, ny, nz);
            s.entity.rotateLocal(s.angVel.x * dt, s.angVel.y * dt, s.angVel.z * dt);
        } else {
            const speedSq = s.vel.x * s.vel.x + s.vel.z * s.vel.z;
            if (speedSq > SHELL_REST_SPEED * SHELL_REST_SPEED) {
                const friction = Math.exp(-SHELL_FLOOR_FRICTION * dt);
                s.vel.x *= friction;
                s.vel.z *= friction;
                const pos = s.entity.getPosition();
                s.entity.setPosition(pos.x + s.vel.x * dt, FLOOR_Y, pos.z + s.vel.z * dt);

                const speed = Math.sqrt(speedSq);
                _tmpRollAxis.set(-s.vel.z / speed, 0, s.vel.x / speed);
                const rollAngle = speed * SHELL_ROLL_RATE_DEG * dt;
                _tmpAxisRot.setFromAxisAngle(_tmpRollAxis, rollAngle);
                _tmpNewRot.mul2(_tmpAxisRot, s.entity.getRotation());
                s.entity.setRotation(_tmpNewRot);
            } else {
                s.vel.x = 0;
                s.vel.z = 0;
            }
        }

        const remaining = SHELL_LIFETIME - s.age;
        if (remaining < SHELL_FADE_TIME) {
            const opacity = Math.max(0, remaining / SHELL_FADE_TIME);
            for (const m of s.materials) {
                m.opacity = opacity;
                m.update();
            }
        }

        if (s.age >= SHELL_LIFETIME) {
            s.entity.destroy();
            shells.splice(i, 1);
        }
    }
}
