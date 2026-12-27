import type { Metadata } from "next";
import Link from "next/link";
import { ThemePicker } from "@/components/Theme";
import Hero from "./Hero";
import s from "./start.module.css";

export const metadata: Metadata = {
  title: "Simulator: learn electronics and Arduino by building",
  description:
    "A breadboard, an Arduino Uno and real instruments in your browser. Circuits are solved live, sketches compile with avr-gcc, and 22 guided lessons check your wiring and code as you go.",
};

const features = [
  {
    title: "Circuits that behave like real ones",
    body: "Every change is solved live with nodal analysis. You get real voltages and currents, batteries sag under load, and an LED without a resistor burns out. Each warning explains the cause and the fix.",
  },
  {
    title: "A real breadboard layout",
    body: "Power rails, five-hole strips and the centre gap, laid out as on the board on your desk, so what you build here transfers straight to the real thing.",
  },
  {
    title: "An Arduino Uno that runs your code",
    body: "The ATmega328P is emulated at 16 MHz. Sketches are compiled with avr-gcc and the official Arduino core, so timers, PWM, analogRead, serial and I²C all work.",
  },
  {
    title: "Parts and instruments",
    body: "Resistors, LEDs, an RGB LED, a 7-segment display, buttons, a potentiometer, a light sensor, a temperature sensor (TMP36), a transistor, a relay, a motor, a servo, an ultrasonic sensor, a humidity sensor, a keypad, a shift register, a real-time clock, a stepper motor, a joystick, an accelerometer, op-amps, a 555 timer, logic gates, LED strips and matrices, a 16×2 LCD and a 128×64 OLED. Measure with a multimeter, an oscilloscope, a serial monitor and a plotter.",
  },
];

const steps = [
  {
    title: "Read one short step",
    body: "Each of the 22 lessons breaks a project into small steps with a clear goal, such as placing an LED or adding a resistor.",
  },
  {
    title: "Build it on the bench",
    body: "Wire the parts and write the sketch yourself. The lesson checks your actual wiring and code, not a multiple-choice answer.",
  },
  {
    title: "See it work, or see why not",
    body: "When the step is right, the lesson moves on. When it is not, the warning tells you what went wrong, and the AI tutor can see your bench if you want to ask.",
  },
];

const audiences = [
  {
    title: "Students",
    body: "Learn Ohm's law and your first sketch without buying parts or burning out components.",
  },
  {
    title: "Hobbyists",
    body: "Try a circuit before you build it, then print the build guide with its shopping list.",
  },
  {
    title: "Professionals",
    body: "Check an idea quickly, see its schematic, measure it with real instruments and share it as a link.",
  },
];

export default function StartPage() {
  return (
    <div className={s.page}>
      <header className={s.bar}>
        <div className={s.wrap}>
          <span className={s.brand}>Simulator</span>
          <Link href="/" className={s.barLink}>Open the bench</Link>
        </div>
      </header>

      <main>
        <section className={s.hero}>
          <div className={`${s.wrap} ${s.heroGrid}`}>
            <div className={s.heroText}>
              <h1 className={s.h1}>An electronics and Arduino bench in your browser, for learners of any age</h1>
              <p className={s.lede}>
                Build circuits on a real breadboard layout, program an emulated Arduino Uno with real code and
                measure the results. It runs entirely in the browser, with nothing to install.
              </p>
              <div className={s.actions}>
                <Link href="/" className={s.primary}>Open the bench</Link>
                <Link href="/" className={s.secondary}>Start the first lesson</Link>
              </div>
            </div>
            <figure className={s.shot}>
              <Hero example="blink" />
              <figcaption className={s.caption}>The Blink example: an LED on pin 13, switched on and off every half second.</figcaption>
            </figure>
          </div>
        </section>

        <section className={s.section} aria-labelledby="what">
          <div className={s.wrap}>
            <h2 id="what" className={s.h2}>What it does</h2>
            <div className={s.grid4}>
              {features.map((f) => (
                <div key={f.title} className={s.block}>
                  <h3 className={s.h3}>{f.title}</h3>
                  <p className={s.body}>{f.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`${s.section} ${s.alt}`} aria-labelledby="lesson">
          <div className={`${s.wrap} ${s.split}`}>
            <div>
              <h2 id="lesson" className={s.h2}>How a lesson works</h2>
              <ol className={s.steps}>
                {steps.map((st, i) => (
                  <li key={st.title} className={s.step}>
                    <span className={s.num}>{i + 1}</span>
                    <div>
                      <h3 className={s.h3}>{st.title}</h3>
                      <p className={s.body}>{st.body}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <figure className={s.shot}>
              <Hero example="lcdhello" defs={false} />
              <figcaption className={s.caption}>The Hello LCD example: an Arduino writing text to a 16×2 display.</figcaption>
            </figure>
          </div>
        </section>

        <section className={s.section} aria-labelledby="who">
          <div className={s.wrap}>
            <h2 id="who" className={s.h2}>Who it is for</h2>
            <div className={s.grid3}>
              {audiences.map((a) => (
                <div key={a.title} className={s.block}>
                  <h3 className={s.h3}>{a.title}</h3>
                  <p className={s.body}>{a.body}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className={`${s.section} ${s.closing}`}>
          <div className={s.wrap}>
            <h2 className={s.h2}>Build your first circuit now</h2>
            <p className={s.lede}>Open the bench and start with a battery, a resistor and an LED.</p>
            <div className={s.actions}>
              <Link href="/" className={s.primary}>Open the bench</Link>
              <Link href="/" className={s.secondary}>Start the first lesson</Link>
            </div>
          </div>
        </section>
      </main>

      <footer className={s.footer}>
        <div className={`${s.wrap} ${s.footRow}`}>Simulator runs entirely in your browser. <ThemePicker /></div>
      </footer>
    </div>
  );
}
