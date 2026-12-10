import type { NextConfig } from "next";
const config: NextConfig = {
  devIndicators: false,
  distDir: process.env.TINYME_TEST_BUILD === "1" ? ".next-test" : ".next",
  async redirects() {
    if (process.env.NEXT_PUBLIC_COMMUNITY_MODE !== "cloud") return [];
    return [
      { source: "/shop/online", destination: "/shop", permanent: false },
      { source: "/inventory", destination: "/room?view=inventory", permanent: false },
    ];
  },
};
export default config;
