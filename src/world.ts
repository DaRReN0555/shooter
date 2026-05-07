import * as pc from "playcanvas"
import { BUTTONS, CAMERA_SENSIVITY, MOVE_SPEED } from "./constants.ts"
import { playerEntity, headBone, spine1Bone } from "./main.ts";
import { updateGunFollow, updateShooting, getRecoilCamPitch, getRecoilCamYaw } from "./weapon.ts";
import { updateArmsIK } from "./arms.ts";
import { updateLegsIK, type LeadFoot } from "./legs.ts";
import { updateImpacts } from "./impacts.ts";
import { updateShells } from "./shells.ts";
import { currentWeapon } from "./weapons.ts";

const CAMERA_FOV = 90;

const BOB_AMOUNT_V = 0.01;
const BOB_AMOUNT_H = 0.01;
const BOB_ROLL_AMOUNT = 0.8;
const BOB_FREQ = 9.0;
const BOB_AMP_RESPONSE = 6;

const FREE_AIM_LEFT_LIMIT = 32;
const FREE_AIM_RIGHT_LIMIT = 32;
const FREE_AIM_UP_LIMIT = 35;
const FREE_AIM_DOWN_LIMIT = -10;
const CAMERA_BARRIER_RESPONSE = 6;

const TURN_RATE_RESPONSE = 10;
const TURN_ACTIVE_THRESHOLD = 25;
const TURN_REFERENCE_RATE = 250;
const TURN_INTENSITY_MIN = 0.3;

const WEAPON_REST_JITTER_RIGHT = 0.15;
const WEAPON_REST_JITTER_UP    = 0.01;
const REST_BIAS_RESPONSE = 2.5;

const LEAN_ANGLE = 30;
const LEAN_RESPONSE = 3.5;

const canvas: any = document.createElement('canvas');
document.body.appendChild(canvas);
document.addEventListener('contextmenu', event => event.preventDefault());
document.addEventListener('click', function() {
    if (BUTTONS.MOUSE_LOCKED === false) {
        canvas.requestPointerLock();
        BUTTONS.MOUSE_LOCKED = true;
    }
})

document.addEventListener('keydown', function(event) {
    if (event.code === "KeyC" && BUTTONS.MOUSE_LOCKED) {
        document.exitPointerLock();
        BUTTONS.MOUSE_LOCKED = false;
    }

    switch (event.code) {
        case "KeyW": BUTTONS.W_ACTIVE = true; break;
        case "KeyA": BUTTONS.A_ACTIVE = true; break;
        case "KeyS": BUTTONS.S_ACTIVE = true; break;
        case "KeyD": BUTTONS.D_ACTIVE = true; break;
        case "KeyQ": BUTTONS.Q_ACTIVE = true; break;
        case "KeyE": BUTTONS.E_ACTIVE = true; break;
        case "KeyR": BUTTONS.R_ACTIVE = true; break;
    }
});

document.addEventListener('keyup', function(event) {
    switch (event.code) {
        case "KeyW": BUTTONS.W_ACTIVE = false; break;
        case "KeyA": BUTTONS.A_ACTIVE = false; break;
        case "KeyS": BUTTONS.S_ACTIVE = false; break;
        case "KeyD": BUTTONS.D_ACTIVE = false; break;
        case "KeyQ": BUTTONS.Q_ACTIVE = false; break;
        case "KeyE": BUTTONS.E_ACTIVE = false; break;
        case "KeyR": BUTTONS.R_ACTIVE = false; break;
    }
});

export const app = new pc.Application(canvas);
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.start();

export const camera = new pc.Entity('camera');
camera.addComponent('camera', {
    clearColor: new pc.Color(0.05, 0.05, 0.06),
    nearClip: 0.01,
});
app.root.addChild(camera);
camera.setPosition(0, 5, 10);
camera.camera!.fov = CAMERA_FOV;

const light = new pc.Entity('Sun');
light.addComponent('light', {
    type: 'directional',
    color: new pc.Color(1, 1, 1),
    castShadows: true,
    shadowUpdateMode: pc.SHADOWUPDATE_REALTIME,
    shadowDistance: 20,
    shadowResolution: 2048,
    shadowBias: 0.2,
    normalOffsetBias: 0.1,
    shadowType: pc.SHADOW_PCF5_32F
});
light.setEulerAngles(45, 45, 0);
app.root.addChild(light);

let eulerX = 0;
let aimYaw = 0;

window.addEventListener("mousemove", function (event) {
    if (BUTTONS.MOUSE_LOCKED) {
        eulerX -= event.movementY * CAMERA_SENSIVITY;
        aimYaw -= event.movementX * CAMERA_SENSIVITY;
        eulerX = pc.math.clamp(eulerX, -40, 60);
    }
});

let _prevAimYaw = 0;
let _smoothedTurnRate = 0;
let _turnRateInit = false;
let _wasTurning = false;
let _peakTurnRate = 0;
let _restBiasTargetRight = 0;
let _restBiasTargetUp = 0;
let _restBiasRight = 0;
let _restBiasUp = 0;
let _leanAmount = 0;
export function getLeanRoll(): number { return _leanAmount * LEAN_ANGLE; }
export function getLeanAmount(): number { return _leanAmount; }

const _qCamYaw = new pc.Quat();
const _qCamPitch = new pc.Quat();
const _qCamRoll = new pc.Quat();

let _spine1RestLocal: any = null;
const _spine1WorldRoll = new pc.Quat();
const _spine1ParentRot = new pc.Quat();
const _spine1ParentInv = new pc.Quat();
const _spine1LocalRoll = new pc.Quat();
const _spine1NewLocal = new pc.Quat();
const _spine1Axis = new pc.Vec3();
const _headCounterRoll = new pc.Quat();
const _headWorldRot = new pc.Quat();
const _headNewWorld = new pc.Quat();
const _moveDir = new pc.Vec3();

function updateAimAndBody(deltaTime: number) {
    if (!playerEntity || !headBone) return;

    if (!_turnRateInit) {
        _prevAimYaw = aimYaw;
        _turnRateInit = true;
    }
    const instantRate = deltaTime > 0 ? (aimYaw - _prevAimYaw) / deltaTime : 0;
    _prevAimYaw = aimYaw;
    const tr = 1 - Math.exp(-TURN_RATE_RESPONSE * deltaTime);
    _smoothedTurnRate += (instantRate - _smoothedTurnRate) * tr;

    const turning = Math.abs(_smoothedTurnRate) > TURN_ACTIVE_THRESHOLD;
    if (turning && Math.abs(_smoothedTurnRate) > Math.abs(_peakTurnRate)) {
        _peakTurnRate = _smoothedTurnRate;
    }
    if (_wasTurning && !turning) {
        const sign = Math.sign(_peakTurnRate) || 1;
        const intensity = pc.math.clamp(
            Math.abs(_peakTurnRate) / TURN_REFERENCE_RATE,
            TURN_INTENSITY_MIN, 1
        );
        const variability = 0.75 + 0.25 * Math.random();
        _restBiasTargetRight = -sign * intensity * variability * WEAPON_REST_JITTER_RIGHT;
        _restBiasTargetUp    = (Math.random() * 2 - 1) * WEAPON_REST_JITTER_UP;
        _peakTurnRate = 0;
    }
    _wasTurning = turning;

    const rb = 1 - Math.exp(-REST_BIAS_RESPONSE * deltaTime);
    _restBiasRight += (_restBiasTargetRight - _restBiasRight) * rb;
    _restBiasUp    += (_restBiasTargetUp    - _restBiasUp)    * rb;

    if (!_cameraYawInit)   { cameraYaw = aimYaw;  _cameraYawInit = true; }
    if (!_cameraPitchInit) { cameraPitch = eulerX; _cameraPitchInit = true; }

    const aiming = BUTTONS.MOUSE_LOCKED && BUTTONS.MOUSE_RIGHT_ACTIVE && !currentWeapon.isReloading;

    const leftBarrier  = aiming ? 0 : FREE_AIM_LEFT_LIMIT;
    const rightBarrier = aiming ? 0 : FREE_AIM_RIGHT_LIMIT;
    const upBarrier    = aiming ? 0 : FREE_AIM_UP_LIMIT;
    const downBarrier  = aiming ? 0 : FREE_AIM_DOWN_LIMIT;

    const yawDelta = aimYaw - cameraYaw;
    let yawTarget = cameraYaw;
    if (yawDelta > leftBarrier)         yawTarget = aimYaw - leftBarrier;
    else if (yawDelta < -rightBarrier)  yawTarget = aimYaw + rightBarrier;

    const pitchDelta = eulerX - cameraPitch;
    let pitchTarget = cameraPitch;
    if (pitchDelta > upBarrier)        pitchTarget = eulerX - upBarrier;
    else if (pitchDelta < -downBarrier) pitchTarget = eulerX + downBarrier;

    const t = 1 - Math.exp(-CAMERA_BARRIER_RESPONSE * deltaTime);
    cameraYaw   += (yawTarget   - cameraYaw)   * t;
    cameraPitch += (pitchTarget - cameraPitch) * t;

    const leanTarget = (BUTTONS.E_ACTIVE ? 1 : 0) + (BUTTONS.Q_ACTIVE ? -1 : 0);
    const tLean = 1 - Math.exp(-LEAN_RESPONSE * deltaTime);
    _leanAmount += (leanTarget - _leanAmount) * tLean;

    playerEntity.setLocalEulerAngles(0, cameraYaw, 0);

    if (spine1Bone) {
        if (!_spine1RestLocal) _spine1RestLocal = spine1Bone.getLocalRotation().clone();
        const parent = spine1Bone.parent;
        if (parent) {
            const leanDeg = _leanAmount * LEAN_ANGLE;
            playerEntity.getRotation().transformVector(pc.Vec3.BACK, _spine1Axis);
            _spine1WorldRoll.setFromAxisAngle(_spine1Axis, leanDeg);
            _spine1ParentRot.copy(parent.getRotation());
            _spine1ParentInv.copy(_spine1ParentRot).invert();
            _spine1LocalRoll.copy(_spine1ParentInv).mul(_spine1WorldRoll).mul(_spine1ParentRot);
            _spine1NewLocal.copy(_spine1LocalRoll).mul(_spine1RestLocal);
            spine1Bone.setLocalRotation(_spine1NewLocal);
        }
    }

    const headYaw = pc.math.clamp(aimYaw - cameraYaw, -rightBarrier, leftBarrier);
    const headPitch = pc.math.clamp(eulerX, cameraPitch - downBarrier, cameraPitch + upBarrier);
    headBone.setLocalEulerAngles(headPitch, 180 + headYaw, 0);
}

let cameraYaw = 0;
let cameraPitch = 0;
let _cameraYawInit = false;
let _cameraPitchInit = false;
let _bobAmp = 0;
let _bobRoll = 0;
let _bobTime = 0;
let _baseCameraLocal: pc.Vec3 | null = null;

function updateCamera() {
    if (!headBone) return;
    const leanRoll = -_leanAmount * LEAN_ANGLE;
    _qCamYaw.setFromEulerAngles(0, 180 + cameraYaw + getRecoilCamYaw(), 0);
    _qCamPitch.setFromEulerAngles(cameraPitch + getRecoilCamPitch(), 0, 0);
    _qCamRoll.setFromEulerAngles(0, 0, leanRoll);
    const camRot = new pc.Quat().mul2(_qCamYaw, _qCamPitch).mul(_qCamRoll);
    camera.setRotation(camRot);
    if (_bobRoll !== 0) camera.rotateLocal(0, 0, _bobRoll);
}

app.on('update', function (deltaTime) {
    updateAimAndBody(deltaTime);

    let moving = false;
    let flatForward: pc.Vec3 = new pc.Vec3();
    if (playerEntity) flatForward = _moveDir.copy(playerEntity.forward);
    flatForward.y = 0;
    if (flatForward.lengthSq() > 1e-8) flatForward.normalize();
    if (BUTTONS.W_ACTIVE) {
        playerEntity.setPosition(
            playerEntity.getPosition().add(flatForward.clone().mulScalar(-deltaTime * MOVE_SPEED))
        );
        moving = true;
    }
    if (BUTTONS.S_ACTIVE) {
        playerEntity.setPosition(
            playerEntity.getPosition().add(flatForward.clone().mulScalar(deltaTime * MOVE_SPEED))
        );
        moving = true;
    }
    let flatRight: pc.Vec3 = new pc.Vec3();
    if (playerEntity) flatRight = _moveDir.copy(playerEntity.right);
    flatRight.y = 0;
    if (flatRight.lengthSq() > 1e-8) flatRight.normalize();
    if (BUTTONS.A_ACTIVE) {
        playerEntity.setPosition(
            playerEntity.getPosition().add(flatRight.clone().mulScalar(deltaTime * MOVE_SPEED))
        );
        moving = true;
    }
    if (BUTTONS.D_ACTIVE) {
        playerEntity.setPosition(
            playerEntity.getPosition().add(flatRight.clone().mulScalar(-deltaTime * MOVE_SPEED))
        );
        moving = true;
    }

    if (camera.parent && headBone) {
        if (!_baseCameraLocal) _baseCameraLocal = camera.getLocalPosition().clone();

        const ampT = 1 - Math.exp(-BOB_AMP_RESPONSE * deltaTime);
        _bobAmp += ((moving ? 1 : 0) - _bobAmp) * ampT;

        if (_bobAmp > 0.001) _bobTime += deltaTime * BOB_FREQ;

        const bobY = Math.sin(_bobTime * 2) * BOB_AMOUNT_V * _bobAmp;
        const bobX = Math.sin(_bobTime)     * BOB_AMOUNT_H * _bobAmp;
        _bobRoll  = Math.cos(_bobTime)      * BOB_ROLL_AMOUNT * _bobAmp;

        camera.setLocalPosition(
            _baseCameraLocal.x + bobX,
            _baseCameraLocal.y + bobY,
            _baseCameraLocal.z
        );
    }

    updateGunFollow(deltaTime, _smoothedTurnRate, _restBiasRight, _restBiasUp);
    updateShooting(deltaTime);
    let moveLocalX = 0;
    let moveLocalZ = 0;
    if (BUTTONS.W_ACTIVE) moveLocalZ += 1;
    if (BUTTONS.S_ACTIVE) moveLocalZ -= 1;
    if (BUTTONS.A_ACTIVE) moveLocalX += 1;
    if (BUTTONS.D_ACTIVE) moveLocalX -= 1;
    const moveLen = Math.hypot(moveLocalX, moveLocalZ);
    if (moveLen > 0) {
        moveLocalX /= moveLen;
        moveLocalZ /= moveLen;
    }

    let leadFoot: LeadFoot = null;
    if (moveLocalX < -0.5) leadFoot = "right";
    else if (moveLocalX > 0.5) leadFoot = "left";
    updateLegsIK(deltaTime, moving, leadFoot, moveLocalX, moveLocalZ, _smoothedTurnRate);
    updateArmsIK();
    updateShells(deltaTime);
    updateImpacts(deltaTime);
    updateCamera();
});
