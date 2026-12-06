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
        display: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "ui-serif", "Georgia", "serif"],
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
          primary: "#f5f5f8",
          secondary: "#c4bbb2",
          muted: "#8a8178",
        },
        surface: {
          DEFAULT: "#110f0d",
          raised: "#181512",
          overlay: "#1e1a16",
          recessed: "#0e0c0b",
          control: "#221e1a",
        },
        hover: "rgba(243,236,224,0.06)",
        line: {
          DEFAULT: "rgba(243,236,224,0.10)",
          strong: "rgba(243,236,224,0.16)",
          hover: "rgba(243,236,224,0.32)",
        },
        chart: {
          cream: "#f3ead7",
          brown: "#8c735c",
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
        "on-accent": "#0a0a0a",
        "accent-ink": "#c8b89a",
        "on-media": "#f5f5f8",
        "media-scrim": "rgba(0,0,0,0.55)",
        success: { DEFAULT: "#22c55e", solid: "#22c55e" },
        warning: { DEFAULT: "#f59e0b", solid: "#f59e0b" },
        error: { DEFAULT: "#ef4444", solid: "#ef4444" },
        brand: {
          bg: "#110f0d",
          "bg-secondary": "#161310",
          "bg-card": "rgba(22, 19, 16, 0.72)",
          gold: "#c8b89a",
          "text-primary": "#f5f5f8",
          "text-secondary": "#b7aea4",
          "border-white": "rgba(243, 236, 224, 0.10)",
          "overlay-dark": "rgba(28, 24, 20, 0.86)",
          surface: "#221e1a",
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
