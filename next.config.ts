import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow the iPhone to use Next.js development resources over the local LAN.
  allowedDevOrigins: ["192.168.188.134"],
};

export default nextConfig;
