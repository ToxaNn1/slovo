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
  /// again: with Entries, `start` and each turn of `step` after it, counted
  /// from the local day's start, up to the next local midnight and one at it;
  /// without, `start` and midnight. A `step` of a day or more turns only at
  /// midnight. A Pinned Word's `until` within the day is a moment too.
  /// Either way the timeline is built again at midnight, so no day goes on
  /// showing what the snapshot said of an earlier one.
  static func schedule(
    from start: Date, entries: Int, step: TimeInterval, until pinned: Date? = nil,
    in calendar: Calendar
  ) -> (moments: [Date], reload: Date) {
    let midnight = nextMidnight(after: start, in: calendar)
    let turns =
      entries == 0 || step >= span
      ? []
      : stride(from: calendar.startOfDay(for: start), to: midnight, by: step).filter { $0 > start }
    let unpinned = pinned.map { $0 > start && $0 < midnight ? [$0] : [] } ?? []
    return (Array(Set([start] + turns + unpinned)).sorted() + [midnight], midnight)
  }

  /// Which turn of `step` of its local day `date` falls in; with a step of a day or more, 0.
  static func slot(of date: Date, step: TimeInterval, in calendar: Calendar) -> Int {
    guard step < span, step > 0 else { return 0 }
    return Int(date.timeIntervalSince(calendar.startOfDay(for: date)) / step)
  }

  /// Which of `ids` each of `dates` shows: each local day takes the Entries
  /// in an order of its own, one per turn of `step`, so none comes back
  /// before every one has shown. The order follows from the day, `key` and
  /// each id alone, so a timeline built again, after a tap on the heart or a
  /// write of the app, shows the same Entry at the same moment.
  static func picks(
    of ids: [String], at dates: [Date], step: TimeInterval, key: String, in calendar: Calendar
  ) -> [String] {
    guard !ids.isEmpty else { return [] }
    var orders: [String: [String]] = [:]
    return dates.map { date in
      let day = localDate(date, in: calendar)
      let order = orders[day] ?? shuffle(ids, seed: "\(day)|\(key)")
      orders[day] = order
      return order[slot(of: date, step: step, in: calendar) % order.count]
    }
  }

  /// The ids in an order that `seed` and each id alone decide, so the ids
  /// that stay keep theirs when some leave or come.
  static func shuffle(_ ids: [String], seed: String) -> [String] {
    ids.map { (id: $0, rank: rank("\(seed)|\($0)")) }
      .sorted { ($0.rank, $0.id) < ($1.rank, $1.id) }
      .map(\.id)
  }

  /// A text's place in a shuffle: its FNV-1a hash, its bits mixed as
  /// SplitMix64 does; the same on every launch (Swift's `Hasher` is seeded
  /// per process).
  private static func rank(_ text: String) -> UInt64 {
    var hash: UInt64 = 0xcbf2_9ce4_8422_2325
    for byte in text.utf8 {
      hash ^= UInt64(byte)
      hash = hash &* 0x100_0000_01b3
    }
    hash = (hash ^ (hash >> 30)) &* 0xbf58_476d_1ce4_e5b9
    hash = (hash ^ (hash >> 27)) &* 0x94d0_49bb_1331_11eb
    return hash ^ (hash >> 31)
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

/// Cadence of «Нове слово»: how long each Entry stays on the home screen.
enum WidgetCadence: CaseIterable {
  case fiveMinutes
  case fifteenMinutes
  case hour
  case day

  var step: TimeInterval {
    switch self {
    case .fiveMinutes: 5 * 60
    case .fifteenMinutes: 15 * 60
    case .hour: 60 * 60
    case .day: WidgetDay.span
    }
  }
}
