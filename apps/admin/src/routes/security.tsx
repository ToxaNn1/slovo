import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

import { ConfirmDialog } from '../components/confirm-dialog';
import { ActionLog } from '../components/security/action-log';
import { AgentTokens } from '../components/security/agent-tokens';
import { AlertThresholds } from '../components/security/alert-thresholds';
import { AnonymousReaders } from '../components/security/anonymous-readers';
import { FeedbackInbox } from '../components/security/feedback-inbox';
import { People } from '../components/security/people';
import { ReaderAccounts } from '../components/security/reader-accounts';
import { refusalOf } from '../components/security/refusal-of';
import type { SecurityWrite } from '../components/security/security-write';
import { SignInCounts } from '../components/security/sign-in-counts';
import { Summary } from '../components/security/summary';
import { StudioBlock } from '../components/studio-block';
import { useSignedInAdmin } from '../session';

export const Route = createFileRoute('/security')({
  component: Security,
});

/** Безпека: a Власник only; an Адмін reads why it stays closed. */
function Security() {
  const admin = useSignedInAdmin();
  if (admin?.role !== 'owner') {
    return (
      <section aria-label="Безпека" className="flex flex-col gap-2">
        <p className="text-sm text-muted-foreground">Безпека відкрита лише Власнику.</p>
      </section>
    );
  }
  return <OwnerSecurity email={admin.email} />;
}

function OwnerSecurity({ email }: { email: string }) {
  const [pending, setPending] = useState<SecurityWrite | null>(null);
  // The Support code the anonymous readers are found by: typed there, or a Feedback's.
  const [readerCode, setReaderCode] = useState('');
  return (
    <section aria-label="Безпека" className="flex flex-col gap-4">
      <Summary />
      <div className="grid grid-cols-2 gap-4 max-[1000px]:grid-cols-1">
        <People self={email} confirm={setPending} />
        <AgentTokens confirm={setPending} />
      </div>
      <ReaderAccounts confirm={setPending} />
      <FeedbackInbox onFindReader={setReaderCode} />
      <AnonymousReaders key={readerCode} supportCode={readerCode} onFind={setReaderCode} />
      <SignInCounts />
      <AlertThresholds confirm={setPending} />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.9fr)] gap-4 max-[1000px]:grid-cols-1">
        <StudioBlock />
        <ActionLog />
      </div>
      {pending === null ? null : (
        <ConfirmDialog
          title={pending.title}
          confirmLabel={pending.confirm}
          danger={pending.danger}
          asksTotp={pending.asksTotp}
          onConfirm={async (reason, totp) => {
            await pending.run(reason, totp);
          }}
          onClose={() => {
            setPending(null);
          }}
          refusalText={refusalOf}
        />
      )}
    </section>
  );
}
