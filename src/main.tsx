import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { BrowserIndependence } from "./components/BrowserIndependence";
import { applySavedTheme } from "./lib/theme";
import { watchNativeChrome } from "./lib/native";
import "./styles/tokens.css";
import "./styles/components.css";
import "./components/interaction-overlays.css";
import "./styles/shell.css";
import "./styles/pages.css";
import "./styles/chat.css";
import "./styles/decorations.css";
import "./styles/browser-independence.css";
import "./styles/shop.css";
import "./styles/showcase.css";
import "./styles/settings.css";

applySavedTheme();
watchNativeChrome();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <BrowserIndependence />
      <BrowserRouter>
        <App />
      </BrowserRouter>
    </ErrorBoundary>
  </React.StrictMode>,
);
