import type { Metadata, Viewport } from "next";
import "@fontsource-variable/host-grotesk";
import "@fontsource-variable/jetbrains-mono";
import "./globals.css";
import AppUpdates from "@/components/AppUpdates";
import { ThemeSync } from "@/components/Theme";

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
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f9fa" },
    { media: "(prefers-color-scheme: dark)", color: "#12191d" },
  ],
};

/** Runs before the first paint, so the page never shows in the wrong colours. Same rules as src/theme.ts. */
const themeScript = `(function(){var c=null;try{c=localStorage.getItem("simulator.theme.v1")}catch(e){}document.documentElement.dataset.theme=c==="light"||c==="dark"?c:matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"})()`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" data-theme="light" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>
        {children}
        <ThemeSync />
        <AppUpdates />
      </body>
    </html>
  );
}
