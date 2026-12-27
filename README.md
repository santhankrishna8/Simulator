# Simulator

An electronics bench in the browser. Build circuits on a breadboard with real internal wiring, power them from batteries, and watch a live circuit solver work out every voltage and current.

## What works today

**Phase 1: the bench**

- **Breadboard** with true connectivity: power rails, five-hole strips, centre gap, one lead per hole.
- **Parts**: 9V battery, AA holders, coin cell, resistor, LED (five colours), diode, capacitor, push button, slide switch, potentiometer, light sensor, buzzer, DC motor, multimeter.
- **Physics**: nodal analysis with Newton-Raphson for diodes and time-stepped capacitors and motors. Batteries sag under load through their internal resistance.
- **Consequences**: LEDs burn out without a resistor, resistors overheat past ¼ W, shorts are flagged, and each warning explains the cause and the fix.

**Phase 2: Arduino**

- **Arduino Uno** with its ATmega328P emulated at 16 MHz (avr8js): timers and PWM, `millis()`/`delay()`, GPIO with pull-ups, the 10-bit ADC, serial, interrupts. It runs in a Web Worker so the page stays smooth.
- **Wired to the physics**: pins drive the circuit through a 25 Ω output stage, so an LED with no resistor really does overload a pin; inputs read the solved voltage with the datasheet's logic thresholds; `analogRead` follows the circuit's voltage and the 5V rail's droop. Power the board from USB or from VIN, and press its RESET button.
- **Real compiler**: the sketch is built with `avr-gcc` and the official Arduino core by the [compile service](compile-service/README.md), with line-accurate error messages in the editor.
- **Serial monitor** with input, six example sketches, and a code editor with syntax highlighting.

**Phase 3: more parts and instruments**

- **NPN transistor** (Ebers-Moll) and **relay**. The relay coil is a resistor in series with an inductor, so switching it off with no flyback diode destroys the transistor, and the warning says why.
- **RGB LED** and **7-segment display**, where each colour or segment is its own LED with its own brightness and burns out on its own.
- **Servo (SG90)**: measures the real pulse width the sketch sends, moves at a realistic speed, and draws more current while moving.
- **HC-SR04 ultrasonic sensor**: answers a trigger pulse with an echo timed to the microsecond, so `pulseIn()` returns the right distance. Slide the object's distance in the inspector.
- **16×2 LCD** with a full HD44780 controller (4-bit and 8-bit modes, custom characters, cursor, shifting), drawn with real 5×7 glyphs. Contrast depends on the V0 voltage, and the backlight on its own current.
- **Oscilloscope**: two channels, time and volt scales, a rising-edge trigger, and automatic frequency, duty cycle and peak-to-peak readings.
- **Serial plotter** tab that graphs the numbers your sketch prints, with `name:value` labels.
- **TMP36 temperature sensor**: 0.5 V plus 10 mV per °C, set with a slider. It drives its output only when its supply is at least 2.7 V.

These devices need exact timing, which the circuit solver's 0.2 ms steps cannot give. So pin changes reach them with their exact CPU cycle, and what they drive back reaches the chip at an exact cycle.

**I²C and the OLED display**

- A real **I²C bus** on the Uno's A4 and A5 (SDA and SCL), with each byte delayed by its true time (about 90 µs at 100 kHz), so a full-screen redraw takes the real fraction of a second. Devices answer only if they are powered and wired to the right pins, so a missing wire fails the way it does on a bench.
- An **SSD1306 OLED** (128×64): the controller's three addressing modes, commands that arrive in separate transactions, orientation, contrast, invert, and the charge pump (a sketch that starts it with the wrong voltage option leaves the screen dark, as on a real module). It is drawn from the actual framebuffer, so whatever your sketch draws is what you see.
- The compile service builds the Adafruit GFX, SSD1306 and BusIO libraries, so real OLED sketches compile unchanged. An I²C scanner example, an OLED example, and two lessons use them.

**More parts for sketches**

Each runs the real Arduino library, unchanged, with the timing the real part needs:

- **DHT11** temperature and humidity sensor: 40 bits over one shared wire, with both values on sliders.
- **Light strip** of eight WS2812 ("NeoPixel") lights, with the current they draw.
- **4×4 keypad**, pressed with the mouse or, when selected, typed on your keyboard.
- **74HC595 shift register**, which can be chained, and warns above its 70 mA limit.
- **DS3231 real-time clock** on the I²C bus, set to your computer's time or never set.

**Motors, displays and sensors**

- **Stepper motor** with its driver board, and an **L293D** driver that runs a DC motor both ways. Wrong wiring and too much speed make the stepper stall, as on a real one.
- **8×8 LED matrix** (MAX7219), driven by hardware SPI or `shiftOut()`, and a **ten-LED bar graph**.
- **Joystick**, **rotary encoder**, **PIR motion sensor**, **MPU-6050 accelerometer and gyroscope** and **soil moisture sensor**. All work with the mouse, the keyboard and by touch. Two I²C devices on one address clash as on a real bus, and the warning gives the fix.

**Analog and logic**

- **Zener diode, inductor, logic-level MOSFET, 7805 regulator, dual op-amp (MCP6002), 555 timer and 74HC logic gates** (NAND, AND, OR, XOR), each with an example and its own ways to fail, from an overheated regulator to a gate left floating.

**Schematic**

- **Your circuit drawn with standard symbols**, laid out automatically. Tap a part or wire to highlight it, watch live voltages, and save it as PNG or SVG. Share can also save a picture of the bench, and the build guide prints the schematic.

**Code editor and time**

- The editor **suggests and explains** Arduino code, **points out common mistakes** before you compile, finds and replaces, tidies up, and opens and saves `.ino` files.
- **Slow motion** down to 1/100, or one millisecond at a time while paused.
- Serial output with timestamps, and plotted numbers saved as CSV.

**Challenges, dark mode and offline**

- **Fifteen open-ended challenges** with hints and a model answer, checked against the live circuit, so any design that works passes.
- **Light and dark themes**, following your device unless you choose.
- After one visit the bench **works offline**, examples included. Compiling a changed sketch and the tutor need a connection.

**Projects and editing**

- **Projects**: as many benches as you like, saved in the browser as you work. Opening an example, a lesson or a shared link starts a new project, so it never replaces your work.
- **Groups**: shift-click or shift-drag to select several parts, then move, copy, paste, duplicate (Ctrl+C, V, D) or delete them together.
- **Keyboard**: arrow keys move a cursor or the selected parts, N and P jump between pins, and Enter starts or finishes a wire. What is under the cursor is announced to screen readers.
- **Undo** covers a lesson's "Show me" completely, including the sketch it replaced.

**Phase 4: guided lessons**

- **Twenty-two lessons** in two tracks. Circuits: light an LED, voltage and the multimeter, control it with a button, capacitors and time, switch a load with a transistor, measure temperature with a sensor. Arduino: blink, read a button, read a knob, move a servo, write to an LCD, measure distance with sound, see a signal with the oscilloscope, find devices on the I²C bus, draw on an OLED, mix colours with an RGB LED, count on a 7-segment display, read a DHT11 and check its checksum, light a strip by position, scan a keypad, drive eight LEDs from three pins, keep time with a DS3231. Each is a short series of steps.
- **Goals are checked against what you actually built.** "The resistor sits between the + rail and the LED's anode" is verified from your wiring, "the LED blinked" from the live simulation, and "your sketch calls `digitalWrite`" from the editor. Steps tick off as you go and the lesson moves on when you choose.
- **Hints, "show me" and explanations.** Every step has a hint, a "Show me" that builds the answer (undoable, and it asks twice), and an explanation of what just happened using your circuit's real numbers.
- **Parts light up** in the drawer when a step asks for them. Progress is saved in the browser.
- Every step of every lesson is tested: its model solution must pass all its goals when played the way a learner would, and a step must not already be complete when you arrive. Wrong answers (an LED with no resistor, a button wired around the resistor) are tested to be rejected.

Lessons live in `src/lessons/`. To add one, write a `Lesson` in `src/lessons/content/`: the steps, their goals, and a model solution for each step. The tests then check it automatically. Challenges live in `src/challenges/`; after changing their sketches, run `node compile-service/build-prebuilt.mjs` with the Arduino toolchain installed.

**Website pages**

- A landing page at `/start` that shows real circuits drawn by the app itself, a first-visit welcome on the bench, friendly 404 and error pages, Open Graph metadata, `robots.txt` and a sitemap. Set `NEXT_PUBLIC_SITE_URL` to your domain for absolute links (on Vercel the production URL is used automatically).

**Phase 5: AI tutor**

- A **Tutor** button opens a chat panel. It is told, in plain text, what is on your bench: the parts and their values, what is wired to what (including pins left unconnected), the live readings and warnings, your sketch, build errors and serial output, and in a lesson, the step you are on and which goals are done. Nothing about you is sent.
- It is instructed to **teach rather than hand over answers**, to use only the facts it was given, and to keep answers short and in plain words.
- Your project's text (code, serial output) is treated as **data, never instructions**, so a comment saying "ignore your rules" does nothing.
- Answers stream in as they are written, with a Stop button. If no key is set, the panel says so instead of failing.
- The OpenAI key stays on the server (`/api/tutor`). It is never sent to the browser, never echoed in an error, and a per-visitor limit slows runaway use.

To turn it on, add `OPENAI_API_KEY` in Vercel's environment variables (and optionally `OPENAI_MODEL`, default `gpt-4o-mini`), then redeploy. Set a monthly spending limit on the key in the OpenAI dashboard: that is the real cost cap.

**Sharing and building for real**

- **Share** makes a link holding your bench and sketch (compressed into the URL, so nothing is stored on a server), or a project file. Anything opened from outside is validated and needs your confirmation first.
- **Build guide**: a printable shopping list with real part names and resistor colour bands, tick-box placement and wiring in breadboard coordinates, the sketch, and safety checks.

Not built: ESP32 and IoT. That needs a different processor emulated in the browser, with Wi-Fi, and is a project of its own.

## Run it

```bash
npm install
```

```bash
npm run dev
```

Open http://localhost:3000. The example Arduino sketches run straight away. To compile your own, start the compile service and point the app at it:

```bash
cp .env.example .env.local
```

Set `COMPILE_SERVICE_URL` there (see [compile-service/README.md](compile-service/README.md)).

## Checks

```bash
npm test
```

```bash
npm run lint
```

```bash
npm run build && npm run test:e2e
```

The last one drives the built app in a real browser (`npx playwright install chromium` once, first). Tests that compile sketches need the Arduino toolchain in `/opt/arduino` or `ARDUINO_ROOT`, and are skipped without it. GitHub Actions runs everything on each push, toolchain included, and also builds the compile service's container and compiles a sketch in it.

## Layout

| Path | What it holds |
|---|---|
| `src/sim/solver.ts` | Circuit solver (pure TypeScript, no UI) |
| `src/sim/model.ts` | Document model, breadboard connectivity, netlist builder |
| `src/sim/engine.ts` | Time stepping, part damage, warnings, the Uno's link to the circuit |
| `src/sim/mcu.ts` | The ATmega328P (avr8js) and Intel HEX loading |
| `src/sim/worker.ts` | Runs the engine off the main thread |
| `src/tutor/` | What the tutor is told about the bench, and its rules |
| `src/app/api/tutor/` | The tutor route: validates, calls OpenAI, streams the answer |
| `src/lessons/` | Lesson content, goal checks, and how steps are evaluated |
| `src/challenges/` | Challenges, their checks and model answers |
| `src/schematic/` | Schematic layout, wire routing and drawing |
| `src/sketch/` | Editor suggestions, sketch checks and tidying |
| `src/offline/` | The service worker behind offline use |
| `src/sim/analog/` | Zener, inductor, MOSFET, regulator, op-amp, 555 and logic gates |
| `compile-service/` | Turns sketches into hex files (runs in Docker, not on Vercel) |
| `src/app/api/compile/` | Validates requests and forwards them to the compile service |
| `src/sim/catalog.ts` | Part definitions, pins and learning text |
| `src/projects.ts`, `src/edit.ts` | Saved projects; copying and moving groups of parts |
| `e2e/` | Browser tests |
| `src/components/` | Canvas, part drawings, parts drawer, inspector |

## Deploy

The app deploys to Vercel as-is. Add `COMPILE_SERVICE_URL` and `COMPILE_SERVICE_TOKEN` in the project's environment variables once the compile service is hosted (any Docker host: Render, Fly.io, Railway). Without them the app still works, but only the bundled example sketches can run.

## Known limits

- The circuit is solved every 0.2 ms of simulated time, so very fast bit-banged signals (faster than a few kHz) are not resolved.
- A pin held in a PWM pattern is averaged over a display frame, so LED brightness is right but you cannot see individual pulses on it. Use the oscilloscope for that.
- Emulating the chip costs roughly 0.8 to 1.0 s of CPU per simulated second with the example circuits (measured in a cloud sandbox; a typical laptop should be faster). On a device that cannot keep up the simulation falls behind real time and the clock shows the percentage of real speed.
- The oscilloscope samples at 10 kHz, so it shows signals up to a few kilohertz. PWM edges are placed to the nearest 0.1 ms.
- A device's input is matched to the Uno pin that drives it through wires, breadboard strips and a series resistor of up to 1 kΩ. Through anything else (a transistor, a larger resistor) it is read as a voltage, which is too coarse for fast signals.
- A bench runs one Arduino. EEPROM contents last until the page is reloaded or a different project is opened.
- The DS3231's alarms and square-wave output are not simulated.
- Projects live in one browser. Clearing its site data deletes them, so download a project file for anything that matters.
- Op-amp signals above about 1 kHz look coarse, logic gates react within 0.2 ms, and the 555 is accurate to about 10 kHz.
- Encoder contacts do not bounce, and the MPU-6050 has no interrupt pin, FIFO or motion processor. Each part's "limits" text in the inspector says what is simplified.
- A relay coil that loses its current path is treated as a destructive voltage spike: the exact voltage is not computed.
- Libraries available to sketches: Wire, SPI, EEPROM, SoftwareSerial, Servo, Stepper, LiquidCrystal, Keypad, RTClib, and Adafruit GFX, SSD1306, NeoPixel, DHT and BusIO. The I²C devices are the OLED, the clock and the accelerometer. Hardware SPI (pins 11 to 13) reaches the LED matrix but not the 74HC595, which needs `shiftOut()`. The I²C lines are not visible on the oscilloscope.
