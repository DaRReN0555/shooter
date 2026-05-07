import * as pc from "playcanvas";
import { BUTTONS } from "./constants.ts";
import { playerEntity, headBone, AKEntity } from "./main.ts";
import { app } from "./world.ts";
import { currentWeapon, startReload, tickReload } from "./weapons.ts";
import { spawnShell } from "./shells.ts";
import { playMuzzleFlash } from "./particles.ts";
import { fireBullet } from "./bullets.ts";

const SHELL_SPAWN_OFFSET_RIGHT = -0.001;
const SHELL_SPAWN_OFFSET_UP = 0.02;

const WEAPON_HIP_OFFSET = { right: 0.0, up: 0.05, forward: 0.8 };
const WEAPON_AIM_OFFSET = { right: 0.0055, up: 0.3, forward: 0.72 };
const WEAPON_AIM_ROT_EULER = { x: -16, y: 0, z: 0 };
const WEAPON_AIM_RESPONSE = 16;
const WEAPON_CAM_OFFSET = { right: 0.0, up: 0.05, forward: 0.8 };

const GUN_BARREL_FIX_EULER = { x: 0, y: 180, z: 0 };

const WEAPON_POS_RESPONSE = 15;
const WEAPON_ROT_RESPONSE = 25;

const WEAPON_LEAN_GAIN = 0.04;
const WEAPON_LEAN_MAX  = 10;

const WEAPON_INERTIA_GAIN = 0.05;
const WEAPON_INERTIA_INPUT_RESPONSE = 3;
const WEAPON_INERTIA_RESPONSE = 7;

const SHUTTER_RECOIL_DISTANCE = 0.04;
const SHUTTER_RECOIL_AXIS = { x: 0, y: 0, z: -2.6 };
const SHUTTER_BACK_TIME = 0.025;
const SHUTTER_FORWARD_TIME = 0.06;

const RECOIL_SPRING_STIFFNESS = 180;
const RECOIL_SPRING_DAMPING = 14;
const RECOIL_IMPULSE_CAM_PITCH = 110;
const RECOIL_IMPULSE_CAM_YAW = 35;
const RECOIL_IMPULSE_WEAPON_BACK = 1.6;
const RECOIL_IMPULSE_WEAPON_PITCH = 220;
const RECOIL_IMPULSE_WEAPON_ROLL = 60;
const RECOIL_IMPULSE_WEAPON_YAW = 45;
const RECOIL_AIM_FACTOR = 0.4;

const RECOIL_PIVOT_OFFSET_HIP = { x: 0, y: 0, z: -0.5 };
const RECOIL_PIVOT_OFFSET_AIM = { x: 0, y: 0, z: -0.65 };

const DRY_FIRE_COOLDOWN = 0.25;
const DRY_FIRE_WEAPON_BACK = 0.3;
const DRY_FIRE_WEAPON_PITCH = 35;
const DRY_FIRE_WEAPON_ROLL = 8;
const DRY_FIRE_WEAPON_YAW = 6;

const _tmpVec = new pc.Vec3();
const _akTargetPos = new pc.Vec3();
const _akTargetRot = new pc.Quat();
const _akTargetRelPos = new pc.Vec3();
const _akCurrentRelPos = new pc.Vec3();
const _akCurrentWorldRot = new pc.Quat();
const _gunFix = new pc.Quat();
const _gunLean = new pc.Quat();
const _aimRotFix = new pc.Quat();
const _finalWorldPos = new pc.Vec3();
const _finalWorldRot = new pc.Quat();
let _aimAmount = 0;

const _shutterRestPos = new pc.Vec3();
const _shutterTmpPos = new pc.Vec3();
let _shutterRestInit = false;
let _shutterCycleTime = Infinity;
let _fireCooldown = 0;
let _dryCooldown = 0;
let _wasLeftDown = false;

let _recoilWeaponBack = 0,    _recoilWeaponBackV = 0;
let _recoilWeaponPitch = 0,   _recoilWeaponPitchV = 0;
let _recoilWeaponRoll = 0,    _recoilWeaponRollV = 0;
let _recoilWeaponYaw = 0,     _recoilWeaponYawV = 0;
let _recoilCamPitch = 0,      _recoilCamPitchV = 0;
let _recoilCamYaw = 0,        _recoilCamYawV = 0;
const _recoilRotQuat = new pc.Quat();
const _pivotLocal = new pc.Vec3();
const _pivotBefore = new pc.Vec3();
const _pivotAfter = new pc.Vec3();

const _ammoMagEl = typeof document !== "undefined" ? document.getElementById("ammo-mag") : null;
const _ammoReserveEl = typeof document !== "undefined" ? document.getElementById("ammo-reserve") : null;
const _ammoUiEl = typeof document !== "undefined" ? document.getElementById("ammo-ui") : null;
let _lastAmmoShown = -1;
let _lastReloadShown = false;

function updateAmmoUi() {
    if (!_ammoMagEl || !_ammoUiEl) return;
    const w = currentWeapon;
    if (w.ammoInMag !== _lastAmmoShown) {
        _ammoMagEl.textContent = w.isReloading ? "--" : String(w.ammoInMag);
        _lastAmmoShown = w.ammoInMag;
    }
    if (w.isReloading !== _lastReloadShown) {
        _ammoUiEl.classList.toggle("reloading", w.isReloading);
        if (w.isReloading) _ammoMagEl.textContent = "--";
        else _ammoMagEl.textContent = String(w.ammoInMag);
        _lastReloadShown = w.isReloading;
    }
    _ammoUiEl.classList.toggle("empty", !w.isReloading && w.ammoInMag === 0);
    if (_ammoReserveEl) _ammoReserveEl.textContent = String(w.magSize);
}

const _prevPlayerPos = new pc.Vec3();
const _rawPlayerVel = new pc.Vec3();
const _smoothedPlayerVel = new pc.Vec3();
const _weaponVel = new pc.Vec3();
const _inertiaWorld = new pc.Vec3();
let _inertiaInit = false;
let _akInit = false;

function springStep(pos: number, vel: number, dt: number): [number, number] {
    const accel = -RECOIL_SPRING_STIFFNESS * pos - RECOIL_SPRING_DAMPING * vel;
    vel += accel * dt;
    pos += vel * dt;
    return [pos, vel];
}

export function getRecoilCamPitch(): number { return _recoilCamPitch; }
export function getRecoilCamYaw(): number { return _recoilCamYaw; }

export function updateGunFollow(deltaTime: number, smoothedTurnRate: number, restBiasRight: number, restBiasUp: number) {
    const w = AKEntity;
    if (!w || !headBone || !playerEntity) return;

    if (w.parent !== app.root) app.root.addChild(w);

    const aiming = BUTTONS.MOUSE_LOCKED && BUTTONS.MOUSE_RIGHT_ACTIVE && !currentWeapon.isReloading;
    const targetOffset = aiming ? WEAPON_AIM_OFFSET : WEAPON_HIP_OFFSET;
    const tAim = 1 - Math.exp(-WEAPON_AIM_RESPONSE * deltaTime);
    WEAPON_CAM_OFFSET.right   += (targetOffset.right   - WEAPON_CAM_OFFSET.right)   * tAim;
    WEAPON_CAM_OFFSET.up      += (targetOffset.up      - WEAPON_CAM_OFFSET.up)      * tAim;
    WEAPON_CAM_OFFSET.forward += (targetOffset.forward - WEAPON_CAM_OFFSET.forward) * tAim;
    _aimAmount += ((aiming ? 1 : 0) - _aimAmount) * tAim;

    const biasRight = aiming ? 0 : restBiasRight;
    const biasUp    = aiming ? 0 : restBiasUp;

    _akTargetPos.copy(headBone.getPosition());
    _tmpVec.copy(headBone.right).mulScalar(WEAPON_CAM_OFFSET.right + biasRight); _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.up).mulScalar(WEAPON_CAM_OFFSET.up + biasUp);          _akTargetPos.add(_tmpVec);
    _tmpVec.copy(headBone.forward).mulScalar(WEAPON_CAM_OFFSET.forward);         _akTargetPos.add(_tmpVec);

    _gunFix.setFromEulerAngles(GUN_BARREL_FIX_EULER.x, GUN_BARREL_FIX_EULER.y, GUN_BARREL_FIX_EULER.z);
    _akTargetRot.mul2(headBone.getRotation(), _gunFix);

    const leanYaw = aiming ? 0 : pc.math.clamp(
        smoothedTurnRate * WEAPON_LEAN_GAIN,
        -WEAPON_LEAN_MAX, WEAPON_LEAN_MAX
    );
    _gunLean.setFromEulerAngles(0, leanYaw, 0);
    _akTargetRot.mul2(_gunLean, _akTargetRot);

    _aimRotFix.setFromEulerAngles(
        WEAPON_AIM_ROT_EULER.x * _aimAmount,
        WEAPON_AIM_ROT_EULER.y * _aimAmount,
        WEAPON_AIM_ROT_EULER.z * _aimAmount
    );
    _akTargetRot.mul(_aimRotFix);

    const playerPos = playerEntity.getPosition();

    _akTargetRelPos.set(
        _akTargetPos.x - playerPos.x,
        _akTargetPos.y - playerPos.y,
        _akTargetPos.z - playerPos.z
    );

    if (!_akInit) {
        _akCurrentRelPos.copy(_akTargetRelPos);
        _akCurrentWorldRot.copy(_akTargetRot);
        _akInit = true;
    }

    const tPos = 1 - Math.exp(-WEAPON_POS_RESPONSE * deltaTime);
    const tRot = 1 - Math.exp(-WEAPON_ROT_RESPONSE * deltaTime);
    _akCurrentRelPos.lerp(_akCurrentRelPos, _akTargetRelPos, tPos);
    _akCurrentWorldRot.slerp(_akCurrentWorldRot, _akTargetRot, tRot);

    const dt = Math.max(deltaTime, 1e-6);
    if (!_inertiaInit) {
        _prevPlayerPos.copy(playerPos);
        _inertiaInit = true;
    }
    _rawPlayerVel.sub2(playerPos, _prevPlayerPos).mulScalar(1 / dt);
    _prevPlayerPos.copy(playerPos);

    const tIn = 1 - Math.exp(-WEAPON_INERTIA_INPUT_RESPONSE * deltaTime);
    _smoothedPlayerVel.lerp(_smoothedPlayerVel, _rawPlayerVel, tIn);

    const tInert = 1 - Math.exp(-WEAPON_INERTIA_RESPONSE * deltaTime);
    _weaponVel.lerp(_weaponVel, _smoothedPlayerVel, tInert);

    _inertiaWorld.sub2(_smoothedPlayerVel, _weaponVel).mulScalar(-WEAPON_INERTIA_GAIN);

    _finalWorldPos.set(
        playerPos.x + _akCurrentRelPos.x + _inertiaWorld.x,
        playerPos.y + _akCurrentRelPos.y + _inertiaWorld.y,
        playerPos.z + _akCurrentRelPos.z + _inertiaWorld.z
    );

    _recoilRotQuat.setFromEulerAngles(_recoilWeaponPitch, _recoilWeaponYaw, _recoilWeaponRoll);
    _finalWorldRot.copy(_akCurrentWorldRot).mul(_recoilRotQuat);

    _pivotLocal.set(
        pc.math.lerp(RECOIL_PIVOT_OFFSET_HIP.x, RECOIL_PIVOT_OFFSET_AIM.x, _aimAmount),
        pc.math.lerp(RECOIL_PIVOT_OFFSET_HIP.y, RECOIL_PIVOT_OFFSET_AIM.y, _aimAmount),
        pc.math.lerp(RECOIL_PIVOT_OFFSET_HIP.z, RECOIL_PIVOT_OFFSET_AIM.z, _aimAmount)
    );
    _akCurrentWorldRot.transformVector(_pivotLocal, _pivotBefore);
    _finalWorldRot.transformVector(_pivotLocal, _pivotAfter);
    _finalWorldPos.x += _pivotBefore.x - _pivotAfter.x;
    _finalWorldPos.y += _pivotBefore.y - _pivotAfter.y;
    _finalWorldPos.z += _pivotBefore.z - _pivotAfter.z;

    if (_recoilWeaponBack !== 0) {
        const fwd = w.forward;
        _finalWorldPos.x += fwd.x * _recoilWeaponBack;
        _finalWorldPos.y += fwd.y * _recoilWeaponBack;
        _finalWorldPos.z += fwd.z * _recoilWeaponBack;
    }

    w.setPosition(_finalWorldPos);
    w.setRotation(_finalWorldRot);
}

export function updateShooting(deltaTime: number) {
    if (!AKEntity) return;
    const shutter = AKEntity.findByName("Shutter") as pc.GraphNode | null;
    if (!shutter) return;

    if (!_shutterRestInit) {
        _shutterRestPos.copy(shutter.getLocalPosition());
        _shutterRestInit = true;
    }

    _fireCooldown = Math.max(0, _fireCooldown - deltaTime);

    tickReload(currentWeapon, deltaTime);

    if (BUTTONS.R_ACTIVE) startReload(currentWeapon);

    const wantFire = BUTTONS.MOUSE_LOCKED && BUTTONS.MOUSE_LEFT_ACTIVE;
    const canFire = !currentWeapon.isReloading && currentWeapon.ammoInMag > 0;

    _dryCooldown = Math.max(0, _dryCooldown - deltaTime);
    const leftEdge = wantFire && !_wasLeftDown;
    _wasLeftDown = wantFire;

    if (leftEdge && !currentWeapon.isReloading && currentWeapon.ammoInMag === 0 && _dryCooldown === 0) {
        _dryCooldown = DRY_FIRE_COOLDOWN;
        const rand = () => Math.random() * 2 - 1;
        _recoilWeaponBackV  += DRY_FIRE_WEAPON_BACK;
        _recoilWeaponPitchV += DRY_FIRE_WEAPON_PITCH;
        _recoilWeaponRollV  += rand() * DRY_FIRE_WEAPON_ROLL;
        _recoilWeaponYawV   += rand() * DRY_FIRE_WEAPON_YAW;
    }

    if (wantFire && _fireCooldown === 0 && canFire) {
        currentWeapon.ammoInMag -= 1;
        _shutterCycleTime = 0;
        _fireCooldown = currentWeapon.fireRate;

        const akRight = AKEntity.right;
        const akUp = AKEntity.up;
        const akForward = AKEntity.forward;
        const shutterPos = shutter.getPosition();
        const ejectSign = Math.sign(SHELL_SPAWN_OFFSET_RIGHT) || 1;
        const _shellPos = new pc.Vec3(
            shutterPos.x + akRight.x * SHELL_SPAWN_OFFSET_RIGHT + akUp.x * SHELL_SPAWN_OFFSET_UP,
            shutterPos.y + akRight.y * SHELL_SPAWN_OFFSET_RIGHT + akUp.y * SHELL_SPAWN_OFFSET_UP,
            shutterPos.z + akRight.z * SHELL_SPAWN_OFFSET_RIGHT + akUp.z * SHELL_SPAWN_OFFSET_UP
        );
        const ejectDir = new pc.Vec3(akRight.x * ejectSign, akRight.y * ejectSign, akRight.z * ejectSign);
        spawnShell(_shellPos, ejectDir, akForward.clone(), AKEntity.getRotation().clone(), _smoothedPlayerVel);
        playMuzzleFlash();
        fireBullet();

        const aiming = BUTTONS.MOUSE_RIGHT_ACTIVE;
        const k = aiming ? RECOIL_AIM_FACTOR : 1;
        const rand = () => Math.random() * 2 - 1;

        _recoilCamPitchV    += RECOIL_IMPULSE_CAM_PITCH * k;
        _recoilCamYawV      += rand() * RECOIL_IMPULSE_CAM_YAW * k;
        _recoilWeaponBackV  += RECOIL_IMPULSE_WEAPON_BACK * k;
        _recoilWeaponPitchV += RECOIL_IMPULSE_WEAPON_PITCH * k;
        _recoilWeaponRollV  += rand() * RECOIL_IMPULSE_WEAPON_ROLL * k;
        _recoilWeaponYawV   += rand() * RECOIL_IMPULSE_WEAPON_YAW * k;
    }

    [_recoilCamPitch,    _recoilCamPitchV]    = springStep(_recoilCamPitch,    _recoilCamPitchV,    deltaTime);
    [_recoilCamYaw,      _recoilCamYawV]      = springStep(_recoilCamYaw,      _recoilCamYawV,      deltaTime);
    [_recoilWeaponBack,  _recoilWeaponBackV]  = springStep(_recoilWeaponBack,  _recoilWeaponBackV,  deltaTime);
    [_recoilWeaponPitch, _recoilWeaponPitchV] = springStep(_recoilWeaponPitch, _recoilWeaponPitchV, deltaTime);
    [_recoilWeaponRoll,  _recoilWeaponRollV]  = springStep(_recoilWeaponRoll,  _recoilWeaponRollV,  deltaTime);
    [_recoilWeaponYaw,   _recoilWeaponYawV]   = springStep(_recoilWeaponYaw,   _recoilWeaponYawV,   deltaTime);

    let phase = 0;
    if (_shutterCycleTime !== Infinity) {
        _shutterCycleTime += deltaTime;
        if (_shutterCycleTime <= SHUTTER_BACK_TIME) {
            phase = _shutterCycleTime / SHUTTER_BACK_TIME;
        } else if (_shutterCycleTime <= SHUTTER_BACK_TIME + SHUTTER_FORWARD_TIME) {
            const t = (_shutterCycleTime - SHUTTER_BACK_TIME) / SHUTTER_FORWARD_TIME;
            phase = 1 - t;
        } else {
            phase = 0;
            _shutterCycleTime = Infinity;
        }
    }

    const d = SHUTTER_RECOIL_DISTANCE * phase;
    _shutterTmpPos.set(
        _shutterRestPos.x + SHUTTER_RECOIL_AXIS.x * d,
        _shutterRestPos.y + SHUTTER_RECOIL_AXIS.y * d,
        _shutterRestPos.z + SHUTTER_RECOIL_AXIS.z * d
    );
    shutter.setLocalPosition(_shutterTmpPos);

    updateAmmoUi();
}
