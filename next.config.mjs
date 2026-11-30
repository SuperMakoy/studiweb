/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["pdfjs-dist"],
  outputFileTracingIncludes: { "/api/generate-quiz-from-file": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"], "/api/extract-content": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"], "/api/study-chat": ["./node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"] },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
