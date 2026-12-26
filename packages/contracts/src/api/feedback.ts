import { z } from 'zod';

import { FeedbackSchema } from '../feedback';
import { procedure } from './procedure';

/**
 * The Feedback procedures, beside the Mistake Report's and of the same shape:
 * they need no Account; a signed-in device sends its Session, and a Session
 * that is not on makes the Feedback anonymous.
 */
export const feedbackContract = {
  send: procedure
    .route({
      method: 'POST',
      path: '/feedback',
      successStatus: 202,
      summary: 'Send the owner a Feedback: an idea, a bug or something else',
      description:
        'The backend checks its shape and keeps it with its time of arrival and, from a signed-in device, the Account of its Session: no device id, no IP address, and the reply email is never logged. Without a Session, or with one that is not on, it is anonymous and still taken. The text has at most 2000 characters once trimmed and is never empty; the reply email is empty or one address.',
      tags: ['feedback'],
    })
    .errors({
      /** An Edition the backend doesn't serve, or one with Feedback switched off. */
      NOT_FOUND: { message: 'Not found' },
      /**
       * Over the limit of 5 Feedbacks from one IP address in a day;
       * `Retry-After` says, in seconds, when to try again.
       */
      TOO_MANY_REQUESTS: { message: 'Too many requests' },
    })
    .input(FeedbackSchema)
    .output(z.void()),
};
