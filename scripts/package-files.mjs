// Shared by portable archive checks and the real host package-admission test.
export function isAllowedPackageFile(relative) {
  return relative.startsWith('dist/') ||
    ['package.json', 'README.md', 'README.zh-TW.md', 'openclaw.plugin.json', 'LICENSE', 'THIRD_PARTY_NOTICES.md'].includes(relative);
}
