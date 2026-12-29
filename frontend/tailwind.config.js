/** @type {import('tailwindcss').Config} */
export default {
  content: [
    "./index.html",
    "./src/**/*.{js,jsx,ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        obsidian: "#030612",
        navy: {
          950: "#050A18",
          900: "#081026",
          800: "#0D1736",
          700: "#14224C",
        },
        cyanx: "#00E5FF",
        electric: "#2563EB",
        violetx: "#7C5CFF",
      },
      fontFamily: {
        display: ["'Space Grotesk'", "Inter", "sans-serif"],
        sans: ["'Inter'", "system-ui", "sans-serif"],
        mono: ["'JetBrains Mono'", "ui-monospace", "monospace"],
      },
    },
  },
  plugins: [],
};
