import { SKETCHES } from "@/sim/sketches.mjs";
import { add, BLACK, BLUE, breadboard, doc, GREEN, hole, ORANGE, part, pin, RED, wire, withProp, YELLOW } from "../author";
import { built, codeHas, connected, joined, partsOf, placed, prop, running, seen, serialNumbers, shape } from "../goals";
import type { PartType } from "@/sim/catalog";
import type { Ctx, Lesson, PinSpec } from "../types";

/** Lessons on parts that hold a conversation with the Uno: each one teaches the idea behind its wires. */

const UNO = (pins: string | string[]): PinSpec => ({ type: "uno", pin: pins });
const GND = UNO(["gnd1", "gnd2", "gnd3"]);
const uno = (x = -30, y = 2) => part("uno", "uno", x, y, { power: "usb" });

/** The live readings of the first part of this type. */
const liveOf = (c: Ctx, type: PartType) => {
  const p = partsOf(c, type)[0];
  return p ? c.snap?.parts[p.id] : undefined;
};
const extraOf = (c: Ctx, type: PartType, key: string) => liveOf(c, type)?.extra?.[key];
/** The value of a part's setting. */
const setting = (c: Ctx, type: PartType, key: string) => partsOf(c, type)[0]?.props[key];

/* ---------- DHT11: one wire, 40 bits, a checksum ---------- */

const TEMPLATE_DHT = `// Read the temperature and humidity from a DHT11 on pin 2.

void setup() {
  // Start the serial monitor and the sensor.
}

void loop() {
  // Wait 2 seconds, read the sensor, and print what it says.
}
`;

const DATA: PinSpec = { type: "dht11", pin: "data" };

/** Five numbers printed on one line, the way the hand-made reader shows a message. */
const messages = (serial: string) =>
  serial.split("\n").map((l) => (l.match(/\d+/g) ?? []).map(Number)).filter((n) => n.length === 5);
const soundMessage = (n: number[]) => ((n[0] + n[1] + n[2] + n[3]) & 255) === n[4];
/** A whole message whose checksum fits and whose readings are the sensor's own. */
const trueMessage = (c: Ctx) => messages(c.serial).findLast((n) => soundMessage(n) && n[0] === Number(setting(c, "dht11", "humidity")) && n[2] === Number(setting(c, "dht11", "celsius")));

const dhtLesson: Lesson = {
  id: "dht11",
  title: "Read the air with a DHT11",
  track: "arduino",
  level: "Intermediate",
  minutes: 18,
  summary: "Read temperature and humidity over a single wire, then take the message apart and check its checksum yourself.",
  start: { doc: doc([uno()]), code: TEMPLATE_DHT },
  next: "neopixel",
  steps: [
    {
      title: "Power the sensor",
      body: [
        "A **DHT11** measures the temperature and humidity of the air. A small chip inside does the measuring and sends the answer as numbers, so there is no voltage to convert.",
        "Place a **humidity sensor** on the bench. Connect **+** to **5V** and **−** to a **GND** socket.",
      ].join("\n\n"),
      goals: [
        placed("dht11", "A humidity sensor is on the bench"),
        joined("+ reaches 5V", { type: "dht11", pin: "vcc" }, UNO("5v")),
        joined("− reaches GND", { type: "dht11", pin: "gnd" }, GND),
      ],
      spotlight: ["dht11"],
      hint: "The pins are +, DATA and −, from left to right. 5V and GND are on the bottom edge of the Uno.",
      after: "The sensor is awake, but it never speaks first. It waits to be asked, and that takes one more wire.",
      solution: (prev) => ({
        ...prev,
        doc: add(prev.doc, [part("dht", "dht11", 8, 20, { celsius: 22, humidity: 45 })], [wire(pin("dht", "vcc"), pin("uno", "5v"), RED), wire(pin("dht", "gnd"), pin("uno", "gnd2"), BLACK)]),
      }),
    },
    {
      title: "Add the one data wire",
      body: [
        "Question and answer share **one wire**. A resistor on the sensor's board holds it at 5 V while nobody is talking, and either side can speak by pulling it down to 0 V.",
        "Connect **DATA** to pin **2**.",
      ].join("\n\n"),
      goals: [joined("DATA reaches pin 2", DATA, UNO("d2"))],
      hint: "Pin 2 is in the group of eight in the top row, third from the right-hand end (after 0 and 1).",
      after: "The two sides take turns. The Uno holds the wire low for about 20 ms to ask, lets go, and then listens.",
      solution: (prev) => ({ ...prev, doc: add(prev.doc, [], [wire(pin("dht", "data"), pin("uno", "d2"), YELLOW)]) }),
    },
    {
      title: "Write the sketch",
      body: [
        "The **DHT** library handles the timing.",
        "- `#include <DHT.h>` and `DHT dht(2, DHT11);` go at the top: the pin, and the kind of sensor.",
        "- `dht.begin();` goes in `setup()`, after `Serial.begin(9600);`.",
        "- In `loop()`, wait with `delay(2000);`, then read `dht.readTemperature()` and `dht.readHumidity()`.",
        "- Print both, with the labels `Temperature:` and `Humidity:` in front of the numbers.",
        "If no answer came, the reading is `nan` (\"not a number\"). Test for that with `isnan()` and print `No answer`.",
      ].join("\n"),
      goals: [
        codeHas("The DHT library is included", /#include\s*<DHT\.h>/),
        codeHas("begin() starts the sensor", /\.begin\s*\(\s*\)/),
        codeHas("The temperature is read", /\.readTemperature\s*\(/),
        codeHas("The humidity is read", /\.readHumidity\s*\(/),
        codeHas("isnan() catches a missing answer", /isnan\s*\(/),
      ],
      hint: "float humidity = dht.readHumidity(); stores one reading. Then: if (isnan(humidity)) { Serial.println(\"No answer\"); return; }. Show me gives the whole sketch.",
      after: "The DHT11 needs about a second to measure again, so the sketch rests between readings. Air does not change quickly, so nothing is lost.",
      solution: (prev) => ({ ...prev, code: SKETCHES.weather }),
    },
    {
      title: "Change the weather",
      body: "Upload and run, and open the **Serial monitor**. Then select the sensor and drag its sliders: make the air **humid (80 % or more)** and **hot (35 °C or more)**. The next reading should follow.",
      goals: [
        built,
        running,
        seen("It printed a humidity of 80 % or more", (c) => serialNumbers(c.serial, /Humidity:/).some((h) => h >= 80 && h <= 90)),
        seen("It printed a temperature of 35 °C or more", (c) => serialNumbers(c.serial, /Temperature:/).some((t) => t >= 35 && t <= 50)),
      ],
      hint: "A reading comes every 2 seconds, so wait a moment after moving a slider. If you see No answer, check the DATA wire.",
      after: (c) => {
        const t = serialNumbers(c.serial, /Temperature:/).at(-1), h = serialNumbers(c.serial, /Humidity:/).at(-1);
        const now = t !== undefined && h !== undefined ? `Your last reading was ${t} °C and ${h} %. ` : "";
        return `${now}A DHT11 is only sure to within 2 °C and 5 %, which is fine for a room. Next, look at how two numbers fit down one wire.`;
      },
      solution: (prev) => prev,
      demo: (d) => {
        d.setProp("dht11", "humidity", 85);
        d.setProp("dht11", "celsius", 38);
        d.run(2.4);
      },
    },
    {
      title: "Take the message apart",
      body: [
        "The answer is **40 bits**: five bytes. Each bit is a high pulse, **27 µs for a 0** and **70 µs for a 1**. The bytes are humidity, its decimals, temperature, its decimals, and a **checksum**: the first four added together.",
        "Read them without the library. To ask, hold pin 2 low for 20 ms, then switch it to `INPUT_PULLUP`. `pulseIn(2, HIGH, 1000)` catches the sensor's hello. Then time 40 pulses and build each byte:",
        "```\nint width = pulseIn(2, HIGH, 1000);\nint k = i / 8;\nmessage[k] = message[k] * 2;\nif (width > 45) message[k] += 1;\n```",
        "Print the five bytes on one line. This one is long, so **Show me** is a good way to get it.",
      ].join("\n\n"),
      goals: [
        codeHas("pulseIn times each pulse", /pulseIn\s*\(/),
        built,
        running,
        seen("Five bytes were printed, and the fifth is the sum of the others", (c) => !!trueMessage(c)),
      ],
      hint: "Print the bytes in the order they come, with a space between them, then a new line. The first should be the sensor's humidity and the third its temperature.",
      after: (c) => {
        const m = trueMessage(c);
        if (!m) return "The checksum is the first four bytes added together. If one pulse is misread, the sum no longer fits.";
        const binary = m[0].toString(2).padStart(8, "0");
        return `Your sensor sent ${m.join(", ")}. Add the first four: ${m.slice(0, 4).join(" + ")} = ${m[4]}, the same as the last byte, so nothing was damaged. The humidity, ${m[0]}, came as the pulses ${binary}. If the sum does not fit, a sketch should throw the message away and ask again.`;
      },
      solution: (prev) => ({ ...prev, code: SKETCHES.dhtraw }),
      demo: (d) => d.run(2.4),
    },
    {
      title: "Lose the answer, then find it",
      body: [
        "Loose wires are the most common fault. Keep the sketch running, click the **DATA** wire and press **Delete**. Within a few seconds the sketch should print **No answer**.",
        "Then wire **DATA** back to **pin 2** and wait for a good reading.",
      ].join("\n\n"),
      goals: [
        seen("With DATA disconnected, the sketch printed No answer", (c) => !connected(c, DATA, UNO("d2")) && /No answer[^\n]*\s*$/.test(c.serial)),
        joined("DATA is back on pin 2", DATA, UNO("d2")),
        seen("A good reading came after the fault", (c) => {
          const [, ...after] = c.serial.split("No answer");
          const last = after.at(-1) ?? "";
          return messages(last).some(soundMessage) || serialNumbers(last, /Humidity:/).length > 0;
        }),
      ],
      hint: "Click the middle wire of the three to select it. If you deleted the wrong one, press Undo. The fault message can take 2 seconds to appear.",
      after: "The sketch noticed the fault instead of printing nonsense, and it recovered by itself. A sketch that reads any sensor should plan for the answer that never comes.",
      solution: (prev) => prev,
      demo: (d) => {
        const putBack = d.unplug("dht11", "data");
        d.run(2.4);
        putBack();
        d.run(4.4);
      },
    },
  ],
  takeaways: [
    "The Uno asks by holding the wire low; the sensor answers on the same wire.",
    "The length of each pulse is the bit: short is 0, long is 1.",
    "A checksum shows whether a message was damaged on the way.",
    "readTemperature() gives nan when no answer came, so test it with isnan().",
  ],
};

/* ---------- WS2812 strip: every light has a position ---------- */

const TEMPLATE_STRIP = `// Set the first three lights of a strip on pin 6 to red, green and blue.

void setup() {
  // Start the strip, choose the colours, then send them.
}

void loop() {
}
`;

const pixels = (c: Ctx) => liveOf(c, "neopixel")?.pixels ?? [];
type Rgb = [number, number, number];
const dark = (p?: Rgb) => !!p && p.every((v) => v === 0);
/** Which of red (0), green (1) and blue (2) a light shows, if it shows only one. */
const pure = (p: Rgb | undefined, k: number) => !!p && p.every((v, i) => (i === k ? v > 0 : v === 0));
const onlyLit = (c: Ctx, n: number) => pixels(c).length > 0 && pixels(c).every((p, i) => (i === n) !== dark(p));
const allWhite = (c: Ctx) => pixels(c).length > 0 && pixels(c).every((p) => p[0] > 0 && p[0] === p[1] && p[1] === p[2]);
const stripMilliamps = (c: Ctx) => parseFloat(extraOf(c, "neopixel", "Current drawn") ?? "NaN");

const stripLesson: Lesson = {
  id: "neopixel",
  title: "A strip of lights on one pin",
  track: "arduino",
  level: "Intermediate",
  minutes: 18,
  summary: "Give eight lights their own colours through a single wire, and see how each one knows which colour is for it.",
  start: { doc: doc([uno()]), code: TEMPLATE_STRIP },
  next: "keypad",
  steps: [
    {
      title: "Connect the strip",
      body: [
        "One RGB LED took three pins. This strip has **eight**, and needs only **one**: every light has a small chip inside (a WS2812, often sold as a NeoPixel).",
        "Place a **light strip** on the bench, then connect:",
        "- **5V** to **5V** and **GND** to a **GND** socket",
        "- **DIN** (data in) to pin **6**",
      ].join("\n"),
      goals: [
        placed("neopixel", "A light strip is on the bench"),
        joined("The strip's 5V reaches 5V", { type: "neopixel", pin: "vcc" }, UNO("5v")),
        joined("Its GND reaches GND", { type: "neopixel", pin: "gnd" }, GND),
        joined("DIN reaches pin 6", { type: "neopixel", pin: "din" }, UNO("d6")),
      ],
      spotlight: ["neopixel"],
      hint: "The strip's three pins are at its left end. Hover each one to read its name.",
      after: "The data goes in at one end only. The lights are chained: each passes the data on to the next.",
      solution: (prev) => ({
        ...prev,
        doc: add(prev.doc, [part("strip", "neopixel", 8, 14)], [wire(pin("strip", "vcc"), pin("uno", "5v"), RED), wire(pin("strip", "din"), pin("uno", "d6"), GREEN), wire(pin("strip", "gnd"), pin("uno", "gnd2"), BLACK)]),
      }),
    },
    {
      title: "Choose three colours",
      body: [
        "Lights are numbered by **position**, starting at **0** next to the wires. Make the first three red, green and blue.",
        "- At the top: `#include <Adafruit_NeoPixel.h>` and `Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);` (8 lights, pin 6, type of strip).",
        "- In `setup()`: `strip.begin();`",
        "- `strip.setPixelColor(0, strip.Color(120, 0, 0));` makes light 0 red. Do the same for lights 1 (green) and 2 (blue).",
        "- `strip.show();` sends the colours. Nothing changes until you call it.",
      ].join("\n"),
      goals: [
        codeHas("The Adafruit_NeoPixel library is included", /#include\s*<Adafruit_NeoPixel\.h>/),
        codeHas("begin() starts the strip", /\.begin\s*\(\s*\)/),
        codeHas("setPixelColor chooses a light's colour", /\.setPixelColor\s*\(/),
        codeHas("show() comes after it, to send the colours", /setPixelColor[\s\S]*\.show\s*\(\s*\)/),
      ],
      hint: "strip.Color takes red, green and blue from 0 to 255, so green is strip.Color(0, 120, 0). Show me gives the whole sketch.",
      after: "setPixelColor only writes in the Uno's memory. show() sends the whole strip's colours in one go, so all the lights change together.",
      solution: (prev) => ({ ...prev, code: SKETCHES.stripfirst }),
    },
    {
      title: "See who took which colour",
      body: "Upload and run. The Uno sends 24 bits for each light in one long row. The first light **keeps the first 24 bits and passes the rest along**. The second keeps the first 24 of what reaches it, and so on. No light needs an address of its own.",
      goals: [
        built,
        running,
        seen("Light 0 is red", (c) => pure(pixels(c)[0], 0)),
        seen("Light 1 is green", (c) => pure(pixels(c)[1], 1)),
        seen("Light 2 is blue", (c) => pure(pixels(c)[2], 2)),
        seen("The other five are dark", (c) => pixels(c).length === 8 && pixels(c).slice(3).every(dark)),
      ],
      hint: "If the wrong light comes on, remember that counting starts at 0. If all are dark, check that show() comes after the colours are set.",
      after: (c) => {
        const p = pixels(c)[0];
        return `${p ? `Light 0 kept red ${p[0]}, green ${p[1]}, blue ${p[2]}. ` : ""}In all, 8 × 24 = 192 bits went down the wire, in about a quarter of a millisecond. The dark lights got bits too: all zeros.`;
      },
      solution: (prev) => prev,
      demo: (d) => d.run(0.2),
    },
    {
      title: "Send the colours in the wrong order",
      body: [
        "The 24 bits are three bytes, one for each colour. **NEO_GRB** says this strip expects **green first**. Other strips expect red first, and nothing tells the sketch which it has.",
        "Change `NEO_GRB` to `NEO_RGB`, upload again, and look at the first three lights.",
      ].join("\n\n"),
      goals: [
        codeHas("The type is NEO_RGB", /\bNEO_RGB\b/),
        built,
        seen("Light 0, meant to be red, is green", (c) => pure(pixels(c)[0], 1)),
        seen("Light 1, meant to be green, is red", (c) => pure(pixels(c)[1], 0)),
      ],
      hint: "Only one word changes, in the line that creates the strip. Leave the setPixelColor lines as they are.",
      after: "Red and green changed places, and blue is right because it goes last either way. If you ever see this on a new strip, the wiring is fine: change the type in the sketch.",
      solution: (prev) => ({ ...prev, code: SKETCHES.stripswap }),
      demo: (d) => d.run(0.2),
    },
    {
      title: "Run a dot along the strip",
      body: [
        "Because a light is only a number, a `for` loop can walk along them. First change the type back to `NEO_GRB`. Then, in `loop()`:",
        "```\nfor (int i = 0; i < 8; i++) {\n  strip.clear();\n  strip.setPixelColor(i,\n    strip.Color(0, 80, 120));\n  strip.show();\n  delay(100);\n}\n```",
        "Try it with your own colour. Then take out `strip.clear();` to see what it was doing.",
      ].join("\n\n"),
      goals: [
        codeHas("The type is NEO_GRB again", /\bNEO_GRB\b/),
        built,
        running,
        seen("Only light 0 was lit", (c) => onlyLit(c, 0)),
        seen("Then only light 7, at the far end", (c) => onlyLit(c, 7)),
      ],
      hint: "clear() must come before setPixelColor, or the dot leaves a trail. If light 7 never lights, check that the loop runs while i < 8. Remove the three colours from setup().",
      after: "clear() sets every colour in memory to off, so only the new dot is sent. The strip remembers nothing about positions: the sketch sends the whole picture every time.",
      solution: (prev) => ({ ...prev, code: SKETCHES.striprun }),
      demo: (d) => d.run(1),
    },
    {
      title: "Mind the current",
      body: [
        "One light at full white takes about **60 mA**. Eight together come close to the **500 mA** a USB port can give, so it pays to dim them.",
        "Light the whole strip white, but dimmed. In `setup()`, after `begin()`, use `strip.setBrightness(40);` (out of 255), then `strip.fill(strip.Color(255, 255, 255));` and `strip.show();`. Empty `loop()`.",
        "Select the strip to read the current it draws.",
      ].join("\n\n"),
      goals: [
        codeHas("setBrightness dims the strip", /\.setBrightness\s*\(/),
        built,
        running,
        seen("All eight lights are white, drawing less than 150 mA", (c) => allWhite(c) && stripMilliamps(c) < 150),
      ],
      hint: "Call setBrightness before you set the colours. About 70 or less out of 255 keeps the strip under 150 mA.",
      after: (c) => {
        const mA = stripMilliamps(c);
        return `${Number.isFinite(mA) ? `Your strip draws ${mA} mA. ` : ""}At full brightness it would take about 490 mA. Real strips can have 60 lights a metre, up to 3.6 A, so they get a power supply of their own, with its ground joined to the Uno's.`;
      },
      solution: (prev) => ({ ...prev, code: SKETCHES.stripwhite }),
      demo: (d) => d.run(0.2),
    },
  ],
  takeaways: [
    "Each light keeps the first 24 bits it gets and passes on the rest, so its position decides its colour.",
    "Positions start at 0, and show() sends every colour at once.",
    "If red and green are swapped, change NEO_GRB to NEO_RGB, or the other way round.",
    "Full white takes about 60 mA a light: dim the strip or give it its own supply.",
  ],
};

/* ---------- Keypad: a matrix, scanned ---------- */

const TEMPLATE_KEYPAD = `// Find which key of a 4x4 keypad is pressed.
// Rows 1 to 4 are on pins 9, 8, 7, 6. Columns 1 to 4 are on pins 5, 4, 3, 2.

void setup() {
  // Make the row pins inputs that rest high.
}

void loop() {
  // For each column: pull it low, read the four rows, let it go.
}
`;

const PAD = (p: string): PinSpec => ({ type: "keypad", pin: p });
const PAD_COLORS = [RED, ORANGE, YELLOW, GREEN, BLUE, RED, ORANGE, YELLOW];
const padWire = (p: string, unoPin: number) => wire(pin("pad", p), pin("uno", `d${unoPin}`), PAD_COLORS[9 - unoPin]);

/** Every key the scanning sketch reported, oldest first. */
const found = (c: Ctx) => [...c.serial.matchAll(/Row\s*(\d)\D+(\d)\s*=\s*(\S)/g)].map((m) => ({ row: Number(m[1]), col: Number(m[2]), key: m[3] }));
/** The keys being held on the keypad right now. */
const held = (c: Ctx) => (extraOf(c, "keypad", "Keys held") ?? "none").replace("none", "").split(" ").filter(Boolean);
const foundAt = (c: Ctx, key: string, row: number, col: number) => {
  const last = found(c).at(-1);
  return held(c).join() === key && last?.key === key && last.row === row && last.col === col;
};
/** A key that nobody is holding, but that two whole scans in a row reported with the ones that are. */
const ghost = (c: Ctx) => {
  const keys = held(c), n = keys.length + 1;
  if (keys.length !== 3) return undefined;
  const last = found(c).slice(-2 * n).map((f) => f.key);
  const extra = last.find((k) => !keys.includes(k));
  const one = [...keys, extra].sort().join();
  return extra && last.slice(0, n).sort().join() === one && last.slice(n).sort().join() === one ? extra : undefined;
};
const codeIn = (code: string) => code.match(/CODE\s*=\s*"([^"]+)"/)?.[1];

const keypadLesson: Lesson = {
  id: "keypad",
  title: "Sixteen keys on eight wires",
  track: "arduino",
  level: "Intermediate",
  minutes: 20,
  summary: "Scan a keypad row by column to find the pressed key, meet a ghost key, and build a code lock.",
  start: { doc: doc([uno(), part("pad", "keypad", 14, 3)]), code: TEMPLATE_KEYPAD },
  next: "shiftreg",
  steps: [
    {
      title: "Wire the rows",
      body: [
        "Sixteen buttons with a pin each would fill the Uno. A **keypad** wires its keys as a grid instead: 4 rows and 4 columns, with one key at every crossing. Pressing a key joins its row to its column, so **8 wires** are enough.",
        "Connect the rows first: **Row 1** to pin **9**, **Row 2** to **8**, **Row 3** to **7** and **Row 4** to **6**.",
      ].join("\n\n"),
      goals: [1, 2, 3, 4].map((r) => joined(`Row ${r} reaches pin ${10 - r}`, PAD(`r${r}`), UNO(`d${10 - r}`))),
      hint: "The rows are the four pins on the left of the keypad's edge. Hover a pin to read its name. On the Uno, the pin numbers fall from left to right, in the same order.",
      after: "No resistors are needed: the Uno's own pull-ups will hold the rows high, as they did for a single button.",
      solution: (prev) => ({ ...prev, doc: add(prev.doc, [], [1, 2, 3, 4].map((r) => padWire(`r${r}`, 10 - r))) }),
    },
    {
      title: "Wire the columns",
      body: "Now the other four pins: **Column 1** to pin **5**, **Column 2** to **4**, **Column 3** to **3** and **Column 4** to **2**.",
      goals: [1, 2, 3, 4].map((k) => joined(`Column ${k} reaches pin ${6 - k}`, PAD(`c${k}`), UNO(`d${6 - k}`))),
      hint: "Carry on in the same order, left to right. If two wires are crossed, the sketch will report the wrong key.",
      after: "Neither GND nor 5V goes to the keypad. It is only switches: the sketch will supply the low signal itself, one column at a time.",
      solution: (prev) => ({ ...prev, doc: add(prev.doc, [], [1, 2, 3, 4].map((k) => padWire(`c${k}`, 6 - k))) }),
    },
    {
      title: "Write a scanner",
      body: [
        "**Scanning** means asking one column at a time. Make the rows `INPUT_PULLUP`, so they rest high. Then, for each column:",
        "- make it an `OUTPUT` and set it `LOW`",
        "- read all four rows: one that is **LOW** is joined to this column by a pressed key",
        "- make the column an `INPUT` again, so it lets go before the next one",
        "Use one `for` loop inside another. Print each key you find in the form `Row 2, column 3 = 6`, and end `loop()` with `delay(200);`.",
      ].join("\n"),
      goals: [
        codeHas("The rows are INPUT_PULLUP", /pinMode\s*\([^;]*INPUT_PULLUP/),
        codeHas("A column is made an OUTPUT and set LOW", /pinMode\s*\([^;]*OUTPUT[\s\S]*digitalWrite\s*\([^;]*LOW/),
        codeHas("The rows are read with digitalRead", /digitalRead\s*\(/),
        codeHas("The column is let go: pinMode(..., INPUT)", /pinMode\s*\([^;]*\bINPUT\s*\)/),
        codeHas("It prints what it finds", /Serial\.print(ln)?\s*\(/),
      ],
      hint: "Keep the pins in arrays, such as const byte ROW_PINS[4] = { 9, 8, 7, 6 };, and the key names in const char KEYS[4][5] = { \"123A\", \"456B\", \"789C\", \"*0#D\" };. Show me gives the whole sketch.",
      after: "A key does not tell the Uno anything by itself. The sketch learns the column from which pin it is pulling low, and the row from which pin went low.",
      solution: (prev) => ({ ...prev, code: SKETCHES.keyscan }),
    },
    {
      title: "Find a key",
      body: "Upload and run, and open the **Serial monitor**. Press and hold **6** on the keypad, then **#**. You can also select the keypad and hold a key on your own keyboard.",
      goals: [
        built,
        running,
        seen("You held 6, and it was found at row 2, column 3", (c) => foundAt(c, "6", 2, 3)),
        seen("You held #, and it was found at row 4, column 3", (c) => foundAt(c, "#", 4, 3)),
      ],
      hint: "Hold each key for about half a second. If another key is reported, two wires are swapped or the lists in the sketch are in a different order.",
      after: (c) => {
        const last = found(c).at(-1);
        return `${last ? `The last key found was ${last.key}: while column ${last.col} was low, row ${last.row} read LOW too. ` : ""}Each scan checks 16 crossings with 8 pins. An 8 × 8 grid would check 64 with 16, which is how computer keyboards manage.`;
      },
      solution: (prev) => prev,
      demo: (d) => {
        d.holdKeys("6");
        d.run(0.6);
        d.holdKeys("#");
        d.run(0.6);
      },
    },
    {
      title: "Catch a ghost",
      body: [
        "A grid has a weak spot. Select the keypad, then hold **1**, **2** and **4** down together **on your computer's keyboard** (or with three fingers on a touch screen).",
        "Read the serial monitor. The sketch should report a key that nobody is pressing.",
      ].join("\n\n"),
      goals: [
        seen("Three keys were held together", (c) => held(c).length === 3),
        seen("The scan reported a fourth key: a ghost", (c) => !!ghost(c)),
      ],
      hint: "The three keys must sit at the corners of a rectangle: 1 and 2 share a row, 1 and 4 share a column. Click the edge of the keypad to select it before you use your keyboard. If yours cannot hold these three, press Skip.",
      after: (c) => {
        const g = ghost(c) ?? "5";
        return `Nobody pressed ${g}. While one column is low, that low travels through the first key to its row, along to a second key, and through the third into the ghost's row. Two keys at once are always safe. Better keyboards put a diode at every key so that current cannot go backwards.`;
      },
      solution: (prev) => prev,
      demo: (d) => {
        d.holdKeys("124");
        d.run(1);
      },
    },
    {
      title: "Build a code lock",
      body: [
        "The **Keypad** library scans the same way, and also reports each press only once. Use `#include <Keypad.h>`, list the keys and the pins, and call `keypad.getKey()` in `loop()`. It returns 0 when nothing new was pressed.",
        "Collect the keys in a `String typed`. When **#** comes, compare it with `const String CODE = \"1234\";` and print `Unlocked` or `Wrong code`. **Show me** gives a finished lock.",
        "Whichever you use, choose a **code of your own**, not 1234. Then try a wrong code and the right one.",
      ].join("\n\n"),
      goals: [
        codeHas("The Keypad library reads the keys", /#include\s*<Keypad\.h>[\s\S]*\.getKey\s*\(/),
        shape("CODE is your own, not 1234", (c) => !["1234", undefined].includes(codeIn(c.code))),
        built,
        running,
        seen("A wrong code was refused", (c) => /Wrong code/.test(c.serial)),
        seen("The right code unlocked it", (c) => /Unlocked/.test(c.serial)),
      ],
      hint: "Type the digits, then #. If you make a mistake, * starts again in the finished sketch. Upload again each time you change CODE.",
      after: (c) => {
        const n = codeIn(c.code)?.length ?? 4;
        return `Using only the digits, a code of length ${n} has ${(10 ** n).toLocaleString("en-GB")} possibilities. Each extra digit makes it ten times harder to guess.`;
      },
      solution: (prev) => ({ ...prev, code: SKETCHES.padlock }),
      demo: (d) => {
        for (const key of "1#2580#") {
          d.holdKeys(key);
          d.run(0.08);
          d.holdKeys("");
          d.run(0.08);
        }
      },
    },
  ],
  takeaways: [
    "In a matrix, every key joins one row to one column, so 16 keys need 8 pins.",
    "Scanning pulls one column low at a time and reads all the rows.",
    "Three keys at the corners of a rectangle make a ghost of the fourth.",
    "The Keypad library does the scanning and reports each press once.",
  ],
};

/* ---------- 74HC595: serial in, parallel out ---------- */

const TEMPLATE_SHIFT = `// Set eight LEDs through a 74HC595 shift register.
const int DATA = 11;    // SER
const int CLOCK = 12;   // SRCLK
const int LATCH = 8;    // RCLK

void setup() {
  // Make the three pins outputs, then send one byte.
}

void loop() {
}
`;

const SR = (p: string): PinSpec => ({ type: "shiftreg", pin: p });
const OUT = "hgfedcba"; // the chip's outputs, left to right as a binary number is written

/** The chip in place, with an LED and its resistor on every output: QH on the left, QA on the right. */
const shiftBench = () => {
  // Where each output comes out: QA is on the chip's top side, the others along the bottom.
  const exit = (q: string) => (q === "a" ? hole(3, 5) : hole("bcdefgh".indexOf(q) + 2, 12 + ("bcdefgh".indexOf(q) % 4)));
  const colors = [RED, ORANGE, YELLOW, GREEN, BLUE, RED, ORANGE, YELLOW];
  return doc(
    [
      breadboard(), uno(-33, 0), part("sr", "shiftreg", 2, 11),
      ...[...OUT].flatMap((q, i) => [
        part(`led_${q}`, "led", 12 + 2 * i, 11, { color: i < 4 ? "red" : "green" }),
        part(`r_${q}`, "resistor", 13 + 2 * i, 14, { ohms: 470 }, 1),
      ]),
    ],
    [
      wire(pin("uno", "5v"), hole(1, 1), RED), wire(pin("uno", "gnd3"), hole(1, 2), BLACK), wire(pin("uno", "gnd2"), hole(1, 18), BLACK),
      ...[...OUT].map((q, i) => wire(exit(q), hole(12 + 2 * i, 12 + (i % 4)), colors[i])),
    ],
  );
};

/** What the chip's outputs show, and what is waiting in its register, each as eight bits (QH first). */
const outputs = (c: Ctx) => bitsOf(extraOf(c, "shiftreg", "Outputs QH to QA"));
const waiting = (c: Ctx) => bitsOf(extraOf(c, "shiftreg", "Waiting in the register"));
const bitsOf = (s?: string) => (s && /^[01]{8}$/.test(s) ? s : undefined);
/** The LEDs that are really lit, left to right on the bench, as eight bits. */
const ledBits = (parts: Record<string, { glow?: number }> | undefined) => [...OUT].map((q) => ((parts?.[`led_${q}`]?.glow ?? 0) > 0.15 ? "1" : "0")).join("");

/** For the last `seconds` of the run, the same LEDs (at least one) stayed lit. */
const frozenFor = (c: Ctx, seconds: number) => {
  const end = c.trace.at(-1);
  if (!end) return false;
  const now = ledBits(end.parts);
  for (let i = c.trace.length - 1; i >= 0; i--) {
    const f = c.trace[i];
    if (ledBits(f.parts) !== now) return false;
    if (end.t - f.t >= seconds) return now.includes("1");
  }
  return false;
};

const shiftLesson: Lesson = {
  id: "shiftreg",
  title: "Eight outputs from three pins",
  track: "arduino",
  level: "Intermediate",
  minutes: 20,
  summary: "Send bits one after another to a 74HC595, and let its latch show all eight at once.",
  start: { doc: shiftBench(), code: TEMPLATE_SHIFT },
  next: "rtc",
  steps: [
    {
      title: "Power the chip",
      body: [
        "A **74HC595** takes in 8 bits one at a time on one wire and shows them all together on 8 outputs. It is on the bench, with an LED and a resistor on each output, **QH** on the left to **QA** on the right. The top rails carry 5 V and ground.",
        "Give it power, and set its two control pins:",
        "- **VCC** and **SRCLR** to the **+** rail",
        "- **GND** and **OE** to a **−** rail",
      ].join("\n"),
      goals: [
        joined("VCC reaches 5V", SR("vcc"), UNO("5v")),
        joined("GND reaches GND", SR("gnd"), GND),
        joined("SRCLR reaches 5V, so the chip is not held clear", SR("srclr"), UNO("5v")),
        joined("OE reaches GND, so the outputs are on", SR("oe"), GND),
      ],
      hint: "Hover the chip's pins to read their names. VCC, OE and SRCLR are on its top side, so wire from the holes above them to the top rails. GND is the last pin on the bottom side.",
      after: "SRCLR empties the chip when it is low, and OE switches the outputs off when it is high. On most chips a pin like that must not be left unconnected: it picks up noise and the chip misbehaves.",
      solution: (prev) => ({
        ...prev,
        doc: add(prev.doc, [], [wire(hole(2, 5), hole(2, 1), RED), wire(hole(8, 5), hole(8, 1), RED), wire(hole(5, 5), hole(5, 2), BLACK), wire(hole(9, 14), hole(9, 18), BLACK)]),
      }),
    },
    {
      title: "Wire the three signals",
      body: [
        "All eight LEDs will be run by three pins:",
        "- **SER**, the data: the bit to send. Connect it to pin **11**.",
        "- **SRCLK**, the clock: each pulse moves one bit in. Connect it to pin **12**.",
        "- **RCLK**, the latch: a pulse copies all eight bits to the outputs. Connect it to pin **8**.",
      ].join("\n"),
      goals: [
        joined("SER reaches pin 11", SR("ser"), UNO("d11")),
        joined("SRCLK reaches pin 12", SR("srclk"), UNO("d12")),
        joined("RCLK reaches pin 8", SR("rclk"), UNO("d8")),
      ],
      hint: "All three are on the chip's top side. RCLK and SRCLK are next to each other, so read the names with care.",
      after: "Whether you run 8 LEDs or 80, it stays at three pins. More chips are chained by joining one chip's QH' to the next chip's SER.",
      solution: (prev) => ({ ...prev, doc: add(prev.doc, [], [wire(pin("uno", "d11"), hole(4, 4), YELLOW), wire(pin("uno", "d12"), hole(7, 4), GREEN), wire(pin("uno", "d8"), hole(6, 4), BLUE)]) }),
    },
    {
      title: "Send one byte",
      body: [
        "Make the three pins outputs in `setup()`. Then send a byte in three moves:",
        "- `digitalWrite(LATCH, LOW);`",
        "- `shiftOut(DATA, CLOCK, MSBFIRST, B10000111);` sends eight bits. The `B` means the number is written in binary, and `MSBFIRST` sends its left-hand bit first.",
        "- `digitalWrite(LATCH, HIGH);`",
      ].join("\n"),
      goals: [
        codeHas("The pins are set as outputs", /pinMode\s*\([^)]*OUTPUT/),
        codeHas("shiftOut sends B10000111, left-hand bit first", /shiftOut\s*\([^;]*MSBFIRST\s*,\s*(B|0b)10000111\s*\)/),
        codeHas("The latch goes HIGH after that", /shiftOut\s*\([\s\S]*digitalWrite\s*\([^)]*HIGH/),
      ],
      hint: "All of it can go in setup(), because the chip keeps showing the byte until it gets a new latch pulse. Show me gives the whole sketch.",
      after: "Once a byte is latched the chip holds it by itself, and the Uno is free to do something else.",
      solution: (prev) => ({ ...prev, code: SKETCHES.shiftpattern }),
    },
    {
      title: "Read the LEDs as a number",
      body: "Upload and run. Before you do, work out which LEDs should light. The row on the bench is in the same order as the bits in the sketch.",
      goals: [
        built,
        running,
        seen("The first LED and the last three are lit", (c) => ledBits(c.snap?.parts) === "10000111"),
      ],
      hint: "If no LED lights, select the chip: its readings say whether it has power and what is in the register. A mirror image means the sketch uses LSBFIRST.",
      after: (c) => {
        const out = outputs(c);
        const on = out ? [...OUT].filter((_, i) => out[i] === "1").map((q) => `Q${q.toUpperCase()}`) : [];
        return `${out ? `The chip shows ${out}, which is ${parseInt(out, 2)} as an ordinary number: ${on.join(", ")} are high. ` : ""}The first bit sent was pushed all the way along to QH by the seven that came after it.`;
      },
      solution: (prev) => prev,
      demo: (d) => d.run(0.3),
    },
    {
      title: "Slow the bits down",
      body: [
        "shiftOut is over in a tenth of a millisecond. Send the bits yourself, slowly, to watch it happen. In `loop()`, add 1 to a `byte count`, set the latch LOW, then loop `i` from 7 down to 0:",
        "```\nbyte b = bitRead(count, i);\ndigitalWrite(DATA, b);\ndigitalWrite(CLOCK, HIGH);\ndigitalWrite(CLOCK, LOW);\ndelay(150);\n```",
        "After the loop, set the latch HIGH and wait 600 ms. Select the chip and compare **Waiting in the register** with its **Outputs**.",
      ].join("\n\n"),
      goals: [
        codeHas("Each bit gets its own clock pulse", /for\s*\([\s\S]*digitalWrite\s*\([^)]*HIGH\s*\)[\s\S]*digitalWrite\s*\([^)]*LOW\s*\)/),
        built,
        running,
        seen("Bits moved in while the LEDs kept the old number", (c) => !!waiting(c) && !!outputs(c) && waiting(c) !== outputs(c)),
        seen("The latch showed a new number all at once", (c) => {
          const out = outputs(c);
          return !!out && out === waiting(c) && out === ledBits(c.snap?.parts) && !["00000000", "10000111"].includes(out);
        }),
      ],
      hint: "Declare byte count = 0; above setup(), so it keeps its value between loops. Take the old shiftOut lines out of setup(). Show me gives the whole sketch.",
      after: (c) => {
        const out = outputs(c);
        return `${out && Number(out) ? `Your LEDs show ${out}: the number ${parseInt(out, 2)} in binary. ` : ""}Bits arrive in **series**, one after another, and leave in **parallel**, all together. The latch hides the shuffling in between, so the LEDs never show a half-sent number.`;
      },
      solution: (prev) => ({ ...prev, code: SKETCHES.shiftslow }),
      demo: (d) => d.run(4.4),
    },
    {
      title: "Lose the latch",
      body: [
        "What does the chip do without its latch? Keep the sketch running and delete the wire to **RCLK**. Watch the LEDs for a few seconds, with the chip selected so you can see its register.",
        "Then wire **RCLK** back to **pin 8**.",
      ].join("\n\n"),
      goals: [
        seen("With RCLK disconnected, the LEDs froze for 3 seconds", (c) => !connected(c, SR("rclk"), UNO("d8")) && frozenFor(c, 3)),
        joined("RCLK is back on pin 8", SR("rclk"), UNO("d8")),
      ],
      hint: "It is the wire to the chip's top side, two holes to the right of SER. The sketch must be running, with at least one LED lit when the wire comes off.",
      after: "The bits kept moving through the register, but nothing told the chip to show them. LEDs that are frozen while the data and clock are fine point to the latch: a useful clue for finding a fault.",
      solution: (prev) => prev,
      demo: (d) => {
        d.run(2.4);
        // The wire ends in the chip's column rather than on the chip, so it is found by its Uno end.
        const putBack = d.unplug("uno", "d8");
        d.run(5.4);
        putBack();
        d.run(0.5);
      },
    },
  ],
  takeaways: [
    "A shift register turns bits in a row into eight outputs side by side.",
    "The clock moves one bit in; the latch shows all eight at once.",
    "Three pins can control 8, 16 or more outputs, because the chips can be chained.",
    "Control pins such as OE and SRCLR must be tied high or low, never left loose.",
  ],
};

/* ---------- DS3231: time that survives a power cut ---------- */

const TEMPLATE_RTC = `// Print the date and time from a DS3231 clock module once a second.

void setup() {
  // Start the serial monitor and the clock. Set the clock if it has lost the time.
}

void loop() {
  // Read the time and print it.
}
`;

const RTC = (p: string): PinSpec => ({ type: "rtc", pin: p });
const toMs = (s?: string) => (s ? Date.parse(`${s.replace(" ", "T")}Z`) : NaN);
/** Every full date and time printed, as text. */
const stamps = (serial: string) => serial.match(/\d{4}-\d\d-\d\d \d\d:\d\d:\d\d/g) ?? [];
/** The time printed last is the one the clock really shows (it may be printed up to a second or so ago). */
const printsClock = (c: Ctx) => Math.abs(toMs(stamps(c.serial).at(-1)) - toMs(extraOf(c, "rtc", "Clock reads"))) <= 2500;

/** The lines "Running for 5 s   Clock: 12:00:05", with the clock as seconds since midnight. */
const uptimes = (serial: string) =>
  [...serial.matchAll(/Running for\s*(\d+)\s*s\s+Clock:\s*((\d\d):(\d\d):(\d\d))/g)].map((m) => ({ up: Number(m[1]), text: m[2], clock: +m[3] * 3600 + +m[4] * 60 + +m[5] }));
/** The lines on either side of a power cut: the Uno's count fell, and the clock's did not. */
const powerCut = (serial: string) => {
  const u = uptimes(serial);
  for (let i = u.length - 1; i > 0; i--) {
    const moved = (u[i].clock - u[i - 1].clock + 86_400) % 86_400; // a day later is still later
    if (u[i].up < u[i - 1].up && moved > 0 && moved < 43_200) return { before: u[i - 1], after: u[i], moved };
  }
  return undefined;
};

const rtcLesson: Lesson = {
  id: "rtc",
  title: "Keep time without power",
  track: "arduino",
  level: "Intermediate",
  minutes: 18,
  summary: "Read a DS3231 clock over I²C, set it once, and switch the Uno off to see which of them still knows the time.",
  start: { doc: doc([uno()]), code: TEMPLATE_RTC },
  steps: [
    {
      title: "Power the clock module",
      body: [
        "`millis()` counts from the moment the Uno starts, so it can never tell you the time of day. A **real-time clock** can: the **DS3231** has its own crystal to count seconds, and a coin cell to keep it counting when everything else is off.",
        "Place a **clock module** on the bench. Connect **VCC** to **5V** and **GND** to a **GND** socket.",
      ].join("\n\n"),
      goals: [
        placed("rtc", "A clock module is on the bench"),
        joined("VCC reaches 5V", RTC("vcc"), UNO("5v")),
        joined("GND reaches GND", RTC("gnd"), GND),
      ],
      spotlight: ["rtc"],
      hint: "The four pins are GND, VCC, SDA and SCL, from left to right. Hover each one to check.",
      after: "The 5 V supply is for talking to the Uno. The time itself is kept by the coin cell, which lasts for years.",
      solution: (prev) => ({
        ...prev,
        doc: add(prev.doc, [part("rtc", "rtc", 10, 20, { start: "clock" })], [wire(pin("rtc", "gnd"), pin("uno", "gnd2"), BLACK), wire(pin("rtc", "vcc"), pin("uno", "5v"), RED)]),
      }),
    },
    {
      title: "Join the I²C bus",
      body: "The module talks over **I²C**, on the same two pins as the OLED display: **SDA** goes to **A4** and **SCL** goes to **A5**.",
      goals: [joined("SDA reaches A4", RTC("sda"), UNO("a4")), joined("SCL reaches A5", RTC("scl"), UNO("a5"))],
      hint: "A4 and A5 are the last two sockets in the analog group, on the bottom right of the Uno.",
      after: "The clock answers at address 0x68 and an OLED at 0x3C, so both can share these two wires. That is all a desk clock needs.",
      solution: (prev) => ({ ...prev, doc: add(prev.doc, [], [wire(pin("rtc", "sda"), pin("uno", "a4"), GREEN), wire(pin("rtc", "scl"), pin("uno", "a5"), YELLOW)]) }),
    },
    {
      title: "Write the sketch",
      body: [
        "- At the top: `#include <Wire.h>`, `#include <RTClib.h>` and `RTC_DS3231 rtc;`",
        "- In `setup()`: `rtc.begin();`",
        "- The clock needs setting **once**. `rtc.lostPower()` is true if it has ever stopped. Only then, call `rtc.adjust(DateTime(2026, 1, 1, 12, 0, 0));` (year, month, day, hour, minute, second).",
        "- In `loop()`: `DateTime now = rtc.now();` reads the time. Print it in the form `2026-01-01 12:00:00`, then `delay(1000);`.",
      ].join("\n"),
      goals: [
        codeHas("The RTClib library is included", /#include\s*<RTClib\.h>/),
        codeHas("begin() starts the clock", /RTC_DS3231\s+(\w+)[\s\S]*\b\1\.begin\s*\(/),
        codeHas("adjust() is used only if lostPower() is true", /if\s*\([^;{]*\.lostPower\s*\(\s*\)[\s\S]*\.adjust\s*\(/),
        codeHas("now() reads the time", /\.now\s*\(\s*\)/),
      ],
      hint: "To print the time: char text[20] = \"YYYY-MM-DD hh:mm:ss\"; Serial.println(now.toString(text)); fills in the pattern. Show me gives the whole sketch.",
      after: "Setting the clock on every start is a common mistake: each restart would throw away the right time. That is why adjust() sits behind lostPower().",
      solution: (prev) => ({ ...prev, code: SKETCHES.clock }),
    },
    {
      title: "Read the time",
      body: "Upload and run, and open the **Serial monitor**. This module arrives already set to your computer's time, so compare the two.",
      goals: [
        built,
        running,
        seen("The sketch printed the time on the clock", printsClock),
        seen("The time moved on by itself", (c) => printsClock(c) && new Set(stamps(c.serial)).size >= 3),
      ],
      hint: "If it prints No clock found, check SDA, SCL and the power. Select the module to see the time it really holds. The time must be printed as 2026-01-01 12:00:00.",
      after: (c) => {
        const t = stamps(c.serial).at(-1);
        return `${t ? `Your clock says ${t.slice(11)} on ${t.slice(0, 10)}. ` : ""}The sketch does no counting. It only asks, and could ask once a day and still be right. A DS3231 drifts by about a minute a year.`;
      },
      solution: (prev) => prev,
      demo: (d) => d.run(3.2),
    },
    {
      title: "Fit a new battery",
      body: [
        "A module fresh from the shop, or with a new coin cell, does not know the time. Select it and change **When the simulation starts** to **Never set (new battery)**.",
        "Then press **Reset** and **Run**, so that `setup()` runs again. The sketch should notice and set the clock.",
      ].join("\n\n"),
      goals: [
        prop("rtc", "start", "The clock starts out never set", (v) => v === "lost"),
        running,
        // The clock says so itself: just after the setting changes, the last frame still shows the old clock.
        seen("The sketch set the clock, and printed the new time", (c) => /sketch has set it/.test(extraOf(c, "rtc", "Time was lost") ?? "") && printsClock(c)),
      ],
      hint: "If the time shows the year 2000, setup() has not run since the change: press Reset, then Run. An unset DS3231 starts from the first of January 2000.",
      after: (c) => {
        const t = stamps(c.serial).at(-1);
        return `${t ? `The clock now says ${t}, counting from the time in your sketch. ` : ""}The chip keeps a flag that means "I have stopped at some point". lostPower() reads it, and adjust() clears it.`;
      },
      solution: (prev) => ({ ...prev, doc: withProp(prev.doc, "rtc", "start", "lost") }),
      demo: (d) => d.run(2.2),
    },
    {
      title: "Pull the plug",
      body: [
        "Now compare the two timekeepers. Change `loop()` so that it prints both, in the form `Running for 5 s   Clock: 12:00:05`. Use `millis() / 1000` for the first number and the pattern `\"hh:mm:ss\"` for the time. Upload and let it run for a few seconds.",
        "Then cut the power: select the **Uno** and change **Powered from** to **VIN or 5V pin**. Nothing is connected there, so this is the same as pulling out the USB cable. Wait a few seconds, change it back to **USB cable**, and read the serial monitor.",
      ].join("\n\n"),
      goals: [
        built,
        running,
        seen("The Uno lost its power", (c) => liveOf(c, "uno")?.uno?.powered === false),
        seen("Afterwards the Uno counted from 0 again, but the clock had moved on", (c) => !!powerCut(c.serial)),
      ],
      hint: "Do not press Reset: that starts the whole simulation again, clock included. Let the sketch print at least three lines before the power cut. Show me gives the sketch.",
      after: (c) => {
        const cut = powerCut(c.serial);
        if (!cut) return "The Uno forgot everything, but the coin cell kept the clock going.";
        return `Before the cut the Uno had counted to ${cut.before.up} s, and the clock said ${cut.before.text}. Afterwards the Uno was back at ${cut.after.up} s, but the clock said ${cut.after.text}, ${cut.moved} s later: its coin cell had kept it going. It had not lost the time, so the sketch did not set it again.`;
      },
      solution: (prev) => ({ ...prev, code: SKETCHES.uptime }),
      demo: (d) => {
        d.run(3.2);
        d.setProp("uno", "power", "ext");
        d.run(2.5);
        d.setProp("uno", "power", "usb");
        d.run(1.2);
      },
    },
  ],
  takeaways: [
    "millis() starts from 0 at every power-up; a real-time clock keeps going on its own coin cell.",
    "Set the clock once, behind lostPower(), and never on every start.",
    "The DS3231 uses I²C at address 0x68, so it can share A4 and A5 with a display.",
  ],
};

export const deviceLessons: Lesson[] = [dhtLesson, stripLesson, keypadLesson, shiftLesson, rtcLesson];
