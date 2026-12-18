import Foundation

/// The Streak as the Core derived it on its local date `on`.
struct WidgetStreak: Decodable, Hashable {
  let on: String
  /// The Streak's days on `on`.
  let days: Int
  /// The Streak the next local day keeps, which the Core decides (ADR 0066).
  let tomorrow: Int
}

/// When the widget's moments fall and what each local day shows of the
/// Widget Snapshot. Only Foundation, so its tests run without WidgetKit
/// (`apps/widget-tests`).
enum WidgetDay {
  /// A day, should the calendar give no next local midnight.
  static let span: TimeInterval = 24 * 60 * 60

  /// The moments of a timeline from `start` and the date it asks to be built
  /// again: with Entries, one every `step` up to the next local midnight and
  /// one at it; without, `start` and midnight. Either way the timeline is
  /// built again at midnight, so no day goes on showing what the snapshot
  /// said of an earlier one.
  static func schedule(
    from start: Date, entries: Int, step: TimeInterval, in calendar: Calendar
  ) -> (moments: [Date], reload: Date) {
    let midnight = nextMidnight(after: start, in: calendar)
    let times = entries == 0 ? [start] : Array(stride(from: start, to: midnight, by: step))
    return (times + [midnight], midnight)
  }

  /// The Streak the flame shows at `date`: the snapshot's on its own day, on
  /// the next day the one the Core says it keeps (ADR 0066), and none later.
  static func streakDays(of streak: WidgetStreak?, at date: Date, in calendar: Calendar) -> Int? {
    guard let streak else { return nil }
    if streak.on == localDate(date, in: calendar) { return streak.days }
    let dayBefore = calendar.date(byAdding: .day, value: -1, to: date) ?? date
    return streak.on == localDate(dayBefore, in: calendar) ? streak.tomorrow : nil
  }

  /// The next local midnight after `start`, or a day later should the calendar give none.
  static func nextMidnight(after start: Date, in calendar: Calendar) -> Date {
    calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: start))
      ?? start.addingTimeInterval(span)
  }

  /// The local date of `date` as the Widget Snapshot writes it: `yyyy-MM-dd`.
  static func localDate(_ date: Date, in calendar: Calendar) -> String {
    let day = calendar.dateComponents([.year, .month, .day], from: date)
    return String(format: "%04d-%02d-%02d", day.year ?? 0, day.month ?? 0, day.day ?? 0)
  }
}
