import * as pc from "playcanvas"
import { app, camera } from "./world.ts"

import playerURL from "../public/player1.glb?url";
import akURL from "../public/AK.glb?url";
import glockURL from "../public/glock.glb?url";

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

const glockAsset = new pc.Asset("glockModel", "container", {
    url: glockURL
});

app.assets.add(glockAsset);
app.assets.load(glockAsset);



export let playerEntity: pc.Entity;
export let RHandWrist: any, RHandElbow: any;
export let headBone: any;
// Bone the camera is attached to (Bodycam: chest, not head).
export let cameraAnchor: any;

export let AKEntity: pc.Entity;
export let AKHolder: any;
export let AKGrip: any;

export let glockEntity: pc.Entity;
export let glockHolder: any;

export let leftArmChain: pc.GraphNode[] | null[], rightArmChain: pc.GraphNode[] | null[] = [];
export let leftArmChainsLength: number[], rightArmChainsLength: number[];
export let leftArmPoints: pc.Vec3[], rightArmPoints: pc.Vec3[];

export let sPos: pc.Vec3;

playerAsset.ready((asset) => {
    // @ts-ignore
    playerEntity = asset.resource.instantiateRenderEntity();
    playerEntity.name = "player";
    
    app.root.addChild(playerEntity);
    playerEntity.setPosition(0, 0, 0);
    playerEntity.setLocalScale(1, 1, 1);
    RHandWrist = playerEntity.findByName("RHandController");
    headBone = playerEntity.findByName("Head");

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

    // RHandController was authored as a child of the player root, so rotating
    // arm bones does not move it. Reparent it under RHand2 so CCD IK can converge.
    const rHand2 = rightArmChain[2] as pc.GraphNode;
    const rHandCtrl = rightArmChain[3] as pc.GraphNode;
    if (rHand2 && rHandCtrl && rHandCtrl.parent !== rHand2) {
        const worldPos = rHandCtrl.getPosition().clone();
        const worldRot = rHandCtrl.getRotation().clone();
        rHand2.addChild(rHandCtrl); // removes from old parent
        rHandCtrl.setPosition(worldPos);
        rHandCtrl.setRotation(worldRot);
    }

    const lHand2 = leftArmChain[2] as pc.GraphNode;
    const lHandCtrl = leftArmChain[3] as pc.GraphNode;
    if (lHand2 && lHandCtrl && lHandCtrl.parent !== lHand2) {
        const worldPos = lHandCtrl.getPosition().clone();
        const worldRot = lHandCtrl.getRotation().clone();
        lHand2.addChild(lHandCtrl); // removes from old parent
        lHandCtrl.setPosition(worldPos);
        lHandCtrl.setRotation(worldRot);
    }

    cameraAnchor = headBone;
    cameraAnchor.addChild(camera);
    const pos = headBone!.getPosition();
    camera.setPosition(pos.x, pos.y + 0.2, pos.z);
    const head = playerEntity.findByName("PlayerHead");
    head!.enabled = false

});

akAsset.ready((asset) => {
  // @ts-ignore
    const akEntity = asset.resource.instantiateRenderEntity();
    akEntity.name = "ak";

    // updateGunFollow reparents the active weapon under playerEntity on the
    // first frame and drives its LOCAL transform — keeps the gun glued to the
    // body during strafes while still smoothing aim independently of arm IK.
    //app.root.addChild(akEntity);
    akEntity.setLocalScale(1, 1, 1);

    AKEntity = akEntity;
    AKHolder = akEntity.findByName("Holder");
    AKGrip = akEntity.findByName("Grip");

    // Debug: dump every descendant of the AK so we can see the actual
    // node names authored in the GLB. If "Grip" isn't found, look at the
    // log and use whatever the real grip-marker is called.
    console.log("[AK] children:");
    const walk = (n: pc.GraphNode, d: number) => {
        console.log(" ".repeat(d * 2) + "- " + n.name);
        for (const c of n.children) walk(c, d + 1);
    };
    walk(akEntity, 0);
    console.log("[AK] AKHolder:", AKHolder ? AKHolder.name : "NOT FOUND");
    console.log("[AK] AKGrip:", AKGrip ? AKGrip.name : "NOT FOUND — this is the bug");
});

glockAsset.ready((asset) => {
  // @ts-ignore
    const ge = asset.resource.instantiateRenderEntity();
    ge.name = "glock";
    app.root.addChild(ge);
    ge.setLocalScale(1.2, 1.2, 1.2);

    glockEntity = ge;
    glockHolder = ge.findByName("holder")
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
plane.setLocalScale(10, 10, 10);

