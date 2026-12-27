import type { AVRIOPort, AVRSPI, CPU } from "avr8js";

const SPCR = 0x4c, SPIE = 0x80, SPE = 0x40, DORD = 0x20, MSTR = 0x10, CPOL = 0x08, CPHA = 0x04;
const SPSR = 0x4d, SPIF = 0x80;
const PINB = 0x23, DDRB = 0x24;
const SS = 2, MOSI = 3, SCK = 5; // bits of port B: pins 10, 11 and 13

/** How one of the chip's own peripherals takes over a pin. avr8js has these names but does not export them. */
const RELEASE = 0, HIGH = 2, LOW = 3;

/**
 * Puts the chip's SPI hardware on its pins. avr8js only counts the time a byte takes; here every
 * clock edge appears on SCK (13) and every bit on MOSI (11) at its own cycle, and MISO (12) is read
 * on the sampling edge, so a device on those pins cannot tell the SPI library from shiftOut().
 *
 * Only master mode is modelled: no part on the bench can be the master of the Uno.
 */
export class SpiPins {
  private held = false;
  private data = false;
  /** The byte under way; a new one, or switching SPI off, drops what is left of the old. */
  private job = 0;
  private busy = false;

  constructor(private cpu: CPU, private spi: AVRSPI, private port: AVRIOPort, private miso: () => boolean) {
    const own = cpu.writeHooks[SPCR];
    cpu.writeHooks[SPCR] = (value, old, addr, mask) => {
      own?.(value, old, addr, mask);
      cpu.data[SPCR] = value;
      this.configure();
      return true;
    };
    spi.onByte = (byte) => this.send(byte);
  }

  /** SPI is on and the chip makes the clock, so MISO is an input whatever the sketch set. */
  get master() {
    return (this.cpu.data[SPCR] & (SPE | MSTR)) === (SPE | MSTR);
  }

  private set(bit: number, level: boolean) {
    this.port.timerOverridePin(bit, level ? HIGH : LOW);
  }

  /** Take or give back the SCK and MOSI pins. They only drive if the sketch made them outputs. */
  private configure() {
    this.checkSelect();
    if (this.master) {
      this.held = true;
      if (this.busy) return;
      this.set(SCK, !!(this.cpu.data[SPCR] & CPOL));
      this.set(MOSI, this.data);
    } else if (this.held) {
      this.held = false;
      this.job++;
      this.busy = false;
      this.spi.reset();
      this.port.timerOverridePin(SCK, RELEASE);
      this.port.timerOverridePin(MOSI, RELEASE);
    }
  }

  /** If pin 10 is an input and low, another master wants the bus: the chip drops out of master mode. */
  private checkSelect() {
    const { data } = this.cpu;
    if (!this.master || (data[DDRB] | data[PINB]) & (1 << SS)) return;
    data[SPCR] &= ~MSTR;
    data[SPSR] |= SPIF;
    if (data[SPCR] & SPIE) this.cpu.setInterruptFlag({ address: 0x22, flagRegister: SPSR, flagMask: SPIF, enableRegister: SPCR, enableMask: SPIE });
  }

  private send(byte: number) {
    this.checkSelect();
    if (!this.master) {
      this.configure();
      return; // a slave waits for a clock that never comes
    }
    const mode = this.cpu.data[SPCR];
    const idle = !!(mode & CPOL), late = !!(mode & CPHA), lsb = !!(mode & DORD);
    const half = this.spi.clockDivider / 2;
    const job = ++this.job;
    const start = this.cpu.cycles;
    let got = 0;
    let edge = 0; // 16 of them, two for each bit
    this.busy = true;
    const at = (k: number) => (lsb ? k : 7 - k);
    const put = (k: number) => this.set(MOSI, (this.data = !!((byte >> at(k)) & 1)));
    if (!late) put(0);
    const due = () => start + (edge + (late ? 0 : 1)) * half;
    const next = () => {
      if (job !== this.job) return;
      // The emulator handles one event per instruction, and at full speed edges come faster than that.
      while (edge < 16 && due() <= this.cpu.cycles) {
        const k = edge >> 1, leading = !(edge & 1);
        if (late && leading) put(k);
        this.set(SCK, leading ? !idle : idle);
        if (leading !== late) got |= Number(this.miso()) << at(k);
        if (!late && !leading && k < 7) put(k + 1);
        edge++;
      }
      if (edge < 16 || this.cpu.cycles < start + 16 * half) {
        this.cpu.addClockEvent(next, (edge < 16 ? due() : start + 16 * half) - this.cpu.cycles);
        return;
      }
      this.busy = false;
      this.spi.completeTransfer(got);
    };
    next();
  }
}
