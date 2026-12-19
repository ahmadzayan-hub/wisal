# Third-party notices

Direct dependencies and their licences. This is an inventory, not legal advice.
Node entries were read from the installed package metadata on 2026-12-18.
Android entries are the licences published by each project and have not been
re-verified against the exact resolved artifacts; transitive dependencies are
not listed.

## Open decision: libsignal (AGPL-3.0)

`android-wife-assistant` links `org.signal:libsignal-android` in every build
type, including release. libsignal is licensed AGPL-3.0-only. The repository
`LICENSE` reserves all rights. ADR-002 records that distributing a build that
contains libsignal requires offering that build's client source under
AGPL-compatible terms. This must be resolved by the owner, with legal advice,
before any Android build that includes libsignal is distributed.

## Android (`android-wife-assistant`)

| Dependency | Licence |
| --- | --- |
| org.signal:libsignal-android 0.86.5 | AGPL-3.0-only |
| AndroidX (Compose, Core, Activity, Lifecycle, WorkManager, Security Crypto) | Apache-2.0 |
| com.squareup.okhttp3:okhttp 4.12.0 | Apache-2.0 |
| org.jetbrains.kotlinx (serialization-json, coroutines) | Apache-2.0 |
| com.android.tools:desugar_jdk_libs | GPL-2.0 with Classpath exception |

## Node services

| Component | Dependency | Licence |
| --- | --- | --- |
| telegram-wife-assistant | telegraf 4.16.3 | MIT |
| telegram-wife-assistant, wisal-desktop, wisal-app | @anthropic-ai/sdk 1.22.0 | Apache-2.0 |
| wisal-app | react 19.3.1, react-dom 19.3.1 | MIT |
| wisal-app | @fontsource/noto-naskh-arabic 5.3.1 (خط Noto Naskh Arabic، يُحمَّل من نفس النطاق) | OFL-1.1 |
| wisal-app | @fontsource-variable/readex-pro 5.3.1 (خط Readex Pro للواجهة، الجزء العربي فقط، يُحمَّل من نفس النطاق) | OFL-1.1 |
| wisal-app (build only) | vite 7.3.8, @vitejs/plugin-react 5.2.0 | MIT |
| telegram-wife-assistant | node-cron 4.6.0 | ISC |
| telegram-wife-assistant | dotenv 16.6.1 | BSD-2-Clause |
| wisal-direct-relay | pg 8.23.1 | MIT |
| wisal-desktop (build and runtime shell) | electron 45.8.2 | MIT |
| wisal-desktop (build only) | electron-builder 26.18.0 | MIT |

`wisal-cloud-api` and `wisal-web` have no third-party runtime dependencies.
