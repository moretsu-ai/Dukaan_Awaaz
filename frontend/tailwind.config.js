/** @type {import('tailwindcss').Config} */
export default {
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
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', "sans-serif"],
        mono: ['"Space Mono"', "ui-monospace", "monospace"],
        devanagari: ['"Noto Sans Devanagari"', '"Plus Jakarta Sans"', "sans-serif"],
      },
      boxShadow: {
        tactile: "4px 4px 0 #111111",
        "tactile-sm": "2px 2px 0 #111111",
        "tactile-lg": "6px 6px 0 #111111",
      },
    },
  },
  plugins: [],
};
