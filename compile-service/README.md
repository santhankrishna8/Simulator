# Compile service

Turns an Arduino sketch into a `.hex` file for the Uno. It calls `avr-gcc` directly with the official Arduino AVR core (1.8.6) and the Wire, SPI, EEPROM, SoftwareSerial, Servo, Stepper, LiquidCrystal, Keypad, RTClib, and Adafruit SSD1306, NeoPixel and DHT libraries (with the Adafruit libraries those need). The core and libraries are prebuilt once, so a typical sketch compiles in well under a second.

The Next.js app calls it through `/api/compile`. Vercel cannot run `avr-gcc`, so this runs as its own small container.

## Run locally

```bash
sudo apt-get install -y gcc-avr avr-libc binutils-avr git
```

```bash
./setup.sh ~/arduino-root
```

```bash
ARDUINO_ROOT=~/arduino-root node server.mjs
```

Then set `COMPILE_SERVICE_URL=http://localhost:8080` in `.env.local` at the project root.

## Deploy

Any host that runs a Dockerfile works (Render, Fly.io, Railway, Cloud Run).

```bash
docker build -t simulator-compile .
```

Set `COMPILE_TOKEN` on the service to a long random string, and set the same value as `COMPILE_SERVICE_TOKEN` in Vercel, together with `COMPILE_SERVICE_URL`.

## Safety

Sketches are untrusted input, and a C compiler will happily read files if asked. Several layers stop that:

- Every file the compiler opens for a sketch is listed first (`avr-gcc -M`), and the sketch is refused if any is outside the Arduino and compiler folders.
- The assembly made from the sketch is checked for directives that read files (`.incbin`, `.include` and ways to disguise them) before it is assembled.
- When the service is started as root, as in the Dockerfile, every compiler process runs as `nobody` (`COMPILER_UID`, default 65534), so it cannot read the service's token or environment. On a host that forbids root, set `USER ubuntu` in the Dockerfile; the other layers still apply.
- Source size, log size and compile time (25 seconds) are capped, and at most two compiles run at once.

Each compiler process may use at most 1 GB of memory and write files of at most 32 MB, and is stopped after 25 seconds, together with anything it started.

The container is still the outer boundary: give it no other secrets and no access to your other services. The app's `/api/compile` also limits each visitor to 60 uploads in 10 minutes.
