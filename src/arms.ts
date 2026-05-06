import * as pc from "playcanvas";
import { CCD_IK, type JointLimit } from "./ccd-ik.ts";
import { leftArmChain, rightArmChain, AKHolder, AKGrip } from "./main.ts";

const RIGHT_ARM_LIMITS: (JointLimit | null)[] = [
    { min: { x: -30, y: -60, z: -5 }, max: { x: 0, y: 0, z: 5 } },
    {
        min: { x: 0,   y: 0, z: 0 },
        max: { x: 130, y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

const LEFT_ARM_LIMITS: (JointLimit | null)[] = [
    { min: { x: -50, y: 0, z: -10 }, max: { x: 0, y: 60, z: 20 } },
    {
        min: { x: 0, y: 0, z: 0 },
        max: { x: 130, y: 0, z: 0 },
        hingeAxis: { x: 1, y: 0, z: 0 },
    },
    { min: { x: -55, y: -50, z: -25 }, max: { x: 55, y: 50, z: 25 } },
    null,
];

function activeRightHolder(): pc.GraphNode | undefined { return AKGrip; }
function activeLeftHolder(): pc.GraphNode | undefined { return AKHolder; }

export function updateArmsIK() {
    const rightHolder = activeRightHolder();
    const leftHolder = activeLeftHolder();
    if (!rightArmChain || !rightArmChain[0] || !leftArmChain || !leftArmChain[0] || !rightHolder || !leftHolder) return;

    const rightHandRest = rightArmChain[rightArmChain.length - 1] as pc.GraphNode;
    const leftHandRest = leftArmChain[leftArmChain.length - 1] as pc.GraphNode;

    CCD_IK(rightArmChain, rightHolder.getPosition(), RIGHT_ARM_LIMITS, true);
    CCD_IK(leftArmChain, leftHolder.getPosition(), LEFT_ARM_LIMITS, true);

    rightHandRest.setRotation(rightHolder.getRotation());
    rightHandRest.rotateLocal(-90, 180, 0);

    leftHandRest.setRotation(leftHolder.getRotation());
    leftHandRest.rotateLocal(-135, 180, -90);
}
