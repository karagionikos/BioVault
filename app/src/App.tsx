import { invoke } from "@tauri-apps/api/core";
import { useEffect, useState } from "react";

// The app shell until step 1.3 brings the first screens: it shows that the vault opened.
export default function App() {
  const [status, setStatus] = useState("Opening the vault…");

  useEffect(() => {
    invoke<number>("vault_status").then(
      (version) => setStatus(`Vault open · schema version ${version}`),
      (err) => setStatus(`The vault could not be opened: ${String(err)}`),
    );
  }, []);

  return (
    <main>
      <h1>BioVault</h1>
      <p>{status}</p>
    </main>
  );
}
