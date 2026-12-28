import Foundation

/// The Widget Snapshot the app writes into the App Group: the
/// parts this widget reads. The contracts' `WidgetSnapshotSchema` is the
/// source of truth; the Core decided every Entry and its text already.
struct WidgetSnapshot: Decodable {
  /// The format this widget reads; a snapshot of another format is not read.
  static let readableFormat = 1

  let format: Int
  /// The Edition the app wrote it in; the widget reads only its own Edition's.
  let editionId: String
  /// Whether the reader finished the onboarding; until then the widget invites them to open the app.
  let onboardingFinished: Bool
  let entries: [WidgetEntry]
  /// Усі слова: the ids of every Eligible Entry.
  let allEntries: [String]
  /// Улюблене: the ids of the Favorites that are Eligible Entries, newest first.
  let favorites: [String]
  /// The Collections, newest first, empty ones included.
  let collections: [WidgetCollection]
  /// The key the widget's links to an Entry carry, so the app opens only
  /// those as the widget's; the Edition's example has none.
  let linkKey: String?
  /// The local date, as `yyyy-MM-dd`, on which the Word of the Day was last
  /// Seen, for the medium widget's sleeping Mascot; none before the first or
  /// when the Edition has no Word of the Day.
  let wordOfTheDaySeenOn: String?
  /// The Streak, which the round lock-screen widget draws under the SLOVO mark.
  let streak: WidgetStreak?
  /// Today's Daily Goal, which the Daily Goal widget draws as a ring.
  let dailyGoal: WidgetDailyGoal?
  /// Present while the lock-screen widget is on.
  let lockScreenWidget: Bool?
  /// Present while the widget's buttons are on: the sound, the heart and the share button.
  let buttons: Bool?
  /// Category mode: each Word Category with a drawn Eligible Word, in the
  /// Edition's order; none while Category mode is off, when the widget shows
  /// Усі слова at today's cadence.
  let categories: [WidgetCategory]?
  /// The Widget Quiz's stock of questions, asked one after another; none while it is off.
  let quiz: [WidgetQuizQuestion]?
  /// The Pinned Word, which every home-screen widget but the quiz shows until `until`.
  let pinned: WidgetPin?

  /// The Entries of `ids`, in that order.
  func entries(_ ids: [String]) -> [WidgetEntry] {
    let byId = Dictionary(entries.map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
    return ids.compactMap { byId[$0] }
  }

  /// The Collection with `id`, or nil once it was deleted.
  func collection(_ id: String) -> WidgetCollection? {
    collections.first { $0.id == id }
  }

  /// The Word Category with `id`, or nil while Category mode is off, before
  /// one is chosen, or once the snapshot holds it no more: the widget then
  /// shows Усі слова.
  func category(_ id: String?) -> WidgetCategory? {
    guard let id else { return nil }
    return categories?.first { $0.id == id }
  }

  /// The Entries whose heart is filled: the Favorites, and the Pinned Word when it is one outside the Mix.
  var filledHearts: Set<String> {
    guard let pinned, pinned.favorite == true else { return Set(favorites) }
    return Set(favorites + [pinned.entryId])
  }

  /// The Pinned Word and the instant it stops showing, while it shows at
  /// `date`; nil without one, once `until` has passed, or when its Entry is
  /// not among the entries.
  func pinnedEntry(at date: Date) -> (entry: WidgetEntry, until: Date)? {
    guard
      let pinned, let until = WidgetClock.instant(pinned.until), date < until,
      let entry = entries([pinned.entryId]).first
    else { return nil }
    return (entry, until)
  }
}

/// A Word Category as Category mode shows it.
struct WidgetCategory: Decodable, Hashable {
  let id: String
  /// Its name in the Edition, which the overline and the picker show.
  let name: String
  /// Its Eligible Words drawn for the widget; never empty.
  let entryIds: [String]
}

/// One question of the Widget Quiz, which the Core decided.
struct WidgetQuizQuestion: Decodable, Hashable {
  /// The Word's Short Definition, or its primary Definition without one.
  let definition: String
  /// The Word and 3 Distractor Lemmas, shuffled, with their Stress.
  let options: [String]
  /// Which of the options is the Word.
  let answer: Int
  /// The options as VoiceOver reads them, with no Stress mark.
  let voiceOver: [String]
  /// The Word the question asks.
  let entryId: String
}

/// The Pinned Word: its Entry and the instant, in ISO 8601, it stops showing.
struct WidgetPin: Decodable, Hashable {
  let entryId: String
  let until: String
  /// Whether it is a Favorite: the snapshot's Favorites leave out one outside the Mix.
  let favorite: Bool?
}

/// The ISO 8601 instants the snapshot and the wishes carry.
enum WidgetClock {
  /// The instant of an ISO 8601 text, with or without fractions of a second.
  static func instant(_ text: String) -> Date? {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    if let date = formatter.date(from: text) { return date }
    formatter.formatOptions = [.withInternetDateTime]
    return formatter.date(from: text)
  }

  /// `date` in UTC as the contracts' `z.iso.datetime()` reads it: `2026-12-25T19:11:01.123Z`.
  static func text(_ date: Date) -> String {
    let formatter = ISO8601DateFormatter()
    formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
    return formatter.string(from: date)
  }
}

/// An Entry as the widget shows it, its text ready to draw.
struct WidgetEntry: Decodable, Hashable {
  let id: String
  /// A Word's Lemma with its Stress marks, or a Correction's main standard equivalent.
  let headline: String
  /// A Word's primary Definition, or the non-standard form a Correction replaces.
  let secondLine: String
  /// The headline, then the second line, as VoiceOver reads them: whole words,
  /// with no Stress mark, since the voices break a word at the mark.
  let voiceOver: String
  /// A Word's first example, which the large widget shows; none for another kind.
  let example: String?

  /// Whether it is one of the reader's Own Words, by its id as the Core makes
  /// it: no Entry, so there is nothing to listen to, add to Favorites or share.
  var isOwnWord: Bool { id.hasPrefix("own-") }
}

/// Today's Daily Goal as the Core derived it on its local date `on`.
struct WidgetDailyGoal: Decodable, Hashable {
  let on: String
  /// The Words Seen on `on`.
  let seen: Int
  /// The goal in Words, which carries over to the next days.
  let goal: Int
}

/// A Collection as its Widget Mode shows it.
struct WidgetCollection: Decodable {
  let id: String
  /// The name the reader gave it.
  let name: String
  /// Its Eligible Entries, newest first; may be empty.
  let entryIds: [String]
}
