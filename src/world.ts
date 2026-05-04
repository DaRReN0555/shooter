import * as pc from "playcanvas"
import { BUTTONS, CAMERA_SENSIVITY, MOVE_SPEED, getSphericalTarget } from "./constants.ts"
import { playerEntity, headBone, AKHolder, leftArmChain, leftArmPoints, rightArmPoints, rightArmChain, leftArmChainsLength, rightArmChainsLength } from "./main.ts";
import { IK } from "./fabrik-ik.ts"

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
        case "KeyW":
            BUTTONS.W_ACTIVE = true;
            break;
        case "KeyA":
            BUTTONS.A_ACTIVE = true;
            break;
        case "KeyS":
            BUTTONS.S_ACTIVE = true;
            break;
        case "KeyD":
            BUTTONS.D_ACTIVE = true;
            break;
    }
});

document.addEventListener('keyup', function(event) {
    switch (event.code) {
        case "KeyW":
            BUTTONS.W_ACTIVE = false;
            break;
        case "KeyA":
            BUTTONS.A_ACTIVE = false;
            break;
        case "KeyS":
            BUTTONS.S_ACTIVE = false;
            break;
        case "KeyD":
            BUTTONS.D_ACTIVE = false;
            break;
    }
});

export const app = new pc.Application(canvas);
app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
app.setCanvasResolution(pc.RESOLUTION_AUTO);
app.start();

export const camera = new pc.Entity('camera');
camera.addComponent('camera', {
    clearColor: new pc.Color(0.1, 0.1, 0.1)
});
app.root.addChild(camera);
camera.setPosition(0, 2, 10);
camera.camera!.fov = 130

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
let eulerYHead = 0;

window.addEventListener("mousemove", function (event) {
    if (BUTTONS.MOUSE_LOCKED && headBone) {
        // ROTATE CAMERA
        eulerX -= event.movementY * CAMERA_SENSIVITY;
        eulerYHead -= event.movementX * CAMERA_SENSIVITY;

        // MOVE BARIERS
        eulerX = pc.math.clamp(eulerX, -60, 60);
        eulerYHead = pc.math.clamp(eulerYHead, -60, 60);

        // MOVE CAMERA
        headBone.setLocalEulerAngles(eulerX, 180 + eulerYHead, 0); 

        // MOVE AK
        rightArmChain[3]!.setLocalEulerAngles(headBone.getLocalEulerAngles().x - 90, headBone.getLocalEulerAngles().y, headBone.getLocalEulerAngles().z);

        // GET MOUSE TARGET POSITION IN WORLD
        const target = getSphericalTarget(camera, eulerX, eulerYHead, 0.7);

        // IK
        IK(rightArmPoints, target, rightArmChainsLength, rightArmChain[0]!.getPosition(), rightArmChain);
        
    }
});

app.on('update', function (deltaTime) {
    if (BUTTONS.W_ACTIVE) {
        const TEMP_VEC3 = playerEntity.forward.clone().mulScalar(-deltaTime * MOVE_SPEED);
        const pos = playerEntity.getPosition();
        pos.add(TEMP_VEC3);
        playerEntity.setPosition(pos.x, pos.y, pos.z, )
    }
    if (BUTTONS.S_ACTIVE) {
        const TEMP_VEC3 = playerEntity.forward.clone().mulScalar(deltaTime * MOVE_SPEED);
        const pos = playerEntity.getPosition();
        pos.add(TEMP_VEC3);
        playerEntity.setPosition(pos.x, pos.y, pos.z, )
    }
    if (BUTTONS.A_ACTIVE) {
        const TEMP_VEC3 = playerEntity.right.clone().mulScalar(deltaTime * MOVE_SPEED);
        const pos = playerEntity.getPosition();
        pos.add(TEMP_VEC3);
        playerEntity.setPosition(pos.x, pos.y, pos.z, )
    }
    if (BUTTONS.D_ACTIVE) {
        const TEMP_VEC3 = playerEntity.right.clone().mulScalar(-deltaTime * MOVE_SPEED);
        const pos = playerEntity.getPosition();
        pos.add(TEMP_VEC3);
        playerEntity.setPosition(pos.x, pos.y, pos.z, )
    }
})