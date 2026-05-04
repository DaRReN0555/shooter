import * as pc from "playcanvas";

export type JointLimit = {
    // Per-axis euler bounds (degrees) for the delta from rest.
    min: { x: number; y: number; z: number };
    max: { x: number; y: number; z: number };
    // Optional: if present, this joint rotates ONLY around this axis (specified
    // in the joint's PARENT local space). Use for hinge joints like elbow/knee.
    // The euler clamp is still applied afterwards.
    hingeAxis?: { x: number; y: number; z: number };
};

const _restLocalRot = new WeakMap<pc.GraphNode, pc.Quat>();

const _jToTarget = new pc.Vec3();
const _jToEffector = new pc.Vec3();
const _axis = new pc.Vec3();
const _deltaQ = new pc.Quat();
const _newRot = new pc.Quat();

const _restInv = new pc.Quat();
const _localDelta = new pc.Quat();
const _clampedLocal = new pc.Quat();
const _euler = new pc.Vec3();

const _hingeAxisWorld = new pc.Vec3();
const _eProj = new pc.Vec3();
const _tProj = new pc.Vec3();
const _tmpCross = new pc.Vec3();
const _identity = new pc.Quat();

function ensureRest(node: pc.GraphNode) {
    if (!_restLocalRot.has(node)) {
        _restLocalRot.set(node, node.getLocalRotation().clone());
    }
}

function applyJointLimit(node: pc.GraphNode, limit: JointLimit) {
    const rest = _restLocalRot.get(node);
    if (!rest) return;
    _restInv.copy(rest).invert();
    _localDelta.mul2(_restInv, node.getLocalRotation());
    _localDelta.getEulerAngles(_euler);
    const cx = pc.math.clamp(_euler.x, limit.min.x, limit.max.x);
    const cy = pc.math.clamp(_euler.y, limit.min.y, limit.max.y);
    const cz = pc.math.clamp(_euler.z, limit.min.z, limit.max.z);
    if (cx === _euler.x && cy === _euler.y && cz === _euler.z) return;
    _localDelta.setFromEulerAngles(cx, cy, cz);
    _clampedLocal.mul2(rest, _localDelta);
    node.setLocalRotation(_clampedLocal);
}

function genericCCDStep(joint: pc.GraphNode, effector: pc.GraphNode, target: pc.Vec3) {
    const jointPos = joint.getPosition().clone();
    const effectorPos = effector.getPosition().clone();
    _jToEffector.sub2(effectorPos, jointPos);
    _jToTarget.sub2(target, jointPos);
    const lenE = _jToEffector.length();
    const lenT = _jToTarget.length();
    if (lenE < 1e-6 || lenT < 1e-6) return;
    _jToEffector.mulScalar(1 / lenE);
    _jToTarget.mulScalar(1 / lenT);
    let cosAngle = pc.math.clamp(_jToEffector.dot(_jToTarget), -1, 1);
    const angle = Math.acos(cosAngle);
    if (angle < 1e-4) return;
    _axis.cross(_jToEffector, _jToTarget);
    if (_axis.lengthSq() < 1e-8) return;
    _axis.normalize();
    _deltaQ.setFromAxisAngle(_axis, angle * pc.math.RAD_TO_DEG);
    _newRot.mul2(_deltaQ, joint.getRotation());
    joint.setRotation(_newRot);
}

function hingeCCDStep(
    joint: pc.GraphNode,
    effector: pc.GraphNode,
    target: pc.Vec3,
    hingeLocal: { x: number; y: number; z: number }
) {
    const jointPos = joint.getPosition().clone();
    const effectorPos = effector.getPosition().clone();

    // Convert hinge axis from parent-local space to world.
    const parent = joint.parent as pc.GraphNode | null;
    const parentRot = parent ? parent.getRotation() : _identity;
    _hingeAxisWorld.set(hingeLocal.x, hingeLocal.y, hingeLocal.z);
    parentRot.transformVector(_hingeAxisWorld, _hingeAxisWorld);
    if (_hingeAxisWorld.lengthSq() < 1e-8) return;
    _hingeAxisWorld.normalize();

    _jToEffector.sub2(effectorPos, jointPos);
    _jToTarget.sub2(target, jointPos);

    // Project onto plane perpendicular to hinge axis.
    const eDot = _jToEffector.dot(_hingeAxisWorld);
    const tDot = _jToTarget.dot(_hingeAxisWorld);
    _eProj.copy(_hingeAxisWorld).mulScalar(eDot);
    _eProj.sub2(_jToEffector, _eProj);
    _tProj.copy(_hingeAxisWorld).mulScalar(tDot);
    _tProj.sub2(_jToTarget, _tProj);

    if (_eProj.lengthSq() < 1e-8 || _tProj.lengthSq() < 1e-8) return;
    _eProj.normalize();
    _tProj.normalize();

    let cosA = pc.math.clamp(_eProj.dot(_tProj), -1, 1);
    let angle = Math.acos(cosA);
    if (angle < 1e-4) return;

    // Signed angle around the hinge axis.
    _tmpCross.cross(_eProj, _tProj);
    if (_tmpCross.dot(_hingeAxisWorld) < 0) angle = -angle;

    _deltaQ.setFromAxisAngle(_hingeAxisWorld, angle * pc.math.RAD_TO_DEG);
    _newRot.mul2(_deltaQ, joint.getRotation());
    joint.setRotation(_newRot);
}

export function CCD_IK(
    bones: pc.GraphNode[] | null[],
    target: pc.Vec3,
    limits?: (JointLimit | null | undefined)[],
    forceReach: boolean = false,
) {
    const EPSILON = 0.001;
    const maxIterations = 20;

    if (!bones || bones.length < 2) return;
    for (let k = 0; k < bones.length; k++) {
        if (!bones[k]) return;
        ensureRest(bones[k]!);
    }

    const effector = bones[bones.length - 1]!;

    // Pass 1 — limited iterations, full euler clamps respected.
    for (let i = 0; i < maxIterations; i++) {
        if (effector.getPosition().distance(target) < EPSILON) break;

        for (let j = bones.length - 2; j >= 0; j--) {
            const joint = bones[j]!;
            const lim = limits ? limits[j] : null;

            if (lim && lim.hingeAxis) {
                hingeCCDStep(joint, effector, target, lim.hingeAxis);
            } else {
                genericCCDStep(joint, effector, target);
            }

            if (lim) applyJointLimit(joint, lim);
        }
    }

    // Pass 2 — if we still haven't reached the target and the caller asked
    // for "always reach", run more iterations WITHOUT euler clamps. Hinge
    // constraints stay (so the elbow still rotates only around its hinge
    // axis — it can't suddenly bend sideways), but other joints flex past
    // their nominal anatomical range to guarantee the effector reaches.
    if (forceReach && effector.getPosition().distance(target) >= EPSILON) {
        for (let i = 0; i < maxIterations; i++) {
            if (effector.getPosition().distance(target) < EPSILON) break;

            for (let j = bones.length - 2; j >= 0; j--) {
                const joint = bones[j]!;
                const lim = limits ? limits[j] : null;

                if (lim && lim.hingeAxis) {
                    hingeCCDStep(joint, effector, target, lim.hingeAxis);
                } else {
                    genericCCDStep(joint, effector, target);
                }
                // NO applyJointLimit here — euler clamps relaxed for reach.
            }
        }
    }
}
