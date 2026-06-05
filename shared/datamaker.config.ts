// Datamaker SDK install configuration.
//
// `datamaker-py` (https://github.com/automators-com/datamaker-py) is the
// official Automators DataMaker Python library. It is NOT published to PyPI —
// the public PyPI "datamaker" project is an unrelated CSV/SQL generator — so a
// plain `pip install datamaker-py` will fail with "No matching distribution".
//
// The bootstrap installs it in one of two ways:
//   1. Offline-first: from wheels vendored into resources/vendor/ (preferred
//      for locked-down/air-gapped enterprise VMs). See resources/vendor/README.
//   2. Online fallback: from the GitHub repo via `onlineInstallSpec` below
//      (requires network + git, and proxy env vars where applicable).
export const DatamakerConfig = {
  /** Distribution name (used for the offline `--find-links` install + logs). */
  packageName: 'datamaker-py',
  /** Python import name used by the post-install verification check. */
  importName: 'datamaker',
  /**
   * Source for the ONLINE fallback install (when no wheels are vendored).
   * Defaults to the GitHub repo since the package isn't on PyPI. You can pin a
   * tag/commit, e.g. '...datamaker-py.git@v0.7.0', or point at a private index.
   */
  onlineInstallSpec: 'git+https://github.com/automators-com/datamaker-py.git',
} as const;
