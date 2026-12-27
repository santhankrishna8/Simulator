/**
 * The Arduino language and the libraries the compile service has, explained for beginners.
 * Used for the editor's suggestions and for the help shown over a word.
 */

export interface Doc {
  name: string;
  kind: "function" | "constant" | "type" | "keyword";
  /** How it is written. */
  sig: string;
  info: string;
  /** What each parameter means. */
  params?: Record<string, string>;
  /** What to type in when it is chosen, with ${fields} to fill in and ${} for where to end up. Made from `sig` if left out. */
  insert?: string;
}

const fn = (sig: string, info: string, params?: Record<string, string>, insert?: string): Doc => {
  const name = /(\w+)\(/.exec(sig)![1];
  return { name, kind: "function", sig, info, params, insert };
};
const constant = (name: string, info: string): Doc => ({ name, kind: "constant", sig: name, info });
const type = (name: string, info: string, sig = name, insert = name): Doc => ({ name, kind: "type", sig, info, insert });

const PIN = "the pin's number, such as 13 or A0";

/* ---------- functions ---------- */

export const FUNCTIONS: Doc[] = [
  fn("pinMode(pin, mode)", "Sets what a pin is for. Do this once, in setup().", { pin: PIN, mode: "OUTPUT to drive something, INPUT to read, or INPUT_PULLUP to read a button wired to ground" }, "pinMode(${pin}, ${OUTPUT})"),
  fn("digitalWrite(pin, value)", "Switches an output pin fully on (5 V) or fully off (0 V).", { pin: PIN, value: "HIGH for on, LOW for off" }, "digitalWrite(${pin}, ${HIGH})"),
  fn("digitalRead(pin)", "Reads whether a pin is at a high or a low voltage. Gives HIGH or LOW.", { pin: PIN }),
  fn("analogRead(pin)", "Measures the voltage on an analog pin. Gives 0 for 0 V up to 1023 for 5 V.", { pin: "A0 to A5" }),
  fn("analogWrite(pin, value)", "Dims a pin by switching it on and off very quickly (PWM). Works only on pins marked ~: 3, 5, 6, 9, 10 and 11.", { pin: "a pin marked ~", value: "0 (always off) to 255 (always on)" }),
  fn("analogReference(type)", "Chooses the voltage that analogRead() counts as 1023.", { type: "DEFAULT (5 V), INTERNAL (1.1 V) or EXTERNAL (the AREF pin)" }),
  fn("delay(ms)", "Stops the sketch for a while. Nothing else in loop() happens meanwhile.", { ms: "how long, in thousandths of a second: 1000 is one second" }),
  fn("delayMicroseconds(us)", "A very short wait.", { us: "how long, in millionths of a second, up to 16383" }),
  fn("millis()", "How many thousandths of a second the sketch has been running. Keep it in an unsigned long. Use it to time things without stopping."),
  fn("micros()", "How many millionths of a second the sketch has been running, in steps of 4. Keep it in an unsigned long."),
  fn("map(value, fromLow, fromHigh, toLow, toHigh)", "Moves a number from one range to another, such as 0–1023 to 0–180. Whole numbers only.", { value: "the number to change", fromLow: "bottom of the range it is in now", fromHigh: "top of that range", toLow: "bottom of the range you want", toHigh: "top of the range you want" }, "map(${value}, ${0}, ${1023}, ${0}, ${255})"),
  fn("constrain(x, low, high)", "Keeps a number inside limits: gives low if x is below it, high if x is above it.", { x: "the number", low: "the smallest allowed", high: "the largest allowed" }),
  fn("tone(pin, frequency)", "Plays a note on a buzzer or speaker until noTone(). A third number stops it after that many milliseconds.", { pin: PIN, frequency: "the pitch in hertz: 440 is an A" }),
  fn("noTone(pin)", "Stops the note that tone() started.", { pin: PIN }),
  fn("pulseIn(pin, value, timeout)", "Waits for a pulse and measures how long it lasts, in microseconds. Gives 0 if none came in time.", { pin: PIN, value: "HIGH or LOW: which kind of pulse", timeout: "how long to wait, in microseconds (1 second if left out)" }, "pulseIn(${pin}, ${HIGH}, ${30000})"),
  fn("shiftOut(dataPin, clockPin, bitOrder, value)", "Sends eight bits, one after another, to a chip such as a 74HC595.", { dataPin: "the pin that carries the bits", clockPin: "the pin that ticks once for each bit", bitOrder: "MSBFIRST or LSBFIRST: which end to start from", value: "the byte to send" }, "shiftOut(${dataPin}, ${clockPin}, ${MSBFIRST}, ${value})"),
  fn("shiftIn(dataPin, clockPin, bitOrder)", "Reads eight bits, one after another.", { dataPin: "the pin to read", clockPin: "the pin that ticks once for each bit", bitOrder: "MSBFIRST or LSBFIRST" }),
  fn("attachInterrupt(interrupt, function, mode)", "Runs one of your functions the moment a pin changes, whatever loop() is doing. Keep that function very short, with no delay() in it.", { interrupt: "digitalPinToInterrupt(2) or digitalPinToInterrupt(3)", function: "the function to run, without brackets", mode: "RISING, FALLING, CHANGE or LOW" }, "attachInterrupt(digitalPinToInterrupt(${2}), ${function}, ${FALLING})"),
  fn("detachInterrupt(interrupt)", "Stops an interrupt set up with attachInterrupt().", { interrupt: "digitalPinToInterrupt(pin)" }),
  fn("digitalPinToInterrupt(pin)", "The interrupt number that belongs to a pin, for attachInterrupt().", { pin: "2 or 3 on the Uno" }),
  fn("noInterrupts()", "Holds interrupts back for a moment, for example while you copy a number they change. Call interrupts() straight after."),
  fn("interrupts()", "Lets interrupts happen again after noInterrupts()."),
  fn("random(min, max)", "A random whole number, from min up to one less than max. With one number, it starts from 0.", { min: "the smallest it can be", max: "one more than the largest" }),
  fn("randomSeed(seed)", "Starts random() somewhere new, so it differs each time. An unconnected analog pin gives a good seed.", { seed: "any number" }, "randomSeed(analogRead(${A0}))"),
  fn("abs(x)", "The number without its minus sign.", { x: "the number" }),
  fn("min(a, b)", "The smaller of two numbers.", { a: "one number", b: "the other" }),
  fn("max(a, b)", "The larger of two numbers.", { a: "one number", b: "the other" }),
  fn("pow(base, exponent)", "A number to a power. The answer is a float, so it may be very slightly off.", { base: "the number", exponent: "the power" }),
  fn("sqrt(x)", "The square root.", { x: "the number" }),
  fn("sin(angle)", "The sine of an angle.", { angle: "in radians: degrees × PI / 180" }),
  fn("cos(angle)", "The cosine of an angle.", { angle: "in radians: degrees × PI / 180" }),
  fn("tan(angle)", "The tangent of an angle.", { angle: "in radians: degrees × PI / 180" }),
  fn("round(x)", "The nearest whole number.", { x: "the number" }),
  fn("isnan(x)", "True if a float is “not a number”, which is how some sensors say that a reading failed.", { x: "the number to test" }),
  fn("bitRead(x, n)", "Reads one bit of a number: 0 or 1.", { x: "the number", n: "which bit, counting from 0 on the right" }),
  fn("bitWrite(x, n, b)", "Sets one bit of a variable.", { x: "the variable", n: "which bit, counting from 0 on the right", b: "0 or 1" }),
  fn("bitSet(x, n)", "Sets one bit of a variable to 1.", { x: "the variable", n: "which bit, counting from 0 on the right" }),
  fn("bitClear(x, n)", "Sets one bit of a variable to 0.", { x: "the variable", n: "which bit, counting from 0 on the right" }),
  fn("highByte(x)", "The upper eight bits of a 16-bit number.", { x: "the number" }),
  fn("lowByte(x)", "The lower eight bits of a number.", { x: "the number" }),
  fn("F(\"text\")", "Keeps text in flash memory instead of RAM, which the Uno has little of. Use it inside print().", undefined, "F(\"${text}\")"),
  fn("isDigit(c)", "True if a character is 0 to 9.", { c: "the character" }),
  fn("isAlpha(c)", "True if a character is a letter.", { c: "the character" }),
  fn("sizeof(x)", "How many bytes something takes in memory. An array's length is sizeof(a) / sizeof(a[0]).", { x: "a variable or a type" }),
];

/* ---------- constants ---------- */

export const CONSTANTS: Doc[] = [
  constant("HIGH", "On: a pin at 5 V."),
  constant("LOW", "Off: a pin at 0 V."),
  constant("INPUT", "For pinMode(): the pin only listens. With nothing wired to it, its reading wanders."),
  constant("OUTPUT", "For pinMode(): the pin drives something, up to about 20 mA."),
  constant("INPUT_PULLUP", "For pinMode(): the pin listens, held at 5 V by a resistor inside the chip. Wire a button from the pin to ground, and it reads LOW when pressed."),
  constant("LED_BUILTIN", "The pin of the small light on the board marked L: 13 on the Uno."),
  constant("true", "Yes. The same as 1."),
  constant("false", "No. The same as 0."),
  constant("RISING", "For attachInterrupt(): when the pin goes from LOW to HIGH."),
  constant("FALLING", "For attachInterrupt(): when the pin goes from HIGH to LOW."),
  constant("CHANGE", "For attachInterrupt(): whenever the pin changes."),
  constant("MSBFIRST", "Send the leftmost bit first."),
  constant("LSBFIRST", "Send the rightmost bit first."),
  constant("PI", "3.14159, half a turn in radians."),
  constant("HEX", "For print(): show a number in base 16."),
  constant("BIN", "For print(): show a number as ones and zeros."),
  constant("DEC", "For print(): show a number the ordinary way."),
  ...[0, 1, 2, 3, 4, 5].map((n) => constant(`A${n}`, `Analog pin ${n}. analogRead(A${n}) measures its voltage.${n === 4 ? " Also SDA, the I²C data wire." : n === 5 ? " Also SCL, the I²C clock wire." : ""}`)),
];

/* ---------- types and words of the language ---------- */

export const TYPES: Doc[] = [
  type("int", "A whole number from −32,768 to 32,767. The usual choice."),
  type("long", "A whole number up to about ±2 billion. Takes four bytes."),
  { ...type("unsigned long", "A whole number from 0 to about 4 billion. The right type for millis()."), name: "unsigned" },
  type("float", "A number with a decimal point, good to about 6 digits."),
  type("bool", "Yes or no: true or false."),
  type("byte", "A whole number from 0 to 255. Takes one byte."),
  type("char", "One character, in single quotes: 'A'."),
  type("String", "Text, in double quotes. Handy, but it uses a lot of the Uno's small memory."),
  type("void", "Written before a function that gives nothing back."),
  type("uint8_t", "A whole number from 0 to 255, the same as byte."),
  type("uint16_t", "A whole number from 0 to 65,535."),
  type("uint32_t", "A whole number from 0 to about 4 billion, the same as unsigned long."),
];

export const KEYWORDS: Doc[] = [
  { name: "const", kind: "keyword", sig: "const int ledPin = 13;", info: "A value that never changes. The compiler stops you from changing it by mistake.", insert: "const " },
  { name: "static", kind: "keyword", sig: "static int count = 0;", info: "Inside a function: a variable that keeps its value until the function runs again.", insert: "static " },
  { name: "volatile", kind: "keyword", sig: "volatile bool pressed = false;", info: "For a variable that an interrupt changes. It makes the rest of the sketch read it fresh every time.", insert: "volatile " },
  { name: "return", kind: "keyword", sig: "return value;", info: "Leaves the function, handing back a value if it has one to give.", insert: "return" },
  { name: "break", kind: "keyword", sig: "break;", info: "Leaves the loop or the switch it is in.", insert: "break;" },
  { name: "continue", kind: "keyword", sig: "continue;", info: "Skips to the next time round the loop.", insert: "continue;" },
  { name: "#include", kind: "keyword", sig: "#include <Servo.h>", info: "Adds a library to the sketch. Goes at the very top, with no semicolon.", insert: "#include <${Servo}.h>" },
  { name: "#define", kind: "keyword", sig: "#define LED_PIN 13", info: "Gives a name to a value. No equals sign and no semicolon.", insert: "#define ${NAME} ${value}" },
];

/** Blocks of code to drop in, by the word that starts them. */
export const SNIPPETS: (Doc & { insert: string })[] = [
  { name: "setup", kind: "keyword", sig: "void setup() { … }", info: "Runs once, when the board starts.", insert: "void setup() {\n\t${}\n}" },
  { name: "loop", kind: "keyword", sig: "void loop() { … }", info: "Runs again and again, for as long as the board has power.", insert: "void loop() {\n\t${}\n}" },
  { name: "if", kind: "keyword", sig: "if (condition) { … }", info: "Runs the block only when the condition is true. Use == to compare.", insert: "if (${condition}) {\n\t${}\n}" },
  { name: "else", kind: "keyword", sig: "else { … }", info: "After an if: runs when its condition was false.", insert: "else {\n\t${}\n}" },
  { name: "for", kind: "keyword", sig: "for (int i = 0; i < 10; i++) { … }", info: "Repeats the block a set number of times. Here i counts 0, 1, 2 … 9.", insert: "for (int ${i} = 0; ${i} < ${10}; ${i}++) {\n\t${}\n}" },
  { name: "while", kind: "keyword", sig: "while (condition) { … }", info: "Repeats the block for as long as the condition is true.", insert: "while (${condition}) {\n\t${}\n}" },
  { name: "switch", kind: "keyword", sig: "switch (variable) { case 1: … }", info: "Chooses what to do from a variable's value. End each case with break.", insert: "switch (${variable}) {\n\tcase ${1}:\n\t\t${}\n\t\tbreak;\n\tdefault:\n\t\tbreak;\n}" },
  { name: "every", kind: "keyword", sig: "if (millis() - last >= interval) { … }", info: "Does something at a steady pace without delay(), so the rest of loop() keeps running.", insert: "static unsigned long ${last} = 0;\nif (millis() - ${last} >= ${1000}) {\n\t${last} = millis();\n\t${}\n}" },
];

/* ---------- libraries ---------- */

const PRINT: Doc[] = [
  fn("print(value)", "Writes text or a number, and stays on the same line.", { value: "text in double quotes, or a variable. For a float, a second number sets the decimal places" }),
  fn("println(value)", "Writes text or a number, then starts a new line.", { value: "text in double quotes, or a variable. For a float, a second number sets the decimal places" }),
  fn("write(value)", "Sends one raw byte.", { value: "0 to 255, or one character" }),
];
const STREAM: Doc[] = [
  fn("available()", "How many characters have arrived and are waiting to be read."),
  fn("read()", "Takes the next character that arrived, or −1 if there is none."),
  fn("peek()", "Looks at the next character without taking it."),
];

const SERIAL: Doc[] = [
  fn("begin(speed)", "Starts the serial port. Do this once, in setup().", { speed: "bits per second. 9600 is usual" }, "begin(${9600})"),
  ...PRINT, ...STREAM,
  fn("parseInt()", "Reads digits as they arrive and gives them as a whole number."),
  fn("parseFloat()", "Reads digits as they arrive and gives them as a number with a decimal point."),
  fn("readString()", "Collects everything that arrives into a String, until a second passes with nothing new."),
  fn("readStringUntil(end)", "Collects characters into a String until a certain one arrives.", { end: "the character to stop at, such as '\\n'" }, "readStringUntil('${\\n}')"),
  fn("setTimeout(ms)", "How long the functions that wait for input, such as parseInt(), may wait.", { ms: "in milliseconds. 1000 if you do not set it" }),
  fn("flush()", "Waits until everything printed has been sent."),
];

const GFX: Doc[] = [
  fn("setCursor(x, y)", "Moves to where the next text will go.", { x: "pixels from the left", y: "pixels from the top" }),
  fn("setTextSize(size)", "Sets how big text is.", { size: "1 is 6 × 8 pixels a letter, 2 is twice that" }),
  fn("setTextColor(color)", "Sets the colour of text. Without this, text may not show.", { color: "SSD1306_WHITE on an OLED" }),
  fn("drawPixel(x, y, color)", "Lights one dot.", { x: "from the left", y: "from the top", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("drawLine(x0, y0, x1, y1, color)", "Draws a line between two points.", { x0: "start, from the left", y0: "start, from the top", x1: "end, from the left", y1: "end, from the top", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("drawRect(x, y, w, h, color)", "Draws the outline of a box.", { x: "left edge", y: "top edge", w: "width", h: "height", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("fillRect(x, y, w, h, color)", "Draws a solid box.", { x: "left edge", y: "top edge", w: "width", h: "height", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("drawCircle(x, y, r, color)", "Draws the outline of a circle.", { x: "centre, from the left", y: "centre, from the top", r: "radius", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("fillCircle(x, y, r, color)", "Draws a solid circle.", { x: "centre, from the left", y: "centre, from the top", r: "radius", color: "SSD1306_WHITE or SSD1306_BLACK" }),
  fn("setRotation(turns)", "Turns everything drawn after this.", { turns: "0 to 3 quarter turns" }),
  fn("width()", "The screen's width in pixels."),
  fn("height()", "The screen's height in pixels."),
];

export interface Library {
  /** The file to #include, or null for what every sketch has. */
  header: string | null;
  doc: Doc;
  members: Doc[];
  /** It exists as soon as the library is included: `Wire`, not something you create. */
  ready?: boolean;
}

export const LIBRARIES: Record<string, Library> = {
  Serial: { header: null, ready: true, doc: type("Serial", "Messages between the board and the computer. Read them in the Serial monitor."), members: SERIAL },
  String: {
    header: null, doc: TYPES.find((t) => t.name === "String")!,
    members: [
      fn("length()", "How many characters it has."),
      fn("charAt(n)", "One of its characters.", { n: "which, counting from 0" }),
      fn("indexOf(text)", "Where some text first appears, counting from 0, or −1 if it does not.", { text: "what to look for" }),
      fn("substring(from, to)", "Part of the text.", { from: "the first character, counting from 0", to: "one past the last. Leave it out for the rest" }),
      fn("toInt()", "The whole number it starts with, or 0."),
      fn("toFloat()", "The number it starts with, or 0."),
      fn("equals(other)", "True if both are the same. == does this too.", { other: "the text to compare with" }),
      fn("startsWith(text)", "True if it begins with this.", { text: "what to look for" }),
      fn("trim()", "Removes spaces and line ends from both ends."),
      fn("toUpperCase()", "Changes it to capital letters."),
      fn("toLowerCase()", "Changes it to small letters."),
      fn("replace(find, with)", "Swaps every match for something else.", { find: "what to look for", with: "what to put there" }),
    ],
  },
  Servo: {
    header: "Servo.h", doc: type("Servo", "A servo motor that turns to an angle.", "Servo myServo;", "Servo ${myServo};"),
    members: [
      fn("attach(pin)", "Says which pin the servo's signal wire is on. Do this in setup().", { pin: "any digital pin" }),
      fn("write(angle)", "Turns to an angle. It takes a moment to get there.", { angle: "0 to 180 degrees" }),
      fn("writeMicroseconds(us)", "Sets the pulse length directly.", { us: "about 544 (0°) to 2400 (180°)" }),
      fn("read()", "The angle last asked for. The servo may still be on its way."),
      fn("attached()", "True if attach() has been called."),
      fn("detach()", "Lets go: the servo stops holding its position."),
    ],
  },
  Stepper: {
    header: "Stepper.h", doc: type("Stepper", "A stepper motor. With the ULN2003 board, give the pins in the order IN1, IN3, IN2, IN4.", "Stepper motor(2048, 8, 10, 9, 11);", "Stepper ${motor}(${2048}, ${8}, ${10}, ${9}, ${11});"),
    members: [
      fn("setSpeed(rpm)", "Sets how fast step() turns. It does not move the motor.", { rpm: "turns a minute: up to about 15 for a 28BYJ-48" }),
      fn("step(steps)", "Turns by a number of steps. The sketch waits here until it is done.", { steps: "a negative number turns the other way" }),
    ],
  },
  LiquidCrystal: {
    header: "LiquidCrystal.h", doc: type("LiquidCrystal", "A character display such as the 16×2 LCD. The numbers are the pins it is wired to.", "LiquidCrystal lcd(rs, enable, d4, d5, d6, d7);", "LiquidCrystal ${lcd}(${12}, ${11}, ${5}, ${4}, ${3}, ${2});"),
    members: [
      fn("begin(columns, rows)", "Starts the display. Do this in setup().", { columns: "letters in a row", rows: "how many rows" }, "begin(${16}, ${2})"),
      ...PRINT.filter((d) => d.name !== "println"),
      fn("setCursor(column, row)", "Moves to where the next text will go. Both count from 0.", { column: "0 is the leftmost", row: "0 is the top row" }),
      fn("clear()", "Wipes the display and goes back to the top left."),
      fn("home()", "Goes back to the top left without wiping."),
      fn("createChar(number, pattern)", "Makes a character of your own. Show it with write(number).", { number: "0 to 7", pattern: "an array of 8 bytes, one for each row of dots" }),
      fn("cursor()", "Shows an underline where the next letter will go."),
      fn("noCursor()", "Hides the underline."),
      fn("blink()", "Makes a block blink where the next letter will go."),
      fn("noBlink()", "Stops the blinking block."),
      fn("scrollDisplayLeft()", "Moves everything one place to the left."),
      fn("scrollDisplayRight()", "Moves everything one place to the right."),
      fn("display()", "Shows the text again after noDisplay()."),
      fn("noDisplay()", "Hides the text but remembers it."),
    ],
  },
  Wire: {
    header: "Wire.h", ready: true, doc: type("Wire", "The I²C bus: talks to many devices over two wires, A4 (SDA) and A5 (SCL)."),
    members: [
      fn("begin()", "Joins the bus. Do this in setup()."),
      fn("beginTransmission(address)", "Starts a message to one device.", { address: "the device's number on the bus, such as 0x3C" }),
      fn("write(value)", "Adds a byte to the message.", { value: "0 to 255" }),
      fn("endTransmission()", "Sends the message. Gives 0 if the device answered."),
      fn("requestFrom(address, count)", "Asks a device for some bytes.", { address: "the device's number on the bus", count: "how many bytes" }),
      ...STREAM.slice(0, 2),
      fn("setClock(speed)", "Sets how fast the bus runs.", { speed: "100000 (usual) or 400000" }),
    ],
  },
  SPI: {
    header: "SPI.h", ready: true, doc: type("SPI", "The SPI bus: fast, on pins 11 (MOSI), 12 (MISO) and 13 (SCK)."),
    members: [
      fn("begin()", "Starts the bus. Do this in setup()."),
      fn("transfer(value)", "Sends a byte and gives back the one that came the other way.", { value: "0 to 255" }),
      fn("beginTransaction(settings)", "Sets the speed and mode before talking to a device.", { settings: "SPISettings(speed, bitOrder, mode)" }, "beginTransaction(SPISettings(${1000000}, ${MSBFIRST}, ${SPI_MODE0}))"),
      fn("endTransaction()", "Finishes talking to a device."),
      fn("end()", "Stops the bus."),
    ],
  },
  EEPROM: {
    header: "EEPROM.h", ready: true, doc: type("EEPROM", "1024 bytes of memory that are kept when the power is off."),
    members: [
      fn("read(address)", "Reads one byte.", { address: "0 to 1023" }),
      fn("write(address, value)", "Stores one byte. Each place wears out after about 100,000 writes.", { address: "0 to 1023", value: "0 to 255" }),
      fn("update(address, value)", "Stores one byte only if it differs, which saves wear.", { address: "0 to 1023", value: "0 to 255" }),
      fn("get(address, variable)", "Reads a variable of any type.", { address: "where it starts", variable: "the variable to fill" }),
      fn("put(address, variable)", "Stores a variable of any type.", { address: "where it starts", variable: "the variable to store" }),
      fn("length()", "How many bytes there are."),
    ],
  },
  SoftwareSerial: {
    header: "SoftwareSerial.h", doc: type("SoftwareSerial", "A second serial port on two ordinary pins.", "SoftwareSerial port(rx, tx);", "SoftwareSerial ${port}(${10}, ${11});"),
    members: [
      fn("begin(speed)", "Starts the port.", { speed: "bits per second, such as 9600" }, "begin(${9600})"), ...PRINT, ...STREAM,
      fn("listen()", "With several ports, chooses this one to receive."),
    ],
  },
  DHT: {
    header: "DHT.h", doc: type("DHT", "A DHT11 or DHT22 temperature and humidity sensor.", "DHT dht(pin, DHT11);", "DHT ${dht}(${2}, ${DHT11});"),
    members: [
      fn("begin()", "Starts the sensor. Do this in setup()."),
      fn("readTemperature()", "The temperature in °C, or “not a number” if the sensor did not answer. Use readTemperature(true) for °F."),
      fn("readHumidity()", "The humidity in percent, or “not a number” if the sensor did not answer."),
      fn("computeHeatIndex(temperature, humidity, fahrenheit)", "How hot it feels.", { temperature: "the reading", humidity: "in percent", fahrenheit: "false for °C" }, "computeHeatIndex(${temperature}, ${humidity}, ${false})"),
    ],
  },
  Adafruit_NeoPixel: {
    header: "Adafruit_NeoPixel.h",
    doc: type("Adafruit_NeoPixel", "A strip of lights (WS2812, “NeoPixel”) that each have their own colour.", "Adafruit_NeoPixel strip(count, pin, NEO_GRB + NEO_KHZ800);", "Adafruit_NeoPixel ${strip}(${8}, ${6}, NEO_GRB + NEO_KHZ800);"),
    members: [
      fn("begin()", "Gets the strip ready. Do this in setup()."),
      fn("setPixelColor(n, color)", "Chooses a light's colour. Nothing changes until show().", { n: "which light, counting from 0", color: "from Color(). Or give red, green and blue as three numbers" }),
      fn("show()", "Sends the colours to the strip."),
      fn("clear()", "Sets every light to off. Call show() after."),
      fn("setBrightness(level)", "Dims the whole strip. Do this once, in setup().", { level: "0 to 255" }),
      fn("Color(red, green, blue)", "Mixes a colour.", { red: "0 to 255", green: "0 to 255", blue: "0 to 255" }),
      fn("ColorHSV(hue)", "A colour from the colour wheel. Saturation and brightness can follow, 0 to 255 each.", { hue: "0 to 65535 is once round the wheel" }),
      fn("fill(color)", "Sets every light to one colour. Call show() after.", { color: "from Color()" }),
      fn("numPixels()", "How many lights the strip has."),
    ],
  },
  Keypad: {
    header: "Keypad.h",
    doc: type("Keypad", "A keypad with its keys in rows and columns.", "Keypad pad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);", "Keypad ${pad} = Keypad(makeKeymap(${keys}), ${rowPins}, ${colPins}, ${ROWS}, ${COLS});"),
    members: [
      fn("getKey()", "The key just pressed, or 0 if there is none. Call it often."),
      fn("waitForKey()", "Stops until a key is pressed, and gives it."),
      fn("isPressed(key)", "True while a certain key is held.", { key: "such as '5'" }),
      fn("getState()", "What the keypad is doing: IDLE, PRESSED, RELEASED or HOLD."),
      fn("setDebounceTime(ms)", "Ignores the bouncing of the contacts for this long.", { ms: "in milliseconds. 10 if you do not set it" }),
      fn("setHoldTime(ms)", "How long a key must be down to count as held.", { ms: "in milliseconds" }),
    ],
  },
  Adafruit_SSD1306: {
    header: "Adafruit_SSD1306.h",
    doc: type("Adafruit_SSD1306", "A small OLED display, wired to A4 (SDA) and A5 (SCL).", "Adafruit_SSD1306 display(128, 64, &Wire, -1);", "Adafruit_SSD1306 ${display}(128, 64, &Wire, -1);"),
    members: [
      fn("begin(voltage, address)", "Starts the display. Gives false if there was not enough memory.", { voltage: "SSD1306_SWITCHCAPVCC", address: "usually 0x3C" }, "begin(SSD1306_SWITCHCAPVCC, ${0x3C})"),
      fn("clearDisplay()", "Wipes the picture in memory. The screen changes at the next display()."),
      fn("display()", "Sends the picture to the screen. Nothing you draw shows until this."),
      ...PRINT, ...GFX,
      fn("invertDisplay(on)", "Swaps lit and dark.", { on: "true or false" }),
    ],
  },
  RTC_DS3231: {
    header: "RTClib.h", doc: type("RTC_DS3231", "A DS3231 clock module, wired to A4 (SDA) and A5 (SCL).", "RTC_DS3231 rtc;", "RTC_DS3231 ${rtc};"),
    members: [
      fn("begin()", "Starts the clock. Gives false if it did not answer."),
      fn("now()", "The date and time now, as a DateTime."),
      fn("adjust(time)", "Sets the clock.", { time: "DateTime(year, month, day, hour, minute, second)" }),
      fn("lostPower()", "True if the clock has stopped since it was last set."),
      fn("getTemperature()", "The temperature inside the module, in °C."),
    ],
  },
  DateTime: {
    header: "RTClib.h", doc: type("DateTime", "A date and a time.", "DateTime now = rtc.now();", "DateTime ${now} = ${rtc}.now();"),
    members: [
      fn("year()", "The year, such as 2026."), fn("month()", "The month, 1 to 12."), fn("day()", "The day of the month."),
      fn("hour()", "The hour, 0 to 23."), fn("minute()", "The minute."), fn("second()", "The second."),
      fn("dayOfTheWeek()", "0 for Sunday to 6 for Saturday."),
      fn("unixtime()", "Seconds since the start of 1970. Good for working out how long something took."),
      fn("toString(text)", "Fills in a pattern such as \"hh:mm:ss\".", { text: "a char array holding the pattern" }),
    ],
  },
};

/** Files that can be included, with what they are for. */
export const HEADERS: Record<string, string> = Object.fromEntries(
  Object.values(LIBRARIES).filter((l) => l.header).reverse().map((l) => [l.header!, l.doc.info]),
);
HEADERS["Adafruit_GFX.h"] = "Shapes and text for Adafruit displays. The OLED needs it too.";

const plainDocs = new Map([...FUNCTIONS, ...CONSTANTS, ...TYPES, ...KEYWORDS, ...SNIPPETS].map((d) => [d.name, d]));

/** The explanation for a word on its own. */
export const docFor = (name: string): Doc | null => plainDocs.get(name) ?? (Object.hasOwn(LIBRARIES, name) ? LIBRARIES[name].doc : null);

/** The explanation for `object.name()`, where the object is of this type. */
export const memberDoc = (typeName: string, name: string): Doc | null =>
  Object.hasOwn(LIBRARIES, typeName) ? LIBRARIES[typeName].members.find((m) => m.name === name) ?? null : null;

/** What to type in for a suggestion, with its ${fields}. */
export function insertText(d: Doc): string {
  if (d.insert) return d.insert;
  if (d.kind !== "function") return d.name;
  const inside = /\((.*)\)$/.exec(d.sig)?.[1] ?? "";
  return `${d.name}(${inside ? inside.split(", ").map((p) => `\${${p}}`).join(", ") : ""})`;
}

/**
 * A template in the editor's own form. There, a bare number is a field's position and not its
 * text, so every field gets a number and keeps its text. A name used twice is filled in once.
 */
export function toSnippet(template: string): string {
  const seen = new Map<string, number>();
  let n = 0;
  return template.replace(/\$\{([^{}]*)\}/g, (_, text: string) => {
    if (!text) return "${0}";
    let at = /^[a-z]\w*$/i.test(text) ? seen.get(text) : undefined;
    if (!at) seen.set(text, (at = ++n));
    return `\${${at}:${text}}`;
  });
}

/** The template with its fields left as they are suggested. */
export const plainText = (template: string) => template.replace(/\$\{([^{}]*)\}/g, "$1").replace(/\t/g, "  ");
