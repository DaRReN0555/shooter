import * as pc from "playcanvas";
import { CCD_IK, type JointLimit } from "./ccd-ik.ts";
import { playerEntity, leftLegChain, rightLegChain } from "./main.ts";
import { MOVE_SPEED } from "./constants.ts";

const STEP_FREQ = 14;
const STRIDE = (MOVE_SPEED * Math.PI) / STEP_FREQ;
const LIFT = 0.22;
const WALK_AMP_RESPONSE = 8;
const IDLE_THRESHOLD = 0.05;
const TURN_RATE_REFERENCE = 90;
const TURN_AMP_THRESHOLD = 0.15;

const LEG_LIMITS: (JointLimit | null)[] = [
    { min: { x: 0, y: 0, z: 0 }, max: { x: 0, y: 0, z: 0 } },
    { min: { x: -55, y: -25, z: -20 }, max: { x: 55, y: 25, z: 20 } },
    {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 0, y: 0, z: 100 },
        hingeAxis: { x: 0, y: 0, z: 1 },
    },
    null,
];

let _phase = 0;
let _walkAmp = 0;
let _restCaptured = false;
let _wasMoving = false;

const _leftStrideDir = { x: 0, z: 0 };
const _rightStrideDir = { x: 0, z: 0 };

export type LeadFoot = "left" | "right" | null;

const _leftRestLocal = new pc.Vec3();
const _rightRestLocal = new pc.Vec3();
const _leftFootRestLocalRot = new pc.Quat();
const _rightFootRestLocalRot = new pc.Quat();

type FootState = {
    plantedWorld: pc.Vec3;
    swingStart: pc.Vec3;
    isPlanted: boolean;
    wasInSwing: boolean;
    idleFrozen: boolean;
};

const _leftFoot: FootState = {
    plantedWorld: new pc.Vec3(),
    swingStart: new pc.Vec3(),
    isPlanted: false,
    wasInSwing: false,
    idleFrozen: false,
};
const _rightFoot: FootState = {
    plantedWorld: new pc.Vec3(),
    swingStart: new pc.Vec3(),
    isPlanted: false,
    wasInSwing: false,
    idleFrozen: false,
};

const _invPlayerRot = new pc.Quat();
const _tmpV = new pc.Vec3();
const _target = new pc.Vec3();
const _landingWorld = new pc.Vec3();
const _restWorld = new pc.Vec3();
const _footWorldRot = new pc.Quat();

function tryCaptureRest(): boolean {
    if (!playerEntity || !leftLegChain || !rightLegChain) return false;
    const lFoot = leftLegChain[leftLegChain.length - 1] as pc.GraphNode | null;
    const rFoot = rightLegChain[rightLegChain.length - 1] as pc.GraphNode | null;
    if (!lFoot || !rFoot) return false;

    _invPlayerRot.copy(playerEntity.getRotation()).invert();

    _tmpV.sub2(lFoot.getPosition(), playerEntity.getPosition());
    _invPlayerRot.transformVector(_tmpV, _leftRestLocal);

    _tmpV.sub2(rFoot.getPosition(), playerEntity.getPosition());
    _invPlayerRot.transformVector(_tmpV, _rightRestLocal);

    _leftFootRestLocalRot.mul2(_invPlayerRot, lFoot.getRotation());
    _rightFootRestLocalRot.mul2(_invPlayerRot, rFoot.getRotation());

    return true;
}

function computeRestWorld(restLocal: pc.Vec3, out: pc.Vec3) {
    out.copy(restLocal);
    playerEntity.getRotation().transformVector(out, out);
    out.add(playerEntity.getPosition());
}

function computeLanding(
    restLocal: pc.Vec3,
    strideX: number,
    strideZ: number,
    out: pc.Vec3
) {
    const offset = STRIDE * 0.5 * _walkAmp;
    _tmpV.set(
        restLocal.x + strideX * offset,
        restLocal.y,
        restLocal.z + strideZ * offset
    );
    playerEntity.getRotation().transformVector(_tmpV, out);
    out.add(playerEntity.getPosition());
}

function applyFootIK(
    chain: pc.GraphNode[] | null[],
    restLocal: pc.Vec3,
    restLocalRot: pc.Quat,
    phase: number,
    state: FootState,
    strideX: number,
    strideZ: number
) {
    if (!chain || !chain[0]) return;

    if (_walkAmp < IDLE_THRESHOLD) {
        if (!state.idleFrozen) {
            const foot = chain[chain.length - 1] as pc.GraphNode;
            state.plantedWorld.copy(foot.getPosition());
            state.idleFrozen = true;
            state.isPlanted = true;
        }
        _target.copy(state.plantedWorld);
        state.wasInSwing = false;
    } else {
        state.idleFrozen = false;
        let normPhase = phase % (Math.PI * 2);
        if (normPhase < 0) normPhase += Math.PI * 2;

        const sinP = Math.sin(normPhase);
        const inSwing = sinP > 0;

        computeLanding(restLocal, strideX, strideZ, _landingWorld);

        if (inSwing) {
            if (!state.wasInSwing) {
                if (state.isPlanted) {
                    state.swingStart.copy(state.plantedWorld);
                } else {
                    computeRestWorld(restLocal, _restWorld);
                    state.swingStart.copy(_restWorld);
                }
                state.isPlanted = false;
            }

            let t = normPhase / Math.PI;
            if (t < 0) t = 0;
            if (t > 1) t = 1;
            const oneMinusT = 1 - t;
            const lift = Math.sin(t * Math.PI) * LIFT * _walkAmp;

            _target.set(
                state.swingStart.x * oneMinusT + _landingWorld.x * t,
                state.swingStart.y * oneMinusT + _landingWorld.y * t + lift,
                state.swingStart.z * oneMinusT + _landingWorld.z * t
            );
        } else {
            if (state.wasInSwing || !state.isPlanted) {
                state.plantedWorld.copy(_landingWorld);
                state.isPlanted = true;
            }
            _target.copy(state.plantedWorld);
        }

        state.wasInSwing = inSwing;
    }

    CCD_IK(chain, _target, LEG_LIMITS, false);

    const foot = chain[chain.length - 1] as pc.GraphNode;
    _footWorldRot.mul2(playerEntity.getRotation(), restLocalRot);
    foot.setRotation(_footWorldRot);
}

function computeFootStride(
    restLocal: pc.Vec3,
    moveX: number,
    moveZ: number,
    turnSign: number,
    turnIntensity: number,
    out: { x: number; z: number }
) {
    let sx = moveX;
    let sz = moveZ;

    if (turnIntensity > 0.01) {
        const tx = turnSign * restLocal.z;
        const tz = -turnSign * restLocal.x;
        const tLen = Math.hypot(tx, tz);
        if (tLen > 1e-6) {
            sx += (tx / tLen) * turnIntensity;
            sz += (tz / tLen) * turnIntensity;
        }
    }

    const len = Math.hypot(sx, sz);
    if (len > 1) {
        sx /= len;
        sz /= len;
    }
    out.x = sx;
    out.z = sz;
}

export function updateLegsIK(
    deltaTime: number,
    moving: boolean,
    leadFoot: LeadFoot = null,
    moveLocalX: number = 0,
    moveLocalZ: number = 0,
    turnRateDeg: number = 0
) {
    if (!playerEntity || !leftLegChain || !rightLegChain) return;
    if (!leftLegChain[0] || !rightLegChain[0]) return;

    if (!_restCaptured) {
        _restCaptured = tryCaptureRest();
        if (!_restCaptured) return;
    }

    const turnIntensity = Math.min(Math.abs(turnRateDeg) / TURN_RATE_REFERENCE, 1);
    const turnSign = turnRateDeg >= 0 ? 1 : -1;
    const isAnyMotion = moving || turnIntensity > TURN_AMP_THRESHOLD;

    let effectiveLead: LeadFoot = leadFoot;
    if (!moving && effectiveLead === null && turnIntensity > TURN_AMP_THRESHOLD) {
        effectiveLead = turnSign > 0 ? "right" : "left";
    }

    if (isAnyMotion && !_wasMoving) {
        if (effectiveLead === "right") {
            _phase = Math.PI + 0.05;
        } else {
            _phase = 0.05;
        }
        _leftFoot.isPlanted = false;
        _leftFoot.wasInSwing = false;
        _rightFoot.isPlanted = false;
        _rightFoot.wasInSwing = false;
    }
    _wasMoving = isAnyMotion;

    const dampT = 1 - Math.exp(-WALK_AMP_RESPONSE * deltaTime);
    const targetAmp = moving ? 1 : turnIntensity;
    _walkAmp += (targetAmp - _walkAmp) * dampT;

    _phase += deltaTime * STEP_FREQ;
    if (_phase > Math.PI * 2) _phase -= Math.PI * 2;

    computeFootStride(_leftRestLocal, moveLocalX, moveLocalZ, turnSign, turnIntensity, _leftStrideDir);
    computeFootStride(_rightRestLocal, moveLocalX, moveLocalZ, turnSign, turnIntensity, _rightStrideDir);

    applyFootIK(
        leftLegChain, _leftRestLocal, _leftFootRestLocalRot, _phase, _leftFoot,
        _leftStrideDir.x, _leftStrideDir.z
    );
    applyFootIK(
        rightLegChain, _rightRestLocal, _rightFootRestLocalRot, _phase + Math.PI, _rightFoot,
        _rightStrideDir.x, _rightStrideDir.z
    );
}
