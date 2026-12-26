# Offline access

Open [Line 3 ASP Simulator](https://l3-asp-hub.pages.dev/#simulator) online in a regular browser window on each device. Check the cloud in the top left. **Offline Ready** confirms that the current app files and a complete copy of both libraries are stored in this browser profile. Bookmark the same address. No installation is required.

During an outage, open the bookmark in the same browser profile. Check **Last synced** in Riyadh time before using a preview. A local copy can be out of date. The simulator can open saved entries, suggest ASPs, animate movements and export looping GIFs, including new unsaved scenarios. Account access, changes to shared records and live collaboration require a connection. Offline actions are never queued for publication.

When connectivity returns, the active tab checks for a complete library automatically. Use **Sync now** or **Retry connection** to check immediately. If the browser removes site data or the user clears it, repeat the online preparation. Private windows are unsuitable for a retained copy.

## Release check

Build with Vite and deploy the entire output including the generated sw.js, the manifest and the reference files. The readiness indicator checks the version in index.html against the active worker and its cached public assets. API responses and credentials stay out of this cache. IndexedDB holds one validated snapshot of the public scenarios. An interrupted sync leaves the previous complete snapshot intact.

1. In a fresh profile, check for **Offline Ready** and compare both counts with the online libraries.
2. Close the browser, disable access to the site, reopen the bookmark and check the sync time and both counts.
3. Select a known trigger and open an entry. Also build a new unsaved scenario. Download Compact GIF and Full Line GIF. Check that both files are animated GIFs and loop continuously. Verify that sign-in and shared changes are unavailable.
4. Restore connectivity and check that **Offline Ready** returns.
