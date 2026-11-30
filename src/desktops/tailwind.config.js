/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#132229",
        card: "#1b2f38",
        hover: "#233b46",
        edge: "#2b4652",
        accent: "#569cd6",
        mint: "#1e4d3b",
        muted: "#8aa1ab",
        dim: "#5d747e",
      },
      fontFamily: {
        sans: ["Outfit", "Segoe UI", "system-ui", "sans-serif"],
      },
      boxShadow: {
        float: "0 18px 40px -18px rgba(0,0,0,.75)",
      },
    },
  },
  plugins: [],
};
