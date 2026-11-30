const pdfRuntimeFiles = [
  "./node_modules/@napi-rs/canvas/**/*",
  "./node_modules/@napi-rs/canvas-linux-x64-gnu/**/*",
  "./node_modules/@napi-rs/canvas-linux-arm64-gnu/**/*",
  "./node_modules/pdfjs-dist/legacy/build/pdf*.mjs",
  "./node_modules/pdfjs-dist/standard_fonts/**/*",
  "./node_modules/pdfjs-dist/cmaps/**/*",
  "./node_modules/pdfjs-dist/wasm/**/*",
  "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/legacy/build/pdf*.mjs",
  "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/standard_fonts/**/*",
  "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/cmaps/**/*",
  "./node_modules/.pnpm/pdfjs-dist@*/node_modules/pdfjs-dist/wasm/**/*",
  "./node_modules/.pnpm/@napi-rs+canvas@*/node_modules/@napi-rs/canvas/**/*",
  "./node_modules/.pnpm/@napi-rs+canvas-linux-x64-gnu@*/node_modules/@napi-rs/canvas-linux-x64-gnu/**/*",
  "./node_modules/.pnpm/@napi-rs+canvas-linux-arm64-gnu@*/node_modules/@napi-rs/canvas-linux-arm64-gnu/**/*",
]
/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas"],
  // Include the actual pnpm package files as well as top-level symlinks.
  outputFileTracingIncludes: {
    "/api/generate-quiz-from-file": pdfRuntimeFiles,
    "/api/extract-content": pdfRuntimeFiles,
    "/api/study-chat": pdfRuntimeFiles,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
