import * as pc from "playcanvas"
import { BUTTONS, CAMERA_SENSIVITY, MOVE_SPEED, getSphericalTarget } from "./constants.ts"
import { playerEntity, headBone, cameraAnchor, AKHolder, AKEntity, leftArmChain, AKGrip, leftArmPoints, rightArmPoints, rightArmChain, leftArmChainsLength, rightArmChainsLength, sPos, RHandWrist, glockEntity, glockHolder } from "./main.ts";
import { CCD_IK, type JointLimit } from "./ccd-ik.ts"

const CAMERA_FOV = 100;

const BOB_AMOUNT_V = 0.01;
const BOB_AMOUNT_H = 0.01;
const BOB_ROLL_AMOUNT = 0.8;
const BOB_FREQ = 9.0;
const BOB_AMP_RESPONSE = 6;

const WEAPON_CAM_OFFSET = { right: 0.0, up: 0.05, forward: 1 };

const GUN_BARREL_FIX_EULER = { x: 0, y: 180, z: 0 };

const WEAPON_POS_RESPONSE = 10;
const WEAPON_ROT_RESPONSE = 25;

const CAMERA_ROT_RESPONSE = 3;
const CAMERA_YAW_LIMIT = 55;

const CAMERA_PITCH_LIMIT = 35; 

const CAMERA_BOUNDARY_RESPONSE = 20;

const BODY_ROT_RESPONSE = 6;
const BODY_BOUNDARY_RESPONSE = 25;
const HEAD_YAW_LIMIT = 40;

const WEAPON_LEAN_GAIN = 0.04;
const WEAPON_LEAN_MAX  = 10;
const TURN_RATE_RESPONSE = 10;

const WEAPON_INERTIA_GAIN = 0.021;

const WEAPON_INERTIA_INPUT_RESPONSE = 18;
const WEAPON_INERTIA_RESPONSE = 7;

const WEAPON_REST_JITTER_RIGHT = 0.15;
const WEAPON_REST_JITTER_UP    = 0.01;

const TURN_ACTIVE_THRESHOLD = 25;

const TURN_REFERENCE_RATE = 250;

const TURN_INTENSITY_MIN = 0.3;

const REST_BIAS_RESPONSE = 2.5;

const RIGHT_ARM_LIMITS: (JointLimit | null)[] = [
    // RShoulder
    { min: { x: -25, y: -10, z: -20 }, max: { x: 25, y: 10, z: 20 } },
    // RHand1 - elbow
    {
        min: { x: 0,   y: 0, z: 0 },
        max: { x: 30, y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    // RHand2 - wrist
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

const LEFT_ARM_LIMITS: (JointLimit | null)[] = [
    // LShoulder
    { min: { x: -25, y: -10, z: -25 }, max: { x: 25, y: 10, z: 25 } },
    // LHand1 - elbow
    {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 30,    y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    // LHand2 - wrist
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

const canvas: any = document.createElement('canvas');
document.body.appendChild(canvas);
document.addEventListener('contextmenu', event => event.preventDefault());
document.addEventListener('click', function(event) {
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
    }
});

document.addEventListener('keyup', function(event) {
    switch (event.code) {
        case "KeyW": BUTTONS.W_ACTIVE = false; break;
        case "KeyA": BUTTONS.A_ACTIVE = false; break;
        case "KeyS": BUTTONS.S_ACTIVE = false; break;
        case "KeyD": BUTTONS.D_ACTIVE = false; break;
    }
});

export const app = new pc.Application(canvas);
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.start();

export const camera = new pc.Entity('camera');
camera.addComponent('camera', {
    clearColor: new pc.Color(0.05, 0.05, 0.06)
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
let bodyYaw = 0;
let _bodyYawInit = false;

window.addEventListener("mousemove", function (event) {
    if (BUTTONS.MOUSE_LOCKED) {
        eulerX -= event.movementY * CAMERA_SENSIVITY;
        aimYaw -= event.movementX * CAMERA_SENSIVITY;
        eulerX = pc.math.clamp(eulerX, -40, 60);
    }
});

function updateBodyAndHeadRotation(deltaTime: number) {
    if (!playerEntity || !headBone) return;

    if (!_bodyYawInit) {
        bodyYaw = aimYaw;
        _bodyYawInit = true;
    }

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

    {
        const delta = aimYaw - bodyYaw;
        const tFast = 1 - Math.exp(-BODY_BOUNDARY_RESPONSE * deltaTime);
        if (delta > HEAD_YAW_LIMIT) {
            bodyYaw += ((aimYaw - HEAD_YAW_LIMIT) - bodyYaw) * tFast;
        } else if (delta < -HEAD_YAW_LIMIT) {
            bodyYaw += ((aimYaw + HEAD_YAW_LIMIT) - bodyYaw) * tFast;
        }
    }

    const t = 1 - Math.exp(-BODY_ROT_RESPONSE * deltaTime);
    bodyYaw += (aimYaw - bodyYaw) * t;

    playerEntity.setLocalEulerAngles(0, bodyYaw, 0);

    const headYaw = pc.math.clamp(aimYaw - bodyYaw, -HEAD_YAW_LIMIT, HEAD_YAW_LIMIT);
    headBone.setLocalEulerAngles(eulerX, 180 + headYaw, 0);
}

const _tmpVec = new pc.Vec3();
const _akTargetPos = new pc.Vec3();
const _akTargetRot = new pc.Quat();
const _akTargetLocalPos = new pc.Vec3();
const _akTargetLocalRot = new pc.Quat();
const _akCurrentLocalPos = new pc.Vec3();
const _akCurrentLocalRot = new pc.Quat();
const _parentInv = new pc.Mat4();
const _parentRotInv = new pc.Quat();
const _gunFix = new pc.Quat();
const _gunLean = new pc.Quat();
const _prevPlayerPos = new pc.Vec3();
const _rawPlayerVel = new pc.Vec3();
const _smoothedPlayerVel = new pc.Vec3();
const _weaponVel = new pc.Vec3();
const _inertiaLocal = new pc.Vec3();
const _inertiaWorld = new pc.Vec3();
const _playerRotInv = new pc.Quat();
let _inertiaInit = false;
let _akInit = false;
let cameraYaw = 0;
let cameraPitch = 0;
let _cameraYawInit = false;
let _cameraPitchInit = false;
let _prevAimYaw = 0;
let _smoothedTurnRate = 0;
let _turnRateInit = false;
let _wasTurning = false;
let _peakTurnRate = 0;
let _bobAmp = 0;
let _bobRoll = 0;
let _restBiasTargetRight = 0;
let _restBiasTargetUp = 0;
let _restBiasRight = 0;
let _restBiasUp = 0;
let _bobTime = 0;
let _baseCameraLocal: pc.Vec3 | null = null;

function activeWeapon(): pc.Entity | undefined { return glockEntity; }
function activeWeaponHolder(): pc.GraphNode | undefined { return glockHolder; }

function updateGunFollow(deltaTime: number) {
    const w = activeWeapon();
    if (!w || !headBone || !playerEntity) return;

    if (w.parent !== playerEntity) playerEntity.addChild(w);

    _akTargetPos.copy(headBone.getPosition());
    _tmpVec.copy(headBone.right).mulScalar(WEAPON_CAM_OFFSET.right + _restBiasRight); _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.up).mulScalar(WEAPON_CAM_OFFSET.up + _restBiasUp);          _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.forward).mulScalar(WEAPON_CAM_OFFSET.forward);              _akTargetPos.add(_tmpVec);

    _gunFix.setFromEulerAngles(
        GUN_BARREL_FIX_EULER.x,
        GUN_BARREL_FIX_EULER.y,
        GUN_BARREL_FIX_EULER.z
    );
    _akTargetRot.mul2(headBone.getRotation(), _gunFix);

    _parentInv.copy(playerEntity.getWorldTransform()).invert();
    _parentInv.transformPoint(_akTargetPos, _akTargetLocalPos);
    _parentRotInv.copy(playerEntity.getRotation()).invert();
    _akTargetLocalRot.mul2(_parentRotInv, _akTargetRot);

    const leanYaw = pc.math.clamp(
        _smoothedTurnRate * WEAPON_LEAN_GAIN,
        -WEAPON_LEAN_MAX, WEAPON_LEAN_MAX
    );
    _gunLean.setFromEulerAngles(0, leanYaw, 0);
    _akTargetLocalRot.mul2(_gunLean, _akTargetLocalRot);

    if (!_akInit) {
        _akCurrentLocalPos.copy(_akTargetLocalPos);
        _akCurrentLocalRot.copy(_akTargetLocalRot);
        _akInit = true;
    }

    const tPos = 1 - Math.exp(-WEAPON_POS_RESPONSE * deltaTime);
    const tRot = 1 - Math.exp(-WEAPON_ROT_RESPONSE * deltaTime);
    _akCurrentLocalPos.lerp(_akCurrentLocalPos, _akTargetLocalPos, tPos);
    _akCurrentLocalRot.slerp(_akCurrentLocalRot, _akTargetLocalRot, tRot);

    const dt = Math.max(deltaTime, 1e-6);
    const curPos = playerEntity.getPosition();
    if (!_inertiaInit) {
        _prevPlayerPos.copy(curPos);
        _inertiaInit = true;
    }
    _rawPlayerVel.sub2(curPos, _prevPlayerPos).mulScalar(1 / dt);
    _prevPlayerPos.copy(curPos);

    const tIn = 1 - Math.exp(-WEAPON_INERTIA_INPUT_RESPONSE * deltaTime);
    _smoothedPlayerVel.lerp(_smoothedPlayerVel, _rawPlayerVel, tIn);

    const tInert = 1 - Math.exp(-WEAPON_INERTIA_RESPONSE * deltaTime);
    _weaponVel.lerp(_weaponVel, _smoothedPlayerVel, tInert);

    _inertiaWorld.sub2(_smoothedPlayerVel, _weaponVel).mulScalar(-WEAPON_INERTIA_GAIN);
    _playerRotInv.copy(playerEntity.getRotation()).invert();
    _playerRotInv.transformVector(_inertiaWorld, _inertiaLocal);

    _tmpVec.copy(_akCurrentLocalPos).add(_inertiaLocal);
    w.setLocalPosition(_tmpVec);
    w.setLocalRotation(_akCurrentLocalRot);
}

function updateCameraLag(deltaTime: number) {
    if (!headBone) return;

    if (!_cameraYawInit) {
        cameraYaw = aimYaw;
        _cameraYawInit = true;
    }
    if (!_cameraPitchInit) {
        cameraPitch = eulerX;
        _cameraPitchInit = true;
    }

    {
        const delta = aimYaw - cameraYaw;
        const tFast = 1 - Math.exp(-CAMERA_BOUNDARY_RESPONSE * deltaTime);
        if (delta > CAMERA_YAW_LIMIT) {
            cameraYaw += ((aimYaw - CAMERA_YAW_LIMIT) - cameraYaw) * tFast;
        } else if (delta < -CAMERA_YAW_LIMIT) {
            cameraYaw += ((aimYaw + CAMERA_YAW_LIMIT) - cameraYaw) * tFast;
        }
    }
    {
        const delta = eulerX - cameraPitch;
        const tFast = 1 - Math.exp(-CAMERA_BOUNDARY_RESPONSE * deltaTime);
        if (delta > CAMERA_PITCH_LIMIT) {
            cameraPitch += ((eulerX - CAMERA_PITCH_LIMIT) - cameraPitch) * tFast;
        } else if (delta < -CAMERA_PITCH_LIMIT) {
            cameraPitch += ((eulerX + CAMERA_PITCH_LIMIT) - cameraPitch) * tFast;
        }
    }

    const t = 1 - Math.exp(-CAMERA_ROT_RESPONSE * deltaTime);
    cameraYaw   += (aimYaw - cameraYaw)   * t;
    cameraPitch += (eulerX - cameraPitch) * t;

    const camRot = new pc.Quat();
    camRot.setFromEulerAngles(cameraPitch, 180 + cameraYaw, 0);
    camera.setRotation(camRot);

    if (_bobRoll !== 0) camera.rotateLocal(0, 0, _bobRoll);
}

app.on('update', function (deltaTime) {
    updateBodyAndHeadRotation(deltaTime);

    // Movement
    let moving = false;
    if (BUTTONS.W_ACTIVE) {
        const v = playerEntity.forward.clone().mulScalar(-deltaTime * MOVE_SPEED);
        playerEntity.setPosition(playerEntity.getPosition().add(v));
        moving = true;
    }
    if (BUTTONS.S_ACTIVE) {
        const v = playerEntity.forward.clone().mulScalar(deltaTime * MOVE_SPEED);
        playerEntity.setPosition(playerEntity.getPosition().add(v));
        moving = true;
    }
    if (BUTTONS.A_ACTIVE) {
        const v = playerEntity.right.clone().mulScalar(deltaTime * MOVE_SPEED);
        playerEntity.setPosition(playerEntity.getPosition().add(v));
        moving = true;
    }
    if (BUTTONS.D_ACTIVE) {
        const v = playerEntity.right.clone().mulScalar(-deltaTime * MOVE_SPEED);
        playerEntity.setPosition(playerEntity.getPosition().add(v));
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

    updateGunFollow(deltaTime);

    const weaponHolder = activeWeaponHolder();
    if (rightArmChain && rightArmChain[0] && leftArmChain && leftArmChain[0] && weaponHolder) {
        const rightHandRest = rightArmChain[rightArmChain.length - 1] as pc.GraphNode;
        const leftHandRest = leftArmChain[leftArmChain.length - 1] as pc.GraphNode;

        const holderPos = weaponHolder.getPosition();

        CCD_IK(rightArmChain, holderPos, RIGHT_ARM_LIMITS, true);
        CCD_IK(leftArmChain, holderPos, LEFT_ARM_LIMITS, true);

        rightHandRest!.setRotation(weaponHolder.getRotation());
        rightHandRest!.rotateLocal(-90, 90, 0);

        leftHandRest!.setRotation(weaponHolder.getRotation());
        leftHandRest!.rotateLocal(-90, 90, 0);

    }

    updateCameraLag(deltaTime);
});
