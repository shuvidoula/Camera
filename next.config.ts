import type { NextConfig } from "next";

function githubPagesBasePath(): string {
  const repository = process.env.GITHUB_REPOSITORY?.split("/")[1];
  if (
    process.env.GITHUB_ACTIONS !== "true" ||
    !repository ||
    repository.endsWith(".github.io")
  ) {
    return "";
  }
  return `/${repository}`;
}

const basePath = process.env.PAGES_BASE_PATH ?? githubPagesBasePath();

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  basePath,
  assetPrefix: basePath || undefined,
  images: {
    unoptimized: true,
  },
  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
