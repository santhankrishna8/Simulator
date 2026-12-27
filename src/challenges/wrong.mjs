// Likely mistakes, compiled so the tests can show that the challenges do not accept them. Not part of the app.
import { CHALLENGE_SKETCHES as S } from "./sketches.mjs";

export const WRONG_SKETCHES = {
  /** Swaps the LED for as long as the button is held. */
  flicker: S.toggle.replace("pressed && !wasPressed", "pressed"),
  /** Red straight after green. */
  order: S.traffic.replace("show(yellowPin, 700);\n  show(redPin, 2000);", "show(redPin, 2000);\n  show(yellowPin, 700);"),
  /** Yellow lasts as long as the others. */
  slowYellow: S.traffic.replace("700", "2000"),
  /** Forgets to switch the last light off. */
  leftOn: S.traffic.replace("  digitalWrite(pin, LOW);\n", ""),
  daylight: S.darkness.replace("light < threshold", "light > threshold"),
  /** Counts for as long as the button is held. */
  repeats: S.count.replace("pressed && !wasPressed", "pressed"),
  /** Counts by itself, without looking at the button. */
  timer: S.count.replace("pressed && !wasPressed", "true").replace("delay(20)", "delay(500)"),
  oso: S.sos.replace("letter(1);                   // S: three short\n  letter(3);                   // O: three long\n  letter(1);", "letter(3);\n  letter(1);\n  letter(3);"),
  noGaps: S.sos.replace("delay(2 * unit);", "").replace("delay(4 * unit);", ""),
  farAway: S.parking.replace("cm < 20", "cm > 20"),
  noMath: S.parking.replace("echoTime / 58", "echoTime"),
  /** One LED waits for the other. */
  turns: `const int slowPin = 8;
const int fastPin = 9;

void setup() {
  pinMode(slowPin, OUTPUT);
  pinMode(fastPin, OUTPUT);
}

void loop() {
  digitalWrite(slowPin, HIGH);
  delay(500);
  digitalWrite(slowPin, LOW);
  delay(500);
  for (int i = 0; i < 4; i++) {
    digitalWrite(fastPin, HIGH);
    delay(125);
    digitalWrite(fastPin, LOW);
    delay(125);
  }
}
`,
};
