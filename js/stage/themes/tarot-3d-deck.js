/**
 * 星灯りタロットの3D演出: 飾りの4枚と、主役の1枚に重ねる光（裏の模様が下から灯る帯・金の縁）。
 * 飾りの4枚は「裏面だけ」: 表面（結果の文字）を持たない（-Z 側の面も金の小口の材質）。ジオメトリと裏の画像・環境マップは主役と共用し、
 * 材質（濃さを別々に動かすため）だけ別に持つ。後始末は場面全体の traverse（同じ物は1回だけ dispose する）。
 * 読み込み時に THREE も DOM も触らない。
 */
(function (root) {
    'use strict';

    const CARD_W = 2.0, CARD_H = 3.0, CARD_D = 0.045;
    const EDGE_PAD = 0.28; // 金の縁の板が、カードより周りに大きい量

    /**
     * 飾りの4枚。o = { geo（主役と共用の BoxGeometry）, backTex, env }。
     * 戻り値 = { group, cards, mats, update(t, dx) }。update は姿勢と濃さを当てはめ、濃さが 0 になった枚は visible=false にする
     */
    function createDecoys(THREE, o) {
        const M = root.StageTarotMotion;
        const group = new THREE.Group();
        const base = { metalness: 0.85, roughness: 0.25, envMap: o.env, envMapIntensity: 1.3, emissive: 0x4a3508, transparent: true, opacity: 0, color: 0xe8c872 };
        const side = new THREE.MeshStandardMaterial(base);
        const back = new THREE.MeshStandardMaterial({
            color: 0xffffff, metalness: 0.3, roughness: 0.4, map: o.backTex, envMap: o.env, envMapIntensity: 0.6,
            emissive: 0xffffff, emissiveMap: o.backTex, emissiveIntensity: 0.22, transparent: true, opacity: 0
        });
        const mats = [side, back];
        const cards = M.DECOYS.map((id) => {
            const mesh = new THREE.Mesh(o.geo, [side, side, side, side, back, side]); // 手前（+Z）が裏面。奥（-Z）の面も金の小口で、結果の文字は持たない
            group.add(mesh); // 最初は visible のまま（シェーダーの事前コンパイルに含めるため）。最初の update で見え方が決まる
            return { id, mesh };
        });
        function update(t, dx) {
            cards.forEach((c) => {
                const p = M.decoyPose(c.id, t, dx);
                c.mesh.visible = p.opacity > 0.002;
                if (!c.mesh.visible) return;
                c.mesh.position.set(p.x, p.y, p.z);
                c.mesh.rotation.set(p.rx, p.ry, p.rz);
            });
            const op = M.decoyOpacity(t);
            mats.forEach((m) => { m.opacity = op; });
        }
        return { group, cards, mats, update };
    }

    /**
     * 主役の1枚に重ねる光。card（Mesh）の子として付ける。
     * sweep = 裏の模様の上に、同じ画像を足し合わせる板（alphaMap の帯が下から上へ登る。カードと同じ大きさなので縁は切れない）。
     * edge  = カードの背後の、金の縁のほのかな灯り（通常の合成。縁に届く前に消える形）。
     * 戻り値 = { update(t) }
     */
    function createMainFx(THREE, F, o) {
        const M = root.StageTarotMotion;
        const sweepTex = F.sweepTexture(o.flat);
        const sweep = new THREE.Mesh(
            new THREE.PlaneGeometry(CARD_W, CARD_H),
            new THREE.MeshBasicMaterial({ map: o.backTex, alphaMap: sweepTex, color: new THREE.Color(1.7, 1.5, 1.1), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0, toneMapped: false })
        );
        sweep.position.z = CARD_D / 2 + 0.003; // 裏面（+Z）のすぐ手前
        sweep.renderOrder = 1;
        o.card.add(sweep);
        const edge = new THREE.Mesh(
            new THREE.PlaneGeometry(CARD_W + EDGE_PAD * 2, CARD_H + EDGE_PAD * 2),
            new THREE.MeshBasicMaterial({ map: F.edgeTexture(o.flat), transparent: true, depthWrite: false, opacity: 0, toneMapped: false })
        );
        edge.position.z = -0.03; // カードの背後
        o.card.add(edge);
        function update(t) {
            const sw = M.sweep(t), lit = t >= M.T.gather && t < M.T.flip + 0.05;
            sweep.visible = lit;
            if (lit) { sweepTex.offset.y = 0.5 - 1.3 * sw; sweep.material.opacity = M.c01((t - M.T.gather) / 0.3); }
            const e = M.edge(t);
            edge.visible = e > 0.002;
            if (edge.visible) edge.material.opacity = 0.75 * e;
            return { sweep: sw, edge: e };
        }
        return { update, sweep, edge };
    }

    root.StageTarotDeck = { createDecoys, createMainFx, CARD_W, CARD_H, CARD_D };
})(typeof globalThis !== 'undefined' ? globalThis : this);
