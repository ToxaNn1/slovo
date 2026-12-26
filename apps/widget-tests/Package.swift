// swift-tools-version: 6.0
// The widget target has no test target (the app's prebuild generates it), so
// its Foundation-only logic is linked here and tested with `swift test`.
import PackageDescription

let package = Package(
  name: "WidgetTests",
  // `Date` strides from macOS 13 on, so the tests run on a Mac too.
  platforms: [.macOS(.v13)],
  targets: [
    .target(name: "WidgetDay"),
    .testTarget(name: "WidgetDayTests", dependencies: ["WidgetDay"]),
    .testTarget(name: "WidgetPackageTests", dependencies: ["WidgetDay"]),
  ]
)
