import Foundation
import Testing

@testable import WidgetDay

/// Kyiv, so a midnight falls where the reader's phone puts it.
private let kyiv: Calendar = {
  var calendar = Calendar(identifier: .gregorian)
  calendar.timeZone = TimeZone(identifier: "Europe/Kyiv")!
  return calendar
}()

private func at(_ day: Int, _ hour: Int, _ minute: Int = 0) -> Date {
  kyiv.date(from: DateComponents(year: 2026, month: 12, day: day, hour: hour, minute: minute))!
}

/// A Streak of 7 days the Core wrote on 18.12, which 19.12 keeps as 7.
private let streak = WidgetStreak(on: "2026-12-18", days: 7, tomorrow: 7)

struct WidgetDayTests {
  @Test("an empty mode shows now and midnight and is built again at midnight")
  func emptyMode() {
    let schedule = WidgetDay.schedule(from: at(18, 21, 30), entries: 0, step: 300, in: kyiv)
    #expect(schedule.moments == [at(18, 21, 30), at(19, 0)])
    #expect(schedule.reload == at(19, 0))
  }

  @Test("a mode with Entries steps every five minutes to midnight and is built again then")
  func modeWithEntries() {
    let schedule = WidgetDay.schedule(from: at(18, 23, 50), entries: 3, step: 300, in: kyiv)
    #expect(schedule.moments == [at(18, 23, 50), at(18, 23, 55), at(19, 0)])
    #expect(schedule.reload == at(19, 0))
  }

  @Test("the Streak shows its days on its own day and what the next day keeps")
  func streakDays() {
    #expect(WidgetDay.streakDays(of: streak, at: at(18, 21), in: kyiv) == 7)
    #expect(WidgetDay.streakDays(of: streak, at: at(19, 0), in: kyiv) == 7)
    #expect(
      WidgetDay.streakDays(
        of: WidgetStreak(on: "2026-12-18", days: 7, tomorrow: 0), at: at(19, 0), in: kyiv) == 0)
  }

  /// The 1.0 bug: an empty Widget Mode held its midnight moment, the next
  /// day's Streak, until the app wrote again, so on the day after that the
  /// round lock-screen widget still showed a Streak already lost.
  @Test("an empty mode built again each midnight shows no Streak two days on")
  func emptyModeTwoDaysOn() {
    let first = WidgetDay.schedule(from: at(18, 21), entries: 0, step: 300, in: kyiv)
    let second = WidgetDay.schedule(from: first.reload, entries: 0, step: 300, in: kyiv)
    #expect(second.moments == [at(19, 0), at(20, 0)])
    #expect(second.moments.map { WidgetDay.streakDays(of: streak, at: $0, in: kyiv) } == [7, nil])
  }

  @Test("no Streak in the snapshot shows none")
  func noStreak() {
    #expect(WidgetDay.streakDays(of: nil, at: at(18, 12), in: kyiv) == nil)
  }

  @Test("the local date is the Kyiv day, not the UTC one")
  func localDate() {
    // 00:30 in Kyiv is still 17.12 in UTC.
    #expect(WidgetDay.localDate(at(18, 0, 30), in: kyiv) == "2026-12-18")
  }
}
