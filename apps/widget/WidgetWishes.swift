import Foundation

/// A wish the widget writes when the reader taps its heart: the Entry,
/// whether they want it among the Favorites, and the instant, in ISO 8601.
/// The widget writes wishes, never the reader's state; the app applies them
/// (the contracts' `WidgetWishSchema`).
struct WidgetWish: Codable, Hashable {
  let entryId: String
  let favorite: Bool
  let at: String
}

/// The wishes file in the App Group, which the widget only appends to. The
/// app moves it to `takenFileName` before it applies it, so a wish written
/// meanwhile lands in a new file; until the taken one is applied and gone,
/// the widget reads both. Only Foundation, so its tests run without WidgetKit.
enum WidgetWishes {
  static let fileName = "widget-wishes.json"
  static let takenFileName = "widget-wishes.taken.json"

  /// The wishes of a file's contents: a missing file, no JSON or no list
  /// reads as none, and a broken wish is dropped, so a bad file never stops the widget.
  static func decode(_ data: Data?) -> [WidgetWish] {
    guard let data, let items = try? JSONDecoder().decode([Lossy].self, from: data) else {
      return []
    }
    return items.compactMap(\.wish)
  }

  /// The file's contents with `wish` appended; a broken file starts over with it.
  static func appending(_ wish: WidgetWish, to data: Data?) -> Data {
    let wishes = decode(data) + [wish]
    // Encoding plain strings and booleans does not fail.
    return (try? JSONEncoder().encode(wishes)) ?? Data("[]".utf8)
  }

  /// Whether each Entry is wished among the Favorites: the latest wish for it
  /// wins, and of two at one instant the one written later.
  static func latest(_ wishes: [WidgetWish]) -> [String: Bool] {
    var latest: [String: (at: Date, favorite: Bool)] = [:]
    for wish in wishes {
      guard let at = WidgetClock.instant(wish.at) else { continue }
      if let known = latest[wish.entryId], known.at > at { continue }
      latest[wish.entryId] = (at, wish.favorite)
    }
    return latest.mapValues(\.favorite)
  }

  /// Whether the heart of `entryId` is filled: as its latest wish says, or,
  /// with none, whether the snapshot's Favorites hold it.
  static func isFavorite(_ entryId: String, favorites: Set<String>, wishes: [String: Bool]) -> Bool
  {
    wishes[entryId] ?? favorites.contains(entryId)
  }

  /// The wishes in `container`: the taken file's, then the new one's.
  static func read(in container: URL) -> [WidgetWish] {
    [takenFileName, fileName].flatMap {
      decode(try? Data(contentsOf: container.appendingPathComponent($0)))
    }
  }

  /// Appends `wish` to the wishes file in `container`, replacing the file whole.
  static func append(_ wish: WidgetWish, in container: URL) throws {
    let url = container.appendingPathComponent(fileName)
    try appending(wish, to: try? Data(contentsOf: url)).write(to: url, options: .atomic)
  }

  /// One item of the file, which decodes as no wish when it is broken.
  private struct Lossy: Decodable {
    let wish: WidgetWish?

    init(from decoder: Decoder) throws {
      let wish = try? WidgetWish(from: decoder)
      self.wish =
        wish.flatMap { !$0.entryId.isEmpty && WidgetClock.instant($0.at) != nil ? $0 : nil }
    }
  }
}
