import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Docker 이미지를 만들 때만(Dockerfile 이 BUILD_STANDALONE=1 로 빌드) node_modules 없이 도는 .next/standalone 을 만듭니다
  output: process.env.BUILD_STANDALONE === "1" ? "standalone" : undefined,
};

export default nextConfig;
