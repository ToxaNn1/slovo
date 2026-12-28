import SwiftUI
import UIKit
import WidgetKit

/// SLOVO's widgets: on the home screen an Entry of its Widget Mode at its
/// «Нове слово», in the Edition's colours, fonts and Mascot (ADR 0001), each
/// choosing its mode, Улюблене, a Collection, a Word Category or Усі слова,
/// and its «Тло», and the Widget Quiz; on the lock screen the Streak, an
/// Entry, and the Daily Goal ring.
@main
struct SlovoWidgets: WidgetBundle {
  var body: some Widget {
    SlovoWidget()
    SlovoLockScreenWidget()
    SlovoGoalWidget()
    SlovoQuizWidget()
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

/// The widget's colours on its «Тло»: Авто follows the phone's appearance;
/// each other choice has colour sets of its own. In the tinted and clear
/// modes the system colours the widget whatever the choice, so it draws as Авто there.
struct WidgetPalette {
  let background: BackgroundChoice

  init(_ background: BackgroundChoice, renderingMode: WidgetRenderingMode) {
    self.background = renderingMode == .fullColor ? background : .auto
  }

  func color(_ token: String) -> Color {
    switch background {
    case .auto: Color(token + "Auto")
    case .light: Color(token + "Light")
    case .dark: Color(token + "Dark")
    case .parchment: Color(token + "Parchment")
    case .blue: Color(token + "Blue")
    }
  }

  /// The board's border width and the hard shadow's offset.
  static let border: CGFloat = 2
  static let shadow: CGFloat = 4

  /// The tile with its ink border and the hard red shadow, or the plain tile with a dashed edge.
  @ViewBuilder func backdrop(plain: Bool) -> some View {
    if plain {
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

  /// A text on the filled sticker: the word font at 800, tracked 1, in the
  /// text colour of the fill, slanted as the board's `skewX(-8deg)`; with `pin`, the
  /// Pinned Word's pin before it; with `narrow`, the small widget's, whose
  /// words shrink to stay whole.
  func sticker(_ text: String, size: CGFloat, pin: Bool = false, narrow: Bool = false) -> some View
  {
    HStack(spacing: size / 2) {
      if pin {
        Image(systemName: "pin.fill")
          .font(.system(size: size, weight: .heavy))
          .accessibilityHidden(true)
      }
      if narrow {
        WholeWords(text: text, size: size, tracking: 1, lines: 3)
      } else {
        Text(text)
          .font(EditionInfo.wordFont(size: size, weight: .heavy))
          .tracking(1)
          // In capitals, as the app's overline type draws it, a Collection's name too.
          .textCase(.uppercase)
          .lineLimit(2)
          .minimumScaleFactor(0.7)
      }
    }
    .foregroundStyle(color("onFill"))
    .padding(.horizontal, size - 1)
    .padding(.vertical, 5)
    .background(color("fill"))
    .transformEffect(skew(8))
    // The skew moves the bottom left; the board's 2 points keep it in.
    .padding(.leading, 4)
  }
}

/// An overline of the small widget: it shrinks, down to half its size, until
/// its longest word fits the width, so it wraps only between words. SwiftUI
/// alone breaks a long word before it shrinks it.
struct WholeWords: View {
  let text: String
  let size: CGFloat
  let tracking: CGFloat
  let lines: Int

  var body: some View {
    ViewThatFits(in: .horizontal) {
      line(size)
      line(size * 0.875)
      line(size * 0.75)
      line(size * 0.625)
      line(size * 0.5)
      // A word too long even so ends in «…» on its one line.
      label(size * 0.5).lineLimit(1)
    }
  }

  /// The text at `size`, which fits only where its longest word does.
  private func line(_ size: CGFloat) -> some View {
    let width = longestWord(size)
    return label(size)
      .lineLimit(lines)
      .minimumScaleFactor(0.7)
      .frame(minWidth: width, idealWidth: width, alignment: .leading)
  }

  private func label(_ size: CGFloat) -> some View {
    Text(text)
      .font(EditionInfo.wordFont(size: size, weight: .heavy))
      .tracking(tracking)
      .textCase(.uppercase)
  }

  /// The width of the longest word at `size`, a hyphen ending a word as it does a line.
  private func longestWord(_ size: CGFloat) -> CGFloat {
    let font = EditionInfo.wordUIFont(size: size, weight: .heavy)
    let words = text.uppercased().replacingOccurrences(of: "-", with: "- ")
      .components(separatedBy: .whitespacesAndNewlines)
    let widths = words.map { word in
      (word as NSString).size(withAttributes: [.font: font, .kern: tracking]).width
    }
    return (widths.max() ?? 0).rounded(.up) + 1
  }
}

/// One moment of a home-screen widget, from the design's boards (`XWidgets`,
/// variant c, and `XOut` o2): a tile with an ink border and a hard red
/// shadow, the Widget Mode's name as a red sticker over the headline and its
/// red bar; the medium one adds the second line and the play square, the
/// large one the date or the Streak, the example and the waiting Mascot. With
/// the buttons on, the medium one stacks ▶, the heart and share on its right
/// and the large one sets them in a row at its foot, in the Mascot's place. The Pinned Word takes
/// the sticker «МОЄ СЛОВО», with a pin on the medium and the large one. An
/// empty or broken mode, and the medium widget of Усі слова once the Word of
/// the Day is Seen, draw a plain tile with a dashed edge instead.
struct EntryView: View {
  @Environment(\.widgetFamily) private var family
  @Environment(\.widgetRenderingMode) private var renderingMode
  let moment: EntryMoment

  private static let shadow = WidgetPalette.shadow

  private var palette: WidgetPalette {
    WidgetPalette(moment.background, renderingMode: renderingMode)
  }

  private func color(_ token: String) -> Color { palette.color(token) }

  /// The medium widget of Усі слова sleeps once today's Word of the Day is
  /// Seen, unless it shows the Pinned Word.
  private var showsSeen: Bool {
    family == .systemMedium && moment.allEntries && moment.wordOfTheDaySeen
      && moment.pinnedEntry == nil
  }

  /// The plain tile: an empty or broken mode, or the sleeping medium widget.
  private var isPlain: Bool { moment.homeEntry == nil || showsSeen }

  /// Whether the widget draws its buttons: the medium and the large one, with
  /// an Entry; an Own Word has none.
  private var showsButtons: Bool {
    moment.buttons && family != .systemSmall && !isPlain && moment.homeEntry?.isOwnWord != true
  }

  /// The sticker's text: the Pinned Word's «МОЄ СЛОВО» or the moment's overline.
  private var stickerText: String {
    moment.pinnedEntry == nil ? moment.overline : Self.text("pinned")
  }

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
      .containerBackground(for: .widget) { palette.backdrop(plain: isPlain) }
      // A tap on the large widget reads its Word as the Entry opens
      // («Торкнись, щоб послухати»), unless it has its own ▶; on the medium
      // one, only its ▶ does.
      .widgetURL(
        EditionInfo.url(
          opening: showsSeen ? nil : moment.homeEntry, key: moment.linkKey,
          play: family == .systemLarge && !showsSeen && !showsButtons))
      .modifier(Spoken(label: accessibilityText, buttons: showsButtons))
  }

  /// One element for VoiceOver: the sticker, then the Entry's VoiceOver text,
  /// which has no Stress mark, or the mode's state. With buttons, each
  /// button stays an element of its own after it.
  private struct Spoken: ViewModifier {
    let label: String
    let buttons: Bool

    func body(content: Content) -> some View {
      if buttons {
        content.accessibilityElement(children: .contain)
      } else {
        content.accessibilityElement(children: .combine).accessibilityLabel(label)
      }
    }
  }

  private var accessibilityText: String {
    let shown =
      showsSeen ? Self.text("wordOfTheDaySeen") : moment.homeEntry?.voiceOver ?? moment.emptyState
    return [stickerText, shown].compactMap { $0 }.joined(separator: ". ")
  }

  /// The text of the widget read as one element beside its buttons.
  private func spoken(_ view: some View) -> some View {
    view.accessibilityElement(children: .ignore).accessibilityLabel(accessibilityText)
  }

  private static func text(_ key: String) -> String {
    NSLocalizedString(key, comment: "")
  }

  @ViewBuilder private var content: some View {
    if showsSeen {
      seenState
    } else if let entry = moment.homeEntry {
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
      HStack(alignment: .top, spacing: 0) {
        // No pin: beside the mark the narrowest widget has room for the words alone.
        palette.sticker(stickerText, size: 8, narrow: true)
        Spacer(minLength: 6)
        SlovoMark(wedge: color("accent"), letter: color("markLetter")).frame(width: 18, height: 18)
      }
      Spacer(minLength: 8)
      // The longest proverb takes the height between the sticker and the bar.
      headline(entry.headline, size: 21, lines: 5)
      bar(width: 44, height: 5).padding(.top, 7)
    }
  }

  private func medium(_ entry: WidgetEntry) -> some View {
    HStack(alignment: .bottom, spacing: 14) {
      spoken(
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
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading))
      if showsButtons {
        // One under another, filling the tile's height on the smallest phone.
        VStack(spacing: 6) {
          listenButton(entry, size: 32)
          heartButton(entry, size: 32)
          shareButton(entry, size: 32)
        }
        .frame(maxHeight: .infinity)
      } else if !entry.isOwnWord {
        playSquare(entry)
      }
    }
  }

  private func large(_ entry: WidgetEntry) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      HStack(alignment: .center, spacing: 8) {
        sticker(size: 10)
        Spacer(minLength: 0)
        if let days = moment.streak, days > 0 {
          streak(days)
        } else {
          Text(Self.day(moment.date))
            .font(EditionInfo.uiFont(size: 12, weight: .semibold))
            .foregroundStyle(color("mute"))
            .lineLimit(1)
        }
      }
      spoken(largeText(entry))
      Spacer(minLength: 8)
      HStack(alignment: .bottom, spacing: 8) {
        if showsButtons {
          // The buttons take the Mascot's place, so the meaning and the example keep the height.
          listenButton(entry, size: 44)
          heartButton(entry, size: 44)
          shareButton(entry, size: 44)
        } else {
          if !entry.isOwnWord {
            Text(Self.text("tapToListen"))
              .font(EditionInfo.uiFont(size: 12, weight: .semibold))
              .foregroundStyle(color("mute"))
              .lineLimit(1)
          }
          Spacer(minLength: 0)
          mascot("mascot", width: 76)
        }
      }
    }
  }

  /// The large widget's headline, bar, second line and example. On a small
  /// phone the example gives its lines up before the second line does.
  private func largeText(_ entry: WidgetEntry) -> some View {
    VStack(alignment: .leading, spacing: 0) {
      headline(entry.headline, size: 38).padding(.top, 14).layoutPriority(1)
      bar(width: 96, height: 6).padding(.top, 12).padding(.leading, 1)
      Text(entry.secondLine)
        .font(EditionInfo.uiFont(size: 16, weight: .medium))
        .foregroundStyle(color("inkSecondary"))
        // With no example, the second line takes its lines too.
        .lineLimit(entry.example == nil ? 5 : 4)
        .minimumScaleFactor(0.85)
        .padding(.top, 12)
        .layoutPriority(1)
      if let example = entry.example {
        Text(Self.text("example").replacingOccurrences(of: "{example}", with: example))
          .font(EditionInfo.uiFont(size: 14, weight: .regular))
          .italic()
          .foregroundStyle(color("mute"))
          .lineLimit(3)
          .padding(.top, 8)
      }
    }
  }

  /// The large widget's Streak, top right: the SLOVO mark and «12 днів»,
  /// in the Edition's plural forms.
  private func streak(_ days: Int) -> some View {
    HStack(spacing: 5) {
      SlovoMark(wedge: color("accent"), letter: color("markLetter")).frame(width: 16, height: 16)
      Text(String.localizedStringWithFormat(Self.text("streakDays"), days))
        .font(EditionInfo.uiFont(size: 12, weight: .semibold))
        .foregroundStyle(color("ink"))
        .lineLimit(1)
        .fixedSize()
    }
    .accessibilityElement(children: .ignore)
    .accessibilityLabel(streakLabel(days))
  }

  private var emptyState: some View {
    VStack(alignment: .leading, spacing: 0) {
      if family == .systemSmall {
        WholeWords(text: moment.overline, size: 8, tracking: 1.2, lines: 2)
          .foregroundStyle(color("mute"))
      } else {
        plainOverline(size: 9)
      }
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

  /// The Widget Mode's name, or the Pinned Word's «МОЄ СЛОВО» with a pin, on
  /// the red sticker of the medium and the large widget.
  private func sticker(size: CGFloat) -> some View {
    palette.sticker(stickerText, size: size, pin: moment.pinnedEntry != nil)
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
  private func headline(_ text: String, size: CGFloat, lines: Int = 3) -> some View {
    Text(text)
      .font(EditionInfo.wordFont(size: size, weight: .black))
      .foregroundStyle(color("ink"))
      .lineLimit(text.contains(" ") ? lines : 1)
      // The longest words («сільськогосподарський») need 7 pt on the smallest small widget.
      .minimumScaleFactor(0.3)
  }

  /// The red bar under the headline, slanted as the board's `skewX(-24deg)`.
  private func bar(width: CGFloat, height: CGFloat) -> some View {
    Slant(angle: 24).fill(color("accent")).frame(width: width, height: height)
  }

  /// The medium widget's ▶: its own link opens the Entry and reads its Word.
  private func playSquare(_ entry: WidgetEntry) -> some View {
    listenButton(entry, size: 44)
  }

  /// A button's rounded square: red under the ▶, outlined in the ink under the others.
  private func buttonSquare(size: CGFloat, filled: Bool) -> some View {
    let shape = RoundedRectangle(cornerRadius: size * 0.27, style: .continuous)
    return shape.fill(filled ? color("accent") : color("background"))
      .overlay(shape.strokeBorder(filled ? .clear : color("border"), lineWidth: WidgetPalette.border))
      .frame(width: size, height: size)
  }

  /// ▶: its own link opens the Entry and reads its Word.
  @ViewBuilder private func listenButton(_ entry: WidgetEntry, size: CGFloat) -> some View {
    let square = buttonSquare(size: size, filled: true)
      .overlay(
        PlayTriangle().fill(color("onAccent"))
          .frame(width: size * 0.3, height: size * 0.34).offset(x: size * 0.025))
    if let url = EditionInfo.url(opening: entry, key: moment.linkKey, play: true) {
      Link(destination: url) { square }.accessibilityLabel(Self.text("listen"))
    } else {
      square.accessibilityLabel(Self.text("listen"))
    }
  }

  /// The heart: a tap wishes the Entry among the Favorites, or out of them,
  /// without opening the app, and the heart redraws at once.
  private func heartButton(_ entry: WidgetEntry, size: CGFloat) -> some View {
    Button(intent: ToggleFavorite(entryId: entry.id, favorite: !moment.favorite)) {
      buttonSquare(size: size, filled: false)
        .overlay(
          Image(systemName: moment.favorite ? "heart.fill" : "heart")
            .font(.system(size: size * 0.42, weight: .bold))
            .foregroundStyle(moment.favorite ? color("accent") : color("ink")))
    }
    .buttonStyle(.plain)
    .accessibilityLabel(Self.text(moment.favorite ? "favoriteRemove" : "favoriteAdd"))
  }

  /// Share: its link opens the Entry with its share sheet.
  @ViewBuilder private func shareButton(_ entry: WidgetEntry, size: CGFloat) -> some View {
    let square = buttonSquare(size: size, filled: false)
      .overlay(
        Image(systemName: "square.and.arrow.up")
          .font(.system(size: size * 0.4, weight: .bold))
          .foregroundStyle(color("ink"))
          .offset(y: -size * 0.03))
    if let url = EditionInfo.url(opening: entry, key: moment.linkKey, share: true) {
      Link(destination: url) { square }.accessibilityLabel(Self.text("share"))
    } else {
      square.accessibilityLabel(Self.text("share"))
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
func streakLabel(_ streak: Int) -> String {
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
