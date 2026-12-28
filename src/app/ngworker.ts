// The bundled ngspice engine (compiled to WebAssembly, MIT licence), loaded only when asked for. Runs entirely on this machine.
let sim: any = null,
  busy: Promise<unknown> = Promise.resolve();
const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
self.onmessage = ({ data: d }: MessageEvent<{ id: number; netlist: string }>) => {
  busy = busy.then(async () => {
    try {
      if (!sim) {
        const { Simulation } = await import('eecircuit-engine');
        sim = new Simulation();
        await sim.start();
      }
      sim.setNetList(d.netlist);
      const r = await sim.runSim(),
        err = (sim.getError?.() ?? []).filter((l: string) => /error|fail|singular|too small/i.test(l));
      const vecs = r.data.map((v: any) => ({
        name: String(v.name).toLowerCase(),
        re: Float64Array.from(v.values, (x: any) => (typeof x === 'number' ? x : x.real)),
        im:
          typeof r.data[0]?.values?.[0] === 'number' && typeof v.values[0] === 'number'
            ? null
            : Float64Array.from(v.values, (x: any) => (typeof x === 'number' ? 0 : x.img)),
      }));
      post({ id: d.id, ok: { vecs, points: r.numPoints, errors: err.slice(0, 8) } });
    } catch (e) {
      sim = null;
      post({ id: d.id, err: e instanceof Error ? e.message : String(e) });
    }
  });
};
