# Changelog

## [1.3.0](https://github.com/jacksonkr/multi-claude-hud/compare/v1.2.0...v1.3.0) (2027-01-01)


### Features

* add a Buy Me a Coffee link to the tray, settings and README ([3f854b9](https://github.com/jacksonkr/multi-claude-hud/commit/3f854b9802c2b2104c7be2830d04cc4d07c3e4f2))
* add a Report tab with time-in-state per terminal over 1h to a year ([c5b7029](https://github.com/jacksonkr/multi-claude-hud/commit/c5b70294d797670ef3ed2dac3cc45173b71e36c7))
* blink a terminal's light twice before showing its new status ([ed71a0e](https://github.com/jacksonkr/multi-claude-hud/commit/ed71a0e59101baa1098ebb80a18cc3e2f8cd011e))
* carry the local session pid through scan to the overlay ([bb0d562](https://github.com/jacksonkr/multi-claude-hud/commit/bb0d562e52b490f863cffd1889794dba91074119))
* click a local terminal's HUD chip to focus its window ([94d5992](https://github.com/jacksonkr/multi-claude-hud/commit/94d599201382319ab4c0d283b6504eb34cd29eb5))
* fade the title of parked background jobs to 60% ([bd4d99e](https://github.com/jacksonkr/multi-claude-hud/commit/bd4d99e90e88864f5c3ce942ebe3dd86d07e3cd6))
* freeze the state timer during the blink, reset to 0s on reveal ([841b230](https://github.com/jacksonkr/multi-claude-hud/commit/841b2300942e08857d359bf9829b5554987006c4))
* louder chime with two-note event cues ([faa09fe](https://github.com/jacksonkr/multi-claude-hud/commit/faa09feaa3620e7b9b74650d6fe1990f44cc4e14))
* make status blink a hard 250ms on/off, twice ([d18d3c9](https://github.com/jacksonkr/multi-claude-hud/commit/d18d3c940139b5f6d8dbb64f13e4ad1928df2904))
* sandbox-safe event mode and onboarding for the macOS App Store build ([9e77b91](https://github.com/jacksonkr/multi-claude-hud/commit/9e77b91e09d3d09132ccc9783852d6735d90e40e))
* show a current-state timer on every status light ([528de95](https://github.com/jacksonkr/multi-claude-hud/commit/528de956f7020bc9fa5d919dcc67837aaa0f2f5e))
* show a parked session's background fork as a half-size chip under its parent ([8604083](https://github.com/jacksonkr/multi-claude-hud/commit/8604083f62a756025ddce79cff25c75319c13931))


### Bug Fixes

* **build:** ship hook-report.js in the packaged app so store-build hooks can run it ([543019f](https://github.com/jacksonkr/multi-claude-hud/commit/543019fc0b06ea9bc0f7566fe71e133d4e33a681))
* **ci:** never publish from the store build; it uploads artifacts instead ([730c479](https://github.com/jacksonkr/multi-claude-hud/commit/730c4792b261a4beed7f83aa6acd7b7c1e8448ae))
* don't count Claude's ripgrep search server as a background task ([6cbc3e2](https://github.com/jacksonkr/multi-claude-hud/commit/6cbc3e27aef4465f7efc1b833fcdc39456838b7e))
* find terminals that run under a separate Claude config dir (CLAUDE_CONFIG_DIR) ([0d36017](https://github.com/jacksonkr/multi-claude-hud/commit/0d3601706ddff94caf40db038e998d9b9c7a790a))
* keep the report's "bg job" tag whole and update the Settings help text ([3a5cdaf](https://github.com/jacksonkr/multi-claude-hud/commit/3a5cdafa5360b68b8e2f82608bdf0e17d334a15e))
* **mas:** delete the LAN engine in afterPack instead of a mas files list ([f934af0](https://github.com/jacksonkr/multi-claude-hud/commit/f934af0f4c025a36641a41d90005faf8526b6546))
* **mas:** drop Terminal scripting from the sandboxed build and declare no custom encryption ([0095569](https://github.com/jacksonkr/multi-claude-hud/commit/0095569e0425255c6717fae81b89e4410edd0e4d))
* **mas:** leave the LAN encryption code out of the store build and set its plist keys there only ([2a9508d](https://github.com/jacksonkr/multi-claude-hud/commit/2a9508dc1f39794e5df848e89890f6762bb8844e))
* timestamped hook backups and drop the onboarding restart instruction ([188f335](https://github.com/jacksonkr/multi-claude-hud/commit/188f33563b4dfe32b55c1d8f3efcc0a79a736d49))
* treat a session that parked its work to a background job as idle, not working ([9f475c7](https://github.com/jacksonkr/multi-claude-hud/commit/9f475c73e54df5ac00ca50cb04e9957281dfe45e))

## [1.2.0](https://github.com/jacksonkr/multi-claude-hud/compare/v1.1.1...v1.2.0) (2026-10-04)


### Features

* add a Restart option to the tray menu ([6f847a6](https://github.com/jacksonkr/multi-claude-hud/commit/6f847a6ebb8cea2602b61288a14ccb7d1e5e0534))
* LAN sharing mode enum (off / send / receive / all) ([590db20](https://github.com/jacksonkr/multi-claude-hud/commit/590db20adef9682e311274517f208822473c77a1))

## [1.1.1](https://github.com/jacksonkr/multi-claude-hud/compare/v1.1.0...v1.1.1) (2026-09-29)


### Bug Fixes

* idle counter ignores background shells, tracks only Claude's turn ([4b1c793](https://github.com/jacksonkr/multi-claude-hud/commit/4b1c79301a20543b568d1b31ab2ed65ad40231c4))
* pan a too-tall list under the cursor instead of clipping it ([b722504](https://github.com/jacksonkr/multi-claude-hud/commit/b722504489d33310f56b07261eccdb3c298bc47b))

## [1.1.0](https://github.com/jacksonkr/multi-claude-hud/compare/v1.0.1...v1.1.0) (2026-07-16)


### Features

* circle alignment setting (left/center/right), independent of placement ([2281b0f](https://github.com/jacksonkr/multi-claude-hud/commit/2281b0fd48d6d205fb26ab2057caf8d72d91fcf3))
* independent horizontal + vertical overlay placement (3×3) ([aeb8a48](https://github.com/jacksonkr/multi-claude-hud/commit/aeb8a48e72663036017c616d58f47ba74121e255))
* sort direction (ascending/descending) for the terminal sort ([d6dfaca](https://github.com/jacksonkr/multi-claude-hud/commit/d6dfaca7bd1da28f92d406837063ca198cc8ad48))


### Bug Fixes

* **macos:** show the overlay + tray on macOS (focusable panel, tray fallback) ([dce4319](https://github.com/jacksonkr/multi-claude-hud/commit/dce4319fb0fdf54a4249eaf7d41df30d5448793f))
* sort favorites like everything else, with an opt-in manual order ([8475682](https://github.com/jacksonkr/multi-claude-hud/commit/84756826c42059a25c19d3de08d95b0eb4e8ce9a))

## [1.0.1](https://github.com/jacksonkr/multi-claude-hud/compare/v1.0.0...v1.0.1) (2026-07-04)


### Bug Fixes

* **ci:** ad-hoc sign the macOS app so Apple Silicon can run it ([0cfe9bf](https://github.com/jacksonkr/multi-claude-hud/commit/0cfe9bfad971c4d3974f95924670dbab1a95696a))
* **ci:** publish installers into the existing release (releaseType: release) ([f215fd6](https://github.com/jacksonkr/multi-claude-hud/commit/f215fd6effd022dbd9a24e5c537dc4739d7579e4))
* keep the overlay above other always-on-top windows (e.g. 1Password) ([899881b](https://github.com/jacksonkr/multi-claude-hud/commit/899881b99adcd8c8f2a23a95dce01e31a4cde53c))

## 1.0.0 (2026-07-03)


### Features

* add alert sound volume control (0–200%, default 100%) ([7fd94f4](https://github.com/jacksonkr/multi-claude-hud/commit/7fd94f4dc7a6bd3c2aa7c9d4ac4892c93766b3c9))
* correct split-light colors, add subprocess timer, settings guide ([133c1d0](https://github.com/jacksonkr/multi-claude-hud/commit/133c1d0d01e0b33fbf40d86feba5cf29833775f0))
* favorites section + drag-to-reorder in the Settings terminal list ([b381c2b](https://github.com/jacksonkr/multi-claude-hud/commit/b381c2bdc316ac9b96bf39b56ccd050e094de40d))
* group "watched" terminals, add per-terminal hide, red/green done+shell ([bc78821](https://github.com/jacksonkr/multi-claude-hud/commit/bc7882188502991657a4e227f950ea00a518d7af))
* initial Multi-Claude HUD ([e1b7609](https://github.com/jacksonkr/multi-claude-hud/commit/e1b7609b81b92154ec983217a019fdeac7c01d82))
* make the sort-terminals setting a dropdown instead of radios ([cf88952](https://github.com/jacksonkr/multi-claude-hud/commit/cf88952aec036795c77d1ac2ef89fd2b7ffdbe9a))
* only flicker the time badge when its unit changes (s→m→h→d…) ([0588fc2](https://github.com/jacksonkr/multi-claude-hud/commit/0588fc2f06757493012e0216d55f193be80b785f))
* only treat long-running (&gt;15s) child processes as a background task ([20cad31](https://github.com/jacksonkr/multi-claude-hud/commit/20cad31836a64ef940a71eebf1d64ad857253ac0))
* reserve yellow for terminals waiting on your answer ([3d54952](https://github.com/jacksonkr/multi-claude-hud/commit/3d5495234bc4b6ca8b777f4a4c530508b6a7fb0b))
* split green/yellow light when finished with an attached working shell ([6df2b52](https://github.com/jacksonkr/multi-claude-hud/commit/6df2b5286ddf7bfac6c694e64b5ef975187587aa))
* working sessions stay green even with a running monitor (no split, no timer) ([dc0f2ce](https://github.com/jacksonkr/multi-claude-hud/commit/dc0f2ce05be095478ac133c616171259942eb76d))


### Bug Fixes

* don't count MCP servers as an attached subprocess ([3425d42](https://github.com/jacksonkr/multi-claude-hud/commit/3425d428fab12d25e9fa93cdbef7175e4578f3f2))
* keep the overlay as a background window (no taskbar / Alt-Tab / focus steal) ([a243c8a](https://github.com/jacksonkr/multi-claude-hud/commit/a243c8a51296b51ffbb81b0af6a26478ce5245ad))
* run tests via an explicit file list for Node 18/20 compatibility ([a93d698](https://github.com/jacksonkr/multi-claude-hud/commit/a93d6981c6decc27d7c34f9c10bd05a40dfe7672))
