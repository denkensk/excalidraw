import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// import { registerSW } from "virtual:pwa-register";

// ExcalidrawZ: before anything that reads the default font
import "./excalidrawZ/defaultFont";
import "./excalidrawZ/arrowTails";
import "./excalidrawZ/index.js";
import ExcalidrawApp from "./App";

const rootElement = document.getElementById("root")!;
const root = createRoot(rootElement);
// registerSW();
root.render(
  <StrictMode>
    <ExcalidrawApp />
  </StrictMode>,
);
