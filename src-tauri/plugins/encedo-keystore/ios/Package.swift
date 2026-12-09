// swift-tools-version:5.3
import PackageDescription

let package = Package(
    name: "tauri-plugin-encedo-keystore",
    platforms: [.iOS(.v13)],
    products: [
        .library(name: "tauri-plugin-encedo-keystore", type: .static, targets: ["tauri-plugin-encedo-keystore"])
    ],
    dependencies: [
        .package(name: "Tauri", path: "../.tauri/tauri-api")
    ],
    targets: [
        // The target is named as the package: on Xcode 27, SwiftPM makes @_cdecl
        // exports of a static product local, and swift-rs promotes them back only
        // in the object file named after the package (init_plugin_* otherwise
        // fails to link in a release build). The folder keeps its old name.
        .target(
            name: "tauri-plugin-encedo-keystore",
            dependencies: [.byName(name: "Tauri")],
            path: "Sources/EncedoKeystorePlugin")
    ]
)
