import React from "react";
import { createRoot } from "react-dom/client";
import "./index.css";

// Switch which prototype you preview by changing this one line:
import App from "../PPCBank_Copilot_Workspace.jsx";
// import App from "../PPCBank_Card_Ops_Prototype_v2.jsx";
// import App from "../PPCBank_Card_Ops_Prototype.jsx";

createRoot(document.getElementById("root")).render(<App />);
