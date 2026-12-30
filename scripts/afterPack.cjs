// Ad-hoc code-sign the macOS app after packing. Apple Silicon refuses to run
// an unsigned binary ("… is damaged … move it to the Trash"). Real signing +
// notarization needs a paid Apple Developer account; ad-hoc signing at least
// makes the app launchable — after download you clear quarantine with
// `xattr -cr <app>` or right-click → Open. No-op on non-macOS builds.
const { execFileSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

// Files the sandboxed build never loads (main.js imports net.mjs only when not
// in event mode, and net.mjs is lan.mjs's only importer). lan.mjs holds the
// LAN encryption, so dropping it is what makes the no-encryption declaration
// true.
const MAS_DROP = ["overlay/net.mjs", "lib/lan.mjs"];

// Mac App Store build: adjust Info.plist before electron-builder signs it.
// electron-builder only applies mac.extendInfo, so the MAS-only keys go here.
// - ITSAppUsesNonExemptEncryption=false: this build has no encryption of its
//   own (lib/lan.mjs, the LAN encryption, is deleted from it above), so App Store
//   Connect needn't ask the export-compliance question on every upload.
// - No NSAppleEventsUsageDescription: the sandboxed build doesn't script
//   Terminal (no click-to-focus there).
function patchMasInfoPlist(context) {
  const appName = context.packager.appInfo.productFilename;
  const contents = path.join(context.appOutDir, `${appName}.app`, "Contents");
  for (const rel of MAS_DROP) {
    const f = path.join(contents, "Resources", "app", ...rel.split("/"));
    // Missing means the package layout changed; fail loudly rather than ship a
    // build whose encryption declaration we haven't checked.
    if (!fs.existsSync(f)) throw new Error(`afterPack (mas): expected ${rel} in the package, not found at ${f}`);
    fs.rmSync(f);
    if (fs.existsSync(f)) throw new Error(`afterPack (mas): could not remove ${f}`);
    console.log(`  • MAS: removed ${rel}`);
  }
  const plist = path.join(contents, "Info.plist");
  execFileSync("plutil", ["-replace", "ITSAppUsesNonExemptEncryption", "-bool", "NO", plist], { stdio: "inherit" });
  try {
    execFileSync("plutil", ["-remove", "NSAppleEventsUsageDescription", plist], { stdio: "ignore" });
  } catch {
    /* key not present — fine */
  }
  console.log("  • MAS Info.plist: ITSAppUsesNonExemptEncryption=NO, no Apple Events string");
}

module.exports = async function afterPack(context) {
  if (context.electronPlatformName === "mas") return patchMasInfoPlist(context);
  if (context.electronPlatformName !== "darwin") return;
  // When a real Developer ID cert is supplied (CSC_LINK, set by the build-store
  // workflow), electron-builder signs and notarizes the app properly. Re-signing
  // ad-hoc here would invalidate that signature, so skip the fallback.
  if (process.env.CSC_LINK || process.env.CSC_IDENTITY_AUTO_DISCOVERY === "true") {
    console.log("  • real signing in effect — skipping ad-hoc sign");
    return;
  }
  const appName = context.packager.appInfo.productFilename;
  const appPath = path.join(context.appOutDir, `${appName}.app`);
  console.log(`  • ad-hoc signing ${appPath}`);
  // --deep signs nested helpers/frameworks; "-" is the ad-hoc identity.
  execFileSync("codesign", ["--force", "--deep", "--sign", "-", appPath], {
    stdio: "inherit",
  });
};
