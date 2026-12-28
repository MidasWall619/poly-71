// Integrated circuits and transistors from an imported design (chips.ts): each section is a small SPICE subcircuit
// built from the part's data and laid into the solver with the SPICE engine; its pins are the part's own.
import { MYK } from '../../circuit';
import {
  compText,
  gateText,
  nregText,
  opampText,
  regText,
  shText,
  switchText,
  t555Text,
  shuntText,
  darlText,
  dacText,
  tl494Text,
  mc34063Text,
  pumpText,
  type Chip,
} from '../../chips';
import { readDeck, type Deck } from '../../spice/deck';
import { spiceNumber } from '../../spice/expr';
import { CHIPS, clock, LogicChip, mono } from '../../logic';
import { VT } from '../elements';
import type { PartStamp } from './context';
import { buildDeck } from './spice';

const decks = new Map<string, Deck>();
const read = (text: string) => {
  let d = decks.get(text);
  if (!d) {
    d = readDeck(text, undefined, { title: false });
    decks.set(text, d);
  }
  return d;
};

/** What a SPICE model text holds: a .model card (its name and type) or a .subckt (its name and ports). */
export function modelOf(text: string): { kind: 'model'; name: string; type: string } | { kind: 'subckt'; name: string; ports: string[] } | null {
  const lines = text.replace(/\r/g, '').split('\n').filter(l => !/^\s*\*/.test(l)),
    flat = lines.join('\n').replace(/\n\s*\+/g, ' ');
  // the top subcircuit: the first that no other one calls (a file may hold helpers before or after it)
  const subs = [...flat.matchAll(/^\s*\.subckt\s+(\S+)\s+([^\n]*)$/gim)],
    called = new Set([...flat.matchAll(/^\s*x\S*\s+[^\n]*?\s(\S+)(\s+params:[^\n]*|(\s+\w+=\S+)*)\s*$/gim)].map(m => m[1].toLowerCase())),
    sub = subs.find(m => !called.has(m[1].toLowerCase())) ?? subs[0];
  if (sub) {
    const ports = sub[2].replace(/\bparams:.*$/i, '').trim().split(/\s+/).filter(t => !t.includes('='));
    return { kind: 'subckt', name: sub[1], ports };
  }
  const m = /^\s*\.model\s+(\S+)\s+([a-z]+)/im.exec(flat);
  return m ? { kind: 'model', name: m[1], type: m[2].toLowerCase() } : null;
}

/** Lays a deck into the part: node "n<k>" is the part's pin pins[k]. */
function lay(ctx: PartStamp, text: string, pins: string[]) {
  const deck = read(text);
  for (const w of deck.warn) ctx.host.warn.push(`${ctx.refNow}: ${w}`);
  return buildDeck(ctx, deck, name => {
    const m = /^n(\d+)$/.exec(name);
    return m ? ctx.e(pins[+m[1]]) : undefined;
  });
}

/** Part kinds that act as 'chip'. */
export function stampChip(ctx: PartStamp): void {
  const { p0, D, has, text, need, refNow, host, add } = ctx,
    chip = MYK[p0.kind]?.chip as Chip | undefined;
  need(!!chip, 'has no pinout');
  const c = chip!,
    pins: string[] = [],
    at = (pin: string | undefined, what: string) => {
      need(!!pin, `has no ${what} pin`);
      let k = pins.indexOf(pin!);
      if (k < 0) k = pins.push(pin!) - 1;
      return `n${k}`;
    },
    sh = (role: string) => at(c.shared[role], role);
  let body = '';
  switch (c.family) {
    case 'opamp':
      body = opampText(D) + c.units.map((u, i) => `X${i} ${at(u['+'], '+')} ${at(u['-'], '−')} ${at(u.out, 'output')} ${sh('V+')} ${sh('V-')} FFOPAMP\n`).join('');
      break;
    case 'comp': {
      const gnd = c.shared.GND ?? c.shared['V-'];
      body =
        compText(D) +
        c.units.map((u, i) => `X${i} ${at(u['+'], '+')} ${at(u['-'], '−')} ${at(u.out, 'output')} ${at(u.emit ?? gnd, 'ground')} ${sh('V+')} FFCOMP\n`).join('');
      break;
    }
    case 't555': {
      const u = c.units[0];
      body = t555Text(D) + `X0 ${sh('GND')} ${at(u.trig, 'trigger')} ${at(u.out, 'output')} ${at(u.rst, 'reset')} ${at(u.cont, 'control')} ${at(u.thres, 'threshold')} ${at(u.dis, 'discharge')} ${sh('VDD')} FF555\n`;
      break;
    }
    case 'ota': {
      const m = modelOf(text('model'));
      need(m?.kind === 'subckt' && m.ports.length === 9, "has a model that isn't a subcircuit with nine pins (bias, diode bias, +, −, out, V−, buffer in, buffer out, V+)");
      const name = m!.name;
      body =
        text('model') +
        '\n' +
        c.units
          .map((u, i) => `X${i} ${at(u.abc, 'bias')} ${at(u.dbias, 'diode bias')} ${at(u['+'], '+')} ${at(u['-'], '−')} ${at(u.out, 'output')} ${sh('V-')} ${at(u.bin, 'buffer in')} ${at(u.bout, 'buffer out')} ${sh('V+')} ${name}\n`)
          .join('');
      break;
    }
    case 'reg': {
      const u = c.units[0],
        adj = has('vref');
      body = regText(D, has) + `X0 ${at(u.in, 'IN')} ${at(u.out, 'OUT')} ${adj ? at(u.adj, 'ADJ') : at(u.gnd, 'GND')} FFREG\n`;
      break;
    }
    case 'nreg': {
      const u = c.units[0],
        adj = has('vref');
      body = nregText(D, has) + `X0 ${at(u.in, 'IN')} ${at(u.out, 'OUT')} ${adj ? at(u.adj, 'ADJ') : at(u.gnd, 'GND')} FFNREG\n`;
      break;
    }
    case 'shunt': {
      const u = c.units[0];
      body = shuntText(D) + `X0 ${at(u.ref, 'REF')} ${at(u.a, 'anode')} ${at(u.k, 'cathode')} FFSHUNT\n`;
      break;
    }
    case 'darl':
      body = darlText(D) + c.units.map((u, i) => `X${i} ${at(u.i, 'input')} ${at(u.o, 'output')} ${sh('GND')} ${sh('COM')} FFDARL\n`).join('');
      break;
    case 'dac': {
      const u = c.units[0],
        nb = c.n!;
      body =
        dacText(D, nb) +
        `X0 ${at(u.out1, 'OUT1')} ${at(u.out2, 'OUT2')} ${at(u.ref, 'REF')} ${at(u.rfb, 'RFB')} ${sh('GND')} ${Array.from({ length: nb }, (_, k) => at(u[`b${k}`], `bit ${k}`)).join(' ')} FFDAC\n`;
      break;
    }
    case 'pwm': {
      const u = c.units[0];
      if (c.fn === 'tl494')
        body =
          tl494Text(D) +
          `X0 ${['1IN+', '1IN-', '2IN+', '2IN-', 'FB', 'DTC', 'CT', 'RT', 'C1', 'E1', 'C2', 'E2', 'OUTCTRL', 'REF'].map(r => at(u[r], r)).join(' ')} ${sh('VCC')} ${sh('GND')} FF494\n`;
      else
        body = mc34063Text(D) + `X0 ${['swc', 'swe', 'ct', 'fb', 'ipk', 'drvc'].map(r => at(u[r], r)).join(' ')} ${sh('VCC')} ${sh('GND')} FF34063\n`;
      break;
    }
    case 'pump': {
      const u = c.units[0];
      body = pumpText(D) + `X0 ${at(u.capp, 'CAP+')} ${at(u.capm, 'CAP−')} ${at(u.out, 'VOUT')} ${sh('VDD')} ${sh('GND')} FF7660\n`;
      break;
    }
    case 'rnet': {
      // each resistor at the value the part's value names (one value for all)
      const r = netOhms(p0.value);
      need(r !== null && r > 0, 'has no resistance in its value (write it as "8 x 10k" or "10k")');
      for (const u of c.units) ctx.res(ctx.e(u.a), ctx.e(u.b), r!, true);
      return;
    }
    case 'ntc': {
      const r = netOhms(p0.value);
      need(r !== null && r > 0, 'has no resistance in its value');
      ctx.res(ctx.e(c.units[0].a), ctx.e(c.units[0].b), r!, true);
      host.warn.push(`${refNow}: a thermistor at its 25 °C resistance; its self-heating isn't simulated.`);
      return;
    }
    case 'leds': {
      // each segment an LED from its own data, between its pin and the common pin(s)
      const com = Object.values(c.shared)[0];
      for (const [i, u] of c.units.entries()) {
        const nm = `${refNow} segment ${i + 1}`;
        const an = c.common === 'ca' ? ctx.e(com) : ctx.e(u.seg),
          k = c.common === 'ca' ? ctx.e(u.seg) : ctx.e(com),
          mid = ctx.nn();
        ctx.res(mid, k, D('rs'), false);
        add(host.diodes, { a: an, b: mid, is: D('is'), nvt: D('n') * VT, vl: 0, ref: nm });
      }
      return;
    }
    case 'nixie': {
      // each digit a neon glow between the anode and its cathode, from the tube's data
      for (const u of c.units)
        ctx.sw(ctx.e(c.shared.A), ctx.e(u.k), false, 'neon', 1 / (D('rd') * 1e3), 1 / (D('roff') * 1e9), { strike: D('vs'), maint: D('vm'), iext: D('iext') * 1e-6, i: 0 });
      return;
    }
    case 'digital': {
      const fn = c.fn === 'mono' ? mono(D('vtim') / 100) : c.fn === 'clock' ? clock(D('freq') * 1e6) : CHIPS[c.fn!];
      need(!!fn, `is a logic chip FurForm has no function for (${c.fn})`);
      const roles = Object.keys(c.units[0]),
        nodes = roles.map(r => ctx.e(c.units[0][r]));
      let mem: Uint8Array | undefined;
      if (c.fn === 'rom') {
        if (ctx.hasText('image')) mem = memImage(text('image'));
        else {
          mem = new Uint8Array(1 << 15).fill(0xff);
          host.warn.push(`${refNow} has no memory image, so it reads as erased (every byte FF).`);
        }
      }
      const schmitt = c.fn === 'schmitt6';
      const dev = new LogicChip(
        refNow,
        [...roles, 'VDD', 'VSS'],
        [...nodes, ctx.e(c.shared.VDD), ctx.e(c.shared.VSS)],
        fn!,
        {
          vth: schmitt ? 0.5 : (D('vil') + D('vih')) / 200,
          rout: D('rout'),
          ...(schmitt ? { hyst: [D('vtp') / 100, D('vtn') / 100] as [number, number] } : {}),
        },
        mem,
      );
      host.devices.push(dev);
      return;
    }
    case 'logic': {
      const two = c.units.some(u => u.b);
      body =
        gateText(D, c.gate!, two) +
        c.units.map((u, i) => `X${i} ${at(u.a, 'input')} ${two ? at(u.b, 'input') + ' ' : ''}${at(u.y, 'output')} ${sh('VDD')} ${sh('VSS')} FFGATE\n`).join('');
      break;
    }
    case 'asw': {
      const vth = D('vctl');
      if (c.units[0].A) {
        // CD4051B / CD4053B: a channel is on when the address selects it and INH is low; levels against VSS
        const bits = (u: Record<string, string>) => ['A', 'B', 'C'].filter(b => u[b]);
        let txt = '';
        c.units.forEach((u, i) => {
          const sel = +u.sel,
            names = [...bits(u).map(b => `c${b.toLowerCase()}`), 'inh', 'vss'],
            ctl = [...bits(u).map(b => at(u[b], b)), sh('INH'), sh('VSS')],
            cond = bits(u)
              .map((b, k) => `((V(c${b.toLowerCase()},vss)>${vth})?1:0)==${(sel >> k) & 1}`)
              .join('&&');
          txt += switchText(D, `((${cond})&&(V(inh,vss)<${vth}))?1:0`, names, `FFSW${i}`);
          txt += `X${i} ${at(u.a, 'common')} ${at(u.b, 'channel')} ${ctl.join(' ')} FFSW${i}\n`;
        });
        body = txt;
      } else {
        // DG211 / DG212: each switch by its own input, against GND
        const gnd = sh('GND');
        body =
          switchText(D, `(V(ctl,gnd)${c.onHigh ? '>' : '<'}${vth})?1:0`, ['ctl', 'gnd']) +
          c.units.map((u, i) => `X${i} ${at(u.a, 'S')} ${at(u.b, 'D')} ${at(u.ctl, 'IN')} ${gnd} FFSW\n`).join('');
      }
      break;
    }
    case 'sh': {
      const u = c.units[0];
      body = shText(D) + `X0 ${at(u.in, 'input')} ${at(u.out, 'output')} ${at(u.ch, 'hold capacitor')} ${at(u.logic, 'logic')} ${at(u.ref, 'logic reference')} ${sh('V+')} ${sh('V-')} FFSH\n`;
      break;
    }
    case 'heater': {
      // two halves at the hot resistance; no SPICE needed
      const u = c.units[0],
        r = D('vh') / 2 / D('ih');
      ctx.res(ctx.e(u.a), ctx.e(u.ct), r, false);
      ctx.res(ctx.e(u.ct), ctx.e(u.b), r, false);
      return;
    }
    case 'bjt':
    case 'jfet':
    case 'mos': {
      const src = text('model'),
        m = modelOf(src),
        u = c.units[0],
        ord = c.family === 'bjt' ? ['c', 'b', 'e'] : ['d', 'g', 's'];
      need(!!m, "has a model with no .model or .subckt line in it");
      const nodes = ord.map(r => at(u[r], r.toUpperCase()));
      if (m!.kind === 'model' && m!.type === 'vdmos') {
        const v = vdmosText(src);
        need(!!v, 'has a VDMOS model FurForm could not read');
        body = v! + `\nX0 ${nodes.join(' ')} FFVDMOS\n`;
        host.warn.push(`${refNow}: a power MOSFET (VDMOS) model, run as a level 1 MOSFET with its resistances, body diode and capacitances; its gate–drain capacitance is the mean of CGDMAX and CGDMIN, and its subthreshold slope isn't modelled.`);
      } else if (m!.kind === 'subckt') {
        need(m!.ports.length === 3 || (c.family === 'mos' && m!.ports.length === 4), `has a subcircuit model with ${m!.ports.length} pins; it needs ${ord.join(', ').toUpperCase()}`);
        body = src + `\nX0 ${nodes.join(' ')}${m!.ports.length === 4 ? ' ' + nodes[2] : ''} ${m!.name}\n`;
      } else {
        const want = { bjt: ['npn', 'pnp'], jfet: ['njf', 'pjf'], mos: ['nmos', 'pmos'] }[c.family];
        need(want.includes(m!.type), `has a .model of type ${m!.type.toUpperCase()}, not ${want.join(' or ').toUpperCase()}`);
        const letter = { bjt: 'Q', jfet: 'J', mos: 'M' }[c.family];
        body = src + `\n${letter}0 ${nodes.join(' ')}${c.family === 'mos' ? ' ' + nodes[2] : ''} ${m!.name}\n`;
      }
      break;
    }
  }
  try {
    lay(ctx, body, pins);
  } catch (err) {
    throw new Error(`${refNow} ${p0.value}: ${(err as Error).message}`);
  }
}

/** A diode whose data holds a SPICE model: laid in as that model, between its anode and cathode. */
export function stampDiodeModel(ctx: PartStamp): void {
  const src = ctx.text('model'),
    m = modelOf(src);
  ctx.need(!!m, 'has a model with no .model or .subckt line in it');
  const body =
    m!.kind === 'subckt' ? `${src}\nX0 n0 n1 ${m!.name}\n` : (ctx.need(m!.type === 'd', `has a .model of type ${m!.type.toUpperCase()}, not D`), `${src}\nD0 n0 n1 ${m!.name}\n`);
  try {
    lay(ctx, body, ['a', 'k']);
  } catch (err) {
    throw new Error(`${ctx.refNow} ${ctx.p0.value}: ${(err as Error).message}`);
  }
}

/** A resistance from a network's or thermistor's value: "8 x 10k", "eight 3.3 k", "470 ohm", a Bourns code
 *  (4610X-101-104 is 10 × 10^4), or a plain value. */
export function netOhms(v: string): number | null {
  const bourns = /\b4\d{3}[A-Z]-\d{3}-(\d)(\d)(\d)/.exec(v);
  if (bourns) return (+bourns[1] * 10 + +bourns[2]) * 10 ** +bourns[3];
  const m = /(\d+(?:\.\d+)?)\s*(k|K|M|meg|Meg)?\s*(?:ohm|Ω|resistor|\b)/.exec(v.replace(/^\s*\d+\s*(x|separate)\s*/i, '').replace(/^(eight|seven|nine|six|four)\s+/i, '').replace(/^\D*?(?=\d)/, ''));
  if (!m) return null;
  const x = +m[1] * (m[2] ? (/^k$/i.test(m[2]) ? 1e3 : 1e6) : 1);
  return x > 0 ? x : null;
}
/** A memory image from the Data panel: hex digits (spaces and line breaks ignored), or base64 after "base64:". */
export function memImage(t: string): Uint8Array {
  if (/^base64:/.test(t)) {
    const b = atob(t.slice(7).trim());
    return Uint8Array.from(b, ch => ch.charCodeAt(0));
  }
  const h = t.replace(/[^0-9a-f]/gi, '');
  const out = new Uint8Array(h.length >> 1);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(h.substr(2 * i, 2), 16);
  return out;
}

/** A power MOSFET's VDMOS .model card (ngspice's), as a subcircuit FurForm runs: a level 1 MOSFET with the same KP,
 *  VTO and LAMBDA, the gate, drain and source resistances, the body diode (IS, N, RB, CJO, TT), CGS, and a gate-drain
 *  capacitance fixed at the mean of CGDMAX and CGDMIN (FurForm has no voltage-dependent one). "pchan" makes it
 *  P-channel. Ports: drain, gate, source. */
export function vdmosText(card: string): string | null {
  const flat = card.replace(/\r/g, '').replace(/\n\s*\+/g, ' ');
  const m = /^\s*\.model\s+(\S+)\s+vdmos\b\s*\(?([^)]*)\)?/im.exec(flat);
  if (!m) return null;
  const body = m[2],
    p = /\bpchan\b/i.test(body),
    kv = new Map<string, string>();
  for (const x of body.matchAll(/([a-z_]+)\s*=\s*([-+]?[\d.]+(?:e[-+]?\d+)?[a-z]*)/gi)) kv.set(x[1].toLowerCase(), x[2]);
  const g = (k: string, d: string) => kv.get(k) ?? d,
    sp = (k: string) => kv.get(k);
  const vto = g('vto', '0'),
    kp = g('kp', '1'),
    lam = g('lambda', '0');
  const cg = (() => {
    const a = sp('cgdmax'),
      b = sp('cgdmin');
    return a && b ? String((spiceNumber(a) + spiceNumber(b)) / 2) : (a ?? b);
  })();
  const D = p ? 'di si' : 'si di'; // the body diode: source to drain (N), drain to source (P)
  return `.subckt FFVDMOS d g s
Rg g gi ${g('rg', '1e-3')}
Rd d di ${g('rd', '1e-3')}
Rs s si ${g('rs', '1e-3')}
M0 di gi si si FFVDM L=1 W=1
.model FFVDM ${p ? 'PMOS' : 'NMOS'}(LEVEL=1 KP=${kp} VTO=${vto} LAMBDA=${lam})
${sp('cgs') ? `Cgs gi si ${sp('cgs')}\n` : ''}${cg ? `Cgd gi di ${cg}\n` : ''}Db ${D.split(' ')[0]} db FFVDB
Rb db ${D.split(' ')[1]} ${g('rb', '1e-3')}
.model FFVDB D(IS=${g('is', '1e-14')} N=${g('n', '1')}${sp('cjo') ? ` CJO=${sp('cjo')}` : ''}${sp('tt') ? ` TT=${sp('tt')}` : ''})
.ends
`;
}
