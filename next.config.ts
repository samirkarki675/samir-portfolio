import type { NextConfig } from "next";

const repoName = "samir-portfolio";

// Only use the repository path when building for GitHub Pages
const isGitHubPages = process.env.GITHUB_PAGES === "true";

const basePath = isGitHubPages ? `/${repoName}` : "";
const assetPrefix = isGitHubPages ? `/${repoName}/` : "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  assetPrefix,

  images: {
    unoptimized: true,
  },

  env: {
    NEXT_PUBLIC_BASE_PATH: basePath,
  },
};

export default nextConfig;
