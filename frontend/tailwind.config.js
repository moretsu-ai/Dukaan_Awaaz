/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FFFDF7",
        ink: "#111111",
        turmeric: "#FACC15",
        vermilion: "#DC2626",
        forest: "#16A34A",
        cobalt: "#2563EB",
        amber: {
          DEFAULT: "#F59E0B",
          50: "#FFFBEB",
          100: "#FEF3C7",
          200: "#FDE68A",
          500: "#F59E0B",
        },
        indigoDeep: "#1E3A8A",
        night: {
          canvas: "#111318",
          surface: "#1B1F27",
          subtle: "#242A35",
          text: "#F8F6F0",
          muted: "#A3ACBC",
          border: "#E2DDD0",
          divider: "#3E4656",
        },
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', "sans-serif"],
        mono: ['"Space Mono"', "ui-monospace", "monospace"],
        devanagari: ['"Noto Sans Devanagari"', '"Plus Jakarta Sans"', "sans-serif"],
      },
      boxShadow: {
        tactile: "var(--shadow-hard, 4px 4px 0 #111111)",
        "tactile-sm": "var(--shadow-hard-active, 2px 2px 0 #111111)",
        "tactile-lg": "var(--shadow-hard-lg, 6px 6px 0 #111111)",
      },
    },
  },
  plugins: [],
};
