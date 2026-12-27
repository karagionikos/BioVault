// Settings › Sources and keys (S11, D236): it replaces step 1.3's form. The email can be changed, not
// removed; a key its source refused says so until it changes (D159).

import { useEffect, type RefObject } from "react";
import type { SettingsForm, Source } from "../bindings.gen";
import { FormRow, SecretInput } from "../components/forms";
import { validEmail } from "../lib/format";
import { emailHelp, ncbiHelp } from "./words";
import { fieldId } from "./fields";
import { OpenAlexHelp } from "./OpenAlexHelp";
import { useKept } from "./useKept";

const notWhole = (email: string) =>
  validEmail(email) ? null : "Not saved: use a whole email address, like name@example.org.";

export function SourcesKeys({
  form,
  stopRef,
}: {
  form: SettingsForm;
  /** Asked before Settings closes: false when the email isn't kept, which it then says. */
  stopRef: RefObject<(() => Promise<boolean>) | null>;
}) {
  const email = useKept("Email", form.email ?? "", notWhole);
  const { keep } = email;
  useEffect(() => {
    // Nothing typed and none kept: there's nothing to stop at.
    stopRef.current = async () => (!email.value.trim() && !form.email) || (await keep());
    return () => {
      stopRef.current = null;
    };
  }, [stopRef, keep, email.value, form.email]);
  return (
    <div className="settings-form">
      <p className="settings-lead">
        For searching and looking papers up. Keys stay on this device.
      </p>
      <FormRow
        label="Contact email"
        id={fieldId("email")}
        required
        help={emailHelp}
        error={email.error}
        saved={email.saved}
      >
        {(field) => (
          <input
            {...field}
            className="text-field"
            type="email"
            autoComplete="email"
            placeholder="name@example.org"
            value={email.value}
            onChange={(e) => email.change(e.target.value)}
            onBlur={() => (email.value.trim() || form.email) && void email.keep()}
            onKeyDown={(e) => e.key === "Enter" && void email.keep()}
          />
        )}
      </FormRow>
      <Key
        field="openalex"
        label="OpenAlex API key"
        source="OpenAlex"
        form={form}
        kept={form.openalex_api_key}
        help={<OpenAlexHelp />}
      />
      <Key
        field="ncbi"
        label="NCBI API key"
        source="PubMed"
        form={form}
        kept={form.ncbi_api_key}
        help={ncbiHelp}
      />
    </div>
  );
}

const refusedBy = { openalex: "OpenAlex", ncbi: "NCBI" };

function Key({
  field: name,
  label,
  source,
  form,
  kept,
  help,
}: {
  field: "openalex" | "ncbi";
  label: string;
  source: Source;
  form: SettingsForm;
  kept: string | null | undefined;
  help: React.ReactNode;
}) {
  const key = useKept(name === "openalex" ? "OpenAlexKey" : "NcbiKey", kept ?? "");
  const refused = form.refused.includes(source) && !!kept && key.value === kept;
  return (
    <FormRow
      label={label}
      id={fieldId(name)}
      help={help}
      error={
        key.error ??
        (refused
          ? `${refusedBy[name]} didn't accept this key. Check it, or empty the field to search without one.`
          : null)
      }
      saved={key.saved}
    >
      {(field) => (
        <span className="kept-key" onKeyDown={(e) => e.key === "Enter" && void key.keep()}>
          <SecretInput
            field={field}
            value={key.value}
            onChange={key.change}
            onLeave={() => void key.keep()}
          />
        </span>
      )}
    </FormRow>
  );
}
