const basePath = process.env.NEXT_PUBLIC_BASE_PATH?.trim().replace(/\/$/, "") ?? "";

export const siteLinks = {
  home: `${basePath}/`,
  guide: `${basePath}/guide/`,
  github: `${basePath}/github/`,
};

export const releaseLinks = {
  desktop:
    process.env.NEXT_PUBLIC_DESKTOP_DOWNLOAD_URL?.trim() ||
    `${basePath}/github/#publish-release`,
  checksum:
    process.env.NEXT_PUBLIC_DESKTOP_CHECKSUM_URL?.trim() ||
    `${basePath}/github/#publish-release`,
  releases:
    process.env.NEXT_PUBLIC_RELEASES_URL?.trim() ||
    `${basePath}/github/#publish-release`,
  repository:
    process.env.NEXT_PUBLIC_REPOSITORY_URL?.trim() || `${basePath}/github/`,
};

export const configuredSignalUrl =
  process.env.NEXT_PUBLIC_SIGNALING_URL?.trim() ?? "";

