import type { Metadata, Viewport } from "next";
import "@fontsource-variable/host-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";

export const metadata: Metadata = {
  title: "Simulator: an electronics bench in your browser",
  description:
    "Build circuits on a real breadboard layout with batteries, LEDs, switches, motors and a multimeter. The physics is solved live, so mistakes behave like they do on a real bench.",
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? "https://" + process.env.VERCEL_PROJECT_PRODUCTION_URL
        : "http://localhost:3000"),
  ),
  keywords: ["arduino", "electronics", "simulator", "breadboard", "circuit", "learning"],
  openGraph: {
    title: "Simulator: an electronics bench in your browser",
    description:
      "Build circuits on a real breadboard, program an emulated Arduino Uno with real code, and learn with guided lessons. Runs in the browser.",
    type: "website",
  },
  twitter: { card: "summary" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#f7f9fa",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
