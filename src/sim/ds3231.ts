import type { I2cSlave } from "./i2c";

const bcd = (n: number) => ((Math.floor(n / 10) << 4) | (n % 10)) & 0xff;
const dec = (b: number) => (b >> 4) * 10 + (b & 15);
const two = (n: number) => String(n).padStart(2, "0");

/** The DS3231's registers. Time is kept as if it were UTC, since the chip knows nothing of time zones. */
export class Ds3231 implements I2cSlave {
  /** Milliseconds since 1970 of the date and time the chip shows. */
  private ms: number;
  private regs = new Uint8Array(0x13);
  private at = 0;
  private naming = false;
  /** Time registers written in this transaction, applied together when it ends. */
  private setting = new Map<number, number>();
  /** The time registers as they were when this transaction began, so one reading never mixes two moments. */
  private held: number[] = [];
  /** The hour is given as 1 to 12 with an AM/PM bit, as it was last set. */
  private twelve = false;
  /** Days between the weekday the sketch set and the date's own. The chip only counts it from 1 to 7. */
  private dayShift = 0;

  constructor(lost: boolean) {
    const d = new Date();
    this.ms = lost ? Date.UTC(2000, 0, 1) : Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds());
    this.regs[0x0e] = 0x1c;
    this.regs[0x0f] = lost ? 0x88 : 0x08; // the top bit says the clock has stopped at some point
    this.regs[0x11] = 24; // the chip's own temperature, 24.25 °C
    this.regs[0x12] = 0x40;
  }

  get lost() {
    return !!(this.regs[0x0f] & 0x80);
  }
  advance(seconds: number) {
    this.ms += seconds * 1000;
  }
  text() {
    const d = new Date(this.ms);
    return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}-${two(d.getUTCDate())} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())}:${two(d.getUTCSeconds())}`;
  }

  private timeRegs(): number[] {
    const d = new Date(this.ms), h = d.getUTCHours();
    return [
      bcd(d.getUTCSeconds()), bcd(d.getUTCMinutes()), this.twelve ? 0x40 | (h >= 12 ? 0x20 : 0) | bcd(h % 12 || 12) : bcd(h), ((d.getUTCDay() + 6 + this.dayShift) % 7) + 1,
      bcd(d.getUTCDate()), bcd(d.getUTCMonth() + 1), bcd(d.getUTCFullYear() % 100),
    ];
  }

  start() {
    this.apply(); // a repeated start also ends what was being written
    this.held = this.timeRegs();
  }
  connect(write: boolean) {
    this.naming = write;
    return true;
  }
  write(byte: number) {
    if (this.naming) {
      this.at = byte % 0x13;
      this.naming = false;
      return true;
    }
    if (this.at < 7) this.setting.set(this.at, byte);
    // The status register's flags can be cleared by a sketch but not set.
    else if (this.at === 0x0f) this.regs[0x0f] = (byte & 0x08) | (this.regs[0x0f] & byte & 0x83);
    // Asking for a temperature conversion (bit 5) is over by the time a sketch can look.
    else if (this.at < 0x11) this.regs[this.at] = this.at === 0x0e ? byte & ~0x20 : byte;
    this.at = (this.at + 1) % 0x13;
    return true;
  }
  read() {
    const v = this.at < 7 ? this.held[this.at] : this.regs[this.at];
    this.at = (this.at + 1) % 0x13;
    if (!this.at) this.held = this.timeRegs();
    return v;
  }
  stop() {
    this.apply();
  }

  private apply() {
    if (!this.setting.size) return;
    const r = this.timeRegs().map((v, i) => this.setting.get(i) ?? v);
    if (this.setting.has(2)) this.twelve = !!(r[2] & 0x40);
    this.setting.clear();
    // Bit 6 of the hour selects a 12-hour clock, with bit 5 for the afternoon.
    const hour = r[2] & 0x40 ? (dec(r[2] & 0x1f) % 12) + (r[2] & 0x20 ? 12 : 0) : dec(r[2] & 0x3f);
    this.ms = Date.UTC(2000 + dec(r[6]), dec(r[5] & 0x1f) - 1, dec(r[4] & 0x3f), hour, dec(r[1] & 0x7f), dec(r[0] & 0x7f));
    this.dayShift = ((r[3] & 7) + 7 - new Date(this.ms).getUTCDay()) % 7;
  }
}
