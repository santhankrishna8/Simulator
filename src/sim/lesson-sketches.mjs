// Sketches used only by the guided lessons. They are bundled with the examples (see sketches.mjs),
// so a lesson's "Show me" runs even where no compile service is configured.
export const LESSON_SKETCHES = {
  dhtraw: `// Humidity sensor: read the DHT11's message by hand, one pulse at a time.
const int DATA = 2;

void setup() {
  Serial.begin(9600);
}

void loop() {
  delay(2000);                               // the sensor needs a rest between readings

  // Ask for a reading: hold the wire low for 20 ms, then let go of it.
  pinMode(DATA, OUTPUT);
  digitalWrite(DATA, LOW);
  delay(20);
  pinMode(DATA, INPUT_PULLUP);

  // The sensor says "I am here" with one long high pulse.
  if (pulseIn(DATA, HIGH, 1000) == 0) {      // 0 means no pulse came
    Serial.println("No answer. Check DATA and the power.");
    return;
  }

  // Then 40 bits: a short high pulse (27 us) is a 0, a long one (70 us) is a 1.
  byte message[5] = { 0, 0, 0, 0, 0 };
  for (int i = 0; i < 40; i++) {
    int width = pulseIn(DATA, HIGH, 1000);
    message[i / 8] = message[i / 8] * 2 + (width > 45);
  }

  Serial.print("Bytes: ");
  for (int i = 0; i < 5; i++) {
    Serial.print(message[i]);
    Serial.print(" ");
  }
  byte sum = message[0] + message[1] + message[2] + message[3];
  Serial.println(sum == message[4] ? "  Checksum OK" : "  Damaged, ignore it");
}
`,

  stripfirst: `// Light strip: the first three lights, each its own colour.
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);   // lights, data pin, type

void setup() {
  strip.begin();
  strip.setPixelColor(0, strip.Color(120, 0, 0));      // light 0: red
  strip.setPixelColor(1, strip.Color(0, 120, 0));      // light 1: green
  strip.setPixelColor(2, strip.Color(0, 0, 120));      // light 2: blue
  strip.show();                                        // send the colours to the strip
}

void loop() {
}
`,

  stripswap: `// Light strip: the same three colours, sent in the wrong order.
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(8, 6, NEO_RGB + NEO_KHZ800);   // wrong: this strip expects green first

void setup() {
  strip.begin();
  strip.setPixelColor(0, strip.Color(120, 0, 0));      // meant to be red
  strip.setPixelColor(1, strip.Color(0, 120, 0));      // meant to be green
  strip.setPixelColor(2, strip.Color(0, 0, 120));      // blue
  strip.show();
}

void loop() {
}
`,

  striprun: `// Light strip: one dot runs from end to end.
#include <Adafruit_NeoPixel.h>

const int COUNT = 8;
Adafruit_NeoPixel strip(COUNT, 6, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
}

void loop() {
  for (int i = 0; i < COUNT; i++) {
    strip.clear();                                     // forget the last dot
    strip.setPixelColor(i, strip.Color(0, 80, 120));
    strip.show();
    delay(100);
  }
}
`,

  stripwhite: `// Light strip: all eight lights white, dimmed to spare the USB port.
#include <Adafruit_NeoPixel.h>

Adafruit_NeoPixel strip(8, 6, NEO_GRB + NEO_KHZ800);

void setup() {
  strip.begin();
  strip.setBrightness(40);                             // out of 255
  strip.fill(strip.Color(255, 255, 255));              // every light
  strip.show();
}

void loop() {
}
`,

  keyscan: `// Keypad: find the pressed key by scanning, with no library.
const byte ROW_PINS[4] = { 9, 8, 7, 6 };
const byte COL_PINS[4] = { 5, 4, 3, 2 };
const char KEYS[4][5] = { "123A", "456B", "789C", "*0#D" };

void setup() {
  Serial.begin(9600);
  for (int r = 0; r < 4; r++) pinMode(ROW_PINS[r], INPUT_PULLUP);   // rows rest high
}

void loop() {
  for (int c = 0; c < 4; c++) {
    pinMode(COL_PINS[c], OUTPUT);            // pull this one column low
    digitalWrite(COL_PINS[c], LOW);
    for (int r = 0; r < 4; r++) {
      if (digitalRead(ROW_PINS[r]) == LOW) { // a key joins this row to the column
        Serial.print("Row ");
        Serial.print(r + 1);
        Serial.print(", column ");
        Serial.print(c + 1);
        Serial.print(" = ");
        Serial.println(KEYS[r][c]);
      }
    }
    pinMode(COL_PINS[c], INPUT);             // let go of it before trying the next
  }
  delay(200);
}
`,

  padlock: `// Keypad lock: type your own code, then # to unlock. * starts again.
#include <Keypad.h>

char keys[4][4] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};
byte rowPins[4] = { 9, 8, 7, 6 };
byte colPins[4] = { 5, 4, 3, 2 };
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, 4, 4);

const String CODE = "2580";
String typed = "";

void setup() {
  Serial.begin(9600);
  Serial.println("Enter the code, then #");
}

void loop() {
  char key = keypad.getKey();          // 0 when nothing new was pressed
  if (!key) return;

  if (key == '*') {
    typed = "";
  } else if (key == '#') {
    Serial.println(typed == CODE ? "Unlocked" : "Wrong code");
    typed = "";
  } else {
    typed += key;
    Serial.print("Typed: ");
    Serial.println(typed);
  }
}
`,

  shiftpattern: `// Shift register: set eight LEDs with one byte and three pins.
const int DATA = 11;    // SER
const int CLOCK = 12;   // SRCLK
const int LATCH = 8;    // RCLK

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);

  digitalWrite(LATCH, LOW);
  shiftOut(DATA, CLOCK, MSBFIRST, B10000111);   // one bit for each LED
  digitalWrite(LATCH, HIGH);                    // show them
}

void loop() {
}
`,

  shiftslow: `// Shift register: count in binary, sending the bits slowly enough to watch.
const int DATA = 11;    // SER
const int CLOCK = 12;   // SRCLK
const int LATCH = 8;    // RCLK

byte count = 0;

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
}

void loop() {
  count++;
  digitalWrite(LATCH, LOW);
  for (int i = 7; i >= 0; i--) {                // this is all that shiftOut() does
    digitalWrite(DATA, bitRead(count, i));      // put one bit on the wire
    digitalWrite(CLOCK, HIGH);                  // the chip takes it in now
    digitalWrite(CLOCK, LOW);
    delay(150);
  }
  digitalWrite(LATCH, HIGH);                    // all eight reach the LEDs together
  delay(600);
}
`,

  uptime: `// Clock module: compare the Uno's own count with the clock's time.
#include <Wire.h>
#include <RTClib.h>

RTC_DS3231 rtc;

void setup() {
  Serial.begin(9600);
  rtc.begin();
  if (rtc.lostPower()) rtc.adjust(DateTime(2026, 1, 1, 12, 0, 0));
}

void loop() {
  DateTime now = rtc.now();
  char text[] = "hh:mm:ss";
  Serial.print("Running for ");
  Serial.print(millis() / 1000);       // seconds since the Uno started
  Serial.print(" s   Clock: ");
  Serial.println(now.toString(text));
  delay(1000);
}
`,
};
