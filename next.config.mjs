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
const classifierRuntimeFiles = [
  "./node_modules/onnxruntime-node/bin/napi-v*/linux/x64/**/*",
  "./node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v*/linux/x64/**/*",
]
const classifierRuntimeExcludes = [
  "./node_modules/**/onnxruntime-node/bin/napi-v*/darwin/**/*",
  "./node_modules/**/onnxruntime-node/bin/napi-v*/win32/**/*",
  "./node_modules/**/onnxruntime-node/bin/napi-v*/linux/arm64/**/*",
  "./node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v*/darwin/**/*",
  "./node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v*/win32/**/*",
  "./node_modules/.pnpm/onnxruntime-node@*/node_modules/onnxruntime-node/bin/napi-v*/linux/arm64/**/*",
]
/** @type {import('next').NextConfig} */
const nextConfig = {
  typescript: {
    ignoreBuildErrors: true,
  },
  serverExternalPackages: ["pdfjs-dist", "@napi-rs/canvas", "onnxruntime-node"],
  // Include the actual pnpm package files as well as top-level symlinks.
  outputFileTracingIncludes: {
    "/api/generate-quiz-from-file": [...pdfRuntimeFiles, ...classifierRuntimeFiles],
    "/api/generate-quiz": classifierRuntimeFiles,
    "/api/extract-content": pdfRuntimeFiles,
    "/api/study-chat": pdfRuntimeFiles,
    "/api/classifier-check": classifierRuntimeFiles,
  },
  outputFileTracingExcludes: {
    "/api/classifier-check": classifierRuntimeExcludes,
    "/api/generate-quiz-from-file": classifierRuntimeExcludes,
    "/api/generate-quiz": classifierRuntimeExcludes,
  },
  images: {
    unoptimized: true,
  },
}

export default nextConfig
