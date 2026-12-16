import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Simulator: electronics and Arduino bench",
    short_name: "Simulator",
    description: "Build circuits on a real breadboard and program an emulated Arduino Uno, in the browser.",
    start_url: "/",
    display: "standalone",
    background_color: "#f7f9fa",
    theme_color: "#f7f9fa",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
