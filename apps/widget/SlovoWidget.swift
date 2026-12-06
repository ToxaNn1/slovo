import SwiftUI
import UIKit
import WidgetKit

/// SLOVO's widgets: on the home screen an Entry of its Widget Mode every five
/// minutes, in the Edition's colours, fonts and Mascot (ADR 0001), each
/// choosing its mode, Улюблене, a Collection or Усі слова, and its «Тло»; on
/// the lock screen the Streak, an Entry, and the Daily Goal ring.
@main
struct SlovoWidgets: WidgetBundle {
  var body: some Widget {
    SlovoWidget()
    SlovoLockScreenWidget()
    SlovoGoalWidget()
  }
}

struct SlovoWidget: Widget {
  let kind = "SlovoWidget"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: ChooseMode.self, provider: EntryTimeline()) {
      moment in
      EntryView(moment: moment)
    }
    .configurationDisplayName(Text("galleryName"))
    .description(Text("galleryDescription"))
    .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    // The tile draws its own border and hard shadow up to the widget's edge.
    .contentMarginsDisabled()
  }
}

/// The skew of a CSS `skewX(-degrees)`: the top leans right, the bottom left.
private func skew(_ degrees: CGFloat) -> CGAffineTransform {
  CGAffineTransform(a: 1, b: 0, c: -tan(degrees * .pi / 180), d: 1, tx: 0, ty: 0)
}

/// One moment of a home-screen widget, from the design's boards (`XWidgets`,
/// variant c, and `XOut` o2): a tile with an ink border and a hard red
/// shadow, the Widget Mode's name as a red sticker over the headline and its
/// red bar; the medium one adds the second line and the play square, the
/// large one the date, the example and the waiting Mascot. An empty or broken
/// mode, and the medium widget of Усі слова once the Word of the Day is Seen,
/// draw a plain tile with a dashed edge instead.
struct EntryView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var renderingMode
  let moment: EntryMoment

  /// The board's border width and the hard shadow's offset.
  private static let border: CGFloat = 2
  private static let shadow: CGFloat = 4

  /// The widget's «Тло». In the tinted and clear modes the system colours the
  /// widget whatever the choice, so it draws as Авто there.
  private var background: BackgroundChoice {
    renderingMode == .fullColor ? moment.background : .auto
  }

  /// A colour on the widget's «Тло»: Авто follows the phone's appearance;
  /// each other choice has colour sets of its own.
  private func color(_ token: String) -> Color {
    switch background {
    case .auto: Color(token + "Auto")
    case .light: Color(token + "Light")
    case .dark: Color(token + "Dark")
    case .parchment: Color(token + "Parchment")
    case .blue: Color(token + "Blue")
    }
  }

  /// The medium widget of Усі слова sleeps once today's Word of the Day is Seen.
  private var showsSeen: Bool {
    family == .systemMedium && moment.allEntries && moment.wordOfTheDaySeen
  }

  /// The plain tile: an empty or broken mode, or the sleeping medium widget.
  private var isPlain: Bool { moment.entry == nil || showsSeen }

  private var padding: CGFloat {
    switch family {
    case .systemSmall: 14
    case .systemLarge: 20
    default: 16
    }
  }

  var body: some View {
    content
      .padding(padding)
      // Clear of the hard shadow, which takes the tile's right and bottom edge.
      .padding(.trailing, isPlain ? 0 : Self.shadow)
      .padding(.bottom, isPlain ? 0 : Self.shadow)
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
      .containerBackground(for: .widget) { backdrop }
      // A tap on the large widget reads its Word as the Entry opens
      // («Торкнись, щоб послухати»); on the medium one, only its ▶ does.
      .widgetURL(
        EditionInfo.url(
          opening: showsSeen ? nil : moment.entry, key: moment.linkKey,
          play: family == .systemLarge && !showsSeen))
      // One element for VoiceOver: the Widget Mode's name, then the Entry's
      // VoiceOver text, which has no Stress mark, or the mode's state.
      .accessibilityElement(children: .combine)
      .accessibilityLabel(accessibilityText)
  }

  private var accessibilityText: String {
    let shown =
      showsSeen ? Self.text("wordOfTheDaySeen") : moment.entry?.voiceOver ?? moment.emptyState
    return [moment.overline, shown].compactMap { $0 }.joined(separator: ". ")
  }

  private static func text(_ key: String) -> String {
    NSLocalizedString(key, comment: "")
  }

  @ViewBuilder private var backdrop: some View {
    if isPlain {
      ZStack {
        color("emptyBackground")
        ContainerRelativeShape()
          .strokeBorder(color("edge"), style: StrokeStyle(lineWidth: Self.border, dash: [6, 4]))
      }
    } else {
      // The red behind shows at the right and the bottom: the board's hard shadow.
      ZStack(alignment: .topLeading) {
        color("accent")
        ContainerRelativeShape()
          .fill(color("background"))
          .overlay(ContainerRelativeShape().strokeBorder(color("border"), lineWidth: Self.border))
          .padding(.trailing, Self.shadow)
          .padding(.bottom, Self.shadow)
      }
    }
  }

  @ViewBuilder private var content: some View {
    if showsSeen {
      seenState
    } else if let entry = moment.entry {
      switch family {
      case .systemSmall: small(entry)
      case .systemLarge: large(entry)
      default: medium(entry)
      }
    } else {
      emptyState
    }
  }

  private func small(_ entry: WidgetEntry) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .top, spacing: 6) {
        sticker(size: 8)
        Spacer(minLength: 0)
        SlovoMark(wedge: color("accent"), letter: color("markLetter")).frame(width: 18, height: 18)
      }
      Spacer(minLength: 8)
      headline(entry.headline, size: 21)
      bar(width: 44, height: 5).padding(.top, 7)
    }
  }

  private func medium(_ entry: WidgetEntry) -> some View {
    HStack(alignment: .bottom, spacing: 14) {
      VStack(alignment: .leading, spacing: 0) {
        sticker(size: 9)
        Spacer(minLength: 6)
        headline(entry.headline, size: 26)
        Spacer(minLength: 6)
        Text(entry.secondLine)
          .font(EditionInfo.uiFont(size: 14, weight: .medium))
          .foregroundStyle(color("inkSecondary"))
          .lineLimit(2)
          .minimumScaleFactor(0.8)
      }
      .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
      playSquare
    }
  }

  private func large(_ entry: WidgetEntry) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .center, spacing: 8) {
        sticker(size: 10)
        Spacer(minLength: 0)
        Text(Self.day(moment.date))
          .font(EditionInfo.uiFont(size: 12, weight: .semibold))
          .foregroundStyle(color("mute"))
          .lineLimit(1)
      }
      headline(entry.headline, size: 38).padding(.top, 18)
      bar(width: 96, height: 6).padding(.top, 12).padding(.leading, 1)
      Text(entry.secondLine)
        .font(EditionInfo.uiFont(size: 16, weight: .medium))
        .foregroundStyle(color("inkSecondary"))
        .lineLimit(3)
        .padding(.top, 14)
      if let example = entry.example {
        Text(Self.text("example").replacingOccurrences(of: "{example}", with: example))
          .font(EditionInfo.uiFont(size: 14, weight: .regular))
          .italic()
          .foregroundStyle(color("mute"))
          .lineLimit(3)
          .padding(.top, 10)
      }
      Spacer(minLength: 8)
      HStack(alignment: .bottom, spacing: 8) {
        Text(Self.text("tapToListen"))
          .font(EditionInfo.uiFont(size: 12, weight: .semibold))
          .foregroundStyle(color("mute"))
          .lineLimit(1)
        Spacer(minLength: 0)
        mascot("mascot", width: 76)
      }
    }
  }

  private var emptyState: some View {
    VStack(alignment: .leading, spacing: 0) {
      plainOverline(size: family == .systemSmall ? 8 : 9)
      Spacer(minLength: 8)
      Text(moment.emptyState ?? "")
        .font(EditionInfo.uiFont(size: 13, weight: .semibold))
        .foregroundStyle(color("ink"))
        .lineLimit(4)
        .minimumScaleFactor(0.8)
    }
  }

  private var seenState: some View {
    HStack(spacing: 14) {
      mascot("mascotSleeps", width: 90)
      VStack(alignment: .leading, spacing: 6) {
        plainOverline(size: 9)
        Text(Self.text("wordOfTheDaySeen"))
          .font(EditionInfo.wordFont(size: 17, weight: .heavy))
          .foregroundStyle(color("ink"))
          .lineLimit(2)
          .minimumScaleFactor(0.8)
      }
    }
    .frame(maxHeight: .infinity)
  }

  /// The Widget Mode's name on the red sticker: the word font at 800, tracked 1,
  /// in the on-accent ink, slanted as the board's `skewX(-8deg)`.
  private func sticker(size: CGFloat) -> some View {
    Text(moment.overline)
      .font(EditionInfo.wordFont(size: size, weight: .heavy))
      .tracking(1)
      // In capitals, as the app's overline type draws it, a Collection's name too.
      .textCase(.uppercase)
      .lineLimit(2)
      .minimumScaleFactor(0.7)
      .foregroundStyle(color("onAccent"))
      .padding(.horizontal, size - 1)
      .padding(.vertical, 5)
      .background(color("accent"))
      .transformEffect(skew(8))
      // The skew moves the bottom left; the board's 2 points keep it in.
      .padding(.leading, 4)
  }

  /// The Widget Mode's name without the sticker, muted, over an empty state.
  private func plainOverline(size: CGFloat) -> some View {
    Text(moment.overline)
      .font(EditionInfo.wordFont(size: size, weight: .heavy))
      .tracking(1.2)
      .textCase(.uppercase)
      .foregroundStyle(color("mute"))
      .lineLimit(1)
      .minimumScaleFactor(0.7)
  }

  /// The headline scales down before it wraps, and wraps only between words,
  /// so a word is never cut mid-letter: a single word stays on one line.
  private func headline(_ text: String, size: CGFloat) -> some View {
    Text(text)
      .font(EditionInfo.wordFont(size: size, weight: .black))
      .foregroundStyle(color("ink"))
      .lineLimit(text.contains(" ") ? 3 : 1)
      .minimumScaleFactor(0.4)
  }

  /// The red bar under the headline, slanted as the board's `skewX(-24deg)`.
  private func bar(width: CGFloat, height: CGFloat) -> some View {
    Slant(angle: 24).fill(color("accent")).frame(width: width, height: height)
  }

  /// The red play square of the medium widget; the whole widget opens the Entry.
  /// The medium widget's ▶: its own link opens the Entry and reads its Word.
  @ViewBuilder private var playSquare: some View {
    let square = RoundedRectangle(cornerRadius: 12, style: .continuous)
      .fill(color("accent"))
      .frame(width: 44, height: 44)
      .overlay(PlayTriangle().fill(color("onAccent")).frame(width: 13, height: 15).offset(x: 1))
    if let url = EditionInfo.url(opening: moment.entry, key: moment.linkKey, play: true) {
      Link(destination: url) { square }
    } else {
      square
    }
  }

  @ViewBuilder private func mascot(_ name: String, width: CGFloat) -> some View {
    if UIImage(named: name) != nil {
      Image(name).resizable().scaledToFit().frame(width: width).accessibilityHidden(true)
    }
  }

  /// The moment's local date as the large widget heads it, in the Edition's
  /// language: «2 листопада».
  private static func day(_ date: Date) -> String {
    let formatter = DateFormatter()
    // The widget ships only the Edition's language, so it is the one localization;
    // its development region is Xcode's «en» and would date it in English.
    formatter.locale = Locale(identifier: Bundle.main.preferredLocalizations.first ?? "en")
    formatter.setLocalizedDateFormatFromTemplate("dMMMM")
    return formatter.string(from: date)
  }
}

/// A bar slanted by `angle` degrees: its top leans right, its bottom left.
struct Slant: Shape {
  let angle: CGFloat

  func path(in rect: CGRect) -> Path {
    let lean = min(rect.height * tan(angle * .pi / 180), rect.width / 2)
    return Path { path in
      path.move(to: CGPoint(x: rect.minX + lean, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.maxX, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.maxX - lean, y: rect.maxY))
      path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
      path.closeSubpath()
    }
  }
}

/// The play button's triangle, pointing right.
struct PlayTriangle: Shape {
  func path(in rect: CGRect) -> Path {
    Path { path in
      path.move(to: CGPoint(x: rect.minX, y: rect.minY))
      path.addLine(to: CGPoint(x: rect.maxX, y: rect.midY))
      path.addLine(to: CGPoint(x: rect.minX, y: rect.maxY))
      path.closeSubpath()
    }
  }
}

/// The SLOVO mark: its wedge with the S on it, each tinted.
struct SlovoMark: View {
  let wedge: Color
  let letter: Color

  var body: some View {
    ZStack {
      Image("markWedge").renderingMode(.template).resizable().foregroundStyle(wedge)
      Image("markLetter").renderingMode(.template).resizable().foregroundStyle(letter)
    }
    .accessibilityHidden(true)
  }
}

/// The SLOVO mark of the lock screen: one colour, the S cut out of the wedge.
struct CutMark: View {
  var body: some View {
    ZStack {
      Image("markWedge").renderingMode(.template).resizable()
      Image("markLetter").renderingMode(.template).resizable().blendMode(.destinationOut)
    }
    .compositingGroup()
    .accessibilityHidden(true)
  }
}

/// What VoiceOver reads for the Streak.
private func streakLabel(_ streak: Int) -> String {
  NSLocalizedString("streak", comment: "").replacingOccurrences(of: "{count}", with: "\(streak)")
}

/// The lock-screen widget: the round one shows the SLOVO mark over the
/// Streak, the rectangular and the inline one an Entry of the chosen Widget
/// Mode. One colour, the system's: no red sticker and no shadow.
struct SlovoLockScreenWidget: Widget {
  let kind = "SlovoLockScreenWidget"

  var body: some WidgetConfiguration {
    AppIntentConfiguration(kind: kind, intent: ChooseMode.self, provider: EntryTimeline()) {
      moment in
      LockScreenView(moment: moment)
        .widgetURL(EditionInfo.url(opening: moment.entry, key: moment.linkKey))
    }
    .configurationDisplayName(Text("galleryName"))
    .description(Text("galleryDescription"))
    .supportedFamilies(
      EditionInfo.lockScreenWidget
        ? [.accessoryCircular, .accessoryRectangular, .accessoryInline] : [])
  }
}

struct LockScreenView: View {
  @Environment(\.widgetFamily) private var family
  let moment: EntryMoment

  var body: some View {
    Group {
      if !moment.lockScreenWidget {
        // Switched off remotely: the app is where to look.
        Text("openApp").font(EditionInfo.uiFont(size: 12, weight: .semibold))
      } else {
        switch family {
        case .accessoryCircular: circular
        case .accessoryInline: inline
        default: rectangular
        }
      }
    }
    .containerBackground(.clear, for: .widget)
  }

  private var circular: some View {
    ZStack {
      AccessoryWidgetBackground()
      VStack(spacing: 3) {
        CutMark().frame(width: 24, height: 24)
        if let streak = moment.streak {
          Text("\(streak)")
            .font(EditionInfo.wordFont(size: 13, weight: .heavy))
            .minimumScaleFactor(0.6)
            .lineLimit(1)
        }
      }
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(moment.streak.map(streakLabel) ?? moment.overline)
  }

  private var inline: some View {
    Label {
      Text(moment.entry?.headline ?? moment.emptyState ?? moment.overline)
    } icon: {
      Image("markWedge").renderingMode(.template)
    }
    .accessibilityLabel(moment.entry?.voiceOver ?? moment.emptyState ?? moment.overline)
  }

  @ViewBuilder private var rectangular: some View {
    if let entry = moment.entry {
      VStack(alignment: .leading, spacing: 3) {
        Text(moment.overline)
          .font(EditionInfo.wordFont(size: 8, weight: .heavy))
          .tracking(1)
          .textCase(.uppercase)
          .foregroundStyle(.secondary)
          .lineLimit(1)
        Text(entry.headline)
          .font(EditionInfo.wordFont(size: 16, weight: .black))
          .lineLimit(1)
          .minimumScaleFactor(0.6)
        Text(entry.secondLine)
          .font(EditionInfo.uiFont(size: 11, weight: .medium))
          .foregroundStyle(.secondary)
          .lineLimit(1)
      }
      .frame(maxWidth: .infinity, alignment: .leading)
      .accessibilityElement(children: .ignore)
      .accessibilityLabel([moment.overline, entry.voiceOver].joined(separator: ". "))
    } else {
      Text(moment.emptyState ?? moment.overline)
        .font(EditionInfo.uiFont(size: 12, weight: .semibold))
        .lineLimit(2)
    }
  }
}

/// The Daily Goal widget: a ring on the lock screen of the Words Seen today
/// out of the goal, «2/3» in it.
struct SlovoGoalWidget: Widget {
  let kind = "SlovoGoalWidget"

  var body: some WidgetConfiguration {
    StaticConfiguration(kind: kind, provider: GoalTimeline()) { moment in
      GoalView(moment: moment)
    }
    .configurationDisplayName(Text("goalGalleryName"))
    .description(Text("goalGalleryDescription"))
    .supportedFamilies(EditionInfo.lockScreenWidget ? [.accessoryCircular] : [])
  }
}

/// One moment of the Daily Goal widget: the Words Seen on its day and the goal.
struct GoalMoment: TimelineEntry {
  let date: Date
  /// The Words Seen on the moment's day and the goal, or none without a goal.
  let progress: (seen: Int, goal: Int)?
  let lockScreenWidget: Bool
}

/// The Daily Goal widget's timeline: now, and at midnight the new day with
/// none Seen yet under the goal that carries over. The app's next write
/// reloads it.
struct GoalTimeline: TimelineProvider {
  static func moment(of snapshot: WidgetSnapshot?, at date: Date, anyDay: Bool = false)
    -> GoalMoment
  {
    let progress = snapshot?.dailyGoal.map { goal in
      (seen: anyDay || goal.on == EntryTimeline.localDate(date) ? goal.seen : 0, goal: goal.goal)
    }
    return GoalMoment(
      date: date, progress: progress, lockScreenWidget: snapshot?.lockScreenWidget ?? false)
  }

  func placeholder(in context: Context) -> GoalMoment {
    Self.moment(of: SnapshotStore.example(), at: Date(), anyDay: true)
  }

  func getSnapshot(in context: Context, completion: @escaping (GoalMoment) -> Void) {
    // The gallery shows the example's goal, whatever its date.
    completion(
      context.isPreview
        ? Self.moment(of: SnapshotStore.example(), at: Date(), anyDay: true)
        : Self.moment(of: SnapshotStore.latest(), at: Date()))
  }

  func getTimeline(in context: Context, completion: @escaping (Timeline<GoalMoment>) -> Void) {
    let snapshot = SnapshotStore.latest()
    let now = Date()
    let moments = [now, EntryTimeline.nextMidnight(after: now)].map {
      Self.moment(of: snapshot, at: $0)
    }
    completion(Timeline(entries: moments, policy: .never))
  }
}

/// The ring of the board: 5 points wide, its track at 22%, «seen/goal» in it.
struct GoalView: View {
  let moment: GoalMoment
  private static let lineWidth: CGFloat = 5

  var body: some View {
    ZStack {
      AccessoryWidgetBackground()
      if moment.lockScreenWidget, let progress = moment.progress {
        Circle()
          .stroke(lineWidth: Self.lineWidth)
          .opacity(0.22)
          .padding(Self.lineWidth / 2)
        Circle()
          .trim(from: 0, to: min(CGFloat(progress.seen) / CGFloat(max(progress.goal, 1)), 1))
          .stroke(style: StrokeStyle(lineWidth: Self.lineWidth, lineCap: .round))
          .rotationEffect(.degrees(-90))
          .padding(Self.lineWidth / 2)
        Text("\(progress.seen)/\(progress.goal)")
          .font(EditionInfo.wordFont(size: 13, weight: .heavy))
          .minimumScaleFactor(0.5)
          .lineLimit(1)
          .padding(.horizontal, 9)
      } else {
        CutMark().frame(width: 24, height: 24)
      }
    }
    .containerBackground(.clear, for: .widget)
    .widgetURL(EditionInfo.url(opening: nil, key: nil))
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(label)
  }

  private var label: String {
    guard let progress = moment.progress else { return NSLocalizedString("goalGalleryName", comment: "") }
    return NSLocalizedString("dailyGoal", comment: "")
      .replacingOccurrences(of: "{seen}", with: "\(progress.seen)")
      .replacingOccurrences(of: "{goal}", with: "\(progress.goal)")
  }
}
