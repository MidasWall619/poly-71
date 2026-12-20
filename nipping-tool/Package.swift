// swift-tools-version:6.0
import PackageDescription

let package = Package(
    name: "NippingTool",
    platforms: [.macOS(.v15)],
    targets: [
        .executableTarget(
            name: "NippingTool",
            path: "Sources/NippingTool"
        )
    ],
    swiftLanguageModes: [.v5]
)
