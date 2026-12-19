# Wayfinch addresses

The app and the apex redirect have separate configurations. The main Worker continues to answer on its original workers.dev host. The short-link Worker has no data bindings. It handles the bare domain only. Keep the existing www website and all mail records in place.

## Activation order

1. Before approving the app deployment, inspect the zone for existing DNS records or routes at app.wayfinch.app and confirm that the deployment account can create the [custom domain](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). The main configuration keeps [workers.dev](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/) enabled. Use the existing approval workflow.
2. With the reviewed build, run `node tools/address/check.mjs dist/build.json`. Both app addresses must serve that build. Check the original installation before and after the address change. The new origin has a separate browser store. Export under You → Data on the original device, include the library, keep the file private and check the import preview. Keep the old site available. Prepare offline content again.
3. Only after both hosts have passed, the owner can activate the short-link Worker with the configuration in this folder and separately publish the matching www site. The site includes [temporary redirects](https://developers.cloudflare.com/workers/static-assets/redirects/) for /app and /app/. Run `node tools/address/check.mjs dist/build.json --links`. Check the [Android association](https://developer.chrome.com/docs/android/trusted-web-activity/multi-origin) and the Play signing certificate before switching Android users.
4. To pause the change, point new links back to the original app and keep both app hosts available for file transfer. Switching a link cannot move local data. Do not remove either host during migration.

The address checker only reads public files. It cannot verify a signing key in Play Console or a phone's installed browser state.
