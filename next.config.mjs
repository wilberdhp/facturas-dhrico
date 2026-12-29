/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    serverComponentsExternalPackages: ["@react-pdf/renderer", "exceljs", "bcryptjs"],
  },
  eslint: { ignoreDuringBuilds: true },
  async headers() {
    return [
      {
        source: "/api/invoices/:id/(pdf|ticket)",
        headers: [{ key: "Cache-Control", value: "private, no-store" }],
      },
    ];
  },
};

export default nextConfig;
