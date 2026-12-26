import Foundation

/// What one widget shows in its Widget Mode: the mode's overline over its
/// Entries or, with none to show, the line of its empty or broken state.
/// The text is the Edition's, from the extension's string table.
struct ModeContent {
  let overline: String
  /// The Entries the mode shows, in the snapshot's order.
  let entries: [WidgetEntry]
  /// The line of the empty or broken state, when the mode has no Entry to show.
  let emptyState: String?
  /// The snapshot's key for the widget's links to an Entry.
  let linkKey: String?
  /// The local date on which the Word of the Day was last Seen, for the sleeping Mascot.
  let wordOfTheDaySeenOn: String?
  let streak: WidgetStreak?
  let lockScreenWidget: Bool
  /// Whether the mode is Усі слова, whose medium widget sleeps once the Word of the Day is Seen.
  let allEntries: Bool
  /// Whether the widget draws its sound, heart and share buttons.
  let buttons: Bool
  /// How long each Entry stays: the widget's «Нове слово» while Category
  /// mode is on, five minutes otherwise.
  let cadence: WidgetCadence
  /// What the day's shuffle follows besides the day: the mode and its Collection or Category.
  let shuffleKey: String
  /// The Pinned Word, shown on the home screen until its instant.
  let pinned: (entry: WidgetEntry, until: Date)?
  private let favorites: Set<String>
  private let wishes: [String: Bool]

  init(of snapshot: WidgetSnapshot?, _ configuration: ChooseMode, wishes: [WidgetWish], at date: Date)
  {
    self.init(
      of: snapshot, mode: configuration.mode, collectionId: configuration.collection?.id,
      categoryId: configuration.category?.id, frequency: configuration.frequency.cadence,
      wishes: wishes, at: date)
  }

  init(
    of snapshot: WidgetSnapshot?, mode: ModeChoice, collectionId: String?, categoryId: String?,
    frequency: WidgetCadence, wishes: [WidgetWish], at date: Date
  ) {
    let ids: [String]
    let empty: String
    linkKey = snapshot?.linkKey
    wordOfTheDaySeenOn = snapshot?.wordOfTheDaySeenOn
    streak = snapshot?.streak
    lockScreenWidget = snapshot?.lockScreenWidget ?? false
    buttons = snapshot?.buttons ?? false
    // Category mode and «Нове слово» come together; while it is off, today's cadence.
    cadence = snapshot?.categories == nil ? .fiveMinutes : frequency
    favorites = Set(snapshot?.favorites ?? [])
    self.wishes = WidgetWishes.latest(wishes)
    let category = mode == .category ? snapshot?.category(categoryId) : nil
    // A Category the snapshot holds no more, or Category mode off: Усі слова.
    allEntries = mode == .allEntries || (mode == .category && category == nil)
    switch mode {
    case .allEntries:
      overline = Self.text("allEntries")
      // Every Entry hidden or out of the Mix: the app is where to change that.
      (ids, empty) = (snapshot?.allEntries ?? [], "openApp")
      shuffleKey = mode.rawValue
    case .favorites:
      overline = Self.text("favorites")
      (ids, empty) = (snapshot?.favorites ?? [], "noFavorites")
      shuffleKey = mode.rawValue
    case .collection:
      if let collection = collectionId.flatMap({ snapshot?.collection($0) }) {
        overline = Self.text("collection").replacingOccurrences(of: "{name}", with: collection.name)
        (ids, empty) = (collection.entryIds, "emptyCollection")
      } else {
        overline = Self.text("modeCollection")
        (ids, empty) = ([], collectionId == nil ? "noCollection" : "deletedCollection")
      }
      shuffleKey = "\(mode.rawValue)|\(collectionId ?? "")"
    case .category:
      if let category {
        overline = Self.text("category").replacingOccurrences(of: "{name}", with: category.name)
        (ids, empty) = (category.entryIds, "openApp")
        shuffleKey = "\(mode.rawValue)|\(category.id)"
      } else {
        overline = Self.text("allEntries")
        (ids, empty) = (snapshot?.allEntries ?? [], "openApp")
        shuffleKey = ModeChoice.allEntries.rawValue
      }
    }

    guard let snapshot, snapshot.onboardingFinished else {
      entries = []
      emptyState = Self.text("openApp")
      pinned = nil
      return
    }
    entries = snapshot.entries(ids)
    emptyState = entries.isEmpty ? Self.text(empty) : nil
    pinned = snapshot.pinnedEntry(at: date)
  }

  /// Whether the heart of `entry` is filled: as the reader's latest wish says, or as the Favorites.
  func isFavorite(_ entry: WidgetEntry) -> Bool {
    WidgetWishes.isFavorite(entry.id, favorites: favorites, wishes: wishes)
  }

  static func text(_ key: String) -> String {
    NSLocalizedString(key, comment: "")
  }
}
