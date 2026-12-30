import WidgetKit

/// One moment of the widget: its Widget Mode's overline, or «МОЄ СЛОВО» for an
/// Own Word of Усі слова, over the Entry it shows from `date` or, with none,
/// the mode's empty or broken state.
struct EntryMoment: TimelineEntry {
  let date: Date
  let overline: String
  /// The mode's Entry, which the lock screen shows.
  let entry: WidgetEntry?
  /// The Pinned Word while it shows, which the home screen shows over the mode's Entry.
  let pinnedEntry: WidgetEntry?
  /// The line of the mode's empty or broken state, when it has no Entry.
  let emptyState: String?
  /// The snapshot's key, which the link to the Entry carries.
  let linkKey: String?
  /// Whether the Word of the Day was Seen on this moment's local date: the Mascot sleeps.
  let wordOfTheDaySeen: Bool
  /// The Streak of the moment's day, which the flame shows: on the next day the
  /// one the Core says it keeps, and none after that.
  let streak: Int?
  let lockScreenWidget: Bool
  /// Whether the mode is Усі слова, whose medium widget sleeps once the Word of the Day is Seen.
  let allEntries: Bool
  /// Whether the medium and the large widget draw the sound, heart and share buttons.
  let buttons: Bool
  /// Whether the heart of the Entry the home screen shows is filled.
  let favorite: Bool
  /// The widget's «Тло».
  let background: BackgroundChoice

  /// The Entry the home screen shows: the Pinned Word while it shows, else the mode's.
  var homeEntry: WidgetEntry? { pinnedEntry ?? entry }
}

/// The widget's timeline over the Entries of its Widget Mode.
struct EntryTimeline: AppIntentTimelineProvider {
  /// The phone's time zone in the Gregorian calendar, as the Core writes
  /// `wordOfTheDaySeenOn`, whatever calendar the reader chose.
  static var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    return calendar
  }

  /// The mode's Entries from `start`, one per turn of the widget's «Нове
  /// слово» up to the next local midnight and one at it, in the day's
  /// shuffle taken in turn, so none comes back before every one has shown;
  /// an empty or broken state shows at `start` and at midnight. The Pinned
  /// Word shows over them until its instant. The timeline ends at midnight,
  /// so the Streak and the sleeping Mascot go with the day they speak of. The
  /// shuffle follows from the day and the mode, so a timeline built again
  /// after a tap on the heart or a write of the app shows the same Entry.
  static func moments(
    of content: ModeContent, on background: BackgroundChoice, from start: Date
  ) -> (moments: [EntryMoment], reload: Date) {
    let step = content.cadence.step
    let schedule = WidgetDay.schedule(
      from: start, entries: content.entries.count, step: step, until: content.pinned?.until,
      in: calendar)
    let picks = WidgetDay.picks(
      of: content.entries.map(\.id), at: schedule.moments, step: step, key: content.shuffleKey,
      in: calendar)
    let entries = Dictionary(content.entries.map { ($0.id, $0) }) { first, _ in first }
    let moments = schedule.moments.enumerated().map { index, date in
      moment(
        of: content, on: background, at: date,
        showing: picks.isEmpty ? nil : entries[picks[index]])
    }
    return (moments, schedule.reload)
  }

  /// What the gallery and a loading widget show: the first Entry of the
  /// mode in the Edition's example, without its Pinned Word.
  static func preview(_ configuration: ChooseMode) -> EntryMoment {
    let content = ModeContent(of: SnapshotStore.example(), configuration, wishes: [], at: Date())
    let base = moment(
      of: content, on: configuration.background, at: Date(), showing: content.entries.first)
    // The example's Streak, whatever its date, so the gallery shows the flame.
    return EntryMoment(
      date: base.date, overline: base.overline, entry: base.entry, pinnedEntry: nil,
      emptyState: base.emptyState, linkKey: base.linkKey,
      wordOfTheDaySeen: base.wordOfTheDaySeen, streak: content.streak?.days,
      lockScreenWidget: base.lockScreenWidget, allEntries: base.allEntries,
      buttons: base.buttons, favorite: base.entry.map(content.isFavorite) ?? false,
      background: base.background)
  }

  /// The next local midnight after `start`, or a day later should the calendar give none.
  static func nextMidnight(after start: Date) -> Date {
    WidgetDay.nextMidnight(after: start, in: calendar)
  }

  private static func moment(
    of content: ModeContent, on background: BackgroundChoice, at date: Date,
    showing entry: WidgetEntry?
  ) -> EntryMoment {
    let pinned = content.pinned.flatMap { date < $0.until ? $0.entry : nil }
    let home = pinned ?? entry
    // «РІДКІСНЕ СЛОВО» of Усі слова names no Own Word, which takes the Pinned Word's «МОЄ СЛОВО».
    let isOwnWord = content.allEntries && entry?.isOwnWord == true
    return EntryMoment(
      date: date, overline: isOwnWord ? ModeContent.text("pinned") : content.overline,
      entry: entry, pinnedEntry: pinned,
      emptyState: content.emptyState,
      linkKey: content.linkKey, wordOfTheDaySeen: content.wordOfTheDaySeenOn == localDate(date),
      streak: WidgetDay.streakDays(of: content.streak, at: date, in: calendar),
      lockScreenWidget: content.lockScreenWidget, allEntries: content.allEntries,
      buttons: content.buttons, favorite: home.map(content.isFavorite) ?? false,
      background: background)
  }

  /// The local date of `date` as the Widget Snapshot writes it: `yyyy-MM-dd`.
  static func localDate(_ date: Date) -> String {
    WidgetDay.localDate(date, in: calendar)
  }

  private static func content(_ configuration: ChooseMode, at date: Date) -> ModeContent {
    let wishes = SnapshotStore.container.map(WidgetWishes.read(in:)) ?? []
    return ModeContent(of: SnapshotStore.latest(), configuration, wishes: wishes, at: date)
  }

  func placeholder(in context: Context) -> EntryMoment {
    Self.preview(ChooseMode())
  }

  func snapshot(for configuration: ChooseMode, in context: Context) async -> EntryMoment {
    if context.isPreview { return Self.preview(configuration) }
    let now = Date()
    let content = Self.content(configuration, at: now)
    return Self.moments(of: content, on: configuration.background, from: now).moments.first
      ?? Self.moment(of: content, on: configuration.background, at: now, showing: nil)
  }

  func timeline(for configuration: ChooseMode, in context: Context) async -> Timeline<EntryMoment>
  {
    let now = Date()
    let timeline = Self.moments(
      of: Self.content(configuration, at: now), on: configuration.background, from: now)
    // Built again at midnight, empty or not: the new day's Streak and Mascot
    // follow from the same snapshot until the app writes the next one.
    return Timeline(entries: timeline.moments, policy: .after(timeline.reload))
  }
}
