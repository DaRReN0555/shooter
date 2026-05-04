import * as pc from "playcanvas"
import { BUTTONS, CAMERA_SENSIVITY, MOVE_SPEED, getSphericalTarget } from "./constants.ts"
import { playerEntity, headBone, cameraAnchor, AKHolder, AKEntity, leftArmChain, AKGrip, leftArmPoints, rightArmPoints, rightArmChain, leftArmChainsLength, rightArmChainsLength, sPos, RHandWrist, glockEntity, glockHolder } from "./main.ts";
import { CCD_IK, type JointLimit } from "./ccd-ik.ts"

// ---------------------------------------------------------------------------
// Bodycam-style tuning
// ---------------------------------------------------------------------------
// Realistic FOV (Bodycam runs ~70–80). 120 was fisheye.
const CAMERA_FOV = 100;

// Walk bob amplitude/frequency.
const BOB_AMOUNT_V = 0.01; // vertical
const BOB_AMOUNT_H = 0.01; // lateral
const BOB_FREQ = 9.0;       // rad/s

// Where the AK sits relative to the camera.
//   right > 0   → gun moves to camera's right.
//   up    < 0   → gun sits below the lens (Bodycam: directly under camera).
//   forward > 0 → distance in front of camera.
const WEAPON_CAM_OFFSET = { right: 0.0, up: -0.38, forward: 0.8 };

// Compensation rotation between camera-orientation and the AK's authored
// "barrel forward" axis. AK final rotation = camera.rotation × this offset.
//   - barrel ends up UP                 → x: -90 (or +90)
//   - barrel ends up BACK               → y: 180
//   - gun rolled (magazine on the side) → z: ±90
const GUN_BARREL_FIX_EULER = { x: 0, y: 180, z: 0 };

// Smoothing rates. Higher = snappier; lower = more "weight".
const WEAPON_POS_RESPONSE = 10; // gun position catch-up to head
const WEAPON_ROT_RESPONSE = 25; // gun rotation catch-up — high so it tracks
                                //   aim almost instantly (arms move first)
const CAMERA_ROT_RESPONSE = 3;  // camera lags BEHIND aim — Bodycam feel

// Per-joint limits (deltas from rest, degrees). Order matches the chain:
// [Shoulder, Hand1 (elbow), Hand2 (wrist), HandController (effector)].
// Realistic-ish anatomical limits (deltas from bind-pose, in degrees).
// Shoulder ≈ ball joint with a generous cone biased forward.
// Elbow    ≈ hinge, only flexes (no hyperextension), small slop on other axes.
// Wrist    ≈ moderate pitch/yaw, restricted twist.
const RIGHT_ARM_LIMITS: (JointLimit | null)[] = [
    // RShoulder — narrow cone. Y (twist around upper-arm) is locked tight so
    // the elbow's hinge plane stays vertical and the elbow always folds DOWN
    // toward the chest, not sideways.
    { min: { x: -25, y: -10, z: -20 }, max: { x: 25, y: 10, z: 20 } },
    // RHand1 — elbow hinge. Strict: only positive flex on X, exactly 0 on
    // other axes (no slop) so the forearm cannot drift sideways.
    {
        min: { x: 0,   y: 0, z: 0 },
        max: { x: 30, y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    // RHand2 — wrist.
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

const LEFT_ARM_LIMITS: (JointLimit | null)[] = [
    // LShoulder — narrow, twist locked.
    { min: { x: -25, y: -10, z: -25 }, max: { x: 25, y: 10, z: 25 } },
    // LHand1 — elbow hinge (mirrored direction), strict.
    {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 30,    y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    // LHand2 — wrist.
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

// ---------------------------------------------------------------------------
// Boilerplate (input, app, light) — unchanged
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Look (mouse) — only rotates the head; arm IK happens in the update loop.
// ---------------------------------------------------------------------------
let eulerX = 0;
let eulerYHead = 0;

window.addEventListener("mousemove", function (event) {
    if (BUTTONS.MOUSE_LOCKED && headBone) {
        eulerX -= event.movementY * CAMERA_SENSIVITY;
        eulerYHead -= event.movementX * CAMERA_SENSIVITY;

        eulerX = pc.math.clamp(eulerX, -20, 60);
        eulerYHead = pc.math.clamp(eulerYHead, -40, 40);

        headBone.setLocalEulerAngles(eulerX, 180 + eulerYHead, 0);
    }
});

// ---------------------------------------------------------------------------
// Bodycam gun-hold target + sway + bob
// ---------------------------------------------------------------------------
const _tmpVec = new pc.Vec3();
const _akTargetPos = new pc.Vec3();
const _akTargetRot = new pc.Quat();
const _akCurrentPos = new pc.Vec3();
const _akCurrentRot = new pc.Quat();
const _gunFix = new pc.Quat();
const _smoothedCameraRot = new pc.Quat();
let _akInit = false;
let _camRotInit = false;
let _bobTime = 0;
let _baseCameraLocal: pc.Vec3 | null = null;

// IK blend-in: when the AK first becomes available, ramp the IK target from
// the bind-pose hand position to the actual gun grip over IK_BLEND_DURATION
// seconds. Prevents the one-frame snap that breaks the elbow on spawn.


// Bodycam-style gun follow:
//  - AK position = camera position + camera-local offset (right/up/forward)
//  - AK rotation = camera rotation × fixed barrel-axis fix
// Both smoothed independently with framerate-independent exponential lerp.
// slerp uses the shortest arc → no flipping, no teleporting.
// Active weapon — switch this to AKEntity / AKHolder etc. to drive the AK instead.
function activeWeapon(): pc.Entity | undefined { return glockEntity; }
function activeWeaponHolder(): pc.GraphNode | undefined { return glockHolder; }

function updateGunFollow(deltaTime: number) {
    const w = activeWeapon();
    if (!w || !headBone) return;

    // Use HEAD (instant aim) as reference, NOT camera (which lags). This is
    // the key to "arms move first": gun follows head → arms follow gun → all
    // are snappy. Camera meanwhile slerps separately and trails.
    _akTargetPos.copy(headBone.getPosition());
    _tmpVec.copy(headBone.right).mulScalar(WEAPON_CAM_OFFSET.right);     _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.up).mulScalar(WEAPON_CAM_OFFSET.up);           _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.forward).mulScalar(WEAPON_CAM_OFFSET.forward); _akTargetPos.add(_tmpVec);

    _gunFix.setFromEulerAngles(
        GUN_BARREL_FIX_EULER.x,
        GUN_BARREL_FIX_EULER.y,
        GUN_BARREL_FIX_EULER.z
    );
    _akTargetRot.mul2(headBone.getRotation(), _gunFix);

    if (!_akInit) {
        _akCurrentPos.copy(_akTargetPos);
        _akCurrentRot.copy(_akTargetRot);
        _akInit = true;
    }

    const tPos = 1 - Math.exp(-WEAPON_POS_RESPONSE * deltaTime);
    const tRot = 1 - Math.exp(-WEAPON_ROT_RESPONSE * deltaTime);
    _akCurrentPos.lerp(_akCurrentPos, _akTargetPos, tPos);
    _akCurrentRot.slerp(_akCurrentRot, _akTargetRot, tRot);

    w.setPosition(_akCurrentPos);
    w.setRotation(_akCurrentRot);
}

function updateCameraLag(deltaTime: number) {
    if (!headBone) return;
    const aimRot = headBone.getRotation();
    if (!_camRotInit) {
        _smoothedCameraRot.copy(aimRot);
        _camRotInit = true;
    }
    const t = 1 - Math.exp(-CAMERA_ROT_RESPONSE * deltaTime);
    _smoothedCameraRot.slerp(_smoothedCameraRot, aimRot, t);
    camera.setRotation(_smoothedCameraRot);
}

app.on('update', function (deltaTime) {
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

    //if (camera.parent && headBone) {
    //    if (!_baseCameraLocal) _baseCameraLocal = camera.getLocalPosition().clone();
    //    if (moving) _bobTime += deltaTime * BOB_FREQ;
    //    // Decay bob amplitude when not moving so it eases out.
    //    const amp = moving ? 1 : Math.max(0, 1 - deltaTime * 5);
    //    const bobY = Math.sin(_bobTime * 2) * BOB_AMOUNT_V * amp;
    //    const bobX = Math.sin(_bobTime) * BOB_AMOUNT_H * amp;
    //    camera.setLocalPosition(
    //        _baseCameraLocal.x + bobX,
    //        _baseCameraLocal.y + bobY,
    //        _baseCameraLocal.z
    //    );
    //}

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
