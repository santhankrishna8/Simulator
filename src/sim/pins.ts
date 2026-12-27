/** Pin ids of the Uno's usable I/O, in Arduino numbering: D0 to D13, then A0 to A5 as 14 to 19. */
export const UNO_PIN_IDS = [
  ...Array.from({ length: 14 }, (_, i) => `d${i}`),
  ...Array.from({ length: 6 }, (_, i) => `a${i}`),
];

/** Parts that talk to the chip with exact timing, and the pins that carry their supply. */
export const DEVICE_SUPPLY: Record<string, { vcc: string; gnd: string }> = {
  servo: { vcc: "vcc", gnd: "gnd" },
  hcsr04: { vcc: "vcc", gnd: "gnd" },
  lcd1602: { vcc: "vdd", gnd: "vss" },
  oled: { vcc: "vcc", gnd: "gnd" },
  dht11: { vcc: "vcc", gnd: "gnd" },
  neopixel: { vcc: "vcc", gnd: "gnd" },
  shiftreg: { vcc: "vcc", gnd: "gnd" },
  rtc: { vcc: "vcc", gnd: "gnd" },
  stepper: { vcc: "vcc", gnd: "gnd" },
  matrix8x8: { vcc: "vcc", gnd: "gnd" },
  l293d: { vcc: "vcc1", gnd: "gnd1" },
  joystick: { vcc: "vcc", gnd: "gnd" },
  rotary: { vcc: "vcc", gnd: "gnd" },
  pir: { vcc: "vcc", gnd: "gnd" },
  mpu6050: { vcc: "vcc", gnd: "gnd" },
  soil: { vcc: "vcc", gnd: "gnd" },
};

/** Whether a part is one of the exact-timing devices. A keypad is, though it needs no supply. */
export const isDevice = (type: string) => type === "keypad" || Object.hasOwn(DEVICE_SUPPLY, type);

/** A keypad's keys, by row and column. */
export const KEYPAD = ["123A", "456B", "789C", "*0#D"];

/** The Uno's I²C pins in Arduino numbering: SDA is A4 (18) and SCL is A5 (19). */
export const I2C_SDA = 18;
export const I2C_SCL = 19;
