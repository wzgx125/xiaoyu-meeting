# 小宇会议

Android app built with Capacitor. The current MVP creates and joins Jitsi Meet rooms using a shareable room link.

## Build

GitHub Actions builds a debug APK on pushes to `main` and on manual workflow dispatch. Find the APK in Actions artifacts or the GitHub Release after a successful build.

## Important limitations

- This MVP uses the public Jitsi Meet service; it does not yet include private company accounts, administrator-managed user accounts, a private meeting server, or a guaranteed five-person capacity.
- Screen sharing depends on Android/browser support and meeting-service permissions.
- The APK is a debug build, not a Play Store production-signed release.
