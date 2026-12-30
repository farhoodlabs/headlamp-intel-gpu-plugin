# Release checks in Headlamp

## Automated checks

Run `pnpm install --frozen-lockfile`, `pnpm run audit`, `pnpm run i18n --check`,
`pnpm run validate:artifacthub`, `pnpm run lint`, `pnpm run format:check`,
`pnpm run tsc`, `pnpm run test:coverage`, `pnpm run build` and `pnpm run package`.
CI checks the oldest supported Node major and the current one. Run `pnpm run i18n`
after changing text and review the Spanish catalog. Keep API identifiers, route names
and column IDs stable. Older hosts without the translation hook show English.

The table tests mount Headlamp's SDK Table and replace data without remounting. The
restricted-access fixture in `src/api/IntelGpuDataContext.test.tsx` simulates a denied
pod list, a namespace subset and two clusters with identical names for different nodes.
Run it with `pnpm test src/api/IntelGpuDataContext.test.tsx src/test/TableRefresh.test.tsx`.
Host navigation and real API permissions still need the browser checks below.

## Before publishing

1. Use a disposable profile of Headlamp 0.33 and one of the current release with a test
   cluster. Inspect the archive with `tar -tzf intel-gpu-<version>.tar.gz` and check its
   SHA-256. Extract its top-level directory into an empty temporary directory. Open the
   Headlamp plugin folder from the desktop app and copy the extracted directory into it.
   The folder must contain `main.js`, `package.json` and `locales/es/translation.json`.
   Restart Headlamp. For an in-cluster test instance, mount that directory read-only
   under its configured static plugins directory, separate from plugin manager storage.
   Enable only one copy. Remove the test mount before switching to the catalog package.
2. In Settings → Plugins record the host version, intel-gpu version, load status and
   archive checksum. Stop if the displayed version differs. Open the settings, try
   port 65536, correct it with a namespace and service, then remove the namespace.
   Save must be disabled, enabled, then disabled. Cancel, reopen, and verify the original
   values. On a disposable profile also save a valid target and reset it with blank fields.
3. Open Overview, Device Plugins, GPU Nodes, GPU Pods and Metrics. Check each total
   against the synthetic fixture. Follow a DaemonSet, Node and Pod link and verify
   their cluster. Check both native detail panels. At 980 px verify the Intel GPU
   column follows Ready. Switch between two clusters with matching node names.
4. Keep the Pods view open while a test workload changes readiness or finishes.
   Check the table and filters after the next 30-second poll without reloading.
   Refresh Metrics and confirm Last Fetched advances. Confirm that a failed optional
   query preserves power and a duplicate scrape does not double the count.
5. Repeat with a profile restricted to one namespace and a profile unable to list
   pods. Nodes and CRs must remain readable. Check for a warning and no cluster-wide
   free count. With no service proxy access, Metrics should explain the permission.
   Check English fallback and, on a supported host, Spanish labels and controls.
6. Record results and skipped cases privately. After publication, verify the package
   version, digest and loaded plugin again before removing any test fixtures.

## Public examples

Create images only from synthetic data, such as the fixtures in `src/test`. Never
attach a live cluster capture, log, manifest or browser trace. Check the full frame
including navigation, account menus, tooltips, timestamps, URLs and bookmarks.
Use fictional node and workload names and reserved example domains. Export opaque
PNG images without metadata. Review the final pixels, then update the SHA-256 list
in `scripts/validate-artifacthub.mjs` and run the validator **before pushing**.
CI checks the image hashes, PNG chunks, README and listing references and common
private address or token patterns. Manual review is still required for identifiers
that look like ordinary words.
