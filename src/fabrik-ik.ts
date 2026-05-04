import * as pc from "playcanvas";

export function IK(points: pc.Vec3[], target: pc.Vec3, lengths: number[], origin: pc.Vec3, bones: pc.GraphNode[] | null[]) {
    const tempDir = new pc.Vec3();
    const iterations = 15;

    // 1. СТАНДАРТНЫЙ FABRIK (Математический расчет позиций)
    for (let iter = 0; iter < iterations; iter++) {
        points[points.length - 1].copy(target);
        for (let i = points.length - 2; i >= 0; i--) {
            tempDir.sub2(points[i], points[i + 1]).normalize().mulScalar(lengths[i]);
            points[i].add2(points[i + 1], tempDir);
        }

        points[0].copy(origin); 
        for (let i = 0; i < points.length - 1; i++) {
            tempDir.sub2(points[i + 1], points[i]).normalize().mulScalar(lengths[i]);
            points[i + 1].add2(points[i], tempDir);
        }
    }

    // 2. ПРИМЕНЕНИЕ С ОБНОВЛЕНИЕМ ЦЕПОЧКИ (Чтобы не было отрывов)
    for (let i = 0; i < bones.length; i++) {
        const bone = bones[i];
        if (!bone) continue;

        // Ставим кость в позицию, которую определил расчет (или ее родитель)
        if (i > 0) {
            bone.setPosition(points[i]);
        }

        const nextPos = points[i + 1];
        if (nextPos) {
            // Ориентируем кость на следующую точку
            bone.lookAt(nextPos, pc.Vec3.UP);
            bone.rotateLocal(90, 180, 0); 

            // ПРИМЕНЯЕМ ОГРАНИЧЕНИЯ
            if (bone.name === "RHand2") {
                let angles = bone.getLocalEulerAngles();
                // Зажимаем углы
                angles.x = pc.math.clamp(angles.x, 0, 10);
                angles.y = pc.math.clamp(angles.y, -10, 10);
                angles.z = pc.math.clamp(angles.z, -10, 10);
                bone.setLocalEulerAngles(angles);

                // --- КРИТИЧЕСКИЙ МОМЕНТ ДЛЯ ПРЕДОТВРАЩЕНИЯ ОТРИВА ---
                // После того как мы ограничили угол, реальный "конец" этой кости 
                // сместился в пространстве. Нам нужно обновить позицию следующей точки (points[i+1]),
                // чтобы следующая итерация цикла i+1 поставила следующую кость в ПРАВИЛЬНОЕ место.
                
                // Насильно обновляем матрицы трансформации кости
                // @ts-ignore
                bone._updateWorldMatrix(); 
                
                // Теперь находим, где оказался кончик кости после ограничения угла.
                // В большинстве моделей кость "растет" по локальной оси Y. 
                // Мы берем локальный вектор (0, длина_кости, 0) и переводим его в мировые координаты.
                const offset = new pc.Vec3(0, lengths[i], 0);
                const nextWorldPos = bone.getWorldTransform().transformPoint(offset);
                
                // Обновляем точку в массиве, чтобы следующая кость в цикле i+1 
                // приклеилась к этому новому положению.
                points[i+1].copy(nextWorldPos);
            }
        }
    }
}