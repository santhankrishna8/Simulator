import { BATTERIES, CATALOG, formatSI, type PartType } from "@/sim/catalog";
import type { Doc, Part } from "@/sim/model";
import { buildNets } from "@/lessons/nets";

/**
 * The circuit as a schematic needs it: one element per part, with only the connections that are in
 * use, and one net per electrical connection. Where things sit on the bench is gone by here.
 */

/** Legs that are one connection inside the part, so the drawing shows them as one. */
const JOINED: Partial<Record<string, string[][]>> = {
  uno: [["gnd1", "gnd2", "gnd3"], ["a4", "sda"], ["a5", "scl"], ["5v", "ioref"]],
  sevenseg: [["com1", "com2"]],
  button: [["a1", "a2"], ["b1", "b2"]],
};

/** Parts drawn between two points, with their pins in the symbol's order. */
const TWO: Partial<Record<string, [string, string]>> = {
  resistor: ["a", "b"], ldr: ["a", "b"], led: ["anode", "cathode"], diode: ["anode", "cathode"], zener: ["anode", "cathode"], inductor: ["a", "b"],
  capacitor: ["pos", "neg"], buzzer: ["pos", "neg"], motor: ["pos", "neg"], meter: ["v", "com"],
  battery9v: ["pos", "neg"], batteryAA2: ["pos", "neg"], batteryAA4: ["pos", "neg"], coincell: ["pos", "neg"],
  button: ["a1", "b1"],
};

/** Parts with one connection at the side and one at each end: side, top, bottom. */
const TRI: Partial<Record<string, [string, string, string]>> = {
  npn: ["b", "c", "e"], nmos: ["g", "d", "s"], pot: ["w", "a", "b"], switch: ["com", "p1", "p2"],
};

const PREFIX: Partial<Record<string, string>> = {
  resistor: "R", ldr: "LDR", led: "LED", diode: "D", zener: "D", inductor: "L", capacitor: "C", buzzer: "BZ", motor: "M", meter: "MT",
  button: "SW", switch: "SW", npn: "Q", nmos: "Q", pot: "RV", relay: "K",
  battery9v: "BAT", batteryAA2: "BAT", batteryAA4: "BAT", coincell: "BAT",
};

export type Kind = "two" | "tri" | "relay" | "box";

export interface Terminal {
  /** The first of the joined legs; unique within the part. */
  id: string;
  /** Every leg this connection stands for. */
  pins: string[];
  label: string;
  net: string;
  /** Whether it is wired to anything else. */
  used: boolean;
}

export interface Element {
  id: string;
  type: string;
  part: Part;
  kind: Kind;
  /** Which symbol to draw; "box" for anything without one. */
  sym: string;
  ref: string;
  value: string;
  /** In symbol order. Boxes list only the connections in use. */
  terms: Terminal[];
}

export interface Net {
  id: string;
  kind: "gnd" | "supply" | "signal";
  /** Unique, because two symbols with one name mean one connection. */
  name: string;
  terms: { el: Element; term: Terminal }[];
}

export interface Netlist {
  elements: Element[];
  nets: Map<string, Net>;
  uno?: Element;
  battery?: Element;
}

const isBattery = (type: string) => Object.hasOwn(BATTERIES, type);

/** A pin's name as it would be printed next to it: "VCC (5 V)" becomes "VCC". */
function shortLabel(id: string, label: string): string {
  const plain = label.replace(/\s*\(.*$/, "").trim();
  return plain && plain.length <= 8 ? plain : id.toUpperCase();
}

function valueOf(p: Part): string {
  switch (p.type as string) {
    case "resistor": case "pot": return formatSI(Number(p.props.ohms), "Ω");
    case "capacitor": {
      // Large values are printed on the part in µF: "1000 µF", not "1 mF".
      const f = Number(p.props.farads);
      return f >= 1e-3 && f < 1 ? `${parseFloat((f * 1e6).toPrecision(3))} µF` : formatSI(f, "F");
    }
    case "led": return String(p.props.color);
    case "diode": return "1N4007";
    case "npn": return "2N2222A";
    case "zener": return `${p.props.volts} V zener`;
    case "inductor": return formatSI(Number(p.props.henries), "H");
    case "nmos": return "IRLZ44N";
    case "regulator": return "7805";
    case "opamp": return "MCP6002";
    case "ne555": return "NE555";
    case "logic": return { nand: "74HC00", and: "74HC08", or: "74HC32", xor: "74HC86" }[String(p.props.fn)] ?? "74HC";
    case "relay": return "5 V coil";
    case "ldr": return "light sensor";
    case "button": return "button";
    case "switch": return "switch";
    case "buzzer": return "buzzer";
    case "motor": return "motor";
    case "meter": return p.props.mode === "A" ? "ammeter" : "voltmeter";
  }
  if (isBattery(p.type)) return `${BATTERIES[p.type].volts} V`;
  return CATALOG[p.type as PartType].name;
}

export function buildNetlist(doc: Doc): Netlist {
  const raw = buildNets(doc);
  // Join the nets that meet inside a part.
  const parent = new Map<string, string>();
  const find = (k: string): string => {
    while (parent.has(k)) k = parent.get(k)!;
    return k;
  };
  for (const p of doc.parts) {
    for (const group of JOINED[p.type] ?? []) {
      for (const pin of group.slice(1)) {
        const a = find(raw.net(p.id, group[0])!), b = find(raw.net(p.id, pin)!);
        if (a !== b) parent.set(b, a);
      }
    }
  }

  // Count connections per net first: a leg on its own in a breadboard strip is not in use.
  const termsOf = (p: Part): Terminal[] => {
    const groups = JOINED[p.type] ?? [];
    const out: Terminal[] = [];
    for (const pin of CATALOG[p.type].pins) {
      const group = groups.find((g) => g.includes(pin.id));
      if (group && group[0] !== pin.id) continue;
      out.push({ id: pin.id, pins: group ?? [pin.id], label: shortLabel(pin.id, pin.label), net: find(raw.net(p.id, pin.id)!), used: false });
    }
    return out;
  };
  const parts = doc.parts.filter((p) => p.type !== "breadboard");
  const all = parts.map((p) => ({ p, terms: termsOf(p) }));
  const count = new Map<string, number>();
  for (const { terms } of all) for (const t of terms) count.set(t.net, (count.get(t.net) ?? 0) + 1);

  const numbers = new Map<string, number>();
  const boxCount = new Map<string, number>();
  for (const p of parts) boxCount.set(p.type, (boxCount.get(p.type) ?? 0) + 1);
  const next = (key: string) => {
    numbers.set(key, (numbers.get(key) ?? 0) + 1);
    return numbers.get(key)!;
  };
  const elements = all.map(({ p, terms }): Element => {
    for (const t of terms) t.used = count.get(t.net)! > 1;
    const type: string = p.type;
    const pick = (ids: readonly string[]) => ids.map((id) => terms.find((t) => t.id === id)!);
    const prefix = PREFIX[type];
    const base = { id: p.id, type, part: p, value: valueOf(p), ref: prefix ? `${prefix}${next(prefix)}` : boxCount.get(type)! > 1 ? String(next(type)) : "" };
    if (TWO[type]) return { ...base, kind: "two", sym: isBattery(type) ? "battery" : type, terms: pick(TWO[type]!) };
    if (TRI[type]) {
      const t = pick(TRI[type]!);
      // A two-way switch with one side in use reads better as a plain switch in the line.
      if (type === "switch" && !(t[1].used && t[2].used)) {
        const throwPin = t[1].used ? t[1] : t[2];
        return { ...base, kind: "two", sym: "switch", terms: [t[0], throwPin] };
      }
      return { ...base, kind: "tri", sym: type, terms: t };
    }
    if (type === "relay") return { ...base, kind: "relay", sym: "relay", terms: pick(["coila", "coilb", "com", "nc", "no"]) };
    if (terms.length === 2 && type !== "uno") return { ...base, kind: "two", sym: "box2", terms };
    return { ...base, kind: "box", sym: "box", terms: terms.filter((t) => t.used) };
  });

  const nets = new Map<string, Net>();
  for (const el of elements) {
    for (const term of el.terms) {
      if (!term.used) continue;
      let net = nets.get(term.net);
      if (!net) nets.set(term.net, (net = { id: term.net, kind: "signal", name: "", terms: [] }));
      net.terms.push({ el, term });
    }
  }

  // Ground is the Arduino's if there is one, otherwise the bottom of the battery stack.
  const uno = elements.find((e) => e.type === "uno");
  const batteries = elements.filter((e) => e.sym === "battery");
  const tops = new Set(batteries.map((b) => b.terms[0].net));
  const battery = batteries.find((b) => !tops.has(b.terms[1].net)) ?? batteries[0];
  const taken = new Set<string>();
  const name = (net: Net, kind: Net["kind"], text: string) => {
    let t = text;
    for (let i = 2; taken.has(t); i++) t = `${text} (${i})`;
    taken.add(t);
    net.kind = kind;
    net.name = t;
  };
  const rawNet = (el: Element | undefined, id: string) => el && nets.get(find(raw.net(el.id, id) ?? ""));
  const ground = uno ? rawNet(uno, "gnd1") : battery && nets.get(battery.terms[1].net);
  if (ground) name(ground, "gnd", "GND");
  const supply = (net: Net | undefined, text: string) => net && !net.name && name(net, "supply", text);
  supply(rawNet(uno, "5v"), "5 V");
  supply(rawNet(uno, "3v3"), "3.3 V");
  for (const b of [battery, ...batteries.filter((x) => x !== battery)]) if (b) supply(nets.get(b.terms[0].net), `+${b.value}`);
  for (const net of nets.values()) {
    if (net.name) continue;
    const pin = net.terms.find((t) => t.el === uno) ?? net.terms.find((t) => t.el.kind === "box") ?? net.terms[0];
    name(net, "signal", pin.el === uno ? pin.term.label : `${pin.el.ref || pin.el.type.toUpperCase()}.${pin.term.label}`.replace(/\s+/g, "_"));
  }
  return { elements, nets, uno, battery };
}
