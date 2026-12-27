import type { I2cSlave } from "./i2c";

const RAD = Math.PI / 180;
const PWR_MGMT_1 = 0x6b;
const WHO_AM_I = 0x75;
const DATA = 0x3b; // acceleration, temperature and rotation, 14 bytes in all
const DATA_LENGTH = 14;

/** What the chip feels. Angles in degrees, rates in degrees a second. */
export interface Motion {
  pitch: number;
  roll: number;
  pitchRate: number;
  rollRate: number;
  celsius: number;
}

/**
 * Gravity in g along each axis, for a board rolled about X and pitched about Y. A board at rest
 * is held up against gravity, so lying flat it reads +1 g on Z.
 */
export function gravity(m: Motion): [number, number, number] {
  const p = m.pitch * RAD, r = m.roll * RAD;
  return [-Math.sin(p), Math.sin(r) * Math.cos(p), Math.cos(r) * Math.cos(p)];
}

/** Rotation about the board's own axes, which are themselves tilted by the roll. */
export function rotation(m: Motion): [number, number, number] {
  const r = m.roll * RAD;
  return [m.rollRate, m.pitchRate * Math.cos(r), -m.pitchRate * Math.sin(r)];
}

/** The MPU-6050's registers. Its motion processor, FIFO and interrupt pin are not modelled. */
export class Mpu6050 implements I2cSlave {
  motion: Motion = { pitch: 0, roll: 0, pitchRate: 0, rollRate: 0, celsius: 25 };
  /** A sketch asked for a measurement while the chip was asleep. */
  readAsleep = false;
  private regs = new Uint8Array(128);
  private at = 0;
  private naming = false;

  constructor() {
    this.reset();
  }

  private reset() {
    this.regs.fill(0);
    this.regs[PWR_MGMT_1] = 0x40; // it powers up asleep
    this.regs[WHO_AM_I] = 0x68; // the same whatever AD0 says
  }

  get asleep() {
    return !!(this.regs[PWR_MGMT_1] & 0x40);
  }
  /** Full scale of the accelerometer, in g. */
  get accelRange() {
    return 2 << ((this.regs[0x1c] >> 3) & 3);
  }
  /** Full scale of the gyroscope, in degrees a second. */
  get gyroRange() {
    return 250 << ((this.regs[0x1b] >> 3) & 3);
  }

  /** Fill the data registers. Not done during a transfer, so a burst read is all from one moment. */
  private measure() {
    if (this.asleep) return; // it keeps the last values, or zeros
    const accel = 32768 / this.accelRange;
    const gyro = 32768 / this.gyroRange;
    const values = [
      ...gravity(this.motion).map((g) => g * accel),
      (this.motion.celsius - 36.53) * 340,
      ...rotation(this.motion).map((d) => d * gyro),
    ];
    values.forEach((v, i) => {
      const n = Math.min(32767, Math.max(-32768, Math.round(v)));
      this.regs[DATA + i * 2] = (n >> 8) & 0xff;
      this.regs[DATA + i * 2 + 1] = n & 0xff;
    });
  }

  start() {
    this.measure();
  }
  connect(write: boolean) {
    this.naming = write;
    return true;
  }
  write(byte: number) {
    if (this.naming) {
      this.at = byte & 0x7f;
      this.naming = false;
      return true;
    }
    const measured = this.at >= DATA && this.at < DATA + DATA_LENGTH;
    if (this.at === PWR_MGMT_1 && byte & 0x80) this.reset(); // the reset bit clears itself
    else if (this.at !== WHO_AM_I && !measured) this.regs[this.at] = byte;
    if (!this.asleep) this.readAsleep = false;
    this.at = (this.at + 1) & 0x7f;
    return true;
  }
  read() {
    if (this.asleep && this.at >= DATA && this.at < DATA + DATA_LENGTH) this.readAsleep = true;
    const v = this.regs[this.at];
    this.at = (this.at + 1) & 0x7f;
    return v;
  }
  stop() {}
}
