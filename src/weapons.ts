export type Weapon = {
    name: string;
    magSize: number;
    fireRate: number;
    reloadTime: number;
    ammoInMag: number;
    isReloading: boolean;
    reloadElapsed: number;
};

export const AK: Weapon = {
    name: "AK",
    magSize: 30,
    fireRate: 0.1,
    reloadTime: 2.2,
    ammoInMag: 30,
    isReloading: false,
    reloadElapsed: 0,
};

export const currentWeapon: Weapon = AK;

export function startReload(w: Weapon) {
    if (w.isReloading || w.ammoInMag === w.magSize) return;
    w.isReloading = true;
    w.reloadElapsed = 0;
}

export function tickReload(w: Weapon, deltaTime: number) {
    if (!w.isReloading) return;
    w.reloadElapsed += deltaTime;
    if (w.reloadElapsed >= w.reloadTime) {
        w.ammoInMag = w.magSize;
        w.isReloading = false;
        w.reloadElapsed = 0;
    }
}
