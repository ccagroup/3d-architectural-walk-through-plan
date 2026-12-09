import type { Config } from "tailwindcss";

/**
 * DESIGN TOKENS — single source of truth (Architectural Monograph aesthetic).
 * Every later step must use these; never hardcode hex values in components.
 */
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        alabaster: "#F7F5F0",   // page background
        charcoal: "#1A1A1A",    // typography
        travertine: "#E5E0D8",  // surfaces / raw stone accents
        bronze: "#9A7B56",      // interactive highlight (brushed bronze/brass)
      },
      fontFamily: {
        serif: ["'Cormorant Garamond'", "Georgia", "serif"],
        sans: ["Inter", "system-ui", "sans-serif"],
      },
      letterSpacing: { technical: "0.14em", wide2: "0.22em" },
      borderColor: { hairline: "rgba(26,26,26,0.12)" },
    },
  },
  plugins: [],
};
export default config;
