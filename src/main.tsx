import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import { SnapshotProvider } from './hooks/SnapshotProvider';
import { App } from "./App";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SnapshotProvider><App /></SnapshotProvider>
  </StrictMode>
);
