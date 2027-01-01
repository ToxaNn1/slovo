# Android checks

Each `*.yaml` flow here runs in `.github/workflows/android.yml` after `launch.yaml`, on the smallest and the largest phone, in the light and the dark Theme. It starts where `launch.yaml` ends (the Feed) and needs `appId: app.slovo.uk`. Its `takeScreenshot` files land in the run's artifact under `maestro-<phone>-<theme>-<flow>/`, and the screen it ends on under `screenshots/<phone>-<theme>-<flow>.png`.

One file per ticket of the Android spec (#2834), named after it (`2838-settings.yaml`); `sheets-fonts-chips.yaml` looks at what iOS 1.1.0 brought and runs last but for `widget.yaml`, which places the Word widget (#2834) on the home screen. The app pass (#2846) takes them over.
