// Example sketches. Plain JS so the compile-service prebuild script can read them too.

import { LESSON_SKETCHES } from "./lesson-sketches.mjs";

export const SKETCHES = {
  blink: `// Blink: switch an LED on and off every half second.
// The small LED marked L on the board is wired to pin 13 as well.

const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);   // make pin 13 an output
}

void loop() {
  digitalWrite(ledPin, HIGH);  // 5 volts out
  delay(500);                  // wait half a second
  digitalWrite(ledPin, LOW);   // 0 volts out
  delay(500);
}
`,

  blinkfast: `// Blink, faster: the same sketch with a 200 ms delay.

const int ledPin = 13;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  delay(200);
  digitalWrite(ledPin, LOW);
  delay(200);
}
`,

  fade: `// Fade: pulse-width modulation (PWM) makes an LED look dimmer.
// analogWrite(pin, 0..255) switches the pin on and off about 490 times a
// second. The longer it stays on, the brighter the LED looks.

const int ledPin = 9;      // pins marked ~ can do PWM
int brightness = 0;
int step = 5;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  analogWrite(ledPin, brightness);

  brightness = brightness + step;
  if (brightness <= 0 || brightness >= 255) {
    step = -step;            // turn around at either end
  }
  delay(30);
}
`,

  button: `// Button: light an LED while a button is held.
// INPUT_PULLUP turns on a built-in resistor that pulls the pin up to 5 volts.
// Pressing the button connects the pin to ground, so it reads LOW.

const int buttonPin = 2;
const int ledPin = 8;
bool wasPressed = false;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  bool pressed = (digitalRead(buttonPin) == LOW);
  digitalWrite(ledPin, pressed);

  if (pressed != wasPressed) {           // only print when it changes
    Serial.println(pressed ? "Button pressed" : "Button released");
    wasPressed = pressed;
  }
}
`,

  knob: `// Knob: read a voltage with analogRead() and use it to dim an LED.
// The potentiometer's middle pin gives 0 to 5 volts. analogRead turns that
// into a number from 0 to 1023.

const int potPin = A0;
const int ledPin = 9;

void setup() {
  Serial.begin(9600);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int raw = analogRead(potPin);          // 0 to 1023
  float volts = raw * 5.0 / 1023.0;
  analogWrite(ledPin, raw / 4);          // scale to 0 to 255

  Serial.print("reading ");
  Serial.print(raw);
  Serial.print("   ");
  Serial.print(volts, 2);
  Serial.println(" V");
  delay(250);
}
`,

  nightlight: `// Night light: the darker it gets, the brighter the LED.
// The light sensor and a 10 k resistor make a voltage divider. More light
// lowers the sensor's resistance, which raises the voltage on A1.

const int sensorPin = A1;
const int ledPin = 6;

void setup() {
  pinMode(ledPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int light = analogRead(sensorPin);          // 0 dark .. 1023 bright
  int glow = map(light, 0, 1023, 255, 0);     // flip it around
  analogWrite(ledPin, constrain(glow, 0, 255));

  Serial.print("light ");
  Serial.println(light);
  delay(200);
}
`,

  serial: `// Serial control: type 1 or 0 in the Serial Monitor to switch the L LED.
// Serial.available() says how many characters are waiting to be read.

void setup() {
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.begin(9600);
  Serial.println("Type 1 to turn the LED on, 0 to turn it off.");
}

void loop() {
  if (Serial.available() > 0) {
    char c = Serial.read();
    if (c == '1') {
      digitalWrite(LED_BUILTIN, HIGH);
      Serial.println("LED on");
    } else if (c == '0') {
      digitalWrite(LED_BUILTIN, LOW);
      Serial.println("LED off");
    }
  }
}
`,

  rgb: `// RGB colour cycle: three PWM pins mix red, green and blue light.
// Each colour has its own resistor. analogWrite(pin, 0..255) sets how bright.

const int redPin = 9;
const int greenPin = 10;
const int bluePin = 11;

void setColor(int red, int green, int blue) {
  analogWrite(redPin, red);
  analogWrite(greenPin, green);
  analogWrite(bluePin, blue);
}

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
  pinMode(bluePin, OUTPUT);
}

void loop() {
  setColor(255, 0, 0);     // red
  delay(700);
  setColor(255, 120, 0);   // orange
  delay(700);
  setColor(0, 255, 0);     // green
  delay(700);
  setColor(0, 255, 255);   // cyan
  delay(700);
  setColor(0, 0, 255);     // blue
  delay(700);
  setColor(255, 0, 255);   // magenta
  delay(700);
  setColor(255, 255, 255); // all three: white
  delay(700);
}
`,

  sevenseg: `// Seven-segment counter: show the digits 0 to 9, one segment per pin.
// Each digit is a pattern of seven bits. Bit 0 is segment a, bit 1 is b, and so on up to g.

const int segPins[7] = {2, 3, 4, 5, 6, 7, 8};   // a, b, c, d, e, f, g

const byte digits[10] = {
  0b0111111,  // 0
  0b0000110,  // 1
  0b1011011,  // 2
  0b1001111,  // 3
  0b1100110,  // 4
  0b1101101,  // 5
  0b1111101,  // 6
  0b0000111,  // 7
  0b1111111,  // 8
  0b1101111   // 9
};

void show(int digit) {
  for (int s = 0; s < 7; s++) {
    digitalWrite(segPins[s], (digits[digit] >> s) & 1);
  }
}

void setup() {
  for (int s = 0; s < 7; s++) {
    pinMode(segPins[s], OUTPUT);
  }
}

void loop() {
  for (int d = 0; d < 10; d++) {
    show(d);
    delay(800);
  }
}
`,

  servo: `// Servo sweep: turn the horn from 0 to 180 degrees and back.
// The Servo library sends a pulse every 20 ms. 544 us means 0 degrees,
// 2400 us means 180 degrees, and write(angle) works out the pulse for you.

#include <Servo.h>

Servo arm;

void setup() {
  arm.attach(9);
}

void loop() {
  for (int angle = 0; angle <= 180; angle += 2) {
    arm.write(angle);
    delay(15);                 // give the servo time to get there
  }
  for (int angle = 180; angle >= 0; angle -= 2) {
    arm.write(angle);
    delay(15);
  }
}
`,

  servoknob: `// Servo knob: a potentiometer steers the servo.
// analogRead gives 0 to 1023. map() rescales that to 0 to 180 degrees.

#include <Servo.h>

Servo arm;
const int potPin = A0;

void setup() {
  arm.attach(9);
  Serial.begin(9600);
}

void loop() {
  int reading = analogRead(potPin);
  int angle = map(reading, 0, 1023, 0, 180);
  arm.write(angle);

  Serial.print("angle ");
  Serial.println(angle);
  delay(100);
}
`,

  ultrasonic: `// Ultrasonic ruler: measure distance with an HC-SR04.
// A 10 us pulse on TRIG starts a measurement. ECHO then goes HIGH for as long
// as the sound took to bounce back. Sound travels about 29 us per centimetre,
// and the trip is there and back, so distance in cm = echo time / 58.

const int trigPin = 9;
const int echoPin = 10;

void setup() {
  Serial.begin(9600);
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
}

void loop() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  long echoTime = pulseIn(echoPin, HIGH, 30000);   // give up after 30 ms

  if (echoTime == 0) {
    Serial.println("nothing in range");
  } else {
    Serial.print(echoTime / 58.0, 1);
    Serial.println(" cm");
  }
  delay(300);
}
`,

  lcdhello: `// Hello LCD: print text on a 16x2 character display.
// LiquidCrystal lcd(rs, enable, d4, d5, d6, d7) says which pins are wired.
// The display is in 4-bit mode, so only D4 to D7 carry data.

#include <LiquidCrystal.h>

LiquidCrystal lcd(12, 11, 5, 4, 3, 2);

void setup() {
  lcd.begin(16, 2);              // 16 columns, 2 rows
  lcd.print("Hello, world!");
}

void loop() {
  lcd.setCursor(0, 1);           // column 0, second row
  lcd.print("Uptime: ");
  lcd.print(millis() / 1000);
  lcd.print(" s   ");
  delay(200);
}
`,

  pwmscope: `// PWM on the oscilloscope: the duty cycle steps between 25% and 75%.
// Probe the pin to see the square wave. A resistor and capacitor smooth it into
// a steady voltage, which A0 reads. Higher duty means higher average voltage.

const int pwmPin = 9;

void setup() {
  pinMode(pwmPin, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  analogWrite(pwmPin, 64);        // 25 % on
  delay(1500);
  Serial.print("25% duty, filtered voltage: ");
  Serial.print(analogRead(A0) * 5.0 / 1023.0, 2);
  Serial.println(" V");

  analogWrite(pwmPin, 191);       // 75 % on
  delay(1500);
  Serial.print("75% duty, filtered voltage: ");
  Serial.print(analogRead(A0) * 5.0 / 1023.0, 2);
  Serial.println(" V");
}
`,

  plotter: `// Plotter: print numbers and watch them graph in the Plotter tab.
// Print values separated by spaces, one line per sample. Put name: before
// a value to label its line.

const int potPin = A0;

void setup() {
  Serial.begin(9600);
}

void loop() {
  float t = millis() / 1000.0;
  int knob = analogRead(potPin);

  Serial.print("knob:");
  Serial.print(knob);
  Serial.print(" wave:");
  Serial.println(512 + 400 * sin(t * 2.0));
  delay(40);
}
`,

  i2cscan: `// I2C scanner: find every device on the bus.
// I2C uses two wires, SDA (data) and SCL (clock), and every device has an
// address from 1 to 127. Asking an address and getting an answer (an ACK)
// means something is there.

#include <Wire.h>

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Serial.println("Scanning the I2C bus...");

  int found = 0;
  for (byte address = 1; address < 127; address++) {
    Wire.beginTransmission(address);
    byte error = Wire.endTransmission();   // 0 means the device answered
    if (error == 0) {
      Serial.print("Found a device at 0x");
      if (address < 16) Serial.print("0");
      Serial.println(address, HEX);
      found++;
    }
  }

  if (found == 0) {
    Serial.println("No devices found. Check SDA, SCL and the power.");
  } else {
    Serial.println("Done.");
  }
}

void loop() {
}
`,

  oledhello: `// OLED: draw text and shapes on a 128x64 display over I2C.
// The Adafruit libraries keep a copy of the screen in memory. You draw into
// it, then display.display() sends the whole picture to the screen.
//
// Note: display.begin() only says whether it found memory for the picture. It
// cannot tell if the screen is really wired up, so if nothing shows, run the
// I2C scanner sketch to check the display answers.

#include <Wire.h>
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>

Adafruit_SSD1306 display(128, 64, &Wire, -1);

void setup() {
  Serial.begin(9600);
  if (!display.begin(SSD1306_SWITCHCAPVCC, 0x3C)) {   // 0x3C is the display's address
    Serial.println("Not enough memory for the display");
    for (;;) {}                                        // stop here
  }
  display.setTextColor(SSD1306_WHITE);
}

void loop() {
  int knob = analogRead(A0);

  display.clearDisplay();
  display.setTextSize(2);
  display.setCursor(0, 0);
  display.println("Hello,");
  display.println("OLED!");

  display.drawRect(0, 42, 128, 16, SSD1306_WHITE);                        // an empty bar
  display.fillRect(2, 44, map(knob, 0, 1023, 0, 124), 12, SSD1306_WHITE); // filled to the knob
  display.display();
  delay(100);
}
`,

  weather: `// Humidity sensor: read a DHT11 over a single wire.
#include <DHT.h>

DHT dht(2, DHT11);          // data pin, kind of sensor

void setup() {
  Serial.begin(9600);
  dht.begin();
}

void loop() {
  delay(2000);              // the sensor needs a rest between readings

  float humidity = dht.readHumidity();
  float celsius = dht.readTemperature();

  if (isnan(humidity) || isnan(celsius)) {   // "not a number": no answer came
    Serial.println("No answer. Check DATA and the power.");
    return;
  }

  Serial.print("Temperature: ");
  Serial.print(celsius);
  Serial.print(" C   Humidity: ");
  Serial.print(humidity);
  Serial.println(" %");
}
`,

  rainbow: `// Light strip: a rainbow that moves along eight lights.
#include <Adafruit_NeoPixel.h>

const int COUNT = 8;
Adafruit_NeoPixel strip(COUNT, 6, NEO_GRB + NEO_KHZ800);   // lights, data pin, type

uint16_t start = 0;                    // where on the colour wheel the first light is

void setup() {
  strip.begin();
  strip.setBrightness(60);             // out of 255: easy on the eyes and on the USB port
}

void loop() {
  for (int i = 0; i < COUNT; i++) {
    uint16_t hue = start + i * (65536L / COUNT);   // spread the wheel over the strip
    strip.setPixelColor(i, strip.ColorHSV(hue));
  }
  strip.show();                        // nothing changes until show() sends the colours
  start += 512;
  delay(20);
}
`,

  codelock: `// Keypad: type 1234 then # to unlock. * starts again.
#include <Keypad.h>

const byte ROWS = 4;
const byte COLS = 4;
char keys[ROWS][COLS] = {
  { '1', '2', '3', 'A' },
  { '4', '5', '6', 'B' },
  { '7', '8', '9', 'C' },
  { '*', '0', '#', 'D' }
};
byte rowPins[ROWS] = { 9, 8, 7, 6 };
byte colPins[COLS] = { 5, 4, 3, 2 };
Keypad keypad = Keypad(makeKeymap(keys), rowPins, colPins, ROWS, COLS);

const String CODE = "1234";
String typed = "";

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
  Serial.println("Enter the code, then #");
}

void loop() {
  char key = keypad.getKey();          // 0 when nothing new was pressed
  if (!key) return;

  Serial.print("Key: ");
  Serial.println(key);

  if (key == '*') {
    typed = "";
  } else if (key == '#') {
    bool open = (typed == CODE);
    Serial.println(open ? "Unlocked" : "Wrong code");
    digitalWrite(LED_BUILTIN, open);
    typed = "";
  } else {
    typed += key;
  }
}
`,

  shiftcount: `// Shift register: a 74HC595 runs a 7-segment digit from only three pins.
const int DATA = 11;    // SER
const int CLOCK = 12;   // SRCLK
const int LATCH = 8;    // RCLK

// One bit for each segment. From right to left: a b c d e f g
const byte DIGITS[10] = {
  B0111111, B0000110, B1011011, B1001111, B1100110,
  B1101101, B1111101, B0000111, B1111111, B1101111
};

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(LATCH, OUTPUT);
}

void show(byte pattern) {
  digitalWrite(LATCH, LOW);                    // keep the old digit while the new one moves in
  shiftOut(DATA, CLOCK, MSBFIRST, pattern);    // eight bits, one after another
  digitalWrite(LATCH, HIGH);                   // now show them all at once
}

void loop() {
  for (int n = 0; n < 10; n++) {
    show(DIGITS[n]);
    delay(500);
  }
}
`,

  clock: `// Clock module: read the date and time from a DS3231 over I2C.
#include <Wire.h>
#include <RTClib.h>

RTC_DS3231 rtc;

void setup() {
  Serial.begin(9600);
  if (!rtc.begin()) {
    Serial.println("No clock found. Check SDA, SCL and the power.");
    for (;;) {}                                   // stop here
  }
  if (rtc.lostPower()) {                          // a new battery: nobody has set it yet
    Serial.println("The clock was not set. Setting it now.");
    rtc.adjust(DateTime(2026, 1, 1, 12, 0, 0));   // year, month, day, hour, minute, second
  }
}

void loop() {
  DateTime now = rtc.now();
  char text[20] = "YYYY-MM-DD hh:mm:ss";          // toString() fills in this pattern
  Serial.println(now.toString(text));
  delay(1000);
}
`,
  ...LESSON_SKETCHES,

  stepturn: `// Stepper motor: one turn clockwise, a pause, then one turn back.
#include <Stepper.h>

const int STEPS = 2048;                 // full steps in one turn of the shaft

// The library wants the pins in the order IN1, IN3, IN2, IN4.
Stepper motor(STEPS, 8, 10, 9, 11);

void setup() {
  Serial.begin(9600);
  motor.setSpeed(12);                   // turns a minute: this motor manages about 15
}

void loop() {
  Serial.println("Clockwise");
  motor.step(STEPS);                    // the sketch waits here until the turn is done
  delay(500);

  Serial.println("Anticlockwise");
  motor.step(-STEPS);                   // a negative number turns it back
  delay(500);
}
`,

  motorknob: `// Motor driver: a knob sets the speed and direction. The middle is stop.
const int ENABLE = 9;     // EN1,2: PWM here sets the speed
const int IN1 = 8;        // 1A
const int IN2 = 7;        // 2A

int speed = 0;            // -255 full speed back, 0 stop, 255 full speed forward

void setup() {
  pinMode(ENABLE, OUTPUT);
  pinMode(IN1, OUTPUT);
  pinMode(IN2, OUTPUT);
}

void loop() {
  int target = map(analogRead(A0), 0, 1023, -255, 255);
  if (abs(target) < 40) target = 0;             // an easy-to-find stop in the middle

  speed += constrain(target - speed, -2, 2);    // change gently: sudden reversals draw a lot of current

  digitalWrite(IN1, speed > 0);                 // one input high and one low picks the direction
  digitalWrite(IN2, speed < 0);
  analogWrite(ENABLE, abs(speed));
  delay(10);
}
`,

  matrixicons: `// LED matrix: draw small moving pictures on 64 LEDs with only three pins.
const int DATA = 11;      // DIN
const int CLOCK = 13;     // CLK
const int SELECT = 10;    // CS

// Each picture is eight rows of eight dots: 1 is on, 0 is off.
const byte PICTURES[4][8] = {
  {   // small heart
    B00000000,
    B00100100,
    B01111110,
    B01111110,
    B00111100,
    B00011000,
    B00000000,
    B00000000
  },
  {   // big heart
    B01100110,
    B11111111,
    B11111111,
    B11111111,
    B01111110,
    B00111100,
    B00011000,
    B00000000
  },
  {   // smile
    B00111100,
    B01000010,
    B10100101,
    B10000001,
    B10100101,
    B10011001,
    B01000010,
    B00111100
  },
  {   // wink
    B00111100,
    B01000010,
    B10000101,
    B10000001,
    B10100101,
    B10011001,
    B01000010,
    B00111100
  }
};

// The chip takes a register number, then a value. It acts on them when SELECT goes HIGH.
void send(byte reg, byte value) {
  digitalWrite(SELECT, LOW);
  shiftOut(DATA, CLOCK, MSBFIRST, reg);
  shiftOut(DATA, CLOCK, MSBFIRST, value);
  digitalWrite(SELECT, HIGH);
}

void show(int picture, int howLong) {
  for (int row = 0; row < 8; row++) {
    send(row + 1, PICTURES[picture][row]);      // registers 1 to 8 are the rows
  }
  delay(howLong);
}

void setup() {
  pinMode(DATA, OUTPUT);
  pinMode(CLOCK, OUTPUT);
  pinMode(SELECT, OUTPUT);
  digitalWrite(SELECT, HIGH);

  send(15, 0);     // display test off
  send(9, 0);      // plain dots, not digits
  send(11, 7);     // use all eight rows
  send(10, 3);     // brightness, 0 to 15
  send(12, 1);     // wake up
}

void loop() {
  for (int beat = 0; beat < 3; beat++) {
    show(0, 400);
    show(1, 250);
  }
  show(2, 900);
  show(3, 250);
  show(2, 600);
}
`,

  levelmeter: `// Bar graph: ten LEDs show how far the knob is turned.
const int FIRST = 2;      // the LEDs are on pins 2 to 11
const int COUNT = 10;

void setup() {
  for (int i = 0; i < COUNT; i++) {
    pinMode(FIRST + i, OUTPUT);
  }
}

void loop() {
  int knob = analogRead(A0);                    // 0 to 1023
  int level = map(knob, 0, 1010, 0, COUNT);     // how many LEDs to light: 0 to 10

  for (int i = 0; i < COUNT; i++) {
    digitalWrite(FIRST + i, i < level);         // on below the level, off above it
  }
  delay(20);
}
`,

  joystick: `// Joystick: two analog readings say how far the stick is tilted.
// Pushing the stick down closes a switch.

const int X_PIN = A0;
const int Y_PIN = A1;
const int SW_PIN = 2;

void setup() {
  Serial.begin(9600);
  pinMode(SW_PIN, INPUT_PULLUP);    // HIGH until the switch joins the pin to GND
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  int x = analogRead(X_PIN);        // 0 = left, 1023 = right
  int y = analogRead(Y_PIN);        // 0 = up, 1023 = down
  bool pushed = digitalRead(SW_PIN) == LOW;

  Serial.print("x ");
  Serial.print(x);
  Serial.print("  y ");
  Serial.print(y);

  // Leave a gap around the middle (512), since a real stick never rests exactly there.
  if (x < 400) Serial.print("  left");
  if (x > 624) Serial.print("  right");
  if (y < 400) Serial.print("  up");
  if (y > 624) Serial.print("  down");
  if (pushed) Serial.print("  pushed");
  Serial.println();

  digitalWrite(LED_BUILTIN, pushed);
  delay(200);
}
`,

  encoder: `// Rotary encoder: count the clicks of a knob that has no end.
// An interrupt runs onClick() the moment CLK goes LOW, whatever loop() is doing.

const int CLK = 2;     // pins 2 and 3 can call interrupts
const int DT = 3;
const int SW = 4;

volatile int clicks = 0;     // volatile: an interrupt changes it
int shown = -1;

void onClick() {
  if (digitalRead(DT) == HIGH) clicks++;   // CLK went first: clockwise
  else clicks--;                           // DT went first: anticlockwise
}

void setup() {
  Serial.begin(9600);
  pinMode(CLK, INPUT);          // the module has resistors for these two
  pinMode(DT, INPUT);
  pinMode(SW, INPUT_PULLUP);    // but not for its push switch
  attachInterrupt(digitalPinToInterrupt(CLK), onClick, FALLING);
}

void loop() {
  if (digitalRead(SW) == LOW) clicks = 0;

  int now = clicks;
  if (now != shown) {
    Serial.print("Clicks: ");
    Serial.println(now);
    shown = now;
  }
}
`,

  intruder: `// Motion alarm: a PIR sensor says when someone moves.

const int SENSOR = 2;
const int BUZZER = 8;

bool wasMoving = false;

void setup() {
  Serial.begin(9600);
  pinMode(SENSOR, INPUT);
  pinMode(BUZZER, OUTPUT);
  Serial.println("Waiting for the sensor to settle...");
  delay(2000);                    // a real one needs up to 60 seconds
  Serial.println("On guard");
}

void loop() {
  bool moving = digitalRead(SENSOR) == HIGH;
  digitalWrite(BUZZER, moving);

  if (moving != wasMoving) {      // print only when something changes
    Serial.println(moving ? "Someone moved!" : "All quiet");
    wasMoving = moving;
  }
}
`,

  tilt: `// Tilt meter: read an MPU-6050 with nothing but the Wire library.
#include <Wire.h>

const int MPU = 0x68;      // 0x69 if its AD0 pin is joined to 3.3V

void setup() {
  Serial.begin(9600);
  Wire.begin();
  Wire.beginTransmission(MPU);
  Wire.write(0x6B);        // the power register
  Wire.write(0);           // 0 wakes the chip up
  if (Wire.endTransmission() != 0) {
    Serial.println("No MPU-6050 found. Check SDA, SCL and the power.");
    for (;;) {}            // stop here
  }
}

// Every measurement is two bytes, the high one first.
int readWord() {
  int high = Wire.read();
  int low = Wire.read();
  return (high << 8) | low;
}

void loop() {
  Wire.beginTransmission(MPU);
  Wire.write(0x3B);                  // where the measurements start
  Wire.endTransmission(false);       // keep the bus for the next line
  Wire.requestFrom(MPU, 14);

  float ax = readWord() / 16384.0;   // 16384 means 1 g
  float ay = readWord() / 16384.0;
  float az = readWord() / 16384.0;
  float celsius = readWord() / 340.0 + 36.53;
  float gx = readWord() / 131.0;     // 131 means 1 degree a second
  float gy = readWord() / 131.0;
  float gz = readWord() / 131.0;

  // Gravity always points down, so how the axes share it gives the angles.
  float pitch = atan2(-ax, sqrt(ay * ay + az * az)) * 180 / PI;
  float roll = atan2(ay, az) * 180 / PI;

  Serial.print("pitch ");
  Serial.print(pitch, 1);
  Serial.print("  roll ");
  Serial.print(roll, 1);
  Serial.print("  turning ");
  Serial.print(sqrt(gx * gx + gy * gy + gz * gz), 0);
  Serial.print(" deg/s  ");
  Serial.print(celsius, 1);
  Serial.println(" C");
  delay(200);
}
`,

  plant: `// Plant monitor: read a soil moisture sensor and say when to water.

const int SENSOR = A0;

// Your own sensor will differ: note its reading in air and in a glass of water.
const int DRY = 520;
const int WET = 260;

void setup() {
  Serial.begin(9600);
  pinMode(LED_BUILTIN, OUTPUT);
}

void loop() {
  int reading = analogRead(SENSOR);                // lower means wetter
  int percent = map(reading, DRY, WET, 0, 100);
  percent = constrain(percent, 0, 100);

  Serial.print("reading ");
  Serial.print(reading);
  Serial.print("  moisture ");
  Serial.print(percent);
  Serial.print(" %");

  bool thirsty = percent < 30;
  digitalWrite(LED_BUILTIN, thirsty);
  Serial.println(thirsty ? "  water me!" : "");
  delay(500);
}
`,

  mosfet: `// Motor speed: the knob on A0 sets how much of the time the motor gets power.
const int KNOB = A0;
const int GATE = 9;     // a PWM pin (marked ~), through 220 ohms to the MOSFET's gate

void setup() {
  pinMode(GATE, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  int knob = analogRead(KNOB);            // 0 to 1023
  int power = map(knob, 0, 1023, 0, 255); // analogWrite wants 0 to 255
  analogWrite(GATE, power);
  Serial.print("Power: ");
  Serial.print(map(knob, 0, 1023, 0, 100));
  Serial.println(" %");
  delay(200);
}
`,
};
