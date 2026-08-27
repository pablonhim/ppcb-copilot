import React from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

// Switch which prototype you preview by changing this one line:
import App from "../PPCBank_Copilot_Workspace.jsx";
// import App from "../PPCBank_Card_Ops_Prototype_v2.jsx";
// import App from "../PPCBank_Card_Ops_Prototype.jsx";

/* The demo opens on the Copilot with the library already installed — the setup
   wizard is not the story a room needs first. It stays reachable for when the
   install itself is the subject: Knowledge Admin › Re-run setup. Passing these
   here rather than changing the component's own defaults keeps every
   verification harness free to address the screens directly. */
createRoot(document.getElementById("root")).render(<App defaultSetupDone defaultView="teller" />);
