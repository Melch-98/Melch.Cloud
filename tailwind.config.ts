import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        satoshi: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        inter: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-display)", "var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-mono)", "ui-monospace", "SFMono-Regular", "monospace"],
      },
      borderRadius: {
        panel: "10px",
      },
      boxShadow: {
        popover: "0 12px 40px rgba(0,0,0,0.45)",
        modal: "0 24px 80px rgba(0,0,0,0.55)",
        control: "0 1px 2px rgba(0,0,0,0.4)",
        container: "0 1px 2px rgba(0,0,0,0.35)",
      },
      colors: {
        // Funnel Viewer chrome. The constellation palette stays in the
        // ported theme module; these tokens only restyle the viewer's
        // Tailwind class names onto Melch's dark surfaces.
        text: {
          primary: "#ffffff",
          secondary: "#c4bfb6",
          muted: "#8a8a8a",
        },
        surface: {
          DEFAULT: "#0d0d0d",
          raised: "#222222",
          overlay: "#222222",
          recessed: "#0d0d0d",
          control: "#333333",
        },
        hover: "rgba(255,255,255,0.06)",
        line: {
          DEFAULT: "rgba(255,255,255,0.10)",
          strong: "rgba(255,255,255,0.16)",
          hover: "rgba(255,255,255,0.32)",
        },
        chart: {
          cream: "#c8b89a",
          brown: "#8b7550",
          coral: "#e07a68",
          sage: "#8faf86",
        },
        select: {
          DEFAULT: "rgba(200,184,154,0.16)",
          line: "rgba(200,184,154,0.45)",
        },
        rust: {
          500: "#d4c4a8",
          600: "#c8b89a",
          700: "#b5a588",
        },
        "on-accent": "#0d0d0d",
        "accent-ink": "#c8b89a",
        "on-media": "#ffffff",
        "media-scrim": "rgba(0,0,0,0.55)",
        success: { DEFAULT: "#22c55e", solid: "#22c55e" },
        warning: { DEFAULT: "#f59e0b", solid: "#f59e0b" },
        error: { DEFAULT: "#ef4444", solid: "#ef4444" },
        brand: {
          bg: "#0d0d0d",
          "bg-secondary": "#222222",
          "bg-card": "rgba(34, 34, 34, 0.72)",
          gold: "#c8b89a",
          "text-primary": "#ffffff",
          "text-secondary": "#c4bfb6",
          "border-white": "rgba(255, 255, 255, 0.10)",
          "overlay-dark": "rgba(13, 13, 13, 0.86)",
          surface: "#333333",
        },
      },
      keyframes: {
        fadeIn: {
          from: { opacity: "0" },
          to: { opacity: "1" },
        },
        slideUp: {
          from: { opacity: "0", transform: "translateY(10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        slideDown: {
          from: { opacity: "0", transform: "translateY(-10px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "pulse-gold": {
          "0%, 100%": { boxShadow: "0 0 0 0 #c8b89a" },
          "50%": { boxShadow: "0 0 0 10px rgba(200, 184, 154, 0)" },
        },
      },
      animation: {
        "fade-in": "fadeIn 0.3s ease-in-out",
        "slide-up": "slideUp 0.3s ease-in-out",
        "slide-down": "slideDown 0.3s ease-in-out",
        "pulse-gold": "pulse-gold 2s infinite",
      },
    },
  },
  plugins: [],
};
export default config;
