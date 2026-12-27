// Settings › About (S11, D239): the mark and the name, the version, what the first run says, and the
// one line that opens the third-party notices, a text file installed beside the app.

import { commands } from "../bindings.gen";
import { Lockup } from "../components/Mark";
import { APP } from "../lib/app";
import { useShell } from "../state";
import { Promises } from "./words";

export function About({ version }: { version: string }) {
  const shell = useShell();
  return (
    <div className="settings-form">
      <Lockup>
        <span className="wordmark">{APP}</span>
        <span className="version">Version {version}</span>
      </Lockup>
      <Promises />
      <div className="said">
        <h3>Third-party notices</h3>
        <p>
          {APP} is built with other people's open-source work.{" "}
          <button
            type="button"
            className="plain-link"
            onClick={() =>
              void commands.openNotices().catch(() =>
                shell.toast({
                  text: `Couldn't open the notices. They're in ${APP}'s folder.`,
                  icon: "error",
                }),
              )
            }
          >
            Open the notices
          </button>
        </p>
      </div>
    </div>
  );
}
