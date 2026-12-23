import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        plane: "var(--plane)",
        surface: "var(--surface)",
        "surface-raised": "var(--surface-raised)",
        rule: "var(--rule)",
        edge: "var(--edge)",
        ink: "var(--ink)",
        "ink-2": "var(--ink-2)",
        "ink-3": "var(--ink-3)",
        cash: "var(--cash)",
        shares: "var(--shares)",
        critical: "var(--critical)",
        "tile-ink": "var(--tile-ink)",
        "tile-bone": "var(--tile-bone)",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      fontSize: {
        "display-sm": ["2.5rem", { lineHeight: "1.05", letterSpacing: "-0.03em" }],
        display: ["3.5rem", { lineHeight: "0.98", letterSpacing: "-0.035em" }],
        "display-lg": ["5rem", { lineHeight: "0.94", letterSpacing: "-0.04em" }],
      },
      maxWidth: {
        prose: "68ch",
      },
      borderRadius: {
        tile: "var(--tile-radius)",
      },
    },
  },
  plugins: [],
};

export default config;
