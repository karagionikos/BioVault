// When the interface itself fails (ErrorBlock, D258): the plain window with one thing to do, instead of
// a blank one. The vault is the core's, so it's safe, and the window's buttons still work.

import { Component, type ReactNode } from "react";
import { Empty } from "./feedback";
import { TitleBar } from "./TitleBar";

export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="shell setting-up">
        <TitleBar />
        <main className="crash" role="alert">
          <Empty
            icon="error"
            error
            title="Something went wrong"
            actions={
              <button
                type="button"
                className="button primary"
                autoFocus
                onClick={() => window.location.reload()}
              >
                Reload
              </button>
            }
          >
            Your vault is safe.
          </Empty>
        </main>
      </div>
    );
  }
}
