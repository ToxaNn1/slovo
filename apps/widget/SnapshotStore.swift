import Foundation

/// Where the widget finds the Widget Snapshot. It only reads.
enum SnapshotStore {
  /// The file the app renames each new snapshot over.
  static let fileName = "widget-snapshot.json"
  /// The file the app writes a new snapshot into first. The rename takes the
  /// old file away before it puts the new one in, so for that moment the new
  /// snapshot is here, whole.
  static let stagedFileName = "widget-snapshot.staged.json"

  /// The snapshot the app wrote last, or nil before the app has written one
  /// in the widget's Edition.
  /// The file is read again after the staged one, as the rename may finish
  /// between the first two reads.
  static func latest() -> WidgetSnapshot? {
    guard let container else { return nil }
    for name in [fileName, stagedFileName, fileName] {
      if let snapshot = decode(container.appendingPathComponent(name)) {
        // Another Edition's snapshot, left from before a switch, shows as no snapshot yet.
        return snapshot.editionId == EditionInfo.editionId ? snapshot : nil
      }
    }
    return nil
  }

  /// The App Group's folder, which also holds the widget's wishes and the Widget Quiz's place.
  static var container: URL? {
    EditionInfo.appGroup.flatMap {
      FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: $0)
    }
  }

  /// The Edition's example snapshot, bundled with the widget for the gallery.
  static func example() -> WidgetSnapshot? {
    Bundle.main.url(forResource: "widget-snapshot.example", withExtension: "json").flatMap(decode)
  }

  private static func decode(_ url: URL) -> WidgetSnapshot? {
    guard
      let data = try? Data(contentsOf: url),
      let snapshot = try? JSONDecoder().decode(WidgetSnapshot.self, from: data),
      snapshot.format == WidgetSnapshot.readableFormat
    else { return nil }
    return snapshot
  }
}
