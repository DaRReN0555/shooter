import * as pc from "playcanvas";

export const BUTTONS = {
    MOUSE_LEFT_ACTIVE: false,
    MOUSE_RIGHT_ACTIVE: false,
    MOUSE_LOCKED: false,
    W_ACTIVE: false,
    A_ACTIVE: false,
    S_ACTIVE: false,
    D_ACTIVE: false,
    Q_ACTIVE: false,
    E_ACTIVE: false,
    R_ACTIVE: false,
}

export const CAMERA_SENSIVITY = 0.3
export const MOVE_SPEED = 4

window.addEventListener("mousedown", function (event) {
    switch (event.button) {
        case 0:
            BUTTONS.MOUSE_LEFT_ACTIVE = true;
            break;
        case 2:
            BUTTONS.MOUSE_RIGHT_ACTIVE = true;
            break;
    }
});

window.addEventListener("mouseup", function (event) {
    switch (event.button) {
        case 0:
            BUTTONS.MOUSE_LEFT_ACTIVE = false;
            break;
        case 2:
            BUTTONS.MOUSE_RIGHT_ACTIVE = false;
            break;
    }
});

export function getSphericalTarget(cameraEntity: pc.Entity, eulerX: number, eulerY: number, radius: number): pc.Vec3 {
    const targetPos = new pc.Vec3();
    const pivotPos = cameraEntity.getPosition();

    const phi = (eulerY) * pc.math.DEG_TO_RAD;
    const theta = (eulerX) * pc.math.DEG_TO_RAD;

    targetPos.x = radius * Math.sin(phi) * Math.cos(theta);
    targetPos.y = radius * Math.sin(theta);
    targetPos.z = radius * Math.cos(phi) * Math.cos(theta);

    targetPos.y -= 0.8;
    targetPos.z -= 0.3;
    targetPos.x -= 0.2;

    return targetPos.add(pivotPos);
}