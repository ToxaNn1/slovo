import WidgetKit

/// One moment of the widget: its Widget Mode's overline over the Entry it
/// shows from `date` or, with none, the mode's empty or broken state.
struct EntryMoment: TimelineEntry {
  let date: Date
  let overline: String
  let entry: WidgetEntry?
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
  /// The widget's «Тло».
  let background: BackgroundChoice
}

/// The widget's timeline over the Entries of its Widget Mode.
struct EntryTimeline: AppIntentTimelineProvider {
  /// How long each Entry stays on the home screen.
  static let step: TimeInterval = 5 * 60
  /// The phone's time zone in the Gregorian calendar, as the Core writes
  /// `wordOfTheDaySeenOn`, whatever calendar the reader chose.
  static var calendar: Calendar {
    var calendar = Calendar(identifier: .gregorian)
    calendar.timeZone = .current
    return calendar
  }

  /// The mode's Entries from `start`, one every five minutes up to the next
  /// local midnight and one at it, in a shuffle taken in turn, so none comes
  /// back before every one has shown; an empty or broken state shows at
  /// `start` and at midnight. The timeline ends at midnight, so the Streak
  /// and the sleeping Mascot go with the day they speak of. The widget
  /// shuffles with the system random source.
  static func moments<R: RandomNumberGenerator>(
    of content: ModeContent, on background: BackgroundChoice, from start: Date,
    using random: inout R
  ) -> (moments: [EntryMoment], reload: Date) {
    let shuffled = content.entries.shuffled(using: &random)
    let schedule = WidgetDay.schedule(
      from: start, entries: shuffled.count, step: step, in: calendar)
    let moments = schedule.moments.enumerated().map { index, date in
      moment(
        of: content, on: background, at: date,
        showing: shuffled.isEmpty ? nil : shuffled[index % shuffled.count])
    }
    return (moments, schedule.reload)
  }

  /// What the gallery and a loading widget show: the first Entry of the
  /// mode in the Edition's example.
  static func preview(_ configuration: ChooseMode) -> EntryMoment {
    let content = ModeContent(of: SnapshotStore.example(), configuration)
    let base = moment(
      of: content, on: configuration.background, at: Date(), showing: content.entries.first)
    // The example's Streak, whatever its date, so the gallery shows the flame.
    return EntryMoment(
      date: base.date, overline: base.overline, entry: base.entry,
      emptyState: base.emptyState, linkKey: base.linkKey,
      wordOfTheDaySeen: base.wordOfTheDaySeen, streak: content.streak?.days,
      lockScreenWidget: base.lockScreenWidget, allEntries: base.allEntries,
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
    EntryMoment(
      date: date, overline: content.overline, entry: entry, emptyState: content.emptyState,
      linkKey: content.linkKey, wordOfTheDaySeen: content.wordOfTheDaySeenOn == localDate(date),
      streak: WidgetDay.streakDays(of: content.streak, at: date, in: calendar),
      lockScreenWidget: content.lockScreenWidget, allEntries: content.allEntries,
      background: background)
  }

  /// The local date of `date` as the Widget Snapshot writes it: `yyyy-MM-dd`.
  static func localDate(_ date: Date) -> String {
    WidgetDay.localDate(date, in: calendar)
  }

  func placeholder(in context: Context) -> EntryMoment {
    Self.preview(ChooseMode())
  }

  func snapshot(for configuration: ChooseMode, in context: Context) async -> EntryMoment {
    if context.isPreview { return Self.preview(configuration) }
    var random = SystemRandomNumberGenerator()
    let content = ModeContent(of: SnapshotStore.latest(), configuration)
    return Self.moment(
      of: content, on: configuration.background, at: Date(),
      showing: content.entries.randomElement(using: &random))
  }

  func timeline(for configuration: ChooseMode, in context: Context) async -> Timeline<EntryMoment>
  {
    var random = SystemRandomNumberGenerator()
    let content = ModeContent(of: SnapshotStore.latest(), configuration)
    let timeline = Self.moments(
      of: content, on: configuration.background, from: Date(), using: &random)
    // Built again at midnight, empty or not: the new day's Streak and Mascot
    // follow from the same snapshot until the app writes the next one.
    return Timeline(entries: timeline.moments, policy: .after(timeline.reload))
  }
}
