import * as pc from "playcanvas"
import { app, camera } from "./world.ts"
import { setShellTemplate } from "./shells.ts"

import playerURL from "../public/player.glb?url";
import akURL from "../public/AK.glb?url";
import shellURL from "../public/Shell.glb?url";

import { particleAsset, initMuzzleFlash } from "./particles.ts";
import { holeAsset, smokeAsset, smokeNormalAsset, debrisAsset, debrisNormalAsset } from "./impacts.ts";

app.assets.add(particleAsset);
app.assets.load(particleAsset);

app.assets.add(holeAsset);
app.assets.load(holeAsset);

app.assets.add(smokeAsset);
app.assets.load(smokeAsset);
app.assets.add(smokeNormalAsset);
app.assets.load(smokeNormalAsset);
app.assets.add(debrisAsset);
app.assets.load(debrisAsset);
app.assets.add(debrisNormalAsset);
app.assets.load(debrisNormalAsset);

let _akForMuzzle: pc.Entity | null = null;
let _muzzleTexReady = false;
function tryInitMuzzleFlash() {
    if (_akForMuzzle && _muzzleTexReady) {
        initMuzzleFlash(_akForMuzzle, particleAsset.resource as pc.Texture);
    }
}
particleAsset.ready(() => {
    _muzzleTexReady = true;
    tryInitMuzzleFlash();
});

const playerAsset = new pc.Asset("playerModel", "container", {
    url: playerURL
});

app.assets.add(playerAsset);
app.assets.load(playerAsset);

const akAsset = new pc.Asset("akModel", "container", {
    url: akURL
});

app.assets.add(akAsset);
app.assets.load(akAsset);

const shellAsset = new pc.Asset("shellModel", "container", {
    url: shellURL
});

app.assets.add(shellAsset);
app.assets.load(shellAsset);

shellAsset.ready((asset) => {
    setShellTemplate(asset.resource);
});

const FINGER_BONES = [
    'LWrist', 'LWrist1', 'LWrist2', 'LWrist3', 'LWrist4',
    'LFinger11', 'LFinger21', 'LFinger31', 'LFinger41', 'LFinger51',
    'LFinger12', 'LFinger22', 'LFinger32', 'LFinger42', 'LFinger52',
    'LFinger23', 'LFinger33', 'LFinger43', 'LFinger53',

    'RWrist', 'RWrist1', 'RWrist2', 'RWrist3', 'RWrist4',
    'RFinger11', 'RFinger21', 'RFinger31', 'RFinger41', 'RFinger51',
    'RFinger12', 'RFinger22', 'RFinger32', 'RFinger42', 'RFinger52',
    'RFinger23', 'RFinger33', 'RFinger43', 'RFinger53',
]

const fingerGraph = {
    layers: [{
        name: 'fingers',
        states: [
            { name: 'START' },
            { name: 'grip', speed: 1, loop: true },
        ],
        transitions: [
            { from: 'START', to: 'grip' },
        ],
    }],
    parameters: {},
};

export let playerEntity: pc.Entity;
export let headBone: any;
export let spine1Bone: any;

export let AKEntity: pc.Entity;
export let AKHolder: any;
export let AKGrip: any;

export let leftArmChain: pc.GraphNode[] | null[], rightArmChain: pc.GraphNode[] | null[] = [];
export let leftLegChain: pc.GraphNode[] | null[] = [], rightLegChain: pc.GraphNode[] | null[] = [];


playerAsset.ready((asset) => {
    // @ts-ignore
    playerEntity = asset.resource.instantiateRenderEntity();
    app.root.addChild(playerEntity);
    playerEntity.setPosition(0, 0, 0);
    playerEntity.setLocalScale(1, 1, 1);
    headBone = playerEntity.findByName("Head");
    spine1Bone = playerEntity.findByName("Spine1");

    // @ts-ignore
    leftArmChain = [
        playerEntity.findByName("LShoulder"),
        playerEntity.findByName("LHand1"),
        playerEntity.findByName("LHand2"),
        playerEntity.findByName("LHandController")
    ];

    // @ts-ignore
    rightArmChain = [
        playerEntity.findByName("RShoulder"),
        playerEntity.findByName("RHand1"),
        playerEntity.findByName("RHand2"),
        playerEntity.findByName("RHandController")
    ];

    // @ts-ignore
    leftLegChain = [
        playerEntity.findByName("LHip1"),
        playerEntity.findByName("LHip"),
        playerEntity.findByName("LShin"),
        playerEntity.findByName("LLegController")
    ];

    // @ts-ignore
    rightLegChain = [
        playerEntity.findByName("RHip1"),
        playerEntity.findByName("RHip"),
        playerEntity.findByName("RShin"),
        playerEntity.findByName("RLegController")
    ];

    const anim = playerEntity.addComponent('anim', { activate: true, speed: 1 }) as pc.AnimComponent;
    anim.loadStateGraph(new pc.AnimStateGraph(fingerGraph));

    const mask: Record<string, boolean> = {};
    for (const boneName of FINGER_BONES) {
        const bone = playerEntity.findByName(boneName);
        if (bone) mask[(bone as any).path] = true;
    }
    anim.baseLayer!.mask = mask;

    const anims = (playerAsset.resource as any).animations as pc.Asset[];
    const gripAsset = anims.find(a => (a.resource as any)?._name === 'grip_ak');
    if (gripAsset) {
        // @ts-ignore
        anim.baseLayer!.assignAnimation('grip', gripAsset.resource);
        anim.baseLayer!.transition('grip', 0);
    }

    const rHand2 = rightArmChain[2] as pc.GraphNode;
    const rHandCtrl = rightArmChain[3] as pc.GraphNode;
    if (rHand2 && rHandCtrl && rHandCtrl.parent !== rHand2) {
        const worldPos = rHandCtrl.getPosition().clone();
        const worldRot = rHandCtrl.getRotation().clone();
        rHand2.addChild(rHandCtrl);
        rHandCtrl.setPosition(worldPos);
        rHandCtrl.setRotation(worldRot);
    }

    const lHand2 = leftArmChain[2] as pc.GraphNode;
    const lHandCtrl = leftArmChain[3] as pc.GraphNode;
    if (lHand2 && lHandCtrl && lHandCtrl.parent !== lHand2) {
        const worldPos = lHandCtrl.getPosition().clone();
        const worldRot = lHandCtrl.getRotation().clone();
        lHand2.addChild(lHandCtrl);
        lHandCtrl.setPosition(worldPos);
        lHandCtrl.setRotation(worldRot);
    }

    const lShin = leftLegChain[2] as pc.GraphNode;
    const lLegCtrl = leftLegChain[3] as pc.GraphNode;
    if (lShin && lLegCtrl && lLegCtrl.parent !== lShin) {
        const worldPos = lLegCtrl.getPosition().clone();
        const worldRot = lLegCtrl.getRotation().clone();
        lShin.addChild(lLegCtrl);
        lLegCtrl.setPosition(worldPos);
        lLegCtrl.setRotation(worldRot);
    }

    const rShin = rightLegChain[2] as pc.GraphNode;
    const rLegCtrl = rightLegChain[3] as pc.GraphNode;
    if (rShin && rLegCtrl && rLegCtrl.parent !== rShin) {
        const worldPos = rLegCtrl.getPosition().clone();
        const worldRot = rLegCtrl.getRotation().clone();
        rShin.addChild(rLegCtrl);
        rLegCtrl.setPosition(worldPos);
        rLegCtrl.setRotation(worldRot);
    }

    headBone.addChild(camera);
    const pos = headBone.getPosition();
    camera.setPosition(pos.x, pos.y + 0.2, pos.z);
    const head = playerEntity.findByName("PlayerHead");
    if (head) head.enabled = false;
});

akAsset.ready((asset) => {
    // @ts-ignore
    const akEntity = asset.resource.instantiateRenderEntity();
    akEntity.name = "ak";
    app.root.addChild(akEntity);
    akEntity.setLocalScale(1.1, 1.1, 1.1);

    AKEntity = akEntity;
    AKHolder = akEntity.findByName("Holder");
    AKGrip = akEntity.findByName("Grip");

    _akForMuzzle = akEntity;
    tryInitMuzzleFlash();
});

const material = new pc.StandardMaterial();
material.diffuse.set(1, 0, 0);
material.shadowCatcher = true;
material.update();

const plane = new pc.Entity('plane');
plane.addComponent('model', {
    type: 'plane'
});
plane.addComponent('render', {
    material: material
});
app.root.addChild(plane);
plane.setPosition(0, 0, 0);
plane.setLocalScale(100, 100, 100);

const wall = new pc.Entity('wall')
wall.addComponent('model', {
    type: 'box'
});
wall.addComponent('render', {
    material: material
});
app.root.addChild(wall);
wall.setPosition(0, 0, 0);
wall.setLocalScale(10, 10, 10);

const wall2 = new pc.Entity('wall')
wall2.addComponent('model', {
    type: 'box'
});
wall2.addComponent('render', {
    material: material
});
app.root.addChild(wall2);
wall2.setPosition(10, 0, 10);
wall2.setLocalScale(10, 10, 10);
