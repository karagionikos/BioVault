// The first launch (S9, D235): three short steps over the map's bare ground, with no sidebar yet. Each
// finished step is kept, so closing the app partway resumes at the first unfinished one.

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { commands, type Setting, type SetupStep } from "../bindings.gen";
import { FormRow, SecretInput } from "../components/forms";
import { Lockup } from "../components/Mark";
import { APP } from "../lib/app";
import { validEmail } from "../lib/format";
import { notKept } from "../lib/kept";
import { emailHelp, NAME, nameHelp, ncbiHelp, Promises } from "../settings/words";
import { OpenAlexHelp } from "../settings/OpenAlexHelp";

type Step = Exclude<SetupStep, "Done">;
const steps: Step[] = ["Welcome", "You", "Keys"];

type Values = { name: string; email: string; openalex: string; ncbi: string };

export function FirstRun({
  from,
  onDone,
}: {
  /** The first unfinished step. */
  from: Step;
  /** To Home. `named`: it greets you by name this once (Start, not Later). */
  onDone: (named: boolean) => void;
}) {
  const [step, setStep] = useState(from);
  /** What the core has, so only a change is written. */
  const has = useRef<Partial<Record<Setting, string | null>>>({});
  const [values, setValues] = useState<Values | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    // A vault set up before step 1.8 has its email and keys already; Later kept what you typed.
    commands.settings().then(
      (f) => {
        has.current = {
          Name: f.name,
          Email: f.email,
          OpenAlexKey: f.openalex_api_key,
          NcbiKey: f.ncbi_api_key,
        };
        setValues({
          name: f.name ?? "",
          email: f.email ?? f.email_draft ?? "",
          openalex: f.openalex_api_key ?? "",
          ncbi: f.ncbi_api_key ?? "",
        });
      },
      () => setValues({ name: "", email: "", openalex: "", ncbi: "" }),
    );
  }, []);

  // The focus: Continue in step 1, then the first empty field, else the step's button.
  const card = useRef<HTMLFormElement>(null);
  const ready = step === "Welcome" || !!values;
  useLayoutEffect(() => {
    if (!ready) return;
    const empty = [...(card.current?.querySelectorAll<HTMLInputElement>("input") ?? [])].find(
      (i) => !i.value,
    );
    (empty ?? card.current?.querySelector<HTMLElement>("[type=submit]"))?.focus();
  }, [step, ready]);

  if (!ready) return <main className="first-run" />;
  const v = values ?? { name: "", email: "", openalex: "", ncbi: "" };
  const set = (key: keyof Values) => (to: string) => {
    setValues({ ...v, [key]: to });
    if (key === "email" && validEmail(to.trim())) setError(null);
  };
  const go = (to: Step) => {
    setError(null);
    setFailed(null);
    setStep(to);
  };
  const keep = async (work: () => Promise<unknown>, then: () => void) => {
    try {
      await work();
      then();
    } catch (why) {
      setFailed(notKept(why));
    }
  };
  const setting = async (which: Setting, typed: string) => {
    const value = typed.trim() || null;
    if ((has.current[which] ?? null) === value) return;
    await commands.setSetting(which, value);
    has.current[which] = value;
  };
  const wrong = (email: string) =>
    validEmail(email)
      ? null
      : email
        ? "Use a whole email address, like name@example.org."
        : "Add your contact email: Unpaywall won't answer without one.";
  const email = v.email.trim();

  const next = () => {
    if (step === "Welcome")
      return void keep(
        () => commands.finishSetup("Welcome"),
        () => go("You"),
      );
    if (step === "You") {
      const why = wrong(email);
      if (why) {
        setError(why);
        card.current?.querySelector<HTMLElement>("[type=email]")?.focus();
        return;
      }
      return void keep(
        async () => {
          await setting("Name", v.name);
          await setting("Email", email);
          await commands.saveEmailDraft(null);
          await commands.finishSetup("You");
        },
        () => go("Keys"),
      );
    }
    void keep(
      async () => {
        await setting("OpenAlexKey", v.openalex);
        await setting("NcbiKey", v.ncbi);
        await commands.finishSetup("Keys");
      },
      () => onDone(true),
    );
  };
  /** What you typed is kept: a name or a whole email for good, the rest for next time (D161). */
  const later = () =>
    void keep(
      async () => {
        await setting("Name", v.name);
        if (validEmail(email)) await setting("Email", email);
        else await commands.saveEmailDraft(email || null);
      },
      () => onDone(false),
    );

  const back = step === "Keys" ? "You" : "Welcome";
  return (
    <main className="first-run" data-region="main">
      <Card
        key={step}
        cardRef={card}
        number={steps.indexOf(step) + 1}
        title={{ Welcome: `Welcome to ${APP}`, You: "About you", Keys: "Your keys" }[step]}
        marked={step === "Welcome"}
        onSubmit={next}
        failed={failed}
        footer={
          <>
            {step !== "Welcome" && (
              <button type="button" className="button quiet back" onClick={() => go(back)}>
                Back
              </button>
            )}
            <span className="grow" />
            {step === "You" && (
              <button type="button" className="button quiet" onClick={later}>
                Later
              </button>
            )}
            <button type="submit" className="button primary">
              {step === "Keys" ? "Start" : "Continue"}
            </button>
          </>
        }
      >
        {step === "Welcome" && (
          <>
            <p>
              Find papers, write what you took from them in your own words, and watch your map grow.
            </p>
            <Promises />
          </>
        )}
        {step === "You" && (
          <>
            <FormRow label="Your name" help={nameHelp}>
              {(field) => (
                <input
                  {...field}
                  className="text-field"
                  autoComplete="given-name"
                  maxLength={NAME}
                  value={v.name}
                  onChange={(e) => set("name")(e.target.value)}
                />
              )}
            </FormRow>
            <FormRow label="Contact email" required help={emailHelp} error={error}>
              {(field) => (
                <input
                  {...field}
                  className="text-field"
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.org"
                  value={v.email}
                  onChange={(e) => set("email")(e.target.value)}
                  onBlur={() => email && setError(wrong(email))}
                />
              )}
            </FormRow>
          </>
        )}
        {step === "Keys" && (
          <>
            <FormRow label="OpenAlex API key" help={<OpenAlexHelp />}>
              {(field) => (
                <SecretInput field={field} value={v.openalex} onChange={set("openalex")} />
              )}
            </FormRow>
            <FormRow label="NCBI API key" help={ncbiHelp}>
              {(field) => <SecretInput field={field} value={v.ncbi} onChange={set("ncbi")} />}
            </FormRow>
            <p className="settings-lead">
              Keys stay on this device. You can add them later in Settings.
            </p>
          </>
        )}
      </Card>
    </main>
  );
}

function Card({
  cardRef,
  number,
  title,
  marked,
  footer,
  failed,
  onSubmit,
  children,
}: {
  cardRef: React.RefObject<HTMLFormElement | null>;
  number: number;
  title: string;
  /** The mark beside the title: in step 1 only (Nikos, sitting 18). */
  marked: boolean;
  footer: ReactNode;
  failed: string | null;
  onSubmit: () => void;
  children: ReactNode;
}) {
  const id = useId();
  const head = (
    <>
      <span className="first-run-step">Step {number} of 3</span>
      <h1 id={id}>{title}</h1>
    </>
  );
  return (
    <form
      ref={cardRef}
      className="first-run-card"
      aria-labelledby={id}
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit();
      }}
    >
      {/* Each step says its title as it comes. */}
      <div className="first-run-head" role="status">
        {marked ? <Lockup>{head}</Lockup> : head}
      </div>
      <div className="first-run-body">{children}</div>
      {failed && (
        <p className="form-note error" role="alert">
          {failed}
        </p>
      )}
      <div className="first-run-footer">{footer}</div>
    </form>
  );
}
