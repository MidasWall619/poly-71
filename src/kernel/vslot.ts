// The OpenBuilds V-Slot 20 series profile. This file alone is under CC BY-SA 4.0, not FurForm's MIT licence:
// "This design incorporates OpenBuilds, LLC design work(s) shared Open Source under the CC BY-SA 4.0 License."
// Its sizes are from Matthew Yates' parametric OpenBuilds models (github.com/matthew-yates/openbuildsParts,
// vSlots.scad), taken from the CAD models OpenBuilds published on GrabCAD.
import * as replicad from 'replicad';

type P2 = [number, number];
const poly = (p: number[][]) => {
  let q = replicad.draw(p[0] as P2);
  for (const x of p.slice(1)) q = q.lineTo(x as P2);
  return q.close();
};

/**
 * The OpenBuilds V-Slot 20 series profile, cells of 20 × 20 side by side. Every size is from the parametric V-Slot
 * models by Matthew Yates (github.com/matthew-yates/openbuildsParts), made from OpenBuilds' own CAD files.
 * "This design incorporates OpenBuilds, LLC design work(s) shared Open Source under the CC BY-SA 4.0 License."
 */
export function vslotProfile(cells: number, hole: number) {
  const W = 20 * cells;
  // one corner, in the cell's own frame (corner at the origin): lips with the V face, the corner block and its web
  const corner = () => {
    let c = replicad
      .drawCircle(0.5)
      .translate(0.5, 0.5)
      .fuse(
        poly([
          [0.5, 0],
          [5.42, 0],
          [6.875, 1.455],
          [6.875, 1.8],
          [0.5, 1.8],
        ]),
      )
      .fuse(
        poly([
          [0, 0.5],
          [0, 5.42],
          [1.455, 6.875],
          [1.8, 6.875],
          [1.8, 0.5],
        ]),
      )
      .fuse(replicad.drawRectangle(2.7, 2.7).translate(1.8 + 1.35, 1.8 + 1.35));
    // the diagonal web from the corner block in to the core
    const k = Math.SQRT1_2;
    c = c.fuse(
      poly([
        [4.5, 3.44],
        [4.5 + 3.763 * k, 3.44 + 3.763 * k],
        [4.5 + 3.763 * k - 1.5 * k, 3.44 + 3.763 * k + 1.5 * k],
        [4.5 - 1.5 * k, 3.44 + 1.5 * k],
      ]),
    );
    return c;
  };
  const place = (d: any, x: number, y: number, rot: number) => d.rotate(rot, [0, 0]).translate(x, y);
  let prof = place(corner(), 0, 0, 0)
    .fuse(place(corner(), W, 0, 90))
    .fuse(place(corner(), W, 20, 180))
    .fuse(place(corner(), 0, 20, 270));
  // the core of each cell, with its centre hole (the model's 0.3 mm marking notches on the core are left out)
  for (let i = 0; i < cells; i++) prof = prof.fuse(replicad.drawRectangle(7.8, 7.8).translate(10 + 20 * i, 10));
  // between cells, the shared wall: lips top and bottom with their webs into the cores
  for (let i = 1; i < cells; i++) {
    const mid = () => {
      const k = Math.SQRT1_2;
      return poly([
        [-5.42, 0],
        [5.42, 0],
        [6.875, 1.455],
        [6.875, 1.8],
        [-6.875, 1.8],
        [-6.875, 1.455],
      ])
        .fuse(replicad.drawRectangle(1.8, 1.961).translate(3.6, 1.8 + 0.98))
        .fuse(replicad.drawRectangle(1.8, 1.961).translate(-3.6, 1.8 + 0.98))
        .fuse(
          poly([
            [2.7, 3.761],
            [2.7 + 1.5 * k, 3.761 - 1.5 * k + 1.5 * k * 0],
            [2.7 + 1.5 * k + 4.808 * k, 3.761 - 1.5 * k + 4.808 * k],
            [2.7 + 4.808 * k, 3.761 + 4.808 * k],
          ]),
        )
        .fuse(
          poly([
            [-2.7, 3.761],
            [-2.7 - 1.5 * k, 3.761 - 1.5 * k],
            [-2.7 - 1.5 * k - 4.808 * k, 3.761 - 1.5 * k + 4.808 * k],
            [-2.7 - 4.808 * k, 3.761 + 4.808 * k],
          ]),
        );
    };
    prof = prof.fuse(place(mid(), 20 * i, 0, 0)).fuse(place(mid(), 20 * i, 20, 180));
  }
  for (let i = 0; i < cells; i++) if (hole > 0) prof = prof.cut(replicad.drawCircle(hole).translate(10 + 20 * i, 10));
  return prof.translate(-W / 2, -10);
}
