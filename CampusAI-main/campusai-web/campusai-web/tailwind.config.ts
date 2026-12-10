import type { Config } from "tailwindcss";
export default {
  content: ["./src/**/*.{ts,tsx}"],
  theme: { extend: { colors: {
    ink: "#12151C", accent: "#3A44E8", paper: "#F5F6F8",
    obs: "#141414", char: "#191919", card: "#1B1B1B", pill: "#222222", act: "#2A2A2A",
    hair: "#262626", mute: "#9B9A97", coral: "#EB5757", ok: "#2ECC71", fg: "#F5F5F5",
  } } },
  plugins: [],
} satisfies Config;
