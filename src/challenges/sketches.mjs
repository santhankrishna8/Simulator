// The model solutions of the challenges, as Arduino sketches. After changing one, run
//   ARDUINO_ROOT=/opt/arduino node compile-service/build-prebuilt.mjs
export const CHALLENGE_SKETCHES = {
  twice: `// Twice a second: each flash is 250 ms on and 250 ms off, half a second in all.
const int ledPin = 8;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(ledPin, HIGH);
  delay(250);
  digitalWrite(ledPin, LOW);
  delay(250);
}
`,

  toggle: `// Press on, press off: act on the moment the button goes down, not while it is held.
const int buttonPin = 2;
const int ledPin = 8;

bool wasPressed = false;
bool ledOn = false;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  bool pressed = (digitalRead(buttonPin) == LOW);
  if (pressed && !wasPressed) {      // it has only just been pressed
    ledOn = !ledOn;                  // swap on and off
    digitalWrite(ledPin, ledOn);
  }
  wasPressed = pressed;
  delay(20);                         // skip over the contacts bouncing
}
`,

  traffic: `// Traffic light: green, yellow, red, and round again.
const int redPin = 10;
const int yellowPin = 9;
const int greenPin = 8;

void setup() {
  pinMode(redPin, OUTPUT);
  pinMode(yellowPin, OUTPUT);
  pinMode(greenPin, OUTPUT);
}

// Light one LED for a while, then switch it off again.
void show(int pin, int ms) {
  digitalWrite(pin, HIGH);
  delay(ms);
  digitalWrite(pin, LOW);
}

void loop() {
  show(greenPin, 2000);
  show(yellowPin, 700);
  show(redPin, 2000);
}
`,

  steady: `// Two bright LEDs: with bigger resistors, one pin can manage both.
void setup() {
  pinMode(13, OUTPUT);
  digitalWrite(13, HIGH);
}

void loop() {
}
`,

  darkness: `// Night light: on in the dark, off in the light.
const int sensorPin = A0;
const int ledPin = 9;
const int threshold = 400;   // below this it counts as dark

void setup() {
  pinMode(ledPin, OUTPUT);
}

void loop() {
  int light = analogRead(sensorPin);   // brighter gives a higher number
  digitalWrite(ledPin, light < threshold);
  delay(50);
}
`,

  count: `// Count the presses: add one each time the button goes down.
const int buttonPin = 2;

bool wasPressed = false;
int presses = 0;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  Serial.begin(9600);
}

void loop() {
  bool pressed = (digitalRead(buttonPin) == LOW);
  if (pressed && !wasPressed) {
    presses = presses + 1;
    Serial.println(presses);
  }
  wasPressed = pressed;
  delay(20);
}
`,

  sos: `// SOS in Morse code. Everything is measured in one unit of time.
const int ledPin = 8;
const int unit = 150;

void setup() {
  pinMode(ledPin, OUTPUT);
}

void flash(int units) {
  digitalWrite(ledPin, HIGH);
  delay(units * unit);
  digitalWrite(ledPin, LOW);
  delay(unit);                 // one unit between flashes
}

void letter(int units) {
  for (int i = 0; i < 3; i++) flash(units);
  delay(2 * unit);             // makes three units between letters
}

void loop() {
  letter(1);                   // S: three short
  letter(3);                   // O: three long
  letter(1);                   // S: three short
  delay(4 * unit);             // makes seven units before it repeats
}
`,

  parking: `// Parking sensor: light the LED when something is closer than 20 cm.
const int trigPin = 9;
const int echoPin = 10;
const int ledPin = 8;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);          // a 10 microsecond pulse starts a measurement
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  long echoTime = pulseIn(echoPin, HIGH, 30000);
  long cm = echoTime / 58;              // there and back, at the speed of sound
  digitalWrite(ledPin, echoTime > 0 && cm < 20);
  delay(100);
}
`,

  rhythms: `// Two rhythms: check the clock instead of waiting, so neither LED holds up the other.
const int slowPin = 8;
const int fastPin = 9;

unsigned long slowChanged = 0;
unsigned long fastChanged = 0;
bool slowOn = false;
bool fastOn = false;

void setup() {
  pinMode(slowPin, OUTPUT);
  pinMode(fastPin, OUTPUT);
}

void loop() {
  unsigned long now = millis();

  if (now - slowChanged >= 500) {       // on and off once a second
    slowChanged = now;
    slowOn = !slowOn;
    digitalWrite(slowPin, slowOn);
  }
  if (now - fastChanged >= 125) {       // on and off four times a second
    fastChanged = now;
    fastOn = !fastOn;
    digitalWrite(fastPin, fastOn);
  }
}
`,
};
