import * as pc from "playcanvas"
import { app, camera } from "./world.ts"

import playerURL from "../public/player1.glb?url";
import akURL from "../public/AK.glb?url";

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



export let playerEntity: pc.Entity;
export let RHandWrist: any, RHandElbow: any;
export let headBone: any;

export let AKEntity: pc.Entity;
export let AKHolder: any;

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
    leftArmChainsLength = [
        playerEntity.findByName("LShoulder")!.getPosition().distance(playerEntity.findByName("LHand1")!.getPosition()),
        playerEntity.findByName("LHand1")!.getPosition().distance(playerEntity.findByName("LHand2")!.getPosition()),
        playerEntity.findByName("LHand2")!.getPosition().distance(playerEntity.findByName("LHandController")!.getPosition())
    ];
    leftArmPoints = [
        playerEntity.findByName("LShoulder")!.getPosition(),
        playerEntity.findByName("LHand1")!.getPosition(),
        playerEntity.findByName("LHand2")!.getPosition(),
        playerEntity.findByName("LHandController")!.getPosition()
    ]

    // @ts-ignore
    rightArmChain = [
        playerEntity.findByName("RShoulder"),
        playerEntity.findByName("RHand1"),
        playerEntity.findByName("RHand2"),
        playerEntity.findByName("RHandController")
    ];
    rightArmChainsLength = [
        playerEntity.findByName("RShoulder")!.getPosition().distance(playerEntity.findByName("RHand1")!.getPosition()),
        playerEntity.findByName("RHand1")!.getPosition().distance(playerEntity.findByName("RHand2")!.getPosition()),
        playerEntity.findByName("RHand2")!.getPosition().distance(playerEntity.findByName("RHandController")!.getPosition())
    ];
    rightArmPoints = [
        playerEntity.findByName("RShoulder")!.getPosition(),
        playerEntity.findByName("RHand1")!.getPosition(),
        playerEntity.findByName("RHand2")!.getPosition(),
        playerEntity.findByName("RHandController")!.getPosition()
    ]

    sPos = playerEntity.findByName("RShoulder")!.getPosition().clone();

    headBone.addChild(camera);
    const pos = headBone!.getPosition();
    camera.setPosition(pos.x, pos.y + 0.2, pos.z);
    const head = playerEntity.findByName("PlayerHead");
    head!.enabled = false

});

akAsset.ready((asset) => {
  // @ts-ignore
    const akEntity = asset.resource.instantiateRenderEntity();
    akEntity.name = "ak";
    
    app.root.addChild(akEntity);
    akEntity.setLocalScale(1, 1, 1);
    RHandWrist.addChild(akEntity);
    akEntity.setPosition(-0.66, 0.98, 0.2);
    akEntity.setLocalEulerAngles(-80, 180, 0);

    AKHolder = akEntity.findByName("Holder");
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

