import { SIGN_IN_CODE_DIGITS } from '@slovo/contracts';
import type { Account, AccountState } from '@slovo/core';
import {
  accountCardRadius,
  BackHeader,
  CodeCells,
  DeleteAccountButton,
  disabledOpacity,
  fill,
  GoogleSignInButton,
  Button,
  ProblemLine,
  ResendButton,
  signInButtonHeight,
  space,
  TextField,
  typeStyle,
  useEdition,
  useKeyboardRoom,
  useReduceMotion,
  useTokens,
} from '@slovo/ui';
import {
  AppleAuthenticationButton,
  AppleAuthenticationButtonStyle,
  AppleAuthenticationButtonType,
} from 'expo-apple-authentication';
import { useEffect, useRef, useState } from 'react';
import {
  Keyboard,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { deviceClock } from '../device/device-clock';
import { edition, editionStrings } from '../edition/edition';
import { keep } from '../keep';
import { Opened } from '../opened';
import { useOpened, type Opening } from '../opening';
import { SyncStatusLine } from '../sync/sync-status-line';
import {
  useAccountProblemLine,
  useAccountState,
  type AccountScreenSignIn,
} from '../account/account';

const strings = editionStrings.account;

/** The time the resend countdown counts by, one function for every render. */
const now = () => deviceClock.now();

/** Where the SLOVO ID screen's back link leads: the screen under it, by name. */
export interface AccountScreenBack {
  readonly label: string;
  /** Leaves the screen, with the Account as it stands. */
  readonly onPress: (account: Account) => void;
}

/**
 * The SLOVO ID screen, of Settings and of the onboarding's SLOVO ID step:
 * signing in with Google, while the Edition's switch is on and the build has
 * its Google client id, with Apple, on iOS while the Edition's switch is on
 * and the build has Expo's Apple authentication module (ADR 0047), or with a
 * Sign-in code sent to the email, or, signed in, the email with signing out,
 * signing out everywhere and deleting the Account behind the SLOVO
 * confirmation dialog. It draws the Account's state and calls its actions;
 * the rules are the Account's own.
 */
export function AccountScreen({
  opening,
  back,
  signIn,
}: {
  opening: Opening<Account>;
  back: AccountScreenBack;
  signIn: AccountScreenSignIn;
}) {
  return (
    <Opened opening={opening} failedTestID="account-failed">
      <AccountContent opening={opening} back={back} signIn={signIn} />
    </Opened>
  );
}

function AccountContent({
  opening,
  back,
  signIn,
}: {
  opening: Opening<Account>;
  back: AccountScreenBack;
  signIn: AccountScreenSignIn;
}) {
  const account = useOpened(opening);
  const state = useAccountState(account);
  const problem = useAccountProblemLine(state);
  const { colors } = useTokens();
  // Over a home indicator the actions sit close above it (owner, 07.12); on a phone without one they keep a margin.
  const bottomRoom = useSafeAreaInsets().bottom > 0 ? space[2] : space[5];
  // Signed out, the keyboard and a problem line under the email field never cover
  // «НАДІСЛАТИ КОД»: the form scrolls to its end (app pass 07.12, B-25: on an SE it went under).
  // iOS lifts the form with the keyboard only as far as the field's caret
  // (`automaticallyAdjustKeyboardInsets`), so the scroll to the end starts with that lift, as the
  // keyboard starts to show, not after it: the form moves once.
  const scroll = useRef<ScrollViewInstance>(null);
  const reduceMotion = useReduceMotion();
  const keyboardRoom = useKeyboardRoom();
  const signedOut = state.status === 'signed-out';
  useEffect(() => {
    if (!signedOut) return undefined;
    const shown = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => {
        scroll.current?.scrollToEnd({ animated: !reduceMotion });
      },
    );
    return () => {
      shown.remove();
    };
  }, [signedOut, reduceMotion]);
  useEffect(() => {
    if (signedOut && problem !== undefined)
      scroll.current?.scrollToEnd({ animated: !reduceMotion });
  }, [signedOut, problem, reduceMotion]);
  return (
    <SafeAreaView
      testID="account"
      // The screen hides the tab bar, so the bottom of the screen keeps clear of the home indicator.
      edges={['top', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <View style={styles.bar}>
        <BackHeader
          titleRole="settingsSubTitle"
          title={state.status === 'code-sent' ? strings.codeLabel : edition.accountName}
          back={{
            label: back.label,
            testID: 'account-back',
            onPress: () => {
              back.onPress(account);
            },
          }}
        />
      </View>
      <ScrollView
        ref={scroll}
        onContentSizeChange={() => {
          // On Android the room is made after the keyboard is up: the form scrolls once it is there.
          if (signedOut && keyboardRoom > 0)
            scroll.current?.scrollToEnd({ animated: !reduceMotion });
        }}
        showsVerticalScrollIndicator={false}
        showsHorizontalScrollIndicator={false}
        testID="account-scroll"
        contentContainerStyle={[
          styles.content,
          state.status === 'signed-in' && styles.contentFillsScreen,
          { paddingBottom: bottomRoom + keyboardRoom },
        ]}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
      >
        {state.status === 'signed-in' ? (
          <SignedIn account={account} state={state} problem={problem} />
        ) : (
          <SignIn
            account={account}
            state={state}
            problem={problem}
            withGoogle={
              signIn.edition.isFeatureEnabled('googleSignIn') && signIn.googleClientId !== undefined
            }
            withApple={
              Platform.OS === 'ios' &&
              signIn.edition.isFeatureEnabled('signInWithApple') &&
              signIn.appleModule
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

type StateOf<S extends AccountState['status']> = Extract<AccountState, { status: S }>;

/**
 * Signed out: the line on why to sign in, then «Увійти через Apple», then «Увійти через Google», each when it
 * is offered, the divider «або поштою» under them, then the email field and
 * «Надіслати код». Once the code is sent, «Код надіслано на <email>» stands
 * over the code's six cells, which sign in as soon as they hold the code,
 * with «Надіслати ще раз» and «Змінити пошту» under them.
 */
function SignIn({
  account,
  state,
  problem,
  withGoogle,
  withApple,
}: {
  account: Account;
  state: StateOf<'signed-out' | 'code-sent'>;
  problem: string | undefined;
  /** Whether «Увійти через Google» is offered. */
  withGoogle: boolean;
  /** Whether «Увійти через Apple» is offered. */
  withApple: boolean;
}) {
  const [email, setEmail] = useState('');
  // The state whose problem the reader has edited the address since: that problem leaves the field.
  // It starts at the state the screen opens on, whose problem was about an address no longer
  // typed (app pass 07.12, B-27).
  const [editedSince, setEditedSince] = useState<AccountState>(state);
  // Whether the last sign-in tried was Apple's, whose failure says so (app pass 07.12, B-38).
  const [triedApple, setTriedApple] = useState(false);
  const [code, setCode] = useState('');
  const tokens = useTokens();
  const { voice } = useEdition();
  // Whether the email field has let the keyboard go since the code was asked for.
  const [handedOver, setHandedOver] = useState(false);
  const codeSent = state.status === 'code-sent';
  // The code field may never take the focus by itself, as with VoiceOver: the unseen email field
  // leaves all the same, so the reader sees no keyboard and taps the cells (review 27.12).
  useEffect(() => {
    if (!codeSent || handedOver) return undefined;
    const timer = setTimeout(() => {
      setHandedOver(true);
    }, HAND_OVER_MS);
    return () => {
      clearTimeout(timer);
    };
  }, [codeSent, handedOver]);
  const send = () => {
    setTriedApple(false);
    setHandedOver(false);
    void keep('the Account', account.requestCode(email));
  };
  // The email field stays, unseen, until the code field has taken the focus from it, or had the
  // time to: iOS drops the keyboard with a field that leaves in focus, and raises it again for the
  // next one (27.12).
  const emailField = (
    // Never flattened: the field would move to another native view as it hides, and lose its focus.
    <View key="email" collapsable={false} {...(codeSent && leavingField)}>
      <TextField
        testID="account-email"
        label={strings.emailLabel}
        value={email}
        onChangeText={(typed) => {
          // Out of sight the field only holds the keyboard: the address the code went to stays.
          if (codeSent) return;
          setEmail(typed);
          setEditedSince(state);
        }}
        problem={codeSent || editedSince === state || triedApple ? undefined : problem}
        problemCause={state}
        keyboardType="email-address"
        textContentType="emailAddress"
        autoComplete="email"
        returnKeyType="send"
        // The keyboard stays up for the code, as after a tap on the button.
        submitBehavior="submit"
        onSubmitEditing={() => {
          if (!codeSent) send();
        }}
      />
    </View>
  );

  if (state.status === 'signed-out') {
    // A failed Apple sign-in is said under Apple's button, never on the email field it is not about (owner, 08.12).
    const appleProblem =
      !triedApple || editedSince === state || problem === undefined
        ? undefined
        : state.problem === 'unexpected'
          ? strings.appleFailed
          : problem;
    return (
      <View style={styles.form}>
        <Text {...voice} style={[typeStyle('sub', tokens), { color: tokens.colors.muted }]}>
          {strings.whySignIn}
        </Text>
        {withApple && (
          <AppleSignInButton
            testID="account-apple"
            label={strings.signInWithApple}
            busy={state.inFlight === 'signInWithApple'}
            disabled={state.inFlight !== undefined}
            onPress={() => {
              setTriedApple(true);
              void keep('the Account', account.signInWithApple());
            }}
          />
        )}
        <ProblemLine testID="account-apple-problem" problem={appleProblem} cause={state} />
        {withGoogle && (
          <GoogleSignInButton
            testID="account-google"
            label={strings.signInWithGoogle}
            busy={state.inFlight === 'signInWithGoogle'}
            disabled={state.inFlight !== undefined}
            onPress={() => {
              setTriedApple(false);
              void keep('the Account', account.signInWithGoogle());
            }}
          />
        )}
        {(withApple || withGoogle) && <OrByEmail />}
        {emailField}
        <Button
          testID="account-send-code"
          label={strings.sendCode}
          busy={state.inFlight === 'requestCode'}
          // No address typed, nothing to send the code to (app pass 29.11).
          disabled={email.trim() === ''}
          onPress={send}
        />
      </View>
    );
  }

  // A code request with no answer in time: the code may be on its way, which is no error.
  const maybeSent = state.problem === 'maybe-sent';
  return (
    <View style={styles.form}>
      <Text {...voice} style={[typeStyle('sub', tokens), { color: tokens.colors.muted }]}>
        {fill(strings.codeSent, { email: state.email })}
      </Text>
      <CodeCells
        testID="account-code"
        label={strings.codeLabel}
        digits={SIGN_IN_CODE_DIGITS}
        value={code}
        onChangeText={(typed) => {
          setCode(typed);
          // The Account sends only a code of six digits.
          void keep('the Account', account.verifyCode(typed));
        }}
        problem={problem !== undefined && !maybeSent}
        busy={state.inFlight === 'verifyCode'}
        // Straight after the email the keyboard is up: the code field takes it over, so it stays.
        autoFocus={email !== ''}
        onFocus={() => {
          setHandedOver(true);
        }}
      />
      {email !== '' && !handedOver && emailField}
      {maybeSent ? (
        <Text
          {...voice}
          testID="account-code-maybe-sent"
          style={[typeStyle('fieldProblem', tokens), { color: tokens.colors.muted }]}
        >
          {problem}
        </Text>
      ) : (
        <ProblemLine testID="account-code-problem" problem={problem} cause={state} />
      )}
      <ResendButton
        testID="account-resend"
        resendAt={state.resendAt}
        now={now}
        busy={state.inFlight === 'resendCode'}
        onPress={() => {
          setCode('');
          void keep('the Account', account.resendCode());
        }}
      />
      <Button
        variant="neutral"
        testID="account-change-email"
        label={strings.changeEmail}
        disabled={state.inFlight !== undefined}
        onPress={() => {
          setCode('');
          account.changeEmail();
        }}
      />
    </View>
  );
}

/** How long the unseen email field waits for the code field to take the focus, in milliseconds. */
const HAND_OVER_MS = 1000;

/**
 * What hides the email field from the reader and from VoiceOver while it hands its focus over.
 * Never `pointerEvents: 'none'`: iOS takes the focus from a field under a view that takes no
 * touches, and the keyboard dips (27.12). At opacity 0 the view takes no touches there anyway.
 */
const leavingField = {
  style: { position: 'absolute', left: 0, right: 0, opacity: 0 },
  accessibilityElementsHidden: true,
  importantForAccessibility: 'no-hide-descendants',
} as const;

/** The divider «або поштою» between the sign-in buttons and the email field. */
function OrByEmail() {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const line = [styles.dividerLine, { backgroundColor: colors.line }];
  return (
    <View style={styles.divider}>
      <View style={line} />
      <Text {...voice} style={[typeStyle('meta', tokens), { color: colors.muted }]}>
        {strings.orByEmail}
      </Text>
      <View style={line} />
    </View>
  );
}

/**
 * «Увійти через Apple»: Apple's own button, which Apple's branding rules ask
 * for, through Expo's Apple authentication module: black on the light Theme
 * and white on the dark one, `radius.button`, as tall as Google's. The
 * native button carries Apple's words in the system's language, so VoiceOver
 * reads the Edition's label from the view around it. While its request is on
 * the way, or another is, it is dimmed and takes no press.
 */
function AppleSignInButton({
  label,
  onPress,
  busy,
  disabled,
  testID,
}: {
  label: string;
  onPress: () => void;
  /** Whether the request of the button is on the way. */
  busy: boolean;
  disabled: boolean;
  testID: string;
}) {
  const { colorScheme, radii } = useTokens();
  const { voice } = useEdition();
  const inactive = busy || disabled;
  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy, disabled: inactive }}
      {...voice}
      pointerEvents={inactive ? 'none' : 'auto'}
      style={{ opacity: inactive ? disabledOpacity : 1 }}
    >
      <AppleAuthenticationButton
        testID={`${testID}-native`}
        buttonType={AppleAuthenticationButtonType.SIGN_IN}
        buttonStyle={
          colorScheme === 'dark'
            ? AppleAuthenticationButtonStyle.WHITE
            : AppleAuthenticationButtonStyle.BLACK
        }
        cornerRadius={radii.button}
        style={styles.appleButton}
        onPress={onPress}
      />
    </View>
  );
}

/**
 * Signed in: a card of «Твій акаунт», the email and the sync line at the top,
 * and «Вийти», the red «Вийти на всіх пристроях» and, below them, the
 * destructive «Видалити акаунт» pinned to the bottom of the screen (owner
 * check 29.11); the SLOVO confirmation dialog confirms the deletion, and this
 * screen is the only way to it. Signing out works at once, even offline.
 */
function SignedIn({
  account,
  state,
  problem,
}: {
  account: Account;
  state: StateOf<'signed-in'>;
  problem: string | undefined;
}) {
  const tokens = useTokens();
  const { colors } = tokens;
  const { voice } = useEdition();
  const deletion = strings.delete;

  return (
    <View style={styles.signedIn}>
      <View accessible style={[styles.card, { backgroundColor: colors.surfaceSunken }]}>
        <Text {...voice} style={[typeStyle('meta', tokens), { color: colors.muted }]}>
          {strings.signedInAs}
        </Text>
        {/* One line, shrunk to fit: an address broke mid-word, «…@gm / ail.com» (owner, 07.12). */}
        <Text
          testID="account-signed-in-email"
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.5}
          style={[typeStyle('heading', tokens), { color: colors.ink }]}
        >
          {state.email}
        </Text>
        <SyncStatusLine />
      </View>
      <View testID="account-actions" style={styles.actions}>
        <Button
          variant="neutral"
          testID="account-sign-out"
          label={strings.signOut}
          onPress={() => {
            void keep('the Account', account.signOut());
          }}
        />
        <Button
          testID="account-sign-out-everywhere"
          label={strings.signOutEverywhere}
          busy={state.inFlight === 'signOutEverywhere'}
          disabled={state.inFlight !== undefined}
          onPress={() => {
            void keep('the Account', account.signOutEverywhere());
          }}
        />
        <DeleteAccountButton
          testID="account-delete"
          copy={{
            button: deletion.button,
            title: deletion.title,
            message: deletion.message,
            confirm: deletion.confirm,
            cancel: deletion.cancel,
          }}
          busy={state.inFlight === 'delete'}
          disabled={state.inFlight !== undefined}
          onDelete={() => {
            void keep('the Account', account.delete());
          }}
        />
        <ProblemLine testID="account-problem" problem={problem} cause={state} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  // The back header stays above the list, so the list scrolls under it, not the header under the status bar.
  bar: { paddingHorizontal: space[5], paddingTop: space[2], paddingBottom: space[2] },
  content: { paddingHorizontal: space[5] },
  // Signed in, the content fills the screen at least, so the actions sit at its bottom. Signed
  // out it ends at «НАДІСЛАТИ КОД», so scrolling to its end stops there, not at empty room
  // that put the email field under the header on an SE (app pass 07.12).
  contentFillsScreen: { flexGrow: 1 },
  header: { paddingTop: space[2], paddingBottom: space[5] },
  form: { gap: space[4] },
  signedIn: { flexGrow: 1, gap: space[4] },
  // Pushed to the bottom of the screen, under whatever room the card leaves.
  actions: { marginTop: 'auto', gap: space[4] },
  appleButton: { height: signInButtonHeight },
  card: {
    gap: space[2],
    padding: space[4],
    borderRadius: accountCardRadius,
    marginBottom: space[2],
  },
  divider: { flexDirection: 'row', alignItems: 'center', gap: space[3], marginVertical: space[2] },
  dividerLine: { flex: 1, height: StyleSheet.hairlineWidth },
});
