import { useEffect } from 'react';
import { SpinnerIcon } from '../icons';
import type { ServerContent } from '../services/serverContent';
import { Dialog } from '../ui/Dialog';
import { ServerContentView } from './ServerSanitizedHtml';

interface TermsOfUseProps {
  /** Controls visibility. When false, the Dialog is unmounted. */
  open: boolean;
  /** Null until the terms have been fetched. */
  terms: ServerContent | null;
  onClose: () => void;
  doneTermsOfService?: () => void;
}

/**
 * Renders the tenant terms-of-service as a scrollable modal overlay so
 * the credentials form behind it stays mounted (user's typed inputs +
 * checkbox state survive without a formData round trip). 0.7.x used a
 * full-screen replacement; that broke flow the moment the user came
 * back, since the form had to be re-hydrated from saved state.
 */
export const TermsOfUse = ({
  open,
  terms,
  onClose,
  doneTermsOfService
}: TermsOfUseProps) => {
  useEffect(() => {
    if (open) doneTermsOfService?.();
  }, [open, doneTermsOfService]);

  // This is TPAStream's own Terms of Use, served as a static document
  // by sdk-api/terms_of_service. It is NOT tenant-authored and no
  // tenant setting changes it: a tenant's custom legal language lives
  // in `tenant.terms_of_use`, which the credentials form renders as
  // its own block (see EnterCredentials `tenantTerms`), never here.
  // The server sanitizes the HTML (`sanitized_html`); without that
  // field the plain-text version is shown instead.

  // When the overlay opens before the terms have finished fetching
  // (the SDK opens the Dialog immediately to keep the credentials form
  // mounted behind it), render a centered spinner until they land.
  // Avoids a one-frame empty-modal flash.
  return (
    <Dialog open={open} onClose={onClose} title="Terms of Use">
      {terms ? (
        <ServerContentView
          content={terms}
          className="tpa-prose tpa-prose-sm tpa-max-w-none tpa-text-slate-700 tpa-max-h-[60vh] tpa-overflow-y-auto"
        />
      ) : (
        <div className="tpa-flex tpa-items-center tpa-justify-center tpa-py-12">
          <SpinnerIcon className="tpa-w-8 tpa-h-8 tpa-text-primary-600" />
        </div>
      )}
    </Dialog>
  );
};
