import type { AdminApiOutputs } from '@slovo/contracts/admin-api';
import { useQueryClient } from '@tanstack/react-query';
import { useState, type SubmitEvent, type ReactNode } from 'react';

import { adminApi } from '../api';
import { ME_KEY, refusalText } from '../session';
import { cn } from '../lib/utils';
import { SilkBackdrop } from './silk-backdrop';
import { Logo } from './top-bar';
import { Button } from './ui/button';
import { Input } from './ui/input';

type Enrolment = Extract<AdminApiOutputs['verifyCode'], { next: 'enrol' }>;

/**
 * Where the sign-in is: the email, the emailed code, then the TOTP (set up the
 * first time), and new recovery codes when the backend gave some.
 */
type Step =
  | { readonly at: 'email' }
  | { readonly at: 'code'; readonly email: string }
  | {
      readonly at: 'factor';
      readonly email: string;
      readonly code: string;
      readonly enrolment?: Enrolment;
    }
  /** New recovery codes in place of the ones derived from the TOTP secret, shown once after the sign-in. */
  | { readonly at: 'codes'; readonly recoveryCodes: readonly string[] };

/** The design's step bar; the TOTP set-up shows the recovery codes too, so it lights «Коди». */
const STEPS = ['Email', 'Код з листа', 'TOTP', 'Коди'] as const;

const BIG = 'h-auto rounded-[11px] py-3 text-sm';

/** The admin's sign-in (ADR 0088): an emailed code, then a TOTP or a recovery code. */
export function SignIn() {
  const queryClient = useQueryClient();
  const [step, setStep] = useState<Step>({ at: 'email' });
  const [recovery, setRecovery] = useState(false);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  /** Runs one step, showing its refusal. */
  const run =
    (action: (form: FormData) => Promise<void>) => (event: SubmitEvent<HTMLFormElement>) => {
      event.preventDefault();
      const form = new FormData(event.currentTarget);
      setBusy(true);
      setError(undefined);
      action(form)
        .catch((refusal: unknown) => {
          setError(refusalText(refusal));
        })
        .finally(() => {
          setBusy(false);
        });
    };
  /** Sends a new emailed code and goes back to its step: the way out once the code has expired. */
  const resend = (email: string) => {
    setBusy(true);
    setError(undefined);
    adminApi
      .requestCode({ email })
      .then(() => {
        setRecovery(false);
        setStep({ at: 'code', email });
      })
      .catch((refusal: unknown) => {
        setError(refusalText(refusal));
      })
      .finally(() => {
        setBusy(false);
      });
  };
  /** The button of `resend`, under the steps that use the emailed code. */
  const resendButton = (email: string) => (
    <Button
      type="button"
      variant="ghost"
      className={BIG}
      disabled={busy}
      onClick={() => {
        resend(email);
      }}
    >
      Надіслати новий код
    </Button>
  );
  const text = (form: FormData, name: string) => {
    const value = form.get(name);
    return typeof value === 'string' ? value.trim() : '';
  };

  let title: string;
  let reached: number;
  let body: ReactNode;
  if (step.at === 'email') {
    title = 'Увійти';
    reached = 0;
    body = (
      <form
        key="email"
        className="flex flex-col gap-3"
        onSubmit={run(async (form) => {
          const email = text(form, 'email');
          await adminApi.requestCode({ email });
          setStep({ at: 'code', email });
        })}
      >
        <Hint>Надішлемо код на пошту.</Hint>
        <Field label="Пошта" name="email" type="email" autoComplete="email" />
        <Button className={BIG} disabled={busy}>
          Надіслати код
        </Button>
      </form>
    );
  } else if (step.at === 'code') {
    title = 'Код з листа';
    reached = 1;
    body = (
      <form
        key="code"
        className="flex flex-col gap-3"
        onSubmit={run(async (form) => {
          const code = text(form, 'code');
          const next = await adminApi.verifyCode({ email: step.email, code });
          setStep({
            at: 'factor',
            email: step.email,
            code,
            ...(next.next === 'enrol' ? { enrolment: next } : {}),
          });
        })}
      >
        <Hint>Ми надіслали код на {step.email}. Він дійсний 10 хвилин.</Hint>
        <Field label="Код із листа" name="code" autoComplete="one-time-code" />
        <Button className={BIG} disabled={busy}>
          Далі
        </Button>
        {resendButton(step.email)}
      </form>
    );
  } else if (step.at === 'codes') {
    title = 'Нові коди відновлення';
    reached = 3;
    body = (
      <form
        key="codes"
        className="flex flex-col gap-3"
        onSubmit={run(async () => {
          // Until this lands, every sign-in shows the same codes again.
          await adminApi.recoveryCodesSaved();
          await queryClient.invalidateQueries({ queryKey: ME_KEY });
        })}
      >
        <Hint>
          Старі коди відновлення більше не діють. Збережіть нові й натисніть «Коди збережено».
        </Hint>
        <RecoveryCodes recoveryCodes={step.recoveryCodes} />
        <Button className={BIG} disabled={busy}>
          Коди збережено
        </Button>
      </form>
    );
  } else {
    const enrolling = step.enrolment !== undefined;
    title = enrolling ? 'Налаштуйте TOTP' : recovery ? 'Код відновлення' : 'Код із застосунку';
    reached = enrolling ? 3 : 2;
    body = (
      <form
        key="factor"
        className="flex flex-col gap-3"
        onSubmit={run(async (form) => {
          const value = text(form, 'factor');
          const signedIn = await adminApi.signIn({
            email: step.email,
            code: step.code,
            factor: recovery
              ? { kind: 'recovery', recoveryCode: value }
              : { kind: 'totp', totp: value },
          });
          if (signedIn.recoveryCodes === undefined) {
            await queryClient.invalidateQueries({ queryKey: ME_KEY });
          } else {
            setStep({ at: 'codes', recoveryCodes: signedIn.recoveryCodes });
          }
        })}
      >
        {step.enrolment === undefined ? null : <Enrol enrolment={step.enrolment} />}
        <Field
          key={recovery ? 'recovery' : 'totp'}
          label={recovery ? 'Код відновлення' : 'Код із застосунку'}
          name="factor"
          autoComplete="one-time-code"
        />
        <Button className={BIG} disabled={busy}>
          Увійти
        </Button>
        {step.enrolment === undefined ? (
          <Button
            type="button"
            variant="secondary"
            className={BIG}
            onClick={() => {
              setRecovery(!recovery);
            }}
          >
            {recovery ? 'Увійти кодом із застосунку' : 'Увійти кодом відновлення'}
          </Button>
        ) : null}
        <Hint>Код із листа діє 10 хвилин. Якщо він застарів, надішліть новий.</Hint>
        {resendButton(step.email)}
      </form>
    );
  }

  return (
    <main className="admin-page relative min-h-screen font-sans text-foreground">
      <SilkBackdrop />
      <div className="relative z-10 flex min-h-screen flex-col items-center justify-center gap-[18px] p-6">
        <div className="flex w-full max-w-[400px] items-center gap-2.5 text-foreground">
          <Logo link={false} />
          <span className="font-display text-[15px] font-medium">адмінка</span>
        </div>
        <ol aria-label="Кроки входу" className="flex w-full max-w-[400px] gap-1.5">
          {STEPS.map((label, index) => (
            <li
              key={label}
              aria-current={index === reached ? 'step' : undefined}
              className={cn(
                'flex flex-1 flex-col gap-1.5 text-[11px]',
                index <= reached ? 'font-medium text-foreground' : 'text-muted-foreground',
              )}
            >
              <span
                aria-hidden
                className={cn('h-[3px] rounded-[2px]', index <= reached ? 'bg-primary' : 'bg-bar')}
              />
              {label}
            </li>
          ))}
        </ol>
        <section
          aria-labelledby="sign-in-title"
          className="flex w-full max-w-[400px] flex-col gap-3.5 rounded-[24px] border border-surface-line bg-surface p-6 text-foreground shadow-card backdrop-blur-[26px] backdrop-saturate-[160%]"
        >
          <h1 id="sign-in-title" className="font-display text-lg font-medium">
            {title}
          </h1>
          {body}
          {error === undefined ? null : (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
        </section>
      </div>
    </main>
  );
}

/** The TOTP set-up, shown once: the secret, its link and the recovery codes. */
function Enrol({ enrolment }: { readonly enrolment: Enrolment }) {
  return (
    <div className="flex flex-col gap-2 text-[13px] text-muted-foreground">
      <p>Додайте SLOVO Admin у застосунок автентифікації.</p>
      <p>
        Ключ: <code className="font-mono">{enrolment.secret}</code>{' '}
        <a className="text-primary underline" href={enrolment.otpauthUrl}>
          Відкрити в застосунку
        </a>
      </p>
      <p>Коди відновлення показано один раз. Збережіть їх: кожен входить один раз замість коду.</p>
      <RecoveryCodes recoveryCodes={enrolment.recoveryCodes} />
    </div>
  );
}

/** The recovery codes as the sign-in shows them, once. */
function RecoveryCodes({ recoveryCodes }: { readonly recoveryCodes: readonly string[] }) {
  return (
    <ul
      aria-label="Коди відновлення"
      className="grid grid-cols-2 gap-1.5 rounded-xl bg-sunk p-3 font-mono text-[13px] font-medium text-foreground"
    >
      {recoveryCodes.map((recoveryCode) => (
        <li key={recoveryCode}>{recoveryCode}</li>
      ))}
    </ul>
  );
}

function Hint({ children }: { readonly children: ReactNode }) {
  return <p className="-mt-1.5 text-[13px] leading-[1.45] text-muted-foreground">{children}</p>;
}

function Field({
  label,
  name,
  type = 'text',
  autoComplete,
}: {
  readonly label: string;
  readonly name: string;
  readonly type?: string;
  readonly autoComplete: string;
}) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <Input
        className="h-12 text-[15px] font-normal"
        name={name}
        type={type}
        autoComplete={autoComplete}
        required
      />
    </label>
  );
}
