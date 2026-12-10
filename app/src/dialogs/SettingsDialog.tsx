// Step 1.3's form for the email and keys (D151, D161), until first run and Settings replace it
// in step 1.8. At launch it's "Before you search" (Later, Save); from the gear it's "Sources and
// keys" (Cancel, Save). Later keeps a draft on the device; only Save makes it a setting.

import { useEffect, useState } from "react";
import { commands, type Settings_Deserialize } from "../bindings.gen";
import { FormRow, SecretInput } from "../components/forms";
import { validEmail } from "../lib/format";
import { Dialog } from "../components/overlays";
import { useShell } from "../state";

type Values = { email: string; openalex: string; ncbi: string };

export function SettingsDialog({
  atLaunch,
  onClose,
}: {
  atLaunch: boolean;
  onClose: (saved: boolean) => void;
}) {
  const shell = useShell();
  const [values, setValues] = useState<Values | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    commands.settings().then(({ saved, draft }) => {
      const from = (atLaunch && draft) || saved;
      setValues({
        email: from.email ?? "",
        openalex: from.openalex_api_key ?? "",
        ncbi: from.ncbi_api_key ?? "",
      });
    });
  }, [atLaunch]);
  if (!values) return null;

  const settings = (): Settings_Deserialize => ({
    email: values.email.trim() || null,
    openalex_api_key: values.openalex.trim() || null,
    ncbi_api_key: values.ncbi.trim() || null,
  });
  const emailError = (email: string) =>
    !email.trim()
      ? "Add your contact email: Unpaywall won't answer without one."
      : validEmail(email.trim())
        ? null
        : "Use a whole email address, like name@example.org.";
  const save = async () => {
    const problem = emailError(values.email);
    setError(problem);
    setChecked(true);
    if (problem) {
      document.getElementById("settings-email")?.focus();
      return;
    }
    await commands.saveSettings(settings());
    shell.toast({ text: "Saved. Searches use your email and keys from now on.", icon: "check" });
    onClose(true);
  };
  const later = async () => {
    await commands.saveSettingsDraft(settings());
    onClose(false);
  };
  const set = (key: keyof Values) => (value: string) => {
    setValues({ ...values, [key]: value });
    if (key === "email" && checked) setError(emailError(value));
  };
  const firstEmpty = !values.email
    ? "#settings-email"
    : !values.openalex
      ? "#settings-openalex"
      : "#settings-email";

  return (
    <Dialog
      title={atLaunch ? "Before you search" : "Sources and keys"}
      onCancel={atLaunch ? later : () => onClose(false)}
      initial={firstEmpty}
      footer={
        <>
          <button
            type="button"
            className="button quiet"
            onClick={atLaunch ? later : () => onClose(false)}
          >
            {atLaunch ? "Later" : "Cancel"}
          </button>
          <button type="submit" form="settings-form" className="button primary">
            Save
          </button>
        </>
      }
    >
      <form
        id="settings-form"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <FormRow
          label="Contact email"
          id="settings-email"
          required
          help="Sent only to NCBI, Crossref and Unpaywall, which ask for it."
          error={error}
        >
          {(field) => (
            <input
              {...field}
              className="text-field"
              type="email"
              autoComplete="email"
              value={values.email}
              onChange={(e) => set("email")(e.target.value)}
              onBlur={() => values.email && (setChecked(true), setError(emailError(values.email)))}
            />
          )}
        </FormRow>
        <FormRow
          label="OpenAlex API key"
          id="settings-openalex"
          required
          help={
            <>
              Free from openalex.org (
              <button
                type="button"
                className="text-button"
                onClick={() => void commands.openLink("https://openalex.org/settings/api")}
              >
                Get a key
              </button>
              ). Without it, OpenAlex results are limited.
            </>
          }
          caution={
            checked && !values.openalex.trim()
              ? "Without a key, OpenAlex shares a small daily budget. This form opens again next time."
              : null
          }
        >
          {(field) => (
            <SecretInput field={field} value={values.openalex} onChange={set("openalex")} />
          )}
        </FormRow>
        <FormRow label="NCBI API key" help="Raises PubMed's limit from 3 to 10 requests a second.">
          {(field) => <SecretInput field={field} value={values.ncbi} onChange={set("ncbi")} />}
        </FormRow>
      </form>
    </Dialog>
  );
}
